import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return <View style={[styles.card, { backgroundColor: theme.backgroundElement }, style]}>{children}</View>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>{children}</Text>;
}

export function Row({
  label,
  value,
  strong,
  color,
}: {
  label: string;
  value: string;
  strong?: boolean;
  color?: string;
}) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, { color: theme.textSecondary }]}>{label}</Text>
      <Text
        style={[
          styles.rowValue,
          { color: color ?? theme.text },
          strong && styles.rowValueStrong,
        ]}>
        {value}
      </Text>
    </View>
  );
}

export function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.stat}>
      <Text style={[styles.statLabel, { color: color ?? theme.textSecondary }]}>{label}</Text>
      <Text style={[styles.statValue, { color: theme.text }]}>{value}</Text>
    </View>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.segment, { backgroundColor: theme.backgroundSelected }, disabled && { opacity: 0.5 }]}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            disabled={disabled}
            onPress={() => onChange(o.value)}
            style={[styles.segmentItem, selected && { backgroundColor: theme.background }]}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[styles.segmentText, { color: selected ? theme.text : theme.textSecondary }]}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function BigButton({
  title,
  subtitle,
  color,
  onPress,
  style,
  disabled,
}: {
  title: string;
  subtitle?: string;
  color: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.bigButton,
        { backgroundColor: color, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        style,
      ]}>
      <Text style={styles.bigButtonText}>{title}</Text>
      {subtitle ? <Text style={styles.bigButtonSub}>{subtitle}</Text> : null}
    </Pressable>
  );
}

export function TextButton({ title, onPress, color }: { title: string; onPress: () => void; color?: string }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={10} style={({ pressed }) => [styles.textButton, pressed && { opacity: 0.5 }]}>
      <Text style={[styles.textButtonText, { color: color ?? theme.textSecondary }]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, padding: 16, gap: 8, borderCurve: 'continuous' },
  sectionTitle: { fontSize: 13, fontWeight: '600', marginTop: 8, marginLeft: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingVertical: 2 },
  rowLabel: { fontSize: 15 },
  rowValue: { fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
  rowValueStrong: { fontSize: 20, fontWeight: '800' },
  stat: { flexBasis: '47%', flexGrow: 1, gap: 2 },
  statLabel: { fontSize: 12, fontWeight: '600' },
  statValue: { fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
  segment: { flexDirection: 'row', borderRadius: 10, padding: 3 },
  segmentItem: { flex: 1, paddingVertical: 9, paddingHorizontal: 4, borderRadius: 8, alignItems: 'center' },
  segmentText: { fontSize: 15, fontWeight: '600' },
  bigButton: {
    borderRadius: 18,
    paddingVertical: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderCurve: 'continuous',
  },
  bigButtonText: { color: '#fff', fontSize: 24, fontWeight: '800', letterSpacing: 2 },
  bigButtonSub: { color: '#ffffffcc', fontSize: 13, marginTop: 2 },
  textButton: { alignSelf: 'center', padding: 8 },
  textButtonText: { fontSize: 15, fontWeight: '600' },
});
