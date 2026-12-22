// Reusable email service around Nodemailer.
// The rest of the app only calls sendEmail(); it never touches SMTP details.
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

let transporter = null;
let usingEthereal = false;

// 1. Create the SMTP transporter (once, then reused: it keeps a connection pool).
export async function getTransporter() {
  if (transporter) return transporter;

  let auth = { user: env.SMTP_USER, pass: env.SMTP_PASS };
  if (!auth.user && !env.isProduction) {
    // No SMTP account configured: create a throwaway Ethereal account for this run.
    const account = await nodemailer.createTestAccount();
    auth = { user: account.user, pass: account.pass };
    console.log('[email] No SMTP_USER set, so a temporary Ethereal account was created.');
    console.log(`[email]   View sent emails at https://ethereal.email/login  user: ${account.user}  pass: ${account.pass}`);
    console.log('[email]   Put these in backend/.env as SMTP_USER / SMTP_PASS to keep the same inbox after restarts.');
  }

  usingEthereal = env.SMTP_HOST.includes('ethereal.email');
  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465, // 465 = TLS from the start; 587 = upgrade with STARTTLS
    auth,
    pool: true, // reuse a few connections instead of opening one per email
    maxConnections: 3,
  });
  return transporter;
}

// 2. Verify the SMTP connection and login (used at startup and by the health check).
export async function verifyEmailConnection() {
  const t = await getTransporter();
  await t.verify();
  return { host: env.SMTP_HOST, ethereal: usingEthereal };
}

// 4. Send ONE email. Returns { messageId, previewUrl } or throws the SMTP error.
export async function sendEmail({ to, subject, html, text, fromName, replyTo, headers }) {
  const t = await getTransporter();
  const fromAddress = parseAddress(env.EMAIL_FROM);
  const info = await t.sendMail({
    from: fromName ? { name: fromName, address: fromAddress } : env.EMAIL_FROM,
    to,
    replyTo,
    subject,
    html,
    text,
    headers,
  });
  // Ethereal gives each message a web URL where it can be viewed. Real SMTP servers don't.
  const previewUrl = nodemailer.getTestMessageUrl(info) || null;
  return { messageId: info.messageId ?? null, previewUrl };
}

// Extracts "no-reply@mailflow.test" from "MailFlow <no-reply@mailflow.test>".
function parseAddress(from) {
  const match = /<([^>]+)>/.exec(from);
  return (match ? match[1] : from).trim();
}

// Temporary failures are worth retrying; permanent ones are not.
//   - SMTP 4xx codes (e.g. 421 "try again later", 450 mailbox busy) are temporary.
//   - Network problems (timeouts, dropped connections) are temporary.
//   - SMTP 5xx codes (e.g. 550 "no such user") are permanent.
const TEMPORARY_NETWORK_CODES = new Set(['ETIMEDOUT', 'ECONNECTION', 'ESOCKET', 'ECONNRESET', 'ECONNREFUSED', 'EAI_AGAIN']);
export function isTemporaryError(err) {
  if (err?.responseCode) return err.responseCode >= 400 && err.responseCode < 500;
  return TEMPORARY_NETWORK_CODES.has(err?.code);
}

// Short, readable error text for the delivery log (never includes credentials).
export function describeEmailError(err) {
  const code = err?.responseCode ? `SMTP ${err.responseCode}` : err?.code;
  const message = (err?.response || err?.message || 'Unknown error').toString().slice(0, 300);
  return code ? `${code}: ${message}` : message;
}

// Tests replace the real transporter with a fake one.
export function setTransporterForTesting(fake) {
  transporter = fake;
}
