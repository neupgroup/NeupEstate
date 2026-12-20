import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MapView, { Marker, Polyline, type Region } from 'react-native-maps';
import { useRouter } from 'expo-router';
import { useUserInfo } from '@neup/auth/auth';
import { Text } from '@neup/components/ui/text';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { AppPressable } from '@/components/elements/touch-feedback';
import { BaseIcon } from '@/components/elements/base-icon';
import { getMovementHistory } from '@/data/movement-history';
import { listMovementHistory } from '@/services/movement-history/list';
import type { ServerMovementRecord } from '@/services/movement-history/list';
import theme from '@base/theme.json';

type Coordinate = { latitude: number; longitude: number };
const DEFAULT_REGION: Region = { latitude: 27.7172, longitude: 85.324, latitudeDelta: 0.12, longitudeDelta: 0.12 };

// Parse stored latitude/longitude pairs into map coordinates.
function parseCoordinates(value: string): Coordinate | null {
  const [latitude, longitude] = value.split(',').map(Number);
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null;
}

// Show only the signed-in user's location activity on a map.
export default function LocationActivityMapPage() {
  const router = useRouter();
  const user = useUserInfo();
  const ownerId = user.isAuthenticated ? user.account.id : '';
  const { colors } = useAppTheme();
  const mapRef = useRef<MapView>(null);
  const [coordinates, setCoordinates] = useState<Coordinate[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadActivity() {
      try {
        const local = ownerId ? getMovementHistory(ownerId) : [];
        const server: ServerMovementRecord[] = ownerId ? await listMovementHistory(ownerId) : [];
        const merged = new Map<string, string>();
        local.forEach((record) => merged.set(record.id, record.coordinates));
        server.forEach((record) => merged.set(record.id, record.coordinates));
        const points = [...merged.values()].map(parseCoordinates).filter((coordinate): coordinate is Coordinate => Boolean(coordinate));
        if (active) {
          setCoordinates(points);
          const latestCoordinate = points[points.length - 1];
          if (latestCoordinate) mapRef.current?.animateToRegion({ ...latestCoordinate, latitudeDelta: 0.12, longitudeDelta: 0.12 }, 350);
        }
      } catch {
        const local = ownerId ? getMovementHistory(ownerId) : [];
        if (active) {
          const points = local.map(({ coordinates: value }) => parseCoordinates(value)).filter((coordinate): coordinate is Coordinate => Boolean(coordinate));
          setCoordinates(points);
          const latestCoordinate = points[points.length - 1];
          if (latestCoordinate) mapRef.current?.animateToRegion({ ...latestCoordinate, latitudeDelta: 0.12, longitudeDelta: 0.12 }, 350);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadActivity();
    return () => { active = false; };
  }, [ownerId]);

  const initialRegion = coordinates.length ? { ...coordinates[coordinates.length - 1], latitudeDelta: 0.12, longitudeDelta: 0.12 } : DEFAULT_REGION;
  return <SafeAreaView style={[styles.page, { backgroundColor: colors.background }]} edges={['top']}>
    <MapView ref={mapRef} style={StyleSheet.absoluteFill} initialRegion={initialRegion} accessibilityLabel="Your location activity map">
      {coordinates.length > 1 ? <Polyline coordinates={coordinates} strokeColor={colors.accent} strokeWidth={3} /> : null}
      {coordinates.map((coordinate, index) => <Marker key={`${coordinate.latitude},${coordinate.longitude},${index}`} coordinate={coordinate} anchor={{ x: 0.5, y: 0.5 }}>
        <View style={[styles.mapPoint, { backgroundColor: colors.accent, borderColor: colors['background-card'] }]} />
      </Marker>)}
    </MapView>
    <View style={[styles.header, { backgroundColor: colors.background, borderBottomColor: colors.border }]}>
      <AppPressable style={styles.back} accessibilityRole="button" accessibilityLabel="Back to location activity" onPress={() => router.back()}><BaseIcon name="arrow-left" size={18} color={colors.text} /><Text name="title2" size={20} lineHeight={27} color={colors.text}>Location Activity</Text></AppPressable>
      {loading ? <ActivityIndicator color={colors.accent} /> : null}
    </View>
    <AppPressable style={[styles.teamLocationsButton, { backgroundColor: colors['background-card'], borderColor: colors.border }]} accessibilityRole="button" accessibilityLabel="Team locations">
      <BaseIcon name="user" size={20} color={colors.accent} />
    </AppPressable>
    {!loading && !coordinates.length ? <View style={[styles.empty, { backgroundColor: colors['background-card'] }]}><Text name="title3" color={colors.text}>No location activity yet</Text></View> : null}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1 }, header: { position: 'absolute', zIndex: 2, top: 0, left: 0, right: 0, minHeight: 96, paddingTop: theme.spacing.space20, paddingHorizontal: theme.spacing.space20, paddingBottom: theme.spacing.space10, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  back: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space8 }, empty: { position: 'absolute', left: theme.spacing.space20, right: theme.spacing.space20, bottom: theme.spacing.space24, padding: theme.spacing.space16, borderRadius: 16 },
  teamLocationsButton: { position: 'absolute', zIndex: 3, right: theme.spacing.space16, bottom: theme.spacing.space80, width: 48, height: 48, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', elevation: 3 },
  mapPoint: { width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
});
