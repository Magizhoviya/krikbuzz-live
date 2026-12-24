import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell.jsx';
import { TeamMark } from '../components/common/TeamMark.jsx';
import { BallToken } from '../components/common/BallToken.jsx';
import {
  ConnectionBanner,
  ErrorBanner,
  MatchSkeleton,
  StatusTag,
} from '../components/common/Feedback.jsx';
import { useMatchStream } from '../hooks/useMatchStream.js';

export function HomePage() {
  const { scoreboard, innings, balls, connectionStatus, loading, error, retry } =
    useMatchStream('demo');

  const currentInnings = innings[innings.length - 1];
  const fours = (currentInnings?.battingStats || []).reduce((s, b) => s + (b.fours || 0), 0);
  const sixes = (currentInnings?.battingStats || []).reduce((s, b) => s + (b.sixes || 0), 0);
  const totalWickets = innings.reduce((s, i) => s + (i.wickets || 0), 0);

  return (
    <AppShell>
      <ConnectionBanner status={connectionStatus} />

      <div className="mx-auto max-w-7xl px-4 py-6 md:py-10">
        {error ? (
          <div className="mb-6">
            <ErrorBanner message={error} onRetry={retry} />
          </div>
        ) : null}

        {loading && !scoreboard ? (
          <MatchSkeleton />
        ) : scoreboard ? (
          <section className="border-b border-rule pb-8">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <div className="flex items-center gap-2">
                <StatusTag status={scoreboard.status} />
                <span>{scoreboard.venue}</span>
                <span aria-hidden="true">·</span>
                <span>T20 · Cycle {scoreboard.cycle}</span>
              </div>
              <span>{scoreboard.toss?.summary}</span>
            </div>

            <div className="mt-5 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <TeamMark
                    code={scoreboard.teams.home.code}
                    color={scoreboard.teams.home.color}
                    size={32}
                  />
                  <span className="font-score text-2xl font-bold uppercase tracking-wide text-ink">
                    {scoreboard.teams.home.name}
                  </span>
                  <span className="text-sm text-muted">vs</span>
                  <TeamMark
                    code={scoreboard.teams.away.code}
                    color={scoreboard.teams.away.color}
                    size={32}
                  />
                  <span className="font-score text-2xl font-bold uppercase tracking-wide text-ink">
                    {scoreboard.teams.away.name}
                  </span>
                </div>

                <div className="flex items-baseline gap-3">
                  <span className="font-score text-6xl font-bold leading-none text-ink md:text-7xl">
                    {scoreboard.battingTeam} {scoreboard.score}/{scoreboard.wickets}
                  </span>
                  <span className="font-score text-2xl text-muted md:text-3xl">
                    ({scoreboard.overs} ov)
                  </span>
                </div>

                <p className="text-sm font-medium text-accent">
                  {scoreboard.equation ||
                    `Current run rate ${Number(scoreboard.runRate || 0).toFixed(2)}`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to="/match/demo"
                  className="inline-flex items-center gap-2 rounded-sm bg-accent px-5 py-2.5 text-sm font-semibold text-canvas hover:opacity-90"
                >
                  Open Match Centre
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/predictions"
                  className="rounded-sm border border-rule bg-secondary px-4 py-2.5 text-sm font-medium text-ink hover:border-muted"
                >
                  Predict next over
                </Link>
              </div>
            </div>

            <div className="mt-8 grid grid-cols-2 gap-4 border-t border-rule pt-5 tabular sm:grid-cols-4">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted">Run rate</p>
                <p className="font-score text-3xl font-bold text-ink">
                  {Number(scoreboard.runRate || 0).toFixed(2)}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted">Boundaries</p>
                <p className="font-score text-3xl font-bold text-boundary">
                  {fours + sixes}{' '}
                  <span className="text-base font-medium text-muted">
                    ({fours}x4, {sixes}x6)
                  </span>
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted">Wickets fallen</p>
                <p className="font-score text-3xl font-bold text-wicket">{totalWickets}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted">Total seq</p>
                <p className="font-score text-3xl font-bold text-ink">{scoreboard.lastSeq}</p>
              </div>
            </div>
          </section>
        ) : null}

        <div className="mt-8 grid gap-10 lg:grid-cols-12">
          <section className="lg:col-span-7">
            <div className="flex items-center justify-between border-b border-rule pb-2">
              <h2 className="font-score text-xl font-bold uppercase tracking-wide text-ink">
                Latest deliveries
              </h2>
              <Link to="/match/demo" className="text-xs font-medium text-accent hover:underline">
                Full commentary
              </Link>
            </div>
            {balls.length === 0 ? (
              <p className="py-6 text-sm text-muted">Waiting for the next delivery.</p>
            ) : (
              <ul className="divide-y divide-rule">
                {balls.slice(0, 5).map((ball) => (
                  <li key={ball.id || ball.seq} className="flex items-start gap-3 py-3 text-sm">
                    <span className="w-9 shrink-0 pt-0.5 tabular text-xs text-muted">
                      {ball.over - 1}.{ball.ballInOver}
                    </span>
                    <BallToken token={ball.displayToken} />
                    <span className="min-w-0 flex-1 text-ink">{ball.commentary}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="lg:col-span-5">
            <div className="border-b border-rule pb-2">
              <h2 className="font-score text-xl font-bold uppercase tracking-wide text-ink">
                Around the ground
              </h2>
            </div>
            <div className="divide-y divide-rule text-sm">
              <div className="py-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-ink">Over Predictions</h3>
                  <Link to="/predictions" className="text-xs text-accent hover:underline">
                    Play
                  </Link>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Pick the run bucket (0–5, 6–10, 11+) before the first delivery of an over is
                  bowled. Exact hits score 10 points; adjacent buckets score 3.
                </p>
              </div>
              <div className="py-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-ink">Fan Chat</h3>
                  <Link to="/chat" className="text-xs text-accent hover:underline">
                    Open room
                  </Link>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Live match room capped at 5 messages per 10 seconds. Messages pass automated
                  moderation before posting.
                </p>
              </div>
              <div className="py-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-ink">Ask the Match</h3>
                  <Link to="/ask" className="text-xs text-accent hover:underline">
                    Query stats
                  </Link>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Ask about the top scorer, wickets, run rate, extras, or the last over. Answers are
                  computed directly from stored match records.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
