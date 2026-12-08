import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityIndicator, Alert, Animated, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Text } from '@neup/components/ui/text';
import { AppButton as Button } from '@/components/elements/app-button';
import theme from '@base/theme.json';
import { BaseIcon } from '@/components/elements/base-icon';
import { initializeGuidedListingCreation, searchListingLocations, updateGuidedListingCreation, type ListingCreationRequirement, type ListingCreationResponse, type ListingLocationOption } from '@/data/listings';
import { HeaderFloating, HeaderStatic } from '@neup/components/ui/header';

const headingDescriptionGap = theme.spacing.headingDescriptionGap;
const purposes = ['Sale', 'Rent', 'Lease', 'Exchange'];
const propertyTypes = ['House', 'Bungalow', 'Villa', 'Multiplex', 'Land', 'Apartment', 'Penthouse', 'Commercial Space', 'Shop Space', 'Flat'];
const propertyNatures = ['Residential', 'Semi-Commercial', 'Commercial', 'Industrial', 'Agricultural'];
const calendarMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Validate a typed or calendar-selected date and convert it to the API's compact numeric format.
function normalizeCalendarValue(value: string, format: 'date.yyyy' | 'date.yyyymm' | 'date.yyyymmdd'): string | null {
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value.trim());
  const compactMatch = /^(\d{4}|\d{6}|\d{8})$/.exec(value.trim());
  const digits = match ? `${match[1]}${match[2] ?? ''}${match[3] ?? ''}` : compactMatch?.[1];
  if (!digits || digits.length < 4) return null;
  const year = Number(digits.slice(0, 4));
  const month = digits.length >= 6 ? Number(digits.slice(4, 6)) : undefined;
  const day = digits.length >= 8 ? Number(digits.slice(6, 8)) : undefined;
  if (month !== undefined && (month < 1 || month > 12)) return null;
  if (day !== undefined && (day < 1 || day > new Date(year, month!, 0).getDate())) return null;
  const requiredLength = format === 'date.yyyy' ? 4 : format === 'date.yyyymm' ? 6 : 8;
  if (digits.length < requiredLength) return null;
  return digits.slice(0, requiredLength);
}

// Accept a real calendar date in YYYY-MM-DD format without modifying the user's text while editing.
function isValidDateString(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return month >= 1 && month <= 12 && day >= 1 && day <= new Date(year, month, 0).getDate();
}

// Read integer or decimal precision from an API field type such as int(10) or decimal(10,2).
function getNumericConstraints(type: string): { kind: 'int' | 'decimal'; precision: number; scale: number } | null {
  const integerMatch = /^int\((\d+)\)$/.exec(type);
  if (integerMatch) return { kind: 'int', precision: Number(integerMatch[1]), scale: 0 };
  const decimalMatch = /^decimal\((\d+),(\d+)\)$/.exec(type);
  if (decimalMatch) return { kind: 'decimal', precision: Number(decimalMatch[1]), scale: Number(decimalMatch[2]) };
  return null;
}

// Return whether a typed numeric value fits the field's declared digit precision and scale.
function isValidNumericValue(value: string, type: string): boolean {
  const constraints = getNumericConstraints(type);
  if (!constraints) return false;
  if (constraints.precision < 1 || (constraints.kind === 'decimal' && (constraints.scale < 0 || constraints.scale >= constraints.precision))) return false;
  const pattern = constraints.kind === 'int' ? /^\d+$/ : /^\d+(?:\.\d+)?$/;
  if (!pattern.test(value)) return false;
  const [whole, fraction = ''] = value.split('.');
  const integerLimit = constraints.kind === 'int' ? constraints.precision : constraints.precision - constraints.scale;
  return whole.length <= integerLimit && fraction.length <= constraints.scale;
}

// Show a calendar that drills from year to month to day according to the requested precision.
function CalendarField({ label, value, format, onChange }: { label: string; value: string; format: 'date.yyyy' | 'date.yyyymm' | 'date.yyyymmdd' | 'date.string' | 'datetime'; onChange: (value: string) => void }) {
  const now = new Date();
  const [visible, setVisible] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [hasBlurred, setHasBlurred] = useState(false);
  const [year, setYear] = useState(now.getFullYear());
  const [yearRangeStart, setYearRangeStart] = useState(now.getFullYear() - 5);
  const [month, setMonth] = useState(now.getMonth());
  const [calendarStep, setCalendarStep] = useState<'year' | 'month' | 'day'>('year');
  const formattedValue = value;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekday = new Date(year, month, 1).getDay();

  // Open the calendar with its current value selected when one exists.
  function openCalendar() {
    const digits = value.replace(/\D/g, '');
    const selectedYear = digits.length >= 4 ? Number(digits.slice(0, 4)) : now.getFullYear();
    setYear(selectedYear);
    setYearRangeStart(selectedYear - 5);
    setMonth(digits.length >= 6 ? Number(digits.slice(4, 6)) - 1 : now.getMonth());
    setCalendarStep('year');
    setVisible(true);
  }

  // Finish selection at the precision required by the field.
  function selectDate(day?: number, selectedYear = year, selectedMonth = month) {
    const yearText = String(selectedYear).padStart(4, '0');
    const monthText = String(selectedMonth + 1).padStart(2, '0');
    const dayText = day === undefined ? '' : String(day).padStart(2, '0');
    const selectedDate = format === 'date.yyyy' ? yearText : format === 'date.yyyymm' ? `${yearText}-${monthText}` : `${yearText}-${monthText}-${dayText}`;
    onChange(format === 'datetime' ? `${yearText}-${monthText}-${dayText}T00:00` : selectedDate);
    setVisible(false);
  }

  // Advance from year to month or day, skipping levels the field does not need.
  function chooseYear(selectedYear: number) {
    setYear(selectedYear);
    if (format === 'date.yyyy') selectDate(undefined, selectedYear);
    else setCalendarStep('month');
  }

  // Advance from month to day, or finish for year-month fields.
  function chooseMonth(selectedMonth: number) {
    setMonth(selectedMonth);
    if (format === 'date.yyyymm') selectDate(undefined, year, selectedMonth);
    else setCalendarStep('day');
  }

  // Move one month while keeping the displayed year in sync at year boundaries.
  function moveMonth(offset: number) {
    const nextDate = new Date(year, month + offset, 1);
    setYear(nextDate.getFullYear());
    setMonth(nextDate.getMonth());
  }

  return <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <View style={styles.calendarInput}>
      <TextInput value={formattedValue} onChangeText={onChange} onFocus={() => setIsFocused(true)} onBlur={() => { setIsFocused(false); setHasBlurred(true); }} style={styles.calendarTextInput} placeholder={format === 'datetime' ? 'YYYY-MM-DDTHH:mm' : 'YYYY-MM-DD'} placeholderTextColor="#9aa6a2" keyboardType="numbers-and-punctuation" accessibilityLabel={`${label}, enter as ${format === 'datetime' ? 'YYYY-MM-DDTHH:mm' : 'YYYY-MM-DD'}`} />
      <Pressable accessibilityRole="button" accessibilityLabel={`Choose ${label} from calendar`} onPress={openCalendar} style={styles.calendarIconButton}><Text style={styles.calendarIcon}>▦</Text></Pressable>
    </View>
    {format === 'date.string' && hasBlurred && !isFocused && value.trim() && !isValidDateString(value) && <Text style={styles.dateError}>Enter a valid date in YYYY-MM-DD format.</Text>}
    <Modal transparent visible={visible} animationType="fade" onRequestClose={() => setVisible(false)}>
      <View style={styles.calendarBackdrop}>
        <Pressable accessibilityLabel="Close calendar" style={StyleSheet.absoluteFill} onPress={() => setVisible(false)} />
        <View style={styles.calendarSheet}>
          <View style={styles.calendarHandle} />
          <View style={styles.calendarHeader}>
            {calendarStep === 'year' && <Pressable accessibilityRole="button" onPress={() => setYearRangeStart((current) => current - 12)} style={styles.calendarNav}><Text style={styles.calendarNavText}>‹</Text></Pressable>}
            {calendarStep === 'month' && <Pressable accessibilityRole="button" onPress={() => setCalendarStep('year')} style={styles.calendarNav}><Text style={styles.calendarNavText}>‹</Text></Pressable>}
            {calendarStep === 'day' && <Pressable accessibilityRole="button" onPress={() => setCalendarStep('month')} style={styles.calendarNav}><Text style={styles.calendarNavText}>‹</Text></Pressable>}
            <Text style={styles.calendarHeading}>{calendarStep === 'year' ? `${yearRangeStart} – ${yearRangeStart + 11}` : calendarStep === 'month' ? `Choose month · ${year}` : `${calendarMonths[month]} ${year}`}</Text>
            {calendarStep === 'year' && <Pressable accessibilityRole="button" onPress={() => setYearRangeStart((current) => current + 12)} style={styles.calendarNav}><Text style={styles.calendarNavText}>›</Text></Pressable>}
          </View>
          {calendarStep === 'year' ? <View style={styles.calendarGrid}>{Array.from({ length: 12 }, (_, index) => yearRangeStart + index).map((item) => <Pressable key={item} onPress={() => chooseYear(item)} style={styles.calendarChoice}><Text style={styles.calendarChoiceText}>{item}</Text></Pressable>)}</View> : calendarStep === 'month' ? <View style={styles.calendarGrid}>{calendarMonths.map((item, index) => <Pressable key={item} onPress={() => chooseMonth(index)} style={styles.calendarChoice}><Text style={styles.calendarChoiceText}>{item.slice(0, 3)}</Text></Pressable>)}</View> : <>
            <View style={styles.calendarGrid}>{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((item, index) => <Text key={`${item}-${index}`} style={styles.calendarWeekday}>{item}</Text>)}</View>
            <View style={styles.calendarGrid}>{Array.from({ length: firstWeekday }, (_, index) => <View key={`blank-${index}`} style={styles.calendarDay} />)}{Array.from({ length: daysInMonth }, (_, index) => index + 1).map((day) => <Pressable key={day} onPress={() => selectDate(day)} style={styles.calendarDay}><Text style={styles.calendarChoiceText}>{day}</Text></Pressable>)}</View>
          </>}
          <Pressable onPress={() => setVisible(false)} style={styles.calendarCancel}><Text style={styles.calendarCancelText}>Cancel</Text></Pressable>
        </View>
      </View>
    </Modal>
  </View>;
}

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
  const [form, setForm] = useState<Record<string, string | string[]>>({ purpose: 'Sale', propertyType: 'House', propertyNature: ['Residential'], title: '', description: '', location: '', locationId: '', bedrooms: '0', bathrooms: '0', floors: '', houseArea: '', propertyArea: '', landArea: '', houseFacing: '', propertyFacing: '', landFacing: '', roadAccess: '', landFrontage: '', landDepth: '', landUsage: '', landZoning: '', landTopography: '', buildingStarted: '', buildingCompleted: '', priceBasis: '', askingPrice: '', priceCurrency: 'NPR', furnishing: '', onFloor: '' });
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
    if (requirements.some((requirement) => requirement.format === 'YYYY-MM-DD' && String(form[requirement.fieldCode] ?? '').trim() && !isValidDateString(String(form[requirement.fieldCode])))) {
      Alert.alert('Enter a valid date', 'Use YYYY-MM-DD for the construction end date.');
      return;
    }
    const invalidNumber = requirements.find((requirement) => {
      const value = String(form[requirement.fieldCode] ?? '').trim();
      const isRequired = requirement.type.startsWith('int(') || requirement.type.startsWith('decimal(');
      return isRequired && (!value || !isValidNumericValue(value, requirement.type));
    });
    if (invalidNumber) {
      Alert.alert('Check the number format', `${invalidNumber.title ?? 'This field'} must match ${invalidNumber.type}.`);
      return;
    }
    const invalidDate = requirements.find((requirement) => requirement.type === 'date.yyyy' || requirement.type === 'date.yyyymm' || requirement.type === 'date.yyyymmdd'
      ? normalizeCalendarValue(String(form[requirement.fieldCode] ?? ''), requirement.type) === null
      : false);
    if (invalidDate) {
      Alert.alert('Enter a valid date', 'Use YYYY-MM-DD or choose a date from the calendar.');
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

  const stepTitles = ['Basic information', 'Property specifics', 'Road Access and Type', 'Location details', 'Listing details', 'Listing title and description'];
  const currentTitle = creation?.stage === 'ready_for_review' ? 'Ready for review' : stepTitles[(creation?.step ?? 1) - 1];
  const progress = creation?.stage === 'ready_for_review' ? 1 : (creation?.step ?? 1) / 6;

  return <SafeAreaView style={styles.page} edges={['top']}><StatusBar style="dark" /><HeaderFloating scrollY={scrollY} headerHeight={headerHeight}><Text name="title2" style={styles.floatingTitle}>Create a listing</Text></HeaderFloating><KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: false })} scrollEventThrottle={100}>
    <HeaderStatic onHeightChange={setHeaderHeight} style={styles.pageHeader}><Button variant="outlined" style={styles.backButton} accessibilityLabel="Go back" onPress={() => router.back()}><Text style={styles.backLabel}>‹ Back</Text></Button></HeaderStatic>
    <View style={styles.stepRow}><Text style={styles.stepText}>{creation?.stage === 'ready_for_review' ? 'READY FOR REVIEW' : `STEP ${creation?.step ?? 1}`}</Text><Text style={styles.stepHint}>{currentTitle}</Text></View>
    <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${progress * 100}%` }]} /></View>
    <Text name="pageTitle" style={styles.title}>{creation?.stage === 'ready_for_review' ? 'Your property is ready' : 'What are you posting?'}</Text>
    <Text name="requirementsCardSubtitle" style={styles.intro}>{creation?.stage === 'ready_for_review' ? 'Your property details have been submitted for review.' : creation?.step === 1 ? 'Choose the listing purpose, property type, and property nature.' : creation?.step === 2 ? 'Enter the property areas, facing directions, and construction details.' : creation?.step === 3 ? 'Enter road access and road type.' : creation?.step === 4 ? 'Choose the property location.' : creation?.step === 5 ? 'Complete room, pricing, and remaining listing details.' : 'Add the public listing title and description.'}</Text>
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
    } else if (key === 'pricing.priceCurrency') {
      patch[fieldCode] = form.priceCurrency;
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
    } else if (getNumericConstraints(type)) {
      const value = form[fieldCode];
      if (String(value ?? '').trim()) patch[fieldCode] = Number(value);
    } else if (type === 'date.yyyy' || type === 'date.yyyymm' || type === 'date.yyyymmdd') {
      const value = form[fieldCode];
      if (typeof value === 'string' && value) {
        const normalizedDate = normalizeCalendarValue(value, type);
        if (normalizedDate) patch[fieldCode] = Number(normalizedDate);
      }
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
  const optionLabel = (value: string) => requirement.readAs?.[value] ?? formatOption(value);
  return (() => {
    if (key === 'types') return <View key={key}><Text style={styles.label}>{title}</Text><View style={styles.choices}>{(options ?? propertyNatures).map((value) => <Choice key={value} value={optionLabel(value)} selected={(form[fieldCode] as string[]).includes(value)} onPress={() => toggleValue(fieldCode, value)} />)}</View></View>;
    if (key === 'purpose') return <View key={key}><Text style={styles.label}>{title}</Text><View style={styles.choices}>{(options ?? purposes).map((value) => <Choice key={value} value={optionLabel(value)} selected={form[fieldCode] === value} onPress={() => setValue(fieldCode, value)} />)}</View></View>;
    if (key === 'type') return <View key={key}><Text style={styles.label}>{title}</Text><View style={styles.choices}>{(options ?? propertyTypes).map((value) => <Choice key={value} value={optionLabel(value)} selected={form[fieldCode] === value} onPress={() => setValue(fieldCode, value)} />)}</View></View>;
    if (key === 'title') return <FormField key={key} label={title} value={String(form.title)} onChangeText={(value) => setValue(key, value)} placeholder="e.g. Bright family home in Lalitpur" />;
    if (key === 'description') return <FormField key={key} label={title} value={String(form.description)} onChangeText={(value) => setValue(key, value)} placeholder="Describe the property and its highlights" multiline />;
    if (requirement.format === 'YYYY-MM-DD') return <CalendarField key={key} label={title} value={String(form[fieldCode] ?? '')} format="date.string" onChange={(value) => setValue(fieldCode, value)} />;
    if (type === 'date.yyyy' || type === 'date.yyyymm' || type === 'date.yyyymmdd' || type === 'datetime') return <CalendarField key={key} label={title} value={String(form[fieldCode] ?? '')} format={type} onChange={(value) => setValue(fieldCode, value)} />;
    if (type === 'boolean') return <View key={key}><Text style={styles.label}>{title}</Text><View style={styles.choices}>{['true', 'false'].map((value) => <Choice key={value} value={value === 'true' ? 'Yes' : 'No'} selected={form[fieldCode] === value} onPress={() => setValue(fieldCode, value)} />)}</View></View>;
    if (key === 'location') return <View key={key}><FormField label={title} value={String(form[fieldCode])} onChangeText={findLocations} placeholder="Search city, district, or municipality" />{locationLoading && <ActivityIndicator color="#557d54" style={styles.locationLoader} />}{locationOptions.map((location) => <Button key={location.id} variant="outlined" style={styles.locationOption} onPress={() => selectLocation(location)}><Text style={styles.locationOptionText}>{location.title}{location.parent?.title ? `, ${location.parent.title}` : ''}</Text></Button>)}</View>;
    if (key === 'landDetails.area' || key === 'area') return <FormField key={key} label={title} value={String(form[fieldCode] ?? '')} onChangeText={(value) => setValue(fieldCode, value)} placeholder="Enter area" keyboardType={getNumericConstraints(type)?.kind === 'int' ? 'numeric' : getNumericConstraints(type) ? 'decimal-pad' : 'default'} />;
    if (key === 'facing' || key === 'landDetails.facing' || (type === 'enum' && !key.startsWith('pricing'))) {
      return <View key={key}><Text style={styles.label}>{title}</Text><View style={styles.choices}>{(options ?? []).map((value) => <Choice key={value} value={optionLabel(value)} selected={form[fieldCode] === value} onPress={() => setValue(fieldCode, value)} />)}</View></View>;
    }
    if (key === 'apartmentDetails.furnishing') return <View key={key}><Text style={styles.label}>{title}</Text><View style={styles.choices}>{(options ?? []).map((value) => <Choice key={value} value={optionLabel(value)} selected={form[fieldCode] === value} onPress={() => setValue(fieldCode, value)} />)}</View></View>;
    if (key === 'landDetails.frontage' || key === 'landDetails.depth' || key === 'roadAccess' || key === 'floors' || key === 'buildStart' || key === 'buildCompleted' || key === 'apartmentDetails.onFloor') {
      return <FormField key={key} label={title} value={String(form[fieldCode] ?? '')} onChangeText={(value) => setValue(fieldCode, value)} placeholder="Enter a number" keyboardType={getNumericConstraints(type)?.kind === 'int' ? 'numeric' : getNumericConstraints(type) ? 'decimal-pad' : 'default'} />;
    }
    if (key.startsWith('pricing')) {
      if (key === 'pricing.basis') return <View key={key}><Text style={styles.label}>{title}</Text><View style={styles.choices}>{(options ?? []).map((value) => <Choice key={value} value={optionLabel(value)} selected={form[fieldCode] === value} onPress={() => setValue(fieldCode, value)} />)}</View></View>;
      if (key === 'pricing.priceCurrency') return <View key={key}><Text style={styles.label}>{title}</Text><View style={styles.choices}>{(options ?? ['NPR', 'USD', 'INR']).map((value) => <Choice key={value} value={optionLabel(value)} selected={form.priceCurrency === value} onPress={() => setValue('priceCurrency', value)} />)}</View></View>;
      if (key === 'pricing.listed') return <FormField key={key} label={title} value={String(form[fieldCode])} onChangeText={(value) => setValue(fieldCode, value)} placeholder="Enter amount" keyboardType="numeric" />;
      return <FormField key={key} label="Price" value={String(form.price)} onChangeText={(value) => setValue('price', value)} placeholder="Enter amount" keyboardType="numeric" />;
    }
    if (getNumericConstraints(type)) return <FormField key={key} label={title} value={String(form[fieldCode] ?? '')} onChangeText={(value) => setValue(fieldCode, value)} placeholder={`Enter ${type}`} keyboardType={getNumericConstraints(type)?.kind === 'int' ? 'numeric' : 'decimal-pad'} />;
    return <FormField key={key} label={title} value={String(form[fieldCode] ?? '')} onChangeText={(value) => setValue(fieldCode, value)} placeholder={`Enter ${title.toLowerCase()}`} />;
  })();
}

// Make schema keys and enum values readable in labels.
function formatOption(value: string): string {
  return value.replace(/[._-]+/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase());
}

const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: '#ffffff' }, keyboard: { flex: 1 }, content: { padding: theme.spacing.space20, paddingTop: 0, paddingBottom: theme.spacing.space50 }, pageHeader: { marginHorizontal: -theme.spacing.space20, paddingTop: theme.spacing.space72, paddingHorizontal: theme.spacing.space20, paddingBottom: theme.spacing.space16 }, backButton: { minHeight: 44, paddingHorizontal: theme.spacing.space10, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space6 }, backLabel: { color: '#173d35' }, pageTitle: { marginTop: theme.spacing.space12 }, floatingTitle: { color: '#173d35' }, stepRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: theme.spacing.space7 }, stepText: { color: '#658b4f', fontSize: 11, letterSpacing: 1.5, fontWeight: '800' }, stepHint: { color: '#9aa6a2', fontSize: 11 }, progressTrack: { height: 5, backgroundColor: '#e1e9e4', borderRadius: 3, marginTop: theme.spacing.space10, marginBottom: theme.spacing.space28, overflow: 'hidden' }, progressFill: { height: 5, backgroundColor: '#87a873', borderRadius: 3 }, title: { marginTop: theme.spacing.space8 }, intro: { marginTop: headingDescriptionGap }, card: { backgroundColor: '#fff', borderRadius: 16, padding: theme.spacing.space16, marginTop: theme.spacing.space24 }, sectionTitle: { color: '#557d54', fontSize: 12, fontWeight: '800', letterSpacing: 0.7, marginTop: theme.spacing.space8, marginBottom: theme.spacing.space10, textTransform: 'uppercase' }, calendarInput: { minHeight: 48, borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 10, paddingLeft: theme.spacing.space13, paddingRight: theme.spacing.space6, flexDirection: 'row', alignItems: 'center' }, calendarTextInput: { flex: 1, minHeight: 46, color: '#173d35' }, calendarIconButton: { width: 40, height: 42, alignItems: 'center', justifyContent: 'center' }, calendarIcon: { color: '#557d54', fontSize: 18 }, calendarBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.38)', justifyContent: 'flex-end' }, calendarSheet: { backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: theme.spacing.space20, paddingBottom: theme.spacing.space24, minHeight: 360 }, calendarHandle: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: '#d7e1dc', marginBottom: theme.spacing.space12 }, calendarHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: theme.spacing.space14 }, calendarHeading: { color: '#173d35', fontSize: 16, fontWeight: '800', flex: 1, textAlign: 'center' }, calendarNav: { width: 34, height: 36, alignItems: 'center', justifyContent: 'center' }, calendarNavText: { color: '#557d54', fontSize: 24 }, calendarGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around' }, calendarChoice: { width: '30%', minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 8, marginBottom: theme.spacing.space6, backgroundColor: '#f2f6f1' }, calendarChoiceText: { color: '#173d35', fontSize: 13 }, calendarWeekday: { width: '14%', textAlign: 'center', color: '#71817b', fontWeight: '700', paddingVertical: theme.spacing.space8 }, calendarDay: { width: '14%', minHeight: 40, alignItems: 'center', justifyContent: 'center' }, calendarCancel: { alignSelf: 'flex-end', padding: theme.spacing.space10, marginTop: theme.spacing.space8 }, calendarCancelText: { color: '#557d54', fontWeight: '800' }, dateError: { color: '#b42318', fontSize: 12, marginTop: theme.spacing.space6 }, label: { color: '#173d35', fontSize: 13, fontWeight: '800', marginBottom: theme.spacing.space9 }, field: { marginBottom: theme.spacing.space14 }, input: { minHeight: 48, borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 10, paddingHorizontal: theme.spacing.space13, color: '#173d35' }, multiline: { minHeight: 110, paddingTop: theme.spacing.space12 }, locationLoader: { marginBottom: theme.spacing.space10 }, locationOption: { padding: theme.spacing.space10, alignItems: 'flex-start', marginBottom: theme.spacing.space6 }, locationOptionText: { color: '#42604b' }, typeLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, multiHint: { color: '#9aa6a2', fontSize: 11, marginBottom: theme.spacing.space9 }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.space10, marginBottom: theme.spacing.space20 }, choices: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.space8, marginBottom: theme.spacing.space20 }, choice: { borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 999, paddingHorizontal: theme.spacing.space13, paddingVertical: theme.spacing.space10 }, choiceActive: { backgroundColor: '#eaf2e3', borderColor: '#a9c59d' }, choiceText: { color: '#71817b', fontSize: 12, fontWeight: '700' }, choiceActiveText: { color: '#42604b', fontSize: 12, fontWeight: '800' }, button: { backgroundColor: '#173d35', borderRadius: 12, paddingVertical: theme.spacing.space15, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: theme.spacing.space8 }, buttonText: { color: '#d8f36a', fontSize: 14, fontWeight: '800' } });
