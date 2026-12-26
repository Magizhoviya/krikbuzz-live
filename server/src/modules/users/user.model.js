import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 60,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['fan', 'admin'],
      default: 'fan',
    },
    moderationStatus: {
      type: String,
      enum: ['active', 'muted', 'banned'],
      default: 'active',
    },
    mutedUntil: {
      type: Date,
      default: null,
    },
    bannedAt: {
      type: Date,
      default: null,
    },
    moderationReason: {
      type: String,
      default: null,
      maxlength: 300,
    },
    warningsCount: {
      type: Number,
      default: 0,
    },
    blockedMessagesCount: {
      type: Number,
      default: 0,
    },
    lastActiveAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

userSchema.index({ moderationStatus: 1, mutedUntil: 1 });

/**
 * Evaluates effective chat restriction at check time (never relies on background timers).
 */
export function getEffectiveModeration(userDoc, now = new Date()) {
  if (!userDoc) {
    return { status: 'active', mutedUntil: null, bannedAt: null, reason: null, restricted: false };
  }
  if (userDoc.moderationStatus === 'banned') {
    return {
      status: 'banned',
      mutedUntil: null,
      bannedAt: userDoc.bannedAt || null,
      reason: userDoc.moderationReason || 'Your account is blocked from fan chat.',
      restricted: true,
    };
  }
  if (userDoc.moderationStatus === 'muted' && userDoc.mutedUntil) {
    const expiry = new Date(userDoc.mutedUntil);
    if (expiry.getTime() > now.getTime()) {
      return {
        status: 'muted',
        mutedUntil: expiry.toISOString(),
        bannedAt: null,
        reason: userDoc.moderationReason || 'You are temporarily muted from fan chat.',
        restricted: true,
      };
    }
  }
  return { status: 'active', mutedUntil: null, bannedAt: null, reason: null, restricted: false };
}

userSchema.methods.toSafeObject = function toSafeObject() {
  const effective = getEffectiveModeration(this);
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    role: this.role,
    moderation: effective,
    warningsCount: this.warningsCount || 0,
    blockedMessagesCount: this.blockedMessagesCount || 0,
    lastActiveAt: this.lastActiveAt || null,
    createdAt: this.createdAt,
  };
};

export const User = mongoose.models.User || mongoose.model('User', userSchema);
