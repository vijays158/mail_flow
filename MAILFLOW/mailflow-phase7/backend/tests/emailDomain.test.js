import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { Contact } from '../models/Contact.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/db.js';
import { createLoggedInAgent } from './helpers/auth.js';
import { checkEmailDomain, setDnsResolverForTesting } from '../services/emailDomain.service.js';

const dnsError = (code) => Object.assign(new Error(code), { code });

// A fake DNS: gmail.com has mail servers, example.com has a "null MX", oldsite.org only has
// an A record, slow.net times out, everything else does not exist.
function fakeDns() {
  const calls = [];
  return {
    calls,
    async resolveMx(domain) {
      calls.push(domain);
      if (domain === 'outlook.com') return [{ exchange: 'outlook-com.olc.protection.outlook.com', priority: 5 }];
      if (domain === 'gmail.com') return [{ exchange: 'gmail-smtp-in.l.google.com', priority: 5 }];
      if (domain === 'example.com') return [{ exchange: '', priority: 0 }];
      if (domain === 'oldsite.org') throw dnsError('ENODATA');
      if (domain === 'slow.net') throw dnsError('ETIMEOUT');
      throw dnsError('ENOTFOUND');
    },
    async resolveA(domain) {
      if (domain === 'oldsite.org') return ['93.184.216.34'];
      throw dnsError('ENOTFOUND');
    },
    async resolveAAAA() {
      throw dnsError('ENOTFOUND');
    },
  };
}

describe('Email domain (MX) check', () => {
  let dns;
  beforeAll(connectTestDB);
  beforeEach(async () => {
    await clearTestDB();
    dns = fakeDns();
    setDnsResolverForTesting(dns);
  });
  afterEach(() => setDnsResolverForTesting(null));
  afterAll(closeTestDB);

  it('accepts domains with mail servers, or an A record as fallback', async () => {
    expect(await checkEmailDomain('a@gmail.com')).toEqual({ ok: true, verified: true });
    expect(await checkEmailDomain('a@oldsite.org')).toEqual({ ok: true, verified: true });
  });

  it('rejects domains that do not exist or refuse email (null MX)', async () => {
    expect(await checkEmailDomain('a@gmial.com')).toMatchObject({ ok: false, reason: expect.stringContaining('does not exist') });
    expect(await checkEmailDomain('a@example.com')).toMatchObject({ ok: false, reason: 'example.com does not accept email' });
  });

  it('does not block when DNS cannot be reached', async () => {
    expect(await checkEmailDomain('a@slow.net')).toEqual({ ok: true, verified: false });
  });

  it('allows everything when DNS is broken (every lookup says "not found")', async () => {
    setDnsResolverForTesting({
      resolveMx: async () => { throw dnsError('ENOTFOUND'); },
      resolveA: async () => { throw dnsError('ENOTFOUND'); },
      resolveAAAA: async () => { throw dnsError('ENOTFOUND'); },
    });
    expect(await checkEmailDomain('a@gmial.com')).toEqual({ ok: true, verified: false });
  });

  it('caches answers per domain', async () => {
    await checkEmailDomain('a@gmail.com');
    await checkEmailDomain('b@GMAIL.com');
    expect(dns.calls.filter((d) => d === 'gmail.com')).toHaveLength(1);
  });

  it('rejects adding or editing a contact with an undeliverable domain', async () => {
    const { agent } = await createLoggedInAgent();
    const bad = await agent.post('/api/contacts').send({ name: 'Typo', email: 'priya@gmial.com' });
    expect(bad.status).toBe(400);
    expect(bad.body.errors).toEqual([{ field: 'email', message: expect.stringContaining('gmial.com') }]);

    const good = await agent.post('/api/contacts').send({ name: 'Priya', email: 'priya@gmail.com' });
    expect(good.status).toBe(201);

    const edit = await agent.put(`/api/contacts/${good.body.data.contact.id}`).send({ name: 'Priya', email: 'priya@example.com' });
    expect(edit.status).toBe(400);
  });

  it('reports undeliverable domains as invalid rows in a CSV import, looking each domain up once', async () => {
    const { agent, user } = await createLoggedInAgent();
    const csv = ['name,email', 'A,a@outlook.com', 'B,b@example.com', 'C,c@outlook.com', 'D,d@nosuchdomain-xyz.com'].join('\n');
    const res = await agent.post('/api/contacts/import').attach('file', Buffer.from(csv), 'contacts.csv');
    expect(res.status).toBe(200);
    const report = res.body.data.report;
    expect(report.imported).toBe(2);
    expect(report.invalid.map((r) => [r.row, r.email])).toEqual([
      [3, 'b@example.com'],
      [5, 'd@nosuchdomain-xyz.com'],
    ]);
    expect(dns.calls.filter((d) => d === 'outlook.com')).toHaveLength(1);
    expect(await Contact.countDocuments({ userId: user.id })).toBe(2);
  });
});
