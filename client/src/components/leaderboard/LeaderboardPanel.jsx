import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../../api/client.js';
import { EmptyState, ErrorBanner } from '../common/Feedback.jsx';

export function LeaderboardPanel({ matchId = 'demo', refreshSignal = 0 }) {
  const [data, setData] = useState({ entries: [], cycle: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const { data: res } = await apiClient.get(
        `/matches/${encodeURIComponent(matchId)}/leaderboard`
      );
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (loading) return <p className="py-6 text-xs text-muted">Loading standings...</p>;

  if (data.entries.length === 0) {
    return (
      <EmptyState
        title="No scored predictions yet"
        description={`Standings for cycle ${data.cycle || 1} update as soon as predicted overs finish.`}
      />
    );
  }

  return (
    <div className="overflow-x-auto">
      <div className="mb-2 flex items-center justify-between text-xs text-muted">
        <span>Cycle {data.cycle} standings</span>
        <span>Exact 10 · Adjacent 3 · Ties by correct, accuracy</span>
      </div>
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-rule text-[11px] uppercase tracking-wider text-muted">
            <th className="py-2 text-left font-medium">Rank</th>
            <th className="py-2 text-left font-medium">Player</th>
            <th className="py-2 text-right font-medium">Pts</th>
            <th className="py-2 text-right font-medium">Correct</th>
            <th className="py-2 text-right font-medium">Total</th>
            <th className="py-2 text-right font-medium">Acc</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule tabular">
          {data.entries.map((entry) => (
            <tr
              key={entry.userId}
              className={entry.isCurrentUser ? 'bg-accent/10' : 'hover:bg-surface/40'}
            >
              <td className="py-2.5 font-score text-base font-bold text-ink">#{entry.rank}</td>
              <td className="py-2.5 font-medium text-ink">
                {entry.name}
                {entry.isCurrentUser ? (
                  <span className="ml-2 rounded-sm border border-accent/50 px-1 py-px text-[10px] uppercase text-accent">
                    You
                  </span>
                ) : null}
              </td>
              <td className="py-2.5 text-right font-score text-base font-bold text-ink">
                {entry.points}
              </td>
              <td className="py-2.5 text-right text-success">{entry.correct}</td>
              <td className="py-2.5 text-right text-muted">{entry.total}</td>
              <td className="py-2.5 text-right text-muted">{entry.accuracy}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
