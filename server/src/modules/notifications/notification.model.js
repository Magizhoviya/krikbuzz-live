import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: {
      type: String,
      enum: ['warning', 'mute', 'ban', 'unban', 'prediction_result', 'system'],
      required: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 400 },
    read: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
    metadata: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

notificationSchema.index({ userId: 1, read: 1, createdAt: -1 });

notificationSchema.methods.toSafeObject = function toSafeObject() {
  return {
    id: this._id.toString(),
    userId: this.userId.toString(),
    type: this.type,
    title: this.title,
    message: this.message,
    read: Boolean(this.read),
    readAt: this.readAt || null,
    metadata: this.metadata || null,
    createdAt: this.createdAt,
  };
};

export const Notification =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
