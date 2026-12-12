/*
::neup.documentation::bridge-listings-collection
::api GET|POST /bridge/api.v1/listings

GET returns a paginated listing collection. `mode=create` initializes an
authenticated guided listing draft and returns its creation ID and required
fields. POST initializes or updates an authenticated guided listing draft. Send
the current string `step` (`basics`, `photos`, `property-details`, `road-access`,
`location`, `pricing`, or `listing-copy`) with each incremental `data` patch.
`basics` collects purpose, category, and property nature; `photos` requires at
least one photo URL in `images`; subsequent property details follow after that. Each `required` field
includes a storage `key`, form-safe `fieldCode`, display `title`, typed `value`, and
`type` (`string`, `int(n)`, `decimal(p,s)`, `boolean`, `date`, `date.yyyy`,
`date.yyyymm`, `date.yyyymmdd`, `datetime`, `enum`, `object`, or `array`). Date
strings may include a `format` such as `YYYY-MM-DD` for text input and validation.
`date.yyyy`, `date.yyyymm`, and `date.yyyymmdd` types render as calendar fields
and return compact numeric values in YYYY, YYYYMM, and YYYYMMDD format. `int(n)`
allows at most n digits. `decimal(p,s)` allows p total digits, with at most s
fractional digits (so `decimal(10,2)` allows up to 8 integer digits and 2
decimal digits). Fields may also include a `section`, `unit`, `format`, and enum
`options`. Pricing includes `priceCurrency` (NPR, USD, or INR), persisted to the
listing's `priceCurrency` column.

POST with `mode=createListing` accepts the complete section-based listing
payload (`basics`, `media`, `propertySpecifics`, flat `spacings`, `roadAccess`, `location`,
`pricing`, and `listingCopy`) and submits it directly for review. At least one
media item is required; its resource must be an uploaded approved-host URL.
`basics.type` is one of `House`, `Land`, `Apartment`, or `Space`; subtype values
such as `Bungalow`, `Duplex`, `Penthouse`, or `Shop Space` belong in
`propertySpecifics.subType` and are persisted in the listing's `subType` JSONB field.
Spacing keys are flat, such as `bedroom`, `bedroom.attachedBathroom`, and `kitchen`;
undefined values are omitted and numeric zero means none.

POST with `purpose`, `type`, and `category` creates an authenticated staged
listing and returns its canonical `--id` identifier. Save its sections with
PATCH `/bridge/api.v1/listings/[slug]/[section]`, using `media`, `propertySpecifics`,
`details_construction`, `details_spacings`, `road_access`, `location`,
`pricing`, or `titile_description`. Each PATCH accepts `{ "data": { ... } }`.

::public
GET listing responses include `success`, `listings`, `totalCount`, `limit`,
`offset`, and `appliedFilters`. Guided creation responses include `creationId`,
`stage`, `step`, `required`, and `requiredKeys`.
::public end
::end
*/
import { NextRequest, NextResponse } from 'next/server';
import { getListingCollection } from '@/services/listings/collection';
import { createListing, handleGuidedListingCreation } from '@/services/listings/create';
import { getAuthenticatedAccount } from '@/services/auth/account';
import { parseListingSlugId } from '@/services/listings/slug';
import { prisma } from '@neup/core/database/prisma';
import { createStagedListing } from '@/services/listings/create';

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
  if ('purpose' in body || 'type' in body || 'category' in body) {
    const authResult = await getAuthenticatedAccount();
    if (!authResult.success || !authResult.account.aid.trim()) return NextResponse.json({ success: false, error: { code: 'unauthenticated', description: 'A valid signed-in account is required.' } }, { status: 401 });
    try {
      const result = await createStagedListing({ accountId: authResult.account.aid, purpose: body.purpose, type: body.type, category: body.category });
      return NextResponse.json({ success: true, result }, { status: 201 });
    } catch (error) {
      const failure = error as Error & { code?: string };
      return NextResponse.json({ success: false, error: { code: failure.code ?? 'invalid_listing_basics', description: failure.message } }, { status: 400 });
    }
  }
  if (body.mode === 'createListing') {
    const authResult = await getAuthenticatedAccount();
    if (!authResult.success || !authResult.account.aid.trim()) {
      return NextResponse.json({ success: false, error: { code: 'unauthenticated', description: 'The x-auth token or auth cookie is invalid or expired.' } }, { status: 401 });
    }
    try {
      const response = await createListing(body.payload as never, {
        actorAccountId: authResult.account.aid,
        workingProfileId: typeof body.workingProfileId === 'string'
          ? body.workingProfileId
          : request.headers.get('workingProfileId') ?? request.headers.get('workingProfile') ?? undefined,
      });
      if (typeof body.stagedSlug === 'string') {
        const staged = parseListingSlugId(body.stagedSlug);
        if (staged) await prisma.listing.deleteMany({ where: {
          id: staged.id,
          slug: staged.slug,
          status: 'AWAITING_CREATION',
          representatives: { some: { representativeId: authResult.account.aid, role: 'listingOwner' } },
        } });
      }
      return NextResponse.json({ success: true, response }, { status: 201 });
    } catch (error) {
      const failure = error as Error & { status?: number; code?: string; details?: unknown };
      return NextResponse.json({ success: false, error: { code: failure.code ?? 'listing_creation_failed', description: failure.message || 'Failed to create listing.', ...(failure.details ? { details: failure.details } : {}) } }, { status: failure.status ?? 400 });
    }
  }
  const result = await handleGuidedListingCreation({
    body,
    query: Object.fromEntries(request.nextUrl.searchParams.entries()),
    headers: { workingProfileId: request.headers.get('workingProfileId'), workingProfile: request.headers.get('workingProfile') },
  });
  return NextResponse.json(result.body, { status: result.status });
}
