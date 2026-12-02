import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';

import type { AreaId, DispatchApp } from './fare';

/** [緯度, 経度, 0=迎車 / 1=実車] */
export type RoutePoint = [number, number, 0 | 1];

export type Trip = {
  id: string;
  area: AreaId;
  app: DispatchApp;
  /** 迎車開始（迎車ボタンを押さず実車にした場合は null） */
  pickupStartAt: number | null;
  rideStartAt: number;
  paidAt: number;
  pickupDistance: number;
  rideDistance: number;
  lowSpeedSeconds: number;
  nightApplied: boolean;
  meterFare: number;
  pickupFee: number;
  appFee: number;
  meterTotal: number;
  /** 事前確定運賃（支払時に入力） */
  fixedFare: number;
  route: RoutePoint[];
};

const KEY = 'trips.v1';

let trips: Trip[] = load();
const listeners = new Set<() => void>();

function load(): Trip[] {
  try {
    const raw = Storage.getItemSync(KEY);
    return raw ? (JSON.parse(raw) as Trip[]) : [];
  } catch {
    return [];
  }
}

function commit(next: Trip[]) {
  trips = next;
  Storage.setItemSync(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

export function addTrip(trip: Trip) {
  commit([trip, ...trips]);
}

export function updateTrip(id: string, patch: Partial<Trip>) {
  commit(trips.map((t) => (t.id === id ? { ...t, ...patch } : t)));
}

export function deleteTrip(id: string) {
  commit(trips.filter((t) => t.id !== id));
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useTrips(): Trip[] {
  return useSyncExternalStore(subscribe, () => trips);
}

export function useTrip(id: string | undefined): Trip | undefined {
  const all = useTrips();
  return all.find((t) => t.id === id);
}

/** 稼働日のキー。深夜帯をまたぐ勤務を考慮し、朝5時を日付の区切りにする */
export function workDayKey(timeMs: number): string {
  const d = new Date(timeMs - 5 * 60 * 60 * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
