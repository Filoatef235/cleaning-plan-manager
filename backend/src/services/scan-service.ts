import { ApiError } from '../lib/errors.js';
import { translateDatabaseError } from '../lib/database-errors.js';
import type { ApiRepository, ScanInput } from './contracts.js';

export async function recordScan(repository: ApiRepository, input: ScanInput, userId: string, now = new Date()) {
  if (Date.parse(input.scanned_at) > now.getTime() + 5 * 60 * 1000) {
    throw new ApiError(400, 'Bad Request', 'The scan time is too far in the future.');
  }
  try {
    return await repository.recordScan(input, userId);
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && 'message' in error
      && (error as { code?: unknown }).code === '42501'
      && (error as { message?: unknown }).message === 'staff_not_assigned_to_room') {
      const room = await repository.getRoomByQrToken(input.qr_token);
      throw new ApiError(403, 'Forbidden', room
        ? `You are not assigned to ${room.name}.`
        : 'You are not assigned to this room.');
    }
    throw translateDatabaseError(error) ?? error;
  }
}

export async function syncScans(repository: ApiRepository, scans: ScanInput[], userId: string, now = new Date()) {
  const results = await Promise.all(scans.map(async (scan) => {
    try {
      const result = await recordScan(repository, scan, userId, now);
      return {
        scan_id: scan.scan_id,
        status: result.created ? 'created' as const : 'duplicate' as const,
        scan: result.scan,
        audit_hash: result.audit_hash,
      };
    } catch (error) {
      const apiError = error instanceof ApiError ? error : translateDatabaseError(error);
      return {
        scan_id: scan.scan_id,
        status: 'rejected' as const,
        error: apiError
          ? { statusCode: apiError.statusCode, error: apiError.error, message: apiError.message }
          : { statusCode: 500, error: 'Internal Server Error', message: 'This scan could not be synchronized.' },
      };
    }
  }));
  return { results };
}
