import { prisma } from '@neup/core/database/prisma';
import { getListingSlugId } from '@/services/listings/slug';

export type ListingCollectionAccess = 'unlisted' | 'public' | 'private';

// List collections owned by one authenticated account.
export async function listListingCollections(accountId: string) {
  const collections = await prisma.listingCollection.findMany({
    where: { ownedBy: accountId },
    orderBy: { updatedOn: 'desc' },
    include: { _count: { select: { listings: true } } },
  });
  return collections.map(({ _count, ...collection }) => ({ ...collection, propertyCount: _count.listings }));
}

// Create a collection with a validated title and access setting.
export async function createListingCollection(input: { accountId: string; title: string; access: ListingCollectionAccess }) {
  return prisma.listingCollection.create({ data: { title: input.title, access: input.access, ownedBy: input.accountId } });
}

// Load an owned collection and its active listings using canonical public slugs.
export async function getListingCollectionById(input: { id: string; accountId: string }) {
  const collection = await prisma.listingCollection.findFirst({
    where: { id: input.id, ownedBy: input.accountId },
    include: { listings: { include: { listing: { select: { id: true, slug: true, title: true, location: true, media: true, priceListed: true, priceCurrency: true } } } } },
  });
  if (!collection) return null;
  return {
    id: collection.id,
    title: collection.title,
    access: collection.access,
    createdOn: collection.createdOn,
    updatedOn: collection.updatedOn,
    properties: collection.listings.map(({ listing }) => ({ ...listing, slug: getListingSlugId(listing) })),
  };
}

// Add an active listing to an owned collection by canonical slug--id.
export async function addListingToCollection(input: { collectionId: string; accountId: string; slug: string }) {
  const [collection, parsed] = await Promise.all([
    prisma.listingCollection.findFirst({ where: { id: input.collectionId, ownedBy: input.accountId }, select: { id: true } }),
    Promise.resolve(input.slug.match(/^(.+)--([0-9a-f-]{36})$/i)),
  ]);
  if (!collection) return { error: 'Collection not found.', status: 404 as const };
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
  const parsed = input.slug.match(/^(.+)--([0-9a-f-]{36})$/i);
  if (!parsed) return { error: 'Provide a canonical listing slug.', status: 400 as const };
  const deleted = await prisma.listingCollectionProperty.deleteMany({
    where: { collectionId: input.collectionId, collection: { ownedBy: input.accountId }, listing: { id: parsed[2], slug: parsed[1] } },
  });
  return deleted.count ? { success: true as const } : { error: 'Collection property not found.', status: 404 as const };
}
