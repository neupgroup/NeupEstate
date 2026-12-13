import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedAccount } from '@/services/auth/account';
import { saveStagedListingSection } from '@/services/listings/create';
import { parseListingSlugId } from '@/services/listings/slug';
import { prisma } from '@neup/core/database/prisma';

export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ slug: string; step: string }> };

// Save one section of an authenticated listing draft.
export async function PATCH(request: NextRequest, context: Context) {
  const authResult = await getAuthenticatedAccount();
  if (!authResult.success || !authResult.account.aid.trim()) {
    return NextResponse.json({ success: false, error: { code: 'unauthenticated', description: 'A valid signed-in account is required.' } }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  const data = body && typeof body === 'object' && !Array.isArray(body)
    ? ((body as Record<string, unknown>).data ?? body)
    : null;
  try {
    const { slug, step } = await context.params;
    const result = await saveStagedListingSection({ slug, section: step, accountId: authResult.account.aid, data });
    return NextResponse.json({ success: true, result });
  } catch (error) {
    const failure = error as Error & { code?: string; status?: number };
    return NextResponse.json({ success: false, error: { code: failure.code ?? 'listing_section_save_failed', description: failure.message || 'Unable to save this listing section.' } }, { status: failure.status ?? 400 });
  }
}

// Support POST as an equivalent transport for a section-specific request.
export const POST = PATCH;

// Remove an owned incomplete listing after it has been submitted through the review workflow.
export async function DELETE(_request: NextRequest, context: Context) {
  const authResult = await getAuthenticatedAccount();
  if (!authResult.success || !authResult.account.aid.trim()) return NextResponse.json({ success: false, error: { code: 'unauthenticated', description: 'A valid signed-in account is required.' } }, { status: 401 });
  const { slug } = await context.params;
  const parsed = parseListingSlugId(slug);
  if (!parsed) return NextResponse.json({ success: false, error: { code: 'invalid_slug', description: 'A canonical slug--id listing identifier is required.' } }, { status: 400 });
  const removed = await prisma.$transaction(async (transaction) => {
    const listing = await transaction.listing.findFirst({ where: { id: parsed.id, slug: parsed.slug, status: 'AWAITING_CREATION', representatives: { some: { representativeId: authResult.account.aid, role: 'listingOwner' } } }, select: { id: true } });
    if (!listing) return false;
    await transaction.listingChange.deleteMany({ where: { propertyId: listing.id, accountId: authResult.account.aid, status: 'creation_draft' } });
    const result = await transaction.listing.deleteMany({ where: { id: listing.id, status: 'AWAITING_CREATION' } });
    return result.count === 1;
  });
  return NextResponse.json({ success: true, result: { removed } });
}
