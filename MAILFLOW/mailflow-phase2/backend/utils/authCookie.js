import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export const AUTH_COOKIE = 'mailflow_token';

// Cookie settings:
// - httpOnly: JavaScript in the browser cannot read the cookie, so an XSS bug cannot steal the token.
// - secure: only sent over HTTPS (required in production, and whenever sameSite is "none").
// - sameSite: "lax" blocks the cookie on cross-site POSTs (CSRF protection). Use "none" only when
//   the frontend and API are deployed on different sites.
function baseCookieOptions() {
  const sameSite = env.COOKIE_SAME_SITE;
  return {
    httpOnly: true,
    secure: env.isProduction || sameSite === 'none',
    sameSite,
    path: '/',
  };
}

export function signToken(userId) {
  return jwt.sign({ sub: userId.toString() }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN });
}

export function verifyToken(token) {
  return jwt.verify(token, env.JWT_SECRET); // throws if invalid, tampered or expired
}

// Signs a JWT for the user and stores it in the cookie. The cookie expires when the token does.
export function setAuthCookie(res, userId) {
  const token = signToken(userId);
  const { exp } = jwt.decode(token);
  res.cookie(AUTH_COOKIE, token, { ...baseCookieOptions(), maxAge: exp * 1000 - Date.now() });
  return token;
}

export function clearAuthCookie(res) {
  res.clearCookie(AUTH_COOKIE, baseCookieOptions());
}
