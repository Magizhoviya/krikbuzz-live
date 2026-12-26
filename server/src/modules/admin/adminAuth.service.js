import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { ApiError } from '../../middleware/errorHandler.js';
import { getAdminModel } from './admin.model.js';

function signAdminToken(admin) {
  return jwt.sign({ sub: admin._id.toString(), role: 'admin', scope: 'admin_db' }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

export async function loginAdmin({ email, password }) {
  const Admin = getAdminModel();
  const normalizedEmail = String(email || '')
    .trim()
    .toLowerCase();
  const admin = await Admin.findOne({ email: normalizedEmail }).select('+passwordHash');
  if (!admin) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect admin email or password.');
  }

  const valid = await bcrypt.compare(password, admin.passwordHash);
  if (!valid) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect admin email or password.');
  }

  admin.lastLoginAt = new Date();
  await admin.save();

  return {
    token: signAdminToken(admin),
    user: admin.toSafeObject(),
  };
}

export async function getAdminProfile(adminId) {
  const Admin = getAdminModel();
  const admin = await Admin.findById(adminId);
  if (!admin) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Admin account no longer exists.');
  }
  return admin.toSafeObject();
}
