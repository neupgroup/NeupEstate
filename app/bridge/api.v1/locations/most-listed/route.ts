/*
::neup.documentation::bridge-locations-most-listed
::api GET /bridge/api.v1/locations/most-listed
::public

Returns locations ranked by the number of listings that reference each
location ID. Supports limit and offset pagination and matches the location
payload returned by GET /bridge/api.v1/locations.

::public end
::end
*/
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@neup/core/database/prisma';

export const dynamic = 'force-dynamic';

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;
const LOCATION_SELECT = {
  id: true,
  title: true,
  slug: true,
  type: true,
  childOf: true,
  postalCode: true,
  images: true,
  status: true,
  parent: { select: { id: true, title: true, slug: true, type: true, images: true } },
} as const;

type LocationUsage = { id: string; listingCount: number; total: number };
type ExploreLocationRecord = {
  id: string;
  title: string;
  slug: string | null;
  type: string;
  childOf: string | null;
  postalCode: string | null;
  images: unknown[];
  status: string;
  parent: { id: string; title: string; slug: string | null; type: string; images: unknown[] } | null;
};

// Return whether a stored image value contains a usable image URL.
function hasImageUrl(value: unknown): boolean {
  if (typeof value === 'string') return Boolean(value.trim());
  if (Array.isArray(value)) return value.some(hasImageUrl);
  if (!value || typeof value !== 'object') return false;
  const image = value as Record<string, unknown>;
  return hasImageUrl(image.url ?? image.uri ?? image.src ?? image.resource ?? image.image);
}

// Prefer an image from one-level-down child locations, then use the parent image.
async function addNearbyImageFallbacks(locations: ExploreLocationRecord[]) {
  const locationsWithoutImages = locations.filter((location) => !hasImageUrl(location.images));
  if (!locationsWithoutImages.length) return locations;

  const fallbackIds = locationsWithoutImages.map(({ id }) => id);
  const children = await prisma.location.findMany({
    where: { childOf: { in: fallbackIds }, status: 'active' },
    select: { id: true, childOf: true, images: true },
    orderBy: [{ title: 'asc' }, { id: 'asc' }],
  });
  const childImageByParentId = new Map<string, unknown>();
  for (const child of children) {
    if (child.childOf && !childImageByParentId.has(child.childOf) && hasImageUrl(child.images)) {
      childImageByParentId.set(child.childOf, child.images);
    }
  }

  return locations.map((location) => {
    if (hasImageUrl(location.images)) return { ...location, imageUrl: location.images };
    const childImage = childImageByParentId.get(location.id);
    const parentImage = location.parent?.images;
    return { ...location, imageUrl: hasImageUrl(childImage) ? childImage : hasImageUrl(parentImage) ? parentImage : null };
  });
}

// Parse an optional non-negative integer query parameter.
function readIntegerParameter(value: string | null, fallback: number): number | undefined {
  if (value === null) return fallback;
  if (!/^\d+$/.test(value)) return undefined;
  const parsedValue = Number(value);
  return Number.isSafeInteger(parsedValue) ? parsedValue : undefined;
}

// Return location records ordered by how often their IDs occur in listings.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const unknownParameter = [...params.keys()].find((parameter) => !['limit', 'offset'].includes(parameter));
  if (unknownParameter) return NextResponse.json({ success: false, error: `Unknown parameter '${unknownParameter}'.` }, { status: 400 });
  if (['limit', 'offset'].some((parameter) => params.getAll(parameter).length > 1)) {
    return NextResponse.json({ success: false, error: 'limit and offset must each be provided once.' }, { status: 400 });
  }

  const requestedLimit = readIntegerParameter(params.get('limit'), DEFAULT_LIMIT);
  const offset = readIntegerParameter(params.get('offset'), 0);
  if (requestedLimit === undefined || requestedLimit < 1 || offset === undefined) {
    return NextResponse.json({ success: false, error: 'limit must be a positive integer and offset must be a non-negative integer.' }, { status: 400 });
  }

  const limit = Math.min(requestedLimit, MAX_LIMIT);
  try {
    const usages = await prisma.$queryRaw<LocationUsage[]>`
      WITH location_usage AS (
        SELECT listing.location AS id, COUNT(*)::int AS listing_count
        FROM listings AS listing
        WHERE listing.location IS NOT NULL
        GROUP BY listing.location
      )
      SELECT location_usage.id,
             location_usage.listing_count AS "listingCount",
             COUNT(*) OVER()::int AS total
      FROM location_usage
      ORDER BY location_usage.listing_count DESC, location_usage.id ASC
      LIMIT ${limit} OFFSET ${offset}
    `;

    const locations = usages.length
      ? await prisma.location.findMany({
          where: { id: { in: usages.map(({ id }) => id) } },
          select: LOCATION_SELECT,
        })
      : [];
    const locationsById = new Map(locations.map((location) => [location.id, location]));
    const rankedLocations = usages.flatMap(({ id }) => {
      const location = locationsById.get(id);
      return location ? [location] : [];
    });
    const data = await addNearbyImageFallbacks(rankedLocations);
    const total = usages[0]?.total ?? 0;

    return NextResponse.json({
      data,
      pagination: { limit, offset, total, hasMore: offset + usages.length < total },
    });
  } catch {
    return NextResponse.json({ success: false, error: 'Unable to retrieve most-listed locations.' }, { status: 500 });
  }
}
