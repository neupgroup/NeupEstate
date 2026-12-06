/*
::neup.documentation::bridge-listings-collection
::api GET|POST /bridge/api.v1/listings

GET returns a paginated listing collection. `mode=create` initializes an
authenticated guided listing draft and returns its creation ID and required
fields. POST initializes or updates an authenticated guided listing draft. Send
the current `step` (1–6) with each incremental `data` patch; title and
description are requested together in the final step. Step 3 collects road
access and road type, and the former later steps follow one step later. Each `required` field
includes a storage `key`, form-safe `fieldCode`, display `title`, typed `value`, and
`type` (`string`, `int`, `number`, `boolean`, `date`, `date.yyyy`,
`date.yyyymm`, `date.yyyymmdd`, `datetime`, `enum`, `object`, or `array`). The
`date.yyyy`, `date.yyyymm`, and `date.yyyymmdd` types render as calendar fields
and return compact numeric values in YYYY, YYYYMM, and YYYYMMDD format. Fields
may also include a `section`, `unit`, and enum `options`.

::public
GET listing responses include `success`, `listings`, `totalCount`, `limit`,
`offset`, and `appliedFilters`. Guided creation responses include `creationId`,
`stage`, `step`, `required`, and `requiredKeys`.
::public end
::end
*/
import { NextRequest, NextResponse } from 'next/server';
import { getListingCollection } from '@/services/listings/collection';
import { handleGuidedListingCreation } from '@/services/listings/create';

export const dynamic = 'force-dynamic';

// Pass listing collection query values to the listing domain operation.
export async function GET(request: NextRequest) {
  const result = await getListingCollection({
    query: Object.fromEntries(request.nextUrl.searchParams.entries()),
    headers: { workingProfileId: request.headers.get('workingProfileId'), workingProfile: request.headers.get('workingProfile') },
  });
  return NextResponse.json(result.body, { status: result.status });
}

// Pass guided creation input to the listing domain operation.
export async function POST(request: NextRequest) {
  const parsedBody = await request.json().catch(() => ({}));
  const body = parsedBody && typeof parsedBody === 'object' && !Array.isArray(parsedBody)
    ? parsedBody as Record<string, unknown>
    : {};
  const result = await handleGuidedListingCreation({
    body,
    query: Object.fromEntries(request.nextUrl.searchParams.entries()),
    headers: { workingProfileId: request.headers.get('workingProfileId'), workingProfile: request.headers.get('workingProfile') },
  });
  return NextResponse.json(result.body, { status: result.status });
}
