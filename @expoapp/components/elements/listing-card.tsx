import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { BaseIcon } from '@/components/elements/base-icon';
import { Text } from '@neup/components/ui/text';
import theme from '@base/theme.json';
import { formatPropertyArea, formatPropertyPrice, propertyAreaInSquareMeters, type AreaUnitPreference } from '@base/area-units';
import { useNumberingSystem } from '@/components/numbering/NumberingSystemProvider';
import { Image, StyleSheet, View } from 'react-native';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { useCardGroupItemStyle } from '@/components/elements/card-group';
import Svg, { Circle, Path } from 'react-native-svg';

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
  areaUnit?: unknown;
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

// Convert a scalar or multi-unit property area into square meters for display conversion.
function areaValueInSquareMeters(value: unknown, suppliedUnit?: unknown): number | null {
  const unitFactors: Record<string, number> = {
    sqm: 1, 'm²': 1, 'square meter': 1, 'square meters': 1,
    sqft: 0.09290304, 'sq ft': 0.09290304, 'ft²': 0.09290304,
    ropani: 508.736, aana: 31.796, ana: 31.796, paisa: 7.949, daam: 1.98725,
    bigha: 6772.63, kattha: 338.63, dhur: 16.93,
  };
  const area = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
  if (area) {
    const nestedValue = area.value ?? area.amount;
    if (nestedValue !== undefined) return areaValueInSquareMeters(nestedValue, area.unit ?? area.areaUnit ?? suppliedUnit);
    const values = Object.entries(area).filter(([key, amount]) => unitFactors[key.toLowerCase()] && Number.isFinite(Number(amount)));
    if (values.length) return values.reduce((total, [unit, amount]) => total + Number(amount) * unitFactors[unit.toLowerCase()], 0);
  }
  if (typeof value === 'string') {
    const compoundParts = [...value.matchAll(/([\d,.]+)\s*(ropani|aana|ana|paisa|daam|bigha|kattha|dhur|sqm|sq\.?\s*ft|sqft|m²|ft²)/gi)];
    if (compoundParts.length > 1) {
      return compoundParts.reduce((total, [, amount, rawUnit]) => {
        const unit = rawUnit.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ');
        const factor = unitFactors[unit] ?? (unit === 'sq ft' ? unitFactors.sqft : undefined);
        return total + Number(amount.replace(/,/g, '')) * (factor ?? 0);
      }, 0);
    }
  }
  return propertyAreaInSquareMeters(value, suppliedUnit);
}

// Convert compound area values into one largest unit for the listing card.
function formatArea(value: unknown, preference: AreaUnitPreference, suppliedUnit?: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  const areaRecord = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
  const squareMeters = areaValueInSquareMeters(value, areaRecord?.unit ?? areaRecord?.areaUnit ?? suppliedUnit);
  if (squareMeters === null) return String(value);
  if (preference === 'Aana system') {
    const totalAana = squareMeters / 31.796;
    const displayValue = totalAana >= 16 ? totalAana / 16 : totalAana;
    const unit = totalAana >= 16 ? 'ropani' : 'aana';
    return `${new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(displayValue)} ${unit}`;
  }
  return formatPropertyArea(squareMeters, preference, 'm²') ?? '';
}

// Draw a compact stove icon for the kitchen count in the property summary.
function KitchenIcon() {
  const { colors } = useAppTheme();
  return <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" accessibilityLabel="Kitchen">
    <Path d="M4 8h16v12H4zM6 4v2m4-2v2m4-2v2m4-2v2" stroke={colors.muted} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    <Circle cx={8} cy={12} r={1.3} fill={colors.muted} />
    <Circle cx={12} cy={12} r={1.3} fill={colors.muted} />
    <Circle cx={16} cy={12} r={1.3} fill={colors.muted} />
  </Svg>;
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
  const { colors } = useAppTheme();
  const safeProperty = property && typeof property === 'object' ? property : {} as ListingCardProperty;
  const listingType = capitalizeFirst(safeProperty.listingType, 'Property');
  const purpose = capitalizeFirst(safeProperty.purpose, 'Sale');
  const location = capitalizeFirst(safeProperty.location, 'Location unavailable');
  const area = formatArea(safeProperty.area, areaUnitPreference, safeProperty.areaUnit);
  const { numberingSystem } = useNumberingSystem();
  const price = formatPropertyPrice(safeProperty.price, safeProperty.priceArea, safeProperty.priceAreaUnit, areaUnitPreference, numberingSystem);
  const groupStyle = useCardGroupItemStyle();

  return (
    <TouchableOpacity
      scaleContentOnPress
      style={[styles.card, groupStyle, { backgroundColor: colors['background-card'] }]}
      accessibilityRole="button"
      accessibilityLabel={`View ${listingType.toLocaleLowerCase()} listing`}
      onPress={onOpen}
    >
      <View style={[styles.imageContainer, { borderTopLeftRadius: groupStyle.borderTopLeftRadius, borderTopRightRadius: groupStyle.borderTopRightRadius }]}>
        {typeof safeProperty.image === 'string' && safeProperty.image ? <Image source={{ uri: safeProperty.image }} style={styles.image} /> : <View style={[styles.imagePlaceholder, { backgroundColor: colors['background--lvl2'] }]} />}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={isSaved ? 'Remove from saved listings' : 'Save listing'}
          accessibilityState={{ selected: isSaved, disabled: isSaving }}
          disabled={isSaving}
          onPress={onToggleSaved}
          style={[styles.saveButton, { backgroundColor: colors['background-card--lvl1'] }]}
        >
          <BaseIcon name="love" size={16} color={isSaved ? '#c74e55' : colors.text} />
        </TouchableOpacity>
      </View>
      <View style={[styles.cardContent, { paddingHorizontal: theme.spacing.space16 }]}>
        <Text name="caption" color={colors.text} style={styles.listingTitle} numberOfLines={1} ellipsizeMode="tail">
          {listingType} for {purpose} from {location}
        </Text>
        <View style={styles.listingSummary} accessibilityLabel={`${safeProperty.bedrooms || '0'} beds, ${safeProperty.kitchens || '0'} kitchens, ${safeProperty.bathrooms || '0'} baths${area ? `, ${area}` : ''}`}>
          <View style={styles.propertyMetric}><BaseIcon name="bed" size={16} color={colors.muted} /><Text name="caption" color={colors.muted} style={styles.metricValue}>{safeProperty.bedrooms || '0'}</Text></View>
          <View style={styles.propertyMetric}><KitchenIcon /><Text name="caption" color={colors.muted} style={styles.metricValue}>{safeProperty.kitchens || '0'}</Text></View>
          <View style={styles.propertyMetric}><BaseIcon name="bath" size={16} color={colors.muted} /><Text name="caption" color={colors.muted} style={styles.metricValue}>{safeProperty.bathrooms || '0'}</Text></View>
          {area ? <View style={styles.propertyMetric}><BaseIcon name="area" size={16} color={colors.muted} /><Text name="caption" color={colors.muted} style={styles.metricValue}>{area}</Text></View> : null}
        </View>
        <Text name="title3" color={colors.accent} style={styles.listingPrice}>{price}</Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingBottom: theme.spacing.space16,
    overflow: 'hidden',
  },
  cardContent: {
    marginTop: theme.spacing.space12,
  },
  listingTitle: {
    fontWeight: '900',
    letterSpacing: 0.6,
    lineHeight: 20,
  },
  listingPrice: {
    marginTop: theme.spacing.space8,
    lineHeight: 24,
  },
  listingSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: theme.spacing.space12,
    rowGap: theme.spacing.space6,
    marginTop: theme.spacing.space8,
  },
  propertyMetric: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.space4,
  },
  metricValue: {
    fontWeight: '600',
    lineHeight: 20,
  },
  image: {
    width: '100%',
    height: 190,
    borderRadius: 0,
  },
  imageContainer: {
    position: 'relative',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  imageTouchable: {
    position: 'relative',
  },
  imagePlaceholder: {
    width: '100%',
    height: 190,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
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
