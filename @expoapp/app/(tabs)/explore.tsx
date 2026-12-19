import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { StatusBar } from 'expo-status-bar';
import { Animated, Image, NativeScrollEvent, NativeSyntheticEvent, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Text } from '@neup/components/ui/text';
import theme from '@base/theme.json';
import { BaseIcon } from '@/components/elements/base-icon';
import { HeaderFloating, HeaderStatic } from '@neup/components/ui/header';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { listMostListedExploreLocations, type ExploreLocation } from '@/services/locations/list-explore';

type TrendingDestination = {
  id: string;
  slug: string;
  name: string;
  count: string;
  image: string;
};

const betweenSectionsGap = theme.spacing.betweenSections;
const destinationImages = [
  'https://images.unsplash.com/photo-1531218150217-54595bc2b934?w=800&q=85',
  'https://images.unsplash.com/photo-1510798831971-661eb04b3739?w=800&q=85',
  'https://images.unsplash.com/photo-1494526585095-c41746248156?w=800&q=85',
];

// Read a usable image URL from the JSON image values stored on a location.
function getLocationImageUrl(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value;
  if (Array.isArray(value)) {
    for (const image of value) {
      const imageUrl = getLocationImageUrl(image);
      if (imageUrl) return imageUrl;
    }
    return null;
  }
  if (value && typeof value === 'object') {
    const image = value as Record<string, unknown>;
    return getLocationImageUrl(image.url ?? image.uri ?? image.src ?? image.resource ?? image.image);
  }
  return null;
}

// Convert API location records into the compact cards used by Explore.
function toTrendingDestinations(locations: ExploreLocation[]): TrendingDestination[] {
  return locations.map((location, index) => {
    return {
      id: String(location.id),
      slug: location.slug || location.title.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      name: location.title,
      count: location.parent?.title ?? 'Explore homes',
      image: getLocationImageUrl(location.images)
        ?? getLocationImageUrl(location.image)
        ?? getLocationImageUrl(location.imageUrl)
        ?? destinationImages[index % destinationImages.length],
    };
  });
}

// Load most-listed destination data from the estate locations API.
function useMostListedDestinations(retryKey: number) {
  const [destinations, setDestinations] = useState<TrendingDestination[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useFocusEffect(useCallback(() => {
    let isCurrent = true;
    setLoading(true);
    setError(false);

    async function loadDestinations() {
      try {
        const response = await listMostListedExploreLocations();
        if (!isCurrent) return;
        const locations = response.body?.data;
        if (!response.ok || !locations) {
          setError(true);
          return;
        }
        setDestinations(toTrendingDestinations(locations));
      } catch {
        if (isCurrent) setError(true);
      } finally {
        if (isCurrent) setLoading(false);
      }
    }

    void loadDestinations();
    return () => { isCurrent = false; };
  }, [retryKey]));

  return { destinations, loading, error };
}

export default function Explore() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const [headerHeight, setHeaderHeight] = useState(0);
  const [retryKey, setRetryKey] = useState(0);
  const scrollY = useRef(new Animated.Value(0)).current;
  const { destinations, loading, error } = useMostListedDestinations(retryKey);

  // Keep the shared sticky header synchronized with Explore scrolling.
  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    scrollY.setValue(Math.max(0, event.nativeEvent.contentOffset.y));
  }

  return <View style={[s.page, { backgroundColor: colors.background }]}>
    <StatusBar style="dark" />
    <HeaderFloating scrollY={scrollY} headerHeight={headerHeight}><Text name="title2" size={20} lineHeight={27}>Let's find a Place!</Text></HeaderFloating>
    <Animated.ScrollView contentContainerStyle={s.content} onScroll={handleScroll} scrollEventThrottle={16}>
      <HeaderStatic onHeightChange={setHeaderHeight} style={[s.exploreHeader, s.compactHeaderSpacing]}><Text name="title">Let's find a Place!</Text><Text name="exploreSubtitle" style={s.introSubtitle}>Find a neighbourhood that feels like you.</Text></HeaderStatic>
      <TouchableOpacity style={[s.search, { backgroundColor: colors['background-card'], borderColor: colors.border }]} activeOpacity={0.8} onPress={() => router.push('/search')}><BaseIcon name="search" size={18} color={colors.text} style={s.searchIcon} /><Text name="explorePlaceholder" color={colors.muted}>Search a city or neighborhood</Text></TouchableOpacity>
      <Text name="title2">Trending Destinations</Text><Text name="exploreSubtitle" style={s.trendingSubtitle}>Explore places worth calling home.</Text>
      {loading ? <View style={s.skeletonList}>{Array.from({ length: 3 }, (_, index) => <DestinationSkeletonCard key={index} />)}</View> : null}
      {!loading && error ? <TouchableOpacity accessibilityRole="button" onPress={() => setRetryKey((current) => current + 1)}><Text name="exploreSubtitle" style={s.stateMessage}>Destinations are unavailable right now. Tap to retry.</Text></TouchableOpacity> : null}
      {!loading && !error && destinations.length === 0 ? <Text name="exploreSubtitle" style={s.stateMessage}>No destinations to show yet.</Text> : null}
      {destinations.map(destination => <TouchableOpacity style={s.card} key={destination.id} activeOpacity={0.9} accessibilityRole="button" accessibilityLabel={`View ${destination.name}`} onPress={() => router.push(`/locations/${encodeURIComponent(destination.slug)}--${encodeURIComponent(destination.id)}`)}><Image source={{ uri: destination.image }} style={s.image} /><View style={s.overlay}><Text name="explorePlaceName">{destination.name}</Text><View style={s.placeCount}><Text name="explorePlaceCount">{destination.count}</Text><BaseIcon name="arrow-left" rotation={180} size={14} color="#fff" /></View></View></TouchableOpacity>)}
      <Text name="title2" color={colors.text} style={s.browseHeading}>Browse by lifestyle</Text><View style={s.tags}>{['Quiet & calm', 'Walkable', 'Room to grow', 'Design lovers'].map(t => <TouchableOpacity style={[s.tag, { backgroundColor: colors['background-card'], borderColor: colors.border }]} key={t}><Text name="exploreTag" color={colors.text}>{t}</Text></TouchableOpacity>)}</View>
    </Animated.ScrollView>
  </View>;
}

// Render one image-card placeholder while trending destinations load.
function DestinationSkeletonCard() {
  const { colors } = useAppTheme();
  return <View style={[s.skeletonCard, { backgroundColor: colors['background--lvl2'] }]}><View style={[s.skeletonOverlay, { backgroundColor: colors['background--lvl1'] }]}><View style={[s.skeletonName, { backgroundColor: colors['background--lvl2'] }]} /><View style={[s.skeletonCount, { backgroundColor: colors['background--lvl2'] }]} /></View></View>;
}

const s = StyleSheet.create({ page: { flex: 1 }, content: { paddingHorizontal: theme.spacing.space20, paddingBottom: theme.spacing.space100 }, exploreHeader: { marginHorizontal: -theme.spacing.space20 }, compactHeaderSpacing: { marginBottom: -theme.spacing.space10 }, introSubtitle: { marginTop: theme.spacing.headingDescriptionGap }, search: { height: 51, borderRadius: 14, borderWidth: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: theme.spacing.space15, marginTop: 0, marginBottom: theme.spacing.space27 }, searchIcon: { marginRight: theme.spacing.space8 }, section: { marginBottom: theme.spacing.space14, marginTop: theme.spacing.space4 }, trendingSubtitle: { marginTop: theme.spacing.headingDescriptionGap, marginBottom: theme.spacing.space16 }, stateMessage: { marginBottom: theme.spacing.space16 }, skeletonList: { gap: theme.spacing.space14 }, skeletonCard: { height: 145, borderRadius: 24, overflow: 'hidden', marginBottom: theme.spacing.space12, justifyContent: 'flex-end' }, skeletonOverlay: { height: 68, padding: theme.spacing.space16, justifyContent: 'center', gap: theme.spacing.space10 }, skeletonName: { width: '48%', height: 15, borderRadius: 7 }, skeletonCount: { width: '30%', height: 10, borderRadius: 6 }, browseHeading: { marginTop: betweenSectionsGap }, card: { height: 145, borderRadius: 24, overflow: 'hidden', marginBottom: theme.spacing.space12 }, image: { width: '100%', height: '100%' }, overlay: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: theme.spacing.space16, backgroundColor: 'rgba(14,43,36,.62)' }, placeCount: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space6 }, tags: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.space9 }, tag: { borderWidth: 1, borderRadius: 24, paddingHorizontal: theme.spacing.space15, paddingVertical: theme.spacing.space11 } });
