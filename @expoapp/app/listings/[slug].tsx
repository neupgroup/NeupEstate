import { AppPressable as Pressable, AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { AppButton as Button } from '@/components/elements/app-button';
import { StatusBar } from 'expo-status-bar';
import { Alert, Animated, AppState, Image, LayoutAnimation, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import Reanimated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { formatPropertyArea, formatPropertyPrice, getAreaUnitPreference, type AreaUnitPreference } from '@base/area-units';
import { formatNumber, type NumberingSystem } from '@neup/numbering-system';
import { useNumberingSystem } from '@/components/numbering/NumberingSystemProvider';
import logica from '@neup/logica';
import { logger } from '@neup/logica/logger';
import { getListing, getListingLocation, listSavedListings, normalizeListing, removeSavedListing, saveListing, searchListings, type ListingLocationOption } from '@/data/listings';
import { getListingRepresentatives } from '@/services/listings';
import { createListingViewActivity, updateListingViewDuration } from '@/services/activities/listing-view';
import { Text } from '@neup/components/ui/text';
import { ImagePagination } from '@neup/components/element/image-pagination';
import { LocationIcon } from '@/components/elements/location-icon';
import { BaseIcon, type BaseIconName } from '@/components/elements/base-icon';
import { PropertyHighlights } from '@/components/section/property-highlights';
import type { PropertyDetailStatItem } from '@/components/section/property-detail-stat';
import { RoomsAndSpacing } from '@/components/section/rooms-and-spacing';
import { PropertyFeaturesAmenities } from '@/components/section/property-features-amenities';
import { getStoredProperty, recordActivity, saveVisitedProperty } from '@neup/core/database/estate';
import { ProfilePropertyCard, ProfilePropertySkeletonCard } from '@/components/elements/profile-property-card';
import { listingPath } from '@/components/elements/listing-route';
import { HeaderFloating } from '@neup/components/ui/header';
import { useAuthSession } from '@neup/auth/AuthSessionProvider';
import { useUserInfo } from '@neup/auth/auth';
import theme from '@base/theme.json';
const headingDescriptionGap = theme.spacing.headingDescriptionGap;

const betweenSectionsGap = theme.spacing.betweenSections;
const beforeItemGap = theme.spacing.beforeItem;
const RELATED_LISTING_LIMIT = 8;

type RelatedListing = Record<string, any> & { id: string };

// Read a location label from the listing's supported location formats.
function listingLocationText(location: unknown): string {
  if (typeof location === 'string') return location.split(',')[0].trim();
  if (!location || typeof location !== 'object') return '';
  const value = location as Record<string, unknown>;
  return String(value.title ?? value.name ?? value.formatted ?? value.text ?? value.structured ?? '').split(',')[0].trim();
}

// Normalize the common requirements response shapes into a record array.
function requirementRecords(body: unknown): Record<string, any>[] {
  if (Array.isArray(body)) return body.filter((item) => item && typeof item === 'object');
  if (!body || typeof body !== 'object') return [];
  const value = body as Record<string, any>;
  const records = value.requirements ?? value.data?.requirements ?? value.data;
  return Array.isArray(records) ? records.filter((item) => item && typeof item === 'object') : [];
}

// Build listing filters from a saved requirement.
function requirementFilters(requirement: Record<string, any>): Record<string, string | number> {
  const filters: Record<string, string | number> = {};
  const location = listingLocationText(requirement.location);
  if (location) filters.location = location;
  if (typeof requirement.purpose === 'string' && requirement.purpose.trim()) filters.purpose = requirement.purpose.trim();
  const propertyType = Array.isArray(requirement.propertyType) ? requirement.propertyType.filter(Boolean).map(String) : requirement.propertyType;
  if (Array.isArray(propertyType) && propertyType.length) filters.type = propertyType.join(',');
  else if (typeof propertyType === 'string' && propertyType.trim()) filters.type = propertyType.trim();
  if (requirement.minBudget != null && requirement.minBudget !== '' && Number.isFinite(Number(requirement.minBudget))) filters.minPrice = Number(requirement.minBudget);
  if (requirement.maxBudget != null && requirement.maxBudget !== '' && Number.isFinite(Number(requirement.maxBudget))) filters.maxPrice = Number(requirement.maxBudget);
  return filters;
}

// Search with price bounds first, then fall back to the same location if no listings match that narrow range.
async function findSimilarListings(filters: Record<string, string | number>, currentSlug: string): Promise<RelatedListing[]> {
  if (!filters.location) return [];
  const requests = [filters];
  if ('minPrice' in filters || 'maxPrice' in filters) requests.push({ location: filters.location, limit: RELATED_LISTING_LIMIT });
  for (const searchFilters of requests) {
    try {
      const response = await searchListings({ ...searchFilters, limit: RELATED_LISTING_LIMIT });
      if (!response.ok || !Array.isArray(response.body?.listings)) continue;
      const listings = response.body.listings
        .map(normalizeListing)
        .filter((item: any) => Boolean(item?.slug) && String(item.slug) !== currentSlug) as RelatedListing[];
      if (listings.length) return listings.slice(0, RELATED_LISTING_LIMIT);
    } catch {
      // Keep trying the broader location search if a narrower search fails.
    }
  }
  return [];
}

// Load location and budget matches plus requirement based recommendations without duplicates.
function useRelatedListings(property: Record<string, any> | null, currentId: string) {
  const [similar, setSimilar] = useState<RelatedListing[]>([]);
  const [recommended, setRecommended] = useState<RelatedListing[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!property || !currentId) return;
    const activeProperty = property;
    let active = true;
    async function load() {
      setLoading(true);
      setSimilar([]);
      setRecommended([]);
      try {
        const location = listingLocationText(activeProperty.location);
        const price = listingTotalPriceNumber(activeProperty);
        const similarFilters: Record<string, string | number> = {};
        if (location) similarFilters.location = location;
        if (price) {
          similarFilters.minPrice = Math.floor(price * 0.9);
          similarFilters.maxPrice = Math.ceil(price * 1.1);
        }
        const [similarResult, requirementsResult] = await Promise.allSettled([
          findSimilarListings(similarFilters, String(activeProperty.slug ?? '')),
          logica.estate.requirement.my.list({ limit: 50, offset: 0 }),
        ]);
        if (!active) return;
        const similarItems = similarResult.status === 'fulfilled' ? similarResult.value : [];
        setSimilar(similarItems);

        const requirementsResponse = requirementsResult.status === 'fulfilled' ? requirementsResult.value : null;
        const requirements = requirementsResponse?.ok ? requirementRecords(requirementsResponse.body) : [];
        const candidates = new Map<string, RelatedListing>();
        for (const requirement of requirements) {
          const filters = requirementFilters(requirement);
          if (!Object.keys(filters).length) continue;
          try {
            const response = await searchListings({ ...filters, limit: RELATED_LISTING_LIMIT });
            if (!response.ok || !Array.isArray(response.body?.listings)) continue;
            for (const rawItem of response.body.listings as RelatedListing[]) {
              const item = normalizeListing(rawItem);
              const itemSlug = String(item?.slug ?? '');
              if (!itemSlug || itemSlug === activeProperty.slug) continue;
              candidates.set(itemSlug, item);
              if (candidates.size >= RELATED_LISTING_LIMIT * 2) break;
            }
          } catch {
            // A failed requirement search should not hide results from other requirements.
          }
          if (candidates.size >= RELATED_LISTING_LIMIT * 2) break;
        }
        if (candidates.size === 0) {
          try {
            const fallbackResponse = await searchListings({ limit: RELATED_LISTING_LIMIT });
            if (fallbackResponse.ok && Array.isArray(fallbackResponse.body?.listings)) {
              for (const rawItem of fallbackResponse.body.listings as RelatedListing[]) {
                const item = normalizeListing(rawItem);
                const itemSlug = String(item?.slug ?? '');
                if (itemSlug && itemSlug !== activeProperty.slug) candidates.set(itemSlug, item);
              }
            }
          } catch {
            // Recommendations remain empty if neither saved requirements nor available listings can be loaded.
          }
        }
        if (!active) return;
        const similarSlugs = new Set(similarItems.map((item) => String(item.slug)));
        const distinctRecommendations = [...candidates.values()].filter((item) => !similarSlugs.has(String(item.slug)));
        setRecommended((distinctRecommendations.length ? distinctRecommendations : [...candidates.values()]).slice(0, RELATED_LISTING_LIMIT));
      } catch {
        if (active) setRecommended([]);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [property, currentId]);

  return { similar, recommended, loading };
}

export default function PropertyDetails() {
  const { numberingSystem } = useNumberingSystem();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const { token, authenticated } = useAuthSession();
  const user = useUserInfo();
  const { slug: routeSlug, source: routeSource } = useLocalSearchParams<{ slug: string | string[]; source?: string | string[] }>();
  const slug = Array.isArray(routeSlug) ? routeSlug[0] : routeSlug ?? '';
  const source = Array.isArray(routeSource) ? routeSource[0] : routeSource;
  const id = slug.includes('--') ? slug.slice(slug.lastIndexOf('--') + 2) : slug;
  const { width: screenWidth } = useWindowDimensions();
  const [property, setProperty] = useState<any>(null);
  const [fullLocation, setFullLocation] = useState<ListingLocationOption | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [savingAction, setSavingAction] = useState(false);
  const { similar, recommended, loading: relatedLoading } = useRelatedListings(property, id);
  const [activeImage, setActiveImage] = useState(0);
  const [heroHeight, setHeroHeight] = useState(0);
  const scrollY = useRef(new Animated.Value(0)).current;
  const [areaUnitPreference, setAreaUnitPreference] = useState<AreaUnitPreference>('Aana system');
  const [areaUnitOverride, setAreaUnitOverride] = useState<AreaUnitPreference | null>(null);
  const imageScrollX = useSharedValue(0);
  const onImageScroll = useAnimatedScrollHandler((event) => { imageScrollX.value = event.contentOffset.x; });
  const carouselRef = useRef<any>(null);
  const listingViewSlugRef = useRef('');
  const listingViewActivityIdRef = useRef('');
  const listingViewActiveForRef = useRef(0);
  const listingViewActiveSinceRef = useRef<number | null>(null);
  const listingScreenFocusedRef = useRef(false);
  const listingAppActiveRef = useRef(AppState.currentState === 'active');

  // Accumulate foreground time and persist its cumulative millisecond count.
  const syncListingViewClock = useCallback((flush: boolean) => {
    const now = Date.now();
    const shouldCount = listingScreenFocusedRef.current && listingAppActiveRef.current;
    if (shouldCount) {
      if (listingViewActiveSinceRef.current === null) listingViewActiveSinceRef.current = now;
      if (!flush) return;
      listingViewActiveForRef.current += now - listingViewActiveSinceRef.current;
      listingViewActiveSinceRef.current = now;
    } else if (listingViewActiveSinceRef.current !== null) {
      listingViewActiveForRef.current += now - listingViewActiveSinceRef.current;
      listingViewActiveSinceRef.current = null;
    }
    const activityId = listingViewActivityIdRef.current;
    if (activityId && listingViewActiveForRef.current > 0) {
      void updateListingViewDuration(activityId, Math.floor(listingViewActiveForRef.current)).catch(() => {});
    }
  }, []);

  useFocusEffect(useCallback(() => {
    listingScreenFocusedRef.current = true;
    syncListingViewClock(false);
    return () => {
      listingScreenFocusedRef.current = false;
      syncListingViewClock(true);
    };
  }, [syncListingViewClock]));

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      listingAppActiveRef.current = nextState === 'active';
      syncListingViewClock(!listingAppActiveRef.current);
    });
    const interval = setInterval(() => syncListingViewClock(true), 30_000);
    return () => {
      clearInterval(interval);
      subscription.remove();
      syncListingViewClock(true);
    };
  }, [syncListingViewClock]);

  useEffect(() => {
    void getAreaUnitPreference().then(setAreaUnitPreference);
  }, []);

  useEffect(() => {
    if (!id) return;
    void getListing(slug).then(async (response) => {
      const loadedListing = response.body?.listing ?? response.body?.property;
      if (response.ok && response.body?.success && loadedListing) {
        if (listingViewSlugRef.current !== slug) {
          listingViewSlugRef.current = slug;
          listingViewActivityIdRef.current = '';
          listingViewActiveForRef.current = 0;
          listingViewActiveSinceRef.current = null;
          syncListingViewClock(false);
          void createListingViewActivity(slug).then((activityId) => {
            if (listingViewSlugRef.current !== slug || !activityId) return;
            listingViewActivityIdRef.current = activityId;
            syncListingViewClock(false);
            syncListingViewClock(true);
          }).catch(() => {});
        }
        let representatives = Array.isArray(loadedListing.representatives) ? loadedListing.representatives : [];
        try {
          representatives = await getListingRepresentatives(slug);
        } catch {
          // Keep any representative details included by the listing response if this lookup fails.
        }
        const loadedProperty: Record<string, any> = { ...loadedListing, representatives, id };
        setProperty(loadedProperty);
        const location = objectRecord(loadedProperty.location);
        const locationId = String(loadedProperty.locationId ?? loadedProperty.location_id ?? location?.id ?? '');
        if (locationId && !location?.parent) {
          void getListingLocation(locationId).then(setFullLocation).catch(() => setFullLocation(null));
        } else if (location?.id) {
          setFullLocation(location as unknown as ListingLocationOption);
        } else {
          setFullLocation(null);
        }
        if (loadedProperty?.id) saveVisitedProperty(loadedProperty);
      } else {
        const storedProperty = getStoredProperty(id);
        if (storedProperty) setProperty(storedProperty);
        else setError(true);
      }
    }).catch((error) => {
      const storedProperty = getStoredProperty(id);
      if (storedProperty) setProperty(storedProperty);
      else setError(true);
    }).finally(() => setLoading(false));
  }, [id, slug, syncListingViewClock]);

  useEffect(() => {
    if (!id) return;
    void listSavedListings({ limit: 100, offset: 0 }).then((savedResponse) => {
      const body = savedResponse.body as any;
      const records = Array.isArray(body?.data) ? body.data : Array.isArray(body?.saved) ? body.saved : Array.isArray(body?.savedProperties) ? body.savedProperties : [];
      setIsSaved(savedResponse.ok && records.some((item: any) => String(item.slug ?? item.propertyId ?? item.property_id ?? item.property?.slug) === slug));
    }).catch((loadError) => {});
  }, [id, slug]);

  async function toggleSaved() {
    if (!id || savingAction) return;
    setSavingAction(true);
    try {
      const response = isSaved
        ? await removeSavedListing(slug)
        : await saveListing(slug);
      const body = response.body as any;
      if (!response.ok || body?.success === false) throw new Error(body?.error || 'Unable to update saved property.');
      setIsSaved(!isSaved);
      recordActivity(isSaved ? 'property.save.remove' : 'property.save', String(id), { source: 'propertyPage' });
    } catch (actionError) {
    } finally {
      setSavingAction(false);
    }
  }

  useEffect(() => {
    if (!id) return;

    const logView = () => recordActivity('property.view', String(id), { timeViewed: new Date().toISOString() });
    logView();
    const interval = setInterval(logView, 10_000);

    return () => clearInterval(interval);
  }, [id]);

  const shareProperty = async () => {
    const propertyType = formatSharePropertyType(property?.type ?? property?.category);
    const location = formatLocation(property?.location);
    const price = pricingText(property, activeAreaUnit, numberingSystem);
    const slug = String(property?.slug ?? property?.seo?.slug ?? property?.id ?? id);
    const url = `https://neupgroup.com/estate/properties/${slug}`;
    const message = `Hello, I found a great ${propertyType} from ${location} for just ${price}.\n\n${url}`;

    recordActivity('property.share', id, { source: 'propertyPage' });
    try {
      await Share.share({ message });
    } catch (shareError) {
    }
  };

  const images: string[] = Array.isArray(property?.images) ? property.images.map(imageUri).filter(Boolean) : [];
  const category = first(property?.category) || 'Property';
  const purpose = first(property?.purpose);
  const activeAreaUnit = areaUnitOverride ?? areaUnitPreference;
  const mortgagePrice = listingTotalPriceNumber(property ?? {});
  const details = property?.details?.house || property?.details?.apartment || property?.details?.land || property?.details?.flat || property?.details?.space || property?.details;
  const features = Array.isArray(property?.amenities) ? property.amenities : [];
  const heroImage = images[0];
  const representatives: Record<string, any>[] = Array.isArray(property?.representatives)
    ? property.representatives.map((value: unknown) => objectRecord(value)).filter((representative: Record<string, any> | undefined): representative is Record<string, any> => Boolean(representative))
    : [];
  // Keep Nia in the same rendered representative collection as listing contacts.
  const displayedRepresentatives = [...representatives, { id: 'nia-assistant', type: 'assistant', name: 'Nia' }];
  const agencyRepresentative = representatives.find(isAgencyRepresentative);
  const signedInAccountId = user.isAuthenticated ? String(user.account.id) : '';
  const isListingOwner = Boolean(signedInAccountId && representatives.some((representative) =>
    String(representative.id ?? '') === signedInAccountId &&
    (representative.role === 'listingOwner' || representative.type === 'listingOwner' || representative.type === 'agency'),
  ));
  const isPropertyOwner = Boolean(signedInAccountId && representatives.some((representative) =>
    String(representative.accountId ?? representative.id ?? '') === signedInAccountId && representative.type === 'owner',
  ));
  const isActiveListing = String(property?.status ?? '').toLowerCase() === 'active';
  const canManageListing = authenticated && (isListingOwner || isPropertyOwner);
  const showMoreActions = source === 'profile.properties.listed' || (canManageListing && isActiveListing);
  const showInactiveEditAction = canManageListing && !isActiveListing;
  const showMoreActionsSection = showMoreActions || showInactiveEditAction;
  const owners = representatives.filter((representative) => representative.type === 'owner');
  const moreActionItems: { title: string; description: string; icon: BaseIconName; onPress?: () => void; rotation?: number; key: string }[] = [
    ...(showInactiveEditAction || isListingOwner || isPropertyOwner ? [{ key: 'edit', title: 'Edit Listing', description: showInactiveEditAction ? 'Update this inactive listing before submitting it again.' : 'Update this listing’s information and send changes for approval.', icon: 'write-email' as const, onPress: () => void openListingManagement('edit') }] : []),
    ...(isListingOwner || isPropertyOwner ? [
      { key: 'analytics', title: 'View analytics', description: 'See views, inquiries, and other activity for this listing.', icon: 'area' as const, onPress: () => void openListingManagement('analytics') },
      { key: 'change-log', title: 'Change Log', description: 'Review changes and updates made to this listing.', icon: 'comments' as const, onPress: () => router.push({ pathname: '/listings/[slug]/change-log', params: { slug: String(property?.slug ?? slug) } }) },
      { key: 'leads', title: 'View probable leads', description: 'Find potential leads who may be interested in this listing.', icon: 'search' as const, onPress: () => router.push({ pathname: '/listings/[slug]/probable-leads', params: { slug: String(property?.slug ?? slug) } }) },
    ] : []),
  ];
  const openRepresentativeProfile = (representative: Record<string, any>) => {
    const targetAccountId = firstText(representative.accountId, representative.id);
    if (!targetAccountId) return;
    const profileType = isAgencyRepresentative(representative) ? 'agency' : 'agent';
    const params = new URLSearchParams({
      type: profileType,
      name: representative.name || '',
      image: imageUri(representative.image),
      ...(profileType === 'agent' && agencyRepresentative?.name ? { agency: agencyRepresentative.name } : {}),
    });
    router.push(`/profile/${encodeURIComponent(targetAccountId)}?${params.toString()}`);
  };
  const areaValue = property?.area ?? details?.area;
  const formattedArea = formatPropertyArea(areaValue, activeAreaUnit, property?.areaUnit ?? details?.areaUnit);
  const roomAndSpacing: { label: string; value: unknown; icon: BaseIconName; onPress?: () => void }[] = [
    { label: 'Area', value: formattedArea, icon: 'area' as const, onPress: cycleAreaUnit },
    { label: 'Floors', value: details?.floors ?? property?.floors, icon: 'home' as const },
    { label: 'Bedroom', value: details?.bedrooms ?? details?.bedroom ?? property?.bedrooms ?? property?.bedroom, icon: 'bed' as const },
    { label: 'Living room', value: details?.livingRooms ?? details?.livingrooms ?? details?.livingRoom ?? details?.livingroom ?? property?.livingRooms ?? property?.livingrooms ?? property?.livingRoom ?? property?.livingroom, icon: 'home' as const },
    { label: 'Kitchen', value: details?.kitchen ?? property?.kitchen, icon: 'home' as const },
    { label: 'Bathroom', value: details?.bathrooms ?? details?.bathroom ?? property?.bathrooms ?? property?.bathroom, icon: 'shower' as const },
    { label: 'Dining room', value: details?.dining ?? details?.diningRoom ?? property?.dining ?? property?.diningRoom, icon: 'home' as const },
    { label: 'Store room', value: details?.storeRooms ?? details?.storerooms ?? details?.storeRoom ?? property?.storeRooms ?? property?.storerooms ?? property?.storeRoom, icon: 'home' as const },
    { label: 'Car parking', value: details?.carParkingSpots ?? details?.carparkingspots ?? details?.carparking ?? details?.carParking ?? property?.carParkingSpots ?? property?.carparkingspots ?? property?.carparking ?? property?.carParking, icon: 'parking' as const },
    { label: 'Bike parking', value: details?.bikeParkingSpots ?? details?.bikeparkingspots ?? details?.bikeparking ?? details?.bikeParking ?? property?.bikeParkingSpots ?? property?.bikeparkingspots ?? property?.bikeparking ?? property?.bikeParking, icon: 'parking' as const },
  ].filter((item) => item.value !== null && item.value !== undefined && item.value !== '');

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar style="dark" />
      <HeaderFloating scrollY={scrollY} headerHeight={heroHeight}>
        <View style={styles.floatingActionsRow}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={[styles.circleButton, { backgroundColor: colors['background-card'] }]} onPress={() => router.back()}><BaseIcon name="arrow-left" size={18} color={colors.text} /></TouchableOpacity>
          <View style={styles.floatingActions}>
            <TouchableOpacity style={[styles.circleButton, { backgroundColor: colors['background-card'] }]} accessibilityLabel={isSaved ? 'Remove from favourites' : 'Save to favourites'} disabled={savingAction} onPress={() => void toggleSaved()}><BaseIcon name="love" size={18} color={isSaved ? colors.danger : colors.text} /></TouchableOpacity>
            <TouchableOpacity accessibilityLabel="Share property" style={[styles.circleButton, { backgroundColor: colors['background-card'] }]} onPress={() => void shareProperty()}><BaseIcon name="share" size={18} color={colors.text} /></TouchableOpacity>
          </View>
        </View>
      </HeaderFloating>
      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: false })}
      >
        <View style={styles.hero} onLayout={(event) => setHeroHeight(event.nativeEvent.layout.height)}>
          {images.length > 0 ? <Reanimated.FlatList ref={carouselRef as any} data={images} horizontal pagingEnabled scrollEnabled directionalLockEnabled nestedScrollEnabled alwaysBounceHorizontal showsHorizontalScrollIndicator={false} style={styles.heroCarousel} scrollEventThrottle={16} onScroll={onImageScroll} keyExtractor={(image, index) => `${image}-${index}`} renderItem={({ item, index }) => <Pressable onPress={() => router.push(`/listings/${encodeURIComponent(slug)}/viewer?imageIndex=${index}`)} accessibilityLabel={`Open photo ${index + 1} full screen`}><Image source={{ uri: item }} style={[styles.heroImage, { width: screenWidth }]} /></Pressable>} onMomentumScrollEnd={(event) => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setActiveImage(Math.round(event.nativeEvent.contentOffset.x / event.nativeEvent.layoutMeasurement.width)); }} /> : <View style={styles.heroImagePlaceholder} />}
          <View pointerEvents="none" style={styles.heroShade} />
          <ImagePagination count={images.length} activeIndex={activeImage} scrollX={imageScrollX} width={screenWidth} onSelect={(index) => carouselRef.current?.scrollToIndex?.({ index, animated: true })} />
        </View>

        <View style={[styles.body, { backgroundColor: colors.background }]}>
          <View style={styles.eyebrowRow}><View style={styles.tagRow}><View style={styles.propertyTag}><Text name="caption">{formatPurpose(purpose, loading)}</Text></View><View style={styles.propertyTag}><Text name="caption">{toTitleCase(category)}</Text></View></View><Text name="caption">{formatUpdatedAt(property?.updatedAt)}</Text></View>
          <View style={styles.title}><Text name="title">{formatText(property?.title, loading ? 'Loading property…' : 'Property unavailable')}</Text></View>
          <View style={styles.location}><LocationIcon /><Text name="caption">{formatLocation(property?.location)}</Text></View>
          {fullLocation ? <ListingLocationHierarchy location={fullLocation} /> : null}
          <View style={styles.price}><Text name="title">{pricingText(property, activeAreaUnit, numberingSystem)}</Text></View>

          <PropertyHighlights items={([
            { value: details?.bedrooms ?? details?.bedroom ?? property?.bedrooms ?? property?.bedroom, label: 'Bedroom', icon: 'bed' },
            { value: details?.bathrooms ?? details?.bathroom ?? property?.bathrooms ?? property?.bathroom, label: 'Bathroom', icon: 'shower' },
            { value: formattedArea, label: 'Area', icon: 'area', onPress: cycleAreaUnit },
            { value: details?.parking ?? property?.parking, label: 'Parking', icon: 'parking' },
            { value: details?.floors ?? property?.floors, label: 'Floor', icon: 'home' },
          ] satisfies PropertyDetailStatItem[]).filter((item) => item.value !== null && item.value !== undefined && item.value !== '')} />

          <RoomsAndSpacing items={roomAndSpacing} />

          <Text name="title2" style={[styles.sectionTitle, { marginTop: betweenSectionsGap }]}>About this home</Text>
          <Text name="regular" style={{ marginTop: beforeItemGap }}>{property?.description || 'No description available.'}</Text>
          <PropertyFeaturesAmenities features={features} sectionTop={betweenSectionsGap} itemTop={beforeItemGap} />

          {images.length > 0 && <>
            <View style={[styles.gallerySectionHeader, { marginTop: betweenSectionsGap }]}>
              <View style={styles.galleryHeadingRow}>
                <Text name="title2" style={styles.sectionTitle}>Take a closer look</Text>
              </View>
              <Text name="caption" style={styles.relatedDescription}>Browse the photos to see more of this property.</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbs}>
              {images.slice(0, 7).map((image, index) => <TouchableOpacity key={`${image}-${index}`} activeOpacity={0.85} onPress={() => router.push(`/listings/${encodeURIComponent(slug)}/viewer?imageIndex=${index}`)} accessibilityLabel={`Open photo ${index + 1} full screen`}><Image source={{ uri: image }} style={styles.thumb} /></TouchableOpacity>)}
              {images.length > 7 ? (
                <TouchableOpacity style={styles.morePhotos} activeOpacity={0.8} onPress={() => router.push(`/listings/${encodeURIComponent(slug)}/gallery`)} accessibilityLabel={`Open gallery with ${images.length - 7} more photos`}>
                  <Text name="title3">+{images.length - 7}{'\n'}more images</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity style={styles.morePhotos} activeOpacity={0.8} onPress={() => router.push(`/listings/${encodeURIComponent(slug)}/gallery`)} accessibilityLabel="Open gallery; these are all the photos">
                  <Text name="title3">That’s all</Text>
                </TouchableOpacity>
              )}
            </ScrollView>
          </>}

          {displayedRepresentatives.length > 0 && <>
            <Text name="title2" style={[styles.sectionTitle, { marginTop: betweenSectionsGap }]}>Representatives</Text>
            <Text name="caption" style={styles.relatedDescription}>Connect with the people and assistant supporting this listing.</Text>
          </>}
          <View style={styles.representativeCards}>{displayedRepresentatives.map((representative, index) => {
            const representativeCardStyle = [
              styles.agentCard,
              { backgroundColor: colors['background-card'], borderColor: colors.border },
              actionCardPositionStyle(index, displayedRepresentatives.length),
            ];
            if (representative.type === 'assistant') {
              return <TouchableOpacity key={representative.id} accessibilityRole="button" accessibilityLabel="Talk with Nia about this property" activeOpacity={0.85} onPress={() => void openPropertyAssist()} style={representativeCardStyle}>
                <View style={[styles.niaAvatar, { backgroundColor: colors.accent }]}><Text name="title3" color={colors['accent--foreground']} style={styles.niaAvatarText}>N</Text></View>
                <View style={styles.agentDetails}><Text name="title3" color={colors.text}>Nia</Text><Text name="caption" color={colors.muted}>AI Assistant</Text></View>
                <View style={[styles.agentArrow, { backgroundColor: colors['accent--subtle'] }]}><BaseIcon name="arrow-left" rotation={180} size={16} color={colors.accent} /></View>
              </TouchableOpacity>;
            }
            const representativeImage = imageUri(representative.image);
            const representativeName = firstText(representative.name) || 'Representative';
            const role = representativeRole(representative, index);
            const roleLabel = representativeName.trim().toLocaleLowerCase() === role.trim().toLocaleLowerCase() ? null : role;
            const agentProfile = isAgentRepresentative(representative);
            const agencyProfile = isAgencyRepresentative(representative);
            const profileLink = Boolean(firstText(representative.accountId, representative.id));
            const cardContent = <>
              {representativeImage ? <Image source={{ uri: representativeImage }} style={styles.agentAvatarPlaceholder} resizeMode="cover" /> : <View style={styles.agentAvatarPlaceholder} />}
              <View style={styles.agentDetails}><Text name="title3" color={colors.text}>{representativeName}</Text>{roleLabel ? <Text name="caption" color={colors.muted}>{roleLabel}</Text> : null}{agentProfile && agencyRepresentative?.name ? <Text name="caption" color={colors.muted}>{agencyRepresentative.name}</Text> : null}</View>
              {profileLink ? <View style={[styles.agentArrow, { backgroundColor: colors['accent--subtle'] }]}><BaseIcon name="arrow-left" rotation={180} size={16} color={colors.accent} /></View> : null}
            </>;
            if (!profileLink) {
              return <View key={`${representative.id || role}-${index}`} style={representativeCardStyle}>{cardContent}</View>;
            }
            return <TouchableOpacity key={`${representative.id || role}-${index}`} accessibilityRole="button" accessibilityLabel={`View ${role.toLowerCase()} ${representativeName}`} onPress={() => openRepresentativeProfile(representative)} style={representativeCardStyle}>{cardContent}</TouchableOpacity>;
          })}</View>
          {isMortgageEligibleListing(property, purpose) && mortgagePrice !== null ? <MortgageCalculator price={mortgagePrice} numberingSystem={numberingSystem} /> : null}

          {similar.length > 0 || relatedLoading ? <>
            <Text name="title2" style={[styles.sectionTitle, { marginTop: betweenSectionsGap }]}>Similar Properties</Text>
            <Text name="caption" style={styles.relatedDescription}>Homes in a similar location and within 10% of this budget.</Text>
            {relatedLoading && similar.length === 0
              ? Array.from({ length: 3 }, (_, index) => <ProfilePropertySkeletonCard key={`similar-skeleton-${index}`} />)
              : similar.map((item) => <ProfilePropertyCard key={`similar-${item.id}`} property={item} onPress={() => router.push(listingPath(item))} />)}
          </> : null}

          {loading && source === 'profile.properties.listed' ? <MoreActionsSkeleton colors={colors} /> : showMoreActionsSection ? <View style={styles.moreActions}>
            <Text name="title2" style={styles.sectionTitle}>More Actions</Text>
            <Text name="caption" style={styles.moreActionsDescription}>Manage this listing, review its activity, and see related account details.</Text>
            <View style={styles.actionCards}>{moreActionItems.map((item, index) => <TouchableOpacity key={item.key} accessibilityRole="button" accessibilityLabel={item.title} style={[styles.actionCard, { backgroundColor: colors['background-card'], borderColor: colors.border }, actionCardPositionStyle(index, moreActionItems.length)]} onPress={item.onPress}>
              <View style={[styles.actionIcon, { backgroundColor: colors['accent--subtle'] }]}><BaseIcon name={item.icon} size={19} color={colors.accent} /></View>
              <View style={styles.actionCopy}><Text name="title3" color={colors.text} style={styles.actionTitle}>{item.title}</Text><Text name="caption" color={colors.muted} style={styles.actionDescription}>{item.description}</Text></View>
              <BaseIcon name="arrow-left" rotation={item.rotation ?? 180} size={16} color={colors.muted} />
            </TouchableOpacity>)}</View>
          </View> : null}

          {isListingOwner ? <View style={styles.ownershipSection}>
            <Text name="title2" style={styles.sectionTitle}>Ownership</Text>
            <Text name="caption" style={styles.ownershipDescription}>Owners recorded for this listing.</Text>
            {owners.length ? <View style={styles.ownershipCards}>{owners.map((owner, index) => <View key={`${owner.id ?? 'owner'}-${index}`} style={[styles.ownershipCard, { backgroundColor: colors['background-card'], borderColor: colors.border }, actionCardPositionStyle(index, owners.length)]}>
              <View style={[styles.actionIcon, { backgroundColor: colors['accent--subtle'] }]}><BaseIcon name="user" size={19} color={colors.accent} /></View>
              <View style={styles.actionCopy}><Text name="title3" color={colors.text} style={styles.actionTitle}>{owner.name || `Owner ${index + 1}`}</Text>{owner.isPrimaryOwner ? <Text name="caption" color={colors.accent} style={styles.ownerPrimary}>Primary owner</Text> : null}</View>
            </View>)}</View> : <View style={[styles.emptyOwnership, { backgroundColor: colors['background-card'], borderColor: colors.border }]}><Text name="caption" color={colors.muted} style={styles.actionDescription}>No owners are recorded for this listing.</Text></View>}
          </View> : null}

          {recommended.length > 0 ? <>
            <Text name="title2" style={[styles.sectionTitle, { marginTop: betweenSectionsGap }]}>Recommended Properties</Text>
            <Text name="caption" style={styles.relatedDescription}>Other properties you may be interested in.</Text>
            {recommended.map((item) => <ProfilePropertyCard key={`recommended-${item.id}`} property={item} onPress={() => router.push(listingPath(item))} />)}
          </> : null}
        </View>
      </Animated.ScrollView>
      {error && !property && <View style={styles.error}><Text name="regular">Unable to load this property.</Text></View>}
      <View style={[styles.bottomBar, { backgroundColor: colors.navigation, paddingBottom: Math.max(insets.bottom, theme.spacing.space8) }]}>
        <Button variant="outlined" style={styles.messageButton} onPress={() => router.push({ pathname: '/assist/message', params: { propertyId: String(id), intent: 'message' } })}><Text name="title3">Message agent</Text></Button>
        <Button variant="solid" style={styles.messageButton} onPress={() => router.push({ pathname: '/assist/message', params: { propertyId: String(id), intent: 'tour' } })}><Text name="title3" color="#d8f36a">Request a tour</Text></Button>
      </View>
    </View>
  );

  function cycleAreaUnit() {
    const units: AreaUnitPreference[] = ['Aana system', 'Meter system', 'Feet system', 'Kattha system'];
    const current = areaUnitOverride ?? areaUnitPreference;
    setAreaUnitOverride(units[(units.indexOf(current) + 1) % units.length]);
  }

  // Open the matching Expo listing management screen.
  function openListingManagement(action: 'edit' | 'analytics') {
    const listingSlug = String(property?.slug ?? slug);
    if (action === 'edit') {
      router.push({ pathname: '/listings/[slug]/edit', params: { slug: listingSlug } });
      return;
    }
    router.push({ pathname: '/listings/[slug]/analytics', params: { slug: listingSlug } });
  }

  /* Creates a single app conversation with context for the current property. */
  async function openPropertyAssist() {
    if (!authenticated || !token) {
      router.push({ pathname: '/auth', params: { step: 'signin' } });
      return;
    }
    try {
      const assist = logica.assist({ authAccountToken: token });
      const response = await assist.chat('closedInOneApp').details({
        apps: ['61d0b9e7-7e01-435f-8812-19434fe6e552'],
        title: 'Talk to Nia about this property',
      }).new();
      if (!response.ok || !response.body.id) {
        const failure = {
          message: 'Assist chat creation returned an unsuccessful response.',
          status: response.status,
          responseBody: response.body,
          propertyId: id,
          mode: 'closedInOneApp',
          applicationId: '61d0b9e7-7e01-435f-8812-19434fe6e552',
        };
        console.error('[Nia] Unable to create property conversation', failure);
        void logger.error(failure).catch((loggingError) => console.error('[Nia] Failed to send error log', loggingError));
        Alert.alert('Nia is unavailable', 'We could not start a conversation. Please try again.');
        return;
      }
      router.push({ pathname: '/assist/new', params: { chatId: response.body.id, propertyId: String(id), contextTitle: 'this property' } });
    } catch (error) {
      console.error('[Nia] Property conversation creation threw an error', error);
      void logger.error({
        error,
        propertyId: id,
        mode: 'closedInOneApp',
        applicationId: '61d0b9e7-7e01-435f-8812-19434fe6e552',
        operation: 'create-property-assist-conversation',
      }).catch((loggingError) => console.error('[Nia] Failed to send error log', loggingError));
      Alert.alert('Nia is unavailable', 'We could not start a conversation. Please try again.');
    }
  }
}

function formatPurpose(purpose: unknown, loading: boolean) {
  if (typeof purpose === 'string' && purpose.trim()) {
    return toTitleCase(purpose);
  }
  return loading ? 'Loading' : 'Property';
}

// Show mortgage estimates only for sale listings in supported residential or land categories.
function isMortgageEligibleListing(property: Record<string, any> | null, purpose: unknown): boolean {
  if (!property) return false;
  const purposeText = String(first(purpose) ?? '').toLocaleLowerCase();
  if (!purposeText.includes('sell') && !purposeText.includes('sale')) return false;
  const categories = [property.category, property.type, property.propertyType]
    .flatMap((value) => Array.isArray(value) ? value : [value])
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.toLocaleLowerCase());
  return categories.some((value) => /house|home|land|apartment|flat/.test(value));
}

// Present an editable monthly mortgage estimate for a property's listed price.
// Show a grouped placeholder matching the More Actions cards while listing roles load.
function MoreActionsSkeleton({ colors }: { colors: ReturnType<typeof useAppTheme>['colors'] }) {
  return <View style={styles.moreActions} accessibilityLabel="Loading listing actions">
    <View style={[styles.skeletonHeading, { backgroundColor: colors['background--lvl2'] }]} />
    <View style={[styles.skeletonDescription, { backgroundColor: colors['background--lvl2'] }]} />
    <View style={styles.actionCards}>
      {[0, 1, 2].map((item) => <View key={item} style={[styles.actionCard, { backgroundColor: colors['background-card'], borderColor: colors.border }, actionCardPositionStyle(item, 3)]}>
        <View style={[styles.skeletonIcon, { backgroundColor: colors['background--lvl2'] }]} />
        <View style={styles.skeletonCopy}><View style={[styles.skeletonTitle, { backgroundColor: colors['background--lvl2'] }]} /><View style={[styles.skeletonText, { backgroundColor: colors['background--lvl1'] }]} /></View>
        <View style={[styles.skeletonArrow, { backgroundColor: colors['background--lvl1'] }]} />
      </View>)}
    </View>
  </View>;
}

function MortgageCalculator({ price, numberingSystem }: { price: number; numberingSystem: NumberingSystem }) {
  const [downPaymentPercent, setDownPaymentPercent] = useState(40);
  const [annualInterestRate, setAnnualInterestRate] = useState(60);
  const [loanTermYears, setLoanTermYears] = useState(20);
  const downPaymentRate = downPaymentPercent / 100;
  const annualRate = annualInterestRate;
  const years = loanTermYears;
  const loanAmount = price * (1 - downPaymentRate);
  const monthlyRate = annualRate / 100 / 12;
  const numberOfPayments = years * 12;
  const monthlyPayment = monthlyRate > 0
    ? loanAmount * monthlyRate * (1 + monthlyRate) ** numberOfPayments / ((1 + monthlyRate) ** numberOfPayments - 1)
    : numberOfPayments > 0 ? loanAmount / numberOfPayments : 0;

  return <View style={styles.mortgageSection}>
    <Text name="title2" style={styles.mortgageTitle}>Mortgage estimate</Text>
    <Text name="caption" style={styles.mortgageDescription}>Adjust the assumptions to estimate your monthly payment.</Text>
    <View style={styles.mortgageInputs}>
      <MortgageStepper label="Down payment" suffix="%" value={downPaymentPercent} step={1} minimum={0} maximum={100} onChange={setDownPaymentPercent} />
      <MortgageStepper label="Interest rate" suffix="%" value={annualInterestRate} step={0.5} minimum={0} maximum={100} onChange={setAnnualInterestRate} />
      <MortgageStepper label="Loan term" suffix="years" value={loanTermYears} step={1} minimum={1} maximum={50} onChange={setLoanTermYears} />
    </View>
    <View style={styles.mortgageResult}>
      <Text name="caption" style={styles.mortgageResultLabel}>Estimated monthly payment</Text>
      <Text name="title2" style={styles.mortgageAmount}>{formatNpr(monthlyPayment, numberingSystem)}</Text>
      <Text name="caption" style={styles.mortgageResultLabel}>Estimated loan: {formatNpr(loanAmount, numberingSystem)}</Text>
    </View>
    <Text name="caption" style={styles.mortgageDisclaimer}>Estimate only. Fees, taxes, and lender terms are not included.</Text>
  </View>;
}

// Render a mortgage assumption card with bounded decrement and increment controls.
function MortgageStepper({ label, suffix, value, step, minimum, maximum, onChange }: { label: string; suffix: string; value: number; step: number; minimum: number; maximum: number; onChange: (value: number) => void }) {
  return <View style={styles.mortgageStepper}>
    <Text name="caption" style={styles.mortgageInputLabel}>{label}</Text>
    <View style={styles.mortgageStepperControls}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Decrease ${label.toLocaleLowerCase()}`} disabled={value <= minimum} onPress={() => onChange(Math.max(minimum, Number((value - step).toFixed(1))))} style={[styles.mortgageStepButton, value <= minimum && styles.mortgageStepButtonDisabled]}><Text name="title2" style={styles.mortgageStepSymbol}>−</Text></TouchableOpacity>
      <Text name="title3" style={styles.mortgageStepValue}>{value}{suffix === '%' ? '%' : ` ${suffix}`}</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Increase ${label.toLocaleLowerCase()}`} disabled={value >= maximum} onPress={() => onChange(Math.min(maximum, Number((value + step).toFixed(1))))} style={[styles.mortgageStepButton, value >= maximum && styles.mortgageStepButtonDisabled]}><Text name="title2" style={styles.mortgageStepSymbol}>+</Text></TouchableOpacity>
    </View>
  </View>;
}

// Format rupee amounts using South Asian digit grouping.
function formatNpr(amount: number, numberingSystem: NumberingSystem): string {
  if (!Number.isFinite(amount) || amount < 0) return 'NPR —';
  return `NPR ${formatNumber(Math.round(amount), numberingSystem)}`;
}

function formatSharePropertyType(type: unknown) {
  const value = String(first(type) ?? '').toLowerCase();
  if (value.includes('land')) return 'land';
  if (value.includes('shop') || value.includes('commercial') || value.includes('space')) return 'shop space';
  return 'house';
}

function pricingText(property: any, areaPreference: AreaUnitPreference, numberingSystem: NumberingSystem) {
  return formatPropertyPrice(property?.price, property?.area ?? property?.details?.house?.area ?? property?.details?.apartment?.area ?? property?.details?.land?.area, property?.areaUnit ?? property?.details?.areaUnit ?? property?.details?.house?.areaUnit ?? property?.details?.apartment?.areaUnit ?? property?.details?.land?.areaUnit, areaPreference, numberingSystem);
}

// Return a numeric total only for prices without a per-unit or time-based basis.
function listingTotalPriceNumber(listing: Record<string, any>): number | null {
  const price = listing.price;
  if (price && typeof price === 'object') {
    const basis = typeof price.basis === 'string' ? price.basis : '';
    if (/per\s*[_-]?\s*(unit|month|year|day|week)/i.test(basis)) return null;
    const amount = Number(price.amount);
    return Number.isFinite(amount) && amount > 0 ? amount : null;
  }
  const amount = Number(price);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

function toTitleCase(value: unknown) {
  return String(value).toLowerCase().replace(/\b\w/g, (character) => character.toUpperCase());
}

function first(value: unknown) { return Array.isArray(value) ? value[0] : value; }
function objectRecord(value: unknown): Record<string, any> | undefined {
  if (Array.isArray(value)) return objectRecord(value[0]);
  return value && typeof value === 'object' ? value as Record<string, any> : undefined;
}
function representativeType(representative: Record<string, any>): string {
  return [representative.representativeType, representative.type, representative.role, representative.kind, representative.category, representative.entityType]
    .filter((value): value is string => typeof value === 'string' && Boolean(value.trim()))
    .map((value) => value.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase())
    .join(' ');
}
function isAgentRepresentative(representative: Record<string, any>): boolean {
  return representative.isAgent === true || representativeType(representative).includes('agent');
}
function isAgencyRepresentative(representative: Record<string, any>): boolean {
  return representative.isAgency === true || representativeType(representative).includes('agency');
}
function representativeRole(representative: Record<string, any>, index: number): string {
  const role = typeof representative.role === 'string' ? representative.role.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase() : '';
  const roleLabels: Record<string, string> = {
    listingowner: 'Listing Owner',
    'listing owner': 'Listing Owner',
    listingparty: 'Listing Party',
    'listing party': 'Listing Party',
    listingsubparty: 'Listing Subparty',
    'listing sub party': 'Listing Subparty',
    propertyowner: 'Property Owner',
    'property owner': 'Property Owner',
  };
  if (roleLabels[role]) return roleLabels[role];
  const type = representativeType(representative);
  if (type) return type.replace(/\b\w/g, (character) => character.toUpperCase());
  return index === 0 ? 'Listed by' : `Representative ${index + 1}`;
}
function firstText(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return undefined;
}
function formatValue(value: unknown) { return value === null || value === undefined || value === '' ? '—' : String(value); }

function imageUri(value: unknown): string {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return '';

  const image = value as { uri?: unknown; url?: unknown; src?: unknown };
  return imageUri(image.uri ?? image.url ?? image.src);
}

function formatUpdatedAt(updatedAt: unknown) {
  if (!updatedAt) return '';
  const date = new Date(String(updatedAt));
  return Number.isNaN(date.getTime()) ? '' : `Updated ${date.toLocaleDateString()}`;
}

function formatText(value: unknown, fallback: string) {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

function formatLocation(location: unknown) {
  if (typeof location === 'string' && location.trim()) return location;
  if (!location || typeof location !== 'object') return 'Location unavailable';

  const value = location as { text?: unknown; structured?: unknown };
  if (typeof value.text === 'string' && value.text.trim()) return value.text;
  if (typeof value.structured === 'string' && value.structured.trim()) return value.structured;
  if (value.structured && typeof value.structured === 'object') {
    const structured = value.structured as Record<string, unknown>;
    const parts = ['address', 'neighborhood', 'city', 'state', 'country']
      .map((key) => structured[key])
      .filter((part): part is string => typeof part === 'string' && part.trim().length > 0);
    if (parts.length) return parts.join(', ');
  }
  return 'Location unavailable';
}

// Render the selected listing location and each available ancestor as read-only fields.
function ListingLocationHierarchy({ location }: { location: ListingLocationOption }) {
  const hierarchy: ListingLocationOption[] = [];
  let current: ListingLocationOption | null | undefined = location;
  while (current && hierarchy.length < 10) {
    hierarchy.unshift(current);
    current = current.parent;
  }
  return <View style={styles.locationHierarchy}>
    {hierarchy.map((item, index) => <View key={`${item.id}-${item.type}`} style={styles.readOnlyLocationField}>
      <Text name="caption" style={styles.locationFieldLabel}>{listingLocationTypeLabel(item.type, hierarchy[index - 1]?.type)}</Text>
      <Text name="regular" style={styles.readOnlyLocationValue}>{item.title}</Text>
    </View>)}
  </View>;
}

// Translate stored location types into the labels shown on listing forms.
function listingLocationTypeLabel(type: string, parentType?: string): string {
  const labels: Record<string, string> = {
    country: 'Country', district: 'District', municipality: 'Administrative Area', ruralMunicipality: 'Administrative Area',
    metropolitanCity: 'Administrative Area', subMetropolitanCity: 'Administrative Area', ward: 'Ward', locality: 'Locality', area: 'Area', county: 'County',
  };
  if (type === 'area' && parentType === 'ward') return 'Locality';
  return labels[type] ?? 'Area';
}

function visibleIndicatorIndices(imageCount: number, activeIndex: number) {
  const visibleCount = Math.min(5, imageCount);
  const start = Math.min(Math.max(activeIndex - 1, 0), imageCount - visibleCount);
  return Array.from({ length: visibleCount }, (_, index) => start + index);
}

// Apply segmented group corners to the currently visible action cards.
function actionCardPositionStyle(index: number, count: number) {
  if (count === 1) return { borderRadius: 24 };
  if (index === 0) return { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderBottomLeftRadius: 6, borderBottomRightRadius: 6 };
  if (index === count - 1) return { borderTopLeftRadius: 6, borderTopRightRadius: 6, borderBottomLeftRadius: 24, borderBottomRightRadius: 24 };
  return { borderRadius: 6 };
}

const styles = StyleSheet.create({
  locationHierarchy: { gap: theme.spacing.space8, padding: theme.spacing.space12, borderRadius: 12, backgroundColor: '#f7f9f7', marginTop: theme.spacing.space10 },
  readOnlyLocationField: { gap: theme.spacing.space3 },
  locationFieldLabel: { color: '#71817b' },
  readOnlyLocationValue: { color: '#173d35' },
  container: { flex: 1, backgroundColor: '#f7f9f5' }, content: { paddingBottom: theme.spacing.space105 }, hero: { height: 330, position: 'relative' }, heroCarousel: { flex: 1 }, heroImage: { width: 392, height: '100%' }, heroImagePlaceholder: { width: '100%', height: '100%', backgroundColor: '#dfe7e3' }, heroShade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(15,35,30,0.18)' }, floatingActionsRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, floatingActions: { flexDirection: 'row', gap: theme.spacing.space10 }, circleButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#f1f5f1', alignItems: 'center', justifyContent: 'center' }, back: { color: '#173d35', fontSize: 34, lineHeight: 32, marginTop: theme.spacing.spaceNeg3 }, icon: { color: '#173d35', fontSize: 20 }, photoCount: { position: 'absolute', bottom: 20, right: 20, backgroundColor: 'rgba(23,61,53,0.88)', borderRadius: 18, paddingVertical: theme.spacing.space8, paddingHorizontal: theme.spacing.space13 }, photoText: { color: '#fff', fontSize: 12, fontWeight: '700' }, dots: { position: 'absolute', bottom: 25, left: 20, flexDirection: 'row', gap: theme.spacing.space5 }, dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.55)' }, activeDot: { width: 18, backgroundColor: '#fff' }, body: { padding: theme.spacing.space22, backgroundColor: '#f7f9f5' }, eyebrowRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, tagRow: { flexDirection: 'row', gap: theme.spacing.space8, alignItems: 'center' }, propertyTag: { backgroundColor: '#eaf2e3', borderRadius: 999, paddingHorizontal: theme.spacing.space11, paddingVertical: theme.spacing.space5 }, eyebrow: { color: '#658b4f', fontSize: 11, letterSpacing: 1.5, fontWeight: '800' }, updated: { color: '#9aa6a2', fontSize: 11 }, title: { color: '#173d35', fontSize: 27, fontWeight: '800', lineHeight: 33, letterSpacing: -0.7, marginTop: theme.spacing.space10 }, location: { color: '#71847d', fontSize: 13, marginTop: headingDescriptionGap, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space5 }, price: { color: '#173d35', fontSize: 25, fontWeight: '800', marginTop: theme.spacing.space5 }, sectionTitle: { color: '#173d35', fontSize: 18, fontWeight: '800', marginTop: theme.spacing.space25 }, description: { color: '#71817b', fontSize: 13, lineHeight: 21, marginTop: theme.spacing.space9 }, sectionDescription: { marginTop: theme.spacing.space4 }, gallerySectionHeader: { gap: theme.spacing.space4 }, galleryHeadingRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space5 }, spaceTop: { marginTop: theme.spacing.space27 }, thumbs: { gap: theme.spacing.space10, paddingTop: 0, paddingBottom: theme.spacing.space13 }, thumb: { width: 112, height: 86, borderRadius: 12, backgroundColor: '#e8edeb' }, morePhotos: { width: 88, height: 86, borderRadius: 12, backgroundColor: '#dce6d3', alignItems: 'center', justifyContent: 'center' }, morePhotosText: { color: '#42604b', fontWeight: '800', fontSize: 13, textAlign: 'center', lineHeight: 18 }, representativeCards: { gap: 4 }, agentCard: { backgroundColor: '#ffffff', minHeight: 76, padding: theme.spacing.space14, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space12 }, niaAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#173d35', alignItems: 'center', justifyContent: 'center' }, niaAvatarText: {}, agentAvatarPlaceholder: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#dfe7e3' }, agentDetails: { flex: 1, marginLeft: theme.spacing.space11 }, agentLabel: { color: '#9aa6a2', fontSize: 9, letterSpacing: 1.2, fontWeight: '800' }, agentName: { fontWeight: '800', fontSize: 14, marginTop: theme.spacing.space3 }, agentCompany: { fontSize: 11, marginTop: theme.spacing.space3 }, agentArrow: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#eef5e7', alignItems: 'center', justifyContent: 'center' }, arrow: { color: '#557d54', fontSize: 18 }, error: { position: 'absolute', top: 52, left: 70, right: 70, backgroundColor: '#fff', padding: theme.spacing.space10, borderRadius: 12 }, errorText: { color: '#b64d43', fontSize: 12 }, bottomBar: { position: 'absolute', bottom: 0, left: 0, right: 0, borderTopWidth: 1, borderTopColor: '#edf0ee', paddingHorizontal: theme.spacing.space20, paddingTop: theme.spacing.space13, flexDirection: 'row', gap: theme.spacing.space10 }, messageButton: { flex: 1, height: 48, borderRadius: 14, backgroundColor: '#173d35', alignItems: 'center', justifyContent: 'center' }, tourText: { color: '#d8f36a', fontWeight: '800', fontSize: 13 }, moreActions: { marginTop: betweenSectionsGap }, moreActionsDescription: { color: '#71817b', marginTop: theme.spacing.space4, marginBottom: theme.spacing.space12, lineHeight: 18 }, actionCards: { gap: 4 }, actionCard: { backgroundColor: '#ffffff', padding: theme.spacing.space14, minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space12 }, actionIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#eff4e9', alignItems: 'center', justifyContent: 'center' }, actionCopy: { flex: 1, gap: theme.spacing.space4 }, actionTitle: {}, actionDescription: {}, skeletonHeading: { width: 142, height: 22, borderRadius: 8, backgroundColor: '#e5ebe5', marginBottom: theme.spacing.space10 }, skeletonDescription: { width: '82%', height: 14, borderRadius: 7, backgroundColor: '#e5ebe5', marginBottom: theme.spacing.space12 }, skeletonIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#e5ebe5' }, skeletonCopy: { flex: 1, gap: theme.spacing.space8 }, skeletonTitle: { width: '58%', height: 16, borderRadius: 8, backgroundColor: '#e5ebe5' }, skeletonText: { width: '82%', height: 12, borderRadius: 6, backgroundColor: '#e5ebe5' }, skeletonArrow: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#e5ebe5' }, ownershipSection: { marginTop: betweenSectionsGap }, ownershipDescription: { color: '#71817b', marginTop: theme.spacing.space4, marginBottom: theme.spacing.space12 }, ownershipCards: { gap: 4 }, ownershipCard: { backgroundColor: '#ffffff', minHeight: 72, padding: theme.spacing.space14, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space12 }, emptyOwnership: { backgroundColor: '#ffffff', borderRadius: 24, padding: theme.spacing.space16 }, ownerPrimary: {},
  mortgageSection: { marginTop: betweenSectionsGap }, mortgageTitle: { color: '#173d35' }, mortgageDescription: { color: '#71817b', marginTop: theme.spacing.space4, lineHeight: 18 }, mortgageInputs: { gap: theme.spacing.space10, marginTop: theme.spacing.space16 }, mortgageStepper: { gap: theme.spacing.space6 }, mortgageInputLabel: { color: '#71817b' }, mortgageStepperControls: { minHeight: 56, paddingHorizontal: theme.spacing.space10, borderWidth: 1, borderColor: '#dfe6e2', borderRadius: 12, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, mortgageStepButton: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#eaf2e3', alignItems: 'center', justifyContent: 'center' }, mortgageStepButtonDisabled: { opacity: 0.4 }, mortgageStepSymbol: { color: '#173d35', lineHeight: 24 }, mortgageStepValue: { color: '#173d35' }, mortgageResult: { marginTop: theme.spacing.space16, paddingVertical: theme.spacing.space14, borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#dfe6e2' }, mortgageResultLabel: { color: '#587166' }, mortgageAmount: { color: '#173d35', marginVertical: theme.spacing.space4 }, mortgageDisclaimer: { color: '#87958f', marginTop: theme.spacing.space10, lineHeight: 17 },
  relatedDescription: { color: '#71817b', marginTop: -theme.spacing.space4, marginBottom: theme.spacing.space12 }, relatedEmpty: { color: '#87958f', marginBottom: theme.spacing.space8 }, relatedLoader: { marginVertical: theme.spacing.space12 }, similarGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }, similarCard: { width: '48.5%', overflow: 'hidden', borderWidth: 1, borderColor: '#dfe6e2', borderRadius: 14, marginBottom: theme.spacing.space12, backgroundColor: '#fff' }, similarImage: { width: '100%', height: 112, backgroundColor: '#e8edeb' }, similarImagePlaceholder: { backgroundColor: '#dfe7e3' }, similarCardDetails: { padding: theme.spacing.space10 }, similarCardTitle: { color: '#27413a', minHeight: 38 }, similarCardLocation: { color: '#71817b', marginTop: theme.spacing.space5 }, similarCardPrice: { color: '#173d35', fontWeight: '700', marginTop: theme.spacing.space5 },
  dotsAnimated: { position: 'absolute', bottom: 25, left: 20, height: 18, flexDirection: 'row', gap: theme.spacing.space1 }, dotsBackdrop: { ...StyleSheet.absoluteFill, top: -5, bottom: -5, left: -8, right: -8, borderRadius: 999, overflow: 'hidden' }, dotSlot: { width: 11, height: 18, alignItems: 'center', justifyContent: 'center' }, savedHeart: { color: '#d94b4b' },
});
