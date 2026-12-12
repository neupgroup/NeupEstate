import { prisma } from '@neup/core/database/prisma';

const EARTH_MEAN_RADIUS_METERS = 6_371_000;
const SEARCH_RADII_METERS = [500, 1_000, 2_000, 5_000, 10_000] as const;
const MAX_SHORTLIST_SIZE = 5_000;

export type LocationSuggestionCenter = { lat: number; lng: number };
export type LocationSuggestionBoundary = {
  north: number;
  south: number;
  east: number;
  west: number;
  points: { northWest: LocationSuggestionCenter; northEast: LocationSuggestionCenter; southEast: LocationSuggestionCenter; southWest: LocationSuggestionCenter };
};
export type LocationSuggestion = { id: string; title: string; type: string; slug: string | null; distanceMeters: number; listingCount: number };
type NearbyListingLocation = { id: string; title: string; type: string; slug: string | null; latitude: number; longitude: number };

// Compute a latitude/longitude rectangle around a coordinate for the requested radius.
export function getLocationSuggestionBoundary(center: LocationSuggestionCenter, radiusMeters: number): LocationSuggestionBoundary {
  const latitudeOffset = radiusMeters / EARTH_MEAN_RADIUS_METERS * 180 / Math.PI;
  const longitudeOffset = radiusMeters / (EARTH_MEAN_RADIUS_METERS * Math.cos(center.lat * Math.PI / 180)) * 180 / Math.PI;
  const north = Math.min(90, center.lat + latitudeOffset);
  const south = Math.max(-90, center.lat - latitudeOffset);
  const east = Math.min(180, center.lng + longitudeOffset);
  const west = Math.max(-180, center.lng - longitudeOffset);
  return {
    north, south, east, west,
    points: {
      northWest: { lat: north, lng: west }, northEast: { lat: north, lng: east },
      southEast: { lat: south, lng: east }, southWest: { lat: south, lng: west },
    },
  };
}

// Return nearby location records ranked by closest listing, expanding the box until enough matches are found.
export async function getLocationsInside(center: LocationSuggestionCenter, limit = 10) {
  if (!Number.isFinite(center.lat) || center.lat < -90 || center.lat > 90 || !Number.isFinite(center.lng) || center.lng < -180 || center.lng > 180) {
    throw new Error('Provide valid latitude and longitude coordinates.');
  }
  const resultLimit = Math.max(1, Math.min(50, Math.trunc(limit)));
  let selectedRadiusMeters: number = SEARCH_RADII_METERS[0];
  let shortlisted: NearbyListingLocation[] = [];
  let locationsById = new Map<string, { suggestion: LocationSuggestion; nearestDistance: number }>();

  for (const radiusMeters of SEARCH_RADII_METERS) {
    selectedRadiusMeters = radiusMeters;
    const boundary = getLocationSuggestionBoundary(center, radiusMeters);
    shortlisted = await prisma.$queryRaw<NearbyListingLocation[]>`
      WITH parsed_listings AS MATERIALIZED (
        SELECT listing.location,
               CASE WHEN listing."geoLocation" ~ '^-?[0-9]+(\\.[0-9]+)?,-?[0-9]+(\\.[0-9]+)?$' THEN split_part(listing."geoLocation", ',', 1)::double precision END AS latitude,
               CASE WHEN listing."geoLocation" ~ '^-?[0-9]+(\\.[0-9]+)?,-?[0-9]+(\\.[0-9]+)?$' THEN split_part(listing."geoLocation", ',', 2)::double precision END AS longitude
        FROM "listings" AS listing
        WHERE listing.location IS NOT NULL
          AND listing.status = 'ACTIVE'
          AND listing."isApproved" = true
          AND NOT EXISTS (
            SELECT 1
            FROM "listings_logs" AS deletion_log
            WHERE deletion_log."listing_id" = listing."id"
              AND deletion_log."is_deleted" = true
          )
      )
      SELECT location.id,
             location.title,
             location.type,
             location.slug,
             listing.latitude,
             listing.longitude
      FROM parsed_listings AS listing
      INNER JOIN "locations" AS location ON location.id = listing.location
      WHERE listing.latitude IS NOT NULL
        AND listing.longitude IS NOT NULL
        AND location.status = 'active'
        AND listing.latitude BETWEEN ${boundary.south} AND ${boundary.north}
        AND listing.longitude BETWEEN ${boundary.west} AND ${boundary.east}
      ORDER BY (listing.latitude - ${center.lat}) * (listing.latitude - ${center.lat})
        + ((listing.longitude - ${center.lng}) * COS(${center.lat} * PI() / 180)) * ((listing.longitude - ${center.lng}) * COS(${center.lat} * PI() / 180))
      LIMIT ${MAX_SHORTLIST_SIZE}
    `;
    locationsById = new Map();
    for (const listingLocation of shortlisted) {
      const distanceMeters = haversineDistanceMeters(center, { lat: Number(listingLocation.latitude), lng: Number(listingLocation.longitude) });
      const existing = locationsById.get(listingLocation.id);
      if (existing) {
        existing.suggestion.listingCount += 1;
        if (distanceMeters < existing.nearestDistance) {
          existing.nearestDistance = distanceMeters;
          existing.suggestion.distanceMeters = Math.round(distanceMeters);
        }
      } else {
        locationsById.set(listingLocation.id, {
          suggestion: { id: listingLocation.id, title: listingLocation.title, type: listingLocation.type, slug: listingLocation.slug, distanceMeters: Math.round(distanceMeters), listingCount: 1 },
          nearestDistance: distanceMeters,
        });
      }
    }
    if (locationsById.size >= resultLimit || radiusMeters === SEARCH_RADII_METERS.at(-1)) break;
  }

  const boundary = getLocationSuggestionBoundary(center, selectedRadiusMeters);
  return {
    center,
    radiusMeters: selectedRadiusMeters,
    boundary,
    locations: [...locationsById.values()].map(({ suggestion }) => suggestion).sort((first, second) => first.distanceMeters - second.distanceMeters).slice(0, resultLimit),
  };
}

// Rank the database shortlist by actual spherical distance from the user's coordinates.
function haversineDistanceMeters(first: LocationSuggestionCenter, second: LocationSuggestionCenter): number {
  const toRadians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = toRadians(second.lat - first.lat);
  const longitudeDelta = toRadians(second.lng - first.lng);
  const haversine = Math.sin(latitudeDelta / 2) ** 2 + Math.cos(toRadians(first.lat)) * Math.cos(toRadians(second.lat)) * Math.sin(longitudeDelta / 2) ** 2;
  return 2 * EARTH_MEAN_RADIUS_METERS * Math.asin(Math.sqrt(haversine));
}
