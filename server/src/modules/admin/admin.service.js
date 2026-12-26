import crypto from 'node:crypto';
import { BUS_CHANNELS } from '../../config/eventBus.js';
import { Match } from '../matches/match.model.js';
import { Ball } from '../balls/ball.model.js';
import { User } from '../users/user.model.js';
import { ChatMessage } from '../chat/chat.model.js';
import { Prediction } from '../predictions/prediction.model.js';
import { SimulatorLease } from '../simulator/lease.model.js';
import { getModerationStatus } from '../moderation/moderation.service.js';
import { formatScoreboard } from '../scoreboard/scoreboard.service.js';
import { invalidateMatchReadCache } from '../matches/match.service.js';
import { ApiError } from '../../middleware/errorHandler.js';

const simulatorState = {
  matchId: 'demo',
  running: false,
  ownerId: null,
  hasLease: false,
  fencingToken: null,
  leaseExpiresAt: null,
  intervalMs: null,
  lastBallAt: null,
  ticksCommitted: 0,
  lastError: null,
  updatedAt: null,
};

export function updateSimulatorStatus(status) {
  if (!status) return;
  Object.assign(simulatorState, status);
}

export async function sendSimulatorCommand(eventBus, action, matchId = 'demo') {
  const commandId = crypto.randomUUID();
  if (!eventBus) {
    return { accepted: false, commandId, reason: 'Event bus is not attached.' };
  }
  await eventBus.publish(BUS_CHANNELS.SIM_COMMANDS, {
    action,
    matchId,
    commandId,
    requestedAt: new Date().toISOString(),
  });
  return { accepted: true, commandId };
}

export async function setPredictionsOpen({ matchId = 'demo', open, reason = null, eventBus }) {
  const cleanReason = open
    ? null
    : String(reason || '').trim() || 'Predictions paused by match admin.';

  const updated = await Match.findOneAndUpdate(
    { matchId },
    {
      $set: {
        predictionsOpen: Boolean(open),
        predictionsClosedReason: cleanReason,
        predictionsUpdatedAt: new Date(),
      },
    },
    { new: true }
  ).lean();

  if (!updated) {
    throw new ApiError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found.`);
  }

  invalidateMatchReadCache(matchId);
  const scoreboard = formatScoreboard(updated);

  if (eventBus) {
    await eventBus.publish(BUS_CHANNELS.MATCH_EVENTS, {
      type: 'predictions_status',
      matchId,
      predictionsOpen: scoreboard.predictionsOpen,
      predictionsClosedReason: scoreboard.predictionsClosedReason,
      scoreboard,
    });
  }

  return {
    matchId,
    predictionsOpen: scoreboard.predictionsOpen,
    predictionsClosedReason: scoreboard.predictionsClosedReason,
    scoreboard,
  };
}

export async function getAdminOverview({
  eventBus,
  wsGateway,
  matchId = 'demo',
  commentaryStatus,
}) {
  const [
    matchDoc,
    totalBallsAllCycles,
    totalUsers,
    totalChatMessages,
    totalPredictions,
    leaseDoc,
    recentBalls,
  ] = await Promise.all([
    Match.findOne({ matchId }).lean(),
    Ball.countDocuments({ matchId }),
    User.countDocuments(),
    ChatMessage.countDocuments({ matchId }),
    Prediction.countDocuments({ matchId }),
    SimulatorLease.findOne({ matchId }).lean(),
    Ball.find({ matchId }).sort({ seq: -1 }).limit(10).exec(),
  ]);

  const currentCycleBalls = matchDoc
    ? await Ball.countDocuments({ matchId, cycle: matchDoc.cycle })
    : 0;

  return {
    simulator: {
      ...simulatorState,
      lease: leaseDoc
        ? {
            ownerId: leaseDoc.ownerId,
            fencingToken: leaseDoc.fencingToken,
            expiresAt: leaseDoc.expiresAt,
            active: new Date(leaseDoc.expiresAt).getTime() > Date.now(),
          }
        : null,
    },
    eventBus: {
      adapter: eventBus?.type || 'ipc',
    },
    websocket: wsGateway ? wsGateway.getStats() : { totalClients: 0, rooms: {} },
    counts: {
      totalBallsAllCycles,
      currentCycleBalls,
      users: totalUsers,
      chatMessages: totalChatMessages,
      predictions: totalPredictions,
    },
    moderation: getModerationStatus(),
    commentary: commentaryStatus || null,
    match: matchDoc ? formatScoreboard(matchDoc) : null,
    recentActivity: recentBalls.map((b) => ({
      id: b._id.toString(),
      seq: b.seq,
      cycle: b.cycle,
      innings: b.innings,
      over: b.over,
      ballInOver: b.ballInOver,
      displayToken: b.displayToken,
      commentarySource: b.commentarySource,
      commentary: b.commentary,
      createdAt: b.createdAt,
    })),
  };
}
