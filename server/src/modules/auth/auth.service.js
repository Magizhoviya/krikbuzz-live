import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { ApiError } from '../../middleware/errorHandler.js';
import { User } from '../users/user.model.js';

const BCRYPT_ROUNDS = 10;

function signToken(user) {
  return jwt.sign({ sub: user._id.toString(), role: user.role }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

export async function signup({ name, email, password }) {
  const existing = await User.findOne({ email }).lean();
  if (existing) {
    throw new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  // Public signup always assigns 'fan' regardless of any extra fields sent.
  const user = await User.create({
    name,
    email,
    passwordHash,
    role: 'fan',
  });

  return {
    token: signToken(user),
    user: user.toSafeObject(),
  };
}

export async function login({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');
  }

  return {
    token: signToken(user),
    user: user.toSafeObject(),
  };
}

export async function getUserProfile(userId) {
  const user = await User.findById(userId);
  if (!user) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Account no longer exists.');
  }
  return user.toSafeObject();
}
