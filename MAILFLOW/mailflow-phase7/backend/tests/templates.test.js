import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { Template } from '../models/Template.js';
import { Contact } from '../models/Contact.js';
import { User } from '../models/User.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/db.js';
import { createLoggedInAgent } from './helpers/auth.js';

const welcome = {
  name: 'Event invite',
  subject: 'You are invited, {{firstName}}!',
  body: 'Hello {{name}},\n\nWe are excited to invite you to our upcoming event!\n\nRegards,\nMailFlow Team',
};

describe('Phase 4: templates API', () => {
  let agent;
  let user;

  beforeAll(async () => {
    await connectTestDB();
    await Promise.all([User.init(), Contact.init(), Template.init()]);
  });
  beforeEach(async () => {
    await clearTestDB();
    ({ agent, user } = await createLoggedInAgent());
  });
  afterAll(closeTestDB);

  it('creates a template and reports its placeholders', async () => {
    const res = await agent.post('/api/templates').send(welcome);
    expect(res.status).toBe(201);
    expect(res.body.data.template).toMatchObject({ name: 'Event invite', placeholders: ['firstName', 'name'] });

    const saved = await Template.findById(res.body.data.template.id);
    expect(saved.userId.toString()).toBe(user.id);
    expect(saved.body).toBe(welcome.body);
  });

  it('validates required fields', async () => {
    const res = await agent.post('/api/templates').send({ name: ' ', subject: '', body: '   ' });
    expect(res.status).toBe(400);
    expect(res.body.errors.map((e) => e.field).sort()).toEqual(['body', 'name', 'subject']);
  });

  it('rejects unsupported and broken placeholders', async () => {
    const bad = await agent.post('/api/templates').send({ ...welcome, body: 'Hi {{phone}}' });
    expect(bad.status).toBe(400);
    expect(bad.body.errors[0]).toMatchObject({ field: 'body', message: expect.stringContaining('{{phone}}') });

    const broken = await agent.post('/api/templates').send({ ...welcome, subject: 'Hi {{name}' });
    expect(broken.status).toBe(400);
    expect(broken.body.errors[0].field).toBe('subject');
  });

  it('prevents duplicate template names per user, ignoring case', async () => {
    await agent.post('/api/templates').send(welcome);
    const dup = await agent.post('/api/templates').send({ ...welcome, name: 'EVENT INVITE' });
    expect(dup.status).toBe(409);

    const { agent: other } = await createLoggedInAgent();
    expect((await other.post('/api/templates').send(welcome)).status).toBe(201);
  });

  it('lists, searches, reads, edits and deletes templates', async () => {
    const created = (await agent.post('/api/templates').send(welcome)).body.data.template;
    await agent.post('/api/templates').send({ name: 'Newsletter', subject: 'December news', body: 'News for {{name}}' });

    const all = await agent.get('/api/templates');
    expect(all.body.data.templates.map((t) => t.name)).toEqual(['Newsletter', 'Event invite']); // newest first

    const search = await agent.get('/api/templates?search=december');
    expect(search.body.data.templates.map((t) => t.name)).toEqual(['Newsletter']);

    const one = await agent.get(`/api/templates/${created.id}`);
    expect(one.body.data.template.subject).toBe(welcome.subject);

    const edited = await agent
      .put(`/api/templates/${created.id}`)
      .send({ name: 'Event invite v2', subject: 'Updated {{name}}', body: 'New body for {{email}}' });
    expect(edited.status).toBe(200);
    expect(edited.body.data.template).toMatchObject({ name: 'Event invite v2', placeholders: ['name', 'email'] });

    const renameToExisting = await agent.put(`/api/templates/${created.id}`).send({ ...welcome, name: 'newsletter' });
    expect(renameToExisting.status).toBe(409);

    const keepOwnName = await agent.put(`/api/templates/${created.id}`).send({ ...welcome, name: 'EVENT INVITE V2' });
    expect(keepOwnName.status).toBe(200);

    expect((await agent.delete(`/api/templates/${created.id}`)).status).toBe(200);
    expect(await Template.findById(created.id)).toBeNull();
    expect((await agent.get(`/api/templates/${created.id}`)).status).toBe(404);
  });

  it('previews with sample data, a real contact, and reports placeholder errors', async () => {
    const sample = await agent.post('/api/templates/preview').send({ subject: welcome.subject, body: welcome.body });
    expect(sample.status).toBe(200);
    expect(sample.body.data.preview).toMatchObject({ subject: 'You are invited, Priya!', usingSample: true, to: 'priya@example.com' });
    expect(sample.body.data.preview.html).toContain('Hello Priya Sharma,');
    expect(sample.body.data.errors).toEqual([]);

    const contact = await Contact.create({ userId: user.id, name: 'Rahul Verma', email: 'rahul@college.edu' });
    const real = await agent.post('/api/templates/preview').send({ ...welcome, contactId: contact.id });
    expect(real.body.data.preview).toMatchObject({ subject: 'You are invited, Rahul!', to: 'rahul@college.edu', usingSample: false });
    expect(real.body.data.preview.text).toContain('Hello Rahul Verma,');

    const withErrors = await agent.post('/api/templates/preview').send({ subject: 'Hi {{phone}}', body: 'x' });
    expect(withErrors.status).toBe(200);
    expect(withErrors.body.data.errors).toHaveLength(1);
  });

  it('escapes HTML in previews', async () => {
    const res = await agent.post('/api/templates/preview').send({ subject: 's', body: '<script>alert(1)</script>' });
    expect(res.body.data.preview.html).not.toContain('<script>');
  });

  it("isolates users: no access to another user's templates or contacts", async () => {
    const mine = (await agent.post('/api/templates').send(welcome)).body.data.template;
    const myContact = await Contact.create({ userId: user.id, name: 'Mine', email: 'mine@example.com' });
    const { agent: intruder } = await createLoggedInAgent();

    expect((await intruder.get('/api/templates')).body.data.templates).toEqual([]);
    expect((await intruder.get(`/api/templates/${mine.id}`)).status).toBe(404);
    expect((await intruder.put(`/api/templates/${mine.id}`).send({ ...welcome, name: 'x' })).status).toBe(404);
    expect((await intruder.delete(`/api/templates/${mine.id}`)).status).toBe(404);
    expect((await intruder.post('/api/templates/preview').send({ body: 'x', contactId: myContact.id })).status).toBe(404);
    expect(await Template.countDocuments()).toBe(1);
  });

  it('requires login', async () => {
    expect((await request(app).get('/api/templates')).status).toBe(401);
    expect((await request(app).post('/api/templates/preview').send({ body: 'x' })).status).toBe(401);
  });
});
