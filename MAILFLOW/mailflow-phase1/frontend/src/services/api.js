// One shared Axios instance for every API call in the app.
import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  // Send and receive the HTTP-only auth cookie. JavaScript never reads the token itself.
  withCredentials: true,
  timeout: 15000,
});

// Turn every failure into an Error with a readable message, so pages can simply do
// `catch (err) { toast.error(err.message) }`.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const body = error.response?.data;
    const message =
      body?.message ||
      (error.code === 'ECONNABORTED' ? 'The server took too long to respond' : null) ||
      (!error.response ? 'Cannot reach the MailFlow server. Is the backend running?' : 'Something went wrong');

    const normalized = new Error(message);
    normalized.status = error.response?.status;
    normalized.errors = body?.errors; // field-level validation errors, if any
    normalized.data = body?.data;
    return Promise.reject(normalized);
  }
);

export default api;
