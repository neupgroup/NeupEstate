import { prisma } from '@neup/core/database/prisma';
import { listingSlugWhere, parseListingSlugId } from '@/services/listings/slug';

const RETURNED_ROLES = ['listingOwner', 'listingParty', 'listingSubParty', 'propertyOwner'] as const;
type RepresentativeRole = typeof RETURNED_ROLES[number];

export type ListingRepresentative = {
  accountId: string;
  role: RepresentativeRole;
  name: string | null;
  image: string | null;
  status: string | null;
};

export type ListingRepresentativeGroups = {
  listingOwner: ListingRepresentative[];
  listingParty: ListingRepresentative[];
  listingSubParty: ListingRepresentative[];
  propertyOwner?: ListingRepresentative[];
};

// Get the listing's representatives with property owner visibility based on the viewer's role.
export async function listListingRepresentatives(input: { slug: string; accountId?: string | null }): Promise<ListingRepresentativeGroups | null> {
  const parsedSlug = parseListingSlugId(input.slug);
  if (!parsedSlug) return null;

  const listing = await prisma.listing.findFirst({
    where: listingSlugWhere(input.slug) ?? undefined,
    select: { id: true },
  });
  if (!listing || listing.id !== parsedSlug.id) return null;

  const records = await prisma.listingsRepresentatives.findMany({
    where: { listingId: listing.id, role: { in: [...RETURNED_ROLES] } },
    include: { representative: { select: { id: true, displayName: true, displayImage: true } } },
    orderBy: [{ role: 'asc' }, { id: 'asc' }],
  });
  const accountRepresentatives = input.accountId
    ? records.filter((record) => record.representativeId === input.accountId)
    : [];
  const canViewPropertyOwners = accountRepresentatives.some((record) =>
    record.role === 'listingOwner' || record.role === 'listingParty' || record.role === 'propertyOwner'
  );
  const visibleRecords = canViewPropertyOwners
    ? records
    : records.filter((record) => record.role !== 'propertyOwner');
  const grouped: Record<RepresentativeRole, ListingRepresentative[]> = {
    listingOwner: [],
    listingParty: [],
    listingSubParty: [],
    propertyOwner: [],
  };

  for (const record of visibleRecords) {
    if (!RETURNED_ROLES.includes(record.role as RepresentativeRole)) continue;
    const role = record.role as RepresentativeRole;
    grouped[role].push({
      accountId: record.representative.id,
      role,
      name: record.representative.displayName,
      image: record.representative.displayImage,
      status: record.status,
    });
  }
  return {
    listingOwner: grouped.listingOwner,
    listingParty: grouped.listingParty,
    listingSubParty: grouped.listingSubParty,
    ...(canViewPropertyOwners ? { propertyOwner: grouped.propertyOwner } : {}),
  };
}
