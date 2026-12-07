import { prisma } from '@neup/core/database/prisma';
import { mapTypeFromEnum } from '@/inapp/database/adapters';
import { formatLocationWithParent, normalizeListingChangeStatus, type ListingDraftSummary } from '@/services/listings/shared';



/**
 * getPropertyDrafts handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function getListingDrafts(accountId: string): Promise<ListingDraftSummary[]> {
  try {
    const [creationDrafts, changeDrafts] = await Promise.all([
      prisma.listingChange.findMany({
        where: { accountId, status: 'creation_draft', isApproved: null },
        orderBy: { modifiedOn: 'desc' },
        include: { property: { select: { id: true, title: true, type: true, updatedAt: true, locationRecord: { select: { title: true, parent: { select: { title: true } } } } } } },
      }),
      prisma.listingChange.findMany({
        where: { accountId, isApproved: null, status: { in: ['changing', 'deleting'] } },
        orderBy: { modifiedOn: 'desc' },
        include: { property: { select: { id: true, title: true, type: true, locationRecord: { select: { title: true, parent: { select: { title: true } } } } } } },
      }),
    ]);

    const creationSummaries = creationDrafts.map((draft) => {
      const data = draft.data && typeof draft.data === 'object' && !Array.isArray(draft.data) ? draft.data as Record<string, any> : {};
      const location = data.structuredLocation && typeof data.structuredLocation === 'object' ? [data.structuredLocation.street, data.structuredLocation.municipality, data.structuredLocation.district, data.structuredLocation.province].filter(Boolean).join(', ') : '';
      return { id: draft.propertyId, propertyId: draft.propertyId, title: String(data.title || draft.property?.title || 'Unfinished property draft'), location: String(data.location || location || formatLocationWithParent(draft.property?.locationRecord) || ''), category: String(data.category || (draft.property?.type ? mapTypeFromEnum(draft.property.type) : '') || ''), status: 'creation_draft' as const, modifiedOn: draft.modifiedOn.toISOString() };
    });
    const changeSummaries = changeDrafts.map((draft) => {
      const data = draft.data && typeof draft.data === 'object' && !Array.isArray(draft.data) ? draft.data as Record<string, any> : {};
      const location = data.structuredLocation && typeof data.structuredLocation === 'object' ? [data.structuredLocation.street, data.structuredLocation.municipality, data.structuredLocation.district, data.structuredLocation.province].filter(Boolean).join(', ') : '';
      return { id: draft.id, propertyId: draft.propertyId, title: String(data.title || draft.property?.title || 'Listing change draft'), location: String(data.location || location || formatLocationWithParent(draft.property?.locationRecord) || ''), category: String(data.category || (draft.property?.type ? mapTypeFromEnum(draft.property.type) : '') || ''), status: normalizeListingChangeStatus(draft.status) as ListingDraftSummary['status'], modifiedOn: draft.modifiedOn.toISOString() };
    });
    return [...creationSummaries, ...changeSummaries].sort((first, second) => second.modifiedOn.localeCompare(first.modifiedOn));
  } catch (error) {
    return [];
  }
}
