import { prisma } from '@neup/core/database/prisma';
import { getListingSlugId } from '@/services/listings/slug';

export type ListingCollectionAccess = 'unlisted' | 'public' | 'private';
type ListingCollectionRole = 'owner' | 'creator' | 'modifier';

// Check collection membership or public visibility before exposing collection content.
export async function canAccessListingCollection(input: { collectionId: string; accountId?: string | null }) {
  const collection = await prisma.listingCollection.findUnique({ where: { id: input.collectionId }, select: { access: true } });
  if (!collection) return false;
  if (collection.access !== 'private') return true;
  if (!input.accountId) return false;
  return Boolean(await prisma.accessCollection.findUnique({ where: { collectionId_targetId: { collectionId: input.collectionId, targetId: input.accountId } }, select: { id: true } }));
}

// Require an access record with a role before allowing collection changes.
async function hasCollectionRole(input: { collectionId: string; accountId: string; roles: ListingCollectionRole[] }) {
  return Boolean(await prisma.accessCollection.findFirst({
    where: { collectionId: input.collectionId, targetId: input.accountId, role: { in: input.roles } },
    select: { id: true },
  }));
}

// List collections owned by one authenticated account.
export async function listListingCollections(accountId: string) {
  const memberships = await prisma.accessCollection.findMany({
    where: { targetId: accountId, role: { in: ['owner', 'creator', 'modifier'] } },
    orderBy: { collection: { updatedOn: 'desc' } },
    include: { collection: { include: { _count: { select: { listings: true } } } } },
  });
  return memberships.map(({ collection, role }) => ({ ...collection, role, propertyCount: collection._count.listings }));
}

// List public collections created or managed by one account for its public profile.
export async function listPublicListingCollections(accountId: string) {
  const memberships = await prisma.accessCollection.findMany({
    where: {
      targetId: accountId,
      role: { in: ['owner', 'creator', 'modifier'] },
      collection: { access: 'public' },
    },
    orderBy: { collection: { updatedOn: 'desc' } },
    include: {
      collection: {
        include: {
          listings: { where: { listing: { status: 'ACTIVE' } }, select: { id: true } },
        },
      },
    },
  });
  return memberships.map(({ collection }) => ({
    id: collection.id,
    title: collection.title,
    propertyCount: collection.listings.length,
  }));
}

// Read one public collection and its active listings for unauthenticated visitors.
export async function getPublicListingCollectionById(collectionId: string) {
  const collection = await prisma.listingCollection.findFirst({
    where: { id: collectionId, access: 'public' },
    include: {
      accessRecords: {
        where: { role: 'creator' },
        take: 1,
        select: { target: { select: { neupId: true } } },
      },
      listings: {
        where: { listing: { status: 'ACTIVE' } },
        include: {
          listing: {
            select: { id: true, slug: true, title: true, location: true, media: true, priceListed: true, priceCurrency: true },
          },
        },
      },
    },
  });
  if (!collection) return null;
  return {
    id: collection.id,
    title: collection.title,
    accountNeupId: collection.accessRecords[0]?.target.neupId ?? null,
    properties: collection.listings.map(({ listing }) => ({ ...listing, slug: getListingSlugId(listing) })),
  };
}

// Create a collection with a validated title and access setting.
export async function createListingCollection(input: { accountId: string; title: string; access: ListingCollectionAccess }) {
  return prisma.listingCollection.create({
    data: {
      title: input.title,
      access: input.access,
      accessRecords: { create: { targetId: input.accountId, role: 'creator' } },
    },
  });
}

// Load an owned collection and its active listings using canonical public slugs.
export async function getListingCollectionById(input: { id: string; accountId: string }) {
  const collection = await prisma.listingCollection.findFirst({
    where: { id: input.id },
    include: { listings: { include: { listing: { select: { id: true, slug: true, title: true, location: true, media: true, priceListed: true, priceCurrency: true } } } } },
  });
  if (!collection) return null;
  const hasPrivateAccess = collection.access !== 'private' || await canAccessListingCollection({ collectionId: input.id, accountId: input.accountId });
  if (!hasPrivateAccess) return null;
  return {
    id: collection.id,
    title: collection.title,
    access: collection.access,
    createdOn: collection.createdOn,
    updatedOn: collection.updatedOn,
    properties: collection.listings.map(({ listing }) => ({ ...listing, slug: getListingSlugId(listing) })),
  };
}

// List active listings created by the account, returning public slug identifiers for collection actions.
export async function listCreatedListingsForCollections(accountId: string) {
  const listings = await prisma.listing.findMany({
    where: {
      status: 'ACTIVE',
      changes: { some: { createdById: accountId, status: { in: ['approved', 'accepted'] } } },
    },
    select: { id: true, slug: true, title: true, location: true, media: true, priceListed: true, priceCurrency: true },
    orderBy: { createdAt: 'desc' },
  });
  return listings.map((listing) => ({ ...listing, slug: getListingSlugId(listing) }));
}

// Update a collection's editable metadata when the account has a collection role.
export async function updateListingCollection(input: { collectionId: string; accountId: string; title: string; access: ListingCollectionAccess }) {
  if (!await hasCollectionRole({ collectionId: input.collectionId, accountId: input.accountId, roles: ['owner', 'creator', 'modifier'] })) return null;
  return prisma.listingCollection.update({
    where: { id: input.collectionId },
    data: { title: input.title, access: input.access },
    select: { id: true, title: true, access: true, createdOn: true, updatedOn: true },
  });
}

// Add an active listing to an owned collection by canonical slug--id.
export async function addListingToCollection(input: { collectionId: string; accountId: string; slug: string }) {
  const [collection, parsed] = await Promise.all([
    prisma.listingCollection.findUnique({ where: { id: input.collectionId }, select: { id: true } }),
    Promise.resolve(input.slug.match(/^(.+)--([0-9a-f-]{36})$/i)),
  ]);
  if (!collection) return { error: 'Collection not found.', status: 404 as const };
  if (!await hasCollectionRole({ collectionId: input.collectionId, accountId: input.accountId, roles: ['owner', 'creator', 'modifier'] })) return { error: 'Forbidden.', status: 403 as const };
  if (!parsed) return { error: 'Provide a canonical listing slug.', status: 400 as const };
  const listing = await prisma.listing.findFirst({ where: { id: parsed[2], slug: parsed[1], status: 'ACTIVE' }, select: { id: true } });
  if (!listing) return { error: 'Active listing not found.', status: 404 as const };
  await prisma.listingCollectionProperty.upsert({
    where: { collectionId_listingId: { collectionId: collection.id, listingId: listing.id } },
    create: { collectionId: collection.id, listingId: listing.id },
    update: {},
  });
  return { success: true as const };
}

// Remove a listing from an owned collection by canonical slug--id.
export async function removeListingFromCollection(input: { collectionId: string; accountId: string; slug: string }) {
  if (!await hasCollectionRole({ collectionId: input.collectionId, accountId: input.accountId, roles: ['owner', 'creator', 'modifier'] })) return { error: 'Forbidden.', status: 403 as const };
  const parsed = input.slug.match(/^(.+)--([0-9a-f-]{36})$/i);
  if (!parsed) return { error: 'Provide a canonical listing slug.', status: 400 as const };
  const deleted = await prisma.listingCollectionProperty.deleteMany({
    where: { collectionId: input.collectionId, listing: { id: parsed[2], slug: parsed[1] } },
  });
  return deleted.count ? { success: true as const } : { error: 'Collection property not found.', status: 404 as const };
}
