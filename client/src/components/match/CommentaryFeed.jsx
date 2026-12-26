import { motion } from 'framer-motion';
import { BallToken } from '../common/BallToken.jsx';
import { EmptyState } from '../common/Feedback.jsx';

export function CommentaryFeed({ balls = [], maxItems = 60 }) {
  const visible = balls.slice(0, maxItems);

  if (visible.length === 0) {
    return (
      <EmptyState
        title="No deliveries yet"
        description="Ball-by-ball commentary appears here as soon as the first delivery is bowled."
      />
    );
  }

  // Group newest-first while preserving over headers (innings + over key avoids mixing innings).
  const groups = [];
  for (const ball of visible) {
    const key = `${ball.cycle}-${ball.innings}-${ball.over}`;
    let group = groups[groups.length - 1];
    if (!group || group.key !== key) {
      group = {
        key,
        innings: ball.innings,
        over: ball.over,
        balls: [],
      };
      groups.push(group);
    }
    group.balls.push(ball);
  }

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <div key={group.key}>
          <div className="flex items-center justify-between border-b border-rule pb-1.5 text-xs">
            <span className="font-score text-sm font-semibold uppercase tracking-wider text-muted">
              Inn {group.innings} · Over {group.over}
            </span>
            <span className="tabular text-[11px] text-muted">
              {(() => {
                const total = group.balls.reduce((sum, b) => sum + (b.totalRuns || 0), 0);
                return `${total} run${total === 1 ? '' : 's'} in view`;
              })()}
            </span>
          </div>
          <ul className="divide-y divide-rule">
            {group.balls.map((ball) => {
              const isAi = ball.commentarySource === 'ai';
              const isBoundary = ball.runs === 4 || ball.runs === 6;
              return (
                <motion.li
                  key={ball.id || ball.seq}
                  initial={false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22 }}
                  className={`flex items-start gap-3 py-2.5 text-sm ${
                    ball.wicket
                      ? 'border-l-2 border-wicket bg-wicket/5 pl-2.5'
                      : isBoundary
                        ? 'border-l-2 border-boundary bg-boundary/5 pl-2.5'
                        : isAi
                          ? 'border-l-2 border-accent/70 pl-2.5'
                          : ''
                  }`}
                >
                  <div className="flex w-16 shrink-0 items-center gap-2 pt-0.5">
                    <span className="w-8 tabular text-xs text-muted">
                      {ball.over - 1}.{ball.legalBall ? ball.ballInOver : `${ball.ballInOver}*`}
                    </span>
                    <BallToken token={ball.displayToken} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="leading-snug text-ink">{ball.commentary}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted tabular">
                      <span>
                        {ball.bowler} to {ball.batter}
                      </span>
                      {ball.scoreAfter ? (
                        <span>
                          Score {ball.scoreAfter.runs}/{ball.scoreAfter.wickets}
                        </span>
                      ) : null}
                      {isAi ? (
                        <span className="rounded-sm border border-accent/40 bg-accent/10 px-1.5 py-px text-[10px] font-medium uppercase tracking-wider text-accent">
                          Desk AI
                        </span>
                      ) : null}
                    </div>
                  </div>
                </motion.li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
