import http from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { clearTestDb, startTestDb, stopTestDb } from './setup.js';
import { createApp } from '../src/app.js';
import { BUS_CHANNELS, createIpcEventBus } from '../src/config/eventBus.js';
import { attachWebSocketGateway } from '../src/modules/websocket/wsGateway.js';
import { ensureDemoMatch, simulateNextBall } from '../src/modules/simulator/engine.js';
import { Ball } from '../src/modules/balls/ball.model.js';

let server;
let port;
let eventBus;
let wsGateway;

before(async () => {
  await startTestDb();
  eventBus = createIpcEventBus({ isWorker: false });
  const app = createApp();
  server = http.createServer(app);
  wsGateway = attachWebSocketGateway({ server, eventBus, heartbeatIntervalMs: 30000 });
  await wsGateway.ready;
  await new Promise((resolve) => server.listen(0, resolve));
  port = server.address().port;
});

beforeEach(async () => {
  await clearTestDb();
});

after(async () => {
  await wsGateway.close();
  await new Promise((resolve) => server.close(resolve));
  await eventBus.close();
  await stopTestDb();
});

function openClient(path) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
    const messages = [];
    ws.on('message', (data) => messages.push(JSON.parse(data.toString())));
    ws.once('open', () => resolve({ ws, messages }));
    ws.once('error', reject);
  });
}

function waitFor(predicate, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error('Timed out waiting for WebSocket condition'));
      }
    }, 15);
  });
}

describe('WebSocket gateway', () => {
  it('replays missed balls in ascending order and delivers live balls without duplicates', async () => {
    await ensureDemoMatch('demo');
    for (let i = 0; i < 5; i += 1) {
      await simulateNextBall('demo', {
        outcomeOverride: { extrasType: 'none', runs: 1, extras: 0, wicket: false },
      });
    }

    const client = await openClient('/ws?matchId=demo&since=2');
    await waitFor(() => client.messages.filter((m) => m.type === 'ball').length === 3);

    const replayedSeqs = client.messages.filter((m) => m.type === 'ball').map((m) => m.seq);
    assert.deepEqual(replayedSeqs, [3, 4, 5]);

    // Simulate live ball 6 and publish over event bus.
    const live6 = await simulateNextBall('demo', {
      outcomeOverride: { extrasType: 'none', runs: 4, extras: 0, wicket: false },
    });
    await eventBus.publish(BUS_CHANNELS.MATCH_EVENTS, {
      type: 'ball',
      seq: live6.ball.seq,
      matchId: 'demo',
      ball: live6.ball,
      scoreboard: live6.scoreboard,
    });

    await waitFor(() => client.messages.filter((m) => m.type === 'ball').length === 4);
    const allSeqs = client.messages.filter((m) => m.type === 'ball').map((m) => m.seq);
    assert.deepEqual(allSeqs, [3, 4, 5, 6]);

    // Forward commentary_update reusing seq 6.
    await eventBus.publish(BUS_CHANNELS.MATCH_EVENTS, {
      type: 'commentary_update',
      matchId: 'demo',
      ballId: live6.ball.id,
      seq: live6.ball.seq,
      commentary: 'Punched cleanly through extra cover for four.',
      commentarySource: 'ai',
    });

    await waitFor(() => client.messages.some((m) => m.type === 'commentary_update'));
    const updateMsg = client.messages.find((m) => m.type === 'commentary_update');
    assert.equal(updateMsg.seq, 6);
    assert.equal(updateMsg.ballId, live6.ball.id);
    assert.equal(updateMsg.commentarySource, 'ai');

    client.ws.close();
  });

  it('deduplicates replay overlapping live deliveries and preserves ascending order', async () => {
    await ensureDemoMatch('demo');
    for (let i = 0; i < 3; i += 1) {
      await simulateNextBall('demo', {
        outcomeOverride: { extrasType: 'none', runs: 0, extras: 0, wicket: false },
      });
    }

    // Intercept Ball.find briefly to inject a live event right during the replay window.
    const originalFind = Ball.find.bind(Ball);
    let injected = false;
    Ball.find = (...args) => {
      const query = originalFind(...args);
      if (!injected) {
        injected = true;
        const origExec = query.exec.bind(query);
        query.exec = async () => {
          const docs = await origExec();
          // Publish seq 3 (overlap with H) AND seq 4 (after H) while client is still buffering.
          await eventBus.publish(BUS_CHANNELS.MATCH_EVENTS, {
            type: 'ball',
            seq: 3,
            matchId: 'demo',
            ball: { id: 'overlap-3', seq: 3 },
            scoreboard: null,
          });
          await eventBus.publish(BUS_CHANNELS.MATCH_EVENTS, {
            type: 'ball',
            seq: 4,
            matchId: 'demo',
            ball: { id: 'live-4', seq: 4 },
            scoreboard: null,
          });
          return docs;
        };
      }
      return query;
    };

    try {
      const client = await openClient('/ws?matchId=demo&since=0');
      await waitFor(() => client.messages.filter((m) => m.type === 'ball').length === 4);
      const seqs = client.messages.filter((m) => m.type === 'ball').map((m) => m.seq);
      assert.deepEqual(seqs, [1, 2, 3, 4]);
      client.ws.close();
    } finally {
      Ball.find = originalFind;
    }
  });

  it('closes with 4404 when matchId does not exist', async () => {
    const closeCode = await new Promise((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=missing&since=0`);
      ws.once('close', (code) => resolve(code));
    });
    assert.equal(closeCode, 4404);
  });

  it('supports two clients where one disconnects, misses balls, and recovers cleanly', async () => {
    await ensureDemoMatch('demo');
    const a = await openClient('/ws?matchId=demo&since=0');
    const b = await openClient('/ws?matchId=demo&since=0');
    await waitFor(
      () =>
        a.messages.some((m) => m.type === 'connected') &&
        b.messages.some((m) => m.type === 'connected')
    );

    // Deliver ball 1 while both connected.
    const b1 = await simulateNextBall('demo', {
      outcomeOverride: { extrasType: 'none', runs: 1, extras: 0, wicket: false },
    });
    await eventBus.publish(BUS_CHANNELS.MATCH_EVENTS, {
      type: 'ball',
      seq: b1.ball.seq,
      matchId: 'demo',
      ball: b1.ball,
      scoreboard: b1.scoreboard,
    });
    await waitFor(
      () =>
        a.messages.filter((m) => m.type === 'ball').length === 1 &&
        b.messages.filter((m) => m.type === 'ball').length === 1
    );

    // Disconnect client B, deliver balls 2, 3, 4.
    b.ws.close();
    await waitFor(() => b.ws.readyState === WebSocket.CLOSED);

    let lastSb = null;
    for (let i = 0; i < 3; i += 1) {
      const next = await simulateNextBall('demo', {
        outcomeOverride: { extrasType: 'none', runs: 2, extras: 0, wicket: false },
      });
      lastSb = next.scoreboard;
      await eventBus.publish(BUS_CHANNELS.MATCH_EVENTS, {
        type: 'ball',
        seq: next.ball.seq,
        matchId: 'demo',
        ball: next.ball,
        scoreboard: next.scoreboard,
      });
    }
    await waitFor(() => a.messages.filter((m) => m.type === 'ball').length === 4);

    // Reconnect client B from since=1.
    const b2 = await openClient('/ws?matchId=demo&since=1');
    await waitFor(() => b2.messages.filter((m) => m.type === 'ball').length === 3);

    const aSeqs = a.messages.filter((m) => m.type === 'ball').map((m) => m.seq);
    const bAllSeqs = [
      ...b.messages.filter((m) => m.type === 'ball').map((m) => m.seq),
      ...b2.messages.filter((m) => m.type === 'ball').map((m) => m.seq),
    ];
    assert.deepEqual(aSeqs, [1, 2, 3, 4]);
    assert.deepEqual(bAllSeqs, [1, 2, 3, 4]);

    const b2Connected = b2.messages.find((m) => m.type === 'connected');
    assert.equal(b2Connected.scoreboard.score, lastSb.score);
    assert.equal(b2Connected.scoreboard.legalBalls, lastSb.legalBalls);

    a.ws.close();
    b2.ws.close();
  });
});
