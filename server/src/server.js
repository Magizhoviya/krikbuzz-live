import http from 'node:http';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assertServerEnv, env } from './config/env.js';
import { connectDb, disconnectDb } from './config/db.js';
import { BUS_CHANNELS, createEventBus } from './config/eventBus.js';
import { createApp } from './app.js';
import { attachWebSocketGateway } from './modules/websocket/wsGateway.js';
import { ensureDemoMatch } from './modules/simulator/engine.js';
import { settleOverPredictions } from './modules/predictions/prediction.service.js';
import { updateSimulatorStatus } from './modules/admin/admin.service.js';
import { createCommentaryQueue } from './modules/commentary/commentary.service.js';
import { logger } from './utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function start() {
  assertServerEnv();
  await connectDb(env.mongodbUri);
  await ensureDemoMatch(env.demoMatchId);

  const eventBus = await createEventBus({
    adapter: env.eventBusAdapter,
    redisUrl: env.redisUrl,
    isWorker: false,
  });

  await eventBus.subscribe(BUS_CHANNELS.SIM_STATUS, (status) => {
    updateSimulatorStatus(status);
  });

  let worker = null;
  if (env.eventBusAdapter === 'ipc') {
    const workerPath = path.resolve(__dirname, './modules/simulator/worker.js');
    worker = fork(workerPath, [], {
      env: { ...process.env },
      stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
    });
    eventBus.attachChild(worker);
    worker.on('exit', (code, signal) => {
      logger.warn('Simulator worker exited', { code, signal });
    });
  }

  const commentaryQueue = createCommentaryQueue({ eventBus });

  let wsGateway = null;
  const app = createApp({
    eventBus,
    getWsGateway: () => wsGateway,
    getCommentaryStatus: () => commentaryQueue.getStatus(),
  });

  const server = http.createServer(app);
  wsGateway = attachWebSocketGateway({
    server,
    eventBus,
    onBallEvent: async (ballEvent, completedOverContext) => {
      // Queue AI commentary strictly AFTER the live ball has already been broadcast.
      commentaryQueue.enqueue(ballEvent.ball);

      if (!completedOverContext) return;
      const settled = await settleOverPredictions(completedOverContext);
      await eventBus.publish(BUS_CHANNELS.MATCH_EVENTS, {
        type: 'prediction_results',
        matchId: completedOverContext.matchId,
        cycle: completedOverContext.cycle,
        innings: completedOverContext.innings,
        over: completedOverContext.over,
        actualRuns: completedOverContext.actualRuns,
        actualBucket: settled.actualBucket,
        voided: Boolean(completedOverContext.voided),
        settledCount: settled.settledCount,
      });
    },
  });
  await wsGateway.ready;

  server.listen(env.port, '0.0.0.0', () => {
    logger.info('API server listening', {
      host: '0.0.0.0',
      port: env.port,
      env: env.nodeEnv,
      eventBus: eventBus.type,
    });
  });

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Shutting down server', { signal });
    const forceTimer = setTimeout(() => {
      logger.warn('Forced exit after shutdown timeout');
      process.exit(1);
    }, 10000);
    forceTimer.unref?.();

    try {
      await wsGateway.close();
      await new Promise((resolve) => server.close(() => resolve()));
      if (worker && !worker.killed) {
        worker.kill('SIGTERM');
      }
      await eventBus.close();
      await disconnectDb();
      clearTimeout(forceTimer);
      process.exit(0);
    } catch (err) {
      logger.error('Error during graceful shutdown', { err: err.message });
      clearTimeout(forceTimer);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

start().catch((err) => {
  logger.error('Fatal server startup error', { err: err.message });
  process.exit(1);
});
