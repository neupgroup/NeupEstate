'use server';

import { prisma } from '@neup/core/database/prisma';
import { parseListingSlugId } from '@/services/listings/slug';
import type { CreateListingInput } from '@/types';

// Resolve listing identity and require the owner client to be linked to the current account.
async function resolveOwnedListing(slug: string, _accountId: string) {
  const parsed = parseListingSlugId(slug);
  if (!parsed) return null;
  const listing = await prisma.listing.findFirst({ where: { id: parsed.id, slug: parsed.slug }, select: { id: true } });
  if (!listing) return null;
  return listing;
}

// Add an existing owner client to the property and optionally mark it primary.
export async function addOwner(slug: string, accountId: string, ownerClientId: string, isPrimaryOwner = false) {
  const listing = await resolveOwnedListing(slug, accountId);
  if (!listing) return { success: false as const, error: { code: 'listing_not_found', description: 'Listing was not found.' } };
  const client = await prisma.lead.findFirst({ where: { id: ownerClientId, belongsTo: accountId }, select: { id: true } });
  if (!client) return { success: false as const, error: { code: 'owner_not_found', description: 'Owner client was not found for this account.' } };
  if (isPrimaryOwner) await prisma.propertyOwner.updateMany({ where: { propertyId: listing.id }, data: { isPrimaryOwner: false } });
  const owner = await prisma.propertyOwner.upsert({
    where: { propertyId_ownerClientId: { propertyId: listing.id, ownerClientId } },
    create: { propertyId: listing.id, ownerClientId, isPrimaryOwner },
    update: { isPrimaryOwner },
    select: { ownerClientId: true, isPrimaryOwner: true },
  });
  return { success: true as const, result: { ownerClientId: owner.ownerClientId, isPrimaryOwner: owner.isPrimaryOwner } };
}

// Drop an existing owner client from the listing.
export async function dropOwner(slug: string, accountId: string, ownerClientId: string) {
  const listing = await resolveOwnedListing(slug, accountId);
  if (!listing) return { success: false as const, error: { code: 'listing_not_found', description: 'Listing was not found.' } };
  const result = await prisma.propertyOwner.deleteMany({ where: { propertyId: listing.id, ownerClientId, ownerClient: { belongsTo: accountId } } });
  if (!result.count) return { success: false as const, error: { code: 'owner_not_found', description: 'Owner was not linked to this listing.' } };
  return { success: true as const, result: { ownerClientId } };
}

// Replace property owner relations during trusted listing create and full-update operations.
export async function replacePropertyOwnersByListingId(listingId: string, owners: CreateListingInput['owners'] = []) {
  const normalizedOwners = (Array.isArray(owners) ? owners : []).filter((owner) => typeof owner.ownerClientId === 'string' && owner.ownerClientId.trim());
  await prisma.propertyOwner.deleteMany({ where: { propertyId: listingId } });
  if (!normalizedOwners.length) return;
  await prisma.propertyOwner.createMany({
    data: normalizedOwners.map((owner, index) => ({
      propertyId: listingId,
      ownerClientId: owner.ownerClientId.trim(),
      isPrimaryOwner: owner.isPrimaryOwner ?? index === 0,
    })),
  });
}
