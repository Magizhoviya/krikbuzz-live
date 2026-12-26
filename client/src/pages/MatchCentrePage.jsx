import { useCallback, useState } from 'react';
import { useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AppShell } from '../components/layout/AppShell.jsx';
import {
  ConnectionBanner,
  ErrorBanner,
  LiveAnnouncer,
  MatchSkeleton,
} from '../components/common/Feedback.jsx';
import { ScoreHeader } from '../components/match/ScoreHeader.jsx';
import { CommentaryFeed } from '../components/match/CommentaryFeed.jsx';
import { ScorecardTable } from '../components/match/ScorecardTable.jsx';
import { OverRunsChart } from '../components/match/OverRunsChart.jsx';
import { PredictionsPanel } from '../components/predictions/PredictionsPanel.jsx';
import { LeaderboardPanel } from '../components/leaderboard/LeaderboardPanel.jsx';
import { ChatPanel } from '../components/chat/ChatPanel.jsx';
import { AskPanel } from '../components/ask/AskPanel.jsx';
import { useMatchStream } from '../hooks/useMatchStream.js';

const TABS = [
  { id: 'commentary', label: 'Commentary' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'predictions', label: 'Predictions' },
  { id: 'leaderboard', label: 'Leaderboard' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask' },
];

export function MatchCentrePage() {
  const { id = 'demo' } = useParams();
  const [activeTab, setActiveTab] = useState('commentary');
  const [latestChatMessage, setLatestChatMessage] = useState(null);
  const [predictionRefresh, setPredictionRefresh] = useState(0);

  const handleChatMessage = useCallback((message) => {
    setLatestChatMessage(message);
  }, []);

  const handlePredictionResults = useCallback(() => {
    setPredictionRefresh((prev) => prev + 1);
  }, []);

  const {
    scoreboard,
    innings,
    balls,
    connectionStatus,
    loading,
    error,
    lastEvent,
    announcement,
    retry,
  } = useMatchStream(id, {
    onChatMessage: handleChatMessage,
    onPredictionResults: handlePredictionResults,
  });

  return (
    <AppShell hideFooterOnMobile>
      <ConnectionBanner status={connectionStatus} />
      <LiveAnnouncer message={announcement} />

      <div className="mx-auto max-w-7xl md:px-4 md:py-5">
        {error ? (
          <div className="p-4 md:px-0 md:pt-0">
            <ErrorBanner message={error} onRetry={retry} />
          </div>
        ) : null}

        {loading && !scoreboard ? (
          <div className="px-4 md:px-0">
            <MatchSkeleton />
          </div>
        ) : scoreboard ? (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Primary left column: score header + active tab view */}
            <div className="min-w-0 lg:col-span-8">
              <ScoreHeader scoreboard={scoreboard} lastEvent={lastEvent} />

              <div
                role="tablist"
                aria-label="Match centre sections"
                className="flex overflow-x-auto border-b border-rule bg-secondary px-2 md:mt-4 md:bg-transparent md:px-0"
              >
                {TABS.map((tab, index) => {
                  const selected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      id={`match-tab-${tab.id}`}
                      role="tab"
                      type="button"
                      aria-selected={selected}
                      aria-controls={`match-panel-${tab.id}`}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => setActiveTab(tab.id)}
                      onKeyDown={(e) => {
                        let nextIdx = null;
                        if (e.key === 'ArrowRight') nextIdx = (index + 1) % TABS.length;
                        else if (e.key === 'ArrowLeft')
                          nextIdx = (index - 1 + TABS.length) % TABS.length;
                        else if (e.key === 'Home') nextIdx = 0;
                        else if (e.key === 'End') nextIdx = TABS.length - 1;
                        if (nextIdx !== null) {
                          e.preventDefault();
                          const nextTab = TABS[nextIdx];
                          setActiveTab(nextTab.id);
                          document.getElementById(`match-tab-${nextTab.id}`)?.focus();
                        }
                      }}
                      className={`relative min-h-[44px] shrink-0 px-3 py-2.5 text-xs font-semibold transition-colors md:px-4 md:text-sm ${
                        selected ? 'text-accent' : 'text-muted hover:text-ink'
                      }`}
                    >
                      {tab.label}
                      {selected ? (
                        <motion.span
                          layoutId="match-tab-underline"
                          transition={{ duration: 0.2 }}
                          className="absolute inset-x-0 bottom-0 h-0.5 bg-accent"
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <div
                id={`match-panel-${activeTab}`}
                role="tabpanel"
                aria-labelledby={`match-tab-${activeTab}`}
                className="px-4 py-4 md:px-0"
              >
                {activeTab === 'commentary' ? <CommentaryFeed balls={balls} /> : null}
                {activeTab === 'scorecard' ? <ScorecardTable innings={innings} /> : null}
                {activeTab === 'predictions' ? (
                  <PredictionsPanel
                    matchId={id}
                    scoreboard={scoreboard}
                    refreshSignal={predictionRefresh}
                  />
                ) : null}
                {activeTab === 'leaderboard' ? (
                  <LeaderboardPanel matchId={id} refreshSignal={predictionRefresh} />
                ) : null}
                {activeTab === 'chat' ? (
                  <ChatPanel matchId={id} incomingMessage={latestChatMessage} />
                ) : null}
                {activeTab === 'ask' ? (
                  <AskPanel key={id} matchId={id} scoreboard={scoreboard} />
                ) : null}
              </div>
            </div>

            {/* Secondary right column: live over chart + quick prediction + status */}
            <aside className="space-y-6 px-4 pb-6 lg:col-span-4 lg:px-0 lg:pb-0">
              <div className="rounded-lg border border-rule bg-secondary p-4">
                <OverRunsChart innings={innings} />
              </div>

              {activeTab !== 'predictions' ? (
                <div className="rounded-lg border border-rule bg-secondary p-4">
                  <h2 className="mb-3 font-score text-base font-bold uppercase tracking-wide text-ink">
                    Next over call
                  </h2>
                  <PredictionsPanel
                    matchId={id}
                    scoreboard={scoreboard}
                    compact
                    refreshSignal={predictionRefresh}
                  />
                </div>
              ) : null}

              <div className="border-t border-rule pt-3 text-xs text-muted">
                <div className="flex items-center justify-between py-1">
                  <span>Stream status</span>
                  <span
                    className={
                      connectionStatus === 'connected'
                        ? 'font-medium text-success'
                        : connectionStatus === 'reconnecting'
                          ? 'font-medium text-boundary'
                          : 'text-muted'
                    }
                  >
                    {connectionStatus}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 tabular">
                  <span>Venue</span>
                  <span className="text-ink">{scoreboard.venue}</span>
                </div>
                <div className="flex items-center justify-between py-1 tabular">
                  <span>Last sequence</span>
                  <span className="text-ink">#{scoreboard.lastSeq}</span>
                </div>
              </div>
            </aside>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
