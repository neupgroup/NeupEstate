import { NextResponse } from 'next/server';
import { listListingChangeLog } from '@/services/listings/changelog/list';

export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ slug: string }> };

// Return a listing's change log to an authorized representative.
export async function GET(_request: Request, context: Context) {
  try {
    const { slug } = await context.params;
    const entries = await listListingChangeLog(slug);
    if (!entries) {
      return NextResponse.json({ success: false, error: { code: 'listing_change_log_unavailable', description: 'Listing not found or you do not have permission to view its change log.' } }, { status: 404 });
    }
    return NextResponse.json({ success: true, result: { entries } });
  } catch (error) {
    const description = error instanceof Error ? error.message : 'Unable to load the listing change log.';
    const status = /auth|identity|sign in|permission/i.test(description) ? 401 : /UUID|slug--id/i.test(description) ? 400 : 500;
    return NextResponse.json({ success: false, error: { code: status === 401 ? 'authentication_required' : status === 400 ? 'invalid_listing_identifier' : 'change_log_load_failed', description } }, { status });
  }
}
