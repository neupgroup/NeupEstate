import { AppPressable } from '@/components/elements/touch-feedback';
import { Image, StyleSheet, View } from 'react-native';
import { useEffect, useState } from 'react';
import { LocationIcon } from '@/components/elements/location-icon';
import { Text } from '@neup/components/ui/text';
import theme from '@base/theme.json';
import { formatPropertyPrice, getAreaUnitPreference, type AreaUnitPreference } from '@base/area-units';
import { useNumberingSystem } from '@/components/numbering/NumberingSystemProvider';
import { useAppTheme } from '@/components/theme/AppThemeProvider';
import { CardGroupItem } from '@/components/elements/card-group';

export type PropertyCard1x4Listing = Record<string, any> & { id: string };

// Resolve a usable image URL from the listing's supported image shapes.
function imageUri(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return undefined;
  const image = value as { uri?: unknown; url?: unknown; src?: unknown };
  return imageUri(image.uri ?? image.url ?? image.src);
}

// Format a structured or text location for the card.
function propertyLocation(value: unknown): string {
  if (typeof value === 'string' && value.trim()) return value;
  if (value && typeof value === 'object') {
    const location = value as Record<string, unknown>;
    const formatted = location.formatted ?? location.text ?? location.structured;
    if (typeof formatted === 'string' && formatted.trim()) return formatted;
  }
  return 'Location unavailable';
}

// Render the standard property image, title, location, and formatted price card.
export function PropertyCard1x4({ property, onPress }: { property: PropertyCard1x4Listing; onPress: () => void }) {
  const { colors } = useAppTheme();
  const { numberingSystem } = useNumberingSystem();
  const [areaPreference, setAreaPreference] = useState<AreaUnitPreference>('Aana system');
  const photo = imageUri(Array.isArray(property.images) ? property.images[0] : property.image);
  useEffect(() => { void getAreaUnitPreference().then(setAreaPreference); }, []);
  return (
    <CardGroupItem style={styles.cardSurface}>
    <AppPressable accessibilityRole="button" activeOpacity={0.82} style={styles.card} onPress={onPress}>
      {photo ? <Image source={{ uri: photo }} style={styles.image} resizeMode="cover" /> : <View style={[styles.image, styles.placeholder]} />}
      <View style={[styles.details, { backgroundColor: colors['background-card'] }]}>
        <Text name="title3" numberOfLines={2} style={styles.title}>{property.title || property.description || 'Property listing'}</Text>
        <View style={styles.locationRow}><LocationIcon /><Text name="caption" numberOfLines={1} style={styles.location}>{propertyLocation(property.location)}</Text></View>
        <Text name="caption" numberOfLines={1} style={styles.price}>{formatPropertyPrice(property.price, property.area ?? property.details?.house?.area ?? property.details?.apartment?.area ?? property.details?.land?.area, property.areaUnit ?? property.details?.areaUnit ?? property.details?.house?.areaUnit ?? property.details?.apartment?.areaUnit ?? property.details?.land?.areaUnit, areaPreference, numberingSystem)}</Text>
      </View>
    </AppPressable>
    </CardGroupItem>
  );
}

// Show a property-card-shaped placeholder while listing details load.
export function PropertyCard1x4Skeleton() {
  const { colors } = useAppTheme();
  return <View style={[styles.skeletonCard, { backgroundColor: colors['background-card'] }]}><View style={[styles.skeletonImage, { backgroundColor: colors['background--lvl2'] }]} /><View style={[styles.skeletonDetails, { backgroundColor: colors['background-card'] }]}><View style={[styles.skeletonTitle, { backgroundColor: colors['background--lvl2'] }]} /><View style={[styles.skeletonLocation, { backgroundColor: colors['background--lvl1'] }]} /><View style={[styles.skeletonPrice, { backgroundColor: colors['background--lvl2'] }]} /></View></View>;
}

const styles = StyleSheet.create({
  cardSurface: { padding: 0 },
  card: { flexDirection: 'row', alignItems: 'stretch' },
  image: { width: 108, height: 108, backgroundColor: '#e7e7e7' },
  placeholder: { backgroundColor: '#e8edeb' },
  details: { flex: 1, justifyContent: 'center', padding: theme.spacing.space16 },
  title: { color: '#27413a' },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space4, marginTop: theme.spacing.space6 },
  location: { color: '#71817b', flex: 1 },
  price: { color: '#173d35', fontWeight: '700', marginTop: theme.spacing.space6 },
  skeletonCard: { flexDirection: 'row', alignItems: 'stretch', marginBottom: 0, borderRadius: 24, overflow: 'hidden' },
  skeletonImage: { width: 108, height: 108, borderTopLeftRadius: 24, borderBottomLeftRadius: 24, backgroundColor: '#e8edeb' },
  skeletonDetails: { flex: 1, justifyContent: 'center', gap: theme.spacing.space10, padding: theme.spacing.space16, borderTopRightRadius: 24, borderBottomRightRadius: 24 },
  skeletonTitle: { height: 14, width: '82%', borderRadius: 7, backgroundColor: '#e8edeb' },
  skeletonLocation: { height: 10, width: '58%', borderRadius: 6, backgroundColor: '#f0f3f1' },
  skeletonPrice: { height: 12, width: '42%', borderRadius: 6, backgroundColor: '#e8edeb' },
});
