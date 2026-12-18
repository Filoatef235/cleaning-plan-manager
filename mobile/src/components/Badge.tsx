import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { radii, spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../providers/ThemeProvider';

export type BadgeTone = 'due' | 'done' | 'overdue' | 'pending' | 'neutral';

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: BadgeTone }) {
  const { colors } = useTheme();
  const styles = useMemo(() => StyleSheet.create({
    badge: { alignSelf: 'flex-start', paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 1, borderRadius: radii.pill },
    label: { fontSize: typeScale.xs, fontWeight: '700', letterSpacing: 0.2, textTransform: 'uppercase' },
    dueBackground: { backgroundColor: colors.tealSoft }, doneBackground: { backgroundColor: colors.greenSoft }, overdueBackground: { backgroundColor: colors.redSoft }, pendingBackground: { backgroundColor: colors.amberSoft }, neutralBackground: { backgroundColor: colors.paper },
    dueText: { color: colors.teal }, doneText: { color: colors.green }, overdueText: { color: colors.red }, pendingText: { color: colors.amber }, neutralText: { color: colors.muted },
  }), [colors]);
  return <View style={[styles.badge, styles[`${tone}Background`]]}><Text style={[styles.label, styles[`${tone}Text`]]}>{label}</Text></View>;
}
