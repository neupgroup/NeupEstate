import { prisma } from '@neup/core/database/prisma';
import type { Prisma } from '@/prisma/client';
import { EarningsSchema } from '@/types/listing';
import type { CanvasContext } from './_shared';
import { sectionData } from './_shared';
import { requireIdentity } from '@/services/listings/action-helpers';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';

// Read earnings from its section envelope or from the supplied earnings object.
function getEarningsInput(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw Object.assign(new Error('Earnings data must be an object.'), {
      code: 'invalid_data',
      status: 400,
    });
  }

  return sectionData(input, 'earnings');
}

// Load the saved earnings section for a listing draft.
export async function getEarnings(context: CanvasContext) {
  const listing = await prisma.listing.findUnique({
    where: { id: context.listingId },
    select: { earnings: true },
  });
  if (!listing) {
    throw Object.assign(new Error('Listing was not found.'), { code: 'listing_not_found', status: 404 });
  }

  return { listingId: context.listingId, earnings: listing.earnings ?? null };
}

// Validate earnings and store the requested values on the pending creation change log.
export async function requestUpdateEarnings(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.edit);
  const earnings = EarningsSchema.parse(getEarningsInput(input));
  const change = await prisma.listingChange.findFirst({
    where: {
      propertyId: context.listingId,
      accountId: context.accountId,
      isApproved: null,
      status: { in: ['creation_draft', 'creation_pending', 'creating'] },
    },
    orderBy: { modifiedOn: 'desc' },
    select: { id: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending listing creation change was not found.'), {
      code: 'change_not_found',
      status: 404,
    });
  }

  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, earnings, earningsApproved: false } as Prisma.InputJsonValue,
      modifiedOn: new Date(),
    },
  });

  return { listingId: context.listingId, changeId: change.id, earnings };
}

// Approve and apply the earnings values stored on a pending change log.
export async function approveUpdateEarnings(changeId: string) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending earnings change was not found.'), {
      code: 'change_not_found',
      status: 404,
    });
  }

  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  if (!data.earnings || typeof data.earnings !== 'object' || Array.isArray(data.earnings)) {
    throw Object.assign(new Error('The change log does not contain an earnings update.'), {
      code: 'earnings_update_not_found',
      status: 400,
    });
  }
  const earnings = EarningsSchema.parse(data.earnings);

  await prisma.listing.update({
    where: { id: change.propertyId },
    data: { earnings: earnings as Prisma.InputJsonValue },
  });
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, earningsApproved: true, earningsRejected: false } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });

  return { listingId: change.propertyId, changeId: change.id, earnings, approved: true };
}

// Reject the earnings portion of a pending change without applying it.
export async function rejectUpdateEarnings(changeId: string) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending earnings change was not found.'), {
      code: 'change_not_found',
      status: 404,
    });
  }

  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  if (!data.earnings || typeof data.earnings !== 'object' || Array.isArray(data.earnings)) {
    throw Object.assign(new Error('The change log does not contain an earnings update.'), {
      code: 'earnings_update_not_found',
      status: 400,
    });
  }

  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, earningsApproved: false, earningsRejected: true } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });

  return { listingId: change.propertyId, changeId: change.id, rejected: true };
}
