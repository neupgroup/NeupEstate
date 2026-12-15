import { prisma } from '@neup/core/database/prisma';
import type { Prisma } from '@/prisma/client';
import type { CanvasContext } from './_shared';
import { sectionData } from './_shared';
import { requireIdentity } from '@/services/listings/action-helpers';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';

const roomKeys = [
  'bedrooms',
  'bathrooms',
  'kitchens',
  'diningRooms',
  'livingRooms',
  'attachedBathrooms',
  'homeOffices',
  'libraries',
  'studyRooms',
  'meetingRooms',
  'guestRooms',
  'workersCabins',
  'poojaRooms',
  'storeRooms',
  'carParkingSpots',
  'bikeParkingSpots',
];

// Ensure room and parking counts are non-negative whole numbers.
function validateRoomCounts(data: Record<string, unknown>) {
  for (const key of roomKeys) {
    const value = data[key];
    if (value === undefined) continue;

    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
      throw Object.assign(new Error(`${key} must be a non-negative whole number.`), {
        code: 'invalid_spacings',
        status: 400,
      });
    }
  }
}

// Separate room and parking counts from distances to nearby places.
function splitSpacings(data: Record<string, unknown>) {
  const rooms = Object.fromEntries(
    Object.entries(data).filter(([key]) => roomKeys.includes(key)),
  );
  const distances = Object.fromEntries(
    Object.entries(data).filter(([key]) => !roomKeys.includes(key)),
  );

  return { rooms, distances };
}

// Read existing details so saving spacings preserves other listing fields.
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

// Validate and save room counts and nearby-distance values.
export async function saveSpacings(context: CanvasContext, input: unknown) {
  const data = sectionData(input, 'spacings');
  validateRoomCounts(data);

  const { rooms, distances } = splitSpacings(data);
  const details = await getListingDetails(context.listingId);

  await prisma.listing.update({
    where: { id: context.listingId },
    data: {
      ...(Object.keys(distances).length ? { distancing: distances as never } : {}),
      details: { ...details, ...rooms, ...distances } as never,
    },
  });

  return {
    listingId: context.listingId,
    spacings: rooms,
    distances,
  };
}

// Validate and save requested room counts and distance values to the pending change.
export async function requestUpdateSpacings(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.edit);
  const spacings = sectionData(input, 'spacings');
  validateRoomCounts(spacings);
  const change = await prisma.listingChange.findFirst({
    where: { propertyId: context.listingId, accountId: context.accountId, status: { in: ['creation_draft', 'creation_pending', 'creating'] }, isApproved: null },
    orderBy: { modifiedOn: 'desc' },
    select: { id: true, data: true },
  });
  if (!change) throw Object.assign(new Error('Pending listing creation change was not found.'), { code: 'change_not_found', status: 404 });
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data) ? change.data as Record<string, unknown> : {};
  const current = data.spacings && typeof data.spacings === 'object' && !Array.isArray(data.spacings)
    ? data.spacings as Record<string, unknown>
    : {};
  await prisma.listingChange.update({
    where: { id: change.id },
    data: { data: { ...data, spacings: { ...current, ...spacings }, spacingsApproved: false } as Prisma.InputJsonValue, modifiedOn: new Date() },
  });
  return { listingId: context.listingId, changeId: change.id, spacings: { ...current, ...spacings } };
}

// Approve and apply spacings stored on a pending change.
export async function approveUpdateSpacings(changeId: string) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, accountId: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending spacings change was not found.'), {
      code: 'change_not_found',
      status: 404,
    });
  }
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  if (!data.spacings || typeof data.spacings !== 'object' || Array.isArray(data.spacings)) {
    throw Object.assign(new Error('The change log does not contain spacings.'), { code: 'spacings_update_not_found', status: 400 });
  }
  const spacings = data.spacings as Record<string, unknown>;
  await saveSpacings({ listingId: change.propertyId, accountId: change.accountId ?? reviewerId }, spacings);
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, spacingsApproved: true, spacingsRejected: false } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });
  return { listingId: change.propertyId, changeId: change.id, spacings, approved: true };
}

// Reject spacings without changing the listing.
export async function rejectUpdateSpacings(changeId: string) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending spacings change was not found.'), {
      code: 'change_not_found',
      status: 404,
    });
  }
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  if (!data.spacings || typeof data.spacings !== 'object' || Array.isArray(data.spacings)) {
    throw Object.assign(new Error('The change log does not contain spacings.'), { code: 'spacings_update_not_found', status: 400 });
  }
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, spacingsApproved: false, spacingsRejected: true } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });
  return { listingId: change.propertyId, changeId: change.id, rejected: true };
}
