import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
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
import { radii, spacing, typeScale, type ThemeColors } from '../../src/theme/tokens';
import { useTheme, useThemeStyles } from '../../src/providers/ThemeProvider';
import { ThemeToggleButton } from '../../src/components/ThemeSelector';
import { registerPushDevice } from '../../src/lib/push-notifications';

type RoomResponse = { rooms: AssignedRoom[] };
const filters = ['all', 'due', 'done', 'overdue'] as const;

export default function RoomsScreen() {
  const { colors } = useTheme();
  const styles = useThemeStyles(makeStyles);
  const { request, session } = useAuth();
  const { pendingCount, connected, syncing, syncNow, refreshItems } = useOfflineSync();
  const [rooms, setRooms] = useState<AssignedRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pushMessage, setPushMessage] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [floor, setFloor] = useState('all');
  const [status, setStatus] = useState<(typeof filters)[number]>('all');
  const requestInFlight = useRef(false);
  const hasLoaded = useRef(false);

  const load = useCallback(async (background = false) => {
    if (requestInFlight.current) {
      if (!background) setRefreshing(false);
      return;
    }
    requestInFlight.current = true;
    if (!background) setError(null);
    try {
      const data = await request<RoomResponse>('/rooms/my');
      setRooms(data.rooms);
      setError(null);
      hasLoaded.current = true;
    }
    catch (issue) {
      if (!background || !hasLoaded.current) setError(issue instanceof Error ? issue.message : 'Please try again.');
    }
    finally {
      requestInFlight.current = false;
      setLoading(false);
      if (!background) setRefreshing(false);
    }
  }, [request]);

  useFocusEffect(useCallback(() => {
    void load();
    void refreshItems();
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') void load(true);
    }, 5000);
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load(true);
    });
    return () => {
      clearInterval(interval);
      appStateSubscription.remove();
    };
  }, [load, refreshItems]));

  const syncAndReload = useCallback(async () => {
    await syncNow(true);
    await load();
    await refreshItems();
  }, [load, refreshItems, syncNow]);

  const enableAlerts = useCallback(async () => {
    if (!session?.access_token) return;
    setPushBusy(true);
    setPushMessage(null);
    try {
      await registerPushDevice(session.access_token, true);
      setPushMessage('Overdue alerts are enabled on this device.');
    } catch (issue) {
      setPushMessage(issue instanceof Error ? issue.message : 'Could not enable overdue alerts.');
    } finally { setPushBusy(false); }
  }, [session?.access_token]);

  const floors = useMemo(() => ['all', ...new Set(rooms.map((room) => String(room.floor)))], [rooms]);
  const filtered = useMemo(() => rooms.filter((room) => room.name.toLowerCase().includes(query.toLowerCase()) && (floor === 'all' || String(room.floor) === floor) && (status === 'all' || room.status === status)), [floor, query, rooms, status]);

  return <Screen title="Today’s rooms" eyebrow="Your cleaning plan" headerRight={<ThemeToggleButton />} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={colors.teal} />}>
    <Surface style={styles.summary}><View style={styles.summaryText}><Text style={styles.summaryLabel}>TODAY</Text><Text style={styles.summaryTitle}>{rooms.length} assigned {rooms.length === 1 ? 'room' : 'rooms'}</Text></View><View style={[styles.connection, { backgroundColor: connected ? colors.greenSoft : colors.amberSoft }]}><View style={[styles.dot, { backgroundColor: connected ? colors.green : colors.amber }]} /><Text style={styles.connectionText}>{connected ? 'Online' : 'Offline'}</Text></View></Surface>
    {pendingCount > 0 ? <Pressable accessibilityRole="button" onPress={() => void syncAndReload()} style={styles.pending}><View><Text style={styles.pendingTitle}>{pendingCount} scan{pendingCount === 1 ? '' : 's'} waiting to sync</Text><Text style={styles.pendingDetail}>{connected ? 'Tap to sync now' : 'They’ll sync when you reconnect'}</Text></View>{syncing ? <ActivityIndicator color={colors.teal} /> : <Text style={styles.pendingArrow}>→</Text>}</Pressable> : null}
    <Surface style={styles.alertCard}><View style={styles.alertCopy}><Text style={styles.alertTitle}>Overdue room alerts</Text><Text style={styles.alertDetail}>{pushMessage ?? 'Get a phone notification when an assigned room passes its scheduled time. Remote alerts require the Android development build.'}</Text></View><Button title={pushBusy ? 'Enabling…' : 'Enable alerts'} variant="secondary" loading={pushBusy} disabled={pushBusy} onPress={() => void enableAlerts()} /></Surface>
    <TextField label="Search rooms" value={query} onChangeText={setQuery} placeholder="Try a room name" autoCapitalize="none" />
    {floors.length > 1 ? <View style={styles.chipRow}>{floors.map((value) => <Choice key={value} label={value === 'all' ? 'All floors' : `Floor ${value}`} selected={floor === value} onPress={() => setFloor(value)} />)}</View> : null}
    <View style={styles.chipRow}>{filters.map((value) => <Choice key={value} label={value[0].toUpperCase() + value.slice(1)} selected={status === value} onPress={() => setStatus(value)} />)}</View>
    {loading ? <View style={styles.list}>{[1, 2, 3].map((n) => <Skeleton key={n} height={118} />)}</View> : error ? <ErrorState message={error} onRetry={() => { setLoading(true); void load(); }} /> : filtered.length === 0 ? <EmptyState title={rooms.length ? 'No rooms match those filters' : 'No rooms assigned today'} detail={rooms.length ? 'Change the search or filters to see your plan.' : 'Your manager will assign rooms when the schedule is ready.'} action={rooms.length ? { label: 'Clear filters', onPress: () => { setQuery(''); setFloor('all'); setStatus('all'); } } : undefined} /> : <View style={styles.list}>{filtered.map((room) => <RoomCard key={room.schedule_id} room={room} />)}</View>}
    {pendingCount > 0 ? <Button title={syncing ? 'Syncing scans…' : 'Sync pending scans'} variant="secondary" loading={syncing} disabled={!connected} onPress={() => void syncAndReload()} /> : null}
  </Screen>;
}

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) { const styles = useThemeStyles(makeStyles); return <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.chip, selected && styles.chipSelected]}><Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text></Pressable>; }
function RoomCard({ room }: { room: AssignedRoom }) {
  const styles = useThemeStyles(makeStyles);
  const windowText = `${room.window.start.slice(0, 5)}–${room.window.end.slice(0, 5)}`;
  return <Surface style={styles.roomCard}><View style={styles.roomTop}><View style={styles.roomIcon}><Text style={styles.roomIconText}>⌂</Text></View><Badge label={room.status} tone={room.status} /></View><Text style={styles.roomName}>{room.name}</Text><Text style={styles.roomMeta}>Floor {room.floor}  ·  {windowText}</Text></Surface>;
}

function makeStyles(colors: ThemeColors) { return StyleSheet.create({ summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing.lg }, summaryText: { gap: 3 }, summaryLabel: { color: colors.muted, fontSize: typeScale.xs, fontWeight: '700', letterSpacing: 1 }, summaryTitle: { color: colors.ink, fontSize: typeScale.lg, fontWeight: '700' }, connection: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 7, paddingHorizontal: 10, borderRadius: radii.pill }, dot: { width: 7, height: 7, borderRadius: 4 }, connectionText: { color: colors.ink, fontSize: typeScale.xs, fontWeight: '700' }, pending: { padding: spacing.lg, borderRadius: radii.md, backgroundColor: colors.tealSoft, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, pendingTitle: { color: colors.teal, fontWeight: '700' }, pendingDetail: { color: colors.muted, fontSize: typeScale.xs, marginTop: 3 }, pendingArrow: { color: colors.teal, fontSize: 24 }, alertCard: { padding: spacing.lg, gap: spacing.md }, alertCopy: { gap: spacing.xs }, alertTitle: { color: colors.ink, fontSize: typeScale.md, fontWeight: '700' }, alertDetail: { color: colors.muted, fontSize: typeScale.sm, lineHeight: 21 }, chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }, chip: { borderWidth: 1, borderColor: colors.border, borderRadius: radii.pill, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.surface }, chipSelected: { borderColor: colors.tealStrong, backgroundColor: colors.tealStrong }, chipText: { color: colors.muted, fontSize: typeScale.xs, fontWeight: '600' }, chipTextSelected: { color: colors.white }, list: { gap: spacing.md }, roomCard: { padding: spacing.lg, gap: spacing.xs }, roomTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.xs }, roomIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: colors.tealSoft, alignItems: 'center', justifyContent: 'center' }, roomIconText: { color: colors.teal, fontSize: 24, fontWeight: '600' }, roomName: { color: colors.ink, fontSize: typeScale.lg, fontWeight: '700' }, roomMeta: { color: colors.muted, fontSize: typeScale.sm } }); }
