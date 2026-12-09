import { Choices } from './_fields';
import type { ListingCreationDraft } from '@/data/listing-creation-draft';

const purposes = ['Sale', 'Rent', 'Lease', 'Exchange'];
const propertyTypes = ['House', 'Bungalow', 'Villa', 'Multiplex', 'Land', 'Apartment', 'Penthouse', 'Commercial Space', 'Shop Space', 'Flat'];
const propertyNatures = ['Residential', 'Semi-Commercial', 'Commercial', 'Industrial', 'Agricultural'];

// Render property purpose, type, and nature selections.
export default function ListingBasicsSection({ basics, onChange }: { basics: ListingCreationDraft['basics']; onChange: (basics: ListingCreationDraft['basics']) => void }) {
  return <>
    <Choices label="Purpose" values={purposes} selected={[basics.purpose]} onSelect={(purpose) => onChange({ ...basics, purpose })} />
    <Choices label="Property type" values={propertyTypes} selected={[basics.type]} onSelect={(type) => onChange({ ...basics, type })} />
    <Choices label="Nature" values={propertyNatures} selected={basics.nature} onSelect={(nature) => onChange({ ...basics, nature: basics.nature.includes(nature) ? basics.nature.filter((item) => item !== nature) : [...basics.nature, nature] })} />
  </>;
}
