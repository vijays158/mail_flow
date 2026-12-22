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
import { waitForCampaign } from '../services/campaignSender.service.js';
import { createLinkToken, verifyLinkToken } from '../utils/emailLinks.js';

// Pulls the path of a link out of a sent email, e.g. "/api/public/open/<token>.gif".
function linkFrom(html, pattern) {
  const match = pattern.exec(html);
  if (!match) throw new Error(`Link not found: ${pattern}`);
  return new URL(match[1].replaceAll('&amp;', '&'));
}
const PIXEL_PATTERN = /<img src="([^"]+\/api\/public\/open\/[^"]+)"/;
const UNSUB_PATTERN = /<a href="([^"]+\/unsubscribe\/[^"]+)"/;

describe('Phase 6: open tracking, unsubscribe links and delivery logs', () => {
  let agent;
  let user;
  let mailer;
  let template;

  async function sendCampaign(overrides = {}) {
    const draft = (
      await agent.post('/api/campaigns').send({ name: 'Newsletter', templateId: template.id, audienceType: 'all', ...overrides })
    ).body.data.campaign;
    const res = await agent.post(`/api/campaigns/${draft.id}/send`);
    expect(res.status).toBe(202);
    await waitForCampaign(draft.id);
    return draft;
  }

  const sentTo = (email) => mailer.sent.find((m) => m.toAddress === email);

  beforeAll(async () => {
    await connectTestDB();
    await Promise.all([User.init(), Contact.init(), Template.init(), Campaign.init(), EmailLog.init()]);
  });
  beforeEach(async () => {
    await clearTestDB();
    mailer = createFakeMailer();
    setTransporterForTesting(mailer);
    ({ agent, user } = await createLoggedInAgent({ name: 'Club Lead' }));
    template = (await agent.post('/api/templates').send({ name: 'News', subject: 'News for {{firstName}}', body: 'Hi {{name}}' }))
      .body.data.template;
    await Contact.create([
      { userId: user.id, name: 'Priya Sharma', email: 'priya@example.com' },
      { userId: user.id, name: 'Rahul Verma', email: 'rahul@example.com' },
    ]);
  });
  afterAll(closeTestDB);

  describe('signed link tokens', () => {
    it('accepts genuine tokens and rejects tampered or reused ones', () => {
      const id = '507f1f77bcf86cd799439011';
      const token = createLinkToken('open', id);
      expect(verifyLinkToken('open', token)).toBe(id);
      // Same id, different purpose: an open token can't unsubscribe anyone.
      expect(verifyLinkToken('unsubscribe', token)).toBeNull();
      // Changing the id breaks the signature.
      expect(verifyLinkToken('open', token.replace('507f', '607f'))).toBeNull();
      expect(verifyLinkToken('open', `${id}.forged`)).toBeNull();
      expect(verifyLinkToken('open', 'garbage')).toBeNull();
    });
  });

  describe('what each email contains', () => {
    it('includes a personal unsubscribe link, a tracking image and List-Unsubscribe headers', async () => {
      await sendCampaign();
      const priya = sentTo('priya@example.com');
      const rahul = sentTo('rahul@example.com');

      expect(priya.html).toMatch(PIXEL_PATTERN);
      expect(priya.html).toMatch(UNSUB_PATTERN);
      expect(priya.text).toContain('Unsubscribe: http');
      expect(priya.headers['List-Unsubscribe']).toMatch(/^<http.+\/api\/public\/unsubscribe\/.+>$/);
      expect(priya.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
      // Each recipient's links are different.
      expect(linkFrom(priya.html, UNSUB_PATTERN).href).not.toBe(linkFrom(rahul.html, UNSUB_PATTERN).href);
      // No SMTP details in the email.
      expect(priya.html).not.toMatch(/smtp|ethereal/i);
    });
  });

  describe('open tracking', () => {
    it('returns a transparent GIF and records only the first open', async () => {
      const draft = await sendCampaign();
      const pixel = linkFrom(sentTo('priya@example.com').html, PIXEL_PATTERN);

      const first = await request(app).get(pixel.pathname);
      expect(first.status).toBe(200);
      expect(first.headers['content-type']).toBe('image/gif');
      expect(first.headers['cache-control']).toContain('no-store');
      expect(first.headers['cross-origin-resource-policy']).toBe('cross-origin');
      expect(first.body.length).toBe(42);

      await request(app).get(pixel.pathname);
      await Promise.all([request(app).get(pixel.pathname), request(app).get(pixel.pathname)]);

      const log = await EmailLog.findOne({ recipientEmail: 'priya@example.com' });
      expect(log.status).toBe('opened');
      expect(log.openedAt).toBeInstanceOf(Date);
      expect(log.sentAt).toBeInstanceOf(Date); // still known to have been accepted by SMTP
      const campaign = (await agent.get(`/api/campaigns/${draft.id}`)).body.data.campaign;
      expect(campaign).toMatchObject({ sentCount: 2, openedCount: 1 });
    });

    it('still returns the image for invalid tokens, without changing anything', async () => {
      await sendCampaign();
      const res = await request(app).get('/api/public/open/507f1f77bcf86cd799439011.fake.gif');
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('image/gif');
      expect(await EmailLog.countDocuments({ status: 'opened' })).toBe(0);
    });

    it('cannot mark a failed email as opened', async () => {
      mailer.failWith('rahul@example.com', smtpError(550, 'No such user'));
      await sendCampaign();
      const log = await EmailLog.findOne({ recipientEmail: 'rahul@example.com' });
      await request(app).get(`/api/public/open/${createLinkToken('open', log._id)}.gif`);
      expect((await EmailLog.findById(log._id)).status).toBe('failed');
    });
  });

  describe('unsubscribe link', () => {
    it('shows masked info on GET without unsubscribing, then unsubscribes on POST', async () => {
      const draft = await sendCampaign();
      const token = linkFrom(sentTo('priya@example.com').html, UNSUB_PATTERN).pathname.split('/').pop();

      const info = await request(app).get(`/api/public/unsubscribe/${token}`);
      expect(info.status).toBe(200);
      expect(info.body.data).toEqual({ email: 'pr***@example.com', senderName: 'Club Lead', isUnsubscribed: false });
      // A GET (e.g. an email security scanner following links) must not unsubscribe.
      expect((await Contact.findOne({ email: 'priya@example.com' })).isUnsubscribed).toBe(false);

      const res = await request(app).post(`/api/public/unsubscribe/${token}`);
      expect(res.status).toBe(200);
      expect(res.body.data.alreadyUnsubscribed).toBe(false);
      const contact = await Contact.findOne({ email: 'priya@example.com' });
      expect(contact.isUnsubscribed).toBe(true);
      expect(contact.unsubscribedAt).toBeInstanceOf(Date);

      const again = await request(app).post(`/api/public/unsubscribe/${token}`);
      expect(again.body.data.alreadyUnsubscribed).toBe(true);
      const campaign = (await agent.get(`/api/campaigns/${draft.id}`)).body.data.campaign;
      expect(campaign.unsubscribedCount).toBe(1);
      expect((await EmailLog.findOne({ recipientEmail: 'priya@example.com' })).unsubscribedAt).toBeInstanceOf(Date);
    });

    it('works as a one-click unsubscribe from the email client header', async () => {
      await sendCampaign();
      const header = sentTo('rahul@example.com').headers['List-Unsubscribe'];
      const path = new URL(header.slice(1, -1)).pathname;
      const res = await request(app).post(path).type('form').send('List-Unsubscribe=One-Click');
      expect(res.status).toBe(200);
      expect((await Contact.findOne({ email: 'rahul@example.com' })).isUnsubscribed).toBe(true);
    });

    it('never emails an unsubscribed contact again', async () => {
      await sendCampaign();
      const token = linkFrom(sentTo('priya@example.com').html, UNSUB_PATTERN).pathname.split('/').pop();
      await request(app).post(`/api/public/unsubscribe/${token}`);

      mailer.sent.length = 0;
      await sendCampaign({ name: 'Second issue' });
      expect(mailer.sent.map((m) => m.toAddress)).toEqual(['rahul@example.com']);
    });

    it('rejects forged or tampered tokens', async () => {
      await sendCampaign();
      const log = await EmailLog.findOne({ recipientEmail: 'priya@example.com' });
      const openToken = createLinkToken('open', log._id);
      for (const token of [openToken, `${log._id}.abc`, 'not-a-token']) {
        const res = await request(app).post(`/api/public/unsubscribe/${token}`);
        expect(res.status).toBe(404);
      }
      expect((await Contact.findOne({ email: 'priya@example.com' })).isUnsubscribed).toBe(false);
    });

    it('returns 404 if the contact was deleted', async () => {
      await sendCampaign();
      const log = await EmailLog.findOne({ recipientEmail: 'priya@example.com' });
      await Contact.deleteOne({ _id: log.contactId });
      const res = await request(app).get(`/api/public/unsubscribe/${createLinkToken('unsubscribe', log._id)}`);
      expect(res.status).toBe(404);
    });
  });

  describe('SMTP failures are recorded honestly', () => {
    it('authentication failure: every email fails with the reason, nothing counted as sent', async () => {
      const authError = Object.assign(new Error('Invalid login: 535 Authentication failed'), { code: 'EAUTH', responseCode: 535 });
      mailer.failWith('priya@example.com', authError);
      mailer.failWith('rahul@example.com', authError);
      const draft = await sendCampaign();

      const campaign = (await agent.get(`/api/campaigns/${draft.id}`)).body.data.campaign;
      expect(campaign).toMatchObject({ status: 'failed', sentCount: 0, failedCount: 2, openedCount: 0 });
      const logs = (await agent.get(`/api/email-logs?campaignId=${draft.id}`)).body.data.logs;
      expect(logs.every((l) => l.status === 'failed' && l.errorMessage.includes('535'))).toBe(true);
      expect(logs.every((l) => l.attempts === 1)).toBe(true); // 5xx is permanent: no retries
      // The error text never contains the SMTP password.
      expect(JSON.stringify(logs)).not.toContain(process.env.SMTP_PASS || 'unused-password-value');
    });

    it('connection refused: retried, then logged as failed', async () => {
      const refused = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:587'), { code: 'ECONNREFUSED' });
      mailer.failWith('priya@example.com', refused);
      await sendCampaign();
      const log = await EmailLog.findOne({ recipientEmail: 'priya@example.com' });
      expect(log.status).toBe('failed');
      expect(log.attempts).toBe(3); // first try + EMAIL_MAX_RETRIES (2)
      expect(log.errorMessage).toContain('ECONNREFUSED');
    });
  });

  describe('delivery logs across campaigns', () => {
    it('lists logs from every campaign, searches by name, and summarises by status', async () => {
      mailer.failWith('rahul@example.com', smtpError(550, 'Mailbox unavailable'));
      await sendCampaign({ name: 'First' });
      mailer.failWith('rahul@example.com', smtpError(550, 'Mailbox unavailable'));
      await sendCampaign({ name: 'Second' });
      const first = await Campaign.findOne({ name: 'First' });
      const priyaLog = await EmailLog.findOne({ campaignId: first._id, recipientEmail: 'priya@example.com' });
      await request(app).get(`/api/public/open/${createLinkToken('open', priyaLog._id)}.gif`);

      const all = await agent.get('/api/email-logs');
      expect(all.body.meta.total).toBe(4);
      expect(new Set(all.body.data.logs.map((l) => l.campaignName))).toEqual(new Set(['First', 'Second']));

      const byName = await agent.get('/api/email-logs?search=verma');
      expect(byName.body.meta.total).toBe(2);

      const summary = await agent.get('/api/email-logs/summary');
      expect(summary.body.data).toEqual({ counts: { pending: 0, sent: 1, failed: 2, opened: 1 }, total: 4 });

      const second = await Campaign.findOne({ name: 'Second' });
      const summaryForCampaign = await agent.get(`/api/email-logs/summary?campaignId=${second.id}`);
      expect(summaryForCampaign.body.data).toEqual({ counts: { pending: 0, sent: 1, failed: 1, opened: 0 }, total: 2 });

      const summaryForSearch = await agent.get('/api/email-logs/summary?search=priya');
      expect(summaryForSearch.body.data.counts).toMatchObject({ sent: 1, opened: 1, failed: 0 });
    });

    it("never shows another user's logs", async () => {
      await sendCampaign();
      const other = await createLoggedInAgent();
      const list = await other.agent.get('/api/email-logs');
      expect(list.body.meta.total).toBe(0);
      const summary = await other.agent.get('/api/email-logs/summary');
      expect(summary.body.data.total).toBe(0);
      const log = await EmailLog.findOne();
      expect((await other.agent.get(`/api/email-logs/${log._id}`)).status).toBe(404);
    });

    it('requires login', async () => {
      expect((await request(app).get('/api/email-logs')).status).toBe(401);
      expect((await request(app).get('/api/email-logs/summary')).status).toBe(401);
    });
  });
});
