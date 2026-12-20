import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@neup/components/ui/text';
import { AppButton as Button } from '@/components/elements/app-button';
import { BaseIcon } from '@/components/elements/base-icon';
import { getListingLocationSuggestions, searchListingLocations, type ListingLocationOption, type ListingLocationSuggestions } from '@/data/listings';
import type { ListingCreationDraft } from '@/data/listing-creation-draft';
import { Field, ReadOnlyLocationHierarchy } from './_fields';
import theme from '@base/theme.json';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';

// Manage location search, nearby suggestions, and adding a missing listing location.
export default function ListingLocationSection({ draft, onDraftChange, manualLocation, onManualLocationChange }: { draft: ListingCreationDraft; onDraftChange: (patch: Partial<ListingCreationDraft>) => void; manualLocation: boolean; onManualLocationChange: (enabled: boolean) => void }) {
  const { colors } = useAppTheme();
  const [locationOptions, setLocationOptions] = useState<ListingLocationOption[]>([]);
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationSuggestions, setLocationSuggestions] = useState<ListingLocationSuggestions | null>(null);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [manualValues, setManualValues] = useState({ country: '', district: '', administrativeArea: '', tole: '' });
  const manualQuery = Object.values(manualValues).map((value) => value.trim()).filter(Boolean).join(', ');

  // Search stored locations as the user types a location query.
  useEffect(() => {
    if (manualLocation || draft.locationQuery.trim().length < 2 || draft.location?.title === draft.locationQuery) {
      setLocationOptions([]);
      return;
    }
    let active = true;
    setLocationLoading(true);
    const timeout = setTimeout(() => {
      void searchListingLocations(draft.locationQuery.trim()).then((locations) => { if (active) setLocationOptions(locations.filter((location) => location.type !== 'country')); }).catch(() => {
        if (active) setLocationOptions([]);
      }).finally(() => { if (active) setLocationLoading(false); });
    }, 250);
    return () => { active = false; clearTimeout(timeout); };
  }, [draft.location?.title, draft.locationQuery, manualLocation]);

  // Load nearby locations from GPS coordinates embedded in uploaded photos.
  useEffect(() => {
    if (!draft.locationGeo) {
      setLocationSuggestions(null);
      setSuggestionsLoading(false);
      return;
    }
    let active = true;
    setSuggestionsLoading(true);
    void getListingLocationSuggestions(draft.locationGeo.latitude, draft.locationGeo.longitude).then((suggestions) => {
      if (active) setLocationSuggestions(suggestions);
    }).catch(() => { if (active) setLocationSuggestions(null); }).finally(() => { if (active) setSuggestionsLoading(false); });
    return () => { active = false; };
  }, [draft.locationGeo]);

  // Search matching saved locations as manual hierarchy values are entered.
  useEffect(() => {
    if (!manualLocation || manualQuery.length < 2) {
      if (manualLocation) setLocationOptions([]);
      return;
    }
    let active = true;
    setLocationLoading(true);
    const timeout = setTimeout(() => {
      void searchListingLocations(manualQuery).then((locations) => {
        if (active) setLocationOptions(locations.filter((location) => location.type !== 'country'));
      }).catch(() => {
        if (active) setLocationOptions([]);
      }).finally(() => {
        if (active) setLocationLoading(false);
      });
    }, 300);
    return () => { active = false; clearTimeout(timeout); };
  }, [manualLocation, manualQuery]);

  function selectLocation(location: ListingLocationOption) {
    onDraftChange({ location, locationQuery: location.title });
    setLocationOptions([]);
    onManualLocationChange(false);
  }

  return <>
    {draft.locationGeo && <Text name="caption" style={styles.helper}>Photo GPS: {draft.locationGeo.latitude.toFixed(6)}, {draft.locationGeo.longitude.toFixed(6)}</Text>}
    {!manualLocation ? <View style={styles.locationSearchForm}>
      <Field label="Search and select location" placeholder="Search and select location" value={draft.locationQuery} onChangeText={(locationQuery) => onDraftChange({ locationQuery, location: null })} trailingAction={<Pressable accessibilityRole="button" accessibilityLabel="Search locations again" style={styles.locationSearchButton} disabled={locationLoading || draft.locationQuery.trim().length < 2} onPress={() => { const locationQuery = draft.locationQuery.trim(); onDraftChange({ location: null, locationQuery }); setLocationLoading(true); void searchListingLocations(locationQuery).then((locations) => setLocationOptions(locations.filter((location) => location.type !== 'country'))).catch(() => setLocationOptions([])).finally(() => setLocationLoading(false)); }}><BaseIcon name="search" size={18} color="#557d54" /></Pressable>} />
    </View> : <View style={styles.manualLocationFields}>
      <Field label="Country" value={manualValues.country} onChangeText={(country) => setManualValues((current) => ({ ...current, country }))} />
      <Field label="District" value={manualValues.district} onChangeText={(district) => setManualValues((current) => ({ ...current, district }))} />
      <Field label="Area / Locality" value={manualValues.administrativeArea} onChangeText={(administrativeArea) => setManualValues((current) => ({ ...current, administrativeArea }))} />
      <Field label="Tole" value={manualValues.tole} onChangeText={(tole) => setManualValues((current) => ({ ...current, tole }))} />
    </View>}
    {draft.locationGeo && <View style={styles.locationSuggestions}>
      <Text name="title3">Nearby locations</Text>
      {suggestionsLoading ? <ActivityIndicator color="#557d54" /> : locationSuggestions ? <>
        <Text name="caption" style={styles.helper}>Searching within {locationSuggestions.radiusMeters} m · {locationSuggestions.locations.length} location{locationSuggestions.locations.length === 1 ? '' : 's'} found</Text>
        <Text name="caption" style={styles.boundaryText}>Bounds: NW {locationSuggestions.boundary.points.northWest.lat.toFixed(5)}, {locationSuggestions.boundary.points.northWest.lng.toFixed(5)} · NE {locationSuggestions.boundary.points.northEast.lat.toFixed(5)}, {locationSuggestions.boundary.points.northEast.lng.toFixed(5)} · SE {locationSuggestions.boundary.points.southEast.lat.toFixed(5)}, {locationSuggestions.boundary.points.southEast.lng.toFixed(5)} · SW {locationSuggestions.boundary.points.southWest.lat.toFixed(5)}, {locationSuggestions.boundary.points.southWest.lng.toFixed(5)}</Text>
        {locationSuggestions.locations.map((location) => <Button key={`near-${location.id}`} variant="outlined" style={styles.locationOption} onPress={() => selectLocation(location)}><Text>{location.title} · {locationTypeLabel(location.type)} · {location.distanceMeters} m · {location.listingCount} listing{location.listingCount === 1 ? '' : 's'}</Text></Button>)}
        {!locationSuggestions.locations.length && <Text name="caption" style={styles.helper}>No active listing locations were found within 10 km.</Text>}
      </> : <Text name="caption" style={styles.helper}>Nearby locations could not be loaded.</Text>}
    </View>}
    {locationLoading && <ActivityIndicator color="#557d54" />}
    {locationOptions.length > 0 && <View style={styles.locationResults}>
      <View style={[styles.locationTokens, { borderColor: colors.border, backgroundColor: colors['background-card'] }]}>{locationOptions.map((location, index) => <Pressable key={location.id} accessibilityRole="button" accessibilityLabel={`Select ${locationPathLabel(location)}`} style={({ pressed }) => [styles.locationToken, { backgroundColor: pressed ? colors['accent--subtle'] : colors['background-card'] }, index === 0 && styles.firstLocationToken, index === locationOptions.length - 1 && styles.lastLocationToken, index < locationOptions.length - 1 && [styles.dividedLocationToken, { borderBottomColor: colors.border }]]} onPress={() => selectLocation(location)}><Text name="regular" color={colors.text}>{locationPathLabel(location)}</Text></Pressable>)}</View>
    </View>}
    {!locationLoading && manualLocation && manualQuery.length >= 2 && locationOptions.length === 0 && <Text name="caption" style={styles.noLocationResults}>No matching locations found.</Text>}
    {draft.location && <ReadOnlyLocationHierarchy location={draft.location} labelForType={locationTypeLabel} />}
  </>;
}

// Show user-friendly labels for the stored administrative location types.
function locationTypeLabel(type: string, parentType?: string): string {
  if (type === 'area') return parentType === 'province' ? 'District' : 'Area';
  const labels: Record<string, string> = { locality: 'Locality', ward: 'Ward', municipality: 'Administrative Area', ruralMunicipality: 'Administrative Area', subMetropolitanCity: 'Administrative Area', metropolitanCity: 'Administrative Area', province: 'Province', country: 'Country' };
  return labels[type] ?? type;
}

// Show a searched location followed by each parent, stopping before the country level.
function locationPathLabel(location: ListingLocationOption): string {
  const path: ListingLocationOption[] = [];
  let current: ListingLocationOption | null | undefined = location;
  while (current && path.length < 10 && current.type !== 'country') {
    path.push(current);
    current = current.parent;
  }
  return path.map((item) => item.title).join(' > ');
}

const styles = StyleSheet.create({
  helper: { color: '#71817b' },
  locationSearchForm: { gap: theme.spacing.space5 },
  locationSuggestions: { gap: theme.spacing.space8, padding: theme.spacing.space12, borderRadius: 12, backgroundColor: '#f7f9f7' },
  boundaryText: { color: '#71817b', lineHeight: 18 },
  locationOption: { alignSelf: 'stretch', justifyContent: 'flex-start' },
  locationSearchButton: { position: 'absolute', right: theme.spacing.space6, width: 38, height: 38, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  locationResults: { gap: theme.spacing.space8, marginTop: theme.spacing.space4 },
  locationTokens: { width: '100%', overflow: 'hidden', borderWidth: 1, borderRadius: 14 },
  locationToken: { width: '100%', minHeight: 52, justifyContent: 'center', paddingHorizontal: theme.spacing.space14, paddingVertical: theme.spacing.space10 },
  firstLocationToken: { borderTopLeftRadius: 14, borderTopRightRadius: 14 },
  lastLocationToken: { borderBottomLeftRadius: 14, borderBottomRightRadius: 14 },
  dividedLocationToken: { borderBottomWidth: 1 },
  noLocationResults: { color: '#87958f', marginTop: theme.spacing.space4 },
  manualLocationFields: { gap: theme.spacing.space14 },
});
