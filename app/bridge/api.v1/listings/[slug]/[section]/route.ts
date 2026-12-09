import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedAccount } from '@/services/auth/account';
import { saveStagedListingSection } from '@/services/listings/create';
import { parseListingSlugId } from '@/services/listings/slug';
import { prisma } from '@neup/core/database/prisma';

export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ slug: string; section: string }> };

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
    const { slug, section } = await context.params;
    const result = await saveStagedListingSection({ slug, section, accountId: authResult.account.aid, data });
    return NextResponse.json({ success: true, result });
  } catch (error) {
    const failure = error as Error & { code?: string; status?: number };
    return NextResponse.json({ success: false, error: { code: failure.code ?? 'listing_section_save_failed', description: failure.message || 'Unable to save this listing section.' } }, { status: failure.status ?? 400 });
  }
}

// Remove an owned incomplete listing after it has been submitted through the review workflow.
export async function DELETE(_request: NextRequest, context: Context) {
  const authResult = await getAuthenticatedAccount();
  if (!authResult.success || !authResult.account.aid.trim()) return NextResponse.json({ success: false, error: { code: 'unauthenticated', description: 'A valid signed-in account is required.' } }, { status: 401 });
  const { slug } = await context.params;
  const parsed = parseListingSlugId(slug);
  if (!parsed) return NextResponse.json({ success: false, error: { code: 'invalid_slug', description: 'A canonical slug--id listing identifier is required.' } }, { status: 400 });
  const result = await prisma.listing.deleteMany({ where: { id: parsed.id, slug: parsed.slug, status: 'AWAITING_CREATION', representatives: { some: { representativeId: authResult.account.aid, role: 'listingOwner' } } } });
  return NextResponse.json({ success: true, result: { removed: result.count === 1 } });
}
