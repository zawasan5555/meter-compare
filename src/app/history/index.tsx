import { Link } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { diffColor } from '@/components/trip-summary';
import { Card, Row } from '@/components/ui-kit';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme';
import { AREAS } from '@/lib/fare';
import { clock, dateLabel, duration, km, signedYen, yen } from '@/lib/format';
import { useTrips, workDayKey } from '@/lib/trips';

function shiftDay(dayKey: string, delta: number) {
  const [y, m, d] = dayKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d + delta, 12);
  return workDayKey(dt.getTime() + 5 * 60 * 60 * 1000);
}

export default function HistoryScreen() {
  const theme = useTheme();
  const trips = useTrips();
  const today = workDayKey(useNow(true));
  // null = 常に「今日」を表示
  const [picked, setDay] = useState<string | null>(null);
  const day = picked ?? today;

  const list = useMemo(
    () => trips.filter((t) => workDayKey(t.rideStartAt) === day).sort((a, b) => b.rideStartAt - a.rideStartAt),
    [trips, day],
  );
  const totals = useMemo(() => {
    const fixed = list.reduce((s, t) => s + t.fixedFare, 0);
    const meter = list.reduce((s, t) => s + t.meterTotal, 0);
    const dist = list.reduce((s, t) => s + t.rideDistance, 0);
    return { fixed, meter, dist };
  }, [list]);

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}>
      <View style={styles.dayNav}>
        <Pressable hitSlop={12} onPress={() => setDay(shiftDay(day, -1))}>
          <Text style={styles.navBtn}>‹ 前日</Text>
        </Pressable>
        <Text style={[styles.dayLabel, { color: theme.text }]}>
          {day === today ? '今日 ' : ''}
          {dateLabel(day)}
        </Text>
        <Pressable hitSlop={12} disabled={day >= today} onPress={() => {
            const next = shiftDay(day, 1);
            setDay(next >= today ? null : next);
          }}>
          <Text style={[styles.navBtn, day >= today && { opacity: 0.3 }]}>翌日 ›</Text>
        </Pressable>
      </View>
      <Text style={[styles.hint, { color: theme.textSecondary }]}>※ 朝5時で日付を区切っています</Text>

      <Card>
        <Row label={`配車回数`} value={`${list.length} 回`} />
        <Row label="実車距離 合計" value={km(totals.dist)} />
        <Row label="事前確定運賃 合計" value={yen(totals.fixed)} />
        <Row label="メーター運賃 合計" value={yen(totals.meter)} />
        <Row
          label="差額（確定 − メーター）"
          value={signedYen(totals.fixed - totals.meter)}
          color={diffColor(totals.fixed - totals.meter)}
          strong
        />
      </Card>

      {list.length === 0 && (
        <Text style={[styles.empty, { color: theme.textSecondary }]}>この日の配車はありません</Text>
      )}

      {list.map((t) => {
        const diff = t.fixedFare - t.meterTotal;
        return (
          <Link key={t.id} href={{ pathname: '/history/[id]', params: { id: t.id } }} asChild>
            <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
              <Card style={styles.item}>
                <View style={styles.itemTop}>
                  <Text style={[styles.itemTime, { color: theme.text }]}>
                    {clock(t.rideStartAt)}〜{clock(t.paidAt)}
                  </Text>
                  <Text style={[styles.itemTag, { color: theme.textSecondary }]}>
                    {t.app}・{AREAS[t.area].shortLabel}
                    {t.nightApplied ? '・深夜' : ''}
                  </Text>
                </View>
                <View style={styles.itemFares}>
                  <Text style={[styles.itemFare, { color: theme.text }]}>
                    確定 {yen(t.fixedFare)}
                  </Text>
                  <Text style={[styles.itemFare, { color: theme.textSecondary }]}>
                    メーター {yen(t.meterTotal)}
                  </Text>
                  <Text style={[styles.itemDiff, { color: diffColor(diff) ?? theme.text }]}>{signedYen(diff)}</Text>
                </View>
                <Text style={[styles.itemMeta, { color: theme.textSecondary }]}>
                  実車 {km(t.rideDistance)}・{duration((t.paidAt - t.rideStartAt) / 1000)}
                  {t.pickupStartAt ? `　迎車 ${km(t.pickupDistance)}` : ''}
                </Text>
              </Card>
            </Pressable>
          </Link>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10, paddingBottom: 48 },
  dayNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navBtn: { color: '#2563EB', fontSize: 16, fontWeight: '600' },
  dayLabel: { fontSize: 17, fontWeight: '700' },
  hint: { fontSize: 11, textAlign: 'center' },
  empty: { textAlign: 'center', marginTop: 24 },
  item: { gap: 4 },
  itemTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  itemTime: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  itemTag: { fontSize: 13, fontWeight: '600' },
  itemFares: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  itemFare: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  itemDiff: { fontSize: 17, fontWeight: '800', marginLeft: 'auto', fontVariant: ['tabular-nums'] },
  itemMeta: { fontSize: 12 },
});
