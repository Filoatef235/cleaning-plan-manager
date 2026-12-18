import { StyleSheet, Text, View, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { spacing, typeScale, type ThemeColors } from '../theme/tokens';
import { useTheme, useThemeStyles } from '../providers/ThemeProvider';

export function ThemeSelector({ fullWidth = false }: { fullWidth?: boolean }) {
  const { theme, setTheme, colors } = useTheme();
  const styles = useThemeStyles(makeStyles);
  return <View style={[styles.row, !fullWidth && styles.rowCompact]} accessibilityRole="radiogroup" accessibilityLabel="Color theme">
    {(['light', 'dark'] as const).map((choice) => <Pressable key={choice} accessibilityRole="radio" accessibilityState={{ selected: theme === choice }} onPress={() => void setTheme(choice)} style={[styles.choice, theme === choice && styles.choiceSelected]}>
      <Ionicons name={choice === 'light' ? 'sunny-outline' : 'moon-outline'} size={17} color={theme === choice ? colors.white : colors.muted} />
      <Text style={[styles.label, theme === choice && styles.labelSelected]}>{choice === 'light' ? 'Light' : 'Dark'}</Text>
    </Pressable>)}
  </View>;
}

export function ThemeToggleButton() {
  const { theme, setTheme, colors } = useTheme();
  const styles = useThemeStyles(makeStyles);
  const nextTheme = theme === 'light' ? 'dark' : 'light';
  return <Pressable accessibilityRole="button" accessibilityLabel={`Switch to ${nextTheme} appearance`} onPress={() => void setTheme(nextTheme)} style={styles.iconButton}>
    <Ionicons name={theme === 'light' ? 'moon-outline' : 'sunny-outline'} size={20} color={colors.teal} />
  </Pressable>;
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    row: { width: '100%', flexDirection: 'row', alignItems: 'stretch', gap: spacing.xs, padding: 4, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
    rowCompact: { width: 'auto' },
    choice: { minHeight: 42, flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 10, borderRadius: 10 },
    choiceSelected: { backgroundColor: colors.tealStrong },
    label: { color: colors.muted, fontSize: typeScale.xs, fontWeight: '700' },
    labelSelected: { color: colors.white },
    iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  });
}
