import { getAuthAccountToken } from '@neup/core/auth/session';
import { runApi, type ApiQuery, type ApiResponse } from '@neup/core/infrastructure/api';
import * as SecureStore from 'expo-secure-store';

const DEFAULT_API_BASE_URL = 'https://neupgroup.com/estate';

type ListingResponse = {
  success?: boolean;
  listings?: Record<string, any>[];
  listing?: Record<string, any>;
  property?: Record<string, any>;
  data?: any;
  representatives?: ListingRepresentativeGroups;
  totalCount?: number;
  pagination?: { hasMore?: boolean; total?: number };
  result?: ListingAnalytics;
  error?: string;
};

export type ListingAnalyticsMetrics = { views: number; inquiries: number; visitRequests: number; saves: number; shares: number };
export type ListingAnalyticsInterval = { from?: string; to?: string };
export type ListingAnalytics = { listing: { slug: string; title: string }; interval: { from: string; to: string }; metrics: ListingAnalyticsMetrics };

export type ListingCreationRequirement = {
  key: string;
  fieldCode: string;
  title?: string;
  section?: string;
  unit?: string;
  format?: string;
  value?: unknown;
  type: 'string' | 'boolean' | 'date' | 'date.yyyy' | 'date.yyyymm' | 'date.yyyymmdd' | 'datetime' | 'enum' | 'object' | 'array' | `int(${number})` | `decimal(${number},${number})`;
  options?: string[];
  readAs?: Record<string, string>;
};

export type ListingCreationResponse = {
  creationId: string;
  stage: 'initialized' | 'collecting' | 'ready_for_review';
  step: 1 | 2 | 3 | 4 | 5 | 6;
  type: string | null;
  purpose: string | null;
  required: ListingCreationRequirement[];
  requiredKeys: string[];
  complete?: boolean;
};

type ListingRequest = { path: string; query?: ApiQuery; method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: BodyInit | Record<string, unknown> | unknown[] | null };

export type ListingLocationOption = { id: string; title: string; type: string; parent?: { title: string } | null };
export type ListingRepresentative = { accountId: string; role: string; accountType: string; name: string | null; image: string | null; status: string | null };
export type ListingRepresentativeGroups = {
  listingOwner?: ListingRepresentative[];
  listingParty?: ListingRepresentative[];
  listingSubParty?: ListingRepresentative[];
  propertyOwner?: ListingRepresentative[];
};

// Keep public listing identifiers in the UI's existing id field without exposing database IDs.
export function normalizeListing<T extends Record<string, any>>(listing: T): T & { id: string; slug: string } {
  const listingSlug = String(listing.slug ?? '');
  const internalId = String(listing.id ?? '');
  const slug = listingSlug.includes('--')
    ? listingSlug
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

// Initialize or update a guided property creation draft and return its next required fields.
export async function initializeGuidedListingCreation() {
  const workingProfileId = await SecureStore.getItemAsync('account.workingProfileId');
  const response = await requestListingApi({ path: '/bridge/api.v1/listings', method: 'GET', query: { mode: 'create', ...(workingProfileId ? { workingProfile: workingProfileId } : {}) } });
  const body = response.body as ListingResponse & { response?: ListingCreationResponse };
  if (!response.ok || body?.success === false || !body?.response?.creationId) {
    throw new Error('Unable to start property creation. Please try again.');
  }
  return body.response;
}

// Send an incremental guided listing patch and return the API's next-stage response unchanged.
export async function updateGuidedListingCreation(creationId: string, data: Record<string, unknown>, step: ListingCreationResponse['step']) {
  const workingProfileId = await SecureStore.getItemAsync('account.workingProfileId');
  const response = await requestListingApi({
    path: '/bridge/api.v1/listings',
    method: 'POST',
    body: { creationId, step, data, ...(workingProfileId ? { workingProfileId } : {}) },
  });
  const body = response.body as Omit<ListingResponse, 'error'> & { response?: ListingCreationResponse; error?: string | { description?: string } };
  if (!response.ok || body?.success === false || !body?.response) {
    const description = typeof body?.error === 'string'
      ? body.error
      : body?.error && typeof body.error === 'object' && 'description' in body.error
        ? String(body.error.description)
        : 'Unable to save property details. Please try again.';
    throw new Error(description);
  }
  return body.response;
}

// Search active location records for the guided listing location selector.
export async function searchListingLocations(query: string) {
  const apiBase = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  const response = await runApi<{ data?: ListingLocationOption[]; success?: boolean; error?: string }>({
    baseUrl: new URL(apiBase).origin,
    path: `${apiBase}/bridge/api.v1/locations`,
    query: { query, status: 'active', limit: 20 },
  });
  if (!response.ok) throw new Error('Unable to load matching locations.');
  return response.body.data ?? [];
}

// Search properties through the application's listing search endpoint.
export function searchListings(query: ApiQuery = {}) {
  return requestListingApi({ path: '/bridge/api.v1/listings/search', query });
}

// Read a listing using its canonical public slug--id identifier.
export function getListing(slug: string, include?: string) {
  return requestListingApi({ path: `/bridge/api.v1/listings/${encodeURIComponent(slug)}`, query: { include } });
}

// Submit listing edits for review through the canonical listing endpoint.
export async function submitListingEdit(slug: string, accountId: string, data: Record<string, unknown>) {
  const response = await requestListingApi({
    path: `/bridge/api.v1/listings/${encodeURIComponent(slug)}`,
    method: 'PATCH',
    body: { accountId, data },
  });
  const body = response.body as ListingResponse & { requestId?: string };
  if (!response.ok || body?.success === false || !body?.requestId) {
    throw new Error(body?.error || 'Unable to submit listing changes.');
  }
  return body.requestId;
}

// Load the authenticated viewer's role-filtered representative groups for one listing.
export function getListingRepresentatives(slug: string) {
  return requestListingApi({ path: `/bridge/api.v1/listings/${encodeURIComponent(slug)}/representatives` });
}

// Request listing metrics for an optional inclusive date interval.
export async function requestListingAnalytics(slug: string, interval: ListingAnalyticsInterval = {}): Promise<ListingAnalytics> {
  const response = await requestListingApi({ path: `/bridge/api.v1/listings/${encodeURIComponent(slug)}/analytics`, query: interval });
  const body = response.body as { success?: boolean; result?: ListingAnalytics; error?: string | { description?: string } };
  if (!response.ok || body?.success === false || !body?.result?.listing || !body.result.interval || !body.result.metrics) {
    const description = typeof body?.error === 'string' ? body.error : body?.error?.description;
    throw new Error(description || 'Unable to load listing analytics.');
  }
  return body.result;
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
