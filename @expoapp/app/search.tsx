import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, NativeSyntheticEvent, NativeScrollEvent } from 'react-native';
import { Input } from '@neup/components/ui/input';
import { Text } from '@neup/components/ui/text';
import { BaseIcon } from '@/components/elements/base-icon';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { normalizeListing, searchListingLocations, searchListings, type ListingLocationOption } from '@/data/listings';
import { HeaderFloating, HeaderStatic } from '@neup/components/ui/header';
import theme from '@base/theme.json';
import { listingPath } from '@/components/elements/listing-route';
import { formatPropertyPrice, getAreaUnitPreference, type AreaUnitPreference } from '@base/area-units';
import { useNumberingSystem } from '@/components/numbering/NumberingSystemProvider';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';

const SEARCH_PAGE_SIZE = 15;

function imageUri(value: unknown): string {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return '';
  const image = value as { uri?: unknown; url?: unknown; src?: unknown };
  return imageUri(image.uri ?? image.url ?? image.src);
}

function propertyImage(item: any) {
  return imageUri(Array.isArray(item.images) ? item.images[0] : item.image);
}

// Parse filters passed from a saved search activity card.
function parseActivityFilters(value: string | string[] | undefined): Record<string, string | number | boolean | null | undefined> {
  const serialized = Array.isArray(value) ? value[0] : value;
  if (!serialized) return {};
  try {
    const parsed = JSON.parse(serialized);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed as Record<string, unknown>).flatMap(([key, filterValue]) => {
      const parameter = key === 'agencyId' ? 'agency' : key === 'agentId' ? 'agent' : key;
      if (filterValue === null || typeof filterValue === 'string' || typeof filterValue === 'number' || typeof filterValue === 'boolean') return [[parameter, filterValue]];
      if (Array.isArray(filterValue)) return [[parameter, filterValue.map(String).join(',')]];
      return [];
    }));
  } catch {
    return {};
  }
}

export default function Search() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const { numberingSystem } = useNumberingSystem();
  const [areaUnitPreference, setAreaUnitPreference] = useState<AreaUnitPreference>('Aana system');
  const { location: locationParam, q: queryParam, filters: filtersParam } = useLocalSearchParams<{ location?: string | string[]; q?: string | string[]; filters?: string | string[] }>();
  const [term, setTerm] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [activityFilters, setActivityFilters] = useState<Record<string, unknown>>({});
  const [locationOptions, setLocationOptions] = useState<ListingLocationOption[]>([]);
  const [loadingLocations, setLoadingLocations] = useState(false);
  const [results, setResults] = useState<any[]>([]);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(0);
  const scrollY = useRef(new Animated.Value(0)).current;
  const currentPage = useRef(1);
  const loadingMoreRef = useRef(false);
  const hasMoreRef = useRef(false);
  const headerTitle = locationFilter
    ? `Homes in ${locationFilter}`
    : submitted ? `Searching ${submitted.trim()}` : 'Search properties';

  useEffect(() => {
    void getAreaUnitPreference().then(setAreaUnitPreference);
  }, []);

  useEffect(() => {
    const location = Array.isArray(locationParam) ? locationParam[0]?.trim() : locationParam?.trim();
    const query = Array.isArray(queryParam) ? queryParam[0]?.trim() : queryParam?.trim();
    const filters = parseActivityFilters(filtersParam);
    const filteredLocation = typeof filters.location === 'string' ? filters.location.trim() : '';
    const initialLocation = location || filteredLocation;
    setActivityFilters(filters);
    setLocationFilter(initialLocation);
    setTerm(query || initialLocation);
    setSubmitted(query ?? '');
  }, [locationParam, queryParam, filtersParam]);

  // Find matching locations while the user types in the search field.
  useEffect(() => {
    const query = term.trim();
    if (query.length < 2 || (locationFilter && query === locationFilter)) {
      setLocationOptions([]);
      setLoadingLocations(false);
      return;
    }

    let isCurrent = true;
    const timer = setTimeout(() => {
      setLoadingLocations(true);
      void searchListingLocations(query)
        .then((locations) => { if (isCurrent) setLocationOptions(locations); })
        .catch(() => { if (isCurrent) setLocationOptions([]); })
        .finally(() => { if (isCurrent) setLoadingLocations(false); });
    }, 250);

    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [term, locationFilter]);

  // Keep the shared header animation synchronized with the search scroll position.
  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    scrollY.setValue(Math.max(0, event.nativeEvent.contentOffset.y));
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const distanceToBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    if (results.length >= SEARCH_PAGE_SIZE && distanceToBottom <= layoutMeasurement.height * 0.75 && hasMoreRef.current && !loadingMoreRef.current) {
      void loadMoreResults();
    }
  }

  // Fetch the next page when the user approaches the end of the current results.
  async function loadMoreResults() {
    const query = submitted.trim();
    const location = locationFilter.trim();
    if ((!query && !location && !Object.keys(activityFilters).length) || loading || loadingMoreRef.current || !hasMoreRef.current) return;

    loadingMoreRef.current = true;
    setLoadingMore(true);
    const nextPage = currentPage.current + 1;
    try {
      const response = await searchListings({ ...activityFilters, q: query || undefined, location: location || undefined, offset: (nextPage - 1) * SEARCH_PAGE_SIZE, limit: SEARCH_PAGE_SIZE, trackActivity: true });
      const nextProperties = response.ok && Array.isArray(response.body?.listings) ? response.body.listings.map(normalizeListing) : [];
      if (!nextProperties.length) {
        hasMoreRef.current = false;
        return;
      }
      currentPage.current = nextPage;
      hasMoreRef.current = nextProperties.length === SEARCH_PAGE_SIZE;
      setResults((current) => [...current, ...nextProperties]);
      if (typeof response.body?.totalCount === 'number') setTotalCount(response.body.totalCount);
    } catch {
      // Allow the user to retry by scrolling near the bottom again.
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    const query = submitted.trim();
    const location = locationFilter.trim();
    if (!query && !location && !Object.keys(activityFilters).length) { setResults([]); setTotalCount(null); currentPage.current = 1; return; }
    currentPage.current = 1;
    hasMoreRef.current = false;
    loadingMoreRef.current = false;
    setResults([]);
    setTotalCount(null);
    setLoading(true);
    void searchListings({ ...activityFilters, q: query || undefined, location: location || undefined, offset: 0, limit: SEARCH_PAGE_SIZE, trackActivity: true })
      .then((response) => {
        const properties = response.ok && Array.isArray(response.body?.listings) ? response.body.listings.map(normalizeListing) : [];
        setResults(properties);
        hasMoreRef.current = properties.length === SEARCH_PAGE_SIZE;
        setTotalCount(response.ok && typeof response.body?.totalCount === 'number' ? response.body.totalCount : properties.length);
      })
      .catch(() => { setResults([]); setTotalCount(0); hasMoreRef.current = false; })
      .finally(() => setLoading(false));
  }, [submitted, locationFilter, activityFilters]);

  return <View style={[styles.page, { backgroundColor: colors.background }]}>
    <HeaderFloating scrollY={scrollY} headerHeight={headerHeight}>
      <View style={styles.floatingHeaderContent}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.floatingBack}><BaseIcon name="arrow-left-bold" size={20} color={colors.text} /></TouchableOpacity><Text name="title2" color={colors.text} size={20} lineHeight={27} numberOfLines={1}>{headerTitle}</Text></View>
    </HeaderFloating>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" onScroll={handleScroll} scrollEventThrottle={100}>
        <HeaderStatic onHeightChange={setHeaderHeight} style={styles.compactHeaderSpacing}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.staticBack}><BaseIcon name="arrow-left" size={18} color={colors.text} /><Text name="regular" color={colors.text} style={styles.backLabel}>Back</Text></TouchableOpacity>
          <Text name="title">{locationFilter ? `Homes in ${locationFilter}` : 'Search properties'}</Text>
          <Text name="regular" color={colors.muted} style={styles.description}>{locationFilter ? `Properties available in ${locationFilter}.` : 'Find a home that fits what you need.'}</Text>
          <Input autoFocus value={term} onChangeText={(value) => { setTerm(value); if (locationFilter) setLocationFilter(''); }} onSubmitEditing={() => { setLocationOptions([]); setSubmitted(term); }} placeholder="City, neighborhood, or ZIP" placeholderTextColor={colors.muted} style={[styles.search, { backgroundColor: colors['background-card'], borderColor: colors.border, color: colors.text }]} returnKeyType="search" postIcon={<BaseIcon name="search" size={18} color={colors.accent} />} postAction={() => { setLocationOptions([]); setSubmitted(term); }} />
          {locationOptions.length > 0 ? <View style={[styles.locationOptions, { backgroundColor: colors['background-card'], borderColor: colors.border }]}>{locationOptions.map((location) => <TouchableOpacity key={location.id} accessibilityRole="button" onPress={() => { setLocationOptions([]); setSubmitted(''); setTerm(location.title); setLocationFilter(location.title); }} style={styles.locationOption}><BaseIcon name="location" size={16} color={colors.accent} /><View style={styles.locationOptionCopy}><Text name="regular" color={colors.text}>{location.title}</Text>{location.parent?.title ? <Text name="caption" color={colors.muted}>{location.parent.title}</Text> : null}</View></TouchableOpacity>)}</View> : null}
          {loadingLocations ? <ActivityIndicator color={colors.accent} style={styles.locationLoading} /> : null}
          {!loading && (submitted || locationFilter) && <Text name="caption" color={colors.muted} style={styles.resultLabel}>{totalCount ?? results.length} result{(totalCount ?? results.length) === 1 ? '' : 's'} for {locationFilter || submitted.trim().charAt(0).toUpperCase() + submitted.trim().slice(1)}</Text>}
        </HeaderStatic>
        {loading && <ActivityIndicator color={colors.accent} style={styles.status} />}

        {results.map((item) => <TouchableOpacity key={String(item.id)} style={[styles.card, { backgroundColor: colors['background-card'], borderColor: colors.border }]} onPress={() => router.push(listingPath(item))}>{propertyImage(item) ? <Image source={{ uri: propertyImage(item) }} style={styles.image} /> : <View style={[styles.image, { backgroundColor: colors['background--lvl1'] }]} />}<View style={styles.info}><Text name="title2" color={colors['primary--text']}>{formatPropertyPrice(item.price, item.area ?? item.details?.house?.area ?? item.details?.apartment?.area ?? item.details?.land?.area, item.areaUnit ?? item.details?.areaUnit ?? item.details?.house?.areaUnit ?? item.details?.apartment?.areaUnit ?? item.details?.land?.areaUnit, areaUnitPreference, numberingSystem)}</Text><Text name="title2" color={colors.text} style={styles.name}>{item.title || item.description || 'Property listing'}</Text></View></TouchableOpacity>)}
        {loadingMore && <ActivityIndicator color={colors.accent} style={styles.status} />}
      </ScrollView>
    </KeyboardAvoidingView>
  </View>;
}

const styles = StyleSheet.create({ page: { flex: 1 }, compactHeaderSpacing: { marginBottom: -theme.spacing.space10 }, floatingHeaderContent: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space2 }, floatingBack: { width: 24, height: 44, justifyContent: 'center' }, staticBack: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space6 }, backLabel: {}, description: { marginTop: theme.spacing.headingDescriptionGap }, search: { marginHorizontal: 0, marginTop: theme.spacing.space8, marginBottom: 0, height: 52, borderRadius: 14, borderWidth: 1 }, locationOptions: { marginTop: theme.spacing.space6, borderWidth: 1, borderRadius: 14, overflow: 'hidden' }, locationOption: { minHeight: 52, paddingHorizontal: theme.spacing.space12, paddingVertical: theme.spacing.space8, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space10 }, locationOptionCopy: { flex: 1 }, locationLoading: { marginTop: theme.spacing.space8 }, searchIcon: { fontSize: 25 }, resultLabel: { marginTop: theme.spacing.space2 }, status: { marginTop: theme.spacing.space10 }, content: { paddingBottom: theme.spacing.space35 }, card: { borderWidth: 1, borderRadius: 16, overflow: 'hidden', marginHorizontal: theme.spacing.space20, marginBottom: theme.spacing.space14, flexDirection: 'row', padding: theme.spacing.space10 }, image: { width: 110, height: 110, borderRadius: 11 }, info: { flex: 1, padding: theme.spacing.space12 }, name: { marginTop: theme.spacing.space7 } });
