import { AppPressable as TouchableOpacity } from '@/components/element/touch-feedback';
import { BaseIcon } from '@/components/element/base-icon';
import { Text } from '@neup/components/ui/text';
import theme from '@base/theme.json';
import { formatPropertyArea, formatPropertyPrice, type AreaUnitPreference } from '@base/area-units';
import { useNumberingSystem } from '@/components/numbering/NumberingSystemProvider';
import { Image, StyleSheet, View } from 'react-native';

export type ListingCardProperty = {
  id: string;
  slug?: string;
  listingType: string;
  purpose: string;
  location: string;
  price: unknown;
  priceArea?: unknown;
  priceAreaUnit?: unknown;
  bedrooms: string;
  bathrooms: string;
  kitchens: string;
  area: unknown;
  image: string;
};

type ListingCardProps = {
  property: ListingCardProperty;
  areaUnitPreference: AreaUnitPreference;
  isSaved: boolean;
  isSaving: boolean;
  onOpen: () => void;
  onToggleSaved: () => void;
};

// Capitalize a property's display label without changing its remaining casing.
function capitalizeFirst(value: unknown, fallback: string): string {
  const label = typeof value === 'string' ? value.trim() : '';
  return label ? label.charAt(0).toLocaleUpperCase() + label.slice(1) : fallback;
}

// Format a property area in the unit selected by the user.
function formatArea(value: unknown, preference: AreaUnitPreference): string {
  if (value === null || value === undefined || value === '') return '';
  const areaRecord = value && typeof value === 'object' ? value as Record<string, unknown> : undefined;
  const rawValue = areaRecord?.value ?? areaRecord?.amount ?? value;
  return formatPropertyArea(rawValue, preference, 'm²') ?? '';
}

// Render a listing photo, save action, property summary, and price.
export function ListingCard({
  property,
  areaUnitPreference,
  isSaved,
  isSaving,
  onOpen,
  onToggleSaved,
}: ListingCardProps) {
  const safeProperty = property && typeof property === 'object' ? property : {} as ListingCardProperty;
  const listingType = capitalizeFirst(safeProperty.listingType, 'Property');
  const purpose = capitalizeFirst(safeProperty.purpose, 'Sale');
  const location = capitalizeFirst(safeProperty.location, 'Location unavailable');
  const area = formatArea(safeProperty.area, areaUnitPreference) || 'Area unavailable';
  const { numberingSystem } = useNumberingSystem();
  const price = formatPropertyPrice(safeProperty.price, safeProperty.priceArea, safeProperty.priceAreaUnit, areaUnitPreference, numberingSystem);

  return (
    <View style={styles.card}>
      <View style={styles.imageContainer}>
        <TouchableOpacity
          style={styles.imageTouchable}
          activeOpacity={0.9}
          accessibilityRole="button"
          accessibilityLabel={`View ${listingType.toLocaleLowerCase()} listing`}
          onPress={onOpen}
        >
          {typeof safeProperty.image === 'string' && safeProperty.image ? <Image source={{ uri: safeProperty.image }} style={styles.image} /> : <View style={styles.imagePlaceholder} />}
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={isSaved ? 'Remove from saved listings' : 'Save listing'}
          accessibilityState={{ selected: isSaved, disabled: isSaving }}
          disabled={isSaving}
          onPress={onToggleSaved}
          style={styles.saveButton}
        >
          <BaseIcon name="love" size={16} color={isSaved ? '#c74e55' : '#173d35'} />
        </TouchableOpacity>
      </View>
      <TouchableOpacity style={styles.cardContent} activeOpacity={0.85} onPress={onOpen}>
        <Text name="caption" style={styles.listingTitle}>
          {listingType} for {purpose} from {location}
        </Text>
        <Text name="caption" style={styles.listingSummary}>
          {safeProperty.bedrooms || '0'} beds, {safeProperty.bathrooms || '0'} bath, {safeProperty.kitchens || '0'} kitchen, {area}
        </Text>
        <Text name="title3" style={styles.listingPrice}>{price}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: theme.spacing.space32,
  },
  cardContent: {
    marginTop: theme.spacing.space12,
  },
  listingTitle: {
    color: '#71817b',
    fontWeight: '900',
    letterSpacing: 0.6,
    lineHeight: 20,
  },
  listingPrice: {
    color: '#557d54',
    marginTop: theme.spacing.space8,
    lineHeight: 24,
  },
  listingSummary: {
    color: '#71817b',
    marginTop: theme.spacing.space8,
    lineHeight: 20,
    fontWeight: '600',
  },
  image: {
    width: '100%',
    height: 190,
    borderRadius: 16,
  },
  imageContainer: {
    position: 'relative',
    borderRadius: 16,
    overflow: 'hidden',
  },
  imageTouchable: {
    position: 'relative',
  },
  imagePlaceholder: {
    width: '100%',
    height: 190,
    backgroundColor: '#e8eee9',
  },
  saveButton: {
    position: 'absolute',
    top: theme.spacing.space10,
    right: theme.spacing.space10,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
