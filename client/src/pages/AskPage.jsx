import { AppShell } from '../components/layout/AppShell.jsx';
import { AskPanel } from '../components/ask/AskPanel.jsx';

export function AskPage() {
  return (
    <AppShell>
      <div className="mx-auto max-w-3xl px-4 py-6">
        <header className="mb-5 border-b border-rule pb-3">
          <h1 className="font-score text-3xl font-bold uppercase tracking-wide text-ink">
            Ask the Match
          </h1>
          <p className="mt-1 text-xs text-muted">
            Supported questions are answered from verified MongoDB match records.
          </p>
        </header>
        <AskPanel matchId="demo" />
      </div>
    </AppShell>
  );
}
