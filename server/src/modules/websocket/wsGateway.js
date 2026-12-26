import { WebSocketServer, WebSocket } from 'ws';
import jwt from 'jsonwebtoken';
import { Match } from '../matches/match.model.js';
import { Ball } from '../balls/ball.model.js';
import { formatScoreboard } from '../scoreboard/scoreboard.service.js';
import { invalidateMatchReadCache } from '../matches/match.service.js';
import { invalidateLeaderboardCache } from '../leaderboard/leaderboard.service.js';
import { BUS_CHANNELS } from '../../config/eventBus.js';
import { env, getAllowedOrigins } from '../../config/env.js';
import { logger } from '../../utils/logger.js';

const MAX_BUFFER_SIZE = 500;
const MAX_BUFFERED_AMOUNT_BYTES = 1024 * 1024; // 1 MB backpressure guard
const MAX_REPLAY_BALLS = 200;

function isAllowedOrigin(origin) {
  // Non-browser clients (CLI, tests, mobile native) omit Origin.
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (env.nodeEnv !== 'production') {
    try {
      const host = new URL(normalized).hostname;
      if (host === 'localhost' || host === '127.0.0.1') return true;
    } catch {
      return false;
    }
  }
  const allowed = getAllowedOrigins();
  return allowed.includes(normalized);
}

function resolveUserIdFromToken(token) {
  if (!token || !env.jwtSecret) return null;
  try {
    const payload = jwt.verify(token, env.jwtSecret);
    return payload?.sub ? String(payload.sub) : null;
  } catch {
    return null;
  }
}

function safeSend(ws, payload, preSerialized = null) {
  if (ws.readyState !== WebSocket.OPEN) return false;
  if (ws.bufferedAmount > MAX_BUFFERED_AMOUNT_BYTES) {
    logger.warn('Closing backed-up WebSocket client', { bufferedAmount: ws.bufferedAmount });
    ws.close(1013, 'Backpressure limit exceeded');
    return false;
  }
  try {
    ws.send(preSerialized ?? JSON.stringify(payload));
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
  const maxTotalClients = env.wsMaxClients || 5000;
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    verifyClient: ({ origin }, done) => {
      if (wss.clients.size >= maxTotalClients) {
        return done(false, 503, 'Server at WebSocket capacity');
      }
      if (!isAllowedOrigin(origin)) {
        return done(false, 403, 'Origin not allowed');
      }
      return done(true);
    },
  });
  /** @type {Map<string, Set<import('ws').WebSocket>>} */
  const rooms = new Map();
  /** @type {Map<string, Set<import('ws').WebSocket>>} */
  const userSockets = new Map();
  let unsubscribeBus = null;

  function addClient(matchId, ws, userId = null) {
    if (!rooms.has(matchId)) {
      rooms.set(matchId, new Set());
    }
    rooms.get(matchId).add(ws);
    if (userId) {
      if (!userSockets.has(userId)) {
        userSockets.set(userId, new Set());
      }
      userSockets.get(userId).add(ws);
    }
  }

  function removeClient(matchId, ws, userId = null) {
    const room = rooms.get(matchId);
    if (room) {
      room.delete(ws);
      if (room.size === 0) rooms.delete(matchId);
    }
    if (userId) {
      const sockets = userSockets.get(userId);
      if (sockets) {
        sockets.delete(ws);
        if (sockets.size === 0) userSockets.delete(userId);
      }
    }
  }

  function deliverToClient(ws, event, preSerialized = null) {
    if (ws._kbState === 'buffering') {
      if (ws._kbBuffer.length >= MAX_BUFFER_SIZE) {
        ws.close(1013, 'Replay buffer overflow');
        return;
      }
      ws._kbBuffer.push(event);
      return;
    }
    safeSend(ws, event, preSerialized);
  }

  function broadcast(matchId, event) {
    const room = rooms.get(matchId);
    if (!room || room.size === 0) return;
    // Serialize once per room broadcast instead of once per connected socket.
    const preSerialized = JSON.stringify(event);
    for (const ws of room) {
      deliverToClient(ws, event, preSerialized);
    }
  }

  function sendToUser(userId, event) {
    const sockets = userSockets.get(String(userId));
    if (!sockets || sockets.size === 0) return;
    const preSerialized = JSON.stringify(event);
    for (const ws of sockets) {
      deliverToClient(ws, event, preSerialized);
    }
  }

  const subscribePromise = eventBus.subscribe(BUS_CHANNELS.MATCH_EVENTS, (event) => {
    if (!event?.matchId) return;
    const outbound = { ...event };
    // Keep completedOverContext internal to the API process.
    const internalContext = outbound.completedOverContext;
    delete outbound.completedOverContext;

    if (
      outbound.type === 'ball' ||
      outbound.type === 'match_cycle' ||
      outbound.type === 'predictions_status'
    ) {
      invalidateMatchReadCache(outbound.matchId);
    }
    if (outbound.type === 'prediction_results' || outbound.type === 'match_cycle') {
      invalidateLeaderboardCache(outbound.matchId);
    }

    // Never broadcast private user moderation events to unauthenticated sockets.
    if (outbound.type === 'user_moderation_updated' && outbound.userId) {
      sendToUser(outbound.userId, outbound);
      return;
    }
    if (outbound.scope === 'global' || outbound.matchId === '*') {
      return;
    }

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
    const authUserId = resolveUserIdFromToken(url.searchParams.get('token'));

    if (!matchId) {
      ws.close(4400, 'matchId query parameter is required');
      return;
    }

    // Step 2: subscribe & buffer live events BEFORE reading high-water mark H.
    ws.isAlive = true;
    ws._kbMatchId = matchId;
    ws._kbUserId = authUserId;
    ws._kbState = 'buffering';
    ws._kbBuffer = [];
    addClient(matchId, ws, authUserId);

    ws.on('pong', () => {
      ws.isAlive = true;
    });
    ws.on('close', () => {
      removeClient(matchId, ws, authUserId);
      ws._kbBuffer = [];
    });
    ws.on('error', () => {
      removeClient(matchId, ws, authUserId);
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
      const effectiveSince = Math.max(since, Math.max(0, highWaterMark - MAX_REPLAY_BALLS));
      const scoreboard = formatScoreboard(match);

      // Step 4: send stored balls with effectiveSince < seq <= H in ascending order.
      const storedBalls = await Ball.find({
        matchId,
        seq: { $gt: effectiveSince, $lte: highWaterMark },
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
    sendToUser,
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
