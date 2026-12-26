import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { logger } from '../utils/logger.js';
import { ensureDemoMatch } from '../modules/simulator/engine.js';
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
 * Idempotent database initializer: creates collections and indexes without
 * deleting or overwriting any existing records.
 */
async function initializeDb() {
  if (!env.mongodbUri || /<db_password>/i.test(env.mongodbUri)) {
    throw new Error('MONGODB_URI is not configured with a valid password in krikbuzz-live/.env.');
  }

  await connectDb(env.mongodbUri);

  const created = [];
  for (const model of MODELS) {
    await model.createCollection().catch((err) => {
      // NamespaceExists (48) is expected when the collection already exists.
      if (err?.code !== 48) throw err;
    });
    await model.syncIndexes();
    created.push(model.collection.name);
  }

  const demoMatch = await ensureDemoMatch(env.demoMatchId);

  process.stdout.write(
    `${JSON.stringify(
      {
        database: mongoose.connection.db.databaseName,
        collectionsInitialized: created,
        demoMatch: {
          matchId: demoMatch.matchId,
          cycle: demoMatch.cycle,
          lastSeq: demoMatch.lastSeq,
          status: demoMatch.status,
        },
      },
      null,
      2
    )}\n`
  );
  await disconnectDb();
}

initializeDb().catch(async (err) => {
  logger.error('Database initialization failed', { err: err.message });
  await disconnectDb();
  process.exit(1);
});
