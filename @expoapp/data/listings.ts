import { getAuthAccountToken } from '@neup/core/auth/session';
import { runApi, type ApiQuery, type ApiResponse } from '@neup/core/infrastructure/api';

const DEFAULT_API_BASE_URL = 'https://neupgroup.com/estate';

type ListingResponse = {
  success?: boolean;
  listings?: Record<string, any>[];
  listing?: Record<string, any>;
  property?: Record<string, any>;
  data?: any;
  totalCount?: number;
  pagination?: { hasMore?: boolean; total?: number };
  error?: string;
};

type ListingRequest = { path: string; query?: ApiQuery; method?: 'GET' | 'POST' | 'DELETE'; body?: unknown };

// Keep public listing identifiers in the UI's existing id field without exposing database IDs.
export function normalizeListing<T extends Record<string, any>>(listing: T): T & { id: string; slug: string } {
  const listingSlug = String(listing.slug ?? '');
  const internalId = String(listing.id ?? '');
  const slug = listingSlug.includes('--') || !internalId
    ? listingSlug || internalId
    : `${listingSlug}--${internalId}`;
  return { ...listing, id: slug, slug };
}

// Send listing requests directly to the Estate application API using the signed-in account token.
async function requestListingApi({ path, query, method = 'GET', body }: ListingRequest): Promise<ApiResponse<ListingResponse>> {
  const token = await getAuthAccountToken();
  const apiBase = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  return runApi<ListingResponse>({
    baseUrl: new URL(apiBase).origin,
    path: `${apiBase}${path}`,
    query,
    method,
    body,
    headers: token ? { 'x-auth': token } : undefined,
  });
}

// Read a paginated listing collection from the application API.
export function listListings(query: ApiQuery = {}) {
  return requestListingApi({ path: '/bridge/api.v1/listings', query });
}

// Search properties through the application's listing search endpoint.
export function searchListings(query: ApiQuery = {}) {
  return requestListingApi({ path: '/bridge/api.v1/listings/search', query });
}

// Read a listing using its canonical public slug--id identifier.
export function getListing(slug: string, include?: string) {
  return requestListingApi({ path: `/bridge/api.v1/listings/${encodeURIComponent(slug)}`, query: { include } });
}

// List the signed-in account's saved listing slugs.
export function listSavedListings(query: ApiQuery = {}) {
  return requestListingApi({ path: '/bridge/api.v1/listings/saved', query: { account: 'me', ...query } });
}

// Read an authenticated account's own listing collection from the application API.
export function listAccountListings(accountId: string, collection: 'listed' | 'owned' | 'saved' | 'by-account' | 'being-worked', query: ApiQuery = {}) {
  return requestListingApi({ path: `/bridge/api.v1/listings/account/${encodeURIComponent(accountId)}/${collection}`, query });
}

// Save a listing by its canonical public slug--id identifier.
export function saveListing(slug: string) {
  return requestListingApi({ path: '/bridge/api.v1/listings/saved', method: 'POST', body: { slug } });
}

// Remove a saved listing by its canonical public slug--id identifier.
export function removeSavedListing(slug: string) {
  return requestListingApi({ path: '/bridge/api.v1/listings/saved', method: 'DELETE', query: { slug } });
}
