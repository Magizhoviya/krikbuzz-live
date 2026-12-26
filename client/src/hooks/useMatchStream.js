import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from '../api/client.js';
import { createMatchSocket, getStoredLastSeq } from '../services/wsService.js';

function mergeBallsDescending(existing, incoming, cap = 200) {
  const byId = new Map();
  for (const ball of existing) {
    byId.set(ball.id || `seq-${ball.seq}`, ball);
  }
  for (const ball of incoming) {
    byId.set(ball.id || `seq-${ball.seq}`, ball);
  }
  return Array.from(byId.values())
    .sort((a, b) => b.seq - a.seq)
    .slice(0, cap);
}

export function useMatchStream(
  matchId = 'demo',
  {
    onChatMessage,
    onChatMessageHidden,
    onUserModerationUpdated,
    onPredictionResults,
    authToken,
  } = {}
) {
  const [scoreboard, setScoreboard] = useState(null);
  const [scorecard, setScorecard] = useState(null);
  const [innings, setInnings] = useState([]);
  const [balls, setBalls] = useState([]);
  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const [reconnectCount, setReconnectCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastEvent, setLastEvent] = useState(null);
  const [announcement, setAnnouncement] = useState('');
  const hadConnectedRef = useRef(false);

  const callbacksRef = useRef({
    onChatMessage,
    onChatMessageHidden,
    onUserModerationUpdated,
    onPredictionResults,
  });
  callbacksRef.current = {
    onChatMessage,
    onChatMessageHidden,
    onUserModerationUpdated,
    onPredictionResults,
  };

  const socketRef = useRef(null);

  const refreshScorecard = useCallback(async () => {
    try {
      const { data } = await apiClient.get(`/matches/${encodeURIComponent(matchId)}/scorecard`);
      setScorecard(data);
      if (data?.innings) {
        setInnings(data.innings);
      }
      if (data?.scoreboard) {
        setScoreboard(data.scoreboard);
      }
    } catch {
      // Non-fatal; primary stream keeps updating scoreboard.
    }
  }, [matchId]);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [{ data: matchData }, { data: scorecardData }] = await Promise.all([
        apiClient.get(`/matches/${encodeURIComponent(matchId)}`),
        apiClient.get(`/matches/${encodeURIComponent(matchId)}/scorecard`),
      ]);
      const match = matchData.match;
      setScoreboard(match);
      setScorecard(scorecardData);
      setInnings(scorecardData.innings || []);

      const storedSeq = getStoredLastSeq(matchId);
      const snapshotSeq = match.lastSeq || 0;
      const recentSince = Math.max(0, snapshotSeq - 30);
      const fetchSince =
        storedSeq > 0 && storedSeq < snapshotSeq ? Math.min(storedSeq, recentSince) : recentSince;

      const { data: ballsData } = await apiClient.get(
        `/matches/${encodeURIComponent(matchId)}/balls`,
        { params: { since: fetchSince } }
      );
      const initialBalls = Array.isArray(ballsData?.balls) ? ballsData.balls : [];
      setBalls(mergeBallsDescending([], initialBalls));

      return snapshotSeq;
    } catch (err) {
      setError(err.message || 'Unable to load match data.');
      return null;
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      const snapshotSeq = await loadSnapshot();
      if (cancelled || snapshotSeq === null) return;

      socketRef.current = createMatchSocket({
        matchId,
        initialSeq: snapshotSeq,
        handlers: {
          onStatusChange: (status) => {
            if (cancelled) return;
            setConnectionStatus(status);
            if (status === 'connected') {
              if (hadConnectedRef.current) {
                setReconnectCount((c) => c + 1);
              }
              hadConnectedRef.current = true;
            }
          },
          onScoreboardSync: (synced) => {
            if (!cancelled) setScoreboard(synced);
          },
          onBall: (ball, nextScoreboard, meta) => {
            if (cancelled) return;
            setBalls((prev) => mergeBallsDescending(prev, [ball]));
            if (nextScoreboard) {
              setScoreboard(nextScoreboard);
            }
            if (!meta?.replayed && !meta?.backfilled) {
              const kind = ball.wicket
                ? 'wicket'
                : ball.runs === 6
                  ? 'six'
                  : ball.runs === 4
                    ? 'four'
                    : 'ball';
              setLastEvent({ kind, seq: ball.seq, token: ball.displayToken, at: Date.now() });
              const scoreStr = ball.scoreAfter
                ? `${ball.scoreAfter.runs}/${ball.scoreAfter.wickets} in ${ball.scoreAfter.overText} overs.`
                : '';
              setAnnouncement(
                `${ball.wicket ? 'Wicket. ' : ball.runs === 6 ? 'Six. ' : ball.runs === 4 ? 'Four. ' : ''}${ball.commentary} Score ${scoreStr}`
              );
              if (ball.wicket || ball.ballInOver === 6 || !nextScoreboard) {
                void refreshScorecard();
              }
            }
          },
          onCommentaryUpdate: (update) => {
            if (cancelled) return;
            setBalls((prev) =>
              prev.map((item) =>
                item.id === update.ballId || item.seq === update.seq
                  ? {
                      ...item,
                      commentary: update.commentary,
                      commentarySource: update.commentarySource || item.commentarySource,
                    }
                  : item
              )
            );
          },
          onChatMessage: (message) => {
            callbacksRef.current.onChatMessage?.(message);
          },
          onChatMessageHidden: (event) => {
            callbacksRef.current.onChatMessageHidden?.(event);
          },
          onUserModerationUpdated: (event) => {
            callbacksRef.current.onUserModerationUpdated?.(event);
          },
          onPredictionResults: (results) => {
            callbacksRef.current.onPredictionResults?.(results);
          },
          onPredictionsStatus: (statusEvent) => {
            if (cancelled) return;
            setScoreboard((prev) => {
              if (statusEvent.scoreboard) return statusEvent.scoreboard;
              if (!prev) return prev;
              return {
                ...prev,
                predictionsOpen: Boolean(statusEvent.predictionsOpen),
                predictionsClosedReason: statusEvent.predictionsClosedReason || null,
              };
            });
          },
          onMatchCycle: (event) => {
            if (cancelled) return;
            if (event.scoreboard) {
              setScoreboard(event.scoreboard);
            }
            setBalls([]);
            void refreshScorecard();
          },
          onError: (err) => {
            if (!cancelled) setError(err.message);
          },
        },
      });
    }

    void init();

    return () => {
      cancelled = true;
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [matchId, loadSnapshot, refreshScorecard, authToken]);

  return {
    scoreboard,
    scorecard,
    innings,
    balls,
    connectionStatus,
    reconnectCount,
    loading,
    error,
    lastEvent,
    announcement,
    retry: loadSnapshot,
    refreshScorecard,
  };
}
