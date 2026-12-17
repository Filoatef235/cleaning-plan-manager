import { useCallback, useEffect, useRef, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { apiRequest } from '../lib/api';
import type { QueuedScan } from '../lib/models';
import { ScanQueue } from '../lib/scan-queue';
import { SQLiteScanQueueStore } from '../lib/sqlite-scan-queue';
import { useAuth } from '../providers/AuthProvider';

const queue = new ScanQueue(new SQLiteScanQueueStore());

type SyncPayload = { results: Array<{ scan_id: string; status: 'created' | 'duplicate' | 'rejected'; error?: { message: string } }> };

async function uploadPhoto(scan: QueuedScan, uri: string, request: ReturnType<typeof useAuth>['request']): Promise<void> {
  const extension = uri.split('.').pop()?.toLowerCase() ?? 'jpg';
  const mimeType = extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : 'image/jpeg';
  const form = new FormData();
  form.append('photo', { uri, name: `${scan.scan_id}.${extension}`, type: mimeType } as unknown as Blob);
  await request(`/scans/${scan.scan_id}/photo`, { method: 'POST', body: form });
}

export function useOfflineSync() {
  const { request, session } = useAuth();
  const [items, setItems] = useState<QueuedScan[]>([]);
  const [connected, setConnected] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const lock = useRef(false);

  const refreshItems = useCallback(async () => {
    setItems(await queue.list());
  }, []);

  const syncNow = useCallback(async () => {
    if (!session?.access_token || lock.current || !connected) return;
    lock.current = true;
    setSyncing(true);
    try {
      const now = Date.now();
      const ready = (await queue.list()).filter((item) => item.status === 'pending' && item.retry_at <= now);
      if (ready.length) {
        try {
          const response = await request<SyncPayload>('/scans/sync', {
            method: 'POST',
            body: { scans: ready.map(({ scan_id, qr_token, scanned_at, checklist }) => ({ scan_id, qr_token, scanned_at, checklist })) },
          });
          for (const result of response.results) {
            const item = ready.find((entry) => entry.scan_id === result.scan_id);
            if (!item) continue;
            if (result.status === 'rejected') {
              await queue.complete(result.scan_id, { status: 'rejected', message: result.error?.message ?? 'This scan needs attention.' }, async () => undefined);
            } else {
              await queue.complete(result.scan_id, { status: result.status }, async (uri) => {
                await uploadPhoto(item, uri, request);
              });
            }
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Sync will retry when the connection is ready.';
          await Promise.all(ready.map((item) => queue.recordFailure(item.scan_id, message)));
        }
      }
      await refreshItems();
    } finally {
      lock.current = false;
      setSyncing(false);
    }
  }, [connected, refreshItems, request, session]);

  useEffect(() => {
    void refreshItems();
    const unsubscribe = NetInfo.addEventListener((state) => {
      setConnected(state.isConnected === true && state.isInternetReachable !== false);
    });
    return unsubscribe;
  }, [refreshItems]);

  useEffect(() => {
    if (connected && items.some((item) => item.status === 'pending' && item.retry_at <= Date.now())) void syncNow();
  }, [connected, items, syncNow]);

  useEffect(() => {
    const next = items.filter((item) => item.status === 'pending' && item.retry_at > Date.now()).reduce((time, item) => Math.min(time, item.retry_at), Number.MAX_SAFE_INTEGER);
    if (next === Number.MAX_SAFE_INTEGER) return;
    const timer = setTimeout(() => void syncNow(), Math.max(1000, next - Date.now()));
    return () => clearTimeout(timer);
  }, [items, syncNow]);

  return { items, pendingCount: items.length, connected, syncing, syncNow, refreshItems, queue };
}
