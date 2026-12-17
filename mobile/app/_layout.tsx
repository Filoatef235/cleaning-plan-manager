import { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/providers/AuthProvider';
import { LoadingState } from '../src/components/States';
import { colors } from '../src/theme/tokens';

function SessionGate() {
  const { loading, session } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const inAuthGroup = segments[0] === '(auth)';

  useEffect(() => {
    if (loading) return;
    if (!session && !inAuthGroup) router.replace('/login');
    if (session && inAuthGroup) router.replace('/(tabs)');
  }, [inAuthGroup, loading, router, session]);

  if (loading) return <LoadingState label="Getting things ready" />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }} />;
}

export default function RootLayout() {
  return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><AuthProvider><SessionGate /></AuthProvider></SafeAreaProvider></GestureHandlerRootView>;
}
