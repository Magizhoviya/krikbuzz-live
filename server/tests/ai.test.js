import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { clearTestDb, startTestDb, stopTestDb } from './setup.js';
import { createApp } from '../src/app.js';
import { BUS_CHANNELS, createIpcEventBus } from '../src/config/eventBus.js';
import { ensureDemoMatch, simulateNextBall } from '../src/modules/simulator/engine.js';
import { createCommentaryQueue } from '../src/modules/commentary/commentary.service.js';
import { setAskIntentClassifier } from '../src/modules/ask/ask.service.js';
import { Ball } from '../src/modules/balls/ball.model.js';
import { Innings } from '../src/modules/innings/innings.model.js';

let app;
let eventBus;
let publishedEvents = [];

before(async () => {
  await startTestDb();
  eventBus = createIpcEventBus({ isWorker: false });
  await eventBus.subscribe(BUS_CHANNELS.MATCH_EVENTS, (ev) => publishedEvents.push(ev));
  app = createApp({ eventBus });
});

beforeEach(async () => {
  await clearTestDb();
  await ensureDemoMatch('demo');
  publishedEvents = [];
  setAskIntentClassifier(null);
});

after(async () => {
  setAskIntentClassifier(null);
  await eventBus.close();
  await stopTestDb();
});

describe('AI commentary queue & Ask the Match', () => {
  it('upgrades ball commentary asynchronously and never blocks on Gemini failure', async () => {
    const b1 = await simulateNextBall('demo', {
      outcomeOverride: { extrasType: 'none', runs: 4, extras: 0, wicket: false },
    });
    const b2 = await simulateNextBall('demo', {
      outcomeOverride: { extrasType: 'none', runs: 0, extras: 0, wicket: false },
    });

    const queue = createCommentaryQueue({
      eventBus,
      maxQueueSize: 5,
      maxRpm: 10,
      isEnabled: () => true,
      generator: async (ball) => {
        if (ball.seq === 1) return 'Driven crisply past cover for four runs.';
        throw new Error('Gemini 429 rate limited');
      },
    });

    // enqueue returns synchronously without waiting for generator.
    assert.equal(queue.enqueue(b1.ball), true);
    assert.equal(queue.enqueue(b2.ball), true);
    await queue.waitUntilIdle();

    const updatedB1 = await Ball.findById(b1.ball.id).lean();
    const updatedB2 = await Ball.findById(b2.ball.id).lean();
    assert.equal(updatedB1.commentarySource, 'ai');
    assert.equal(updatedB1.commentary, 'Driven crisply past cover for four runs.');
    assert.equal(updatedB2.commentarySource, 'system');

    const commEvents = publishedEvents.filter((e) => e.type === 'commentary_update');
    assert.equal(commEvents.length, 1);
    assert.equal(commEvents[0].ballId, b1.ball.id);
    assert.equal(commEvents[0].seq, 1);

    const status = queue.getStatus();
    assert.equal(status.generatedCount, 1);
    assert.equal(status.errorCount, 1);
    assert.equal(status.fallbackCount, 1);
  });

  it('bounds the commentary queue and enforces RPM limits', async () => {
    const balls = [];
    for (let i = 0; i < 4; i += 1) {
      const sim = await simulateNextBall('demo', {
        outcomeOverride: { extrasType: 'none', runs: 1, extras: 0, wicket: false },
      });
      balls.push(sim.ball);
    }

    let calls = 0;
    const queue = createCommentaryQueue({
      eventBus,
      maxQueueSize: 2,
      maxRpm: 1,
      isEnabled: () => true,
      generator: async () => {
        calls += 1;
        await new Promise((r) => setTimeout(r, 30));
        return 'Quiet single into the gap.';
      },
    });

    queue.enqueue(balls[0]);
    queue.enqueue(balls[1]);
    queue.enqueue(balls[2]);
    queue.enqueue(balls[3]);
    await queue.waitUntilIdle();

    assert.equal(calls, 1);
    const status = queue.getStatus();
    assert.ok(status.rateLimitedCount + status.droppedQueueCount >= 3);
  });

  it('answers supported match questions strictly from MongoDB facts and refuses unsupported ones', async () => {
    await simulateNextBall('demo', {
      outcomeOverride: { extrasType: 'none', runs: 4, extras: 0, wicket: false },
    });
    await simulateNextBall('demo', {
      outcomeOverride: { extrasType: 'wide', runs: 0, extras: 1, wicket: false },
    });
    await simulateNextBall('demo', {
      outcomeOverride: { extrasType: 'none', runs: 6, extras: 0, wicket: false },
    });
    await simulateNextBall('demo', {
      outcomeOverride: {
        extrasType: 'none',
        runs: 0,
        extras: 0,
        wicket: true,
        dismissalType: 'bowled',
      },
    });
    await simulateNextBall('demo', {
      outcomeOverride: { extrasType: 'none', runs: 2, extras: 0, wicket: false },
    });

    const inn = await Innings.findOne({ matchId: 'demo', cycle: 1, number: 1 }).lean();

    const scoreRes = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the current score?' });
    assert.equal(scoreRes.status, 200);
    assert.equal(scoreRes.body.supported, true);
    assert.equal(scoreRes.body.intent, 'current_score');
    assert.equal(scoreRes.body.groundedFacts.score, inn.runs);
    assert.equal(scoreRes.body.groundedFacts.wickets, inn.wickets);

    const topRes = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who is the top scorer?' });
    assert.equal(topRes.body.supported, true);
    assert.equal(topRes.body.groundedFacts.runs, 10); // 4 + 6

    const extrasRes = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'How many extras?' });
    assert.equal(extrasRes.body.groundedFacts.total, inn.extras.total);
    assert.equal(extrasRes.body.groundedFacts.wides, 1);

    const lastFiveRes = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Show the last five balls' });
    assert.equal(lastFiveRes.body.groundedFacts.count, 5);
    assert.deepEqual(lastFiveRes.body.groundedFacts.tokens, ['4', 'Wd', '6', 'W', '2']);

    const wicketsRes = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who has the most wickets?' });
    assert.equal(wicketsRes.body.groundedFacts.totalWickets, 1);

    const unsupportedRes = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who will win the World Cup in 2031?' });
    assert.equal(unsupportedRes.status, 200);
    assert.equal(unsupportedRes.body.supported, false);
    assert.equal(unsupportedRes.body.intent, 'unsupported');
    assert.match(unsupportedRes.body.answer, /only answer verified match questions/i);
  });
});
