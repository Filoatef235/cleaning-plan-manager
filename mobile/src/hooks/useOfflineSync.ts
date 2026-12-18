import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';
import type { QueuedScan } from '../lib/models';
import { ScanQueue } from '../lib/scan-queue';
import { SQLiteScanQueueStore } from '../lib/sqlite-scan-queue';
import { useAuth } from '../providers/AuthProvider';

const queue = new ScanQueue(new SQLiteScanQueueStore());
const queueListeners = new Set<() => void>();

function notifyQueueChanged() {
  for (const listener of queueListeners) listener();
}

type SyncPayload = { results: Array<{ scan_id: string; status: 'created' | 'duplicate' | 'rejected'; error?: { message: string } }> };

async function uploadScanPhoto(scan: QueuedScan, uri: string, uploadPhoto: ReturnType<typeof useAuth>['uploadPhoto']): Promise<void> {
  const extension = uri.split('.').pop()?.toLowerCase() ?? 'jpg';
  const mimeType = extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : 'image/jpeg';
  await uploadPhoto(`/scans/${scan.scan_id}/photo`, uri, mimeType);
}

export function useOfflineSync() {
  const { request, session, uploadPhoto } = useAuth();
  const [items, setItems] = useState<QueuedScan[]>([]);
  const [connected, setConnected] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const lock = useRef(false);

  const loadItems = useCallback(async () => {
    if (!session?.user_id) {
      setItems([]);
      return;
    }
    await queue.claimUnowned(session.user_id);
    setItems(await queue.list(session.user_id));
  }, [session?.user_id]);

  const refreshItems = useCallback(async () => {
    await loadItems();
    notifyQueueChanged();
  }, [loadItems]);

  const syncNow = useCallback(async (force = false) => {
    if (!session?.access_token || !session.user_id || lock.current || !connected) return;
    lock.current = true;
    setSyncing(true);
    try {
      const now = Date.now();
      const ready = (await queue.list(session.user_id)).filter((item) => item.status === 'pending' && (force || item.retry_at <= now));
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
              await queue.complete(result.scan_id, session.user_id, { status: 'rejected', message: result.error?.message ?? 'This scan needs attention.' }, async () => undefined);
            } else {
              await queue.complete(result.scan_id, session.user_id, { status: result.status }, async (uri) => {
                await uploadScanPhoto(item, uri, uploadPhoto);
              });
            }
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Sync will retry when the connection is ready.';
          await Promise.all(ready.map((item) => queue.recordFailure(item.scan_id, session.user_id, message)));
        }
      }
      await refreshItems();
    } finally {
      lock.current = false;
      setSyncing(false);
    }
  }, [connected, refreshItems, request, session, uploadPhoto]);

  const visibleItems = useMemo(() => items.filter((item) => item.user_id === session?.user_id), [items, session?.user_id]);

  useEffect(() => {
    const updateItems = () => { void loadItems(); };
    queueListeners.add(updateItems);
    void refreshItems();
    const unsubscribe = NetInfo.addEventListener((state) => {
      setConnected(state.isConnected === true && state.isInternetReachable !== false);
    });
    return () => {
      queueListeners.delete(updateItems);
      unsubscribe();
    };
  }, [loadItems, refreshItems]);

  useEffect(() => {
    if (connected && visibleItems.some((item) => item.status === 'pending' && item.retry_at <= Date.now())) void syncNow();
  }, [connected, syncNow, visibleItems]);

  useEffect(() => {
    const next = visibleItems.filter((item) => item.status === 'pending' && item.retry_at > Date.now()).reduce((time, item) => Math.min(time, item.retry_at), Number.MAX_SAFE_INTEGER);
    if (next === Number.MAX_SAFE_INTEGER) return;
    const timer = setTimeout(() => void syncNow(), Math.max(1000, next - Date.now()));
    return () => clearTimeout(timer);
  }, [syncNow, visibleItems]);

  return { items: visibleItems, pendingCount: visibleItems.length, connected, syncing, syncNow, refreshItems, queue };
}
