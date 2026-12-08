import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from '@neup/components/ui/text';
import { AppPressable } from '@/components/elements/touch-feedback';
import { PageHeader } from '@/components/elements/page-header';
import { runApi } from '@neup/core/infrastructure/api';
import { getAuthAccountToken } from '@neup/core/auth/session';
import { CollectionLoadingCards } from '@/components/elements/collection-loading-card';
import theme from '@base/theme.json';

const API_BASE_URL = 'https://neupgroup.com/estate';
type Collection = { id: string; title: string; access: string; propertyCount: number };

// Show the signed-in account's listing collections.
export default function CollectionsPage() {
  const router = useRouter();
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
  return <View style={s.page}><PageHeader onBack={() => router.back()} /><View style={s.heading}><Text name="title">Your collections</Text><Text name="regular" style={s.subtitle}>Keep properties together for your next move.</Text></View>
    <AppPressable style={s.createCard} onPress={() => router.push('/properties/collections/new')}><View style={s.cardCopy}><Text name="title3" style={s.createText}>Create collection</Text><Text name="caption" style={s.createDescription}>Start a new collection of listings.</Text></View><Text name="title3" style={s.arrow}>›</Text></AppPressable>
    <ScrollView contentContainerStyle={s.content}>{authLoading && <CollectionLoadingCards count={2} />}{!authLoading && !token && <Text name="regular" style={s.message}>Sign in to manage your property collections.</Text>}{loading && token && <CollectionLoadingCards />}{Boolean(error) && <Text name="propertyError" style={s.message}>{error}</Text>}{!loading && !error && token && collections.length === 0 && <View style={s.emptyCard}><Text name="regular" style={s.message}>No collections yet. Create one to get started.</Text></View>}{collections.map((collection) => <AppPressable key={collection.id} style={s.card} onPress={() => router.push(`/properties/collections/${collection.id}`)}><View style={s.cardCopy}><Text name="title3">{collection.title}</Text><Text name="caption" style={s.meta}>{collection.access} · {collection.propertyCount} properties</Text></View><Text name="title3" style={s.arrow}>›</Text></AppPressable>)}</ScrollView>
  </View>;
}

const s = StyleSheet.create({ page: { flex: 1, backgroundColor: '#fff' }, heading: { marginHorizontal: theme.spacing.space20 }, subtitle: { color: '#71817b', marginTop: theme.spacing.headingDescriptionGap }, createCard: { margin: theme.spacing.space20, padding: theme.spacing.space16, alignItems: 'center', flexDirection: 'row', borderRadius: 14, borderWidth: 1, borderColor: '#d7e1dc', backgroundColor: '#f5f8f5' }, createText: { color: '#173d35' }, createDescription: { color: '#71817b', marginTop: theme.spacing.space5 }, content: { paddingHorizontal: theme.spacing.space20, paddingBottom: theme.spacing.space40, gap: theme.spacing.space10 }, card: { padding: theme.spacing.space16, borderWidth: 1, borderColor: '#e3ebe6', borderRadius: 14, marginBottom: theme.spacing.space10, flexDirection: 'row', alignItems: 'center' }, emptyCard: { padding: theme.spacing.space16, borderWidth: 1, borderColor: '#e3ebe6', borderRadius: 14, backgroundColor: '#f8faf8' }, cardCopy: { flex: 1 }, meta: { color: '#71817b', marginTop: theme.spacing.space5 }, arrow: { color: '#557d54', fontSize: 25 }, message: { color: '#71817b', textAlign: 'center', marginTop: theme.spacing.space20 } });
