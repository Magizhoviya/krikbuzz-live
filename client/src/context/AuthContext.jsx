import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiClient, setAuthToken, setUnauthorizedHandler } from '../api/client.js';

const TOKEN_KEY = 'krikbuzz:token';
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => {
    try {
      return window.localStorage.getItem(TOKEN_KEY) || null;
    } catch {
      return null;
    }
  });
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [sessionExpired, setSessionExpired] = useState(false);

  const persistToken = useCallback((nextToken) => {
    setToken(nextToken);
    setAuthToken(nextToken);
    try {
      if (nextToken) {
        window.localStorage.setItem(TOKEN_KEY, nextToken);
      } else {
        window.localStorage.removeItem(TOKEN_KEY);
      }
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler((code) => {
      persistToken(null);
      setUser(null);
      if (code === 'TOKEN_EXPIRED') {
        setSessionExpired(true);
      }
    });
    return () => setUnauthorizedHandler(null);
  }, [persistToken]);

  useEffect(() => {
    let cancelled = false;
    async function hydrate() {
      if (!token) {
        setAuthToken(null);
        setUser(null);
        setLoading(false);
        return;
      }
      setAuthToken(token);
      setLoading(true);
      try {
        const { data } = await apiClient.get('/auth/me');
        if (!cancelled) {
          setUser(data.user);
          setSessionExpired(false);
        }
      } catch (err) {
        if (!cancelled) {
          persistToken(null);
          setUser(null);
          if (err?.code === 'TOKEN_EXPIRED') {
            setSessionExpired(true);
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [token, persistToken]);

  const login = useCallback(
    async ({ email, password }) => {
      const { data } = await apiClient.post('/auth/login', { email, password });
      setSessionExpired(false);
      persistToken(data.token);
      setUser(data.user);
      return data.user;
    },
    [persistToken]
  );

  const loginAdmin = useCallback(
    async ({ email, password }) => {
      const { data } = await apiClient.post('/admin/auth/login', { email, password });
      setSessionExpired(false);
      persistToken(data.token);
      setUser(data.user);
      return data.user;
    },
    [persistToken]
  );

  const signup = useCallback(
    async ({ name, email, password }) => {
      const { data } = await apiClient.post('/auth/signup', { name, email, password });
      setSessionExpired(false);
      persistToken(data.token);
      setUser(data.user);
      return data.user;
    },
    [persistToken]
  );

  const refreshUser = useCallback(async () => {
    if (!token) return null;
    try {
      const { data } = await apiClient.get('/auth/me');
      setUser(data.user);
      return data.user;
    } catch {
      return null;
    }
  }, [token]);

  const applyModerationUpdate = useCallback((userId, moderation) => {
    setUser((prev) => {
      if (!prev || prev.id !== userId) return prev;
      return { ...prev, moderation };
    });
  }, []);

  const logout = useCallback(() => {
    setSessionExpired(false);
    persistToken(null);
    setUser(null);
  }, [persistToken]);

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        loading,
        sessionExpired,
        login,
        loginAdmin,
        signup,
        logout,
        refreshUser,
        applyModerationUpdate,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
