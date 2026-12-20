import { prisma } from '@neup/core/database/prisma';

const AGENCY_ACCOUNT_TYPES = new Set(['brand.agency', 'subbrand.agency']);
const DEVELOPER_ACCOUNT_TYPES = new Set(['brand', 'subbrand']);
const REPRESENTATIVE_ROLES = ['listingOwner', 'listingParty', 'listingSubParty'] as const;

export type LocationRepresentative = { slug: string | null; name: string; image: string | null; type: 'Agency' | 'Developer' | 'Agent'; listingCount: number };

// Count each account once per active listing and validate the location slug--id pair before returning ranks.
export async function listLocationRepresentatives(locationSlugId: string): Promise<LocationRepresentative[] | null> {
  const separator = locationSlugId.lastIndexOf('--');
  if (separator < 1) return null;
  const locationSlug = locationSlugId.slice(0, separator);
  const locationId = locationSlugId.slice(separator + 2);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(locationId)) return null;

  const location = await prisma.location.findUnique({ where: { id: locationId }, select: { id: true, slug: true, title: true, status: true } });
  if (!location || location.status !== 'active') return null;
  const canonicalLocationSlug = location.slug ?? location.title.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (canonicalLocationSlug !== locationSlug) return null;

  const listings = await prisma.listing.findMany({
    where: { location: location.id, status: 'active', isApproved: true },
    select: {
      representatives: {
        where: { role: { in: [...REPRESENTATIVE_ROLES] } },
        orderBy: { id: 'asc' },
        select: {
          role: true,
          representative: { select: { id: true, neupId: true, accountType: true, displayName: true, displayImage: true } },
        },
      },
    },
  });

  const counts = new Map<string, { representative: NonNullable<(typeof listings)[number]['representatives'][number]['representative']>; listingCount: number }>();
  for (const listing of listings) {
    const representativesOnListing = new Map<string, typeof listing.representatives[number]['representative']>();
    for (const role of REPRESENTATIVE_ROLES) {
      const matching = listing.representatives.filter((entry) => entry.role === role);
      const selected = role === 'listingOwner' || role === 'listingParty' ? matching.slice(0, 1) : matching;
      for (const entry of selected) representativesOnListing.set(entry.representative.id, entry.representative);
    }
    for (const [accountId, representative] of representativesOnListing) {
      const current = counts.get(accountId);
      counts.set(accountId, { representative, listingCount: (current?.listingCount ?? 0) + 1 });
    }
  }

  return [...counts.values()]
    .flatMap(({ representative, listingCount }) => {
      const type = AGENCY_ACCOUNT_TYPES.has(representative.accountType)
        ? 'Agency'
        : DEVELOPER_ACCOUNT_TYPES.has(representative.accountType)
          ? 'Developer'
          : representative.accountType === 'individual.agent' ? 'Agent' : null;
      if (!type) return [];
      return [{
        slug: representative.neupId,
        name: representative.displayName || representative.neupId || 'Real estate representative',
        image: representative.displayImage,
        type,
        listingCount,
      }];
    })
    .sort((first, second) => second.listingCount - first.listingCount || first.name.localeCompare(second.name));
}
