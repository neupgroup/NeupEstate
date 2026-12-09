import { Choices, Field } from './_fields';
import type { ListingCreationDraft } from '@/data/listing-creation-draft';

// Render price amount, currency, and price basis selections.
export default function ListingPricingSection({ fields, setField }: { fields: ListingCreationDraft['fields']; setField: (name: string, value: string) => void }) {
  return <>
    <Field label="Asking price" value={fields.price} onChangeText={(value) => setField('price', value)} numeric />
    <Choices label="Currency" values={['NPR', 'USD', 'INR']} selected={[fields.currency]} onSelect={(currency) => setField('currency', currency)} />
    <Choices label="Price basis" values={['total', 'perUnit', 'perMonth', 'perYear']} selected={[fields.priceBasis]} onSelect={(priceBasis) => setField('priceBasis', priceBasis)} />
  </>;
}
