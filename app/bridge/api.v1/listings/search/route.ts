/*
::neup.documentation::bridge-listings-search
::api GET|POST /bridge/api.v1/listings/search
::public

Searches properties using text and/or structured filters. GET reads search
parameters from the URL. POST reads filters, pagination, and ordering from a
JSON body and rejects search parameters in the URL. Use POST when the encoded
GET URL would exceed 2,000 bytes. Pagination uses `offset` and `limit`; `limit`
defaults to 15 and cannot exceed 15.
Authenticated search activity is logged only when GET includes
`trackActivity=true`; listing feed and recommendation requests omit it.

::public end
::end
*/
import { NextRequest, NextResponse } from 'next/server';
import { ListingFiltersSchema } from '@/types';
import { searchListings } from '@/services/listings/search';
import { getListingSlugId } from '@/services/listings/slug';
import { getListingLocationsById } from '@/services/listings/location-response';
import { getAuthCookieServer } from '@/services/auth/cookie';
import { logica } from '@neup/logica';
import { logSearchActivity } from '@/services/activities/search';

export const dynamic = 'force-dynamic';

const SEARCH_PARAMETERS = new Set([
  'q', 'query', 'search', 'searchTerm', 'search_term', 'status', 'statuses',
  'minPrice', 'maxPrice', 'location', 'purpose', 'category', 'type', 'minArea', 'maxArea',
  'agencyName', 'listingAgent', 'isOwnerListing', 'postedAfter', 'postedBefore', 'minFloors',
  'maxFloors', 'minRoadAccess', 'maxRoadAccess', 'bedrooms', 'bathrooms', 'kitchens',
  'diningRooms', 'livingRooms', 'carParkingSpots', 'bikeParkingSpots', 'tags', 'minBedrooms',
  'maxBedrooms', 'minBathrooms', 'maxBathrooms', 'minKitchens', 'maxKitchens',
  'minDiningRooms', 'maxDiningRooms', 'minLivingRooms', 'maxLivingRooms',
  'minCarParkingSpots', 'maxCarParkingSpots', 'minBikeParkingSpots', 'maxBikeParkingSpots',
  'limit', 'offset', 'orderBy', 'agency', 'agent', 'include', 'fields', 'trackActivity',
]);

const RESERVED_SEARCH_PARAMETERS = new Set([
  'include', 'fields', 'orderBy', 'limit', 'offset', 'agency', 'agent', 'trackActivity',
]);

type SearchInput = {
  q?: string;
  filters?: Record<string, unknown>;
  offset?: number;
  limit?: number;
  statuses?: string[];
  orderBy?: 'newestFirst' | 'oldestFirst';
  agencyId?: string;
  agentId?: string;
  trackActivity?: boolean;
};

// Convert URL list values to the same arrays accepted in POST filter objects.
function parseQueryValue(value: string, key: string): unknown {
  if (['purpose', 'category', 'type', 'listingBy', 'tags'].includes(key)) {
    return value.split(',').map((item) => item.trim()).filter(Boolean);
  }
  if (key === 'isOwnerListing') return value === 'true' ? true : value === 'false' ? false : value;
  return value;
}

// Parse GET search data exclusively from the URL query string.
function parseGetInput(request: NextRequest): { input?: SearchInput; response?: NextResponse } {
  const params = request.nextUrl.searchParams;
  const invalidParameter = [...params.keys()].find((key) => !SEARCH_PARAMETERS.has(key));
  if (invalidParameter) {
    return { response: NextResponse.json({ success: false, error: `Unknown search parameter '${invalidParameter}'.` }, { status: 400 }) };
  }

  const filters: Record<string, unknown> = {};
  for (const [key, value] of params.entries()) {
    if (RESERVED_SEARCH_PARAMETERS.has(key) || ['q', 'query', 'search', 'searchTerm', 'search_term', 'status', 'statuses'].includes(key)) continue;
    if (key === 'agency' || key === 'agent') continue;
    filters[key] = parseQueryValue(value, key);
  }

  const input: SearchInput = {
    q: params.get('q') ?? params.get('query') ?? params.get('search') ?? params.get('searchTerm') ?? params.get('search_term') ?? undefined,
    filters,
    offset: parseInteger(params.get('offset'), 0),
    limit: parseInteger(params.get('limit'), 15),
    statuses: parseList(params.get('status') ?? params.get('statuses')),
    orderBy: params.get('orderBy') === 'oldestFirst' ? 'oldestFirst' : 'newestFirst',
    agencyId: params.get('agency') ?? undefined,
    agentId: params.get('agent') ?? undefined,
    trackActivity: params.get('trackActivity') === 'true',
  };
  return { input };
}

// Parse integer pagination input, leaving range validation to the shared handler.
function parseInteger(value: string | null, fallback: number): number {
  if (value === null) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : Number.NaN;
}

// Parse comma separated status and filter values.
function parseList(value: string | null): string[] | undefined {
  return value === null ? undefined : value.split(',').map((item) => item.trim()).filter(Boolean);
}

// Check whether a request contains user-entered search intent rather than a generic listing load.
function hasSearchCriteria(query: string | undefined, filters: Record<string, unknown>) {
  if (query?.trim()) return true;
  return Object.values(filters).some((value) => {
    if (value === null || value === undefined) return false;
    if (typeof value === 'string') return value.trim().length > 0;
    if (Array.isArray(value)) return value.length > 0;
    return true;
  });
}

// Validate endpoint filters and call the shared property-search implementation.
async function runSearch(input: SearchInput, request: NextRequest) {
  const offset = input.offset ?? 0;
  const limit = input.limit ?? 15;
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 15) {
    return NextResponse.json({ success: false, error: 'offset must be a non-negative integer and limit must be between 1 and 15.' }, { status: 400 });
  }
  if (input.orderBy && !['newestFirst', 'oldestFirst'].includes(input.orderBy)) {
    return NextResponse.json({ success: false, error: 'orderBy must be newestFirst or oldestFirst.' }, { status: 400 });
  }

  const filters = input.filters ?? {};
  if ('id' in filters || 'ids' in filters) {
    return NextResponse.json({ success: false, error: 'Listing IDs are not accepted. Address a listing by its canonical slug--id value.' }, { status: 400 });
  }
  const parsedFilters = ListingFiltersSchema.safeParse(filters);
  if (!parsedFilters.success) {
    return NextResponse.json({ success: false, error: 'Invalid search filters.', details: parsedFilters.error.flatten().fieldErrors }, { status: 400 });
  }

  const result = await searchListings({
    ...parsedFilters.data,
    ...(input.q !== undefined ? { q: input.q } : {}),
    offset,
    limit,
    statuses: input.statuses,
    orderBy: input.orderBy,
    agencyId: input.agencyId,
    agentId: input.agentId,
  });
  if (!result.success || !result.data) {
    return NextResponse.json({ success: false, error: result.error || 'Property search failed.' }, { status: 500 });
  }

  if (input.trackActivity === true && offset === 0 && hasSearchCriteria(input.q, parsedFilters.data)) {
    try {
      const token = request.headers.get('x-auth')?.trim() || await getAuthCookieServer();
      if (token) {
        const verification = await logica.account.auth.verify(token);
        const accountId = verification?.valid ? verification.payload?.aid : undefined;
        if (typeof accountId === 'string' && accountId.trim()) {
          await logSearchActivity({
            accountId: accountId.trim(),
            query: input.q?.trim() || (typeof parsedFilters.data.searchTerm === 'string' ? parsedFilters.data.searchTerm.trim() : ''),
            filters: {
              ...parsedFilters.data,
              ...(input.statuses?.length ? { statuses: input.statuses } : {}),
              ...(input.orderBy ? { orderBy: input.orderBy } : {}),
              ...(input.agencyId ? { agencyId: input.agencyId } : {}),
              ...(input.agentId ? { agentId: input.agentId } : {}),
            },
          });
        }
      }
    } catch (error) {
      console.error('[listings/search] Unable to record account search activity.', error);
    }
  }

  const locations = await getListingLocationsById(result.data.listings.map((listing) => typeof listing.locationId === 'string' ? listing.locationId : null));
  return NextResponse.json({
    success: true,
    listings: result.data.listings.map(({ id, slug, locationId, location: _location, owner: _owner, owners, roadAccess: _roadAccess, roadAccessDetails, ...listing }) => {
      const location = typeof locationId === 'string' ? locations.get(locationId) : undefined;
      const owner = (Array.isArray(owners) ? owners : []).map((entry) => ({
        id: entry.ownerClientId ?? null,
        name: entry.clientName ?? null,
        contact: [
          ...(entry.clientPhone ? [{ type: 'phone', value: entry.clientPhone }] : []),
          ...(entry.clientEmail ? [{ type: 'email', value: entry.clientEmail }] : []),
        ],
        isPrimary: Boolean(entry.isPrimaryOwner),
      }));
      return { ...listing, roadAccess: roadAccessDetails ? [roadAccessDetails] : [], ...(location ? { location } : {}), owner, slug: getListingSlugId({ id, slug }) };
    }),
    totalCount: result.data.totalCount,
    offset,
    limit,
    hasMore: offset + result.data.listings.length < result.data.totalCount,
    appliedFilters: result.data.appliedFilters,
  });
}

// Handle URL based property search requests.
export async function GET(request: NextRequest) {
  try {
    const parsed = parseGetInput(request);
    if (parsed.response) return parsed.response;
    return await runSearch(parsed.input!, request);
  } catch (error) {
    return NextResponse.json({ success: false, error: 'Internal server error.' }, { status: 500 });
  }
}

// Handle JSON body based property search requests.
export async function POST(request: NextRequest) {
  try {
    const urlSearchParameter = [...request.nextUrl.searchParams.keys()].find((key) => SEARCH_PARAMETERS.has(key));
    if (urlSearchParameter) {
      return NextResponse.json({
        success: false,
        error: `Search parameter '${urlSearchParameter}' must be provided in the JSON body, not in the URL.`,
      }, { status: 400 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ success: false, error: 'Request body must be valid JSON.' }, { status: 400 });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ success: false, error: 'Request body must be a JSON object.' }, { status: 400 });
    }

    const bodyRecord = body as Record<string, unknown>;
    const allowedBodyKeys = new Set(['q', 'filters', 'offset', 'limit', 'statuses', 'orderBy', 'agencyId', 'agentId']);
    const unknownKey = Object.keys(bodyRecord).find((key) => !allowedBodyKeys.has(key));
    if (unknownKey) return NextResponse.json({ success: false, error: `Unknown search field '${unknownKey}'.` }, { status: 400 });
    if (bodyRecord.q !== undefined && (typeof bodyRecord.q !== 'string' || bodyRecord.q.length > 500)) {
      return NextResponse.json({ success: false, error: 'q must be a string of at most 500 characters.' }, { status: 400 });
    }
    if (bodyRecord.filters !== undefined && (!bodyRecord.filters || typeof bodyRecord.filters !== 'object' || Array.isArray(bodyRecord.filters))) {
      return NextResponse.json({ success: false, error: 'filters must be a JSON object.' }, { status: 400 });
    }
    if (bodyRecord.statuses !== undefined && (!Array.isArray(bodyRecord.statuses) || bodyRecord.statuses.some((status) => typeof status !== 'string'))) {
      return NextResponse.json({ success: false, error: 'statuses must be an array of strings.' }, { status: 400 });
    }

    const input: SearchInput = {
      q: bodyRecord.q as string | undefined,
      filters: bodyRecord.filters as Record<string, unknown> | undefined,
      offset: bodyRecord.offset === undefined ? 0 : Number(bodyRecord.offset),
      limit: bodyRecord.limit === undefined ? 15 : Number(bodyRecord.limit),
      statuses: bodyRecord.statuses as string[] | undefined,
      orderBy: bodyRecord.orderBy as SearchInput['orderBy'],
      agencyId: bodyRecord.agencyId as string | undefined,
      agentId: bodyRecord.agentId as string | undefined,
    };
    return await runSearch(input, request);
  } catch (error) {
    return NextResponse.json({ success: false, error: 'Internal server error.' }, { status: 500 });
  }
}
