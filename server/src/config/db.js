import mongoose from 'mongoose';
import { logger } from '../utils/logger.js';

export async function connectDb(uri, { dbName = 'krikbuzz' } = {}) {
  mongoose.set('strictQuery', true);
  mongoose.connection.removeAllListeners('disconnected');
  mongoose.connection.removeAllListeners('reconnected');
  mongoose.connection.removeAllListeners('error');
  mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
  mongoose.connection.on('reconnected', () => logger.info('MongoDB reconnected'));
  mongoose.connection.on('error', (err) =>
    logger.error('MongoDB connection error', { err: err.message })
  );
  await mongoose.connect(uri, {
    dbName: process.env.MONGODB_DB_NAME || dbName,
    maxPoolSize: 20,
    serverSelectionTimeoutMS: 10000,
  });
  logger.info('Connected to MongoDB', { database: mongoose.connection.db?.databaseName });
  return mongoose.connection;
}

export function getDbHealth() {
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const state = states[mongoose.connection.readyState] || 'unknown';
  return {
    connected: mongoose.connection.readyState === 1,
    state,
    database: mongoose.connection.db?.databaseName || null,
  };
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

      let committed = false;
      let lastCommitErr = null;
      for (let commitAttempt = 1; commitAttempt <= maxAttempts; commitAttempt += 1) {
        try {
          await session.commitTransaction();
          committed = true;
          break;
        } catch (commitErr) {
          lastCommitErr = commitErr;
          if (isUnknownCommitError(commitErr) && commitAttempt < maxAttempts) {
            const delayMs = 20 * commitAttempt + Math.floor(Math.random() * 25);
            await new Promise((resolve) => setTimeout(resolve, delayMs));
            continue;
          }
          throw commitErr;
        }
      }
      if (!committed && lastCommitErr) {
        throw lastCommitErr;
      }
      return result;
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
