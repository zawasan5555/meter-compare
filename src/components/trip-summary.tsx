import { StyleSheet, Text, View } from 'react-native';

import { PICKUP_COLOR, RIDE_COLOR, TripMap } from '@/components/trip-map';
import { Card, Row, SectionTitle, Stat } from '@/components/ui-kit';
import { useTheme } from '@/hooks/use-theme';
import { AREAS } from '@/lib/fare';
import { clock, duration, km, signedYen, yen } from '@/lib/format';
import type { Trip } from '@/lib/trips';

export function compareText(fixed: number, meter: number) {
  const diff = fixed - meter;
  if (diff === 0) return 'メーターと同額';
  return diff > 0 ? `メーターより ${yen(diff)} 高い` : `メーターより ${yen(-diff)} 安い`;
}

export function diffColor(diff: number) {
  return diff > 0 ? '#16A34A' : diff < 0 ? '#DC2626' : undefined;
}

/** 1回の配車の全情報（ルートマップ・時間・距離・運賃比較）を1画面にまとめる */
export function TripSummary({ trip }: { trip: Trip }) {
  const theme = useTheme();
  const diff = trip.fixedFare - trip.meterTotal;
  const pickupSec = trip.pickupStartAt ? (trip.rideStartAt - trip.pickupStartAt) / 1000 : 0;
  const rideSec = (trip.paidAt - trip.rideStartAt) / 1000;

  return (
    <View style={styles.container}>
      <Card style={styles.compare}>
        <View style={styles.compareRow}>
          <View style={styles.compareCol}>
            <Text style={[styles.compareLabel, { color: theme.textSecondary }]}>事前確定運賃</Text>
            <Text style={[styles.compareValue, { color: theme.text }]}>{yen(trip.fixedFare)}</Text>
          </View>
          <View style={styles.compareCol}>
            <Text style={[styles.compareLabel, { color: theme.textSecondary }]}>メーター運賃</Text>
            <Text style={[styles.compareValue, { color: theme.text }]}>{yen(trip.meterTotal)}</Text>
          </View>
        </View>
        <Text style={[styles.diff, { color: diffColor(diff) ?? theme.text }]}>
          {signedYen(diff)}　{compareText(trip.fixedFare, trip.meterTotal)}
        </Text>
      </Card>

      <SectionTitle>走行ルート</SectionTitle>
      {trip.route.length >= 2 ? (
        <TripMap route={trip.route} style={styles.map} />
      ) : (
        <Card>
          <Text style={{ color: theme.textSecondary }}>GPSの記録がありません</Text>
        </Card>
      )}
      <View style={styles.legend}>
        <View style={[styles.legendDot, { backgroundColor: PICKUP_COLOR }]} />
        <Text style={[styles.legendText, { color: theme.textSecondary }]}>迎車</Text>
        <View style={[styles.legendDot, { backgroundColor: RIDE_COLOR }]} />
        <Text style={[styles.legendText, { color: theme.textSecondary }]}>実車</Text>
      </View>

      <SectionTitle>時間・距離</SectionTitle>
      <Card>
        <View style={styles.stats}>
          <Stat label="迎車時間" value={trip.pickupStartAt ? duration(pickupSec) : '—'} color={PICKUP_COLOR} />
          <Stat label="迎車距離" value={trip.pickupStartAt ? km(trip.pickupDistance) : '—'} color={PICKUP_COLOR} />
          <Stat label="実車時間" value={duration(rideSec)} color={RIDE_COLOR} />
          <Stat label="実車距離" value={km(trip.rideDistance)} color={RIDE_COLOR} />
        </View>
        <Row label="低速・停車時間（時間加算対象）" value={duration(trip.lowSpeedSeconds)} />
        <Row
          label="時刻"
          value={`${trip.pickupStartAt ? `迎車 ${clock(trip.pickupStartAt)} → ` : ''}実車 ${clock(trip.rideStartAt)} → 支払 ${clock(trip.paidAt)}`}
        />
      </Card>

      <SectionTitle>メーター運賃の内訳</SectionTitle>
      <Card>
        <Row label={`運賃（${AREAS[trip.area].shortLabel}${trip.nightApplied ? '・深夜2割増' : ''}）`} value={yen(trip.meterFare)} />
        <Row label="迎車料金" value={yen(trip.pickupFee)} />
        <Row label={`アプリ使用料（${trip.app}）`} value={yen(trip.appFee)} />
        <View style={[styles.divider, { backgroundColor: theme.backgroundSelected }]} />
        <Row label="メーター運賃 合計" value={yen(trip.meterTotal)} strong />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  compare: { gap: 12 },
  compareRow: { flexDirection: 'row' },
  compareCol: { flex: 1, gap: 2 },
  compareLabel: { fontSize: 13, fontWeight: '600' },
  compareValue: { fontSize: 30, fontWeight: '800', fontVariant: ['tabular-nums'] },
  diff: { fontSize: 17, fontWeight: '700' },
  map: { height: 300 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 4 },
  legendDot: { width: 14, height: 5, borderRadius: 3 },
  legendText: { fontSize: 13, marginRight: 10 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, columnGap: 12, marginBottom: 6 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
});
