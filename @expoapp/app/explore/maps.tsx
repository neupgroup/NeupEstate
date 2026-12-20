import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MapView, { Marker, type MapPressEvent, type Region } from 'react-native-maps';
import { useRouter } from 'expo-router';
import { AppPressable } from '@/components/elements/touch-feedback';
import { BaseIcon } from '@/components/elements/base-icon';
import { Text } from '@neup/components/ui/text';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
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
  const [selectedCoordinate, setSelectedCoordinate] = useState<{ latitude: number; longitude: number } | null>(null);

  // Keep the selected map point in sync with taps on the map.
  function handleMapPress(event: MapPressEvent) {
    setSelectedCoordinate(event.nativeEvent.coordinate);
  }

  return <SafeAreaView style={[styles.page, { backgroundColor: colors.background }]}>
    <StatusBar style="dark" />
    <MapView
      style={StyleSheet.absoluteFill}
      initialRegion={KATHMANDU_REGION}
      onPress={handleMapPress}
      showsCompass
      showsScale
      accessibilityLabel="Explore locations map"
    >
      {selectedCoordinate ? <Marker coordinate={selectedCoordinate} pinColor={colors.accent} /> : null}
    </MapView>

    <View style={[styles.topBar, { backgroundColor: colors.background, borderBottomColor: colors.border }]}>
      <AppPressable style={[styles.iconButton, { backgroundColor: colors['background-card'] }]} accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()}>
        <BaseIcon name="arrow-left" size={18} color={colors.text} />
      </AppPressable>
      <View style={styles.titleCard}>
        <Text name="title3" color={colors.text}>Explore map</Text>
      </View>
      <AppPressable style={[styles.iconButton, { backgroundColor: colors['background-card'] }]} accessibilityRole="button" accessibilityLabel="Search locations" onPress={() => router.push('/search')}>
        <BaseIcon name="search" size={18} color={colors.text} />
      </AppPressable>
    </View>

    <View style={[styles.bottomCard, { backgroundColor: colors['background-card'] }]}>
      <View style={[styles.locationIcon, { backgroundColor: colors['accent--subtle'] }]}>
        <BaseIcon name="location" size={18} color={colors.accent} />
      </View>
      <View style={styles.bottomCopy}>
        <Text name="title3" color={colors.text}>{selectedCoordinate ? 'Area selected' : 'Explore places around Kathmandu'}</Text>
        <Text name="caption" color={colors.muted}>{selectedCoordinate ? 'Tap another spot to move the pin.' : 'Move the map and tap a spot to select it.'}</Text>
      </View>
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  topBar: { zIndex: 1, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space10, paddingHorizontal: theme.spacing.space16, paddingVertical: theme.spacing.space10, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  titleCard: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: theme.spacing.space12 },
  bottomCard: { position: 'absolute', left: theme.spacing.space16, right: theme.spacing.space16, bottom: theme.spacing.space24, minHeight: 78, borderRadius: 20, padding: theme.spacing.space14, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space12 },
  locationIcon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  bottomCopy: { flex: 1, gap: theme.spacing.space4 },
});
