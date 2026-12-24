import mongoose from 'mongoose';
import { logger } from '../utils/logger.js';

export async function connectDb(uri) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    maxPoolSize: 20,
    serverSelectionTimeoutMS: 10000,
  });
  logger.info('Connected to MongoDB');
  return mongoose.connection;
}

export async function disconnectDb() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('Disconnected from MongoDB');
  }
}

function isTransientTransactionError(err) {
  if (!err) return false;
  if (err.hasErrorLabel?.('TransientTransactionError')) return true;
  // WriteConflict (112) happens intentionally when predictions race the simulator.
  return err.code === 112 || err.errorLabels?.includes('TransientTransactionError');
}

function isUnknownCommitError(err) {
  if (!err) return false;
  return (
    err.hasErrorLabel?.('UnknownTransactionCommitResult') ||
    err.errorLabels?.includes('UnknownTransactionCommitResult')
  );
}

/**
 * Runs work inside a MongoDB transaction with bounded retries for transient
 * write conflicts. Application errors (ApiError, etc.) abort immediately.
 */
export async function withTransaction(work, { maxAttempts = 4 } = {}) {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const session = await mongoose.startSession();
    try {
      session.startTransaction({
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
      });
      const result = await work(session);

      while (true) {
        try {
          await session.commitTransaction();
          return result;
        } catch (commitErr) {
          if (isUnknownCommitError(commitErr) && attempt < maxAttempts) {
            continue;
          }
          throw commitErr;
        }
      }
    } catch (err) {
      if (session.inTransaction()) {
        try {
          await session.abortTransaction();
        } catch {
          // Ignore abort errors after failed commits so the original error surfaces.
        }
      }
      if (isTransientTransactionError(err) && attempt < maxAttempts) {
        const delayMs = 15 * attempt + Math.floor(Math.random() * 25);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    } finally {
      await session.endSession();
    }
  }
  throw new Error('Transaction exhausted retry attempts');
}
