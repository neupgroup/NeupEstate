import { NextRequest } from 'next/server';
import { getAuthenticatedAccount } from '@/services/auth/account';
import { getListingRecommendations } from '@/services/listings/recommendations';

type Context = { params: Promise<{ slug: string }> };

// Return similar and requirement-based listing recommendations for a public listing.
export async function GET(_request: NextRequest, context: Context) {
  try {
    const { slug } = await context.params;
    const auth = await getAuthenticatedAccount();
    const accountId = auth.success && !auth.account.guest ? auth.account.aid : undefined;
    const result = await getListingRecommendations(slug, accountId);
    return Response.json({ success: true, result });
  } catch (error) {
    const notFound = error instanceof Error && error.message === 'Listing not found.';
    const invalidSlug = error instanceof Error && error.message === 'A canonical listing slug is required.';
    const status = notFound ? 404 : invalidSlug ? 400 : 500;
    return Response.json({
      success: false,
      error: {
        code: notFound ? 'listing_not_found' : invalidSlug ? 'invalid_listing_slug' : 'listing_recommendations_failed',
        description: error instanceof Error ? error.message : 'Unable to load listing recommendations.',
      },
    }, { status });
  }
}
