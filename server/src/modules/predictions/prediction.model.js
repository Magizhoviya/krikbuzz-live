import mongoose from 'mongoose';

const predictionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    matchId: { type: String, required: true },
    cycle: { type: Number, required: true, min: 1 },
    innings: { type: Number, required: true, enum: [1, 2] },
    over: { type: Number, required: true, min: 1, max: 20 },
    bucket: { type: String, enum: ['0-5', '6-10', '11+'], required: true },
    actualRuns: { type: Number, default: null },
    actualBucket: { type: String, enum: ['0-5', '6-10', '11+', null], default: null },
    points: { type: Number, default: 0 },
    status: { type: String, enum: ['pending', 'scored', 'void'], default: 'pending' },
    scoredAt: { type: Date, default: null },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

predictionSchema.index({ userId: 1, matchId: 1, cycle: 1, innings: 1, over: 1 }, { unique: true });
predictionSchema.index({ matchId: 1, cycle: 1, innings: 1, over: 1, status: 1 });
predictionSchema.index({ matchId: 1, cycle: 1, status: 1, userId: 1 });

predictionSchema.methods.toSafeObject = function toSafeObject() {
  return {
    id: this._id.toString(),
    userId: this.userId.toString(),
    matchId: this.matchId,
    cycle: this.cycle,
    innings: this.innings,
    over: this.over,
    bucket: this.bucket,
    actualRuns: this.actualRuns,
    actualBucket: this.actualBucket,
    points: this.points,
    status: this.status,
    createdAt: this.createdAt,
    scoredAt: this.scoredAt,
  };
};

export const Prediction =
  mongoose.models.Prediction || mongoose.model('Prediction', predictionSchema);
