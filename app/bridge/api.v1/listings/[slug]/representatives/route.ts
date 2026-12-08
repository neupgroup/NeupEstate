/*
::neup.documentation::bridge-listing-representatives
::api GET /bridge/api.v1/listings/[slug]/representatives

Returns listingOwner, listingParty, and listingSubParty representatives for a
canonical listing slug--id. A valid x-auth token identifies the viewer; a missing
or invalid token receives the public representative groups without property owners.
Property owners are included only when the viewer is a listingOwner, listingParty,
or propertyOwner for the listing.

::end
*/
import { NextRequest, NextResponse } from 'next/server';
import { listListingRepresentatives } from '@/services/listings/representatives/list';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ slug: string }> };

// Pass request identity and the listing identifier to the listing service.
export async function GET(request: NextRequest, context: Context) {
  const { slug } = await context.params;
  const authToken = request.headers.get('x-auth');
  try {
    const result = await listListingRepresentatives({ slug, authToken });
    if (!result) {
      return NextResponse.json({ success: false, error: { code: 'listing_not_found', description: 'Listing not found.' } }, { status: 404 });
    }
    if ('error' in result) {
      return NextResponse.json({ success: false, error: { code: 'invalid_listing_slug', description: 'A canonical slug--id listing identifier is required.' } }, { status: 400 });
    }
    return NextResponse.json({ success: true, representatives: result.representatives });
  } catch {
    return NextResponse.json({ success: false, error: { code: 'internal_error', description: 'Unable to load listing representatives.' } }, { status: 500 });
  }
}
