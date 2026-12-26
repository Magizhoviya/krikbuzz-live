import { withTransaction } from '../../config/db.js';
import { ApiError } from '../../middleware/errorHandler.js';
import { Match } from '../matches/match.model.js';
import { Ball } from '../balls/ball.model.js';
import { Prediction } from './prediction.model.js';
import { bucketForRuns, scorePredictionBucket } from './prediction.scoring.js';
import { getMatchOrThrow } from '../matches/match.service.js';

/**
 * Creates a prediction inside a transaction that writes to the Match document
 * (predictionRevision), guaranteeing a WiredTiger WriteConflict if the simulator
 * simultaneously bowls the first delivery of the same over.
 */
export async function createPrediction({ userId, matchId, innings, over, bucket }) {
  return withTransaction(async (session) => {
    const updatedMatch = await Match.findOneAndUpdate(
      {
        matchId,
        status: { $in: ['live', 'innings_break', 'scheduled'] },
        predictionsOpen: { $ne: false },
        currentInnings: innings,
        lastStartedOver: { $lt: over },
      },
      { $inc: { predictionRevision: 1 } },
      { session, new: true }
    );

    if (!updatedMatch) {
      const match = await Match.findOne({ matchId }).session(session).lean();
      if (!match) {
        throw new ApiError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found.`);
      }
      if (match.predictionsOpen === false) {
        throw new ApiError(
          409,
          'PREDICTIONS_CLOSED_BY_ADMIN',
          match.predictionsClosedReason || 'Predictions are currently closed by the match admin.'
        );
      }
      if (match.status === 'completed') {
        throw new ApiError(
          409,
          'MATCH_COMPLETED',
          'Match has completed. Predictions open when the next cycle starts.'
        );
      }
      if (innings !== match.currentInnings) {
        throw new ApiError(
          409,
          'INVALID_INNINGS',
          `Predictions are only open for innings ${match.currentInnings}.`
        );
      }
      throw new ApiError(409, 'PREDICTION_CLOSED', `Predictions closed for over ${over}`);
    }

    // Defense in depth: ensure no delivery (legal or not) exists for this over in this cycle.
    const alreadyBowled = await Ball.exists({
      matchId,
      cycle: updatedMatch.cycle,
      innings,
      over,
    }).session(session);
    if (alreadyBowled) {
      throw new ApiError(409, 'PREDICTION_CLOSED', `Predictions closed for over ${over}`);
    }

    try {
      const [created] = await Prediction.create(
        [
          {
            userId,
            matchId,
            cycle: updatedMatch.cycle,
            innings,
            over,
            bucket,
            points: 0,
            status: 'pending',
          },
        ],
        { session }
      );
      return created.toSafeObject();
    } catch (err) {
      if (err?.code === 11000) {
        throw new ApiError(
          409,
          'DUPLICATE_PREDICTION',
          `You already submitted a prediction for over ${over}.`
        );
      }
      throw err;
    }
  });
}

/**
 * Idempotent settlement for all pending predictions of a finished or voided over.
 */
export async function settleOverPredictions({ matchId, cycle, innings, over, actualRuns, voided }) {
  const pending = await Prediction.find({
    matchId,
    cycle,
    innings,
    over,
    status: 'pending',
  });

  if (pending.length === 0) {
    return {
      settledCount: 0,
      voided: Boolean(voided),
      actualRuns,
      actualBucket: bucketForRuns(actualRuns),
    };
  }

  const now = new Date();
  const actualBucket = bucketForRuns(actualRuns);
  let settledCount = 0;

  for (const pred of pending) {
    if (voided) {
      const res = await Prediction.updateOne(
        { _id: pred._id, status: 'pending' },
        { $set: { status: 'void', actualRuns, actualBucket, points: 0, scoredAt: now } }
      );
      settledCount += res.modifiedCount;
    } else {
      const points = scorePredictionBucket(pred.bucket, actualBucket);
      const res = await Prediction.updateOne(
        { _id: pred._id, status: 'pending' },
        { $set: { status: 'scored', actualRuns, actualBucket, points, scoredAt: now } }
      );
      settledCount += res.modifiedCount;
    }
  }

  return {
    settledCount,
    matchId,
    cycle,
    innings,
    over,
    actualRuns,
    actualBucket,
    voided: Boolean(voided),
  };
}

export async function getUserPredictions(userId, matchId) {
  const match = await getMatchOrThrow(matchId);
  const docs = await Prediction.find({
    userId,
    matchId,
    cycle: match.cycle,
  })
    .sort({ innings: -1, over: -1 })
    .exec();

  const predictions = docs.map((doc) => doc.toSafeObject());
  const scored = predictions.filter((p) => p.status === 'scored');
  const totalPoints = scored.reduce((sum, p) => sum + p.points, 0);
  const correct = scored.filter((p) => p.points === 10).length;

  return {
    cycle: match.cycle,
    predictions,
    summary: {
      totalPoints,
      correct,
      scored: scored.length,
      pending: predictions.filter((p) => p.status === 'pending').length,
      voided: predictions.filter((p) => p.status === 'void').length,
      accuracy: scored.length > 0 ? Number(((correct * 100) / scored.length).toFixed(1)) : 0,
    },
  };
}
