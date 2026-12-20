import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, NativeSyntheticEvent, NativeScrollEvent } from 'react-native';
import { Input } from '@neup/components/ui/input';
import { Text } from '@neup/components/ui/text';
import { BaseIcon } from '@/components/elements/base-icon';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { getSearchHints, listSavedListings, normalizeListing, removeSavedListing, saveListing, searchListingAgents, searchListingLocations, searchListings, type ListingLocationOption } from '@/data/listings';
import { getRecentLocalSearches, recordLocalSearch, type LocalSearchEntry } from '@/data/search-history';
import { HeaderFloating, HeaderStatic } from '@neup/components/ui/header';
import theme from '@base/theme.json';
import { listingPath } from '@/components/elements/listing-route';
import { getAreaUnitPreference, type AreaUnitPreference } from '@base/area-units';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { ListingCard, type ListingCardProperty } from '@/components/elements/listing-card';
import { PropertyCardSkeleton } from '@/components/elements/propertyCard.skeleton';
import { CardGroup, CardGroupVirtualItem } from '@/components/elements/card-group';

const SEARCH_PAGE_SIZE = 15;

// Resolve the first usable image URL from a listing's media representation.
function listingImage(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return listingImage(value[0]);
  if (!value || typeof value !== 'object') return '';
  const image = value as Record<string, unknown>;
  return listingImage(image.uri ?? image.url ?? image.src ?? image.resource);
}

// Convert search API listings to the same card model used by the home feed.
function toListingCardProperty(listing: Record<string, any>): ListingCardProperty {
  const details = listing.details?.house ?? listing.details?.apartment ?? listing.details?.land ?? listing.details?.flat ?? listing.details?.space ?? listing.details ?? {};
  const location = listing.location;
  const locationName = typeof location === 'string' ? location : location?.formatted ?? location?.text ?? location?.name;
  const category = listing.category ?? listing.listingType ?? listing.propertyType ?? listing.type;
  const purpose = String(listing.purpose ?? 'sale').trim();
  const image = listing.images ?? listing.image;
  return {
    id: String(listing.slug ?? listing.id),
    slug: String(listing.slug ?? listing.id),
    listingType: typeof category === 'object' ? String(category?.name ?? category?.title ?? 'Property') : String(category ?? 'Property'),
    purpose: purpose.toLocaleLowerCase().includes('rent') || purpose.toLocaleLowerCase().includes('lease') ? 'Rent' : 'Sale',
    location: typeof locationName === 'string' ? locationName : 'Location unavailable',
    price: listing.price,
    priceArea: listing.area ?? details.area,
    priceAreaUnit: listing.areaUnit ?? details.areaUnit,
    bedrooms: String(details.bedrooms ?? details.bedroom ?? listing.bedrooms ?? listing.bedroom ?? ''),
    bathrooms: String(details.bathrooms ?? details.bathroom ?? listing.bathrooms ?? listing.bathroom ?? ''),
    kitchens: String(details.kitchens ?? details.kitchen ?? listing.kitchens ?? listing.kitchen ?? ''),
    area: details.area ?? listing.area,
    areaUnit: details.areaUnit ?? listing.areaUnit,
    image: listingImage(Array.isArray(image) ? image[0] : image),
  };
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

// Render search hints as a single grouped card with divided rows.
function SearchHintGroup({ title, queries, onSelect }: { title: string; queries: string[]; onSelect: (query: string) => void }) {
  const { colors } = useAppTheme();
  return <View style={styles.hintSection}>
    <Text name="caption" color={colors.muted}>{title}</Text>
    <View style={[styles.hintGroup, { borderColor: colors.border, backgroundColor: colors['background-card'] }]}>
      {queries.map((query, index) => <TouchableOpacity key={`${query}-${index}`} accessibilityRole="button" onPress={() => onSelect(query)} style={[styles.hintRow, index < queries.length - 1 ? { borderBottomColor: colors.border } : { borderBottomWidth: 0 }]}>
        <View style={[styles.hintIcon, { backgroundColor: colors['accent--subtle'] }]}><BaseIcon name="search" size={15} color={colors.accent} /></View>
        <Text name="regular" color={colors.text} style={styles.hintText}>{query}</Text>
        <BaseIcon name="arrow-left" size={14} color={colors.muted} rotation={180} />
      </TouchableOpacity>)}
    </View>
  </View>;
}

export default function Search() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const [areaUnitPreference, setAreaUnitPreference] = useState<AreaUnitPreference>('Aana system');
  const { location: locationParam, q: queryParam, filters: filtersParam } = useLocalSearchParams<{ location?: string | string[]; q?: string | string[]; filters?: string | string[] }>();
  const [term, setTerm] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [isEditingSearch, setIsEditingSearch] = useState(false);
  const [locationFilter, setLocationFilter] = useState('');
  const [activityFilters, setActivityFilters] = useState<Record<string, unknown>>({});
  const [locationResults, setLocationResults] = useState<ListingLocationOption[]>([]);
  const [showAllLocations, setShowAllLocations] = useState(false);
  const [agents, setAgents] = useState<Record<string, any>[]>([]);
  const [recentSearches, setRecentSearches] = useState<LocalSearchEntry[]>([]);
  const [searchHints, setSearchHints] = useState<{ popular: { query: string; count: number }[]; cached: { query: string }[] }>({ popular: [], cached: [] });
  const [results, setResults] = useState<any[]>([]);
  const [savedListingIds, setSavedListingIds] = useState<Set<string>>(new Set());
  const [savingListingIds, setSavingListingIds] = useState<Set<string>>(new Set());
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
    try { setRecentSearches(getRecentLocalSearches()); } catch { setRecentSearches([]); }
    void listSavedListings({ limit: 100, offset: 0 }).then((response) => {
      const body = response.body as any;
      const records = Array.isArray(body?.data) ? body.data : Array.isArray(body?.saved) ? body.saved : Array.isArray(body?.savedProperties) ? body.savedProperties : [];
      if (response.ok && body?.success !== false) {
        setSavedListingIds(new Set(records.map((record: any) => String(record.slug ?? record.propertyId ?? record.property_id ?? record.property?.slug ?? '')).filter(Boolean)));
      }
    }).catch(() => undefined);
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

  // Load the account's latest searches and popular phrases as search hints, never locations.
  useEffect(() => {
    const query = term.trim();
    let isCurrent = true;
    const timer = setTimeout(() => { void getSearchHints(query || undefined).then((body) => {
      if (!isCurrent) return;
      const result = body.result;
      setSearchHints({ popular: result?.popular ?? [], cached: result?.cached ?? [] });
    }).catch(() => { if (isCurrent) setSearchHints({ popular: [], cached: [] }); }); }, query ? 250 : 0);
    return () => { isCurrent = false; clearTimeout(timer); };
  }, [term]);

  const visibleCachedHints = searchHints.cached.slice(0, 5);
  const visiblePopularHints = searchHints.popular.slice(0, 5);

  // Submit a query and retain it in the device's local search history.
  function submitSearch(query: string) {
    const normalizedQuery = query.trim();
    if (normalizedQuery) {
      try {
        recordLocalSearch(normalizedQuery);
        setRecentSearches(getRecentLocalSearches());
      } catch { /* Search can continue if local history is unavailable. */ }
    }
    setSubmitted(normalizedQuery);
    setIsEditingSearch(false);
  }

  // Keep the shared header animation synchronized with the search scroll position.
  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const offsetY = Math.max(0, event.nativeEvent.contentOffset.y);
    scrollY.setValue(offsetY);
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

  // Load related locations and agents only after the user submits a search.
  useEffect(() => {
    const query = (locationFilter || submitted).trim();
    if (loading || query.length < 2) {
      if (!query) { setLocationResults([]); setAgents([]); }
      return;
    }
    let isCurrent = true;
    void Promise.all([searchListingLocations(query), searchListingAgents(query)]).then(([locations, matchingAgents]) => {
      if (!isCurrent) return;
      setLocationResults(locations.slice(0, 8));
      setShowAllLocations(false);
      setAgents(matchingAgents.slice(0, 3));
    }).catch(() => { if (isCurrent) { setLocationResults([]); setAgents([]); } });
    return () => { isCurrent = false; };
  }, [submitted, locationFilter, loading]);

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
          <Input autoFocus value={term} onChangeText={(value) => { setTerm(value); setIsEditingSearch(true); if (locationFilter) setLocationFilter(''); }} onSubmitEditing={() => submitSearch(term)} placeholder="City, neighborhood, or ZIP" placeholderTextColor={colors.muted} style={[styles.search, { backgroundColor: colors['background-card'], borderColor: colors.border, color: colors.text }]} returnKeyType="search" postIcon={<BaseIcon name="search" size={18} color={colors.accent} />} postAction={() => submitSearch(term)} />
          {(!submitted || isEditingSearch) && !locationFilter && term.trim() && visibleCachedHints.length > 0 ? <SearchHintGroup title="Search hints" queries={visibleCachedHints.map(({ query }) => query)} onSelect={(query) => { setTerm(query); submitSearch(query); }} /> : null}
          {(!submitted || isEditingSearch) && !locationFilter && !term.trim() && recentSearches.length > 0 ? <SearchHintGroup title="Your recent searches" queries={recentSearches.slice(0, 3).map(({ query }) => query)} onSelect={(query) => { setTerm(query); submitSearch(query); }} /> : null}
          {(!submitted || isEditingSearch) && !locationFilter && !term.trim() && recentSearches.length === 0 && visiblePopularHints.length > 0 ? <SearchHintGroup title="Most searched" queries={visiblePopularHints.map(({ query }) => query)} onSelect={(query) => { setTerm(query); submitSearch(query); }} /> : null}
          {!loading && (submitted || locationFilter) && <Text name="caption" color={colors.muted} style={styles.resultLabel}>{totalCount ?? results.length} result{(totalCount ?? results.length) === 1 ? '' : 's'} for {locationFilter || submitted.trim().charAt(0).toUpperCase() + submitted.trim().slice(1)}</Text>}
        </HeaderStatic>
        {loading && results.length === 0 && <CardGroup style={styles.listingCards}>{Array.from({ length: 3 }, (_, index) => <CardGroupVirtualItem key={`search-skeleton-${index}`} index={index} count={3}><PropertyCardSkeleton /></CardGroupVirtualItem>)}</CardGroup>}
        {loading && results.length > 0 && <ActivityIndicator color={colors.accent} style={styles.status} />}

        {renderListings(results.slice(0, 5))}
        {locationResults.length > 0 ? <View style={styles.relatedSection}><Text name="title2" color={colors.text}>Locations</Text>{(showAllLocations ? locationResults : locationResults.slice(0, 3)).map((location) => <TouchableOpacity key={location.id} accessibilityRole="button" onPress={() => { setTerm(location.title); try { recordLocalSearch(location.title); setRecentSearches(getRecentLocalSearches()); } catch { /* Search can continue if local history is unavailable. */ } setSubmitted(''); setLocationFilter(location.title); }} style={[styles.relatedRow, { backgroundColor: colors['background-card'], borderColor: colors.border }]}><BaseIcon name="location" size={17} color={colors.accent} /><Text name="regular" color={colors.text}>{location.title}</Text></TouchableOpacity>)}{locationResults.length > 3 ? <TouchableOpacity accessibilityRole="button" onPress={() => setShowAllLocations((current) => !current)}><Text name="caption" color={colors.accent}>{showAllLocations ? 'Show fewer locations' : 'Show more locations'}</Text></TouchableOpacity> : null}</View> : null}
        {renderListings(results.slice(5, 10))}
        {agents.length > 0 ? <View style={styles.relatedSection}><Text name="title2" color={colors.text}>Agents</Text>{agents.map((agent, index) => <View key={String(agent.id ?? index)} style={[styles.relatedRow, { backgroundColor: colors['background-card'], borderColor: colors.border }]}><BaseIcon name="user" size={17} color={colors.accent} /><Text name="regular" color={colors.text}>{agent.name || agent.title || agent.fullName || 'Real estate agent'}</Text></View>)}</View> : null}
        {renderListings(results.slice(10, 15))}
        {renderListings(results.slice(15))}
        {loadingMore && <ActivityIndicator color={colors.accent} style={styles.status} />}
      </ScrollView>
    </KeyboardAvoidingView>
  </View>;

  // Render search listings with the same grouped card and saved state as the home feed.
  function renderListings(items: any[]) {
    if (!items.length) return null;
    return <CardGroup style={styles.listingCards}>{items.map((item, index) => {
      const property = toListingCardProperty(item);
      return <CardGroupVirtualItem key={property.id} index={index} count={items.length}>
        <ListingCard
          property={property}
          areaUnitPreference={areaUnitPreference}
          isSaved={savedListingIds.has(property.id)}
          isSaving={savingListingIds.has(property.id)}
          onOpen={() => router.push(listingPath(item))}
          onToggleSaved={() => void toggleSavedListing(property.id)}
        />
      </CardGroupVirtualItem>;
    })}</CardGroup>;
  }

  // Update the saved state only after the save API confirms the change.
  async function toggleSavedListing(slug: string) {
    if (savingListingIds.has(slug)) return;
    const isSaved = savedListingIds.has(slug);
    setSavingListingIds((current) => new Set(current).add(slug));
    try {
      const response = isSaved ? await removeSavedListing(slug) : await saveListing(slug);
      const body = response.body as any;
      if (!response.ok || body?.success === false) return;
      setSavedListingIds((current) => {
        const next = new Set(current);
        if (isSaved) next.delete(slug);
        else next.add(slug);
        return next;
      });
    } catch {
      // Keep the current saved state when the request fails.
    } finally {
      setSavingListingIds((current) => {
        const next = new Set(current);
        next.delete(slug);
        return next;
      });
    }
  }
}

const styles = StyleSheet.create({ page: { flex: 1 }, compactHeaderSpacing: { marginBottom: -theme.spacing.space10 }, floatingHeaderContent: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space2 }, floatingBack: { width: 24, height: 44, justifyContent: 'center' }, staticBack: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space6 }, backLabel: {}, description: { marginTop: theme.spacing.headingDescriptionGap }, search: { marginHorizontal: 0, marginTop: theme.spacing.space8, marginBottom: 0, height: 52, borderRadius: 14, borderWidth: 1 }, hintSection: { marginTop: theme.spacing.space10, gap: theme.spacing.space7 }, hintGroup: { borderWidth: 1, borderRadius: 14, overflow: 'hidden' }, hintRow: { minHeight: 58, paddingHorizontal: theme.spacing.space10, paddingVertical: theme.spacing.space8, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space10, borderBottomWidth: StyleSheet.hairlineWidth }, hintIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' }, hintText: { flex: 1 }, relatedSection: { marginHorizontal: theme.spacing.space20, marginBottom: theme.spacing.space14, gap: theme.spacing.space7 }, relatedRow: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: theme.spacing.space12, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space9 }, searchIcon: { fontSize: 25 }, resultLabel: { marginTop: theme.spacing.space2 }, status: { marginTop: theme.spacing.space10 }, content: { paddingBottom: theme.spacing.space35 }, listingCards: { marginHorizontal: theme.spacing.space20, marginTop: theme.spacing.space10 } });
