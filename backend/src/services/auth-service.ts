import { ApiError } from '../lib/errors.js';
import type { ApiRepository, AuthGateway } from './contracts.js';

export async function getCurrentProfile(repository: ApiRepository, identity: { id: string; email: string | null }) {
  const profile = await repository.getProfile(identity.id);
  if (!profile) throw new ApiError(404, 'Not Found', 'Profile was not found.');
  return { ...profile, email: identity.email };
}

export async function requestPasswordReset(auth: AuthGateway, email: string): Promise<void> {
  try {
    await auth.forgotPassword(email);
  } catch {
    return;
  }
}
