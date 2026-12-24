import { SimulatorLease } from './lease.model.js';

export class LeaseLostError extends Error {
  constructor(matchId) {
    super(`Simulator lease lost for match "${matchId}".`);
    this.name = 'LeaseLostError';
    this.matchId = matchId;
  }
}

/**
 * Acquires or takes over an expired lease atomically.
 * Each acquisition increments fencingToken so a stale worker cannot commit even
 * if it wakes up from a GC pause or network hiccup.
 */
export async function acquireLease({ matchId, ownerId, ttlMs }) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs);

  const existing = await SimulatorLease.findOne({ matchId }).lean();
  if (!existing) {
    try {
      const created = await SimulatorLease.create({
        matchId,
        ownerId,
        fencingToken: 1,
        expiresAt,
      });
      return { matchId, ownerId, fencingToken: created.fencingToken, expiresAt: created.expiresAt };
    } catch (err) {
      if (err?.code === 11000) {
        return null;
      }
      throw err;
    }
  }

  // Only take over if we already own it or the existing lease has expired.
  const updated = await SimulatorLease.findOneAndUpdate(
    {
      matchId,
      $or: [{ ownerId }, { expiresAt: { $lte: now } }],
    },
    {
      $set: { ownerId, expiresAt },
      $inc: { fencingToken: existing.ownerId === ownerId ? 0 : 1 },
    },
    { new: true }
  ).lean();

  if (!updated) return null;
  return {
    matchId,
    ownerId: updated.ownerId,
    fencingToken: updated.fencingToken,
    expiresAt: updated.expiresAt,
  };
}

export async function renewLease({ matchId, ownerId, fencingToken, ttlMs }) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs);
  const updated = await SimulatorLease.findOneAndUpdate(
    { matchId, ownerId, fencingToken, expiresAt: { $gt: now } },
    { $set: { expiresAt } },
    { new: true }
  ).lean();
  return updated ? { matchId, ownerId, fencingToken, expiresAt: updated.expiresAt } : null;
}

export async function releaseLease({ matchId, ownerId, fencingToken }) {
  await SimulatorLease.deleteOne({ matchId, ownerId, fencingToken });
}

export async function assertLeaseInSession(lease, session) {
  if (!lease) return;
  const now = new Date();
  const valid = await SimulatorLease.findOneAndUpdate(
    {
      matchId: lease.matchId,
      ownerId: lease.ownerId,
      fencingToken: lease.fencingToken,
      expiresAt: { $gt: now },
    },
    { $set: { updatedAt: now } },
    { session, new: true }
  );
  if (!valid) {
    throw new LeaseLostError(lease.matchId);
  }
}
