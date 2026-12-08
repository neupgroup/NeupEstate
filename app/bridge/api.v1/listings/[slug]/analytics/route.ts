import { NextRequest } from 'next/server';
import { getAuthenticatedAccount } from '@/services/auth/account';
import { getListingAnalytics, ListingAnalyticsError } from '@/services/listings/single/analytics';

type Context = { params: Promise<{ slug: string }> };

// Return analytics for the supplied inclusive date interval.
export async function GET(request: NextRequest, context: Context) {
  const auth = await getAuthenticatedAccount();
  if (!auth.success || !auth.account.aid.trim()) {
    return Response.json({ success: false, error: { code: 'unauthenticated', description: 'Sign in to view listing analytics.' } }, { status: 401 });
  }
  try {
    const { slug } = await context.params;
    const result = await getListingAnalytics(slug, auth.account.aid, {
      from: request.nextUrl.searchParams.get('from') ?? undefined,
      to: request.nextUrl.searchParams.get('to') ?? undefined,
    });
    return Response.json({ success: true, result });
  } catch (error) {
    const failure = error instanceof ListingAnalyticsError
      ? error
      : new ListingAnalyticsError('Unable to load listing analytics.', 500, 'analytics_failed');
    return Response.json({ success: false, error: { code: failure.code, description: failure.message } }, { status: failure.status });
  }
}
