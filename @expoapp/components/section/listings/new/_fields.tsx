import type { ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Text } from '@neup/components/ui/text';
import type { ListingLocationOption } from '@/data/listings';
import { BaseIcon, type BaseIconName } from '@/components/elements/base-icon';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import theme from '@base/theme.json';

// Render selectable values as chips and report the selected value to the owning section.
export function Choices({ label, values, selected, onSelect, disabled = false, onDisabledPress }: { label: string; values: string[]; selected: string[]; onSelect: (value: string) => void; disabled?: boolean; onDisabledPress?: () => void }) {
  const { colors } = useAppTheme();
  return <View style={styles.field}><Text name="caption" color={colors.text}>{label}</Text><View style={styles.choices}>{values.map((value) => {
    const isSelected = selected.includes(value);
    return <Pressable key={value} accessibilityRole="checkbox" accessibilityState={{ checked: isSelected, disabled }} style={({ pressed }) => [styles.choice, { borderColor: isSelected ? colors.accent : colors.border, backgroundColor: isSelected ? colors['accent--subtle'] : colors['background-card'] }, disabled && styles.choiceDisabled, pressed && styles.choicePressed]} onPress={() => disabled ? onDisabledPress?.() : onSelect(isSelected ? '' : value)}>
      <Text color={isSelected ? colors['accent--text'] : colors.text} style={[styles.choiceText, isSelected && styles.choiceTextSelected]}>{value}</Text>
    </Pressable>;
  })}</View></View>;
}

// Render one labeled text field and forward edits to its owning section.
export function Field({ label, value, onChangeText, numeric = false, multiline = false, placeholder, trailingAction }: { label: string; value: string; onChangeText: (value: string) => void; numeric?: boolean; multiline?: boolean; placeholder?: string; trailingAction?: ReactNode }) {
  return <View style={styles.field}><Text name="caption" style={styles.label}>{label}</Text><View style={trailingAction ? styles.inputWithAction : undefined}><TextInput value={value} onChangeText={onChangeText} keyboardType={numeric ? 'decimal-pad' : 'default'} multiline={multiline} style={[styles.input, multiline && styles.multiline, trailingAction ? styles.inputActionField : undefined]} placeholder={placeholder ?? label} placeholderTextColor="#86958e" />{trailingAction}</View></View>;
}

// Display all ancestor locations as read-only fields for the selected location.
export function ReadOnlyLocationHierarchy({ location, labelForType }: { location: ListingLocationOption; labelForType: (type: string, parentType?: string) => string }) {
  const hierarchy: ListingLocationOption[] = [];
  let current: ListingLocationOption | null | undefined = location;
  while (current && hierarchy.length < 10) {
    hierarchy.unshift(current);
    current = current.parent;
  }
  return <View style={styles.locationHierarchy}>
    {hierarchy.map((item, index) => <View key={`${item.id}-${item.type}`} style={styles.readOnlyLocationField}>
      <Text name="caption" style={styles.label}>{labelForType(item.type, hierarchy[index - 1]?.type)}</Text>
      <Text name="regular" style={styles.readOnlyLocationValue}>{item.title}</Text>
    </View>)}
  </View>;
}

// Render a compact listing feature chip with its domain icon.
export function FeatureChip({ icon, label, onPress }: { icon: BaseIconName; label: string; onPress: () => void }) {
  const { colors } = useAppTheme();
  return <Pressable accessibilityRole="button" style={({ pressed }) => [styles.choice, { borderColor: colors.border, backgroundColor: colors['background-card'] }, pressed && styles.choicePressed]} onPress={onPress}><BaseIcon name={icon} size={16} color={colors.accent} /><Text name="caption" color={colors.text} style={styles.choiceText}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  field: { gap: theme.spacing.space7 },
  label: { color: '#42604b', fontWeight: '700' },
  input: { minHeight: 48, borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 10, paddingHorizontal: theme.spacing.space12, color: '#173d35', backgroundColor: '#fff' },
  inputWithAction: { position: 'relative', justifyContent: 'center' },
  inputActionField: { paddingRight: 54 },
  multiline: { minHeight: 120, paddingTop: theme.spacing.space12, textAlignVertical: 'top' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.space8, paddingVertical: theme.spacing.space2 },
  choice: { minHeight: 34, flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.space6, borderWidth: 1, paddingHorizontal: theme.spacing.space11, paddingVertical: theme.spacing.space6, borderRadius: 999, justifyContent: 'center', alignItems: 'center' },
  choiceDisabled: { opacity: 0.62 },
  choicePressed: { opacity: 0.72, transform: [{ scale: 0.97 }] },
  choiceText: { fontWeight: '600', fontSize: 13, lineHeight: 18 },
  choiceTextSelected: { fontWeight: '800' },
  locationHierarchy: { gap: theme.spacing.space8, padding: theme.spacing.space12, borderRadius: 12, backgroundColor: '#f7f9f7' },
  readOnlyLocationField: { gap: theme.spacing.space4 },
  readOnlyLocationValue: { minHeight: 42, borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 10, paddingHorizontal: theme.spacing.space12, paddingVertical: theme.spacing.space10, color: '#53645c', backgroundColor: '#eef2ef' },
});
