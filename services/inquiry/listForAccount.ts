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
    where: { propertyId: { in: listingIds }, type: 'property' },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return inquiries.map((inquiry) => {
    const details = inquiry.details && typeof inquiry.details === 'object' && !Array.isArray(inquiry.details)
      ? inquiry.details as Record<string, unknown>
      : {};
    return {
      id: inquiry.id,
      propertyId: inquiry.propertyId ?? String(details.propertyId ?? ''),
      propertyTitle: String(details.propertyTitle ?? ''),
      name: String(details.name ?? 'Unknown'),
      email: String(details.email ?? ''),
      phone: typeof details.phone === 'string' ? details.phone : undefined,
      question: String(details.question ?? ''),
      status: inquiry.status,
      createdAt: inquiry.createdAt.toISOString(),
    };
  });
}
