import bcrypt from 'bcrypt';
import { env } from '../config/env.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { logger } from '../utils/logger.js';
import { User } from '../modules/users/user.model.js';
import { ensureDemoMatch } from '../modules/simulator/engine.js';

async function seed() {
  if (!env.mongodbUri) {
    throw new Error('MONGODB_URI is required to run seed.');
  }
  if (!env.adminEmail || !env.adminPassword) {
    throw new Error(
      'ADMIN_EMAIL and ADMIN_PASSWORD must be set in .env to seed the admin account.'
    );
  }
  if (env.adminPassword.length < 8 || /replace-with/i.test(env.adminPassword)) {
    throw new Error(
      'ADMIN_PASSWORD must be a strong non-placeholder value of at least 8 characters.'
    );
  }

  await connectDb(env.mongodbUri);

  const normalizedEmail = env.adminEmail.trim().toLowerCase();
  const existingAdmin = await User.findOne({ email: normalizedEmail });

  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(env.adminPassword, 10);
    await User.create({
      name: env.adminName || 'Match Admin',
      email: normalizedEmail,
      passwordHash,
      role: 'admin',
    });
    logger.info('Created initial admin user', { email: normalizedEmail });
  } else if (existingAdmin.role !== 'admin') {
    throw new Error(
      `ADMIN_EMAIL (${normalizedEmail}) already belongs to a fan account. Refusing to silently promote it. Set a separate ADMIN_EMAIL in .env and re-run seed.`
    );
  } else {
    logger.info('Admin user already exists', { email: normalizedEmail });
  }

  const demoMatch = await ensureDemoMatch(env.demoMatchId);
  logger.info('Ensured demo match', {
    matchId: demoMatch.matchId,
    cycle: demoMatch.cycle,
    lastSeq: demoMatch.lastSeq,
  });

  await disconnectDb();
}

seed().catch(async (err) => {
  logger.error('Seed failed', { err: err.message });
  await disconnectDb();
  process.exit(1);
});
