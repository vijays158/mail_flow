import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { AUTH_COOKIE, verifyToken } from '../utils/authCookie.js';

// Protects a route: only requests with a valid auth cookie get through.
// On success, `req.user` is the logged-in user's document, and every controller
// uses `req.user._id` to scope database queries to that user's own data.
export async function requireAuth(req, res, next) {
  const token = req.cookies?.[AUTH_COOKIE];
  if (!token) throw ApiError.unauthorized('Please log in to continue');

  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    throw ApiError.unauthorized('Your session has expired. Please log in again');
  }

  // The token may be valid but the account deleted since it was issued.
  const user = await User.findById(payload.sub);
  if (!user) throw ApiError.unauthorized('Account no longer exists');

  req.user = user;
  next();
}
