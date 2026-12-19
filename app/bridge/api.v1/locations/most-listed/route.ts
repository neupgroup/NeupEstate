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
  parent: { select: { id: true, title: true, slug: true, type: true } },
} as const;

type LocationUsage = { id: string; listingCount: number; total: number };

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
    const data = usages.flatMap(({ id }) => {
      const location = locationsById.get(id);
      return location ? [location] : [];
    });
    const total = usages[0]?.total ?? 0;

    return NextResponse.json({
      data,
      pagination: { limit, offset, total, hasMore: offset + usages.length < total },
    });
  } catch {
    return NextResponse.json({ success: false, error: 'Unable to retrieve most-listed locations.' }, { status: 500 });
  }
}
