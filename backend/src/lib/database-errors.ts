import { ApiError } from './errors.js';

export function translateDatabaseError(error: unknown): ApiError | null {
  if (typeof error !== 'object' || error === null || !('code' in error)) return null;
  const code = (error as { code?: unknown }).code;
  const message = (error as { message?: unknown }).message;
  const constraint = (error as { constraint?: unknown }).constraint;
  if (code === '23505' && constraint === 'cleaning_schedules_no_exact_active_duplicates_idx') {
    return new ApiError(409, 'Conflict', 'This schedule already exists.');
  }
  if (code === '23505') return new ApiError(409, 'Conflict', 'A record with these values already exists.');
  if (code === '23503') return new ApiError(400, 'Bad Request', 'A referenced room or staff profile does not exist.');
  if (code === '23514' || code === '22023') return new ApiError(400, 'Bad Request', 'The supplied data is invalid.');
  if (code === '42501') return new ApiError(403, 'Forbidden', message === 'staff_not_assigned_to_room' ? 'You are not assigned to this room.' : 'This action is not permitted.');
  if (code === 'P0001' && message === 'unknown_or_inactive_qr_token') return new ApiError(400, 'Bad Request', 'The QR code is unknown or belongs to an inactive room.');
  if (code === 'P0001' && message === 'scan_id_conflict') return new ApiError(409, 'Conflict', 'This scan ID belongs to a different staff member.');
  return null;
}
