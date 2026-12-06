import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityIndicator, Alert, Animated, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Text } from '@neup/components/ui/text';
import { AppButton as Button } from '@/components/element/app-button';
import theme from '@base/theme.json';
import { BaseIcon } from '@/components/element/base-icon';
import { initializeGuidedListingCreation, searchListingLocations, updateGuidedListingCreation, type ListingCreationRequirement, type ListingCreationResponse, type ListingLocationOption } from '@/data/listings';
import { HeaderFloating, HeaderStatic } from '@neup/components/ui/header';

const headingDescriptionGap = theme.spacing.headingDescriptionGap;
const purposes = ['Sale', 'Rent', 'Lease', 'Exchange'];
const propertyTypes = ['House', 'Bungalow', 'Villa', 'Multiplex', 'Land', 'Apartment', 'Penthouse', 'Commercial Space', 'Shop Space', 'Flat'];
const propertyNatures = ['Residential', 'Semi-Commercial', 'Commercial', 'Industrial', 'Agricultural'];

// Render a selectable guided-form option.
function Choice({ value, selected, onPress }: { value: string; selected: boolean; onPress: () => void }) {
  return <Button variant={selected ? 'tinted' : 'outlined'} accessibilityState={{ selected }} style={[styles.choice, selected && styles.choiceActive]} onPress={onPress}><Text style={selected ? styles.choiceActiveText : styles.choiceText}>{value}</Text></Button>;
}

// Display a labeled text field used by the guided listing steps.
function FormField({ label, value, onChangeText, placeholder, multiline, keyboardType }: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; multiline?: boolean; keyboardType?: 'default' | 'numeric' | 'decimal-pad' }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        style={[styles.input, multiline && styles.multiline]}
        placeholder={placeholder}
        placeholderTextColor="#9aa6a2"
        keyboardType={keyboardType}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
      />
    </View>
  );
}

// Provide a readable value for API errors regardless of the response envelope shape.
function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Please check your connection and try again.';
}

export default function NewProperty() {
  const router = useRouter();
  const [creation, setCreation] = useState<ListingCreationResponse | null>(null);
  const [form, setForm] = useState<Record<string, string | string[]>>({ purpose: 'Sale', type: 'House', types: ['Residential'], title: '', description: '', location: '', locationId: '', bedrooms: '0', bathrooms: '0', floors: '', area: '', landArea: '', facing: '', landFacing: '', roadAccess: '', frontage: '', depth: '', usage: '', zoning: '', topography: '', buildStart: '', buildCompleted: '', priceBasis: 'house-sale-flat', price: '', currency: 'NPR', furnishing: '', onFloor: '' });
  const [locationOptions, setLocationOptions] = useState<ListingLocationOption[]>([]);
  const [locationLoading, setLocationLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [starting, setStarting] = useState(true);
  const [startError, setStartError] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(0);
  const scrollY = useState(() => new Animated.Value(0))[0];
  const requirements = creation?.required ?? [];

  // Initialize the authenticated creation request through the API before the user submits any fields.
  useEffect(() => {
    let mounted = true;
    void initializeGuidedListingCreation().then((response) => {
      if (mounted) setCreation(response);
    }).catch((error) => {
      if (mounted) {
        setStartError(true);
        Alert.alert('Could not start property creation', getErrorMessage(error));
      }
    }).finally(() => {
      if (mounted) setStarting(false);
    });
    return () => { mounted = false; };
  }, []);

  // Update one text value without changing the rest of the current form.
  function setValue(key: string, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  // Toggle one item in a multi-select form field.
  function toggleValue(key: string, value: string) {
    setForm((current) => {
      const selected = Array.isArray(current[key]) ? current[key] as string[] : [];
      return { ...current, [key]: selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value] };
    });
  }

  // Search approved locations as the user enters a place name.
  async function findLocations(query: string) {
    setValue('location', query);
    setValue('locationId', '');
    if (query.trim().length < 2) {
      setLocationOptions([]);
      return;
    }
    setLocationLoading(true);
    try {
      setLocationOptions(await searchListingLocations(query.trim()));
    } catch {
      setLocationOptions([]);
    } finally {
      setLocationLoading(false);
    }
  }

  // Select a location record required by the listing schema.
  function selectLocation(location: ListingLocationOption) {
    setForm((current) => ({ ...current, location: location.title, locationId: location.id }));
    setLocationOptions([]);
  }

  // Submit the currently visible guided step and use the server's requirements for the next step.
  async function continueCreation() {
    if (saving) return;
    if (requirements.some(({ key }) => key === 'types') && (form.types as string[]).length === 0) {
      Alert.alert('Choose a property nature', 'Select at least one property nature to continue.');
      return;
    }
    if (requirements.some(({ key }) => key === 'location') && !String(form.locationId).trim()) {
      Alert.alert('Select a location', 'Choose a matching location from the suggestions.');
      return;
    }
    if (requirements.some(({ key }) => key === 'pricing.listed') && (!String(form.price).trim() || Number(form.price) <= 0)) {
      Alert.alert('Add a price', 'Enter the asking price to continue.');
      return;
    }
    setSaving(true);
    try {
      if (!creation) throw new Error('Property creation has not been initialized.');
      const payload = buildGuidedPatch(requirements, form);
      const result = await updateGuidedListingCreation(creation.creationId, payload, creation.step);
      setCreation(result);
      if (result.complete || result.stage === 'ready_for_review') {
        Alert.alert('Property submitted', 'Your property details are ready for review.', [{ text: 'Done', onPress: () => router.replace('/(tabs)/profile') }]);
      }
    } catch (error) {
      Alert.alert('Could not save property', getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  const stepTitles = ['Basic information', 'Property specifics', 'Location details', 'Listing details', 'Listing title and description'];
  const currentTitle = creation?.stage === 'ready_for_review' ? 'Ready for review' : stepTitles[(creation?.step ?? 1) - 1];
  const progress = creation?.stage === 'ready_for_review' ? 1 : (creation?.step ?? 1) / 5;

  return <SafeAreaView style={styles.page} edges={['top']}><StatusBar style="dark" /><HeaderFloating scrollY={scrollY} headerHeight={headerHeight}><Text name="title2" style={styles.floatingTitle}>Create a listing</Text></HeaderFloating><KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: false })} scrollEventThrottle={100}>
    <HeaderStatic onHeightChange={setHeaderHeight} style={styles.pageHeader}><Button variant="outlined" style={styles.backButton} accessibilityLabel="Go back" onPress={() => router.back()}><Text style={styles.backLabel}>‹ Back</Text></Button></HeaderStatic>
    <View style={styles.stepRow}><Text style={styles.stepText}>{creation?.stage === 'ready_for_review' ? 'READY FOR REVIEW' : `STEP ${creation?.step ?? 1}`}</Text><Text style={styles.stepHint}>{currentTitle}</Text></View>
    <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${progress * 100}%` }]} /></View>
    <Text name="pageTitle" style={styles.title}>{creation?.stage === 'ready_for_review' ? 'Your property is ready' : 'What are you posting?'}</Text>
    <Text name="requirementsCardSubtitle" style={styles.intro}>{creation?.stage === 'ready_for_review' ? 'Your property details have been submitted for review.' : creation?.step === 1 ? 'Choose the listing purpose, property type, and property nature.' : creation?.step === 2 ? 'Enter the size, orientation, access, and other property specifics.' : creation?.step === 3 ? 'Choose the property location.' : creation?.step === 4 ? 'Complete room, pricing, and remaining listing details.' : 'Add the public listing title and description.'}</Text>
    <View style={styles.card}>
      {starting ? <ActivityIndicator color="#557d54" /> : startError ? <Button variant="outlined" style={styles.button} onPress={() => router.replace('/listings/new')}><Text style={styles.choiceText}>Try again</Text></Button> : creation?.stage === 'ready_for_review' ? <Text style={styles.intro}>Your listing is waiting for review.</Text> : <GuidedFields requirements={requirements} form={form} setValue={setValue} toggleValue={toggleValue} findLocations={findLocations} locationOptions={locationOptions} locationLoading={locationLoading} selectLocation={selectLocation} />}
      {!starting && !startError && creation?.stage !== 'ready_for_review' && <Button variant="solid" style={styles.button} disabled={saving} onPress={() => void continueCreation()}>{saving ? <ActivityIndicator color="#d8f36a" /> : <><Text style={styles.buttonText}>Continue</Text><BaseIcon name="arrow-left" rotation={180} size={15} color="#d8f36a" /></>}</Button>}
    </View>
  </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}

// Build only the currently requested fields so incremental updates preserve earlier answers.
function buildGuidedPatch(requirements: ListingCreationRequirement[], form: Record<string, string | string[]>): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const { key, type } of requirements) {
    if (key === 'purpose') {
      patch.purpose = form.purpose;
    } else if (key === 'type') {
      patch.category = form.type;
    } else if (key === 'types') {
      patch.types = form.types;
    } else if (key === 'title' || key === 'description') {
      patch[key] = form[key];
    } else if (key === 'location') {
      patch.location = form.location;
      patch.locationId = form.locationId;
    } else if (key === 'pricing') {
      patch.pricing = { currency: form.currency || 'NPR', basis: form.priceBasis, basisPrices: { [String(form.priceBasis)]: Number(form.price) }, priceDisplayMode: 'show-price' };
    } else if (key === 'pricing.basis') {
      patch['pricing.basis'] = form.priceBasis;
    } else if (key === 'pricing.listed') {
      patch['pricing.basisPrices'] = { [String(form.priceBasis)]: Number(form.price) };
    } else if (key === 'area') {
      if (String(form.area).trim()) patch.area = { sqft: Number(form.area) };
    } else if (key === 'landDetails.area') {
      if (String(form.landArea).trim()) patch[key] = { sqft: Number(form.landArea) };
    } else if (key === 'facing') {
      if (form.facing) patch.facing = form.facing;
    } else if (key === 'landDetails.facing') {
      if (form.landFacing) patch[key] = form.landFacing;
    } else if (key === 'apartmentDetails.furnishing') {
      if (form.furnishing) patch[key] = form.furnishing;
    } else if (key === 'apartmentDetails.onFloor') {
      if (String(form.onFloor).trim()) patch[key] = Number(form.onFloor);
    } else if (type === 'number') {
      const value = key === 'landDetails.frontage' ? form.frontage : key === 'landDetails.depth' ? form.depth : form[key];
      if (String(value ?? '').trim()) patch[key] = Number(value);
    } else if (type === 'array') {
      patch[key] = Array.isArray(form[key]) ? form[key] : [];
    } else if (type === 'enum') {
      const value = key === 'landDetails.usage' ? form.usage : key === 'landDetails.zoning' ? form.zoning : key === 'landDetails.topography' ? form.topography : form[key];
      if (typeof value === 'string' && value) patch[key] = value;
    } else if (typeof form[key] === 'string' && form[key].trim()) {
      patch[key] = String(form[key]).trim();
    }
  }
  return patch;
}

// Render fields from the server's current required descriptor list.
function GuidedFields({ requirements, form, setValue, toggleValue, findLocations, locationOptions, locationLoading, selectLocation }: { requirements: ListingCreationRequirement[]; form: Record<string, string | string[]>; setValue: (key: string, value: string) => void; toggleValue: (key: string, value: string) => void; findLocations: (query: string) => void; locationOptions: ListingLocationOption[]; locationLoading: boolean; selectLocation: (location: ListingLocationOption) => void }) {
  return <>{requirements.map(({ key, type, options }) => {
    if (key === 'types') return <View key={key}><Text style={styles.label}>Property nature</Text><View style={styles.choices}>{(options ?? propertyNatures).map((value) => <Choice key={value} value={value} selected={(form.types as string[]).includes(value)} onPress={() => toggleValue('types', value)} />)}</View></View>;
    if (key === 'purpose') return <View key={key}><Text style={styles.label}>I want to</Text><View style={styles.choices}>{(options ?? purposes).map((value) => <Choice key={value} value={value} selected={form.purpose === value} onPress={() => setValue('purpose', value)} />)}</View></View>;
    if (key === 'type') return <View key={key}><Text style={styles.label}>Property type</Text><View style={styles.choices}>{(options ?? propertyTypes).map((value) => <Choice key={value} value={value} selected={form.type === value} onPress={() => setValue('type', value)} />)}</View></View>;
    if (key === 'title') return <FormField key={key} label="Listing title" value={String(form.title)} onChangeText={(value) => setValue(key, value)} placeholder="e.g. Bright family home in Lalitpur" />;
    if (key === 'description') return <FormField key={key} label="Description" value={String(form.description)} onChangeText={(value) => setValue(key, value)} placeholder="Describe the property and its highlights" multiline />;
    if (key === 'location') return <View key={key}><FormField label="Location" value={String(form.location)} onChangeText={findLocations} placeholder="Search city, district, or municipality" />{locationLoading && <ActivityIndicator color="#557d54" style={styles.locationLoader} />}{locationOptions.map((location) => <Button key={location.id} variant="outlined" style={styles.locationOption} onPress={() => selectLocation(location)}><Text style={styles.locationOptionText}>{location.title}{location.parent?.title ? `, ${location.parent.title}` : ''}</Text></Button>)}</View>;
    if (key === 'landDetails.area') return <FormField key={key} label="Land area (sq ft)" value={String(form.landArea)} onChangeText={(value) => setValue('landArea', value)} placeholder="Enter land area" keyboardType="decimal-pad" />;
    if (key === 'area') return <FormField key={key} label={form.type === 'House' || ['Bungalow', 'Villa', 'Multiplex', 'Commercial Space', 'Shop Space', 'Flat'].includes(String(form.type)) ? 'House area (sq ft)' : 'Total area (sq ft)'} value={String(form.area)} onChangeText={(value) => setValue('area', value)} placeholder="Enter area" keyboardType="decimal-pad" />;
    if (key === 'facing' || key === 'landDetails.facing' || (type === 'enum' && !key.startsWith('pricing'))) {
      const formKey = key === 'landDetails.facing' ? 'landFacing' : key === 'facing' ? 'facing' : key === 'landDetails.usage' ? 'usage' : key === 'landDetails.zoning' ? 'zoning' : key === 'landDetails.topography' ? 'topography' : key;
      return <View key={key}><Text style={styles.label}>{key === 'facing' ? 'House facing' : key === 'landDetails.facing' ? 'Land facing' : formatOption(key)}</Text><View style={styles.choices}>{(options ?? []).map((value) => <Choice key={value} value={value} selected={form[formKey] === value} onPress={() => setValue(formKey, value)} />)}</View></View>;
    }
    if (key === 'apartmentDetails.furnishing') return <View key={key}><Text style={styles.label}>Furnishing</Text><View style={styles.choices}>{(options ?? []).map((value) => <Choice key={value} value={value} selected={form.furnishing === value} onPress={() => setValue('furnishing', value)} />)}</View></View>;
    if (key === 'landDetails.frontage' || key === 'landDetails.depth' || key === 'roadAccess' || key === 'floors' || key === 'buildStart' || key === 'buildCompleted' || key === 'apartmentDetails.onFloor') {
      const formKey = key === 'landDetails.frontage' ? 'frontage' : key === 'landDetails.depth' ? 'depth' : key === 'apartmentDetails.onFloor' ? 'onFloor' : key;
      const label = key === 'landDetails.frontage' ? 'Frontage (ft)' : key === 'landDetails.depth' ? 'Depth (ft)' : key === 'roadAccess' ? 'Road access width (m)' : formatOption(key);
      return <FormField key={key} label={label} value={String(form[formKey] ?? '')} onChangeText={(value) => setValue(formKey, value)} placeholder="Enter a number" keyboardType="decimal-pad" />;
    }
    if (key.startsWith('pricing')) {
      if (key === 'pricing.basis') return <View key={key}><Text style={styles.label}>Price basis</Text><View style={styles.choices}>{(options ?? []).map((value) => <Choice key={value} value={formatOption(value)} selected={form.priceBasis === value} onPress={() => setValue('priceBasis', value)} />)}</View></View>;
      if (key === 'pricing.listed') return <FormField key={key} label="Asking price (NPR)" value={String(form.price)} onChangeText={(value) => setValue('price', value)} placeholder="Enter amount" keyboardType="numeric" />;
      return <FormField key={key} label="Price" value={String(form.price)} onChangeText={(value) => setValue('price', value)} placeholder="Enter amount" keyboardType="numeric" />;
    }
    if (type === 'number') return <FormField key={key} label={formatOption(key)} value={String(form[key] ?? '')} onChangeText={(value) => setValue(key, value)} placeholder="Enter a number" keyboardType="numeric" />;
    return <FormField key={key} label={formatOption(key)} value={String(form[key] ?? '')} onChangeText={(value) => setValue(key, value)} placeholder={`Enter ${formatOption(key).toLowerCase()}`} />;
  })}</>;
}

// Make schema keys and enum values readable in labels.
function formatOption(value: string): string {
  return value.replace(/[._-]+/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase());
}

const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: '#ffffff' }, keyboard: { flex: 1 }, content: { padding: theme.spacing.space20, paddingTop: 0, paddingBottom: theme.spacing.space50 }, pageHeader: { marginHorizontal: -theme.spacing.space20, paddingTop: theme.spacing.space72, paddingHorizontal: theme.spacing.space20, paddingBottom: theme.spacing.space16 }, backButton: { minHeight: 44, paddingHorizontal: theme.spacing.space10, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space6 }, backLabel: { color: '#173d35' }, pageTitle: { marginTop: theme.spacing.space12 }, floatingTitle: { color: '#173d35' }, stepRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: theme.spacing.space7 }, stepText: { color: '#658b4f', fontSize: 11, letterSpacing: 1.5, fontWeight: '800' }, stepHint: { color: '#9aa6a2', fontSize: 11 }, progressTrack: { height: 5, backgroundColor: '#e1e9e4', borderRadius: 3, marginTop: theme.spacing.space10, marginBottom: theme.spacing.space28, overflow: 'hidden' }, progressFill: { height: 5, backgroundColor: '#87a873', borderRadius: 3 }, title: { marginTop: theme.spacing.space8 }, intro: { marginTop: headingDescriptionGap }, card: { backgroundColor: '#fff', borderRadius: 16, padding: theme.spacing.space16, marginTop: theme.spacing.space24 }, label: { color: '#173d35', fontSize: 13, fontWeight: '800', marginBottom: theme.spacing.space9 }, field: { marginBottom: theme.spacing.space14 }, input: { minHeight: 48, borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 10, paddingHorizontal: theme.spacing.space13, color: '#173d35' }, multiline: { minHeight: 110, paddingTop: theme.spacing.space12 }, locationLoader: { marginBottom: theme.spacing.space10 }, locationOption: { padding: theme.spacing.space10, alignItems: 'flex-start', marginBottom: theme.spacing.space6 }, locationOptionText: { color: '#42604b' }, typeLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, multiHint: { color: '#9aa6a2', fontSize: 11, marginBottom: theme.spacing.space9 }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.space10, marginBottom: theme.spacing.space20 }, choices: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.space8, marginBottom: theme.spacing.space20 }, choice: { borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 999, paddingHorizontal: theme.spacing.space13, paddingVertical: theme.spacing.space10 }, choiceActive: { backgroundColor: '#eaf2e3', borderColor: '#a9c59d' }, choiceText: { color: '#71817b', fontSize: 12, fontWeight: '700' }, choiceActiveText: { color: '#42604b', fontSize: 12, fontWeight: '800' }, button: { backgroundColor: '#173d35', borderRadius: 12, paddingVertical: theme.spacing.space15, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: theme.spacing.space8 }, buttonText: { color: '#d8f36a', fontSize: 14, fontWeight: '800' } });
