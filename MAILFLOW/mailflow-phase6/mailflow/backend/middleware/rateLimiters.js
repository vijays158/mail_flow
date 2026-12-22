import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';

const common = {
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.isTest,
};

// General limit for the whole API: 300 requests per 15 minutes per IP.
export const apiLimiter = rateLimit({
  ...common,
  windowMs: 15 * 60 * 1000,
  limit: 300,
  message: { success: false, message: 'Too many requests, please try again later' },
});

// Stricter limit for login and register to slow down password guessing:
// 20 attempts per 15 minutes per IP.
export const authLimiter = rateLimit({
  ...common,
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: { success: false, message: 'Too many attempts. Please wait a few minutes and try again' },
});

// Public unsubscribe links: 30 requests per 15 minutes per IP is plenty for a real person.
export const publicLinkLimiter = rateLimit({
  ...common,
  windowMs: 15 * 60 * 1000,
  limit: 30,
  message: { success: false, message: 'Too many requests, please try again later' },
});
