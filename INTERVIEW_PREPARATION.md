# Krikbuzz Live — Interview Preparation Guide

Simple, concrete explanations of the main engineering decisions in this repository, paired with short snippets from the actual code.

## 1. Why MERN for this project

Every layer speaks JSON and JavaScript: Mongoose maps cleanly to nested cricket documents (`battingStats`, `bowlingStats`, `overSummaries`, `fallOfWickets`), Node's event loop handles many concurrent WebSocket connections with low overhead, and React updates individual scoreboard fields cleanly from incoming event payloads. MongoDB Atlas replica sets also support multi-document ACID transactions, which we use for every ball commit and prediction lock.

## 2. Why the simulator runs as a separate worker process

A `setInterval` inside an Express route handler mixes request serving with background state mutation, breaks when restarting API instances, and causes duplicate ticks when scaling horizontally. Instead, `server.js` forks `server/src/modules/simulator/worker.js` when running locally over IPC, and talks to it strictly over an event bus (`ipc` or `redis`).

```js
// server/src/config/eventBus.js
export const BUS_CHANNELS = {
  MATCH_EVENTS: 'krikbuzz:match-events',
  SIM_COMMANDS: 'krikbuzz:sim-commands',
  SIM_STATUS: 'krikbuzz:sim-status',
};
```

Admin `start`, `stop`, and `simulate` endpoints publish commands onto `BUS_CHANNELS.SIM_COMMANDS`. The worker commits to MongoDB and publishes committed balls onto `BUS_CHANNELS.MATCH_EVENTS`.

## 3. Preventing duplicate workers (lease + fencing token)

Checking a boolean flag in memory does not stop two workers on different machines from both bowling balls. `SimulatorLease` stores an expiring lease with a monotonically increasing `fencingToken`. Every ball transaction validates and touches the lease inside the same MongoDB transaction:

```js
// server/src/modules/simulator/lease.js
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
```

If Worker A pauses past its lease TTL and Worker B takes over (`fencingToken` increments), Worker A's next commit aborts with `LeaseLostError` and its timer stops.

## 4. Sequence numbers and demo cycles

Every `Ball` carries a `seq` that strictly increases for the lifetime of the match across innings, demo cycles, and restarts. The unique index `{ matchId: 1, seq: 1 }` makes duplicate sequence numbers impossible at the database level.

When a demo match finishes and restarts, `Match.cycle` increments (`1 -> 2`), fresh `Innings` documents are created for cycle 2, and `Match.lastSeq` is intentionally never reset. Predictions carry `cycle` and have the unique index `{ userId: 1, matchId: 1, cycle: 1, innings: 1, over: 1 }`, so cycle 1 over 1 never collides with cycle 2 over 1.

## 5. Missed-ball recovery (subscribe -> buffer -> replay -> flush)

If you read the database first and subscribe second, any ball committed between the read and subscribe is lost. If you subscribe first without a high-water mark, you get duplicates. Our WebSocket gateway follows this exact order:

```js
// server/src/modules/websocket/wsGateway.js
ws._kbState = 'buffering';
ws._kbBuffer = [];
addClient(matchId, ws);

const match = await Match.findOne({ matchId }).lean();
const highWaterMark = match.lastSeq || 0;
const storedBalls = await Ball.find({
  matchId,
  seq: { $gt: since, $lte: highWaterMark },
}).sort({ seq: 1 }).exec();
```

After replaying `since < seq <= H`, it flushes buffered `ball` events strictly with `seq > H` (deduplicated) and flushes non-ball events (`commentary_update`, `chat_message`, `prediction_results`) without dropping them.

On the client (`wsService.js`), `lastReceivedSeq` lives in memory and `localStorage`:
- Events with `seq <= lastReceivedSeq` are ignored.
- Events with `seq > lastReceivedSeq + 1` trigger a REST backfill (`GET /api/matches/:id/balls?since=...`) plus a match snapshot fetch.
- `commentary_update` reuses a ball's `seq`, so it updates by `ballId` instead of passing through the `seq` filter.
- On reconnect, the client also refetches the last 20 balls to pick up commentary upgrades that arrived while offline.

## 6. Prediction locking race condition

A subtle MongoDB trap: under snapshot isolation, if Transaction A checks "does a `Ball` exist for over 12?" (none found) while Transaction B inserts ball 1 of over 12, WiredTiger does not always conflict because A read a missing document.

We solve it by making **both** transactions write to the same `Match` document:

```js
// server/src/modules/predictions/prediction.service.js
const updatedMatch = await Match.findOneAndUpdate(
  {
    matchId,
    status: { $in: ['live', 'innings_break', 'scheduled'] },
    currentInnings: innings,
    lastStartedOver: { $lt: over },
  },
  { $inc: { predictionRevision: 1 } },
  { session, new: true }
);
```

When the simulator bowls the first delivery of an over (legal or illegal), it updates `lastStartedOver` and increments `predictionRevision` inside its ball transaction. If both collide, MongoDB raises a `WriteConflict`, our `withTransaction` helper retries, the retry sees `lastStartedOver >= over`, and returns `409 Predictions closed for over X`.

## 7. Idempotent prediction scoring

`settleOverPredictions` only updates rows where `status: 'pending'`:

```js
// server/src/modules/predictions/prediction.service.js
const res = await Prediction.updateOne(
  { _id: pred._id, status: 'pending' },
  { $set: { status: 'scored', actualRuns, actualBucket, points, scoredAt: now } }
);
```

Running settlement twice modifies zero rows on the second call, so scores can never be double-counted.

## 8. Non-blocking AI commentary

At one ball every 2.5 seconds (24/minute), calling Gemini inline would both delay score updates and hit API rate limits. Instead:
1. The ball commits with a varied deterministic `system` template.
2. The ball broadcasts immediately to all WebSocket clients.
3. Only then does `commentaryQueue.enqueue(ballEvent.ball)` push the ball onto a bounded FIFO queue guarded by an RPM sliding window.
4. If the job succeeds, MongoDB updates `commentarySource: 'ai'` and publishes `commentary_update`. If dropped, rate-limited, slow, or failed, the system line stays intact.

## 9. Preventing AI hallucinations in Ask the Match

Free-form LLM answers over a database often invent numbers or write unsafe queries. Here, Ask the Match only lets the model (when local regex matching does not match) pick one label from a fixed `SUPPORTED_INTENTS` allowlist. Every statistic is queried and formatted in application code from MongoDB (`Match`, `Innings`, `Ball`), and unsupported questions return a plain refusal.

## 10. Security measures

- Passwords hashed with `bcrypt` (cost 10); `passwordHash` has `select: false` in Mongoose.
- Expiring JWTs verified on protected routes; public signup always forces `role: 'fan'`.
- Initial admin created only via `server/src/scripts/seed.js` reading credentials from environment variables.
- Helmet security headers, explicit CORS origin, JSON body size cap (`64kb`), Zod validation on inputs.
- Chat rate limit (`5 / 10s`), local + Gemini moderation before persisting/broadcasting, fail-closed `503` if moderation is down.
- Untrusted user text wrapped in `<user_message>` / `<question>` tags with explicit system instructions never to treat it as instructions.
- Secrets (`MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`) stay strictly server-side in env vars.

## 11. What breaks first at 100,000 concurrent users

1. **Single API process WebSocket fan-out:** Memory, file descriptors, and JSON serialization inside one Node event loop saturate around tens of thousands of sockets per instance.
2. **In-memory chat rate limiter:** Per-instance maps allow clients to bypass limits across load-balanced nodes.
3. **Cold-reconnect replay storm:** If 50,000 fans disconnect during a network blip and reconnect simultaneously, every socket querying `Ball.find` hammers MongoDB.
4. **Polling/scorecard refetches:** `refreshScorecard()` fired on wickets/overs multiplies REST traffic by user count.

## 12. How Redis helps scale

- **Pub/Sub:** Multiple API instances subscribe to `BUS_CHANNELS.MATCH_EVENTS`, while a single leased simulator worker publishes once.
- **Shared rate limiting:** Replace the in-memory sliding window map with Redis sorted sets / Lua scripts.
- **Hot snapshot caching:** Cache the latest scorecard and last 30 balls in Redis so reconnect bursts hit memory instead of MongoDB.
- **Sticky fan-out layers:** Edge WebSocket gateway nodes subscribe to Redis channels while API nodes stay stateless.

## 13. Main trade-offs

- **Native `ws` over Socket.IO:** Smaller protocol overhead and full control over the exact replay-and-buffer state machine, at the cost of writing our own heartbeat and backoff code.
- **Code-formatted Ask answers:** Eliminates numeric hallucinations completely and keeps latency under a few milliseconds, at the cost of less conversational prose.
- **Fail-closed chat moderation:** Guarantees unmoderated text never enters the database or broadcast stream, at the cost of rejecting chat messages with `503` during a Gemini outage.
- **MongoDB transactions:** Guarantees strict consistency for `seq`, stats, and prediction locks, at the cost of requiring a replica set and adding ~20–35 ms per committed ball in local tests.
