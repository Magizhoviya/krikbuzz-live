import { useCallback, useEffect, useState } from 'react';
import { Play, RotateCw, Square, StepForward } from 'lucide-react';
import { apiClient } from '../api/client.js';
import { AppShell } from '../components/layout/AppShell.jsx';
import { BallToken } from '../components/common/BallToken.jsx';
import { EmptyState, ErrorBanner } from '../components/common/Feedback.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function AdminPage() {
  const { user } = useAuth();
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = useCallback(async () => {
    if (!user || user.role !== 'admin') {
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const { data } = await apiClient.get('/admin/overview');
      setOverview(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
    if (user?.role !== 'admin') return undefined;
    const timer = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(timer);
  }, [load, user?.role]);

  async function runAction(label, path) {
    setBusyAction(label);
    setError(null);
    setNotice(null);
    try {
      const { data } = await apiClient.post(path);
      setNotice(data.accepted ? `${label} command sent.` : data.reason || `${label} unavailable.`);
      window.setTimeout(() => void load(), 400);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl px-4 py-6">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-4">
          <div>
            <h1 className="font-score text-3xl font-bold uppercase tracking-wide text-ink">
              Admin Controls
            </h1>
            <p className="mt-1 text-xs text-muted">
              Simulator worker lease, event bus, WebSocket clients, and moderation health.
            </p>
          </div>
          {user?.role === 'admin' ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => void runAction('Start', '/admin/simulator/start')}
                className="inline-flex items-center gap-1.5 rounded-sm bg-success px-3 py-1.5 text-xs font-semibold text-canvas hover:opacity-90 disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Start
              </button>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => void runAction('Stop', '/admin/simulator/stop')}
                className="inline-flex items-center gap-1.5 rounded-sm border border-wicket/50 bg-wicket/15 px-3 py-1.5 text-xs font-semibold text-wicket hover:bg-wicket/25 disabled:opacity-40"
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                Stop
              </button>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => void runAction('Simulate 1 ball', '/matches/demo/simulate')}
                className="inline-flex items-center gap-1.5 rounded-sm bg-accent px-3 py-1.5 text-xs font-semibold text-canvas hover:opacity-90 disabled:opacity-40"
              >
                <StepForward className="h-3.5 w-3.5" aria-hidden="true" />
                Simulate 1 ball
              </button>
              <button
                type="button"
                onClick={() => void load()}
                aria-label="Refresh admin stats"
                className="inline-flex items-center rounded-sm border border-rule bg-secondary p-1.5 text-muted hover:text-ink"
              >
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </header>

        {!user || user.role !== 'admin' ? (
          <EmptyState
            title="Admin access required"
            description="Sign in with the seeded admin account to inspect runtime metrics and control the simulator."
          />
        ) : loading && !overview ? (
          <p className="text-xs text-muted">Loading admin overview...</p>
        ) : (
          <div className="space-y-6">
            {notice ? (
              <p role="status" className="text-xs font-medium text-success">
                {notice}
              </p>
            ) : null}
            {error ? <ErrorBanner message={error} onRetry={load} /> : null}

            {overview ? (
              <>
                <div className="grid grid-cols-2 gap-4 border-b border-rule pb-5 tabular sm:grid-cols-3 lg:grid-cols-6">
                  <div>
                    <p className="text-[11px] uppercase text-muted">Simulator</p>
                    <p
                      className={`font-score text-2xl font-bold uppercase ${
                        overview.simulator.running ? 'text-success' : 'text-boundary'
                      }`}
                    >
                      {overview.simulator.running ? 'Running' : 'Stopped'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase text-muted">WS Clients</p>
                    <p className="font-score text-2xl font-bold text-ink">
                      {overview.websocket.totalClients}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase text-muted">Total balls</p>
                    <p className="font-score text-2xl font-bold text-ink">
                      {overview.counts.totalBallsAllCycles}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase text-muted">Users</p>
                    <p className="font-score text-2xl font-bold text-ink">
                      {overview.counts.users}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase text-muted">Event bus</p>
                    <p className="font-score text-2xl font-bold uppercase text-accent">
                      {overview.eventBus.adapter}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase text-muted">Moderation</p>
                    <p
                      className={`font-score text-2xl font-bold uppercase ${
                        overview.moderation.lastStatus === 'unavailable'
                          ? 'text-wicket'
                          : 'text-success'
                      }`}
                    >
                      {overview.moderation.lastStatus}
                    </p>
                  </div>
                </div>

                <div className="grid gap-6 md:grid-cols-2">
                  <div className="border-b border-rule pb-4 text-xs tabular md:border-b-0">
                    <h2 className="mb-2 font-score text-base font-bold uppercase tracking-wide text-muted">
                      Worker lease
                    </h2>
                    <dl className="space-y-1.5">
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted">Owner</dt>
                        <dd className="truncate font-mono text-ink">
                          {overview.simulator.lease?.ownerId || 'None'}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted">Fencing token</dt>
                        <dd className="text-ink">
                          {overview.simulator.lease?.fencingToken ?? '—'}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted">Lease active</dt>
                        <dd className="text-ink">
                          {overview.simulator.lease?.active ? 'Yes' : 'No'}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted">Current cycle</dt>
                        <dd className="text-ink">
                          Cycle {overview.match?.cycle ?? 1} ({overview.counts.currentCycleBalls}{' '}
                          balls)
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="text-xs tabular">
                    <h2 className="mb-2 font-score text-base font-bold uppercase tracking-wide text-muted">
                      AI & moderation counters
                    </h2>
                    <dl className="space-y-1.5">
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted">Chat approved / blocked</dt>
                        <dd className="text-ink">
                          {overview.moderation.approvedCount} / {overview.moderation.blockedCount}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted">Moderation outages (fail-closed)</dt>
                        <dd className="text-ink">{overview.moderation.outageCount}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted">Commentary AI / fallback</dt>
                        <dd className="text-ink">
                          {overview.commentary?.generatedCount ?? 0} /{' '}
                          {overview.commentary?.fallbackCount ?? 0}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted">Commentary dropped / rate-limited</dt>
                        <dd className="text-ink">
                          {overview.commentary?.droppedQueueCount ?? 0} /{' '}
                          {overview.commentary?.rateLimitedCount ?? 0}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>

                <div className="overflow-x-auto border-t border-rule pt-4">
                  <h2 className="mb-2 font-score text-base font-bold uppercase tracking-wide text-muted">
                    Recent match activity
                  </h2>
                  <table className="w-full min-w-[520px] border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-rule text-[11px] uppercase tracking-wider text-muted">
                        <th className="py-2 text-left font-medium">Seq</th>
                        <th className="py-2 text-left font-medium">Cycle / Inn / Ov</th>
                        <th className="py-2 text-left font-medium">Event</th>
                        <th className="py-2 text-left font-medium">Source</th>
                        <th className="py-2 text-left font-medium">Commentary</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rule tabular">
                      {overview.recentActivity.map((item) => (
                        <tr key={item.id}>
                          <td className="py-2 text-ink">#{item.seq}</td>
                          <td className="py-2 text-muted">
                            C{item.cycle} · I{item.innings} · {item.over - 1}.{item.ballInOver}
                          </td>
                          <td className="py-2">
                            <BallToken token={item.displayToken} />
                          </td>
                          <td className="py-2 uppercase text-muted">{item.commentarySource}</td>
                          <td className="max-w-md truncate py-2 text-ink">{item.commentary}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
          </div>
        )}
      </div>
    </AppShell>
  );
}
