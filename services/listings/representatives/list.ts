import { prisma } from '@neup/core/database/prisma';
import { logica } from '@neup/logica';
import { listingSlugWhere, parseListingSlugId } from '@/services/listings/slug';

const RETURNED_ROLES = ['listingOwner', 'listingParty', 'listingSubParty', 'propertyOwner'] as const;
type RepresentativeRole = typeof RETURNED_ROLES[number];

export type ListingRepresentative = {
  accountId: string;
  role: RepresentativeRole;
  accountType: string;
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
export async function listListingRepresentatives(input: { slug: string; authToken?: string | null }): Promise<{ representatives: ListingRepresentativeGroups } | { error: 'invalid_slug' } | null> {
  const parsedSlug = parseListingSlugId(input.slug);
  if (!parsedSlug) return { error: 'invalid_slug' };

  let accountId: string | null = null;
  const authToken = input.authToken?.trim();
  if (authToken) {
    try {
      const verification = await logica.account.auth.verify(authToken);
      const verifiedAccountId = verification?.payload?.aid;
      if (verification?.valid && typeof verifiedAccountId === 'string' && verifiedAccountId.trim()) {
        accountId = verifiedAccountId.trim();
      }
    } catch {
      // Invalid optional credentials use the public representative visibility.
    }
  }

  const listing = await prisma.listing.findFirst({
    where: listingSlugWhere(input.slug) ?? undefined,
    select: { id: true },
  });
  if (!listing || listing.id !== parsedSlug.id) return null;

  const records = await prisma.listingsRepresentatives.findMany({
    where: { listingId: listing.id, role: { in: [...RETURNED_ROLES] } },
    include: { representative: { select: { id: true, accountType: true, displayName: true, displayImage: true } } },
    orderBy: [{ role: 'asc' }, { id: 'asc' }],
  });
  const accountRepresentatives = accountId
    ? records.filter((record) => record.representativeId === accountId)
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
      accountType: record.representative.accountType,
      name: record.representative.displayName,
      image: record.representative.displayImage,
      status: record.status,
    });
  }
  return { representatives: {
    listingOwner: grouped.listingOwner,
    listingParty: grouped.listingParty,
    listingSubParty: grouped.listingSubParty,
    ...(canViewPropertyOwners ? { propertyOwner: grouped.propertyOwner } : {}),
  } };
}
