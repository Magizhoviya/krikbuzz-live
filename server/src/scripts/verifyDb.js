import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { logger } from '../utils/logger.js';
import { User } from '../modules/users/user.model.js';
import { Match } from '../modules/matches/match.model.js';
import { Innings } from '../modules/innings/innings.model.js';
import { Ball } from '../modules/balls/ball.model.js';
import { BattingScorecard } from '../modules/scorecards/battingScorecard.model.js';
import { BowlingScorecard } from '../modules/scorecards/bowlingScorecard.model.js';
import { Prediction } from '../modules/predictions/prediction.model.js';
import { ChatMessage } from '../modules/chat/chat.model.js';
import { SimulatorLease } from '../modules/simulator/lease.model.js';
import { ModerationAction } from '../modules/moderation/moderationAction.model.js';
import { ChatReport } from '../modules/moderation/chatReport.model.js';
import { Notification } from '../modules/notifications/notification.model.js';

const MODELS = [
  User,
  Match,
  Innings,
  Ball,
  BattingScorecard,
  BowlingScorecard,
  Prediction,
  ChatMessage,
  SimulatorLease,
  ModerationAction,
  ChatReport,
  Notification,
];

/**
 * Read-only verification script: inspects connection, database name, collection
 * counts, existing indexes, and estimated demo storage growth. Never mutates data.
 */
async function verifyDb() {
  if (!env.mongodbUri) {
    throw new Error('MONGODB_URI is not set. Add it to krikbuzz-live/.env first.');
  }

  await connectDb(env.mongodbUri);
  const db = mongoose.connection.db;
  const adminDb = db.admin();
  let isReplicaSet = false;
  try {
    const hello = await adminDb.command({ hello: 1 });
    isReplicaSet = Boolean(hello.setName);
  } catch {
    isReplicaSet = false;
  }

  const collections = await db.listCollections().toArray();
  const collectionNames = new Set(collections.map((c) => c.name));

  const summary = {
    database: db.databaseName,
    replicaSet: isReplicaSet,
    models: [],
    demoStorageEstimate: null,
  };

  for (const model of MODELS) {
    const name = model.collection.name;
    const exists = collectionNames.has(name);
    const count = exists ? await model.countDocuments() : 0;
    const indexes = exists ? await model.collection.indexes() : [];
    summary.models.push({
      model: model.modelName,
      collection: name,
      exists,
      count,
      indexes: indexes.map((idx) => ({
        name: idx.name,
        key: idx.key,
        unique: Boolean(idx.unique),
      })),
    });
  }

  const ballStats = collectionNames.has(Ball.collection.name)
    ? await db.command({ collStats: Ball.collection.name }).catch(() => null)
    : null;
  if (ballStats && ballStats.count > 0) {
    const avgObjBytes = Math.round(ballStats.avgObjSize || 0);
    const projectedPerDayBytes = avgObjBytes * 34560; // 1 ball / 2.5s
    summary.demoStorageEstimate = {
      currentBallCount: ballStats.count,
      avgBallBytes: avgObjBytes,
      currentSizeMB: Number((ballStats.size / (1024 * 1024)).toFixed(2)),
      storageSizeCompressedMB: Number((ballStats.storageSize / (1024 * 1024)).toFixed(2)),
      projectedUncompressedMBPerDay: Number((projectedPerDayBytes / (1024 * 1024)).toFixed(2)),
    };
  }

  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  await disconnectDb();
}

verifyDb().catch(async (err) => {
  logger.error('Read-only DB verification failed', { err: err.message });
  await disconnectDb();
  process.exit(1);
});
