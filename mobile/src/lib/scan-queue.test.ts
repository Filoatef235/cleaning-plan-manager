import { ScanQueue, retryDelay, type ScanQueueStore } from './scan-queue';
import type { QueuedScan } from './models';

class MemoryScanStore implements ScanQueueStore {
  private items = new Map<string, QueuedScan>();
  async insert(item: QueuedScan) { this.items.set(item.scan_id, item); }
  async getAll(userId: string) { return [...this.items.values()].filter((item) => item.user_id === userId); }
  async claimUnowned() {}
  async update(item: QueuedScan) { this.items.set(item.scan_id, item); }
  async remove(scanId: string, userId: string) { if (this.items.get(scanId)?.user_id === userId) this.items.delete(scanId); }
}

const input = { user_id: 'staff-1', scan_id: 'scan-1', qr_token: 'room-token-1234567890123456', scanned_at: '2026-12-18T10:00:00.000Z', checklist: [{ item: 'Floor cleaned', clean: true }], photo_uri: null };

describe('ScanQueue', () => {
  it('persists enqueued scans and restores them through a new queue instance', async () => {
    const store = new MemoryScanStore();
    const firstProcess = new ScanQueue(store);
    await firstProcess.enqueue(input);
    const restartedProcess = new ScanQueue(store);
    await expect(restartedProcess.list(input.user_id)).resolves.toMatchObject([{ scan_id: input.scan_id, status: 'pending', checklist: input.checklist }]);
  });

  it('removes a scan only after the server accepts it', async () => {
    const store = new MemoryScanStore();
    const queue = new ScanQueue(store);
    await queue.enqueue({ ...input, photo_uri: 'file:///proof.jpg' });
    const upload = jest.fn().mockRejectedValue(new Error('Upload interrupted'));
    await expect(queue.complete(input.scan_id, input.user_id, { status: 'created' }, upload)).resolves.toBe(false);
    await expect(queue.list(input.user_id)).resolves.toMatchObject([{ scan_id: input.scan_id, status: 'pending', attempts: 1, error_message: 'Upload interrupted' }]);
    await expect(queue.complete(input.scan_id, input.user_id, { status: 'duplicate' }, jest.fn().mockResolvedValue(undefined))).resolves.toBe(true);
    await expect(queue.list(input.user_id)).resolves.toEqual([]);
  });

  it('keeps server-rejected scans for attention and applies capped exponential backoff', async () => {
    const store = new MemoryScanStore();
    const queue = new ScanQueue(store, () => 1000);
    await queue.enqueue(input);
    await expect(queue.complete(input.scan_id, input.user_id, { status: 'rejected', message: 'Room is not assigned to you.' }, jest.fn())).resolves.toBe(false);
    await expect(queue.list(input.user_id)).resolves.toMatchObject([{ status: 'attention', retry_at: Number.MAX_SAFE_INTEGER, error_message: 'Room is not assigned to you.' }]);
    expect(retryDelay(1)).toBe(1000);
    expect(retryDelay(4)).toBe(8000);
    expect(retryDelay(20)).toBe(5 * 60 * 1000);
  });

  it('moves an attention scan back to pending for a corrected retry', async () => {
    const store = new MemoryScanStore();
    const queue = new ScanQueue(store);
    await queue.enqueue(input);
    await queue.complete(input.scan_id, input.user_id, { status: 'rejected', message: 'The supplied data is invalid.' }, jest.fn());
    await queue.retry(input.scan_id, input.user_id);
    await expect(queue.list(input.user_id)).resolves.toMatchObject([{ status: 'pending', retry_at: 0, error_message: null }]);
  });
});
