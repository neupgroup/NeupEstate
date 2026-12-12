import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { useCallback, useEffect, useState } from 'react';
import { Image, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { getListing, listSavedListings, normalizeListing } from '@/data/listings';
import { getStoredProperty } from '@neup/core/database/estate';
import { Text } from '@neup/components/ui/text';
import { PageHeader } from '@/components/elements/page-header';
import { LocationIcon } from '@/components/elements/location-icon';
import { BaseIcon } from '@/components/elements/base-icon';
import theme from '@base/theme.json';
import { useAppTheme } from '@/components/theme/AppThemeProvider';
import { listingPath } from '@/components/elements/listing-route';
import { ProfilePropertySkeletonCard } from '@/components/elements/profile-property-card';
import { formatPropertyPrice } from '@base/area-units';
import { useNumberingSystem } from '@/components/numbering/NumberingSystemProvider';
const headingDescriptionGap = theme.spacing.headingDescriptionGap;

type SavedProperty = Record<string, any> & { id: string };

export default function Saved() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const { numberingSystem } = useNumberingSystem();
  const [properties, setProperties] = useState<SavedProperty[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadSaved = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    setError(null);
    try {
      const savedResponse = await listSavedListings({ limit: 100, offset: 0 });
      const savedRows = Array.isArray(savedResponse.body?.data) ? savedResponse.body.data : [];
      if (!savedResponse.ok || savedResponse.body?.success === false) throw new Error(savedResponse.body?.error || 'Unable to load saved homes.');
      const loaded = await Promise.all(savedRows.map(async (record: any) => {
        const slug = String(record.slug ?? '');
        if (!slug) return null;
        try {
          const response = await getListing(slug);
          const property = response.body?.listing ?? response.body?.property;
          if (response.ok && response.body?.success && property?.slug) return normalizeListing(property) as SavedProperty;
        } catch (loadError) { }
        const storedId = slug.split('--').pop() ?? slug;
        const stored = getStoredProperty(storedId);
        return stored ? { ...stored, id: String(stored.id), slug } as SavedProperty : null;
      }));
      setProperties(loaded.filter((property): property is SavedProperty => Boolean(property)));
    } catch (loadError) { setError('Unable to load saved homes.'); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);
  useEffect(() => { void loadSaved(); }, [loadSaved]);
  return <View style={[s.page, { backgroundColor: colors.background }]}><PageHeader onBack={() => router.back()} /><Text name="title" style={s.title}>Saved properties</Text><Text name="regular" style={s.subtitle}>Your shortlist, all in one place</Text><ScrollView contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadSaved(true)} />}>{loading && Array.from({ length: 3 }, (_, index) => <ProfilePropertySkeletonCard key={index} />)}{!loading && error && <Text name="regular" style={s.empty}>{error}</Text>}{!loading && !error && properties.length === 0 && <Text name="regular" style={s.empty}>You have no saved homes yet.</Text>}{!loading && !error && properties.map((property) => <TouchableOpacity key={property.id} style={s.card} onPress={() => router.push(listingPath(property))}>{propertyImage(property) ? <Image source={{ uri: propertyImage(property) }} style={s.image} /> : <View style={[s.image, s.placeholder]} />}<View style={s.info}><Text name="title2" color="#27413a" style={s.itemTitle}>{property.title || property.description || 'Property listing'}</Text><View style={s.locationRow}><LocationIcon /><Text name="caption" style={s.location}>{formatLocation(property.location)}</Text></View><Text name="title2" style={s.value}>{formatPropertyPrice(property.price, property.area ?? property.details?.house?.area ?? property.details?.apartment?.area ?? property.details?.land?.area, property.areaUnit ?? property.details?.areaUnit ?? property.details?.house?.areaUnit ?? property.details?.apartment?.areaUnit ?? property.details?.land?.areaUnit, 'Aana system', numberingSystem)}</Text></View><BaseIcon name="arrow-left" rotation={180} size={15} color="#9aa6a2" style={s.chevron} /></TouchableOpacity>)}</ScrollView></View>;
}
function propertyImage(property: Record<string, any>) { const image = Array.isArray(property.images) ? property.images[0] : property.image; return typeof image === 'string' ? image : image?.uri || image?.url || image?.src || ''; }
function formatLocation(location: unknown) { if (typeof location === 'string' && location.trim()) return location; if (location && typeof location === 'object') { const value = location as any; return value.formatted || value.text || value.structured || 'Location unavailable'; } return 'Location unavailable'; }
const s = StyleSheet.create({ page: { flex: 1 }, title: { color: '#173d35', marginHorizontal: theme.spacing.space20 }, subtitle: { color: '#71817b', marginHorizontal: theme.spacing.space20, marginTop: headingDescriptionGap }, content: { padding: theme.spacing.space20, paddingTop: theme.spacing.space20, paddingBottom: theme.spacing.space35 }, card: { backgroundColor: '#fff', borderRadius: 24, marginBottom: theme.spacing.space12, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', padding: theme.spacing.space12 }, image: { width: 110, height: 110, borderRadius: 16 }, placeholder: { backgroundColor: '#dfe7e3' }, info: { flex: 1, padding: theme.spacing.space12 }, itemTitle: { color: '#27413a' }, locationRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space4, marginTop: theme.spacing.space7 }, location: { color: '#87958f', flex: 1 }, value: { color: '#173d35', marginTop: theme.spacing.space9 }, chevron: { marginRight: theme.spacing.space3 }, empty: { color: '#87958f', textAlign: 'center', marginTop: theme.spacing.space60 } });
