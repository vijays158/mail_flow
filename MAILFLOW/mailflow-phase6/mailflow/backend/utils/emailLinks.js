// Signed links placed inside campaign emails: the open-tracking image and the unsubscribe link.
//
// Each link carries a token "<emailLogId>.<signature>". The signature is an HMAC of the log id,
// made with a key derived from JWT_SECRET, so:
//   - nobody can guess or change a token to unsubscribe someone else or fake opens,
//   - no login is needed (the recipient is not a MailFlow user),
//   - nothing secret (SMTP details, the contact's data) appears in the URL.
// The purpose ("open" / "unsubscribe") is part of the signature, so an open-tracking token
// can't be reused as an unsubscribe token.
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../config/env.js';

function key() {
  return crypto.createHmac('sha256', env.JWT_SECRET || 'test-secret').update('mailflow-email-links').digest();
}

function sign(purpose, logId) {
  return crypto.createHmac('sha256', key()).update(`${purpose}:${logId}`).digest('base64url');
}

export function createLinkToken(purpose, logId) {
  const id = logId.toString();
  return `${id}.${sign(purpose, id)}`;
}

/** Returns the email log id if the token is genuine, otherwise null. */
export function verifyLinkToken(purpose, token) {
  if (typeof token !== 'string') return null;
  const [id, signature, extra] = token.split('.');
  if (extra !== undefined || !id || !signature || !mongoose.isValidObjectId(id) || id.length !== 24) return null;
  const expected = Buffer.from(sign(purpose, id));
  const given = Buffer.from(signature);
  // timingSafeEqual: comparison time doesn't reveal how many characters were right.
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  return id;
}

export function openTrackingUrl(logId) {
  return `${env.API_PUBLIC_URL}/api/public/open/${createLinkToken('open', logId)}.gif`;
}

// The page the recipient sees (frontend), which asks them to confirm.
export function unsubscribePageUrl(logId) {
  return `${env.APP_PUBLIC_URL}/unsubscribe/${createLinkToken('unsubscribe', logId)}`;
}

// The API endpoint for one-click unsubscribe from the email client's own button
// (List-Unsubscribe / List-Unsubscribe-Post headers, RFC 8058).
export function unsubscribeApiUrl(logId) {
  return `${env.API_PUBLIC_URL}/api/public/unsubscribe/${createLinkToken('unsubscribe', logId)}`;
}

export function mailingListFooter(senderName) {
  const safe = String(senderName ?? 'this sender').replace(/[<>&"']/g, '');
  return `You are receiving this email because you are on ${safe}'s mailing list.`;
}
