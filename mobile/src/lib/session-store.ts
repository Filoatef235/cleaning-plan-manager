import * as SecureStore from 'expo-secure-store';
import type { AuthSession } from './models';

const sessionKey = 'cleaning-plan.session.v1';

export async function saveSession(session: AuthSession): Promise<void> {
  await SecureStore.setItemAsync(sessionKey, JSON.stringify(session));
}

export async function loadSession(): Promise<AuthSession | null> {
  const raw = await SecureStore.getItemAsync(sessionKey);
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    const session = value as Partial<AuthSession>;
    if (typeof session.user_id !== 'string' || typeof session.refresh_token !== 'string') return null;
    return {
      user_id: session.user_id,
      email: typeof session.email === 'string' ? session.email : null,
      access_token: typeof session.access_token === 'string' ? session.access_token : null,
      refresh_token: session.refresh_token,
      expires_in: typeof session.expires_in === 'number' ? session.expires_in : null,
      expires_at: typeof session.expires_at === 'number' ? session.expires_at : null,
    };
  } catch {
    return null;
  }
}

export async function clearSession(): Promise<void> {
  await SecureStore.deleteItemAsync(sessionKey);
}
