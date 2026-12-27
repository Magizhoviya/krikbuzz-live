import { useCallback, useEffect, useState } from 'react';
import { Award, Trophy } from 'lucide-react';
import { apiClient } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { EmptyState, ErrorBanner } from '../common/Feedback.jsx';

function getInitials(name) {
  const parts = String(name || '?')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function AvatarBadge({ name, rank, isCurrentUser }) {
  const tone =
    rank === 1
      ? 'border-boundary/60 bg-boundary/15 text-boundary'
      : rank === 2
        ? 'border-accent/60 bg-accent/15 text-accent'
        : rank === 3
          ? 'border-rule bg-surface text-ink'
          : isCurrentUser
            ? 'border-accent/50 bg-accent/10 text-accent'
            : 'border-rule bg-surface text-muted';
  return (
    <span
      aria-hidden="true"
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border font-score text-sm font-bold tracking-wide ${tone}`}
    >
      {getInitials(name)}
    </span>
  );
}

function PodiumCard({ entry, featured = false }) {
  const borderClass =
    entry.rank === 1
      ? 'border-boundary/70 bg-secondary'
      : entry.rank === 2
        ? 'border-accent/50 bg-secondary'
        : 'border-rule bg-secondary';
  const rankColor =
    entry.rank === 1 ? 'text-boundary' : entry.rank === 2 ? 'text-accent' : 'text-muted';

  return (
    <article
      className={`flex flex-col justify-between rounded-md border p-4 ${borderClass} ${
        entry.isCurrentUser ? 'ring-1 ring-accent' : ''
      } ${featured ? 'md:py-5' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <AvatarBadge name={entry.name} rank={entry.rank} isCurrentUser={entry.isCurrentUser} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="t-body truncate font-semibold text-ink">{entry.name}</h3>
              {entry.isCurrentUser ? (
                <span className="rounded-sm border border-accent/50 px-1 py-px text-[11px] font-medium uppercase leading-none text-accent">
                  You
                </span>
              ) : null}
              {entry.role === 'admin' ? (
                <span className="rounded-sm border border-boundary/40 px-1 py-px text-[11px] font-medium uppercase leading-none text-boundary">
                  Admin
                </span>
              ) : null}
            </div>
            <p className="t-label tabular text-muted">
              {entry.matchesPlayed} {entry.matchesPlayed === 1 ? 'cycle' : 'cycles'} · {entry.total}{' '}
              {entry.total === 1 ? 'over' : 'overs'}
            </p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1 font-score text-2xl font-bold ${rankColor}`}
        >
          {entry.rank === 1 ? (
            <Trophy className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Award className="h-4 w-4" aria-hidden="true" />
          )}
          #{entry.rank}
        </span>
      </div>

      <div className="mt-4 flex items-end justify-between border-t border-rule pt-3 tabular">
        <div>
          <p className="t-label uppercase text-muted">Points</p>
          <p className="font-score text-3xl font-bold leading-none text-ink">{entry.points}</p>
        </div>
        <div className="text-right">
          <p className="t-label text-muted">
            <span className="font-semibold text-success">{entry.wins ?? entry.correct}W</span>
            {' / '}
            <span className="font-semibold text-wicket">{entry.losses ?? 0}L</span>
          </p>
          <p className="t-label mt-0.5 text-ink">{entry.winRate ?? entry.accuracy}% win rate</p>
        </div>
      </div>
    </article>
  );
}

export function LeaderboardPanel({ matchId = 'demo', refreshSignal = 0, cycleHint = null }) {
  const { user } = useAuth();
  const [scope, setScope] = useState('cycle');
  const [data, setData] = useState({
    entries: [],
    cycle: null,
    scope: 'cycle',
    hasAllTimeEntries: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const { data: res } = await apiClient.get(
        `/matches/${encodeURIComponent(matchId)}/leaderboard`,
        { params: { scope } }
      );
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [matchId, scope]);

  useEffect(() => {
    void load();
  }, [load, refreshSignal, cycleHint, user?.id]);

  const topThree = data.entries.slice(0, 3);
  const rest = data.entries.slice(3);
  // Desktop podium order: #2 left, #1 centre, #3 right.
  const orderedPodium = topThree.length === 3 ? [topThree[1], topThree[0], topThree[2]] : topThree;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-3">
        <div
          role="tablist"
          aria-label="Leaderboard scope"
          className="inline-flex rounded-sm border border-rule bg-secondary p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'cycle'}
            onClick={() => {
              setLoading(true);
              setScope('cycle');
            }}
            className={`t-control min-h-[38px] rounded-sm px-3 font-semibold transition-colors ${
              scope === 'cycle' ? 'bg-accent text-canvas' : 'text-muted hover:text-ink'
            }`}
          >
            Cycle {data.cycle || cycleHint || 1}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'all'}
            onClick={() => {
              setLoading(true);
              setScope('all');
            }}
            className={`t-control min-h-[38px] rounded-sm px-3 font-semibold transition-colors ${
              scope === 'all' ? 'bg-accent text-canvas' : 'text-muted hover:text-ink'
            }`}
          >
            All-time
          </button>
        </div>

        <p className="t-label text-muted">
          Exact 10 pts · Adjacent 3 pts · Miss 0 pts · Ties by exact, accuracy
        </p>
      </div>

      {error ? (
        <ErrorBanner message={error} onRetry={load} />
      ) : loading ? (
        <p className="t-secondary py-6 text-muted">Loading standings...</p>
      ) : data.entries.length === 0 ? (
        <div className="space-y-3">
          <EmptyState
            title="No scored predictions yet"
            description={
              scope === 'cycle'
                ? `Standings for cycle ${data.cycle || 1} update as soon as predicted overs finish.`
                : 'Make a prediction on an upcoming over to appear on the standings.'
            }
          />
          {scope === 'cycle' && data.hasAllTimeEntries ? (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setScope('all');
                }}
                className="t-control min-h-[44px] rounded-sm border border-accent/60 bg-accent/10 px-4 font-semibold text-accent hover:bg-accent/20"
              >
                View all-time standings
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-6">
          <section aria-label="Top performers" className="grid gap-3 md:grid-cols-3 md:items-end">
            {orderedPodium.map((entry) => (
              <PodiumCard key={entry.userId} entry={entry} featured={entry.rank === 1} />
            ))}
          </section>

          {rest.length > 0 ? (
            <div className="overflow-x-auto border-t border-rule pt-3">
              <table className="w-full min-w-[560px] border-collapse text-sm">
                <thead>
                  <tr className="t-label border-b border-rule uppercase tracking-wider text-muted">
                    <th className="py-2 text-left font-medium">Rank</th>
                    <th className="py-2 text-left font-medium">Player</th>
                    <th className="py-2 text-right font-medium">Pts</th>
                    <th className="py-2 text-right font-medium">Cycles</th>
                    <th className="py-2 text-right font-medium">Overs</th>
                    <th className="py-2 text-right font-medium">W</th>
                    <th className="py-2 text-right font-medium">L</th>
                    <th className="py-2 text-right font-medium">Win %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule tabular">
                  {rest.map((entry) => (
                    <tr
                      key={entry.userId}
                      className={entry.isCurrentUser ? 'bg-accent/10' : 'hover:bg-surface/40'}
                    >
                      <td className="py-2.5 font-score text-lg font-bold text-ink">
                        #{entry.rank}
                      </td>
                      <td className="py-2.5">
                        <div className="flex items-center gap-2.5">
                          <AvatarBadge
                            name={entry.name}
                            rank={entry.rank}
                            isCurrentUser={entry.isCurrentUser}
                          />
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-ink">{entry.name}</span>
                            {entry.isCurrentUser ? (
                              <span className="rounded-sm border border-accent/50 px-1 py-px text-[11px] font-medium uppercase leading-none text-accent">
                                You
                              </span>
                            ) : null}
                            {entry.role === 'admin' ? (
                              <span className="rounded-sm border border-boundary/40 px-1 py-px text-[11px] font-medium uppercase leading-none text-boundary">
                                Admin
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 text-right font-score text-lg font-bold text-ink">
                        {entry.points}
                      </td>
                      <td className="py-2.5 text-right text-muted">{entry.matchesPlayed}</td>
                      <td className="py-2.5 text-right text-muted">{entry.total}</td>
                      <td className="py-2.5 text-right font-medium text-success">
                        {entry.wins ?? entry.correct}
                      </td>
                      <td className="py-2.5 text-right text-wicket">{entry.losses ?? 0}</td>
                      <td className="py-2.5 text-right text-ink">
                        {entry.winRate ?? entry.accuracy}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
