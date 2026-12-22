import api from './api';

// GET /api/health. A 503 still has a useful body (API up, database down), so return it either way.
export async function getHealth() {
  try {
    const { data } = await api.get('/health');
    return data.data;
  } catch (err) {
    if (err.status === 503 && err.data) return err.data;
    throw err;
  }
}
