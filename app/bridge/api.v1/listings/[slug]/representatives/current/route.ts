import { requireIdentity } from '@/services/listings/action-helpers';
import { getCurrentListingRepresentatives } from '@/services/listings/representatives/current';
import { parseListingSlugId } from '@/services/listings/slug';

export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ slug: string }> };

// Resolve the signed-in account's property-owner representative for a listing.
export async function GET(_request: Request, context: Context) {
  try {
    const accountId = await requireIdentity();
    const slug = (await context.params).slug;
    if (!parseListingSlugId(slug)) {
      return Response.json({ success: false, error: 'A canonical slug--id listing identifier is required.' }, { status: 400 });
    }
    const representatives = await getCurrentListingRepresentatives({ slug, accountId });
    return Response.json({ success: true, representatives });
  } catch (error) {
    const unauthenticated = error && typeof error === 'object' && 'code' in error && error.code === 'UNAUTHENTICATED';
    return Response.json(
      { success: false, error: unauthenticated ? 'Authentication required.' : 'Unable to load listing representative.' },
      { status: unauthenticated ? 401 : 500 },
    );
  }
}
