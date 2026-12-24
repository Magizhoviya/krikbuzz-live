import { WebSocketServer, WebSocket } from 'ws';
import { Match } from '../matches/match.model.js';
import { Ball } from '../balls/ball.model.js';
import { formatScoreboard } from '../scoreboard/scoreboard.service.js';
import { BUS_CHANNELS } from '../../config/eventBus.js';
import { logger } from '../../utils/logger.js';

const MAX_BUFFER_SIZE = 500;
const MAX_BUFFERED_AMOUNT_BYTES = 1024 * 1024; // 1 MB backpressure guard

function safeSend(ws, payload) {
  if (ws.readyState !== WebSocket.OPEN) return false;
  if (ws.bufferedAmount > MAX_BUFFERED_AMOUNT_BYTES) {
    logger.warn('Closing backed-up WebSocket client', { bufferedAmount: ws.bufferedAmount });
    ws.close(1013, 'Backpressure limit exceeded');
    return false;
  }
  try {
    ws.send(JSON.stringify(payload));
    return true;
  } catch (err) {
    logger.warn('Failed to send WebSocket message', { err: err.message });
    return false;
  }
}

export function attachWebSocketGateway({
  server,
  eventBus,
  heartbeatIntervalMs = 15000,
  onBallEvent = null,
}) {
  const wss = new WebSocketServer({ server, path: '/ws' });
  /** @type {Map<string, Set<import('ws').WebSocket>>} */
  const rooms = new Map();
  let unsubscribeBus = null;

  function addClient(matchId, ws) {
    if (!rooms.has(matchId)) {
      rooms.set(matchId, new Set());
    }
    rooms.get(matchId).add(ws);
  }

  function removeClient(matchId, ws) {
    const room = rooms.get(matchId);
    if (!room) return;
    room.delete(ws);
    if (room.size === 0) {
      rooms.delete(matchId);
    }
  }

  function deliverToClient(ws, event) {
    if (ws._kbState === 'buffering') {
      if (ws._kbBuffer.length >= MAX_BUFFER_SIZE) {
        ws.close(1013, 'Replay buffer overflow');
        return;
      }
      ws._kbBuffer.push(event);
      return;
    }
    safeSend(ws, event);
  }

  function broadcast(matchId, event) {
    const room = rooms.get(matchId);
    if (!room || room.size === 0) return;
    for (const ws of room) {
      deliverToClient(ws, event);
    }
  }

  const subscribePromise = eventBus.subscribe(BUS_CHANNELS.MATCH_EVENTS, (event) => {
    if (!event?.matchId) return;
    const outbound = { ...event };
    // Keep completedOverContext internal to the API process.
    const internalContext = outbound.completedOverContext;
    delete outbound.completedOverContext;

    broadcast(event.matchId, outbound);

    if (outbound.type === 'ball' && onBallEvent) {
      Promise.resolve(onBallEvent(outbound, internalContext)).catch((err) => {
        logger.error('onBallEvent hook failed', { err: err.message });
      });
    }
  });

  wss.on('connection', async (ws, req) => {
    let url;
    try {
      url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    } catch {
      ws.close(1008, 'Invalid connection URL');
      return;
    }

    const matchId = (url.searchParams.get('matchId') || '').trim();
    const rawSince = url.searchParams.get('since');
    const parsedSince = rawSince === null ? 0 : Number.parseInt(rawSince, 10);
    const since = Number.isFinite(parsedSince) && parsedSince >= 0 ? parsedSince : 0;

    if (!matchId) {
      ws.close(4400, 'matchId query parameter is required');
      return;
    }

    // Step 2: subscribe & buffer live events BEFORE reading high-water mark H.
    ws.isAlive = true;
    ws._kbMatchId = matchId;
    ws._kbState = 'buffering';
    ws._kbBuffer = [];
    addClient(matchId, ws);

    ws.on('pong', () => {
      ws.isAlive = true;
    });
    ws.on('close', () => {
      removeClient(matchId, ws);
      ws._kbBuffer = [];
    });
    ws.on('error', () => {
      removeClient(matchId, ws);
      ws._kbBuffer = [];
    });

    try {
      // Step 3: read current high-water mark H from MongoDB.
      const match = await Match.findOne({ matchId }).lean();
      if (!match) {
        ws.close(4404, 'Match not found');
        return;
      }

      const highWaterMark = match.lastSeq || 0;
      const scoreboard = formatScoreboard(match);

      // Step 4: send stored balls with since < seq <= H in ascending order.
      const storedBalls = await Ball.find({
        matchId,
        seq: { $gt: since, $lte: highWaterMark },
      })
        .sort({ seq: 1 })
        .exec();

      if (ws.readyState !== WebSocket.OPEN) return;

      safeSend(ws, {
        type: 'connected',
        matchId,
        highWaterMark,
        replayedCount: storedBalls.length,
        scoreboard,
        serverTime: Date.now(),
      });

      for (const ballDoc of storedBalls) {
        const ballPayload = ballDoc.toEventPayload();
        const sent = safeSend(ws, {
          type: 'ball',
          seq: ballPayload.seq,
          matchId,
          ball: ballPayload,
          scoreboard: ballPayload.seq === highWaterMark ? scoreboard : null,
          replayed: true,
        });
        if (!sent) return;
      }

      // Step 5: flush buffered events. Balls require seq > H; commentary_update & non-ball pass through.
      const buffered = ws._kbBuffer;
      ws._kbBuffer = [];
      ws._kbState = 'live';

      const bufferedBalls = [];
      const bufferedOther = [];
      for (const ev of buffered) {
        if (ev.type === 'ball') {
          if (ev.seq > highWaterMark) {
            bufferedBalls.push(ev);
          }
        } else {
          bufferedOther.push(ev);
        }
      }

      bufferedBalls.sort((a, b) => a.seq - b.seq);
      const seenSeq = new Set();
      for (const ballEv of bufferedBalls) {
        if (seenSeq.has(ballEv.seq)) continue;
        seenSeq.add(ballEv.seq);
        safeSend(ws, ballEv);
      }
      for (const otherEv of bufferedOther) {
        safeSend(ws, otherEv);
      }
    } catch (err) {
      logger.error('WebSocket replay handshake failed', { matchId, err: err.message });
      ws.close(1011, 'Unable to initialize match stream');
    }
  });

  const heartbeatTimer = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      try {
        ws.ping();
      } catch {
        ws.terminate();
      }
    }
  }, heartbeatIntervalMs);

  return {
    wss,
    ready: subscribePromise.then((unsub) => {
      unsubscribeBus = unsub;
    }),
    getStats() {
      const perMatch = {};
      for (const [matchId, set] of rooms.entries()) {
        perMatch[matchId] = set.size;
      }
      return {
        totalClients: wss.clients.size,
        rooms: perMatch,
      };
    },
    broadcast,
    async close() {
      clearInterval(heartbeatTimer);
      if (typeof unsubscribeBus === 'function') {
        unsubscribeBus();
      }
      for (const ws of wss.clients) {
        try {
          ws.close(1001, 'Server shutting down');
        } catch {
          // Ignore close errors during shutdown.
        }
      }
      await new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}
