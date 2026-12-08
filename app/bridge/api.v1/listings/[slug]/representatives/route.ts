/*
::neup.documentation::bridge-listing-representatives
::api GET /bridge/api.v1/listings/[slug]/representatives

Returns listingOwner, listingParty, and listingSubParty representatives for a
canonical listing slug--id. A valid x-auth token identifies the viewer. Property
owners are included only when the viewer is a listingOwner, listingParty, or
propertyOwner for the listing.

::end
*/
import { NextRequest, NextResponse } from 'next/server';
import { logica } from '@neup/logica';
import { listListingRepresentatives } from '@/services/listings/representatives/list';
import { parseListingSlugId } from '@/services/listings/slug';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ slug: string }> };

// Verify the x-auth token and return its account ID.
async function getActorAccountId(request: NextRequest): Promise<string | false> {
  const token = request.headers.get('x-auth')?.trim();
  if (!token) return false;
  try {
    const verification = await logica.account.auth.verify(token);
    const accountId = verification?.payload?.aid;
    return verification?.valid && typeof accountId === 'string' && accountId.trim()
      ? accountId.trim()
      : false;
  } catch {
    return false;
  }
}

// Return visible listing representatives for the canonical listing identifier.
export async function GET(request: NextRequest, context: Context) {
  const { slug } = await context.params;
  if (!parseListingSlugId(slug)) {
    return NextResponse.json({ success: false, error: { code: 'invalid_listing_slug', description: 'A canonical slug--id listing identifier is required.' } }, { status: 400 });
  }

  const accountId = await getActorAccountId(request);
  if (accountId === false) {
    return NextResponse.json({ success: false, error: { code: 'unauthorized', description: 'A valid x-auth token is required.' } }, { status: 401 });
  }

  try {
    const representatives = await listListingRepresentatives({ slug, accountId });
    if (!representatives) {
      return NextResponse.json({ success: false, error: { code: 'listing_not_found', description: 'Listing not found.' } }, { status: 404 });
    }
    return NextResponse.json({ success: true, representatives });
  } catch {
    return NextResponse.json({ success: false, error: { code: 'internal_error', description: 'Unable to load listing representatives.' } }, { status: 500 });
  }
}
