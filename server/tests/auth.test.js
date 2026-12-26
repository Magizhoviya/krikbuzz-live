import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { clearTestDb, startTestDb, stopTestDb } from './setup.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { getAdminModel } from '../src/modules/admin/admin.model.js';
import { requireAuth, requireRole } from '../src/middleware/auth.js';

let app;

before(async () => {
  await startTestDb();
  app = createApp({
    mountExtraRoutes(instance) {
      instance.get('/api/test-admin-only', requireAuth, requireRole('admin'), (_req, res) => {
        res.json({ ok: true });
      });
    },
  });
});

beforeEach(async () => {
  await clearTestDb();
});

after(async () => {
  await stopTestDb();
});

describe('Auth module', () => {
  it('signs up a new user and always forces role=fan', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'Asha Rao',
      email: 'Asha@Example.com',
      password: 'password123',
      role: 'admin',
    });

    assert.equal(res.status, 201);
    assert.ok(res.body.token);
    assert.equal(res.body.user.email, 'asha@example.com');
    assert.equal(res.body.user.role, 'fan');
    assert.equal(res.body.user.passwordHash, undefined);

    const saved = await User.findOne({ email: 'asha@example.com' }).select('+passwordHash');
    assert.ok(saved.passwordHash.startsWith('$2'));
    assert.equal(saved.role, 'fan');
  });

  it('rejects duplicate email signup with 409', async () => {
    await request(app)
      .post('/api/auth/signup')
      .send({ name: 'Asha Rao', email: 'asha@example.com', password: 'password123' });

    const dup = await request(app)
      .post('/api/auth/signup')
      .send({ name: 'Asha Two', email: 'asha@example.com', password: 'password456' });

    assert.equal(dup.status, 409);
    assert.equal(dup.body.error.code, 'EMAIL_TAKEN');
  });

  it('logs in with valid credentials and rejects wrong password', async () => {
    await request(app)
      .post('/api/auth/signup')
      .send({ name: 'Dev Patel', email: 'dev@example.com', password: 'strongpassword' });

    const bad = await request(app)
      .post('/api/auth/login')
      .send({ email: 'dev@example.com', password: 'wrongpassword' });
    assert.equal(bad.status, 401);
    assert.equal(bad.body.error.code, 'INVALID_CREDENTIALS');

    const ok = await request(app)
      .post('/api/auth/login')
      .send({ email: 'dev@example.com', password: 'strongpassword' });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.token);
    assert.equal(ok.body.user.email, 'dev@example.com');
  });

  it('rejects malformed and expired tokens on protected routes', async () => {
    const bad = await request(app).get('/api/auth/me').set('Authorization', 'Bearer not-a-jwt');
    assert.equal(bad.status, 401);
    assert.equal(bad.body.error.code, 'INVALID_TOKEN');

    const expired = jwt.sign(
      { sub: '507f1f77bcf86cd799439011', role: 'fan' },
      process.env.JWT_SECRET,
      {
        expiresIn: -10,
      }
    );
    const expRes = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${expired}`);
    assert.equal(expRes.status, 401);
    assert.equal(expRes.body.error.code, 'TOKEN_EXPIRED');
  });

  it('blocks a fan from calling an admin-only route with 403 and allows admin', async () => {
    const signupRes = await request(app)
      .post('/api/auth/signup')
      .send({ name: 'Fan User', email: 'fan@example.com', password: 'password123' });

    const fanAttempt = await request(app)
      .get('/api/test-admin-only')
      .set('Authorization', `Bearer ${signupRes.body.token}`);
    assert.equal(fanAttempt.status, 403);
    assert.equal(fanAttempt.body.error.code, 'FORBIDDEN');

    const adminHash = await bcrypt.hash('adminpassword', 10);
    await User.create({
      name: 'Admin User',
      email: 'admin@example.com',
      passwordHash: adminHash,
      role: 'admin',
    });
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'adminpassword' });

    const adminAttempt = await request(app)
      .get('/api/test-admin-only')
      .set('Authorization', `Bearer ${loginRes.body.token}`);
    assert.equal(adminAttempt.status, 200);
    assert.equal(adminAttempt.body.ok, true);
  });

  it('authenticates admins strictly from the separate admin database without touching fan users', async () => {
    const Admin = getAdminModel();
    await Admin.deleteMany({});
    const fanEmail = 'shared@example.com';

    const fanRes = await request(app)
      .post('/api/auth/signup')
      .send({ name: 'Fan Shared', email: fanEmail, password: 'fanpassword123' });
    assert.equal(fanRes.status, 201);
    assert.equal(fanRes.body.user.role, 'fan');

    // Fan cannot sign in on the admin endpoint.
    const fanAdminLogin = await request(app)
      .post('/api/admin/auth/login')
      .send({ email: fanEmail, password: 'fanpassword123' });
    assert.equal(fanAdminLogin.status, 401);

    await Admin.create({
      name: 'Separate Admin',
      email: fanEmail,
      passwordHash: await bcrypt.hash('adminseparate123', 10),
      role: 'admin',
    });

    const badAdmin = await request(app)
      .post('/api/admin/auth/login')
      .send({ email: fanEmail, password: 'wrongpassword' });
    assert.equal(badAdmin.status, 401);

    const okAdmin = await request(app)
      .post('/api/admin/auth/login')
      .send({ email: fanEmail, password: 'adminseparate123' });
    assert.equal(okAdmin.status, 200);
    assert.equal(okAdmin.body.user.role, 'admin');
    assert.equal(okAdmin.body.user.authScope, 'admin_db');

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${okAdmin.body.token}`);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.role, 'admin');
    assert.equal(meRes.body.user.authScope, 'admin_db');

    const overviewRes = await request(app)
      .get('/api/test-admin-only')
      .set('Authorization', `Bearer ${okAdmin.body.token}`);
    assert.equal(overviewRes.status, 200);

    // Fan record in primary DB remains completely untouched as role=fan.
    const fanDoc = await User.findOne({ email: fanEmail }).lean();
    assert.equal(fanDoc.role, 'fan');
    await Admin.deleteMany({});
  });
});
