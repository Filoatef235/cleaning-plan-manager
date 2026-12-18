import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { ApiError } from '../../src/lib/api';
import { Button } from '../../src/components/Button';
import { Surface } from '../../src/components/Surface';
import { TextField } from '../../src/components/TextField';
import { useAuth } from '../../src/providers/AuthProvider';
import { spacing, typeScale, type ThemeColors } from '../../src/theme/tokens';
import { useThemeStyles } from '../../src/providers/ThemeProvider';
import { ThemeSelector } from '../../src/components/ThemeSelector';

export default function LoginScreen() {
  const styles = useThemeStyles(makeStyles);
  const { signIn } = useAuth();
  const router = useRouter();
  const { notice } = useLocalSearchParams<{ notice?: string }>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError('');
    setBusy(true);
    try {
      await signIn(email, password);
      router.replace('/(tabs)');
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : reason instanceof Error ? reason.message : 'Sign in could not be completed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <View style={styles.brandRow}><View style={styles.brandIdentity}><View style={styles.brandMark}><Text style={styles.brandGlyph}>C</Text></View><Text style={styles.brandName}>CleanPlan</Text></View><ThemeSelector /></View>
        <View style={styles.intro}><Text style={styles.eyebrow}>ORDERKING EGYPT · CAIRO</Text><Text style={styles.title}>A cleaner shift starts here.</Text><Text style={styles.subtitle}>Sign in to see your rooms and keep every clean on record.</Text></View>
        <Surface style={styles.form}>
          {notice ? <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text> : null}
          <TextField label="Email address" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" returnKeyType="next" />
          <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" textContentType="password" onSubmitEditing={() => void submit()} />
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <Button title="Sign in" onPress={() => void submit()} loading={busy} />
          <Link href="/forgot-password" asChild><Text style={styles.link}>Forgot password?</Text></Link>
        </Surface>
        <View style={styles.footer}><Text style={styles.footerText}>New to the team?</Text><Link href="/register" asChild><Text style={styles.link}>Create an account</Text></Link></View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function makeStyles(colors: ThemeColors) { return StyleSheet.create({
  flex: { flex: 1 },
  page: { flexGrow: 1, justifyContent: 'center', gap: spacing.xxl, paddingHorizontal: spacing.xl, paddingTop: spacing.xxl, paddingBottom: spacing.xxxl },
  brandRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  brandIdentity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  brandMark: { width: 42, height: 42, borderRadius: 14, backgroundColor: colors.tealStrong, alignItems: 'center', justifyContent: 'center' },
  brandGlyph: { color: colors.white, fontSize: typeScale.xl, fontWeight: '800' },
  brandName: { color: colors.ink, fontSize: typeScale.lg, fontWeight: '800', letterSpacing: 0.3 },
  intro: { gap: spacing.md },
  eyebrow: { color: colors.teal, fontSize: typeScale.xs, fontWeight: '800', letterSpacing: 1.4 },
  title: { color: colors.ink, fontSize: typeScale.display, fontWeight: '800', lineHeight: 40, letterSpacing: -0.8 },
  subtitle: { color: colors.muted, fontSize: typeScale.md, lineHeight: 24 },
  form: { gap: spacing.lg, padding: spacing.xl },
  notice: { color: colors.teal, fontSize: typeScale.sm, lineHeight: 21 },
  error: { color: colors.red, fontSize: typeScale.sm },
  link: { color: colors.teal, fontSize: typeScale.sm, fontWeight: '700', textAlign: 'center', padding: spacing.sm },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.sm },
  footerText: { color: colors.muted, fontSize: typeScale.sm },
}); }
