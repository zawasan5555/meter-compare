/**
 * 迎車 → 実車 → 支払 の状態とGPS計測を管理するストア。
 * バックグラウンド位置情報タスクはここで（モジュールのトップレベルで）定義する。
 * src/app/_layout.tsx の先頭で import されることでアプリ起動時に必ず登録される。
 */
import * as Location from 'expo-location';
import Storage from 'expo-sqlite/kv-store';
import * as TaskManager from 'expo-task-manager';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import {
  AREAS,
  type AreaId,
  type DispatchApp,
  type MeterState,
  advanceMeter,
  createMeter,
  fareBreakdown,
  haversine,
} from './fare';
import { type RoutePoint, type Trip, addTrip } from './trips';

export type Status = 'idle' | 'pickup' | 'ride' | 'payment';

export type ActiveState = {
  status: Status;
  area: AreaId;
  app: DispatchApp;
  pickupStartAt: number | null;
  rideStartAt: number | null;
  paymentAt: number | null;
  pickupDistance: number;
  rideDistance: number;
  meter: MeterState | null;
  last: { lat: number; lng: number; t: number } | null;
  route: RoutePoint[];
  gpsAccuracy: number | null;
  trackingMode: 'background' | 'foreground' | 'none';
};

const TASK_NAME = 'ride-meter-location';
const KEY = 'active.v1';
/** これより精度が悪いGPS点は捨てる(m) */
const MAX_ACCURACY_M = 50;
/** これより速い移動はGPSの飛びとして捨てる(m/s) ≒ 216km/h */
const MAX_SPEED_MPS = 60;
/** 停車中のGPSのふらつきを距離に数えない速度(m/s) */
const STOPPED_MPS = 0.5;
/** ルート描画用に記録する最小間隔(m) */
const ROUTE_MIN_STEP_M = 5;

const initial: ActiveState = {
  status: 'idle',
  area: 'saitama',
  app: 'GO',
  pickupStartAt: null,
  rideStartAt: null,
  paymentAt: null,
  pickupDistance: 0,
  rideDistance: 0,
  meter: null,
  last: null,
  route: [],
  gpsAccuracy: null,
  trackingMode: 'none',
};

let state: ActiveState = restore();
const listeners = new Set<() => void>();
let lastPersist = 0;

function restore(): ActiveState {
  try {
    const raw = Storage.getItemSync(KEY);
    if (raw) return { ...initial, ...(JSON.parse(raw) as ActiveState), trackingMode: 'none' };
  } catch {}
  return initial;
}

function persist() {
  lastPersist = Date.now();
  try {
    Storage.setItemSync(KEY, JSON.stringify(state));
  } catch {}
}

function set(next: Partial<ActiveState>, opts: { persist?: 'now' | 'throttle' } = {}) {
  state = { ...state, ...next };
  if (opts.persist === 'now') persist();
  else if (opts.persist === 'throttle' && Date.now() - lastPersist > 5000) persist();
  listeners.forEach((l) => l());
}

export function getState() {
  return state;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useTracker(): ActiveState {
  return useSyncExternalStore(subscribe, () => state);
}

// ───────────────────────── GPS処理 ─────────────────────────

export function handleLocations(locations: Location.LocationObject[]) {
  if (state.status !== 'pickup' && state.status !== 'ride') return;

  let { last, route, pickupDistance, rideDistance, meter, gpsAccuracy } = state;
  const area = AREAS[state.area];
  const phase: 0 | 1 = state.status === 'ride' ? 1 : 0;
  const phaseStart = (phase === 1 ? state.rideStartAt : state.pickupStartAt) ?? 0;
  route = [...route];

  const sorted = [...locations].sort((a, b) => a.timestamp - b.timestamp);
  for (const loc of sorted) {
    const { latitude: lat, longitude: lng, accuracy, speed } = loc.coords;
    const t = loc.timestamp;
    gpsAccuracy = accuracy ?? null;
    if (accuracy != null && accuracy > MAX_ACCURACY_M) continue;
    if (t < phaseStart) continue;

    if (!last) {
      last = { lat, lng, t };
      route.push([lat, lng, phase]);
      continue;
    }
    if (t <= last.t) continue;

    const dt = (t - last.t) / 1000;
    let dd = haversine(last.lat, last.lng, lat, lng);
    if (dd / dt > MAX_SPEED_MPS) continue;

    // 短い区間はGPSのドップラー速度（精度が高い）、長い空白区間は平均速度で判定
    const v = dt <= 5 && speed != null && speed >= 0 ? speed : dd / dt;
    if (v < STOPPED_MPS) dd = 0;

    if (phase === 0) {
      pickupDistance += dd;
    } else if (meter) {
      rideDistance += dd;
      meter = advanceMeter(meter, area, dd, dt, v, t);
    }
    last = { lat, lng, t };

    const prev = route[route.length - 1];
    if (!prev || prev[2] !== phase || haversine(prev[0], prev[1], lat, lng) >= ROUTE_MIN_STEP_M) {
      route.push([lat, lng, phase]);
    }
  }

  set({ last, route, pickupDistance, rideDistance, meter, gpsAccuracy }, { persist: 'throttle' });
}

if (Platform.OS !== 'web') {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK_NAME, async ({ data, error }) => {
    if (error || !data) return;
    handleLocations(data.locations);
  });
}

let watchSub: Location.LocationSubscription | null = null;

async function startTracking() {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) {
    throw new Error('位置情報の利用が許可されていません。設定アプリから許可してください。');
  }
  try {
    // 「常に許可」があると、配車アプリに切り替えても計測が止まらない
    await Location.requestBackgroundPermissionsAsync();
  } catch {}

  if (watchSub || (await Location.hasStartedLocationUpdatesAsync(TASK_NAME).catch(() => false))) {
    return;
  }
  try {
    await Location.startLocationUpdatesAsync(TASK_NAME, {
      accuracy: Location.Accuracy.BestForNavigation,
      distanceInterval: 0,
      timeInterval: 1000,
      activityType: Location.ActivityType.AutomotiveNavigation,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
    });
    set({ trackingMode: 'background' });
  } catch {
    // Expo Go などバックグラウンド計測が使えない環境では画面表示中のみ計測
    watchSub = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 0, timeInterval: 1000 },
      (loc) => handleLocations([loc]),
    );
    set({ trackingMode: 'foreground' });
  }
}

async function stopTracking() {
  watchSub?.remove();
  watchSub = null;
  try {
    if (await Location.hasStartedLocationUpdatesAsync(TASK_NAME)) {
      await Location.stopLocationUpdatesAsync(TASK_NAME);
    }
  } catch {}
  set({ trackingMode: 'none' });
}

/** アプリ再起動時、迎車中・実車中なら計測を再開する */
export async function resumeTrackingIfNeeded() {
  if (state.status === 'pickup' || state.status === 'ride') {
    await startTracking().catch(() => {});
  } else {
    await stopTracking();
  }
}

// ───────────────────────── 操作 ─────────────────────────

export function setArea(area: AreaId) {
  if (state.status !== 'idle') return;
  set({ area }, { persist: 'now' });
}

/** 配車アプリは支払確定までいつでも変更可（アプリ使用料に影響） */
export function setApp(app: DispatchApp) {
  set({ app }, { persist: 'now' });
}

/** 迎車ボタン */
export async function startPickup() {
  if (state.status !== 'idle') return;
  await startTracking();
  set(
    {
      status: 'pickup',
      pickupStartAt: Date.now(),
      rideStartAt: null,
      paymentAt: null,
      pickupDistance: 0,
      rideDistance: 0,
      meter: null,
      last: null,
      route: [],
    },
    { persist: 'now' },
  );
}

/** 実車ボタン（迎車中から、または迎車を飛ばして直接） */
export async function startRide() {
  if (state.status !== 'idle' && state.status !== 'pickup') return;
  const now = Date.now();
  if (state.status === 'idle') {
    await startTracking();
    set({ pickupStartAt: null, pickupDistance: 0, route: [], last: null });
  }
  set(
    {
      status: 'ride',
      rideStartAt: now,
      paymentAt: null,
      rideDistance: 0,
      meter: createMeter(AREAS[state.area], now),
      // 位置はそのまま引き継ぎ、時間は実車開始から数える
      last: state.last ? { ...state.last, t: now } : null,
    },
    { persist: 'now' },
  );
}

/** 支払ボタン：メーターを止める（最後のGPS点から今までを停車として加算） */
export async function stopForPayment() {
  if (state.status !== 'ride' || !state.meter) return;
  const now = Date.now();
  let meter = state.meter;
  if (state.last && now > state.last.t) {
    meter = advanceMeter(meter, AREAS[state.area], 0, (now - state.last.t) / 1000, 0, now);
  }
  set({ status: 'payment', paymentAt: now, meter }, { persist: 'now' });
  await stopTracking();
}

/** 支払画面から実車に戻る（押し間違い用） */
export async function resumeRide() {
  if (state.status !== 'payment') return;
  set({ status: 'ride', paymentAt: null, last: null }, { persist: 'now' });
  await startTracking().catch(() => {});
}

/** 事前確定運賃を入力して確定 → 履歴に保存 */
export function completePayment(fixedFare: number): string | null {
  const s = state;
  if (s.status !== 'payment' || !s.meter || !s.rideStartAt || !s.paymentAt) return null;
  const fb = fareBreakdown(s.meter, AREAS[s.area], s.app);
  const trip: Trip = {
    id: `${s.rideStartAt}-${Math.random().toString(36).slice(2, 8)}`,
    area: s.area,
    app: s.app,
    pickupStartAt: s.pickupStartAt,
    rideStartAt: s.rideStartAt,
    paidAt: s.paymentAt,
    pickupDistance: s.pickupDistance,
    rideDistance: s.rideDistance,
    lowSpeedSeconds: s.meter.lowSpeedSeconds,
    nightApplied: s.meter.nightApplied,
    meterFare: fb.meter,
    pickupFee: fb.pickupFee,
    appFee: fb.appFee,
    meterTotal: fb.total,
    fixedFare,
    route: s.route,
  };
  addTrip(trip);
  resetToIdle();
  return trip.id;
}

/** 取消（記録せず待機に戻る） */
export async function cancelTrip() {
  resetToIdle();
  await stopTracking();
}

function resetToIdle() {
  set(
    {
      ...initial,
      area: state.area,
      app: state.app,
      trackingMode: state.trackingMode,
    },
    { persist: 'now' },
  );
}
