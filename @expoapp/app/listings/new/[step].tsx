import { useEffect, useRef, useState } from 'react';
import { Alert, Animated, KeyboardAvoidingView, LayoutAnimation, Platform, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { Text } from '@neup/components/ui/text';
import { HeaderFloating, HeaderStatic } from '@neup/components/ui/header';
import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { AppButton as Button } from '@/components/elements/app-button';
import { BaseIcon } from '@/components/elements/base-icon';
import ListingBasicsSection from '@/components/section/listings/new/basics';
import ListingConstructionDetailsSection from '@/components/section/listings/new/construction-details';
import ListingDetailsSection from '@/components/section/listings/new/details';
import ListingDetailsSpacingsSection from '@/components/section/listings/new/details_spacings';
import ListingLocationSection from '@/components/section/listings/new/location';
import ListingMediaUploadSection from '@/components/section/listings/new/media-upload';
import ListingPricingSection from '@/components/section/listings/new/pricing';
import ListingRoadAccessSection from '@/components/section/listings/new/road-access';
import ListingTitleDescriptionSection from '@/components/section/listings/new/title-description';
import { createListing, createListingDraft, getStagedListingSlug, saveListingDraftSection, uploadListingPhoto, type ListingCreationPayload } from '@/data/listings';
import { getListingCreationDraft, saveListingCreationDraft, type ListingCreationDraft } from '@/data/listing-creation-draft';
import theme from '@base/theme.json';

const steps = ['basics', 'photos', 'details', 'construction-details', 'spacings', 'road-access', 'location', 'pricing', 'listing-copy'] as const;
type ListingStep = typeof steps[number];

// Render the listing creation route and pass each step's state into its section component.
export default function ListingCreationStepPage() {
  const { step: routeStep } = useLocalSearchParams<{ step: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const scrollY = useRef(new Animated.Value(0)).current;
  const [headerHeight, setHeaderHeight] = useState(0);
  const [draft, setDraft] = useState<ListingCreationDraft>(() => getListingCreationDraft());
  const [uploading, setUploading] = useState(false);
  const [pendingPhotoCount, setPendingPhotoCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [isPhotoDragging, setIsPhotoDragging] = useState(false);
  const [manualLocation, setManualLocation] = useState(false);
  const step = steps.includes(routeStep as ListingStep) ? routeStep as ListingStep : 'basics';
  const stepIndex = steps.indexOf(step);
  const canGoBack = stepIndex > 0;
  const isLastStep = step === 'listing-copy';

  // Prevent scroll and edge-back navigation while a photo is being dragged.
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !isPhotoDragging });
  }, [isPhotoDragging, navigation]);

  // Restore the server draft identity if the app was suspended during listing creation.
  useEffect(() => {
    void getStagedListingSlug().then((slug) => { if (slug) updateDraft({ slug }); });
  }, []);

  // Persist an update while preserving values from every other listing section.
  function updateDraft(patch: Partial<ListingCreationDraft>) {
    setDraft(saveListingCreationDraft(patch));
  }

  // Update one string field in the listing draft.
  function setField(name: string, value: string) {
    updateDraft({ fields: { [name]: value } });
  }

  // Move an uploaded photo to another position while retaining the other photo order.
  function movePhoto(fromIndex: number, toIndex: number) {
    const media = [...draft.media];
    const [photo] = media.splice(fromIndex, 1);
    if (!photo) return;
    media.splice(toIndex, 0, photo);
    LayoutAnimation.configureNext(LayoutAnimation.Presets.spring);
    updateDraft({ media });
  }

  // Save the editable caption on the selected photo in the listing draft.
  function updatePhotoAlt(index: number, alt: string) {
    updateDraft({ media: draft.media.map((photo, photoIndex) => photoIndex === index ? { ...photo, alt } : photo) });
  }

  // Request access to the photo library and upload selected images.
  async function choosePhotos() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Photo access needed', 'Allow photo access to select listing photos.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, exif: true, quality: 0.82 });
    if (!result.canceled && result.assets.length) await uploadPhotos(result.assets);
  }

  // Request camera access and upload a newly captured image.
  async function capturePhoto() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Camera access needed', 'Allow camera access to capture a listing photo.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], exif: true, quality: 0.82 });
    if (!result.canceled && result.assets.length) await uploadPhotos(result.assets);
  }

  // Upload photos and append their metadata in the order they were selected.
  async function uploadPhotos(assets: ImagePicker.ImagePickerAsset[]) {
    setUploading(true);
    setPendingPhotoCount((count) => count + assets.length);
    try {
      const coordinates = findPhotoCoordinates(assets);
      const media = await Promise.all(assets.map(async (asset) => ({
        type: asset.mimeType || 'image/jpeg',
        meta: { fileName: asset.fileName ?? null, width: asset.width, height: asset.height },
        resource: await uploadListingPhoto({ uri: asset.uri, fileName: asset.fileName, mimeType: asset.mimeType }),
        alt: '',
      })));
      updateDraft({ media: [...draft.media, ...media], ...(coordinates && !draft.location && !draft.locationGeo ? { locationGeo: coordinates } : {}) });
    } catch (error) {
      Alert.alert('Photo upload failed', error instanceof Error ? error.message : 'Unable to upload the selected photos.');
    } finally {
      setUploading(false);
      setPendingPhotoCount(0);
    }
  }

  // Extract the first valid GPS coordinate embedded in the selected photos.
  function findPhotoCoordinates(assets: ImagePicker.ImagePickerAsset[]) {
    for (const asset of assets) {
      const coordinates = photoCoordinates(asset.exif as Record<string, unknown> | null | undefined);
      if (coordinates) return coordinates;
    }
    return null;
  }

  // Save the current section before moving forward in the listing form.
  async function continueToNextStep() {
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
    setSaving(true);
    try {
      if (step === 'basics') {
        const created = await createListingDraft({ purpose: draft.basics.purpose, type: draft.basics.nature[0], category: draft.basics.type });
        updateDraft({ slug: created.slug });
      } else {
        if (!draft.slug) throw new Error('Start the listing again from the basics step.');
        await saveListingDraftSection(draft.slug, apiSectionFor(step), sectionPayload(step));
      }
    } catch (error) {
      Alert.alert('Could not save this step', error instanceof Error ? error.message : 'Please try again.');
      setSaving(false);
      return;
    }
    setSaving(false);
    const nextStep = steps[stepIndex + 1];
    if (nextStep) router.push(`/listings/new/${nextStep}` as never);
  }

  // Save the final listing section, submit the completed listing, and show the result.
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
    const isLandFamily = ['Land', 'House'].includes(draft.basics.type);
    const landDetails = isLandFamily
      ? { ...(landArea !== undefined ? { area: { sqft: landArea } } : draft.basics.type === 'Land' && area !== undefined ? { area: { sqft: area } } : {}), facing: draft.fields.landFacing && draft.fields.landFacing !== 'None' ? draft.fields.landFacing : null }
      : undefined;
    const payload: ListingCreationPayload = {
      basics: draft.basics,
      media: draft.media,
      propertySpecifics: {
        ...(area !== undefined ? { area: { sqft: area } } : {}),
        ...(draft.fields.facing ? { facing: draft.fields.facing } : {}),
        ...(numeric('constructionStartDate') !== undefined ? { buildStart: numeric('constructionStartDate') } : {}),
        ...(draft.fields.constructionEndDate.trim() ? { buildCompleted: draft.fields.constructionEndDate.trim() } : {}),
        ...(landDetails ? { landDetails } : {}),
        ...(draft.basics.type === 'Apartment' ? { apartmentDetails: { onFloor: numeric('floors') } } : {}),
        ...(draft.fields.subtype ? { subType: draft.fields.subtype } : {}),
        ...(draft.fields.floors.trim() ? { floors: numeric('floors') } : {}),
      },
      spacings: {
        bedrooms: numeric('bedrooms') ?? 0, bathrooms: numeric('bathrooms') ?? 0, kitchens: numeric('kitchens') ?? 0,
        livingRooms: numeric('livingRooms') ?? 0, diningRooms: numeric('diningRooms') ?? 0,
        carParkingSpots: numeric('carParkingSpots') ?? 0, bikeParkingSpots: numeric('bikeParkingSpots') ?? 0,
      },
      roadAccess: {
        ...(numeric('roadWidth') !== undefined ? { width: numeric('roadWidth') } : {}), widthUnit: 'm', type: draft.fields.roadType,
        ...(draft.fields.roadFacing ? { directionFromProperty: draft.fields.roadFacing } : {}),
      },
      location: { id: draft.location.id, ...(draft.locationGeo ? { geo: draft.locationGeo } : {}) },
      pricing: { listed: Number(draft.fields.price), negotiable: draft.fields.isNegotiable === 'true' && draft.fields.negotiablePrice.trim() ? Number(draft.fields.negotiablePrice) : null, priceCurrency: draft.fields.currency, basis: draft.fields.priceBasis, priceDisplayMode: 'show-price' },
      listingCopy: { title: draft.fields.title.trim(), description: draft.fields.description.trim() },
    };
    setSaving(true);
    try {
      if (!draft.slug) throw new Error('Start the listing again from the basics step.');
      await saveListingDraftSection(draft.slug, 'titile_description', { title: payload.listingCopy.title, description: payload.listingCopy.description });
      await createListing(payload, draft.slug);
      Alert.alert('Listing submitted', 'Your listing is waiting for review.', [{ text: 'Done', onPress: () => router.replace('/(tabs)/profile') }]);
    } catch (error) {
      Alert.alert('Could not create listing', error instanceof Error ? error.message : 'Please check the details and try again.');
    } finally {
      setSaving(false);
    }
  }

  // Return to the preceding step or to the Post tab from the first step.
  function goBack() {
    if (canGoBack) {
      router.replace(`/listings/new/${steps[stepIndex - 1]}` as never);
      return;
    }
    router.replace('/(tabs)/post' as never);
  }

  // Keep the compact header animation synchronized with scroll position.
  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    scrollY.setValue(Math.max(0, event.nativeEvent.contentOffset.y));
  }

  return <View style={styles.page}><StatusBar style="dark" /><KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <HeaderFloating scrollY={scrollY} headerHeight={headerHeight}>
      <Animated.View style={[styles.fixedHeader, { opacity: scrollY.interpolate({ inputRange: [Math.max(0, headerHeight - 1), Math.max(1, headerHeight)], outputRange: [0, 1], extrapolate: 'clamp' }) }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Previous step" onPress={goBack} style={styles.floatingBack}><BaseIcon name="arrow-left" size={18} color="#173d35" /></TouchableOpacity>
        <Text name="title2">{fixedHeaderTitle(step)}</Text>
      </Animated.View>
    </HeaderFloating>
    <Animated.ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} onScroll={handleScroll} scrollEventThrottle={16} scrollEnabled={!isPhotoDragging}>
      <HeaderStatic onHeightChange={setHeaderHeight} style={styles.intro}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Previous step" onPress={goBack} style={styles.staticBack}><BaseIcon name="arrow-left" size={18} color="#173d35" /><Text name="regular" style={styles.backLabel}>Previous</Text></TouchableOpacity>
        <Text name="postHeading">Create a listing</Text>
        <Text name="postSubtitle" style={styles.subtitle}>{stepDescription(step)}</Text>
      </HeaderStatic>
      <View style={styles.sectionContent}>{renderStepContent()}</View>
      <View style={styles.navButtons}>
        <Button variant="solid" style={[styles.navButton, styles.primaryButton]} disabled={saving || uploading} loading={saving} onPress={() => isLastStep ? void submitListing() : void continueToNextStep()}><Text style={styles.primaryText}>{saving ? 'Saving…' : isLastStep ? 'Submit listing' : 'Continue'}</Text></Button>
      </View>
      {step === 'location' && <Button variant="outlined" style={styles.locationSearchAction} onPress={() => setManualLocation((isManual) => !isManual)}><Text>{manualLocation ? 'Search for Location' : 'Add manually'}</Text></Button>}
    </Animated.ScrollView>
  </KeyboardAvoidingView></View>;

  // Map each creation screen to its section endpoint name.
  function apiSectionFor(currentStep: ListingStep): string {
    const sections: Record<ListingStep, string> = {
      basics: 'basics', photos: 'media', details: 'propertySpecifics', 'construction-details': 'details_construction',
      spacings: 'details_spacings', 'road-access': 'road_access', location: 'location', pricing: 'pricing', 'listing-copy': 'titile_description',
    };
    return sections[currentStep];
  }

  // Build the section-specific data contract from the current form values.
  function sectionPayload(currentStep: ListingStep): Record<string, unknown> {
    const numeric = (name: string) => draft.fields[name]?.trim() ? Number(draft.fields[name]) : undefined;
    if (currentStep === 'photos') return { media: draft.media };
    if (currentStep === 'details') return { subType: draft.fields.subtype || undefined, area: numeric('area'), facing: draft.fields.facing || undefined, floors: numeric('floors') };
    if (currentStep === 'construction-details') return {
      buildStart: numeric('constructionStartDate'), buildCompleted: draft.fields.constructionEndDate.trim() || undefined,
      landDetails: ['Land', 'House'].includes(draft.basics.type)
        ? { ...(numeric('landArea') !== undefined ? { area: { sqft: numeric('landArea') } } : {}), facing: draft.fields.landFacing && draft.fields.landFacing !== 'None' ? draft.fields.landFacing : null }
        : undefined,
    };
    if (currentStep === 'spacings') return { spacings: {
      bedrooms: numeric('bedrooms') ?? 0, bathrooms: numeric('bathrooms') ?? 0, kitchens: numeric('kitchens') ?? 0,
      livingRooms: numeric('livingRooms') ?? 0, diningRooms: numeric('diningRooms') ?? 0,
      carParkingSpots: numeric('carParkingSpots') ?? 0, bikeParkingSpots: numeric('bikeParkingSpots') ?? 0,
    } };
    if (currentStep === 'road-access') return { width: numeric('roadWidth'), widthUnit: 'm', type: draft.fields.roadType, directionFromProperty: draft.fields.roadFacing || undefined };
    if (currentStep === 'location') return { id: draft.location?.id, geo: draft.locationGeo ?? undefined };
    if (currentStep === 'pricing') return {
      listed: numeric('price'), negotiable: draft.fields.isNegotiable === 'true' ? numeric('negotiablePrice') ?? null : null,
      priceCurrency: draft.fields.currency, basis: draft.fields.priceBasis, priceDisplayMode: 'show-price',
    };
    return { title: draft.fields.title.trim(), description: draft.fields.description.trim() };
  }

  // Select the dedicated UI component for the active listing step.
  function renderStepContent() {
    if (step === 'basics') return <ListingBasicsSection basics={draft.basics} onChange={(basics) => { if (basics.type !== draft.basics.type) setField('subtype', ''); updateDraft({ basics }); }} />;
    if (step === 'photos') return <ListingMediaUploadSection media={draft.media} uploading={uploading} pendingPhotoCount={pendingPhotoCount} onCapture={() => void capturePhoto()} onChoose={() => void choosePhotos()} onMove={movePhoto} onUpdateAlt={updatePhotoAlt} onDragStateChange={setIsPhotoDragging} />;
    if (step === 'details') return <ListingDetailsSection draft={draft} setField={setField} />;
    if (step === 'construction-details') return <ListingConstructionDetailsSection draft={draft} setField={setField} />;
    if (step === 'spacings') return <ListingDetailsSpacingsSection draft={draft} setField={setField} />;
    if (step === 'road-access') return <ListingRoadAccessSection fields={draft.fields} setField={setField} />;
    if (step === 'location') return <ListingLocationSection draft={draft} onDraftChange={updateDraft} manualLocation={manualLocation} onManualLocationChange={setManualLocation} />;
    if (step === 'pricing') return <ListingPricingSection fields={draft.fields} setField={setField} />;
    return <ListingTitleDescriptionSection draft={draft} setField={setField} />;
  }
}

// Explain the information collected on each listing step.
function stepDescription(step: ListingStep): string {
  const descriptions: Record<ListingStep, string> = {
    basics: 'What is the purpose, type, and nature of this property?', photos: 'What photos would you like to share for this property?',
    details: 'What are the area, facing, and building details?', 'construction-details': 'When did construction start and when was it completed?', spacings: 'How many rooms and parking spaces does it have?',
    'road-access': 'What road access does the property have?', location: 'Where is this property located?',
    pricing: 'What price would you like to ask?', 'listing-copy': 'What title and description should people see?',
  };
  return descriptions[step];
}

// Label the active section as a short action in the compact fixed header.
function fixedHeaderTitle(step: ListingStep): string {
  const labels: Record<ListingStep, string> = {
    basics: 'Add Basics', photos: 'Add Photos', details: 'Add Details', 'construction-details': 'Construction Details', spacings: 'Add Rooms & Parking',
    'road-access': 'Add Road Access', location: 'Add Location', pricing: 'Add Pricing', 'listing-copy': 'Add Listing Copy',
  };
  return labels[step];
}

// Find the first valid GPS coordinate embedded in a photo's EXIF metadata.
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
  return latitude !== null && longitude !== null && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null;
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

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#fff' },
  content: { paddingHorizontal: theme.spacing.space20, paddingBottom: theme.spacing.space50, gap: theme.spacing.space12 },
  intro: { marginHorizontal: -theme.spacing.space20, marginBottom: theme.spacing.space12 },
  fixedHeader: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space12 },
  floatingBack: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space6 },
  staticBack: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space8, marginBottom: theme.spacing.space12 },
  backLabel: { color: '#42604b' },
  subtitle: { maxWidth: 330 },
  sectionContent: { gap: theme.spacing.space16, minHeight: 180 },
  navButtons: { flexDirection: 'row', justifyContent: 'space-between', gap: theme.spacing.space10, marginTop: theme.spacing.space4 },
  navButton: { minWidth: 120, justifyContent: 'center' },
  locationSearchAction: { alignSelf: 'stretch', justifyContent: 'center' },
  primaryButton: { flex: 1, backgroundColor: '#173d35' },
  primaryText: { color: '#d8f36a', fontWeight: '800' },
});
