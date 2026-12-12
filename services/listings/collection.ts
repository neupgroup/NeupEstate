import { handleGuidedListingCreation } from '@/services/listings/create';
import { listListings } from '@/services/listings/list';
import { searchListings } from '@/services/listings/search';
import { ListingFiltersSchema } from '@/types';
import { getListingSlugId } from '@/services/listings/slug';
import { getListingLocationsById } from '@/services/listings/location-response';

type CollectionResult = { status: number; body: Record<string, unknown> };

// List or search properties using the bridge collection query contract.
export async function getListingCollection(input: { query: Record<string, string>; headers?: Record<string, string | null> }): Promise<CollectionResult> {
  if (input.query.mode === 'create') return handleGuidedListingCreation({ query: input.query, headers: input.headers });
  const params = new URLSearchParams(input.query);
  try {
    const requestedStatuses = params.has('status') ? params.get('status')!.split(',').map((status) => status.trim().toLowerCase()) : undefined;
    if (params.has('id') || params.has('ids')) return failure('Listing IDs are not accepted. Address a listing by its canonical slug--id value.', 400);
    const allowedStatuses = new Set(['draft', 'drafts', 'pending', 'rejected', 'approved', 'active', 'sold', 'rented', 'archived', 'awaiting_creation', 'awaiting_deletion']);
    if (requestedStatuses && (!requestedStatuses.length || requestedStatuses.some((status) => !status || !allowedStatuses.has(status)))) {
      return { status: 400, body: { success: false, error: 'Invalid status filter.', allowedStatuses: [...allowedStatuses] } };
    }
    const statuses = requestedStatuses ?? ['active'];
    const parsed = ListingFiltersSchema.omit({ status: true }).safeParse(buildListingFilterInput(params));
    if (!parsed.success) return { status: 400, body: { success: false, error: 'Invalid search filters.', details: parsed.error.flatten().fieldErrors } };
    const limit = Math.min(Math.max(readNonNegativeInteger(params, 'limit', 15), 1), 100);
    const offset = readNonNegativeInteger(params, 'offset', 0);
    const fields = readListingFields(params);
    const searchTerm = params.get('search') || params.get('q') || params.get('query');
    const agencyId = readOptionalParameter(params, 'agency');
    const agentId = readOptionalParameter(params, 'agent');

    if (searchTerm) {
      const result = await searchListings({
        ...parsed.data,
        q: searchTerm,
        offset,
        limit,
        statuses,
        orderBy: readListingOrder(params),
        agencyId,
        agentId,
      });
      if (!result.success || !result.data) return failure(result.error || 'Property search failed.', 500);

      let listings: Array<Record<string, unknown>> = result.data.listings.map((listing) => ({ ...listing }));
      if (fields?.length) {
        const propertyIds = result.data.listings.map(({ id }) => id);
        const projected = await listListings({
          limit: Math.max(propertyIds.length, 1),
          offset: 0,
          filters: { ids: propertyIds },
          statuses,
          agencyId,
          agentId,
          fields: [...new Set([...fields, 'id'])],
          orderBy: readListingOrder(params),
        });
        const projectedById = new Map(projected.listings.map((property) => [String(property.id), property]));
        listings = propertyIds.flatMap((propertyId) => {
          const property = projectedById.get(propertyId);
          if (!property) return [];
          if (!fields.includes('id')) delete property.id;
          return [property];
        });
      }
      return {
        status: 200,
        body: {
          success: true,
          listings: await toPublicListings(listings),
          totalCount: result.data.totalCount,
          limit,
          offset,
          appliedFilters: { ...result.data.appliedFilters, status: statuses },
        },
      };
    }

    const result = await listListings({ limit, offset, filters: parsed.data, statuses, agencyId, agentId, fields, orderBy: readListingOrder(params) });
    return {
      status: 200,
      body: {
        success: true,
        listings: await toPublicListings(result.listings),
        totalCount: result.totalCount,
        limit,
        offset,
        appliedFilters: { ...parsed.data, status: statuses },
      },
    };
  } catch {
    return failure('Internal server error.', 500);
  }
}

// Parse a non-negative integer query parameter and fall back when it is absent or invalid.
function readNonNegativeInteger(params: URLSearchParams, key: string, fallback: number): number {
  const parameter = params.get(key);
  if (parameter === null || parameter.trim() === '') return fallback;
  const value = Number(parameter);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

// Parse an optional comma-separated query value into trimmed entries.
function readListParameter(params: URLSearchParams, key: string): string[] | undefined {
  return params.get(key)?.split(',').map((item) => item.trim()).filter(Boolean);
}

// Return a query value only when it is non-empty.
function readOptionalParameter(params: URLSearchParams, key: string): string | undefined {
  return params.get(key) || undefined;
}

// Map supported query filters into the listing schema input.
function buildListingFilterInput(params: URLSearchParams): Record<string, unknown> {
  return {
    searchTerm: params.get('search') || params.get('q') || params.get('query') || undefined,
    minPrice: readOptionalParameter(params, 'minPrice'), maxPrice: readOptionalParameter(params, 'maxPrice'),
    location: readOptionalParameter(params, 'location'), purpose: readListParameter(params, 'purpose'),
    category: readListParameter(params, 'category'), type: readListParameter(params, 'type'),
    minArea: readOptionalParameter(params, 'minArea'), maxArea: readOptionalParameter(params, 'maxArea'),
    agencyName: readOptionalParameter(params, 'agencyName'), listingAgent: readOptionalParameter(params, 'listingAgent'),
    isOwnerListing: params.get('isOwnerListing') === 'true' ? true : params.get('isOwnerListing') === 'false' ? false : undefined,
    postedAfter: readOptionalParameter(params, 'postedAfter'), postedBefore: readOptionalParameter(params, 'postedBefore'),
    minFloors: readOptionalParameter(params, 'minFloors'), maxFloors: readOptionalParameter(params, 'maxFloors'),
    minRoadAccess: readOptionalParameter(params, 'minRoadAccess'), maxRoadAccess: readOptionalParameter(params, 'maxRoadAccess'),
    bedrooms: readOptionalParameter(params, 'bedrooms'), bathrooms: readOptionalParameter(params, 'bathrooms'),
    listingBy: readListParameter(params, 'listingBy'), kitchens: readOptionalParameter(params, 'kitchens'),
    diningRooms: readOptionalParameter(params, 'diningRooms'), livingRooms: readOptionalParameter(params, 'livingRooms'),
    carParkingSpots: readOptionalParameter(params, 'carParkingSpots'), bikeParkingSpots: readOptionalParameter(params, 'bikeParkingSpots'),
    tags: readListParameter(params, 'tags'), minBedrooms: readOptionalParameter(params, 'minBedrooms'),
    maxBedrooms: readOptionalParameter(params, 'maxBedrooms'), minBathrooms: readOptionalParameter(params, 'minBathrooms'),
    maxBathrooms: readOptionalParameter(params, 'maxBathrooms'), minKitchens: readOptionalParameter(params, 'minKitchens'),
    maxKitchens: readOptionalParameter(params, 'maxKitchens'), minDiningRooms: readOptionalParameter(params, 'minDiningRooms'),
    maxDiningRooms: readOptionalParameter(params, 'maxDiningRooms'), minLivingRooms: readOptionalParameter(params, 'minLivingRooms'),
    maxLivingRooms: readOptionalParameter(params, 'maxLivingRooms'), minCarParkingSpots: readOptionalParameter(params, 'minCarParkingSpots'),
    maxCarParkingSpots: readOptionalParameter(params, 'maxCarParkingSpots'), minBikeParkingSpots: readOptionalParameter(params, 'minBikeParkingSpots'),
  };
}

// Resolve the supported listing order value.
function readListingOrder(params: URLSearchParams): 'newestFirst' | 'oldestFirst' {
  return params.get('orderBy') === 'oldestFirst' ? 'oldestFirst' : 'newestFirst';
}

// Parse requested response fields from include or its fields alias.
function readListingFields(params: URLSearchParams): string[] | undefined {
  return (params.get('include') || params.get('fields'))?.split(',').map((field) => field.trim()).filter(Boolean);
}

// Replace internal database IDs with canonical public slug identifiers.
async function toPublicListings(listings: Array<Record<string, unknown>>): Promise<Array<Record<string, unknown>>> {
  const locations = await getListingLocationsById(listings.map((listing) => typeof listing.locationId === 'string' ? listing.locationId : null));
  return listings.map((listing) => toPublicListing(listing, locations));
}

// Replace internal location fields and listing IDs with their public response forms.
function toPublicListing(listing: Record<string, unknown>, locations: Awaited<ReturnType<typeof getListingLocationsById>>): Record<string, unknown> {
  const id = typeof listing.id === 'string' ? listing.id : '';
  const slug = typeof listing.slug === 'string' ? listing.slug : null;
  const locationId = typeof listing.locationId === 'string' ? listing.locationId : null;
  const owners = Array.isArray(listing.owners) ? listing.owners as Array<Record<string, unknown>> : [];
  const { id: _id, locationId: _locationId, location: _location, owner: _owner, owners: _owners, ...publicListing } = listing;
  const location = locationId ? locations.get(locationId) : undefined;
  if (location) publicListing.location = location;
  publicListing.owner = owners.map((owner) => ({
    id: owner.ownerClientId ?? null,
    name: owner.clientName ?? null,
    contact: [
      ...(typeof owner.clientPhone === 'string' && owner.clientPhone ? [{ type: 'phone', value: owner.clientPhone }] : []),
      ...(typeof owner.clientEmail === 'string' && owner.clientEmail ? [{ type: 'email', value: owner.clientEmail }] : []),
    ],
    isPrimary: Boolean(owner.isPrimaryOwner),
  }));
  return { ...publicListing, slug: id ? getListingSlugId({ id, slug }) : slug };
}

// Return a standard unsuccessful collection result.
function failure(description: string, status: number): CollectionResult {
  return { status, body: { success: false, error: description } };
}
