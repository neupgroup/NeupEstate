import { prisma } from '@neup/core/database/prisma';
import { ListingPurposeSchema } from '@/types/listing';
import { mapPurposeToEnum } from '@/inapp/database/adapters';
import { listingSlugWhere } from '@/services/listings/slug';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';

// Update only the purpose field on a listing row identified by its canonical slug.
export async function updateListingEntry(input: { slug: string; purpose: unknown }) {
  await requirePermission(PERMISSIONS.estate.listings.edit);
  const identity = listingSlugWhere(input.slug);
  if (!identity) {
    throw Object.assign(new Error('A canonical slug--id listing identifier is required.'), {
      code: 'invalid_slug',
      status: 400,
    });
  }

  const purpose = ListingPurposeSchema.parse(input.purpose);
  const listing = await prisma.listing.updateMany({
    where: identity,
    data: {
      purpose: mapPurposeToEnum(purpose),
    },
  });

  if (!listing.count) {
    throw Object.assign(new Error('Listing was not found.'), {
      code: 'listing_not_found',
      status: 404,
    });
  }

  return {
    slug: input.slug,
    purpose,
  };
}
