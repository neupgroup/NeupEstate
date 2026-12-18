import { prisma } from '@neup/core/database/prisma';
import type { Prisma } from '@/prisma/client';
import type { CanvasContext } from './_shared';
import { requestListingChange } from '@/services/listings/review';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';

type Role = 'listingOwner' | 'listingParty' | 'listingSubParty' | 'propertyOwner';
type Representative = {
  accountId: string;
  role: Role;
};

const representativeRoles: Role[] = ['listingOwner', 'listingParty', 'listingSubParty'];
const allRepresentativeRoles: Role[] = [...representativeRoles, 'propertyOwner'];

// Read representatives from an array or the named representatives field.
function getRepresentativeEntries(input: unknown): unknown[] {
  if (!input || typeof input !== 'object') {
    throw Object.assign(new Error('Representative data must be an object.'), {
      code: 'invalid_data',
      status: 400,
    });
  }

  if (Array.isArray(input)) return input;

  const outer = input as Record<string, unknown>;
  return Array.isArray(outer.representatives) ? outer.representatives : [];
}

// Validate account identifiers and roles for all representative entries.
function parseRepresentatives(input: unknown): Representative[] {
  return getRepresentativeEntries(input).map((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw Object.assign(new Error('Representatives require accountId and role.'), {
        code: 'invalid_representative',
        status: 400,
      });
    }

    const item = value as Record<string, unknown>;
    const role = item.role;
    const hasValidAccount = typeof item.accountId === 'string' && item.accountId.trim().length > 0;
    const hasValidRole = typeof role === 'string' && allRepresentativeRoles.includes(role as Role);

    if (!hasValidAccount || !hasValidRole) {
      throw Object.assign(new Error('Representative role must be listingOwner, listingParty, listingSubParty, or propertyOwner.'), {
        code: 'invalid_representative',
        status: 400,
      });
    }

    return {
      accountId: (item.accountId as string).trim(),
      role: role as Role,
    };
  });
}

// Add default owner and party representatives when the payload omits either role.
function addDefaultRepresentatives(context: CanvasContext, representatives: Representative[]) {
  if (!representatives.some((item) => item.role === 'listingOwner')) {
    representatives.push({ accountId: context.accountId, role: 'listingOwner' });
  }

  if (!representatives.some((item) => item.role === 'listingParty')) {
    representatives.push({ accountId: context.accountId, role: 'listingParty' });
  }

  return representatives;
}

// Confirm that each representative account exists.
async function validateRepresentativeAccounts(representatives: Representative[]) {
  const accountIds = [...new Set(representatives.map((item) => item.accountId))];
  const accounts = await prisma.account.findMany({
    where: { id: { in: accountIds } },
    select: { id: true },
  });

  if (accounts.length !== accountIds.length) {
    throw Object.assign(new Error('One or more representatives were not found.'), {
      code: 'invalid_representative',
      status: 400,
    });
  }
}

// Ensure the listing has no more than one owner and one party representative.
function validateRepresentativeCounts(representatives: Representative[]) {
  const ownerCount = representatives.filter((item) => item.role === 'listingOwner').length;
  const partyCount = representatives.filter((item) => item.role === 'listingParty').length;

  if (ownerCount > 1 || partyCount > 1) {
    throw Object.assign(new Error('A listing can have one listingOwner and one listingParty representative.'), {
      code: 'invalid_representative_count',
      status: 400,
    });
  }
}

// Validate representative roles, save the assignments on the draft, and include them in its creation change.
export async function saveRepresentative(context: CanvasContext, input: unknown) {
  const representatives = addDefaultRepresentatives(context, parseRepresentatives(input));
  validateRepresentativeCounts(representatives);
  await validateRepresentativeAccounts(representatives);
  const change = await prisma.listingChange.findFirst({
    where: { propertyId: context.listingId, status: 'initialized', requestType: 'initialized' },
    orderBy: { createdOn: 'desc' },
    select: { id: true, data: true },
  });
  if (!change) throw Object.assign(new Error('Pending listing creation change was not found.'), { code: 'change_not_found', status: 404 });
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data) ? change.data as Record<string, unknown> : {};
  await prisma.$transaction(async (transaction) => {
    await transaction.listingsRepresentatives.deleteMany({
      where: { listingId: context.listingId, role: { in: allRepresentativeRoles } },
    });
    await transaction.listingsRepresentatives.createMany({
      data: representatives.map((representative) => ({
        listingId: context.listingId,
        representativeId: representative.accountId,
        role: representative.role,
        status: null,
      })),
    });
    await transaction.listingChange.update({
      where: { id: change.id },
      data: { data: { ...data, representatives } as Prisma.InputJsonValue },
    });
  });

  return {
    listingId: context.listingId,
    representatives,
  };
}

// Write initial owner and party assignments as a separate informational listing log.
export async function logInitializedRepresentatives(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.create);
  const representatives = addDefaultRepresentatives(context, parseRepresentatives(input))
    .filter((item) => item.role === 'listingOwner' || item.role === 'listingParty');
  validateRepresentativeCounts(representatives);
  await validateRepresentativeAccounts(representatives);

  return prisma.listingChange.create({
    data: {
      propertyId: context.listingId,
      accountId: context.accountId,
      status: 'initialized',
      requestType: 'initialized',
      data: { representatives } as Prisma.InputJsonValue,
    },
  });
}

// Store representative edits to an existing approved listing as a reviewable change request.
export async function requestRepresentativeUpdate(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.editRepresentatives);
  const representatives = addDefaultRepresentatives(context, parseRepresentatives(input));
  validateRepresentativeCounts(representatives);
  await validateRepresentativeAccounts(representatives);
  return requestListingChange({
    slug: context.listingId,
    accountId: context.accountId,
    data: { representatives },
  });
}

// Replace representative assignments for a creation draft after its caller has authorized creation.
export async function saveCreationRepresentatives(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.create);
  const representatives = addDefaultRepresentatives(context, parseRepresentatives(input));
  validateRepresentativeCounts(representatives);
  await validateRepresentativeAccounts(representatives);
  const change = await prisma.listingChange.findFirst({
    where: { propertyId: context.listingId, status: 'initialized', requestType: 'initialized' },
    orderBy: { createdOn: 'desc' },
    select: { id: true, data: true },
  });
  if (!change) throw Object.assign(new Error('Pending listing creation change was not found.'), { code: 'change_not_found', status: 404 });
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data) ? change.data as Record<string, unknown> : {};
  await prisma.$transaction(async (transaction) => {
    await transaction.listingsRepresentatives.deleteMany({ where: { listingId: context.listingId, role: { in: allRepresentativeRoles } } });
    await transaction.listingsRepresentatives.createMany({
      data: representatives.map((representative) => ({ listingId: context.listingId, representativeId: representative.accountId, role: representative.role, status: null })),
    });
    await transaction.listingChange.update({ where: { id: change.id }, data: { data: { ...data, representatives } as Prisma.InputJsonValue } });
  });
  return { listingId: context.listingId, representatives };
}

type DraftRepresentativeRole = 'listingOwner' | 'listingParty';

// Add an approved owner or party representative to a listing draft.
export async function approveRepresentativeAddition(
  listingId: string,
  representativeId: string,
  role: DraftRepresentativeRole,
) {
  await validateRepresentativeAccount(representativeId);
  const existing = await prisma.listingsRepresentatives.findFirst({
    where: { listingId, role },
    select: { id: true },
  });

  if (existing) {
    throw Object.assign(new Error(`A ${role} representative is already assigned.`), {
      code: 'representative_role_occupied',
      status: 409,
    });
  }

  return prisma.listingsRepresentatives.create({
    data: { listingId, representativeId, role, status: null },
    select: { representativeId: true, role: true },
  });
}

// Drop an approved owner or party representative from a listing draft.
export async function approveRepresentativeDrop(
  listingId: string,
  representativeId: string,
  role: DraftRepresentativeRole,
) {
  return prisma.listingsRepresentatives.deleteMany({
    where: { listingId, representativeId, role },
  });
}

// Apply approved representative assignments from the change request.
export async function approveRepresentativeUpdate(
  listingId: string,
  formData: Record<string, unknown>,
) {
  const listingOwnerId = getDraftListingOwnerId(formData);
  const listingPartyId = getDraftListingPartyId(formData, listingOwnerId);
  const defaults = [
    ...(listingOwnerId ? [{ accountId: listingOwnerId, role: 'listingOwner' as const }] : []),
    ...(listingOwnerId && listingPartyId
      ? [{ accountId: listingPartyId, role: 'listingParty' as const }]
      : []),
  ];
  const submitted = Array.isArray(formData.representatives)
    ? parseRepresentatives({ representatives: formData.representatives })
    : [];
  const representatives = [...submitted];
  for (const fallback of defaults) {
    if (!representatives.some((entry) => entry.role === fallback.role)) representatives.push(fallback);
  }

  for (const representative of representatives) {
    await validateRepresentativeAccount(representative.accountId);
  }

  return prisma.$transaction(async (transaction) => {
    await transaction.listingsRepresentatives.deleteMany({
      where: { listingId, role: { in: allRepresentativeRoles } },
    });

    if (representatives.length) {
      await transaction.listingsRepresentatives.createMany({
        data: representatives.map((representative) => ({
          listingId,
          representativeId: representative.accountId,
          role: representative.role,
          status: null,
        })),
      });
    }

    return representatives;
  });
}

// Resolve the listing owner account from the creation form's supported fields.
function getDraftListingOwnerId(formData: Record<string, unknown>) {
  const candidate = formData.listingOwner ??
    formData.workingProfileId ??
    formData.postingAgencyId ??
    formData.agency;

  return typeof candidate === 'string' && candidate.trim()
    ? candidate.trim()
    : null;
}

// Resolve the party account, defaulting it to the selected listing owner.
function getDraftListingPartyId(formData: Record<string, unknown>, listingOwnerId: string | null) {
  const candidate = formData.createdById;
  return typeof candidate === 'string' && candidate.trim()
    ? candidate.trim()
    : listingOwnerId;
}

// Validate that an account exists before linking it to a listing role.
async function validateRepresentativeAccount(accountId: string) {
  const account = await prisma.account.findUnique({
    where: { id: accountId },
    select: { id: true },
  });

  if (!account) {
    throw Object.assign(new Error('Representative account was not found.'), {
      code: 'invalid_representative',
      status: 404,
    });
  }
}

// Add a representative only when the requested single-occupant role is available.
async function addSingleRepresentative(
  context: CanvasContext,
  representativeId: string,
  role: 'listingOwner' | 'listingParty',
) {
  await validateRepresentativeAccount(representativeId);
  const existing = await prisma.listingsRepresentatives.findFirst({
    where: { listingId: context.listingId, role },
    select: { id: true },
  });

  if (existing) {
    throw Object.assign(new Error(`A ${role} representative is already assigned.`), {
      code: 'representative_role_occupied',
      status: 409,
    });
  }

  const representative = await prisma.listingsRepresentatives.create({
    data: {
      listingId: context.listingId,
      representativeId,
      role,
      status: null,
    },
    select: { representativeId: true, role: true },
  });

  return { success: true as const, result: representative };
}

// Add the listing owner when no listing owner is assigned yet.
export async function addListingOwner(context: CanvasContext, accountId: string) {
  await requirePermission(PERMISSIONS.estate.listings.editRepresentatives);
  return addSingleRepresentative(context, accountId, 'listingOwner');
}

// Replace the one listing owner while preserving other representative roles.
export async function updateListingOwner(context: CanvasContext, accountId: string) {
  await requirePermission(PERMISSIONS.estate.listings.editRepresentatives);
  await validateRepresentativeAccount(accountId);

  const representative = await prisma.$transaction(async (transaction) => {
    await transaction.listingsRepresentatives.deleteMany({
      where: { listingId: context.listingId, role: 'listingOwner' },
    });

    return transaction.listingsRepresentatives.create({
      data: {
        listingId: context.listingId,
        representativeId: accountId,
        role: 'listingOwner',
        status: null,
      },
      select: { representativeId: true, role: true },
    });
  });

  return { success: true as const, result: representative };
}

// Replace the one listing party while preserving other representative roles.
export async function updateListingParty(context: CanvasContext, accountId: string) {
  await requirePermission(PERMISSIONS.estate.listings.editRepresentatives);
  await validateRepresentativeAccount(accountId);

  const representative = await prisma.$transaction(async (transaction) => {
    await transaction.listingsRepresentatives.deleteMany({
      where: { listingId: context.listingId, role: 'listingParty' },
    });

    return transaction.listingsRepresentatives.create({
      data: {
        listingId: context.listingId,
        representativeId: accountId,
        role: 'listingParty',
        status: null,
      },
      select: { representativeId: true, role: true },
    });
  });

  return { success: true as const, result: representative };
}

// Add a listing subparty without limiting the number assigned to the listing.
export async function addListingSubParty(context: CanvasContext, accountId: string) {
  await requirePermission(PERMISSIONS.estate.listings.editRepresentatives);
  return addMultipleRepresentative(context, accountId, 'listingSubParty');
}

// Add a property owner representative without limiting the number assigned.
export async function addPropertyOwner(context: CanvasContext, accountId: string) {
  await requirePermission(PERMISSIONS.estate.listings.editRepresentatives);
  return addMultipleRepresentative(context, accountId, 'propertyOwner');
}

// Delete one listing subparty representative by account ID.
export async function dropListingSubParty(context: CanvasContext, accountId: string) {
  await requirePermission(PERMISSIONS.estate.listings.editRepresentatives);
  return dropMultipleRepresentative(context, accountId, 'listingSubParty');
}

// Delete one property owner representative by account ID.
export async function dropPropertyOwner(context: CanvasContext, accountId: string) {
  await requirePermission(PERMISSIONS.estate.listings.editRepresentatives);
  return dropMultipleRepresentative(context, accountId, 'propertyOwner');
}

// Add a representative for a role that permits multiple accounts.
async function addMultipleRepresentative(
  context: CanvasContext,
  accountId: string,
  role: 'listingSubParty' | 'propertyOwner',
) {
  await validateRepresentativeAccount(accountId);
  const existing = await prisma.listingsRepresentatives.findFirst({
    where: { listingId: context.listingId, representativeId: accountId, role },
    select: { representativeId: true, role: true },
  });
  if (existing) {
    return { success: true as const, result: existing };
  }

  const representative = await prisma.listingsRepresentatives.create({
    data: {
      listingId: context.listingId,
      representativeId: accountId,
      role,
      status: null,
    },
    select: { representativeId: true, role: true },
  });

  return { success: true as const, result: representative };
}

// Remove one representative from a role that permits multiple accounts.
async function dropMultipleRepresentative(
  context: CanvasContext,
  accountId: string,
  role: 'listingSubParty' | 'propertyOwner',
) {
  const result = await prisma.listingsRepresentatives.deleteMany({
    where: { listingId: context.listingId, representativeId: accountId, role },
  });

  if (!result.count) {
    return {
      success: false as const,
      error: { code: 'representative_not_found', description: 'Representative was not assigned to this listing.' },
    };
  }

  return { success: true as const, result: { representativeId: accountId, role } };
}
