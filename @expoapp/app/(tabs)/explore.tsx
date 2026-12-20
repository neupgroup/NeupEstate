import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { StatusBar } from 'expo-status-bar';
import { Animated, Image, NativeScrollEvent, NativeSyntheticEvent, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Text } from '@neup/components/ui/text';
import theme from '@base/theme.json';
import { BaseIcon } from '@/components/elements/base-icon';
import { HeaderFloating, HeaderStatic } from '@neup/components/ui/header';
import { CardGroup, CardGroupItem } from '@/components/elements/card-group';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { listMostListedExploreLocations, type ExploreLocation } from '@/services/locations/list-explore';
import { useTabReselect } from '@/data/tab-reselect';

const TAB_DOUBLE_TAP_INTERVAL_MS = 350;

type TrendingDestination = {
  id: string;
  slug: string;
  name: string;
  count: string;
  image: string;
};

const betweenSectionsGap = theme.spacing.betweenSections;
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
  return locations.map((location) => {
    return {
      id: String(location.id),
      slug: location.slug || location.title.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      name: location.title,
      count: location.parent?.title ?? 'Explore homes',
      image: getLocationImageUrl(location.images)
        ?? getLocationImageUrl(location.image)
        ?? getLocationImageUrl(location.imageUrl)
        ?? '',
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
  const scrollRef = useRef<ScrollView>(null);
  const lastTabPressAt = useRef(0);
  const { destinations, loading, error } = useMostListedDestinations(retryKey);
  useTabReselect('explore', () => {
    const now = Date.now();
    if (now - lastTabPressAt.current <= TAB_DOUBLE_TAP_INTERVAL_MS) {
      lastTabPressAt.current = 0;
      router.push('/search');
      return;
    }
    lastTabPressAt.current = now;
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  });

  // Keep the shared sticky header synchronized with Explore scrolling.
  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    scrollY.setValue(Math.max(0, event.nativeEvent.contentOffset.y));
  }

  return <View style={[s.page, { backgroundColor: colors.background }]}>
    <StatusBar style="dark" />
    <HeaderFloating scrollY={scrollY} headerHeight={headerHeight} style={{ backgroundColor: colors.background, borderBottomColor: colors.border }}><Text name="title2" size={20} lineHeight={27}>Let's find a Place!</Text></HeaderFloating>
    <Animated.ScrollView ref={scrollRef} contentContainerStyle={s.content} onScroll={handleScroll} scrollEventThrottle={16}>
      <HeaderStatic onHeightChange={setHeaderHeight} style={[s.exploreHeader, s.compactHeaderSpacing]}><Text name="title">Let's find a Place!</Text><Text name="exploreSubtitle" style={s.introSubtitle}>Find a neighbourhood that feels like you.</Text></HeaderStatic>
      <CardGroup style={s.searchActions}>
        <CardGroupItem style={s.searchCard}><TouchableOpacity style={s.search} activeOpacity={0.8} accessibilityRole="button" onPress={() => router.push('/search')}><BaseIcon name="search" size={18} color={colors.text} style={s.searchIcon} /><Text name="explorePlaceholder" color={colors.muted}>Search a city or neighborhood</Text></TouchableOpacity></CardGroupItem>
        <CardGroupItem style={s.mapExploreCardSurface}><TouchableOpacity style={s.mapExploreCard} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel="Explore locations in map view" onPress={() => router.push('/explore/maps')}>
          <View style={[s.mapExploreIcon, { backgroundColor: colors['accent--subtle'] }]}><BaseIcon name="location" size={20} color={colors.accent} /></View>
          <View style={s.mapExploreCopy}><Text name="title3" color={colors.text}>Explore in maps view</Text><Text name="caption" color={colors.muted}>See places on the map</Text></View>
          <BaseIcon name="arrow-left" rotation={180} size={16} color={colors.accent} />
        </TouchableOpacity></CardGroupItem>
      </CardGroup>
      <Text name="title2">Trending Destinations</Text><Text name="exploreSubtitle" style={s.trendingSubtitle}>Explore places worth calling home.</Text>
      {loading ? <CardGroup style={s.destinationList}>{Array.from({ length: 3 }, (_, index) => <DestinationSkeletonCard key={index} />)}</CardGroup> : null}
      {!loading && error ? <TouchableOpacity accessibilityRole="button" onPress={() => setRetryKey((current) => current + 1)}><Text name="exploreSubtitle" style={s.stateMessage}>Destinations are unavailable right now. Tap to retry.</Text></TouchableOpacity> : null}
      {!loading && !error && destinations.length === 0 ? <Text name="exploreSubtitle" style={s.stateMessage}>No destinations to show yet.</Text> : null}
      {destinations.length ? <CardGroup style={s.destinationList}>{destinations.map(destination => <DestinationCard key={destination.id} destination={destination} onPress={() => router.push(`/locations/${encodeURIComponent(destination.slug)}--${encodeURIComponent(destination.id)}`)} />)}</CardGroup> : null}
      <Text name="title2" color={colors.text} style={s.browseHeading}>Browse by lifestyle</Text><View style={s.tags}>{['Quiet & calm', 'Walkable', 'Room to grow', 'Design lovers'].map(t => <TouchableOpacity style={[s.tag, { backgroundColor: colors['background-card'], borderColor: colors.border }]} key={t}><Text name="exploreTag" color={colors.text}>{t}</Text></TouchableOpacity>)}</View>
    </Animated.ScrollView>
  </View>;
}

// Render a destination image card with corner radii based on its group position.
function DestinationCard({ destination, onPress }: { destination: TrendingDestination; onPress: () => void }) {
  const { colors } = useAppTheme();
  const cardContent = <TouchableOpacity style={[s.cardPressable, !destination.image && s.textOnlyCard]} activeOpacity={0.9} accessibilityRole="button" accessibilityLabel={`View ${destination.name}`} onPress={onPress}>
      {destination.image ? <Image source={{ uri: destination.image }} style={s.image} /> : null}
      <View style={[s.overlay, destination.image ? [s.imageOverlay, { backgroundColor: `${colors['primary--text']}66` }] : s.textOnlyOverlay]}>
        <Text name="explorePlaceName" color={destination.image ? '#fff' : colors.text}>{destination.name}</Text>
        <View style={s.placeCount}><Text name="explorePlaceCount" color={destination.image ? '#fff' : colors.muted}>{destination.count}</Text><BaseIcon name="arrow-left" rotation={180} size={14} color={destination.image ? '#fff' : colors.accent} /></View>
      </View>
    </TouchableOpacity>;
  return <CardGroupItem style={destination.image ? s.card : s.textOnlyCardSurface}>{cardContent}</CardGroupItem>;
}

// Render one image-card placeholder while trending destinations load.
function DestinationSkeletonCard() {
  const { colors } = useAppTheme();
  return <CardGroupItem style={s.skeletonCard}><View style={[s.skeletonImage, { backgroundColor: colors['background--lvl2'] }]} /><View style={[s.skeletonOverlay, { backgroundColor: colors['background--lvl1'] }]}><View style={[s.skeletonName, { backgroundColor: colors['background--lvl2'] }]} /><View style={[s.skeletonCount, { backgroundColor: colors['background--lvl2'] }]} /></View></CardGroupItem>;
}

const s = StyleSheet.create({ page: { flex: 1 }, content: { paddingHorizontal: theme.spacing.space20, paddingBottom: theme.spacing.space100 }, exploreHeader: { marginHorizontal: -theme.spacing.space20 }, compactHeaderSpacing: { marginBottom: -theme.spacing.space10 }, introSubtitle: { marginTop: theme.spacing.headingDescriptionGap }, searchActions: { marginBottom: theme.spacing.space27 }, searchCard: { height: 51, padding: 0 }, search: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: theme.spacing.space15 }, searchIcon: { marginRight: theme.spacing.space8 }, mapExploreCardSurface: { minHeight: 76, padding: 0 }, mapExploreCard: { flex: 1, minHeight: 76, paddingHorizontal: theme.spacing.space16, paddingVertical: theme.spacing.space12, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space12 }, mapExploreIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }, mapExploreCopy: { flex: 1, gap: theme.spacing.space3 }, section: { marginBottom: theme.spacing.space14, marginTop: theme.spacing.space4 }, trendingSubtitle: { marginTop: theme.spacing.headingDescriptionGap, marginBottom: theme.spacing.space16 }, stateMessage: { marginBottom: theme.spacing.space16 }, destinationList: { marginBottom: theme.spacing.space12 }, skeletonCard: { height: 145, padding: 0 }, skeletonImage: { ...StyleSheet.absoluteFillObject }, skeletonOverlay: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 68, padding: theme.spacing.space16, justifyContent: 'center', gap: theme.spacing.space10 }, skeletonName: { width: '48%', height: 15, borderRadius: 7 }, skeletonCount: { width: '30%', height: 10, borderRadius: 6 }, browseHeading: { marginTop: betweenSectionsGap }, card: { height: 145, padding: 0 }, textOnlyCardSurface: { height: 'auto', minHeight: 0, padding: 0 }, textOnlyCard: { flex: 1, padding: 0 }, cardPressable: { flex: 1 }, image: { width: '100%', height: '100%' }, overlay: { padding: theme.spacing.space16 }, imageOverlay: { position: 'absolute', bottom: 0, left: 0, right: 0 }, textOnlyOverlay: { gap: theme.spacing.space4, padding: theme.spacing.space16 }, placeCount: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space6 }, tags: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.space9 }, tag: { borderWidth: 1, borderRadius: 24, paddingHorizontal: theme.spacing.space15, paddingVertical: theme.spacing.space11 } });
