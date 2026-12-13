import { Choices, Field } from './_fields';
import type { ListingCreationDraft } from '@/data/listing-creation-draft';

// Render construction dates with the precision users actually know.
export default function ListingConstructionDetailsSection({ draft, setField }: { draft: ListingCreationDraft; setField: (name: string, value: string) => void }) {
  if (!['House', 'Apartment'].includes(draft.basics.type)) return null;

  return <>
    <Choices label="Construction start date precision" values={['YYYY', 'YYYYMM', 'YYYYMMDD']} selected={[draft.fields.constructionStartType]} onSelect={(value) => setField('constructionStartType', value)} />
    <Field label={`Construction started (${draft.fields.constructionStartType})`} value={draft.fields.constructionStartDate} onChangeText={(value) => setField('constructionStartDate', value.replace(/\D/g, ''))} numeric />
    <Choices label="Construction end date precision" values={['YYYY', 'YYYYMM', 'YYYYMMDD']} selected={[draft.fields.constructionEndType]} onSelect={(value) => setField('constructionEndType', value)} />
    <Field label={`Construction ended (${draft.fields.constructionEndType})`} value={draft.fields.constructionEndDate} onChangeText={(value) => setField('constructionEndDate', value.replace(/\D/g, ''))} numeric />
  </>;
}
