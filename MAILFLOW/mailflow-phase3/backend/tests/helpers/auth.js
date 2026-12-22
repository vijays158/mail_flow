import request from 'supertest';
import app from '../../app.js';

let counter = 0;

// Registers a fresh user and returns a Supertest agent that keeps the auth cookie,
// so later requests made with `agent` are logged in as that user.
export async function createLoggedInAgent(overrides = {}) {
  counter += 1;
  const user = {
    name: `Test User ${counter}`,
    email: `user${counter}-${Date.now()}@example.com`,
    password: 'Password123',
    ...overrides,
  };
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send(user);
  if (res.status !== 201) throw new Error(`Registration failed: ${JSON.stringify(res.body)}`);
  return { agent, user: res.body.data.user, credentials: user };
}
