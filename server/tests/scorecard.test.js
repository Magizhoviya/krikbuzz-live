import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { clearTestDb, startTestDb, stopTestDb } from './setup.js';
import { createApp } from '../src/app.js';
import { ensureDemoMatch, simulateNextBall } from '../src/modules/simulator/engine.js';
import { computePartnershipsFromBalls } from '../src/modules/matches/scorecard.service.js';
import { createCricketProvider } from '../src/modules/realMatches/cricketProvider.service.js';
import { Ball } from '../src/modules/balls/ball.model.js';

let app;

before(async () => {
  await startTestDb();
  app = createApp();
});

beforeEach(async () => {
  await clearTestDb();
  await ensureDemoMatch('demo');
});

after(async () => {
  await stopTestDb();
});

describe('Complete scorecard (hand-worked fixture) & real match provider', () => {
  it('computes batting, bowling, maidens, extras, FoW, powerplay, and partnerships accurately', async () => {
    // Hand-worked 2-over sequence:
    // Over 1 (8 deliveries total because of 1 wide + 1 no-ball):
    //   Wd(1), Nb+4(5), 4(4), 1b(1, not charged to bowler), 2lb(2, not charged), 0, caught W, 1
    //   Total runs = 1+5+4+1+2+0+0+1 = 14, Wickets = 1, Legal balls = 6
    //   Bowler 1 charged = 1 + 5 + 4 + 0 + 0 + 1 = 11 (NOT bye 1 or legbye 2!)
    //   Extras: 1w + 1nb + 1b + 2lb = 5
    // Over 2 (6 legal deliveries by bowler 2):
    //   0, 0, run_out W(0), 0, 1b(1, NOT charged to bowler 2!), 0
    //   Total runs in over 2 = 1, Wickets = 1 (run_out NOT credited to bowler 2!), Maidens for bowler 2 = 1!
    const deliveries = [
      { extrasType: 'wide', runs: 0, extras: 1, wicket: false },
      { extrasType: 'noball', runs: 4, extras: 1, wicket: false },
      { extrasType: 'none', runs: 4, extras: 0, wicket: false },
      { extrasType: 'bye', runs: 0, extras: 1, wicket: false },
      { extrasType: 'legbye', runs: 0, extras: 2, wicket: false },
      { extrasType: 'none', runs: 0, extras: 0, wicket: false },
      { extrasType: 'none', runs: 0, extras: 0, wicket: true, dismissalType: 'caught' },
      { extrasType: 'none', runs: 1, extras: 0, wicket: false },
      // Over 2 (bowler 2 maiden with a run-out and a bye)
      { extrasType: 'none', runs: 0, extras: 0, wicket: false },
      { extrasType: 'none', runs: 0, extras: 0, wicket: false },
      { extrasType: 'none', runs: 0, extras: 0, wicket: true, dismissalType: 'run_out' },
      { extrasType: 'none', runs: 0, extras: 0, wicket: false },
      { extrasType: 'bye', runs: 0, extras: 1, wicket: false },
      { extrasType: 'none', runs: 0, extras: 0, wicket: false },
    ];

    for (const outcome of deliveries) {
      await simulateNextBall('demo', { outcomeOverride: outcome });
    }

    const res = await request(app).get('/api/matches/demo/scorecard');
    assert.equal(res.status, 200);

    const inn1 = res.body.innings[0];
    assert.equal(inn1.runs, 15);
    assert.equal(inn1.wickets, 2);
    assert.equal(inn1.legalBalls, 12);
    assert.equal(inn1.overs, '2.0');
    assert.equal(inn1.runRate, 7.5);
    assert.deepEqual(inn1.extras, { total: 6, wides: 1, noBalls: 1, byes: 2, legByes: 2 });

    // Verify bowler 1 figures.
    const b1 = inn1.bowlingStats[0];
    assert.equal(b1.overs, '1.0');
    assert.equal(b1.runsConceded, 11);
    assert.equal(b1.wickets, 1);
    assert.equal(b1.maidens, 0);
    assert.equal(b1.wides, 1);
    assert.equal(b1.noBalls, 1);

    // Verify bowler 2 figures (maiden over despite 1 bye, 0 wickets despite run out!).
    const b2 = inn1.bowlingStats[1];
    assert.equal(b2.overs, '1.0');
    assert.equal(b2.runsConceded, 0);
    assert.equal(b2.maidens, 1);
    assert.equal(b2.wickets, 0);

    // Verify FoW, powerplay, partnerships, overview, and liveState.
    assert.equal(inn1.fallOfWickets.length, 2);
    assert.equal(inn1.powerplay.runs, 15);
    assert.equal(inn1.powerplay.wickets, 2);
    assert.equal(inn1.partnerships.available, true);
    assert.ok(inn1.partnerships.items.length >= 2);
    assert.equal(res.body.overview.format, 'T20');
    assert.equal(res.body.liveState.lastSixBalls.length, 6);

    // Verify DB health endpoint works and /api/health keeps exact contract.
    const h = await request(app).get('/api/health');
    assert.deepEqual(h.body, { status: 'ok' });
    const hdb = await request(app).get('/api/health/db');
    assert.equal(hdb.status, 200);
    assert.equal(hdb.body.db.connected, true);
  });

  it('marks partnerships unavailable for legacy balls missing nonStrikerId instead of guessing', async () => {
    const legacy = computePartnershipsFromBalls([
      { batterId: 'p1', batter: 'A. Nair', nonStrikerId: null, totalRuns: 4, legalBall: true },
    ]);
    assert.equal(legacy.available, false);
    assert.match(legacy.reason, /non-striker/i);

    // Confirm new Ball records populate nonStrikerId and bowlerChargedRuns.
    await simulateNextBall('demo', {
      outcomeOverride: { extrasType: 'bye', runs: 0, extras: 1, wicket: false },
    });
    const ball = await Ball.findOne({ matchId: 'demo', seq: 1 }).lean();
    assert.ok(ball.nonStrikerId);
    assert.equal(ball.bowlerChargedRuns, 0);
    assert.equal(ball.isPowerplay, true);
  });

  it('real match provider caches responses, handles outages with stale fallback, and reports unconfigured cleanly', async () => {
    const unconfigured = createCricketProvider({ apiKeyGetter: () => '' });
    const emptyRes = await unconfigured.getCurrentMatches();
    assert.equal(emptyRes.configured, false);
    assert.deepEqual(emptyRes.matches, []);

    let calls = 0;
    let shouldFail = false;
    const provider = createCricketProvider({
      apiKeyGetter: () => 'sample-test-key',
      cacheTtlMs: 50,
      fetchFn: async () => {
        calls += 1;
        if (shouldFail) throw new Error('Network down');
        return {
          ok: true,
          json: async () => ({
            status: 'success',
            data: [
              {
                id: 'real-1',
                name: 'Sample Fixture A vs B',
                matchType: 't20',
                status: 'In progress',
                matchStarted: true,
                matchEnded: false,
                venue: 'Test Venue',
                teams: ['Team A', 'Team B'],
                score: [{ r: 100, w: 2, o: 12.1, inning: 'Team A Inn 1' }],
              },
            ],
          }),
        };
      },
    });

    const first = await provider.getCurrentMatches();
    assert.equal(first.configured, true);
    assert.equal(first.stale, false);
    assert.equal(first.matches[0].predictionsEnabled, false);
    assert.equal(first.matches[0].commentary, 'Not available');
    assert.equal(calls, 1);

    // Within TTL -> served from cache.
    const second = await provider.getCurrentMatches();
    assert.equal(second.cached, true);
    assert.equal(calls, 1);

    // After TTL + upstream failure -> returns stale cached data cleanly.
    await new Promise((r) => setTimeout(r, 65));
    shouldFail = true;
    const third = await provider.getCurrentMatches();
    assert.equal(third.stale, true);
    assert.equal(third.matches.length, 1);
  });
});
