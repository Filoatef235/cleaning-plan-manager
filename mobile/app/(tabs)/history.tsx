import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Badge } from '../../src/components/Badge';
import { Button } from '../../src/components/Button';
import { EmptyState, ErrorState, Skeleton } from '../../src/components/States';
import { Surface } from '../../src/components/Surface';
import { Screen } from '../../src/components/Screen';
import { useOfflineSync } from '../../src/hooks/useOfflineSync';
import type { Page, ScanRecord } from '../../src/lib/models';
import { useAuth } from '../../src/providers/AuthProvider';
import { spacing, typeScale, type ThemeColors } from '../../src/theme/tokens';
import { useTheme, useThemeStyles } from '../../src/providers/ThemeProvider';

export default function HistoryScreen() {
  const { colors } = useTheme();
  const styles = useThemeStyles(makeStyles);
  const { request } = useAuth();
  const { items: pending, refreshItems, queue: pendingQueue } = useOfflineSync();
  const [records, setRecords] = useState<ScanRecord[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [moreLoading, setMoreLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (nextPage = 1, append = false) => {
    setError(null);
    try {
      const data = await request<Page<ScanRecord>>(`/scans/my?page=${nextPage}&limit=20`);
      setRecords((current) => append ? [...current, ...data.items] : data.items);
      setPage(data.page);
      setTotal(data.total);
    } catch (issue) { setError(issue instanceof Error ? issue.message : 'Please try again.'); }
    finally { setLoading(false); setRefreshing(false); setMoreLoading(false); }
  }, [request]);

  useEffect(() => { void load(); void refreshItems(); }, [load, refreshItems]);
  const pendingVersion = JSON.stringify(pending.map((item) => [item.scan_id, item.status, item.attempts, item.error_message]));
  useEffect(() => { void load(); }, [load, pendingVersion]);
  const pendingOrdered = [...pending].sort((a, b) => b.scanned_at.localeCompare(a.scanned_at));

  return <Screen title="Scan history" eyebrow="Your activity" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); void refreshItems(); }} tintColor={colors.teal} />}>
    {pendingOrdered.length ? <><Text style={styles.sectionTitle}>Waiting to sync</Text>{pendingOrdered.map((item) => <Surface key={item.scan_id} style={styles.record}><View style={styles.recordTop}><Text style={styles.roomName}>Room scan</Text><Badge label={item.status === 'attention' ? 'Needs attention' : 'Pending'} tone={item.status === 'attention' ? 'overdue' : 'pending'} /></View><Text style={styles.meta}>{new Date(item.scanned_at).toLocaleString()}</Text>{item.error_message ? <Text style={styles.errorText}>{item.error_message}</Text> : null}{item.status === 'attention' || item.error_message ? <Button title="Retry sync" variant="secondary" onPress={async () => { await pendingQueue.retry(item.scan_id, item.user_id); await refreshItems(); }} /> : null}</Surface>)}</> : null}
    <Text style={styles.sectionTitle}>Completed scans</Text>
    {loading ? <View style={styles.list}>{[1, 2].map((n) => <Skeleton key={n} height={98} />)}</View> : error ? <ErrorState message={error} onRetry={() => { setLoading(true); void load(); }} /> : records.length === 0 && pendingOrdered.length === 0 ? <EmptyState title="No scans yet" detail="Your completed room scans will appear here." /> : records.length === 0 ? null : <View style={styles.list}>{records.map((record) => <Surface key={record.id} style={styles.record}><View style={styles.recordTop}><Text style={styles.roomName}>{record.room_name}</Text><Badge label={`Floor ${record.floor}`} tone="neutral" /></View><Text style={styles.meta}>Scanned {new Date(record.scanned_at).toLocaleString()}</Text><Text style={styles.meta}>By {record.staff_name}</Text></Surface>)}</View>}
    {!loading && !error && records.length < total ? <Button title={moreLoading ? 'Loading…' : 'Load more'} variant="secondary" loading={moreLoading} onPress={() => { setMoreLoading(true); void load(page + 1, true); }} /> : null}
    <Pressable accessibilityRole="button" onPress={() => { setRefreshing(true); void load(); void refreshItems(); }} style={styles.refresh}><Text style={styles.refreshText}>Refresh history</Text></Pressable>
  </Screen>;
}

function makeStyles(colors: ThemeColors) { return StyleSheet.create({ sectionTitle: { color: colors.ink, fontSize: typeScale.md, fontWeight: '700', marginTop: spacing.sm }, list: { gap: spacing.md }, record: { padding: spacing.lg, gap: spacing.xs }, recordTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, roomName: { color: colors.ink, fontWeight: '700', fontSize: typeScale.md }, meta: { color: colors.muted, fontSize: typeScale.xs }, errorText: { color: colors.red, fontSize: typeScale.xs }, refresh: { alignItems: 'center', padding: spacing.md }, refreshText: { color: colors.teal, fontWeight: '700' } }); }
