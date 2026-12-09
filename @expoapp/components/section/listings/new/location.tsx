import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { Text } from '@neup/components/ui/text';
import { AppButton as Button } from '@/components/elements/app-button';
import { BaseIcon } from '@/components/elements/base-icon';
import { createListingLocation, getListingLocationSuggestions, searchListingLocations, type ListingLocationOption, type ListingLocationSuggestions } from '@/data/listings';
import type { ListingCreationDraft } from '@/data/listing-creation-draft';
import { Choices, Field, ReadOnlyLocationHierarchy } from './_fields';
import theme from '@base/theme.json';

// Manage location search, nearby suggestions, and adding a missing listing location.
export default function ListingLocationSection({ draft, onDraftChange }: { draft: ListingCreationDraft; onDraftChange: (patch: Partial<ListingCreationDraft>) => void }) {
  const [locationOptions, setLocationOptions] = useState<ListingLocationOption[]>([]);
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationSuggestions, setLocationSuggestions] = useState<ListingLocationSuggestions | null>(null);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [creatingLocation, setCreatingLocation] = useState(false);
  const [newLocationTitle, setNewLocationTitle] = useState('');
  const [newLocationType, setNewLocationType] = useState('locality');
  const [parentLocationQuery, setParentLocationQuery] = useState('');
  const [parentLocationOptions, setParentLocationOptions] = useState<ListingLocationOption[]>([]);
  const [parentLocationLoading, setParentLocationLoading] = useState(false);
  const [parentLocation, setParentLocation] = useState<ListingLocationOption | null>(null);
  const [savingLocation, setSavingLocation] = useState(false);

  // Search stored locations as the user types a location query.
  useEffect(() => {
    if (draft.locationQuery.trim().length < 2 || draft.location?.title === draft.locationQuery) {
      setLocationOptions([]);
      return;
    }
    let active = true;
    setLocationLoading(true);
    const timeout = setTimeout(() => {
      void searchListingLocations(draft.locationQuery.trim()).then((locations) => { if (active) setLocationOptions(locations); }).catch(() => {
        if (active) setLocationOptions([]);
      }).finally(() => { if (active) setLocationLoading(false); });
    }, 250);
    return () => { active = false; clearTimeout(timeout); };
  }, [draft.location?.title, draft.locationQuery]);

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

  // Search parent administrative locations while a missing location is being added.
  useEffect(() => {
    if (!creatingLocation || parentLocationQuery.trim().length < 2) {
      setParentLocationOptions([]);
      return;
    }
    let active = true;
    setParentLocationLoading(true);
    const timeout = setTimeout(() => {
      void searchListingLocations(parentLocationQuery.trim()).then((locations) => {
        if (active) setParentLocationOptions(locations.filter((location) => location.type !== 'locality' && location.type !== 'ward'));
      }).catch(() => { if (active) setParentLocationOptions([]); }).finally(() => { if (active) setParentLocationLoading(false); });
    }, 250);
    return () => { active = false; clearTimeout(timeout); };
  }, [creatingLocation, parentLocationQuery]);

  // Add a location under the selected parent and select it in the listing draft.
  async function saveNewLocation() {
    if (!newLocationTitle.trim() || !parentLocation) {
      Alert.alert('Complete the location', 'Enter a name and select its parent administrative location.');
      return;
    }
    setSavingLocation(true);
    try {
      const location = await createListingLocation({ title: newLocationTitle.trim(), type: newLocationType, parentId: parentLocation.id });
      onDraftChange({ location, locationQuery: location.title });
      setCreatingLocation(false);
      setNewLocationTitle('');
      setParentLocationQuery('');
      setParentLocation(null);
      setParentLocationOptions([]);
    } catch (error) {
      Alert.alert('Could not add location', error instanceof Error ? error.message : 'Please check the location details and try again.');
    } finally {
      setSavingLocation(false);
    }
  }

  function selectLocation(location: ListingLocationOption) {
    onDraftChange({ location, locationQuery: location.title });
    setLocationOptions([]);
  }

  return <>
    {draft.locationGeo && <Text name="caption" style={styles.helper}>Photo GPS: {draft.locationGeo.latitude.toFixed(6)}, {draft.locationGeo.longitude.toFixed(6)}</Text>}
    <Field label="Location" placeholder="Search and select" value={draft.locationQuery} onChangeText={(locationQuery) => onDraftChange({ locationQuery, location: null })} trailingAction={<Button accessibilityRole="button" accessibilityLabel="Search locations" variant="tinted" style={styles.locationSearchButton} onPress={() => { if (draft.locationQuery.trim().length >= 2) void searchListingLocations(draft.locationQuery.trim()).then(setLocationOptions).catch(() => setLocationOptions([])); }}><BaseIcon name="search" size={18} color="#173d35" /></Button>} />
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
    {locationOptions.map((location) => <Button key={location.id} variant="outlined" style={styles.locationOption} onPress={() => selectLocation(location)}><Text>{location.title}{location.parent?.title ? `, ${location.parent.title}` : ''} · {locationTypeLabel(location.type, location.parent?.type)}</Text></Button>)}
    {draft.location && <ReadOnlyLocationHierarchy location={draft.location} labelForType={locationTypeLabel} />}
    {!creatingLocation ? <Button variant="outlined" style={styles.locationOption} onPress={() => setCreatingLocation(true)}><Text>Add a missing tole, ward, or administrative location</Text></Button> : <View style={styles.locationCreateForm}>
      <Text name="title3" style={styles.locationCreateTitle}>Add a location</Text>
      <Field label="Location name" value={newLocationTitle} onChangeText={setNewLocationTitle} />
      <Choices label="Location level" values={['Tole / community', 'Ward', 'Municipality', 'Rural municipality', 'Sub-metropolitan city', 'Metropolitan city', 'District']} selected={[locationTypeLabel(newLocationType)]} onSelect={(value) => { setNewLocationType(locationTypeFromLabel(value)); setParentLocation(null); }} />
      <Field label="Search parent administrative location" value={parentLocationQuery} onChangeText={(value) => { setParentLocationQuery(value); setParentLocation(null); }} />
      {parentLocationLoading && <ActivityIndicator color="#557d54" />}
      {parentLocationOptions.filter((location) => isValidLocationParent(newLocationType, location.type)).map((location) => <Button key={location.id} variant="outlined" style={styles.locationOption} onPress={() => { setParentLocation(location); setParentLocationQuery(''); setParentLocationOptions([]); }}><Text>{location.title}{location.parent?.title ? `, ${location.parent.title}` : ''} · {locationTypeLabel(location.type, location.parent?.type)}</Text></Button>)}
      {parentLocation && <Text name="caption" style={styles.helper}>Parent: {parentLocation.title}</Text>}
      <View style={styles.locationCreateActions}>
        <Button variant="outlined" style={styles.locationCreateButton} disabled={savingLocation} onPress={() => setCreatingLocation(false)}><Text>Cancel</Text></Button>
        <Button variant="solid" style={[styles.locationCreateButton, styles.primaryButton]} disabled={savingLocation} loading={savingLocation} onPress={() => void saveNewLocation()}><Text style={styles.primaryText}>{savingLocation ? 'Adding…' : 'Add and select'}</Text></Button>
      </View>
    </View>}
  </>;
}

// Show user-friendly labels for the stored administrative location types.
function locationTypeLabel(type: string, parentType?: string): string {
  if (type === 'area') return parentType === 'province' ? 'District' : 'Area';
  const labels: Record<string, string> = { locality: 'Locality', ward: 'Ward', municipality: 'Administrative Area', ruralMunicipality: 'Administrative Area', subMetropolitanCity: 'Administrative Area', metropolitanCity: 'Administrative Area', province: 'Province', country: 'Country' };
  return labels[type] ?? type;
}

// Convert the selected user-facing location level to its stored type.
function locationTypeFromLabel(label: string): string {
  const types: Record<string, string> = { 'Tole / community': 'locality', Ward: 'ward', Municipality: 'municipality', 'Rural municipality': 'ruralMunicipality', 'Sub-metropolitan city': 'subMetropolitanCity', 'Metropolitan city': 'metropolitanCity', District: 'area' };
  return types[label] ?? 'locality';
}

// Validate each proposed parent against the location's required hierarchy.
function isValidLocationParent(childType: string, parentType: string): boolean {
  if (childType === 'area') return parentType === 'province';
  if (['municipality', 'ruralMunicipality', 'subMetropolitanCity', 'metropolitanCity'].includes(childType)) return parentType === 'area';
  if (childType === 'ward') return ['municipality', 'ruralMunicipality', 'subMetropolitanCity', 'metropolitanCity'].includes(parentType);
  if (childType === 'locality') return ['ward', 'municipality', 'ruralMunicipality', 'subMetropolitanCity', 'metropolitanCity'].includes(parentType);
  return false;
}

const styles = StyleSheet.create({
  helper: { color: '#71817b' },
  locationSearchButton: { position: 'absolute', right: theme.spacing.space6, width: 38, height: 38, minHeight: 38, borderRadius: 8, padding: 0, alignItems: 'center', justifyContent: 'center' },
  locationSuggestions: { gap: theme.spacing.space8, padding: theme.spacing.space12, borderRadius: 12, backgroundColor: '#f7f9f7' },
  boundaryText: { color: '#71817b', lineHeight: 18 },
  locationOption: { alignSelf: 'stretch', justifyContent: 'flex-start' },
  locationCreateForm: { gap: theme.spacing.space12, borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 14, padding: theme.spacing.space14, backgroundColor: '#f8faf8' },
  locationCreateTitle: { color: '#173d35' },
  locationCreateActions: { flexDirection: 'row', gap: theme.spacing.space8 },
  locationCreateButton: { flex: 1, justifyContent: 'center' },
  primaryButton: { backgroundColor: '#173d35' },
  primaryText: { color: '#d8f36a', fontWeight: '800' },
});
