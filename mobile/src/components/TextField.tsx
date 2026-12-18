import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { radii, spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../providers/ThemeProvider';

type TextFieldProps = TextInputProps & { label: string; error?: string | null; helper?: string };

export function TextField({ label, error, helper, onFocus, onBlur, ...props }: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const { colors } = useTheme();
  const styles = useMemo(() => StyleSheet.create({
    wrapper: { gap: spacing.sm },
    label: { color: colors.ink, fontSize: typeScale.sm, fontWeight: '700' },
    input: { minHeight: 54, paddingHorizontal: spacing.lg, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, backgroundColor: colors.surface, color: colors.ink, fontSize: typeScale.md },
    focused: { borderColor: colors.teal, borderWidth: 2, paddingHorizontal: spacing.lg - 1 },
    invalid: { borderColor: colors.red },
    error: { color: colors.red, fontSize: typeScale.xs },
    helper: { color: colors.muted, fontSize: typeScale.xs },
  }), [colors]);
  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        onFocus={(event) => { setFocused(true); onFocus?.(event); }}
        onBlur={(event) => { setFocused(false); onBlur?.(event); }}
        style={[styles.input, focused && styles.focused, error && styles.invalid]}
        {...props}
      />
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : helper ? <Text style={styles.helper}>{helper}</Text> : null}
    </View>
  );
}\n