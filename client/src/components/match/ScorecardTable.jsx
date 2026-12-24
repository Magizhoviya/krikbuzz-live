import { useState } from 'react';
import { EmptyState } from '../common/Feedback.jsx';

export function ScorecardTable({ innings = [] }) {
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
      {innings.length > 1 ? (
        <div className="flex gap-2 border-b border-rule pb-2">
          {innings.map((inn) => (
            <button
              key={inn.number}
              type="button"
              onClick={() => setSelectedNumber(inn.number)}
              className={`rounded-sm px-3 py-1 text-xs font-semibold transition-colors ${
                inn.number === active.number
                  ? 'bg-surface text-accent'
                  : 'text-muted hover:bg-surface/60 hover:text-ink'
              }`}
            >
              Innings {inn.number} · {inn.battingTeam} {inn.runs}/{inn.wickets}
            </button>
          ))}
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <h3 className="mb-2 font-score text-base font-semibold uppercase tracking-wider text-muted">
          Batting — {active.battingTeam}
        </h3>
        <table className="w-full min-w-[460px] border-collapse text-xs">
          <thead>
            <tr className="border-b border-rule text-[11px] uppercase tracking-wider text-muted">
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
                <td className="py-2 font-medium text-ink">{b.name}</td>
                <td className="py-2 text-muted">{b.dismissalText}</td>
                <td className="py-2 text-right font-semibold text-ink">{b.runs}</td>
                <td className="py-2 text-right text-muted">{b.balls}</td>
                <td className="py-2 text-right text-muted">{b.fours}</td>
                <td className="py-2 text-right text-muted">{b.sixes}</td>
                <td className="py-2 text-right text-muted">
                  {Number(b.strikeRate || 0).toFixed(1)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-rule text-xs text-muted">
              <td className="py-2 font-medium text-ink" colSpan={2}>
                Extras ({active.extras?.wides || 0}w, {active.extras?.noBalls || 0}nb,{' '}
                {active.extras?.byes || 0}b, {active.extras?.legByes || 0}lb)
              </td>
              <td className="py-2 text-right font-semibold text-ink tabular" colSpan={5}>
                {active.extras?.total || 0}
              </td>
            </tr>
            <tr className="border-t border-rule text-xs">
              <td className="py-2 font-semibold text-ink" colSpan={2}>
                Total ({Math.floor((active.legalBalls || 0) / 6)}.{(active.legalBalls || 0) % 6} ov)
              </td>
              <td className="py-2 text-right font-score text-base font-bold text-ink" colSpan={5}>
                {active.runs}/{active.wickets}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {active.fallOfWickets?.length > 0 ? (
        <div className="border-t border-rule pt-3">
          <h3 className="mb-1.5 font-score text-sm font-semibold uppercase tracking-wider text-muted">
            Fall of wickets
          </h3>
          <p className="text-xs leading-relaxed text-muted tabular">
            {active.fallOfWickets
              .map((f) => `${f.wicket}-${f.runs} (${f.batterName}, ${f.overText})`)
              .join(' · ')}
          </p>
        </div>
      ) : null}

      <div className="overflow-x-auto border-t border-rule pt-4">
        <h3 className="mb-2 font-score text-base font-semibold uppercase tracking-wider text-muted">
          Bowling — {active.bowlingTeam}
        </h3>
        {bowlers.length === 0 ? (
          <p className="text-xs text-muted">No deliveries bowled yet.</p>
        ) : (
          <table className="w-full min-w-[420px] border-collapse text-xs">
            <thead>
              <tr className="border-b border-rule text-[11px] uppercase tracking-wider text-muted">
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
                  <td className="py-2 font-medium text-ink">{b.name}</td>
                  <td className="py-2 text-right text-muted">{b.overs}</td>
                  <td className="py-2 text-right text-muted">{b.maidens}</td>
                  <td className="py-2 text-right text-muted">{b.runsConceded}</td>
                  <td className="py-2 text-right font-semibold text-ink">{b.wickets}</td>
                  <td className="py-2 text-right text-muted">
                    {Number(b.economy || 0).toFixed(2)}
                  </td>
                  <td className="py-2 text-right text-muted">{b.wides}</td>
                  <td className="py-2 text-right text-muted">{b.noBalls}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
