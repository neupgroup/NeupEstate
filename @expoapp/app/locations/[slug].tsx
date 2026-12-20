import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { ProfilePropertyCard, ProfilePropertySkeletonCard } from '@/components/elements/profile-property-card';
import { BaseIcon } from '@/components/elements/base-icon';
import { Text } from '@neup/components/ui/text';
import { logica } from '@neup/logica';
import { getListingLocation, normalizeListing, searchListings, type ListingLocationOption } from '@/data/listings';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Image, NativeScrollEvent, NativeSyntheticEvent, StyleSheet, View } from 'react-native';
import { HeaderFloating, HeaderStatic } from '@neup/components/ui/header';
import theme from '@base/theme.json';
import { listingPath } from '@/components/elements/listing-route';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { CardGroup, CardGroupItem } from '@/components/elements/card-group';
import { listLocationRepresentatives, type LocationRepresentativeRank } from '@/services/locations/list-representatives';

type LocationProperty = Record<string, any> & { id: string };
type LocationProfile = ListingLocationOption & { slug?: string | null; description?: string; lifestyle?: Record<string, unknown>; lifestyleIndex?: Record<string, unknown> };
const sampleLifestyleIndices = [
  { title: 'Walkability', score: 4.5, note: 'Easy to get around' },
  { title: 'Dining', score: 4.0, note: 'Local favorites nearby' },
  { title: 'Quiet', score: 3.5, note: 'A calmer pace of life' },
];
const sampleDesignCards = [
  { title: 'Green streets', detail: 'Tree lined routes and neighborhood parks', icon: 'location' },
  { title: 'Local character', detail: 'Distinctive homes and familiar places', icon: 'home' },
  { title: 'Everyday convenience', detail: 'Useful stops close to home', icon: 'location' },
];

// Split a canonical location slug--id route into its public slug and database UUID.
function parseLocationRoute(value: string): { slug: string; id?: string } {
  const decoded = decodeURIComponent(value);
  const separator = decoded.lastIndexOf('--');
  if (separator < 0) return { slug: decoded };
  return { slug: decoded.slice(0, separator), id: decoded.slice(separator + 2) };
}

// Load location details and its property listings for the detail page.
function useLocationPage(slug: string) {
  const [location, setLocation] = useState<LocationProfile | null>(null);
  const [properties, setProperties] = useState<LocationProperty[]>([]);
  const [rankedRepresentatives, setRankedRepresentatives] = useState<LocationRepresentativeRank[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let current = true;
    async function load() {
      setLoading(true);
      setError(false);
      setRankedRepresentatives([]);
      try {
        const route = parseLocationRoute(slug);
        const match = route.id
          ? await getListingLocation(route.id)
          : (await logica.estate.locations.list({ slug: route.slug, status: 'active', limit: 1 })).body?.data?.[0] ?? null;
        if (!match) { if (current) { setLocation(null); setError(true); } return; }
        const locationSlug = (match as LocationProfile).slug || route.slug;
        const [listingResponse, representatives] = await Promise.all([
          searchListings({ location: match.title, limit: 15 }),
          listLocationRepresentatives(`${locationSlug}--${match.id}`).catch(() => []),
        ]);
        if (!current) return;
        setLocation(match as LocationProfile);
        setProperties(listingResponse.ok && Array.isArray(listingResponse.body?.listings) ? listingResponse.body.listings.map(normalizeListing) as LocationProperty[] : []);
        setRankedRepresentatives(representatives);
      } catch {
        if (current) setError(true);
      } finally {
        if (current) setLoading(false);
      }
    }
    if (slug) void load();
    return () => { current = false; };
  }, [slug]);

  return { location, properties, loading, error };
}

// Read the location from route parameters and render its overview sections.
export default function LocationDetail() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const { slug: routeSlug } = useLocalSearchParams<{ slug: string | string[] }>();
  const slug = Array.isArray(routeSlug) ? routeSlug[0] : routeSlug ?? '';
  const { location, properties, loading, error } = useLocationPage(slug);
  const [headerHeight, setHeaderHeight] = useState(0);
  const scrollY = useRef(new Animated.Value(0)).current;
  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    scrollY.setValue(Math.max(0, event.nativeEvent.contentOffset.y));
  }

  return <View style={[styles.page, { backgroundColor: colors.background }]}>
    <HeaderFloating scrollY={scrollY} headerHeight={headerHeight} style={{ backgroundColor: colors.background, borderBottomColor: colors.border }}><View style={styles.floatingTitle}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.floatingBack}><BaseIcon name="arrow-left" size={18} color={colors.text} /></TouchableOpacity><Text name="title2" color={colors.text} size={20} lineHeight={27} numberOfLines={1}>{location?.title ?? 'Location'}</Text></View></HeaderFloating>
    <Animated.ScrollView contentContainerStyle={styles.content} onScroll={handleScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}>
      <HeaderStatic onHeightChange={setHeaderHeight} style={styles.staticHeader}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.back}><BaseIcon name="arrow-left" size={18} color={colors.text} /><Text name="regular" color={colors.text} style={styles.backText}>Back</Text></TouchableOpacity></HeaderStatic>
      {loading ? <View style={styles.loadingCards}>{Array.from({ length: 3 }, (_, index) => <ProfilePropertySkeletonCard key={index} />)}</View> : error || !location ? <Text name="regular" color={colors.muted} style={styles.state}>This location is unavailable.</Text> : <>
        <Text name="title" color={colors.text} style={styles.title}>{location.title}{location.parent?.title ? `, ${location.parent.title}` : ''}</Text>
        {typeof location.description === 'string' && location.description.trim() ? <Text name="regular" color={colors.muted} style={styles.description}>{location.description}</Text> : null}

        <View style={[styles.statCard, { backgroundColor: colors['accent--subtle'] }]}><Text name="title2" color={colors.text} style={styles.statValue}>{properties.length}</Text><Text name="caption" color={colors.muted} style={styles.statLabel}>Listings</Text></View>

        <Text name="title2" color={colors.text} style={styles.sectionTitle}>Lifestyle</Text>
        <CardGroup style={styles.lifestyleGrid}>{sampleLifestyleIndices.map((item) => <CardGroupItem key={item.title} style={styles.indexCard}><View style={styles.indexHeader}><Text name="caption" color={colors.muted} style={styles.statLabel}>{item.title}</Text><View style={styles.rating}><Text name="title3" color={colors.text} style={styles.indexScore}>{item.score % 1 ? item.score.toFixed(1) : item.score.toFixed(0)}</Text><Text name="title3" style={[styles.starIcon, { color: colors.accent }]}>★</Text></View></View><Text name="caption" color={colors.muted} style={styles.indexNote}>{item.note}</Text></CardGroupItem>)}</CardGroup>
        <Text name="title3" color={colors.text} style={styles.designHeading}>Neighborhood highlights</Text>
        <CardGroup style={styles.highlightGroup}>{sampleDesignCards.map((item) => <CardGroupItem key={item.title} style={styles.designCard}><View style={[styles.designIcon, { backgroundColor: colors['accent--subtle'] }]}><BaseIcon name={item.icon as 'home' | 'location'} size={18} color={colors.accent} /></View><View style={styles.designCopy}><Text name="title3" color={colors.text} style={styles.lifestyleValue}>{item.title}</Text><Text name="caption" color={colors.muted} style={styles.indexNote}>{item.detail}</Text></View><BaseIcon name="arrow-left" rotation={180} size={15} color={colors.muted} /></CardGroupItem>)}</CardGroup>

        <Text name="title2" color={colors.text} style={styles.sectionTitle}>Properties</Text>
        {properties.length ? <CardGroup style={styles.propertyGroup}>{properties.map((property) => <ProfilePropertyCard key={String(property.id)} property={property} grouped onPress={() => router.push(listingPath(property))} />)}</CardGroup> : <Text name="caption" color={colors.muted} style={styles.empty}>No properties listed here yet.</Text>}

        <Text name="title2" color={colors.text} style={styles.sectionTitle}>Agencies, Developers &amp; Agents</Text>
        {rankedRepresentatives.length ? <CardGroup>{rankedRepresentatives.map((representative, index) => <CardGroupItem key={`${representative.slug || representative.name}-${index}`} style={styles.agentCard}>{representative.image ? <Image source={{ uri: representative.image }} style={styles.agentImage} /> : <View style={[styles.agentImage, { backgroundColor: colors['background--lvl2'] }]} />}<View style={styles.agentInfo}><Text name="title3" color={colors.text}>{representative.name}</Text><Text name="caption" color={colors.muted} style={styles.statLabel}>{representative.type} · {representative.listingCount} {representative.listingCount === 1 ? 'listing' : 'listings'}</Text></View></CardGroupItem>)}</CardGroup> : <Text name="caption" color={colors.muted} style={styles.empty}>No agencies, developers, or agents listed here yet.</Text>}
      </>}
    </Animated.ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1 }, content: { paddingHorizontal: theme.spacing.space20, paddingBottom: theme.spacing.space60 }, staticHeader: { marginHorizontal: -theme.spacing.space20, paddingBottom: theme.spacing.space8 }, loadingCards: { marginTop: theme.spacing.space20 }, floatingTitle: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space8 }, floatingBack: { width: 26, height: 44, justifyContent: 'center' },
  back: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space6 }, backText: {},
  title: { marginTop: theme.spacing.space12 }, description: { marginTop: theme.spacing.space8, lineHeight: 21 }, state: { marginTop: theme.spacing.space40, textAlign: 'center' },
  statCard: { borderRadius: 16, padding: theme.spacing.space18, marginTop: theme.spacing.space20 }, statValue: {}, statLabel: { textTransform: 'capitalize', marginTop: theme.spacing.space4 }, sectionTitle: { marginTop: theme.spacing.space27, marginBottom: theme.spacing.space12 },
  lifestyleGrid: { marginBottom: theme.spacing.space8 }, indexCard: { padding: theme.spacing.space14 }, indexHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, rating: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space4 }, starIcon: { fontSize: 17 }, indexNote: { marginTop: theme.spacing.space6 }, designHeading: { marginTop: theme.spacing.space18, marginBottom: theme.spacing.space10 }, highlightGroup: { marginBottom: theme.spacing.space8 }, designCard: { flexDirection: 'row', alignItems: 'center', padding: theme.spacing.space14, borderRadius: 0, borderWidth: 0, marginBottom: 0 }, designIcon: { width: 38, height: 38, borderRadius: 12, justifyContent: 'center', alignItems: 'center' }, designCopy: { flex: 1, marginHorizontal: theme.spacing.space10 }, lifestyleValue: { marginTop: theme.spacing.space2 }, empty: { marginVertical: theme.spacing.space8 }, propertyGroup: { marginBottom: theme.spacing.space8 }, agentCard: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space12, padding: theme.spacing.space12 }, agentImage: { width: 46, height: 46, borderRadius: 23 }, agentInfo: { flex: 1 },
});
