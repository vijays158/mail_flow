// Public endpoints used from inside emails. No login: the signed token in the URL is the proof.
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { verifyLinkToken } from '../utils/emailLinks.js';
import { recordOpen, getUnsubscribeInfo, unsubscribeByLog } from '../services/tracking.service.js';

// The smallest valid transparent GIF (42 bytes).
const PIXEL = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

// GET /api/public/open/:token.gif
// Always answers with the image (even for a bad token) so the email never shows a broken image
// and the response doesn't reveal whether a token was valid.
export async function trackOpen(req, res) {
  const logId = verifyLinkToken('open', req.params.token.replace(/\.gif$/, ''));
  if (logId) {
    try {
      await recordOpen(logId);
    } catch (err) {
      console.error('[tracking] Could not record open:', err.message);
    }
  }
  res.set({
    'Content-Type': 'image/gif',
    'Content-Length': PIXEL.length,
    // Never cache: otherwise a client might not ask again (we only count the first open anyway).
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    // Helmet sets "same-origin" by default, which would stop webmail sites showing the image.
    'Cross-Origin-Resource-Policy': 'cross-origin',
  });
  res.status(200).end(PIXEL);
}

function logIdFromUnsubscribeToken(req) {
  const logId = verifyLinkToken('unsubscribe', req.params.token);
  if (!logId) throw ApiError.notFound('This unsubscribe link is invalid or has expired');
  return logId;
}

// GET /api/public/unsubscribe/:token -> details for the confirmation page
export async function unsubscribeInfo(req, res) {
  const info = await getUnsubscribeInfo(logIdFromUnsubscribeToken(req));
  if (!info) throw ApiError.notFound('This unsubscribe link is no longer valid');
  return sendSuccess(res, { data: info });
}

// POST /api/public/unsubscribe/:token
// Used by the confirmation page and by email clients' one-click unsubscribe button.
// A GET never unsubscribes, because email security scanners open links automatically.
export async function unsubscribe(req, res) {
  const result = await unsubscribeByLog(logIdFromUnsubscribeToken(req));
  if (!result) throw ApiError.notFound('This unsubscribe link is no longer valid');
  return sendSuccess(res, {
    message: result.alreadyUnsubscribed ? 'You were already unsubscribed' : 'You have been unsubscribed',
    data: result,
  });
}
