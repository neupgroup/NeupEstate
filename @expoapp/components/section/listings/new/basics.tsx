import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@neup/components/ui/text';
import { Choices } from './_fields';
import type { ListingCreationDraft } from '@/data/listing-creation-draft';

const purposes = ['Sale', 'Rent', 'Lease', 'Exchange'];
const propertyTypes = ['House', 'Land', 'Apartment', 'Space'];
const propertyNatures = ['Residential', 'Semi-Commercial', 'Commercial', 'Industrial', 'Agricultural'];

// Render property purpose, type, and nature selections.
export default function ListingBasicsSection({ basics, onChange, locked = false }: { basics: ListingCreationDraft['basics']; onChange: (basics: ListingCreationDraft['basics']) => void; locked?: boolean }) {
  const [messageFor, setMessageFor] = useState<string | null>(null);
  const unavailableMessage = 'This field cannot be changed after the listing is created.';
  return <>
    <View><Choices label="Purpose" values={purposes} selected={[basics.purpose]} disabled={locked} onDisabledPress={() => setMessageFor('purpose')} onSelect={(purpose) => onChange({ ...basics, purpose })} />{locked && messageFor === 'purpose' ? <Text name="caption" style={{ color: '#78857f', marginTop: 3 }}>{unavailableMessage}</Text> : null}</View>
    <View><Choices label="Property type" values={propertyTypes} selected={[basics.type]} disabled={locked} onDisabledPress={() => setMessageFor('type')} onSelect={(type) => onChange({ ...basics, type })} />{locked && messageFor === 'type' ? <Text name="caption" style={{ color: '#78857f', marginTop: 3 }}>{unavailableMessage}</Text> : null}</View>
    <View><Choices label="Nature" values={propertyNatures} selected={basics.nature} disabled={locked} onDisabledPress={() => setMessageFor('nature')} onSelect={(nature) => onChange({ ...basics, nature: basics.nature.includes(nature) ? basics.nature.filter((item) => item !== nature) : [...basics.nature, nature] })} />{locked && messageFor === 'nature' ? <Text name="caption" style={{ color: '#78857f', marginTop: 3 }}>{unavailableMessage}</Text> : null}</View>
  </>;
}
