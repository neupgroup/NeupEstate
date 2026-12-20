import { NextRequest } from 'next/server';
import { getAuthenticatedAccount } from '@/services/auth/account';
import { getRecommendedListings } from '@/services/listings/recommendations';

// Return up to ten active listings matched to the signed-in account's saved requirements.
export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthenticatedAccount();
    const accountId = auth.success && !auth.account.guest ? auth.account.aid : undefined;
    const requestedLimit = Number(request.nextUrl.searchParams.get('limit'));
    const limit = Number.isFinite(requestedLimit) && requestedLimit > 0 ? requestedLimit : 10;
    const listings = await getRecommendedListings(accountId, limit);
    return Response.json({ success: true, result: { listings } });
  } catch (error) {
    return Response.json({
      success: false,
      error: {
        code: 'listing_recommendations_failed',
        description: error instanceof Error ? error.message : 'Unable to load recommended listings.',
      },
    }, { status: 500 });
  }
}
