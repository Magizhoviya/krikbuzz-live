import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../api/client.js';
import { AppShell } from '../components/layout/AppShell.jsx';
import { EmptyState, ErrorBanner } from '../components/common/Feedback.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function ProfilePage() {
  const { user, logout } = useAuth();
  const [predData, setPredData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    async function load() {
      try {
        const { data } = await apiClient.get('/matches/demo/predictions/me');
        if (!cancelled) setPredData(data);
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [user]);

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl px-4 py-6">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-4">
          <div>
            <h1 className="font-score text-3xl font-bold uppercase tracking-wide text-ink">
              Profile
            </h1>
            {user ? (
              <p className="mt-1 text-xs text-muted">
                {user.name} · {user.email} · Role: <strong className="text-ink">{user.role}</strong>
              </p>
            ) : null}
          </div>
          {user ? (
            <button
              type="button"
              onClick={logout}
              className="rounded-sm border border-rule bg-secondary px-3 py-1.5 text-xs font-medium text-ink hover:border-wicket/60"
            >
              Sign out
            </button>
          ) : null}
        </header>

        {!user ? (
          <EmptyState
            title="You are signed out"
            description="Sign in to view your prediction stats and account details."
            action={
              <Link
                to="/login"
                className="inline-block rounded-sm bg-accent px-4 py-2 text-xs font-semibold text-canvas"
              >
                Sign in
              </Link>
            }
          />
        ) : (
          <div className="space-y-6">
            {error ? <ErrorBanner message={error} /> : null}

            {predData?.summary ? (
              <div className="grid grid-cols-2 gap-4 border-b border-rule pb-5 tabular sm:grid-cols-4">
                <div>
                  <p className="text-[11px] uppercase text-muted">Cycle {predData.cycle} Points</p>
                  <p className="font-score text-3xl font-bold text-ink">
                    {predData.summary.totalPoints}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase text-muted">Exact hits</p>
                  <p className="font-score text-3xl font-bold text-success">
                    {predData.summary.correct}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase text-muted">Scored</p>
                  <p className="font-score text-3xl font-bold text-ink">
                    {predData.summary.scored}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase text-muted">Accuracy</p>
                  <p className="font-score text-3xl font-bold text-accent">
                    {predData.summary.accuracy}%
                  </p>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-3 text-xs">
              <Link
                to="/predictions"
                className="rounded-sm border border-rule bg-secondary px-4 py-2 font-medium text-ink hover:border-muted"
              >
                Open predictions
              </Link>
              {user.role === 'admin' ? (
                <Link
                  to="/admin"
                  className="rounded-sm bg-accent px-4 py-2 font-semibold text-canvas"
                >
                  Open admin console
                </Link>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
