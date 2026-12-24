import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell.jsx';
import { ErrorBanner } from '../components/common/Feedback.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function LoginPage() {
  const { login } = useAuth();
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
      await login({ email, password });
      navigate('/match/demo');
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
      </div>
    </AppShell>
  );
}
