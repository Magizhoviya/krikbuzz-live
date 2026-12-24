import { useCallback, useState } from 'react';
import { AppShell } from '../components/layout/AppShell.jsx';
import { ConnectionBanner, ErrorBanner } from '../components/common/Feedback.jsx';
import { PredictionsPanel } from '../components/predictions/PredictionsPanel.jsx';
import { useMatchStream } from '../hooks/useMatchStream.js';

export function PredictionsPage() {
  const [refreshSignal, setRefreshSignal] = useState(0);
  const onPredictionResults = useCallback(() => {
    setRefreshSignal((prev) => prev + 1);
  }, []);

  const { scoreboard, connectionStatus, error, retry } = useMatchStream('demo', {
    onPredictionResults,
  });

  return (
    <AppShell>
      <ConnectionBanner status={connectionStatus} />
      <div className="mx-auto max-w-3xl px-4 py-6">
        <header className="mb-5 border-b border-rule pb-3">
          <h1 className="font-score text-3xl font-bold uppercase tracking-wide text-ink">
            Predictions
          </h1>
          <p className="mt-1 text-xs text-muted">
            {scoreboard
              ? `${scoreboard.battingTeam} ${scoreboard.score}/${scoreboard.wickets} (${scoreboard.overs} ov) · Cycle ${scoreboard.cycle}`
              : 'Loading match status...'}
          </p>
        </header>
        {error ? (
          <div className="mb-4">
            <ErrorBanner message={error} onRetry={retry} />
          </div>
        ) : null}
        <PredictionsPanel matchId="demo" scoreboard={scoreboard} refreshSignal={refreshSignal} />
      </div>
    </AppShell>
  );
}
