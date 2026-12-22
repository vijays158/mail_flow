import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { setAuthCookie, clearAuthCookie } from '../utils/authCookie.js';

// POST /api/auth/register  { name, email, password }
export async function register(req, res) {
  const { name, email, password } = req.body;

  // Friendly check first; the unique index is the real guarantee if two requests race.
  if (await User.exists({ email })) {
    throw ApiError.conflict('An account with this email already exists');
  }

  const user = await User.create({ name, email, password }); // password hashed in pre('save')
  setAuthCookie(res, user._id);

  return sendSuccess(res, { statusCode: 201, message: 'Account created', data: { user: user.toPublicJSON() } });
}

// POST /api/auth/login  { email, password }
export async function login(req, res) {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select('+password');
  // Same message whether the email or the password is wrong, so attackers
  // cannot use the login form to discover which emails have accounts.
  if (!user || !(await user.comparePassword(password))) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  setAuthCookie(res, user._id);
  return sendSuccess(res, { message: 'Logged in', data: { user: user.toPublicJSON() } });
}

// POST /api/auth/logout
export function logout(req, res) {
  clearAuthCookie(res);
  return sendSuccess(res, { message: 'Logged out' });
}

// GET /api/auth/me  (protected)
// The frontend calls this on page load to restore the session from the cookie.
export function me(req, res) {
  return sendSuccess(res, { data: { user: req.user.toPublicJSON() } });
}
