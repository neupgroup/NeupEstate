"use server";

import { createListingRecord, updateListingRecord as updateListingService, updateListingWithExtractedData } from '@/services/listings/create';
import { approveListing, createListingLog } from '@/services/listings/review';
import { deleteListing as deleteListingService } from '@/services/listings/review';
import { getListingById, getListingBySlug } from '@/services/listings/get';
import { listingSlugWhere, parseListingSlugId } from '@/services/listings/slug';
import { getAgencyAgentAccountsByAgency as getAgencyAgentAccountsByAgencyService, getAgencyAgentMaps } from '@/services/agencies/agent-maps/service';
import { getAccountById, getAccounts } from '@/services/accounts/id/lookup';
import { createListingDraftRequest, editUncreatedListingDraftRequest } from '@/services/listings/canvas';
import { rewriteListingDetails } from '@/services/intelligence/rewrite-listing-details-flow';
import type { CreateListingInput, UpdateListingInput, CreateListingFormValues, UpdateListingFormValues, RewriteListingDetailsOutput, LandDetails, PlotDetails, ApartmentUnit } from "@/types";
import { UpdateListingSchema, areaValueToSqm } from "@/types";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { hasPermission, requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';;
import { prisma } from '@neup/core/database/prisma';
import { Prisma } from '@/prisma/client';
import { resolveListingCreateContext } from '@/services/listings/create/context';
import { createListingDraft, getListingCreationDraft, saveListingCreationDraft } from '@/services/listings/canvas';
import {
  requireIdentity,
  formatLocationString,
  firstPositivePrice,
  cleanPricing,
  cleanPricingMetadata,
  deepMergeJson,
  normalizeOwnerEntries,
  normalizeListingChangeData,
  mapListingToCreateFormValues,
} from '@/services/listings/action-helpers';

type ListingChangeDraftStatus = 'creating' | 'pending';

/*
::neup.documentation::property-create-draft-actions

::private

These actions persist values with schema columns on the listings row, store
columnless values in `listings.details`, and keep the resumable form snapshot in
the existing listing creation log.

::private end
::end
*/
/**
 * savePropertyCreateDraftAction handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function saveListingCreateDraftAction(input: {
  changeId?: string | null;
  postingAgencyId?: string | null;
  workingProfileId?: string | null;
  data: Record<string, any>;
}): Promise<{ success: boolean; changeId?: string; propertyId?: string | null; error?: string }> {
  try {
    await requirePermission(PERMISSIONS.estate.listings.create);
    const actorId = await requireIdentity();
    const postingContext = await resolveListingCreateContext({
      actorAccountId: actorId,
      requestedWorkingProfileId: input.workingProfileId,
    });
    const requestedChangeId = input.changeId?.trim() || null;
    const existingDraft = requestedChangeId
      ? await prisma.listing.findFirst({ where: { id: requestedChangeId, status: 'pending' } })
      : null;
    const existingCreationLog = requestedChangeId ? await getListingCreationDraft(requestedChangeId) : null;
    if (requestedChangeId && (!existingDraft || !existingCreationLog)) throw new Error('Property draft not found or unavailable.');

    const normalizedExistingData = existingDraft
      ? normalizeListingChangeData((existingCreationLog?.data ?? {}) as Record<string, any>)
      : {};
    const normalizedInputData = normalizeListingChangeData({
      ...input.data,
      postingAgencyId: postingContext.postingAgencyId,
      listingOwner: postingContext.effectiveProfileId,
      createdById: postingContext.createdById,
      createdForId: postingContext.createdForId,
      workingProfileId: postingContext.workingProfileId,
      transferToId: postingContext.transferToId,
      created_by: postingContext.createdById,
      transfer_to: postingContext.transferToId,
      workingProfileType: postingContext.profileType,
    });
    const mergedData = existingDraft
      ? deepMergeJson(normalizedExistingData, normalizedInputData)
      : normalizedInputData;
    const draft = existingDraft
      ? existingDraft
      : await createListingDraft({ ownerId: actorId, formData: mergedData });
    if (existingDraft) await saveListingCreationDraft(existingDraft.id, mergedData, actorId);

    return { success: true, changeId: draft.id, propertyId: draft.id };
  } catch (e: any) {
    return { success: false, error: e.message || 'Failed to save property draft.' };
  }
}



/**
 * getCurrentListingCreateDraftAction handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function getCurrentListingCreateDraftAction(changeId?: string | null): Promise<{
  success: boolean;
  changeId?: string;
  data?: Record<string, any>;
  status?: string;
  accountId?: string;
  createdOn?: string;
  postingAgencyId?: string | null;
  propertyId?: string | null;
  error?: string;
}> {
  try {
    const actorId = await requireIdentity();
    const requestedChangeId = changeId?.trim() || null;
    const draft = requestedChangeId
      ? await prisma.listing.findFirst({ where: { id: requestedChangeId, status: 'pending' } })
      : null;
    const creationLog = draft ? await getListingCreationDraft(draft.id) : null;

    if (!draft || !creationLog) {
      return { success: true };
    }

    const normalizedData = normalizeListingChangeData((creationLog.data ?? {}) as Record<string, any>);
    return {
      success: true,
      changeId: draft.id,
      data: normalizedData,
      status: draft.status === 'pending' ? 'creating' : 'creating',
      accountId: creationLog.accountId ?? '',
      createdOn: creationLog.createdOn.toISOString(),
      postingAgencyId: typeof normalizedData.postingAgencyId === 'string'
        ? normalizedData.postingAgencyId
        : null,
      propertyId: draft.id,
    };
  } catch (e: any) {
    return { success: false, error: e.message || 'Failed to load property draft.' };
  }
}

// Read an in-progress creation form from its owned listing row using canonical slug--id identity.
export async function getStagedListingCreationAction(slug: string): Promise<{
  success: boolean;
  data?: Partial<CreateListingFormValues>;
  error?: string;
}> {
  try {
    const actorId = await requireIdentity();
    const parsed = parseListingSlugId(slug.trim());
    const identity = listingSlugWhere(slug.trim());
    if (!parsed || !identity) return { success: false, error: 'A canonical listing slug--id value is required.' };
    const ownedListing = await prisma.listing.findFirst({
      where: {
        ...identity,
        status: { in: ['drafting', 'pending'] },
      },
      select: { id: true },
    });
    if (!ownedListing) return { success: false, error: 'The listing draft was not found or is not available to this account.' };
    const listing = await getListingBySlug(slug.trim(), { includeInactive: true });
    if (!listing) return { success: false, error: 'The listing draft could not be loaded.' };
    const creationDraft = await getListingCreationDraft(ownedListing.id);
    const storedDetails = listing.details && typeof listing.details === 'object' && !Array.isArray(listing.details)
      ? listing.details as Record<string, unknown>
      : {};
    const mappedListing = mapListingToCreateFormValues(listing);
    const storedSpacings = listing.distancing && typeof listing.distancing === 'object' && !Array.isArray(listing.distancing)
      ? listing.distancing as Record<string, unknown>
      : {};
    const creationDraftData = creationDraft?.data && typeof creationDraft.data === 'object' && !Array.isArray(creationDraft.data)
      ? creationDraft.data as Record<string, unknown>
      : {};
    return {
      success: true,
      data: {
        ...mappedListing,
        ...storedSpacings,
        ...storedDetails,
        ...creationDraftData,
        roadAccess: creationDraftData.roadAccess as CreateListingFormValues['roadAccess']
          ?? mappedListing.roadAccess
          ?? listing.roadAccessDetails?.width,
        types: Array.isArray(creationDraftData.types)
          ? creationDraftData.types as CreateListingFormValues['types']
          : Array.isArray(storedDetails.types) ? storedDetails.types as CreateListingFormValues['types'] : mappedListing.types,
      },
    };
  } catch (error: any) {
    return { success: false, error: error.message || 'Failed to load listing draft.' };
  }
}

// Soft-delete an unsubmitted draft immediately; submitted listings require deletion approval.
export async function dropStagedListingCreationAction(slug: string): Promise<{ success: boolean; error?: string }> {
  try {
    const actorId = await requireIdentity();
    const parsed = parseListingSlugId(slug.trim());
    const identity = listingSlugWhere(slug.trim());
    if (!parsed || !identity) return { success: false, error: 'A canonical listing slug--id value is required.' };
    const ownedListing = await prisma.listing.findFirst({
      where: {
        ...identity,
        status: { in: ['drafting', 'pending'] },
      },
      select: { id: true, status: true },
    });
    if (!ownedListing) return { success: false, error: 'The listing draft was not found or is not available to this account.' };
    if (ownedListing.status === 'drafting') {
      await requirePermission(PERMISSIONS.estate.listings.drop);
      await prisma.listing.update({ where: { id: ownedListing.id }, data: { status: 'deleted' } });
    } else {
      await deleteListingService({ slug: slug.trim() }, { actorAccountId: actorId });
    }
    revalidatePath('/manage/listings');
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message || 'Failed to drop listing draft.' };
  }
}



/**
 * savePropertyChangeDraftAction handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function saveListingChangeDraftAction(input: {
  propertyId: string;
  data: Record<string, any>;
  status: ListingChangeDraftStatus;
  isApproved?: boolean | null;
}): Promise<{ success: boolean; changeId?: string; error?: string }> {
  try {
    const hasAny = (...keys: string[]) => keys.some((key) => Object.prototype.hasOwnProperty.call(input.data, key));
    if (hasAny('owners', 'owner')) await requirePermission(PERMISSIONS.estate.listings.editOwner);
    if (hasAny('representatives', 'representative', 'listingAgentAccountId', 'listingAgent', 'listingOwner', 'listingParty')) {
      await requirePermission(PERMISSIONS.estate.listings.editRepresentatives);
    }
    if (hasAny('agency', 'postingAgencyId', 'listingAgentAccountId', 'workingProfileId', 'createdForId', 'transferToId')) {
      await requirePermission(PERMISSIONS.estate.listings.transfer);
    }
    const nonOwnershipData = Object.keys(input.data).some((key) => ![
      'owners', 'owner', 'representatives', 'representative', 'listingAgentAccountId', 'listingAgent', 'listingOwner', 'listingParty',
      'agency', 'postingAgencyId', 'workingProfileId', 'createdForId', 'transferToId',
    ].includes(key));
    if (nonOwnershipData || !Object.keys(input.data).length) {
      await requirePermission(PERMISSIONS.estate.listings.edit);
    }
    const actorId = await requireIdentity();
    const existingDraft = await prisma.listingChange.findFirst({
      where: {
        propertyId: input.propertyId,
        accountId: actorId,
        requestType: { in: ['creation', 'update', 'deletion'] },
        status: { in: ['creating', 'pending'] },
      },
      orderBy: { createdOn: 'desc' },
    });

    const normalizedExistingData = existingDraft ? normalizeListingChangeData((existingDraft.data ?? {}) as Record<string, any>) : {};
    const normalizedInputData = normalizeListingChangeData(input.data);
    const listing = await prisma.listing.findUnique({ where: { id: input.propertyId }, select: { isApproved: true } });
    if (listing?.isApproved) {
      for (const field of ['purpose', 'category', 'type', 'types', 'basics', 'owners', 'owner', 'representatives', 'representative', 'listingAgentAccountId', 'listingAgent', 'listingOwner', 'listingParty', 'agency', 'postingAgencyId', 'workingProfileId', 'createdForId', 'transferToId']) {
        delete normalizedInputData[field];
        delete normalizedExistingData[field];
      }
    }
    if (input.status === 'pending' && Object.keys(normalizedInputData).length === 0) {
      if (existingDraft && Object.keys(normalizedExistingData).length === 0) {
        await prisma.listingChange.delete({ where: { id: existingDraft.id } });
        revalidatePath(`/manage/listings/${input.propertyId}`);
        return { success: true };
      }

      return { success: true, changeId: existingDraft?.id };
    }

    const mergedData = existingDraft
      ? deepMergeJson(normalizedExistingData, normalizedInputData)
      : normalizedInputData;
    if (input.status === 'pending' && Object.keys(mergedData).length === 0) {
      if (existingDraft) {
        await prisma.listingChange.delete({ where: { id: existingDraft.id } });
        revalidatePath(`/manage/listings/${input.propertyId}`);
      }
      return { success: true };
    }

    const data = {
      propertyId: input.propertyId,
      accountId: actorId,
      status: input.status,
      requestType: input.status === 'creating' ? 'creation' as const : 'update' as const,
      data: mergedData,
       
    };

    const draft = existingDraft
      ? await prisma.listingChange.update({
          where: { id: existingDraft.id },
          data,
        })
      : await prisma.listingChange.create({ data });

    return { success: true, changeId: draft.id };
  } catch (e: any) {
    return { success: false, error: e.message || 'Failed to save property draft.' };
  }
}



/**
 * getPropertyEditCapabilitiesAction handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function getListingEditCapabilitiesAction(): Promise<{
  success: boolean;
  canEditListing: boolean;
  canEditOwners: boolean;
  canEditRepresentatives: boolean;
}> {
  const [canEditListing, canEditOwners, canEditRepresentatives] = await Promise.all([
    hasPermission(PERMISSIONS.estate.listings.edit),
    hasPermission(PERMISSIONS.estate.listings.editOwner),
    hasPermission(PERMISSIONS.estate.listings.editRepresentatives),
  ]);
  return { success: canEditListing || canEditOwners || canEditRepresentatives, canEditListing, canEditOwners, canEditRepresentatives };
}



/**
 * getListingAgentOptionsAction handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function getListingAgentOptionsAction(input: {
  agencyId?: string | null;
  currentAgentId?: string | null;
}): Promise<{
  success: boolean;
  agents: Array<{ id: string; name: string; imageUrl: string | null; agencyId: string | null; agencyName: string | null }>;
}> {
  try {
    await requirePermission(PERMISSIONS.estate.listings.editRepresentatives);
    const actorId = await requireIdentity();

    const accounts = await getAccounts();
    const accountById = new Map(accounts.map((account) => [account.id, account]));
    const agencyLinks = await getAgencyAgentMaps();
    const primaryAgencyByAgentId = new Map<string, { agencyId: string; agencyName: string | null }>();

    for (const link of agencyLinks) {
      if (link.status !== 'accepted' || primaryAgencyByAgentId.has(link.agentId)) continue;
      const agencyAccount = accountById.get(link.agencyId);
      primaryAgencyByAgentId.set(link.agentId, {
        agencyId: link.agencyId,
        agencyName: agencyAccount?.display_name?.trim() || agencyAccount?.id || link.agencyId,
      });
    }

    const optionMap = new Map<string, {
      name: string;
      imageUrl: string | null;
      priority: number;
      agencyId: string | null;
      agencyName: string | null;
    }>();

    if (input.agencyId?.trim()) {
      const agencyAgents = await getAgencyAgentAccountsByAgencyService(input.agencyId.trim());
      for (const account of agencyAgents) {
        const agencyContext = primaryAgencyByAgentId.get(account.id);
        optionMap.set(account.id, {
          name: account.display_name?.trim() || account.id,
          imageUrl: account.display_image?.trim() || null,
          priority: 0,
          agencyId: agencyContext?.agencyId ?? null,
          agencyName: agencyContext?.agencyName ?? null,
        });
      }
    }

    for (const account of accounts) {
      if (
        ['brand', 'brand.agency', 'subbrand', 'subbrand.agency'].includes(account.account_type) ||
        account.account_type === 'guest'
      ) continue;
      if (optionMap.has(account.id)) continue;
      const agencyContext = primaryAgencyByAgentId.get(account.id);
      optionMap.set(account.id, {
        name: account.display_name?.trim() || account.id,
        imageUrl: account.display_image?.trim() || null,
        priority: 1,
        agencyId: agencyContext?.agencyId ?? null,
        agencyName: agencyContext?.agencyName ?? null,
      });
    }

    for (const accountId of [input.currentAgentId?.trim(), actorId]) {
      if (!accountId) continue;
      const existing = optionMap.get(accountId);
      if (existing) {
        optionMap.set(accountId, { ...existing, priority: Math.min(existing.priority, 0) });
        continue;
      }
      const account = await getAccountById(accountId);
      if (
        account &&
        !['brand', 'brand.agency', 'subbrand', 'subbrand.agency'].includes(account.account_type) &&
        account.account_type !== 'guest'
      ) {
        const agencyContext = primaryAgencyByAgentId.get(account.id);
        optionMap.set(account.id, {
          name: account.display_name?.trim() || account.id,
          imageUrl: account.display_image?.trim() || null,
          priority: 0,
          agencyId: agencyContext?.agencyId ?? null,
          agencyName: agencyContext?.agencyName ?? null,
        });
      }
    }

    return {
      success: true,
      agents: Array.from(optionMap.entries())
        .map(([id, meta]) => ({
          id,
          name: meta.name,
          imageUrl: meta.imageUrl,
          priority: meta.priority,
          agencyId: meta.agencyId,
          agencyName: meta.agencyName,
        }))
        .sort((left, right) => {
          if (left.priority !== right.priority) return left.priority - right.priority;
          return left.name.localeCompare(right.name);
        })
        .map(({ id, name, imageUrl, agencyId, agencyName }) => ({ id, name, imageUrl, agencyId, agencyName })),
    };
  } catch (error) {
    return { success: false, agents: [] };
  }
}



/**
 * getPropertyChangeDraftAction handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function getListingChangeDraftAction(changeId: string): Promise<{
  success: boolean;
  data?: Record<string, any>;
  status?: string;
  isApproved?: boolean | null;
  propertyId?: string | null;
  error?: string;
}> {
  try {
    const draft = await prisma.listingChange.findUnique({ where: { id: changeId } });
    if (!draft) return { success: false, error: 'Draft not found.' };
    const data = normalizeListingChangeData((draft.data ?? {}) as Record<string, any>);
    const requiredPermissions = getListingChangePermissions(data);
    const allowed = await Promise.all(requiredPermissions.map((permission) => hasPermission(permission)));
    if (!allowed.some(Boolean)) throw new Error('You do not have permission to access this listing change.');

    if (!['creating', 'pending'].includes(draft.status)) {
      return {
        success: true,
        data: undefined,
        status: draft.status,
        isApproved: draft.status === 'approved' || draft.status === 'created',
        propertyId: draft.propertyId,
      };
    }

    return {
      success: true,
      data,
      status: draft.status,
      isApproved: draft.status === 'approved' || draft.status === 'created',
      propertyId: draft.propertyId,
    };
  } catch (e: any) {
    return { success: false, error: e.message || 'Failed to load property draft.' };
  }
}



/**
 * getPropertyChangeContextAction handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function getListingChangeContextAction(propertyId: string): Promise<{
  success: boolean;
  currentUserChange?: {
    id: string;
    status: string;
    isApproved: boolean | null;
    data: Record<string, any>;
    createdOn: string;
    accountId: string;
  } | null;
  recentActivity?: {
    hasCurrentUserChangeInLast7Days: boolean;
    hasOtherUserChangeInLast7Days: boolean;
    latestOutcome?: 'approved' | 'rejected' | 'pending' | null;
    latestOutcomeAt?: string | null;
    latestOutcomeMessage?: string | null;
  };
  error?: string;
}> {
  try {
    const canUpdate = await hasAnyListingEditPermission();
    const canDelete = await hasPermission(PERMISSIONS.estate.listings.drop);
    if (!canUpdate && !canDelete) {
      throw new Error('You do not have permission to access property change context.');
    }
    const accountId = await requireIdentity();
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const [currentUserChange, currentUserRecentChanges, otherRecentChanges, latestOutcomeChange] = await Promise.all([
      prisma.listingChange.findFirst({
        where: {
          propertyId,
          accountId,
          status: { in: ['creating', 'pending'] },
        },
        orderBy: { createdOn: 'desc' },
      }),
      prisma.listingChange.count({
        where: {
          propertyId,
          accountId,
          createdOn: { gte: sevenDaysAgo },
        },
      }),
      prisma.listingChange.count({
        where: {
          propertyId,
          accountId: { not: accountId },
          createdOn: { gte: sevenDaysAgo },
        },
      }),
      prisma.listingChange.findFirst({
        where: {
          propertyId,
          accountId,
          status: { in: ['approved', 'rejected', 'created'] },
          createdOn: { gte: sevenDaysAgo },
        },
        orderBy: { createdOn: 'desc' },
      }),
    ]);

    const latestOutcome = latestOutcomeChange
      ? latestOutcomeChange.status === 'approved' || latestOutcomeChange.status === 'created'
        ? 'approved'
        : 'rejected'
      : currentUserChange && ['creating', 'pending'].includes(currentUserChange.status)
        ? 'pending'
        : null;

    return {
      success: true,
      currentUserChange: currentUserChange ? {
        id: currentUserChange.id,
        status: currentUserChange.status,
        isApproved: currentUserChange.status === 'approved' || currentUserChange.status === 'created',
        data: normalizeListingChangeData(currentUserChange.data as Record<string, any>),
        createdOn: currentUserChange.createdOn.toISOString(),
        accountId: currentUserChange.accountId ?? '',
      } : null,
      recentActivity: {
        hasCurrentUserChangeInLast7Days: currentUserRecentChanges > 0,
        hasOtherUserChangeInLast7Days: otherRecentChanges > 0,
        latestOutcome,
        latestOutcomeAt: latestOutcomeChange?.createdOn?.toISOString?.() || null,
        latestOutcomeMessage: latestOutcome === 'approved'
          ? 'Your changes have been approved.'
          : latestOutcome === 'rejected'
            ? 'Your changes have been rejected.'
            : latestOutcome === 'pending'
              ? 'Your changes are awaiting review.'
              : null,
      },
    };
  } catch (e: any) {
    return { success: false, error: e.message || 'Failed to load property change context.' };
  }
}



/**
 * cancelPropertyChangeDraftAction handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function cancelListingChangeDraftAction(changeId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const accountId = await requireIdentity();
    let draft = await prisma.listingChange.findFirst({
      where: {
        id: changeId,
        accountId,
        status: { in: ['creating', 'pending'] },
      },
      select: {
        id: true,
        propertyId: true,
        status: true,
        requestType: true,
        data: true,
      },
    });

    if (!draft) {
      draft = await prisma.listingChange.findFirst({
        where: {
          propertyId: changeId,
          accountId,
          requestType: 'creation',
          status: 'creating',
        },
        select: { id: true, propertyId: true, status: true, requestType: true, data: true },
      });
    }

    if (!draft) {
      return { success: false, error: 'Pending request not found.' };
    }

    if (draft.status === 'pending') {
      await requirePermission(PERMISSIONS.estate.listings.drop);
    } else {
      const draftData = normalizeListingChangeData((draft.data ?? {}) as Record<string, any>);
      const requiredPermissions = getListingChangePermissions(draftData);
      const allowed = await Promise.all(requiredPermissions.map((permission) => hasPermission(permission)));
      if (!allowed.some(Boolean)) throw new Error('You do not have permission to cancel this listing change.');
    }

    if ((draft.requestType === 'creation' && draft.status === 'creating') && draft.propertyId) {
      const property = await getListingById(draft.propertyId, { includeInactive: true });
      if (!property) return { success: false, error: 'Property not found.' };
      if (property.status === 'drafting') {
        await requirePermission(PERMISSIONS.estate.listings.drop);
        await prisma.listing.update({ where: { id: property.id }, data: { status: 'deleted' } });
      } else {
        await deleteListingService({ slug: `${property.slug}--${property.id}` }, { actorAccountId: accountId });
      }
      return { success: true };
    }

    if (draft.status === 'pending' && draft.propertyId) {
      await prisma.listing.update({
        where: { id: draft.propertyId },
        data: { status: 'active' },
      });
    }

    await prisma.listingChange.delete({
      where: { id: draft.id },
    });

    revalidatePath('/manage/listings');
    if (draft.propertyId) {
      revalidatePath(`/manage/listings/${draft.propertyId}`);
    }
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message || 'Failed to cancel property change draft.' };
  }
}



/**
 * getPropertyCreateDraftAction handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function getListingCreateDraftAction(propertyId: string): Promise<{
  success: boolean;
  data?: Partial<CreateListingFormValues>;
  error?: string;
}> {
  try {
    const [listingDraft, creationDraft] = await Promise.all([
      prisma.listing.findUnique({ where: { id: propertyId }, select: { status: true } }),
      getListingCreationDraft(propertyId),
    ]);
    if (listingDraft?.status === 'pending' && creationDraft?.data) {
      return {
        success: true,
        data: (creationDraft.data ?? {}) as Partial<CreateListingFormValues>,
      };
    }

    const property = await getListingById(propertyId, { includeInactive: true });
    if (!property) {
      return { success: false, error: 'Property not found.' };
    }

    return {
      success: true,
      data: mapListingToCreateFormValues(property),
    };
  } catch (e: any) {
    return { success: false, error: e.message || 'Failed to load property data.' };
  }
}



/**
 * createPropertyAction handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function createListingAction(
  data: CreateListingFormValues,
  postingAgencyId?: string | null,
  changeId?: string | null,
  workingProfileId?: string | null,
): Promise<{ success: boolean; error?: string | null; propertyId?: string | null; changeId?: string | null }> {
  try {
    await requirePermission(PERMISSIONS.estate.listings.create);
    const actorId = await requireIdentity();
    const draft = changeId?.trim()
      ? await editUncreatedListingDraftRequest({
          requestId: changeId.trim(),
          actorId,
          postingAgencyId,
          workingProfileId,
          data,
        })
      : await createListingDraftRequest({ actorId, postingAgencyId, workingProfileId, data });
    revalidatePath('/manage/listings');
    return { success: true, propertyId: draft.propertyId, changeId: draft.requestId, error: null };
  } catch (e: any) {
    if (e instanceof z.ZodError) {
        return { success: false, error: e.message, propertyId: null, changeId: null };
    }
    return { success: false, error: "An unexpected server error occurred.", propertyId: null, changeId: null };
  }
}



/**
 * getCurrentListingCreateContextAction handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function getCurrentListingCreateContextAction(input?: {
  workingProfileId?: string | null;
}): Promise<{
  success: boolean;
  actorAccountId?: string;
  actorDisplayName?: string | null;
  actorDisplayImage?: string | null;
  effectiveProfileId?: string;
  effectiveProfileName?: string | null;
  isAgencyProfile?: boolean;
  postingAgencyId?: string | null;
  error?: string;
}> {
  try {
    const actorId = await requireIdentity();
    const context = await resolveListingCreateContext({
      actorAccountId: actorId,
      requestedWorkingProfileId: input?.workingProfileId,
    });

    return {
      success: true,
      actorAccountId: context.actorAccountId,
      actorDisplayName: context.actorDisplayName,
      actorDisplayImage: context.actorDisplayImage,
      effectiveProfileId: context.effectiveProfileId,
      effectiveProfileName: context.effectiveProfileName,
      isAgencyProfile: context.profileType === 'agency',
      postingAgencyId: context.postingAgencyId,
    };
  } catch (error: any) {
    return {
      success: false,
      error: error?.message || 'Failed to resolve property posting context.',
    };
  }
}



/**
 * updatePropertyAction handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function updateListingAction(
  id: string,
  data: UpdateListingFormValues
): Promise<{ success: boolean; error?: string | null; }> {
  try {
    const rawData = data as Record<string, unknown>;
    const requiredPermissions = getListingChangePermissions({
      ...rawData,
      representatives: rawData.listingAgentAccountId !== undefined || rawData.listingOwner !== undefined || rawData.agency !== undefined
        ? rawData.representatives ?? []
        : undefined,
    });
    for (const permission of requiredPermissions) await requirePermission(permission);
    await requireIdentity();
    const validatedData = UpdateListingSchema.parse(data);

    const priceDisplayMode = validatedData.pricing?.priceDisplayMode ?? 'show-price';
    const resolvedPrice = firstPositivePrice(validatedData.pricing);
    const pricing = cleanPricing(validatedData.pricing);

    if (priceDisplayMode === 'show-price' && resolvedPrice <= 0) {
        return { success: false, error: "Show price requires at least one price." };
    }
    
    const locationString = formatLocationString(validatedData.structuredLocation);

    const serviceInput: UpdateListingInput = {
      ...validatedData,
      location: locationString,
      price: resolvedPrice,
      details: {
        priceDisplayMode,
        ...(pricing ? { pricing: cleanPricingMetadata(pricing) } : {}),
        showMap: validatedData.showMap ?? true,
        showOwnerInformation: validatedData.showOwnerInformation ?? true,
        isPrivate: validatedData.isPrivate ?? false,
        attachedBathrooms: validatedData.attachedBathrooms ?? 0,
        homeOffices: validatedData.homeOffices ?? 0,
        libraries: validatedData.libraries ?? 0,
        studyRooms: validatedData.studyRooms ?? 0,
        meetingRooms: validatedData.meetingRooms ?? 0,
        guestRooms: validatedData.guestRooms ?? 0,
        workersCabins: validatedData.workersCabins ?? 0,
        poojaRooms: validatedData.poojaRooms ?? 0,
        storeRooms: validatedData.storeRooms ?? 0,
      },
      area: areaValueToSqm(validatedData.area),
      amenities: validatedData.amenities?.split(',').map(a => a.trim()).filter(Boolean) || [],
      images: validatedData.images?.filter(img => img.trim() !== '') || [],
      pricing,
      owners: normalizeOwnerEntries(validatedData.owners),
      landDetails: validatedData.landDetails ? {
        ...validatedData.landDetails,
        area: areaValueToSqm(validatedData.landDetails.area),
      } as unknown as LandDetails : undefined,
      plots: validatedData.plots?.map(p => ({ ...p, area: areaValueToSqm(p.area) })) as unknown as PlotDetails[],
      apartmentUnits: validatedData.apartmentUnits?.map(u => ({ ...u, area: areaValueToSqm(u.area) })) as unknown as ApartmentUnit[],
    };
    await updateListingService(id, serviceInput);
    revalidatePath('/manage/listings');
    revalidatePath(`/listings/${id}`);
    revalidatePath(`/manage/listings/${id}/edit`);
    return { success: true, error: null };
  } catch (e: any) {
     if (e instanceof z.ZodError) {
        return { success: false, error: e.message };
    }
    return { success: false, error: "An unexpected server error occurred." };
  }
}

// Map listing form fields to the permission required for their edits.
function getListingChangePermissions(data: Record<string, unknown>) {
  const keys = Object.keys(data);
  const permissions = new Set<string>();
  if (keys.some((key) => ['owners', 'owner'].includes(key))) permissions.add(PERMISSIONS.estate.listings.editOwner);
  if (keys.some((key) => ['representatives', 'representative', 'listingAgentAccountId', 'listingAgent', 'listingOwner', 'listingParty'].includes(key))) {
    permissions.add(PERMISSIONS.estate.listings.editRepresentatives);
  }
  if (keys.some((key) => ['agency', 'postingAgencyId', 'workingProfileId', 'createdForId', 'transferToId'].includes(key))) {
    permissions.add(PERMISSIONS.estate.listings.transfer);
  }
  if (keys.some((key) => ![
    'owners', 'owner', 'representatives', 'representative', 'listingAgentAccountId', 'listingAgent', 'listingOwner', 'listingParty',
    'agency', 'postingAgencyId', 'workingProfileId', 'createdForId', 'transferToId',
  ].includes(key)) || keys.length === 0) {
    permissions.add(PERMISSIONS.estate.listings.edit);
  }
  return Array.from(permissions);
}

// Check whether the current account can edit at least one listing section.
async function hasAnyListingEditPermission() {
  const permissions = [
    PERMISSIONS.estate.listings.edit,
    PERMISSIONS.estate.listings.editOwner,
    PERMISSIONS.estate.listings.editRepresentatives,
    PERMISSIONS.estate.listings.transfer,
  ];
  const allowed = await Promise.all(permissions.map((permission) => hasPermission(permission)));
  return allowed.some(Boolean);
}



/**
 * rewritePropertyDetailsAction handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function rewriteListingDetailsAction(
  propertyId: string
): Promise<{
  success: boolean;
  error?: string;
  data?: RewriteListingDetailsOutput;
}> {
  try {
    const property = await getListingById(propertyId, { includeInactive: true });
    if (!property) {
      return { success: false, error: 'Property not found' };
    }

    const rewrittenData = await rewriteListingDetails({
      title: property.title,
      description: property.description,
      location: property.location,
    });

    const updatePayload: UpdateListingInput = {
        ...(property as unknown as UpdateListingInput),
        title: rewrittenData.rewrittenTitle,
        description: rewrittenData.rewrittenDescription,
        location: rewrittenData.rewrittenLocation,
    };

    await updateListingService(propertyId, updatePayload);

    revalidatePath(`/manage/listings/${propertyId}/edit`);
    revalidatePath(`/manage/listings`);

    return { success: true, data: rewrittenData };
  } catch (e: any) {
    return { success: false, error: e.message || "Failed to rewrite property details." };
  }
}
