import mongoose from 'mongoose';

const simulatorLeaseSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, unique: true },
    ownerId: { type: String, required: true },
    fencingToken: { type: Number, required: true, default: 1 },
    expiresAt: { type: Date, required: true },
  },
  {
    timestamps: { createdAt: false, updatedAt: true },
    versionKey: false,
  }
);

simulatorLeaseSchema.index({ expiresAt: 1 });

export const SimulatorLease =
  mongoose.models.SimulatorLease || mongoose.model('SimulatorLease', simulatorLeaseSchema);
