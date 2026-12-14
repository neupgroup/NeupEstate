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
export type DeleteListingInput = { slug: string };
export type DeleteListingContext = { actorAccountId: string };

// Create or update a pending change request for an approved listing.
export async function requestListingChange(input: ListingChangeRequestInput): Promise<{ requestId: string }> {
  const parsedSlug = parseListingSlugId(input.slug);
  const listing = parsedSlug
    ? await prisma.listing.findFirst({ where: { id: parsedSlug.id, slug: parsedSlug.slug }, select: { id: true, isApproved: true } })
    : null;
  if (!listing) throw new Error('Property not found.');
  if (!listing.isApproved) throw new Error('Only approved properties can be edited by slug. Use requestId for pending create requests.');
  const existing = await prisma.listingChange.findFirst({ where: { propertyId: listing.id, accountId: input.accountId, isApproved: null }, orderBy: { modifiedOn: 'desc' } });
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
    ? await prisma.listingChange.update({ where: { id: existing.id }, data: { data: draftData, status: 'changing', modifiedOn: new Date() } })
    : await prisma.listingChange.create({ data: { propertyId: listing.id, accountId: input.accountId, status: 'changing', isApproved: null, data: draftData } });
  return { requestId: draft.id };
}

// Record an approved or accepted listing snapshot in the change log.
export async function createListingLog(input: {
  propertyId: string;
  requestedBy: string;
  approvedBy?: string | null;
  data: Record<string, any>[];
  approvedOn?: Date | null;
}): Promise<void> {
  await prisma.listingChange.create({
    data: {
      propertyId: input.propertyId,
      accountId: input.requestedBy,
      approvedBy: input.approvedBy ?? null,
      isApproved: input.approvedBy ? true : null,
      status: input.approvedBy ? 'approved' : 'accepted',
      data: input.data as any,
      approvedOn: input.approvedOn ?? null,
    },
  });
}

// Approve or reject a pending creation, update, or deletion request.
export async function reviewListingChangeAction(input: ReviewListingChangeInput): Promise<{ success: boolean; error?: string; propertyId?: string | null }> {
  try {
    await requirePermission(PERMISSIONS.estate.listing.approvalUpdate);
    const accountId = await requireIdentity();
    let request = await prisma.listingChange.findFirst({
      where: { id: input.changeId, ...(input.propertyId ? { propertyId: input.propertyId } : {}), isApproved: null, status: { not: 'default_creation' } },
    });
    if (!request) {
      request = await prisma.listingChange.findFirst({
        where: {
          propertyId: input.propertyId ?? input.changeId,
          status: { in: ['creation_pending', 'creating', 'creation_draft'] },
          isApproved: null,
        },
        orderBy: { modifiedOn: 'desc' },
      });
    }
    if (!request) return { success: false, error: 'Pending request not found.' };
    if (!request.accountId) return { success: false, error: 'Pending request has no requesting account.' };

    const requestedBy = request.accountId;
    const isCreation = ['creation_pending', 'creating', 'creation_draft'].includes(request.status);
    const requestData = normalizeListingChangeData(request.data as Record<string, any>);
    const internalFields = new Set([
      'postingAgencyId', 'createdById', 'createdForId', 'workingProfileId', 'workingProfileType',
      'transferToId', 'created_by', 'transfer_to', 'stage', '_guidedStep', '_guidedFormData',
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
          { field: 'created_by', value: request.createdById ?? requestData.createdById ?? request.accountId },
          ...(typeof requestData.transfer_to === 'string' && requestData.transfer_to.trim()
            ? [{ field: 'transfer_to', value: requestData.transfer_to.trim() }]
            : []),
        ];
        const listingId = request.propertyId ?? await createListingRecord(requestData as any);
        if (request.propertyId) {
          await prisma.listing.update({ where: { id: listingId }, data: { status: 'AWAITING_CREATION' } });
          await updateListingWithExtractedData(listingId, requestData as any);
          await approveRepresentativeUpdate(listingId, requestData);
          await approveListing(listingId);
        }
        await createListingLog({ propertyId: listingId, requestedBy, approvedBy: accountId, approvedOn: new Date(), data: creationLogData });
        await prisma.listingChange.update({ where: { id: request.id }, data: { propertyId: listingId, isApproved: true, modifiedOn: new Date() } });
        revalidatePath('/manage/listings');
        revalidatePath(`/manage/listings/${listingId}`);
        return { success: true, propertyId: listingId };
      }

      if (!request.propertyId) return { success: false, error: 'Pending request is missing its property reference.' };
      if (request.status === 'deleting') {
        await createListingLog({
          propertyId: request.propertyId, requestedBy, approvedBy: accountId, approvedOn: new Date(),
          data: acceptedData.length ? acceptedData : [{ field: 'status', value: 'deleting' }],
        });
        await prisma.listingChange.update({ where: { id: request.id }, data: { isApproved: true, modifiedOn: new Date() } });
        const listing = await getListingById(request.propertyId, { includeInactive: true });
        if (!listing) return { success: false, error: 'Property not found.' };
        await deleteListing({ slug: `${listing.slug}--${listing.id}` }, { actorAccountId: accountId });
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
      await prisma.listingChange.update({ where: { id: request.id }, data: { isApproved: true, modifiedOn: new Date() } });
      return { success: true, propertyId: request.propertyId };
    }

    await prisma.listingChange.update({ where: { id: request.id }, data: { isApproved: false, modifiedOn: new Date() } });
    if (isCreation && request.propertyId) {
      await prisma.listing.update({ where: { id: request.propertyId }, data: { status: 'PENDING' } });
    }
    if (request.status === 'deleting' && request.propertyId) {
      await prisma.listing.update({ where: { id: request.propertyId }, data: { status: 'ACTIVE' } });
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
  await prisma.listing.update({ where: { id: propertyId }, data: { status: 'ACTIVE', isApproved: true } });
}

// Mark an existing listing as rejected and pending.
export async function rejectListing(propertyId: string): Promise<void> {
  await prisma.listing.update({ where: { id: propertyId }, data: { status: 'PENDING', isApproved: false } });
}

// Record a listing deletion in its change log while retaining the listing history.
export async function deleteListing(input: DeleteListingInput, context: DeleteListingContext): Promise<void> {
  if (!context.actorAccountId.trim()) throw new Error('Authenticated account is required.');
  await requirePermission(PERMISSIONS.estate.listing.drop);
  const parsedSlug = parseListingSlugId(input.slug);
  const listing = parsedSlug
    ? await prisma.listing.findFirst({ where: { id: parsedSlug.id, slug: parsedSlug.slug }, select: { id: true } })
    : null;
  if (!listing) throw new Error('Property not found.');
  const deletedOn = new Date();
  const pendingDeletion = await prisma.listingChange.findFirst({
    where: { propertyId: listing.id, status: 'deleting', isDeleted: false },
    orderBy: { modifiedOn: 'desc' },
  });

  if (pendingDeletion) {
    await prisma.listingChange.update({
      where: { id: pendingDeletion.id },
      data: { isDeleted: true, deletedOn, isApproved: true, approvedBy: context.actorAccountId, approvedOn: deletedOn, modifiedOn: deletedOn },
    });
    return;
  }

  await prisma.listingChange.create({
    data: {
      propertyId: listing.id,
      accountId: context.actorAccountId,
      status: 'approved',
      isApproved: true,
      approvedBy: context.actorAccountId,
      approvedOn: deletedOn,
      deletedOn,
      isDeleted: true,
      createdOn: deletedOn,
      modifiedOn: deletedOn,
      data: [{ field: 'isDeleted', value: true, deletedOn: deletedOn.toISOString() }],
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
    await requirePermission(PERMISSIONS.estate.listing.drop);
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
    await requirePermission(PERMISSIONS.estate.listing.drop);
    const accountId = await requireIdentity();
    const existing = await prisma.listingChange.findFirst({ where: { propertyId, accountId, status: 'deleting', isApproved: null }, orderBy: { modifiedOn: 'desc' }, select: { id: true, data: true } });
    const data = existing?.data && typeof existing.data === 'object' && !Array.isArray(existing.data) ? normalizeListingChangeData(existing.data as Record<string, any>) : {};
    if (existing) await prisma.listingChange.update({ where: { id: existing.id }, data: { status: 'deleting', data, modifiedOn: new Date() } });
    else await prisma.listingChange.create({ data: { propertyId, accountId, status: 'deleting', isApproved: null, data } });
    revalidatePath('/manage/listings');
    revalidatePath(`/manage/listings/${propertyId}`);
    return { success: true };
  } catch {
    return { success: false, error: 'Failed to request property deletion.' };
  }
}

