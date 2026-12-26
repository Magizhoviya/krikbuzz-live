import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell.jsx';
import { ErrorBanner } from '../components/common/Feedback.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function LoginPage() {
  const { login, sessionExpired } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const showExpiredNotice = sessionExpired || location.state?.reason === 'expired';
  const fromPath = typeof location.state?.from === 'string' ? location.state.from : null;

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const loggedInUser = await login({ email: email.trim(), password });
      if (loggedInUser.role === 'admin') {
        navigate(fromPath === '/admin' ? '/admin' : fromPath || '/admin', { replace: true });
      } else {
        navigate(fromPath && fromPath !== '/admin' ? fromPath : '/match/demo', { replace: true });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-md px-4 py-12">
        <h1 className="font-score text-3xl font-bold uppercase tracking-wide text-ink">Sign in</h1>
        <p className="mt-1 text-xs text-muted">
          Submit over predictions and post in the moderated fan chat room.
        </p>

        {showExpiredNotice ? (
          <div
            role="status"
            className="mt-4 rounded-sm border border-boundary/50 bg-boundary/10 px-3 py-2 text-xs text-boundary"
          >
            Your session expired. Sign in again to continue.
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4 border-t border-rule pt-6">
          <div>
            <label htmlFor="login-email" className="block text-xs font-medium text-muted">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-sm border border-rule bg-secondary px-3 py-2 text-sm text-ink focus:border-accent"
            />
          </div>
          <div>
            <label htmlFor="login-password" className="block text-xs font-medium text-muted">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-sm border border-rule bg-secondary px-3 py-2 text-sm text-ink focus:border-accent"
            />
          </div>

          {error ? <ErrorBanner message={error} /> : null}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-sm bg-accent py-2.5 text-sm font-semibold text-canvas hover:opacity-90 disabled:opacity-40"
          >
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <p className="mt-5 text-xs text-muted">
          New here?{' '}
          <Link to="/signup" className="font-medium text-accent hover:underline">
            Create an account
          </Link>
        </p>
        <p className="mt-2 text-xs text-muted">
          Match administrator?{' '}
          <Link to="/admin/login" className="font-medium text-accent hover:underline">
            Admin sign in
          </Link>
        </p>
      </div>
    </AppShell>
  );
}
