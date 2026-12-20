import { AppPressable } from '@/components/elements/touch-feedback';
import { Image, StyleSheet, View } from 'react-native';
import { useEffect, useState } from 'react';
import { LocationIcon } from '@/components/elements/location-icon';
import { Text } from '@neup/components/ui/text';
import theme from '@base/theme.json';
import { formatPropertyPrice } from '@base/area-units';
import { getAreaUnitPreference, type AreaUnitPreference } from '@base/area-units';
import { useNumberingSystem } from '@/components/numbering/NumberingSystemProvider';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { useCardGroupItemStyle } from '@/components/elements/card-group';

export type ProfileProperty = Record<string, any> & { id: string };

function imageUri(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return undefined;
  const image = value as { uri?: unknown; url?: unknown; src?: unknown };
  return imageUri(image.uri ?? image.url ?? image.src);
}

function propertyLocation(value: unknown): string {
  if (typeof value === 'string' && value.trim()) return value;
  if (value && typeof value === 'object') {
    const location = value as Record<string, unknown>;
    const formatted = location.formatted ?? location.text ?? location.structured;
    if (typeof formatted === 'string' && formatted.trim()) return formatted;
  }
  return 'Location unavailable';
}

export function ProfilePropertyCard({ property, onPress, grouped = false }: { property: ProfileProperty; onPress: () => void; grouped?: boolean }) {
  const { colors } = useAppTheme();
  const { numberingSystem } = useNumberingSystem();
  const [areaPreference, setAreaPreference] = useState<AreaUnitPreference>('Aana system');
  const photo = imageUri(Array.isArray(property.images) ? property.images[0] : property.image);
  const groupStyle = useCardGroupItemStyle();
  useEffect(() => { void getAreaUnitPreference().then(setAreaPreference); }, []);
  return (
    <AppPressable accessibilityRole="button" activeOpacity={0.82} style={[styles.card, grouped ? groupStyle : undefined, { backgroundColor: colors['background-card'], borderColor: colors.border }, grouped ? styles.groupedCard : undefined]} onPress={onPress}>
      {photo ? <Image source={{ uri: photo }} style={[styles.image, grouped ? styles.groupedImage : undefined]} /> : <View style={[styles.image, grouped ? styles.groupedImage : undefined, { backgroundColor: colors['background--lvl1'] }]} />}
      <View style={[styles.details, { backgroundColor: colors['background-card'] }]}>
        <Text name="title3" color={colors.text} numberOfLines={2} style={styles.title}>{property.title || property.description || 'Property listing'}</Text>
        <View style={styles.locationRow}><LocationIcon /><Text name="caption" color={colors.muted} numberOfLines={1} style={styles.location}>{propertyLocation(property.location)}</Text></View>
        <Text name="caption" color={colors['primary--text']} numberOfLines={1} style={styles.price}>{formatPropertyPrice(property.price, property.area ?? property.details?.house?.area ?? property.details?.apartment?.area ?? property.details?.land?.area, property.areaUnit ?? property.details?.areaUnit ?? property.details?.house?.areaUnit ?? property.details?.apartment?.areaUnit ?? property.details?.land?.areaUnit, areaPreference, numberingSystem)}</Text>
      </View>
    </AppPressable>
  );
}

// Show a property-card-shaped placeholder while saved property details load.
export function ProfilePropertySkeletonCard() {
  const { colors } = useAppTheme();
  return <View style={[styles.skeletonCard, { backgroundColor: colors['background-card'], borderColor: colors.border }]}><View style={[styles.skeletonImage, { backgroundColor: colors['background--lvl2'] }]} /><View style={styles.skeletonDetails}><View style={[styles.skeletonTitle, { backgroundColor: colors['background--lvl2'] }]} /><View style={[styles.skeletonLocation, { backgroundColor: colors['background--lvl1'] }]} /><View style={[styles.skeletonPrice, { backgroundColor: colors['background--lvl2'] }]} /></View></View>;
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'stretch', marginBottom: theme.spacing.space12, borderWidth: 1, borderRadius: 24, overflow: 'hidden' },
  groupedCard: { height: 108, maxHeight: 108, marginBottom: 0, borderWidth: 0, overflow: 'hidden' },
  groupedImage: { height: '100%', maxHeight: 108, borderRadius: 0, borderTopLeftRadius: 0, borderTopRightRadius: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  image: { width: 108, height: 108, borderTopLeftRadius: 24, borderBottomLeftRadius: 24 },
  details: { flex: 1, justifyContent: 'center', padding: theme.spacing.space16, borderTopRightRadius: 24, borderBottomRightRadius: 24 },
  title: {},
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space4, marginTop: theme.spacing.space6 },
  location: { flex: 1 },
  price: { fontWeight: '700', marginTop: theme.spacing.space6 },
  skeletonCard: { flexDirection: 'row', alignItems: 'stretch', marginBottom: theme.spacing.space12, borderWidth: 1, borderRadius: 24, overflow: 'hidden' },
  skeletonImage: { width: 108, height: 108, borderTopLeftRadius: 24, borderBottomLeftRadius: 24 },
  skeletonDetails: { flex: 1, justifyContent: 'center', gap: theme.spacing.space10, padding: theme.spacing.space12, borderTopRightRadius: 24, borderBottomRightRadius: 24 },
  skeletonTitle: { height: 14, width: '82%', borderRadius: 7 },
  skeletonLocation: { height: 10, width: '58%', borderRadius: 6 },
  skeletonPrice: { height: 12, width: '42%', borderRadius: 6 },
});
