/*
::neup.documentation::bridge-listings-collection
::api GET|POST /bridge/api.v1/listings

GET returns a paginated listing collection.

POST with `mode=createListing` accepts the complete section-based listing
payload (`basics`, `media`, `specifics`, `construction`, `earnings`, `spacings`,
`roadAccess`, `features`, `location`, `pricing`, `owner`, `representative`,
`publishing`, and `listingCopy`) and submits it directly for review. At least one
media item is required; its resource must be an uploaded approved-host URL.
`basics.type` is one of `House`, `Land`, `Apartment`, or `Space`; subtype values
such as `Bungalow`, `Duplex`, `Penthouse`, or `Shop Space` belong in
`specifics.subType` and are persisted in the listing's `subType` JSONB field.
Construction dates use `startedOn` and `endedOn` with matching precision fields
(`YYYY`, `YYYYMM`, or `YYYYMMDD`). Earnings are stored inline on the listing.
Spacing keys are flat, such as `bedroom`, `bedroom.attachedBathroom`, and `kitchen`;
undefined values are omitted and numeric zero means none.

POST with `purpose`, `type`, and `nature` creates an authenticated staged
listing and returns its canonical `slug--id` identifier. Save its sections with
PATCH `/bridge/api.v1/listings/[slug]/[section]`, using `basics`, `media`,
`specifics`, `construction`, `earnings`, `spacings`, `roadAccess`, `location`,
`pricing`, `owner`, `representative`, `publishing`, `documents`, or `listing-copy`.
Each PATCH accepts `{ "data": { ... } }`.

::public
GET listing responses include `success`, `listings`, `totalCount`, `limit`,
`offset`, and `appliedFilters`.
::public end
::end
*/
import { NextRequest, NextResponse } from 'next/server';
import { getListingCollection } from '@/services/listings/collection';
import { createListing } from '@/services/listings/create';
import { getAuthenticatedAccount } from '@/services/auth/account';
import { createListing as createCanvasListing } from '@/services/listings/canvas';
import { resolveListingCreateContext } from '@/services/listings/create/context';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';

export const dynamic = 'force-dynamic';

// Pass listing collection query values to the listing domain operation.
export async function GET(request: NextRequest) {
  const result = await getListingCollection({
    query: Object.fromEntries(request.nextUrl.searchParams.entries()),
    headers: { workingProfileId: request.headers.get('workingProfileId'), workingProfile: request.headers.get('workingProfile') },
  });
  return NextResponse.json(result.body, { status: result.status });
}

// Create a listing entry or submit a complete section-based listing payload.
export async function POST(request: NextRequest) {
  const parsedBody = await request.json().catch(() => ({}));
  const body = parsedBody && typeof parsedBody === 'object' && !Array.isArray(parsedBody)
    ? parsedBody as Record<string, unknown>
    : {};
  if ('purpose' in body || 'nature' in body || 'type' in body || 'category' in body) {
    const authResult = await getAuthenticatedAccount();
    if (!authResult.success || !authResult.account.aid.trim()) return NextResponse.json({ success: false, error: { code: 'unauthenticated', description: 'A valid signed-in account is required.' } }, { status: 401 });
    try {
      await requirePermission(PERMISSIONS.estate.listings.create);
      const postingContext = await resolveListingCreateContext({
        actorAccountId: authResult.account.aid,
        requestedWorkingProfileId: typeof body.ownerId === 'string'
          ? body.ownerId
          : typeof body.workingProfileId === 'string'
            ? body.workingProfileId
            : request.headers.get('workingProfileId') ?? request.headers.get('workingProfile'),
      });
      const id = await createCanvasListing(
        body.purpose,
        body.category ?? body.type,
        body.nature,
        postingContext.createdById,
        postingContext.effectiveProfileId,
      );
      return NextResponse.json({ success: true, result: { slug: `${id}--${id}` } }, { status: 201 });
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
      await requirePermission(PERMISSIONS.estate.listings.create);
      const response = await createListing(body.payload as never, {
        actorAccountId: authResult.account.aid,
        stagedListingSlug: typeof body.stagedSlug === 'string' ? body.stagedSlug : undefined,
        workingProfileId: typeof body.workingProfileId === 'string'
          ? body.workingProfileId
          : request.headers.get('workingProfileId') ?? request.headers.get('workingProfile') ?? undefined,
      });
      return NextResponse.json({ success: true, response }, { status: 201 });
    } catch (error) {
      const failure = error as Error & { status?: number; code?: string; details?: unknown };
      return NextResponse.json({ success: false, error: { code: failure.code ?? 'listing_creation_failed', description: failure.message || 'Failed to create listing.', ...(failure.details ? { details: failure.details } : {}) } }, { status: failure.status ?? 400 });
    }
  }
  return NextResponse.json({
    success: false,
    error: { code: 'invalid_request', description: 'Provide purpose, type, and nature, or send mode=createListing with a complete payload.' },
  }, { status: 400 });
}
