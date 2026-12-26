import mongoose from 'mongoose';

const playerSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    role: { type: String, enum: ['batter', 'wk', 'allrounder', 'bowler'], required: true },
    battingStyle: { type: String, required: true },
    bowlingStyle: { type: String, default: null },
  },
  { _id: false }
);

const teamSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    name: { type: String, required: true },
    shortName: { type: String, required: true },
    color: { type: String, required: true },
    squad: { type: [playerSchema], default: [] },
  },
  { _id: false }
);

const activeBatterSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    runs: { type: Number, default: 0 },
    balls: { type: Number, default: 0 },
    fours: { type: Number, default: 0 },
    sixes: { type: Number, default: 0 },
  },
  { _id: false }
);

const activeBowlerSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    legalBalls: { type: Number, default: 0 },
    runsConceded: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    wides: { type: Number, default: 0 },
    noBalls: { type: Number, default: 0 },
    economy: { type: Number, default: 0 },
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, unique: true, trim: true },
    title: { type: String, required: true },
    format: { type: String, enum: ['T20'], default: 'T20' },
    venue: { type: String, required: true },
    teams: {
      home: { type: teamSchema, required: true },
      away: { type: teamSchema, required: true },
    },
    status: {
      type: String,
      enum: ['scheduled', 'live', 'innings_break', 'completed'],
      default: 'live',
    },
    toss: {
      winner: { type: String, required: true },
      decision: { type: String, enum: ['bat', 'bowl'], required: true },
      summary: { type: String, required: true },
    },
    battingTeam: { type: String, required: true },
    bowlingTeam: { type: String, required: true },
    target: { type: Number, default: null },
    result: { type: String, default: null },
    cycle: { type: Number, default: 1, min: 1 },
    currentInnings: { type: Number, default: 1, enum: [1, 2] },
    score: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    legalBalls: { type: Number, default: 0 },
    runRate: { type: Number, default: 0 },
    currentOver: { type: Number, default: 1 },
    // Tracks highest over with at least one delivery (legal or illegal) in currentInnings.
    lastStartedOver: { type: Number, default: 0 },
    currentOverBalls: { type: [String], default: [] },
    striker: { type: activeBatterSchema, default: null },
    nonStriker: { type: activeBatterSchema, default: null },
    bowler: { type: activeBowlerSchema, default: null },
    freeHit: { type: Boolean, default: false },
    // Monotonic for the life of the match across innings, cycles, and restarts.
    lastSeq: { type: Number, default: 0 },
    // Touched by both simulator and prediction transactions to guarantee write conflicts on race.
    predictionRevision: { type: Number, default: 0 },
    // Admin override to pause or resume over predictions across all clients.
    predictionsOpen: { type: Boolean, default: true },
    predictionsClosedReason: { type: String, default: null, maxlength: 200 },
    predictionsUpdatedAt: { type: Date, default: null },
    nextCycleAt: { type: Date, default: null },
  },
  {
    timestamps: { createdAt: true, updatedAt: true },
    versionKey: false,
  }
);

export const Match = mongoose.models.Match || mongoose.model('Match', matchSchema);
