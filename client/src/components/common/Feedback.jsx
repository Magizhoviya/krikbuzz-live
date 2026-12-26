import { AlertTriangle, RotateCw } from 'lucide-react';

export function ConnectionBanner({ status }) {
  if (status !== 'reconnecting') return null;
  return (
    <div
      role="status"
      className="border-b border-boundary/40 bg-boundary/10 px-4 py-2 text-xs font-medium text-boundary"
    >
      <div className="mx-auto flex max-w-7xl items-center gap-2">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Reconnecting. Scores may be delayed.</span>
      </div>
    </div>
  );
}

export function ErrorBanner({ message, onRetry }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded border border-wicket/40 bg-wicket/10 px-4 py-3 text-sm text-ink"
    >
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 text-wicket" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border border-wicket/50 bg-secondary px-3 py-2 text-xs font-medium text-ink hover:bg-surface"
        >
          <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, description, action = null }) {
  return (
    <div className="border-y border-rule py-8 text-center">
      <p className="text-sm font-medium text-ink">{title}</p>
      {description ? <p className="mt-1 text-xs text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function LiveAnnouncer({ message }) {
  return (
    <div className="sr-only" aria-live="polite" aria-atomic="true">
      {message}
    </div>
  );
}

export function StatusTag({ status }) {
  const normalized = String(status || '').toLowerCase();
  if (normalized === 'live') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-sm border border-wicket/50 bg-wicket/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-wicket">
        <span className="h-1.5 w-1.5 rounded-full bg-wicket" aria-hidden="true" />
        Live
      </span>
    );
  }
  if (normalized === 'innings_break') {
    return (
      <span className="inline-flex items-center rounded-sm border border-boundary/50 bg-boundary/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-boundary">
        Break
      </span>
    );
  }
  if (normalized === 'completed') {
    return (
      <span className="inline-flex items-center rounded-sm border border-success/50 bg-success/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-success">
        Final
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-sm border border-rule bg-surface px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
      {status || 'Ready'}
    </span>
  );
}

export function MatchSkeleton() {
  return (
    <div className="animate-pulse space-y-4 py-4" aria-label="Loading match data">
      <div className="h-6 w-48 rounded-sm bg-surface" />
      <div className="h-16 w-64 rounded-sm bg-surface" />
      <div className="h-px w-full bg-rule" />
      <div className="grid gap-3 md:grid-cols-2">
        <div className="h-24 rounded-sm bg-secondary" />
        <div className="h-24 rounded-sm bg-secondary" />
      </div>
      <div className="space-y-2">
        <div className="h-10 rounded-sm bg-secondary" />
        <div className="h-10 rounded-sm bg-secondary" />
        <div className="h-10 rounded-sm bg-secondary" />
      </div>
    </div>
  );
}
