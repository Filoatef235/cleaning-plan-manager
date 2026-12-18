import { useMemo, type PropsWithChildren, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View, type ScrollViewProps } from 'react-native';
import { spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../providers/ThemeProvider';

export function Screen({ title, eyebrow, children, refreshControl, contentContainerStyle, headerRight }: PropsWithChildren<{ title: string; eyebrow?: string; refreshControl?: ScrollViewProps['refreshControl']; contentContainerStyle?: ScrollViewProps['contentContainerStyle']; headerRight?: ReactNode }>) {
  const { colors } = useTheme();
  const styles = useMemo(() => StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.paper },
    content: { flexGrow: 1, padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.lg },
    headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
    heading: { gap: spacing.xs, paddingTop: spacing.sm },
    eyebrow: { color: colors.teal, fontWeight: '700', fontSize: typeScale.xs, letterSpacing: 1.2, textTransform: 'uppercase' },
    title: { color: colors.ink, fontSize: typeScale.title, fontWeight: '800' },
  }), [colors]);
  return <ScrollView style={styles.screen} contentContainerStyle={[styles.content, contentContainerStyle]} refreshControl={refreshControl} keyboardShouldPersistTaps="handled">
    <View style={styles.headingRow}><View style={styles.heading}>{eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}<Text style={styles.title}>{title}</Text></View>{headerRight}</View>
    {children}
  </ScrollView>;
}\n