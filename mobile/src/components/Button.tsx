import { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, type PressableProps } from 'react-native';
import { radii, spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../providers/ThemeProvider';

type ButtonProps = PressableProps & {
  title: string;
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
  loading?: boolean;
};

export function Button({ title, variant = 'primary', loading = false, disabled, style, ...props }: ButtonProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => StyleSheet.create({
    base: { minHeight: 52, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xl, borderRadius: radii.md },
    primary: { backgroundColor: colors.tealStrong }, secondary: { backgroundColor: colors.tealSoft }, quiet: { backgroundColor: 'transparent' }, danger: { backgroundColor: colors.redSoft },
    label: { color: colors.white, fontSize: typeScale.md, fontWeight: '700' }, secondaryLabel: { color: colors.teal }, quietLabel: { color: colors.teal }, dangerLabel: { color: colors.red },
    disabled: { opacity: 0.55 }, pressed: { transform: [{ scale: 0.985 }], opacity: 0.9 },
  }), [colors]);
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={inactive}
      style={(state) => [styles.base, styles[variant], inactive && styles.disabled, state.pressed && !inactive && styles.pressed, typeof style === 'function' ? style(state) : style]}
      {...props}
    >
      {loading ? <ActivityIndicator color={variant === 'primary' ? colors.white : colors.teal} /> : <Text style={[styles.label, variant === 'secondary' && styles.secondaryLabel, variant === 'quiet' && styles.quietLabel, variant === 'danger' && styles.dangerLabel]}>{title}</Text>}
    </Pressable>
  );
}\n