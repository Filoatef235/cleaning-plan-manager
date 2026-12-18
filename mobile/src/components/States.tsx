import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../providers/ThemeProvider';

export function LoadingState({ label = 'Loading your cleaning plan' }: { label?: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return <View accessibilityRole="progressbar" style={styles.center}><ActivityIndicator size="large" color={colors.teal} /><Text style={styles.body}>{label}</Text></View>;
}

export function EmptyState({ title, detail, action }: { title: string; detail: string; action?: { label: string; onPress: () => void } }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return <View style={styles.center}><View style={styles.mark}><Text style={styles.markText}>✓</Text></View><Text style={styles.title}>{title}</Text><Text style={styles.body}>{detail}</Text>{action ? <Button title={action.label} variant="secondary" onPress={action.onPress} /> : null}</View>;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return <View style={styles.errorBox}><Text style={styles.title}>We couldn’t load this yet</Text><Text style={styles.body}>{message}</Text><Button title="Try again" variant="secondary" onPress={onRetry} /></View>;
}

export function Skeleton({ height = 84 }: { height?: number }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return <View accessibilityLabel="Loading" style={[styles.skeleton, { height }]} />;
}

export function Toast({ message }: { message: string | null }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  if (!message) return null;
  return <View accessibilityRole="alert" style={styles.toast}><Text style={styles.toastText}>{message}</Text></View>;
}

function makeStyles(colors: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    center: { minHeight: 220, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
    mark: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tealSoft },
    markText: { color: colors.teal, fontSize: typeScale.xl, fontWeight: '700' },
    title: { color: colors.ink, fontSize: typeScale.lg, fontWeight: '700', textAlign: 'center' },
    body: { maxWidth: 300, color: colors.muted, fontSize: typeScale.sm, lineHeight: 21, textAlign: 'center' },
    errorBox: { gap: spacing.md, padding: spacing.xl, borderRadius: 16, backgroundColor: colors.redSoft },
    skeleton: { borderRadius: 16, backgroundColor: colors.border },
    toast: { position: 'absolute', left: spacing.lg, right: spacing.lg, bottom: spacing.xl, padding: spacing.lg, borderRadius: 14, backgroundColor: colors.ink },
    toastText: { color: colors.paper, fontSize: typeScale.sm, fontWeight: '600', textAlign: 'center' },
  });
}
