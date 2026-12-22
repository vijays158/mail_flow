// One shared Axios instance for every API call in the app.
import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  // Send and receive the HTTP-only auth cookie. JavaScript never reads the token itself.
  withCredentials: true,
  timeout: 15000,
});

// AuthContext registers a function here that logs the user out locally when any
// request comes back 401 (for example, the session expired while the tab was open).
let unauthorizedHandler = null;
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

// Auth endpoints return 401 as a normal answer ("not logged in", "wrong password"),
// so they must not trigger the global logout.
const AUTH_PATHS = ['/auth/me', '/auth/login', '/auth/register'];

// Turn every failure into an Error with a readable message, so pages can simply do
// `catch (err) { toast.error(err.message) }`.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const body = error.response?.data;

    if (status === 401 && unauthorizedHandler && !AUTH_PATHS.includes(error.config?.url)) {
      unauthorizedHandler();
    }

    const message =
      body?.message ||
      (error.code === 'ECONNABORTED' ? 'The server took too long to respond' : null) ||
      (!error.response ? 'Cannot reach the MailFlow server. Is the backend running?' : 'Something went wrong');

    const normalized = new Error(message);
    normalized.status = status;
    normalized.errors = body?.errors; // field-level validation errors, if any
    normalized.data = body?.data;
    return Promise.reject(normalized);
  }
);

export default api;
