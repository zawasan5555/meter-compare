import { router, useLocalSearchParams } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Text } from 'react-native';

import { TripSummary } from '@/components/trip-summary';
import { TextButton } from '@/components/ui-kit';
import { useTheme } from '@/hooks/use-theme';
import { AREAS } from '@/lib/fare';
import { clock, dateLabel } from '@/lib/format';
import { deleteTrip, updateTrip, useTrip, workDayKey } from '@/lib/trips';

export default function TripDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const trip = useTrip(id);
  const theme = useTheme();

  if (!trip) {
    return (
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
        <Text style={{ color: theme.textSecondary }}>この配車は見つかりません</Text>
      </ScrollView>
    );
  }

  const editFixed = () => {
    Alert.prompt(
      '事前確定運賃を修正',
      undefined,
      (text) => {
        const n = Number((text ?? '').replace(/[^0-9]/g, ''));
        if (n > 0) updateTrip(trip.id, { fixedFare: n });
      },
      'plain-text',
      String(trip.fixedFare),
      'number-pad',
    );
  };

  const remove = () => {
    Alert.alert('この配車を削除しますか？', undefined, [
      { text: 'キャンセル', style: 'cancel' },
      {
        text: '削除',
        style: 'destructive',
        onPress: () => {
          deleteTrip(trip.id);
          router.back();
        },
      },
    ]);
  };

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}>
      <Text style={[styles.header, { color: theme.textSecondary }]}>
        {dateLabel(workDayKey(trip.rideStartAt))} {clock(trip.rideStartAt)}　{trip.app}・{AREAS[trip.area].label}
      </Text>
      <TripSummary trip={trip} />
      <TextButton title="事前確定運賃を修正" onPress={editFixed} color="#2563EB" />
      <TextButton title="この配車を削除" onPress={remove} color="#DC2626" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10, paddingBottom: 48 },
  header: { fontSize: 14, fontWeight: '600' },
});
