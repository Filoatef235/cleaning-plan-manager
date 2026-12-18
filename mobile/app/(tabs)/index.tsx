import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Badge } from '../../src/components/Badge';
import { Button } from '../../src/components/Button';
import { EmptyState, ErrorState, Skeleton } from '../../src/components/States';
import { Surface } from '../../src/components/Surface';
import { TextField } from '../../src/components/TextField';
import { Screen } from '../../src/components/Screen';
import { useOfflineSync } from '../../src/hooks/useOfflineSync';
import type { AssignedRoom } from '../../src/lib/models';
import { useAuth } from '../../src/providers/AuthProvider';
import { colors, radii, spacing, typeScale } from '../../src/theme/tokens';

type RoomResponse = { rooms: AssignedRoom[] };
const filters = ['all', 'due', 'done', 'overdue'] as const;

export default function RoomsScreen() {
  const { request } = useAuth();
  const { pendingCount, connected, syncing, syncNow, refreshItems } = useOfflineSync();
  const [rooms, setRooms] = useState<AssignedRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [floor, setFloor] = useState('all');
  const [status, setStatus] = useState<(typeof filters)[number]>('all');

  const load = useCallback(async () => {
    setError(null);
    try { const data = await request<RoomResponse>('/rooms/my'); setRooms(data.rooms); }
    catch (issue) { setError(issue instanceof Error ? issue.message : 'Please try again.'); }
    finally { setLoading(false); setRefreshing(false); }
  }, [request]);

  useFocusEffect(useCallback(() => {
    void load();
    void refreshItems();
  }, [load, refreshItems]));

  const syncAndReload = useCallback(async () => {
    await syncNow(true);
    await load();
    await refreshItems();
  }, [load, refreshItems, syncNow]);

  const floors = useMemo(() => ['all', ...new Set(rooms.map((room) => String(room.floor)))], [rooms]);
  const filtered = useMemo(() => rooms.filter((room) => room.name.toLowerCase().includes(query.toLowerCase()) && (floor === 'all' || String(room.floor) === floor) && (status === 'all' || room.status === status)), [floor, query, rooms, status]);

  return <Screen title="Today’s rooms" eyebrow="Your cleaning plan" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={colors.teal} />}>
    <Surface style={styles.summary}><View style={styles.summaryText}><Text style={styles.summaryLabel}>TODAY</Text><Text style={styles.summaryTitle}>{rooms.length} assigned {rooms.length === 1 ? 'room' : 'rooms'}</Text></View><View style={[styles.connection, { backgroundColor: connected ? colors.greenSoft : colors.amberSoft }]}><View style={[styles.dot, { backgroundColor: connected ? colors.green : colors.amber }]} /><Text style={styles.connectionText}>{connected ? 'Online' : 'Offline'}</Text></View></Surface>
    {pendingCount > 0 ? <Pressable accessibilityRole="button" onPress={() => void syncAndReload()} style={styles.pending}><View><Text style={styles.pendingTitle}>{pendingCount} scan{pendingCount === 1 ? '' : 's'} waiting to sync</Text><Text style={styles.pendingDetail}>{connected ? 'Tap to sync now' : 'They’ll sync when you reconnect'}</Text></View>{syncing ? <ActivityIndicator color={colors.teal} /> : <Text style={styles.pendingArrow}>→</Text>}</Pressable> : null}
    <TextField label="Search rooms" value={query} onChangeText={setQuery} placeholder="Try a room name" autoCapitalize="none" />
    {floors.length > 1 ? <View style={styles.chipRow}>{floors.map((value) => <Choice key={value} label={value === 'all' ? 'All floors' : `Floor ${value}`} selected={floor === value} onPress={() => setFloor(value)} />)}</View> : null}
    <View style={styles.chipRow}>{filters.map((value) => <Choice key={value} label={value[0].toUpperCase() + value.slice(1)} selected={status === value} onPress={() => setStatus(value)} />)}</View>
    {loading ? <View style={styles.list}>{[1, 2, 3].map((n) => <Skeleton key={n} height={118} />)}</View> : error ? <ErrorState message={error} onRetry={() => { setLoading(true); void load(); }} /> : filtered.length === 0 ? <EmptyState title={rooms.length ? 'No rooms match those filters' : 'No rooms assigned today'} detail={rooms.length ? 'Change the search or filters to see your plan.' : 'Your manager will assign rooms when the schedule is ready.'} action={rooms.length ? { label: 'Clear filters', onPress: () => { setQuery(''); setFloor('all'); setStatus('all'); } } : undefined} /> : <View style={styles.list}>{filtered.map((room) => <RoomCard key={room.schedule_id} room={room} />)}</View>}
    {pendingCount > 0 ? <Button title={syncing ? 'Syncing scans…' : 'Sync pending scans'} variant="secondary" loading={syncing} disabled={!connected} onPress={() => void syncAndReload()} /> : null}
  </Screen>;
}

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) { return <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.chip, selected && styles.chipSelected]}><Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text></Pressable>; }
function RoomCard({ room }: { room: AssignedRoom }) {
  const windowText = `${room.window.start.slice(0, 5)}–${room.window.end.slice(0, 5)}`;
  return <Surface style={styles.roomCard}><View style={styles.roomTop}><View style={styles.roomIcon}><Text style={styles.roomIconText}>⌂</Text></View><Badge label={room.status} tone={room.status} /></View><Text style={styles.roomName}>{room.name}</Text><Text style={styles.roomMeta}>Floor {room.floor}  ·  {windowText}</Text></Surface>;
}

const styles = StyleSheet.create({ summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing.lg }, summaryText: { gap: 3 }, summaryLabel: { color: colors.muted, fontSize: typeScale.xs, fontWeight: '700', letterSpacing: 1 }, summaryTitle: { color: colors.ink, fontSize: typeScale.lg, fontWeight: '700' }, connection: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 7, paddingHorizontal: 10, borderRadius: radii.pill }, dot: { width: 7, height: 7, borderRadius: 4 }, connectionText: { color: colors.ink, fontSize: typeScale.xs, fontWeight: '700' }, pending: { padding: spacing.lg, borderRadius: radii.md, backgroundColor: colors.tealSoft, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, pendingTitle: { color: colors.teal, fontWeight: '700' }, pendingDetail: { color: colors.muted, fontSize: typeScale.xs, marginTop: 3 }, pendingArrow: { color: colors.teal, fontSize: 24 }, chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }, chip: { borderWidth: 1, borderColor: colors.border, borderRadius: radii.pill, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.surface }, chipSelected: { borderColor: colors.teal, backgroundColor: colors.teal }, chipText: { color: colors.muted, fontSize: typeScale.xs, fontWeight: '600' }, chipTextSelected: { color: colors.white }, list: { gap: spacing.md }, roomCard: { padding: spacing.lg, gap: spacing.xs }, roomTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.xs }, roomIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: colors.tealSoft, alignItems: 'center', justifyContent: 'center' }, roomIconText: { color: colors.teal, fontSize: 24, fontWeight: '600' }, roomName: { color: colors.ink, fontSize: typeScale.lg, fontWeight: '700' }, roomMeta: { color: colors.muted, fontSize: typeScale.sm } });
