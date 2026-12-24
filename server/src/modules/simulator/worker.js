import os from 'node:os';
import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { connectDb, disconnectDb } from '../../config/db.js';
import { BUS_CHANNELS, createEventBus } from '../../config/eventBus.js';
import { logger } from '../../utils/logger.js';
import { acquireLease, LeaseLostError, releaseLease, renewLease } from './lease.js';
import { ensureDemoMatch, simulateNextBall } from './engine.js';

const workerId = `${os.hostname()}:${process.pid}:${crypto.randomUUID().slice(0, 8)}`;

async function main() {
  if (!env.mongodbUri) {
    throw new Error('MONGODB_URI is required for the simulator worker.');
  }

  await connectDb(env.mongodbUri);
  const eventBus = await createEventBus({
    adapter: env.eventBusAdapter,
    redisUrl: env.redisUrl,
    isWorker: true,
  });

  const matchId = env.demoMatchId;
  await ensureDemoMatch(matchId);

  let lease = null;
  let running = false;
  let tickTimer = null;
  let leaseTimer = null;
  let tickInFlight = false;
  let lastBallAt = null;
  let lastError = null;
  let ticksCommitted = 0;

  async function publishStatus() {
    await eventBus.publish(BUS_CHANNELS.SIM_STATUS, {
      matchId,
      ownerId: workerId,
      running,
      hasLease: Boolean(lease),
      fencingToken: lease?.fencingToken || null,
      leaseExpiresAt: lease?.expiresAt || null,
      intervalMs: env.simulatorIntervalMs,
      lastBallAt,
      ticksCommitted,
      lastError,
      updatedAt: new Date().toISOString(),
    });
  }

  async function stopLoop({ release = false } = {}) {
    running = false;
    if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
    if (leaseTimer) {
      clearInterval(leaseTimer);
      leaseTimer = null;
    }
    if (release && lease) {
      try {
        await releaseLease(lease);
      } catch (err) {
        logger.warn('Failed to release simulator lease', { err: err.message });
      }
      lease = null;
    }
    await publishStatus();
  }

  async function runTick(targetMatchId = matchId) {
    if (tickInFlight) return { skipped: true, reason: 'in_flight' };
    tickInFlight = true;
    try {
      if (!lease) {
        lease = await acquireLease({
          matchId: targetMatchId,
          ownerId: workerId,
          ttlMs: env.simulatorLeaseTtlMs,
        });
        if (!lease) {
          lastError = 'Another worker currently holds the lease.';
          await publishStatus();
          return { skipped: true, reason: 'lease_held_by_other' };
        }
      }

      const result = await simulateNextBall(targetMatchId, {
        lease,
        cyclePauseMs: env.simulatorCyclePauseMs,
      });

      if (result.cycleStarted) {
        await eventBus.publish(BUS_CHANNELS.MATCH_EVENTS, {
          type: 'match_cycle',
          matchId: targetMatchId,
          cycle: result.cycle,
          scoreboard: result.scoreboard,
        });
      }

      if (result.committed) {
        lastBallAt = new Date().toISOString();
        ticksCommitted += 1;
        lastError = null;
        await eventBus.publish(BUS_CHANNELS.MATCH_EVENTS, {
          type: 'ball',
          seq: result.ball.seq,
          matchId: targetMatchId,
          ball: result.ball,
          scoreboard: result.scoreboard,
          committedAt: Date.now(),
          completedOverContext: result.completedOverContext || null,
        });
      }
      return result;
    } catch (err) {
      if (err instanceof LeaseLostError) {
        logger.warn('Worker lost simulator lease; halting loop', {
          workerId,
          matchId: targetMatchId,
        });
        lastError = err.message;
        lease = null;
        await stopLoop({ release: false });
        return { skipped: true, reason: 'lease_lost' };
      }
      lastError = err.message;
      logger.error('Simulator tick failed', { err: err.message });
      await publishStatus();
      return { skipped: true, reason: 'error' };
    } finally {
      tickInFlight = false;
    }
  }

  async function startLoop() {
    if (running) {
      await publishStatus();
      return;
    }
    lease = await acquireLease({
      matchId,
      ownerId: workerId,
      ttlMs: env.simulatorLeaseTtlMs,
    });
    if (!lease) {
      lastError = 'Lease currently held by another simulator worker.';
      logger.warn('Could not acquire simulator lease', { workerId, matchId });
      await publishStatus();
      return;
    }

    running = true;
    lastError = null;
    logger.info('Simulator worker loop started', {
      workerId,
      matchId,
      fencingToken: lease.fencingToken,
      intervalMs: env.simulatorIntervalMs,
    });

    leaseTimer = setInterval(async () => {
      if (!lease) return;
      try {
        const renewed = await renewLease({
          matchId,
          ownerId: workerId,
          fencingToken: lease.fencingToken,
          ttlMs: env.simulatorLeaseTtlMs,
        });
        if (!renewed) {
          logger.warn('Lease renewal returned null; stopping worker', { workerId });
          lease = null;
          await stopLoop({ release: false });
        } else {
          lease = renewed;
        }
      } catch (err) {
        logger.error('Lease renewal error', { err: err.message });
      }
    }, env.simulatorLeaseRenewMs);

    tickTimer = setInterval(() => {
      void runTick(matchId);
    }, env.simulatorIntervalMs);

    await publishStatus();
  }

  await eventBus.subscribe(BUS_CHANNELS.SIM_COMMANDS, async (command) => {
    if (!command?.action) return;
    if (command.action === 'start') {
      await startLoop();
    } else if (command.action === 'stop') {
      await stopLoop({ release: true });
    } else if (command.action === 'simulate') {
      await runTick(command.matchId || matchId);
      await publishStatus();
    } else if (command.action === 'status') {
      await publishStatus();
    }
  });

  if (env.simulatorAutostart) {
    await startLoop();
  } else {
    await publishStatus();
  }

  const shutdown = async (signal) => {
    logger.info('Simulator worker shutting down', { signal, workerId });
    await stopLoop({ release: true });
    await eventBus.close();
    await disconnectDb();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('disconnect', () => void shutdown('IPC_DISCONNECT'));
}

main().catch((err) => {
  logger.error('Fatal simulator worker error', { err: err.message });
  process.exit(1);
});
