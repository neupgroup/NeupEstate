import { prisma } from '@neup/core/database/prisma';
import { listingSlugWhere } from '@/services/listings/slug';

export type CurrentListingRepresentative = {
  id: string;
  accountId: string;
  type: 'owner';
  role: 'propertyOwner';
  name: string | null;
  isPrimaryOwner: boolean;
};

// Return the authenticated account's property-owner role, excluding listing-owner-only roles.
export async function getCurrentListingRepresentative(input: {
  slug: string;
  accountId: string;
}): Promise<CurrentListingRepresentative | null> {
  const listing = await prisma.listing.findFirst({
    where: listingSlugWhere(input.slug) ?? undefined,
    select: { id: true },
  });
  if (!listing) return null;

  const representative = await prisma.listingsRepresentatives.findFirst({
    where: {
      listingId: listing.id,
      representativeId: input.accountId,
      role: { in: ['propertyOwner', 'listingOwner_propertyOwner'] },
    },
    include: { representative: { select: { id: true, displayName: true } } },
  });
  if (!representative) return null;

  return {
    id: representative.representative.id,
    accountId: representative.representative.id,
    type: 'owner',
    role: 'propertyOwner',
    name: representative.representative.displayName,
    isPrimaryOwner: false,
  };
}
