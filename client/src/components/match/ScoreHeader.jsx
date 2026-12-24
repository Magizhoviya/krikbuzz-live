import { motion } from 'framer-motion';
import { TeamMark } from '../common/TeamMark.jsx';
import { BallToken } from '../common/BallToken.jsx';
import { StatusTag } from '../common/Feedback.jsx';

export function ScoreHeader({ scoreboard, lastEvent }) {
  if (!scoreboard) return null;

  const home = scoreboard.teams?.home;
  const away = scoreboard.teams?.away;
  const batting = scoreboard.battingTeam === home?.code ? home : away;
  const bowling = scoreboard.battingTeam === home?.code ? away : home;

  const isWicketPulse = lastEvent?.kind === 'wicket';
  const isBoundaryPulse = lastEvent?.kind === 'four' || lastEvent?.kind === 'six';

  const overBalls = scoreboard.currentOverBalls || [];

  return (
    <section
      aria-label="Live scoreboard"
      className={`border-b border-rule bg-secondary px-4 py-3 md:rounded-lg md:border md:p-5 ${
        isWicketPulse ? 'event-wicket-pulse border-wicket/60' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <div className="flex items-center gap-2">
          <StatusTag status={scoreboard.status} />
          <span className="font-medium text-ink">
            {home?.code} vs {away?.code}
          </span>
          <span aria-hidden="true">·</span>
          <span>Inn {scoreboard.currentInnings}</span>
          <span aria-hidden="true" className="hidden sm:inline">
            ·
          </span>
          <span className="hidden sm:inline">{scoreboard.toss?.summary}</span>
        </div>
        <span className="tabular text-[11px]">
          Cycle {scoreboard.cycle} · seq {scoreboard.lastSeq}
        </span>
      </div>

      <div className="mt-2.5 flex flex-wrap items-end justify-between gap-3 md:mt-3">
        <div className="flex items-center gap-3">
          <TeamMark code={batting?.code} color={batting?.color} size={36} />
          <div>
            <p className="font-score text-sm font-semibold uppercase tracking-wider text-muted">
              {batting?.name}
            </p>
            <div className="flex items-baseline gap-2.5">
              <motion.span
                key={`${scoreboard.score}-${scoreboard.wickets}-${scoreboard.legalBalls}`}
                initial={{ opacity: 0.7, y: -3 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22 }}
                className={`font-score text-5xl font-bold leading-none md:text-6xl ${
                  isWicketPulse ? 'text-wicket' : isBoundaryPulse ? 'text-boundary' : 'text-ink'
                }`}
              >
                {scoreboard.score}/{scoreboard.wickets}
              </motion.span>
              <span className="font-score text-2xl font-medium text-muted md:text-3xl">
                ({scoreboard.overs})
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-right">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-muted">CRR</p>
            <p className="font-score text-xl font-semibold text-ink">
              {Number(scoreboard.runRate || 0).toFixed(2)}
            </p>
          </div>
          {scoreboard.requiredRunRate !== null && scoreboard.requiredRunRate !== undefined ? (
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted">RRR</p>
              <p className="font-score text-xl font-semibold text-accent">
                {Number(scoreboard.requiredRunRate).toFixed(2)}
              </p>
            </div>
          ) : null}
          {scoreboard.target !== null && scoreboard.target !== undefined ? (
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted">Target</p>
              <p className="font-score text-xl font-semibold text-ink">{scoreboard.target}</p>
            </div>
          ) : null}
        </div>
      </div>

      {scoreboard.equation ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-medium md:mt-3">
          <span className={scoreboard.status === 'completed' ? 'text-success' : 'text-accent'}>
            {scoreboard.equation}
          </span>
          {scoreboard.freeHit ? (
            <span className="rounded-sm border border-boundary/50 bg-boundary/15 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-boundary">
              Free hit
            </span>
          ) : null}
        </div>
      ) : scoreboard.freeHit ? (
        <div className="mt-2">
          <span className="rounded-sm border border-boundary/50 bg-boundary/15 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-boundary">
            Free hit
          </span>
        </div>
      ) : null}

      <div className="mt-3 grid gap-3 border-t border-rule pt-3 sm:grid-cols-2">
        <div className="space-y-1 text-xs tabular">
          {scoreboard.striker ? (
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-ink">
                {scoreboard.striker.name}
                <span className="ml-1 text-accent" aria-label="on strike">
                  *
                </span>
              </span>
              <span className="text-ink">
                <strong className="font-semibold">{scoreboard.striker.runs}</strong>
                <span className="ml-1 text-muted">({scoreboard.striker.balls})</span>
                <span className="ml-2 hidden text-muted sm:inline">
                  4s:{scoreboard.striker.fours} 6s:{scoreboard.striker.sixes}
                </span>
              </span>
            </div>
          ) : null}
          {scoreboard.nonStriker ? (
            <div className="flex items-center justify-between gap-2 text-muted">
              <span>{scoreboard.nonStriker.name}</span>
              <span>
                <span className="text-ink">{scoreboard.nonStriker.runs}</span>
                <span className="ml-1">({scoreboard.nonStriker.balls})</span>
                <span className="ml-2 hidden sm:inline">
                  4s:{scoreboard.nonStriker.fours} 6s:{scoreboard.nonStriker.sixes}
                </span>
              </span>
            </div>
          ) : null}
        </div>

        <div className="space-y-1.5 text-xs tabular sm:border-l sm:border-rule sm:pl-4">
          {scoreboard.bowler ? (
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-ink">
                {scoreboard.bowler.name}{' '}
                <span className="text-[11px] text-muted">({bowling?.code})</span>
              </span>
              <span className="text-ink">
                {scoreboard.bowler.wickets}/{scoreboard.bowler.runsConceded}{' '}
                <span className="text-muted">
                  ({Math.floor((scoreboard.bowler.legalBalls || 0) / 6)}.
                  {(scoreboard.bowler.legalBalls || 0) % 6})
                </span>
              </span>
            </div>
          ) : null}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="mr-1 shrink-0 text-[11px] uppercase tracking-wider text-muted">
              Over {scoreboard.currentOver}
            </span>
            {overBalls.length > 0 ? (
              overBalls.map((token, idx) => <BallToken key={`${idx}-${token}`} token={token} />)
            ) : (
              <span className="text-[11px] text-muted">Waiting for first ball</span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
