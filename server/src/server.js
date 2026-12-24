import http from 'node:http';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assertServerEnv, env } from './config/env.js';
import { connectDb, disconnectDb } from './config/db.js';
import { createEventBus } from './config/eventBus.js';
import { createApp } from './app.js';
import { attachWebSocketGateway } from './modules/websocket/wsGateway.js';
import { ensureDemoMatch } from './modules/simulator/engine.js';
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

  // Fork the simulator as a separate worker process when using local IPC.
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

  const app = createApp({ eventBus });
  const server = http.createServer(app);
  const wsGateway = attachWebSocketGateway({ server, eventBus });
  await wsGateway.ready;

  server.listen(env.port, () => {
    logger.info('API server listening', { port: env.port, eventBus: eventBus.type });
  });

  const shutdown = async (signal) => {
    logger.info('Shutting down server', { signal });
    await wsGateway.close();
    server.close();
    if (worker && !worker.killed) {
      worker.kill('SIGTERM');
    }
    await eventBus.close();
    await disconnectDb();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

start().catch((err) => {
  logger.error('Fatal server startup error', { err: err.message });
  process.exit(1);
});
