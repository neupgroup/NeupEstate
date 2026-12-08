import { prisma } from '@neup/core/database/prisma';
import { parseListingSlugId } from '@/services/listings/slug';
import slugify from 'slugify';
import type { Listing } from '@/types';

export type GeoLocation = { latitude: number; longitude: number };
export type ListingMapSearchTarget = { query: string; zoom: number };
export type ListingMapLocation =
  | { mode: 'exact'; center: { lat: number; lng: number }; approximate: false; searchTargets: ListingMapSearchTarget[] }
  | { mode: 'approximate'; center: null; approximate: true; searchTargets: ListingMapSearchTarget[] };

// Resolve a listing and its map and media fields by the canonical slug.
async function findLocationListing(slug: string) {
  const parsed = parseListingSlugId(slug);
  if (!parsed) return null;
  return prisma.listing.findFirst({ where: { id: parsed.id, slug: parsed.slug }, select: { id: true, geoLocation: true, media: true, locationRecord: { select: { title: true } } } });
}

// Return active locations for a selector, optionally matching a case-insensitive title query.
export async function getLocations(query = '') {
  const locations = await prisma.location.findMany({
    where: { status: 'active', ...(query.trim() ? { title: { contains: query.trim(), mode: 'insensitive' } } : {}) },
    select: { id: true, title: true, slug: true, type: true },
    orderBy: [{ type: 'asc' }, { title: 'asc' }],
    take: 100,
  });
  return {
    success: true as const,
    result: locations.map(({ id, title, slug, type }) => ({ title, slug: `${slug?.trim() || slugify(title, { lower: true, strict: true, trim: true })}--${id}`, type })),
  };
}

// Update precise coordinates without exposing the internal listing ID.
export async function updateGeoLocation(slug: string, coordinates: GeoLocation) {
  if (!Number.isFinite(coordinates.latitude) || coordinates.latitude < -90 || coordinates.latitude > 90 || !Number.isFinite(coordinates.longitude) || coordinates.longitude < -180 || coordinates.longitude > 180) {
    throw new Error('Provide valid latitude and longitude coordinates.');
  }
  const listing = await findLocationListing(slug);
  if (!listing) throw new Error('Listing was not found.');
  await prisma.listing.update({ where: { id: listing.id }, data: { geoLocation: `${coordinates.latitude},${coordinates.longitude}`.slice(0, 63) } });
  return { slug, ...coordinates };
}

// Read EXIF GPS coordinates from media records when a media item stores them.
export async function getGeoLocationFromMedia(slug: string): Promise<{ success: true; result: GeoLocation | null } | { success: false; error: { code: string; description: string } }> {
  const listing = await findLocationListing(slug);
  if (!listing) return { success: false, error: { code: 'listing_not_found', description: 'Listing was not found.' } };
  const media = Array.isArray(listing.media) ? listing.media : [];
  for (const item of media) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const metadata = item as Record<string, unknown>;
    const latitude = typeof metadata.latitude === 'number' ? metadata.latitude : undefined;
    const longitude = typeof metadata.longitude === 'number' ? metadata.longitude : undefined;
    if (latitude !== undefined && longitude !== undefined && Number.isFinite(latitude) && Number.isFinite(longitude)) {
      return { success: true, result: { latitude, longitude } };
    }
  }
  return { success: true, result: null };
}

// Return the stored location's coordinates as the reverse-geocoding input when available.
export async function getReverseLocationFromGeo(slug: string) {
  const listing = await findLocationListing(slug);
  if (!listing) return { success: false as const, error: { code: 'listing_not_found', description: 'Listing was not found.' } };
  const coordinates = parseGeoLocation(listing.geoLocation);
  if (!coordinates) return { success: false as const, error: { code: 'geolocation_missing', description: 'Listing has no precise coordinates.' } };
  return {
    success: true as const,
    result: {
      ...coordinates,
      location: listing.locationRecord ? { title: listing.locationRecord.title } : null,
    },
  };
}

// Build map search text from the listing's structured location fields.
function buildMapSearchTargets(property: Listing): ListingMapSearchTarget[] {
  const streetQuery = [property.structuredLocation?.street, property.structuredLocation?.ward != null ? `Ward ${property.structuredLocation.ward}` : null, property.structuredLocation?.municipality, property.structuredLocation?.district, property.structuredLocation?.province, property.structuredLocation?.country].filter(Boolean).join(', ');
  const municipalityQuery = [property.structuredLocation?.municipality, property.structuredLocation?.ward != null ? `Ward ${property.structuredLocation.ward}` : null, property.structuredLocation?.district, property.structuredLocation?.province, property.structuredLocation?.country].filter(Boolean).join(', ');
  const districtQuery = [property.structuredLocation?.district, property.structuredLocation?.province, property.structuredLocation?.country].filter(Boolean).join(', ');
  return [
    { query: streetQuery, zoom: 16 },
    { query: municipalityQuery, zoom: 13 },
    { query: districtQuery, zoom: 10 },
    { query: property.location || '', zoom: 13 },
  ].filter((target) => target.query.trim().length > 0);
}

// Return the public map payload, using exact coordinates only when map display is enabled.
export function getLocation(property: Listing): ListingMapLocation | null {
  if (property.details?.showMap === false) return null;
  const searchTargets = buildMapSearchTargets(property);
  if (typeof property.latitude === 'number' && Number.isFinite(property.latitude) && typeof property.longitude === 'number' && Number.isFinite(property.longitude)) {
    return { mode: 'exact', center: { lat: property.latitude, lng: property.longitude }, approximate: false, searchTargets };
  }
  return searchTargets.length ? { mode: 'approximate', center: null, approximate: true, searchTargets } : null;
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
