import { prisma } from '@neup/core/database/prisma';
import { listingSlugWhere, parseListingSlugId } from '@/services/listings/slug';

export type CurrentListingRepresentative = {
  id: string;
  accountId: string;
  type: 'owner' | 'listingParty';
  role: 'propertyOwner' | 'listingParty';
  name: string | null;
  isPrimaryOwner: boolean;
};

// Return the authenticated account's non-public listing roles; listingOwner is included in the public response.
export async function getCurrentListingRepresentatives(input: {
  slug: string;
  accountId: string;
}): Promise<CurrentListingRepresentative[]> {
  const parsedSlug = parseListingSlugId(input.slug);
  if (!parsedSlug) return [];

  const listing = await prisma.listing.findFirst({
    where: listingSlugWhere(input.slug) ?? undefined,
    select: { id: true },
  });
  if (!listing || listing.id !== parsedSlug.id) return [];

  const representatives = await prisma.listingsRepresentatives.findMany({
    where: {
      listingId: parsedSlug.id,
      representativeId: input.accountId,
      role: { in: ['propertyOwner', 'listingParty'] },
    },
    include: { representative: { select: { id: true, displayName: true } } },
  });

  return representatives.flatMap((representative) => {
    if (representative.role !== 'propertyOwner' && representative.role !== 'listingParty') return [];
    return [{
      id: representative.representative.id,
      accountId: representative.representative.id,
      type: representative.role === 'propertyOwner' ? 'owner' as const : 'listingParty' as const,
      role: representative.role,
      name: representative.representative.displayName,
      isPrimaryOwner: false,
    }];
  });
}
