import { createClient } from '@supabase/supabase-js';
import { getCurrentAccessToken, getStoredSession } from './api';
import type { Scan } from './types';

export type ScanFeedStatus = 'connecting' | 'connected' | 'disconnected' | 'disabled';

export function subscribeToScanFeed(onScan: (scan: Pick<Scan, 'id' | 'room_id' | 'user_id' | 'scanned_at' | 'synced_at'>) => void, onStatus: (status: ScanFeedStatus) => void): () => void {
  const url = import.meta.env['VITE_SUPABASE_URL'];
  const anonKey = import.meta.env['VITE_SUPABASE_ANON_KEY'];
  const session = getStoredSession();
  if (!url || !anonKey || !session?.access_token) {
    onStatus('disabled');
    return () => undefined;
  }

  onStatus('connecting');
  const supabase = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
  });
  let closed = false;
  let channel: ReturnType<typeof supabase.channel> | null = null;
  const tokenRefresh = window.setInterval(() => {
    void getCurrentAccessToken().then((token) => supabase.realtime.setAuth(token)).catch(() => onStatus('disconnected'));
  }, 30000);
  void supabase.realtime.setAuth(session.access_token).then(() => {
    if (closed) return;
    channel = supabase
      .channel(`admin-scan-feed-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'scans' }, (payload) => {
        onScan(payload.new as Pick<Scan, 'id' | 'room_id' | 'user_id' | 'scanned_at' | 'synced_at'>);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') onStatus('connected');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') onStatus('disconnected');
        else onStatus('connecting');
      });
  }).catch(() => onStatus('disconnected'));

  return () => {
    closed = true;
    window.clearInterval(tokenRefresh);
    if (channel) void supabase.removeChannel(channel);
    else supabase.realtime.disconnect();
  };
}
