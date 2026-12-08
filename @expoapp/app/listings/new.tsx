import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { resetListingCreationDraft } from '@/data/listing-creation-draft';

// Start a clean listing draft before entering the first creation page.
export default function NewListingEntry() {
  const router = useRouter();
  useEffect(() => {
    resetListingCreationDraft();
    router.replace('/listings/new/basics' as never);
  }, [router]);
  return null;
}
