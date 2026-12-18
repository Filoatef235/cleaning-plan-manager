import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { apiRequest, apiUploadFile, ApiError } from '../lib/api';
import type { AuthSession, Profile } from '../lib/models';
import { clearSession, loadSession, saveSession } from '../lib/session-store';
import { unregisterPushDevice } from '../lib/push-notifications';

const credentialsSchema = z.object({ email: z.email().max(254), password: z.string().min(1).max(128) });
const registrationSchema = credentialsSchema.extend({ name: z.string().trim().min(1).max(100), password: z.string().min(8).max(128) });

type RequestInput = { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; public?: boolean };

type AuthContextValue = {
  session: AuthSession | null;
  profile: Profile | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<boolean>;
  forgotPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  request: <T>(path: string, options?: RequestInput) => Promise<T>;
  uploadPhoto: (path: string, uri: string, mimeType: string) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function sessionExpiry(session: AuthSession): number | null {
  if (session.expires_at) return session.expires_at;
  if (session.expires_in) return Math.floor(Date.now() / 1000) + session.expires_in;
  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const sessionRef = useRef<AuthSession | null>(null);
  const refreshRef = useRef<Promise<AuthSession> | null>(null);

  const applySession = useCallback(async (next: AuthSession, nextProfile?: Profile | null) => {
    sessionRef.current = next;
    setSession(next);
    await saveSession(next);
    if (nextProfile !== undefined) setProfile(nextProfile);
  }, []);

  const logout = useCallback(async () => {
    const current = sessionRef.current;
    if (current?.access_token) {
      try { await unregisterPushDevice(current.access_token); } catch { /* Sign-out must work offline too. */ }
    }
    sessionRef.current = null;
    setSession(null);
    setProfile(null);
    refreshRef.current = null;
    await clearSession();
  }, []);

  const refresh = useCallback(async (current: AuthSession): Promise<AuthSession> => {
    if (!current.refresh_token) throw new ApiError(401, 'Unauthorized', 'Please sign in again.');
    if (!refreshRef.current) {
      refreshRef.current = apiRequest<AuthSession>('/auth/refresh', {
        method: 'POST',
        body: { refresh_token: current.refresh_token },
      }).then(async (fresh) => {
        if (!fresh.access_token || !fresh.refresh_token) throw new ApiError(401, 'Unauthorized', 'Please sign in again.');
        await applySession(fresh);
        return fresh;
      }).finally(() => { refreshRef.current = null; });
    }
    return refreshRef.current;
  }, [applySession]);

  const request = useCallback(async <T,>(path: string, options: RequestInput = {}): Promise<T> => {
    if (options.public) return apiRequest<T>(path, options);
    let current = sessionRef.current;
    if (!current?.access_token || !current.refresh_token) throw new ApiError(401, 'Unauthorized', 'Please sign in to continue.');
    const expiry = sessionExpiry(current);
    if (expiry && expiry <= Math.floor(Date.now() / 1000) + 45) current = await refresh(current);
    try {
      return await apiRequest<T>(path, { ...options, token: current.access_token });
    } catch (error) {
      if (!(error instanceof ApiError) || error.statusCode !== 401) throw error;
      current = await refresh(current);
      try {
        return await apiRequest<T>(path, { ...options, token: current.access_token });
      } catch (retryError) {
        if (retryError instanceof ApiError && retryError.statusCode === 401) await logout();
        throw retryError;
      }
    }
  }, [logout, refresh]);

  const uploadPhoto = useCallback(async (path: string, uri: string, mimeType: string): Promise<void> => {
    let current = sessionRef.current;
    if (!current?.access_token || !current.refresh_token) throw new ApiError(401, 'Unauthorized', 'Please sign in to continue.');
    const expiry = sessionExpiry(current);
    if (expiry && expiry <= Math.floor(Date.now() / 1000) + 45) current = await refresh(current);
    try {
      await apiUploadFile(path, uri, current.access_token!, mimeType);
    } catch (error) {
      if (!(error instanceof ApiError) || error.statusCode !== 401) throw error;
      current = await refresh(current);
      try {
        await apiUploadFile(path, uri, current.access_token!, mimeType);
      } catch (retryError) {
        if (retryError instanceof ApiError && retryError.statusCode === 401) await logout();
        throw retryError;
      }
    }
  }, [logout, refresh]);

  const loadProfile = useCallback(async (accessToken: string) => {
    return apiRequest<Profile>('/auth/me', { token: accessToken });
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const values = credentialsSchema.parse({ email: email.trim(), password });
    const next = await apiRequest<AuthSession>('/auth/login', { method: 'POST', body: values });
    if (!next.access_token || !next.refresh_token) throw new ApiError(401, 'Unauthorized', 'Sign-in did not return a session.');
    await applySession(next);
    try {
      setProfile(await loadProfile(next.access_token));
    } catch (error) {
      await logout();
      throw error;
    }
  }, [applySession, loadProfile, logout]);

  const register = useCallback(async (name: string, email: string, password: string) => {
    const values = registrationSchema.parse({ name, email: email.trim(), password });
    const next = await apiRequest<AuthSession>('/auth/register', { method: 'POST', body: values });
    if (!next.access_token || !next.refresh_token) return false;
    await applySession(next);
    setProfile(await loadProfile(next.access_token));
    return true;
  }, [applySession, loadProfile]);

  const forgotPassword = useCallback(async (email: string) => {
    const values = z.object({ email: z.email().max(254) }).parse({ email: email.trim() });
    await apiRequest<{ message: string }>('/auth/forgot-password', { method: 'POST', body: values });
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const stored = await loadSession();
        if (!stored) return;
        sessionRef.current = stored;
        setSession(stored);
        let current = stored;
        const expiry = sessionExpiry(current);
        if (!current.access_token || (expiry && expiry <= Math.floor(Date.now() / 1000) + 45)) current = await refresh(current);
        setProfile(await loadProfile(current.access_token!));
      } catch {
        await logout();
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [loadProfile, logout, refresh]);

  useEffect(() => {
    const current = session;
    if (!current?.refresh_token || loading) return;
    const expiry = sessionExpiry(current);
    if (!expiry) return;
    const delay = Math.max(1000, expiry * 1000 - Date.now() - 45_000);
    const timer = setTimeout(() => {
      void refresh(current).catch(() => logout());
    }, delay);
    return () => clearTimeout(timer);
  }, [loading, logout, refresh, session]);

  const value = useMemo(() => ({ session, profile, loading, signIn, register, forgotPassword, logout, request, uploadPhoto }), [session, profile, loading, signIn, register, forgotPassword, logout, request, uploadPhoto]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
