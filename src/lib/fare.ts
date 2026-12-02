/**
 * タクシーメーター運賃の計算ロジック。
 * 料金が改定されたらこのファイルの AREAS / 定数だけ直せばOK。
 */

export type AreaId = 'saitama' | 'tokyo';
export type DispatchApp = 'GO' | 'DiDi' | 'Uber';

export type AreaTariff = {
  id: AreaId;
  label: string;
  shortLabel: string;
  /** 初乗運賃（円） */
  initialFare: number;
  /** 初乗距離（m） */
  initialDistance: number;
  /** 加算距離（m）ごとに ADD_FARE 円 */
  unitDistance: number;
  /** 時間距離併用運賃：低速時 unitSeconds 秒ごとに ADD_FARE 円 */
  unitSeconds: number;
};

export const AREAS: Record<AreaId, AreaTariff> = {
  saitama: {
    id: 'saitama',
    label: '埼玉 県南中央・県南東部',
    shortLabel: '埼玉',
    initialFare: 500,
    initialDistance: 1027,
    unitDistance: 213,
    unitSeconds: 80, // 1分20秒
  },
  tokyo: {
    id: 'tokyo',
    label: '東京23区・武三',
    shortLabel: '東京',
    initialFare: 500,
    initialDistance: 1000,
    unitDistance: 232,
    unitSeconds: 85, // 1分25秒
  },
};

export const APPS: DispatchApp[] = ['GO', 'DiDi', 'Uber'];

/** 加算1回あたりの金額 */
export const ADD_FARE = 100;
/** 迎車料金 */
export const PICKUP_FEE = 500;
/** 配車アプリ使用料 */
export const APP_FEES: Record<DispatchApp, number> = { GO: 100, DiDi: 0, Uber: 100 };
/** 深夜割増率（2割増） */
export const NIGHT_RATE = 1.2;
/** 深夜割増の時間帯：22時〜翌5時 */
export const NIGHT_START_HOUR = 22;
export const NIGHT_END_HOUR = 5;
/** この速度以下で時間距離併用運賃（時間加算）に切り替わる */
export const LOW_SPEED_MPS = 10 / 3.6;

export function isNightTime(timeMs: number): boolean {
  const h = new Date(timeMs).getHours();
  return h >= NIGHT_START_HOUR || h < NIGHT_END_HOUR;
}

/**
 * メーターの積算状態（JSON保存できるプレーンなオブジェクト）
 *
 * 実際のメーターと同様に「距離」と「低速時の時間」を同じ物差し（換算距離 m）に変換して積算する。
 *   低速時: 経過秒 × (加算距離 / 加算秒) を換算距離として加える（走った距離は数えない）
 *   通常時: 走った距離をそのまま加える
 * 深夜帯に積算された分は 1.2 倍で数える。運賃（初乗500円・加算100円）はそのままで、
 * 初乗距離・加算距離・加算時間が 1/1.2 に短縮されるのと同じ（東京の初乗 1000m → 約833m）。
 * 22時をまたぐ乗車も、またいだ時点から自然に短縮距離に切り替わる。
 */
export type MeterState = {
  /** 初乗距離の残り（換算m、深夜は×1.2で消費） */
  initialRemaining: number;
  /** 初乗距離を超えた分の換算距離（深夜は×1.2済み） */
  extra: number;
  /** 時間加算の対象になった低速走行・停車時間（秒） */
  lowSpeedSeconds: number;
  /** 速度が出ていて距離加算された走行距離（m） */
  movingDistance: number;
  /** 深夜割増が一度でも適用されたか */
  nightApplied: boolean;
};

export function createMeter(area: AreaTariff, startMs: number): MeterState {
  return {
    initialRemaining: area.initialDistance,
    extra: 0,
    lowSpeedSeconds: 0,
    movingDistance: 0,
    nightApplied: isNightTime(startMs),
  };
}

/**
 * GPSの1区間ぶんメーターを進める。
 * @param distanceM 区間の移動距離(m)
 * @param seconds 区間の経過秒
 * @param speedMps 区間の速度(m/s)
 * @param timeMs 区間終了時刻（深夜判定用）
 */
export function advanceMeter(
  meter: MeterState,
  area: AreaTariff,
  distanceM: number,
  seconds: number,
  speedMps: number,
  timeMs: number,
): MeterState {
  if (seconds <= 0) return meter;
  const low = speedMps <= LOW_SPEED_MPS;
  const equiv = low ? (seconds * area.unitDistance) / area.unitSeconds : distanceM;
  const night = isNightTime(timeMs);

  // 深夜は初乗距離・加算距離・加算時間がすべて 1/1.2 になる = 積算量を1.2倍して数える
  const weighted = equiv * (night ? NIGHT_RATE : 1);
  const useInitial = Math.min(meter.initialRemaining, weighted);
  const rest = weighted - useInitial;

  return {
    ...meter,
    initialRemaining: meter.initialRemaining - useInitial,
    extra: meter.extra + rest,
    lowSpeedSeconds: meter.lowSpeedSeconds + (low ? seconds : 0),
    movingDistance: meter.movingDistance + (low ? 0 : distanceM),
    nightApplied: meter.nightApplied || night,
  };
}

/** メーター表示額（迎車料金・アプリ使用料を含まない） */
export function meterFare(meter: MeterState, area: AreaTariff): number {
  // 初乗運賃は深夜も同額（初乗距離が短くなる）
  const base = area.initialFare;
  if (meter.initialRemaining > 0) return base;
  // 初乗距離を超えた瞬間に1回目の加算、以後 加算距離ごとに加算
  const units = Math.max(1, Math.ceil(meter.extra / area.unitDistance - 1e-9));
  return base + units * ADD_FARE;
}

/** 次の加算までの残り換算距離(m) */
export function distanceToNextAdd(meter: MeterState, area: AreaTariff, night = false): number {
  const scale = night ? NIGHT_RATE : 1;
  if (meter.initialRemaining > 0) return meter.initialRemaining / scale;
  const r = meter.extra % area.unitDistance;
  return (r === 0 ? area.unitDistance : area.unitDistance - r) / scale;
}

export type FareBreakdown = {
  meter: number;
  pickupFee: number;
  appFee: number;
  total: number;
};

export function fareBreakdown(
  meter: MeterState,
  area: AreaTariff,
  app: DispatchApp,
): FareBreakdown {
  const m = meterFare(meter, area);
  const appFee = APP_FEES[app];
  return { meter: m, pickupFee: PICKUP_FEE, appFee, total: m + PICKUP_FEE + appFee };
}

/** 2点間の距離(m)（ハバーサイン） */
export function haversine(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371008.8;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}
