import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { Campaign } from '../models/Campaign.js';
import { Contact } from '../models/Contact.js';
import { EmailLog } from '../models/EmailLog.js';
import { Template } from '../models/Template.js';
import { User } from '../models/User.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/db.js';
import { createLoggedInAgent } from './helpers/auth.js';
import { createFakeMailer } from './helpers/fakeMailer.js';
import { setTransporterForTesting } from '../services/email.service.js';
import { startCampaign, waitForCampaign } from '../services/campaignSender.service.js';
import { runSchedulerTick } from '../services/scheduler.service.js';

const inMinutes = (m) => new Date(Date.now() + m * 60 * 1000);

describe('Phase 7: scheduling', () => {
  let agent;
  let user;
  let mailer;
  let template;

  async function createDraft(overrides = {}) {
    const res = await agent.post('/api/campaigns').send({ name: 'Weekly', templateId: template.id, audienceType: 'all', ...overrides });
    return res.body.data.campaign;
  }

  async function schedule(id, at) {
    return agent.post(`/api/campaigns/${id}/schedule`).send({ scheduledAt: at.toISOString() });
  }

  // Runs the scheduler as if the clock were `at`, then waits for the emails to go out.
  async function tickAt(at) {
    const result = await runSchedulerTick(at);
    await Promise.all(result.started.map((id) => waitForCampaign(id)));
    return result;
  }

  beforeAll(async () => {
    await connectTestDB();
    await Promise.all([User.init(), Contact.init(), Template.init(), Campaign.init(), EmailLog.init()]);
  });
  beforeEach(async () => {
    await clearTestDB();
    mailer = createFakeMailer();
    setTransporterForTesting(mailer);
    ({ agent, user } = await createLoggedInAgent({ name: 'Club Lead' }));
    template = (await agent.post('/api/templates').send({ name: 'News', subject: 'Hi {{firstName}}', body: 'Hello {{name}}' })).body.data.template;
    await Contact.create([
      { userId: user.id, name: 'Priya Sharma', email: 'priya@example.com' },
      { userId: user.id, name: 'Rahul Verma', email: 'rahul@example.com' },
    ]);
  });
  afterAll(closeTestDB);

  describe('scheduling a campaign', () => {
    it('schedules a draft and can change the time', async () => {
      const draft = await createDraft();
      const at = inMinutes(60);
      const res = await schedule(draft.id, at);
      expect(res.status).toBe(200);
      expect(res.body.data.recipients).toBe(2);
      expect(res.body.data.campaign).toMatchObject({ status: 'scheduled', scheduledAt: at.toISOString() });

      const later = inMinutes(120);
      const again = await schedule(draft.id, later);
      expect(again.body.data.campaign.scheduledAt).toBe(later.toISOString());
      expect(mailer.sent).toHaveLength(0); // nothing sent yet
    });

    it('validates the time', async () => {
      const draft = await createDraft();
      for (const [value, message] of [
        [undefined, 'Choose a valid date and time'],
        ['tomorrow', 'Choose a valid date and time'],
        [new Date(Date.now() - 60_000).toISOString(), 'Choose a time at least 1 minute in the future'],
        [new Date(Date.now() + 10_000).toISOString(), 'Choose a time at least 1 minute in the future'],
        [inMinutes(60 * 24 * 400).toISOString(), 'Choose a time within the next year'],
      ]) {
        const res = await agent.post(`/api/campaigns/${draft.id}/schedule`).send({ scheduledAt: value });
        expect(res.status).toBe(400);
        expect(res.body.errors[0]).toMatchObject({ field: 'scheduledAt', message });
      }
    });

    it('refuses to schedule a campaign nobody would receive, or one already sent', async () => {
      await Contact.updateMany({}, { isUnsubscribed: true });
      const draft = await createDraft();
      expect((await schedule(draft.id, inMinutes(60))).status).toBe(400);

      await Contact.updateMany({}, { isUnsubscribed: false });
      await agent.post(`/api/campaigns/${draft.id}/send`);
      await waitForCampaign(draft.id);
      expect((await schedule(draft.id, inMinutes(60))).status).toBe(409);
    });

    it('a scheduled campaign cannot be edited (cancel first)', async () => {
      const draft = await createDraft();
      await schedule(draft.id, inMinutes(60));
      const res = await agent.put(`/api/campaigns/${draft.id}`).send({ name: 'Changed', templateId: template.id, audienceType: 'all' });
      expect(res.status).toBe(409);
    });

    it("cannot schedule another user's campaign", async () => {
      const draft = await createDraft();
      const other = await createLoggedInAgent();
      const res = await other.agent.post(`/api/campaigns/${draft.id}/schedule`).send({ scheduledAt: inMinutes(60).toISOString() });
      expect(res.status).toBe(404);
    });
  });

  describe('the scheduler', () => {
    it('does nothing before the time, then sends exactly once when due', async () => {
      const draft = await createDraft();
      const at = inMinutes(30);
      await schedule(draft.id, at);

      const early = await tickAt(inMinutes(29));
      expect(early.started).toEqual([]);
      expect(mailer.sent).toHaveLength(0);

      const due = await tickAt(new Date(at.getTime() + 1000));
      expect(due.started).toEqual([draft.id]);
      expect(mailer.sent.map((m) => m.toAddress).sort()).toEqual(['priya@example.com', 'rahul@example.com']);

      // Later ticks don't send it again.
      await tickAt(inMinutes(60));
      expect(mailer.sent).toHaveLength(2);
      const campaign = (await agent.get(`/api/campaigns/${draft.id}`)).body.data.campaign;
      expect(campaign).toMatchObject({ status: 'completed', sentCount: 2, scheduledAt: at.toISOString() });
      expect(new Date(campaign.startedAt).getTime()).toBeGreaterThan(0);
    });

    it('sends campaigns that became due while the server was down (state is in MongoDB, not timers)', async () => {
      // Simulates: scheduled for 10 minutes ago, server was off, server starts and ticks.
      const draft = await createDraft();
      await Campaign.updateOne({ _id: draft.id }, { status: 'scheduled', scheduledAt: inMinutes(-10) });
      const result = await tickAt(new Date());
      expect(result.started).toEqual([draft.id]);
      expect(mailer.sent).toHaveLength(2);
    });

    it('two workers racing for the same campaign: only one sends it', async () => {
      const draft = await createDraft();
      await Campaign.updateOne({ _id: draft.id }, { status: 'scheduled', scheduledAt: inMinutes(-1) });
      // Two servers' schedulers claim at the same moment.
      const results = await Promise.allSettled([
        startCampaign(draft.id, user.id, { allowedStatuses: ['scheduled'] }),
        startCampaign(draft.id, user.id, { allowedStatuses: ['scheduled'] }),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.find((r) => r.status === 'rejected').reason.statusCode).toBe(409);
      expect(await EmailLog.countDocuments({ campaignId: draft.id })).toBe(2);
    });

    it('overlapping ticks in one process share the same run', async () => {
      const draft = await createDraft();
      await Campaign.updateOne({ _id: draft.id }, { status: 'scheduled', scheduledAt: inMinutes(-1) });
      const [a, b] = await Promise.all([runSchedulerTick(), runSchedulerTick()]);
      expect(a).toBe(b);
      await waitForCampaign(draft.id);
      expect(mailer.sent).toHaveLength(2);
    });

    it('marks the campaign failed (with the reason) if its template was deleted before it was due', async () => {
      const draft = await createDraft();
      await schedule(draft.id, inMinutes(5));
      await Template.deleteOne({ _id: template.id });
      const result = await tickAt(inMinutes(6));
      expect(result.failed).toEqual([draft.id]);
      const campaign = (await agent.get(`/api/campaigns/${draft.id}`)).body.data.campaign;
      expect(campaign.status).toBe('failed');
      expect(campaign.lastError).toContain('template no longer exists');
      expect(mailer.sent).toHaveLength(0);
    });

    it('skips contacts who unsubscribed after the campaign was scheduled', async () => {
      const draft = await createDraft();
      await schedule(draft.id, inMinutes(5));
      await Contact.updateOne({ email: 'rahul@example.com' }, { isUnsubscribed: true });
      await tickAt(inMinutes(6));
      expect(mailer.sent.map((m) => m.toAddress)).toEqual(['priya@example.com']);
    });
  });

  describe('cancelling', () => {
    it('cancels a scheduled campaign so the scheduler never sends it', async () => {
      const draft = await createDraft();
      await schedule(draft.id, inMinutes(5));
      const res = await agent.post(`/api/campaigns/${draft.id}/cancel`);
      expect(res.status).toBe(200);
      expect(res.body.data.campaign.status).toBe('cancelled');

      await tickAt(inMinutes(10));
      expect(mailer.sent).toHaveLength(0);
    });

    it('a cancelled campaign can be edited (back to draft) or deleted', async () => {
      const a = await createDraft({ name: 'A' });
      await schedule(a.id, inMinutes(5));
      await agent.post(`/api/campaigns/${a.id}/cancel`);
      const edited = await agent.put(`/api/campaigns/${a.id}`).send({ name: 'A2', templateId: template.id, audienceType: 'all' });
      expect(edited.status).toBe(200);
      expect(edited.body.data.campaign).toMatchObject({ name: 'A2', status: 'draft', scheduledAt: null });

      const b = await createDraft({ name: 'B' });
      await schedule(b.id, inMinutes(5));
      await agent.post(`/api/campaigns/${b.id}/cancel`);
      expect((await agent.delete(`/api/campaigns/${b.id}`)).status).toBe(200);
    });

    it('only scheduled campaigns can be cancelled; too late once sending started', async () => {
      const draft = await createDraft();
      const notScheduled = await agent.post(`/api/campaigns/${draft.id}/cancel`);
      expect(notScheduled.status).toBe(409);
      expect(notScheduled.body.message).toContain('Only scheduled campaigns');

      await schedule(draft.id, inMinutes(5));
      await tickAt(inMinutes(6));
      const tooLate = await agent.post(`/api/campaigns/${draft.id}/cancel`);
      expect(tooLate.status).toBe(409);
      expect(tooLate.body.message).toContain('Too late to cancel');
    });

    it('cancel and scheduler racing: exactly one wins, never both', async () => {
      const draft = await createDraft();
      await Campaign.updateOne({ _id: draft.id }, { status: 'scheduled', scheduledAt: inMinutes(-1) });
      const [cancel, claim] = await Promise.allSettled([
        agent.post(`/api/campaigns/${draft.id}/cancel`),
        startCampaign(draft.id, user.id, { allowedStatuses: ['scheduled'] }),
      ]);
      await waitForCampaign(draft.id);
      const cancelled = cancel.value.status === 200;
      const claimed = claim.status === 'fulfilled';
      expect(cancelled !== claimed).toBe(true);
      const final = await Campaign.findById(draft.id);
      expect(final.status).toBe(cancelled ? 'cancelled' : 'sending');
    });
  });
});
