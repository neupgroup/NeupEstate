import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useUserInfo } from '@neup/auth/auth';
import { useAuthSession } from '@neup/auth/AuthSessionProvider';
import { Text } from '@neup/components/ui/text';
import { getListings, type AccountListing } from '@/services/listings';
import { PropertyCard1x4 } from '@/components/elements/property-card-1x4';
import { PageHeader } from '@/components/elements/page-header';
import { SignInPromptCard } from '@/components/elements/sign-in-prompt-card';
import { listingPath } from '@/components/elements/listing-route';
import theme from '@base/theme.json';

const PAGE_SIZE = 15;

// Show the signed-in account's listed properties using the listing service.
export default function ListedPropertiesPage() {
  const router = useRouter();
  const user = useUserInfo();
  const { loading: accountLoading } = useAuthSession();
  const accountId = user.isAuthenticated ? user.account.id : null;
  const [properties, setProperties] = useState<AccountListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const offset = useRef(0);
  const hasMore = useRef(true);
  const requestActive = useRef(false);

  // Load or refresh one page of the signed-in account's listed properties.
  const load = useCallback(async (refresh = false) => {
    if (requestActive.current || accountLoading) return;
    if (!accountId) {
      setProperties([]);
      setError(null);
      setLoading(false);
      return;
    }
    if (!refresh && !hasMore.current) return;
    requestActive.current = true;
    const requestOffset = refresh ? 0 : offset.current;
    if (refresh) setRefreshing(true);
    else if (requestOffset > 0) setLoadingMore(true);
    else setLoading(true);
    setError(null);
    try {
      const page = await getListings(accountId, { limit: PAGE_SIZE, offset: requestOffset });
      setProperties((current) => refresh || requestOffset === 0 ? page.listings : [...current, ...page.listings]);
      offset.current = requestOffset + page.listings.length;
      hasMore.current = page.hasMore;
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load properties.');
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
      requestActive.current = false;
    }
  }, [accountId, accountLoading]);

  useEffect(() => {
    if (!accountLoading) {
      offset.current = 0;
      hasMore.current = true;
      void load(true);
    }
  }, [accountLoading, load]);

  // Request another page when the list approaches its end.
  const loadMore = () => {
    if (hasMore.current && !requestActive.current) void load(false);
  };

  return (
    <View style={styles.page}>
      <PageHeader onBack={() => router.back()} />
      <Text name="title" style={styles.title}>Listed properties</Text>
      <Text name="regular" style={styles.subtitle}>Properties you have listed</Text>
      {!accountId && !accountLoading ? (
        <SignInPromptCard title="Sign In/Up to view listed properties." description="Sign In/Up to manage your properties and saved homes." />
      ) : loading && properties.length === 0 ? (
        <View style={styles.message}><Text name="regular" style={styles.muted}>Loading properties…</Text></View>
      ) : error && properties.length === 0 ? (
        <View style={styles.message}><Text name="regular" style={styles.muted}>{error}</Text></View>
      ) : (
        <FlatList
          data={properties}
          keyExtractor={(property) => property.id}
          contentContainerStyle={[styles.list, properties.length === 0 && styles.emptyList]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}
          onEndReached={loadMore}
          onEndReachedThreshold={0.45}
          ListEmptyComponent={<Text name="regular" style={styles.muted}>{error || 'You have not listed any properties yet.'}</Text>}
          ListFooterComponent={loadingMore ? <Text name="caption" style={styles.muted}>Loading more…</Text> : undefined}
          renderItem={({ item }) => (
            <PropertyCard1x4
              property={item}
              onPress={() => router.push({ pathname: listingPath(item), params: { source: 'profile.properties.listed' } })}
            />
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#ffffff' },
  title: { marginHorizontal: theme.spacing.space20 },
  subtitle: { marginHorizontal: theme.spacing.space20, marginTop: theme.spacing.headingDescriptionGap, color: '#71817b' },
  list: { padding: theme.spacing.space20, paddingBottom: theme.spacing.space35 },
  emptyList: { flexGrow: 1, justifyContent: 'center' },
  message: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: theme.spacing.space24 },
  muted: { color: '#87958f', textAlign: 'center' },
});
