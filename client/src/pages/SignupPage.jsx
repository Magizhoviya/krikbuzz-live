import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell.jsx';
import { ErrorBanner } from '../components/common/Feedback.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function SignupPage() {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await signup({ name, email, password });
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
        <h1 className="font-score text-3xl font-bold uppercase tracking-wide text-ink">
          Create account
        </h1>
        <p className="mt-1 text-xs text-muted">
          All public accounts start with fan access for predictions and chat.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4 border-t border-rule pt-6">
          <div>
            <label htmlFor="signup-name" className="block text-xs font-medium text-muted">
              Display name
            </label>
            <input
              id="signup-name"
              type="text"
              required
              minLength={2}
              maxLength={60}
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 w-full rounded-sm border border-rule bg-secondary px-3 py-2 text-sm text-ink focus:border-accent"
            />
          </div>
          <div>
            <label htmlFor="signup-email" className="block text-xs font-medium text-muted">
              Email
            </label>
            <input
              id="signup-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-sm border border-rule bg-secondary px-3 py-2 text-sm text-ink focus:border-accent"
            />
          </div>
          <div>
            <label htmlFor="signup-password" className="block text-xs font-medium text-muted">
              Password (8+ characters)
            </label>
            <input
              id="signup-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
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
            {submitting ? 'Creating account...' : 'Sign up'}
          </button>
        </form>

        <p className="mt-5 text-xs text-muted">
          Already registered?{' '}
          <Link to="/login" className="font-medium text-accent hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </AppShell>
  );
}
