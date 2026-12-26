import mongoose from 'mongoose';

/**
 * Append-only audit record for every manual moderation action.
 * Never delete or mutate prior entries; historical actions remain intact.
 */
const moderationActionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    action: {
      type: String,
      enum: ['warn', 'mute', 'ban', 'unban', 'hide_message', 'dismiss_report', 'action_report'],
      required: true,
    },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    duration: { type: String, default: null },
    expiresAt: { type: Date, default: null },
    adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    adminName: { type: String, required: true },
    messageId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChatMessage', default: null },
    reportId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChatReport', default: null },
    status: {
      type: String,
      enum: ['applied', 'lifted', 'expired', 'resolved'],
      default: 'applied',
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

moderationActionSchema.index({ userId: 1, createdAt: -1 });
moderationActionSchema.index({ createdAt: -1 });
moderationActionSchema.index({ action: 1, createdAt: -1 });

moderationActionSchema.methods.toSafeObject = function toSafeObject() {
  return {
    id: this._id.toString(),
    userId: this.userId.toString(),
    action: this.action,
    reason: this.reason,
    duration: this.duration,
    expiresAt: this.expiresAt,
    adminId: this.adminId.toString(),
    adminName: this.adminName,
    messageId: this.messageId ? this.messageId.toString() : null,
    reportId: this.reportId ? this.reportId.toString() : null,
    status: this.status,
    createdAt: this.createdAt,
  };
};

export const ModerationAction =
  mongoose.models.ModerationAction || mongoose.model('ModerationAction', moderationActionSchema);
