import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { clearTestDb, startTestDb, stopTestDb } from './setup.js';
import { createApp } from '../src/app.js';
import { ensureDemoMatch, simulateNextBall } from '../src/modules/simulator/engine.js';
import { settleOverPredictions } from '../src/modules/predictions/prediction.service.js';
import { Match } from '../src/modules/matches/match.model.js';
import { Prediction } from '../src/modules/predictions/prediction.model.js';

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

async function createUser(name, email) {
  const res = await request(app)
    .post('/api/auth/signup')
    .send({ name, email, password: 'password123' });
  assert.equal(res.status, 201);
  return { token: res.body.token, user: res.body.user };
}

describe('Predictions & leaderboard', () => {
  it('enforces uniqueness, locks on first illegal delivery, and blocks duplicates', async () => {
    const u1 = await createUser('Asha', 'asha@example.com');

    const ok = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.prediction.status, 'pending');

    const dup = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ innings: 1, over: 1, bucket: '11+' });
    assert.equal(dup.status, 409);
    assert.equal(dup.body.error.code, 'DUPLICATE_PREDICTION');

    // Bowl a WIDE as the first delivery of over 1 (illegal ball MUST still lock over 1).
    await simulateNextBall('demo', {
      outcomeOverride: { extrasType: 'wide', runs: 0, extras: 1, wicket: false },
    });

    const u2 = await createUser('Vikram', 'vikram@example.com');
    const late = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${u2.token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    assert.equal(late.status, 409);
    assert.equal(late.body.error.code, 'PREDICTION_CLOSED');
    assert.equal(late.body.error.message, 'Predictions closed for over 1');
  });

  it('handles simultaneous prediction requests and races with simulator safely', async () => {
    const u1 = await createUser('Race One', 'race1@example.com');
    const u2 = await createUser('Race Two', 'race2@example.com');

    // Simultaneous duplicate predictions from same user -> exactly one wins.
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${u1.token}`)
        .send({ innings: 1, over: 1, bucket: '0-5' }),
      request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${u1.token}`)
        .send({ innings: 1, over: 1, bucket: '6-10' }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [201, 409]);

    // Race prediction submission for over 2 against simulator starting over 2.
    for (let i = 0; i < 6; i += 1) {
      await simulateNextBall('demo', {
        outcomeOverride: { extrasType: 'none', runs: 1, extras: 0, wicket: false },
      });
    }

    const [simRes, predRes] = await Promise.all([
      simulateNextBall('demo', {
        outcomeOverride: { extrasType: 'none', runs: 0, extras: 0, wicket: false },
      }),
      request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${u2.token}`)
        .send({ innings: 1, over: 2, bucket: '0-5' }),
    ]);

    assert.equal(simRes.committed, true);
    assert.ok([201, 409].includes(predRes.status));
    if (predRes.status === 201) {
      // Must have committed BEFORE simulator started over 2.
      const matchAfter = await Match.findOne({ matchId: 'demo' }).lean();
      assert.equal(matchAfter.lastStartedOver, 2);
      const count = await Prediction.countDocuments({ matchId: 'demo', over: 2 });
      assert.equal(count, 1);
    }
  });

  it('scores exact (10), adjacent (3), opposite (0), voided overs, idempotently, and breaks ties', async () => {
    const uA = await createUser('Alpha', 'alpha@example.com');
    const uB = await createUser('Beta', 'beta@example.com');
    const uC = await createUser('Gamma', 'gamma@example.com');
    const uD = await createUser('Delta', 'delta@example.com');

    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${uA.token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' }); // exact -> 10
    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${uB.token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' }); // adjacent -> 3
    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${uC.token}`)
      .send({ innings: 1, over: 1, bucket: '11+' }); // opposite -> 0
    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${uD.token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' }); // exact -> 10 (tie with Alpha)

    // Also predict over 2 which will be voided when innings ends mid-over.
    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${uA.token}`)
      .send({ innings: 1, over: 2, bucket: '6-10' });

    const settled1 = await settleOverPredictions({
      matchId: 'demo',
      cycle: 1,
      innings: 1,
      over: 1,
      actualRuns: 4, // bucket 0-5
      voided: false,
    });
    assert.equal(settled1.settledCount, 4);

    // Re-running settlement must be a no-op (idempotent).
    const settledAgain = await settleOverPredictions({
      matchId: 'demo',
      cycle: 1,
      innings: 1,
      over: 1,
      actualRuns: 15,
      voided: false,
    });
    assert.equal(settledAgain.settledCount, 0);

    // Void over 2.
    await settleOverPredictions({
      matchId: 'demo',
      cycle: 1,
      innings: 1,
      over: 2,
      actualRuns: 2,
      voided: true,
    });

    const lbRes = await request(app)
      .get('/api/matches/demo/leaderboard')
      .set('Authorization', `Bearer ${uD.token}`);
    assert.equal(lbRes.status, 200);
    const entries = lbRes.body.entries;
    assert.equal(entries.length, 4);

    // Alpha and Delta tie on 10 pts, 1 correct, 100% accuracy -> both rank 1.
    assert.equal(entries[0].rank, 1);
    assert.equal(entries[0].points, 10);
    assert.equal(entries[1].rank, 1);
    assert.equal(entries[1].points, 10);
    const deltaEntry = entries.find((e) => e.name === 'Delta');
    assert.equal(deltaEntry.isCurrentUser, true);

    assert.equal(entries[2].name, 'Beta');
    assert.equal(entries[2].rank, 3);
    assert.equal(entries[2].points, 3);

    assert.equal(entries[3].name, 'Gamma');
    assert.equal(entries[3].rank, 4);
    assert.equal(entries[3].points, 0);

    // Cycle 2 isolation: new cycle hides cycle 1 predictions from leaderboard.
    await Match.updateOne({ matchId: 'demo' }, { $set: { cycle: 2, lastStartedOver: 0 } });
    const lbCycle2 = await request(app).get('/api/matches/demo/leaderboard');
    assert.equal(lbCycle2.body.cycle, 2);
    assert.equal(lbCycle2.body.entries.length, 0);

    // Same user can predict innings 1 over 1 again in cycle 2.
    const cycle2Pred = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${uA.token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    assert.equal(cycle2Pred.status, 201);
    assert.equal(cycle2Pred.body.prediction.cycle, 2);
  });

  it('allows admins to close and reopen predictions and blocks fan submissions while closed', async () => {
    const admin = await request(app)
      .post('/api/auth/signup')
      .send({ name: 'Admin Op', email: 'adminop@example.com', password: 'password123' });
    await (
      await import('../src/modules/users/user.model.js')
    ).User.updateOne({ _id: admin.body.user.id }, { $set: { role: 'admin' } });
    const fan = await createUser('Fan Op', 'fanop@example.com');

    // Fan cannot toggle predictions.
    const fanToggle = await request(app)
      .post('/api/admin/predictions/status')
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ matchId: 'demo', open: false, reason: 'Unauthorized attempt' });
    assert.equal(fanToggle.status, 403);

    // Admin closes predictions.
    const closeRes = await request(app)
      .post('/api/admin/predictions/status')
      .set('Authorization', `Bearer ${admin.body.token}`)
      .send({ matchId: 'demo', open: false, reason: 'Rain delay' });
    assert.equal(closeRes.status, 200);
    assert.equal(closeRes.body.predictionsOpen, false);

    // Fan submission is rejected with 409 PREDICTIONS_CLOSED_BY_ADMIN.
    const blockedPred = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    assert.equal(blockedPred.status, 409);
    assert.equal(blockedPred.body.error.code, 'PREDICTIONS_CLOSED_BY_ADMIN');

    // Admin reopens predictions.
    const openRes = await request(app)
      .post('/api/admin/predictions/status')
      .set('Authorization', `Bearer ${admin.body.token}`)
      .send({ matchId: 'demo', open: true });
    assert.equal(openRes.status, 200);
    assert.equal(openRes.body.predictionsOpen, true);

    // Fan submission succeeds again.
    const okPred = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    assert.equal(okPred.status, 201);
  });

  it('includes krikbuzz_admin accounts and supports scope=all cumulative leaderboard', async () => {
    const bcrypt = (await import('bcrypt')).default;
    const { getAdminModel } = await import('../src/modules/admin/admin.model.js');
    const Admin = getAdminModel();
    await Admin.deleteMany({});

    const adminDoc = await Admin.create({
      name: 'Match Admin',
      email: 'lb-admin@example.com',
      passwordHash: await bcrypt.hash('adminsecret123', 10),
      role: 'admin',
    });
    const adminLogin = await request(app)
      .post('/api/admin/auth/login')
      .send({ email: 'lb-admin@example.com', password: 'adminsecret123' });
    assert.equal(adminLogin.status, 200);

    const fan = await createUser('Fan One', 'fan1@example.com');

    // Cycle 1: fan predicts over 1 (scores 3 pts).
    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    await settleOverPredictions({
      matchId: 'demo',
      cycle: 1,
      innings: 1,
      over: 1,
      actualRuns: 7,
      voided: false,
    });

    // Advance to cycle 2: admin predicts over 1 (scores 10 pts) and over 2 (scores 0 pts).
    await Match.updateOne({ matchId: 'demo' }, { $set: { cycle: 2, lastStartedOver: 0 } });
    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${adminLogin.body.token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${adminLogin.body.token}`)
      .send({ innings: 1, over: 2, bucket: '0-5' });
    await settleOverPredictions({
      matchId: 'demo',
      cycle: 2,
      innings: 1,
      over: 1,
      actualRuns: 3,
      voided: false,
    });
    await settleOverPredictions({
      matchId: 'demo',
      cycle: 2,
      innings: 1,
      over: 2,
      actualRuns: 15,
      voided: false,
    });

    // Cycle 2 leaderboard must include the krikbuzz_admin account.
    const cycleRes = await request(app)
      .get('/api/matches/demo/leaderboard')
      .set('Authorization', `Bearer ${adminLogin.body.token}`);
    assert.equal(cycleRes.status, 200);
    assert.equal(cycleRes.body.scope, 'cycle');
    assert.equal(cycleRes.body.entries.length, 1);
    assert.equal(cycleRes.body.entries[0].userId, adminDoc._id.toString());
    assert.equal(cycleRes.body.entries[0].name, 'Match Admin');
    assert.equal(cycleRes.body.entries[0].role, 'admin');
    assert.equal(cycleRes.body.entries[0].points, 10);
    assert.equal(cycleRes.body.entries[0].wins, 1);
    assert.equal(cycleRes.body.entries[0].losses, 1);
    assert.equal(cycleRes.body.entries[0].winRate, 50);
    assert.equal(cycleRes.body.entries[0].isCurrentUser, true);

    // All-time leaderboard must show both admin (10 pts) and fan (3 pts).
    const allRes = await request(app)
      .get('/api/matches/demo/leaderboard?scope=all')
      .set('Authorization', `Bearer ${fan.token}`);
    assert.equal(allRes.status, 200);
    assert.equal(allRes.body.scope, 'all');
    assert.equal(allRes.body.entries.length, 2);
    assert.equal(allRes.body.entries[0].rank, 1);
    assert.equal(allRes.body.entries[0].name, 'Match Admin');
    assert.equal(allRes.body.entries[1].rank, 2);
    assert.equal(allRes.body.entries[1].name, 'Fan One');
    assert.equal(allRes.body.entries[1].isCurrentUser, true);

    await Admin.deleteMany({});
  });
});
