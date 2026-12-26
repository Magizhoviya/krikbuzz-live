import mongoose from 'mongoose';

const battingScorecardSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true },
    cycle: { type: Number, required: true, min: 1 },
    innings: { type: Number, required: true, enum: [1, 2] },
    team: { type: String, required: true },
    playerId: { type: String, required: true },
    name: { type: String, required: true },
    order: { type: Number, required: true },
    runs: { type: Number, default: 0 },
    balls: { type: Number, default: 0 },
    fours: { type: Number, default: 0 },
    sixes: { type: Number, default: 0 },
    strikeRate: { type: Number, default: 0 },
    isOut: { type: Boolean, default: false },
    dismissalText: { type: String, default: 'yet to bat' },
    bowlerId: { type: String, default: null },
    fielderName: { type: String, default: null },
    didBat: { type: Boolean, default: false },
  },
  {
    timestamps: { createdAt: true, updatedAt: true },
    versionKey: false,
  }
);

battingScorecardSchema.index({ matchId: 1, cycle: 1, innings: 1, playerId: 1 }, { unique: true });
battingScorecardSchema.index({ matchId: 1, cycle: 1, innings: 1, order: 1 });

export const BattingScorecard =
  mongoose.models.BattingScorecard || mongoose.model('BattingScorecard', battingScorecardSchema);
