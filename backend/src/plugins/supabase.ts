import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { ApiError } from '../lib/errors.js';
import type { AuthGateway, AuthSession, Identity, PhotoStorage } from '../services/contracts.js';
import type { Environment } from '../config/env.js';

export function mapSignupError(status: number | undefined): ApiError {
  if (status === 409) return new ApiError(409, 'Conflict', 'An account with this email already exists.');
  if (status === 429) return new ApiError(429, 'Too Many Requests', 'Too many signup emails were requested. Wait before trying again.');
  return new ApiError(400, 'Bad Request', 'Registration could not be completed.');
}

function sessionFrom(user: User | null, session: {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  expires_at?: number;
} | null): AuthSession {
  if (!user) throw new ApiError(401, 'Unauthorized', 'Authentication could not be completed.');
  return {
    user_id: user.id,
    email: user.email ?? null,
    access_token: session?.access_token ?? null,
    refresh_token: session?.refresh_token ?? null,
    expires_in: session?.expires_in ?? null,
    expires_at: session?.expires_at ?? null,
  };
}

function tokenClaims(token: string): Record<string, unknown> {
  try {
    const payload = token.split('.')[1];
    if (!payload) throw new Error('Invalid token');
    const value: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('Invalid token');
    return value as Record<string, unknown>;
  } catch {
    throw new ApiError(401, 'Unauthorized', 'The access token is invalid or expired.');
  }
}

export class SupabaseGateway implements AuthGateway, PhotoStorage {
  private readonly publicClient: SupabaseClient;
  private readonly serviceClient: SupabaseClient;

  constructor(private readonly config: Environment) {
    const options = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };
    this.publicClient = createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY, options);
    this.serviceClient = createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, options);
  }

  async register(input: { name: string; email: string; password: string }): Promise<AuthSession> {
    const { data, error } = await this.publicClient.auth.signUp({
      email: input.email,
      password: input.password,
      options: { data: { name: input.name } },
    });
    if (error) throw mapSignupError(error.status);
    return sessionFrom(data.user, data.session);
  }

  async login(input: { email: string; password: string }): Promise<AuthSession> {
    const { data, error } = await this.publicClient.auth.signInWithPassword(input);
    if (error) throw new ApiError(401, 'Unauthorized', 'Email or password is incorrect.');
    return sessionFrom(data.user, data.session);
  }

  async refresh(refreshToken: string): Promise<AuthSession> {
    const { data, error } = await this.publicClient.auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data.user) throw new ApiError(401, 'Unauthorized', 'Your session has expired. Please sign in again.');
    return sessionFrom(data.user, data.session);
  }

  async forgotPassword(email: string): Promise<void> {
    await this.publicClient.auth.resetPasswordForEmail(email);
  }

  async verifyAccessToken(token: string): Promise<Identity> {
    const { data, error } = await this.publicClient.auth.getUser(token);
    if (error || !data.user) throw new ApiError(401, 'Unauthorized', 'The access token is invalid or expired.');
    const claims = tokenClaims(token);
    if (claims['sub'] !== data.user.id) throw new ApiError(401, 'Unauthorized', 'The access token is invalid or expired.');
    const metadata = claims['app_metadata'];
    const roleValue = typeof metadata === 'object' && metadata !== null && !Array.isArray(metadata)
      ? (metadata as Record<string, unknown>)['role']
      : undefined;
    if (roleValue !== 'staff' && roleValue !== 'admin') {
      throw new ApiError(403, 'Forbidden', 'The access token does not contain a valid role claim.');
    }
    return { id: data.user.id, email: data.user.email ?? null, role: roleValue };
  }

  async upload(path: string, data: Buffer, contentType: string): Promise<void> {
    const { error } = await this.serviceClient.storage.from(this.config.STORAGE_BUCKET).upload(path, data, {
      contentType,
      upsert: false,
    });
    if (error) throw new ApiError(500, 'Internal Server Error', 'The photo could not be stored.');
  }

  async createSignedUrl(path: string): Promise<string> {
    const { data, error } = await this.serviceClient.storage.from(this.config.STORAGE_BUCKET).createSignedUrl(path, 300);
    if (error || !data.signedUrl) throw new ApiError(500, 'Internal Server Error', 'The photo could not be made available.');
    return data.signedUrl;
  }
}
