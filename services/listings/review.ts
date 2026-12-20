'use server';

import { prisma } from '@neup/core/database/prisma';
import { requireIdentity, normalizeListingChangeData, normalizeOwnerReferenceEntries } from '@/services/listings/action-helpers';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';
import { getListingById } from '@/services/listings/get';
import { createListingRecord, updateListingWithExtractedData } from '@/services/listings/create';
import { parseListingSlugId } from '@/services/listings/slug';
import { revalidatePath } from 'next/cache';
import { approveRepresentativeUpdate } from '@/services/listings/canvas';

export type ReviewListingChangeInput = {
  changeId: string;
  propertyId?: string | null;
  approve: boolean;
  acceptedFields?: string[];
};

export type ListingChangeRequestInput = { slug: string; accountId: string; data: Record<string, unknown> };
export type ListingSectionChangeInput = ListingChangeRequestInput & { section: string };
export type DeleteListingInput = { slug: string };
export type DeleteListingContext = { actorAccountId: string };

// Create or update a pending change request for an approved listing.
export async function requestListingChange(input: ListingChangeRequestInput): Promise<{ requestId: string }> {
  const dataKeys = Object.keys(input.data);
  const requiredPermissions = new Set<string>();
  if (dataKeys.some((key) => key === 'owners' || key === 'owner')) requiredPermissions.add(PERMISSIONS.estate.listings.editOwner);
  if (dataKeys.some((key) => ['representatives', 'listingAgentAccountId', 'listingAgent', 'listingOwner', 'listingParty'].includes(key))) {
    requiredPermissions.add(PERMISSIONS.estate.listings.editRepresentatives);
  }
  if (dataKeys.some((key) => ['agency', 'postingAgencyId', 'workingProfileId', 'createdForId', 'transferToId'].includes(key))) {
    requiredPermissions.add(PERMISSIONS.estate.listings.transfer);
  }
  const parsedSlug = parseListingSlugId(input.slug);
  const listing = parsedSlug
    ? await prisma.listing.findFirst({
      where: { id: parsedSlug.id, slug: parsedSlug.slug },
      select: {
        id: true,
        isApproved: true,
        representatives: {
          where: { representativeId: input.accountId, role: { in: ['listingOwner', 'listingParty'] } },
          select: { id: true },
          take: 1,
        },
      },
    })
    : null;
  if (!listing) throw new Error('Property not found.');
  if (!listing.isApproved) throw new Error('Only approved properties can be edited by slug. Use requestId for pending create requests.');
  const isListingRepresentative = listing.representatives.length > 0;
  const hasGeneralListingChanges = dataKeys.some((key) => !['owners', 'owner', 'representatives', 'listingAgentAccountId', 'listingAgent', 'listingOwner', 'listingParty', 'agency', 'postingAgencyId', 'workingProfileId', 'createdForId', 'transferToId'].includes(key)) || dataKeys.length === 0;
  if (hasGeneralListingChanges && !isListingRepresentative) requiredPermissions.add(PERMISSIONS.estate.listings.edit);
  for (const permission of requiredPermissions) await requirePermission(permission);
  const existing = await prisma.listingChange.findFirst({ where: { propertyId: listing.id, accountId: input.accountId, requestType: 'update', status: 'pending' }, orderBy: { createdOn: 'desc' } });
  const editableData = { ...input.data };
  delete editableData.purpose;
  delete editableData.category;
  delete editableData.type;
  delete editableData.types;
  delete editableData.basics;
  const existingData = { ...((existing?.data ?? {}) as Record<string, unknown>) };
  delete existingData.purpose;
  delete existingData.category;
  delete existingData.type;
  delete existingData.types;
  delete existingData.basics;
  const draftData = { ...existingData, ...editableData } as any;
  const draft = existing
    ? await prisma.listingChange.update({ where: { id: existing.id }, data: { data: draftData, status: 'pending' } })
    : await prisma.listingChange.create({ data: { propertyId: listing.id, accountId: input.accountId, status: 'pending', requestType: 'update', data: draftData } });
  return { requestId: draft.id };
}

// Save a listing section to its pending creation request or the latest matching approved-listing edit request.
export async function requestListingSectionChange(input: ListingSectionChangeInput): Promise<{ requestId: string }> {
  const section = input.section.trim();
  const supportedSections = new Set(['basics', 'photos', 'details', 'construction-details', 'road-access', 'location', 'spacings', 'pricing', 'representative', 'listing-copy']);
  if (!supportedSections.has(section)) throw new Error('Unsupported listing section.');
  if (!section || !input.data || Object.keys(input.data).length === 0) throw new Error('A listing section and section data are required.');
  const parsedSlug = parseListingSlugId(input.slug);
  const listing = parsedSlug
    ? await prisma.listing.findFirst({
      where: { id: parsedSlug.id, slug: parsedSlug.slug },
      select: {
        id: true,
        isApproved: true,
        representatives: {
          where: { representativeId: input.accountId, role: { in: ['listingOwner', 'listingParty'] } },
          select: { id: true },
          take: 1,
        },
      },
    })
    : null;
  if (!listing) throw new Error('Property not found.');
  const isSelfListing = listing.representatives.length > 0;
  const keys = Object.keys(input.data);
  if (!isSelfListing && keys.some((key) => key === 'owners' || key === 'owner')) await requirePermission(PERMISSIONS.estate.listings.editOwner);
  if (!isSelfListing && keys.some((key) => ['representatives', 'listingAgentAccountId', 'listingAgent', 'listingOwner', 'listingParty'].includes(key))) await requirePermission(PERMISSIONS.estate.listings.editRepresentatives);
  if (keys.some((key) => ['agency', 'postingAgencyId', 'workingProfileId', 'createdForId', 'transferToId'].includes(key))) await requirePermission(PERMISSIONS.estate.listings.transfer);
  const privilegedKeys = new Set(['owners', 'owner', 'representatives', 'listingAgentAccountId', 'listingAgent', 'listingOwner', 'listingParty', 'agency', 'postingAgencyId', 'workingProfileId', 'createdForId', 'transferToId']);
  if (!isSelfListing && keys.some((key) => !privilegedKeys.has(key))) await requirePermission(PERMISSIONS.estate.listings.edit);

  if (!listing.isApproved) {
    const storedSection = section === 'representative' ? 'ownership' : section;
    const creationRequests = await prisma.listingChange.findMany({
      where: { propertyId: listing.id, accountId: input.accountId, requestType: 'creation', status: { in: ['creating', 'pending'] } },
      orderBy: { createdOn: 'desc' },
    });
    const existing = creationRequests.find((request) => isSingleSectionChange(request.data, storedSection));
    const sectionData = { [storedSection]: toCreationSectionData(section, input.data) };
    const request = existing
      ? await prisma.listingChange.update({ where: { id: existing.id }, data: { data: sectionData as never } })
      : await prisma.listingChange.create({ data: { propertyId: listing.id, accountId: input.accountId, requestType: 'creation', status: 'creating', data: sectionData as never } });
    return { requestId: request.id };
  }

  const storedSection = section === 'representative' ? 'ownership' : section;
  const pendingRequests = await prisma.listingChange.findMany({
    where: { propertyId: listing.id, accountId: input.accountId, requestType: 'update', status: 'pending' },
    orderBy: { createdOn: 'desc' },
  });
  const existing = pendingRequests.find((request) => isSingleSectionChange(request.data, storedSection));
  const sectionData = { [storedSection]: input.data };
  const request = existing
    ? await prisma.listingChange.update({ where: { id: existing.id }, data: { data: sectionData as never } })
    : await prisma.listingChange.create({ data: { propertyId: listing.id, accountId: input.accountId, requestType: 'update', status: 'pending', data: sectionData as never } });
  return { requestId: request.id };
}

// Translate canvas section patches into the creation snapshot's field names.
function toCreationSectionData(section: string, data: Record<string, unknown>): Record<string, unknown> {
  if (section === 'photos' && Array.isArray(data.images)) {
    return { media: data.images.map((image) => typeof image === 'string' ? { type: 'image/jpeg', meta: {}, resource: image, alt: '' } : image) };
  }
  if (section === 'location' && typeof data.locationId === 'string') return { location: { id: data.locationId } };
  if (section === 'spacings' && data.distancing && typeof data.distancing === 'object') return { spacings: data.distancing };
  return data;
}

// Identify a pending change log that contains only the requested section block.
function isSingleSectionChange(value: unknown, section: string): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entries = Object.entries(value as Record<string, unknown>);
  return entries.length === 1 && entries[0]?.[0] === section;
}

// Unwrap one section block into the field names used by listing approval persistence.
function unwrapListingSectionChange(value: Record<string, unknown>): Record<string, unknown> {
  if (Object.keys(value).length !== 1) return value;
  const [section, payload] = Object.entries(value)[0] ?? [];
  if (!section || !payload || typeof payload !== 'object' || Array.isArray(payload)) return value;
  const data = payload as Record<string, unknown>;
  if (section === 'ownership') {
    return {
      ...(Array.isArray(data.owners) ? { owners: data.owners } : {}),
      ...(Array.isArray(data.representatives) ? { representatives: data.representatives } : {}),
      ...(Array.isArray(data.documents) ? { documents: data.documents } : {}),
    };
  }
  return data;
}

// Merge one section-only creation log into the complete creation payload used on approval.
function unwrapCreationSectionChange(value: Record<string, unknown>): Record<string, unknown> {
  if (Object.keys(value).length !== 1) return value;
  const [section, payload] = Object.entries(value)[0] ?? [];
  if (!section || !payload || typeof payload !== 'object' || Array.isArray(payload)) return value;
  const data = payload as Record<string, unknown>;
  if (section === 'ownership') {
    return {
      ...(Array.isArray(data.owners) ? { owners: data.owners } : {}),
      ...(Array.isArray(data.representatives) ? { representatives: data.representatives } : {}),
      ...(Array.isArray(data.documents) ? { documents: data.documents } : {}),
    };
  }
  return data;
}

// Record an approved or accepted listing snapshot in the change log.
export async function createListingLog(input: {
  propertyId: string;
  requestedBy: string;
  approvedBy?: string | null;
  requestType?: 'creation' | 'update' | 'deletion' | 'snapshot' | 'initialized';
  data: Record<string, any>[];
  approvedOn?: Date | null;
}): Promise<void> {
  await prisma.listingChange.create({
    data: {
      propertyId: input.propertyId,
      accountId: input.requestedBy,
      approvedBy: input.approvedBy ?? null,
      status: input.approvedBy ? (input.requestType === 'creation' ? 'created' : 'approved') : 'approved',
      requestType: input.requestType ?? 'snapshot',
      data: input.data as any,
      approvedOn: input.approvedOn ?? null,
    },
  });
}

// Approve or reject a pending creation, update, or soft deletion request.
export async function reviewListingChangeAction(input: ReviewListingChangeInput): Promise<{ success: boolean; error?: string; propertyId?: string | null }> {
  try {
    await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
    const accountId = await requireIdentity();
    let request = await prisma.listingChange.findFirst({
      where: { id: input.changeId, ...(input.propertyId ? { propertyId: input.propertyId } : {}), status: { in: ['creating', 'pending'] } },
    });
    if (!request) {
      request = await prisma.listingChange.findFirst({
        where: {
          propertyId: input.propertyId ?? input.changeId,
          status: { in: ['creating', 'pending'] },
        },
        orderBy: { createdOn: 'desc' },
      });
    }
    if (!request) return { success: false, error: 'Pending request not found.' };
    if (!request.accountId) return { success: false, error: 'Pending request has no requesting account.' };

    const requestedBy = request.accountId;
    const isCreation = request.requestType === 'creation';
    const creationRequests = isCreation && request.propertyId
      ? await prisma.listingChange.findMany({
        where: { propertyId: request.propertyId, requestType: 'creation', status: { in: ['creating', 'pending'] } },
        orderBy: { createdOn: 'asc' },
      })
      : [request];
    const combinedData = creationRequests.reduce<Record<string, unknown>>((combined, change) => {
      const changeData = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
        ? change.data as Record<string, unknown>
        : {};
      return { ...combined, ...unwrapCreationSectionChange(changeData) };
    }, {});
    const requestData = normalizeListingChangeData(combinedData);
    const internalFields = new Set([
      'postingAgencyId', 'createdById', 'createdForId', 'workingProfileId', 'workingProfileType',
      'transferToId', 'created_by', 'transfer_to', 'previousStatus', 'stage', '_guidedStep', '_guidedFormData',
    ]);
    const acceptedFields = input.acceptedFields?.length ? input.acceptedFields : Object.keys(requestData);
    const acceptedData = acceptedFields
      .filter((field) => !internalFields.has(field))
      .map((field) => ({ field, value: requestData[field] }))
      .filter((entry) => entry.value !== undefined);

    if (input.approve) {
      if (isCreation) {
        const creationLogData = [
          ...acceptedData,
          { field: 'created_by', value: requestData.createdById ?? request.accountId },
          ...(typeof requestData.transfer_to === 'string' && requestData.transfer_to.trim()
            ? [{ field: 'transfer_to', value: requestData.transfer_to.trim() }]
            : []),
        ];
        const listingId = request.propertyId ?? await createListingRecord(requestData as any);
        if (request.propertyId) {
          await prisma.listing.update({ where: { id: listingId }, data: { status: 'drafting' } });
          await updateListingWithExtractedData(listingId, requestData as any);
          await approveRepresentativeUpdate(listingId, requestData);
          await approveListing(listingId);
        }
        await createListingLog({ propertyId: listingId, requestedBy, approvedBy: accountId, requestType: 'creation', approvedOn: new Date(), data: creationLogData });
        await prisma.listingChange.updateMany({
          where: { id: { in: creationRequests.map((change) => change.id) } },
          data: { propertyId: listingId, status: 'created', approvedBy: accountId, approvedOn: new Date() },
        });
        revalidatePath('/manage/listings');
        revalidatePath(`/manage/listings/${listingId}`);
        return { success: true, propertyId: listingId };
      }

      if (!request.propertyId) return { success: false, error: 'Pending request is missing its property reference.' };
      if (request.requestType === 'deletion') {
        await createListingLog({
          propertyId: request.propertyId, requestedBy, approvedBy: accountId, requestType: 'deletion', approvedOn: new Date(),
          data: acceptedData.length ? acceptedData : [{ field: 'status', value: 'pending' }],
        });
        await prisma.listingChange.update({ where: { id: request.id }, data: { status: 'approved', approvedBy: accountId, approvedOn: new Date() } });
        await prisma.listing.update({ where: { id: request.propertyId }, data: { status: 'deleted' } });
        revalidatePath('/manage/listings');
        return { success: true, propertyId: null };
      }

      const data = acceptedFields.reduce<Record<string, any>>((picked, field) => {
        if (requestData[field] !== undefined) picked[field] = requestData[field];
        return picked;
      }, {});
      const listingData = { ...data };
      const hasRepresentativeChange = Object.prototype.hasOwnProperty.call(listingData, 'representatives');
      delete listingData.representatives;
      if (Object.keys(listingData).length) {
        await updateListingWithExtractedData(request.propertyId, listingData as any);
      }
      if (hasRepresentativeChange) {
        await approveRepresentativeUpdate(request.propertyId, { representatives: data.representatives });
      }
      await approveListing(request.propertyId);
      await createListingLog({ propertyId: request.propertyId, requestedBy, approvedBy: accountId, approvedOn: new Date(), data: acceptedData });
      await prisma.listingChange.update({ where: { id: request.id }, data: { status: 'approved', approvedBy: accountId, approvedOn: new Date() } });
      return { success: true, propertyId: request.propertyId };
    }

    await prisma.listingChange.update({ where: { id: request.id }, data: { status: 'rejected', approvedBy: accountId, approvedOn: new Date() } });
    if (isCreation && request.propertyId) {
      await prisma.listing.update({ where: { id: request.propertyId }, data: { status: 'pending' } });
    }
    if (request.requestType === 'deletion' && request.propertyId) {
      const previousStatus = (requestData as Record<string, unknown>).previousStatus;
      if (typeof previousStatus === 'string') {
        await prisma.listing.update({ where: { id: request.propertyId }, data: { status: previousStatus as any } });
      }
      revalidatePath('/manage/listings');
      revalidatePath(`/manage/listings/${request.propertyId}`);
    }
    if (input.acceptedFields?.length && request.propertyId) {
      await createListingLog({
        propertyId: request.propertyId, requestedBy, approvedBy: accountId, approvedOn: new Date(),
        data: input.acceptedFields.map((field) => ({ field, value: requestData[field] })).filter((entry) => entry.value !== undefined),
      });
    }
    return { success: true, propertyId: request.propertyId };
  } catch (error: any) {
    return { success: false, error: error.message || 'Failed to review listing change.' };
  }
}

// Record a change request from a slug and account with a non-empty patch.
export async function logListingChange(input: ListingChangeRequestInput): Promise<{ requestId: string }> {
  if (!input.accountId.trim()) throw new Error('An account is required to request listing changes.');
  if (!input.data || Object.keys(input.data).length === 0) throw new Error('At least one listing change is required.');
  return requestListingChange(input);
}

// Mark an existing listing approved and active.
export async function approveListing(propertyId: string): Promise<void> {
  await prisma.listing.update({ where: { id: propertyId }, data: { status: 'active', isApproved: true } });
}

// Mark an existing listing as rejected and pending.
export async function rejectListing(propertyId: string): Promise<void> {
  await prisma.listing.update({ where: { id: propertyId }, data: { status: 'pending', isApproved: false } });
}

// Create a deletion request; approval applies the deleted status separately.
export async function deleteListing(input: DeleteListingInput, context: DeleteListingContext): Promise<void> {
  if (!context.actorAccountId.trim()) throw new Error('Authenticated account is required.');
  await requirePermission(PERMISSIONS.estate.listings.drop);
  const parsedSlug = parseListingSlugId(input.slug);
  const listing = parsedSlug
    ? await prisma.listing.findFirst({ where: { id: parsedSlug.id, slug: parsedSlug.slug }, select: { id: true, status: true } })
    : null;
  if (!listing) throw new Error('Property not found.');
  if (listing.status === 'deleted') throw new Error('Property is already deleted.');
  const pendingDeletion = await prisma.listingChange.findFirst({
    where: { propertyId: listing.id, requestType: 'deletion', status: 'pending', accountId: context.actorAccountId },
    orderBy: { createdOn: 'desc' },
  });

  if (pendingDeletion) return;

  await prisma.listingChange.create({
    data: {
      propertyId: listing.id,
      accountId: context.actorAccountId,
      status: 'pending',
      requestType: 'deletion',
      data: { status: 'deleted', previousStatus: listing.status },
    },
  });
}

// Approve a listing, record its complete snapshot, and refresh management views.
export async function approveListingAction(propertyId: string) {
  try {
    const actorId = await requireIdentity();
    await approveListing(propertyId);
    const property = await getListingById(propertyId, { includeInactive: true });
    if (property) {
      await createListingLog({
        propertyId,
        requestedBy: actorId,
        approvedBy: actorId,
        approvedOn: new Date(),
        data: Object.entries(property as Record<string, any>).map(([field, value]) => ({
          field,
          value: field === 'owner' ? normalizeOwnerReferenceEntries(value) : value,
        })),
      });
    }
    revalidatePath('/manage/listings');
    revalidatePath(`/manage/listings/${propertyId}/edit`);
    return { success: true };
  } catch {
    return { success: false, error: 'Failed to approve property.' };
  }
}

// Delete a listing after checking the caller's listing-drop permission.
export async function deleteListingAction(propertyId: string) {
  try {
    await requirePermission(PERMISSIONS.estate.listings.drop);
    const actorAccountId = await requireIdentity();
    const property = await getListingById(propertyId, { includeInactive: true });
    if (!property) throw new Error('Property not found.');
    await deleteListing({ slug: `${property.slug}--${property.id}` }, { actorAccountId });
    revalidatePath('/manage/listings');
    return { success: true };
  } catch {
    return { success: false, error: 'Failed to delete property.' };
  }
}

// Create or refresh a pending listing deletion request.
export async function requestListingDeletionAction(propertyId: string) {
  try {
    await requirePermission(PERMISSIONS.estate.listings.drop);
    const accountId = await requireIdentity();
    const existing = await prisma.listingChange.findFirst({ where: { propertyId, accountId, requestType: 'deletion', status: 'pending' }, orderBy: { createdOn: 'desc' }, select: { id: true, data: true } });
    const data = existing?.data && typeof existing.data === 'object' && !Array.isArray(existing.data) ? normalizeListingChangeData(existing.data as Record<string, any>) : {};
    if (existing) await prisma.listingChange.update({ where: { id: existing.id }, data: { data } });
    else await prisma.listingChange.create({ data: { propertyId, accountId, status: 'pending', requestType: 'deletion', data } });
    revalidatePath('/manage/listings');
    revalidatePath(`/manage/listings/${propertyId}`);
    return { success: true };
  } catch {
    return { success: false, error: 'Failed to request property deletion.' };
  }
}

