import { getAuthAccountToken } from '@neup/core/auth/session';
import { runApi, type ApiQuery, type ApiResponse } from '@neup/core/infrastructure/api';
import * as SecureStore from 'expo-secure-store';
import { FileSystemUploadType, uploadAsync } from 'expo-file-system/legacy';

const DEFAULT_API_BASE_URL = 'https://neupgroup.com/estate';
const STAGED_LISTING_SLUG_KEY = 'listing.creation.stagedSlug';

type ListingResponse = {
  success?: boolean;
  listings?: Record<string, any>[];
  listing?: Record<string, any>;
  property?: Record<string, any>;
  data?: any;
  representatives?: ListingRepresentativeGroups;
  totalCount?: number;
  pagination?: { hasMore?: boolean; total?: number };
  result?: any;
  error?: string;
};

export type ListingAnalyticsMetrics = { views: number; inquiries: number; visitRequests: number; saves: number; shares: number };
export type ListingAnalyticsInterval = { from?: string; to?: string };
export type ListingAnalytics = { listing: { slug: string; title: string }; interval: { from: string; to: string }; metrics: ListingAnalyticsMetrics };
export type ListingChangeLogEntry = { id: string; status: string; isApproved: boolean | null; createdOn: string; modifiedOn: string; approvedOn: string | null; requestedBy: string | null; fields: string[] };
export type ListingRecommendations = { similar: Record<string, any>[]; recommended: Record<string, any>[] };

type ListingRequest = { path: string; query?: ApiQuery; method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: BodyInit | Record<string, unknown> | unknown[] | null };

export type ListingLocationOption = { id: string; title: string; type: string; childOf?: string | null; parent?: ListingLocationOption | null };
export type ListingPhotoCoordinates = { latitude: number; longitude: number };
export type ListingLocationSuggestions = { center: { lat: number; lng: number }; radiusMeters: number; boundary: { north: number; south: number; east: number; west: number; points: Record<string, { lat: number; lng: number }> }; locations: Array<ListingLocationOption & { distanceMeters: number; listingCount: number }> };
export type ListingCreationPayload = {
  basics: { type: string; nature: string[]; purpose: string };
  media: { type: string; meta: Record<string, unknown> | string; resource: string; alt?: string }[];
  specifics: { subType?: string; [key: string]: unknown };
  construction?: { startedOn?: string | number; startedOnType?: 'YYYY' | 'YYYYMM' | 'YYYYMMDD'; endedOn?: string | number; endedOnType?: 'YYYY' | 'YYYYMM' | 'YYYYMMDD' };
  earnings?: Record<string, unknown>;
  spacings: Record<string, unknown>;
  roadAccess: Record<string, unknown> | Record<string, unknown>[];
  features?: string[];
  location: { id: string; geo?: { latitude: number; longitude: number }; structured?: Record<string, unknown> };
  pricing: Record<string, unknown>;
  listingCopy: { title: string; description: string };
  owner?: { owners?: { ownerClientId: string; isPrimaryOwner?: boolean; clientName?: string; clientEmail?: string; clientPhone?: string }[] };
  representative?: { accountId: string; role: 'listingOwner' | 'listingParty' | 'listingSubParty' }[];
  publishing?: { isPrivate?: boolean; showMap?: boolean; showOwnerInformation?: boolean };
  documents?: Record<string, unknown>[];
};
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

// Submit a complete section-based listing payload in one authenticated API request.
export async function createListing(payload: ListingCreationPayload, stagedSlug?: string) {
  const workingProfileId = await SecureStore.getItemAsync('account.workingProfileId');
  const response = await requestListingApi({
    path: '/bridge/api.v1/listings',
    method: 'POST',
    body: { mode: 'createListing', payload, ...(workingProfileId ? { workingProfileId } : {}), ...(stagedSlug ? { stagedSlug } : {}) },
  });
  const body = response.body as { success?: boolean; response?: { requestId?: string }; error?: string | { description?: string } };
  if (!response.ok || body?.success === false || !body?.response?.requestId) {
    const description = typeof body?.error === 'string' ? body.error : body?.error?.description;
    throw new Error(description || 'Unable to submit the listing.');
  }
  await SecureStore.deleteItemAsync(STAGED_LISTING_SLUG_KEY);
  return body.response;
}

// Initialize a listing draft after the user selects its purpose, nature, and category.
export async function createListingDraft(input: { purpose: string; type: string; nature: string[] }): Promise<{ slug: string }> {
  const response = await requestListingApi({ path: '/bridge/api.v1/listings', method: 'POST', body: input });
  const body = response.body as { success?: boolean; result?: { slug?: string }; error?: string | { description?: string } };
  if (!response.ok || !body?.success || !body.result?.slug) {
    const error = body?.error;
    throw new Error(typeof error === 'string' ? error : error?.description || 'Unable to start the listing draft.');
  }
  await SecureStore.setItemAsync(STAGED_LISTING_SLUG_KEY, body.result.slug);
  return { slug: body.result.slug };
}

// Restore the server draft identifier when the app resumes listing creation.
export function getStagedListingSlug(): Promise<string | null> {
  return SecureStore.getItemAsync(STAGED_LISTING_SLUG_KEY);
}

// Persist one listing form section through its dedicated staged API endpoint.
export async function saveListingDraftSection(slug: string, section: string, data: Record<string, unknown>): Promise<void> {
  const response = await requestListingApi({ path: `/bridge/api.v1/listings/${encodeURIComponent(slug)}`, method: 'PATCH', body: { key: section, payload: data } });
  const body = response.body as { success?: boolean; error?: string | { description?: string } };
  if (!response.ok || !body?.success) {
    const error = body?.error;
    throw new Error(typeof error === 'string' ? error : error?.description || `Unable to save ${section}.`);
  }
}

// Upload one picked or captured photo to the same CDN endpoint used by the web listing form.
export async function uploadListingPhoto(photo: { uri: string; fileName?: string | null; mimeType?: string | null }) {
  const fileName = photo.fileName || `property-${Date.now()}.jpg`;
  let lastError: Error | null = null;
  for (const endpoint of ['https://cdn.neupgroup.com/bridge/api.v1/upload', 'https://cdn.neupgroup.com/bridge/api.v1/upload.php']) {
    try {
      const response = await uploadAsync(endpoint, photo.uri, {
        httpMethod: 'POST',
        uploadType: FileSystemUploadType.MULTIPART,
        fieldName: 'file',
        mimeType: photo.mimeType || 'image/jpeg',
        parameters: {
          platform: 'property',
          contentIds: JSON.stringify(['images']),
          name: fileName.replace(/\.[^.]+$/, '') || 'property-photo',
        },
      });
      const result = JSON.parse(response.body) as { success?: boolean; url?: string; message?: string };
      if (response.status < 200 || response.status >= 300 || !result?.success || typeof result.url !== 'string') throw new Error(result?.message || `Photo upload failed (${response.status}).`);
      return result.url;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error('Photo upload failed.');
    }
  }
  throw lastError ?? new Error('Photo upload failed.');
}

// Search active location records for the complete listing creation form.
export async function searchListingLocations(query: string) {
  const apiBase = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  const response = await runApi<{ data?: ListingLocationOption[]; success?: boolean; error?: string }>({
    baseUrl: new URL(apiBase).origin,
    path: `${apiBase}/bridge/api.v1/locations`,
    query: { query, status: 'active', limit: 20, full: true },
  });
  if (!response.ok) throw new Error('Unable to load matching locations.');
  return response.body.data ?? [];
}

// Load one active location with its ancestor chain for listing details.
export async function getListingLocation(id: string): Promise<ListingLocationOption | null> {
  const apiBase = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  const response = await runApi<{ data?: ListingLocationOption[]; success?: boolean; error?: string }>({
    baseUrl: new URL(apiBase).origin,
    path: `${apiBase}/bridge/api.v1/locations`,
    query: { id, status: 'active', limit: 1, full: true },
  });
  if (!response.ok) throw new Error('Unable to load the listing location.');
  return response.body.data?.[0] ?? null;
}

// Add a missing location beneath a selected active administrative parent.
export async function createListingLocation(input: { title: string; type: string; parentId: string }): Promise<ListingLocationOption> {
  const response = await requestListingApi({ path: '/bridge/api.v1/locations', method: 'POST', body: input });
  const body = response.body as { success?: boolean; data?: ListingLocationOption; error?: string | { description?: string } };
  if (!response.ok || body?.success === false || !body?.data?.id) {
    const error = body?.error;
    const description = typeof error === 'string' ? error : error && typeof error === 'object' ? error.description : undefined;
    throw new Error(description || 'Unable to add this location.');
  }
  return body.data as ListingLocationOption;
}

// Request nearby property location records using the photo's GPS coordinates.
export async function getListingLocationSuggestions(latitude: number, longitude: number): Promise<ListingLocationSuggestions> {
  const apiBase = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  const response = await runApi<{ success?: boolean; result?: ListingLocationSuggestions; error?: string | { description?: string } }>({
    baseUrl: new URL(apiBase).origin,
    path: `${apiBase}/bridge/api.v1/locations/suggestions`,
    query: { lat: latitude, lng: longitude, limit: 10 },
  });
  const body = response.body;
  if (!response.ok || !body?.success || !body.result) {
    const error = body?.error;
    throw new Error(typeof error === 'string' ? error : error?.description || 'Unable to load nearby locations.');
  }
  return body.result;
}

// Search properties through the application's listing search endpoint.
export function searchListings(query: ApiQuery = {}) {
  return requestListingApi({ path: '/bridge/api.v1/listings/search', query });
}

// Load recent account searches and matching popular search phrases for the search screen.
export async function getSearchHints(query?: string) {
  const response = await requestListingApi({ path: '/bridge/api/.v1/search/hints', query: { query } });
  return response.body as ListingResponse & { result?: { popular?: { query: string; count: number }[]; cached?: { query: string }[] } };
}

// Find public agents matching a submitted search phrase.
export async function searchListingAgents(query: string) {
  const response = await requestListingApi({ path: '/bridge/api.v1/agents', query: { query, limit: 3 } });
  return Array.isArray((response.body as any)?.data) ? (response.body as any).data as Record<string, any>[] : [];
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
    body: { mode: 'submitChanges', accountId, data },
  });
  const body = response.body as Omit<ListingResponse, 'error'> & { requestId?: string; error?: string | { description?: string } };
  if (!response.ok || body?.success === false || !body?.requestId) {
    const error = body?.error;
    const description = typeof error === 'string'
      ? error
      : error && typeof error === 'object' && typeof error.description === 'string'
        ? error.description
        : undefined;
    throw new Error(description || 'Unable to submit listing changes.');
  }
  return body.requestId;
}

// Save one canvas section through the shared approved-listing and pending-creation edit endpoint.
export async function submitListingSectionEdit(slug: string, section: string, data: Record<string, unknown>) {
  const response = await requestListingApi({
    path: `/bridge/api.v1/listings/${encodeURIComponent(slug)}`,
    method: 'PATCH',
    body: { mode: 'editSection', section, data },
  });
  const body = response.body as Omit<ListingResponse, 'error'> & { requestId?: string; error?: string | { description?: string } };
  if (!response.ok || body?.success === false || !body?.requestId) {
    const error = body?.error;
    const description = typeof error === 'string' ? error : error && typeof error === 'object' ? error.description : undefined;
    throw new Error(description || `Unable to save ${section} changes.`);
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

// Request listing change history without returning stored field values.
export async function requestListingChangeLog(slug: string): Promise<ListingChangeLogEntry[]> {
  const response = await requestListingApi({ path: `/bridge/api.v1/listings/${encodeURIComponent(slug)}/changelog` });
  const body = response.body as { success?: boolean; result?: { entries?: ListingChangeLogEntry[] }; error?: string | { description?: string } };
  if (!response.ok || body?.success !== true || !Array.isArray(body.result?.entries)) {
    const description = typeof body?.error === 'string' ? body.error : body?.error?.description;
    throw new Error(description || 'Unable to load listing change history.');
  }
  return body.result.entries;
}

// Request similar and personalized listing recommendations for a canonical listing slug.
export async function requestListingRecommendations(slug: string): Promise<ListingRecommendations> {
  const response = await requestListingApi({ path: `/bridge/api.v1/listings/${encodeURIComponent(slug)}/recommendations` });
  const body = response.body as { success?: boolean; result?: ListingRecommendations; error?: string | { description?: string } };
  if (!response.ok || !body?.success || !body.result) {
    const error = body?.error;
    throw new Error(typeof error === 'string' ? error : error?.description || 'Unable to load listing recommendations.');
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
