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
function FormField({ label, value, onChangeText, placeholder, multiline, keyboardType, formatHint }: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; multiline?: boolean; keyboardType?: 'default' | 'numeric' | 'decimal-pad'; formatHint?: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {formatHint && <Text style={styles.formatHint}>{formatHint}</Text>}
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
  const [form, setForm] = useState<Record<string, string | string[]>>({ purpose: 'Sale', propertyType: 'House', propertyNature: ['Residential'], title: '', description: '', location: '', locationId: '', bedrooms: '0', bathrooms: '0', floors: '', houseArea: '', propertyArea: '', landArea: '', houseFacing: '', propertyFacing: '', landFacing: '', roadAccess: '', landFrontage: '', landDepth: '', landUsage: '', landZoning: '', landTopography: '', buildingStarted: '', buildingCompleted: '', priceBasis: 'house-sale-flat', askingPrice: '', currency: 'NPR', furnishing: '', onFloor: '' });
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
    if (requirements.some(({ fieldCode }) => fieldCode === 'propertyNature') && (form.propertyNature as string[]).length === 0) {
      Alert.alert('Choose a property nature', 'Select at least one property nature to continue.');
      return;
    }
    if (requirements.some(({ fieldCode }) => fieldCode === 'location') && !String(form.locationId).trim()) {
      Alert.alert('Select a location', 'Choose a matching location from the suggestions.');
      return;
    }
    if (requirements.some(({ fieldCode }) => fieldCode === 'askingPrice') && (!String(form.askingPrice).trim() || Number(form.askingPrice) <= 0)) {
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
  for (const requirement of requirements) {
    const { key, type } = requirement;
    const fieldCode = requirement.fieldCode ?? key;
    if (key === 'purpose') {
      patch[fieldCode] = form.purpose;
    } else if (key === 'type') {
      patch[fieldCode] = form.propertyType;
    } else if (key === 'types') {
      patch[fieldCode] = form.propertyNature;
    } else if (key === 'title' || key === 'description') {
      patch[fieldCode] = form[fieldCode];
    } else if (key === 'location') {
      patch[fieldCode] = form[fieldCode];
      patch.locationId = form.locationId;
    } else if (key === 'pricing.basis') {
      patch[fieldCode] = form.priceBasis;
    } else if (key === 'pricing.listed') {
      patch[fieldCode] = Number(form.askingPrice);
    } else if (key === 'area') {
      if (String(form[fieldCode] ?? '').trim()) patch[fieldCode] = { sqft: Number(form[fieldCode]) };
    } else if (key === 'landDetails.area') {
      if (String(form[fieldCode] ?? '').trim()) patch[fieldCode] = { sqft: Number(form[fieldCode]) };
    } else if (key === 'facing') {
      if (form[fieldCode]) patch[fieldCode] = form[fieldCode];
    } else if (key === 'landDetails.facing') {
      if (form[fieldCode]) patch[fieldCode] = form[fieldCode];
    } else if (key === 'apartmentDetails.furnishing') {
      if (form[fieldCode]) patch[fieldCode] = form[fieldCode];
    } else if (key === 'apartmentDetails.onFloor') {
      if (String(form[fieldCode] ?? '').trim()) patch[fieldCode] = Number(form[fieldCode]);
    } else if (type === 'boolean') {
      patch[fieldCode] = form[fieldCode] === 'true';
    } else if (type === 'number' || type === 'int') {
      const value = form[fieldCode];
      if (String(value ?? '').trim()) patch[fieldCode] = Number(value);
    } else if (type === 'array') {
      patch[fieldCode] = Array.isArray(form[fieldCode]) ? form[fieldCode] : [];
    } else if (type === 'enum') {
      const value = form[fieldCode];
      if (typeof value === 'string' && value) patch[fieldCode] = value;
    } else if (typeof form[fieldCode] === 'string' && form[fieldCode].trim()) {
      patch[fieldCode] = String(form[fieldCode]).trim();
    }
  }
  return patch;
}

// Render fields from the server's current required descriptor list.
function GuidedFields({ requirements, form, setValue, toggleValue, findLocations, locationOptions, locationLoading, selectLocation }: { requirements: ListingCreationRequirement[]; form: Record<string, string | string[]>; setValue: (key: string, value: string) => void; toggleValue: (key: string, value: string) => void; findLocations: (query: string) => void; locationOptions: ListingLocationOption[]; locationLoading: boolean; selectLocation: (location: ListingLocationOption) => void }) {
  return <>{requirements.map((requirement, index) => <View key={requirement.key}>
    {requirement.section && (index === 0 || requirements[index - 1].section !== requirement.section) && <Text style={styles.sectionTitle}>{requirement.section}</Text>}
    <GuidedField requirement={requirement} form={form} setValue={setValue} toggleValue={toggleValue} findLocations={findLocations} locationOptions={locationOptions} locationLoading={locationLoading} selectLocation={selectLocation} />
  </View>)}</>;
}

// Render one API-described listing field using its storage key, display title, and value type.
function GuidedField({ requirement, form, setValue, toggleValue, findLocations, locationOptions, locationLoading, selectLocation }: { requirement: ListingCreationRequirement; form: Record<string, string | string[]>; setValue: (key: string, value: string) => void; toggleValue: (key: string, value: string) => void; findLocations: (query: string) => void; locationOptions: ListingLocationOption[]; locationLoading: boolean; selectLocation: (location: ListingLocationOption) => void }) {
  const { key, type, options } = requirement;
  const fieldCode = requirement.fieldCode ?? key;
  const title = requirement.title ?? formatOption(key);
  return (() => {
    if (key === 'types') return <View key={key}><Text style={styles.label}>{title}</Text><View style={styles.choices}>{(options ?? propertyNatures).map((value) => <Choice key={value} value={value} selected={(form[fieldCode] as string[]).includes(value)} onPress={() => toggleValue(fieldCode, value)} />)}</View></View>;
    if (key === 'purpose') return <View key={key}><Text style={styles.label}>{title}</Text><View style={styles.choices}>{(options ?? purposes).map((value) => <Choice key={value} value={value} selected={form[fieldCode] === value} onPress={() => setValue(fieldCode, value)} />)}</View></View>;
    if (key === 'type') return <View key={key}><Text style={styles.label}>{title}</Text><View style={styles.choices}>{(options ?? propertyTypes).map((value) => <Choice key={value} value={value} selected={form[fieldCode] === value} onPress={() => setValue(fieldCode, value)} />)}</View></View>;
    if (key === 'title') return <FormField key={key} label={title} value={String(form.title)} onChangeText={(value) => setValue(key, value)} placeholder="e.g. Bright family home in Lalitpur" />;
    if (key === 'description') return <FormField key={key} label={title} value={String(form.description)} onChangeText={(value) => setValue(key, value)} placeholder="Describe the property and its highlights" multiline />;
    if (type === 'boolean') return <View key={key}><Text style={styles.label}>{title}</Text><View style={styles.choices}>{['true', 'false'].map((value) => <Choice key={value} value={value === 'true' ? 'Yes' : 'No'} selected={form[fieldCode] === value} onPress={() => setValue(fieldCode, value)} />)}</View></View>;
    if (key === 'location') return <View key={key}><FormField label={title} value={String(form[fieldCode])} onChangeText={findLocations} placeholder="Search city, district, or municipality" formatHint={requirement.unit} />{locationLoading && <ActivityIndicator color="#557d54" style={styles.locationLoader} />}{locationOptions.map((location) => <Button key={location.id} variant="outlined" style={styles.locationOption} onPress={() => selectLocation(location)}><Text style={styles.locationOptionText}>{location.title}{location.parent?.title ? `, ${location.parent.title}` : ''}</Text></Button>)}</View>;
    if (key === 'landDetails.area' || key === 'area') return <FormField key={key} label={title} value={String(form[fieldCode] ?? '')} onChangeText={(value) => setValue(fieldCode, value)} placeholder={type === 'date' ? 'YYYY-MM-DD' : type === 'datetime' ? 'YYYY-MM-DDTHH:mm' : 'Enter area'} keyboardType={type === 'int' ? 'numeric' : type === 'number' ? 'decimal-pad' : 'default'} formatHint={requirement.unit} />;
    if (key === 'facing' || key === 'landDetails.facing' || (type === 'enum' && !key.startsWith('pricing'))) {
      return <View key={key}><Text style={styles.label}>{title}</Text><View style={styles.choices}>{(options ?? []).map((value) => <Choice key={value} value={value} selected={form[fieldCode] === value} onPress={() => setValue(fieldCode, value)} />)}</View></View>;
    }
    if (key === 'apartmentDetails.furnishing') return <View key={key}><Text style={styles.label}>{title}</Text><View style={styles.choices}>{(options ?? []).map((value) => <Choice key={value} value={value} selected={form[fieldCode] === value} onPress={() => setValue(fieldCode, value)} />)}</View></View>;
    if (key === 'landDetails.frontage' || key === 'landDetails.depth' || key === 'roadAccess' || key === 'floors' || key === 'buildStart' || key === 'buildCompleted' || key === 'apartmentDetails.onFloor') {
      return <FormField key={key} label={title} value={String(form[fieldCode] ?? '')} onChangeText={(value) => setValue(fieldCode, value)} placeholder={type === 'date' ? 'YYYY-MM-DD' : type === 'datetime' ? 'YYYY-MM-DDTHH:mm' : 'Enter a number'} keyboardType={type === 'int' ? 'numeric' : type === 'number' ? 'decimal-pad' : 'default'} formatHint={requirement.unit} />;
    }
    if (key.startsWith('pricing')) {
      if (key === 'pricing.basis') return <View key={key}><Text style={styles.label}>{title}</Text><View style={styles.choices}>{(options ?? []).map((value) => <Choice key={value} value={formatOption(value)} selected={form[fieldCode] === value} onPress={() => setValue(fieldCode, value)} />)}</View></View>;
      if (key === 'pricing.listed') return <FormField key={key} label={title} value={String(form[fieldCode])} onChangeText={(value) => setValue(fieldCode, value)} placeholder="Enter amount" keyboardType="numeric" formatHint={requirement.unit} />;
      return <FormField key={key} label="Price" value={String(form.price)} onChangeText={(value) => setValue('price', value)} placeholder="Enter amount" keyboardType="numeric" />;
    }
    if (type === 'number' || type === 'int') return <FormField key={key} label={title} value={String(form[fieldCode] ?? '')} onChangeText={(value) => setValue(fieldCode, value)} placeholder="Enter a number" keyboardType={type === 'int' ? 'numeric' : 'decimal-pad'} formatHint={requirement.unit} />;
    return <FormField key={key} label={title} value={String(form[fieldCode] ?? '')} onChangeText={(value) => setValue(fieldCode, value)} placeholder={type === 'date' ? 'YYYY-MM-DD' : type === 'datetime' ? 'YYYY-MM-DDTHH:mm' : `Enter ${title.toLowerCase()}`} formatHint={requirement.unit} />;
  })();
}

// Make schema keys and enum values readable in labels.
function formatOption(value: string): string {
  return value.replace(/[._-]+/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase());
}

const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: '#ffffff' }, keyboard: { flex: 1 }, content: { padding: theme.spacing.space20, paddingTop: 0, paddingBottom: theme.spacing.space50 }, pageHeader: { marginHorizontal: -theme.spacing.space20, paddingTop: theme.spacing.space72, paddingHorizontal: theme.spacing.space20, paddingBottom: theme.spacing.space16 }, backButton: { minHeight: 44, paddingHorizontal: theme.spacing.space10, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space6 }, backLabel: { color: '#173d35' }, pageTitle: { marginTop: theme.spacing.space12 }, floatingTitle: { color: '#173d35' }, stepRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: theme.spacing.space7 }, stepText: { color: '#658b4f', fontSize: 11, letterSpacing: 1.5, fontWeight: '800' }, stepHint: { color: '#9aa6a2', fontSize: 11 }, progressTrack: { height: 5, backgroundColor: '#e1e9e4', borderRadius: 3, marginTop: theme.spacing.space10, marginBottom: theme.spacing.space28, overflow: 'hidden' }, progressFill: { height: 5, backgroundColor: '#87a873', borderRadius: 3 }, title: { marginTop: theme.spacing.space8 }, intro: { marginTop: headingDescriptionGap }, card: { backgroundColor: '#fff', borderRadius: 16, padding: theme.spacing.space16, marginTop: theme.spacing.space24 }, sectionTitle: { color: '#557d54', fontSize: 12, fontWeight: '800', letterSpacing: 0.7, marginTop: theme.spacing.space8, marginBottom: theme.spacing.space10, textTransform: 'uppercase' }, formatHint: { color: '#71817b', fontSize: 11, marginTop: -theme.spacing.space6, marginBottom: theme.spacing.space6 }, label: { color: '#173d35', fontSize: 13, fontWeight: '800', marginBottom: theme.spacing.space9 }, field: { marginBottom: theme.spacing.space14 }, input: { minHeight: 48, borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 10, paddingHorizontal: theme.spacing.space13, color: '#173d35' }, multiline: { minHeight: 110, paddingTop: theme.spacing.space12 }, locationLoader: { marginBottom: theme.spacing.space10 }, locationOption: { padding: theme.spacing.space10, alignItems: 'flex-start', marginBottom: theme.spacing.space6 }, locationOptionText: { color: '#42604b' }, typeLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, multiHint: { color: '#9aa6a2', fontSize: 11, marginBottom: theme.spacing.space9 }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.space10, marginBottom: theme.spacing.space20 }, choices: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.space8, marginBottom: theme.spacing.space20 }, choice: { borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 999, paddingHorizontal: theme.spacing.space13, paddingVertical: theme.spacing.space10 }, choiceActive: { backgroundColor: '#eaf2e3', borderColor: '#a9c59d' }, choiceText: { color: '#71817b', fontSize: 12, fontWeight: '700' }, choiceActiveText: { color: '#42604b', fontSize: 12, fontWeight: '800' }, button: { backgroundColor: '#173d35', borderRadius: 12, paddingVertical: theme.spacing.space15, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: theme.spacing.space8 }, buttonText: { color: '#d8f36a', fontSize: 14, fontWeight: '800' } });
