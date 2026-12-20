import { prisma } from '@neup/core/database/prisma';
import type { Prisma } from '@/prisma/client';
import { mapTypeFromEnum } from '@/inapp/database/adapters';
import { upsertDetailTable } from '@/services/listings/_07_persistence';
import type { CanvasContext } from './_shared';
import { sectionData } from './_shared';
import { requireIdentity } from '@/services/listings/action-helpers';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';

const featureAliases: Record<string, string> = {
  BUILT_IN_WARDROBES: 'BUILT_IN_WARDROBE',
  GENERATOR_BACKUP: 'BACKUP_GENERATOR',
  SOLAR_PANELS: 'SOLAR_ELECTRICITY',
  SOLAR_WATER_HEATER: 'SOLAR_WATER_HEATING',
  LIFT_ELEVATOR: 'ELEVATOR',
  '24_7_WATER_SUPPLY': 'WATER_SUPPLY',
  '24_7_SECURITY': 'SECURITY_GUARD',
  EARTHQUAKE_RESISTANT: 'EARTHQUAKE_RESISTANCE',
  CCTV_SURVEILLANCE: 'CCTV',
  FIRE_SPRINKLERS: 'FIRE_SPRINKLER_SYSTEM',
  HIGH_SPEED_INTERNET: 'INTERNET',
  HOME_THEATRE: 'PRIVATE_CINEMA',
  YOGA_ROOM: 'YOGA_STUDIO',
  PLAYGROUND: 'CHILDRENS_PLAYGROUND',
  SWIMMING_POOL: 'SWIMMING_POOL',
  GARBAGE_DISPOSAL: 'GARBAGE_DISPOSAL',
};

// Choose feature values from the supported feature and amenity input fields.
function getFeatureValues(input: Record<string, unknown>, data: Record<string, unknown>) {
  const rawFeatures = input.features ?? input.amenities ?? data.features ?? data.amenities;
  if (typeof rawFeatures === 'string') {
    return rawFeatures.split(',').map((value) => value.trim()).filter(Boolean);
  }

  return Array.isArray(rawFeatures) ? rawFeatures : undefined;
}

// Reject empty feature entries and normalize aliases to master-data feature codes.
function normalizeFeatures(values: unknown[] | undefined): string[] | undefined {
  if (!values) return undefined;

  if (values.some((value) => typeof value !== 'string' || !value.trim())) {
    throw Object.assign(new Error('Features must be non-empty strings.'), {
      code: 'invalid_features',
      status: 400,
    });
  }

  return values.map((value) => {
    const normalized = (value as string)
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toUpperCase();

    return featureAliases[normalized] ?? normalized;
  });
}

// Save type-specific details when the payload includes area or detail fields.
async function saveTypeSpecificDetails(
  context: CanvasContext,
  listingType: string,
  data: Record<string, unknown>,
) {
  const hasSpecificDetails = data.area !== undefined ||
    data.landDetails !== undefined ||
    data.apartmentDetails !== undefined;
  if (!hasSpecificDetails) return;

  const landDetails = data.landDetails && typeof data.landDetails === 'object'
    ? data.landDetails as Record<string, unknown>
    : {};

  await upsertDetailTable(context.listingId, listingType as never, {
    ...data,
    ...landDetails,
    area: data.area ?? landDetails.area ?? 0,
  });
}

// Check selected features against master data and replace their listing relations.
async function saveListingFeatures(transaction: Prisma.TransactionClient, listingId: string, features: string[]) {
  const uniqueFeatures = [...new Set(features)];
  const known = await transaction.masterdataFeature.findMany({
    where: { code: { in: uniqueFeatures } },
    select: { code: true },
  });

  if (known.length !== uniqueFeatures.length) {
    throw Object.assign(new Error('Select features from the feature master data.'), {
      code: 'invalid_features',
      status: 400,
    });
  }

  await transaction.listingFeature.deleteMany({ where: { listingId } });
  if (uniqueFeatures.length) {
    await transaction.listingFeature.createMany({
      data: uniqueFeatures.map((feature) => ({ listingId, feature })),
    });
  }
}

// Validate and save listing property specifics and feature selections.
export async function saveSpecifics(context: CanvasContext, input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw Object.assign(new Error('Specifics data must be an object.'), {
      code: 'invalid_data',
      status: 400,
    });
  }

  const outer = input as Record<string, unknown>;
  const data = sectionData(input, 'specifics');
  const listing = await prisma.listing.findUnique({
    where: { id: context.listingId },
    select: { type: true, details: true },
  });

  if (!listing?.type) {
    throw Object.assign(new Error('Save listing basics before specifics.'), {
      code: 'missing_basics',
      status: 400,
    });
  }

  const featureValues = getFeatureValues(outer, data);
  const normalizedFeatures = normalizeFeatures(featureValues);
  await saveTypeSpecificDetails(context, listing.type, data);

  const details = listing.details && typeof listing.details === 'object' && !Array.isArray(listing.details)
    ? listing.details as Record<string, unknown>
    : {};

  await prisma.$transaction(async (transaction) => {
    if (normalizedFeatures) {
      await saveListingFeatures(transaction, context.listingId, normalizedFeatures);
    }

    await transaction.listing.update({
      where: { id: context.listingId },
      data: {
        ...(typeof data.subType === 'string' ? { subType: data.subType } : {}),
        details: {
          ...details,
          ...data,
          category: mapTypeFromEnum(listing.type),
          ...(normalizedFeatures ? { features: normalizedFeatures } : {}),
        } as never,
      },
    });
  });

  return {
    listingId: context.listingId,
    specifics: data,
    ...(normalizedFeatures ? { features: normalizedFeatures } : {}),
  };
}

// Split a complete specifics section into the field-specific update requests.
export async function requestUpdateSpecifics(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.edit);
  const data = sectionData(input, 'specifics');
  const listing = await prisma.listing.findUnique({ where: { id: context.listingId }, select: { type: true } });
  if (!listing?.type) throw Object.assign(new Error('Save listing basics before specifics.'), { code: 'missing_basics', status: 400 });
  const requests: unknown[] = [];
  if (data.subType !== undefined) requests.push(await requestUpdateSubType(context, data.subType));
  if (data.area !== undefined) {
    requests.push(listing.type === 'LAND'
      ? await requestUpdateLandArea(context, data.area)
      : await requestUpdatePropertyArea(context, data.area));
  }
  const landDetails = data.landDetails && typeof data.landDetails === 'object' && !Array.isArray(data.landDetails)
    ? data.landDetails as Record<string, unknown>
    : {};
  if (landDetails.area !== undefined) requests.push(await requestUpdateLandArea(context, landDetails.area));

  const remaining = { ...data };
  delete remaining.subType;
  delete remaining.area;
  if (landDetails.area !== undefined) {
    remaining.landDetails = { ...landDetails };
    delete (remaining.landDetails as Record<string, unknown>).area;
  }
  if (Object.keys(remaining).length) requests.push(await saveDraftSpecifics(context, remaining));
  return { listingId: context.listingId, requests };
}

// Store remaining specifics and features on the pending creation draft for approval-time application.
async function saveDraftSpecifics(context: CanvasContext, specifics: Record<string, unknown>) {
  const change = await prisma.listingChange.findFirst({
    where: {
      propertyId: context.listingId,
      accountId: context.accountId,
      requestType: 'creation',
      status: 'creating',
    },
    orderBy: { createdOn: 'desc' },
    select: { id: true, data: true },
  });
  if (!change) throw Object.assign(new Error('Pending listing creation change was not found.'), { code: 'change_not_found', status: 404 });
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  const currentSpecifics = data.specifics && typeof data.specifics === 'object' && !Array.isArray(data.specifics)
    ? data.specifics as Record<string, unknown>
    : {};
  const { features, ...specificsFields } = specifics;
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: {
        ...data,
        specifics: { ...currentSpecifics, ...specificsFields },
        ...(features !== undefined ? { features } : {}),
      } as Prisma.InputJsonValue,
    },
  });
  return { listingId: context.listingId, changeId: change.id, specifics: specificsFields, ...(features !== undefined ? { features } : {}) };
}

// Request a subtype change on the pending listing change log.
export async function requestUpdateSubType(context: CanvasContext, subType: unknown) {
  if (typeof subType !== 'string' || !subType.trim()) {
    throw Object.assign(new Error('Subtype must be a non-empty string.'), { code: 'invalid_subtype', status: 400 });
  }
  return requestSpecificsField(context, 'subType', subType.trim());
}

// Request a property area change on the pending listing change log.
export async function requestUpdatePropertyArea(context: CanvasContext, area: unknown) {
  return requestSpecificsField(context, 'propertyArea', area);
}

// Request a land area change on the pending listing change log.
export async function requestUpdateLandArea(context: CanvasContext, area: unknown) {
  return requestSpecificsField(context, 'landArea', area);
}

// Approve and apply the requested subtype change.
export async function approveUpdateSubType(changeId: string) {
  return approveSpecificsField(changeId, 'subType');
}

// Reject the requested subtype change.
export async function rejectUpdateSubType(changeId: string) {
  return rejectSpecificsField(changeId, 'subType');
}

// Approve and apply the requested property area change.
export async function approveUpdatePropertyArea(changeId: string) {
  return approveSpecificsField(changeId, 'propertyArea');
}

// Reject the requested property area change.
export async function rejectUpdatePropertyArea(changeId: string) {
  return rejectSpecificsField(changeId, 'propertyArea');
}

// Approve and apply the requested land area change.
export async function approveUpdateLandArea(changeId: string) {
  return approveSpecificsField(changeId, 'landArea');
}

// Reject the requested land area change.
export async function rejectUpdateLandArea(changeId: string) {
  return rejectSpecificsField(changeId, 'landArea');
}

type SpecificsField = 'subType' | 'propertyArea' | 'landArea';

// Store one requested specifics value on the caller's pending creation change log.
async function requestSpecificsField(context: CanvasContext, field: SpecificsField, value: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.edit);
  const change = await prisma.listingChange.findFirst({
    where: {
      propertyId: context.listingId,
      accountId: context.accountId,
      requestType: 'creation',
      status: 'creating',
    },
    orderBy: { createdOn: 'desc' },
    select: { id: true, data: true },
  });
  if (!change) throw Object.assign(new Error('Pending listing creation change was not found.'), { code: 'change_not_found', status: 404 });
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  const fields = data.specificsChanges && typeof data.specificsChanges === 'object' && !Array.isArray(data.specificsChanges)
    ? data.specificsChanges as Record<string, unknown>
    : {};
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, specificsChanges: { ...fields, [field]: value }, [`${field}Approved`]: false } as Prisma.InputJsonValue,
    },
  });
  return { listingId: context.listingId, changeId: change.id, field, value };
}

// Apply one requested specifics value after the reviewer permission check.
async function approveSpecificsField(changeId: string, field: SpecificsField) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, status: 'pending', requestType: 'update' },
    select: { id: true, propertyId: true, accountId: true, data: true },
  });
  if (!change) throw Object.assign(new Error('Pending specifics change was not found.'), { code: 'change_not_found', status: 404 });
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  const fields = data.specificsChanges && typeof data.specificsChanges === 'object' && !Array.isArray(data.specificsChanges)
    ? data.specificsChanges as Record<string, unknown>
    : {};
  if (!Object.hasOwn(fields, field)) {
    throw Object.assign(new Error(`The change log does not contain a ${field} update.`), { code: 'specifics_update_not_found', status: 400 });
  }
  const value = fields[field];
  const specificsPatch = field === 'subType'
    ? { subType: value }
    : field === 'propertyArea'
      ? { area: value }
      : { landDetails: { area: value } };
  await saveSpecifics({ listingId: change.propertyId, accountId: change.accountId ?? reviewerId }, specificsPatch);
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, [`${field}Approved`]: true, [`${field}Rejected`]: false } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
    },
  });
  return { listingId: change.propertyId, changeId: change.id, field, value, approved: true };
}

// Reject one requested specifics value without applying it to the listing.
async function rejectSpecificsField(changeId: string, field: SpecificsField) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, status: 'pending', requestType: 'update' },
    select: { id: true, propertyId: true, data: true },
  });
  if (!change) throw Object.assign(new Error('Pending specifics change was not found.'), { code: 'change_not_found', status: 404 });
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  const fields = data.specificsChanges && typeof data.specificsChanges === 'object' && !Array.isArray(data.specificsChanges)
    ? data.specificsChanges as Record<string, unknown>
    : {};
  if (!Object.hasOwn(fields, field)) {
    throw Object.assign(new Error(`The change log does not contain a ${field} update.`), { code: 'specifics_update_not_found', status: 400 });
  }
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, [`${field}Approved`]: false, [`${field}Rejected`]: true } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
    },
  });
  return { listingId: change.propertyId, changeId: change.id, field, rejected: true };
}
