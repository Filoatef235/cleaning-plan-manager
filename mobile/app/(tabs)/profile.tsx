import { Alert, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../src/components/Button';
import { Surface } from '../../src/components/Surface';
import { Screen } from '../../src/components/Screen';
import { ThemeSelector } from '../../src/components/ThemeSelector';
import { useAuth } from '../../src/providers/AuthProvider';
import { useThemeStyles } from '../../src/providers/ThemeProvider';
import { spacing, typeScale } from '../../src/theme/tokens';
import type { ThemeColors } from '../../src/theme/tokens';

export default function ProfileScreen() {
  const { profile, logout } = useAuth();
  const styles = useThemeStyles(makeStyles);
  function confirmLogout() {
    Alert.alert('Sign out?', 'You can sign back in anytime.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => void logout() }]);
  }
  return <Screen title="Your profile" eyebrow="Account">
    <Surface style={styles.card}><View style={styles.avatar}><Text style={styles.initial}>{profile?.name?.trim().charAt(0).toUpperCase() || '?'}</Text></View><Text style={styles.name}>{profile?.name ?? 'Loading profile'}</Text><Text style={styles.email}>{profile?.email ?? ''}</Text><View style={styles.role}><Text style={styles.roleText}>{profile?.role === 'admin' ? 'Administrator' : 'Cleaning staff'}</Text></View></Surface>
    <Surface style={styles.appearance}><View style={styles.appearanceCopy}><Text style={styles.infoTitle}>Appearance</Text><Text style={styles.infoText}>Choose a theme for this device. Your choice is saved.</Text></View><ThemeSelector fullWidth /></Surface>
    <Surface style={styles.info}><Text style={styles.infoTitle}>Your account</Text><Text style={styles.infoText}>Your scans and cleaning history are linked to this account.</Text></Surface>
    <Button title="Sign out" variant="danger" onPress={confirmLogout} />
  </Screen>;
}

function makeStyles(colors: ThemeColors) { return StyleSheet.create({
  card: { alignItems: 'center', padding: spacing.xxl, gap: spacing.sm },
  avatar: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.tealSoft, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  initial: { color: colors.teal, fontSize: typeScale.title, fontWeight: '800' },
  name: { color: colors.ink, fontSize: typeScale.xl, fontWeight: '800' },
  email: { color: colors.muted, fontSize: typeScale.sm },
  role: { marginTop: spacing.sm, backgroundColor: colors.greenSoft, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  roleText: { color: colors.green, fontWeight: '700', fontSize: typeScale.xs },
  info: { padding: spacing.lg, gap: spacing.xs },
  appearance: { padding: spacing.lg, gap: spacing.md },
  appearanceCopy: { gap: spacing.xs },
  infoTitle: { color: colors.ink, fontWeight: '700', fontSize: typeScale.md },
  infoText: { color: colors.muted, lineHeight: 22, fontSize: typeScale.sm },
}); }
