import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  Lock,
  Play,
  RotateCw,
  Search,
  ShieldAlert,
  Square,
  StepForward,
  Unlock,
  X,
} from 'lucide-react';
import { apiClient } from '../api/client.js';
import { AppShell } from '../components/layout/AppShell.jsx';
import { BallToken } from '../components/common/BallToken.jsx';
import { EmptyState, ErrorBanner } from '../components/common/Feedback.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const ADMIN_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'users', label: 'Users' },
  { id: 'reports', label: 'Reports' },
  { id: 'audit', label: 'Audit log' },
];

const MUTE_DURATIONS = [
  { value: '10m', label: '10 minutes' },
  { value: '1h', label: '1 hour' },
  { value: '24h', label: '24 hours' },
  { value: '7d', label: '7 days' },
];

function ModerationBadge({ status }) {
  if (status === 'banned') {
    return (
      <span className="t-label inline-flex rounded-sm border border-wicket/50 bg-wicket/15 px-2 py-0.5 font-medium uppercase text-wicket">
        Banned
      </span>
    );
  }
  if (status === 'muted') {
    return (
      <span className="t-label inline-flex rounded-sm border border-boundary/50 bg-boundary/15 px-2 py-0.5 font-medium uppercase text-boundary">
        Muted
      </span>
    );
  }
  return (
    <span className="t-label inline-flex rounded-sm border border-success/40 bg-success/10 px-2 py-0.5 font-medium uppercase text-success">
      Active
    </span>
  );
}

export function AdminPage() {
  const { user, loading: authLoading, sessionExpired } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [activeTab, setActiveTab] = useState('overview');

  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState('all');
  const [selectedUserDetail, setSelectedUserDetail] = useState(null);

  const [reports, setReports] = useState([]);
  const [reportFilter, setReportFilter] = useState('open');
  const [auditActions, setAuditActions] = useState([]);

  const [confirmModal, setConfirmModal] = useState(null);
  const [reason, setReason] = useState('');
  const [duration, setDuration] = useState('1h');
  const [closePredReason, setClosePredReason] = useState('');

  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const loadOverview = useCallback(async () => {
    if (!isAdmin) return;
    const { data } = await apiClient.get('/admin/overview');
    setOverview(data);
  }, [isAdmin]);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    const { data } = await apiClient.get('/admin/users', {
      params: { search: userSearch, status: userStatusFilter },
    });
    setUsers(data.users || []);
  }, [isAdmin, userSearch, userStatusFilter]);

  const loadReports = useCallback(async () => {
    if (!isAdmin) return;
    const { data } = await apiClient.get('/admin/reports', {
      params: { status: reportFilter },
    });
    setReports(data.reports || []);
  }, [isAdmin, reportFilter]);

  const loadAudit = useCallback(async () => {
    if (!isAdmin) return;
    const { data } = await apiClient.get('/admin/moderation');
    setAuditActions(data.actions || []);
  }, [isAdmin]);

  const loadActiveTab = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setError(null);
    try {
      if (activeTab === 'overview') await loadOverview();
      else if (activeTab === 'users') await loadUsers();
      else if (activeTab === 'reports') await loadReports();
      else if (activeTab === 'audit') await loadAudit();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [activeTab, isAdmin, loadAudit, loadOverview, loadReports, loadUsers]);

  useEffect(() => {
    void loadActiveTab();
  }, [loadActiveTab]);

  useEffect(() => {
    if (!isAdmin || activeTab !== 'overview') return undefined;
    const timer = window.setInterval(() => void loadOverview().catch(() => {}), 5000);
    return () => window.clearInterval(timer);
  }, [activeTab, isAdmin, loadOverview]);

  async function openUserDetail(userId) {
    setError(null);
    try {
      const { data } = await apiClient.get(`/admin/users/${encodeURIComponent(userId)}`);
      setSelectedUserDetail(data);
    } catch (err) {
      setError(err.message);
    }
  }

  async function runSimulatorAction(label, path) {
    setBusyAction(label);
    setError(null);
    setNotice(null);
    try {
      const { data } = await apiClient.post(path, { matchId: 'demo' });
      setNotice(data.accepted ? `${label} command sent.` : data.reason || `${label} unavailable.`);
      window.setTimeout(() => void loadOverview().catch(() => {}), 400);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  }

  async function togglePredictions(open) {
    setBusyAction('predictions');
    setError(null);
    setNotice(null);
    try {
      await apiClient.post('/admin/predictions/status', {
        matchId: 'demo',
        open,
        reason: open ? undefined : closePredReason.trim() || 'Predictions paused by match admin.',
      });
      setNotice(open ? 'Predictions opened for fans.' : 'Predictions closed for fans.');
      if (open) setClosePredReason('');
      await loadOverview();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  }

  function startModerationConfirm(modal) {
    setConfirmModal(modal);
    setReason('');
    setDuration('1h');
    setError(null);
    setNotice(null);
  }

  async function submitModerationConfirm(e) {
    e.preventDefault();
    if (!confirmModal) return;
    const cleanReason = reason.trim();
    if (cleanReason.length < 3) {
      setError('Enter a reason of at least 3 characters.');
      return;
    }

    setBusyAction('confirm');
    setError(null);
    setNotice(null);
    try {
      if (confirmModal.type === 'user') {
        const body =
          confirmModal.action === 'mute'
            ? { reason: cleanReason, duration }
            : { reason: cleanReason };
        await apiClient.post(
          `/admin/users/${encodeURIComponent(confirmModal.targetId)}/${confirmModal.action}`,
          body
        );
        setNotice(`${confirmModal.action.toUpperCase()} applied to ${confirmModal.targetLabel}.`);
        await loadUsers();
        if (selectedUserDetail?.user?.id === confirmModal.targetId) {
          await openUserDetail(confirmModal.targetId);
        }
      } else if (confirmModal.type === 'hide_message') {
        await apiClient.post(`/admin/messages/${encodeURIComponent(confirmModal.targetId)}/hide`, {
          reason: cleanReason,
        });
        setNotice('Message hidden from all views.');
        if (selectedUserDetail?.user?.id) {
          await openUserDetail(selectedUserDetail.user.id);
        }
      } else if (confirmModal.type === 'report') {
        await apiClient.post(`/admin/reports/${encodeURIComponent(confirmModal.targetId)}/action`, {
          decision: confirmModal.decision,
          reason: cleanReason,
          duration: confirmModal.decision === 'mute' ? duration : undefined,
        });
        setNotice(`Report resolved (${confirmModal.decision.replace('_', ' ')}).`);
        await loadReports();
      }
      setConfirmModal(null);
      setReason('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  }

  if (authLoading) {
    return (
      <AppShell>
        <div className="mx-auto max-w-6xl px-4 py-12">
          <p className="t-secondary text-muted">Checking admin session...</p>
        </div>
      </AppShell>
    );
  }

  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: '/admin', reason: sessionExpired ? 'expired' : undefined }}
      />
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl px-4 py-6">
        <header className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-4">
          <div>
            <h1 className="t-page font-score font-bold uppercase tracking-wide text-ink">
              Admin Console
            </h1>
            <p className="t-secondary mt-1 text-muted">
              Simulator controls, user moderation, reported messages, and append-only audit history.
            </p>
          </div>
          {isAdmin && activeTab === 'overview' ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => void runSimulatorAction('Start', '/admin/simulator/start')}
                className="t-control inline-flex min-h-[44px] items-center gap-1.5 rounded-sm bg-success px-3.5 font-semibold text-canvas hover:opacity-90 disabled:opacity-40"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                Start
              </button>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => void runSimulatorAction('Stop', '/admin/simulator/stop')}
                className="t-control inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border border-wicket/50 bg-wicket/15 px-3.5 font-semibold text-wicket hover:bg-wicket/25 disabled:opacity-40"
              >
                <Square className="h-4 w-4" aria-hidden="true" />
                Stop
              </button>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => void runSimulatorAction('Simulate 1 ball', '/matches/demo/simulate')}
                className="t-control inline-flex min-h-[44px] items-center gap-1.5 rounded-sm bg-accent px-3.5 font-semibold text-canvas hover:opacity-90 disabled:opacity-40"
              >
                <StepForward className="h-4 w-4" aria-hidden="true" />
                Simulate 1 ball
              </button>
              <button
                type="button"
                onClick={() => void loadActiveTab()}
                aria-label="Refresh admin data"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-sm border border-rule bg-secondary text-muted hover:text-ink"
              >
                <RotateCw className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </header>

        {!isAdmin ? (
          <div
            role="alert"
            className="rounded border border-wicket/50 bg-wicket/10 px-5 py-6 text-ink"
          >
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-wicket" aria-hidden="true" />
              <div className="space-y-2">
                <h2 className="t-card font-semibold text-wicket">Access denied (403)</h2>
                <p className="t-secondary text-muted">
                  Your account ({user.email}) has the <strong className="text-ink">fan</strong>{' '}
                  role. Admin privileges are required to view simulator controls, user records, and
                  moderation logs.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Link
                    to="/admin/login"
                    className="t-control inline-flex min-h-[44px] items-center rounded-sm bg-accent px-4 font-semibold text-canvas hover:opacity-90"
                  >
                    Admin sign in
                  </Link>
                  <Link
                    to="/match/demo"
                    className="t-control inline-flex min-h-[44px] items-center rounded-sm border border-rule bg-secondary px-4 font-medium text-ink hover:border-accent/60"
                  >
                    Back to Match Centre
                  </Link>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div
              role="tablist"
              aria-label="Admin sections"
              className="flex overflow-x-auto border-b border-rule"
            >
              {ADMIN_TABS.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`t-control min-h-[44px] shrink-0 border-b-2 px-4 font-semibold transition-colors ${
                      selected
                        ? 'border-accent text-accent'
                        : 'border-transparent text-muted hover:text-ink'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {notice ? (
              <p role="status" className="t-secondary font-medium text-success">
                {notice}
              </p>
            ) : null}
            {error ? <ErrorBanner message={error} onRetry={loadActiveTab} /> : null}

            {confirmModal ? (
              <form
                onSubmit={submitModerationConfirm}
                className="space-y-3 rounded border border-boundary/50 bg-surface p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="t-card font-semibold text-ink">
                      Confirm action: {confirmModal.title}
                    </h2>
                    <p className="t-secondary text-muted">{confirmModal.targetLabel}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfirmModal(null)}
                    aria-label="Close confirmation"
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-sm border border-rule text-muted hover:text-ink"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {confirmModal.action === 'mute' || confirmModal.decision === 'mute' ? (
                  <div>
                    <label htmlFor="admin-mute-duration" className="t-label block text-muted">
                      Mute duration
                    </label>
                    <select
                      id="admin-mute-duration"
                      value={duration}
                      onChange={(e) => setDuration(e.target.value)}
                      className="t-control mt-1 min-h-[44px] w-full rounded-sm border border-rule bg-secondary px-3 text-ink"
                    >
                      {MUTE_DURATIONS.map((d) => (
                        <option key={d.value} value={d.value}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}

                <div>
                  <label htmlFor="admin-mod-reason" className="t-label block text-muted">
                    Reason (required, saved to audit log)
                  </label>
                  <input
                    id="admin-mod-reason"
                    type="text"
                    required
                    minLength={3}
                    maxLength={300}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="t-body mt-1 min-h-[44px] w-full rounded-sm border border-rule bg-secondary px-3 text-ink"
                  />
                </div>

                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmModal(null)}
                    className="t-control min-h-[44px] rounded-sm border border-rule bg-secondary px-4 font-medium text-ink"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busyAction === 'confirm'}
                    className="t-control min-h-[44px] rounded-sm bg-wicket px-4 font-semibold text-canvas disabled:opacity-40"
                  >
                    {busyAction === 'confirm' ? 'Saving...' : 'Confirm'}
                  </button>
                </div>
              </form>
            ) : null}

            {activeTab === 'overview' ? (
              loading && !overview ? (
                <p className="t-secondary text-muted">Loading overview...</p>
              ) : overview ? (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-4 border-b border-rule pb-5 tabular sm:grid-cols-3 lg:grid-cols-6">
                    <div>
                      <p className="t-label uppercase text-muted">Simulator</p>
                      <p
                        className={`font-score text-2xl font-bold uppercase ${
                          overview.simulator.running ? 'text-success' : 'text-boundary'
                        }`}
                      >
                        {overview.simulator.running ? 'Running' : 'Stopped'}
                      </p>
                    </div>
                    <div>
                      <p className="t-label uppercase text-muted">WS Clients</p>
                      <p className="font-score text-2xl font-bold text-ink">
                        {overview.websocket.totalClients}
                      </p>
                    </div>
                    <div>
                      <p className="t-label uppercase text-muted">Total balls</p>
                      <p className="font-score text-2xl font-bold text-ink">
                        {overview.counts.totalBallsAllCycles}
                      </p>
                    </div>
                    <div>
                      <p className="t-label uppercase text-muted">Users</p>
                      <p className="font-score text-2xl font-bold text-ink">
                        {overview.counts.users}
                      </p>
                    </div>
                    <div>
                      <p className="t-label uppercase text-muted">Event bus</p>
                      <p className="font-score text-2xl font-bold uppercase text-accent">
                        {overview.eventBus.adapter}
                      </p>
                    </div>
                    <div>
                      <p className="t-label uppercase text-muted">Moderation</p>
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

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-rule bg-secondary p-4">
                    <div>
                      <p className="t-label uppercase text-muted">Predictions control</p>
                      <p
                        className={`font-score text-xl font-bold uppercase ${
                          overview.match?.predictionsOpen === false ? 'text-wicket' : 'text-success'
                        }`}
                      >
                        {overview.match?.predictionsOpen === false ? 'Closed by admin' : 'Open'}
                      </p>
                      {overview.match?.predictionsOpen === false &&
                      overview.match?.predictionsClosedReason ? (
                        <p className="t-label mt-0.5 text-muted">
                          {overview.match.predictionsClosedReason}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {overview.match?.predictionsOpen !== false ? (
                        <>
                          <input
                            type="text"
                            value={closePredReason}
                            onChange={(e) => setClosePredReason(e.target.value)}
                            maxLength={200}
                            placeholder="Optional reason (e.g. rain delay)"
                            aria-label="Reason for closing predictions"
                            className="t-secondary min-h-[44px] w-60 rounded-sm border border-rule bg-canvas px-3 text-ink placeholder:text-muted focus:border-accent"
                          />
                          <button
                            type="button"
                            disabled={busyAction === 'predictions'}
                            onClick={() => void togglePredictions(false)}
                            className="t-control inline-flex min-h-[44px] items-center gap-1.5 rounded-sm bg-wicket px-4 font-semibold text-canvas hover:opacity-90 disabled:opacity-40"
                          >
                            <Lock className="h-4 w-4" aria-hidden="true" />
                            Close predictions
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={busyAction === 'predictions'}
                          onClick={() => void togglePredictions(true)}
                          className="t-control inline-flex min-h-[44px] items-center gap-1.5 rounded-sm bg-success px-4 font-semibold text-canvas hover:opacity-90 disabled:opacity-40"
                        >
                          <Unlock className="h-4 w-4" aria-hidden="true" />
                          Open predictions
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid gap-6 md:grid-cols-2">
                    <div className="t-secondary border-b border-rule pb-4 tabular md:border-b-0">
                      <h2 className="t-card mb-2 font-score font-bold uppercase tracking-wide text-muted">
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

                    <div className="t-secondary tabular">
                      <h2 className="t-card mb-2 font-score font-bold uppercase tracking-wide text-muted">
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
                      </dl>
                    </div>
                  </div>

                  <div className="overflow-x-auto border-t border-rule pt-4">
                    <h2 className="t-card mb-2 font-score font-bold uppercase tracking-wide text-muted">
                      Recent match activity
                    </h2>
                    <table className="t-secondary w-full min-w-[560px] border-collapse">
                      <thead>
                        <tr className="t-label border-b border-rule uppercase tracking-wider text-muted">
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
                </div>
              ) : null
            ) : null}

            {activeTab === 'users' ? (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <div className="relative min-w-[200px] flex-1">
                    <Search
                      className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted"
                      aria-hidden="true"
                    />
                    <label htmlFor="admin-user-search" className="sr-only">
                      Search users
                    </label>
                    <input
                      id="admin-user-search"
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search name, email, or ID"
                      className="t-body min-h-[44px] w-full rounded-sm border border-rule bg-secondary pl-9 pr-3 text-ink placeholder:text-muted"
                    />
                  </div>
                  <label htmlFor="admin-user-status" className="sr-only">
                    Filter by moderation status
                  </label>
                  <select
                    id="admin-user-status"
                    value={userStatusFilter}
                    onChange={(e) => setUserStatusFilter(e.target.value)}
                    className="t-control min-h-[44px] rounded-sm border border-rule bg-secondary px-3 text-ink"
                  >
                    <option value="all">All statuses</option>
                    <option value="active">Active</option>
                    <option value="muted">Muted</option>
                    <option value="banned">Banned</option>
                  </select>
                </div>

                <div className="overflow-x-auto">
                  <table className="t-secondary w-full min-w-[700px] border-collapse">
                    <thead>
                      <tr className="t-label border-b border-rule uppercase tracking-wider text-muted">
                        <th className="py-2 text-left font-medium">User</th>
                        <th className="py-2 text-left font-medium">Role</th>
                        <th className="py-2 text-left font-medium">Status</th>
                        <th className="py-2 text-right font-medium">Chats</th>
                        <th className="py-2 text-right font-medium">Reports</th>
                        <th className="py-2 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rule tabular">
                      {users.map((u) => (
                        <tr key={u.id} className="hover:bg-surface/40">
                          <td className="py-2.5">
                            <p className="font-medium text-ink">{u.name}</p>
                            <p className="t-label text-muted">{u.email}</p>
                          </td>
                          <td className="py-2.5 uppercase text-muted">{u.role}</td>
                          <td className="py-2.5">
                            <ModerationBadge status={u.moderation?.status} />
                            {u.moderation?.mutedUntil ? (
                              <p className="t-label mt-0.5 text-muted">
                                Until {new Date(u.moderation.mutedUntil).toLocaleString()}
                              </p>
                            ) : null}
                          </td>
                          <td className="py-2.5 text-right text-ink">{u.chatCount}</td>
                          <td className="py-2.5 text-right text-ink">{u.reportedMessagesCount}</td>
                          <td className="py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => void openUserDetail(u.id)}
                              className="t-control min-h-[44px] rounded-sm border border-rule bg-secondary px-3 text-ink hover:border-accent"
                            >
                              Manage
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {selectedUserDetail ? (
                  <section className="space-y-4 rounded border border-rule bg-secondary p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-rule pb-3">
                      <div>
                        <h2 className="t-section font-score font-bold uppercase text-ink">
                          {selectedUserDetail.user.name}
                        </h2>
                        <p className="t-label text-muted">
                          {selectedUserDetail.user.email} · ID: {selectedUserDetail.user.id} ·
                          Joined {new Date(selectedUserDetail.user.createdAt).toLocaleDateString()}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <ModerationBadge status={selectedUserDetail.user.moderation?.status} />
                          <span className="t-label text-muted">
                            Warnings: {selectedUserDetail.user.warningsCount} · AI-blocked:{' '}
                            {selectedUserDetail.user.blockedMessagesCount}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedUserDetail(null)}
                        aria-label="Close user detail"
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-sm border border-rule text-muted hover:text-ink"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    {selectedUserDetail.user.role !== 'admin' ? (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            startModerationConfirm({
                              type: 'user',
                              action: 'warn',
                              title: 'Warn user',
                              targetId: selectedUserDetail.user.id,
                              targetLabel: selectedUserDetail.user.name,
                            })
                          }
                          className="t-control min-h-[44px] rounded-sm border border-boundary/50 bg-boundary/15 px-3.5 font-medium text-boundary"
                        >
                          Warn
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            startModerationConfirm({
                              type: 'user',
                              action: 'mute',
                              title: 'Mute user',
                              targetId: selectedUserDetail.user.id,
                              targetLabel: selectedUserDetail.user.name,
                            })
                          }
                          className="t-control min-h-[44px] rounded-sm border border-boundary/50 bg-boundary/15 px-3.5 font-medium text-boundary"
                        >
                          Mute
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            startModerationConfirm({
                              type: 'user',
                              action: 'ban',
                              title: 'Ban user from chat',
                              targetId: selectedUserDetail.user.id,
                              targetLabel: selectedUserDetail.user.name,
                            })
                          }
                          className="t-control min-h-[44px] rounded-sm bg-wicket px-3.5 font-semibold text-canvas"
                        >
                          Ban
                        </button>
                        {selectedUserDetail.user.moderation?.restricted ? (
                          <button
                            type="button"
                            onClick={() =>
                              startModerationConfirm({
                                type: 'user',
                                action: 'unban',
                                title: 'Lift restriction (unban/unmute)',
                                targetId: selectedUserDetail.user.id,
                                targetLabel: selectedUserDetail.user.name,
                              })
                            }
                            className="t-control min-h-[44px] rounded-sm bg-success px-3.5 font-semibold text-canvas"
                          >
                            Unban
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <p className="t-label text-muted">
                        Admin accounts cannot be warned, muted, or banned.
                      </p>
                    )}

                    <div className="grid gap-4 md:grid-cols-2">
                      <div>
                        <h3 className="t-card mb-2 font-semibold text-ink">Recent messages</h3>
                        {selectedUserDetail.messages.length === 0 ? (
                          <p className="t-secondary text-muted">No chat messages.</p>
                        ) : (
                          <ul className="divide-y divide-rule">
                            {selectedUserDetail.messages.map((m) => (
                              <li key={m.id} className="py-2">
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <p className="t-secondary text-ink">{m.text}</p>
                                    <p className="t-label text-muted">
                                      {new Date(m.createdAt).toLocaleString()} ·{' '}
                                      {m.hidden ? 'Hidden' : 'Visible'}
                                    </p>
                                  </div>
                                  {!m.hidden ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        startModerationConfirm({
                                          type: 'hide_message',
                                          title: 'Hide message',
                                          targetId: m.id,
                                          targetLabel: m.text,
                                        })
                                      }
                                      className="t-label min-h-[44px] shrink-0 rounded-sm border border-rule px-2.5 text-muted hover:text-wicket"
                                    >
                                      Hide
                                    </button>
                                  ) : null}
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div>
                        <h3 className="t-card mb-2 font-semibold text-ink">Moderation history</h3>
                        {selectedUserDetail.actions.length === 0 ? (
                          <p className="t-secondary text-muted">No moderation actions recorded.</p>
                        ) : (
                          <ul className="divide-y divide-rule">
                            {selectedUserDetail.actions.map((a) => (
                              <li key={a.id} className="py-2">
                                <p className="t-secondary font-medium uppercase text-ink">
                                  {a.action.replace('_', ' ')}
                                  {a.duration ? ` (${a.duration})` : ''}
                                </p>
                                <p className="t-secondary text-muted">{a.reason}</p>
                                <p className="t-label text-muted">
                                  By {a.adminName} · {new Date(a.createdAt).toLocaleString()}
                                </p>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </section>
                ) : null}
              </div>
            ) : null}

            {activeTab === 'reports' ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <label htmlFor="report-status-filter" className="t-label text-muted">
                    Show:
                  </label>
                  <select
                    id="report-status-filter"
                    value={reportFilter}
                    onChange={(e) => setReportFilter(e.target.value)}
                    className="t-control min-h-[44px] rounded-sm border border-rule bg-secondary px-3 text-ink"
                  >
                    <option value="open">Open reports</option>
                    <option value="all">All reports</option>
                    <option value="dismissed">Dismissed</option>
                    <option value="actioned">Actioned</option>
                  </select>
                </div>

                {reports.length === 0 ? (
                  <EmptyState
                    title="No reports matching this filter"
                    description="Fan-reported messages appear here for review."
                  />
                ) : (
                  <ul className="divide-y divide-rule">
                    {reports.map((r) => (
                      <li key={r.id} className="space-y-2 py-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="t-body text-ink">
                              &ldquo;{r.message?.text || 'Message unavailable'}&rdquo;
                            </p>
                            <p className="t-label text-muted">
                              Reported by {r.reporterName} · Reason: {r.reason} · Status: {r.status}
                            </p>
                          </div>
                          {r.status === 'open' ? (
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  startModerationConfirm({
                                    type: 'report',
                                    decision: 'dismiss',
                                    title: 'Dismiss report',
                                    targetId: r.id,
                                    targetLabel: r.reason,
                                  })
                                }
                                className="t-control min-h-[44px] rounded-sm border border-rule bg-secondary px-3 text-ink"
                              >
                                Dismiss
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  startModerationConfirm({
                                    type: 'report',
                                    decision: 'hide_message',
                                    title: 'Hide reported message',
                                    targetId: r.id,
                                    targetLabel: r.message?.text || r.reason,
                                  })
                                }
                                className="t-control min-h-[44px] rounded-sm border border-wicket/50 bg-wicket/15 px-3 text-wicket"
                              >
                                Hide
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  startModerationConfirm({
                                    type: 'report',
                                    decision: 'mute',
                                    title: 'Mute message author',
                                    targetId: r.id,
                                    targetLabel: r.message?.userName || 'Author',
                                  })
                                }
                                className="t-control min-h-[44px] rounded-sm border border-boundary/50 bg-boundary/15 px-3 text-boundary"
                              >
                                Mute
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  startModerationConfirm({
                                    type: 'report',
                                    decision: 'ban',
                                    title: 'Ban message author',
                                    targetId: r.id,
                                    targetLabel: r.message?.userName || 'Author',
                                  })
                                }
                                className="t-control min-h-[44px] rounded-sm bg-wicket px-3 font-semibold text-canvas"
                              >
                                Ban
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}

            {activeTab === 'audit' ? (
              auditActions.length === 0 ? (
                <EmptyState
                  title="No moderation audit entries yet"
                  description="Every warn, mute, ban, unban, hide, and report resolution is recorded permanently."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="t-secondary w-full min-w-[680px] border-collapse">
                    <thead>
                      <tr className="t-label border-b border-rule uppercase tracking-wider text-muted">
                        <th className="py-2 text-left font-medium">Time</th>
                        <th className="py-2 text-left font-medium">Action</th>
                        <th className="py-2 text-left font-medium">Target</th>
                        <th className="py-2 text-left font-medium">Admin</th>
                        <th className="py-2 text-left font-medium">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rule tabular">
                      {auditActions.map((a) => (
                        <tr key={a.id}>
                          <td className="py-2 text-muted">
                            {new Date(a.createdAt).toLocaleString()}
                          </td>
                          <td className="py-2 font-medium uppercase text-ink">
                            {a.action.replace('_', ' ')}
                            {a.duration ? ` (${a.duration})` : ''}
                          </td>
                          <td className="py-2 text-ink">{a.targetName}</td>
                          <td className="py-2 text-muted">{a.adminName}</td>
                          <td className="py-2 text-ink">{a.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : null}
          </div>
        )}
      </div>
    </AppShell>
  );
}
