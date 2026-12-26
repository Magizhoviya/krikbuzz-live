import { Link, NavLink } from 'react-router-dom';
import {
  Home,
  Radio,
  Target,
  Trophy,
  MessageSquare,
  HelpCircle,
  Shield,
  User,
  LogOut,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';

const DESKTOP_LINKS = [
  { to: '/match/demo', label: 'Match Centre' },
  { to: '/predictions', label: 'Predictions' },
  { to: '/leaderboard', label: 'Leaderboard' },
  { to: '/chat', label: 'Chat' },
  { to: '/ask', label: 'Ask' },
];

const MOBILE_LINKS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/match/demo', label: 'Match', icon: Radio },
  { to: '/predictions', label: 'Predict', icon: Target },
  { to: '/leaderboard', label: 'Ranks', icon: Trophy },
  { to: '/chat', label: 'Chat', icon: MessageSquare },
  { to: '/ask', label: 'Ask', icon: HelpCircle },
];

export function AppShell({ children, hideFooterOnMobile = false }) {
  const { user, logout } = useAuth();
  const isAdmin = user?.role === 'admin';
  const mobileLinks = isAdmin
    ? [...MOBILE_LINKS, { to: '/admin', label: 'Admin', icon: Shield }]
    : MOBILE_LINKS;

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-hidden bg-canvas text-ink">
      <header className="sticky top-0 z-30 w-full border-b border-rule bg-secondary/95 backdrop-blur-none">
        <div className="mx-auto flex h-12 max-w-7xl items-center justify-between gap-4 px-4">
          <Link to="/" className="flex items-center gap-2 shrink-0">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-accent" aria-hidden="true" />
            <span className="font-score text-xl font-bold uppercase tracking-wide text-ink">
              Krikbuzz Live
            </span>
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            {DESKTOP_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `rounded-sm px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-surface text-accent'
                      : 'text-muted hover:bg-surface/60 hover:text-ink'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            {user?.role === 'admin' ? (
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  `inline-flex items-center gap-1 rounded-sm px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-surface text-accent'
                      : 'text-muted hover:bg-surface/60 hover:text-ink'
                  }`
                }
              >
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                Admin
              </NavLink>
            ) : null}
          </nav>

          <div className="flex items-center gap-2">
            {user ? (
              <>
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-1.5 rounded-sm border border-rule bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:border-accent/60"
                >
                  <User className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  <span className="max-w-[96px] truncate">{user.name}</span>
                </Link>
                <button
                  type="button"
                  onClick={logout}
                  aria-label="Sign out"
                  className="inline-flex items-center rounded-sm border border-rule px-2 py-1 text-xs text-muted hover:bg-surface hover:text-ink"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-sm px-2.5 py-1 text-xs font-medium text-muted hover:text-ink"
                >
                  Sign in
                </Link>
                <Link
                  to="/signup"
                  className="rounded-sm bg-accent px-3 py-1 text-xs font-semibold text-canvas hover:opacity-90"
                >
                  Sign up
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="min-w-0 w-full flex-1 pb-16 md:pb-8">{children}</main>

      <footer
        className={`border-t border-rule bg-secondary px-4 py-4 text-xs text-muted ${
          hideFooterOnMobile ? 'hidden md:block' : ''
        }`}
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <span>Krikbuzz Live · Real-time T20 match centre</span>
          <span>Harbour Kings vs Redwood Strikers · Fictional demo fixture</span>
        </div>
      </footer>

      <nav
        aria-label="Mobile navigation"
        className={`fixed inset-x-0 bottom-0 z-30 grid border-t border-rule bg-secondary md:hidden ${
          isAdmin ? 'grid-cols-7' : 'grid-cols-6'
        }`}
      >
        {mobileLinks.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex min-h-[52px] min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-[11px] font-medium leading-tight ${
                  isActive ? 'text-accent' : 'text-muted hover:text-ink'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
