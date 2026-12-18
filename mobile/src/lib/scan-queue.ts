import type { ChecklistItem, QueuedScan } from './models';

export type QueueScanInput = {
  user_id: string;
  scan_id: string;
  qr_token: string;
  scanned_at: string;
  checklist: ChecklistItem[];
  photo_uri?: string | null;
};

export type ScanSyncResult =
  | { status: 'created' | 'duplicate' }
  | { status: 'rejected'; message: string };

export interface ScanQueueStore {
  insert(item: QueuedScan): Promise<void>;
  getAll(userId: string): Promise<QueuedScan[]>;
  claimUnowned(userId: string): Promise<void>;
  update(item: QueuedScan): Promise<void>;
  remove(scanId: string, userId: string): Promise<void>;
}

export function retryDelay(attempt: number): number {
  return Math.min(1000 * 2 ** Math.max(0, attempt - 1), 5 * 60 * 1000);
}

export class ScanQueue {
  constructor(private readonly store: ScanQueueStore, private readonly now: () => number = Date.now) {}

  async enqueue(input: QueueScanInput): Promise<QueuedScan> {
    const existing = (await this.store.getAll(input.user_id)).find((item) => item.scan_id === input.scan_id);
    if (existing) return existing;
    const item: QueuedScan = {
      user_id: input.user_id,
      scan_id: input.scan_id,
      qr_token: input.qr_token,
      scanned_at: input.scanned_at,
      checklist: input.checklist,
      photo_uri: input.photo_uri ?? null,
      status: 'pending',
      attempts: 0,
      retry_at: 0,
      error_message: null,
    };
    await this.store.insert(item);
    return item;
  }

  claimUnowned(userId: string): Promise<void> {
    return this.store.claimUnowned(userId);
  }

  list(userId: string): Promise<QueuedScan[]> {
    return this.store.getAll(userId);
  }

  async retry(scanId: string, userId: string): Promise<void> {
    const item = (await this.store.getAll(userId)).find((entry) => entry.scan_id === scanId);
    if (!item) return;
    await this.store.update({ ...item, status: 'pending', retry_at: 0, error_message: null });
  }

  async recordFailure(scanId: string, userId: string, message: string, permanent = false): Promise<void> {
    const item = (await this.store.getAll(userId)).find((entry) => entry.scan_id === scanId);
    if (!item) return;
    const attempts = item.attempts + 1;
    await this.store.update({
      ...item,
      attempts,
      retry_at: permanent ? Number.MAX_SAFE_INTEGER : this.now() + retryDelay(attempts),
      status: permanent ? 'attention' : 'pending',
      error_message: message,
    });
  }

  async complete(scanId: string, userId: string, result: ScanSyncResult, uploadPhoto: (uri: string) => Promise<void>): Promise<boolean> {
    const item = (await this.store.getAll(userId)).find((entry) => entry.scan_id === scanId);
    if (!item) return false;
    if (result.status === 'rejected') {
      await this.recordFailure(scanId, userId, result.message, true);
      return false;
    }
    if (item.photo_uri) {
      try {
        await uploadPhoto(item.photo_uri);
      } catch (error) {
        await this.recordFailure(scanId, userId, error instanceof Error ? error.message : 'The photo is still waiting to upload.');
        return false;
      }
    }
    await this.store.remove(scanId, userId);
    return true;
  }
}
