import { useCallback, useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text } from '@neup/components/ui/text';
import { Button } from '@neup/components/ui/button';
import { AppPressable } from '@/components/element/touch-feedback';
import { PageHeader } from '@/components/element/page-header';
import { runApi } from '@neup/core/infrastructure/api';
import { getAuthAccountToken } from '@neup/core/auth/session';
import { listingPath } from '@/components/element/listing-route';
import theme from '@base/theme.json';

const API_BASE_URL = 'https://neupgroup.com/estate';
type Property = { id: string; slug: string; title?: string | null; media?: unknown; location?: string | null; priceListed?: string | number | null };
type Collection = { id: string; title: string; access: string; properties: Property[] };

// Manage the properties saved in a collection owned by the current account.
export default function CollectionDetailPage() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [token, setToken] = useState<string | null>(null);
  const [collection, setCollection] = useState<Collection | null>(null);
  const [slug, setSlug] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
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
  async function addProperty() {
    const token = await getAuthAccountToken();
    if (!token || !id || !slug.trim()) { setError('Enter a property listing slug.'); return; }
    setSaving(true); setError('');
    const response = await runApi<{ success?: boolean; error?: string }>({ baseUrl: API_BASE_URL, path: `/bridge/api.v1/listings/collections/${encodeURIComponent(id)}`, method: 'POST', headers: { 'x-auth': token }, body: { slug: slug.trim() } });
    setSaving(false);
    if (!response.ok || !response.body?.success) { setError(response.body?.error || 'Unable to add this property.'); return; }
    setSlug(''); await loadCollection();
  }
  async function removeProperty(propertySlug: string) {
    const token = await getAuthAccountToken();
    if (!token || !id) return;
    const response = await runApi<{ success?: boolean; error?: string }>({ baseUrl: API_BASE_URL, path: `/bridge/api.v1/listings/collections/${encodeURIComponent(id)}?slug=${encodeURIComponent(propertySlug)}`, method: 'DELETE', headers: { 'x-auth': token } });
    if (!response.ok || !response.body?.success) { setError(response.body?.error || 'Unable to remove this property.'); return; }
    await loadCollection();
  }
  return <View style={s.page}><PageHeader onBack={() => router.back()} /><View style={s.heading}><Text name="title">{collection?.title || 'Collection'}</Text><Text name="regular" style={s.subtitle}>{collection?.access ? `${collection.access} · ` : ''}{collection?.properties.length ?? 0} properties</Text></View>
    <View style={s.add}><Text name="title3" style={s.sectionTitle}>Add a property</Text><Text name="caption" style={s.hint}>Paste the listing slug--id, for example home-name--uuid.</Text><TextInput value={slug} onChangeText={setSlug} placeholder="property-slug--id" placeholderTextColor="#87958f" autoCapitalize="none" style={s.input} /><Button variant="solid" style={s.addButton} disabled={saving} onPress={() => void addProperty()}><Text name="title3" style={s.addButtonText}>{saving ? 'Adding…' : 'Add property'}</Text></Button></View>
    {Boolean(error) && <Text name="propertyError" style={s.error}>{error}</Text>}<ScrollView contentContainerStyle={s.content}>{loading && <Text name="regular" style={s.message}>Loading properties…</Text>}{!loading && collection?.properties.length === 0 && <Text name="regular" style={s.message}>No properties in this collection yet.</Text>}{collection?.properties.map((property) => <View key={property.id} style={s.card}><AppPressable style={s.property} onPress={() => router.push(listingPath(property))}>{propertyImage(property.media) ? <Image source={{ uri: propertyImage(property.media) }} style={s.image} /> : <View style={[s.image, s.placeholder]} />}<View style={s.propertyInfo}><Text name="title3" numberOfLines={2}>{property.title || 'Property listing'}</Text><Text name="caption" style={s.meta} numberOfLines={1}>{property.location || ''}</Text></View></AppPressable><AppPressable onPress={() => void removeProperty(property.slug)}><Text name="caption" style={s.remove}>Remove</Text></AppPressable></View>)}</ScrollView>
  </View>;
}

// Resolve the first image from the listing media payload.
function propertyImage(media: unknown): string { if (!Array.isArray(media)) return ''; const first = media[0]; if (typeof first === 'string') return first; if (first && typeof first === 'object') { const item = first as Record<string, unknown>; return String(item.uri ?? item.url ?? item.src ?? ''); } return ''; }

const s = StyleSheet.create({ page: { flex: 1, backgroundColor: '#fff' }, heading: { marginHorizontal: theme.spacing.space20 }, subtitle: { color: '#71817b', marginTop: theme.spacing.headingDescriptionGap }, add: { margin: theme.spacing.space20, padding: theme.spacing.space15, borderRadius: 15, backgroundColor: '#f5f8f5' }, sectionTitle: { color: '#173d35' }, hint: { color: '#71817b', marginTop: theme.spacing.space5 }, input: { minHeight: 46, marginTop: theme.spacing.space10, borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 11, paddingHorizontal: theme.spacing.space12, color: '#173d35' }, addButton: { marginTop: theme.spacing.space10, padding: theme.spacing.space12, alignItems: 'center', borderRadius: 11, backgroundColor: '#173d35' }, addButtonText: { color: '#d8f36a' }, error: { marginHorizontal: theme.spacing.space20 }, content: { paddingHorizontal: theme.spacing.space20, paddingBottom: theme.spacing.space40 }, message: { color: '#71817b', textAlign: 'center', marginTop: theme.spacing.space20 }, card: { marginBottom: theme.spacing.space10, padding: theme.spacing.space10, borderWidth: 1, borderColor: '#e3ebe6', borderRadius: 14, flexDirection: 'row', alignItems: 'center' }, property: { flex: 1, flexDirection: 'row', alignItems: 'center' }, image: { width: 72, height: 72, borderRadius: 10 }, placeholder: { backgroundColor: '#e8edeb' }, propertyInfo: { flex: 1, paddingHorizontal: theme.spacing.space10 }, meta: { color: '#71817b', marginTop: theme.spacing.space5 }, remove: { color: '#a34139', padding: theme.spacing.space8 } });
