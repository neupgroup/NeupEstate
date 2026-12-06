import { prisma } from '@neup/core/database/prisma';

// Create the required listings row that owns a creation draft before it is review-ready.
export async function createListingShell() {
  return prisma.listing.create({
    data: {
      status: 'AWAITING_CREATION',
    },
    select: { id: true },
  });
}
