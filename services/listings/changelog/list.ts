import { prisma } from '@neup/core/database/prisma';
import { requireIdentity } from '@/services/listings/action-helpers';
import { listingSlugWhere, parseListingSlugId } from '@/services/listings/slug';

export type ListingChangeLogEntry = {
  id: string;
  status: string;
  isApproved: boolean | null;
  createdOn: Date;
  modifiedOn: Date;
  approvedOn: Date | null;
  requestedBy: string | null;
  fields: string[];
};

// Read a listing's change history for a user assigned to a listing role.
export async function listListingChangeLog(slug: string): Promise<ListingChangeLogEntry[] | null> {
  const reference = slug.trim();
  const hasSlugId = reference.includes('--');
  const parsed = hasSlugId ? parseListingSlugId(reference) : null;
  const listingId = parsed?.id ?? reference;
  if (!/^[0-9a-f-]{36}$/i.test(listingId) || (hasSlugId && !parsed)) {
    throw new Error('Provide a listing UUID or canonical slug--id identifier.');
  }
  const accountId = await requireIdentity();
  const listing = await prisma.listing.findFirst({
    where: {
      ...(hasSlugId ? listingSlugWhere(reference) ?? {} : { id: listingId }),
      representatives: { some: { representativeId: accountId, role: { in: ['listingOwner', 'listingParty', 'propertyOwner'] } } },
    },
    select: { id: true },
  });
  if (!listing || listing.id !== listingId) return null;

  const changes = await prisma.listingChange.findMany({
    where: { propertyId: listing.id, isDeleted: false },
    orderBy: [{ modifiedOn: 'desc' }, { createdOn: 'desc' }],
    select: {
      id: true, status: true, isApproved: true, createdOn: true, modifiedOn: true, approvedOn: true,
      data: true, account: { select: { displayName: true } },
    },
  });
  return changes.map((change) => ({
    id: change.id,
    status: change.status,
    isApproved: change.isApproved,
    createdOn: change.createdOn,
    modifiedOn: change.modifiedOn,
    approvedOn: change.approvedOn,
    requestedBy: change.account?.displayName ?? null,
    fields: changeFields(change.data),
  }));
}

// Extract changed field names without returning stored field values or private data.
function changeFields(data: unknown): string[] {
  const records = Array.isArray(data) ? data : data && typeof data === 'object' ? [data] : [];
  const fields = records.flatMap((record) => {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return [];
    const value = record as Record<string, unknown>;
    return typeof value.field === 'string' ? [value.field] : Object.keys(value);
  });
  return [...new Set(fields)].filter((field) => !['created_by', 'transfer_to'].includes(field));
}
