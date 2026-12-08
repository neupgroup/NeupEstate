'use server';

import { prisma } from '@neup/core/database/prisma';
import { parseListingSlugId } from '@/services/listings/slug';

type OwnershipResult = { success: true; result: { accountId: string; role: string } } | { success: false; error: { code: string; description: string } };

// Resolve the listing ID from its canonical public slug and ID pair.
async function resolveListingId(slug: string): Promise<string | null> {
  const parsed = parseListingSlugId(slug);
  if (!parsed) return null;
  const row = await prisma.listing.findFirst({ where: { id: parsed.id, slug: parsed.slug }, select: { id: true } });
  if (row || parsed.slug !== '') return row?.id ?? null;
  return (await prisma.listing.findFirst({ where: { id: parsed.id, slug: null }, select: { id: true } }))?.id ?? null;
}

// Replace the sole representative for a role after checking the account exists.
async function setRepresentative(slug: string, accountId: string, role: 'listingOwner' | 'listingParty'): Promise<OwnershipResult> {
  const listingId = await resolveListingId(slug);
  if (!listingId) return ownershipError('listing_not_found', 'Listing was not found.');
  const account = await prisma.account.findUnique({ where: { id: accountId }, select: { id: true } });
  if (!account) return ownershipError('account_not_found', 'Representative account was not found.');
  await prisma.$transaction(async (transaction) => {
    await transaction.listingsRepresentatives.deleteMany({ where: { listingId, role } });
    await transaction.listingsRepresentatives.create({ data: { listingId, representativeId: account.id, role, status: null } });
  });
  return { success: true, result: { accountId, role } };
}

// Create the listing owner representative when none has been assigned.
export async function defineListingOwner(slug: string, accountId: string): Promise<OwnershipResult> {
  const listingId = await resolveListingId(slug);
  if (!listingId) return ownershipError('listing_not_found', 'Listing was not found.');
  const existing = await prisma.listingsRepresentatives.findFirst({ where: { listingId, role: 'listingOwner' }, select: { representativeId: true } });
  if (existing) return ownershipError('listing_owner_already_defined', 'Listing owner is already defined.');
  return setRepresentative(slug, accountId, 'listingOwner');
}

// Replace the current listing owner representative.
export async function updateListingOwner(slug: string, accountId: string): Promise<OwnershipResult> {
  return setRepresentative(slug, accountId, 'listingOwner');
}

// Create the listing party representative when none has been assigned.
export async function defineListingParty(slug: string, accountId: string): Promise<OwnershipResult> {
  const listingId = await resolveListingId(slug);
  if (!listingId) return ownershipError('listing_not_found', 'Listing was not found.');
  const existing = await prisma.listingsRepresentatives.findFirst({ where: { listingId, role: 'listingParty' }, select: { representativeId: true } });
  if (existing) return ownershipError('listing_party_already_defined', 'Listing party is already defined.');
  return setRepresentative(slug, accountId, 'listingParty');
}

// Replace the current listing party representative.
export async function updateListingParty(slug: string, accountId: string): Promise<OwnershipResult> {
  return setRepresentative(slug, accountId, 'listingParty');
}

// Add an account as a listing sub-party if it is not already assigned.
export async function addListingSubParty(slug: string, accountId: string): Promise<OwnershipResult> {
  const listingId = await resolveListingId(slug);
  if (!listingId) return ownershipError('listing_not_found', 'Listing was not found.');
  const account = await prisma.account.findUnique({ where: { id: accountId }, select: { id: true } });
  if (!account) return ownershipError('account_not_found', 'Representative account was not found.');
  const existing = await prisma.listingsRepresentatives.findFirst({ where: { listingId, representativeId: accountId, role: 'listingSubParty' }, select: { id: true } });
  if (existing) return { success: true, result: { accountId, role: 'listingSubParty' } };
  await prisma.listingsRepresentatives.create({ data: { listingId, representativeId: accountId, role: 'listingSubParty', status: null } });
  return { success: true, result: { accountId, role: 'listingSubParty' } };
}

// Remove an account's listing sub-party relationship.
export async function removeListingSubParty(slug: string, accountId: string): Promise<OwnershipResult> {
  const listingId = await resolveListingId(slug);
  if (!listingId) return ownershipError('listing_not_found', 'Listing was not found.');
  const result = await prisma.listingsRepresentatives.deleteMany({ where: { listingId, representativeId: accountId, role: 'listingSubParty' } });
  if (!result.count) return ownershipError('listing_sub_party_not_found', 'Listing sub-party was not found.');
  return { success: true, result: { accountId, role: 'listingSubParty' } };
}

// Add a property owner client to the listing.
export async function addPropertyOwner(slug: string, ownerClientId: string, isPrimaryOwner = false): Promise<OwnershipResult> {
  const listingId = await resolveListingId(slug);
  if (!listingId) return ownershipError('listing_not_found', 'Listing was not found.');
  const owner = await prisma.propertyOwner.upsert({
    where: { propertyId_ownerClientId: { propertyId: listingId, ownerClientId } },
    create: { propertyId: listingId, ownerClientId, isPrimaryOwner },
    update: { isPrimaryOwner },
    select: { ownerClientId: true },
  });
  return { success: true, result: { accountId: owner.ownerClientId, role: 'propertyOwner' } };
}

// Remove a property owner client from the listing.
export async function removePropertyOwner(slug: string, ownerClientId: string): Promise<OwnershipResult> {
  const listingId = await resolveListingId(slug);
  if (!listingId) return ownershipError('listing_not_found', 'Listing was not found.');
  const result = await prisma.propertyOwner.deleteMany({ where: { propertyId: listingId, ownerClientId } });
  if (!result.count) return ownershipError('property_owner_not_found', 'Property owner was not found.');
  return { success: true, result: { accountId: ownerClientId, role: 'propertyOwner' } };
}

// Return a consistent ownership error value.
function ownershipError(code: string, description: string): Extract<OwnershipResult, { success: false }> {
  return { success: false, error: { code, description } };
}
