import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell.jsx';
import { ErrorBanner } from '../components/common/Feedback.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function AdminLoginPage() {
  const { loginAdmin } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await loginAdmin({ email: email.trim(), password });
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-md px-4 py-12">
        <div className="flex items-center gap-2 text-accent">
          <Shield className="h-5 w-5" aria-hidden="true" />
          <span className="t-label font-medium uppercase tracking-wide">Restricted access</span>
        </div>
        <h1 className="t-page mt-2 font-score font-bold uppercase tracking-wide text-ink">
          Admin Sign In
        </h1>
        <p className="t-secondary mt-1 text-muted">
          Authenticates against the dedicated admin database. Fan accounts cannot sign in here.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4 border-t border-rule pt-6">
          <div>
            <label htmlFor="admin-login-email" className="t-label block font-medium text-muted">
              Admin email
            </label>
            <input
              id="admin-login-email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="t-body mt-1.5 min-h-[44px] w-full rounded-sm border border-rule bg-secondary px-3 py-2 text-ink focus:border-accent"
            />
          </div>
          <div>
            <label htmlFor="admin-login-password" className="t-label block font-medium text-muted">
              Admin password
            </label>
            <input
              id="admin-login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="t-body mt-1.5 min-h-[44px] w-full rounded-sm border border-rule bg-secondary px-3 py-2 text-ink focus:border-accent"
            />
          </div>

          {error ? <ErrorBanner message={error} /> : null}

          <button
            type="submit"
            disabled={submitting}
            className="t-control min-h-[44px] w-full rounded-sm bg-accent py-2.5 font-semibold text-canvas hover:opacity-90 disabled:opacity-40"
          >
            {submitting ? 'Signing in...' : 'Sign in to Admin Console'}
          </button>
        </form>

        <p className="t-secondary mt-5 text-muted">
          Fan account?{' '}
          <Link to="/login" className="font-medium text-accent hover:underline">
            Go to Fan Sign In
          </Link>
        </p>
      </div>
    </AppShell>
  );
}
