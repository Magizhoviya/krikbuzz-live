import mongoose from 'mongoose';

const bowlingScorecardSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true },
    cycle: { type: Number, required: true, min: 1 },
    innings: { type: Number, required: true, enum: [1, 2] },
    team: { type: String, required: true },
    playerId: { type: String, required: true },
    name: { type: String, required: true },
    legalBalls: { type: Number, default: 0 },
    overs: { type: String, default: '0.0' },
    maidens: { type: Number, default: 0 },
    runsConceded: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    economy: { type: Number, default: 0 },
    wides: { type: Number, default: 0 },
    noBalls: { type: Number, default: 0 },
  },
  {
    timestamps: { createdAt: true, updatedAt: true },
    versionKey: false,
  }
);

bowlingScorecardSchema.index({ matchId: 1, cycle: 1, innings: 1, playerId: 1 }, { unique: true });
bowlingScorecardSchema.index({ matchId: 1, cycle: 1, innings: 1, wickets: -1 });

export const BowlingScorecard =
  mongoose.models.BowlingScorecard || mongoose.model('BowlingScorecard', bowlingScorecardSchema);
