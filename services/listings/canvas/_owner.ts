import { prisma } from '@neup/core/database/prisma';
import type { Prisma } from '@/prisma/client';
import { parseListingSlugId } from '@/services/listings/slug';
import { OwnerSchema } from '@/types/listing';
import type { CreateListingInput } from '@/types';
import type { CanvasContext } from './_shared';
import { requireIdentity } from '@/services/listings/action-helpers';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';

type OwnerInput = {
  ownerClientId: string;
  isPrimaryOwner?: boolean;
};

// Resolve a canonical listing slug and verify it belongs to an editable account.
async function findOwnedListing(slug: string, accountId: string) {
  const identity = parseListingSlugId(slug);
  if (!identity) return null;

  return prisma.listing.findFirst({
    where: {
      id: identity.id,
      slug: identity.slug,
      representatives: {
        some: {
          representativeId: accountId,
          role: { in: ['listingOwner', 'listingParty'] },
        },
      },
    },
    select: { id: true },
  });
}

// Read owners from the supported owner section payload shapes.
function getOwnerEntries(input: unknown): unknown[] {
  if (!input || typeof input !== 'object') {
    throw Object.assign(new Error('Owner data must be an object.'), {
      code: 'invalid_data',
      status: 400,
    });
  }

  if (Array.isArray(input)) return input;

  const outer = input as Record<string, unknown>;
  if (Array.isArray(outer.owners)) return outer.owners;
  if (Array.isArray(outer.owner)) return outer.owner;
  return [];
}

// Parse owner entries and enforce the listing's owner count and uniqueness rules.
function parseOwners(input: unknown) {
  const owners = getOwnerEntries(input).map((owner) => OwnerSchema.parse(owner));

  if (owners.length > 4) {
    throw Object.assign(new Error('A listing can have up to four owners.'), {
      code: 'too_many_owners',
      status: 400,
    });
  }

  const ids = owners.map((owner) => owner.ownerClientId);
  if (new Set(ids).size !== ids.length) {
    throw Object.assign(new Error('The same client cannot be selected more than once.'), {
      code: 'duplicate_owner',
      status: 400,
    });
  }

  return owners;
}

// Confirm every selected owner is a client of the current account.
async function validateOwnerClients(context: CanvasContext, ownerIds: string[]) {
  const valid = await prisma.lead.findMany({
    where: { id: { in: ownerIds }, belongsTo: context.accountId },
    select: { id: true },
  });

  if (valid.length !== ownerIds.length) {
    throw Object.assign(new Error('Every owner must be a client belonging to your account.'), {
      code: 'invalid_owner',
      status: 400,
    });
  }
}

// Validate owner clients and replace the listing's owner relationships.
export async function saveOwner(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.editOwner);
  return persistOwnerList(context, input);
}

// Validate and apply owner relations for an already authorized listing operation.
async function persistOwnerList(context: CanvasContext, input: unknown) {
  const owners = parseOwners(input);
  const ownerIds = owners.map((owner) => owner.ownerClientId);
  await validateOwnerClients(context, ownerIds);

  await prisma.$transaction(async (transaction) => {
    await transaction.propertyOwner.deleteMany({
      where: { propertyId: context.listingId },
    });

    if (owners.length) {
      await transaction.propertyOwner.createMany({
        data: owners.map((owner, index) => ({
          propertyId: context.listingId,
          ownerClientId: owner.ownerClientId,
          isPrimaryOwner: owner.isPrimaryOwner || index === 0,
        })),
      });
    }
  });

  return {
    listingId: context.listingId,
    owners,
  };
}

// Replace owner relations for trusted listing create and full-update persistence.
export async function replacePropertyOwnersByListingId(
  listingId: string,
  owners: CreateListingInput['owners'] = [],
) {
  await requirePermission(PERMISSIONS.estate.listings.create);
  const normalizedOwners = (Array.isArray(owners) ? owners : []).filter(
    (owner) => typeof owner.ownerClientId === 'string' && owner.ownerClientId.trim(),
  );

  await prisma.$transaction(async (transaction) => {
    await transaction.propertyOwner.deleteMany({ where: { propertyId: listingId } });
    if (!normalizedOwners.length) return;

    await transaction.propertyOwner.createMany({
      data: normalizedOwners.map((owner, index) => ({
        propertyId: listingId,
        ownerClientId: owner.ownerClientId.trim(),
        isPrimaryOwner: owner.isPrimaryOwner ?? index === 0,
      })),
    });
  });
}

// Add or retain one owner client and optionally mark it as the primary owner.
export async function addOwner(
  slug: string,
  accountId: string,
  ownerClientId: string,
  isPrimaryOwner = false,
) {
  await requirePermission(PERMISSIONS.estate.listings.editOwner);
  return saveSingleOwner(slug, accountId, ownerClientId, isPrimaryOwner);
}

// Update an existing owner's primary status without changing the owner client.
export async function updateOwner(
  slug: string,
  accountId: string,
  ownerClientId: string,
  isPrimaryOwner: boolean,
) {
  await requirePermission(PERMISSIONS.estate.listings.editOwner);
  const listing = await findOwnedListing(slug, accountId);
  if (!listing) return listingError('listing_not_found', 'Listing was not found.');

  const owner = await prisma.propertyOwner.findFirst({
    where: { propertyId: listing.id, ownerClientId, ownerClient: { belongsTo: accountId } },
    select: { id: true },
  });
  if (!owner) return listingError('owner_not_found', 'Owner was not linked to this listing.');

  await prisma.$transaction(async (transaction) => {
    if (isPrimaryOwner) {
      await transaction.propertyOwner.updateMany({
        where: { propertyId: listing.id },
        data: { isPrimaryOwner: false },
      });
    }

    await transaction.propertyOwner.update({
      where: { id: owner.id },
      data: { isPrimaryOwner },
    });
  });

  return { success: true as const, result: { ownerClientId, isPrimaryOwner } };
}

// Remove an owner client from the listing after confirming account ownership.
export async function dropOwner(slug: string, accountId: string, ownerClientId: string) {
  await requirePermission(PERMISSIONS.estate.listings.editOwner);
  const listing = await findOwnedListing(slug, accountId);
  if (!listing) return listingError('listing_not_found', 'Listing was not found.');

  const result = await prisma.propertyOwner.deleteMany({
    where: {
      propertyId: listing.id,
      ownerClientId,
      ownerClient: { belongsTo: accountId },
    },
  });
  if (!result.count) return listingError('owner_not_found', 'Owner was not linked to this listing.');

  return { success: true as const, result: { ownerClientId } };
}

// List owner clients linked to a listing owned by the current account.
export async function getOwners(slug: string, accountId: string) {
  await requirePermission(PERMISSIONS.estate.listings.viewOwners);
  const listing = await findOwnedListing(slug, accountId);
  if (!listing) return listingError('listing_not_found', 'Listing was not found.');

  const owners = await prisma.propertyOwner.findMany({
    where: { propertyId: listing.id, ownerClient: { belongsTo: accountId } },
    select: { ownerClientId: true, isPrimaryOwner: true },
    orderBy: { isPrimaryOwner: 'desc' },
  });

  return { success: true as const, result: { owners } };
}

// List the owner records for a listing canvas context, preferring its current pending draft.
export async function listOwners(context: CanvasContext) {
  await requirePermission(PERMISSIONS.estate.listings.viewOwners);
  const change = await prisma.listingChange.findFirst({
    where: {
      propertyId: context.listingId,
      accountId: context.accountId,
      status: { in: ['creation_draft', 'creation_pending', 'creating'] },
      isApproved: null,
    },
    orderBy: { modifiedOn: 'desc' },
    select: { data: true },
  });
  const draftData = change?.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  if (Array.isArray(draftData.owners)) {
    return { success: true as const, result: { owners: draftData.owners } };
  }

  const owners = await prisma.propertyOwner.findMany({
    where: { propertyId: context.listingId, ownerClient: { belongsTo: context.accountId } },
    select: { ownerClientId: true, isPrimaryOwner: true },
    orderBy: { isPrimaryOwner: 'desc' },
  });
  return { success: true as const, result: { owners } };
}

// Add an owner to the draft owner list and save the proposed list on its change log.
export async function requestOwnerAddition(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.editOwner);
  const owner = OwnerSchema.parse(getSingleOwnerInput(input));
  const owners = await getDraftOwnerList(context);
  if (owners.some((entry) => entry.ownerClientId === owner.ownerClientId)) {
    throw Object.assign(new Error('This client is already listed as an owner.'), { code: 'duplicate_owner', status: 400 });
  }
  const nextOwners = parseOwners([...owners, owner]);
  await validateOwnerClients(context, [owner.ownerClientId]);
  return saveDraftOwnerList(context, nextOwners);
}

// Remove an owner from the draft owner list and save the proposed list on its change log.
export async function requestOwnerDrop(context: CanvasContext, input: string | { ownerClientId: string }) {
  await requirePermission(PERMISSIONS.estate.listings.editOwner);
  const ownerClientId = typeof input === 'string' ? input : input.ownerClientId;
  const owners = await getDraftOwnerList(context);
  const nextOwners = owners.filter((owner) => owner.ownerClientId !== ownerClientId);
  if (nextOwners.length === owners.length) {
    throw Object.assign(new Error('Owner was not linked to this listing.'), { code: 'owner_not_found', status: 404 });
  }
  return saveDraftOwnerList(context, nextOwners);
}

// Update an owner entry in the draft owner list and save the proposed list on its change log.
export async function requestOwnerUpdate(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.editOwner);
  const owner = OwnerSchema.parse(getSingleOwnerInput(input));
  const owners = await getDraftOwnerList(context);
  const existingIndex = owners.findIndex((entry) => entry.ownerClientId === owner.ownerClientId);
  if (existingIndex === -1) {
    throw Object.assign(new Error('Owner was not linked to this listing.'), { code: 'owner_not_found', status: 404 });
  }
  const nextOwners = owners.map((entry, index) => index === existingIndex ? { ...entry, ...owner } : entry);
  if (owner.isPrimaryOwner) {
    nextOwners.forEach((entry, index) => {
      entry.isPrimaryOwner = index === existingIndex;
    });
  }
  return saveDraftOwnerList(context, parseOwners(nextOwners));
}

// Request a complete replacement owner list from a full listing payload.
export async function requestUpdateOwners(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.editOwner);
  const owners = parseOwners(input);
  await validateOwnerClients(context, owners.map((owner) => owner.ownerClientId));
  return saveDraftOwnerList(context, owners);
}

// Apply the owner list from a pending change log to the listing.
export async function approveOwnerUpdate(changeId: string) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, accountId: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending owner change was not found.'), { code: 'change_not_found', status: 404 });
  }
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  if (!Array.isArray(data.owners)) {
    throw Object.assign(new Error('The change log does not contain an owner update.'), { code: 'owner_update_not_found', status: 400 });
  }

  const context = { listingId: change.propertyId, accountId: change.accountId ?? reviewerId };
  const owners = parseOwners(data.owners);
  await validateOwnerClients(context, owners.map((owner) => owner.ownerClientId));
  await persistOwnerList(context, { owners });
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, ownersApproved: true, ownersRejected: false } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });

  return { listingId: change.propertyId, changeId: change.id, owners, approved: true };
}

// Reject the owner list on a pending change log without applying it.
export async function rejectOwnerUpdate(changeId: string) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending owner change was not found.'), { code: 'change_not_found', status: 404 });
  }
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  if (!Array.isArray(data.owners)) {
    throw Object.assign(new Error('The change log does not contain an owner update.'), { code: 'owner_update_not_found', status: 400 });
  }

  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, ownersApproved: false, ownersRejected: true } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });

  return { listingId: change.propertyId, changeId: change.id, rejected: true };
}

// Read one owner entry from the supported request payload forms.
function getSingleOwnerInput(input: unknown): unknown {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return input;
  const data = input as Record<string, unknown>;
  return data.owner && typeof data.owner === 'object' ? data.owner : data;
}

// Load the current owner draft or use the saved owner relationships as its starting point.
async function getDraftOwnerList(context: CanvasContext) {
  const change = await findPendingOwnerChange(context);
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  if (Array.isArray(data.owners)) return parseOwners(data.owners);

  const owners = await prisma.propertyOwner.findMany({
    where: { propertyId: context.listingId },
    select: { ownerClientId: true, isPrimaryOwner: true },
    orderBy: { isPrimaryOwner: 'desc' },
  });
  return parseOwners(owners);
}

// Save a proposed owner list without changing the listing's live owner relationships.
async function saveDraftOwnerList(context: CanvasContext, owners: ReturnType<typeof parseOwners>) {
  const change = await findPendingOwnerChange(context);
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, owners, ownersApproved: false } as Prisma.InputJsonValue,
      modifiedOn: new Date(),
    },
  });
  return { listingId: context.listingId, changeId: change.id, owners };
}

// Find the caller's pending creation change log for this listing.
async function findPendingOwnerChange(context: CanvasContext) {
  const change = await prisma.listingChange.findFirst({
    where: {
      propertyId: context.listingId,
      accountId: context.accountId,
      status: { in: ['creation_draft', 'creation_pending', 'creating'] },
      isApproved: null,
    },
    orderBy: { modifiedOn: 'desc' },
    select: { id: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending listing creation change was not found.'), { code: 'change_not_found', status: 404 });
  }
  return change;
}

// Validate the client and create or update its listing owner relation.
async function saveSingleOwner(
  slug: string,
  accountId: string,
  ownerClientId: string,
  isPrimaryOwner: boolean,
) {
  const listing = await findOwnedListing(slug, accountId);
  if (!listing) return listingError('listing_not_found', 'Listing was not found.');

  const client = await prisma.lead.findFirst({
    where: { id: ownerClientId, belongsTo: accountId },
    select: { id: true },
  });
  if (!client) return listingError('owner_not_found', 'Owner client was not found for this account.');

  await prisma.$transaction(async (transaction) => {
    if (isPrimaryOwner) {
      await transaction.propertyOwner.updateMany({
        where: { propertyId: listing.id },
        data: { isPrimaryOwner: false },
      });
    }

    await transaction.propertyOwner.upsert({
      where: { propertyId_ownerClientId: { propertyId: listing.id, ownerClientId } },
      create: { propertyId: listing.id, ownerClientId, isPrimaryOwner },
      update: { isPrimaryOwner },
    });
  });

  return { success: true as const, result: { ownerClientId, isPrimaryOwner } };
}

// Return a consistent listing-owner error result.
function listingError(code: string, description: string) {
  return { success: false as const, error: { code, description } };
}
