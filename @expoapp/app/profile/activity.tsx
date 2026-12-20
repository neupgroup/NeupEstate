import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { PageHeader } from '@/components/elements/page-header';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { Text } from '@neup/components/ui/text';
import { useRouter } from 'expo-router';
import { AppPressable } from '@/components/elements/touch-feedback';
import { BaseIcon } from '@/components/elements/base-icon';
import { CardGroup, CardGroupItem } from '@/components/elements/card-group';
import { listAccountActivities, type AccountActivity } from '@/services/activities/list';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import theme from '@base/theme.json';

const activityCategories = [
  { title: 'Location Activity', description: 'View your recorded location history.', icon: 'location' as const, path: '/activity/location' as const },
  { title: 'Listing Activity', description: 'See your listing views and actions.', icon: 'home' as const, path: '/activity/listing' as const },
  { title: 'Inquiry Activity', description: 'Review activity related to inquiries.', icon: 'comments' as const, path: '/activity/inquiry' as const },
  { title: 'Search Activity', description: 'See your recent search activity.', icon: 'search' as const, path: '/activity/search' as const },
];

// Format an activity timestamp for the account activity list.
function formatRecordedAt(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

// Present stored activity keys as readable labels.
function formatActivityTitle(value: string) {
  return value.split('.').map((part) => part.replaceAll('_', ' ')).join(' · ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

// Read activity details as a record when the stored value is an object.
function activityDetails(details: unknown): Record<string, unknown> {
  return details && typeof details === 'object' && !Array.isArray(details) ? details as Record<string, unknown> : {};
}

// Recognize old and current listing view event names in account activity.
function isListingViewActivity(title: string) {
  return title === 'estate.listings.viewActivity' || title === 'estate.listings.view';
}

// Render search and listing view events as user-facing sentences.
function getActivityDisplayTitle(record: AccountActivity) {
  const details = activityDetails(record.details);
  if (isListingViewActivity(record.title)) {
    const title = typeof details.title === 'string' && details.title.trim() ? details.title.trim() : 'listing';
    return `You viewed ${title}`;
  }
  if (record.title === 'estate.search.make') {
    const moreDetails = activityDetails(details.moreDetails);
    const queryValue = details.query ?? details.searchTerm ?? details.q ?? moreDetails.query ?? moreDetails.searchTerm ?? moreDetails.q;
    const query = typeof queryValue === 'string' ? queryValue.trim() : '';
    const hasFilters = Object.keys(activityDetails(details.filters ?? moreDetails.filters)).length > 0;
    if (query) return `You searched for ${query}${hasFilters ? ' with filters' : ''}.`;
    if (hasFilters) return 'You searched using filters.';
    return 'You searched.';
  }
  return formatActivityTitle(record.title);
}

// Read a canonical listing route from a listing view activity.
function activityListingSlug(record: AccountActivity) {
  const slug = activityDetails(record.details).slug;
  return typeof slug === 'string' ? slug : '';
}

// Read the submitted term and filters from a search activity for replay.
function activitySearchInput(record: AccountActivity) {
  if (record.title !== 'estate.search.make') return null;
  const details = activityDetails(record.details);
  const queryValue = details.query ?? details.searchTerm ?? details.q;
  const query = typeof queryValue === 'string' ? queryValue.trim() : '';
  const filters = details.filters && typeof details.filters === 'object' && !Array.isArray(details.filters) ? details.filters as Record<string, unknown> : {};
  return query || Object.keys(filters).length ? { query, filters } : null;
}

// Read optional page and listing context from a stored activity details object.
function activityDescription(details: unknown) {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return '';
  const values = details as Record<string, unknown>;
  const page = typeof values.page === 'string' ? values.page : '';
  const propertyId = typeof values.propertyId === 'string' ? values.propertyId : '';
  return [page, propertyId ? `Listing ${propertyId}` : ''].filter(Boolean).join(' · ');
}

export default function ActivityPage() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [records, setRecords] = useState<AccountActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState('');
  const loadingMoreRef = useRef(false);

  const refreshRecords = useCallback(async () => {
    setLoading(true);
    setHasMore(true);
    setError('');
    try {
      const result = await listAccountActivities({ limit: 50, offset: 0 });
      setRecords(result.activities);
      setHasMore(result.activities.length < result.totalCount);
    } catch {
      setRecords([]);
      setError('Activity is unavailable right now. Pull down to try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Load and append the next page when the user reaches the end of the activity list.
  const loadMoreRecords = useCallback(async () => {
    if (loading || loadingMoreRef.current || !hasMore) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setError('');
    try {
      const result = await listAccountActivities({ limit: 50, offset: records.length });
      setRecords((current) => [...current, ...result.activities]);
      setHasMore(records.length + result.activities.length < result.totalCount);
    } catch {
      setError('More activity could not be loaded. Scroll to the end to try again.');
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [hasMore, loading, records.length]);

  // Start the next page request shortly before the last visible activity reaches the viewport edge.
  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 240) void loadMoreRecords();
  }

  useEffect(() => {
    refreshRecords();
  }, [refreshRecords]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refreshRecords} tintColor={colors.accent} />}
        onScroll={handleScroll}
        scrollEventThrottle={250}
      >
        <PageHeader onBack={() => router.back()} />
        <Text name="title" style={[styles.title, { color: colors.text }]}>Activity</Text>
        <Text name="regular" style={[styles.description, { color: colors.muted }]}>Recent activity recorded for your account.</Text>
        <CardGroup style={styles.categoryCards} padding={0}>
          {activityCategories.map((category) => <CardGroupItem key={category.title} style={styles.cardItem}><AppPressable style={styles.categoryCard} accessibilityRole="button" onPress={() => router.push(category.path)}>
            <View style={[styles.locationActivityIcon, { backgroundColor: colors['accent--subtle'] }]}><BaseIcon name={category.icon} size={19} color={colors.accent} /></View>
            <View style={styles.locationActivityCopy}><Text name="title3" color={colors.text}>{category.title}</Text><Text name="caption" color={colors.muted}>{category.description}</Text></View>
            <BaseIcon name="arrow-left" rotation={180} size={16} color={colors.accent} />
          </AppPressable></CardGroupItem>)}
        </CardGroup>
        {error ? <Text name="caption" style={[styles.error, { color: colors.accent }]}>{error}</Text> : null}
        <CardGroup style={styles.cards} padding={0}>
          {loading ? Array.from({ length: 4 }, (_, index) => <CardGroupItem key={`activity-skeleton-${index}`} style={styles.skeleton}><View style={[styles.skeletonTitle, { backgroundColor: colors.subtle }]} /><View style={[styles.skeletonMeta, { backgroundColor: colors.subtle }]} /></CardGroupItem>) : records.length ? records.map((record) => {
            const listingSlug = activityListingSlug(record);
            const isClickableListingView = isListingViewActivity(record.title) && Boolean(listingSlug);
            const searchInput = activitySearchInput(record);
            const isClickableSearch = Boolean(searchInput);
            return <CardGroupItem key={record.id} style={[styles.record, (isClickableListingView || isClickableSearch) && styles.clickableRecord]}>
              {isClickableListingView ? <AppPressable style={styles.recordPressable} accessibilityRole="link" onPress={() => router.push({ pathname: '/listings/[slug]', params: { slug: listingSlug } })}><Text name="title3" color={colors.text}>{getActivityDisplayTitle(record)}</Text></AppPressable> : <>
                {isClickableSearch ? <AppPressable style={styles.recordPressable} accessibilityRole="link" onPress={() => router.push({ pathname: '/search', params: { ...(searchInput.query ? { q: searchInput.query } : {}), ...(Object.keys(searchInput.filters).length ? { filters: JSON.stringify(searchInput.filters) } : {}) } })}><Text name="title3" color={colors.text}>{getActivityDisplayTitle(record)}</Text><Text name="caption" style={styles.coordinates} color={colors.muted}>{formatRecordedAt(record.activityOn)}</Text></AppPressable> : null}
                {!isClickableSearch ? <>
                <Text name="title3" color={colors.text}>{getActivityDisplayTitle(record)}</Text>
                {!isListingViewActivity(record.title) ? <Text name="caption" style={styles.coordinates} color={colors.muted}>{formatRecordedAt(record.activityOn)}</Text> : null}
                {activityDescription(record.details) ? <Text name="caption" color={colors.muted}>{activityDescription(record.details)}</Text> : null}
                </> : null}
              </>}
            </CardGroupItem>;
          }) : (
            <CardGroupItem style={styles.empty}>
              <Text name="title3" color={colors.text}>No activity yet</Text>
              <Text name="regular" style={styles.emptyDescription} color={colors.muted}>Your account activity will appear here as you use the app.</Text>
            </CardGroupItem>
          )}
          {loadingMore ? <CardGroupItem style={styles.loadingMore}><ActivityIndicator color={colors.accent} /><Text name="caption" color={colors.muted}>Loading more activity…</Text></CardGroupItem> : null}
        </CardGroup>
      </ScrollView>
    </SafeAreaView>
  );
}

// Keep account activity placeholders visually consistent while the API loads.
const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { paddingBottom: theme.spacing.space35 },
  categoryCards: { marginHorizontal: theme.spacing.space20, marginBottom: theme.spacing.space18 },
  cards: { marginHorizontal: theme.spacing.space20 }, cardItem: { padding: 0 },
  categoryCard: { padding: theme.spacing.space14, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space12 },
  locationActivityIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  locationActivityCopy: { flex: 1, gap: theme.spacing.space3 },
  title: { marginHorizontal: theme.spacing.space20 },
  description: { marginHorizontal: theme.spacing.space20, marginTop: theme.spacing.headingDescriptionGap, marginBottom: theme.spacing.space18 },
  record: { padding: theme.spacing.space16 }, clickableRecord: { padding: 0 }, recordPressable: { padding: theme.spacing.space16 },
  coordinates: { marginTop: theme.spacing.space6, marginBottom: theme.spacing.space4 },
  empty: { padding: theme.spacing.space16 },
  emptyDescription: { marginTop: theme.spacing.space6 },
  error: { marginHorizontal: theme.spacing.space20, marginBottom: theme.spacing.space12 },
  skeleton: { height: 72, justifyContent: 'center', gap: theme.spacing.space10 },
  loadingMore: { minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.spacing.space10 },
  skeletonTitle: { width: '48%', height: 14, borderRadius: 7 }, skeletonMeta: { width: '30%', height: 10, borderRadius: 5 },
});
