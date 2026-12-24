import http from 'node:http';
import WebSocket from 'ws';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from '../app.js';
import { BUS_CHANNELS, createIpcEventBus } from '../config/eventBus.js';
import { attachWebSocketGateway } from '../modules/websocket/wsGateway.js';
import { ensureDemoMatch, simulateNextBall } from '../modules/simulator/engine.js';

const CLIENT_COUNT = Number.parseInt(process.env.LOAD_CLIENTS || '50', 10);
const BALL_COUNT = Number.parseInt(process.env.LOAD_BALLS || '10', 10);

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

async function run() {
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  await mongoose.connect(replSet.getUri());
  await Promise.all(Object.values(mongoose.connection.models).map((m) => m.init()));
  await ensureDemoMatch('demo');

  const eventBus = createIpcEventBus({ isWorker: false });
  const app = createApp({ eventBus });
  const server = http.createServer(app);
  const wsGateway = attachWebSocketGateway({ server, eventBus, heartbeatIntervalMs: 30000 });
  await wsGateway.ready;
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  const clients = [];
  const latenciesMs = [];
  let duplicateCount = 0;

  try {
    await Promise.all(
      Array.from({ length: CLIENT_COUNT }, () => {
        return new Promise((resolve, reject) => {
          const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`);
          const seen = new Set();
          const state = { ws, seen, received: 0 };
          clients.push(state);
          ws.on('message', (raw) => {
            const receivedAt = Date.now();
            const msg = JSON.parse(raw.toString());
            if (msg.type === 'connected') {
              resolve();
              return;
            }
            if (msg.type === 'ball') {
              if (seen.has(msg.seq)) {
                duplicateCount += 1;
              } else {
                seen.add(msg.seq);
                state.received += 1;
                if (msg.committedAt) {
                  latenciesMs.push(receivedAt - msg.committedAt);
                }
              }
            }
          });
          ws.once('error', reject);
        });
      })
    );

    const commitTimesMs = [];
    for (let i = 0; i < BALL_COUNT; i += 1) {
      const start = Date.now();
      const sim = await simulateNextBall('demo', {
        outcomeOverride: {
          extrasType: 'none',
          runs: i % 5 === 0 ? 4 : 1,
          extras: 0,
          wicket: false,
        },
      });
      commitTimesMs.push(Date.now() - start);
      const committedAt = Date.now();
      await eventBus.publish(BUS_CHANNELS.MATCH_EVENTS, {
        type: 'ball',
        seq: sim.ball.seq,
        matchId: 'demo',
        ball: sim.ball,
        scoreboard: sim.scoreboard,
        committedAt,
      });
      await new Promise((resolve) => setTimeout(resolve, 60));
    }

    // Allow brief drain window for all sockets to finish receiving.
    await new Promise((resolve) => setTimeout(resolve, 250));

    const expectedTotal = CLIENT_COUNT * BALL_COUNT;
    const totalReceived = clients.reduce((sum, c) => sum + c.received, 0);
    const missing = expectedTotal - totalReceived;

    latenciesMs.sort((a, b) => a - b);
    commitTimesMs.sort((a, b) => a - b);

    const report = {
      clients: CLIENT_COUNT,
      ballsBroadcast: BALL_COUNT,
      expectedDeliveries: expectedTotal,
      receivedDeliveries: totalReceived,
      missingDeliveries: missing,
      duplicateDeliveries: duplicateCount,
      deliveryLatencyMs: {
        min: latenciesMs[0] ?? 0,
        p50: percentile(latenciesMs, 50),
        p95: percentile(latenciesMs, 95),
        p99: percentile(latenciesMs, 99),
        max: latenciesMs[latenciesMs.length - 1] ?? 0,
      },
      txCommitLatencyMs: {
        min: commitTimesMs[0] ?? 0,
        p50: percentile(commitTimesMs, 50),
        p95: percentile(commitTimesMs, 95),
        max: commitTimesMs[commitTimesMs.length - 1] ?? 0,
      },
    };

    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (missing > 0 || duplicateCount > 0) {
      process.exitCode = 1;
    }
  } finally {
    for (const c of clients) c.ws.close();
    await wsGateway.close();
    await new Promise((resolve) => server.close(resolve));
    await eventBus.close();
    await mongoose.disconnect();
    await replSet.stop();
  }
}

run().catch((err) => {
  process.stderr.write(`Load test failed: ${err.message}\n`);
  process.exit(1);
});
