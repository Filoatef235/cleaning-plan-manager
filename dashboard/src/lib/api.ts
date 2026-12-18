import type { AdminSession, Profile } from './types';

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

const sessionKey = 'cleaning-plan.admin.session.v1';
let refreshRequest: Promise<AdminSession> | null = null;

function baseUrl(): string {
  return (import.meta.env['VITE_API_URL'] || 'http://localhost:3000').replace(/\/+$/, '');
}

async function fetchApi(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${baseUrl()}${path}`, init);
  } catch (error) {
    if (error instanceof TypeError) {
      throw new ApiError(0, `Could not reach ${baseUrl()}${path} from dashboard origin ${window.location.origin}. Check that the backend is running and this origin is allowed by CORS.`);
    }
    throw error;
  }
}

export function getStoredSession(): AdminSession | null {
  try {
    const value = sessionStorage.getItem(sessionKey);
    return value ? JSON.parse(value) as AdminSession : null;
  } catch {
    return null;
  }
}

export async function getCurrentAccessToken(): Promise<string> {
  let session = getStoredSession();
  if (!session?.access_token) throw new ApiError(401, 'Please sign in to continue.');
  const expiresAt = session.expires_at ?? (session.expires_in ? Math.floor(Date.now() / 1000) + session.expires_in : null);
  if (expiresAt && expiresAt <= Math.floor(Date.now() / 1000) + 60) session = await refreshSession();
  if (!session.access_token) throw new ApiError(401, 'Your session expired. Please sign in again.');
  return session.access_token;
}

function storeSession(session: AdminSession | null): void {
  if (!session) sessionStorage.removeItem(sessionKey);
  else sessionStorage.setItem(sessionKey, JSON.stringify(session));
}

async function readError(response: Response): Promise<ApiError> {
  const payload = await response.json().catch(() => null) as { message?: string } | null;
  return new ApiError(response.status, payload?.message ?? 'The request could not be completed.');
}

async function publicRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetchApi(path, {
    ...init,
    headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
  });
  if (!response.ok) throw await readError(response);
  return await response.json() as T;
}

async function refreshSession(): Promise<AdminSession> {
  const current = getStoredSession();
  if (!current?.refresh_token) throw new ApiError(401, 'Your session expired. Please sign in again.');
  if (!refreshRequest) {
    refreshRequest = publicRequest<AdminSession>('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refresh_token: current.refresh_token }),
    }).then((next) => {
      if (!next.access_token || !next.refresh_token) throw new ApiError(401, 'Your session expired. Please sign in again.');
      storeSession(next);
      return next;
    }).finally(() => { refreshRequest = null; });
  }
  return refreshRequest;
}

async function authorizedResponse(path: string, init: RequestInit = {}): Promise<Response> {
  let session = getStoredSession();
  if (!session?.access_token) throw new ApiError(401, 'Please sign in to continue.');
  const expiresAt = session.expires_at ?? (session.expires_in ? Math.floor(Date.now() / 1000) + session.expires_in : null);
  if (expiresAt && expiresAt <= Math.floor(Date.now() / 1000) + 45) session = await refreshSession();
  const send = (token: string) => fetchApi(path, {
    ...init,
    headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers, Authorization: `Bearer ${token}` },
  });
  let response = await send(session.access_token!);
  if (response.status === 401) {
    session = await refreshSession();
    response = await send(session.access_token!);
  }
  if (response.status === 401) storeSession(null);
  return response;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await authorizedResponse(path, init);
  if (!response.ok) throw await readError(response);
  return await response.json() as T;
}

export async function signInAsAdmin(email: string, password: string): Promise<Profile> {
  const session = await publicRequest<AdminSession>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim(), password }),
    headers: { 'Content-Type': 'application/json' },
  });
  storeSession(session);
  try {
    const profile = await apiRequest<Profile>('/auth/me');
    if (profile.role !== 'admin') throw new ApiError(403, 'This dashboard is for administrator accounts only.');
    return profile;
  } catch (error) {
    storeSession(null);
    throw error;
  }
}

export async function restoreAdminSession(): Promise<Profile | null> {
  if (!getStoredSession()) return null;
  try {
    const profile = await apiRequest<Profile>('/auth/me');
    if (profile.role !== 'admin') throw new ApiError(403, 'Administrator access is required.');
    return profile;
  } catch {
    storeSession(null);
    return null;
  }
}

export function signOut(): void {
  storeSession(null);
}

export async function downloadFile(path: string, filename: string): Promise<void> {
  const response = await authorizedResponse(path);
  if (!response.ok) throw await readError(response);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
