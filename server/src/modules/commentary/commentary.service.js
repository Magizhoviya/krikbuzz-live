import { env } from '../../config/env.js';
import { BUS_CHANNELS } from '../../config/eventBus.js';
import { Ball } from '../balls/ball.model.js';
import { generateGeminiContent, isGeminiConfigured } from '../../utils/gemini.js';

const QUOTA_COOLDOWN_MS = 30 * 60 * 1000; // 30m pause on 429 so chat moderation keeps quota.

function sanitizeCommentaryLine(raw) {
  const cleaned = String(raw || '')
    .replace(/[`*_#<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  // Keep commentary to one crisp broadcast sentence.
  const clipped = cleaned.length > 160 ? `${cleaned.slice(0, 157).trimEnd()}...` : cleaned;
  return clipped;
}

function isKeyMomentBall(ball) {
  return Boolean(ball?.wicket || ball?.runs === 4 || ball?.runs === 6);
}

async function defaultGenerator(ball) {
  const facts = {
    over: ball.over,
    ballInOver: ball.ballInOver,
    batter: ball.batter,
    bowler: ball.bowler,
    runsOffBat: ball.runs,
    extras: ball.extras,
    extrasType: ball.extrasType,
    totalRuns: ball.totalRuns,
    wicket: ball.wicket,
    dismissalType: ball.dismissalType,
    freeHitDelivery: ball.freeHitDelivery,
    scoreAfter: ball.scoreAfter,
  };

  const text = await generateGeminiContent({
    systemInstruction:
      'You are a concise cricket broadcast commentator. Write exactly one short sentence (under 18 words) describing ONLY the delivery facts provided inside <facts>. Do not invent fielders, venues, historical stats, or shot distances not present in the facts. Plain text only, no emoji.',
    userPrompt: `<facts>\n${JSON.stringify(facts)}\n</facts>`,
    temperature: 0.4,
    maxOutputTokens: 60,
    timeoutMs: Math.min(env.geminiTimeoutMs, 4000),
  });
  return sanitizeCommentaryLine(text);
}

/**
 * Bounded, rate-limited background queue that upgrades system commentary to AI
 * commentary after the ball event has already been broadcast to clients.
 * Reserves free-tier Gemini quota for chat moderation by only enhancing key
 * moments (4s, 6s, wickets) and pausing automatically on HTTP 429.
 */
export function createCommentaryQueue({
  eventBus,
  maxQueueSize = env.commentaryQueueMax,
  maxRpm = env.commentaryMaxRpm,
  generator = defaultGenerator,
  isEnabled = isGeminiConfigured,
  keyEventsOnly = generator === defaultGenerator,
} = {}) {
  const queue = [];
  const callTimestamps = [];
  let processing = false;
  let quotaCooldownUntil = 0;

  const stats = {
    queueLength: 0,
    generatedCount: 0,
    fallbackCount: 0,
    droppedQueueCount: 0,
    rateLimitedCount: 0,
    errorCount: 0,
    lastError: null,
    lastUpdatedAt: null,
  };

  function canCallNow() {
    if (Date.now() < quotaCooldownUntil) return false;
    const cutoff = Date.now() - 60000;
    while (callTimestamps.length > 0 && callTimestamps[0] <= cutoff) {
      callTimestamps.shift();
    }
    return callTimestamps.length < maxRpm;
  }

  async function processOne(ball) {
    if (!isEnabled()) {
      stats.fallbackCount += 1;
      return;
    }
    if (keyEventsOnly && !isKeyMomentBall(ball)) {
      stats.fallbackCount += 1;
      return;
    }
    if (!canCallNow()) {
      stats.rateLimitedCount += 1;
      stats.fallbackCount += 1;
      return;
    }

    callTimestamps.push(Date.now());
    try {
      const generated = await generator(ball);
      const line = sanitizeCommentaryLine(generated);
      if (!line) {
        stats.fallbackCount += 1;
        return;
      }

      await Ball.updateOne(
        { _id: ball.id },
        { $set: { commentary: line, commentarySource: 'ai' } }
      );

      stats.generatedCount += 1;
      stats.lastError = null;
      stats.lastUpdatedAt = new Date().toISOString();

      if (eventBus) {
        await eventBus.publish(BUS_CHANNELS.MATCH_EVENTS, {
          type: 'commentary_update',
          matchId: ball.matchId,
          ballId: ball.id,
          seq: ball.seq,
          commentary: line,
          commentarySource: 'ai',
        });
      }
    } catch (err) {
      stats.errorCount += 1;
      stats.fallbackCount += 1;
      stats.lastError = err.message;
      if (/429/i.test(String(err?.message || ''))) {
        quotaCooldownUntil = Date.now() + QUOTA_COOLDOWN_MS;
      }
      // Ball already holds varied system commentary, so failure is silent to viewers.
    }
  }

  async function drain() {
    if (processing) return;
    processing = true;
    try {
      while (queue.length > 0) {
        const nextBall = queue.shift();
        stats.queueLength = queue.length;
        await processOne(nextBall);
      }
    } finally {
      processing = false;
      stats.queueLength = queue.length;
    }
  }

  return {
    enqueue(ball) {
      if (!ball?.id) return false;
      if (queue.length >= maxQueueSize) {
        stats.droppedQueueCount += 1;
        stats.fallbackCount += 1;
        return false;
      }
      queue.push(ball);
      stats.queueLength = queue.length;
      void drain();
      return true;
    },
    waitUntilIdle: async () => {
      while (processing || queue.length > 0) {
        await new Promise((resolve) => setTimeout(resolve, 15));
      }
    },
    getStatus: () => ({
      configured: isEnabled(),
      maxQueueSize,
      maxRpm,
      keyEventsOnly,
      cooldownActive: Date.now() < quotaCooldownUntil,
      ...stats,
    }),
  };
}
