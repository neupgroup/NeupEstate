import { prisma } from '@neup/core/database/prisma';
import type { Prisma } from '@/prisma/client';
import { parseListingSlugId } from '@/services/listings/slug';
import slugify from 'slugify';
import type { Listing } from '@/types';
import type { CanvasContext } from './_shared';
import { sectionData } from './_shared';
import { requireIdentity } from '@/services/listings/action-helpers';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';

export type GeoLocation = {
  latitude: number;
  longitude: number;
};

export type ListingMapSearchTarget = {
  query: string;
  zoom: number;
};

export type ListingMapLocation =
  | { mode: 'exact'; center: { lat: number; lng: number }; approximate: false; searchTargets: ListingMapSearchTarget[] }
  | { mode: 'approximate'; center: null; approximate: true; searchTargets: ListingMapSearchTarget[] };

type GeoCoordinates = {
  latitude?: unknown;
  longitude?: unknown;
};

// Resolve a listing by its canonical slug and load fields needed by location reads.
async function findLocationListing(slug: string) {
  const identity = parseListingSlugId(slug);
  if (!identity) return null;

  return prisma.listing.findFirst({
    where: { id: identity.id, slug: identity.slug },
    select: {
      id: true,
      geoLocation: true,
      media: true,
      locationRecord: { select: { title: true } },
    },
  });
}

// Parse the database coordinate representation safely.
function parseGeoLocation(value: string | null): GeoLocation | null {
  if (!value) return null;

  const [latitudeText, longitudeText] = value.split(',');
  const latitude = Number(latitudeText);
  const longitude = Number(longitudeText);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  return { latitude, longitude };
}

// List active locations for the canvas selector, optionally filtered by title.
export async function getLocations(query = '') {
  const normalizedQuery = query.trim();
  const locations = await prisma.location.findMany({
    where: {
      status: 'active',
      ...(normalizedQuery
        ? { title: { contains: normalizedQuery, mode: 'insensitive' } }
        : {}),
    },
    select: { id: true, title: true, slug: true, type: true },
    orderBy: [{ type: 'asc' }, { title: 'asc' }],
    take: 100,
  });

  return {
    success: true as const,
    result: locations.map(({ id, title, slug, type }) => ({
      title,
      slug: `${slug?.trim() || slugify(title, { lower: true, strict: true, trim: true })}--${id}`,
      type,
    })),
  };
}

// Search active locations by title.
export async function searchLocations(query: string) {
  const normalizedQuery = query.trim();
  if (!normalizedQuery) {
    return { success: true as const, result: [] };
  }

  return getLocations(normalizedQuery);
}

// Find active locations whose approved listings have coordinates within the requested radius.
export async function findNearbyLocations(latitude: number, longitude: number, distance_in_meter: number) {
  const validCoordinates = Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 &&
    Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
  if (!validCoordinates) {
    throw Object.assign(new Error('Provide valid latitude and longitude coordinates.'), {
      code: 'invalid_coordinates',
      status: 400,
    });
  }
  if (!Number.isFinite(distance_in_meter) || distance_in_meter <= 0 || distance_in_meter > 100_000) {
    throw Object.assign(new Error('Distance must be between 1 and 100000 meters.'), {
      code: 'invalid_distance',
      status: 400,
    });
  }

  const locations = await prisma.$queryRaw<Array<{
    id: string;
    title: string;
    slug: string | null;
    type: string;
    distanceMeters: number;
    listingCount: number;
  }>>`
    WITH listing_coordinates AS (
      SELECT listing.location,
             CASE WHEN listing."geoLocation" ~ '^-?[0-9]+(\\.[0-9]+)?,-?[0-9]+(\\.[0-9]+)?$' THEN split_part(listing."geoLocation", ',', 1)::double precision END AS latitude,
             CASE WHEN listing."geoLocation" ~ '^-?[0-9]+(\\.[0-9]+)?,-?[0-9]+(\\.[0-9]+)?$' THEN split_part(listing."geoLocation", ',', 2)::double precision END AS longitude
      FROM "listings" AS listing
      WHERE listing.location IS NOT NULL
        AND listing.status = 'active'
        AND listing."isApproved" = true
        AND NOT EXISTS (
          SELECT 1 FROM "listings_logs" AS deletion_log
          WHERE deletion_log."listing_id" = listing."id" AND deletion_log."is_deleted" = true
        )
    ), distances AS (
      SELECT location.id, location.title, location.slug, location.type,
             6371000 * 2 * ASIN(SQRT(LEAST(1, GREATEST(0,
               POWER(SIN(RADIANS(listing.latitude - ${latitude}) / 2), 2) +
               COS(RADIANS(${latitude})) * COS(RADIANS(listing.latitude)) *
               POWER(SIN(RADIANS(listing.longitude - ${longitude}) / 2), 2)
             )))) AS distance_meters
      FROM listing_coordinates AS listing
      INNER JOIN "locations" AS location ON location.id = listing.location
      WHERE listing.latitude IS NOT NULL AND listing.longitude IS NOT NULL
        AND location.status = 'active'
    )
    SELECT id, title, slug, type,
           MIN(distance_meters)::double precision AS "distanceMeters",
           COUNT(*)::integer AS "listingCount"
    FROM distances
    GROUP BY id, title, slug, type
    HAVING MIN(distance_meters) <= ${distance_in_meter}
    ORDER BY MIN(distance_meters) ASC
    LIMIT 100
  `;

  return {
    success: true as const,
    result: locations.map(({ id, title, slug, type, distanceMeters, listingCount }) => ({
      title,
      slug: `${slug?.trim() || slugify(title, { lower: true, strict: true, trim: true })}--${id}`,
      type,
      distanceMeters: Math.round(distanceMeters),
      listingCount,
    })),
  };
}

// Read EXIF GPS coordinates when a listing media item stores them.
export async function getGeoLocationFromMedia(
  slug: string,
): Promise<
  | { success: true; result: GeoLocation | null }
  | { success: false; error: { code: string; description: string } }
> {
  const listing = await findLocationListing(slug);
  if (!listing) {
    return {
      success: false,
      error: { code: 'listing_not_found', description: 'Listing was not found.' },
    };
  }

  const media = Array.isArray(listing.media) ? listing.media : [];
  for (const item of media) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;

    const metadata = item as Record<string, unknown>;
    const latitude = metadata.latitude;
    const longitude = metadata.longitude;
    if (
      typeof latitude === 'number' &&
      typeof longitude === 'number' &&
      Number.isFinite(latitude) &&
      Number.isFinite(longitude)
    ) {
      return { success: true, result: { latitude, longitude } };
    }
  }

  return { success: true, result: null };
}

// Read stored coordinates and the location title for reverse-geocoding.
export async function getReverseLocationFromGeo(slug: string) {
  const listing = await findLocationListing(slug);
  if (!listing) {
    return {
      success: false as const,
      error: { code: 'listing_not_found', description: 'Listing was not found.' },
    };
  }

  const coordinates = parseGeoLocation(listing.geoLocation);
  if (!coordinates) {
    return {
      success: false as const,
      error: { code: 'geolocation_missing', description: 'Listing has no precise coordinates.' },
    };
  }

  return {
    success: true as const,
    result: {
      ...coordinates,
      location: listing.locationRecord ? { title: listing.locationRecord.title } : null,
    },
  };
}

// Build map display data from a loaded listing, respecting its showMap setting.
export function getLocation(property: Listing): ListingMapLocation | null {
  if (property.details?.showMap === false) return null;

  const searchTargets = buildMapSearchTargets(property);
  const hasCoordinates =
    typeof property.latitude === 'number' &&
    Number.isFinite(property.latitude) &&
    typeof property.longitude === 'number' &&
    Number.isFinite(property.longitude);

  if (hasCoordinates) {
    return {
      mode: 'exact',
      center: { lat: property.latitude as number, lng: property.longitude as number },
      approximate: false,
      searchTargets,
    };
  }

  return searchTargets.length
    ? { mode: 'approximate', center: null, approximate: true, searchTargets }
    : null;
}

// Build fallback map queries from the listing's structured address fields.
function buildMapSearchTargets(property: Listing): ListingMapSearchTarget[] {
  const ward = property.structuredLocation?.ward != null
    ? `Ward ${property.structuredLocation.ward}`
    : null;
  const streetQuery = [
    property.structuredLocation?.street,
    ward,
    property.structuredLocation?.municipality,
    property.structuredLocation?.district,
    property.structuredLocation?.province,
    property.structuredLocation?.country,
  ].filter(Boolean).join(', ');
  const municipalityQuery = [
    property.structuredLocation?.municipality,
    ward,
    property.structuredLocation?.district,
    property.structuredLocation?.province,
    property.structuredLocation?.country,
  ].filter(Boolean).join(', ');
  const districtQuery = [
    property.structuredLocation?.district,
    property.structuredLocation?.province,
    property.structuredLocation?.country,
  ].filter(Boolean).join(', ');

  return [
    { query: streetQuery, zoom: 16 },
    { query: municipalityQuery, zoom: 13 },
    { query: districtQuery, zoom: 10 },
    { query: property.location || '', zoom: 13 },
  ].filter((target) => target.query.trim().length > 0);
}

// Check that the selected location key is a UUID before writing it.
function getLocationId(data: Record<string, unknown>): string {
  const locationId = typeof data.id === 'string'
    ? data.id
    : typeof data.locationId === 'string'
      ? data.locationId
      : null;
  const isUuid = typeof locationId === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(locationId);

  if (!isUuid) {
    throw Object.assign(new Error('Provide a valid location id.'), {
      code: 'invalid_location',
      status: 400,
    });
  }

  return locationId;
}

// Validate that coordinates are either absent or a valid latitude and longitude pair.
function getValidCoordinates(geo: GeoCoordinates) {
  const { latitude, longitude } = geo;
  const hasLatitude = latitude !== undefined;
  const hasLongitude = longitude !== undefined;
  const validLatitude = typeof latitude === 'number' && latitude >= -90 && latitude <= 90;
  const validLongitude = typeof longitude === 'number' && longitude >= -180 && longitude <= 180;

  if (hasLatitude !== hasLongitude || (hasLatitude && !validLatitude) || (hasLongitude && !validLongitude)) {
    throw Object.assign(new Error('Provide valid latitude and longitude coordinates together.'), {
      code: 'invalid_coordinates',
      status: 400,
    });
  }

  if (!hasLatitude || !hasLongitude) return null;
  return { latitude: latitude as number, longitude: longitude as number };
}

// Read existing detail fields before replacing the structured location object.
async function getListingDetails(listingId: string) {
  const listing = await prisma.listing.findUnique({
    where: { id: listingId },
    select: { details: true },
  });

  if (listing?.details && typeof listing.details === 'object' && !Array.isArray(listing.details)) {
    return listing.details as Record<string, unknown>;
  }

  return {};
}

// Validate and save listing location, coordinates, and structured address details.
export async function saveLocation(context: CanvasContext, input: unknown) {
  const data = sectionData(input, 'location');
  const locationId = getLocationId(data);
  const geo = data.geo && typeof data.geo === 'object' && !Array.isArray(data.geo)
    ? data.geo as GeoCoordinates
    : {};
  const coordinates = getValidCoordinates(geo);
  const details = await getListingDetails(context.listingId);
  const structuredLocation = data.structured && typeof data.structured === 'object'
    ? data.structured
    : undefined;

  await prisma.listing.update({
    where: { id: context.listingId },
    data: {
      location: locationId,
      ...(coordinates
        ? { geoLocation: `${coordinates.latitude},${coordinates.longitude}`.slice(0, 63) }
        : {}),
      ...(structuredLocation
        ? { details: { ...details, structuredLocation } as never }
        : {}),
    },
  });

  return {
    listingId: context.listingId,
    locationId,
  };
}

// Validate and store a proposed location section on the pending listing change log.
export async function requestLocationUpdate(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.edit);
  const data = sectionData(input, 'location');
  const locationId = getLocationId(data);
  const location = await prisma.location.findFirst({
    where: { id: locationId, status: 'active' },
    select: { id: true },
  });
  if (!location) {
    throw Object.assign(new Error('Active location was not found.'), { code: 'location_not_found', status: 404 });
  }

  const geo = data.geo && typeof data.geo === 'object' && !Array.isArray(data.geo)
    ? data.geo as GeoCoordinates
    : {};
  const coordinates = getValidCoordinates(geo);
  const structuredLocation = data.structured && typeof data.structured === 'object' && !Array.isArray(data.structured)
    ? data.structured
    : undefined;
  const change = await prisma.listingChange.findFirst({
    where: {
      propertyId: context.listingId,
      accountId: context.accountId,
      isApproved: null,
      status: { in: ['creation_draft', 'creation_pending', 'creating'] },
    },
    orderBy: { modifiedOn: 'desc' },
    select: { id: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending listing creation change was not found.'), {
      code: 'change_not_found',
      status: 404,
    });
  }

  const changeData = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  const locationUpdate = {
    locationId,
    ...(coordinates ? { latitude: coordinates.latitude, longitude: coordinates.longitude } : {}),
    ...(structuredLocation ? { structuredLocation } : {}),
  };
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...changeData, ...locationUpdate, locationApproved: false } as Prisma.InputJsonValue,
      modifiedOn: new Date(),
    },
  });

  return { listingId: context.listingId, changeId: change.id, ...locationUpdate };
}

// Approve and apply the location values stored on a pending change log.
export async function approveLocationUpdate(changeId: string) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, accountId: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending location change was not found.'), { code: 'change_not_found', status: 404 });
  }

  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  if (typeof data.locationId !== 'string') {
    throw Object.assign(new Error('The change log does not contain a location update.'), {
      code: 'location_update_not_found',
      status: 400,
    });
  }
  const geo = typeof data.latitude === 'number' && typeof data.longitude === 'number'
    ? { latitude: data.latitude, longitude: data.longitude }
    : {};
  await saveLocation(
    { listingId: change.propertyId, accountId: change.accountId ?? reviewerId },
    {
      location: {
        locationId: data.locationId,
        ...(Object.keys(geo).length ? { geo } : {}),
        ...(data.structuredLocation ? { structured: data.structuredLocation } : {}),
      },
    },
  );
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, locationApproved: true, locationRejected: false } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });

  return { listingId: change.propertyId, changeId: change.id, approved: true };
}

// Reject the location portion of a pending change without applying it.
export async function rejectLocationUpdate(changeId: string) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending location change was not found.'), { code: 'change_not_found', status: 404 });
  }

  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  if (typeof data.locationId !== 'string') {
    throw Object.assign(new Error('The change log does not contain a location update.'), {
      code: 'location_update_not_found',
      status: 400,
    });
  }
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, locationApproved: false, locationRejected: true } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });

  return { listingId: change.propertyId, changeId: change.id, rejected: true };
}

// Update precise coordinates for a listing found by its canonical public slug.
export async function updateGeoCoordinates(
  slug: string,
  coordinates: { latitude: number; longitude: number },
) {
  const { latitude, longitude } = coordinates;
  const validLatitude = Number.isFinite(latitude) && latitude >= -90 && latitude <= 90;
  const validLongitude = Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;

  if (!validLatitude || !validLongitude) {
    throw Object.assign(new Error('Provide valid latitude and longitude coordinates.'), {
      code: 'invalid_coordinates',
      status: 400,
    });
  }

  const identity = parseListingSlugId(slug);
  if (!identity) {
    throw Object.assign(new Error('A canonical slug--id listing identifier is required.'), {
      code: 'invalid_slug',
      status: 400,
    });
  }

  const listing = await prisma.listing.findFirst({
    where: { id: identity.id, slug: identity.slug },
    select: { id: true },
  });
  if (!listing) {
    throw Object.assign(new Error('Listing was not found.'), {
      code: 'listing_not_found',
      status: 404,
    });
  }

  await prisma.listing.update({
    where: { id: listing.id },
    data: { geoLocation: `${latitude},${longitude}`.slice(0, 63) },
  });

  return { slug, latitude, longitude };
}
