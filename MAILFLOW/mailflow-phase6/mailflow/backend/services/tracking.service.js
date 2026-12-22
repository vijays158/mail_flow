// What happens AFTER an email was sent: the recipient opens it, or unsubscribes.
// Both are triggered by public links in the email (see utils/emailLinks.js),
// and both use conditional, atomic updates so repeats are counted only once.
import { Campaign } from '../models/Campaign.js';
import { Contact } from '../models/Contact.js';
import { EmailLog } from '../models/EmailLog.js';
import { User } from '../models/User.js';

/**
 * Records the FIRST open of one email. Returns true if this call recorded it.
 * The filter `status: 'sent'` makes it atomic: a second open (or two image loads at the
 * same moment) finds the log already "opened", matches nothing and changes nothing.
 */
export async function recordOpen(logId) {
  const log = await EmailLog.findOneAndUpdate(
    { _id: logId, status: 'sent' },
    { $set: { status: 'opened', openedAt: new Date() } },
    { new: true }
  );
  if (!log) return false;
  await Campaign.updateOne({ _id: log.campaignId }, { $inc: { openedCount: 1 } });
  return true;
}

// "priya.sharma@example.com" -> "pr***@example.com", so a forwarded link doesn't reveal the full address.
function maskEmail(email) {
  const [local, domain] = email.split('@');
  return `${local.slice(0, Math.min(2, local.length))}***@${domain}`;
}

/** Information for the unsubscribe page. Returns null if the contact no longer exists. */
export async function getUnsubscribeInfo(logId) {
  const log = await EmailLog.findById(logId);
  if (!log) return null;
  const contact = await Contact.findOne({ _id: log.contactId, userId: log.userId });
  if (!contact) return null;
  const sender = await User.findById(log.userId).select('name');
  return {
    email: maskEmail(contact.email),
    senderName: sender?.name ?? 'this sender',
    isUnsubscribed: contact.isUnsubscribed,
  };
}

/**
 * Unsubscribes the contact this email was sent to.
 * Returns null if the contact no longer exists, otherwise { alreadyUnsubscribed }.
 */
export async function unsubscribeByLog(logId) {
  const log = await EmailLog.findById(logId);
  if (!log) return null;
  const now = new Date();
  // Only matches if still subscribed, so repeated clicks don't double count.
  const contact = await Contact.findOneAndUpdate(
    { _id: log.contactId, userId: log.userId, isUnsubscribed: false },
    { $set: { isUnsubscribed: true, unsubscribedAt: now } },
    { new: true }
  );
  if (!contact) {
    const exists = await Contact.exists({ _id: log.contactId, userId: log.userId });
    return exists ? { alreadyUnsubscribed: true } : null;
  }
  await EmailLog.updateOne({ _id: log._id }, { $set: { unsubscribedAt: now } });
  await Campaign.updateOne({ _id: log.campaignId }, { $inc: { unsubscribedCount: 1 } });
  return { alreadyUnsubscribed: false };
}
