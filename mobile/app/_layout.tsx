import { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/providers/AuthProvider';
import { ThemeProvider, useTheme } from '../src/providers/ThemeProvider';
import { LoadingState } from '../src/components/States';
import { StatusBar } from 'expo-status-bar';

function SessionGate() {
  const { loading, session } = useAuth();
  const { colors, theme } = useTheme();
  const segments = useSegments();
  const router = useRouter();
  const inAuthGroup = segments[0] === '(auth)';

  useEffect(() => {
    if (loading) return;
    if (!session && !inAuthGroup) router.replace('/login');
    if (session && inAuthGroup) router.replace('/(tabs)');
  }, [inAuthGroup, loading, router, session]);

  if (loading) return <LoadingState label="Getting things ready" />;
  return <><StatusBar style={theme === 'dark' ? 'light' : 'dark'} /><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }} /></>;
}

export default function RootLayout() {
  return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><ThemeProvider><AuthProvider><SessionGate /></AuthProvider></ThemeProvider></SafeAreaProvider></GestureHandlerRootView>;
}
