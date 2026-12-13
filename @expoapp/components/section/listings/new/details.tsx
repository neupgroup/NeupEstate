import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Text } from '@neup/components/ui/text';
import { Choices, Field } from './_fields';
import type { ListingCreationDraft } from '@/data/listing-creation-draft';

const directions = ['North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West'];
const areaUnits = {
  aana: { label: 'Aana System', unit: 'aana', sqft: 31.8 / 0.092903, steps: [{ name: 'daam', amount: 1 }, { name: 'paisa', amount: 1 }, { name: 'aana', amount: 1 }, { name: 'ropani', amount: 1 }] },
  meter: { label: 'Meter System', unit: 'm²', sqft: 1 / 0.092903, steps: [{ name: 'm²', amount: 100 }, { name: 'm²', amount: 500 }] },
  feet: { label: 'Feet System', unit: 'ft²', sqft: 1, steps: [{ name: 'ft²', amount: 100 }, { name: 'ft²', amount: 500 }] },
  kattha: { label: 'Kattha System', unit: 'kattha', sqft: 338.63 / 0.092903, steps: [{ name: 'dhur', amount: 1 }, { name: 'kattha', amount: 1 }, { name: 'bigha', amount: 1 }] },
} as const;
type AreaSystem = keyof typeof areaUnits;

// Convert a system-specific unit increment to square feet.
function areaStepInSquareFeet(system: AreaSystem, unit: string, amount: number): number {
  const squareFeetPerUnit: Record<string, number> = {
    aana: 31.8 / 0.092903, ropani: 508.72 / 0.092903, daam: 1.9875 / 0.092903, paisa: 7.95 / 0.092903,
    'm²': 1 / 0.092903, 'ft²': 1, kattha: 338.63 / 0.092903, bigha: 6772.63 / 0.092903, dhur: 16.93 / 0.092903,
  };
  return squareFeetPerUnit[unit] * amount;
}

// Convert a system-specific unit increment to square metres.
function areaStepInSquareMeters(system: AreaSystem, unit: string, amount: number): number {
  return areaStepInSquareFeet(system, unit, amount) * 0.092903;
}

// Convert the square-foot draft value into the selected system's readable units.
function displayAreaValue(value: string, system: AreaSystem): string {
  const squareMeters = Number(value);
  if (!Number.isFinite(squareMeters) || squareMeters <= 0) {
    if (system === 'aana') return '0 daam';
    if (system === 'kattha') return '0 dhur';
    return `0 ${areaUnits[system].unit}`;
  }
  if (system === 'aana') {
    let remainder = Math.round(squareMeters / areaStepInSquareMeters(system, 'daam', 1));
    const ropani = Math.floor(remainder / 256); remainder -= ropani * 256;
    const aana = Math.floor(remainder / 16); remainder -= aana * 16;
    const paisa = Math.floor(remainder / 4); remainder -= paisa * 4;
    return [{ value: ropani, unit: 'ropani' }, { value: aana, unit: 'aana' }, { value: paisa, unit: 'paisa' }, { value: remainder, unit: 'daam' }]
      .filter(({ value: amount }) => amount > 0).map(({ value: amount, unit }) => `${amount} ${unit}`).join(' ');
  }
  if (system === 'kattha') {
    let remainder = Math.round(squareMeters / areaStepInSquareMeters(system, 'dhur', 1));
    const bigha = Math.floor(remainder / 400); remainder -= bigha * 400;
    const kattha = Math.floor(remainder / 20); remainder -= kattha * 20;
    return [{ value: bigha, unit: 'bigha' }, { value: kattha, unit: 'kattha' }, { value: remainder, unit: 'dhur' }]
      .filter(({ value: amount }) => amount > 0).map(({ value: amount, unit }) => `${amount} ${unit}`).join(' ');
  }
  const squareMetersPerUnit = areaUnits[system].sqft * 0.092903;
  return `${Number((squareMeters / squareMetersPerUnit).toFixed(4))} ${areaUnits[system].unit}`;
}

// Convert a compact focused value or a unit-labeled value into square feet.
function parseAreaValue(input: string, system: AreaSystem): number | null {
  const text = input.trim().toLowerCase();
  if (!text) return null;
  if (system === 'aana' && /^\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?){0,3}$/.test(text)) {
    const units = ['ropani', 'aana', 'paisa', 'daam'];
    return text.split('-').reduce((total, value, index) => total + Number(value.trim()) * areaStepInSquareMeters(system, units[index], 1), 0);
  }
  if (system === 'kattha' && /^\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?){0,2}$/.test(text)) {
    const units = ['bigha', 'kattha', 'dhur'];
    return text.split('-').reduce((total, value, index) => total + Number(value.trim()) * areaStepInSquareMeters(system, units[index], 1), 0);
  }
  const pattern = /(\d+(?:\.\d+)?)\s*(ropani|aana|paisa|daam|kattha|bigha|dhur|m²|m2|ft²|ft2|sqm|sqft)?/g;
  let result = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    const amount = Number(match[1]);
    const unit = match[2] ?? areaUnits[system].unit;
    const normalizedUnit = unit === 'm2' || unit === 'sqm' ? 'm²' : unit === 'ft2' || unit === 'sqft' ? 'ft²' : unit;
    const factor = normalizedUnit === 'm²' ? 1 / 0.092903 : normalizedUnit === 'ft²' ? 1 : areaStepInSquareFeet(system, normalizedUnit, 1);
    result += amount * factor;
  }
  return Number.isFinite(result) ? result * 0.092903 : null;
}

// Validate a complete value for its active unit system before committing it.
function isValidAreaValue(input: string, system: AreaSystem): boolean {
  const text = input.trim().toLowerCase();
  if (!text) return true;
  if (system === 'aana') return /^\d+(?:\.\d+)?-\d+(?:\.\d+)?-\d+(?:\.\d+)?-\d+(?:\.\d+)?$/.test(text);
  if (system === 'kattha') return /^\d+(?:\.\d+)?-\d+(?:\.\d+)?-\d+(?:\.\d+)?$/.test(text);
  return /^\d+(?:\.\d+)?$/.test(text);
}

// Render an editable area amount with selectable units and incremental controls.
function AreaInput({ label, value, system, onChange, onSystemChange }: { label: string; value: string; system: AreaSystem; onChange: (value: string) => void; onSystemChange: (system: AreaSystem) => void }) {
  const [displayValue, setDisplayValue] = useState(() => displayAreaValue(value, system));
  const [hasInvalidValue, setHasInvalidValue] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const isFocusedRef = useRef(false);
  const skipNextBlurFormat = useRef(false);
  const config = areaUnits[system];
  const canonical = Number(value);

  // Convert the saved square-foot value into the selected system's main unit.
  function chooseNextSystem() {
    // The draft stores square feet; use it as the source of truth to avoid
    // converting rounded display text repeatedly while cycling systems.
    const current = Number.isFinite(canonical) ? canonical : 0;
    blurForControlAction();
    const systems = Object.keys(areaUnits) as AreaSystem[];
    const nextSystem = systems[(systems.indexOf(system) + 1) % systems.length];
    onSystemChange(nextSystem);
    setDisplayValue(displayAreaValue(String(current), nextSystem));
  }
  // Store typed values in square feet while showing the selected unit in the input.
  function updateDisplay(nextValue: string) {
    setDisplayValue(nextValue);
    setHasInvalidValue(false);
  }
  // Add or subtract one configured amount and keep the stored value in square feet.
  function adjust(unit: string, amount: number, direction: 1 | -1) {
    const current = Number.isFinite(canonical) ? canonical : 0;
    const next = Math.max(0, current + direction * areaStepInSquareMeters(system, unit, amount));
    blurForControlAction();
    onChange(String(next));
    setDisplayValue(displayAreaValue(String(next), system));
  }

  // Blur without allowing a delayed native blur event to overwrite the new system value.
  function blurForControlAction() {
    if (isFocusedRef.current) skipNextBlurFormat.current = true;
    inputRef.current?.blur();
    isFocusedRef.current = false;
    setIsFocused(false);
  }

  // Remove unit labels while editing meter and feet values.
  function focusedAreaValue() {
    if (system === 'aana') return formatFocusedAana(value);
    if (system === 'kattha') return formatFocusedKattha(value);
    if (system === 'meter') return value && Number.isFinite(Number(value)) ? String(Number(Number(value).toFixed(4))) : '0';
    if (system === 'feet') return value && Number.isFinite(Number(value)) ? String(Number((Number(value) / 0.092903).toFixed(4))) : '0';
    return displayAreaValue(value, system);
  }

  // Commit only complete valid input; invalid text stays visible for undo.
  function commitDisplayValue() {
    if (!isValidAreaValue(displayValue, system)) {
      setHasInvalidValue(true);
      return;
    }
    setHasInvalidValue(false);
    const squareFeet = parseAreaValue(displayValue, system);
    onChange(squareFeet == null ? '0' : String(squareFeet));
    setDisplayValue(displayAreaValue(String(squareFeet ?? 0), system));
  }

  // Restore the last valid parent value after invalid text was entered.
  function undoInvalidValue() {
    setHasInvalidValue(false);
    setDisplayValue(displayAreaValue(value, system));
  }

  return <View style={areaStyles.field}>
    <View style={areaStyles.labelRow}><Text name="caption" style={areaStyles.label}>{label}</Text><Pressable onPress={chooseNextSystem}><Text name="caption" style={areaStyles.systemLabel}>({config.label})</Text></Pressable></View>
    <View style={areaStyles.inputRow}><TextInput ref={inputRef} value={displayValue} onChangeText={updateDisplay} onFocus={() => { isFocusedRef.current = true; setIsFocused(true); setDisplayValue(focusedAreaValue()); }} onBlur={() => { isFocusedRef.current = false; setIsFocused(false); if (skipNextBlurFormat.current) { skipNextBlurFormat.current = false; return; } commitDisplayValue(); }} keyboardType="default" style={[areaStyles.input, isFocused && areaStyles.inputFocused, hasInvalidValue && areaStyles.invalidInput]} placeholder="Enter area" placeholderTextColor="#86958e" />{hasInvalidValue && <Pressable style={areaStyles.undoButton} onPress={undoInvalidValue}><Text name="caption" style={areaStyles.undoText}>Undo</Text></Pressable>}</View>
    <ScrollView horizontal nestedScrollEnabled directionalLockEnabled showsHorizontalScrollIndicator={false} contentContainerStyle={areaStyles.adjustments} style={areaStyles.adjustmentCarousel}>
      {config.steps.map(({ name, amount }) => <Pressable key={`add-${name}-${amount}`} style={({ pressed }) => [areaStyles.stepButton, pressed && areaStyles.stepButtonPressed]} onPress={() => adjust(name, amount, 1)}><Text name="caption" style={areaStyles.stepText}>+{amount} {name}</Text></Pressable>)}
      {config.steps.map(({ name, amount }) => {
      const canDecrease = Number.isFinite(canonical) && canonical >= areaStepInSquareMeters(system, name, amount);
      return canDecrease ? <Pressable key={`subtract-${name}-${amount}`} style={({ pressed }) => [areaStyles.stepButton, pressed && areaStyles.stepButtonPressed]} onPress={() => adjust(name, amount, -1)}><Text name="caption" style={areaStyles.stepText}>−{amount} {name}</Text></Pressable> : null;
    })}</ScrollView>
  </View>;
}

// Format stored square feet in the selected system's main unit.
function formatFocusedAana(value: string): string {
  const squareMeters = Number(value);
  let remainder = Number.isFinite(squareMeters) ? Math.round(squareMeters / areaStepInSquareMeters('aana', 'daam', 1)) : 0;
  const ropani = Math.floor(remainder / 256); remainder -= ropani * 256;
  const aana = Math.floor(remainder / 16); remainder -= aana * 16;
  const paisa = Math.floor(remainder / 4); remainder -= paisa * 4;
  return `${ropani}-${aana}-${paisa}-${remainder}`;
}

// Format the focused Kattha value as Bigha-Kattha-Dhur.
function formatFocusedKattha(value: string): string {
  const squareMeters = Number(value);
  let remainder = Number.isFinite(squareMeters) ? Math.round(squareMeters / areaStepInSquareMeters('kattha', 'dhur', 1)) : 0;
  const bigha = Math.floor(remainder / 400); remainder -= bigha * 400;
  const kattha = Math.floor(remainder / 20); remainder -= kattha * 20;
  return `${bigha}-${kattha}-${remainder}`;
}

// Render property area, facing, construction, and floor details.
export default function ListingDetailsSection({ draft, setField }: { draft: ListingCreationDraft; setField: (name: string, value: string) => void }) {
  const isHouse = draft.basics.type === 'House';
  const isApartment = draft.basics.type === 'Apartment';
  const isSpace = draft.basics.type === 'Space';
  const subtypeOptions = isHouse ? ['House', 'Bungalow', 'Duplex', 'Villa', 'Multiplex'] : isApartment ? ['Apartment', 'Penthouse', 'Flat'] : isSpace ? ['Commercial Space', 'Shop Space'] : [];
  const isApartmentUnit = isApartment;

  return <View style={areaStyles.form}>
    {subtypeOptions.length > 0 && <Choices label={`What kind of ${draft.basics.type.toLowerCase()} is it?`} values={subtypeOptions} selected={[draft.fields.subtype]} onSelect={(value) => setField('subtype', value)} />}
    <AreaInput label="Built-up / property area" value={draft.fields.area} system={(draft.fields.areaSystem || 'feet') as AreaSystem} onChange={(value) => setField('area', value)} onSystemChange={(value) => setField('areaSystem', value)} />
    {(isHouse || isApartment) && <Choices label="Building facing" values={directions} selected={[draft.fields.facing]} onSelect={(value) => setField('facing', value)} />}
    {(isHouse || draft.basics.type === 'Land') && <AreaInput label="Land area" value={draft.fields.landArea} system={(draft.fields.landAreaSystem || 'feet') as AreaSystem} onChange={(value) => setField('landArea', value)} onSystemChange={(value) => setField('landAreaSystem', value)} />}
    {(isHouse || draft.basics.type === 'Land') && <Choices label="Land facing" values={[...directions, 'None']} selected={[draft.fields.landFacing]} onSelect={(value) => setField('landFacing', value)} />}
    {(isHouse || isApartment) && <Field label={isApartmentUnit ? 'Floor number' : 'Floors'} value={draft.fields.floors} onChangeText={(value) => setField('floors', value)} numeric />}
  </View>;
}

const areaStyles = StyleSheet.create({
  form: { gap: 18 }, field: { gap: 8 }, labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 }, label: { color: '#42604b', fontWeight: '700' }, systemLabel: { color: '#70817c', fontSize: 12 },
  inputRow: { flexDirection: 'row', alignItems: 'center', position: 'relative' }, input: { flex: 1, minHeight: 48, borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 10, paddingHorizontal: 12, color: '#173d35', backgroundColor: '#fff' }, inputFocused: { borderColor: '#658b4f', borderWidth: 2, shadowColor: '#658b4f', shadowOpacity: 0.16, shadowRadius: 5, elevation: 2 }, invalidInput: { borderColor: '#c2413b', paddingRight: 64 }, undoButton: { position: 'absolute', right: 10, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, backgroundColor: '#fce8e6' }, undoText: { color: '#a52e29', fontWeight: '700', fontSize: 11 },
  adjustmentCarousel: { marginBottom: 8 }, adjustments: { flexDirection: 'row', alignItems: 'center', gap: 4 }, stepButton: { flexShrink: 0, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, borderWidth: 1, borderColor: '#d6dfd8', backgroundColor: '#f3f6f1' }, stepButtonPressed: { backgroundColor: '#dce9d4', borderColor: '#658b4f', transform: [{ scale: 0.97 }] }, stepText: { color: '#42604b', fontWeight: '600', fontSize: 12 },
});
