// Sends a campaign: one personalised email per recipient, in batches, with retries,
// one EmailLog per recipient, and campaign statistics kept up to date.
//
// Flow:
//   startCampaign()   - atomically claims the campaign (draft/scheduled -> sending), snapshots
//                       the template, creates a "pending" EmailLog for every eligible recipient.
//   processCampaign() - sends the pending logs batch by batch, then marks the campaign
//                       completed/failed. Safe to call again (e.g. after a server restart):
//                       it only ever picks up logs that are still pending.
import { Campaign } from '../models/Campaign.js';
import { Contact } from '../models/Contact.js';
import { EmailLog } from '../models/EmailLog.js';
import { Template } from '../models/Template.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { env } from '../config/env.js';
import { buildAudienceFilter, hasAudienceSelection } from './audience.service.js';
import { renderTemplate } from './templateRenderer.js';
import { sendEmail, isTemporaryError, describeEmailError } from './email.service.js';
import { mailingListFooter, openTrackingUrl, unsubscribePageUrl, unsubscribeApiUrl } from '../utils/emailLinks.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Campaigns being processed by THIS server process, so the same campaign is never
// processed twice in parallel (e.g. a restart-recovery run and the scheduler).
const running = new Map();

/**
 * Validates and claims a campaign for sending. Throws ApiError if it can't be sent.
 * `allowedStatuses`: ['draft'] for "send now", ['scheduled'] for the scheduler.
 */
export async function startCampaign(campaignId, userId, { allowedStatuses = ['draft', 'scheduled'] } = {}) {
  const campaign = await Campaign.findOne({ _id: campaignId, userId });
  if (!campaign) throw ApiError.notFound('Campaign not found');
  if (!allowedStatuses.includes(campaign.status)) {
    throw ApiError.conflict(`This campaign is ${campaign.status} and cannot be sent again`);
  }

  // --- Validate before changing anything ---
  const { template, recipients } = await checkSendable(campaign);

  // --- Atomic claim: the core protection against duplicate sending ---
  // The update only matches if the status is STILL draft/scheduled at this exact moment.
  // If two requests (a double click, two tabs, two servers) race, MongoDB applies the
  // update to only one of them; the other gets null and stops here.
  const claimed = await Campaign.findOneAndUpdate(
    { _id: campaign._id, userId, status: { $in: allowedStatuses } },
    {
      $set: {
        status: 'sending',
        startedAt: new Date(),
        completedAt: null,
        lastError: null,
        totalRecipients: recipients.length,
        sentCount: 0,
        failedCount: 0,
        openedCount: 0,
        unsubscribedCount: 0,
        snapshot: { templateName: template.name, subject: template.subject, body: template.body },
      },
    },
    { new: true }
  );
  if (!claimed) throw ApiError.conflict('This campaign is already being sent');

  // One pending log per recipient. The unique index (campaignId + contactId) guarantees
  // no recipient can get two logs (and therefore two emails) for the same campaign.
  await EmailLog.insertMany(
    recipients.map((c) => ({
      userId,
      campaignId: claimed._id,
      contactId: c._id,
      recipientEmail: c.email,
      recipientName: c.name,
      status: 'pending',
    })),
    { ordered: false }
  ).catch((err) => {
    if (err.code !== 11000 && !err.writeErrors) throw err; // duplicates are fine, anything else is not
  });

  return claimed;
}

/**
 * Throws ApiError if the campaign can't be sent right now (template deleted, no audience,
 * no subscribed recipients). Used by "send now", by scheduling, and by the scheduler.
 */
export async function checkSendable(campaign) {
  const userId = campaign.userId;
  const template = await Template.findOne({ _id: campaign.templateId, userId });
  if (!template) throw ApiError.badRequest('The selected template no longer exists. Choose another template.');
  if (!hasAudienceSelection(campaign)) throw ApiError.badRequest('Choose at least one recipient, tag or contact');

  const recipients = await Contact.find(buildAudienceFilter(userId, campaign)).select('name email').lean();
  if (recipients.length === 0) {
    throw ApiError.badRequest('No one would receive this campaign: no subscribed contacts match the selected audience');
  }
  return { template, recipients };
}

/** Starts processing without waiting for it (the HTTP request returns immediately). */
export function processCampaignInBackground(campaignId) {
  processCampaign(campaignId).catch((err) => console.error(`[sender] Campaign ${campaignId} crashed:`, err));
}

/** Resolves when the campaign's current processing run is finished (used by tests). */
export function waitForCampaign(campaignId) {
  return running.get(campaignId.toString()) ?? Promise.resolve();
}

export function processCampaign(campaignId) {
  const key = campaignId.toString();
  if (running.has(key)) return running.get(key);
  const run = deliver(key).finally(() => running.delete(key));
  running.set(key, run);
  return run;
}

async function deliver(campaignId) {
  const campaign = await Campaign.findById(campaignId);
  if (!campaign || campaign.status !== 'sending') return;
  const user = await User.findById(campaign.userId);

  const footer = mailingListFooter(user?.name);

  for (;;) {
    const batch = await EmailLog.find({ campaignId, status: 'pending' }).limit(env.EMAIL_BATCH_SIZE);
    if (batch.length === 0) break;

    // Re-check right before sending: someone may have unsubscribed (or been deleted)
    // after the campaign started. They must not receive it.
    const stillSubscribed = new Set(
      (
        await Contact.find({ _id: { $in: batch.map((l) => l.contactId) }, isUnsubscribed: false }).select('_id').lean()
      ).map((c) => c._id.toString())
    );

    // Emails in a batch are sent in parallel; batches are sent one after another.
    await Promise.all(
      batch.map((log) =>
        stillSubscribed.has(log.contactId.toString())
          ? deliverOne(log, campaign, user, footer)
          : markFailed(log, campaign, 'Skipped: contact unsubscribed or was deleted before delivery', 0)
      )
    );

    // Rate limiting: pause between batches so we don't flood the SMTP server.
    if (env.EMAIL_BATCH_DELAY_MS > 0) await sleep(env.EMAIL_BATCH_DELAY_MS);
  }

  await finalize(campaignId);
}

async function deliverOne(log, campaign, user, footer) {
  const contact = { name: log.recipientName, email: log.recipientEmail };
  // Every email gets its own signed unsubscribe link and open-tracking image.
  const unsubscribeUrl = unsubscribePageUrl(log._id);
  const message = renderTemplate(campaign.snapshot, contact, {
    footer,
    footerText: footer,
    unsubscribeUrl,
    trackingPixelUrl: openTrackingUrl(log._id),
  });
  // Lets email clients show their own "Unsubscribe" button (one click, no page needed).
  const headers = {
    'List-Unsubscribe': `<${unsubscribeApiUrl(log._id)}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };

  let attempt = 0;
  for (;;) {
    attempt += 1;
    try {
      const { messageId, previewUrl } = await sendEmail({
        to: { name: log.recipientName, address: log.recipientEmail },
        subject: message.subject,
        html: message.html,
        text: message.text,
        fromName: user ? `${user.name} via MailFlow` : undefined,
        replyTo: user?.email,
        headers,
      });
      await EmailLog.updateOne(
        { _id: log._id },
        { $set: { status: 'sent', attempts: attempt, sentAt: new Date(), messageId, previewUrl, errorMessage: null } }
      );
      await Campaign.updateOne({ _id: campaign._id }, { $inc: { sentCount: 1 } });
      return;
    } catch (err) {
      // Controlled retries: only for temporary errors, at most EMAIL_MAX_RETRIES times,
      // waiting longer each time (exponential backoff: 1s, 2s, 4s...).
      if (isTemporaryError(err) && attempt <= env.EMAIL_MAX_RETRIES) {
        await sleep(env.isTest ? 0 : 1000 * 2 ** (attempt - 1));
        continue;
      }
      await markFailed(log, campaign, describeEmailError(err), attempt);
      return;
    }
  }
}

async function markFailed(log, campaign, reason, attempts) {
  await EmailLog.updateOne({ _id: log._id }, { $set: { status: 'failed', attempts, errorMessage: reason } });
  await Campaign.updateOne({ _id: campaign._id }, { $inc: { failedCount: 1 } });
}

// All logs processed: completed if at least one email was accepted, failed if none were.
async function finalize(campaignId) {
  const campaign = await Campaign.findById(campaignId);
  if (!campaign || campaign.status !== 'sending') return;
  const failedAll = campaign.sentCount === 0 && campaign.failedCount > 0;
  await Campaign.updateOne(
    { _id: campaignId, status: 'sending' },
    {
      $set: {
        status: failedAll ? 'failed' : 'completed',
        completedAt: new Date(),
        lastError: failedAll ? 'No emails could be sent. See the delivery logs for the reasons.' : null,
      },
    }
  );
}

/**
 * Called once when the server starts. If the server stopped in the middle of sending,
 * those campaigns are still "sending" in MongoDB with some logs "pending": continue them.
 */
export async function resumeInterruptedCampaigns() {
  const stuck = await Campaign.find({ status: 'sending' }).select('_id name');
  for (const c of stuck) {
    console.log(`[sender] Resuming interrupted campaign "${c.name}"`);
    processCampaignInBackground(c._id);
  }
  return stuck.length;
}
