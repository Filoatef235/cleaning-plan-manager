import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from 'react-native';
import { Link } from 'expo-router';
import { ApiError } from '../../src/lib/api';
import { Button } from '../../src/components/Button';
import { Surface } from '../../src/components/Surface';
import { TextField } from '../../src/components/TextField';
import { useAuth } from '../../src/providers/AuthProvider';
import { spacing, typeScale, type ThemeColors } from '../../src/theme/tokens';
import { useThemeStyles } from '../../src/providers/ThemeProvider';

export default function ForgotPasswordScreen() {
  const styles = useThemeStyles(makeStyles);
  const { forgotPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError('');
    setBusy(true);
    try {
      await forgotPassword(email);
      Alert.alert('Request received', 'If an account exists for that email, password reset instructions will be sent.');
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : 'The request could not be completed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Text style={styles.eyebrow}>ACCOUNT RECOVERY</Text>
        <Text style={styles.title}>Reset your password.</Text>
        <Text style={styles.subtitle}>Enter your account email. We’ll send reset instructions if the account exists.</Text>
        <Surface style={styles.form}>
          <TextField label="Email address" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" textContentType="emailAddress" />
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <Button title="Send reset link" onPress={() => void submit()} loading={busy} />
        </Surface>
        <Link href="/login" asChild><Text style={styles.link}>Back to sign in</Text></Link>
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
