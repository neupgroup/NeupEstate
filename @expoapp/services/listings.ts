import { getListing, getListingRepresentatives as requestListingRepresentatives, listAccountListings, listSavedListings, normalizeListing, requestListingAnalytics, requestListingChangeLog, requestListingRecommendations, type ListingAnalytics, type ListingAnalyticsInterval, type ListingChangeLogEntry, type ListingRepresentative, type ListingRepresentativeGroups } from '@/data/listings';
import { getStoredProperty } from '@neup/core/database/estate';

export type ListingServiceOptions = { limit?: number; offset?: number };
export type AccountListing = Record<string, any> & { id: string; slug: string };
export type ListingPage = { listings: AccountListing[]; offset: number; nextOffset: number; limit: number; hasMore: boolean };
export type ListingRepresentativeCardData = ListingRepresentative & { id: string; type: string };

// Fetch listing analytics for the requested interval using the listing data service.
export function getListingAnalytics(slug: string, interval: ListingAnalyticsInterval = {}): Promise<ListingAnalytics> {
  return requestListingAnalytics(slug, interval);
}

// Load the change history for a listing the viewer is authorized to manage.
export function getListingChangeLog(slug: string): Promise<ListingChangeLogEntry[]> {
  return requestListingChangeLog(slug);
}

// Fetch related listings and normalize their app-facing slug identifiers before rendering.
export async function getListingRecommendations(slug: string): Promise<{ similar: AccountListing[]; recommended: AccountListing[] }> {
  const result = await requestListingRecommendations(slug);
  const normalize = (listings: Record<string, any>[]) => listings.map((listing) => normalizeListing(listing));
  return { similar: normalize(result.similar), recommended: normalize(result.recommended) };
}

// Keep singular representative roles to one entry while preserving all multi-person roles.
function normalizeListingRepresentativeGroups(groups: ListingRepresentativeGroups) {
  return [
    ...(['listingOwner', 'listingParty'] as const).flatMap((role) =>
      Array.isArray(groups[role]) ? groups[role]!.slice(0, 1).map((representative) => ({ role, representative })) : [],
    ),
    ...(['listingSubParty', 'propertyOwner'] as const).flatMap((role) =>
      Array.isArray(groups[role]) ? groups[role]!.map((representative) => ({ role, representative })) : [],
    ),
  ];
}

// Read role-filtered representative groups and flatten them for listing detail cards.
export async function getListingRepresentatives(slug: string): Promise<ListingRepresentativeCardData[]> {
  const response = await requestListingRepresentatives(slug);
  const body = response.body as { success?: boolean; representatives?: Record<string, ListingRepresentative[]>; error?: string };
  if (!response.ok || !body?.success || !body.representatives) {
    throw new Error(body?.error || 'Unable to load listing representatives.');
  }
  return normalizeListingRepresentativeGroups(body.representatives)
    .map(({ role, representative }) => ({
      ...representative,
      id: representative.accountId,
      type: role === 'propertyOwner'
        ? 'owner'
        : representative.accountType === 'individual.agent'
          ? 'agent'
          : ['brand', 'brand.agency', 'subbrand', 'subbrand.agency'].includes(representative.accountType)
            ? 'agency'
            : role,
    }));
}

// Extract saved-list records from the API response and supported envelopes.
function savedListingRecords(body: any): Record<string, any>[] | null {
  const records = body?.data ?? body?.saved ?? body?.savedProperties ?? body?.properties ?? body?.data?.saved ?? body?.data?.savedProperties ?? body?.data?.properties;
  return Array.isArray(records) ? records : null;
}

// Resolve a saved listing record to its full listing details.
async function resolveSavedListing(record: Record<string, any>): Promise<AccountListing | null> {
  const identifier = record.slug ?? record.propertyId ?? record.property_id ?? record.property?.slug;
  if (identifier == null) return null;
  const embeddedProperty = record.property && typeof record.property === 'object' ? record.property : null;
  if (embeddedProperty) return normalizeListing({ ...embeddedProperty, id: String(embeddedProperty.id ?? identifier), slug: String(embeddedProperty.slug ?? identifier) }) as AccountListing;
  try {
    const response = await getListing(String(identifier));
    const body = response.body as any;
    const property = body?.property ?? body?.listing ?? body?.data?.property ?? body?.data?.listing ?? body?.data;
    if (response.ok && property && typeof property === 'object' && property.slug) return normalizeListing(property) as AccountListing;
  } catch {
    // Continue to the local property cache when the listing request is unavailable.
  }
  const storedId = String(identifier).split('--').pop() ?? String(identifier);
  const stored = getStoredProperty(storedId);
  return stored ? normalizeListing({ ...stored, id: String(stored.id), slug: String(identifier) }) as AccountListing : null;
}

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
  return { listings, offset, nextOffset: offset + listings.length, limit, hasMore: body.pagination?.hasMore ?? listings.length === limit };
}

// Get properties the account listed, including listings across their status states.
export function getListings(accountId: string, options: ListingServiceOptions = {}): Promise<ListingPage> {
  return getAccountListings(accountId, 'listed', options);
}

// Get saved listing details and pagination from the saved-list API.
export async function getSavedListings(options: ListingServiceOptions = {}): Promise<ListingPage> {
  const limit = options.limit ?? 15;
  const offset = options.offset ?? 0;
  const response = await listSavedListings({ limit, offset });
  const body = response.body as any;
  const records = response.ok && body?.success !== false ? savedListingRecords(body) : null;
  if (!records) throw new Error(body?.error || 'Unable to load saved properties.');
  const listings = (await Promise.all(records.map(resolveSavedListing))).filter((listing): listing is AccountListing => Boolean(listing));
  return { listings, offset, nextOffset: offset + records.length, limit, hasMore: typeof body?.pagination?.hasMore === 'boolean' ? body.pagination.hasMore : records.length === limit };
}

// Get properties the account owns, including ownership through its owner client records.
export function getMyListings(accountId: string, options: ListingServiceOptions = {}): Promise<ListingPage> {
  return getAccountListings(accountId, 'owned', options);
}
