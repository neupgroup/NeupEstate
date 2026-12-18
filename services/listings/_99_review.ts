'use server';

import { reviewListingChangeAction } from '@/services/listings/review';
import { parseListingSlugId } from '@/services/listings/slug';
import { prisma } from '@neup/core/database/prisma';

// Review a pending listing creation request by its listing slug and approve or reject it.
export async function reviewListingCreation(slug: string, approve: boolean, acceptedFields?: string[]) {
  const parsed = parseListingSlugId(slug);
  if (!parsed) return { success: false, error: 'Invalid listing slug.' };
  return reviewListingChangeAction({ changeId: parsed.id, propertyId: parsed.id, approve, acceptedFields });
}

// Review a specific listing change request by its request slug or request ID.
export async function reviewListingChangeRequests(changeId: string, approve: boolean, acceptedFields?: string[]) {
  return reviewListingChangeAction({ changeId, approve, acceptedFields });
}

// Review a pending listing deletion request by its listing slug.
export async function reviewListingDeletionRequest(slug: string, approve: boolean) {
  const parsed = parseListingSlugId(slug);
  if (!parsed) return { success: false, error: 'Invalid listing slug.' };
  const request = await prisma.listingChange.findFirst({
    where: { propertyId: parsed.id, requestType: 'deletion', status: 'pending' },
    orderBy: { createdOn: 'desc' },
    select: { id: true },
  });
  if (!request) return { success: false, error: 'Pending deletion request not found.' };
  return reviewListingChangeAction({ changeId: request.id, propertyId: parsed.id, approve });
}
