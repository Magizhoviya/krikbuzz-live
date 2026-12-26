import mongoose from 'mongoose';

const chatMessageSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    userName: { type: String, required: true, trim: true },
    userRole: { type: String, enum: ['fan', 'admin'], default: 'fan' },
    matchId: { type: String, required: true },
    text: { type: String, required: true, trim: true, maxlength: 300 },
    moderationStatus: {
      type: String,
      enum: ['approved', 'rejected'],
      default: 'approved',
    },
    moderationSource: { type: String, enum: ['local', 'gemini'], default: 'gemini' },
    hidden: { type: Boolean, default: false },
    hiddenAt: { type: Date, default: null },
    hiddenBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    hiddenReason: { type: String, default: null, maxlength: 300 },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

chatMessageSchema.index({ matchId: 1, moderationStatus: 1, hidden: 1, createdAt: -1 });
chatMessageSchema.index({ matchId: 1, hidden: 1, createdAt: -1 });
chatMessageSchema.index({ userId: 1, createdAt: -1 });

chatMessageSchema.methods.toSafeObject = function toSafeObject() {
  return {
    id: this._id.toString(),
    userId: this.userId.toString(),
    userName: this.userName,
    userRole: this.userRole,
    matchId: this.matchId,
    text: this.text,
    moderationStatus: this.moderationStatus,
    hidden: Boolean(this.hidden),
    hiddenAt: this.hiddenAt || null,
    hiddenReason: this.hiddenReason || null,
    createdAt: this.createdAt,
  };
};

export const ChatMessage =
  mongoose.models.ChatMessage || mongoose.model('ChatMessage', chatMessageSchema);
