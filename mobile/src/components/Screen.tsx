import { type PropsWithChildren } from 'react';
import { ScrollView, StyleSheet, Text, View, type ScrollViewProps } from 'react-native';
import { colors, spacing, typeScale } from '../theme/tokens';

export function Screen({ title, eyebrow, children, refreshControl, contentContainerStyle }: PropsWithChildren<{ title: string; eyebrow?: string; refreshControl?: ScrollViewProps['refreshControl']; contentContainerStyle?: ScrollViewProps['contentContainerStyle'] }>) {
  return <ScrollView style={styles.screen} contentContainerStyle={[styles.content, contentContainerStyle]} refreshControl={refreshControl} keyboardShouldPersistTaps="handled">
    <View style={styles.heading}>{eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}<Text style={styles.title}>{title}</Text></View>
    {children}
  </ScrollView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { flexGrow: 1, padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.lg },
  heading: { gap: spacing.xs, paddingTop: spacing.sm },
  eyebrow: { color: colors.teal, fontWeight: '700', fontSize: typeScale.xs, letterSpacing: 1.2, textTransform: 'uppercase' },
  title: { color: colors.ink, fontSize: typeScale.title, fontWeight: '800' },
});
