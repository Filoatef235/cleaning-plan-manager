import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { ApiError } from '../../src/lib/api';
import { Button } from '../../src/components/Button';
import { Surface } from '../../src/components/Surface';
import { TextField } from '../../src/components/TextField';
import { useAuth } from '../../src/providers/AuthProvider';
import { spacing, typeScale, type ThemeColors } from '../../src/theme/tokens';
import { useThemeStyles } from '../../src/providers/ThemeProvider';

export default function RegisterScreen() {
  const styles = useThemeStyles(makeStyles);
  const { register } = useAuth();
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError('');
    setBusy(true);
    try {
      const hasSession = await register(name, email, password);
      if (hasSession) router.replace('/(tabs)');
      else {
        Alert.alert('Check your email', 'Confirm your account, then sign in.');
        router.replace({ pathname: '/login', params: { notice: 'Check your inbox to confirm your account, then sign in.' } });
      }
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : reason instanceof Error ? reason.message : 'Registration could not be completed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Text style={styles.eyebrow}>CLEANING TEAM</Text>
        <Text style={styles.title}>Create your account.</Text>
        <Text style={styles.subtitle}>Your supervisor can assign rooms after you join.</Text>
        <Surface style={styles.form}>
          <TextField label="Full name" value={name} onChangeText={setName} autoCapitalize="words" textContentType="name" />
          <TextField label="Email address" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
          <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" textContentType="newPassword" helper="Use at least 8 characters." />
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <Button title="Create account" onPress={() => void submit()} loading={busy} />
        </Surface>
        <Link href="/login" asChild><Text style={styles.link}>Already have an account? Sign in</Text></Link>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function makeStyles(colors: ThemeColors) { return StyleSheet.create({
  flex: { flex: 1 },
  page: { flexGrow: 1, justifyContent: 'center', gap: spacing.lg, padding: spacing.xl },
  eyebrow: { color: colors.teal, fontSize: typeScale.xs, fontWeight: '800', letterSpacing: 1.4 },
  title: { color: colors.ink, fontSize: typeScale.title, fontWeight: '800' },
  subtitle: { color: colors.muted, fontSize: typeScale.md, lineHeight: 23 },
  form: { gap: spacing.lg, padding: spacing.xl, marginTop: spacing.md },
  error: { color: colors.red, fontSize: typeScale.sm },
  link: { color: colors.teal, fontSize: typeScale.sm, fontWeight: '700', textAlign: 'center', padding: spacing.md },
}); }
