import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { Campaign } from '../models/Campaign.js';
import { Contact } from '../models/Contact.js';
import { EmailLog } from '../models/EmailLog.js';
import { Template } from '../models/Template.js';
import { User } from '../models/User.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/db.js';
import { createLoggedInAgent } from './helpers/auth.js';
import { createFakeMailer, smtpError } from './helpers/fakeMailer.js';
import { setTransporterForTesting } from '../services/email.service.js';
import { waitForCampaign, processCampaign, resumeInterruptedCampaigns } from '../services/campaignSender.service.js';

describe('Phase 5: campaigns and sending', () => {
  let agent;
  let user;
  let mailer;
  let template;
  let contacts;

  async function addContact(name, email, tags = [], isUnsubscribed = false) {
    return Contact.create({ userId: user.id, name, email, tags, isUnsubscribed });
  }

  async function createDraft(overrides = {}) {
    const res = await agent
      .post('/api/campaigns')
      .send({ name: 'Tech Fest', templateId: template.id, audienceType: 'all', ...overrides });
    if (res.status !== 201) throw new Error(JSON.stringify(res.body));
    return res.body.data.campaign;
  }

  async function sendAndWait(campaignId) {
    const res = await agent.post(`/api/campaigns/${campaignId}/send`);
    await waitForCampaign(campaignId);
    return res;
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
    template = (
      await agent.post('/api/templates').send({ name: 'Invite', subject: 'Hi {{firstName}}', body: 'Hello {{name}}, see you!' })
    ).body.data.template;
    contacts = {
      priya: await addContact('Priya Sharma', 'priya@example.com', ['volunteers']),
      rahul: await addContact('Rahul Verma', 'rahul@example.com', ['students', 'volunteers']),
      anita: await addContact('Anita Rao', 'anita@example.com', ['students']),
      gone: await addContact('Unsub Person', 'unsub@example.com', ['students'], true),
    };
  });
  afterAll(closeTestDB);

  describe('create and edit', () => {
    it('creates a draft campaign', async () => {
      const campaign = await createDraft({ audienceType: 'tags', tags: ['Students'] });
      expect(campaign).toMatchObject({ name: 'Tech Fest', status: 'draft', templateName: 'Invite', tags: ['students'], contactIds: [] });
    });

    it('validates name, template and audience', async () => {
      const res = await agent.post('/api/campaigns').send({ name: '', templateId: 'nope', audienceType: 'tags', tags: [] });
      expect(res.status).toBe(400);
      expect(res.body.errors.map((e) => e.field).sort()).toEqual(['name', 'tags', 'templateId']);

      const noContacts = await agent.post('/api/campaigns').send({ name: 'x', templateId: template.id, audienceType: 'contacts', contactIds: [] });
      expect(noContacts.body.errors[0]).toMatchObject({ field: 'contactIds', message: 'Select at least one contact' });
    });

    it("rejects another user's template or contacts", async () => {
      const { agent: other } = await createLoggedInAgent();
      const theirTemplate = (await other.post('/api/templates').send({ name: 'T', subject: 's', body: 'b' })).body.data.template;
      const res1 = await agent.post('/api/campaigns').send({ name: 'x', templateId: theirTemplate.id, audienceType: 'all' });
      expect(res1.status).toBe(400);

      const theirContact = (await other.post('/api/contacts').send({ name: 'Z', email: 'z@example.com' })).body.data.contact;
      const res2 = await agent
        .post('/api/campaigns')
        .send({ name: 'x', templateId: template.id, audienceType: 'contacts', contactIds: [contacts.priya.id, theirContact.id] });
      expect(res2.status).toBe(400);
      expect(res2.body.errors[0].field).toBe('contactIds');
    });

    it('previews the audience and counts excluded unsubscribed contacts', async () => {
      const res = await agent.post('/api/campaigns/audience/preview').send({ audienceType: 'tags', tags: ['students'] });
      expect(res.body.data).toMatchObject({ eligible: 2, excludedUnsubscribed: 1 });
      expect(res.body.data.sample.map((c) => c.name)).toEqual(['Anita Rao', 'Rahul Verma']);
    });

    it('edits drafts only, and deletes drafts', async () => {
      const draft = await createDraft();
      const edited = await agent
        .put(`/api/campaigns/${draft.id}`)
        .send({ name: 'Renamed', templateId: template.id, audienceType: 'contacts', contactIds: [contacts.priya.id] });
      expect(edited.body.data.campaign).toMatchObject({ name: 'Renamed', audienceType: 'contacts', contactIds: [contacts.priya.id] });

      await sendAndWait(draft.id);
      const afterSend = await agent.put(`/api/campaigns/${draft.id}`).send({ name: 'x', templateId: template.id, audienceType: 'all' });
      expect(afterSend.status).toBe(409);
      expect((await agent.delete(`/api/campaigns/${draft.id}`)).status).toBe(409);

      const another = await createDraft({ name: 'Delete me' });
      expect((await agent.delete(`/api/campaigns/${another.id}`)).status).toBe(200);
      expect(await Campaign.findById(another.id)).toBeNull();
    });

    it('lists campaigns with status filter and pagination', async () => {
      await createDraft({ name: 'A' });
      const b = await createDraft({ name: 'B' });
      await sendAndWait(b.id);
      const all = await agent.get('/api/campaigns?limit=1');
      expect(all.body.meta).toMatchObject({ total: 2, totalPages: 2 });
      const drafts = await agent.get('/api/campaigns?status=draft');
      expect(drafts.body.data.campaigns.map((c) => c.name)).toEqual(['A']);
    });
  });

  describe('sending', () => {
    it('sends one personalised email per subscribed recipient and logs each one', async () => {
      const draft = await createDraft();
      const res = await sendAndWait(draft.id);
      expect(res.status).toBe(202);
      expect(res.body.data.campaign).toMatchObject({ status: 'sending', totalRecipients: 3 });

      // Unsubscribed contact excluded; each email personalised.
      expect(mailer.sent.map((m) => m.toAddress).sort()).toEqual(['anita@example.com', 'priya@example.com', 'rahul@example.com']);
      const toPriya = mailer.sent.find((m) => m.toAddress === 'priya@example.com');
      expect(toPriya.subject).toBe('Hi Priya');
      expect(toPriya.html).toContain('Hello Priya Sharma, see you!');
      expect(toPriya.text.startsWith('Hello Priya Sharma, see you!')).toBe(true);
      expect(toPriya.replyTo).toBe((await User.findById(user.id)).email);
      expect(toPriya.from).toMatchObject({ name: 'Club Lead via MailFlow' });

      const campaign = await Campaign.findById(draft.id);
      expect(campaign).toMatchObject({ status: 'completed', totalRecipients: 3, sentCount: 3, failedCount: 0 });
      expect(campaign.snapshot).toMatchObject({ templateName: 'Invite', subject: 'Hi {{firstName}}' });
      expect(campaign.completedAt).toBeInstanceOf(Date);

      const logs = await EmailLog.find({ campaignId: draft.id });
      expect(logs).toHaveLength(3);
      for (const log of logs) {
        expect(log).toMatchObject({ status: 'sent', attempts: 1 });
        expect(log.sentAt).toBeInstanceOf(Date);
        expect(log.messageId).toBeTruthy();
        expect(log.userId.toString()).toBe(user.id);
      }
      expect(await EmailLog.countDocuments({ recipientEmail: 'unsub@example.com' })).toBe(0);
    });

    it('sends only to the selected tags or contacts', async () => {
      const byTag = await createDraft({ audienceType: 'tags', tags: ['volunteers'] });
      await sendAndWait(byTag.id);
      expect(mailer.sent.map((m) => m.toAddress).sort()).toEqual(['priya@example.com', 'rahul@example.com']);

      mailer.sent.length = 0;
      const byContact = await createDraft({ audienceType: 'contacts', contactIds: [contacts.anita.id, contacts.gone.id] });
      await sendAndWait(byContact.id);
      expect(mailer.sent.map((m) => m.toAddress)).toEqual(['anita@example.com']); // unsubscribed one skipped
    });

    it('refuses to send when no subscribed contact matches', async () => {
      const draft = await createDraft({ audienceType: 'contacts', contactIds: [contacts.gone.id] });
      const res = await agent.post(`/api/campaigns/${draft.id}/send`);
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/No one would receive/);
      expect((await Campaign.findById(draft.id)).status).toBe('draft');
    });

    it('refuses to send if the template was deleted', async () => {
      const draft = await createDraft();
      await agent.delete(`/api/templates/${template.id}`);
      const res = await agent.post(`/api/campaigns/${draft.id}/send`);
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/template no longer exists/);
    });

    it('prevents duplicate execution: two simultaneous sends -> one 202, one 409, each person emailed once', async () => {
      const draft = await createDraft();
      const [a, b] = await Promise.all([agent.post(`/api/campaigns/${draft.id}/send`), agent.post(`/api/campaigns/${draft.id}/send`)]);
      await waitForCampaign(draft.id);

      expect([a.status, b.status].sort()).toEqual([202, 409]);
      expect(mailer.sent).toHaveLength(3);
      expect(await EmailLog.countDocuments({ campaignId: draft.id })).toBe(3);

      const again = await agent.post(`/api/campaigns/${draft.id}/send`);
      expect(again.status).toBe(409);
      expect(mailer.sent).toHaveLength(3);
    });

    it('running the processor twice does not send twice', async () => {
      const draft = await createDraft();
      await agent.post(`/api/campaigns/${draft.id}/send`);
      await Promise.all([processCampaign(draft.id), processCampaign(draft.id)]);
      await waitForCampaign(draft.id);
      expect(mailer.sent).toHaveLength(3);
    });

    it("cannot send another user's campaign", async () => {
      const draft = await createDraft();
      const { agent: intruder } = await createLoggedInAgent();
      expect((await intruder.post(`/api/campaigns/${draft.id}/send`)).status).toBe(404);
      expect((await intruder.get(`/api/campaigns/${draft.id}`)).status).toBe(404);
      expect((await intruder.get('/api/email-logs')).body.meta.total).toBe(0);
      expect(mailer.sent).toHaveLength(0);
    });
  });

  describe('failures and retries', () => {
    it('logs a permanent SMTP failure with its reason and keeps sending to others', async () => {
      mailer.failWith('rahul@example.com', smtpError(550, 'Mailbox unavailable'));
      const draft = await createDraft();
      await sendAndWait(draft.id);

      const failed = await EmailLog.findOne({ campaignId: draft.id, recipientEmail: 'rahul@example.com' });
      expect(failed).toMatchObject({ status: 'failed', attempts: 1, errorMessage: 'SMTP 550: 550 Mailbox unavailable' });
      expect(mailer.attempts.get('rahul@example.com')).toBe(1); // 5xx = permanent: no retry

      const campaign = await Campaign.findById(draft.id);
      expect(campaign).toMatchObject({ status: 'completed', sentCount: 2, failedCount: 1 });
    });

    it('retries temporary failures and succeeds', async () => {
      mailer.failWith('priya@example.com', smtpError(421, 'Try again later'), { times: 2 });
      const draft = await createDraft();
      await sendAndWait(draft.id);

      const log = await EmailLog.findOne({ campaignId: draft.id, recipientEmail: 'priya@example.com' });
      expect(log).toMatchObject({ status: 'sent', attempts: 3 });
      expect(mailer.attempts.get('priya@example.com')).toBe(3);
    });

    it('gives up after the maximum retries', async () => {
      const timeout = Object.assign(new Error('Connection timeout'), { code: 'ETIMEDOUT' });
      mailer.failWith('anita@example.com', timeout);
      const draft = await createDraft();
      await sendAndWait(draft.id);

      const log = await EmailLog.findOne({ campaignId: draft.id, recipientEmail: 'anita@example.com' });
      expect(log).toMatchObject({ status: 'failed', attempts: 3, errorMessage: 'ETIMEDOUT: Connection timeout' });
    });

    it('marks the campaign failed when every email fails', async () => {
      for (const email of ['priya@example.com', 'rahul@example.com', 'anita@example.com']) {
        mailer.failWith(email, smtpError(535, 'Authentication failed'));
      }
      const draft = await createDraft();
      await sendAndWait(draft.id);
      const campaign = await Campaign.findById(draft.id);
      expect(campaign).toMatchObject({ status: 'failed', sentCount: 0, failedCount: 3 });
      expect(campaign.lastError).toMatch(/No emails could be sent/);
    });

    it('skips contacts who unsubscribe after sending started', async () => {
      const draft = await createDraft();
      // Claim the campaign without processing it yet, then unsubscribe Rahul.
      const { startCampaign } = await import('../services/campaignSender.service.js');
      await startCampaign(draft.id, user.id, { allowedStatuses: ['draft'] });
      await Contact.updateOne({ _id: contacts.rahul.id }, { isUnsubscribed: true });
      await processCampaign(draft.id);

      expect(mailer.sent.map((m) => m.toAddress)).not.toContain('rahul@example.com');
      const log = await EmailLog.findOne({ campaignId: draft.id, recipientEmail: 'rahul@example.com' });
      expect(log).toMatchObject({ status: 'failed', errorMessage: expect.stringMatching(/unsubscribed/) });
    });

    it('resumes an interrupted campaign after a restart without re-sending', async () => {
      const draft = await createDraft();
      const { startCampaign } = await import('../services/campaignSender.service.js');
      await startCampaign(draft.id, user.id, { allowedStatuses: ['draft'] });
      // Simulate a crash after one email was sent: one log sent, two still pending.
      const first = await EmailLog.findOne({ campaignId: draft.id, recipientEmail: 'priya@example.com' });
      await EmailLog.updateOne({ _id: first._id }, { status: 'sent', sentAt: new Date(), attempts: 1 });
      await Campaign.updateOne({ _id: draft.id }, { $inc: { sentCount: 1 } });

      expect(await resumeInterruptedCampaigns()).toBe(1);
      await waitForCampaign(draft.id);

      expect(mailer.sent.map((m) => m.toAddress).sort()).toEqual(['anita@example.com', 'rahul@example.com']);
      expect(await Campaign.findById(draft.id)).toMatchObject({ status: 'completed', sentCount: 3 });
    });
  });

  describe('email logs API', () => {
    it('lists logs with filters and returns one log', async () => {
      mailer.failWith('rahul@example.com', smtpError(550, 'Mailbox unavailable'));
      const draft = await createDraft();
      await sendAndWait(draft.id);

      const all = await agent.get(`/api/email-logs?campaignId=${draft.id}`);
      expect(all.body.meta.total).toBe(3);
      expect(all.body.data.logs[0]).toMatchObject({ campaignName: 'Tech Fest' });

      const failed = await agent.get('/api/email-logs?status=failed');
      expect(failed.body.data.logs.map((l) => l.recipientEmail)).toEqual(['rahul@example.com']);

      const search = await agent.get('/api/email-logs?search=PRIYA');
      expect(search.body.meta.total).toBe(1);

      const one = await agent.get(`/api/email-logs/${failed.body.data.logs[0].id}`);
      expect(one.body.data.log).toMatchObject({ status: 'failed', errorMessage: expect.stringContaining('550') });
    });
  });
});
