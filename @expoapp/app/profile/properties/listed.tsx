import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, LayoutAnimation, NativeScrollEvent, NativeSyntheticEvent, RefreshControl, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useUserInfo } from '@neup/auth/auth';
import { useAuthSession } from '@neup/auth/AuthSessionProvider';
import { Text } from '@neup/components/ui/text';
import { getListings, type AccountListing } from '@/services/listings';
import { PropertyCard1x4, PropertyCard1x4Skeleton } from '@/components/elements/property-card-1x4';
import { SignInPromptCard } from '@/components/elements/sign-in-prompt-card';
import { listingPath } from '@/components/elements/listing-route';
import theme from '@base/theme.json';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { CardGroupItem, CardGroupVirtualItem } from '@/components/elements/card-group';
import { HeaderFloating, HeaderStatic } from '@neup/components/ui/header';
import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { BaseIcon } from '@/components/elements/base-icon';
import { BackgroundLocationPrompt } from '@/components/elements/background-location-prompt';
import { RefreshStatusCard, waitForRefreshStatusMinimum } from '@/components/elements/refresh-status-card';

const PAGE_SIZE = 15;

// Show empty and error states inside the same themed surface as property cards.
function PropertyStatusCard({ message }: { message: string }) {
  return <View style={styles.statusCardInset}>
    <CardGroupVirtualItem index={0} count={1}>
      <CardGroupItem><Text name="regular" style={styles.statusMessage}>{message}</Text></CardGroupItem>
    </CardGroupVirtualItem>
  </View>;
}

// Show the signed-in account's listed properties using the listing service.
export default function ListedPropertiesPage() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const user = useUserInfo();
  const { loading: accountLoading } = useAuthSession();
  const accountId = user.isAuthenticated ? user.account.id : null;
  const [properties, setProperties] = useState<AccountListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [headerHeight, setHeaderHeight] = useState(0);
  const scrollY = useRef(new Animated.Value(0)).current;
  const offset = useRef(0);
  const hasMore = useRef(true);
  const requestActive = useRef(false);
  const refreshStartedAt = useRef<number | null>(null);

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
    if (refresh) {
      refreshStartedAt.current = Date.now();
      setRefreshing(true);
    }
    else if (requestOffset > 0) setLoadingMore(true);
    else setLoading(true);
    setError(null);
    try {
      const page = await getListings(accountId, { limit: PAGE_SIZE, offset: requestOffset });
      setProperties((current) => {
        if (refresh && JSON.stringify(current) !== JSON.stringify(page.listings)) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        return refresh || requestOffset === 0 ? page.listings : [...current, ...page.listings];
      });
      offset.current = page.nextOffset;
      hasMore.current = page.hasMore;
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load properties.');
    } finally {
      if (refresh) await waitForRefreshStatusMinimum(refreshStartedAt.current);
      setLoading(false);
      setRefreshing(false);
      refreshStartedAt.current = null;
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

  // Keep the compact title visible after the static page header scrolls away.
  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    scrollY.setValue(Math.max(0, event.nativeEvent.contentOffset.y));
  }

  return (
    <View style={[styles.page, { backgroundColor: colors.background }]}>
      <HeaderFloating scrollY={scrollY} headerHeight={headerHeight}>
        <View style={styles.floatingHeaderContent}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.floatingBack}>
            <BaseIcon name="arrow-left-bold" size={20} color={colors.text} />
          </TouchableOpacity>
          <Text name="title2" size={20} lineHeight={27} numberOfLines={1}>Listed property</Text>
        </View>
      </HeaderFloating>
      <Animated.FlatList
        data={properties}
        keyExtractor={(property) => property.id}
        contentContainerStyle={[styles.list, properties.length === 0 && styles.emptyList]}
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load(true)} />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.45}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: false })}
        scrollEventThrottle={16}
        ListHeaderComponent={<>
        <HeaderStatic onHeightChange={setHeaderHeight} style={styles.listHeader}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.staticBack}>
            <BaseIcon name="arrow-left" size={18} color={colors.text} />
            <Text name="regular" style={{ color: colors.text }}>Back</Text>
          </TouchableOpacity>
          <Text name="title" style={styles.title}>Listed properties</Text>
          <Text name="regular" style={styles.subtitle}>Properties you have listed</Text>
        </HeaderStatic>
        <BackgroundLocationPrompt accountId={accountId} itemCount={properties.length} />
        {refreshing && properties.length > 0 ? <RefreshStatusCard message="Loading new listings." /> : null}
        </>}
        ListEmptyComponent={!accountId && !accountLoading
          ? <View style={styles.statusCardInset}><SignInPromptCard title="Sign In/Up to view listed properties." description="Sign In/Up to manage your properties and saved homes." /></View>
          : loading
            ? <View>{Array.from({ length: 3 }, (_, index) => <CardGroupVirtualItem key={index} index={index} count={3}><View style={styles.propertyCardInset}><PropertyCard1x4Skeleton /></View></CardGroupVirtualItem>)}</View>
            : <PropertyStatusCard message={error || 'You have not listed any properties yet.'} />}
        ListFooterComponent={loadingMore ? <View style={styles.propertyCardInset}><PropertyCard1x4Skeleton /></View> : undefined}
        renderItem={({ item, index }) => (
          <CardGroupVirtualItem index={index} count={properties.length}>
            <View style={styles.propertyCardInset}>
              <PropertyCard1x4
                property={item}
                onPress={() => router.push({ pathname: listingPath(item), params: { source: 'profile.properties.listed' } })}
              />
            </View>
          </CardGroupVirtualItem>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  title: {},
  subtitle: { marginTop: theme.spacing.headingDescriptionGap, color: '#71817b' },
  list: { paddingBottom: theme.spacing.space35 },
  listHeader: { paddingBottom: theme.spacing.space8 },
  floatingHeaderContent: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space2 },
  floatingBack: { width: 24, height: 44, justifyContent: 'center' },
  staticBack: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space6 },
  propertyCardInset: { marginHorizontal: theme.spacing.space20 },
  emptyList: { flexGrow: 1 },
  statusCardInset: { paddingHorizontal: theme.spacing.space20, marginTop: theme.spacing.space8 },
  statusMessage: { color: '#87958f', textAlign: 'center' },
});
