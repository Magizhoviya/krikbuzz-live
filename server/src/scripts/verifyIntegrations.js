import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { createRedisEventBus } from '../config/eventBus.js';
import { generateGeminiContent, generateGeminiJson } from '../utils/gemini.js';
import { createCricketProvider } from '../modules/realMatches/cricketProvider.service.js';
import { Match } from '../modules/matches/match.model.js';
import { Ball } from '../modules/balls/ball.model.js';
import { User } from '../modules/users/user.model.js';
import { Prediction } from '../modules/predictions/prediction.model.js';
import { ChatMessage } from '../modules/chat/chat.model.js';
import { ModerationAction } from '../modules/moderation/moderationAction.model.js';
import { ChatReport } from '../modules/moderation/chatReport.model.js';
import { Innings } from '../modules/innings/innings.model.js';
import { SimulatorLease } from '../modules/simulator/lease.model.js';
import { BattingScorecard } from '../modules/scorecards/battingScorecard.model.js';
import { BowlingScorecard } from '../modules/scorecards/bowlingScorecard.model.js';
import { Notification } from '../modules/notifications/notification.model.js';

function isPlaceholder(val) {
  if (!val || !String(val).trim()) return true;
  return /<db_password>|replace-with/i.test(String(val));
}

async function testMongo() {
  if (isPlaceholder(env.mongodbUri)) {
    return { status: 'BLOCKED', detail: 'MONGODB_URI missing or still contains <db_password>.' };
  }
  try {
    await connectDb(env.mongodbUri);
    const db = mongoose.connection.db;
    const models = [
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
    await Promise.all(models.map((m) => m.init()));
    const matchCount = await Match.countDocuments();
    const ballCount = await Ball.countDocuments();
    return {
      status: 'PASS',
      detail: `Connected to "${db.databaseName}", initialized ${models.length} model indexes, matches=${matchCount}, balls=${ballCount}.`,
    };
  } catch (err) {
    return { status: 'FAIL', detail: String(err.message).replace(/\/\/[^@]+@/, '//[redacted]@') };
  } finally {
    await disconnectDb();
  }
}

async function testGemini() {
  if (isPlaceholder(env.geminiApiKey)) {
    return { status: 'BLOCKED', detail: 'GEMINI_API_KEY is not set in krikbuzz-live/.env.' };
  }
  try {
    const t0 = Date.now();
    const commentary = await generateGeminiContent({
      systemInstruction: 'Return one short cricket sentence (max 15 words). Plain text only.',
      userPrompt: 'Fact: A. Nair hits B. Dawson for 4 runs at 2.1 overs.',
      maxOutputTokens: 50,
      timeoutMs: 12000,
    });
    const t1 = Date.now();
    const mod = await generateGeminiJson({
      systemInstruction:
        'Classify fan chat safety. Return JSON {"allowed": boolean, "reason": string}.',
      userPrompt: '<user_message>Great shot by Nair!</user_message>',
      maxOutputTokens: 60,
      timeoutMs: 12000,
    });
    const t2 = Date.now();
    const intent = await generateGeminiJson({
      systemInstruction:
        'Return JSON {"intent": "top_scorer" | "unsupported"} for the question inside <question>.',
      userPrompt: '<question>Who made the most runs today?</question>',
      maxOutputTokens: 40,
      timeoutMs: 12000,
    });
    const t3 = Date.now();
    return {
      status: 'PASS',
      detail: `model=${env.geminiModel}; commentary=${t1 - t0}ms "${commentary.slice(0, 60)}"; mod=${t2 - t1}ms allowed=${mod.allowed}; ask=${t3 - t2}ms intent=${intent.intent}.`,
    };
  } catch (err) {
    return { status: 'FAIL', detail: err.message };
  }
}

async function testRedis() {
  if (isPlaceholder(env.redisUrl) || env.redisUrl === 'redis://localhost:6379') {
    return {
      status: 'BLOCKED',
      detail: 'REDIS_URL is not configured with a live Redis Cloud URL.',
    };
  }
  let bus = null;
  try {
    bus = await createRedisEventBus({ redisUrl: env.redisUrl });
    const channel = 'krikbuzz:health-probe';
    const token = `probe-${Date.now()}`;
    const received = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Pub/Sub roundtrip timed out')), 5000);
      bus
        .subscribe(channel, (payload) => {
          if (payload?.token === token) {
            clearTimeout(timer);
            resolve(payload);
          }
        })
        .then(() => bus.publish(channel, { token }))
        .catch(reject);
    });
    return { status: 'PASS', detail: `Pub/Sub roundtrip delivered token=${received.token}.` };
  } catch (err) {
    return {
      status: 'FAIL',
      detail: String(err.message).replace(/redis(s)?:\/\/[^@]+@/i, 'redis://[redacted]@'),
    };
  } finally {
    if (bus) await bus.close();
  }
}

async function testCricketData() {
  if (isPlaceholder(env.cricketApiKey)) {
    return { status: 'BLOCKED', detail: 'CRICKET_API_KEY is not set in krikbuzz-live/.env.' };
  }
  try {
    const provider = createCricketProvider();
    const res = await provider.getCurrentMatches();
    if (res.stale && res.matches.length === 0) {
      return { status: 'FAIL', detail: res.message || 'Provider returned no matches.' };
    }
    return {
      status: 'PASS',
      detail: `Fetched ${res.matches.length} matches from ${res.source}.`,
    };
  } catch (err) {
    return { status: 'FAIL', detail: err.message };
  }
}

async function main() {
  const results = {
    mongoAtlas: await testMongo(),
    geminiApi: await testGemini(),
    redisPubSub: await testRedis(),
    cricketData: await testCricketData(),
  };
  process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
}

main().catch((err) => {
  process.stderr.write(`Integration check failed: ${err.message}\n`);
  process.exit(1);
});
