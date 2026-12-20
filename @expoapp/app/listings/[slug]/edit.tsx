import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AppPressable as Pressable } from '@/components/elements/touch-feedback';
import { AppButton as Button } from '@/components/elements/app-button';
import { BaseIcon, type BaseIconName } from '@/components/elements/base-icon';
import { Text } from '@neup/components/ui/text';
import { getListing, submitListingEdit } from '@/data/listings';
import { getListingCreationDraft, hydrateListingCreationDraft } from '@/data/listing-creation-draft';

const EDIT_SECTIONS = [
  { title: 'Edit Listing Media', description: 'Update the photos and media for this listing.', step: 'photos', icon: 'camera' },
  { title: 'Edit Listing Specifics', description: 'Update area, facing, and property details.', step: 'details', icon: 'area' },
  { title: 'Edit Listing Construction Date', description: 'Update construction start and completion dates.', step: 'construction-details', icon: 'home' },
  { title: 'Edit Listing Road Access', description: 'Update the roads and access details.', step: 'road-access', icon: 'location' },
  { title: 'Edit Listing Location', description: 'Update where this listing is located.', step: 'location', icon: 'gps' },
  { title: 'Edit Listing Spacings', description: 'Update room and parking counts.', step: 'spacings', icon: 'bed' },
  { title: 'Edit Listing Pricing', description: 'Update the asking price and pricing options.', step: 'pricing', icon: 'dollar-circle' },
  { title: 'Edit Listing Representatives', description: 'Update who represents this listing.', step: 'representative', icon: 'user' },
  { title: 'Edit Descriptions', description: 'Update the title and description shown to viewers.', step: 'listing-copy', icon: 'write-email' },
] as const;

// Render section cards that open the selected listing canvas step.
export default function EditListingPage() {
  const { slug: routeSlug } = useLocalSearchParams<{ slug?: string | string[] }>();
  const router = useRouter();
  const slug = Array.isArray(routeSlug) ? routeSlug[0] : routeSlug;
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Load and hydrate listing data so submitting from this page uses current values.
  useEffect(() => {
    let active = true;
    if (!slug) {
      setLoading(false);
      return () => { active = false; };
    }
    void getListing(slug, 'title,description,purpose,category,type,price,priceBasis,priceCurrency,images,features,area,facing,landDetails,subType,locationId,bedrooms,bathrooms,floors,kitchens,diningRooms,livingRooms,carParkingSpots,bikeParkingSpots,roadAccessDetails,roadAccessRows,earnings,owners,details,construction,representatives,media,pricing,showMap,showOwnerInformation,isPrivate').then((response) => {
      const listing = response.body?.listing ?? response.body?.property;
      if (!response.ok || !listing) throw new Error('Unable to load this listing.');
      if (active) hydrateListingCreationDraft(listing);
    }).catch((error) => {
      if (active) Alert.alert('Could not load listing', error instanceof Error ? error.message : 'Please try again.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [slug]);

  // Open one section of the existing listing in the shared canvas form.
  function openSection(step: string) {
    if (!slug) return;
    router.push({ pathname: '/listings/canvas', params: { slug, step, mode: 'edit' } } as never);
  }

  // Submit the edited listing for approval without leaving the edit page.
  async function submitListing() {
    if (!slug || loading || submitting) return;
    const draft = getListingCreationDraft();
    const numeric = (name: string) => draft.fields[name]?.trim() ? Number(draft.fields[name].replace(/,/g, '')) : undefined;
    const area = numeric('area');
    const landArea = numeric('landArea');
    const constructionStart = numeric('constructionStartDate');
    const constructionEnd = draft.fields.constructionEndDate.trim();
    const price = numeric('price');
    if (!draft.fields.title.trim() || draft.fields.title.trim().length < 3 || !draft.fields.description.trim() || draft.fields.description.trim().length < 10) {
      Alert.alert('Complete listing copy', 'Add a title of at least 3 characters and a description of at least 10 characters.');
      return;
    }
    if (!price || !Number.isFinite(price) || price <= 0 || !draft.location || draft.media.length === 0) {
      Alert.alert('Complete the listing', 'A valid asking price, location, and at least one photo are required.');
      return;
    }
    const roads = draft.roads.flatMap((road) => {
      const width = road.width.trim() ? Number(road.width.replace(/,/g, '')) : undefined;
      const row = { ...(width !== undefined && Number.isFinite(width) ? { width } : {}), widthUnit: 'm', ...(road.type ? { type: road.type } : {}), ...(road.directionFromProperty.trim() ? { directionFromProperty: road.directionFromProperty.trim() } : {}) };
      return Object.keys(row).some((key) => key !== 'widthUnit') ? [row] : [];
    });
    const isLandFamily = ['Land', 'House'].includes(draft.basics.type);
    const landDetails = isLandFamily
      ? { ...(landArea !== undefined ? { area: { sqm: landArea } } : draft.basics.type === 'Land' && area !== undefined ? { area: { sqm: area } } : {}), facing: draft.fields.landFacing && draft.fields.landFacing !== 'None' ? draft.fields.landFacing : null }
      : undefined;
    const features = draft.fields.features.split(',').map((feature) => feature.trim()).filter(Boolean);
    const data = {
      title: draft.fields.title.trim(), description: draft.fields.description.trim(),
      purpose: draft.basics.purpose, category: draft.basics.type, types: draft.basics.nature,
      images: draft.media.map((item) => item.resource), features,
      pricing: { listed: price, negotiable: draft.fields.isNegotiable === 'true' && numeric('negotiablePrice') ? numeric('negotiablePrice') : null, priceCurrency: draft.fields.currency, basis: draft.fields.priceBasis, priceDisplayMode: 'show-price' },
      specifics: { ...(area !== undefined ? { area: { sqm: area } } : {}), ...(draft.fields.facing ? { facing: draft.fields.facing } : {}), ...(landDetails ? { landDetails } : {}), ...(draft.basics.type === 'Apartment' ? { apartmentDetails: { onFloor: numeric('floors') } } : {}), ...(draft.fields.subtype ? { subType: draft.fields.subtype } : {}), ...(draft.fields.floors.trim() ? { floors: numeric('floors') } : {}) },
      construction: { ...(constructionStart !== undefined ? { startedOn: constructionStart, startedOnType: draft.fields.constructionStartType } : {}), ...(constructionEnd ? { endedOn: constructionEnd, endedOnType: draft.fields.constructionEndType } : {}) },
      earnings: { ...(draft.fields.earningsType ? { type: draft.fields.earningsType } : {}), ...(numeric('monthlyEarnings') !== undefined ? { monthly: numeric('monthlyEarnings') } : {}), ...(numeric('yearlyEarnings') !== undefined ? { yearly: numeric('yearlyEarnings') } : {}), currency: draft.fields.currency },
      distancing: { bedrooms: numeric('bedrooms') ?? 0, bathrooms: numeric('bathrooms') ?? 0, kitchens: numeric('kitchens') ?? 0, livingRooms: numeric('livingRooms') ?? 0, diningRooms: numeric('diningRooms') ?? 0, carParkingSpots: numeric('carParkingSpots') ?? 0, bikeParkingSpots: numeric('bikeParkingSpots') ?? 0 },
      locationId: draft.location.id, roadAccess: roads,
      owners: draft.fields.ownerClientId.trim() ? [{ ownerClientId: draft.fields.ownerClientId.trim(), isPrimaryOwner: true, clientName: draft.fields.ownerName || undefined, clientEmail: draft.fields.ownerEmail || undefined, clientPhone: draft.fields.ownerPhone || undefined }] : [],
      representatives: draft.fields.representativeAccountId.trim() ? [{ accountId: draft.fields.representativeAccountId.trim(), role: 'listingSubParty' }] : [],
      publishing: { isPrivate: draft.fields.isPrivate === 'true', showMap: draft.fields.showMap === 'true', showOwnerInformation: draft.fields.showOwnerInformation === 'true' },
      documents: draft.fields.documentName.trim() && draft.fields.documentUrl.trim() ? [{ name: draft.fields.documentName.trim(), urls: [{ value: draft.fields.documentUrl.trim() }] }] : [],
    };
    setSubmitting(true);
    try {
      await submitListingEdit(slug, '', data);
      Alert.alert('Changes submitted', 'Your listing changes are waiting for approval.');
    } catch (error) {
      Alert.alert('Could not submit changes', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return <SafeAreaView style={styles.page} edges={['top']}>
    <StatusBar style="dark" />
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Button variant="outlined" style={styles.backButton} onPress={() => router.back()}><Text name="title3">‹ Back</Text></Button>
      <Text name="pageTitle" style={styles.title}>Edit Listing</Text>
      <Text name="regular" style={styles.subtitle}>Choose a section to update, or submit your changes for review.</Text>
      <View style={styles.cards}>
        {EDIT_SECTIONS.map((section, index) => <Pressable key={section.step} accessibilityRole="button" accessibilityLabel={section.title} onPress={() => openSection(section.step)} style={[styles.card, cardPositionStyle(index, EDIT_SECTIONS.length)]}>
          <View style={styles.cardIcon}><BaseIcon name={section.icon as BaseIconName} size={20} color="#557d54" /></View>
          <View style={styles.cardCopy}>
            <Text name="title3" style={styles.cardTitle}>{section.title}</Text>
            <Text name="caption" style={styles.cardDescription}>{section.description}</Text>
          </View>
          <BaseIcon name="arrow-left" rotation={180} size={16} color="#87958f" />
        </Pressable>)}
      </View>
      <Button variant="solid" style={styles.submitButton} disabled={!slug || loading || submitting} loading={submitting} onPress={() => void submitListing()}><Text name="title3" color="#d8f36a">{loading ? 'Loading…' : submitting ? 'Submitting…' : 'Submit changes'}</Text></Button>
    </ScrollView>
  </SafeAreaView>;
}

// Apply the guide's grouped-card corner geometry based on each card's position.
function cardPositionStyle(index: number, count: number) {
  const outerRadius = 24;
  const innerRadius = 6;
  if (count === 1) return { borderRadius: outerRadius };
  if (index === 0) return { borderTopLeftRadius: outerRadius, borderTopRightRadius: outerRadius, borderBottomLeftRadius: innerRadius, borderBottomRightRadius: innerRadius };
  if (index === count - 1) return { borderTopLeftRadius: innerRadius, borderTopRightRadius: innerRadius, borderBottomLeftRadius: outerRadius, borderBottomRightRadius: outerRadius };
  return { borderRadius: innerRadius };
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f7f9f5' },
  content: { padding: 20, paddingBottom: 40, gap: 16 },
  backButton: { alignSelf: 'flex-start' },
  title: { color: '#173d35' },
  subtitle: { color: '#70817c', lineHeight: 21 },
  cards: { gap: 4 },
  card: { width: '100%', minHeight: 78, backgroundColor: '#fff', padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#eff4e9', alignItems: 'center', justifyContent: 'center' },
  cardCopy: { flex: 1, gap: 5 },
  cardTitle: { color: '#173d35' },
  cardDescription: { color: '#70817c', lineHeight: 18 },
  submitButton: { minHeight: 50, marginTop: 8, borderRadius: 24 },
});
