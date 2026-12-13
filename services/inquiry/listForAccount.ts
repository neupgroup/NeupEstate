import { prisma } from '@neup/core/database/prisma';

// List inquiries received for listings represented by the signed-in account.
export async function listInquiriesForAccount(accountId: string) {
  const listingRepresentatives = await prisma.listingsRepresentatives.findMany({
    where: { representativeId: accountId, role: { in: ['listingOwner', 'listingParty', 'propertyOwner'] } },
    select: { listingId: true },
  });
  const listingIds = [...new Set(listingRepresentatives.map((representative) => representative.listingId))];
  if (listingIds.length === 0) return [];

  const inquiries = await prisma.inquiry.findMany({
    where: { propertyId: { in: listingIds } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return inquiries.map((inquiry) => ({
    id: inquiry.id,
    propertyId: inquiry.propertyId,
    propertyTitle: inquiry.propertyTitle,
    name: inquiry.name,
    email: inquiry.email,
    phone: inquiry.phone,
    question: inquiry.question,
    status: inquiry.status,
    createdAt: inquiry.createdAt.toISOString(),
  }));
}
