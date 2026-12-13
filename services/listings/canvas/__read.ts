import { prisma } from '@neup/core/database/prisma';
import { listingSlugWhere } from '@/services/listings/slug';

// Read listing fields from the listings table without loading related tables.
export async function getListingEntry(input: { slug: string }) {
  const identity = listingSlugWhere(input.slug);
  if (!identity) {
    throw Object.assign(new Error('A canonical slug--id listing identifier is required.'), {
      code: 'invalid_slug',
      status: 400,
    });
  }

  const listing = await prisma.listing.findFirst({
    where: identity,
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      type: true,
      purpose: true,
      status: true,
      priceBasis: true,
      priceCurrency: true,
      priceListed: true,
      priceNegotiable: true,
      soldOn: true,
      geoLocation: true,
      location: true,
      details: true,
      subType: true,
      distancing: true,
      earnings: true,
      metaTags: true,
      createdAt: true,
      updatedAt: true,
      isFeatured: true,
      isApproved: true,
      customId: true,
    },
  });

  if (!listing) {
    throw Object.assign(new Error('Listing was not found.'), {
      code: 'listing_not_found',
      status: 404,
    });
  }

  return listing;
}
