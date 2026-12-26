import { login, signup, getUserProfile } from './auth.service.js';
import { getAdminProfile } from '../admin/adminAuth.service.js';

export async function signupController(req, res, next) {
  try {
    const result = await signup(req.body);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function loginController(req, res, next) {
  try {
    const result = await login(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function meController(req, res, next) {
  try {
    const user =
      req.user.authScope === 'admin_db'
        ? await getAdminProfile(req.user._id)
        : await getUserProfile(req.user._id);
    return res.status(200).json({ user });
  } catch (err) {
    return next(err);
  }
}
