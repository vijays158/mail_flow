// Central place for reading environment variables.
// Every other file imports `env` from here instead of touching process.env directly,
// so missing or invalid configuration fails fast at startup with a clear message.
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const NODE_ENV = process.env.NODE_ENV || 'development';

// Variables the server cannot run without (tests supply their own values).
const REQUIRED = ['MONGODB_URI', 'JWT_SECRET'];

if (NODE_ENV !== 'test') {
  const missing = REQUIRED.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}. ` +
        'Copy backend/.env.example to backend/.env and fill them in.'
    );
  }
}

function trimSlash(url) {
  return url.replace(/\/+$/, '');
}

export const env = Object.freeze({
  NODE_ENV,
  isProduction: NODE_ENV === 'production',
  isTest: NODE_ENV === 'test',
  PORT: Number(process.env.PORT) || 5000,
  MONGODB_URI: process.env.MONGODB_URI,
  JWT_SECRET: process.env.JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  // "lax" when frontend and API share a site (development, or same domain in production).
  // "none" when they are on different sites in production (requires HTTPS).
  COOKIE_SAME_SITE: ['lax', 'strict', 'none'].includes(process.env.COOKIE_SAME_SITE)
    ? process.env.COOKIE_SAME_SITE
    : 'lax',
  // SMTP (Ethereal for testing). If SMTP_USER is empty in development, a temporary
  // Ethereal account is created automatically at startup (see services/email.service.js).
  SMTP_HOST: process.env.SMTP_HOST || 'smtp.ethereal.email',
  SMTP_PORT: Number(process.env.SMTP_PORT) || 587,
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  EMAIL_FROM: process.env.EMAIL_FROM || 'MailFlow <no-reply@mailflow.test>',
  // Sending speed: emails per batch, pause between batches, retries for temporary failures.
  EMAIL_BATCH_SIZE: Math.max(1, Number(process.env.EMAIL_BATCH_SIZE) || 10),
  EMAIL_BATCH_DELAY_MS: Math.max(0, Number(process.env.EMAIL_BATCH_DELAY_MS ?? 1000)),
  EMAIL_MAX_RETRIES: Math.max(0, Number(process.env.EMAIL_MAX_RETRIES ?? 2)),
  // Reject contacts whose email domain has no mail server (DNS MX check). "false" turns it off,
  // e.g. when working offline. Tests turn it off unless a test enables it.
  EMAIL_DOMAIN_CHECK: process.env.EMAIL_DOMAIN_CHECK !== 'false',
  // How often the scheduler checks MongoDB for due campaigns (node-cron syntax, seconds allowed).
  // Default: every 15 seconds, so a campaign goes out at most ~15s after its scheduled time.
  SCHEDULER_CRON: process.env.SCHEDULER_CRON || '*/15 * * * * *',
  // Public addresses used to build links INSIDE emails (open-tracking image, unsubscribe page).
  // They must be reachable by whoever opens the email. Locally that is your own browser,
  // so the defaults work; in production set them to the deployed URLs.
  API_PUBLIC_URL: trimSlash(process.env.API_PUBLIC_URL || `http://localhost:${Number(process.env.PORT) || 5000}`),
  APP_PUBLIC_URL: trimSlash(process.env.APP_PUBLIC_URL || (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim()),
  // Comma-separated list of frontend origins allowed to call the API with cookies.
  CLIENT_URLS: (process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean),
});
