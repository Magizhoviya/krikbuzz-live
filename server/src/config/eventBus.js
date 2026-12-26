import { EventEmitter } from 'node:events';
import { createClient } from 'redis';
import { logger } from '../utils/logger.js';

export const BUS_CHANNELS = {
  MATCH_EVENTS: 'krikbuzz:match-events',
  SIM_COMMANDS: 'krikbuzz:sim-commands',
  SIM_STATUS: 'krikbuzz:sim-status',
};

/**
 * Process-IPC adapter used by default for single-instance local runs.
 * The API parent registers the forked worker via attachChild(child).
 * Inside the worker process, messages go through process.send / process.on('message').
 */
export function createIpcEventBus({ isWorker = false } = {}) {
  const emitter = new EventEmitter();
  emitter.setMaxListeners(100);
  let childProcess = null;

  const handleMessage = (msg) => {
    if (!msg || !msg.channel || msg.payload === undefined) return;
    emitter.emit(msg.channel, msg.payload);
  };

  if (isWorker) {
    process.on('message', handleMessage);
  }

  return {
    type: 'ipc',
    attachChild(child) {
      childProcess = child;
      child.on('message', handleMessage);
    },
    async publish(channel, payload) {
      // Deliver locally so the publishing process's own subscribers see events immediately.
      emitter.emit(channel, payload);
      const envelope = { channel, payload };
      if (isWorker && typeof process.send === 'function') {
        process.send(envelope);
      } else if (childProcess && childProcess.connected) {
        childProcess.send(envelope);
      }
    },
    async subscribe(channel, handler) {
      emitter.on(channel, handler);
      return () => emitter.off(channel, handler);
    },
    async close() {
      if (isWorker) {
        process.off('message', handleMessage);
      } else if (childProcess) {
        childProcess.off('message', handleMessage);
      }
      emitter.removeAllListeners();
    },
  };
}

/**
 * Redis Pub/Sub adapter for horizontally scaled multi-instance deployments.
 */
export async function createRedisEventBus({ redisUrl }) {
  const pubClient = createClient({
    url: redisUrl,
    socket: {
      connectTimeout: 5000,
      reconnectStrategy: (retries) =>
        retries > 5 ? new Error('Redis reconnect limit reached') : Math.min(retries * 200, 2000),
    },
  });
  const subClient = pubClient.duplicate();
  const emitter = new EventEmitter();
  emitter.setMaxListeners(100);

  pubClient.on('error', (err) => logger.error('Redis publisher error', { err: err.message }));
  subClient.on('error', (err) => logger.error('Redis subscriber error', { err: err.message }));

  await Promise.all([pubClient.connect(), subClient.connect()]);

  const subscribedChannels = new Set();

  return {
    type: 'redis',
    attachChild() {
      // Multi-process coordination flows over Redis; direct child IPC is unnecessary.
    },
    async publish(channel, payload) {
      await pubClient.publish(channel, JSON.stringify(payload));
    },
    async subscribe(channel, handler) {
      if (!subscribedChannels.has(channel)) {
        subscribedChannels.add(channel);
        await subClient.subscribe(channel, (raw) => {
          try {
            const parsed = JSON.parse(raw);
            emitter.emit(channel, parsed);
          } catch (err) {
            logger.warn('Failed to parse Redis event payload', { channel, err: err.message });
          }
        });
      }
      emitter.on(channel, handler);
      return () => emitter.off(channel, handler);
    },
    async close() {
      emitter.removeAllListeners();
      await Promise.allSettled([subClient.quit(), pubClient.quit()]);
    },
  };
}

export async function createEventBus({ adapter = 'ipc', redisUrl, isWorker = false } = {}) {
  if (adapter === 'redis') {
    return createRedisEventBus({ redisUrl });
  }
  return createIpcEventBus({ isWorker });
}
