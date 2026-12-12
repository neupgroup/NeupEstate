'use server';

import { getIdentity } from '@/services/neupid/get-identity';
import { revalidatePath } from 'next/cache';
import { toggleSavedListing } from '../../get';

export async function unsave(accountId: string, slug: string): Promise<{ saved: boolean }> {
  const identity = await getIdentity();
  if (!identity.authenticated || identity.account.accountId !== accountId) throw new Error('Authentication required.');
  const verifiedUserId = identity.account.accountId;
  const result = await toggleSavedListing(verifiedUserId, slug);
  revalidatePath('/saved');
  revalidatePath('/manage/saved');
  return result;
}
