import { AppPressable } from '@/components/elements/touch-feedback';
import { BaseIcon } from '@/components/elements/base-icon';
import { CardGroup, CardGroupItem } from '@/components/elements/card-group';
import { PageHeader } from '@/components/elements/page-header';
import { listAccountActivities, type AccountActivity, type AccountActivityType } from '@/services/activities/list';
import { Text } from '@neup/components/ui/text';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import theme from '@base/theme.json';

const activityTypes: Record<AccountActivityType, { title: string; description: string; icon: 'home' | 'comments' | 'search' }> = {
  listing: { title: 'Listing Activity', description: 'Your listing views and actions.', icon: 'home' },
  inquiry: { title: 'Inquiry Activity', description: 'Activity related to your inquiries.', icon: 'comments' },
  search: { title: 'Search Activity', description: 'Your recent search activity.', icon: 'search' },
};

// Recognize old and current listing view event names in the activity feed.
function isListingViewActivity(title: string) {
  return title === 'estate.listings.viewActivity' || title === 'estate.listings.view';
}

// Format an activity timestamp for its category feed.
function formatActivityDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

// Convert a stored event key into a readable activity label.
function formatActivityTitle(value: string) {
  return value.split('.').map((part) => part.replaceAll('_', ' ')).join(' · ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

// Present a search activity as a sentence without exposing stored event or filter keys.
function getActivityDisplayTitle(activity: AccountActivity, type: AccountActivityType) {
  if (type === 'listing' && isListingViewActivity(activity.title)) return 'You viewed a listing.';
  if (type !== 'search') return formatActivityTitle(activity.title);
  if (activity.details && typeof activity.details === 'object' && !Array.isArray(activity.details)) {
    const details = activity.details as Record<string, unknown>;
    const moreDetails = details.moreDetails && typeof details.moreDetails === 'object' && !Array.isArray(details.moreDetails)
      ? details.moreDetails as Record<string, unknown>
      : {};
    const queryValue = details.query ?? details.searchTerm ?? details.q ?? moreDetails.query ?? moreDetails.searchTerm ?? moreDetails.q;
    const query = typeof queryValue === 'string' ? queryValue.trim() : '';
    const filters = details.filters && typeof details.filters === 'object' && !Array.isArray(details.filters) ? details.filters as Record<string, unknown> : moreDetails.filters && typeof moreDetails.filters === 'object' && !Array.isArray(moreDetails.filters) ? moreDetails.filters as Record<string, unknown> : {};
    const hasFilters = Object.keys(filters).length > 0;
    if (query) return `You searched for ${query}${hasFilters ? ' with filters' : ''}.`;
    if (hasFilters) return 'You searched using filters.';
  }
  return 'You searched.';
}

// Extract useful page and listing context from an activity details object.
function getActivityDescription(details: unknown) {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return '';
  const values = details as Record<string, unknown>;
  const page = typeof values.page === 'string' ? values.page : '';
  const propertyId = typeof values.propertyId === 'string' ? values.propertyId : '';
  return [page, propertyId ? `Listing ${propertyId}` : ''].filter(Boolean).join(' · ');
}

// Apply the category match in the app too, so this screen stays distinct if an older API ignores type.
function matchesActivityType(activity: AccountActivity, type: AccountActivityType) {
  const title = activity.title.toLowerCase();
  if (type === 'listing') return title.startsWith('estate.listing.') || title.startsWith('estate.listings.') || title.startsWith('property.');
  return title.includes(type);
}

// Read the canonical listing route from a listing view's stored details.
function getActivityListingSlug(details: unknown) {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return '';
  const slug = (details as Record<string, unknown>).slug;
  return typeof slug === 'string' ? slug : '';
}

// Read the listing title saved with a listing view activity.
function getActivityListingTitle(details: unknown) {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return 'listing';
  const title = (details as Record<string, unknown>).title;
  return typeof title === 'string' && title.trim() ? title.trim() : 'listing';
}

// Read the submitted term and filters from a search activity for replay.
function getSearchActivityInput(details: unknown) {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return null;
  const values = details as Record<string, unknown>;
  const queryValue = values.query ?? values.searchTerm ?? values.q;
  const query = typeof queryValue === 'string' ? queryValue.trim() : '';
  const filters = values.filters && typeof values.filters === 'object' && !Array.isArray(values.filters) ? values.filters as Record<string, unknown> : {};
  return query || Object.keys(filters).length ? { query, filters } : null;
}

// Present an authenticated activity category with paginated records.
export default function ActivityCategoryPage() {
  const router = useRouter();
  const { type: rawType } = useLocalSearchParams<{ type?: string }>();
  const type = rawType && rawType in activityTypes ? rawType as AccountActivityType : null;
  const category = type ? activityTypes[type] : null;
  const { colors } = useAppTheme();
  const [records, setRecords] = useState<AccountActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState('');
  const loadingMoreRef = useRef(false);
  const nextOffsetRef = useRef(0);

  // Fetch the first page for the selected activity category.
  const refreshRecords = useCallback(async () => {
    setLoading(true);
    setHasMore(true);
    nextOffsetRef.current = 0;
    setError('');
    try {
      if (!type) throw new Error('This activity category is unavailable.');
      const result = await listAccountActivities({ limit: 50, offset: 0, type });
      nextOffsetRef.current = result.activities.length;
      setRecords(result.activities.filter((activity) => matchesActivityType(activity, type)));
      setHasMore(result.activities.length < result.totalCount);
    } catch {
      setRecords([]);
      setError('Activity is unavailable right now. Pull down to try again.');
    } finally {
      setLoading(false);
    }
  }, [type]);

  // Append the next category page after the user reaches the end.
  const loadMoreRecords = useCallback(async () => {
    if (!type || loading || loadingMoreRef.current || !hasMore) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setError('');
    try {
      const result = await listAccountActivities({ limit: 50, offset: nextOffsetRef.current, type });
      nextOffsetRef.current += result.activities.length;
      setRecords((current) => [...current, ...result.activities.filter((activity) => matchesActivityType(activity, type))]);
      setHasMore(nextOffsetRef.current < result.totalCount);
    } catch {
      setError('More activity could not be loaded. Scroll to the end to try again.');
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [hasMore, loading, records.length, type]);

  // Start loading another page shortly before the feed reaches its end.
  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 240) void loadMoreRecords();
  }

  useEffect(() => { void refreshRecords(); }, [refreshRecords]);

  return <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refreshRecords()} tintColor={colors.accent} />} onScroll={handleScroll} scrollEventThrottle={250}>
      <PageHeader onBack={() => router.back()} />
      <View style={styles.heading}>
        {category ? <View style={[styles.icon, { backgroundColor: colors['accent--subtle'] }]}><BaseIcon name={category.icon} size={19} color={colors.accent} /></View> : null}
        <Text name="title" style={[styles.title, { color: colors.text }]}>{category?.title ?? 'Activity'}</Text>
      </View>
      <Text name="regular" style={[styles.description, { color: colors.muted }]}>{category?.description ?? 'This activity category is unavailable.'}</Text>
      {error ? <Text name="caption" style={[styles.error, { color: colors.accent }]}>{error}</Text> : null}
      <CardGroup style={styles.cards} padding={0}>
        {loading ? Array.from({ length: 4 }, (_, index) => <CardGroupItem key={`activity-skeleton-${index}`} style={styles.skeleton}><View style={[styles.skeletonTitle, { backgroundColor: colors.subtle }]} /><View style={[styles.skeletonMeta, { backgroundColor: colors.subtle }]} /></CardGroupItem>) : records.length ? records.map((record) => {
          const listingSlug = getActivityListingSlug(record.details);
          const isClickableListingView = type === 'listing' && isListingViewActivity(record.title) && Boolean(listingSlug);
          const searchInput = type === 'search' && record.title === 'estate.search.make' ? getSearchActivityInput(record.details) : null;
          const isClickableSearch = Boolean(searchInput);
          return <CardGroupItem key={record.id} style={[styles.record, (isClickableListingView || isClickableSearch) && styles.clickableRecord]}>
            {isClickableListingView ? <AppPressable style={styles.recordPressable} accessibilityRole="link" onPress={() => router.push({ pathname: '/listings/[slug]', params: { slug: listingSlug } })}>
              <Text name="title3" color={colors.text}>You viewed {getActivityListingTitle(record.details)}</Text>
            </AppPressable> : isClickableSearch ? <AppPressable style={styles.recordPressable} accessibilityRole="link" onPress={() => router.push({ pathname: '/search', params: { ...(searchInput.query ? { q: searchInput.query } : {}), ...(Object.keys(searchInput.filters).length ? { filters: JSON.stringify(searchInput.filters) } : {}) } })}>
              <Text name="title3" color={colors.text}>{getActivityDisplayTitle(record, 'search')}</Text>
              <Text name="caption" style={styles.date} color={colors.muted}>{formatActivityDate(record.activityOn)}</Text>
            </AppPressable> : <>
              <Text name="title3" color={colors.text}>{getActivityDisplayTitle(record, type ?? 'search')}</Text>
              {!(type === 'listing' && isListingViewActivity(record.title)) ? <Text name="caption" style={styles.date} color={colors.muted}>{formatActivityDate(record.activityOn)}</Text> : null}
              {type !== 'search' && getActivityDescription(record.details) ? <Text name="caption" color={colors.muted}>{getActivityDescription(record.details)}</Text> : null}
            </>}
          </CardGroupItem>;
        }) : <CardGroupItem style={styles.empty}>
          <Text name="title3" color={colors.text}>No activity yet</Text>
          <Text name="regular" style={styles.emptyDescription} color={colors.muted}>Activity in this category will appear here as you use the app.</Text>
        </CardGroupItem>}
        {loadingMore ? <CardGroupItem style={styles.loadingMore}><ActivityIndicator color={colors.accent} /><Text name="caption" color={colors.muted}>Loading more activity…</Text></CardGroupItem> : null}
      </CardGroup>
    </ScrollView>
  </SafeAreaView>;
}

// Keep category activity loading, empty, and record cards consistent with the app theme.
const styles = StyleSheet.create({
  safe: { flex: 1 }, content: { paddingBottom: theme.spacing.space35 },
  heading: { marginHorizontal: theme.spacing.space20, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space10 },
  icon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1 }, description: { marginHorizontal: theme.spacing.space20, marginTop: theme.spacing.headingDescriptionGap, marginBottom: theme.spacing.space18 },
  cards: { marginHorizontal: theme.spacing.space20 }, record: { padding: theme.spacing.space16 }, clickableRecord: { padding: 0 }, recordPressable: { padding: theme.spacing.space16 },
  date: { marginTop: theme.spacing.space6, marginBottom: theme.spacing.space4 },
  empty: { padding: theme.spacing.space16 }, emptyDescription: { marginTop: theme.spacing.space6 },
  error: { marginHorizontal: theme.spacing.space20, marginBottom: theme.spacing.space12 },
  skeleton: { height: 72, justifyContent: 'center', gap: theme.spacing.space10 },
  skeletonTitle: { width: '48%', height: 14, borderRadius: 7 }, skeletonMeta: { width: '30%', height: 10, borderRadius: 5 },
  loadingMore: { minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.spacing.space10 },
});
