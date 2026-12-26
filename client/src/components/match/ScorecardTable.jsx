import { useState } from 'react';
import { EmptyState } from '../common/Feedback.jsx';

export function ScorecardTable({ innings = [], overview = null }) {
  const [selectedNumber, setSelectedNumber] = useState(null);

  if (innings.length === 0) {
    return (
      <EmptyState
        title="Scorecard unavailable"
        description="Batting and bowling tables populate once an innings begins."
      />
    );
  }

  const activeNumber =
    selectedNumber && innings.some((i) => i.number === selectedNumber)
      ? selectedNumber
      : innings[innings.length - 1].number;
  const active = innings.find((i) => i.number === activeNumber) || innings[0];
  const batters = (active.battingStats || []).filter((b) => b.didBat || b.isOut);
  const bowlers = (active.bowlingStats || []).filter(
    (b) => b.legalBalls > 0 || b.wides > 0 || b.noBalls > 0
  );

  return (
    <div className="space-y-6">
      {overview ? (
        <div className="t-secondary flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3 text-muted">
          <div>
            <span className="font-semibold text-ink">{overview.title}</span>
            <span className="mx-2" aria-hidden="true">
              ·
            </span>
            <span>{overview.format}</span>
            <span className="mx-2" aria-hidden="true">
              ·
            </span>
            <span>{overview.venue}</span>
          </div>
          {overview.result ? (
            <span className="font-medium text-success">{overview.result}</span>
          ) : (
            <span>{overview.toss?.summary}</span>
          )}
        </div>
      ) : null}

      {innings.length > 1 ? (
        <div className="flex flex-wrap gap-2 border-b border-rule pb-2">
          {innings.map((inn) => (
            <button
              key={inn.number}
              type="button"
              onClick={() => setSelectedNumber(inn.number)}
              className={`t-control min-h-[44px] rounded-sm px-3 font-semibold transition-colors ${
                inn.number === active.number
                  ? 'bg-surface text-accent'
                  : 'text-muted hover:bg-surface/60 hover:text-ink'
              }`}
            >
              Innings {inn.number} · {inn.battingTeam} {inn.runs}/{inn.wickets} (
              {inn.overs || `${Math.floor((inn.legalBalls || 0) / 6)}.${(inn.legalBalls || 0) % 6}`}
              )
            </button>
          ))}
        </div>
      ) : null}

      <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <h3 className="t-card mb-2 font-score font-semibold uppercase tracking-wider text-muted">
          Batting — {active.battingTeam}
        </h3>
        <table className="t-secondary w-full min-w-[480px] border-collapse">
          <thead>
            <tr className="t-label border-b border-rule uppercase tracking-wider text-muted">
              <th className="py-2 text-left font-medium">Batter</th>
              <th className="py-2 text-left font-medium">Dismissal</th>
              <th className="py-2 text-right font-medium">R</th>
              <th className="py-2 text-right font-medium">B</th>
              <th className="py-2 text-right font-medium">4s</th>
              <th className="py-2 text-right font-medium">6s</th>
              <th className="py-2 text-right font-medium">SR</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rule tabular">
            {batters.map((b) => (
              <tr key={b.playerId} className="hover:bg-surface/40">
                <td className="py-2.5 font-medium text-ink">{b.name}</td>
                <td className="py-2.5 text-muted">{b.dismissalText}</td>
                <td className="py-2.5 text-right font-semibold text-ink">{b.runs}</td>
                <td className="py-2.5 text-right text-muted">{b.balls}</td>
                <td className="py-2.5 text-right text-muted">{b.fours}</td>
                <td className="py-2.5 text-right text-muted">{b.sixes}</td>
                <td className="py-2.5 text-right text-muted">
                  {Number(b.strikeRate || 0).toFixed(1)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-rule text-muted">
              <td className="py-2.5 font-medium text-ink" colSpan={2}>
                Extras ({active.extras?.wides || 0}w, {active.extras?.noBalls || 0}nb,{' '}
                {active.extras?.byes || 0}b, {active.extras?.legByes || 0}lb)
              </td>
              <td className="py-2.5 text-right font-semibold text-ink tabular" colSpan={5}>
                {active.extras?.total || 0}
              </td>
            </tr>
            <tr className="border-t border-rule">
              <td className="py-2.5 font-semibold text-ink" colSpan={2}>
                Total ({Math.floor((active.legalBalls || 0) / 6)}.{(active.legalBalls || 0) % 6} ov,
                RR {Number(active.runRate || 0).toFixed(2)})
              </td>
              <td className="py-2.5 text-right font-score text-xl font-bold text-ink" colSpan={5}>
                {active.runs}/{active.wickets}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {active.powerplay ? (
        <div className="t-secondary flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-3 tabular">
          <span className="font-score text-base font-semibold uppercase tracking-wider text-muted">
            Powerplay (Overs {active.powerplay.oversRange})
          </span>
          <span className="text-ink">
            {active.powerplay.runs}/{active.powerplay.wickets} ({active.powerplay.overs} ov, RR{' '}
            {Number(active.powerplay.runRate || 0).toFixed(2)})
          </span>
        </div>
      ) : null}

      {active.fallOfWickets?.length > 0 ? (
        <div className="border-t border-rule pt-3">
          <h3 className="t-card mb-1.5 font-score font-semibold uppercase tracking-wider text-muted">
            Fall of wickets
          </h3>
          <p className="t-secondary leading-relaxed text-muted tabular">
            {active.fallOfWickets
              .map((f) => `${f.wicket}-${f.runs} (${f.batterName}, ${f.overText})`)
              .join(' · ')}
          </p>
        </div>
      ) : null}

      {active.partnerships ? (
        <div className="border-t border-rule pt-3">
          <h3 className="t-card mb-2 font-score font-semibold uppercase tracking-wider text-muted">
            Partnerships
          </h3>
          {!active.partnerships.available ? (
            <p className="t-secondary text-muted">
              Not available — {active.partnerships.reason || 'legacy deliveries lack pair data.'}
            </p>
          ) : active.partnerships.items.length === 0 ? (
            <p className="t-secondary text-muted">No partnerships recorded yet.</p>
          ) : (
            <ul className="divide-y divide-rule tabular">
              {active.partnerships.items.map((p, idx) => (
                <li
                  key={`${p.wicket}-${idx}`}
                  className="t-secondary flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <span className="text-ink">
                    <strong className="text-muted">#{p.wicket}</strong> {p.batters[0]?.name} &amp;{' '}
                    {p.batters[1]?.name}
                  </span>
                  <span className="font-medium text-ink">
                    {p.runs} ({p.balls} balls)
                    {!p.broken ? <span className="ml-1 text-accent">*</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      <div className="-mx-4 overflow-x-auto border-t border-rule px-4 pt-4 md:mx-0 md:px-0">
        <h3 className="t-card mb-2 font-score font-semibold uppercase tracking-wider text-muted">
          Bowling — {active.bowlingTeam}
        </h3>
        {bowlers.length === 0 ? (
          <p className="t-secondary text-muted">No deliveries bowled yet.</p>
        ) : (
          <table className="t-secondary w-full min-w-[440px] border-collapse">
            <thead>
              <tr className="t-label border-b border-rule uppercase tracking-wider text-muted">
                <th className="py-2 text-left font-medium">Bowler</th>
                <th className="py-2 text-right font-medium">O</th>
                <th className="py-2 text-right font-medium">M</th>
                <th className="py-2 text-right font-medium">R</th>
                <th className="py-2 text-right font-medium">W</th>
                <th className="py-2 text-right font-medium">Econ</th>
                <th className="py-2 text-right font-medium">Wd</th>
                <th className="py-2 text-right font-medium">Nb</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule tabular">
              {bowlers.map((b) => (
                <tr key={b.playerId} className="hover:bg-surface/40">
                  <td className="py-2.5 font-medium text-ink">{b.name}</td>
                  <td className="py-2.5 text-right text-muted">{b.overs}</td>
                  <td className="py-2.5 text-right text-muted">{b.maidens}</td>
                  <td className="py-2.5 text-right text-muted">{b.runsConceded}</td>
                  <td className="py-2.5 text-right font-semibold text-ink">{b.wickets}</td>
                  <td className="py-2.5 text-right text-muted">
                    {Number(b.economy || 0).toFixed(2)}
                  </td>
                  <td className="py-2.5 text-right text-muted">{b.wides}</td>
                  <td className="py-2.5 text-right text-muted">{b.noBalls}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
