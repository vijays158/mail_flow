import { useCallback, useEffect, useMemo, useState } from 'react';
import * as authService from '../services/auth.service';
import { setUnauthorizedHandler } from '../services/api';
import { AuthContext } from './AuthContext';

// Holds the logged-in user for the whole app.
// status: 'loading' while we ask the server who we are, then 'authenticated' or 'guest'.
//
// Persistent login: the JWT lives in an HTTP-only cookie the browser sends automatically.
// On every page load we call GET /api/auth/me; if the cookie is still valid, the server
// returns the user and we are logged in again without typing the password.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    let ignore = false;
    authService
      .getCurrentUser()
      .then((u) => {
        if (ignore) return;
        setUser(u);
        setStatus('authenticated');
      })
      .catch(() => {
        if (ignore) return;
        setUser(null);
        setStatus('guest');
      });

    // If any later API call returns 401, the session is gone: switch to guest.
    setUnauthorizedHandler(() => {
      setUser(null);
      setStatus('guest');
    });

    return () => {
      ignore = true;
      setUnauthorizedHandler(null);
    };
  }, []);

  const login = useCallback(async (credentials) => {
    const u = await authService.login(credentials);
    setUser(u);
    setStatus('authenticated');
    return u;
  }, []);

  const register = useCallback(async (details) => {
    const u = await authService.register(details);
    setUser(u);
    setStatus('authenticated');
    return u;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } finally {
      // Even if the request fails, forget the user locally.
      setUser(null);
      setStatus('guest');
    }
  }, []);

  const value = useMemo(() => ({ user, status, login, register, logout }), [user, status, login, register, logout]);

  return <AuthContext value={value}>{children}</AuthContext>;
}
