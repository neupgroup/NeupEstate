import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from '@neup/components/ui/text';
import { AppPressable } from '@/components/elements/touch-feedback';
import { HeaderFloating, HeaderStatic } from '@neup/components/ui/header';
import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { BaseIcon } from '@/components/elements/base-icon';
import { runApi } from '@neup/core/infrastructure/api';
import { getAuthAccountToken } from '@neup/core/auth/session';
import { CollectionLoadingCard } from '@/components/elements/collection-loading-card';
import theme from '@base/theme.json';
import { useAppTheme } from '@/components/theme/AppThemeProvider';
import { CardGroup, CardGroupItem } from '@/components/elements/card-group';

const API_BASE_URL = 'https://neupgroup.com/estate';
type Collection = { id: string; title: string; access: string; propertyCount: number };

// Present collection empty and error states on the same themed card surface.
function CollectionStatusCard({ message, error = false }: { message: string; error?: boolean }) {
  return <CardGroupItem style={s.statusCard}><Text name={error ? 'propertyError' : 'regular'} style={[s.message, error && s.errorMessage]}>{message}</Text></CardGroupItem>;
}

// Show the signed-in account's listing collections.
export default function CollectionsPage() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const [headerHeight, setHeaderHeight] = useState(0);
  const scrollY = useRef(new Animated.Value(0)).current;
  const [token, setToken] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const loadCollections = useCallback(async () => {
    const authToken = token ?? await getAuthAccountToken();
    setToken(authToken);
    if (!authToken) { setLoading(false); return; }
    setLoading(true); setError('');
    const response = await runApi<{ success?: boolean; data?: { collections?: Collection[] } | Collection[]; error?: string }>({ baseUrl: API_BASE_URL, path: '/bridge/api.v1/listings/collections', headers: { 'x-auth': authToken } });
    if (response.ok && response.body?.success) setCollections(Array.isArray(response.body.data) ? response.body.data : response.body.data?.collections ?? []);
    else setError(response.body?.error || 'Unable to load collections.');
    setLoading(false);
  }, [token]);
  useEffect(() => { void getAuthAccountToken().then((authToken) => { setToken(authToken); setAuthLoading(false); }); }, []);
  useEffect(() => { if (!authLoading) void loadCollections(); }, [authLoading, loadCollections]);
  return <View style={[s.page, { backgroundColor: colors.background}]}><HeaderFloating scrollY={scrollY} headerHeight={headerHeight}><View style={s.floatingHeaderContent}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={s.floatingBack}><BaseIcon name="arrow-left-bold" size={20} color={colors.text} /></TouchableOpacity><Text name="title2" size={20} lineHeight={27} numberOfLines={1}>Your collections</Text></View></HeaderFloating><Animated.ScrollView contentContainerStyle={s.pageContent} onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: false })} scrollEventThrottle={16}>
    <HeaderStatic onHeightChange={setHeaderHeight} style={s.staticHeader}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={s.staticBack}><BaseIcon name="arrow-left" size={18} color={colors.text} /><Text name="regular" style={{ color: colors.text }}>Back</Text></TouchableOpacity>
      <Text name="title">Your collections</Text><Text name="regular" style={s.subtitle}>Keep properties together for your next move.</Text>
    </HeaderStatic>
    <View style={s.content}>
      <CardGroup style={s.collectionGroup}>
        <CardGroupItem style={s.card}>
          <AppPressable style={s.cardPressable} onPress={() => router.push('/properties/collections/new')}>
            <View style={s.cardCopy}>
              <Text name="title3" style={s.createText}>Create collection</Text>
              <Text name="caption" style={s.createDescription}>Start a new collection of listings.</Text>
            </View>
            <Text name="title3" style={s.arrow}>›</Text>
          </AppPressable>
        </CardGroupItem>
        {(authLoading || (loading && token)) && Array.from({ length: 3 }, (_, index) => (
          <CardGroupItem key={`collection-loading-${index}`} style={s.skeletonCard}><CollectionLoadingCard /></CardGroupItem>
        ))}
        {!loading && collections.map((collection) => (
          <CardGroupItem key={collection.id} style={s.card}>
            <AppPressable style={s.cardPressable} onPress={() => router.push(`/properties/collections/${collection.id}`)}>
              <View style={s.cardCopy}>
                <Text name="title3">{collection.title}</Text>
                <Text name="caption" style={s.meta}>{collection.access} · {collection.propertyCount} properties</Text>
              </View>
              <Text name="title3" style={s.arrow}>›</Text>
            </AppPressable>
          </CardGroupItem>
        ))}
        {!authLoading && !token && <CollectionStatusCard message="Sign in to manage your property collections." />}
        {Boolean(error) && <CollectionStatusCard message={error} error />}
        {!loading && !error && token && collections.length === 0 && <CollectionStatusCard message="No collections yet. Create one to get started." />}
      </CardGroup>
    </View>
    </Animated.ScrollView>
  </View>;
}

const s = StyleSheet.create({ page: { flex: 1 }, pageContent: { paddingTop: 0, paddingBottom: theme.spacing.space40 }, heading: { marginHorizontal: theme.spacing.space20 }, subtitle: { color: '#71817b', marginTop: theme.spacing.headingDescriptionGap }, createText: { color: '#173d35' }, createDescription: { color: '#71817b', marginTop: theme.spacing.space5 }, content: { paddingHorizontal: theme.spacing.space20 }, collectionGroup: { rowGap: theme.spacing.space8 }, card: { padding: 0 }, skeletonCard: { padding: theme.spacing.space16 }, statusCard: { padding: theme.spacing.space20 }, cardPressable: { padding: theme.spacing.space16, flexDirection: 'row', alignItems: 'center' }, cardCopy: { flex: 1 }, meta: { color: '#71817b', marginTop: theme.spacing.space5 }, arrow: { color: '#557d54', fontSize: 25 }, message: { color: '#71817b', textAlign: 'center' }, errorMessage: { color: '#a23b35' }, staticHeader: { paddingBottom: theme.spacing.space8 }, staticBack: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space6 }, floatingHeaderContent: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space2 }, floatingBack: { width: 24, height: 44, justifyContent: 'center' } });
