import { AppleMaps } from 'expo-maps';
import { useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import type { RoutePoint } from '@/lib/trips';

export const PICKUP_COLOR = '#F59E0B';
export const RIDE_COLOR = '#2563EB';

type Props = {
  route: RoutePoint[];
  style?: StyleProp<ViewStyle>;
  /** 計測中：現在地を追いかける */
  live?: boolean;
};

type Coord = { latitude: number; longitude: number };
type Line = { id: string; coordinates: Coord[]; color: string; width: number };

function buildPolylines(route: RoutePoint[]): Line[] {
  const lines: Line[] = [];
  let currentPhase: number | null = null;
  for (const [lat, lng, phase] of route) {
    const point = { latitude: lat, longitude: lng };
    const current = lines[lines.length - 1];
    if (!current || phase !== currentPhase) {
      const prevLast = current?.coordinates[current.coordinates.length - 1];
      lines.push({
        id: `seg-${lines.length}`,
        // 迎車→実車の切り替わりで線が途切れないよう直前の点から始める
        coordinates: prevLast ? [prevLast, point] : [point],
        color: phase === 1 ? RIDE_COLOR : PICKUP_COLOR,
        width: 5,
      });
      currentPhase = phase;
    } else {
      current.coordinates.push(point);
    }
  }
  return lines.filter((l) => l.coordinates.length >= 2);
}

function buildMarkers(route: RoutePoint[], live: boolean): AppleMaps.Marker[] {
  if (route.length === 0) return [];
  const markers: AppleMaps.Marker[] = [];
  const first = route[0];
  if (first[2] === 0) {
    markers.push({
      id: 'pickup-start',
      coordinates: { latitude: first[0], longitude: first[1] },
      title: '迎車開始',
      systemImage: 'car.fill',
      tintColor: PICKUP_COLOR,
    });
  }
  const board = route.find((p) => p[2] === 1);
  if (board) {
    markers.push({
      id: 'board',
      coordinates: { latitude: board[0], longitude: board[1] },
      title: '乗車（実車）',
      systemImage: 'person.fill',
      tintColor: RIDE_COLOR,
    });
  }
  if (!live) {
    const last = route[route.length - 1];
    markers.push({
      id: 'alight',
      coordinates: { latitude: last[0], longitude: last[1] },
      title: '降車（支払）',
      systemImage: 'flag.checkered',
      tintColor: '#DC2626',
    });
  }
  return markers;
}

function fitCamera(route: RoutePoint[]) {
  if (route.length === 0) return undefined;
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const [lat, lng] of route) {
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
    minLng = Math.min(minLng, lng);
    maxLng = Math.max(maxLng, lng);
  }
  const span = Math.max(maxLng - minLng, (maxLat - minLat) * 1.3, 0.002);
  const zoom = Math.min(17, Math.max(4, Math.log2(360 / span) - 0.8));
  return {
    coordinates: { latitude: (minLat + maxLat) / 2, longitude: (minLng + maxLng) / 2 },
    zoom,
  };
}

export function TripMap({ route, style, live = false }: Props) {
  const ref = useRef<AppleMaps.MapView>(null);
  const polylines = useMemo(() => buildPolylines(route), [route]);
  const markers = useMemo(() => buildMarkers(route, live), [route, live]);
  const initialCamera = useMemo(
    () => (live && route.length > 0
      ? { coordinates: { latitude: route[route.length - 1][0], longitude: route[route.length - 1][1] }, zoom: 15 }
      : fitCamera(route)),
    // 初期表示時のみ計算
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const last = route[route.length - 1];
  useEffect(() => {
    if (!live || !last) return;
    ref.current?.setCameraPosition({
      coordinates: { latitude: last[0], longitude: last[1] },
      zoom: 15,
    });
  }, [live, last]);

  if (Platform.OS !== 'ios') {
    return (
      <View style={[styles.placeholder, style]}>
        <Text style={styles.placeholderText}>地図はiPhoneでのみ表示されます</Text>
      </View>
    );
  }

  return (
    <AppleMaps.View
      ref={ref}
      style={[styles.map, style]}
      cameraPosition={initialCamera}
      polylines={polylines}
      markers={markers}
      properties={{ isMyLocationEnabled: live }}
    />
  );
}

const styles = StyleSheet.create({
  map: { width: '100%', borderRadius: 16, overflow: 'hidden' },
  placeholder: {
    width: '100%',
    borderRadius: 16,
    backgroundColor: '#8882',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: { color: '#888' },
});
