import { router } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { compareText, diffColor } from '@/components/trip-summary';
import { PICKUP_COLOR, RIDE_COLOR, TripMap } from '@/components/trip-map';
import { BigButton, Card, Row, Segmented, Stat, TextButton } from '@/components/ui-kit';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme';
import {
  ADD_FARE,
  APP_FEES,
  APPS,
  AREAS,
  type AreaId,
  type DispatchApp,
  PICKUP_FEE,
  advanceMeter,
  distanceToNextAdd,
  fareBreakdown,
  isNightTime,
} from '@/lib/fare';
import { duration, km, signedYen, yen } from '@/lib/format';
import {
  type ActiveState,
  cancelTrip,
  completePayment,
  resumeRide,
  setApp,
  setArea,
  startPickup,
  startRide,
  stopForPayment,
  useTracker,
} from '@/lib/tracker';

const AREA_OPTIONS = (Object.keys(AREAS) as AreaId[]).map((id) => ({ value: id, label: AREAS[id].label }));
const APP_OPTIONS = APPS.map((a) => ({
  value: a,
  label: APP_FEES[a] ? `${a}（+¥${APP_FEES[a]}）` : a,
}));

function run(fn: () => Promise<unknown>) {
  fn().catch((e: unknown) => Alert.alert('エラー', e instanceof Error ? e.message : String(e)));
}

export default function MeterScreen() {
  const s = useTracker();
  const theme = useTheme();

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}>
        <Text style={[styles.title, { color: theme.text }]}>
          {s.status === 'idle' ? 'メーター' : s.status === 'pickup' ? '迎車中' : s.status === 'ride' ? '実車中' : '支払'}
        </Text>
        {s.status === 'idle' && <IdleView s={s} />}
        {s.status === 'pickup' && <PickupView s={s} />}
        {s.status === 'ride' && <RideView s={s} />}
        {s.status === 'payment' && <PaymentView s={s} />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function AppPicker({ s }: { s: ActiveState }) {
  return <Segmented options={APP_OPTIONS} value={s.app} onChange={(v: DispatchApp) => setApp(v)} />;
}

function IdleView({ s }: { s: ActiveState }) {
  const theme = useTheme();
  const area = AREAS[s.area];
  return (
    <View style={styles.gap}>
      <Text style={[styles.label, { color: theme.textSecondary }]}>エリア</Text>
      <Segmented options={AREA_OPTIONS} value={s.area} onChange={setArea} />
      <Text style={[styles.note, { color: theme.textSecondary }]}>
        初乗 {(area.initialDistance / 1000).toFixed(3)}km ¥{area.initialFare}・以後 {area.unitDistance}mごと ¥{ADD_FARE}・
        時間距離併用 {duration(area.unitSeconds)}ごと ¥{ADD_FARE}
      </Text>

      <Text style={[styles.label, { color: theme.textSecondary }]}>配車アプリ</Text>
      <AppPicker s={s} />

      <View style={{ height: 12 }} />
      <BigButton title="迎 車" subtitle="お客様のもとへ向かう" color={PICKUP_COLOR} onPress={() => run(startPickup)} />
      <BigButton title="実 車" subtitle="迎車を記録せずにメーター開始" color={RIDE_COLOR} onPress={() => run(startRide)} />
    </View>
  );
}

function GpsStatus({ s }: { s: ActiveState }) {
  const theme = useTheme();
  const warn = s.trackingMode === 'foreground';
  return (
    <Text style={[styles.note, { color: warn ? '#DC2626' : theme.textSecondary }]}>
      GPS {s.gpsAccuracy != null ? `精度 ±${Math.round(s.gpsAccuracy)}m` : '測位中…'}
      {warn ? '（バックグラウンド計測不可：この画面を開いたままにしてください）' : ''}
    </Text>
  );
}

function confirmCancel() {
  Alert.alert('取消しますか？', 'この配車は記録されません。', [
    { text: '戻る', style: 'cancel' },
    { text: '取消', style: 'destructive', onPress: () => run(cancelTrip) },
  ]);
}

function PickupView({ s }: { s: ActiveState }) {
  const now = useNow(true);
  return (
    <View style={styles.gap}>
      <Text style={styles.badgeLine}>
        {AREAS[s.area].shortLabel}・{s.app}
      </Text>
      <Card>
        <View style={styles.stats}>
          <Stat label="迎車時間" value={duration((now - (s.pickupStartAt ?? now)) / 1000)} color={PICKUP_COLOR} />
          <Stat label="迎車距離" value={km(s.pickupDistance)} color={PICKUP_COLOR} />
        </View>
      </Card>
      <TripMap route={s.route} live style={styles.liveMap} />
      <GpsStatus s={s} />
      <AppPicker s={s} />
      <BigButton title="実 車" subtitle="お客様が乗車" color={RIDE_COLOR} onPress={() => run(startRide)} />
      <TextButton title="取消" onPress={confirmCancel} color="#DC2626" />
    </View>
  );
}

/** 最後のGPS点から今までを停車中とみなした表示用メーター */
function liveMeter(s: ActiveState, now: number) {
  if (!s.meter) return null;
  const area = AREAS[s.area];
  if (s.last && now - s.last.t > 3000) {
    return advanceMeter(s.meter, area, 0, (now - s.last.t) / 1000, 0, now);
  }
  return s.meter;
}

function RideView({ s }: { s: ActiveState }) {
  const now = useNow(true);
  const theme = useTheme();
  const area = AREAS[s.area];
  const meter = liveMeter(s, now);
  if (!meter) return null;
  const fb = fareBreakdown(meter, area, s.app);
  const night = isNightTime(now);

  return (
    <View style={styles.gap}>
      <Text style={styles.badgeLine}>
        {area.shortLabel}・{s.app}
        {night ? '　深夜割増 2割増' : ''}
      </Text>
      <View style={styles.meterBox}>
        <Text style={styles.meterLabel}>メーター運賃（迎車・アプリ料込）</Text>
        <Text style={styles.meterValue} adjustsFontSizeToFit numberOfLines={1}>
          {yen(fb.total)}
        </Text>
        <Text style={styles.meterSub}>
          運賃 {yen(fb.meter)} ＋ 迎車 {yen(PICKUP_FEE)} ＋ アプリ {yen(fb.appFee)}
        </Text>
        <Text style={styles.meterSub}>次の加算まで 約{Math.ceil(distanceToNextAdd(meter, area, night))}m（換算）</Text>
      </View>
      <Card>
        <View style={styles.stats}>
          <Stat label="実車時間" value={duration((now - (s.rideStartAt ?? now)) / 1000)} color={RIDE_COLOR} />
          <Stat label="実車距離" value={km(s.rideDistance)} color={RIDE_COLOR} />
          <Stat label="低速・停車" value={duration(meter.lowSpeedSeconds)} />
          <Stat label="迎車距離" value={s.pickupStartAt ? km(s.pickupDistance) : '—'} color={PICKUP_COLOR} />
        </View>
      </Card>
      <TripMap route={s.route} live style={styles.liveMap} />
      <GpsStatus s={s} />
      <AppPicker s={s} />
      <BigButton title="支 払" subtitle="メーターを止める" color="#DC2626" onPress={() => run(stopForPayment)} />
      <TextButton title="取消" onPress={confirmCancel} color={theme.textSecondary} />
    </View>
  );
}

function PaymentView({ s }: { s: ActiveState }) {
  const theme = useTheme();
  const [input, setInput] = useState('');
  if (!s.meter) return null;
  const fb = fareBreakdown(s.meter, AREAS[s.area], s.app);
  const fixed = Number(input.replace(/[^0-9]/g, ''));
  const valid = input.length > 0 && fixed > 0;
  const diff = fixed - fb.total;

  const confirm = () => {
    const id = completePayment(fixed);
    if (id) router.push({ pathname: '/history/[id]', params: { id } });
  };

  return (
    <View style={styles.gap}>
      <Card>
        <Row label="メーター運賃（確定）" value={yen(fb.total)} strong />
        <Row label={`運賃 ${s.meter.nightApplied ? '（深夜割増あり）' : ''}`} value={yen(fb.meter)} />
        <Row label="迎車料金" value={yen(fb.pickupFee)} />
        <Row label={`アプリ使用料（${s.app}）`} value={yen(fb.appFee)} />
      </Card>

      <Text style={[styles.label, { color: theme.textSecondary }]}>配車アプリ</Text>
      <AppPicker s={s} />

      <Text style={[styles.label, { color: theme.textSecondary }]}>事前確定運賃（配車アプリに表示された金額）</Text>
      <View style={[styles.inputWrap, { backgroundColor: theme.backgroundElement }]}>
        <Text style={[styles.inputYen, { color: theme.textSecondary }]}>¥</Text>
        <TextInput
          value={input}
          onChangeText={(t) => setInput(t.replace(/[^0-9]/g, ''))}
          keyboardType="number-pad"
          placeholder="0"
          placeholderTextColor={theme.textSecondary}
          autoFocus
          style={[styles.input, { color: theme.text }]}
        />
      </View>
      {valid && (
        <Text style={[styles.diffText, { color: diffColor(diff) ?? theme.text }]}>
          {signedYen(diff)}　{compareText(fixed, fb.total)}
        </Text>
      )}

      <BigButton title="確 定" subtitle="履歴に保存して詳細を表示" color="#16A34A" disabled={!valid} onPress={confirm} />
      <TextButton title="実車に戻る" onPress={() => run(resumeRide)} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48, gap: 12 },
  title: { fontSize: 34, fontWeight: '800' },
  gap: { gap: 12 },
  label: { fontSize: 13, fontWeight: '600', marginLeft: 4 },
  note: { fontSize: 12, marginLeft: 4 },
  badgeLine: { fontSize: 15, fontWeight: '700', color: '#888' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, columnGap: 12 },
  liveMap: { height: 220 },
  meterBox: {
    backgroundColor: '#0B1220',
    borderRadius: 20,
    padding: 18,
    gap: 4,
    borderCurve: 'continuous',
  },
  meterLabel: { color: '#9CA3AF', fontSize: 13, fontWeight: '600' },
  meterValue: {
    color: '#34D399',
    fontSize: 64,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  meterSub: { color: '#D1D5DB', fontSize: 13, fontVariant: ['tabular-nums'] },
  inputWrap: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, paddingHorizontal: 16 },
  inputYen: { fontSize: 32, fontWeight: '700' },
  input: { flex: 1, fontSize: 40, fontWeight: '800', paddingVertical: 12, paddingLeft: 6 },
  diffText: { fontSize: 18, fontWeight: '700', marginLeft: 4 },
});
