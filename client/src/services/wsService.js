import { apiClient } from '../api/client.js';

const STORAGE_PREFIX = 'krikbuzz:lastSeq:';

function readStoredSeq(matchId) {
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${matchId}`);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeStoredSeq(matchId, seq) {
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${matchId}`, String(seq));
  } catch {
    // Ignore storage quota/privacy mode failures.
  }
}

function buildWsUrl(matchId, since) {
  let token = null;
  try {
    token = window.localStorage.getItem('krikbuzz:token');
  } catch {
    token = null;
  }
  const configured = import.meta.env.VITE_WS_URL;
  if (configured) {
    const url = new URL(configured);
    url.searchParams.set('matchId', matchId);
    url.searchParams.set('since', String(since));
    if (token) url.searchParams.set('token', token);
    return url.toString();
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const tokenParam = token ? `&token=${encodeURIComponent(token)}` : '';
  return `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${encodeURIComponent(since)}${tokenParam}`;
}

/**
 * Single resilient WebSocket client for a match stream.
 * - Tracks lastReceivedSeq in memory and localStorage.
 * - Ignores duplicate ball events (seq <= lastReceivedSeq).
 * - Backfills gaps via REST and syncs scoreboard against the server.
 * - Applies commentary_update events by ballId without sequence filtering.
 * - Reconnects using exponential backoff with jitter.
 */
export function createMatchSocket({ matchId, initialSeq = 0, handlers = {} }) {
  let socket = null;
  let closedByUser = false;
  let reconnectAttempt = 0;
  let reconnectTimer = null;
  let backfillInFlight = false;
  let hasConnectedOnce = false;
  let lastReceivedSeq = Math.max(initialSeq, 0);

  if (lastReceivedSeq > 0) {
    writeStoredSeq(matchId, lastReceivedSeq);
  }

  function updateStatus(status) {
    handlers.onStatusChange?.(status);
  }

  function advanceSeq(seq) {
    if (seq > lastReceivedSeq) {
      lastReceivedSeq = seq;
      writeStoredSeq(matchId, seq);
    }
  }

  async function backfillFromRest({ refreshRecentCommentary = false } = {}) {
    if (backfillInFlight || closedByUser) return;
    backfillInFlight = true;
    try {
      const since = lastReceivedSeq;
      const [{ data: ballsData }, { data: matchData }] = await Promise.all([
        apiClient.get(`/matches/${encodeURIComponent(matchId)}/balls`, {
          params: { since },
        }),
        apiClient.get(`/matches/${encodeURIComponent(matchId)}`),
      ]);

      const balls = Array.isArray(ballsData?.balls) ? ballsData.balls : [];
      for (const ball of balls) {
        if (ball.seq > lastReceivedSeq) {
          advanceSeq(ball.seq);
          handlers.onBall?.(ball, null, { backfilled: true });
        }
      }

      // On reconnect, also refetch recent 20 balls to pick up commentary updates missed offline.
      if (refreshRecentCommentary) {
        const recentSince = Math.max(0, (matchData?.match?.lastSeq || 0) - 20);
        const { data: recentData } = await apiClient.get(
          `/matches/${encodeURIComponent(matchId)}/balls`,
          { params: { since: recentSince } }
        );
        for (const ball of recentData?.balls || []) {
          handlers.onCommentaryUpdate?.({
            ballId: ball.id,
            seq: ball.seq,
            commentary: ball.commentary,
            commentarySource: ball.commentarySource,
          });
        }
      }

      if (matchData?.match) {
        handlers.onScoreboardSync?.(matchData.match);
      }
    } catch (err) {
      handlers.onError?.(err);
    } finally {
      backfillInFlight = false;
    }
  }

  function handleMessage(raw) {
    let event;
    try {
      event = JSON.parse(raw);
    } catch {
      return;
    }

    if (event.type === 'connected') {
      if (event.scoreboard) {
        handlers.onScoreboardSync?.(event.scoreboard);
      }
      return;
    }

    if (event.type === 'ball') {
      if (event.seq <= lastReceivedSeq) {
        return;
      }
      if (event.seq > lastReceivedSeq + 1) {
        // Sequence gap detected: fetch missing deliveries via REST.
        void backfillFromRest({ refreshRecentCommentary: false });
        return;
      }
      advanceSeq(event.seq);
      handlers.onBall?.(event.ball, event.scoreboard || null, {
        replayed: Boolean(event.replayed),
      });
      return;
    }

    // Commentary updates reuse a ball's seq, so apply by ballId regardless of lastReceivedSeq.
    if (event.type === 'commentary_update') {
      handlers.onCommentaryUpdate?.(event);
      return;
    }

    if (event.type === 'chat_message') {
      handlers.onChatMessage?.(event.message);
      return;
    }

    if (event.type === 'chat_message_hidden') {
      handlers.onChatMessageHidden?.(event);
      return;
    }

    if (event.type === 'user_moderation_updated') {
      handlers.onUserModerationUpdated?.(event);
      return;
    }

    if (event.type === 'prediction_results') {
      handlers.onPredictionResults?.(event);
      return;
    }

    if (event.type === 'predictions_status') {
      handlers.onPredictionsStatus?.(event);
      return;
    }

    if (event.type === 'match_cycle') {
      handlers.onMatchCycle?.(event);
    }
  }

  function scheduleReconnect() {
    if (closedByUser) return;
    reconnectAttempt += 1;
    // Cap at 30s with full jitter to avoid thundering-herd reconnect storms.
    const baseDelay = Math.min(30000, 500 * 2 ** (reconnectAttempt - 1));
    const jittered = Math.round(baseDelay * (0.3 + Math.random() * 0.7));
    updateStatus('reconnecting');
    reconnectTimer = window.setTimeout(connect, jittered);
  }

  function connect() {
    if (closedByUser) return;
    updateStatus(hasConnectedOnce ? 'reconnecting' : 'connecting');

    const url = buildWsUrl(matchId, lastReceivedSeq);
    const ws = new WebSocket(url);
    socket = ws;

    ws.onopen = () => {
      const isReconnect = hasConnectedOnce;
      hasConnectedOnce = true;
      reconnectAttempt = 0;
      updateStatus('connected');
      if (isReconnect) {
        void backfillFromRest({ refreshRecentCommentary: true });
      }
    };

    ws.onmessage = (msgEvent) => {
      handleMessage(msgEvent.data);
    };

    ws.onclose = () => {
      if (socket === ws) {
        socket = null;
      }
      if (!closedByUser) {
        scheduleReconnect();
      }
    };

    ws.onerror = () => {
      // onclose handles scheduling reconnect cleanly.
    };
  }

  connect();

  return {
    getLastSeq: () => lastReceivedSeq,
    setLastSeq: (seq) => advanceSeq(seq),
    reconnectNow: () => {
      if (reconnectTimer) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (socket) {
        socket.close();
      } else {
        connect();
      }
    },
    close: () => {
      closedByUser = true;
      if (reconnectTimer) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (socket) {
        socket.close(1000, 'Client closed');
        socket = null;
      }
      updateStatus('closed');
    },
  };
}

export function getStoredLastSeq(matchId) {
  return readStoredSeq(matchId);
}
