import { Field } from './_fields';
import type { ListingCreationDraft } from '@/data/listing-creation-draft';

// Render the listing's construction start year and completion date fields.
export default function ListingConstructionDetailsSection({ draft, setField }: { draft: ListingCreationDraft; setField: (name: string, value: string) => void }) {
  if (!['House', 'Bungalow', 'Villa', 'Multiplex', 'Apartment', 'Penthouse', 'Flat'].includes(draft.basics.type)) return null;

  return <>
    <Field label="Construction started (year)" value={draft.fields.constructionStartDate} onChangeText={(value) => setField('constructionStartDate', value)} numeric />
    <Field label="Construction end date (YYYY-MM-DD)" value={draft.fields.constructionEndDate} onChangeText={(value) => setField('constructionEndDate', value)} />
  </>;
}
