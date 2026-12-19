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
import { CollectionPropertyLoadingCards } from '@/components/elements/collection-loading-card';
import theme from '@base/theme.json';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';

const API_BASE_URL = 'https://neupgroup.com/estate';
type Property = { id: string; slug: string; title?: string | null; media?: unknown; location?: string | null; priceListed?: string | number | null };
type Collection = { id: string; properties: Property[] };
type ApiData = { collections?: unknown[]; listings?: Property[] };

// Let the account select its created listings for this collection without entering listing slugs.
export default function CollectionListingSelectionPage() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [headerHeight, setHeaderHeight] = useState(0);
  const scrollY = useRef(new Animated.Value(0)).current;
  const { id } = useLocalSearchParams<{ id: string }>();
  const [token, setToken] = useState<string | null>(null);
  const [properties, setProperties] = useState<Property[]>([]);
  const [collection, setCollection] = useState<Collection | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const loadPage = useCallback(async () => {
    const authToken = token ?? await getAuthAccountToken();
    setToken(authToken);
    if (!authToken || !id) { setLoading(false); return; }
    setLoading(true); setError('');
    const [listResponse, collectionResponse] = await Promise.all([
      runApi<{ success?: boolean; data?: ApiData; error?: string }>({ baseUrl: API_BASE_URL, path: '/bridge/api.v1/listings/collections?include=createdListings', headers: { 'x-auth': authToken } }),
      runApi<{ success?: boolean; data?: Collection; error?: string }>({ baseUrl: API_BASE_URL, path: `/bridge/api.v1/listings/collections/${encodeURIComponent(id)}`, headers: { 'x-auth': authToken } }),
    ]);
    if (listResponse.ok && listResponse.body?.success) setProperties(listResponse.body.data?.listings ?? []);
    else setError(listResponse.body?.error || 'Unable to load your listings.');
    if (collectionResponse.ok && collectionResponse.body?.success) setCollection(collectionResponse.body.data ?? null);
    else setError(collectionResponse.body?.error || 'Unable to load this collection.');
    setLoading(false);
  }, [id, token]);

  useEffect(() => { void loadPage(); }, [loadPage]);

  async function toggleProperty(property: Property) {
    if (!token || !id) return;
    setError('');
    const isSelected = selectedSlugs.has(property.slug);
    const response = isSelected
      ? await runApi<{ success?: boolean; error?: string }>({ baseUrl: API_BASE_URL, path: `/bridge/api.v1/listings/collections/${encodeURIComponent(id)}?slug=${encodeURIComponent(property.slug)}`, method: 'DELETE', headers: { 'x-auth': token } })
      : await runApi<{ success?: boolean; error?: string }>({ baseUrl: API_BASE_URL, path: `/bridge/api.v1/listings/collections/${encodeURIComponent(id)}`, method: 'POST', headers: { 'x-auth': token }, body: { slug: property.slug } });
    if (!response.ok || !response.body?.success) { setError(response.body?.error || 'Unable to update this collection.'); return; }
    await loadPage();
  }

  const selectedSlugs = new Set(collection?.properties.map((property) => property.slug) ?? []);
  return <View style={[s.page, { backgroundColor: colors.background }]}><HeaderFloating scrollY={scrollY} headerHeight={headerHeight}><View style={s.floatingHeaderContent}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={s.floatingBack}><BaseIcon name="arrow-left-bold" size={20} color={colors.text} /></TouchableOpacity><Text name="title2" size={20} lineHeight={27} numberOfLines={1}>Edit properties in this collection</Text></View></HeaderFloating><Animated.ScrollView contentContainerStyle={s.pageContent} onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: false })} scrollEventThrottle={16}><HeaderStatic onHeightChange={setHeaderHeight} style={s.staticHeader}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={s.staticBack}><BaseIcon name="arrow-left" size={18} color={colors.text} /><Text name="regular" style={{ color: colors.text }}>Back</Text></TouchableOpacity>
      <Text name="title">Edit properties in this collection</Text><Text name="regular" style={s.subtitle}>Select listings you created to add or remove them.</Text>
    </HeaderStatic>
    <AppPressable style={[s.editMetaCard, { backgroundColor: colors['background-card'], borderColor: colors.border }]} onPress={() => router.push(`/properties/collections/${id}/edit`)}><View style={s.editMetaCopy}><Text name="title3" color={colors.text} style={s.editMetaTitle}>Edit collection details</Text><Text name="caption" color={colors.muted} style={s.editMetaDescription}>Update the collection title and visibility.</Text></View><Text name="title3" color={colors.accent} style={s.editMetaArrow}>›</Text></AppPressable>
    {Boolean(error) && <Text name="propertyError" style={s.message}>{error}</Text>}
    <View style={s.content}>{loading && <CollectionPropertyLoadingCards action="select" imageSize={68} />}{!loading && properties.length === 0 && <View style={[s.emptyCard, { backgroundColor: colors["background-card"], borderColor: colors.border }]}><Text name="title3" color={colors.text} style={s.emptyTitle}>No active listings found</Text><Text name="caption" color={colors.muted} style={s.emptyMessage}>Listings you created will appear here when available.</Text></View>}{!loading && properties.map((property) => { const isSelected = selectedSlugs.has(property.slug); return <AppPressable key={property.id} style={[s.card, { backgroundColor: isSelected ? colors["accent--subtle"] : colors["background-card"], borderColor: isSelected ? colors.accent : colors.border }]} onPress={() => void toggleProperty(property)}>{propertyImage(property.media) ? <Image source={{ uri: propertyImage(property.media) }} style={s.image} resizeMode="cover" /> : <View style={[s.image, { backgroundColor: colors["background--lvl1"] }]} />}<View style={s.propertyInfo}><Text name="title3" color={colors.text} numberOfLines={2}>{property.title || 'Property listing'}</Text><Text name="caption" color={colors.muted} style={s.meta} numberOfLines={1}>{property.location || 'Location not provided'}</Text></View><View style={[s.check, { borderColor: isSelected ? colors.accent : colors.border, backgroundColor: isSelected ? colors.accent : "transparent" }]}><Text name="caption" color={isSelected ? colors["accent--foreground"] : colors.accent} style={isSelected ? s.checkedText : s.uncheckedText}>{isSelected ? '✓' : '+'}</Text></View></AppPressable>; })}</View></Animated.ScrollView>
  </View>;
}

// Resolve the first image from the listing media payload.
function propertyImage(media: unknown): string { if (!Array.isArray(media)) return ''; const first = media[0]; if (typeof first === 'string') return first; if (first && typeof first === 'object') { const item = first as Record<string, unknown>; return String(item.uri ?? item.url ?? item.src ?? ''); } return ''; }

const s = StyleSheet.create({ page: { flex: 1, backgroundColor: '#fff' }, heading: {}, subtitle: { color: '#71817b', marginTop: theme.spacing.headingDescriptionGap }, editMetaCard: { marginTop: theme.spacing.space15, marginHorizontal: theme.spacing.space20, padding: theme.spacing.space15, borderWidth: 1, borderColor: '#e3ebe6', borderRadius: 14, flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff' }, editMetaCopy: { flex: 1 }, editMetaTitle: {}, editMetaDescription: { marginTop: theme.spacing.space5 }, editMetaArrow: { fontSize: 25 }, content: { paddingBottom: theme.spacing.space40, paddingHorizontal: theme.spacing.space20, gap: theme.spacing.space10 }, emptyCard: { padding: theme.spacing.space16, borderWidth: 1, borderColor: '#e3ebe6', borderRadius: 14, alignItems: 'flex-start', backgroundColor: '#f8faf8' }, emptyTitle: {}, emptyMessage: { marginTop: theme.spacing.space5 }, message: { color: '#71817b', textAlign: 'center', marginTop: theme.spacing.space20, marginHorizontal: theme.spacing.space20 }, card: { marginBottom: theme.spacing.space10, padding: theme.spacing.space10, borderWidth: 1, borderColor: '#e3ebe6', borderRadius: 14, flexDirection: 'row', alignItems: 'center' }, selectedCard: { borderColor: '#557d54', backgroundColor: '#f5f8f5' }, image: { width: 68, height: 68, borderRadius: 10 }, placeholder: { backgroundColor: '#e8edeb' }, propertyInfo: { flex: 1, paddingHorizontal: theme.spacing.space10 }, meta: { marginTop: theme.spacing.space5 }, check: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: '#b8c7bf', alignItems: 'center', justifyContent: 'center' }, checked: { backgroundColor: '#173d35', borderColor: '#173d35' }, checkedText: {}, uncheckedText: {} , staticHeader: { paddingBottom: theme.spacing.space8 }, staticBack: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space6 }, floatingHeaderContent: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space2 }, floatingBack: { width: 24, height: 44, justifyContent: 'center' }, pageContent: { paddingBottom: theme.spacing.space40 } });
