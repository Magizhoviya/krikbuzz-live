import bcrypt from 'bcrypt';
import { env } from '../config/env.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { logger } from '../utils/logger.js';
import { User } from '../modules/users/user.model.js';
import { ensureDemoMatch, simulateNextBall } from '../modules/simulator/engine.js';
import { Ball } from '../modules/balls/ball.model.js';

/**
 * Intentional, idempotent seed script for demo setup.
 * Never overwrites or deletes existing records.
 */
async function seedDemoData() {
  if (!env.mongodbUri || /<db_password>/i.test(env.mongodbUri)) {
    throw new Error('MONGODB_URI is not configured with a valid password in krikbuzz-live/.env.');
  }
  if (
    !env.adminEmail ||
    !env.adminPassword ||
    env.adminPassword.length < 8 ||
    /replace-with/i.test(env.adminPassword)
  ) {
    throw new Error(
      'Set ADMIN_EMAIL and a strong non-placeholder ADMIN_PASSWORD (8+ chars) in krikbuzz-live/.env first.'
    );
  }

  await connectDb(env.mongodbUri);

  const normalizedAdminEmail = env.adminEmail.trim().toLowerCase();
  const existingAdmin = await User.findOne({ email: normalizedAdminEmail });
  if (!existingAdmin) {
    await User.create({
      name: env.adminName || 'Match Admin',
      email: normalizedAdminEmail,
      passwordHash: await bcrypt.hash(env.adminPassword, 10),
      role: 'admin',
    });
    logger.info('Seeded admin account', { email: normalizedAdminEmail });
  } else if (existingAdmin.role === 'admin') {
    logger.info('Admin account already exists; skipped overwrite', {
      email: normalizedAdminEmail,
    });
  } else {
    throw new Error(
      `ADMIN_EMAIL (${normalizedAdminEmail}) already belongs to a fan account. Refusing to silently promote it. Choose a separate ADMIN_EMAIL in krikbuzz-live/.env and re-run seed:demo.`
    );
  }

  const demoMatch = await ensureDemoMatch(env.demoMatchId);
  const existingBalls = await Ball.countDocuments({ matchId: demoMatch.matchId });
  if (existingBalls === 0) {
    const initialOvers = Number.parseInt(process.env.SEED_INITIAL_OVERS || '1', 10);
    const ballsToSeed = Math.max(0, Math.min(24, initialOvers * 6));
    for (let i = 0; i < ballsToSeed; i += 1) {
      await simulateNextBall(demoMatch.matchId);
    }
    logger.info('Seeded initial deliveries for empty demo match', { count: ballsToSeed });
  } else {
    logger.info('Demo match already has deliveries; skipped seeding balls', { existingBalls });
  }

  await disconnectDb();
}

seedDemoData().catch(async (err) => {
  logger.error('seedDemoData failed', { err: err.message });
  await disconnectDb();
  process.exit(1);
});
