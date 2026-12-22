// Sends scheduled campaigns when their time comes.
//
// The schedule lives in MongoDB (status "scheduled" + scheduledAt), NOT in in-memory timers.
// node-cron only "wakes up" the worker every few seconds to ask the database:
// "is any scheduled campaign due?". So:
//   - a server restart loses nothing: the next tick finds the campaign in MongoDB,
//   - campaigns that became due while the server was down are sent at startup,
//   - several servers can run this at once: startCampaign() claims a campaign with an atomic
//     findOneAndUpdate({ status: 'scheduled' } -> 'sending'), so only ONE of them sends it.
import cron from 'node-cron';
import { Campaign } from '../models/Campaign.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { startCampaign, processCampaignInBackground } from './campaignSender.service.js';

const BATCH = 20; // due campaigns handled per tick
let task = null;
let ticking = null; // the running tick, so ticks never overlap

/**
 * One scheduler run: start every scheduled campaign whose time has come.
 * Returns { started, failed } (ids), which the tests use.
 */
export function runSchedulerTick(now = new Date()) {
  if (ticking) return ticking;
  ticking = tick(now).finally(() => {
    ticking = null;
  });
  return ticking;
}

async function tick(now) {
  const result = { started: [], failed: [] };
  const due = await Campaign.find({ status: 'scheduled', scheduledAt: { $lte: now } })
    .sort({ scheduledAt: 1 })
    .limit(BATCH)
    .select('_id userId name');

  for (const campaign of due) {
    try {
      const claimed = await startCampaign(campaign._id, campaign.userId, { allowedStatuses: ['scheduled'] });
      processCampaignInBackground(claimed._id);
      result.started.push(claimed._id.toString());
      console.log(`[scheduler] Started scheduled campaign "${campaign.name}"`);
    } catch (err) {
      if (err instanceof ApiError && err.statusCode === 409) continue; // cancelled or claimed by another worker
      // Can't be sent (template deleted, nobody left to email...). Record why, so it doesn't stay
      // "scheduled" forever. The status condition makes sure we don't overwrite a cancel.
      const reason = err instanceof ApiError ? err.message : 'Unexpected error while starting the campaign';
      await Campaign.updateOne(
        { _id: campaign._id, status: 'scheduled' },
        { $set: { status: 'failed', lastError: `Scheduled send failed: ${reason}`, completedAt: new Date() } }
      );
      result.failed.push(campaign._id.toString());
      console.error(`[scheduler] Could not start "${campaign.name}": ${reason}`);
    }
  }
  return result;
}

/** Starts the cron job (called once from server.js). Runs a tick immediately to catch up. */
export function startScheduler() {
  if (task) return task;
  if (!cron.validate(env.SCHEDULER_CRON)) throw new Error(`Invalid SCHEDULER_CRON: "${env.SCHEDULER_CRON}"`);
  const safeTick = () => runSchedulerTick().catch((err) => console.error('[scheduler] Tick failed:', err.message));
  task = cron.schedule(env.SCHEDULER_CRON, safeTick, { noOverlap: true });
  safeTick();
  console.log(`[scheduler] Checking for due campaigns (${env.SCHEDULER_CRON})`);
  return task;
}

export function stopScheduler() {
  task?.stop();
  task = null;
}
