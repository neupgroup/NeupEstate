import { prisma } from '@neup/core/database/prisma';
import type { Prisma } from '@/prisma/client';
import type { CanvasContext } from './_shared';
import { sectionData } from './_shared';
import { requireIdentity } from '@/services/listings/action-helpers';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';

const publishingKeys = ['isPrivate', 'showMap', 'showOwnerInformation'] as const;

// Check each supplied visibility setting and return only supported booleans.
function getPublishingValues(data: Record<string, unknown>) {
  for (const key of publishingKeys) {
    if (data[key] !== undefined && typeof data[key] !== 'boolean') {
      throw Object.assign(new Error(`${key} must be a boolean.`), {
        code: 'invalid_publishing',
        status: 400,
      });
    }
  }

  return Object.fromEntries(
    publishingKeys
      .filter((key) => typeof data[key] === 'boolean')
      .map((key) => [key, data[key]]),
  );
}

// Load existing listing details so visibility flags do not replace other fields.
async function getListingDetails(listingId: string) {
  const listing = await prisma.listing.findUnique({
    where: { id: listingId },
    select: { details: true },
  });

  if (listing?.details && typeof listing.details === 'object' && !Array.isArray(listing.details)) {
    return listing.details as Record<string, unknown>;
  }

  return {};
}

// Validate and save public visibility settings for the listing.
export async function savePublishing(context: CanvasContext, input: unknown) {
  const data = sectionData(input, 'publishing');
  const values = getPublishingValues(data);
  const details = await getListingDetails(context.listingId);

  await prisma.listing.update({
    where: { id: context.listingId },
    data: { details: { ...details, ...values } as never },
  });

  return {
    listingId: context.listingId,
    ...values,
  };
}

// Store validated publishing settings on the caller's pending listing change.
export async function requestPublishingUpdate(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.edit);
  const values = getPublishingValues(sectionData(input, 'publishing'));
  if (!Object.keys(values).length) {
    throw Object.assign(new Error('Provide at least one publishing setting.'), { code: 'invalid_publishing', status: 400 });
  }
  const change = await prisma.listingChange.findFirst({
    where: { propertyId: context.listingId, accountId: context.accountId, status: { in: ['creation_draft', 'creation_pending', 'creating'] }, isApproved: null },
    orderBy: { modifiedOn: 'desc' },
    select: { id: true, data: true },
  });
  if (!change) throw Object.assign(new Error('Pending listing creation change was not found.'), { code: 'change_not_found', status: 404 });
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data) ? change.data as Record<string, unknown> : {};
  const publishing = data.publishing && typeof data.publishing === 'object' && !Array.isArray(data.publishing)
    ? data.publishing as Record<string, unknown>
    : {};
  await prisma.listingChange.update({
    where: { id: change.id },
    data: { data: { ...data, publishing: { ...publishing, ...values }, publishingApproved: false } as Prisma.InputJsonValue, modifiedOn: new Date() },
  });
  return { listingId: context.listingId, changeId: change.id, publishing: { ...publishing, ...values } };
}

// Approve and apply publishing settings stored on a pending change.
export async function approvePublishingUpdate(changeId: string) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, accountId: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending publishing change was not found.'), {
      code: 'change_not_found',
      status: 404,
    });
  }
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  if (!data.publishing || typeof data.publishing !== 'object' || Array.isArray(data.publishing)) {
    throw Object.assign(new Error('The change log does not contain publishing settings.'), { code: 'publishing_update_not_found', status: 400 });
  }
  const publishing = data.publishing as Record<string, unknown>;
  await savePublishing({ listingId: change.propertyId, accountId: change.accountId ?? reviewerId }, publishing);
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, publishingApproved: true, publishingRejected: false } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });
  return { listingId: change.propertyId, changeId: change.id, publishing, approved: true };
}

// Reject publishing settings without changing the listing.
export async function rejectPublishingUpdate(changeId: string) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending publishing change was not found.'), {
      code: 'change_not_found',
      status: 404,
    });
  }
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  if (!data.publishing || typeof data.publishing !== 'object' || Array.isArray(data.publishing)) {
    throw Object.assign(new Error('The change log does not contain publishing settings.'), { code: 'publishing_update_not_found', status: 400 });
  }
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, publishingApproved: false, publishingRejected: true } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });
  return { listingId: change.propertyId, changeId: change.id, rejected: true };
}
