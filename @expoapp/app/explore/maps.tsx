import { useEffect, useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MapView, { type Region } from 'react-native-maps';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { AppPressable } from '@/components/elements/touch-feedback';
import { BaseIcon } from '@/components/elements/base-icon';
import { Text } from '@neup/components/ui/text';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { FixedHeader } from '@neup/components/elements/FixedHeader';
import theme from '@base/theme.json';

const KATHMANDU_REGION: Region = {
  latitude: 27.7172,
  longitude: 85.324,
  latitudeDelta: 0.12,
  longitudeDelta: 0.12,
};

// Show a map centered on Kathmandu and let the user select a point to explore.
export default function ExploreMaps() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const mapRef = useRef<MapView>(null);
  const [showsUserLocation, setShowsUserLocation] = useState(false);
  const [currentRegion, setCurrentRegion] = useState<Region>(KATHMANDU_REGION);
  const [currentLocation, setCurrentLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locationRegion, setLocationRegion] = useState<Region | null>(null);
  const previousRegion = useRef<Region | null>(null);

  // Show device coordinates and center the map when location access is already enabled.
  useEffect(() => {
    let isCurrent = true;
    async function loadEnabledLocation() {
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (!isCurrent || permission.status !== 'granted') return;
        const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (!isCurrent) return;
        const coordinate = { latitude: position.coords.latitude, longitude: position.coords.longitude };
        const region = { ...coordinate, latitudeDelta: 0.024, longitudeDelta: 0.024 };
        setShowsUserLocation(true);
        setCurrentLocation(coordinate);
        setCurrentRegion(region);
        setLocationRegion(region);
        previousRegion.current = KATHMANDU_REGION;
        mapRef.current?.animateToRegion(region, 500);
      } catch {
        // Keep the default map view when the device cannot provide a location fix.
      }
    }
    void loadEnabledLocation();
    return () => { isCurrent = false; };
  }, []);

  // Request access and center the map on the device's current position.
  async function showCurrentLocation() {
    if (locationRegion) {
      const regionToRestore = previousRegion.current ?? KATHMANDU_REGION;
      setLocationRegion(null);
      previousRegion.current = null;
      mapRef.current?.animateToRegion(regionToRestore, 500);
      return;
    }

    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== 'granted') return;
    setShowsUserLocation(true);
    const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const coordinate = { latitude: position.coords.latitude, longitude: position.coords.longitude };
    previousRegion.current = currentRegion;
    const zoomedInRegion = { ...coordinate, latitudeDelta: 0.024, longitudeDelta: 0.024 };
    setCurrentLocation(coordinate);
    setCurrentRegion(zoomedInRegion);
    setLocationRegion(zoomedInRegion);
    mapRef.current?.animateToRegion(zoomedInRegion, 500);
  }
  return <SafeAreaView style={[styles.page, { backgroundColor: colors.background }]}>
    <StatusBar style="dark" />
    <MapView
      ref={mapRef}
      style={StyleSheet.absoluteFill}
      initialRegion={KATHMANDU_REGION}
      showsCompass
      showsScale
      showsUserLocation={showsUserLocation}
      onRegionChangeComplete={setCurrentRegion}
      accessibilityLabel="Explore locations map"
    />

    <FixedHeader style={{ backgroundColor: colors.background, borderBottomColor: colors.border }}>
      <View style={styles.headerRow}>
        <AppPressable style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back to Explore" onPress={() => router.back()}>
          <BaseIcon name="arrow-left" size={18} color={colors.text} />
          <Text name="title2" size={20} lineHeight={27} color={colors.text} numberOfLines={1}>Explore Maps</Text>
        </AppPressable>
        <AppPressable style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Search locations" onPress={() => router.push('/search')}>
          <BaseIcon name="search" size={18} color={colors.text} />
        </AppPressable>
      </View>
    </FixedHeader>

    <AppPressable style={[styles.locationButton, { backgroundColor: colors['background-card'], borderColor: colors.border }]} accessibilityRole="button" accessibilityLabel="Show current location" onPress={() => void showCurrentLocation()}>
      <BaseIcon name="location" size={20} color={colors.accent} />
    </AppPressable>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  headerRow: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space8 },
  iconButton: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  locationButton: { position: 'absolute', zIndex: 4, right: theme.spacing.space16, bottom: theme.spacing.space24, width: 48, height: 48, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', elevation: 3 },
});
