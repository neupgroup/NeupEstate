import { useEffect } from 'react';
import { Field } from './_fields';
import type { ListingCreationDraft } from '@/data/listing-creation-draft';

// Render the listing title and public description fields.
export default function ListingTitleDescriptionSection({ draft, setField }: { draft: ListingCreationDraft; setField: (name: string, value: string) => void }) {
  const { fields } = draft;

  // Fill an initial title from listing details while leaving user-edited titles untouched.
  useEffect(() => {
    if (fields.title.trim()) return;
    const title = defaultListingTitle(draft);
    if (title) setField('title', title);
  }, [draft.basics.purpose, draft.basics.type, draft.location?.title, draft.location?.parent?.title, fields.title, setField]);

  return <>
    <Field label="Listing title" value={fields.title} onChangeText={(value) => setField('title', value)} />
    <Field label="Description" value={fields.description} onChangeText={(value) => setField('description', value)} multiline />
  </>;
}

// Build the default title in the requested property, purpose, and location order.
function defaultListingTitle(draft: ListingCreationDraft): string {
  if (!draft.location) return '';
  const location = draft.location.parent?.title
    ? `${draft.location.title}, ${draft.location.parent.title}`
    : draft.location.title;
  return `${draft.basics.type} on ${draft.basics.purpose} at ${location}`;
}
