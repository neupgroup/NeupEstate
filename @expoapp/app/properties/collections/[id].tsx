import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Image, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text } from '@neup/components/ui/text';
import { AppPressable } from '@/components/elements/touch-feedback';
import { HeaderFloating, HeaderStatic } from '@neup/components/ui/header';
import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { BaseIcon } from '@/components/elements/base-icon';
import { runApi } from '@neup/core/infrastructure/api';
import { getAuthAccountToken } from '@neup/core/auth/session';
import { listingPath } from '@/components/elements/listing-route';
import { CollectionPropertyLoadingCards } from '@/components/elements/collection-loading-card';
import theme from '@base/theme.json';
import { useAppTheme } from '@/components/theme/AppThemeProvider';

const API_BASE_URL = 'https://neupgroup.com/estate';
type Property = { id: string; slug: string; title?: string | null; media?: unknown; location?: string | null; priceListed?: string | number | null };
type Collection = { id: string; title: string; access: string; properties: Property[] };

// Manage the properties saved in a collection owned by the current account.
export default function CollectionDetailPage() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [headerHeight, setHeaderHeight] = useState(0);
  const scrollY = useRef(new Animated.Value(0)).current;
  const { id } = useLocalSearchParams<{ id: string }>();
  const [token, setToken] = useState<string | null>(null);
  const [collection, setCollection] = useState<Collection | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const loadCollection = useCallback(async () => {
    const authToken = token ?? await getAuthAccountToken();
    setToken(authToken);
    if (!authToken || !id) return;
    setLoading(true); setError('');
    const response = await runApi<{ success?: boolean; data?: Collection; error?: string }>({ baseUrl: API_BASE_URL, path: `/bridge/api.v1/listings/collections/${encodeURIComponent(id)}`, headers: { 'x-auth': authToken } });
    if (response.ok && response.body?.success) setCollection(response.body.data ?? null);
    else setError(response.body?.error || 'Unable to load this collection.');
    setLoading(false);
  }, [id, token]);
  useEffect(() => { void loadCollection(); }, [loadCollection]);
  async function removeProperty(propertySlug: string) {
    const token = await getAuthAccountToken();
    if (!token || !id) return;
    const response = await runApi<{ success?: boolean; error?: string }>({ baseUrl: API_BASE_URL, path: `/bridge/api.v1/listings/collections/${encodeURIComponent(id)}?slug=${encodeURIComponent(propertySlug)}`, method: 'DELETE', headers: { 'x-auth': token } });
    if (!response.ok || !response.body?.success) { setError(response.body?.error || 'Unable to remove this property.'); return; }
    await loadCollection();
  }
  return <View style={[s.page, { backgroundColor: colors.background }]}><HeaderFloating scrollY={scrollY} headerHeight={headerHeight}><View style={s.floatingHeaderContent}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={s.floatingBack}><BaseIcon name="arrow-left-bold" size={20} color={colors.text} /></TouchableOpacity><Text name="title2" size={20} lineHeight={27} numberOfLines={1}>{collection?.title || 'Collection'}</Text></View></HeaderFloating><Animated.ScrollView contentContainerStyle={s.pageContent} onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: false })} scrollEventThrottle={16}><HeaderStatic onHeightChange={setHeaderHeight} style={s.staticHeader}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={s.staticBack}><BaseIcon name="arrow-left" size={18} color={colors.text} /><Text name="regular" style={{ color: colors.text }}>Back</Text></TouchableOpacity>
      <Text name="title">{collection?.title || 'Collection'}</Text><Text name="regular" style={s.subtitle}>{collection?.access ? `${collection.access} · ` : ''}{collection?.properties.length ?? 0} properties</Text>
    </HeaderStatic>
    <AppPressable style={s.actionCard} onPress={() => router.push(`/properties/collections/${id}/list`)}><View style={s.cardCopy}><Text name="title3" style={s.actionTitle}>Edit properties in this collection</Text><Text name="caption" style={s.meta}>Choose listings you created to add or remove.</Text></View><Text name="title3" style={s.arrow}>›</Text></AppPressable>
    {Boolean(error) && <Text name="propertyError" style={s.error}>{error}</Text>}<View style={s.content}>{loading && <CollectionPropertyLoadingCards style={s.loadingProperties} />}{!loading && collection?.properties.length === 0 && <View style={s.emptyCard}><Text name="title3" style={s.actionTitle}>No properties in this collection</Text><Text name="caption" style={s.emptyMessage}>This collection doesn’t have any properties yet.</Text></View>}{!loading && collection?.properties.map((property) => <View key={property.id} style={s.card}><AppPressable style={s.property} onPress={() => router.push(listingPath(property))}>{propertyImage(property.media) ? <Image source={{ uri: propertyImage(property.media) }} style={s.image} resizeMode="cover" /> : <View style={[s.image, s.placeholder]} />}<View style={s.propertyInfo}><Text name="title3" numberOfLines={2}>{property.title || 'Property listing'}</Text><Text name="caption" style={s.meta} numberOfLines={1}>{property.location || ''}</Text></View></AppPressable><AppPressable onPress={() => void removeProperty(property.slug)}><Text name="caption" style={s.remove}>Remove</Text></AppPressable></View>)}</View></Animated.ScrollView>
  </View>;
}

// Resolve the first image from the listing media payload.
function propertyImage(media: unknown): string { if (!Array.isArray(media)) return ''; const first = media[0]; if (typeof first === 'string') return first; if (first && typeof first === 'object') { const item = first as Record<string, unknown>; return String(item.uri ?? item.url ?? item.src ?? ''); } return ''; }

const s = StyleSheet.create({ page: { flex: 1, backgroundColor: '#fff' }, heading: {}, subtitle: { color: '#71817b', marginTop: theme.spacing.headingDescriptionGap }, actionCard: { margin: theme.spacing.space20, padding: theme.spacing.space16, borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 14, flexDirection: 'row', alignItems: 'center', backgroundColor: '#f5f8f5' }, cardCopy: { flex: 1 }, actionTitle: { color: '#173d35' }, arrow: { color: '#557d54', fontSize: 25 }, emptyCard: { marginTop: theme.spacing.space20, padding: theme.spacing.space16, borderWidth: 1, borderColor: '#e3ebe6', borderRadius: 14, alignItems: 'flex-start', backgroundColor: '#f8faf8' }, emptyMessage: { color: '#71817b', marginTop: theme.spacing.space5, textAlign: 'left' }, error: { marginHorizontal: theme.spacing.space20 }, content: { paddingBottom: theme.spacing.space40 }, loadingProperties: { marginHorizontal: theme.spacing.space20 }, message: { color: '#71817b', textAlign: 'center', marginTop: theme.spacing.space20 }, card: { marginBottom: theme.spacing.space10, marginHorizontal: theme.spacing.space20, padding: theme.spacing.space10, borderWidth: 1, borderColor: '#e3ebe6', borderRadius: 14, flexDirection: 'row', alignItems: 'center' }, property: { flex: 1, flexDirection: 'row', alignItems: 'center' }, image: { width: 72, height: 72, borderRadius: 10 }, placeholder: { backgroundColor: '#e8edeb' }, propertyInfo: { flex: 1, paddingHorizontal: theme.spacing.space10 }, meta: { color: '#71817b', marginTop: theme.spacing.space5 }, remove: { color: '#a34139', padding: theme.spacing.space8 } , staticHeader: { paddingBottom: theme.spacing.space8 }, staticBack: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space6 }, floatingHeaderContent: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space2 }, floatingBack: { width: 24, height: 44, justifyContent: 'center' }, pageContent: { paddingBottom: theme.spacing.space40 } });
