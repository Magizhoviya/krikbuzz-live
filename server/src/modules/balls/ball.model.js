import mongoose from 'mongoose';

const ballSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true },
    cycle: { type: Number, required: true, min: 1 },
    innings: { type: Number, required: true, enum: [1, 2] },
    seq: { type: Number, required: true, min: 1 },
    over: { type: Number, required: true, min: 1, max: 20 },
    ballInOver: { type: Number, required: true, min: 1, max: 6 },
    deliveryNumberInOver: { type: Number, required: true, min: 1 },
    batter: { type: String, required: true },
    batterId: { type: String, required: true },
    bowler: { type: String, required: true },
    bowlerId: { type: String, required: true },
    runs: { type: Number, required: true, min: 0 },
    extras: { type: Number, required: true, min: 0 },
    extrasType: {
      type: String,
      enum: ['none', 'wide', 'noball', 'bye', 'legbye'],
      default: 'none',
    },
    totalRuns: { type: Number, required: true, min: 0 },
    wicket: { type: Boolean, default: false },
    dismissalType: {
      type: String,
      enum: ['bowled', 'caught', 'lbw', 'run_out', 'stumped', null],
      default: null,
    },
    dismissedBatter: { type: String, default: null },
    legalBall: { type: Boolean, required: true },
    freeHitDelivery: { type: Boolean, default: false },
    displayToken: { type: String, required: true },
    scoreAfter: {
      runs: { type: Number, required: true },
      wickets: { type: Number, required: true },
      legalBalls: { type: Number, required: true },
      overText: { type: String, required: true },
    },
    commentary: { type: String, required: true },
    commentarySource: { type: String, enum: ['ai', 'system'], default: 'system' },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, cycle: 1, innings: 1, over: 1, seq: 1 });
ballSchema.index({ matchId: 1, cycle: 1, seq: -1 });

ballSchema.methods.toEventPayload = function toEventPayload() {
  return {
    id: this._id.toString(),
    matchId: this.matchId,
    cycle: this.cycle,
    innings: this.innings,
    seq: this.seq,
    over: this.over,
    ballInOver: this.ballInOver,
    deliveryNumberInOver: this.deliveryNumberInOver,
    batter: this.batter,
    batterId: this.batterId,
    bowler: this.bowler,
    bowlerId: this.bowlerId,
    runs: this.runs,
    extras: this.extras,
    extrasType: this.extrasType,
    totalRuns: this.totalRuns,
    wicket: this.wicket,
    dismissalType: this.dismissalType,
    dismissedBatter: this.dismissedBatter,
    legalBall: this.legalBall,
    freeHitDelivery: this.freeHitDelivery,
    displayToken: this.displayToken,
    scoreAfter: this.scoreAfter,
    commentary: this.commentary,
    commentarySource: this.commentarySource,
    createdAt: this.createdAt,
  };
};

export const Ball = mongoose.models.Ball || mongoose.model('Ball', ballSchema);
