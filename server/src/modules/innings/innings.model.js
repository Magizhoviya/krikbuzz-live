import mongoose from 'mongoose';

const battingStatSchema = new mongoose.Schema(
  {
    playerId: { type: String, required: true },
    name: { type: String, required: true },
    order: { type: Number, required: true },
    runs: { type: Number, default: 0 },
    balls: { type: Number, default: 0 },
    fours: { type: Number, default: 0 },
    sixes: { type: Number, default: 0 },
    strikeRate: { type: Number, default: 0 },
    isOut: { type: Boolean, default: false },
    dismissalText: { type: String, default: 'not out' },
    bowlerId: { type: String, default: null },
    fielderName: { type: String, default: null },
    didBat: { type: Boolean, default: false },
  },
  { _id: false }
);

const bowlingStatSchema = new mongoose.Schema(
  {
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
  { _id: false }
);

const fallOfWicketSchema = new mongoose.Schema(
  {
    wicket: { type: Number, required: true },
    runs: { type: Number, required: true },
    overText: { type: String, required: true },
    batterName: { type: String, required: true },
    seq: { type: Number, required: true },
  },
  { _id: false }
);

const overSummarySchema = new mongoose.Schema(
  {
    over: { type: Number, required: true },
    runs: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    legalBalls: { type: Number, default: 0 },
    extras: { type: Number, default: 0 },
    endScore: { type: Number, default: 0 },
    bowlerId: { type: String, default: null },
    bowlerName: { type: String, default: null },
    tokens: { type: [String], default: [] },
  },
  { _id: false }
);

const inningsSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true },
    cycle: { type: Number, required: true, min: 1 },
    number: { type: Number, required: true, enum: [1, 2] },
    battingTeam: { type: String, required: true },
    bowlingTeam: { type: String, required: true },
    runs: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    legalBalls: { type: Number, default: 0 },
    target: { type: Number, default: null },
    status: { type: String, enum: ['in_progress', 'completed'], default: 'in_progress' },
    battingStats: { type: [battingStatSchema], default: [] },
    bowlingStats: { type: [bowlingStatSchema], default: [] },
    extras: {
      total: { type: Number, default: 0 },
      wides: { type: Number, default: 0 },
      noBalls: { type: Number, default: 0 },
      byes: { type: Number, default: 0 },
      legByes: { type: Number, default: 0 },
    },
    fallOfWickets: { type: [fallOfWicketSchema], default: [] },
    overSummaries: { type: [overSummarySchema], default: [] },
    nextBatterIndex: { type: Number, default: 2 },
    lastBowlerId: { type: String, default: null },
  },
  {
    timestamps: { createdAt: true, updatedAt: true },
    versionKey: false,
  }
);

inningsSchema.index({ matchId: 1, cycle: 1, number: 1 }, { unique: true });

export const Innings = mongoose.models.Innings || mongoose.model('Innings', inningsSchema);
