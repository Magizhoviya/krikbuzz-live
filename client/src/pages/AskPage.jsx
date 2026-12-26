import { AppShell } from '../components/layout/AppShell.jsx';
import { ConnectionBanner } from '../components/common/Feedback.jsx';
import { AskPanel } from '../components/ask/AskPanel.jsx';
import { useMatchStream } from '../hooks/useMatchStream.js';

export function AskPage() {
  const { scoreboard, connectionStatus } = useMatchStream('demo');

  return (
    <AppShell>
      <ConnectionBanner status={connectionStatus} />
      <div className="mx-auto max-w-3xl px-4 py-6">
        <header className="mb-5 border-b border-rule pb-3">
          <h1 className="font-score text-3xl font-bold uppercase tracking-wide text-ink">
            Ask the Match
          </h1>
          <p className="mt-1 text-xs text-muted">
            {scoreboard
              ? `${scoreboard.battingTeam} ${scoreboard.score}/${scoreboard.wickets} (${scoreboard.overs} ov) · Cycle ${scoreboard.cycle}`
              : 'Supported questions are answered from verified MongoDB match records.'}
          </p>
        </header>
        <AskPanel matchId="demo" scoreboard={scoreboard} />
      </div>
    </AppShell>
  );
}
