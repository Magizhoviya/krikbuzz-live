import bcrypt from 'bcrypt';
import { env } from '../config/env.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { logger } from '../utils/logger.js';
import { getAdminModel } from '../modules/admin/admin.model.js';

/**
 * Creates the separate `krikbuzz_admin` database, initializes the `admins`
 * collection and unique email index, and provisions the admin account from
 * backend-only `.env` variables. Never touches `krikbuzz.users`.
 */
async function initAdminDb() {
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

  const Admin = getAdminModel();
  await Admin.createCollection().catch((err) => {
    // NamespaceExists (48) is expected if the collection already exists.
    if (err?.code !== 48) throw err;
  });
  await Admin.syncIndexes();

  const normalizedEmail = env.adminEmail.trim().toLowerCase();
  const existing = await Admin.findOne({ email: normalizedEmail });
  let status = 'already_exists';

  if (!existing) {
    await Admin.create({
      name: env.adminName || 'Match Admin',
      email: normalizedEmail,
      passwordHash: await bcrypt.hash(env.adminPassword, 10),
      role: 'admin',
    });
    status = 'created';
  }

  const indexes = await Admin.collection.indexes();
  const count = await Admin.countDocuments();

  process.stdout.write(
    `${JSON.stringify(
      {
        adminDatabase: Admin.db.name,
        collection: Admin.collection.name,
        adminEmail: normalizedEmail,
        accountStatus: status,
        totalAdmins: count,
        indexes: indexes.map((idx) => ({
          name: idx.name,
          key: idx.key,
          unique: Boolean(idx.unique),
        })),
      },
      null,
      2
    )}\n`
  );

  await disconnectDb();
}

initAdminDb().catch(async (err) => {
  logger.error('initAdminDb failed', { err: err.message });
  await disconnectDb();
  process.exit(1);
});
