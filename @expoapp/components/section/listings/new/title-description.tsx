import { Field } from './_fields';
import type { ListingCreationDraft } from '@/data/listing-creation-draft';

// Render the listing title and public description fields.
export default function ListingTitleDescriptionSection({ fields, setField }: { fields: ListingCreationDraft['fields']; setField: (name: string, value: string) => void }) {
  return <>
    <Field label="Listing title" value={fields.title} onChangeText={(value) => setField('title', value)} />
    <Field label="Description" value={fields.description} onChangeText={(value) => setField('description', value)} multiline />
  </>;
}
