import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, setAuthToken } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [community, setCommunity] = useState(null);
  const [locationReady, setLocationReady] = useState(false);
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const authEpoch = useRef(0);

  const refresh = useCallback(async () => {
    const epoch = authEpoch.current;
    try {
      const [session, serverHealth] = await Promise.all([
        api.get('/auth/me', { suppressUnauthorizedEvent: true }), api.get('/health'),
      ]);
      if (epoch !== authEpoch.current) return session;
      setUser(session.user);
      setCommunity(session.community);
      setLocationReady(session.locationReady);
      setHealth(serverHealth);
      return session;
    } catch (error) {
      if (epoch === authEpoch.current && error.status === 401) {
        setAuthToken(null);
        setUser(null); setCommunity(null); setLocationReady(false);
      }
      if (epoch === authEpoch.current) {
        try { setHealth(await api.get('/health')); } catch { /* health is optional during an outage */ }
      }
      throw error;
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const epoch = authEpoch.current;
    Promise.allSettled([
      api.get('/auth/me', { suppressUnauthorizedEvent: true }), api.get('/health'),
    ]).then(([sessionResult, healthResult]) => {
      if (!mounted) return;
      if (epoch !== authEpoch.current) { setLoading(false); return; }
      if (healthResult.status === 'fulfilled') setHealth(healthResult.value);
      if (sessionResult.status === 'rejected' && sessionResult.reason?.status === 401) setAuthToken(null);
      if (sessionResult.status === 'fulfilled') {
        setUser(sessionResult.value.user);
        setCommunity(sessionResult.value.community);
        setLocationReady(sessionResult.value.locationReady);
      }
      setLoading(false);
    });
    const unauthorized = () => {
      authEpoch.current += 1;
      setAuthToken(null);
      setUser(null); setCommunity(null); setLocationReady(false); setLoading(false);
    };
    window.addEventListener('helpgrid:unauthorized', unauthorized);
    return () => { mounted = false; window.removeEventListener('helpgrid:unauthorized', unauthorized); };
  }, []);

  const login = useCallback(async (credentials) => {
    const session = await api.post('/auth/login', credentials);
    setAuthToken(session.sessionToken || null);
    authEpoch.current += 1;
    setLoading(false);
    setUser(session.user); setCommunity(session.community); setLocationReady(true);
    return session;
  }, []);

  const register = useCallback(async (details) => {
    const session = await api.post('/auth/register', details);
    setAuthToken(session.sessionToken || null);
    authEpoch.current += 1;
    setLoading(false);
    setUser(session.user); setCommunity(session.community); setLocationReady(true);
    return session;
  }, []);

  const logout = useCallback(async () => {
    await api.post('/auth/logout');
    setAuthToken(null);
    authEpoch.current += 1;
    setUser(null); setCommunity(null); setLocationReady(false);
  }, []);

  const value = useMemo(() => ({
    user, community, locationReady, health, loading, preview: health?.preview === true,
    login, register, logout, refresh, setUser, setCommunity,
  }), [user, community, locationReady, health, loading, login, register, logout, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
