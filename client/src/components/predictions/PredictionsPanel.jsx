import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Lock } from 'lucide-react';
import { apiClient } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { EmptyState, ErrorBanner } from '../common/Feedback.jsx';

const BUCKETS = [
  { id: '0-5', label: '0–5 runs' },
  { id: '6-10', label: '6–10 runs' },
  { id: '11+', label: '11+ runs' },
];

export function PredictionsPanel({
  matchId = 'demo',
  scoreboard,
  compact = false,
  refreshSignal = 0,
}) {
  const { user } = useAuth();
  const [data, setData] = useState({ predictions: [], summary: null, cycle: null });
  const [selectedBucket, setSelectedBucket] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const fetchMyPredictions = useCallback(async () => {
    if (!user) return;
    try {
      const { data: res } = await apiClient.get(
        `/matches/${encodeURIComponent(matchId)}/predictions/me`
      );
      setData(res);
    } catch (err) {
      setError(err.message);
    }
  }, [matchId, user]);

  useEffect(() => {
    void fetchMyPredictions();
  }, [fetchMyPredictions, refreshSignal, scoreboard?.cycle, scoreboard?.lastStartedOver]);

  const currentInnings = scoreboard?.currentInnings || 1;
  const lastStartedOver = scoreboard?.lastStartedOver || 0;
  const nextOver = Math.min(20, lastStartedOver + 1);
  const isCompleted = scoreboard?.status === 'completed';
  const closedByAdmin = scoreboard?.predictionsOpen === false;
  const canPredictOver =
    !closedByAdmin && !isCompleted && nextOver > lastStartedOver && lastStartedOver < 20;

  const existingForNext = data.predictions.find(
    (p) => p.innings === currentInnings && p.over === nextOver
  );

  async function submitPrediction() {
    if (!selectedBucket || !canPredictOver) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await apiClient.post(`/matches/${encodeURIComponent(matchId)}/predictions`, {
        innings: currentInnings,
        over: nextOver,
        bucket: selectedBucket,
      });
      setNotice(`Locked in ${selectedBucket} for over ${nextOver}.`);
      setSelectedBucket(null);
      await fetchMyPredictions();
    } catch (err) {
      setError(err.message);
      await fetchMyPredictions();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded border border-rule bg-surface/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-score text-lg font-bold uppercase tracking-wide text-ink">
              {closedByAdmin
                ? 'Predictions closed'
                : canPredictOver
                  ? `Over ${nextOver} · Innings ${currentInnings}`
                  : isCompleted
                    ? 'Cycle complete'
                    : 'All overs started'}
            </p>
            <p className="text-xs text-muted">
              {closedByAdmin
                ? scoreboard?.predictionsClosedReason ||
                  'Predictions are paused by the match admin.'
                : canPredictOver
                  ? `Locks on the first delivery of over ${nextOver} (legal or extra).`
                  : 'New predictions open when the next innings or cycle begins.'}
            </p>
          </div>
          {existingForNext ? (
            <span className="inline-flex items-center gap-1 rounded-sm border border-success/50 bg-success/15 px-2 py-0.5 text-xs font-medium text-success">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Picked {existingForNext.bucket}
            </span>
          ) : !canPredictOver ? (
            <span className="inline-flex items-center gap-1 rounded-sm border border-wicket/40 bg-wicket/10 px-2 py-0.5 text-xs font-medium text-wicket">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              {closedByAdmin ? 'Closed by admin' : 'Closed'}
            </span>
          ) : null}
        </div>

        {!user ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-3 text-xs text-muted">
            <span>Sign in to submit over predictions and appear on the leaderboard.</span>
            <Link
              to="/login"
              className="rounded-sm bg-accent px-3 py-1 font-semibold text-canvas hover:opacity-90"
            >
              Sign in
            </Link>
          </div>
        ) : existingForNext ? (
          <p className="mt-3 border-t border-rule pt-3 text-xs text-muted">
            Prediction saved for innings {currentInnings} over {nextOver}:{' '}
            <strong className="text-ink">{existingForNext.bucket}</strong>. Exact hit earns 10 pts,
            adjacent bucket earns 3 pts.
          </p>
        ) : canPredictOver ? (
          <div className="mt-3 space-y-3 border-t border-rule pt-3">
            <div className="grid grid-cols-3 gap-2">
              {BUCKETS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelectedBucket(b.id)}
                  className={`rounded-sm border px-2 py-2 text-center font-score text-base font-semibold transition-colors ${
                    selectedBucket === b.id
                      ? 'border-accent bg-accent/15 text-accent'
                      : 'border-rule bg-secondary text-ink hover:border-muted'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={!selectedBucket || submitting}
              onClick={submitPrediction}
              className="w-full rounded-sm bg-accent py-2 text-xs font-semibold uppercase tracking-wider text-canvas hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting ? 'Submitting...' : `Confirm over ${nextOver} prediction`}
            </button>
          </div>
        ) : null}

        {notice ? (
          <p role="status" className="mt-2 text-xs font-medium text-success">
            {notice}
          </p>
        ) : null}
        {error ? (
          <div className="mt-2">
            <ErrorBanner message={error} />
          </div>
        ) : null}
      </div>

      {!compact && user ? (
        <div className="space-y-3">
          {data.summary ? (
            <div className="grid grid-cols-4 gap-2 border-y border-rule py-3 text-center tabular">
              <div>
                <p className="text-[11px] uppercase text-muted">Points</p>
                <p className="font-score text-xl font-bold text-ink">{data.summary.totalPoints}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase text-muted">Correct</p>
                <p className="font-score text-xl font-bold text-success">{data.summary.correct}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase text-muted">Pending</p>
                <p className="font-score text-xl font-bold text-accent">{data.summary.pending}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase text-muted">Accuracy</p>
                <p className="font-score text-xl font-bold text-ink">{data.summary.accuracy}%</p>
              </div>
            </div>
          ) : null}

          {data.predictions.length === 0 ? (
            <EmptyState
              title="No predictions yet this cycle"
              description="Exact match: 10 points · Adjacent bucket: 3 points · Incomplete over: void."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-rule text-[11px] uppercase tracking-wider text-muted">
                    <th className="py-2 text-left font-medium">Over</th>
                    <th className="py-2 text-left font-medium">Pick</th>
                    <th className="py-2 text-right font-medium">Actual</th>
                    <th className="py-2 text-left pl-4 font-medium">Status</th>
                    <th className="py-2 text-right font-medium">Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule tabular">
                  {data.predictions.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 text-ink">
                        Inn {p.innings} · Ov {p.over}
                      </td>
                      <td className="py-2 font-medium text-ink">{p.bucket}</td>
                      <td className="py-2 text-right text-muted">
                        {p.actualRuns !== null ? `${p.actualRuns} (${p.actualBucket})` : '—'}
                      </td>
                      <td className="py-2 pl-4 capitalize text-muted">{p.status}</td>
                      <td
                        className={`py-2 text-right font-semibold ${
                          p.points === 10
                            ? 'text-success'
                            : p.points === 3
                              ? 'text-boundary'
                              : 'text-muted'
                        }`}
                      >
                        {p.status === 'scored' ? `+${p.points}` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
