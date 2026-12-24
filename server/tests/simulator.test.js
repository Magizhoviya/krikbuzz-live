import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clearTestDb, startTestDb, stopTestDb } from './setup.js';
import { ensureDemoMatch, simulateNextBall } from '../src/modules/simulator/engine.js';
import { acquireLease, LeaseLostError } from '../src/modules/simulator/lease.js';
import { Match } from '../src/modules/matches/match.model.js';
import { Innings } from '../src/modules/innings/innings.model.js';
import { Ball } from '../src/modules/balls/ball.model.js';

before(async () => {
  await startTestDb();
});

beforeEach(async () => {
  await clearTestDb();
});

after(async () => {
  await stopTestDb();
});

describe('Simulator & cricket scoring rules', () => {
  it('handles wides, no-balls, free hits, byes, and leg-byes accurately', async () => {
    await ensureDemoMatch('demo');

    // 1. Wide (not legal, charged to bowler, no batter ball faced)
    const wide = await simulateNextBall('demo', {
      outcomeOverride: { extrasType: 'wide', runs: 0, extras: 1, wicket: false },
    });
    assert.equal(wide.ball.seq, 1);
    assert.equal(wide.ball.legalBall, false);
    assert.equal(wide.scoreboard.legalBalls, 0);
    assert.equal(wide.scoreboard.score, 1);
    assert.equal(wide.scoreboard.lastStartedOver, 1);
    assert.equal(wide.scoreboard.bowler.runsConceded, 1);
    assert.equal(wide.scoreboard.striker.balls, 0);

    // 2. No-ball with 4 off the bat (sets free hit, charged 5 to bowler, batter faces ball)
    const nb = await simulateNextBall('demo', {
      outcomeOverride: { extrasType: 'noball', runs: 4, extras: 1, wicket: false },
    });
    assert.equal(nb.ball.seq, 2);
    assert.equal(nb.ball.legalBall, false);
    assert.equal(nb.scoreboard.score, 6);
    assert.equal(nb.scoreboard.legalBalls, 0);
    assert.equal(nb.scoreboard.freeHit, true);
    assert.equal(nb.scoreboard.bowler.runsConceded, 6);
    assert.equal(nb.scoreboard.striker.runs, 4);
    assert.equal(nb.scoreboard.striker.balls, 1);

    // 3. Free hit delivery with bowled outcome -> prevented, legal ball clears freeHit
    const fh = await simulateNextBall('demo', {
      outcomeOverride: {
        extrasType: 'none',
        runs: 0,
        extras: 0,
        wicket: true,
        dismissalType: 'bowled',
      },
    });
    assert.equal(fh.ball.freeHitDelivery, true);
    assert.equal(fh.ball.wicket, false);
    assert.equal(fh.scoreboard.wickets, 0);
    assert.equal(fh.scoreboard.freeHit, false);
    assert.equal(fh.scoreboard.legalBalls, 1);

    // 4. Bye (legal, NOT charged to bowler, rotates strike on odd runs)
    const strikerBefore = fh.scoreboard.striker.id;
    const bye = await simulateNextBall('demo', {
      outcomeOverride: { extrasType: 'bye', runs: 0, extras: 1, wicket: false },
    });
    assert.equal(bye.ball.legalBall, true);
    assert.equal(bye.scoreboard.score, 7);
    assert.equal(bye.scoreboard.bowler.runsConceded, 6); // unchanged!
    assert.notEqual(bye.scoreboard.striker.id, strikerBefore);

    // 5. Leg-bye (2 runs, legal, NOT charged to bowler)
    const lb = await simulateNextBall('demo', {
      outcomeOverride: { extrasType: 'legbye', runs: 0, extras: 2, wicket: false },
    });
    assert.equal(lb.scoreboard.score, 9);
    assert.equal(lb.scoreboard.bowler.runsConceded, 6);
    assert.equal(lb.scoreboard.legalBalls, 3);
    assert.equal(lb.scoreboard.overs, '0.3');

    const innings = await Innings.findOne({ matchId: 'demo', cycle: 1, number: 1 }).lean();
    assert.equal(innings.extras.wides, 1);
    assert.equal(innings.extras.noBalls, 1);
    assert.equal(innings.extras.byes, 1);
    assert.equal(innings.extras.legByes, 2);
    assert.equal(innings.extras.total, 5);
  });

  it('changes bowler after each over and never allows consecutive overs or >4 overs', async () => {
    await ensureDemoMatch('demo');
    let previousBowlerId = null;

    // Bowl 20 full overs (120 legal balls)
    for (let i = 0; i < 120; i += 1) {
      const res = await simulateNextBall('demo', {
        outcomeOverride: { extrasType: 'none', runs: 1, extras: 0, wicket: false },
      });
      if (i % 6 === 0) {
        if (previousBowlerId) {
          assert.notEqual(
            res.ball.bowlerId,
            previousBowlerId,
            `Same bowler bowled consecutive overs at ball ${i + 1}`
          );
        }
        previousBowlerId = res.ball.bowlerId;
      }
      if (i === 119) {
        assert.equal(res.inningsCompleted, true);
        assert.equal(res.scoreboard.currentInnings, 2);
        assert.equal(res.scoreboard.status, 'innings_break');
        assert.equal(res.scoreboard.target, 121);
      }
    }

    const inn1 = await Innings.findOne({ matchId: 'demo', cycle: 1, number: 1 }).lean();
    for (const bowler of inn1.bowlingStats) {
      assert.ok(bowler.legalBalls <= 24, `${bowler.name} exceeded 4 overs`);
    }
  });

  it('handles all out, successful chase, cycle restart, and keeps seq monotonic across cycles', async () => {
    await ensureDemoMatch('demo');

    // All out in innings 1 for 0 runs
    for (let i = 0; i < 10; i += 1) {
      await simulateNextBall('demo', {
        outcomeOverride: {
          extrasType: 'none',
          runs: 0,
          extras: 0,
          wicket: true,
          dismissalType: 'bowled',
        },
      });
    }

    const afterInn1 = await Match.findOne({ matchId: 'demo' }).lean();
    assert.equal(afterInn1.currentInnings, 2);
    assert.equal(afterInn1.target, 1);
    assert.equal(afterInn1.lastSeq, 10);

    // Chase target on 1st ball of innings 2
    const chase = await simulateNextBall('demo', {
      outcomeOverride: { extrasType: 'none', runs: 4, extras: 0, wicket: false },
      cyclePauseMs: 0,
    });
    assert.equal(chase.matchCompleted, true);
    assert.equal(chase.scoreboard.status, 'completed');
    assert.match(chase.scoreboard.result, /won by 10 wickets/);
    assert.equal(chase.ball.seq, 11);

    // Next tick starts cycle 2 while keeping lastSeq = 11
    const restarted = await simulateNextBall('demo', { cyclePauseMs: 0 });
    assert.equal(restarted.cycleStarted, true);
    assert.equal(restarted.cycle, 2);
    assert.equal(restarted.scoreboard.lastSeq, 11);
    assert.equal(restarted.scoreboard.score, 0);

    const nextBall = await simulateNextBall('demo', {
      outcomeOverride: { extrasType: 'none', runs: 2, extras: 0, wicket: false },
    });
    assert.equal(nextBall.ball.cycle, 2);
    assert.equal(nextBall.ball.seq, 12);

    const allBalls = await Ball.find({ matchId: 'demo' }).sort({ seq: 1 }).lean();
    assert.equal(allBalls.length, 12);
    assert.deepEqual(
      allBalls.map((b) => b.seq),
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
    );
  });

  it('prevents a second worker from acquiring an active lease and blocks stale commits', async () => {
    await ensureDemoMatch('demo');

    const lease1 = await acquireLease({ matchId: 'demo', ownerId: 'worker-1', ttlMs: 5000 });
    assert.ok(lease1);

    // Active lease blocks worker-2
    const blocked = await acquireLease({ matchId: 'demo', ownerId: 'worker-2', ttlMs: 5000 });
    assert.equal(blocked, null);

    // Simulate worker-1 lease expiry by pushing expiresAt into the past
    const { SimulatorLease } = await import('../src/modules/simulator/lease.model.js');
    await SimulatorLease.updateOne(
      { matchId: 'demo' },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );

    const lease2 = await acquireLease({ matchId: 'demo', ownerId: 'worker-2', ttlMs: 5000 });
    assert.ok(lease2);
    assert.equal(lease2.fencingToken, lease1.fencingToken + 1);

    // Stale worker-1 must NOT be allowed to commit
    await assert.rejects(
      () =>
        simulateNextBall('demo', {
          lease: lease1,
          outcomeOverride: { extrasType: 'none', runs: 6, extras: 0, wicket: false },
        }),
      LeaseLostError
    );

    // worker-2 commits cleanly
    const ok = await simulateNextBall('demo', {
      lease: lease2,
      outcomeOverride: { extrasType: 'none', runs: 2, extras: 0, wicket: false },
    });
    assert.equal(ok.committed, true);
    assert.equal(ok.ball.seq, 1);
  });
});
