import { Choices, Field } from './_fields';
import type { ListingCreationDraft } from '@/data/listing-creation-draft';

const directions = ['North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West'];

// Render property area, facing, construction, and floor details.
export default function ListingDetailsSection({ draft, setField }: { draft: ListingCreationDraft; setField: (name: string, value: string) => void }) {
  const isHouse = draft.basics.type === 'House';
  const isApartment = draft.basics.type === 'Apartment';
  const isSpace = draft.basics.type === 'Space';
  const subtypeOptions = isHouse ? ['House', 'Bungalow', 'Duplex', 'Villa', 'Multiplex'] : isApartment ? ['Apartment', 'Penthouse', 'Flat'] : isSpace ? ['Commercial Space', 'Shop Space'] : [];
  const isApartmentUnit = isApartment;

  return <>
    {subtypeOptions.length > 0 && <Choices label={`What kind of ${draft.basics.type.toLowerCase()} is it?`} values={subtypeOptions} selected={[draft.fields.subtype]} onSelect={(value) => setField('subtype', value)} />}
    <Field label="Built-up / property area (sq ft)" value={draft.fields.area} onChangeText={(value) => setField('area', value)} numeric />
    {(isHouse || isApartment) && <Choices label="Building facing" values={directions} selected={[draft.fields.facing]} onSelect={(value) => setField('facing', value)} />}
    {(isHouse || draft.basics.type === 'Land') && <Field label="Land area (sq ft)" value={draft.fields.landArea} onChangeText={(value) => setField('landArea', value)} numeric />}
    {(isHouse || draft.basics.type === 'Land') && <Choices label="Land facing" values={[...directions, 'None']} selected={[draft.fields.landFacing]} onSelect={(value) => setField('landFacing', value)} />}
    {(isHouse || isApartment) && <Field label={isApartmentUnit ? 'Floor number' : 'Floors'} value={draft.fields.floors} onChangeText={(value) => setField('floors', value)} numeric />}
  </>;
}
