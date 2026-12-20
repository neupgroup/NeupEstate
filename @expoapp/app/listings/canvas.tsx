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
import { Field } from '@/components/section/listings/new/_fields';
import { createListing, createListingDraft, getListing, getStagedListingSlug, saveListingDraftSection, submitListingSectionEdit, uploadListingPhoto, type ListingCreationPayload } from '@/data/listings';
import { getListingCreationDraft, hydrateListingCreationDraft, resetListingCreationDraft, saveListingCreationDraft, type ListingCreationDraft } from '@/data/listing-creation-draft';
import { logger } from '@neup/logica/logger';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import theme from '@base/theme.json';

const allSteps = ['basics', 'photos', 'details', 'construction-details', 'road-access', 'location', 'spacings', 'pricing', 'representative', 'listing-copy'] as const;
type ListingStep = typeof allSteps[number];

// Send canvas operation failures through the shared Logica logger without masking the original error.
function logCanvasFailure(error: unknown, context: Record<string, unknown>) {
  try {
    void logger.error({ error, application: 'expoapp', area: 'listing-canvas', ...context })
      .catch((loggingError) => console.error('[Listings] Failed to send error log.', loggingError));
  } catch (loggingError) {
    console.error('[Listings] Failed to initialize error logging.', loggingError);
  }
}

// Render the listing creation route and pass each step's state into its section component.
export default function ListingCreationStepPage() {
  const { colors, isDark } = useAppTheme();
  const { step: routeStep, slug: routeSlug, stage, mode } = useLocalSearchParams<{ step?: string; slug?: string | string[]; stage?: string; mode?: string }>();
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
  const slug = Array.isArray(routeSlug) ? routeSlug[0] : routeSlug;
  const isEditing = Boolean(slug);
  const canvasMode = mode === 'edit' || Boolean(slug) ? 'edit' : 'creation';
  const isSubmitStage = isEditing && stage === 'owner' && mode === 'submit';
  const [initializing, setInitializing] = useState(true);
  const steps = allSteps.filter((item) => !(draft.basics.type === 'Land' && ['construction-details', 'spacings'].includes(item)));
  const step = isSubmitStage ? 'listing-copy' : steps.includes(routeStep as ListingStep) ? routeStep as ListingStep : 'basics';
  const stepIndex = steps.indexOf(step);
  const canGoBack = stepIndex > 0;
  const isLastStep = step === 'listing-copy';

  // Prevent scroll and edge-back navigation while a photo is being dragged.
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !isPhotoDragging });
  }, [isPhotoDragging, navigation]);

  // Load the existing listing in edit mode or restore the server draft identity in create mode.
  useEffect(() => {
    let active = true;
    if (slug) {
      void getListing(slug, 'title,description,purpose,category,type,price,priceBasis,priceCurrency,images,features,area,facing,landDetails,subType,locationId,bedrooms,bathrooms,floors,kitchens,diningRooms,livingRooms,carParkingSpots,bikeParkingSpots,roadAccessDetails,roadAccessRows,distancing,earnings,owners,details,construction,documents,representatives,media,pricing,showMap,showOwnerInformation,isPrivate').then((response) => {
        const listing = response.body?.listing ?? response.body?.property;
        if (!active) return;
        if (!response.ok || !listing) throw new Error('Unable to load this listing.');
        setDraft(hydrateListingCreationDraft(listing));
      }).catch((error) => { if (active) { logCanvasFailure(error, { operation: 'load-listing', listingSlug: slug }); Alert.alert('Could not load listing', error instanceof Error ? error.message : 'Please try again.'); } })
        .finally(() => { if (active) setInitializing(false); });
    } else {
      resetListingCreationDraft();
      void getStagedListingSlug().then((stagedSlug) => { if (active && stagedSlug) updateDraft({ slug: stagedSlug }); })
        .finally(() => { if (active) setInitializing(false); });
    }
    return () => { active = false; };
  }, [slug]);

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
      logCanvasFailure(error, { operation: 'upload-listing-photos', listingSlug: slug });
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
      if (isEditing) {
        // Existing listings are submitted as one review request from the final step.
      } else if (step === 'basics') {
        const created = await createListingDraft({ purpose: draft.basics.purpose, type: draft.basics.type, nature: draft.basics.nature });
        updateDraft({ slug: created.slug });
      } else {
        if (!draft.slug) throw new Error('Start the listing again from the basics step.');
        await saveListingDraftSection(draft.slug, apiSectionFor(step), sectionPayload(step));
      }
    } catch (error) {
      logCanvasFailure(error, { operation: 'save-listing-step', listingSlug: slug, section: step, mode: canvasMode });
      Alert.alert('Could not save this step', error instanceof Error ? error.message : 'Please try again.');
      setSaving(false);
      return;
    }
    setSaving(false);
    const nextStep = steps[stepIndex + 1];
    if (nextStep) router.push({ pathname: '/listings/canvas', params: { ...(slug ? { slug } : {}), step: nextStep, mode: canvasMode } } as never);
  }

  // Save the final listing section, submit the completed listing, and show the result.
  async function submitListing() {
    if (saving || uploading) return;
    if (canvasMode === 'edit' && !slug) {
      Alert.alert('Could not edit listing', 'The listing identifier is missing. Reopen the listing and choose Edit again.');
      return;
    }
    if (canvasMode === 'creation' && (draft.media.length === 0 || !draft.location)) {
      Alert.alert('Complete the listing', 'A location and at least one uploaded photo are required.');
      return;
    }
    if ((canvasMode === 'creation' || step === 'listing-copy') && (!draft.fields.title.trim() || draft.fields.title.trim().length < 3 || !draft.fields.description.trim() || draft.fields.description.trim().length < 10)) {
      Alert.alert('Complete listing copy', 'Add a title of at least 3 characters and a description of at least 10 characters.');
      return;
    }
    if ((canvasMode === 'creation' || step === 'pricing') && (!draft.fields.price.trim() || !Number.isFinite(Number(draft.fields.price)) || Number(draft.fields.price) <= 0)) {
      Alert.alert('Add an asking price', 'Enter a price greater than zero.');
      return;
    }

    if (canvasMode === 'edit' && step === 'photos' && draft.media.length === 0) {
      Alert.alert('Add a photo', 'Select or capture at least one photo before submitting changes.');
      return;
    }
    if (canvasMode === 'edit' && step === 'location' && !draft.location) {
      Alert.alert('Select a location', 'Choose a location from the search results before submitting changes.');
      return;
    }

    if (canvasMode === 'edit' && slug) {
      setSaving(true);
      try {
        await submitListingSectionEdit(slug, step, editSectionPayload(step));
        Alert.alert('Changes submitted', 'Your section changes are waiting for review.', [{ text: 'Done', onPress: () => router.back() }]);
      } catch (error) {
        logCanvasFailure(error, { operation: 'submit-listing-section-edit', listingSlug: slug, section: step, mode: canvasMode });
        Alert.alert('Could not submit changes', error instanceof Error ? error.message : 'Please try again.');
      } finally {
        setSaving(false);
      }
      return;
    }

    const numeric = (name: string) => draft.fields[name]?.trim() ? Number(draft.fields[name].replace(/,/g, '')) : undefined;
    const area = numeric('area');
    const landArea = numeric('landArea');
    const isLandFamily = ['Land', 'House'].includes(draft.basics.type);
    const landDetails = isLandFamily
      ? { ...(landArea !== undefined ? { area: { sqm: landArea } } : draft.basics.type === 'Land' && area !== undefined ? { area: { sqm: area } } : {}), facing: draft.fields.landFacing && draft.fields.landFacing !== 'None' ? draft.fields.landFacing : null }
      : undefined;
    const constructionStart = numeric('constructionStartDate');
    const constructionEnd = draft.fields.constructionEndDate.trim();
    const featureList = draft.fields.features.split(',').map((feature) => feature.trim()).filter(Boolean);
    const payload: ListingCreationPayload = {
      basics: draft.basics,
      media: draft.media,
      specifics: {
        ...(area !== undefined ? { area: { sqm: area } } : {}),
        ...(draft.fields.facing ? { facing: draft.fields.facing } : {}),
        ...(landDetails ? { landDetails } : {}),
        ...(draft.basics.type === 'Apartment' ? { apartmentDetails: { onFloor: numeric('floors') } } : {}),
        ...(draft.fields.subtype ? { subType: draft.fields.subtype } : {}),
        ...(draft.fields.floors.trim() ? { floors: numeric('floors') } : {}),
      },
      construction: {
        ...(constructionStart !== undefined ? { startedOn: constructionStart, startedOnType: draft.fields.constructionStartType as 'YYYY' | 'YYYYMM' | 'YYYYMMDD' } : {}),
        ...(constructionEnd ? { endedOn: constructionEnd, endedOnType: draft.fields.constructionEndType as 'YYYY' | 'YYYYMM' | 'YYYYMMDD' } : {}),
      },
      features: featureList,
      earnings: {
        ...(draft.fields.earningsType ? { type: draft.fields.earningsType } : {}),
        ...(numeric('monthlyEarnings') !== undefined ? { monthly: numeric('monthlyEarnings') } : {}),
        ...(numeric('yearlyEarnings') !== undefined ? { yearly: numeric('yearlyEarnings') } : {}),
        currency: draft.fields.currency,
      },
      spacings: {
        bedrooms: numeric('bedrooms') ?? 0, bathrooms: numeric('bathrooms') ?? 0, kitchens: numeric('kitchens') ?? 0,
        livingRooms: numeric('livingRooms') ?? 0, diningRooms: numeric('diningRooms') ?? 0,
        carParkingSpots: numeric('carParkingSpots') ?? 0, bikeParkingSpots: numeric('bikeParkingSpots') ?? 0,
      },
      roadAccess: draft.roads.flatMap((road) => {
        const width = road.width.trim() ? Number(road.width.replace(/,/g, '')) : undefined;
        const row = { ...(width !== undefined && Number.isFinite(width) ? { width } : {}), widthUnit: 'm', ...(road.type ? { type: road.type } : {}), ...(road.directionFromProperty.trim() ? { directionFromProperty: road.directionFromProperty.trim() } : {}) };
        return Object.keys(row).some((key) => key !== 'widthUnit') ? [row] : [];
      }),
      location: draft.location ? { id: draft.location.id, ...(draft.locationGeo ? { geo: draft.locationGeo } : {}) } : { id: '' },
      pricing: { listed: Number(draft.fields.price), negotiable: draft.fields.isNegotiable === 'true' && draft.fields.negotiablePrice.trim() ? Number(draft.fields.negotiablePrice) : null, priceCurrency: draft.fields.currency, basis: draft.fields.priceBasis, priceDisplayMode: 'show-price' },
      listingCopy: { title: draft.fields.title.trim(), description: draft.fields.description.trim() },
      owner: draft.fields.ownerClientId.trim() ? { owners: [{ ownerClientId: draft.fields.ownerClientId.trim(), isPrimaryOwner: true, clientName: draft.fields.ownerName || undefined, clientEmail: draft.fields.ownerEmail || undefined, clientPhone: draft.fields.ownerPhone || undefined }] } : { owners: [] },
      representative: draft.fields.representativeAccountId.trim() ? [{ accountId: draft.fields.representativeAccountId.trim(), role: 'listingSubParty' }] : [],
      publishing: { isPrivate: draft.fields.isPrivate === 'true', showMap: draft.fields.showMap === 'true', showOwnerInformation: draft.fields.showOwnerInformation === 'true' },
      documents: draft.fields.documentName.trim() && draft.fields.documentUrl.trim() ? [{ name: draft.fields.documentName.trim(), urls: [{ value: draft.fields.documentUrl.trim() }] }] : [],
    };
    setSaving(true);
    try {
      if (!draft.slug) throw new Error('Start the listing again from the basics step.');
      await createListing(payload, draft.slug);
      Alert.alert('Listing submitted', 'Your listing is waiting for review.', [{ text: 'Done', onPress: () => router.replace('/(tabs)/profile') }]);
    } catch (error) {
      logCanvasFailure(error, { operation: 'submit-listing-creation', listingSlug: draft.slug, section: step, mode: canvasMode });
      Alert.alert('Could not create listing', error instanceof Error ? error.message : 'Please check the details and try again.');
    } finally {
      setSaving(false);
    }
  }

  // Build a review patch containing only fields owned by the active edit section.
  function editSectionPayload(currentStep: ListingStep): Record<string, unknown> {
    const numeric = (name: string) => draft.fields[name]?.trim() ? Number(draft.fields[name].replace(/,/g, '')) : undefined;
    if (currentStep === 'basics') return { purpose: draft.basics.purpose, category: draft.basics.type, types: draft.basics.nature };
    if (currentStep === 'photos') return { images: draft.media.map((item) => item.resource) };
    if (currentStep === 'details') return {
      specifics: { ...(numeric('area') !== undefined ? { area: { sqm: numeric('area') } } : {}), ...(draft.fields.facing ? { facing: draft.fields.facing } : {}), ...(draft.fields.subtype ? { subType: draft.fields.subtype } : {}), ...(draft.fields.floors.trim() ? { floors: numeric('floors') } : {}) },
      features: draft.fields.features.split(',').map((feature) => feature.trim()).filter(Boolean),
    };
    if (currentStep === 'construction-details') return { construction: {
      ...(numeric('constructionStartDate') !== undefined ? { startedOn: numeric('constructionStartDate'), startedOnType: draft.fields.constructionStartType } : {}),
      ...(draft.fields.constructionEndDate.trim() ? { endedOn: draft.fields.constructionEndDate.trim(), endedOnType: draft.fields.constructionEndType } : {}),
    } };
    if (currentStep === 'road-access') return { roadAccess: draft.roads.map((road) => ({ ...(road.width.trim() ? { width: Number(road.width.replace(/,/g, '')) } : {}), ...(road.type ? { type: road.type } : {}), ...(road.directionFromProperty.trim() ? { directionFromProperty: road.directionFromProperty.trim() } : {}) })) };
    if (currentStep === 'location') return { locationId: draft.location?.id };
    if (currentStep === 'spacings') return { distancing: { bedrooms: numeric('bedrooms') ?? 0, bathrooms: numeric('bathrooms') ?? 0, kitchens: numeric('kitchens') ?? 0, livingRooms: numeric('livingRooms') ?? 0, diningRooms: numeric('diningRooms') ?? 0, carParkingSpots: numeric('carParkingSpots') ?? 0, bikeParkingSpots: numeric('bikeParkingSpots') ?? 0 } };
    if (currentStep === 'pricing') return { pricing: { listed: numeric('price'), negotiable: draft.fields.isNegotiable === 'true' && numeric('negotiablePrice') ? numeric('negotiablePrice') : null, priceCurrency: draft.fields.currency, basis: draft.fields.priceBasis, priceDisplayMode: 'show-price' }, earnings: { ...(draft.fields.earningsType ? { type: draft.fields.earningsType } : {}), ...(numeric('monthlyEarnings') !== undefined ? { monthly: numeric('monthlyEarnings') } : {}), ...(numeric('yearlyEarnings') !== undefined ? { yearly: numeric('yearlyEarnings') } : {}), currency: draft.fields.currency } };
    if (currentStep === 'representative') return {
      owners: draft.fields.ownerClientId.trim() ? [{ ownerClientId: draft.fields.ownerClientId.trim(), isPrimaryOwner: true, clientName: draft.fields.ownerName || undefined, clientEmail: draft.fields.ownerEmail || undefined, clientPhone: draft.fields.ownerPhone || undefined }] : [],
      representatives: draft.fields.representativeAccountId.trim() ? [{ accountId: draft.fields.representativeAccountId.trim(), role: 'listingSubParty' }] : [],
      documents: draft.fields.documentName.trim() && draft.fields.documentUrl.trim() ? [{ name: draft.fields.documentName.trim(), urls: [{ value: draft.fields.documentUrl.trim() }] }] : [],
    };
    return { title: draft.fields.title.trim(), description: draft.fields.description.trim(), publishing: { isPrivate: draft.fields.isPrivate === 'true', showMap: draft.fields.showMap === 'true', showOwnerInformation: draft.fields.showOwnerInformation === 'true' } };
  }

  // Return to the preceding step or to the Post tab from the first step.
  function goBack() {
    if (canGoBack) {
      router.replace({ pathname: '/listings/canvas', params: { ...(slug ? { slug } : {}), step: steps[stepIndex - 1], mode: canvasMode } } as never);
      return;
    }
    router.replace('/(tabs)/post' as never);
  }

  // Keep the compact header animation synchronized with scroll position.
  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    scrollY.setValue(Math.max(0, event.nativeEvent.contentOffset.y));
  }

  return <View style={[styles.page, { backgroundColor: colors.background }]}><StatusBar style={isDark ? 'light' : 'dark'} /><KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <HeaderFloating scrollY={scrollY} headerHeight={headerHeight}>
      <Animated.View style={[styles.fixedHeader, { opacity: scrollY.interpolate({ inputRange: [Math.max(0, headerHeight - 1), Math.max(1, headerHeight)], outputRange: [0, 1], extrapolate: 'clamp' }) }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={canvasMode === 'edit' ? 'Go back' : 'Previous step'} onPress={goBack} style={styles.floatingBack}><BaseIcon name="arrow-left" size={18} color={colors.text} /></TouchableOpacity>
        <Text name="title2" color={colors.text}>{isSubmitStage ? 'Submit Listing' : fixedHeaderTitle(step)}</Text>
      </Animated.View>
    </HeaderFloating>
    <Animated.ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} onScroll={handleScroll} scrollEventThrottle={16} scrollEnabled={!isPhotoDragging}>
      <HeaderStatic onHeightChange={setHeaderHeight} style={styles.intro}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={canvasMode === 'edit' ? 'Go back' : 'Previous step'} onPress={goBack} style={styles.staticBack}><BaseIcon name="arrow-left" size={18} color={colors.text} /><Text name="regular" color={colors.accent}>{canvasMode === 'edit' ? 'Back' : 'Previous'}</Text></TouchableOpacity>
        <Text name="postHeading">{canvasMode === 'edit' ? 'Edit listing' : 'Create a listing'}</Text>
        <Text name="postSubtitle" style={styles.subtitle}>{isSubmitStage ? 'Submit your listing changes for review.' : stepDescription(step)}</Text>
      </HeaderStatic>
      <View style={styles.sectionContent}>{initializing ? <Text name="regular" color={colors.text}>Loading listing…</Text> : isSubmitStage ? <Text name="regular" color={colors.text}>Your listing is ready to be submitted for review.</Text> : renderStepContent()}</View>
      <View style={styles.navButtons}>
        <Button variant="solid" style={[styles.navButton, styles.primaryButton, { backgroundColor: colors.accent }]} disabled={saving || uploading || initializing} loading={saving} onPress={() => canvasMode === 'edit' || isLastStep ? void submitListing() : void continueToNextStep()}><Text color={colors['accent--foreground']} style={styles.primaryText}>{saving ? 'Saving…' : canvasMode === 'edit' ? 'Submit changes' : isLastStep ? 'Submit listing' : 'Continue'}</Text></Button>
      </View>
      {step === 'location' && <Button variant="outlined" style={styles.locationSearchAction} onPress={() => setManualLocation((isManual) => !isManual)}><Text>{manualLocation ? 'Search for Location' : 'Add manually'}</Text></Button>}
    </Animated.ScrollView>
  </KeyboardAvoidingView></View>;

  // Map each creation screen to its section endpoint name.
  function apiSectionFor(currentStep: ListingStep): string {
    const sections: Record<ListingStep, string> = {
      basics: 'basics', photos: 'media', details: 'specifics', 'construction-details': 'construction',
      spacings: 'spacings', 'road-access': 'roadAccess', location: 'location', pricing: 'pricing',
      representative: 'representative', 'listing-copy': 'listing-copy',
    };
    return sections[currentStep];
  }

  // Build the section-specific data contract from the current form values.
  function sectionPayload(currentStep: ListingStep): Record<string, unknown> {
    const numeric = (name: string) => draft.fields[name]?.trim() ? Number(draft.fields[name].replace(/,/g, '')) : undefined;
    if (currentStep === 'photos') return { media: draft.media };
    if (currentStep === 'details') return {
      subType: draft.fields.subtype || undefined,
      area: numeric('area') !== undefined ? { sqm: numeric('area') } : undefined,
      facing: draft.fields.facing || undefined,
      floors: numeric('floors'),
      landDetails: ['Land', 'House'].includes(draft.basics.type)
        ? { ...(numeric('landArea') !== undefined ? { area: { sqm: numeric('landArea') } } : {}), facing: draft.fields.landFacing && draft.fields.landFacing !== 'None' ? draft.fields.landFacing : undefined }
        : undefined,
      apartmentDetails: draft.basics.type === 'Apartment' ? { onFloor: numeric('floors') } : undefined,
    };
    if (currentStep === 'construction-details') return {
      ...(numeric('constructionStartDate') !== undefined ? { startedOn: numeric('constructionStartDate'), startedOnType: draft.fields.constructionStartType } : {}),
      ...(draft.fields.constructionEndDate.trim() ? { endedOn: draft.fields.constructionEndDate.trim(), endedOnType: draft.fields.constructionEndType } : {}),
    };
    if (currentStep === 'spacings') return { spacings: {
      bedrooms: numeric('bedrooms') ?? 0, bathrooms: numeric('bathrooms') ?? 0, kitchens: numeric('kitchens') ?? 0,
      livingRooms: numeric('livingRooms') ?? 0, diningRooms: numeric('diningRooms') ?? 0,
      carParkingSpots: numeric('carParkingSpots') ?? 0, bikeParkingSpots: numeric('bikeParkingSpots') ?? 0,
    } };
    if (currentStep === 'road-access') return { roadAccess: draft.roads.flatMap((road) => {
      const width = road.width.trim() ? Number(road.width.replace(/,/g, '')) : undefined;
      const row = { ...(width !== undefined && Number.isFinite(width) ? { width } : {}), widthUnit: 'm', ...(road.type ? { type: road.type } : {}), ...(road.directionFromProperty.trim() ? { directionFromProperty: road.directionFromProperty.trim() } : {}) };
      return Object.keys(row).some((key) => key !== 'widthUnit') ? [row] : [];
    }) };
    if (currentStep === 'location') return { id: draft.location?.id, geo: draft.locationGeo ?? undefined };
    if (currentStep === 'pricing') return {
      listed: numeric('price'), negotiable: draft.fields.isNegotiable === 'true' ? numeric('negotiablePrice') ?? null : null,
      priceCurrency: draft.fields.currency, basis: draft.fields.priceBasis, priceDisplayMode: 'show-price',
    };
    if (currentStep === 'representative') return { representatives: draft.fields.representativeAccountId.trim() ? [{ accountId: draft.fields.representativeAccountId.trim(), role: 'listingSubParty' }] : [] };
    return { title: draft.fields.title.trim(), description: draft.fields.description.trim() };
  }

  // Select the dedicated UI component for the active listing step.
  function renderStepContent() {
    if (step === 'basics') return <ListingBasicsSection basics={draft.basics} locked={isEditing} onChange={(basics) => { if (basics.type !== draft.basics.type) setField('subtype', ''); updateDraft({ basics }); }} />;
    if (step === 'photos') return <ListingMediaUploadSection media={draft.media} uploading={uploading} pendingPhotoCount={pendingPhotoCount} onCapture={() => void capturePhoto()} onChoose={() => void choosePhotos()} onMove={movePhoto} onUpdateAlt={updatePhotoAlt} onDragStateChange={setIsPhotoDragging} />;
    if (step === 'details') return <ListingDetailsSection draft={draft} setField={setField} />;
    if (step === 'construction-details') return <ListingConstructionDetailsSection draft={draft} setField={setField} />;
    if (step === 'spacings') return <ListingDetailsSpacingsSection draft={draft} setField={setField} />;
    if (step === 'road-access') return <ListingRoadAccessSection roads={draft.roads} onChange={(roads) => updateDraft({ roads })} />;
    if (step === 'location') return <ListingLocationSection draft={draft} onDraftChange={updateDraft} manualLocation={manualLocation} onManualLocationChange={setManualLocation} />;
    if (step === 'pricing') return <ListingPricingSection fields={draft.fields} setField={setField} />;
    if (step === 'representative') return <Field label="Representative account ID (optional)" value={draft.fields.representativeAccountId} onChangeText={(value) => setField('representativeAccountId', value)} placeholder="Add a listing sub-party" />;
    return <ListingTitleDescriptionSection draft={draft} setField={setField} />;
  }
}

// Explain the information collected on each listing step.
function stepDescription(step: ListingStep): string {
  const descriptions: Record<ListingStep, string> = {
    basics: 'What is the purpose, type, and nature of this property?', photos: 'What photos would you like to share for this property?',
    details: 'What are the area, facing, and building details?', representative: 'Who is helping list this property?',
    'construction-details': 'When did construction start and when was it completed?', spacings: 'How many rooms and parking spaces does it have?',
    'road-access': 'What road access does the property have?', location: 'Where is this property located?',
    pricing: 'What price would you like to ask?', 'listing-copy': 'What title and description should people see?',
  };
  return descriptions[step];
}

// Label the active section as a short action in the compact fixed header.
function fixedHeaderTitle(step: ListingStep): string {
  const labels: Record<ListingStep, string> = {
    basics: 'Add Basics', photos: 'Add Photos', details: 'Add Details', representative: 'Add Representative', 'construction-details': 'Construction Details', spacings: 'Add Rooms & Parking',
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
  page: { flex: 1 },
  content: { paddingHorizontal: theme.spacing.space20, paddingBottom: theme.spacing.space50, gap: theme.spacing.space12 },
  intro: { marginHorizontal: -theme.spacing.space20, marginBottom: theme.spacing.space12 },
  fixedHeader: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space12 },
  floatingBack: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space6 },
  staticBack: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space8, marginBottom: theme.spacing.space12 },
  backLabel: {},
  subtitle: { maxWidth: 330 },
  sectionContent: { gap: theme.spacing.space16, minHeight: 180 },
  navButtons: { flexDirection: 'row', justifyContent: 'space-between', gap: theme.spacing.space10, marginTop: theme.spacing.space4 },
  navButton: { minWidth: 120, justifyContent: 'center' },
  locationSearchAction: { alignSelf: 'stretch', justifyContent: 'center' },
  primaryButton: { flex: 1 },
  primaryText: { fontWeight: '800' },
});
