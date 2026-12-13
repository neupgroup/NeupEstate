'use server';

/*
::neup.documentation::property-service-update

Property create and mutation services that persist core property fields, details, media, and owners.

::end
*/

import { prisma } from '@neup/core/database/prisma';
import type { CreateListingInput, ExtractedListingData, UpdateListingInput } from '@/types';
import { areaValueToSqm } from '@/types';
import { mapPurposeToEnum, mapStatusToEnum, mapTypeToEnum } from '@/inapp/database/adapters';
import { cleanPricingMetadata, getListingPriceFields } from '@/services/listings/action-helpers';
import slugify from 'slugify';
import { getListingById } from '@/services/listings/get';
import { updateMedia } from '@/services/listings/canvas/_media';
import { replacePropertyOwnersByListingId } from '@/services/listings/canvas/_owner';
import { updateListingOwner, updateListingParty } from '@/services/listings/_00_listingOwnership';
import { PROPERTY_TYPE, type ListingTypeValue } from './shared';



/**
 * buildPropertyDetails handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
function buildListingDetails(d: Partial<CreateListingInput> & Record<string, any>) {
  const baseDetails = isPlainObject(d.details) ? { ...d.details } : {};

  return {
    ...baseDetails,
    ...(d.pricing ? { pricing: cleanPricingMetadata(d.pricing) } : {}),
    ...(isPlainObject(d.structuredLocation) ? { structuredLocation: d.structuredLocation } : {}),
    attachedBathrooms: typeof d.attachedBathrooms === 'number'
      ? d.attachedBathrooms
      : typeof baseDetails.attachedBathrooms === 'number'
        ? baseDetails.attachedBathrooms
        : 0,
    homeOffices: typeof d.homeOffices === 'number'
      ? d.homeOffices
      : typeof baseDetails.homeOffices === 'number'
        ? baseDetails.homeOffices
        : 0,
    libraries: typeof d.libraries === 'number'
      ? d.libraries
      : typeof baseDetails.libraries === 'number'
        ? baseDetails.libraries
        : 0,
    studyRooms: typeof d.studyRooms === 'number'
      ? d.studyRooms
      : typeof baseDetails.studyRooms === 'number'
        ? baseDetails.studyRooms
        : 0,
    meetingRooms: typeof d.meetingRooms === 'number'
      ? d.meetingRooms
      : typeof baseDetails.meetingRooms === 'number'
        ? baseDetails.meetingRooms
        : 0,
    guestRooms: typeof d.guestRooms === 'number'
      ? d.guestRooms
      : typeof baseDetails.guestRooms === 'number'
        ? baseDetails.guestRooms
        : 0,
    workersCabins: typeof d.workersCabins === 'number'
      ? d.workersCabins
      : typeof baseDetails.workersCabins === 'number'
        ? baseDetails.workersCabins
        : 0,
    poojaRooms: typeof d.poojaRooms === 'number'
      ? d.poojaRooms
      : typeof baseDetails.poojaRooms === 'number'
        ? baseDetails.poojaRooms
        : 0,
    storeRooms: typeof d.storeRooms === 'number'
      ? d.storeRooms
      : typeof baseDetails.storeRooms === 'number'
        ? baseDetails.storeRooms
        : 0,
  };
}

// Require a real location UUID before writing a listing record.
function resolveLocationId(data: Partial<CreateListingInput> & Record<string, any>): string {
  const locationId = data.locationId ?? data.location;
  if (typeof locationId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(locationId)) {
    throw new Error('Select a valid location from the location list.');
  }
  return locationId;
}



/**
 * buildCoreData handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
function buildCoreData(d: Partial<CreateListingInput> & Record<string, any>) {
  const geo = (d.latitude != null && d.longitude != null) ? `${d.latitude},${d.longitude}` : '';
  const listingPrice = getListingPriceFields(d.pricing, d.price);
  const truncate = (s: string | undefined | null, max: number) =>
    s ? s.substring(0, max) : '';
  return {
    slug:              d.slug ? d.slug.substring(0, 120) : undefined,
    title:             truncate(d.title, 255),
    description:       d.description ?? '',
    media:             normalizeListingMedia(d.images),
    type:              mapTypeToEnum(d.category),
    purpose:           mapPurposeToEnum(d.purpose),
    status:            mapStatusToEnum(d.status),
    soldOn:            d.soldOn ? new Date(d.soldOn) : undefined,
    priceBasis:        listingPrice.priceBasis,
    priceCurrency:     truncate(listingPrice.priceCurrency ?? d.pricing?.priceCurrency ?? 'NPR', 3),
    priceListed:      listingPrice.priceAmount,
    priceNegotiable:  typeof d.pricing?.negotiable === 'number' ? d.pricing.negotiable : null,
    location:          resolveLocationId(d),
    geoLocation:       truncate(geo, 63),
    isFeatured:        d.isFeatured ?? false,
    isApproved:        d.isApproved ?? false,
    metaTags:          Array.isArray(d.metaTags) ? d.metaTags : [],
    details:           buildListingDetails(d),
    distancing:        d.distancing ?? null,
    earnings:          d.earnings ?? null,
    customId:          d.customId ?? null,
  };
}

/*
::neup.documentation::property-write-slug-generation

::private

Generates a non-empty display slug for write operations before the initial
insert. Slugs may repeat; public URLs pair the slug with the property ID.

::private end
::end
*/
/**
 * buildPropertySlug handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
function buildListingSlug(input: { slug?: string | null; title?: string | null }): string {
  const explicitSlug = typeof input.slug === 'string' ? input.slug.trim() : '';
  if (explicitSlug) {
    return explicitSlug.substring(0, 120);
  }

  const baseSlug = slugify(input.title ?? 'property', { lower: true, strict: true, trim: true }) || 'property';
  return baseSlug.substring(0, 120);
}



/**
 * createPropertyRecordWithGeneratedSlug handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function createListingRecordWithGeneratedSlug(data: Record<string, any>) {
  const slug = buildListingSlug(data);
  return prisma.listing.create({ data: { ...data, slug } as any });
}



/**
 * isPlainObject handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
function isPlainObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);
}

function deepMergeListingData<T>(base: T, patch: any): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) {
    return (patch === undefined ? base : patch) as T;
  }

  const merged: Record<string, any> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    if (value === null) {
      delete merged[key];
      continue;
    }

    const current = merged[key];
    merged[key] = isPlainObject(current) && isPlainObject(value)
      ? deepMergeListingData(current, value)
      : value;
  }

  return merged as T;
}



/**
 * normalizePropertyAgency handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
function normalizeListingAgency(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === 'string') return value.trim() || null;
  if (isPlainObject(value) && typeof value.id === 'string') {
    return value.id !== 'unknown' ? value.id : null;
  }
  return undefined;
}



/**
 * normalizePropertyAgent handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
function normalizeListingAgent(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === 'string') return value.trim() || null;
  return undefined;
}



/**
 * resolveMergedListingData handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function resolveMergedListingData(id: string, patch: Partial<CreateListingInput> & Record<string, any>) {
  const current = await getListingById(id, { includeInactive: true });

  if (!current) {
    throw new Error('Property not found.');
  }

  const merged = deepMergeListingData(current as Record<string, any>, patch) as Partial<CreateListingInput> & Record<string, any>;

  const currentAgencyId = current.agency?.id && current.agency.id !== 'unknown' ? current.agency.id : null;
  merged.agency = patch.agency !== undefined ? normalizeListingAgency(patch.agency) : currentAgencyId;
  if ('listingOwner' in patch) {
    merged.listingOwner = normalizeListingAgent(patch.listingOwner);
  } else if ('listingAgentAccountId' in patch) {
    merged.listingOwner = normalizeListingAgent(patch.listingAgentAccountId);
  } else {
    merged.listingOwner = current.listingAgentId ?? null;
  }
  if (patch.owner !== undefined && patch.owners === undefined) {
    merged.owners = normalizeListingOwners(patch.owner);
  }
  delete (merged as Record<string, any>).owner;

  return merged;
}



// Persist the type-specific details and optional construction and road-access data.
export async function upsertDetailTable(listingId: string, type: ListingTypeValue, d: any) {
  const area = areaValueToSqm(d.area);
  if (type === PROPERTY_TYPE.HOUSE) {
    await prisma.listingHouse.upsert({
      where: { listingsId: listingId },
      create: {
        listingsId: listingId,
        bedrooms: d.bedrooms ?? 0,
        bathrooms: d.bathrooms ?? 0,
        floors: d.floors ?? 0,
        kitchens: d.kitchens ?? 0,
        livingRooms: d.livingRooms ?? 0,
        diningRooms: d.diningRooms ?? 0,
        carParkingSpots: d.carParkingSpots ?? 0,
        bikeParkingSpots: d.bikeParkingSpots ?? 0,
        furnished: false,
        area,
        facing: d.facing ?? '',
      },
      update: {
        bedrooms: d.bedrooms ?? 0,
        bathrooms: d.bathrooms ?? 0,
        floors: d.floors ?? 0,
        kitchens: d.kitchens ?? 0,
        livingRooms: d.livingRooms ?? 0,
        diningRooms: d.diningRooms ?? 0,
        carParkingSpots: d.carParkingSpots ?? 0,
        bikeParkingSpots: d.bikeParkingSpots ?? 0,
        area,
        facing: d.facing ?? '',
      },
    });
  } else if (type === PROPERTY_TYPE.APARTMENT) {
    const apartment = isPlainObject(d.apartmentDetails) ? d.apartmentDetails : {};
    const furnished = typeof apartment.furnishing === 'string'
      ? apartment.furnishing !== 'Unfurnished'
      : Boolean(d.furnished);
    await prisma.listingApartment.upsert({
      where: { listingsId: listingId },
      create: {
        listingsId: listingId,
        bedrooms: d.bedrooms ?? 0,
        bathrooms: d.bathrooms ?? 0,
        onFloor: apartment.onFloor ?? d.onFloor ?? 0,
        totalFloors: apartment.totalFloors ?? d.floors ?? 0,
        balconies: apartment.balconies ?? 0,
        lifts: apartment.lifts ?? 0,
        carParkingSpots: d.carParkingSpots ?? 0,
        bikeParkingSpots: d.bikeParkingSpots ?? 0,
        furnished,
        blockName: apartment.blockName ?? '',
        unitNumber: apartment.unitNumber ?? '',
        superArea: apartment.superArea ?? area,
        builtUpArea: apartment.builtUpArea ?? area,
        maintenanceFee: apartment.maintenanceFee ?? 0,
      },
      update: {
        bedrooms: d.bedrooms ?? 0,
        bathrooms: d.bathrooms ?? 0,
        onFloor: apartment.onFloor ?? d.onFloor ?? 0,
        totalFloors: apartment.totalFloors ?? d.floors ?? 0,
        balconies: apartment.balconies ?? 0,
        lifts: apartment.lifts ?? 0,
        carParkingSpots: d.carParkingSpots ?? 0,
        bikeParkingSpots: d.bikeParkingSpots ?? 0,
        furnished,
        blockName: apartment.blockName ?? '',
        unitNumber: apartment.unitNumber ?? '',
        superArea: apartment.superArea ?? area,
        builtUpArea: apartment.builtUpArea ?? area,
        maintenanceFee: apartment.maintenanceFee ?? 0,
      },
    });
  } else if (type === PROPERTY_TYPE.LAND) {
    const landDetails = isPlainObject(d.landDetails) ? d.landDetails : {};
    const landArea = landDetails.area ?? d.area;
    await prisma.propertyLandDetail.upsert({
      where: { listingsId: listingId },
      create: {
        listingsId: listingId,
        area: areaValueToSqm(landArea),
        facing: landDetails.facing ?? d.facing ?? '',
        plotShape: '',
        cornerPlot: false,
        waterAvailable: false,
        electricityAvailable: false,
        boundaryWall: false,
        frontage: landDetails.frontage ?? null,
        depth: landDetails.depth ?? null,
        usage: landDetails.usage ?? null,
        zoning: landDetails.zoning ?? null,
        topography: landDetails.topography ?? null,
        plots: d.plots ?? undefined,
      },
      update: {
        area: areaValueToSqm(landArea),
        facing: landDetails.facing ?? d.facing ?? '',
        frontage: landDetails.frontage ?? null,
        depth: landDetails.depth ?? null,
        usage: landDetails.usage ?? null,
        zoning: landDetails.zoning ?? null,
        topography: landDetails.topography ?? null,
        ...(d.plots !== undefined ? { plots: d.plots } : {}),
      },
    });
  } else if (type === PROPERTY_TYPE.COMMERCIAL) {
    await prisma.listingCommercial.upsert({
      where: { listingsId: listingId },
      create: {
        listingsId: listingId,
        floor: d.floors ?? 0,
        washrooms: d.bathrooms ?? 0,
        parkingSpots: d.carParkingSpots ?? 0,
        frontage: 0,
        usableArea: area,
        buildingType: '',
      },
      update: {
        floor: d.floors ?? 0,
        washrooms: d.bathrooms ?? 0,
        parkingSpots: d.carParkingSpots ?? 0,
        usableArea: area,
      },
    });
  }
  const construction = isPlainObject(d.construction) ? d.construction : {};
  if (construction.startedOn !== undefined || construction.endedOn !== undefined) {
    await prisma.listingConstructions.upsert({
      where: { listingId },
      create: {
        listingId,
        startedOn: construction.startedOn ?? null,
        startedOnType: construction.startedOnType ?? null,
        endedOn: construction.endedOn ?? null,
        endedOnType: construction.endedOnType ?? null,
      },
      update: {
        startedOn: construction.startedOn ?? null,
        startedOnType: construction.startedOnType ?? null,
        endedOn: construction.endedOn ?? null,
        endedOnType: construction.endedOnType ?? null,
      },
    });
  }
  if ((d.roadAccessDetails && typeof d.roadAccessDetails === 'object') || d.roadAccess != null) {
    const road = (d.roadAccessDetails && typeof d.roadAccessDetails === 'object' ? d.roadAccessDetails : { width: d.roadAccess }) as Record<string, any>;
    const roadRows = Array.isArray(road.rows) ? road.rows : Array.isArray(d.roadAccess) ? d.roadAccess : [road];
    await prisma.$transaction(async (transaction) => {
      await transaction.listingRoad.deleteMany({ where: { listingId } });
      const normalizedRows = roadRows.filter((row: any) => row && typeof row === 'object').map((row: Record<string, any>) => ({
        listingId,
        directionFromProperty: row.directionFromProperty ?? row.direction_from_property ?? null,
        type: row.type ?? null,
        width: row.width == null || row.width === '' ? null : Number(row.width),
      })).filter((row: Record<string, any>) => row.width != null || row.type != null || row.directionFromProperty != null);
      if (normalizedRows.length) await transaction.listingRoad.createMany({ data: normalizedRows });
    });
  }
}



/**
 * normalizePropertyImages handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
function normalizeListingImages(images: unknown): string[] {
  if (Array.isArray(images)) {
    return images.flatMap((image) => {
      if (typeof image === 'string' && image.trim()) return [image.trim()];
      if (image && typeof image === 'object' && !Array.isArray(image)) {
        const record = image as Record<string, unknown>;
        const url = typeof record.url === 'string' ? record.url : typeof record.resource === 'string' ? record.resource : '';
        return url.trim() ? [url.trim()] : [];
      }
      return [];
    });
  }

  if (typeof images === 'string') {
    return images
      .split(',')
      .map((image) => image.trim())
      .filter(Boolean);
  }

  if (images && typeof images === 'object') {
    return Object.values(images as Record<string, unknown>)
      .flatMap((value) => normalizeListingImages(value))
      .filter((image, index, self) => self.indexOf(image) === index);
  }

  return [];
}

// Convert form image URLs to the JSON shape stored on listings.media.
function normalizeListingMedia(images: unknown): Array<{ type: string; url: string; alt: string; meta?: unknown }> {
  if (Array.isArray(images)) {
    return images.flatMap((image) => {
      if (typeof image === 'string' && image.trim()) return [{ type: 'image', url: image.trim(), alt: '' }];
      if (!image || typeof image !== 'object' || Array.isArray(image)) return [];
      const record = image as Record<string, unknown>;
      const url = typeof record.url === 'string' ? record.url : typeof record.resource === 'string' ? record.resource : '';
      if (!url.trim()) return [];
      return [{ type: typeof record.type === 'string' ? record.type : 'image', url: url.trim(), alt: typeof record.alt === 'string' ? record.alt : '', ...(record.meta !== undefined ? { meta: record.meta } : {}) }];
    });
  }
  return normalizeListingImages(images).map((url) => ({ type: 'image', url, alt: '' }));
}



/**
 * normalizePropertyOwners handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
function normalizeListingOwners(owners: unknown): NonNullable<CreateListingInput['owners']> {
  const rawEntries = Array.isArray(owners)
    ? owners
    : owners && typeof owners === 'object'
      ? [owners]
      : [];

  return rawEntries
    .filter((owner): owner is Record<string, any> => Boolean(owner) && typeof owner === 'object' && !Array.isArray(owner))
    .map((owner) => ({
      ownerClientId: typeof owner.ownerClientId === 'string'
        ? owner.ownerClientId.trim()
        : typeof owner.id === 'string'
          ? owner.id.trim()
          : '',
      isPrimaryOwner: Boolean(owner.isPrimaryOwner ?? owner.isprimary),
      clientName: typeof owner.clientName === 'string' ? owner.clientName : undefined,
      clientEmail: typeof owner.clientEmail === 'string' ? owner.clientEmail : undefined,
      clientPhone: typeof owner.clientPhone === 'string' ? owner.clientPhone : undefined,
    }))
    .filter((owner) => owner.ownerClientId.length > 0) as NonNullable<CreateListingInput['owners']>;
}



// Replace listing media through the shared media service.
async function upsertMedia(propertyId: string, images: unknown) {
  await updateMedia(propertyId, images);
}



/**
 * replacePropertyOwners handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
async function replaceListingOwners(propertyId: string, owners: CreateListingInput['owners'] = []) {
  await replacePropertyOwnersByListingId(propertyId, normalizeListingOwners(owners));
}

// Replace a listing's feature identifiers using the normalized join table.
async function replaceListingFeatures(propertyId: string, features?: string[]) {
  if (features === undefined) return;
  const normalizedFeatures = [...new Set(features.map((feature) => feature.trim()).filter(Boolean))];
  const knownFeatures = await prisma.masterdataFeature.findMany({ where: { code: { in: normalizedFeatures } }, select: { code: true } });
  if (knownFeatures.length !== normalizedFeatures.length) throw new Error('Select features from the feature master data.');
  await prisma.listingFeature.deleteMany({ where: { listingId: propertyId } });
  if (normalizedFeatures.length) {
    await prisma.listingFeature.createMany({
      data: normalizedFeatures.map((feature) => ({ listingId: propertyId, feature })),
    });
  }
}

// Replace amenity references with codes that exist in amenity master data.
async function replaceListingAmenities(propertyId: string, amenities?: string[]) {
  if (amenities === undefined) return;
  const normalizedAmenities = [...new Set(amenities.map((amenity) => amenity.trim()).filter(Boolean))];
  const knownAmenities = await prisma.masterdataAmmenity.findMany({ where: { code: { in: normalizedAmenities } }, select: { code: true } });
  if (knownAmenities.length !== normalizedAmenities.length) throw new Error('Select amenities from the amenity master data.');
  await prisma.listingAmmenity.deleteMany({ where: { listingId: propertyId } });
  if (normalizedAmenities.length) {
    await prisma.listingAmmenity.createMany({
      data: normalizedAmenities.map((ammenityCode) => ({ listingId: propertyId, ammenityCode })),
    });
  }
}

/**
 * createProperty handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function createListingRecord(d: CreateListingInput & { creatorId?: string }): Promise<string> {
  try {
    const coreData = buildCoreData({ ...d, status: 'approved', isApproved: true });
    const created = await createListingRecordWithGeneratedSlug(coreData);
    const listingSlug = `${created.slug ?? ''}--${created.id}`;
    const listingOwnerId = (d.listingOwner ?? d.agent ?? d.agency)?.trim();
    if (listingOwnerId) await updateListingOwner(listingSlug, listingOwnerId);
    const listingPartyId = d.creatorId?.trim() || listingOwnerId;
    if (listingPartyId) await updateListingParty(listingSlug, listingPartyId);
    if (!created.slug) await prisma.listing.update({ where: { id: created.id }, data: { slug: created.id } });
    if (created.type) await upsertDetailTable(created.id, created.type, d);
    await upsertMedia(created.id, d.images ?? []);

    await replaceListingOwners(created.id, d.owners);
    await replaceListingFeatures(created.id, d.features);
    await replaceListingAmenities(created.id, d.amenities);

    return created.id;
  } catch (e) { throw new Error('Failed to create property.'); }
}



/**
 * addProperty handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function addListing(d: Omit<ExtractedListingData, 'embedding'>): Promise<string> {
  try {
    const { isListingPage: _, ...rest } = d as any;
    const coreData = buildCoreData({ ...rest, status: 'pending', isApproved: false });
    const created = await createListingRecordWithGeneratedSlug(coreData);
    const listingSlug = `${created.slug ?? ''}--${created.id}`;
    const listingOwnerId = (rest.listingOwner ?? rest.agent ?? rest.agency)?.trim();
    if (listingOwnerId) await updateListingOwner(listingSlug, listingOwnerId);
    const listingPartyId = (rest.creatorId ?? rest.createdById)?.trim() || listingOwnerId;
    if (listingPartyId) await updateListingParty(listingSlug, listingPartyId);
    if (!created.slug) await prisma.listing.update({ where: { id: created.id }, data: { slug: created.id } });
    if (created.type) await upsertDetailTable(created.id, created.type, rest);
    await upsertMedia(created.id, rest.images ?? []);
    await replaceListingFeatures(created.id, rest.features);
    await replaceListingAmenities(created.id, rest.amenities);
    return created.id;
  } catch (e) { throw new Error('Failed to add property.'); }
}



/**
 * updateProperty handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function updateListing(id: string, d: UpdateListingInput): Promise<void> {
  try {
    const merged = await resolveMergedListingData(id, d as Partial<CreateListingInput> & Record<string, any>);
    const coreData = buildCoreData(merged);
    await prisma.listing.update({ where: { id }, data: coreData as any });
    const representativeId = (merged.listingOwner ?? merged.agency)?.trim();
    if (representativeId) await updateListingOwner(`${merged.slug ?? ''}--${id}`, representativeId);
    else await prisma.listingsRepresentatives.deleteMany({ where: { listingId: id, role: 'listingOwner' } });
    await upsertDetailTable(id, mapTypeToEnum(merged.category), merged);
    if (merged.images !== undefined) await upsertMedia(id, merged.images ?? []);
    await replaceListingOwners(id, merged.owners);
    await replaceListingFeatures(id, merged.features);
    await replaceListingAmenities(id, merged.amenities);
  } catch (e) { throw new Error('Failed to update property.'); }
}



/**
 * updatePropertyWithExtractedData handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function updateListingWithExtractedData(id: string, d: ExtractedListingData): Promise<void> {
  const { isListingPage: _, ...rest } = d as any;
  return updateListing(id, rest);
}



/**
 * updatePropertyImages handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function updateListingImages(id: string, images: string[]): Promise<void> {
  try {
    await upsertMedia(id, images);
  } catch (e) { throw new Error('Failed to update images.'); }
}
