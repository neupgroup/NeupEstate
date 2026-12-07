/*
::neup.documentation::bridge-listing-collections
::api GET|POST /bridge/api.v1/listings/collections
::public
GET lists the authenticated account's collections. POST creates a collection
with { title, access }, where access is unlisted, public, or private.
::public end
::end
*/
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireIdentity } from '@/services/listings/action-helpers';
import { createListingCollection, listCreatedListingsForCollections, listListingCollections } from '@/services/listings/collections';

export const dynamic = 'force-dynamic';
const createSchema = z.object({ title: z.string().trim().min(1).max(120), access: z.enum(['unlisted', 'public', 'private']) });

// Return the signed-in account's collection summaries.
export async function GET(request: NextRequest) {
  try {
    const accountId = await requireIdentity();
    const collections = await listListingCollections(accountId);
    if (request.nextUrl.searchParams.get('include') !== 'createdListings') return NextResponse.json({ success: true, data: collections });
    const listings = await listCreatedListingsForCollections(accountId);
    return NextResponse.json({ success: true, data: { collections, listings } });
  } catch (error) {
    return authError(error);
  }
}

// Create a collection for the signed-in account.
export async function POST(request: NextRequest) {
  try {
    const accountId = await requireIdentity();
    const parsed = createSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ success: false, error: 'Provide a name and access: unlisted, public, or private.' }, { status: 400 });
    const collection = await createListingCollection({ accountId, ...parsed.data });
    return NextResponse.json({ success: true, data: collection }, { status: 201 });
  } catch (error) {
    return authError(error);
  }
}

// Map authentication errors to a stable API response.
function authError(error: unknown) {
  const unauthorized = error instanceof Error && 'code' in error && error.code === 'UNAUTHENTICATED';
  return NextResponse.json({ success: false, error: unauthorized ? 'Authentication required.' : 'Unable to process collections.' }, { status: unauthorized ? 401 : 500 });
}
