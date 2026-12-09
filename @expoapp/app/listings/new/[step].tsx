import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Animated, Image, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { SymbolView } from 'expo-symbols';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '@neup/components/ui/text';
import { HeaderFloating, HeaderStatic } from '@neup/components/ui/header';
import { AppButton as Button } from '@/components/elements/app-button';
import { BaseIcon } from '@/components/elements/base-icon';
import { createListing, createListingLocation, getListingLocationSuggestions, searchListingLocations, uploadListingPhoto, type ListingCreationPayload, type ListingLocationOption, type ListingLocationSuggestions } from '@/data/listings';
import { getListingCreationDraft, saveListingCreationDraft, type ListingCreationDraft } from '@/data/listing-creation-draft';
import theme from '@base/theme.json';

const steps = ['basics', 'photos', 'details', 'spacings', 'road-access', 'location', 'pricing', 'listing-copy'] as const;
type ListingStep = typeof steps[number];
const purposes = ['Sale', 'Rent', 'Lease', 'Exchange'];
const propertyTypes = ['House', 'Bungalow', 'Villa', 'Multiplex', 'Land', 'Apartment', 'Penthouse', 'Commercial Space', 'Shop Space', 'Flat'];
const propertyNatures = ['Residential', 'Semi-Commercial', 'Commercial', 'Industrial', 'Agricultural'];
const roadTypes = ['Blacktop', 'Gravel', 'Dirt'];
const directions = ['North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West'];
const roomOptions = [
  { key: 'bedrooms', label: 'Bedroom', icon: 'bed' as const },
  { key: 'bathrooms', label: 'Bathroom', icon: 'shower' as const },
  { key: 'kitchens', label: 'Kitchen', icon: 'home' as const },
  { key: 'livingRooms', label: 'Living room', icon: 'home' as const },
  { key: 'diningRooms', label: 'Dining room', icon: 'home' as const },
  { key: 'carParkingSpots', label: 'Car parking', icon: 'parking' as const },
  { key: 'bikeParkingSpots', label: 'Bike parking', icon: 'parking' as const },
];

// Render the section assigned to this route and retain all values in the shared creation draft.
export default function ListingCreationStepPage() {
  const { step: routeStep } = useLocalSearchParams<{ step: string }>();
  const router = useRouter();
  const scrollY = useRef(new Animated.Value(0)).current;
  const [headerHeight, setHeaderHeight] = useState(0);
  const step = steps.includes(routeStep as ListingStep) ? routeStep as ListingStep : 'basics';
  const stepIndex = steps.indexOf(step);
  const [draft, setDraft] = useState<ListingCreationDraft>(() => getListingCreationDraft());
  const [locationOptions, setLocationOptions] = useState<ListingLocationOption[]>([]);
  const [parentLocationOptions, setParentLocationOptions] = useState<ListingLocationOption[]>([]);
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationSuggestions, setLocationSuggestions] = useState<ListingLocationSuggestions | null>(null);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [parentLocationLoading, setParentLocationLoading] = useState(false);
  const [creatingLocation, setCreatingLocation] = useState(false);
  const [newLocationTitle, setNewLocationTitle] = useState('');
  const [newLocationType, setNewLocationType] = useState('locality');
  const [parentLocationQuery, setParentLocationQuery] = useState('');
  const [parentLocation, setParentLocation] = useState<ListingLocationOption | null>(null);
  const [savingLocation, setSavingLocation] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Save the current section values immediately so moving between pages keeps prior answers.
  function updateDraft(patch: Partial<ListingCreationDraft>) {
    setDraft(saveListingCreationDraft(patch));
  }

  // Update a text field without replacing other values in the draft.
  function setField(name: string, value: string) {
    updateDraft({ fields: { [name]: value } });
  }

  // Debounce active-location searches while the user types on the location page.
  useEffect(() => {
    if (step !== 'location' || draft.locationQuery.trim().length < 2 || draft.location?.title === draft.locationQuery) {
      setLocationOptions([]);
      return;
    }
    let active = true;
    setLocationLoading(true);
    const timeout = setTimeout(() => {
      void searchListingLocations(draft.locationQuery.trim()).then((locations) => {
        if (active) setLocationOptions(locations);
      }).catch(() => {
        if (active) setLocationOptions([]);
      }).finally(() => {
        if (active) setLocationLoading(false);
      });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [draft.location?.title, draft.locationQuery, step]);

  // Load nearby stored listing locations from the photo GPS coordinates.
  useEffect(() => {
    if (step !== 'location' || !draft.locationGeo) {
      setLocationSuggestions(null);
      setSuggestionsLoading(false);
      return;
    }
    let active = true;
    setSuggestionsLoading(true);
    void getListingLocationSuggestions(draft.locationGeo.latitude, draft.locationGeo.longitude)
      .then((suggestions) => { if (active) setLocationSuggestions(suggestions); })
      .catch(() => { if (active) setLocationSuggestions(null); })
      .finally(() => { if (active) setSuggestionsLoading(false); });
    return () => { active = false; };
  }, [draft.locationGeo, step]);

  // Search existing administrative parents while the user adds a missing community or ward.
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
      }).catch(() => {
        if (active) setParentLocationOptions([]);
      }).finally(() => {
        if (active) setParentLocationLoading(false);
      });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [creatingLocation, parentLocationQuery]);

  // Open the photo library and upload all selected photos before allowing the next page.
  async function choosePhotos() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Photo access needed', 'Allow photo access to select listing photos.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, exif: true, quality: 0.82 });
    if (!result.canceled && result.assets.length) await uploadPhotos(result.assets);
  }

  // Capture one photo with the device camera and append it to the ordered media list.
  async function capturePhoto() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Camera access needed', 'Allow camera access to capture a listing photo.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], exif: true, quality: 0.82 });
    if (!result.canceled && result.assets.length) await uploadPhotos(result.assets);
  }

  // Upload selected photo assets to the shared CDN and store their metadata in selection order.
  async function uploadPhotos(assets: ImagePicker.ImagePickerAsset[]) {
    setUploading(true);
    try {
      const photoCoordinates = findPhotoCoordinates(assets);
      if (photoCoordinates) console.log('Photo GPS coordinates:', photoCoordinates);
      const media = await Promise.all(assets.map(async (asset) => ({
        type: asset.mimeType || 'image/jpeg',
        meta: { fileName: asset.fileName ?? null, width: asset.width, height: asset.height },
        resource: await uploadListingPhoto({ uri: asset.uri, fileName: asset.fileName, mimeType: asset.mimeType }),
        alt: asset.fileName ?? '',
      })));
      updateDraft({ media: [...draft.media, ...media], ...(photoCoordinates && !draft.location && !draft.locationGeo ? { locationGeo: photoCoordinates } : {}) });
    } catch (error) {
      Alert.alert('Photo upload failed', error instanceof Error ? error.message : 'Unable to upload the selected photos.');
    } finally {
      setUploading(false);
    }
  }

  // Extract the first valid embedded GPS coordinate from the selected photos.
  function findPhotoCoordinates(assets: ImagePicker.ImagePickerAsset[]) {
    for (const asset of assets) {
      const coordinates = photoCoordinates(asset.exif as Record<string, unknown> | null | undefined);
      if (coordinates) return coordinates;
    }
    return null;
  }

  // Create the missing location beneath the selected administrative parent and select it.
  async function saveNewLocation() {
    if (!newLocationTitle.trim() || !parentLocation) {
      Alert.alert('Complete the location', 'Enter a name and select its parent administrative location.');
      return;
    }
    setSavingLocation(true);
    try {
      const location = await createListingLocation({ title: newLocationTitle.trim(), type: newLocationType, parentId: parentLocation.id });
      updateDraft({ location, locationQuery: location.title });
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

  // Validate the current page and navigate to the next section route.
  function continueToNextStep() {
    if (step === 'basics' && (!draft.basics.purpose || !draft.basics.type || draft.basics.nature.length === 0)) {
      Alert.alert('Complete the basics', 'Choose a purpose, property type, and at least one nature.');
      return;
    }
    if (step === 'photos' && draft.media.length === 0) {
      Alert.alert('Add a photo', 'Select or capture at least one photo before continuing.');
      return;
    }
    if (step === 'location' && !draft.location) {
      Alert.alert('Select a location', 'Choose a location from the search results.');
      return;
    }
    const nextStep = steps[stepIndex + 1];
    if (nextStep) router.push(`/listings/new/${nextStep}` as never);
  }

  // Build the complete sectioned payload and submit it once from the final page.
  async function submitListing() {
    if (saving || uploading) return;
    if (draft.media.length === 0 || !draft.location) {
      Alert.alert('Complete the listing', 'A location and at least one uploaded photo are required.');
      return;
    }
    if (!draft.fields.title.trim() || draft.fields.title.trim().length < 3 || !draft.fields.description.trim() || draft.fields.description.trim().length < 10) {
      Alert.alert('Complete listing copy', 'Add a title of at least 3 characters and a description of at least 10 characters.');
      return;
    }
    if (!draft.fields.price.trim() || !Number.isFinite(Number(draft.fields.price)) || Number(draft.fields.price) <= 0) {
      Alert.alert('Add an asking price', 'Enter a price greater than zero.');
      return;
    }

    const numeric = (name: string) => draft.fields[name]?.trim() ? Number(draft.fields[name]) : undefined;
    const area = numeric('area');
    const landArea = numeric('landArea');
    const isLandFamily = ['Land', 'House', 'Bungalow', 'Villa', 'Multiplex'].includes(draft.basics.type);
    const landDetails = isLandFamily
      ? { ...(landArea !== undefined ? { area: { sqft: landArea } } : draft.basics.type === 'Land' && area !== undefined ? { area: { sqft: area } } : {}), ...(draft.fields.landFacing ? { facing: draft.fields.landFacing } : {}) }
      : undefined;
    const payload: ListingCreationPayload = {
      basics: draft.basics,
      media: draft.media,
      details: {
        ...(area !== undefined ? { area: { sqft: area } } : {}),
        ...(draft.fields.facing ? { facing: draft.fields.facing } : {}),
        ...(numeric('constructionStartDate') !== undefined ? { buildStart: numeric('constructionStartDate') } : {}),
        ...(draft.fields.constructionEndDate.trim() ? { buildCompleted: draft.fields.constructionEndDate.trim() } : {}),
        ...(landDetails ? { landDetails } : {}),
        ...(draft.basics.type === 'Apartment' || draft.basics.type === 'Penthouse' ? { apartmentDetails: { onFloor: numeric('floors') } } : {}),
        ...(draft.fields.floors.trim() ? { floors: numeric('floors') } : {}),
      },
      spacings: {
        bedrooms: numeric('bedrooms') ?? 0,
        bathrooms: numeric('bathrooms') ?? 0,
        kitchens: numeric('kitchens') ?? 0,
        livingRooms: numeric('livingRooms') ?? 0,
        diningRooms: numeric('diningRooms') ?? 0,
        carParkingSpots: numeric('carParkingSpots') ?? 0,
        bikeParkingSpots: numeric('bikeParkingSpots') ?? 0,
      },
      roadAccess: {
        ...(numeric('roadWidth') !== undefined ? { width: numeric('roadWidth') } : {}),
        widthUnit: 'm',
        type: draft.fields.roadType,
        ...(draft.fields.roadFacing ? { directionFromProperty: draft.fields.roadFacing } : {}),
      },
      location: { id: draft.location.id, ...(draft.locationGeo ? { geo: draft.locationGeo } : {}) },
      pricing: { listed: Number(draft.fields.price), priceCurrency: draft.fields.currency, basis: draft.fields.priceBasis, priceDisplayMode: 'show-price' },
      listingCopy: { title: draft.fields.title.trim(), description: draft.fields.description.trim() },
    };
    setSaving(true);
    try {
      await createListing(payload);
      Alert.alert('Listing submitted', 'Your listing is waiting for review.', [{ text: 'Done', onPress: () => router.replace('/(tabs)/profile') }]);
    } catch (error) {
      Alert.alert('Could not create listing', error instanceof Error ? error.message : 'Please check the details and try again.');
    } finally {
      setSaving(false);
    }
  }

  const canGoBack = stepIndex > 0;
  const isLastStep = step === 'listing-copy';
  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    scrollY.setValue(Math.max(0, event.nativeEvent.contentOffset.y));
  }

  return <SafeAreaView style={styles.page} edges={['top']}><StatusBar style="dark" /><KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <HeaderFloating scrollY={scrollY} headerHeight={headerHeight}>
      <Animated.View style={[styles.fixedHeader, { opacity: scrollY.interpolate({ inputRange: [Math.max(0, headerHeight - 1), Math.max(1, headerHeight)], outputRange: [0, 1], extrapolate: 'clamp' }) }]}>
        <Button variant="outlined" accessibilityLabel="Go back" style={styles.backButton} onPress={() => canGoBack ? router.replace(`/listings/new/${steps[stepIndex - 1]}` as never) : router.back()}>
          <BaseIcon name="arrow-left" size={18} color="#173d35" />
        </Button>
        <View style={styles.fixedHeaderCopy}><Text name="title2">Create a Listing</Text><Text name="regular">{sectionHeader(step)}</Text></View>
      </Animated.View>
    </HeaderFloating>
    <Animated.ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} onScroll={handleScroll} scrollEventThrottle={16}>
      <HeaderStatic onHeightChange={setHeaderHeight} style={styles.intro}>
        <Text name="postHeading">Create a listing</Text>
        <Text name="postSubtitle" style={styles.subtitle}>{stepDescription(step)}</Text>
      </HeaderStatic>
      <View style={styles.progressTrack}><View style={[styles.progressValue, { width: `${((stepIndex + 1) / steps.length) * 100}%` }]} /></View>
      <View style={styles.sectionContent}>{renderStep()}</View>
      <View style={styles.navButtons}>
        {canGoBack && <Button variant="outlined" style={styles.navButton} disabled={saving || uploading} onPress={() => router.replace(`/listings/new/${steps[stepIndex - 1]}` as never)}><Text>Previous</Text></Button>}
        <Button variant="solid" style={[styles.navButton, styles.primaryButton]} disabled={saving || uploading} loading={saving || uploading} onPress={() => isLastStep ? void submitListing() : continueToNextStep()}>
          <Text style={styles.primaryText}>{uploading ? 'Uploading…' : saving ? 'Submitting…' : isLastStep ? 'Submit listing' : 'Continue'}</Text>
        </Button>
      </View>
    </Animated.ScrollView>
  </KeyboardAvoidingView></SafeAreaView>;

  // Render the active section with fields saved to the shared draft.
  function renderStep(): ReactNode {
    if (step === 'basics') return <>
      <Choices label="Purpose" values={purposes} selected={[draft.basics.purpose]} onSelect={(purpose) => updateDraft({ basics: { ...draft.basics, purpose } })} />
      <Choices label="Property type" values={propertyTypes} selected={[draft.basics.type]} onSelect={(type) => updateDraft({ basics: { ...draft.basics, type } })} />
      <Choices label="Nature" values={propertyNatures} selected={draft.basics.nature} onSelect={(nature) => updateDraft({ basics: { ...draft.basics, nature: draft.basics.nature.includes(nature) ? draft.basics.nature.filter((item) => item !== nature) : [...draft.basics.nature, nature] } })} />
    </>;
    if (step === 'photos') return <>
      <View style={styles.photoActions}>
        <Pressable accessibilityRole="button" accessibilityLabel="Choose photos" disabled={uploading} style={({ pressed }) => [styles.photoActionCard, pressed && styles.choicePressed, uploading && styles.photoActionDisabled]} onPress={() => void choosePhotos()}>
          <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} size={26} tintColor="#658b4f" />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Take a photo" disabled={uploading} style={({ pressed }) => [styles.photoActionCard, pressed && styles.choicePressed, uploading && styles.photoActionDisabled]} onPress={() => void capturePhoto()}>
          <SymbolView name={{ ios: 'camera', android: 'photo_camera', web: 'photo_camera' }} size={26} tintColor="#658b4f" />
        </Pressable>
        {Array.from({ length: Math.max(8, draft.media.length + (uploading ? 1 : 0)) }, (_, index) => {
          const photo = draft.media[index];
          return photo ? <View key={`${photo.resource}-${index}`} style={styles.photoCard}>
            <Image source={{ uri: photo.resource }} style={styles.photoImage} />
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove photo ${index + 1}`} style={styles.photoRemoveButton} onPress={() => updateDraft({ media: draft.media.filter((_, photoIndex) => photoIndex !== index) })}>
              <SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={14} tintColor="#173d35" />
            </Pressable>
          </View> : <View key={`photo-placeholder-${index}`} style={[styles.photoCard, styles.photoSkeletonImage]} accessibilityElementsHidden />;
        })}
      </View>
    </>;
    if (step === 'details') return <>
      <Field label="Built-up / property area (sq ft)" value={draft.fields.area} onChangeText={(value) => setField('area', value)} numeric />
      {['House', 'Bungalow', 'Villa', 'Multiplex', 'Apartment', 'Penthouse', 'Flat'].includes(draft.basics.type) && <>
        <Choices label="Building facing" values={directions} selected={[draft.fields.facing]} onSelect={(value) => setField('facing', value)} />
      </>}
      {['House', 'Bungalow', 'Villa', 'Multiplex', 'Land'].includes(draft.basics.type) && <Field label="Land area (sq ft)" value={draft.fields.landArea} onChangeText={(value) => setField('landArea', value)} numeric />}
      {['House', 'Bungalow', 'Villa', 'Multiplex', 'Land'].includes(draft.basics.type) && <Choices label="Land facing" values={directions} selected={[draft.fields.landFacing]} onSelect={(value) => setField('landFacing', value)} />}
      {['House', 'Bungalow', 'Villa', 'Multiplex', 'Apartment', 'Penthouse', 'Flat'].includes(draft.basics.type) && <Field label="Floors / floor number" value={draft.fields.floors} onChangeText={(value) => setField('floors', value)} numeric />}
      {['House', 'Bungalow', 'Villa', 'Multiplex', 'Apartment', 'Penthouse', 'Flat'].includes(draft.basics.type) && <>
        <Field label="Construction started (year)" value={draft.fields.constructionStartDate} onChangeText={(value) => setField('constructionStartDate', value)} numeric />
        <Field label="Construction end date (YYYY-MM-DD)" value={draft.fields.constructionEndDate} onChangeText={(value) => setField('constructionEndDate', value)} />
      </>}
    </>;
    if (step === 'spacings') return <>
      {draft.basics.type !== 'Land' && <>
        <View style={styles.roomCards}>
          {roomOptions.filter((room) => Number(draft.fields[room.key] || 0) > 0).map((room) => <View key={room.key} style={styles.roomCard}>
            <View style={styles.roomCardHeading}><View style={styles.roomCardTitle}><BaseIcon name={room.icon} size={18} color="#557d54" /><Text name="title3">{room.label}</Text></View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${room.label}`} onPress={() => setField(room.key, '0')} style={styles.removeRoomButton}><SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={14} tintColor="#557d54" /></Pressable>
            </View>
            <Text name="caption" style={styles.roomCountLabel}>Number of {room.label.toLowerCase()}s</Text>
            <View style={styles.roomCounter}><Pressable accessibilityRole="button" accessibilityLabel={`Decrease ${room.label} count`} style={styles.counterButton} onPress={() => setField(room.key, String(Math.max(0, Number(draft.fields[room.key] || 0) - 1)))}><Text name="title3" style={styles.counterSymbol}>−</Text></Pressable>
              <Text name="title3" style={styles.roomCount}>{draft.fields[room.key]}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Increase ${room.label} count`} style={styles.counterButton} onPress={() => setField(room.key, String(Number(draft.fields[room.key] || 0) + 1))}><BaseIcon name="add" size={16} color="#173d35" /></Pressable>
            </View>
          </View>)}
        </View>
        <View style={styles.roomTags}>
          {roomOptions.filter((room) => Number(draft.fields[room.key] || 0) <= 0).map((room) => <Pressable key={room.key} accessibilityRole="button" onPress={() => setField(room.key, '1')} style={({ pressed }) => [styles.roomTag, pressed && styles.choicePressed]}>
            <BaseIcon name={room.icon} size={16} color="#557d54" /><Text name="caption" style={styles.roomTagText}>{room.label}</Text>
          </Pressable>)}
        </View>
      </>}
    </>;
    if (step === 'road-access') return <>
      <Field label="Road width (m)" value={draft.fields.roadWidth} onChangeText={(value) => setField('roadWidth', value)} numeric />
      <Choices label="Road type" values={roadTypes} selected={[draft.fields.roadType]} onSelect={(roadType) => setField('roadType', roadType)} />
      <Field label="Road facing" value={draft.fields.roadFacing} onChangeText={(value) => setField('roadFacing', value)} />
    </>;
    if (step === 'location') return <>
      {draft.locationGeo && <Text name="caption" style={styles.helper}>Photo GPS: {draft.locationGeo.latitude.toFixed(6)}, {draft.locationGeo.longitude.toFixed(6)}</Text>}
      <Field label="Location" placeholder="Search and select" value={draft.locationQuery} onChangeText={(locationQuery) => updateDraft({ locationQuery, location: null })} trailingAction={<Button accessibilityRole="button" accessibilityLabel="Search locations" variant="tinted" style={styles.locationSearchButton} onPress={() => { if (draft.locationQuery.trim().length >= 2) void searchListingLocations(draft.locationQuery.trim()).then(setLocationOptions).catch(() => setLocationOptions([])); }}><BaseIcon name="search" size={18} color="#173d35" /></Button>} />
      {draft.locationGeo && <View style={styles.locationSuggestions}>
        <Text name="title3">Nearby locations</Text>
        {suggestionsLoading ? <ActivityIndicator color="#557d54" /> : locationSuggestions ? <>
          <Text name="caption" style={styles.helper}>Searching within {locationSuggestions.radiusMeters} m · {locationSuggestions.locations.length} location{locationSuggestions.locations.length === 1 ? '' : 's'} found</Text>
          <Text name="caption" style={styles.boundaryText}>Bounds: NW {locationSuggestions.boundary.points.northWest.lat.toFixed(5)}, {locationSuggestions.boundary.points.northWest.lng.toFixed(5)} · NE {locationSuggestions.boundary.points.northEast.lat.toFixed(5)}, {locationSuggestions.boundary.points.northEast.lng.toFixed(5)} · SE {locationSuggestions.boundary.points.southEast.lat.toFixed(5)}, {locationSuggestions.boundary.points.southEast.lng.toFixed(5)} · SW {locationSuggestions.boundary.points.southWest.lat.toFixed(5)}, {locationSuggestions.boundary.points.southWest.lng.toFixed(5)}</Text>
          {locationSuggestions.locations.map((location) => <Button key={`near-${location.id}`} variant="outlined" style={styles.locationOption} onPress={() => { updateDraft({ location, locationQuery: location.title }); setLocationOptions([]); }}><Text>{location.title} · {locationTypeLabel(location.type)} · {location.distanceMeters} m · {location.listingCount} listing{location.listingCount === 1 ? '' : 's'}</Text></Button>)}
          {!locationSuggestions.locations.length && <Text name="caption" style={styles.helper}>No active listing locations were found within 10 km.</Text>}
        </> : <Text name="caption" style={styles.helper}>Nearby locations could not be loaded.</Text>}
      </View>}
      {locationLoading && <ActivityIndicator color="#557d54" />}
      {locationOptions.map((location) => <Button key={location.id} variant="outlined" style={styles.locationOption} onPress={() => { updateDraft({ location, locationQuery: location.title }); setLocationOptions([]); }}><Text>{location.title}{location.parent?.title ? `, ${location.parent.title}` : ''} · {locationTypeLabel(location.type, location.parent?.type)}</Text></Button>)}
      {draft.location && <ReadOnlyLocationHierarchy location={draft.location} />}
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
    if (step === 'pricing') return <>
      <Field label="Asking price" value={draft.fields.price} onChangeText={(value) => setField('price', value)} numeric />
      <Choices label="Currency" values={['NPR', 'USD', 'INR']} selected={[draft.fields.currency]} onSelect={(currency) => setField('currency', currency)} />
      <Choices label="Price basis" values={['total', 'perUnit', 'perMonth', 'perYear']} selected={[draft.fields.priceBasis]} onSelect={(priceBasis) => setField('priceBasis', priceBasis)} />
    </>;
    return <>
      <Field label="Listing title" value={draft.fields.title} onChangeText={(value) => setField('title', value)} />
      <Field label="Description" value={draft.fields.description} onChangeText={(value) => setField('description', value)} multiline />
    </>;
  }
}

// Explain the information collected on the selected page.
function stepDescription(step: ListingStep): string {
  const descriptions: Record<ListingStep, string> = {
    basics: 'What is the purpose, type, and nature of this property?',
    photos: 'What photos would you like to share for this property?',
    details: 'What are the area, facing, and building details?',
    spacings: 'How many rooms and parking spaces does it have?',
    'road-access': 'What road access does the property have?',
    location: 'Where is this property located?',
    pricing: 'What price would you like to ask?',
    'listing-copy': 'What title and description should people see?',
  };
  return descriptions[step];
}

// Label the active section in the compact fixed header.
function sectionHeader(step: ListingStep): string {
  const labels: Record<ListingStep, string> = {
    basics: 'Basic Details',
    photos: 'Photos',
    details: 'Property Details',
    spacings: 'Rooms & Parking',
    'road-access': 'Road Access',
    location: 'Location',
    pricing: 'Pricing',
    'listing-copy': 'Listing Description',
  };
  return labels[step];
}

// Show readable names for the location type identifiers used by the location records.
function locationTypeLabel(type: string, parentType?: string): string {
  if (type === 'area') return parentType === 'province' ? 'District' : 'Area';
  const labels: Record<string, string> = {
    locality: 'Locality', ward: 'Ward', municipality: 'Administrative Area', ruralMunicipality: 'Administrative Area',
    subMetropolitanCity: 'Administrative Area', metropolitanCity: 'Administrative Area', province: 'Province', country: 'Country',
  };
  return labels[type] ?? type;
}

// Convert a user-facing location level into the stored location type.
function locationTypeFromLabel(label: string): string {
  const types: Record<string, string> = {
    'Tole / community': 'locality', Ward: 'ward', Municipality: 'municipality', 'Rural municipality': 'ruralMunicipality',
    'Sub-metropolitan city': 'subMetropolitanCity', 'Metropolitan city': 'metropolitanCity', District: 'area',
  };
  return types[label] ?? 'locality';
}

// Require parents to match the location hierarchy before offering them for selection.
function isValidLocationParent(childType: string, parentType: string): boolean {
  if (childType === 'area') return parentType === 'province';
  if (['municipality', 'ruralMunicipality', 'subMetropolitanCity', 'metropolitanCity'].includes(childType)) return parentType === 'area';
  if (childType === 'ward') return ['municipality', 'ruralMunicipality', 'subMetropolitanCity', 'metropolitanCity'].includes(parentType);
  if (childType === 'locality') return ['ward', 'municipality', 'ruralMunicipality', 'subMetropolitanCity', 'metropolitanCity'].includes(parentType);
  return false;
}

// Read GPS coordinates from common EXIF numeric, decimal, or degrees-minutes-seconds values.
function photoCoordinates(exif: Record<string, unknown> | null | undefined): { latitude: number; longitude: number } | null {
  if (!exif) return null;
  const coordinate = (value: unknown, reference: unknown) => {
    const parts = Array.isArray(value) ? value.map(exifNumber) : [exifNumber(value)];
    if (parts.some((part) => part === null)) return null;
    const degrees = parts[0] ?? 0;
    const minutes = parts[1] ?? 0;
    const seconds = parts[2] ?? 0;
    const decimal = degrees + minutes / 60 + seconds / 3600;
    return typeof reference === 'string' && ['S', 'W'].includes(reference.toUpperCase()) ? -decimal : decimal;
  };
  const latitude = coordinate(exif.GPSLatitude ?? exif.latitude, exif.GPSLatitudeRef ?? exif.latitudeRef);
  const longitude = coordinate(exif.GPSLongitude ?? exif.longitude, exif.GPSLongitudeRef ?? exif.longitudeRef);
  return latitude !== null && longitude !== null && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
    ? { latitude, longitude }
    : null;
}

// Convert EXIF rational values and numeric strings into decimal components.
function exifNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  if (value && typeof value === 'object' && 'numerator' in value && 'denominator' in value) {
    const rational = value as { numerator: unknown; denominator: unknown };
    const numerator = Number(rational.numerator);
    const denominator = Number(rational.denominator);
    if (Number.isFinite(numerator) && Number.isFinite(denominator) && denominator !== 0) return numerator / denominator;
  }
  return null;
}

// Render selectable values as chips and preserve the selected section value.
function Choices({ label, values, selected, onSelect }: { label: string; values: string[]; selected: string[]; onSelect: (value: string) => void }) {
  return <View style={styles.field}><Text name="caption" style={styles.label}>{label}</Text><View style={styles.choices}>{values.map((value) => {
    const isSelected = selected.includes(value);
    return <Pressable key={value} accessibilityRole="checkbox" accessibilityState={{ checked: isSelected }} style={({ pressed }) => [styles.choice, isSelected && styles.choiceSelected, pressed && styles.choicePressed]} onPress={() => onSelect(value)}>
      <Text style={[styles.choiceText, isSelected && styles.choiceTextSelected]}>{value}</Text>
    </Pressable>;
  })}</View></View>;
}

// Render a labeled text field for listing details.
function Field({ label, value, onChangeText, numeric = false, multiline = false, placeholder, trailingAction }: { label: string; value: string; onChangeText: (value: string) => void; numeric?: boolean; multiline?: boolean; placeholder?: string; trailingAction?: ReactNode }) {
  return <View style={styles.field}><Text name="caption" style={styles.label}>{label}</Text><View style={trailingAction ? styles.inputWithAction : undefined}><TextInput value={value} onChangeText={onChangeText} keyboardType={numeric ? 'decimal-pad' : 'default'} multiline={multiline} style={[styles.input, multiline && styles.multiline, trailingAction ? styles.inputActionField : undefined]} placeholder={placeholder ?? label} placeholderTextColor="#86958e" />{trailingAction}</View></View>;
}

// Show every available ancestor level for the selected location as non-editable fields.
function ReadOnlyLocationHierarchy({ location }: { location: ListingLocationOption }) {
  const hierarchy: ListingLocationOption[] = [];
  let current: ListingLocationOption | null | undefined = location;
  while (current && hierarchy.length < 10) {
    hierarchy.unshift(current);
    current = current.parent;
  }
  return <View style={styles.locationHierarchy}>
    {hierarchy.map((item, index) => <View key={`${item.id}-${item.type}`} style={styles.readOnlyLocationField}>
      <Text name="caption" style={styles.label}>{locationTypeLabel(item.type, hierarchy[index - 1]?.type)}</Text>
      <Text name="regular" style={styles.readOnlyLocationValue}>{item.title}</Text>
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#fff' },
  content: { paddingHorizontal: theme.spacing.space20, paddingBottom: theme.spacing.space50, gap: theme.spacing.space12 },
  intro: { marginHorizontal: -theme.spacing.space20, marginBottom: theme.spacing.space12, paddingTop: theme.spacing.space20 },
  fixedHeader: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space12 },
  fixedHeaderCopy: { gap: theme.spacing.space1 },
  backButton: { width: 42, height: 42, minWidth: 42, paddingHorizontal: 0, alignItems: 'center', justifyContent: 'center' },
  progress: { color: '#557d54', fontWeight: '800' },
  progressTrack: { height: 5, backgroundColor: '#e1e9e4', borderRadius: 3, overflow: 'hidden' },
  progressValue: { height: 5, borderRadius: 3, backgroundColor: '#87a873' },
  subtitle: { maxWidth: 330 },
  sectionContent: { gap: theme.spacing.space16, minHeight: 180 },
  field: { gap: theme.spacing.space7 },
  label: { color: '#42604b', fontWeight: '700' },
  input: { minHeight: 48, borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 10, paddingHorizontal: theme.spacing.space12, color: '#173d35', backgroundColor: '#fff' },
  inputWithAction: { position: 'relative', justifyContent: 'center' },
  inputActionField: { paddingRight: 54 },
  locationSearchButton: { position: 'absolute', right: theme.spacing.space6, width: 38, height: 38, minHeight: 38, borderRadius: 8, padding: 0, alignItems: 'center', justifyContent: 'center' },
  multiline: { minHeight: 120, paddingTop: theme.spacing.space12, textAlignVertical: 'top' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.space8, paddingVertical: theme.spacing.space2 },
  choice: { minHeight: 38, borderWidth: 1, borderColor: '#c4d2ca', backgroundColor: '#fff', paddingHorizontal: theme.spacing.space14, paddingVertical: theme.spacing.space8, borderRadius: 999, justifyContent: 'center', alignItems: 'center' },
  choiceSelected: { borderColor: '#658b4f', backgroundColor: '#eaf2e3' },
  choicePressed: { opacity: 0.72, transform: [{ scale: 0.97 }] },
  choiceText: { color: '#42604b', fontWeight: '600', fontSize: 14, lineHeight: 20 },
  choiceTextSelected: { color: '#173d35', fontWeight: '800' },
  roomCards: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.space10 },
  roomCard: { width: '48%', minWidth: 145, flexGrow: 1, borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 12, backgroundColor: '#fff', padding: theme.spacing.space12, gap: theme.spacing.space8 },
  roomCardHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  roomCardTitle: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space6, flexShrink: 1 },
  removeRoomButton: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#eef4ed', alignItems: 'center', justifyContent: 'center' },
  roomCountLabel: { color: '#71817b' },
  roomCounter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 10, padding: theme.spacing.space4 },
  counterButton: { width: 34, height: 34, borderRadius: 8, backgroundColor: '#eef4ed', alignItems: 'center', justifyContent: 'center' },
  counterSymbol: { color: '#173d35', lineHeight: 20 },
  roomCount: { color: '#173d35' },
  roomTags: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.space8 },
  roomTag: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space6, borderWidth: 1, borderColor: '#c4d2ca', borderRadius: 999, paddingHorizontal: theme.spacing.space12, paddingVertical: theme.spacing.space8, backgroundColor: '#fff' },
  roomTagText: { color: '#42604b', fontWeight: '600' },
  helper: { color: '#71817b' },
  photoActions: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.space8 },
  photoActionCard: { width: '30%', height: undefined, aspectRatio: 1, flexGrow: 0, flexShrink: 0, borderRadius: 10, borderWidth: 1, borderStyle: 'dotted', borderColor: '#b8c9bd', backgroundColor: '#f7f9f7', alignItems: 'center', justifyContent: 'center', padding: 0 },
  photoActionDisabled: { opacity: 0.5 },
  photoCard: { width: '30%', height: undefined, aspectRatio: 1, flexGrow: 0, flexShrink: 0, borderRadius: 10, overflow: 'hidden', backgroundColor: '#eaf0ec' },
  photoImage: { width: '100%', height: '100%' },
  photoRemoveButton: { position: 'absolute', top: theme.spacing.space6, right: theme.spacing.space6, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' },
  photoSkeletonImage: { borderWidth: 1, borderStyle: 'dotted', borderColor: '#b8c9bd', backgroundColor: '#f7f9f7' },
  locationOption: { alignSelf: 'stretch', justifyContent: 'flex-start' },
  locationSuggestions: { gap: theme.spacing.space8, padding: theme.spacing.space12, borderRadius: 12, backgroundColor: '#f7f9f7' },
  boundaryText: { color: '#71817b', lineHeight: 18 },
  locationHierarchy: { gap: theme.spacing.space8, padding: theme.spacing.space12, borderRadius: 12, backgroundColor: '#f7f9f7' },
  readOnlyLocationField: { gap: theme.spacing.space4 },
  readOnlyLocationValue: { minHeight: 42, borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 10, paddingHorizontal: theme.spacing.space12, paddingVertical: theme.spacing.space10, color: '#53645c', backgroundColor: '#eef2ef' },
  locationCreateForm: { gap: theme.spacing.space12, borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 14, padding: theme.spacing.space14, backgroundColor: '#f8faf8' },
  locationCreateTitle: { color: '#173d35' },
  locationCreateActions: { flexDirection: 'row', gap: theme.spacing.space8 },
  locationCreateButton: { flex: 1, justifyContent: 'center' },
  navButtons: { flexDirection: 'row', justifyContent: 'space-between', gap: theme.spacing.space10 },
  navButton: { minWidth: 120, justifyContent: 'center' },
  primaryButton: { flex: 1, backgroundColor: '#173d35' },
  primaryText: { color: '#d8f36a', fontWeight: '800' },
});
