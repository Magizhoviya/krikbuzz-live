import mongoose from 'mongoose';

const chatReportSchema = new mongoose.Schema(
  {
    messageId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChatMessage', required: true },
    messageOwnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reporterId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reporterName: { type: String, required: true },
    matchId: { type: String, required: true },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    status: {
      type: String,
      enum: ['open', 'dismissed', 'actioned'],
      default: 'open',
    },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    resolutionNote: { type: String, default: null, maxlength: 300 },
    resolvedAt: { type: Date, default: null },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

// One report per user per message.
chatReportSchema.index({ messageId: 1, reporterId: 1 }, { unique: true });
chatReportSchema.index({ status: 1, createdAt: -1 });
chatReportSchema.index({ messageOwnerId: 1, createdAt: -1 });

chatReportSchema.methods.toSafeObject = function toSafeObject() {
  return {
    id: this._id.toString(),
    messageId: this.messageId.toString(),
    messageOwnerId: this.messageOwnerId.toString(),
    reporterId: this.reporterId.toString(),
    reporterName: this.reporterName,
    matchId: this.matchId,
    reason: this.reason,
    status: this.status,
    resolvedBy: this.resolvedBy ? this.resolvedBy.toString() : null,
    resolutionNote: this.resolutionNote,
    resolvedAt: this.resolvedAt,
    createdAt: this.createdAt,
  };
};

export const ChatReport =
  mongoose.models.ChatReport || mongoose.model('ChatReport', chatReportSchema);
