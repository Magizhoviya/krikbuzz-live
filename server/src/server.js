import http from 'node:http';
import { assertServerEnv, env } from './config/env.js';
import { connectDb, disconnectDb } from './config/db.js';
import { createEventBus } from './config/eventBus.js';
import { createApp } from './app.js';
import { logger } from './utils/logger.js';

async function start() {
  assertServerEnv();
  await connectDb(env.mongodbUri);

  const eventBus = await createEventBus({
    adapter: env.eventBusAdapter,
    redisUrl: env.redisUrl,
    isWorker: false,
  });

  const app = createApp({ eventBus });
  const server = http.createServer(app);

  server.listen(env.port, () => {
    logger.info('API server listening', { port: env.port, eventBus: eventBus.type });
  });

  const shutdown = async (signal) => {
    logger.info('Shutting down server', { signal });
    server.close();
    await eventBus.close();
    await disconnectDb();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((err) => {
  logger.error('Fatal server startup error', { err: err.message });
  process.exit(1);
});
