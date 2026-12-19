/*
::neup.documentation::bridge-locations-trending
::api GET /bridge/api.v1/locations/trending
::public

Ranks locations by listing rows created within each requested time window.
Accepts a comma-separated timespan from 1d, 10d, 20d, and 100d. Defaults to
10d. Each result contains location records in the same shape as the locations
collection API.

::public end
::end
*/
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@neup/core/database/prisma';

export const dynamic = 'force-dynamic';

const ALLOWED_TIMESPANS = ['1d', '10d', '20d', '100d'] as const;
type Timespan = (typeof ALLOWED_TIMESPANS)[number];
const TIME_WINDOW_DAYS: Record<Timespan, number> = { '1d': 1, '10d': 10, '20d': 20, '100d': 100 };
const LOCATION_SELECT = {
  id: true,
  title: true,
  slug: true,
  type: true,
  childOf: true,
  postalCode: true,
  status: true,
  parent: { select: { id: true, title: true, slug: true, type: true } },
} as const;

type LocationUsage = { id: string; listingCount: number };

// Rank location IDs by listing creation date inside a time window.
async function listLocationsForWindow(timespan: Timespan, limit: number) {
  const cutoff = new Date(Date.now() - TIME_WINDOW_DAYS[timespan] * 24 * 60 * 60 * 1000);
  const usages = await prisma.$queryRaw<LocationUsage[]>`
    SELECT listing.location AS id, COUNT(*)::int AS "listingCount"
    FROM listings AS listing
    WHERE listing.location IS NOT NULL
      AND listing."createdAt" >= ${cutoff}
    GROUP BY listing.location
    ORDER BY COUNT(*) DESC, listing.location ASC
    LIMIT ${limit}
  `;
  if (!usages.length) return [];

  const locations = await prisma.location.findMany({
    where: { id: { in: usages.map(({ id }) => id) } },
    select: LOCATION_SELECT,
  });
  const locationsById = new Map(locations.map((location) => [location.id, location]));
  return usages.flatMap(({ id }) => {
    const location = locationsById.get(id);
    return location ? [location] : [];
  });
}

// Return one ranked location list for each requested listing time window.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const unknownParameter = [...params.keys()].find((parameter) => parameter !== 'timespan');
  if (unknownParameter) return NextResponse.json({ success: false, error: `Unknown parameter '${unknownParameter}'.` }, { status: 400 });
  if (params.getAll('timespan').length > 1) return NextResponse.json({ success: false, error: "Parameter 'timespan' must be provided once." }, { status: 400 });

  const requestedTimespans = (params.get('timespan') ?? '10d').split(',').map((value) => value.trim());
  if (!requestedTimespans.length || requestedTimespans.some((value) => !ALLOWED_TIMESPANS.includes(value as Timespan)) || new Set(requestedTimespans).size !== requestedTimespans.length) {
    return NextResponse.json({ success: false, error: `timespan must contain unique values from ${ALLOWED_TIMESPANS.join(', ')}.` }, { status: 400 });
  }

  try {
    const results = await Promise.all(requestedTimespans.map(async (timespan) => ({
      timespan,
      locations: await listLocationsForWindow(timespan as Timespan, 10),
    })));
    return NextResponse.json({ data: results });
  } catch {
    return NextResponse.json({ success: false, error: 'Unable to retrieve trending locations.' }, { status: 500 });
  }
}
