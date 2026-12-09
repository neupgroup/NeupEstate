import { Choices, Field } from './_fields';
import type { ListingCreationDraft } from '@/data/listing-creation-draft';

const roadTypes = ['Blacktop', 'Gravel', 'Dirt'];

// Render road width, surface type, and direction details.
export default function ListingRoadAccessSection({ fields, setField }: { fields: ListingCreationDraft['fields']; setField: (name: string, value: string) => void }) {
  return <>
    <Field label="Road width (m)" value={fields.roadWidth} onChangeText={(value) => setField('roadWidth', value)} numeric />
    <Choices label="Road type" values={roadTypes} selected={[fields.roadType]} onSelect={(roadType) => setField('roadType', roadType)} />
    <Field label="Road facing" value={fields.roadFacing} onChangeText={(value) => setField('roadFacing', value)} />
  </>;
}
