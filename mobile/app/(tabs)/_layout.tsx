import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/providers/ThemeProvider';
import { useOfflineSync } from '../../src/hooks/useOfflineSync';

const icons: Record<string, keyof typeof Ionicons.glyphMap> = { index: 'business-outline', scan: 'scan-outline', history: 'time-outline', profile: 'person-circle-outline' };

export default function TabsLayout() {
  const { pendingCount } = useOfflineSync();
  const { colors } = useTheme();
  return <Tabs screenOptions={({ route }) => ({ headerShown: false, tabBarActiveTintColor: colors.teal, tabBarInactiveTintColor: colors.muted, tabBarStyle: { height: 66, paddingTop: 8, paddingBottom: 8, backgroundColor: colors.surface, borderTopColor: colors.border }, tabBarLabelStyle: { fontSize: 11, fontWeight: '600' }, tabBarIcon: ({ color, size }) => <Ionicons name={icons[route.name] ?? 'ellipse-outline'} color={color as string} size={size} /> })}>
    <Tabs.Screen name="index" options={{ title: 'Rooms', tabBarBadge: pendingCount ? pendingCount : undefined }} />
    <Tabs.Screen name="scan" options={{ title: 'Scan' }} />
    <Tabs.Screen name="history" options={{ title: 'History' }} />
    <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
  </Tabs>;
}
