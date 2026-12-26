import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiClient, setAuthToken } from '../api/client.js';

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
    let cancelled = false;
    async function hydrate() {
      if (!token) {
        setAuthToken(null);
        setUser(null);
        setLoading(false);
        return;
      }
      setAuthToken(token);
      try {
        const { data } = await apiClient.get('/auth/me');
        if (!cancelled) setUser(data.user);
      } catch {
        if (!cancelled) {
          persistToken(null);
          setUser(null);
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
      persistToken(data.token);
      setUser(data.user);
      return data.user;
    },
    [persistToken]
  );

  const signup = useCallback(
    async ({ name, email, password }) => {
      const { data } = await apiClient.post('/auth/signup', { name, email, password });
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
    persistToken(null);
    setUser(null);
  }, [persistToken]);

  return (
    <AuthContext.Provider
      value={{ token, user, loading, login, signup, logout, refreshUser, applyModerationUpdate }}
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
