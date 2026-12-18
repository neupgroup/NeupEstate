import { prisma } from '@neup/core/database/prisma';
import { Prisma } from '@/prisma/client';
import { CreateListingSchema, ListingPurposeSchema, areaValueToSqm } from '@/types/listing';
import type { ApartmentUnit, CreateListingFormValues, CreateListingInput, LandDetails, PlotDetails } from '@/types/listing';
import {
  ListingBaseTypeSchema,
  ListingUsageTypeSchema,
} from '@/types/listing';
import { mapPurposeToEnum, mapTypeToEnum } from '@/inapp/database/adapters';
import { resolveListingCreateContext } from '@/services/listings/create/context';
import { cleanPricing, firstPositivePrice, formatLocationString, normalizeOwnerEntries } from '@/services/listings/action-helpers';
import { saveBasics } from './_basics';
import { logInitializedRepresentatives, saveCreationRepresentatives } from './_representative';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';

// Create a listing row with only its required purpose value.
export async function createListingEntry(input: { purpose: unknown }) {
  await requirePermission(PERMISSIONS.estate.listings.create);
  const purpose = ListingPurposeSchema.parse(input.purpose);
  const listing = await prisma.listing.create({
    data: {
      purpose: mapPurposeToEnum(purpose),
    },
    select: {
      id: true,
      slug: true,
      purpose: true,
    },
  });

  return listing;
}

// Create an owned listing draft, save its immutable starting basics, and return its ID.
export async function createListing(
  purposeInput: unknown,
  typeInput: unknown,
  natureInput: unknown,
  partyId: string,
  ownerId: string,
) {
  await requirePermission(PERMISSIONS.estate.listings.create);
  const purpose = ListingPurposeSchema.parse(purposeInput);
  const type = ListingBaseTypeSchema.parse(typeInput);
  const nature = ListingUsageTypeSchema.array().min(1).parse(natureInput);
  const representatives = await prisma.account.findMany({
    where: { id: { in: [...new Set([partyId, ownerId])] } },
    select: { id: true },
  });

  if (representatives.length !== new Set([partyId, ownerId]).size) {
    throw Object.assign(new Error('Listing party or owner account was not found.'), {
      code: 'invalid_representative',
      status: 404,
    });
  }

  const listing = await prisma.listing.create({
    data: {
      slug: '',
      status: 'drafting',
      isApproved: false,
    },
    select: { id: true },
  });

  await prisma.listing.update({
    where: { id: listing.id },
    data: { slug: listing.id },
  });

  await prisma.$transaction(async (transaction) => {
    await transaction.listingChange.create({
      data: {
        propertyId: listing.id,
        accountId: partyId,
        status: 'initialized',
        requestType: 'initialized',
        data: { purpose, type, nature },
      },
    });
    await transaction.listingChange.create({
      data: {
        propertyId: listing.id,
        accountId: partyId,
        status: 'initialized',
        requestType: 'initialized',
        data: {
          representatives: [
            { accountId: ownerId, role: 'listingOwner' },
            { accountId: partyId, role: 'listingParty' },
          ],
        },
      },
    });
    await transaction.listingsRepresentatives.createMany({
      data: [
        { listingId: listing.id, representativeId: ownerId, role: 'listingOwner', status: null },
        { listingId: listing.id, representativeId: partyId, role: 'listingParty', status: null },
      ],
    });
    await transaction.listingChange.create({
      data: {
        propertyId: listing.id,
        accountId: partyId,
        status: 'creating',
        requestType: 'creation',
        data: { purpose, category: type, types: nature },
      },
    });
  });

  await saveBasics(
    { listingId: listing.id, accountId: partyId },
    { purpose, type, nature },
  );

  return listing.id;
}

// Create a draft listing row, persist its first snapshot, and assign initial representatives.
export async function createListingDraft(input: {
  ownerId: string;
  formData: Record<string, unknown>;
}) {
  await requirePermission(PERMISSIONS.estate.listings.create);
  const formData = withInitialRepresentativeAssignments(input.formData, input.ownerId);
  const listing = await prisma.listing.create({
    data: { status: 'pending' },
    select: { id: true },
  });

  await prisma.listing.update({
    where: { id: listing.id },
    data: { slug: listing.id },
  });
  await saveListingCreationDraft(listing.id, formData, input.ownerId);
  await createDefaultCreationLog(listing.id, input.ownerId, formData);
  await logInitializedRepresentatives(
    { listingId: listing.id, accountId: input.ownerId },
    formData.representatives,
  );
  await saveCreationRepresentatives({ listingId: listing.id, accountId: input.ownerId }, formData.representatives);

  return listing;
}

// Ensure an initial draft snapshot contains its owner, party, and selected listing agent.
function withInitialRepresentativeAssignments(formData: Record<string, unknown>, fallbackAccountId: string) {
  const representatives = Array.isArray(formData.representatives)
    ? [...formData.representatives]
    : [];
  const ownerId = [formData.listingOwner, formData.workingProfileId, formData.postingAgencyId, formData.agency]
    .find((value): value is string => typeof value === 'string' && value.trim().length > 0)
    ?.trim() ?? fallbackAccountId;
  const partyId = typeof formData.createdById === 'string' && formData.createdById.trim()
    ? formData.createdById.trim()
    : fallbackAccountId;
  const hasRole = (role: string) => representatives.some((entry) =>
    Boolean(entry && typeof entry === 'object' && !Array.isArray(entry) && (entry as Record<string, unknown>).role === role),
  );

  if (!hasRole('listingOwner')) representatives.push({ accountId: ownerId, role: 'listingOwner' });
  if (!hasRole('listingParty')) representatives.push({ accountId: partyId, role: 'listingParty' });
  if (typeof formData.listingAgentAccountId === 'string' && formData.listingAgentAccountId.trim() && !hasRole('listingSubParty')) {
    representatives.push({ accountId: formData.listingAgentAccountId.trim(), role: 'listingSubParty' });
  }

  return { ...formData, representatives };
}

// Record initial listing basics as an informational creation event, separate from review requests.
async function createDefaultCreationLog(listingId: string, ownerId: string, formData: Record<string, unknown>) {
  const category = typeof formData.category === 'string'
    ? formData.category
    : typeof formData.type === 'string'
      ? formData.type
      : undefined;
  const nature = Array.isArray(formData.types)
    ? formData.types
    : Array.isArray(formData.nature)
      ? formData.nature
      : [];

  await prisma.listingChange.create({
    data: {
      propertyId: listingId,
      accountId: ownerId,
      status: 'initialized',
      requestType: 'initialized',
      data: jsonValue({ purpose: formData.purpose, type: category, nature }),
    },
  });
}

// Read the latest creation snapshot associated with one listing.
export async function getListingCreationDraft(listingId: string) {
  return prisma.listingChange.findFirst({
    where: {
      propertyId: listingId,
      requestType: 'creation',
      status: 'creating',
    },
    orderBy: { createdOn: 'desc' },
  });
}

// Persist only the immutable listing basics; keep every other creation field in the review snapshot.
export async function saveListingCreationDraft(listingId: string, formData: Record<string, unknown>, ownerId: string) {
  const data = { ...formData };
  const category = typeof data.category === 'string' ? data.category : typeof data.type === 'string' ? data.type : undefined;
  const nature = Array.isArray(data.types) ? data.types : Array.isArray(data.nature) ? data.nature : [];
  const currentListing = await prisma.listing.findUnique({ where: { id: listingId }, select: { details: true } });
  const currentDetails = currentListing?.details && typeof currentListing.details === 'object' && !Array.isArray(currentListing.details)
    ? currentListing.details as Record<string, unknown>
    : {};
  const basicDetails = nature.length ? { types: nature } : currentDetails.types ? { types: currentDetails.types } : {};
  const formDetails = data.details && typeof data.details === 'object' && !Array.isArray(data.details)
    ? data.details as Record<string, unknown>
    : {};
  const flattenedDraftData = Object.fromEntries(
    Object.entries(data).filter(([key]) => key !== 'details'),
  );
  const listingDetails = {
    ...currentDetails,
    ...formDetails,
    ...flattenedDraftData,
    ...basicDetails,
    draftOwnerId: ownerId,
  };
  await prisma.listing.update({
    where: { id: listingId },
    data: {
      status: 'pending',
      ...(category ? { type: mapTypeToEnum(category) } : {}),
      ...(typeof data.purpose === 'string' ? { purpose: mapPurposeToEnum(data.purpose) } : {}),
      details: listingDetails as Prisma.InputJsonValue,
    },
  });
  const existing = await getListingCreationDraft(listingId);
  const changeAuditData = {
    accountId: ownerId,
    status: 'creating' as const,
    requestType: 'creation' as const,
    data: jsonValue(data),
  };
  if (existing) {
    await prisma.listingChange.update({ where: { id: existing.id }, data: changeAuditData });
  } else {
    await prisma.listingChange.create({ data: { propertyId: listingId, ...changeAuditData } });
  }
}

// Convert serialized form data to Prisma's JSON input type.
function jsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export type CreateListingContext = {
  actorAccountId: string;
  actorId?: string;
  postingAgencyId?: string | null;
  workingProfileId?: string | null;
};

export type CreateListingResult = { requestId: string; propertyId: string };

// Convert JSON-compatible values to Prisma's accepted JSON input type.
function toPrismaJsonValue(value: unknown): Prisma.InputJsonValue {
  const serializedValue = JSON.stringify(value);
  if (serializedValue === undefined) throw new Error('Listing data must be JSON serializable.');
  return JSON.parse(serializedValue) as Prisma.InputJsonValue;
}

// Validate and submit a complete listing form through the listing review workflow.
export async function submitListingCreation(
  input: CreateListingFormValues,
  context: CreateListingContext,
  targetRequestId?: string,
): Promise<CreateListingResult> {
  await requirePermission(PERMISSIONS.estate.listings.create);
  const actorId = context.actorId ?? context.actorAccountId;
  const validatedData = CreateListingSchema.parse(input);
  const postingContext = await resolveListingCreateContext({
    actorAccountId: actorId,
    requestedWorkingProfileId: context.workingProfileId ?? null,
  });
  const priceDisplayMode = validatedData.pricing?.priceDisplayMode ?? 'show-price';
  const price = firstPositivePrice(validatedData.pricing);
  if (priceDisplayMode === 'show-price' && price <= 0) throw new Error('Show price requires at least one price.');

  const serviceInput: CreateListingInput = {
    ...validatedData,
    location: formatLocationString(validatedData.structuredLocation),
    locationId: validatedData.locationId,
    price,
    details: {
      priceDisplayMode,
      showMap: validatedData.showMap ?? true,
      showOwnerInformation: validatedData.showOwnerInformation ?? true,
      isPrivate: validatedData.isPrivate ?? false,
    },
    area: areaValueToSqm(validatedData.area),
    amenities: validatedData.amenities?.split(',').map((item) => item.trim()).filter(Boolean) || [],
    images: validatedData.images?.filter((image) => image.trim() !== '') || [],
    pricing: cleanPricing(validatedData.pricing),
    owners: normalizeOwnerEntries(validatedData.owners),
    landDetails: validatedData.landDetails
      ? { ...validatedData.landDetails, area: areaValueToSqm(validatedData.landDetails.area) } as unknown as LandDetails
      : undefined,
    plots: validatedData.plots?.map((plot) => ({ ...plot, area: areaValueToSqm(plot.area) })) as unknown as PlotDetails[],
    apartmentUnits: validatedData.apartmentUnits?.map((unit) => ({ ...unit, area: areaValueToSqm(unit.area) })) as unknown as ApartmentUnit[],
    agency: postingContext.postingAgencyId,
    listingOwner: postingContext.effectiveProfileId,
  };

  const existingDraft = targetRequestId
    ? await prisma.listing.findFirst({ where: { id: targetRequestId, status: { in: ['pending', 'drafting'] } } })
    : null;
  const existingCreationLog = targetRequestId
    ? await getListingCreationDraft(targetRequestId)
    : null;
  if (targetRequestId && (!existingDraft || !existingCreationLog)) {
    throw new Error('Creation request not found or unavailable.');
  }

  const data = withInitialRepresentativeAssignments({
    ...serviceInput,
    postingAgencyId: postingContext.postingAgencyId,
    createdById: postingContext.createdById,
    createdForId: postingContext.createdForId,
    workingProfileId: postingContext.workingProfileId,
    transferToId: postingContext.transferToId,
    created_by: postingContext.createdById,
    transfer_to: postingContext.transferToId,
    workingProfileType: postingContext.profileType,
  }, postingContext.ownedById);
  const listing = existingDraft ?? await createListingDraft({ ownerId: postingContext.ownedById, formData: data });
  if (existingDraft) {
    await saveListingCreationDraft(existingDraft.id, data, actorId);
    await saveCreationRepresentatives({ listingId: existingDraft.id, accountId: postingContext.ownedById }, (data as Record<string, unknown>).representatives);
  }

  const existingReviewRequest = existingDraft ? existingCreationLog : null;
  const reviewRequest = await prisma.$transaction(async (transaction) => {
    await transaction.listing.update({
      where: { id: listing.id },
      data: {
        status: 'pending',
        type: mapTypeToEnum(validatedData.category),
        purpose: mapPurposeToEnum(validatedData.purpose),
      },
    });
    const reviewData = {
      accountId: postingContext.ownedById,
      propertyId: listing.id,
      status: 'creating' as const,
      requestType: 'creation' as const,
      data: toPrismaJsonValue(data),
    };
    return existingReviewRequest
      ? transaction.listingChange.update({ where: { id: existingReviewRequest.id }, data: reviewData })
      : transaction.listingChange.create({ data: reviewData });
  });

  return { requestId: reviewRequest.id, propertyId: listing.id };
}

// Create a listing review request from a complete form payload.
export async function createListingDraftRequest(input: {
  actorId: string;
  postingAgencyId?: string | null;
  workingProfileId?: string | null;
  data: CreateListingFormValues;
}) {
  return submitListingCreation(input.data, {
    actorAccountId: input.actorId,
    postingAgencyId: input.postingAgencyId,
    workingProfileId: input.workingProfileId,
  });
}

// Update an existing uncreated listing draft and return it to listing review.
export async function editUncreatedListingDraftRequest(input: {
  requestId: string;
  actorId: string;
  postingAgencyId?: string | null;
  workingProfileId?: string | null;
  data: CreateListingFormValues;
}) {
  const request = await prisma.listing.findFirst({
    where: {
      id: input.requestId,
      status: 'pending',
    },
    select: { id: true },
  });
  const creationLog = request ? await getListingCreationDraft(request.id) : null;
  if (!request || !creationLog) {
    throw new Error('Pending create request not found.');
  }

  const result = await submitListingCreation(input.data, {
    actorAccountId: input.actorId,
    postingAgencyId: input.postingAgencyId,
    workingProfileId: input.workingProfileId,
  }, request.id);
  if (result.propertyId !== request.id) {
    throw new Error('The provided requestId does not match the active pending create listing.');
  }

  return result;
}
