import { prisma } from '@neup/core/database/prisma';
import { Prisma } from '@/prisma/client';
import { mapPurposeToEnum, mapTypeToEnum } from '@/inapp/database/adapters';
import { getListingPriceFields } from '@/services/listings/action-helpers';
import { upsertDetailTable } from '@/services/listings/_07_persistence';

// Persist the creation draft to listing columns and store only the form snapshot in the existing creation log.
export async function createListingDraft(input: { ownerId: string; formData: Record<string, unknown> }) {
  const listing = await prisma.listing.create({ data: { status: 'PENDING' }, select: { id: true } });
  await prisma.listing.update({ where: { id: listing.id }, data: { slug: listing.id } });
  await replaceDraftListingRepresentatives(listing.id, input.formData);
  await saveListingCreationDraft(listing.id, input.formData, input.ownerId);
  return listing;
}

// Keep draft listing owner and creator party representatives aligned with the saved creation form.
async function replaceDraftListingRepresentatives(listingId: string, formData: Record<string, unknown>) {
  const listingOwnerId = typeof formData.listingOwner === 'string'
    ? formData.listingOwner
    : typeof formData.workingProfileId === 'string'
      ? formData.workingProfileId
      : typeof formData.postingAgencyId === 'string'
        ? formData.postingAgencyId
        : typeof formData.agency === 'string' ? formData.agency : null;

  const listingPartyId = typeof formData.createdById === 'string' && formData.createdById.trim()
    ? formData.createdById.trim()
    : listingOwnerId?.trim();
  await prisma.listingsRepresentatives.deleteMany({
    where: { listingId, role: { in: ['listingOwner', 'listingParty'] } },
  });
  if (!listingOwnerId?.trim()) return;

  await prisma.listingsRepresentatives.createMany({
    data: [
      { listingId, representativeId: listingOwnerId.trim(), role: 'listingOwner', status: null },
      ...(listingPartyId ? [{ listingId, representativeId: listingPartyId, role: 'listingParty' as const, status: null }] : []),
    ],
  });
}

// Update fields that have listing columns and retain only unmatched form values in the details JSON field.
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
    ...(Array.isArray(data.amenities) ? { amenities: data.amenities as string[] } : {}),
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
  await replaceDraftListingRepresentatives(listingId, data);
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
      : {};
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
  const started = parseConstructionDate(input.startedOn ?? input.buildStart);
  const ended = parseConstructionDate(input.endedOn ?? input.buildCompleted);
  if (!started && !ended) return null;
  return {
    ...(started ? { startedOn: started.date, startedOnType: started.type } : {}),
    ...(ended ? { endedOn: ended.date, endedOnType: ended.type } : {}),
  };
}

// Convert YYYY, YYYYMM, YYYYMMDD, or an ISO date to a UTC date and precision.
function parseConstructionDate(value: unknown): { date: Date; type: 'YYYY' | 'YYYYMM' | 'YYYYMMDD' } | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const digits = String(value).replaceAll('-', '');
  if (!/^\d{4}(\d{2}(\d{2})?)?$/.test(digits)) return null;
  const type = digits.length === 4 ? 'YYYY' : digits.length === 6 ? 'YYYYMM' : 'YYYYMMDD';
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

// Read the latest creation form snapshot for a listing.
export async function getListingCreationDraft(listingId: string, ownerId?: string) {
  return prisma.listingChange.findFirst({
    where: { propertyId: listingId, status: { in: ['creation_draft', 'creation_pending', 'creating'] }, ...(ownerId ? { accountId: ownerId } : {}) },
    orderBy: { modifiedOn: 'desc' },
  });
}
