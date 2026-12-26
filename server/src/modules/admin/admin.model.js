import mongoose from 'mongoose';
import { env } from '../../config/env.js';

const adminSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['admin'], default: 'admin', immutable: true },
    lastLoginAt: { type: Date, default: null },
  },
  {
    collection: 'admins',
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

adminSchema.methods.toSafeObject = function toSafeObject() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    role: 'admin',
    authScope: 'admin_db',
    warningsCount: 0,
    blockedMessagesCount: 0,
    lastActiveAt: this.lastLoginAt || this.createdAt,
    createdAt: this.createdAt,
    moderation: {
      status: 'active',
      restricted: false,
      mutedUntil: null,
      bannedAt: null,
      reason: null,
    },
  };
};

/**
 * Returns the Admin model bound to the dedicated admin database
 * (`krikbuzz_admin` by default), completely isolated from fan accounts
 * in `krikbuzz.users`. Reuses the active Atlas connection pool.
 */
export function getAdminModel() {
  const dbName = process.env.ADMIN_DB_NAME || env.adminDbName || 'krikbuzz_admin';
  const adminDb = mongoose.connection.useDb(dbName, { useCache: true });
  return adminDb.models.Admin || adminDb.model('Admin', adminSchema);
}
