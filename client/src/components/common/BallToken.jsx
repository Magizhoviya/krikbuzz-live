export function BallToken({ token, size = 'sm' }) {
  const value = String(token || '');
  let classes = 'bg-surface text-ink border-rule';
  if (value === 'W') {
    classes = 'bg-wicket/15 text-wicket border-wicket/50';
  } else if (value === '4' || value === '6') {
    classes = 'bg-boundary/15 text-boundary border-boundary/50';
  } else if (value.includes('Wd') || value.includes('Nb')) {
    classes = 'bg-accent/15 text-accent border-accent/40';
  } else if (value === '0') {
    classes = 'bg-secondary text-muted border-rule';
  }

  const sizeClasses = size === 'md' ? 'h-8 min-w-8 px-2 text-sm' : 'h-6 min-w-6 px-1.5 text-xs';

  return (
    <span
      className={`inline-flex items-center justify-center rounded-sm border font-score font-bold tabular leading-none ${sizeClasses} ${classes}`}
    >
      {value}
    </span>
  );
}
