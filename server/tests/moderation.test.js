import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { clearTestDb, startTestDb, stopTestDb } from './setup.js';
import { createApp } from '../src/app.js';
import { BUS_CHANNELS, createIpcEventBus } from '../src/config/eventBus.js';
import { ensureDemoMatch } from '../src/modules/simulator/engine.js';
import {
  resetModerationStats,
  setModerationClassifier,
} from '../src/modules/moderation/moderation.service.js';
import { User } from '../src/modules/users/user.model.js';
import { ChatMessage } from '../src/modules/chat/chat.model.js';
import { ModerationAction } from '../src/modules/moderation/moderationAction.model.js';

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
  resetModerationStats();
  setModerationClassifier(async () => ({ allowed: true, reason: 'ok' }));
});

after(async () => {
  setModerationClassifier(null);
  await eventBus.close();
  await stopTestDb();
});

async function createAccount({ name, email, role = 'fan' }) {
  const password = 'Password123!';
  const hash = await bcrypt.hash(password, 10);
  const user = await User.create({ name, email, passwordHash: hash, role });
  const login = await request(app).post('/api/auth/login').send({ email, password });
  return { user, token: login.body.token };
}

describe('Manual chat moderation, blocking, reports, and audit trail', () => {
  it('enforces admin role, prevents self/admin moderation, and validates reasons', async () => {
    const admin1 = await createAccount({ name: 'Admin One', email: 'a1@test.com', role: 'admin' });
    const admin2 = await createAccount({ name: 'Admin Two', email: 'a2@test.com', role: 'admin' });
    const fan = await createAccount({ name: 'Fan One', email: 'f1@test.com', role: 'fan' });

    // Fan blocked from admin endpoints.
    const fanGet = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${fan.token}`);
    assert.equal(fanGet.status, 403);

    // Missing/short reason rejected.
    const badReason = await request(app)
      .post(`/api/admin/users/${fan.user._id}/ban`)
      .set('Authorization', `Bearer ${admin1.token}`)
      .send({ reason: 'x' });
    assert.equal(badReason.status, 400);

    // Cannot mute/ban self or another admin.
    const selfBan = await request(app)
      .post(`/api/admin/users/${admin1.user._id}/ban`)
      .set('Authorization', `Bearer ${admin1.token}`)
      .send({ reason: 'Testing self block' });
    assert.equal(selfBan.status, 403);
    assert.equal(selfBan.body.error.code, 'CANNOT_MODERATE_SELF');

    const otherAdminMute = await request(app)
      .post(`/api/admin/users/${admin2.user._id}/mute`)
      .set('Authorization', `Bearer ${admin1.token}`)
      .send({ reason: 'Testing other admin', duration: '1h' });
    assert.equal(otherAdminMute.status, 403);
    assert.equal(otherAdminMute.body.error.code, 'CANNOT_MODERATE_ADMIN');
  });

  it('mutes, bans, unbans with DB enforcement, expiry at check time, and audit history', async () => {
    const admin = await createAccount({ name: 'Admin', email: 'admin@test.com', role: 'admin' });
    const fan = await createAccount({ name: 'Fan', email: 'fan@test.com', role: 'fan' });

    // Warn fan.
    const warn = await request(app)
      .post(`/api/admin/users/${fan.user._id}/warn`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ reason: 'Keep language respectful' });
    assert.equal(warn.status, 200);
    assert.equal(warn.body.user.warningsCount, 1);

    // Mute fan for 1h.
    const mute = await request(app)
      .post(`/api/admin/users/${fan.user._id}/mute`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ reason: 'Repeated spam messages', duration: '1h' });
    assert.equal(mute.status, 200);
    assert.equal(mute.body.user.moderation.status, 'muted');
    assert.ok(publishedEvents.some((e) => e.type === 'user_moderation_updated'));

    // Fresh login token (simulating new device/refresh) is STILL blocked from posting.
    const freshLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'fan@test.com', password: 'Password123!' });
    const blockedChat = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${freshLogin.body.token}`)
      .send({ text: 'Trying to bypass mute' });
    assert.equal(blockedChat.status, 403);
    assert.equal(blockedChat.body.error.code, 'USER_MUTED');

    // Simulate expiry in DB -> allowed at check time with NO background timer!
    await User.updateOne(
      { _id: fan.user._id },
      { $set: { mutedUntil: new Date(Date.now() - 1000) } }
    );
    const afterExpiry = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ text: 'Back after mute expired' });
    assert.equal(afterExpiry.status, 201);

    // Ban fan permanently -> blocked, account still intact, unban restores access.
    const ban = await request(app)
      .post(`/api/admin/users/${fan.user._id}/ban`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ reason: 'Severe harassment' });
    assert.equal(ban.status, 200);
    assert.equal(ban.body.user.moderation.status, 'banned');

    const bannedChat = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ text: 'Still banned?' });
    assert.equal(bannedChat.status, 403);
    assert.equal(bannedChat.body.error.code, 'USER_BANNED');

    const unban = await request(app)
      .post(`/api/admin/users/${fan.user._id}/unban`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ reason: 'Appeal accepted' });
    assert.equal(unban.status, 200);
    assert.equal(unban.body.user.moderation.status, 'active');

    const restored = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ text: 'Thank you mods!' });
    assert.equal(restored.status, 201);

    // Verify append-only audit trail holds all 4 actions.
    const audit = await ModerationAction.find({ userId: fan.user._id }).sort({ createdAt: 1 });
    assert.deepEqual(
      audit.map((a) => a.action),
      ['warn', 'mute', 'ban', 'unban']
    );
  });

  it('hides messages softly, broadcasts removal, and handles fan reports and resolution', async () => {
    const admin = await createAccount({ name: 'Admin', email: 'admin@test.com', role: 'admin' });
    const author = await createAccount({ name: 'Author', email: 'author@test.com', role: 'fan' });
    const reporter = await createAccount({
      name: 'Reporter',
      email: 'reporter@test.com',
      role: 'fan',
    });

    const msgRes = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${author.token}`)
      .send({ text: 'Inappropriate taunt' });
    const msgId = msgRes.body.message.id;

    // Author cannot report own message.
    const selfReport = await request(app)
      .post(`/api/messages/${msgId}/report`)
      .set('Authorization', `Bearer ${author.token}`)
      .send({ reason: 'Self test' });
    assert.equal(selfReport.status, 400);

    // Reporter submits once; duplicate returns 409.
    const rep1 = await request(app)
      .post(`/api/messages/${msgId}/report`)
      .set('Authorization', `Bearer ${reporter.token}`)
      .send({ reason: 'Unsportsmanlike comment' });
    assert.equal(rep1.status, 201);
    const reportId = rep1.body.report.id;

    const repDup = await request(app)
      .post(`/api/messages/${msgId}/report`)
      .set('Authorization', `Bearer ${reporter.token}`)
      .send({ reason: 'Duplicate report' });
    assert.equal(repDup.status, 409);

    // Admin resolves report by hiding message.
    const resolved = await request(app)
      .post(`/api/admin/reports/${reportId}/action`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ decision: 'hide_message', reason: 'Removed for chat hygiene' });
    assert.equal(resolved.status, 200);
    assert.equal(resolved.body.report.status, 'actioned');

    // Public chat excludes hidden message; DB preserves it for audit; WS event fired.
    const publicChat = await request(app).get('/api/matches/demo/chat');
    assert.equal(publicChat.body.messages.length, 0);

    const dbMsg = await ChatMessage.findById(msgId).lean();
    assert.equal(dbMsg.hidden, true);
    assert.ok(
      publishedEvents.some((e) => e.type === 'chat_message_hidden' && e.messageId === msgId)
    );

    // Admin user search and detail expose message, report, and audit history.
    const usersRes = await request(app)
      .get('/api/admin/users?search=author')
      .set('Authorization', `Bearer ${admin.token}`);
    assert.equal(usersRes.body.users.length, 1);
    assert.equal(usersRes.body.users[0].reportedMessagesCount, 1);

    const detailRes = await request(app)
      .get(`/api/admin/users/${author.user._id}`)
      .set('Authorization', `Bearer ${admin.token}`);
    assert.equal(detailRes.body.messages.length, 1);
    assert.equal(detailRes.body.reports.length, 1);
    assert.ok(detailRes.body.actions.length >= 2);
  });
});
