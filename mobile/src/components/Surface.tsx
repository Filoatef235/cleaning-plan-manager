import { useMemo } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { radii, shadows, spacing } from '../theme/tokens';
import { useTheme } from '../providers/ThemeProvider';

export function Surface({ style, ...props }: ViewProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => StyleSheet.create({ surface: { padding: spacing.lg, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, ...shadows.card, shadowColor: colors.ink } }), [colors]);
  return <View style={[styles.surface, style]} {...props} />;
}
