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
import { BallToken } from '../components/common/BallToken.jsx';
import { useMatchStream } from '../hooks/useMatchStream.js';
import { useAuth } from '../context/AuthContext.jsx';

const TABS = [
  { id: 'live', label: 'Live' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'commentary', label: 'Commentary' },
  { id: 'statistics', label: 'Statistics' },
  { id: 'predictions', label: 'Predictions' },
  { id: 'leaderboard', label: 'Leaderboard' },
  { id: 'chat', label: 'Fan Chat' },
  { id: 'ask', label: 'Ask' },
];

export function MatchCentrePage() {
  const { id = 'demo' } = useParams();
  const { token, applyModerationUpdate } = useAuth();
  const [activeTab, setActiveTab] = useState('live');
  const [chatEvents, setChatEvents] = useState([]);
  const [predictionRefresh, setPredictionRefresh] = useState(0);

  const handleChatMessage = useCallback((message) => {
    if (!message?.id) return;
    setChatEvents((prev) => [...prev.slice(-199), { kind: 'message', payload: message }]);
  }, []);

  const handleChatMessageHidden = useCallback((event) => {
    if (!event?.messageId) return;
    setChatEvents((prev) => [...prev.slice(-199), { kind: 'hidden', payload: event }]);
  }, []);

  const handleEventsConsumed = useCallback(() => {
    setChatEvents([]);
  }, []);

  const handleUserModerationUpdated = useCallback(
    (event) => {
      if (event?.userId && event?.moderation) {
        applyModerationUpdate(event.userId, event.moderation);
      }
    },
    [applyModerationUpdate]
  );

  const handlePredictionResults = useCallback(() => {
    setPredictionRefresh((prev) => prev + 1);
  }, []);

  const {
    scoreboard,
    scorecard,
    innings,
    balls,
    connectionStatus,
    reconnectCount,
    loading,
    error,
    lastEvent,
    announcement,
    retry,
  } = useMatchStream(id, {
    onChatMessage: handleChatMessage,
    onChatMessageHidden: handleChatMessageHidden,
    onUserModerationUpdated: handleUserModerationUpdated,
    onPredictionResults: handlePredictionResults,
    authToken: token,
  });

  const activeInnings = innings[innings.length - 1] || null;
  const recentOvers = activeInnings?.recentOvers || (activeInnings?.overSummaries || []).slice(-6);
  const totalFours = (activeInnings?.battingStats || []).reduce((s, b) => s + (b.fours || 0), 0);
  const totalSixes = (activeInnings?.battingStats || []).reduce((s, b) => s + (b.sixes || 0), 0);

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
            <div className="min-w-0 lg:col-span-8">
              <ScoreHeader scoreboard={scoreboard} lastEvent={lastEvent} />

              <div
                role="tablist"
                aria-label="Match centre sections"
                className="no-scrollbar flex w-full overflow-x-auto border-b border-rule bg-secondary px-2 md:mt-4 md:bg-transparent md:px-0"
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
                      className={`t-control relative min-h-[44px] shrink-0 px-3 py-2.5 font-semibold transition-colors md:px-4 ${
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
                {activeTab === 'live' ? (
                  <div className="space-y-6">
                    {recentOvers.length > 0 ? (
                      <section className="space-y-2 border-b border-rule pb-4">
                        <h2 className="t-card font-score font-bold uppercase tracking-wide text-muted">
                          Recent overs
                        </h2>
                        <div className="flex flex-wrap gap-3">
                          {recentOvers.map((ov) => (
                            <div
                              key={ov.over}
                              className="rounded border border-rule bg-secondary px-3 py-2"
                            >
                              <div className="t-label flex items-center justify-between gap-3 text-muted tabular">
                                <span>Ov {ov.over}</span>
                                <span className="font-semibold text-ink">
                                  {ov.runs} run{ov.runs === 1 ? '' : 's'}
                                </span>
                              </div>
                              <div className="mt-1.5 flex items-center gap-1">
                                {(ov.tokens || []).map((tok, i) => (
                                  <BallToken key={`${ov.over}-${i}-${tok}`} token={tok} />
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>
                    ) : null}
                    <CommentaryFeed balls={balls} maxItems={18} />
                  </div>
                ) : null}
                {activeTab === 'commentary' ? <CommentaryFeed balls={balls} /> : null}
                {activeTab === 'scorecard' ? (
                  <ScorecardTable innings={innings} overview={scorecard?.overview} />
                ) : null}
                {activeTab === 'statistics' ? (
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 gap-4 border-b border-rule pb-4 tabular sm:grid-cols-4">
                      <div>
                        <p className="t-label uppercase text-muted">Run rate</p>
                        <p className="font-score text-3xl font-bold text-ink">
                          {Number(scoreboard.runRate || 0).toFixed(2)}
                        </p>
                      </div>
                      <div>
                        <p className="t-label uppercase text-muted">Fours / Sixes</p>
                        <p className="font-score text-3xl font-bold text-boundary">
                          {totalFours} / {totalSixes}
                        </p>
                      </div>
                      <div>
                        <p className="t-label uppercase text-muted">Powerplay</p>
                        <p className="font-score text-3xl font-bold text-ink">
                          {activeInnings?.powerplay
                            ? `${activeInnings.powerplay.runs}/${activeInnings.powerplay.wickets}`
                            : '0/0'}
                        </p>
                      </div>
                      <div>
                        <p className="t-label uppercase text-muted">Extras</p>
                        <p className="font-score text-3xl font-bold text-ink">
                          {activeInnings?.extras?.total ?? 0}
                        </p>
                      </div>
                    </div>
                    <OverRunsChart innings={innings} />
                  </div>
                ) : null}
                {activeTab === 'predictions' ? (
                  <PredictionsPanel
                    matchId={id}
                    scoreboard={scoreboard}
                    refreshSignal={predictionRefresh}
                  />
                ) : null}
                {activeTab === 'leaderboard' ? (
                  <LeaderboardPanel
                    matchId={id}
                    refreshSignal={predictionRefresh}
                    cycleHint={scoreboard?.cycle}
                  />
                ) : null}
                {activeTab === 'chat' ? (
                  <ChatPanel
                    matchId={id}
                    events={chatEvents}
                    onEventsConsumed={handleEventsConsumed}
                    reconnectCount={reconnectCount}
                  />
                ) : null}
                {activeTab === 'ask' ? (
                  <AskPanel key={id} matchId={id} scoreboard={scoreboard} />
                ) : null}
              </div>
            </div>

            <aside className="space-y-6 px-4 pb-6 lg:col-span-4 lg:px-0 lg:pb-0">
              <div className="rounded-lg border border-rule bg-secondary p-4">
                <OverRunsChart innings={innings} />
              </div>

              {activeTab !== 'predictions' ? (
                <div className="rounded-lg border border-rule bg-secondary p-4">
                  <h2 className="t-card mb-3 font-score font-bold uppercase tracking-wide text-ink">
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

              <div className="t-label border-t border-rule pt-3 text-muted">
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
