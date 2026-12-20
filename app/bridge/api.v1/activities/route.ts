/*
::neup.documentation::bridge-activities
::api GET|POST /bridge/api.v1/activities
GET returns the authenticated account's activity in descending activityOn
order. Optional query parameters are `limit` (1–100, default 50) and `offset`
(non-negative, default 0). The response includes totalCount and excludes IP data.

::public

Accepts property activity events for an authenticated user.
It also creates and updates listing-view activities. Listing-view duration is
sent as cumulative milliseconds and updates are accepted only when they do not
decrease and the activity was last updated within two minutes.

::public end
::end
*/
import { NextRequest, NextResponse } from 'next/server';
import { logListingViews } from '@/services/listings/single/views';
import type { ListingActivityEvent } from '@/types';
import { getAuthCookieServer } from '@/services/auth/cookie';
import { logica } from '@neup/logica';
import { listAccountActivities, type AccountActivityType } from '@/services/activities/list';
import { createListingViewActivity, updateListingViewActivity } from '@/services/activities/listing-view';

export const dynamic = 'force-dynamic';

// Validate and record activity events for the authenticated account.
const postHandler = async (request: NextRequest) => {
  try {
    const body = await request.json() as {
      activity?: unknown;
      activeFor?: unknown;
      details?: { slug?: unknown };
      slug?: string;
      events?: ListingActivityEvent[];
    };
    const token = request.headers.get('x-auth')?.trim() || await getAuthCookieServer();
    if (!token) return NextResponse.json({ success: false, error: { code: 'unauthorized', description: 'Sign in to record activity.' } }, { status: 401 });
    const verification = await logica.account.auth.verify(token);
    const userId = verification?.valid ? verification.payload?.aid : undefined;
    if (typeof userId !== 'string' || !userId.trim()) {
      return NextResponse.json({ success: false, error: { code: 'unauthorized', description: 'The authentication token is invalid or expired.' } }, { status: 401 });
    }

    if (body.activity === 'estate.listings.view') {
      const listingSlug = body.details?.slug;
      if (typeof listingSlug !== 'string' || !listingSlug.trim()) {
        return NextResponse.json({ success: false, error: { code: 'invalid_argument', description: 'details.slug must be a canonical listing slug--id value.' } }, { status: 400 });
      }
      const activityId = await createListingViewActivity(userId.trim(), listingSlug.trim());
      if (!activityId) return NextResponse.json({ success: false, error: { code: 'listing_not_found', description: 'Unable to record this listing view.' } }, { status: 404 });
      return NextResponse.json({ success: true, result: { id: activityId } }, { status: 201 });
    }

    if (typeof body.activity === 'string' && typeof body.activeFor === 'number') {
      const result = await updateListingViewActivity(userId.trim(), body.activity, body.activeFor);
      if (!result.success) return NextResponse.json({ success: false, error: { code: result.code, description: result.description } }, { status: result.code === 'invalid_activity' ? 400 : 409 });
      return NextResponse.json({ success: true, result: { id: body.activity, activeFor: body.activeFor } });
    }

    const { slug, events } = body;
    if (!Array.isArray(events) || events.length === 0) {
      return NextResponse.json({ message: 'Missing required fields.' }, { status: 400 });
    }
    if (slug !== undefined && typeof slug !== 'string') {
      return NextResponse.json({ success: false, error: 'slug must be a non-empty canonical listing slug--id value.' }, { status: 400 });
    }

    const result = await logListingViews(userId.trim(), events, slug);
    if (!result.success) {
      return NextResponse.json({ success: false, error: result.error || 'Unable to record activity.' }, { status: result.error === 'Property not found.' ? 404 : 400 });
    }

    return NextResponse.json({ message: 'Activity received.' }, { status: 202 });
  } catch (error) {
    return NextResponse.json({ message: 'Invalid request body.' }, { status: 400 });
  }
};

export const POST = postHandler;

// Return a bounded page of activity records for the authenticated account.
export async function GET(request: NextRequest) {
  const token = request.headers.get('x-auth')?.trim() || await getAuthCookieServer();
  if (!token) return NextResponse.json({ success: false, error: { code: 'unauthorized', description: 'Sign in to view activity.' } }, { status: 401 });

  try {
    const verification = await logica.account.auth.verify(token);
    const accountId = verification?.payload?.aid;
    if (!verification?.valid || typeof accountId !== 'string' || !accountId.trim()) {
      return NextResponse.json({ success: false, error: { code: 'unauthorized', description: 'The authentication token is invalid or expired.' } }, { status: 401 });
    }

    const limitValue = request.nextUrl.searchParams.get('limit');
    const offsetValue = request.nextUrl.searchParams.get('offset');
    const typeValue = request.nextUrl.searchParams.get('type');
    const limit = limitValue === null ? 50 : Number(limitValue);
    const offset = offsetValue === null ? 0 : Number(offsetValue);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0) {
      return NextResponse.json({ success: false, error: { code: 'invalid_argument', description: 'limit must be from 1 to 100 and offset must be a non-negative integer.' } }, { status: 400 });
    }
    if (typeValue !== null && !['listing', 'inquiry', 'search'].includes(typeValue)) {
      return NextResponse.json({ success: false, error: { code: 'invalid_argument', description: 'type must be listing, inquiry, or search.' } }, { status: 400 });
    }

    const result = await listAccountActivities(accountId.trim(), { limit, offset, type: typeValue as AccountActivityType | null ?? undefined });
    return NextResponse.json({ success: true, result: { ...result, limit, offset } });
  } catch (error) {
    console.error('[activities] Unable to list account activity.', error);
    return NextResponse.json({ success: false, error: { code: 'internal_error', description: 'Unable to load account activity.' } }, { status: 500 });
  }
}
