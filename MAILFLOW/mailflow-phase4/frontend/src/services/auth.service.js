import api from './api';

// Thin wrappers around the auth endpoints. Each returns the user object.
// The JWT itself is never seen by JavaScript: the server sets it as an HTTP-only cookie.

export async function register({ name, email, password }) {
  const { data } = await api.post('/auth/register', { name, email, password });
  return data.data.user;
}

export async function login({ email, password }) {
  const { data } = await api.post('/auth/login', { email, password });
  return data.data.user;
}

export async function logout() {
  await api.post('/auth/logout');
}

export async function getCurrentUser() {
  const { data } = await api.get('/auth/me');
  return data.data.user;
}
