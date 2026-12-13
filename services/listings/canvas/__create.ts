import { prisma } from '@neup/core/database/prisma';
import { Prisma } from '@/prisma/client';
import { CreateListingSchema, ListingPurposeSchema, areaValueToSqm } from '@/types/listing';
import type { ApartmentUnit, CreateListingFormValues, CreateListingInput, LandDetails, PlotDetails } from '@/types/listing';
import {
  ListingBaseTypeSchema,
  ListingUsageTypeSchema,
} from '@/types/listing';
import { mapPurposeToEnum, mapTypeToEnum } from '@/inapp/database/adapters';
import { getListingPriceFields } from '@/services/listings/action-helpers';
import { upsertDetailTable } from '@/services/listings/_07_persistence';
import { resolveListingCreateContext } from '@/services/listings/create/context';
import { cleanPricing, firstPositivePrice, formatLocationString, normalizeOwnerEntries } from '@/services/listings/action-helpers';
import { approveRepresentativeUpdate } from './_representative';
import { saveBasics } from './_basics';

// Create a listing row with only its required purpose value.
export async function createListingEntry(input: { purpose: unknown }) {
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
      status: 'AWAITING_CREATION',
      isApproved: false,
    },
    select: { id: true },
  });

  await prisma.listing.update({
    where: { id: listing.id },
    data: { slug: listing.id },
  });

  await prisma.$transaction(async (transaction) => {
    await transaction.listingsRepresentatives.createMany({
      data: [
        { listingId: listing.id, representativeId: ownerId, role: 'listingOwner' },
        { listingId: listing.id, representativeId: partyId, role: 'listingParty' },
      ],
    });
    await transaction.listingChange.create({
      data: {
        propertyId: listing.id,
        accountId: partyId,
        status: 'creation_draft',
        isApproved: null,
        data: {},
      },
    });
  });

  await saveBasics(
    { listingId: listing.id, accountId: partyId },
    { purpose, type, nature },
  );

  return listing.id;
}

// Create a draft listing row, assign its representatives, and persist its first form snapshot.
export async function createListingDraft(input: {
  ownerId: string;
  formData: Record<string, unknown>;
}) {
  const listing = await prisma.listing.create({
    data: { status: 'PENDING' },
    select: { id: true },
  });

  await prisma.listing.update({
    where: { id: listing.id },
    data: { slug: listing.id },
  });
  await approveRepresentativeUpdate(listing.id, input.formData);
  await saveListingCreationDraft(listing.id, input.formData, input.ownerId);

  return listing;
}

// Read the latest creation snapshot, optionally scoped to its owner.
export async function getListingCreationDraft(listingId: string, ownerId?: string) {
  return prisma.listingChange.findFirst({
    where: {
      propertyId: listingId,
      status: { in: ['creation_draft', 'creation_pending', 'creating'] },
      ...(ownerId ? { accountId: ownerId } : {}),
    },
    orderBy: { modifiedOn: 'desc' },
  });
}

// Persist listing form values and synchronize the listing's structured data.
export async function saveListingCreationDraft(listingId: string, formData: Record<string, unknown>, ownerId: string) {
  const data = { ...formData };
  const knownFields = new Set([
    'title', 'description', 'category', 'type', 'purpose', 'status', 'images', 'media', 'pricing', 'location', 'locationId', 'subType',
    'latitude', 'longitude', 'amenities', 'metaTags', 'details', 'roadAccessDetails', 'distancing', 'earnings',
    'landDetails', 'plots', 'apartmentDetails', 'area', 'bedrooms', 'bathrooms', 'floors', 'kitchens',
    'livingRooms', 'diningRooms', 'carParkingSpots', 'bikeParkingSpots', 'furnished', 'construction', 'buildStart', 'buildCompleted', 'facing', 'roadAccess',
    'onFloor', 'balconies', 'lifts', 'blockName', 'unitNumber', 'superArea', 'builtUpArea', 'maintenanceFee', 'showMap',
    'showOwnerInformation', 'isPrivate', 'attachedBathrooms', 'homeOffices', 'libraries', 'studyRooms', 'meetingRooms',
    'guestRooms', 'workersCabins', 'poojaRooms', 'storeRooms', 'owners', 'documents', 'listingAgentAccountId', 'agency',
  ]);
  const extras = Object.fromEntries(Object.entries(data).filter(([key]) => !knownFields.has(key)));
  const pricingExtras = Object.fromEntries(Object.entries(data.pricing && typeof data.pricing === 'object' ? data.pricing as Record<string, unknown> : {})
    .filter(([key]) => !['basis', 'listed', 'priceCurrency', 'negotiable'].includes(key)));
  if (Object.keys(pricingExtras).length) extras.pricing = pricingExtras;
  if (typeof data.location === 'string' && typeof data.locationId !== 'string') extras.location = data.location;
  const oldDetails = data.details && typeof data.details === 'object' && !Array.isArray(data.details)
    ? data.details as Record<string, unknown>
    : {};
  const details = { ...oldDetails, ...extras };
  delete details.buildStart;
  delete details.buildCompleted;
  const pricing = data.pricing && typeof data.pricing === 'object' ? data.pricing as Record<string, unknown> : {};
  const category = typeof data.category === 'string' ? data.category : typeof data.type === 'string' ? data.type : undefined;
  const patch: Prisma.ListingUpdateInput = {
    status: 'PENDING',
    slug: listingId,
    ...(typeof data.title === 'string' ? { title: data.title.slice(0, 255) } : {}),
    ...(typeof data.description === 'string' ? { description: data.description } : {}),
    ...(category ? { type: mapTypeToEnum(category) } : {}),
    ...(typeof data.purpose === 'string' ? { purpose: mapPurposeToEnum(data.purpose) } : {}),
    ...(typeof data.subType === 'string' ? { subType: data.subType as Prisma.InputJsonValue } : {}),
    ...(Array.isArray(data.images) ? { media: data.images.map((url) => ({ type: 'image', url, alt: '' })) as Prisma.InputJsonValue } : {}),
    ...(typeof data.locationId === 'string' ? { location: data.locationId } : {}),
    ...(typeof data.latitude === 'number' && typeof data.longitude === 'number' ? { geoLocation: `${data.latitude},${data.longitude}`.slice(0, 63) } : {}),
    ...(Array.isArray(data.metaTags) ? { metaTags: data.metaTags as string[] } : {}),
    ...(Object.keys(details).length ? { details: details as Prisma.InputJsonValue } : {}),
    ...(data.distancing ? { distancing: data.distancing as Prisma.InputJsonValue } : {}),
    ...(data.earnings ? { earnings: data.earnings as Prisma.InputJsonValue } : {}),
    ...(typeof pricing.priceCurrency === 'string' ? { priceCurrency: pricing.priceCurrency.slice(0, 3) } : {}),
    ...(typeof pricing.listed === 'number' ? { priceListed: pricing.listed } : {}),
    ...(pricing.negotiable === null || typeof pricing.negotiable === 'number' ? { priceNegotiable: pricing.negotiable } : {}),
    ...(typeof pricing.basis === 'string' ? { priceBasis: getListingPriceFields(pricing as any, typeof pricing.listed === 'number' ? pricing.listed : undefined).priceBasis } : {}),
  };
  await prisma.listing.update({ where: { id: listingId }, data: patch });
  if (Array.isArray(data.amenities)) {
    const codes = [...new Set(data.amenities.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean))];
    const known = await prisma.masterdataAmmenity.findMany({ where: { code: { in: codes } }, select: { code: true } });
    if (known.length !== codes.length) throw new Error('Select amenities from amenity master data.');
    await prisma.$transaction(async (transaction) => {
      await transaction.listingAmmenity.deleteMany({ where: { listingId } });
      if (codes.length) await transaction.listingAmmenity.createMany({ data: codes.map((ammenityCode) => ({ listingId, ammenityCode })) });
    });
  }
  await approveRepresentativeUpdate(listingId, data);
  const apartmentDetails = data.apartmentDetails && typeof data.apartmentDetails === 'object' ? data.apartmentDetails as Record<string, any> : {};
  const landDetails = data.landDetails && typeof data.landDetails === 'object' ? data.landDetails as Record<string, any> : {};
  if (category && (data.area != null || Object.keys(apartmentDetails).length > 0 || Object.keys(landDetails).length > 0 || data.plots != null || data.roadAccessDetails != null)) {
    await upsertDetailTable(listingId, mapTypeToEnum(category) as any, {
      ...data,
      ...apartmentDetails,
      ...landDetails,
      area: data.area ?? apartmentDetails.builtUpArea ?? landDetails.area ?? 0,
      onFloor: apartmentDetails.onFloor ?? data.onFloor,
      floors: apartmentDetails.totalFloors ?? data.floors,
    });
  }
  const existing = await getListingCreationDraft(listingId);
  if (existing) {
    await prisma.listingChange.update({ where: { id: existing.id }, data: { accountId: ownerId, status: 'creation_draft', isApproved: null, data: jsonValue(data), modifiedOn: new Date() } });
  } else {
    await prisma.listingChange.create({ data: { propertyId: listingId, accountId: ownerId, status: 'creation_draft', isApproved: null, data: jsonValue(data) } });
  }
  const constructionInput = data.construction && typeof data.construction === 'object'
    ? data.construction as Record<string, unknown>
    : data.details && typeof data.details === 'object' && !Array.isArray(data.details)
      ? data.details as Record<string, unknown>
      : data;
  const construction = normalizeConstructionInput(constructionInput);
  if (construction) {
    await prisma.listingConstructions.upsert({
      where: { listingId },
      create: { listingId, ...construction },
      update: construction,
    });
  }
}

// Normalize construction input into dates with explicit precision metadata.
function normalizeConstructionInput(input: Record<string, unknown>) {
  const started = parseConstructionDate(input.startedOn ?? input.buildStart, input.startedOnType);
  const ended = parseConstructionDate(input.endedOn ?? input.buildCompleted, input.endedOnType);
  if (!started && !ended) return null;
  return {
    ...(started ? { startedOn: started.date, startedOnType: started.type } : {}),
    ...(ended ? { endedOn: ended.date, endedOnType: ended.type } : {}),
  };
}

// Convert YYYY, YYYYMM, YYYYMMDD, or an ISO date to a UTC date and precision.
function parseConstructionDate(value: unknown, requestedType?: unknown): { date: Date; type: 'YYYY' | 'YYYYMM' | 'YYYYMMDD' } | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const digits = String(value).replaceAll('-', '');
  if (!/^\d{4}(\d{2}(\d{2})?)?$/.test(digits)) return null;
  const inferredType = digits.length === 4 ? 'YYYY' : digits.length === 6 ? 'YYYYMM' : 'YYYYMMDD';
  const type = requestedType === 'YYYY' || requestedType === 'YYYYMM' || requestedType === 'YYYYMMDD' ? requestedType : inferredType;
  if (type !== inferredType) return null;
  const year = Number(digits.slice(0, 4));
  const month = digits.length >= 6 ? Number(digits.slice(4, 6)) : 1;
  const day = digits.length === 8 ? Number(digits.slice(6, 8)) : 1;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 1 || year > 9999 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return { date, type };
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
    ? await prisma.listing.findFirst({ where: { id: targetRequestId, status: { in: ['PENDING', 'AWAITING_CREATION'] } } })
    : null;
  const existingCreationLog = targetRequestId
    ? await getListingCreationDraft(targetRequestId, actorId)
    : null;
  if (targetRequestId && (!existingDraft || !existingCreationLog)) {
    throw new Error('Creation request not found or unavailable.');
  }

  const data = {
    ...serviceInput,
    postingAgencyId: postingContext.postingAgencyId,
    createdById: postingContext.createdById,
    createdForId: postingContext.createdForId,
    workingProfileId: postingContext.workingProfileId,
    transferToId: postingContext.transferToId,
    created_by: postingContext.createdById,
    transfer_to: postingContext.transferToId,
    workingProfileType: postingContext.profileType,
  };
  const listing = existingDraft ?? await createListingDraft({ ownerId: postingContext.ownedById, formData: data });
  if (existingDraft) await saveListingCreationDraft(existingDraft.id, data, actorId);

  const existingReviewRequest = existingDraft?.status === 'PENDING'
    ? await prisma.listingChange.findFirst({
      where: { propertyId: listing.id, status: 'creation_pending', isApproved: null },
      orderBy: { modifiedOn: 'desc' },
    })
    : null;
  const reviewRequest = await prisma.$transaction(async (transaction) => {
    await transaction.listing.update({
      where: { id: listing.id },
      data: {
        status: 'PENDING',
        type: mapTypeToEnum(validatedData.category),
        purpose: mapPurposeToEnum(validatedData.purpose),
      },
    });
    const reviewData = {
      accountId: postingContext.ownedById,
      propertyId: listing.id,
      status: 'creation_pending' as const,
      isApproved: null,
      createdById: postingContext.createdById,
      createdForId: postingContext.createdForId,
      workingProfileId: postingContext.workingProfileId,
      data: toPrismaJsonValue(data),
      modifiedOn: new Date(),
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
  actorId?: string;
  postingAgencyId?: string | null;
  workingProfileId?: string | null;
  data: CreateListingFormValues;
}) {
  const request = await prisma.listing.findUnique({ where: { id: input.requestId }, select: { id: true, status: true } });
  const creationLog = request ? await getListingCreationDraft(request.id, input.actorId) : null;
  if (!request || request.status !== 'PENDING' || !creationLog?.accountId) {
    throw new Error('Pending create request not found.');
  }

  const result = await submitListingCreation(input.data, {
    actorAccountId: creationLog.accountId,
    postingAgencyId: input.postingAgencyId,
    workingProfileId: input.workingProfileId,
  }, request.id);
  if (result.propertyId !== request.id) {
    throw new Error('The provided requestId does not match the active pending create listing.');
  }

  return result;
}
