import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ApiError } from './errorHandler.js';
import { User } from '../modules/users/user.model.js';
import { getAdminModel } from '../modules/admin/admin.model.js';

function extractToken(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

async function resolveUser(token) {
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw new ApiError(401, 'TOKEN_EXPIRED', 'Session expired. Please sign in again.');
    }
    throw new ApiError(401, 'INVALID_TOKEN', 'Invalid authentication token.');
  }

  if (payload.scope === 'admin_db' && payload.role === 'admin') {
    const Admin = getAdminModel();
    const admin = await Admin.findById(payload.sub);
    if (!admin) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Admin account no longer exists.');
    }
    admin.authScope = 'admin_db';
    return admin;
  }

  const user = await User.findById(payload.sub);
  if (!user) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Account no longer exists.');
  }
  return user;
}

export async function requireAuth(req, _res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return next(new ApiError(401, 'UNAUTHORIZED', 'Sign in required.'));
    }
    req.user = await resolveUser(token);
    return next();
  } catch (err) {
    return next(err);
  }
}

export async function optionalAuth(req, _res, next) {
  try {
    const token = extractToken(req);
    if (token) {
      req.user = await resolveUser(token);
    }
    return next();
  } catch {
    // Public endpoints gracefully degrade when an optional token is missing or stale.
    return next();
  }
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'UNAUTHORIZED', 'Sign in required.'));
    }
    if (!roles.includes(req.user.role)) {
      return next(new ApiError(403, 'FORBIDDEN', 'You do not have permission for this action.'));
    }
    return next();
  };
}
