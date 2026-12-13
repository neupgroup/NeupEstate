import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@neup/components/ui/text';
import { AppButton as Button } from '@/components/elements/app-button';
import { Choices, Field } from './_fields';
import type { ListingCreationDraft } from '@/data/listing-creation-draft';

const roadTypes = ['Blacktop', 'Gravel', 'Dirt'];

// Render road width, surface type, and direction details.
export default function ListingRoadAccessSection({ roads, onChange }: { roads: ListingCreationDraft['roads']; onChange: (roads: ListingCreationDraft['roads']) => void }) {
  // Append a blank road entry so users can describe another direction.
  function addRoad() {
    onChange([...roads, { width: '', type: 'Blacktop', directionFromProperty: '' }]);
  }
  // Update one road entry while preserving all other directions.
  function updateRoad(index: number, patch: Partial<ListingCreationDraft['roads'][number]>) {
    onChange(roads.map((road, roadIndex) => roadIndex === index ? { ...road, ...patch } : road));
  }
  // Remove a road entry from the listing draft.
  function removeRoad(index: number) {
    onChange(roads.filter((_, roadIndex) => roadIndex !== index));
  }
  return <View style={{ gap: 18 }}>
    {roads.map((road, index) => <View key={index} style={{ gap: 12, padding: 14, borderWidth: 1, borderColor: '#d7e1dc', borderRadius: 14 }}>
      <Text name="title3">Road {index + 1}</Text>
      <Field label="Width (m)" value={road.width} onChangeText={(width) => updateRoad(index, { width })} numeric />
      <Choices label="Road type" values={roadTypes} selected={[road.type]} onSelect={(type) => updateRoad(index, { type })} />
      <Field label="Direction from property" value={road.directionFromProperty} onChangeText={(directionFromProperty) => updateRoad(index, { directionFromProperty })} placeholder="For example, North" />
      <Button variant="outlined" onPress={() => removeRoad(index)}><Text>Remove road</Text></Button>
    </View>)}
    <Button variant="outlined" onPress={addRoad}><Text>{roads.length ? 'Add another road' : 'Add road access'}</Text></Button>
    {!roads.length ? <Text name="caption" style={{ color: '#78857f' }}>Road access is optional. Continue without adding a road.</Text> : <Button variant="outlined" onPress={() => onChange([])}><Text>Skip road access</Text></Button>}
  </View>;
}
