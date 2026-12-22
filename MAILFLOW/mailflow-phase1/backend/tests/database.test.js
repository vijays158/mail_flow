import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../app.js';
import { connectTestDB, closeTestDB } from './helpers/db.js';

// Requires a running MongoDB (see README). Uses the mailflow_test database.
describe('Phase 1: MongoDB connection', () => {
  beforeAll(connectTestDB);
  afterAll(closeTestDB);

  it('GET /api/health reports the database as connected', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'ok', database: 'connected' });
  });

  it('can write and read a document', async () => {
    const col = mongoose.connection.db.collection('phase1_smoke');
    await col.insertOne({ hello: 'mailflow' });
    const doc = await col.findOne({ hello: 'mailflow' });
    expect(doc.hello).toBe('mailflow');
  });
});
