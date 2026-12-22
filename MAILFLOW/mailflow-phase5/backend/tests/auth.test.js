import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../app.js';
import { User } from '../models/User.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/db.js';
import { createLoggedInAgent } from './helpers/auth.js';

const COOKIE = 'mailflow_token';
const valid = { name: 'Ajay', email: 'Ajay@Example.com', password: 'Password123' };

function authCookie(res) {
  return (res.headers['set-cookie'] || []).find((c) => c.startsWith(`${COOKIE}=`));
}

describe('Phase 2: authentication', () => {
  beforeAll(async () => {
    await connectTestDB();
    await User.init(); // make sure the unique email index exists before testing duplicates
  });
  beforeEach(clearTestDB);
  afterAll(closeTestDB);

  describe('POST /api/auth/register', () => {
    it('creates the user, hashes the password and sets an HTTP-only cookie', async () => {
      const res = await request(app).post('/api/auth/register').send(valid);

      expect(res.status).toBe(201);
      expect(res.body.data.user).toMatchObject({ name: 'Ajay', email: 'ajay@example.com' });
      expect(res.body.data.user.password).toBeUndefined();

      const cookie = authCookie(res);
      expect(cookie).toBeDefined();
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Lax/i);

      const saved = await User.findOne({ email: 'ajay@example.com' }).select('+password');
      expect(saved).not.toBeNull();
      expect(saved.password).not.toBe(valid.password);
      expect(saved.password).toMatch(/^\$2[aby]\$12\$/); // bcrypt hash, cost 12
    });

    it('rejects a duplicate email (case-insensitive) with 409', async () => {
      await request(app).post('/api/auth/register').send(valid);
      const res = await request(app)
        .post('/api/auth/register')
        .send({ ...valid, email: 'AJAY@example.COM' });

      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ success: false, message: 'An account with this email already exists' });
      expect(await User.countDocuments()).toBe(1);
    });

    it('the database index also blocks duplicates', async () => {
      await User.create({ name: 'A', email: 'dup@example.com', password: 'Password123' });
      await expect(User.create({ name: 'B', email: 'dup@example.com', password: 'Password123' })).rejects.toMatchObject({
        code: 11000,
      });
    });

    it('validates name, email and password with field-level errors', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ name: '  ', email: 'not-an-email', password: 'short' });

      expect(res.status).toBe(400);
      const fields = Object.fromEntries(res.body.errors.map((e) => [e.field, e.message]));
      expect(fields.name).toBe('Name is required');
      expect(fields.email).toBe('Enter a valid email address');
      expect(fields.password).toBe('Password must be 8 to 72 characters');
    });

    it('requires a number in the password', async () => {
      const res = await request(app).post('/api/auth/register').send({ ...valid, password: 'onlyletters' });
      expect(res.status).toBe(400);
      expect(res.body.errors[0]).toEqual({ field: 'password', message: 'Password must contain at least one number' });
    });

    it('rejects NoSQL operators instead of values', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ name: 'X', email: { $gt: '' }, password: 'Password123' });
      expect(res.status).toBe(400);
    });
  });

  describe('POST /api/auth/login', () => {
    beforeEach(async () => {
      await request(app).post('/api/auth/register').send(valid);
    });

    it('logs in with correct credentials and sets the cookie', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'ajay@example.com', password: valid.password });
      expect(res.status).toBe(200);
      expect(res.body.data.user.email).toBe('ajay@example.com');
      expect(authCookie(res)).toBeDefined();
    });

    it('rejects a wrong password with a generic 401', async () => {
      const res = await request(app).post('/api/auth/login').send({ email: valid.email, password: 'Wrong12345' });
      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Invalid email or password');
      expect(authCookie(res)).toBeUndefined();
    });

    it('rejects an unknown email with the same generic 401', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'nobody@example.com', password: valid.password });
      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Invalid email or password');
    });

    it('blocks operator injection in the login form', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: { $ne: null }, password: { $ne: null } });
      expect(res.status).toBe(400);
    });
  });

  describe('protected routes', () => {
    it('GET /api/auth/me returns the current user when logged in', async () => {
      const { agent, credentials } = await createLoggedInAgent();
      const res = await agent.get('/api/auth/me');
      expect(res.status).toBe(200);
      expect(res.body.data.user.email).toBe(credentials.email);
    });

    it('returns 401 without a cookie', async () => {
      const res = await request(app).get('/api/auth/me');
      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({ success: false, message: 'Please log in to continue' });
    });

    it('returns 401 for a tampered or forged token', async () => {
      const forged = jwt.sign({ sub: '507f1f77bcf86cd799439011' }, 'not-the-real-secret');
      const res = await request(app).get('/api/auth/me').set('Cookie', `${COOKIE}=${forged}`);
      expect(res.status).toBe(401);
    });

    it('returns 401 for an expired token', async () => {
      const { user } = await createLoggedInAgent();
      const expired = jwt.sign({ sub: user.id, exp: Math.floor(Date.now() / 1000) - 10 }, process.env.JWT_SECRET);
      const res = await request(app).get('/api/auth/me').set('Cookie', `${COOKIE}=${expired}`);
      expect(res.status).toBe(401);
      expect(res.body.message).toMatch(/expired/);
    });

    it('returns 401 if the account was deleted after login', async () => {
      const { agent, user } = await createLoggedInAgent();
      await User.findByIdAndDelete(user.id);
      const res = await agent.get('/api/auth/me');
      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/auth/logout', () => {
    it('clears the cookie so the session ends', async () => {
      const { agent } = await createLoggedInAgent();
      const res = await agent.post('/api/auth/logout');
      expect(res.status).toBe(200);
      expect(authCookie(res)).toMatch(/Expires=Thu, 01 Jan 1970/);

      const after = await agent.get('/api/auth/me');
      expect(after.status).toBe(401);
    });
  });
});
