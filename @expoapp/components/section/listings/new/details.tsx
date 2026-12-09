import { Choices, Field } from './_fields';
import type { ListingCreationDraft } from '@/data/listing-creation-draft';

const directions = ['North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West'];

// Render property area, facing, construction, and floor details.
export default function ListingDetailsSection({ draft, setField }: { draft: ListingCreationDraft; setField: (name: string, value: string) => void }) {
  return <>
    <Field label="Built-up / property area (sq ft)" value={draft.fields.area} onChangeText={(value) => setField('area', value)} numeric />
    {['House', 'Bungalow', 'Villa', 'Multiplex', 'Apartment', 'Penthouse', 'Flat'].includes(draft.basics.type) && <Choices label="Building facing" values={directions} selected={[draft.fields.facing]} onSelect={(value) => setField('facing', value)} />}
    {['House', 'Bungalow', 'Villa', 'Multiplex', 'Land'].includes(draft.basics.type) && <Field label="Land area (sq ft)" value={draft.fields.landArea} onChangeText={(value) => setField('landArea', value)} numeric />}
    {['House', 'Bungalow', 'Villa', 'Multiplex', 'Land'].includes(draft.basics.type) && <Choices label="Land facing" values={directions} selected={[draft.fields.landFacing]} onSelect={(value) => setField('landFacing', value)} />}
    {['House', 'Bungalow', 'Villa', 'Multiplex', 'Apartment', 'Penthouse', 'Flat'].includes(draft.basics.type) && <Field label="Floors / floor number" value={draft.fields.floors} onChangeText={(value) => setField('floors', value)} numeric />}
    {['House', 'Bungalow', 'Villa', 'Multiplex', 'Apartment', 'Penthouse', 'Flat'].includes(draft.basics.type) && <>
      <Field label="Construction started (year)" value={draft.fields.constructionStartDate} onChangeText={(value) => setField('constructionStartDate', value)} numeric />
      <Field label="Construction end date (YYYY-MM-DD)" value={draft.fields.constructionEndDate} onChangeText={(value) => setField('constructionEndDate', value)} />
    </>}
  </>;
}
