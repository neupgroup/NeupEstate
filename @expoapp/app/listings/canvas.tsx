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
import { Choices, Field } from '@/components/section/listings/new/_fields';
import { createListing, createListingDraft, getListing, getStagedListingSlug, saveListingDraftSection, submitListingEdit, uploadListingPhoto, type ListingCreationPayload } from '@/data/listings';
import { getListingCreationDraft, hydrateListingCreationDraft, resetListingCreationDraft, saveListingCreationDraft, type ListingCreationDraft } from '@/data/listing-creation-draft';
import theme from '@base/theme.json';

const allSteps = ['basics', 'details', 'construction-details', 'road-access', 'location', 'spacings', 'features', 'pricing', 'earnings', 'owner', 'photos', 'documents', 'representative', 'publishing', 'listing-copy'] as const;
type ListingStep = typeof allSteps[number];
const listingFeatures = ['Air Conditioning', 'Central Heating', 'Fireplace', 'Modular Kitchen', 'Built-in Wardrobes', 'Study Room', 'Home Office', 'Water Supply', 'Electricity', 'Solar Panels', 'Generator Backup', 'Internet', 'Garbage Disposal', 'Swimming Pool', 'Gym', 'Garden', 'Balcony', '24/7 Security', 'CCTV Surveillance', 'Fire Alarm', 'Car Parking', 'Bike Parking', 'Lift / Elevator', 'Mountain View', 'City View', 'Pet Friendly'];

// Render the listing creation route and pass each step's state into its section component.
export default function ListingCreationStepPage() {
  const { step: routeStep, slug: routeSlug } = useLocalSearchParams<{ step?: string; slug?: string | string[] }>();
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
  const [initializing, setInitializing] = useState(true);
  const steps = allSteps.filter((item) => !(draft.basics.type === 'Land' && ['construction-details', 'spacings'].includes(item)));
  const step = steps.includes(routeStep as ListingStep) ? routeStep as ListingStep : 'basics';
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
      }).catch((error) => { if (active) Alert.alert('Could not load listing', error instanceof Error ? error.message : 'Please try again.'); })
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
      Alert.alert('Could not save this step', error instanceof Error ? error.message : 'Please try again.');
      setSaving(false);
      return;
    }
    setSaving(false);
    const nextStep = steps[stepIndex + 1];
    if (nextStep) router.push({ pathname: '/listings/canvas', params: { ...(slug ? { slug } : {}), step: nextStep } } as never);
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

    const numeric = (name: string) => draft.fields[name]?.trim() ? Number(draft.fields[name].replace(/,/g, '')) : undefined;
    const area = numeric('area');
    const landArea = numeric('landArea');
    const isLandFamily = ['Land', 'House'].includes(draft.basics.type);
    const landDetails = isLandFamily
      ? { ...(landArea !== undefined ? { area: { sqft: landArea } } : draft.basics.type === 'Land' && area !== undefined ? { area: { sqft: area } } : {}), facing: draft.fields.landFacing && draft.fields.landFacing !== 'None' ? draft.fields.landFacing : null }
      : undefined;
    const constructionStart = numeric('constructionStartDate');
    const constructionEnd = draft.fields.constructionEndDate.trim();
    const featureList = draft.fields.features.split(',').map((feature) => feature.trim()).filter(Boolean);
    const payload: ListingCreationPayload = {
      basics: draft.basics,
      media: draft.media,
      specifics: {
        ...(area !== undefined ? { area: { sqft: area } } : {}),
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
      location: { id: draft.location.id, ...(draft.locationGeo ? { geo: draft.locationGeo } : {}) },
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
      if (isEditing && slug) {
        await submitListingEdit(slug, '', {
          title: payload.listingCopy.title,
          description: payload.listingCopy.description,
          purpose: payload.basics.purpose,
          category: payload.basics.type,
          types: payload.basics.nature,
          images: payload.media.map((item) => item.resource),
          features: payload.features ?? [],
          pricing: payload.pricing,
          specifics: payload.specifics,
          construction: payload.construction,
          earnings: payload.earnings,
          distancing: payload.spacings,
          locationId: payload.location.id,
          roadAccess: payload.roadAccess,
          owners: payload.owner?.owners ?? [],
          representatives: payload.representative ?? [],
          publishing: payload.publishing,
          documents: payload.documents ?? [],
        } as unknown as Record<string, unknown>);
        Alert.alert('Changes submitted', 'Your listing changes are waiting for review.', [{ text: 'Done', onPress: () => router.back() }]);
      } else {
        await createListing(payload, draft.slug);
        Alert.alert('Listing submitted', 'Your listing is waiting for review.', [{ text: 'Done', onPress: () => router.replace('/(tabs)/profile') }]);
      }
    } catch (error) {
      Alert.alert('Could not create listing', error instanceof Error ? error.message : 'Please check the details and try again.');
    } finally {
      setSaving(false);
    }
  }

  // Return to the preceding step or to the Post tab from the first step.
  function goBack() {
    if (canGoBack) {
      router.replace({ pathname: '/listings/canvas', params: { ...(slug ? { slug } : {}), step: steps[stepIndex - 1] } } as never);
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
      <View style={styles.sectionContent}>{initializing ? <Text name="regular">Loading listing…</Text> : renderStepContent()}</View>
      <View style={styles.navButtons}>
        <Button variant="solid" style={[styles.navButton, styles.primaryButton]} disabled={saving || uploading} loading={saving} onPress={() => isLastStep ? void submitListing() : void continueToNextStep()}><Text style={styles.primaryText}>{saving ? 'Saving…' : isLastStep ? 'Submit listing' : 'Continue'}</Text></Button>
      </View>
      {step === 'location' && <Button variant="outlined" style={styles.locationSearchAction} onPress={() => setManualLocation((isManual) => !isManual)}><Text>{manualLocation ? 'Search for Location' : 'Add manually'}</Text></Button>}
    </Animated.ScrollView>
  </KeyboardAvoidingView></View>;

  // Map each creation screen to its section endpoint name.
  function apiSectionFor(currentStep: ListingStep): string {
    const sections: Record<ListingStep, string> = {
      basics: 'basics', photos: 'media', details: 'specifics', features: 'specifics', 'construction-details': 'construction',
      spacings: 'spacings', 'road-access': 'roadAccess', location: 'location', pricing: 'pricing', earnings: 'earnings', owner: 'owner',
      documents: 'documents', representative: 'representative', publishing: 'publishing', 'listing-copy': 'listing-copy',
    };
    return sections[currentStep];
  }

  // Build the section-specific data contract from the current form values.
  function sectionPayload(currentStep: ListingStep): Record<string, unknown> {
    const numeric = (name: string) => draft.fields[name]?.trim() ? Number(draft.fields[name].replace(/,/g, '')) : undefined;
    if (currentStep === 'photos') return { media: draft.media };
    if (currentStep === 'details') return {
      subType: draft.fields.subtype || undefined,
      area: numeric('area') !== undefined ? { sqft: numeric('area') } : undefined,
      facing: draft.fields.facing || undefined,
      floors: numeric('floors'),
      landDetails: ['Land', 'House'].includes(draft.basics.type)
        ? { ...(numeric('landArea') !== undefined ? { area: { sqft: numeric('landArea') } } : {}), facing: draft.fields.landFacing && draft.fields.landFacing !== 'None' ? draft.fields.landFacing : undefined }
        : undefined,
      apartmentDetails: draft.basics.type === 'Apartment' ? { onFloor: numeric('floors') } : undefined,
    };
    if (currentStep === 'features') return { features: draft.fields.features.split(',').map((feature) => feature.trim()).filter(Boolean) };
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
    if (currentStep === 'earnings') return { earnings: { type: draft.fields.earningsType || undefined, monthly: numeric('monthlyEarnings'), yearly: numeric('yearlyEarnings'), currency: draft.fields.currency } };
    if (currentStep === 'owner') return { owners: draft.fields.ownerClientId.trim() ? [{ ownerClientId: draft.fields.ownerClientId.trim(), isPrimaryOwner: true, clientName: draft.fields.ownerName || undefined, clientEmail: draft.fields.ownerEmail || undefined, clientPhone: draft.fields.ownerPhone || undefined }] : [] };
    if (currentStep === 'representative') return { representatives: draft.fields.representativeAccountId.trim() ? [{ accountId: draft.fields.representativeAccountId.trim(), role: 'listingSubParty' }] : [] };
    if (currentStep === 'publishing') return { isPrivate: draft.fields.isPrivate === 'true', showMap: draft.fields.showMap === 'true', showOwnerInformation: draft.fields.showOwnerInformation === 'true' };
    if (currentStep === 'documents') return { documents: draft.fields.documentName.trim() && draft.fields.documentUrl.trim() ? [{ name: draft.fields.documentName.trim(), urls: [{ value: draft.fields.documentUrl.trim() }] }] : [] };
    return { title: draft.fields.title.trim(), description: draft.fields.description.trim() };
  }

  // Select the dedicated UI component for the active listing step.
  function renderStepContent() {
    if (step === 'basics') return <ListingBasicsSection basics={draft.basics} locked={isEditing} onChange={(basics) => { if (basics.type !== draft.basics.type) setField('subtype', ''); updateDraft({ basics }); }} />;
    if (step === 'photos') return <ListingMediaUploadSection media={draft.media} uploading={uploading} pendingPhotoCount={pendingPhotoCount} onCapture={() => void capturePhoto()} onChoose={() => void choosePhotos()} onMove={movePhoto} onUpdateAlt={updatePhotoAlt} onDragStateChange={setIsPhotoDragging} />;
    if (step === 'details') return <ListingDetailsSection draft={draft} setField={setField} />;
    if (step === 'construction-details') return <ListingConstructionDetailsSection draft={draft} setField={setField} />;
    if (step === 'spacings') return <ListingDetailsSpacingsSection draft={draft} setField={setField} />;
    if (step === 'features') {
      const selectedFeatures = draft.fields.features.split(',').map((feature) => feature.trim()).filter(Boolean);
      return <Choices label="Property features" values={listingFeatures} selected={selectedFeatures} onSelect={(feature) => setField('features', (selectedFeatures.includes(feature) ? selectedFeatures.filter((item) => item !== feature) : [...selectedFeatures, feature]).join(', '))} />;
    }
    if (step === 'road-access') return <ListingRoadAccessSection roads={draft.roads} onChange={(roads) => updateDraft({ roads })} />;
    if (step === 'location') return <ListingLocationSection draft={draft} onDraftChange={updateDraft} manualLocation={manualLocation} onManualLocationChange={setManualLocation} />;
    if (step === 'pricing') return <ListingPricingSection fields={draft.fields} setField={setField} />;
    if (step === 'earnings') return <><Choices label="Income type" values={['rental', 'income']} selected={[draft.fields.earningsType]} onSelect={(value) => setField('earningsType', value)} /><Field label="Monthly earnings" value={draft.fields.monthlyEarnings} onChangeText={(value) => setField('monthlyEarnings', value)} numeric /><Field label="Yearly earnings" value={draft.fields.yearlyEarnings} onChangeText={(value) => setField('yearlyEarnings', value)} numeric /><Choices label="Currency" values={['NPR', 'USD', 'INR']} selected={[draft.fields.currency]} onSelect={(value) => setField('currency', value)} /></>;
    if (step === 'owner') return <><Field label="Owner client ID (optional)" value={draft.fields.ownerClientId} onChangeText={(value) => setField('ownerClientId', value)} placeholder="Select an existing owner client" /><Field label="Owner name" value={draft.fields.ownerName} onChangeText={(value) => setField('ownerName', value)} /><Field label="Owner email" value={draft.fields.ownerEmail} onChangeText={(value) => setField('ownerEmail', value)} /><Field label="Owner phone" value={draft.fields.ownerPhone} onChangeText={(value) => setField('ownerPhone', value)} /></>;
    if (step === 'representative') return <Field label="Representative account ID (optional)" value={draft.fields.representativeAccountId} onChangeText={(value) => setField('representativeAccountId', value)} placeholder="Add a listing sub-party" />;
    if (step === 'publishing') return <><Choices label="Visibility" values={['Public', 'Private']} selected={[draft.fields.isPrivate === 'true' ? 'Private' : 'Public']} onSelect={(value) => setField('isPrivate', String(value === 'Private'))} /><Choices label="Show map" values={['Yes', 'No']} selected={[draft.fields.showMap === 'true' ? 'Yes' : 'No']} onSelect={(value) => setField('showMap', String(value === 'Yes'))} /><Choices label="Show owner information" values={['Yes', 'No']} selected={[draft.fields.showOwnerInformation === 'true' ? 'Yes' : 'No']} onSelect={(value) => setField('showOwnerInformation', String(value === 'Yes'))} /></>;
    if (step === 'documents') return <><Field label="Document name" value={draft.fields.documentName} onChangeText={(value) => setField('documentName', value)} /><Field label="Document URL" value={draft.fields.documentUrl} onChangeText={(value) => setField('documentUrl', value)} placeholder="https://…" /></>;
    return <ListingTitleDescriptionSection draft={draft} setField={setField} />;
  }
}

// Explain the information collected on each listing step.
function stepDescription(step: ListingStep): string {
  const descriptions: Record<ListingStep, string> = {
    basics: 'What is the purpose, type, and nature of this property?', photos: 'What photos would you like to share for this property?',
    details: 'What are the area, facing, and building details?', features: 'What features does this property have?', earnings: 'Does this property generate rental or other income?', owner: 'Who owns this property?', representative: 'Who is helping list this property?', publishing: 'Choose how this listing appears publicly.', documents: 'Add supporting property documents.',
    'construction-details': 'When did construction start and when was it completed?', spacings: 'How many rooms and parking spaces does it have?',
    'road-access': 'What road access does the property have?', location: 'Where is this property located?',
    pricing: 'What price would you like to ask?', 'listing-copy': 'What title and description should people see?',
  };
  return descriptions[step];
}

// Label the active section as a short action in the compact fixed header.
function fixedHeaderTitle(step: ListingStep): string {
  const labels: Record<ListingStep, string> = {
    basics: 'Add Basics', photos: 'Add Photos', details: 'Add Details', features: 'Add Features', earnings: 'Add Earnings', owner: 'Add Owner', representative: 'Add Representative', publishing: 'Publishing', documents: 'Add Documents', 'construction-details': 'Construction Details', spacings: 'Add Rooms & Parking',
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
