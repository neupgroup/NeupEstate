/*
::neup.documentation::bridge-location-suggestions
::api GET /bridge/api.v1/locations/suggestions
::public

Returns active location records attached to listings inside an expanding GPS
bounding box. Accepts lat, lng, and an optional limit from 1 to 50.

::public end
::end
*/
import { NextRequest, NextResponse } from 'next/server';
import { getLocationsInside } from '@/services/locations/getInside';

export const dynamic = 'force-dynamic';

// Validate coordinates and return location suggestions from nearby listing records.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const unknownParameter = [...params.keys()].find((parameter) => !['lat', 'lng', 'limit'].includes(parameter));
  if (unknownParameter) return NextResponse.json({ success: false, error: `Unknown parameter '${unknownParameter}'.` }, { status: 400 });
  for (const parameter of ['lat', 'lng', 'limit']) {
    if (params.getAll(parameter).length > 1) return NextResponse.json({ success: false, error: `Parameter '${parameter}' must be provided once.` }, { status: 400 });
  }
  const lat = Number(params.get('lat'));
  const lng = Number(params.get('lng'));
  const limit = params.has('limit') ? Number(params.get('limit')) : 10;
  if (!params.has('lat') || !params.has('lng') || !Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180 || !Number.isInteger(limit) || limit < 1 || limit > 50) {
    return NextResponse.json({ success: false, error: { code: 'invalid_coordinates', description: 'Provide valid lat and lng coordinates and an optional limit from 1 to 50.' } }, { status: 400 });
  }
  try {
    return NextResponse.json({ success: true, result: await getLocationsInside({ lat, lng }, limit) });
  } catch {
    return NextResponse.json({ success: false, error: { code: 'location_suggestions_failed', description: 'Unable to load nearby location suggestions.' } }, { status: 500 });
  }
}
