import { listAccountListings, listSavedListings, normalizeListing } from '@/data/listings';
import type { ApiQuery } from '@neup/core/infrastructure/api';

export type ListingServiceOptions = { limit?: number; offset?: number };
export type AccountListing = Record<string, any> & { id: string; slug: string };
export type ListingPage = { listings: AccountListing[]; offset: number; limit: number; hasMore: boolean };

// Read one authenticated account listing collection and normalize public identifiers.
async function getAccountListings(accountId: string, collection: 'listed' | 'owned', options: ListingServiceOptions = {}): Promise<ListingPage> {
  const limit = options.limit ?? 15;
  const offset = options.offset ?? 0;
  const response = await listAccountListings(accountId, collection, { limit, offset });
  const body = response.body as { success?: boolean; listings?: Record<string, any>[]; error?: string; pagination?: { hasMore?: boolean } };
  if (!response.ok || body?.success === false || !Array.isArray(body?.listings)) {
    throw new Error(body?.error || 'Unable to load properties.');
  }
  const listings = body.listings.filter((listing) => listing?.slug || listing?.id).map(normalizeListing);
  return { listings, offset, limit, hasMore: body.pagination?.hasMore ?? listings.length === limit };
}

// Get properties the account listed, including listings across their status states.
export function getListings(accountId: string, options: ListingServiceOptions = {}): Promise<ListingPage> {
  return getAccountListings(accountId, 'listed', options);
}

// Get the account's saved listing collection from the listings API.
export function getSavedListings(query: ApiQuery = {}) {
  return listSavedListings(query);
}

// Get properties the account owns, including ownership through its owner client records.
export function getMyListings(accountId: string, options: ListingServiceOptions = {}): Promise<ListingPage> {
  return getAccountListings(accountId, 'owned', options);
}
