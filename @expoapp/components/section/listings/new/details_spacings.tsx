import { Pressable, StyleSheet, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { Text } from '@neup/components/ui/text';
import { BaseIcon, type BaseIconName } from '@/components/elements/base-icon';
import type { ListingCreationDraft } from '@/data/listing-creation-draft';
import { FeatureChip } from './_fields';
import theme from '@base/theme.json';

const roomOptions: { key: string; label: string; icon: BaseIconName }[] = [
  { key: 'bedrooms', label: 'Bedroom', icon: 'bed' },
  { key: 'bathrooms', label: 'Bathroom', icon: 'shower' },
  { key: 'kitchens', label: 'Kitchen', icon: 'home' },
  { key: 'livingRooms', label: 'Living room', icon: 'home' },
  { key: 'diningRooms', label: 'Dining room', icon: 'home' },
  { key: 'carParkingSpots', label: 'Car parking', icon: 'parking' },
  { key: 'bikeParkingSpots', label: 'Bike parking', icon: 'parking' },
];

// Render configured room and parking counters plus chips for adding more features.
export default function ListingDetailsSpacingsSection({ draft, setField }: { draft: ListingCreationDraft; setField: (name: string, value: string) => void }) {
  if (draft.basics.type === 'Land' || draft.basics.type === 'Space') return null;
  const activeRooms = roomOptions.filter((room) => Number(draft.fields[room.key] || 0) > 0);
  const inactiveRooms = roomOptions.filter((room) => Number(draft.fields[room.key] || 0) <= 0);
  return <>
    <View style={styles.roomCards}>{activeRooms.map((room) => <View key={room.key} style={styles.roomCard}>
      <View style={styles.roomCardHeading}><View style={styles.roomCardTitle}><BaseIcon name={room.icon} size={18} color="#557d54" /><Text name="title3">{room.label}</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${room.label}`} onPress={() => setField(room.key, '0')} style={styles.removeRoomButton}><SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={14} tintColor="#557d54" /></Pressable>
      </View>
      <Text name="caption" style={styles.roomCountLabel}>Number of {room.label.toLowerCase()}s</Text>
      <View style={styles.roomCounter}><Pressable accessibilityRole="button" accessibilityLabel={`Decrease ${room.label} count`} style={styles.counterButton} onPress={() => setField(room.key, String(Math.max(0, Number(draft.fields[room.key] || 0) - 1)))}><Text name="title3" style={styles.counterSymbol}>−</Text></Pressable>
        <Text name="title3" style={styles.roomCount}>{draft.fields[room.key]}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Increase ${room.label} count`} style={styles.counterButton} onPress={() => setField(room.key, String(Number(draft.fields[room.key] || 0) + 1))}><BaseIcon name="add" size={16} color="#173d35" /></Pressable>
      </View>
    </View>)}</View>
    <View style={styles.roomTags}>{inactiveRooms.map((room) => <FeatureChip key={room.key} icon={room.icon} label={room.label} onPress={() => setField(room.key, '1')} />)}</View>
  </>;
}

const styles = StyleSheet.create({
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
});
