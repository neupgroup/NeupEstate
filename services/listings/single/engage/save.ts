'use server';

import { getIdentity } from '@/services/neupid/get-identity';
import { revalidatePath } from 'next/cache';
import { isListingSaved, toggleSavedListing } from '../../get';

export async function save(accountId: string, slug: string): Promise<{ saved: boolean }> {
  const identity = await getIdentity();
  if (!identity.authenticated || identity.account.accountId !== accountId) throw new Error('Authentication required.');
  const verifiedUserId = identity.account.accountId;
  const result = await toggleSavedListing(verifiedUserId, slug);
  revalidatePath('/saved');
  revalidatePath('/manage/saved');
  return result;
}

export async function isSaved(accountId: string, slug: string): Promise<boolean> {
  try {
    const identity = await getIdentity();
    if (!identity.authenticated || identity.account.accountId !== accountId) return false;
    const verifiedUserId = identity.account.accountId;
    return await isListingSaved(verifiedUserId, slug);
  } catch (error) {
    return false;
  }
}
