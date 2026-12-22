import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../app.js';

// Runs without a database: checks middleware, routing and error handling.
describe('Phase 1: app wiring', () => {
  it('GET /api/health responds with the standard JSON shape', async () => {
    // No database is connected in this unit test, so the API reports "degraded" with 503.
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({ status: 'degraded', database: 'disconnected' });
  });

  it('unknown routes return a JSON 404', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false });
    expect(res.body.message).toMatch(/Route not found/);
  });

  it('malformed JSON returns 400, not a crash', async () => {
    const res = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{"bad json"');
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Malformed JSON in request body');
  });

  it('sends security headers from Helmet', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('allows CORS with credentials only for the configured frontend origin', async () => {
    const allowed = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const blocked = await request(app).get('/api/health').set('Origin', 'http://evil.example');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('strips MongoDB operators from request bodies', async () => {
    const { sanitizeRequest } = await import('../middleware/sanitize.js');
    const req = { body: { email: { $gt: '' }, name: 'Ann', nested: { 'a.b': 1, ok: [{ $where: 'x' }] } }, params: {} };
    sanitizeRequest(req, {}, () => {});
    expect(req.body).toEqual({ email: {}, name: 'Ann', nested: { ok: [{}] } });
  });
});
