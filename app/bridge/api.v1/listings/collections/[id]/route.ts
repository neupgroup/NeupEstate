/*
::neup.documentation::bridge-listing-collection
::api GET|POST|DELETE /bridge/api.v1/listings/collections/[id]
::public
GET reads an owned collection. POST adds { slug }, and DELETE removes a listing
by canonical slug--id. Both listing operations require collection ownership.
::public end
::end
*/
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireIdentity } from '@/services/listings/action-helpers';
import { addListingToCollection, canAccessListingCollection, getListingCollectionById, removeListingFromCollection } from '@/services/listings/collections';

export const dynamic = 'force-dynamic';
const listingSchema = z.object({ slug: z.string().min(1) });
type RouteContext = { params: Promise<{ id: string }> };

// Return a collection only when it belongs to the signed-in account.
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    let accountId: string | null = null;
    try { accountId = await requireIdentity(); } catch { accountId = null; }
    const { id } = await context.params;
    if (!await canAccessListingCollection({ collectionId: id, accountId })) return NextResponse.json({ success: false, error: 'Collection not found.' }, { status: 404 });
    const collection = await getListingCollectionById({ id, accountId: accountId ?? '' });
    return collection ? NextResponse.json({ success: true, data: collection }) : NextResponse.json({ success: false, error: 'Collection not found.' }, { status: 404 });
  } catch (error) { return authError(error); }
}

// Add a canonical active listing to an owned collection.
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const accountId = await requireIdentity();
    const { id } = await context.params;
    const parsed = listingSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ success: false, error: 'Provide the listing slug.' }, { status: 400 });
    const result = await addListingToCollection({ collectionId: id, accountId, slug: parsed.data.slug });
    return 'error' in result ? NextResponse.json({ success: false, error: result.error }, { status: result.status }) : NextResponse.json(result);
  } catch (error) { return authError(error); }
}

// Remove a canonical listing slug from an owned collection.
export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const accountId = await requireIdentity();
    const { id } = await context.params;
    const parsed = listingSchema.safeParse({ slug: request.nextUrl.searchParams.get('slug') });
    if (!parsed.success) return NextResponse.json({ success: false, error: 'Provide the listing slug in the query.' }, { status: 400 });
    const result = await removeListingFromCollection({ collectionId: id, accountId, slug: parsed.data.slug });
    return 'error' in result ? NextResponse.json({ success: false, error: result.error }, { status: result.status }) : NextResponse.json(result);
  } catch (error) { return authError(error); }
}

// Map authentication errors to a stable API response.
function authError(error: unknown) {
  const unauthorized = error instanceof Error && 'code' in error && error.code === 'UNAUTHENTICATED';
  return NextResponse.json({ success: false, error: unauthorized ? 'Authentication required.' : 'Unable to process collection.' }, { status: unauthorized ? 401 : 500 });
}
