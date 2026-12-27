import { useCallback, useState } from 'react';
import { AppShell } from '../components/layout/AppShell.jsx';
import { ConnectionBanner } from '../components/common/Feedback.jsx';
import { LeaderboardPanel } from '../components/leaderboard/LeaderboardPanel.jsx';
import { useMatchStream } from '../hooks/useMatchStream.js';
import { useAuth } from '../context/AuthContext.jsx';

export function LeaderboardPage() {
  const { token } = useAuth();
  const [refreshSignal, setRefreshSignal] = useState(0);
  const onPredictionResults = useCallback(() => {
    setRefreshSignal((prev) => prev + 1);
  }, []);

  const { scoreboard, connectionStatus } = useMatchStream('demo', {
    onPredictionResults,
    authToken: token,
  });

  return (
    <AppShell>
      <ConnectionBanner status={connectionStatus} />
      <div className="mx-auto max-w-4xl px-4 py-6">
        <header className="mb-5 border-b border-rule pb-3">
          <h1 className="t-page font-score font-bold uppercase tracking-wide text-ink">
            Leaderboard
          </h1>
          <p className="t-secondary mt-1 text-muted">
            {scoreboard
              ? `Current cycle ${scoreboard.cycle} · Live standings update after each scored over.`
              : 'Computed strictly from stored prediction results.'}
          </p>
        </header>
        <LeaderboardPanel
          matchId="demo"
          refreshSignal={refreshSignal}
          cycleHint={scoreboard?.cycle}
        />
      </div>
    </AppShell>
  );
}
