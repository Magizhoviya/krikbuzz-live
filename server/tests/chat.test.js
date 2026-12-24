import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { clearTestDb, startTestDb, stopTestDb } from './setup.js';
import { createApp } from '../src/app.js';
import { BUS_CHANNELS, createIpcEventBus } from '../src/config/eventBus.js';
import { ensureDemoMatch } from '../src/modules/simulator/engine.js';
import { createSlidingWindowLimiter } from '../src/middleware/rateLimit.js';
import {
  resetModerationStats,
  setModerationClassifier,
} from '../src/modules/moderation/moderation.service.js';
import { ChatMessage } from '../src/modules/chat/chat.model.js';

let app;
let eventBus;
let chatLimiter;
let publishedEvents = [];

before(async () => {
  await startTestDb();
  eventBus = createIpcEventBus({ isWorker: false });
  await eventBus.subscribe(BUS_CHANNELS.MATCH_EVENTS, (ev) => publishedEvents.push(ev));
  chatLimiter = createSlidingWindowLimiter({
    maxRequests: 5,
    windowMs: 10000,
    keyFn: (req) => `${req.params.id}:${req.user?._id?.toString() || req.ip}`,
    message: 'Rate limit reached: max 5 messages per 10 seconds.',
  });
  app = createApp({ eventBus, chatLimiter });
});

beforeEach(async () => {
  await clearTestDb();
  await ensureDemoMatch('demo');
  publishedEvents = [];
  chatLimiter.reset();
  resetModerationStats();
  setModerationClassifier(async () => ({ allowed: true, reason: 'ok' }));
});

after(async () => {
  setModerationClassifier(null);
  await eventBus.close();
  await stopTestDb();
});

async function signupFan(email = 'fan@example.com') {
  const res = await request(app)
    .post('/api/auth/signup')
    .send({ name: 'Match Fan', email, password: 'password123' });
  return res.body.token;
}

describe('Chat & moderation', () => {
  it('requires authentication to post messages', async () => {
    const res = await request(app).post('/api/matches/demo/chat').send({ text: 'Great over!' });
    assert.equal(res.status, 401);
  });

  it('delivers approved messages and broadcasts chat_message event', async () => {
    const token = await signupFan();
    const res = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'What a cover drive from Nair!' });

    assert.equal(res.status, 201);
    assert.equal(res.body.message.text, 'What a cover drive from Nair!');
    assert.equal(publishedEvents.length, 1);
    assert.equal(publishedEvents[0].type, 'chat_message');
    assert.equal(publishedEvents[0].seq, undefined);

    const history = await request(app).get('/api/matches/demo/chat');
    assert.equal(history.status, 200);
    assert.equal(history.body.messages.length, 1);
  });

  it('enforces 5 messages per 10 seconds rate limit with 429', async () => {
    const token = await signupFan();
    for (let i = 1; i <= 5; i += 1) {
      const res = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${token}`)
        .send({ text: `Ball update ${i}` });
      assert.equal(res.status, 201);
    }

    const sixth = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'One too many' });
    assert.equal(sixth.status, 429);
    assert.equal(sixth.body.error.code, 'RATE_LIMITED');
  });

  it('rejects blocked content via local rules or Gemini with 422 without storing', async () => {
    const token = await signupFan();

    const localBlocked = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'Visit https://scam-link.example now' });
    assert.equal(localBlocked.status, 422);
    assert.equal(localBlocked.body.error.code, 'MODERATION_REJECTED');

    setModerationClassifier(async () => ({
      allowed: false,
      reason: 'Abusive language detected.',
    }));
    const aiBlocked = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'You are totally useless and awful' });
    assert.equal(aiBlocked.status, 422);
    assert.equal(aiBlocked.body.error.code, 'MODERATION_REJECTED');

    assert.equal(await ChatMessage.countDocuments(), 0);
    assert.equal(publishedEvents.length, 0);
  });

  it('fails closed with 503 when moderation service is unavailable', async () => {
    const token = await signupFan();
    setModerationClassifier(async () => {
      throw new Error('Gemini timeout');
    });

    const res = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'Good chase happening here' });

    assert.equal(res.status, 503);
    assert.equal(res.body.error.code, 'MODERATION_UNAVAILABLE');
    assert.equal(await ChatMessage.countDocuments(), 0);
    assert.equal(publishedEvents.length, 0);
  });
});
