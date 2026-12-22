import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { Contact } from '../models/Contact.js';
import { User } from '../models/User.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/db.js';
import { createLoggedInAgent } from './helpers/auth.js';

const csv = (text) => Buffer.from(text, 'utf8');

describe('Phase 3: contacts', () => {
  let agent;
  let user;

  beforeAll(async () => {
    await connectTestDB();
    await Promise.all([User.init(), Contact.init()]); // build unique indexes
  });
  beforeEach(async () => {
    await clearTestDB();
    ({ agent, user } = await createLoggedInAgent());
  });
  afterAll(closeTestDB);

  describe('create', () => {
    it('adds a valid contact with normalized email and tags', async () => {
      const res = await agent
        .post('/api/contacts')
        .send({ name: '  Priya Sharma ', email: 'Priya@Example.COM', tags: 'Volunteers, newsletter, volunteers' });

      expect(res.status).toBe(201);
      expect(res.body.data.contact).toMatchObject({
        name: 'Priya Sharma',
        email: 'priya@example.com',
        tags: ['volunteers', 'newsletter'],
        isUnsubscribed: false,
      });

      const saved = await Contact.findOne({ email: 'priya@example.com' });
      expect(saved.userId.toString()).toBe(user.id);
    });

    it('rejects an invalid email and a missing name', async () => {
      const res = await agent.post('/api/contacts').send({ name: '', email: 'priya@' });
      expect(res.status).toBe(400);
      const fields = Object.fromEntries(res.body.errors.map((e) => [e.field, e.message]));
      expect(fields).toEqual({ name: 'Name is required', email: 'Enter a valid email address' });
    });

    it('rejects too many or too long tags', async () => {
      const many = Array.from({ length: 21 }, (_, i) => `t${i}`);
      const res1 = await agent.post('/api/contacts').send({ name: 'A', email: 'a@example.com', tags: many });
      expect(res1.status).toBe(400);
      const res2 = await agent.post('/api/contacts').send({ name: 'A', email: 'a@example.com', tags: ['x'.repeat(31)] });
      expect(res2.status).toBe(400);
    });

    it('prevents duplicate emails for the same user (case-insensitive)', async () => {
      await agent.post('/api/contacts').send({ name: 'A', email: 'dup@example.com' });
      const res = await agent.post('/api/contacts').send({ name: 'B', email: 'DUP@example.com' });
      expect(res.status).toBe(409);
      expect(await Contact.countDocuments()).toBe(1);
    });

    it('allows the same email for two different users', async () => {
      const { agent: other } = await createLoggedInAgent();
      expect((await agent.post('/api/contacts').send({ name: 'A', email: 'shared@example.com' })).status).toBe(201);
      expect((await other.post('/api/contacts').send({ name: 'A', email: 'shared@example.com' })).status).toBe(201);
    });

    it('the compound unique index blocks duplicates at database level', async () => {
      await Contact.create({ userId: user.id, name: 'A', email: 'x@example.com' });
      await expect(Contact.create({ userId: user.id, name: 'B', email: 'x@example.com' })).rejects.toMatchObject({ code: 11000 });
    });
  });

  describe('list, search, filter, paginate', () => {
    beforeEach(async () => {
      const contacts = [
        { name: 'Priya Sharma', email: 'priya@example.com', tags: ['volunteers'] },
        { name: 'Rahul Verma', email: 'rahul@college.edu', tags: ['students', 'volunteers'] },
        { name: 'Anita Rao', email: 'anita@example.com', tags: ['students'], isUnsubscribed: true },
      ];
      for (const c of contacts) await Contact.create({ ...c, userId: user.id });
    });

    it('returns contacts with pagination meta', async () => {
      const res = await agent.get('/api/contacts?page=1&limit=2');
      expect(res.status).toBe(200);
      expect(res.body.data.contacts).toHaveLength(2);
      expect(res.body.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });

      const page2 = await agent.get('/api/contacts?page=2&limit=2');
      expect(page2.body.data.contacts).toHaveLength(1);
    });

    it('searches name and email, case-insensitively', async () => {
      const byName = await agent.get('/api/contacts?search=RAHUL');
      expect(byName.body.data.contacts.map((c) => c.email)).toEqual(['rahul@college.edu']);
      const byEmail = await agent.get('/api/contacts?search=college.edu');
      expect(byEmail.body.meta.total).toBe(1);
    });

    it('treats regex characters in search as plain text', async () => {
      const res = await agent.get('/api/contacts?search=' + encodeURIComponent('.*('));
      expect(res.status).toBe(200);
      expect(res.body.meta.total).toBe(0);
    });

    it('filters by tag and subscription status', async () => {
      const tag = await agent.get('/api/contacts?tag=Volunteers');
      expect(tag.body.meta.total).toBe(2);
      const unsub = await agent.get('/api/contacts?status=unsubscribed');
      expect(unsub.body.data.contacts.map((c) => c.name)).toEqual(['Anita Rao']);
      const combined = await agent.get('/api/contacts?tag=students&status=subscribed');
      expect(combined.body.data.contacts.map((c) => c.name)).toEqual(['Rahul Verma']);
    });

    it('validates query parameters', async () => {
      expect((await agent.get('/api/contacts?limit=1000')).status).toBe(400);
      expect((await agent.get('/api/contacts?status=maybe')).status).toBe(400);
      expect((await agent.get('/api/contacts?page=0')).status).toBe(400);
    });

    it('lists tags with counts', async () => {
      const res = await agent.get('/api/contacts/tags');
      expect(res.body.data.tags).toEqual([
        { name: 'students', count: 2 },
        { name: 'volunteers', count: 2 },
      ]);
    });
  });

  describe('update, unsubscribe, delete', () => {
    let contact;
    beforeEach(async () => {
      const res = await agent.post('/api/contacts').send({ name: 'Priya', email: 'priya@example.com', tags: ['a'] });
      contact = res.body.data.contact;
    });

    it('updates a contact', async () => {
      const res = await agent
        .put(`/api/contacts/${contact.id}`)
        .send({ name: 'Priya S', email: 'priya.s@example.com', tags: ['b', 'c'] });
      expect(res.status).toBe(200);
      expect(res.body.data.contact).toMatchObject({ name: 'Priya S', email: 'priya.s@example.com', tags: ['b', 'c'] });
    });

    it('rejects changing the email to one that already exists', async () => {
      await agent.post('/api/contacts').send({ name: 'Other', email: 'other@example.com' });
      const res = await agent.put(`/api/contacts/${contact.id}`).send({ name: 'Priya', email: 'other@example.com' });
      expect(res.status).toBe(409);
    });

    it('unsubscribes and resubscribes', async () => {
      const unsub = await agent.patch(`/api/contacts/${contact.id}/unsubscribe`);
      expect(unsub.status).toBe(200);
      expect(unsub.body.data.contact.isUnsubscribed).toBe(true);
      expect(unsub.body.data.contact.unsubscribedAt).toBeTruthy();

      const saved = await Contact.findById(contact.id);
      expect(saved.isUnsubscribed).toBe(true);

      const resub = await agent.patch(`/api/contacts/${contact.id}/resubscribe`);
      expect(resub.body.data.contact).toMatchObject({ isUnsubscribed: false, unsubscribedAt: null });
    });

    it('deletes a contact', async () => {
      const res = await agent.delete(`/api/contacts/${contact.id}`);
      expect(res.status).toBe(200);
      expect(await Contact.findById(contact.id)).toBeNull();
      expect((await agent.delete(`/api/contacts/${contact.id}`)).status).toBe(404);
    });

    it('returns 400 for a malformed id', async () => {
      expect((await agent.get('/api/contacts/not-an-id')).status).toBe(400);
    });
  });

  describe('user data isolation', () => {
    it("another user cannot see, edit, unsubscribe or delete my contacts", async () => {
      const mine = (await agent.post('/api/contacts').send({ name: 'Mine', email: 'mine@example.com' })).body.data.contact;
      const { agent: intruder } = await createLoggedInAgent();

      expect((await intruder.get('/api/contacts')).body.meta.total).toBe(0);
      expect((await intruder.get('/api/contacts/tags')).body.data.tags).toEqual([]);
      expect((await intruder.get(`/api/contacts/${mine.id}`)).status).toBe(404);
      expect((await intruder.put(`/api/contacts/${mine.id}`).send({ name: 'Hacked', email: 'h@example.com' })).status).toBe(404);
      expect((await intruder.patch(`/api/contacts/${mine.id}/unsubscribe`)).status).toBe(404);
      expect((await intruder.delete(`/api/contacts/${mine.id}`)).status).toBe(404);

      const untouched = await Contact.findById(mine.id);
      expect(untouched).toMatchObject({ name: 'Mine', isUnsubscribed: false });
    });

    it('rejects requests without login', async () => {
      expect((await request(app).get('/api/contacts')).status).toBe(401);
      expect((await request(app).post('/api/contacts').send({ name: 'A', email: 'a@example.com' })).status).toBe(401);
    });
  });

  describe('CSV import', () => {
    it('imports valid rows and reports invalid rows and duplicates', async () => {
      await agent.post('/api/contacts').send({ name: 'Existing', email: 'existing@example.com' });

      const file = csv(
        '\uFEFFName,Email,Tags\n' + // BOM + capitalized headers, as Excel saves them
          'Priya,priya@example.com,volunteers;newsletter\n' +
          'Rahul,RAHUL@example.com,\n' +
          'No Email,,\n' +
          ',noname@example.com,\n' +
          'Bad,not-an-email,\n' +
          'Priya Again,Priya@Example.com,\n' +
          'Existing,existing@example.com,\n'
      );
      const res = await agent.post('/api/contacts/import').attach('file', file, { filename: 'contacts.csv', contentType: 'text/csv' });

      expect(res.status).toBe(200);
      const { report } = res.body.data;
      expect(report).toMatchObject({ totalRows: 7, imported: 2, duplicateCount: 2, invalidCount: 3 });
      expect(report.invalid).toEqual([
        { row: 4, email: '', reason: 'Email is missing' },
        { row: 5, email: 'noname@example.com', reason: 'Name is missing' },
        { row: 6, email: 'not-an-email', reason: 'Invalid email address' },
      ]);
      expect(report.duplicates).toEqual([
        { row: 7, email: 'priya@example.com', reason: 'Appears earlier in this file' },
        { row: 8, email: 'existing@example.com', reason: 'Already in your contacts' },
      ]);

      const priya = await Contact.findOne({ email: 'priya@example.com' });
      expect(priya.tags).toEqual(['volunteers', 'newsletter']);
      expect(priya.userId.toString()).toBe(user.id);
      expect(await Contact.countDocuments()).toBe(3);
    });

    it('rejects a file without name/email columns', async () => {
      const res = await agent
        .post('/api/contacts/import')
        .attach('file', csv('first,last\nA,B\n'), { filename: 'x.csv', contentType: 'text/csv' });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/name.*email/);
    });

    it('rejects an empty file, a non-CSV file and a missing file', async () => {
      const empty = await agent.post('/api/contacts/import').attach('file', csv('name,email\n'), { filename: 'x.csv', contentType: 'text/csv' });
      expect(empty.status).toBe(400);

      const notCsv = await agent
        .post('/api/contacts/import')
        .attach('file', Buffer.from('%PDF-1.4'), { filename: 'x.pdf', contentType: 'application/pdf' });
      expect(notCsv.status).toBe(400);
      expect(notCsv.body.message).toBe('Please upload a .csv file');

      const missing = await agent.post('/api/contacts/import');
      expect(missing.status).toBe(400);
    });

    it('rejects files larger than 1 MB', async () => {
      const big = Buffer.alloc(1024 * 1024 + 10, 'a');
      const res = await agent.post('/api/contacts/import').attach('file', big, { filename: 'big.csv', contentType: 'text/csv' });
      expect(res.status).toBe(413);
    });

    it('reports malformed CSV clearly', async () => {
      const res = await agent
        .post('/api/contacts/import')
        .attach('file', csv('name,email\n"unclosed,a@example.com\n'), { filename: 'x.csv', contentType: 'text/csv' });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Could not read the CSV file/);
    });
  });
});
