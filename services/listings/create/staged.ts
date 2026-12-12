import { prisma } from '@neup/core/database/prisma';
import { ListingBaseTypeSchema, ListingPurposeSchema, ListingUsageTypeSchema } from '@/types/listing';
import { mapPurposeToEnum, mapTypeToEnum } from '@/inapp/database/adapters';
import { listingSlugWhere } from '@/services/listings/slug';

const sectionNames = ['media', 'propertySpecifics', 'details_construction', 'details_spacings', 'road_access', 'location', 'pricing', 'owners', 'documents', 'listing-profile', 'titile_description'] as const;
export type ListingDraftSection = typeof sectionNames[number];

// Create an owned, incomplete listing row and return its public slug--id identifier.
export async function createStagedListing(input: { accountId: string; purpose: unknown; type: unknown; category: unknown }) {
  const purpose = ListingPurposeSchema.parse(input.purpose);
  const category = ListingBaseTypeSchema.parse(input.category);
  const type = ListingUsageTypeSchema.parse(input.type);
  const slug = '';
  const listing = await prisma.$transaction(async (transaction) => {
    const created = await transaction.listing.create({
      data: { slug, purpose: mapPurposeToEnum(purpose), type: mapTypeToEnum(category), status: 'AWAITING_CREATION', isApproved: false, details: { types: [type] } },
      select: { id: true, slug: true },
    });
    await transaction.listingsRepresentatives.createMany({ data: [
      { listingId: created.id, representativeId: input.accountId, role: 'listingOwner' },
      { listingId: created.id, representativeId: input.accountId, role: 'listingParty' },
    ] });
    return created;
  });
  return { slug: listing.slug?.trim() ? `${listing.slug.trim()}--${listing.id}` : listing.id };
}

// Save one named section to an owned listing that is still being created.
export async function saveStagedListingSection(input: { slug: string; accountId: string; section: string; data: unknown }) {
  if (!sectionNames.includes(input.section as ListingDraftSection)) throw Object.assign(new Error('Unsupported listing section.'), { code: 'invalid_section', status: 400 });
  const identity = listingSlugWhere(input.slug);
  if (!identity) throw Object.assign(new Error('A canonical slug--id listing identifier is required.'), { code: 'invalid_slug', status: 400 });
  if (!input.data || typeof input.data !== 'object' || Array.isArray(input.data)) throw Object.assign(new Error('Section data must be an object.'), { code: 'invalid_data', status: 400 });
  const listing = await prisma.listing.findFirst({
    where: {
      ...identity,
      AND: [{ OR: [
        { status: 'AWAITING_CREATION' },
        { status: 'PENDING', changes: { some: { accountId: input.accountId, status: 'creation_draft', isApproved: null } } },
      ] }],
      representatives: { some: { representativeId: input.accountId, role: { in: ['listingOwner', 'listingParty'] } } },
    },
    select: { id: true, details: true },
  });
  if (!listing) throw Object.assign(new Error('Owned listing draft was not found.'), { code: 'listing_not_found', status: 404 });
  const data = input.data as Record<string, unknown>;
  const details = listing.details && typeof listing.details === 'object' && !Array.isArray(listing.details) ? listing.details as Record<string, unknown> : {};
  switch (input.section as ListingDraftSection) {
    case 'media': {
      const media = Array.isArray(data.media) ? data.media : data.images;
      if (!Array.isArray(media)) throw Object.assign(new Error('Provide media as an array.'), { code: 'invalid_media', status: 400 });
      const normalizedMedia = media.map((item) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) throw Object.assign(new Error('Each media item must be an object.'), { code: 'invalid_media', status: 400 });
        const entry = item as Record<string, unknown>;
        const resource = typeof entry.resource === 'string' ? entry.resource.trim() : typeof entry.url === 'string' ? entry.url.trim() : '';
        if (!isApprovedMediaUrl(resource)) throw Object.assign(new Error('Every media URL must use an approved media host.'), { code: 'invalid_media_url', status: 400 });
        return { type: typeof entry.type === 'string' ? entry.type : 'image', meta: entry.meta ?? {}, url: resource, alt: typeof entry.alt === 'string' ? entry.alt : '' };
      });
      await prisma.listing.update({ where: { id: listing.id }, data: { media: normalizedMedia as never } });
      break;
    }
    case 'propertySpecifics':
    case 'details_construction':
      await prisma.listing.update({ where: { id: listing.id }, data: {
        ...(typeof data.subType === 'string' ? { subType: data.subType } : {}),
        details: { ...details, ...(data.details && typeof data.details === 'object' ? data.details as object : Object.fromEntries(Object.entries(data).filter(([key]) => key !== 'subType'))) } as never,
      } });
      break;
    case 'owners':
    case 'documents':
    case 'listing-profile':
      await prisma.listing.update({ where: { id: listing.id }, data: { details: { ...details, ...data } as never } });
      break;
    case 'details_spacings':
      await prisma.listing.update({ where: { id: listing.id }, data: { distancing: data.spacings && typeof data.spacings === 'object' ? data.spacings as never : data as never } });
      break;
    case 'road_access': {
      const width = typeof data.width === 'number' ? data.width : null;
      const type = typeof data.type === 'string' ? data.type : null;
      const directionFromProperty = typeof data.directionFromProperty === 'string' ? data.directionFromProperty : null;
      await prisma.listingRoadDetail.deleteMany({ where: { listingsId: listing.id } });
      if (width !== null || type || directionFromProperty) await prisma.listingRoadDetail.create({ data: { listingsId: listing.id, width, type, directionFromProperty } });
      break;
    }
    case 'location': {
      const locationId = typeof data.id === 'string' ? data.id : typeof data.locationId === 'string' ? data.locationId : null;
      const geo = data.geo && typeof data.geo === 'object' ? data.geo as Record<string, unknown> : {};
      const latitude = geo.latitude;
      const longitude = geo.longitude;
      if (!locationId) throw Object.assign(new Error('Provide a location id.'), { code: 'invalid_location', status: 400 });
      await prisma.listing.update({ where: { id: listing.id }, data: {
        location: locationId,
        ...(typeof latitude === 'number' && typeof longitude === 'number' ? { geoLocation: `${latitude},${longitude}`.slice(0, 63) } : {}),
        ...(data.structured && typeof data.structured === 'object' ? { details: { ...details, structuredLocation: data.structured } as never } : {}),
      } });
      break;
    }
    case 'pricing': {
      const listed = typeof data.listed === 'number' ? data.listed : typeof data.price === 'number' ? data.price : undefined;
      await prisma.listing.update({ where: { id: listing.id }, data: {
        ...(listed !== undefined ? { priceListed: listed } : {}),
        ...(typeof data.priceCurrency === 'string' ? { priceCurrency: data.priceCurrency } : {}),
        ...(typeof data.basis === 'string' ? { priceBasis: data.basis as never } : {}),
        details: { ...details, pricing: data } as never,
      } });
      break;
    }
    case 'titile_description':
      await prisma.listing.update({ where: { id: listing.id }, data: {
        ...(typeof data.title === 'string' ? { title: data.title } : {}),
        ...(typeof data.description === 'string' ? { description: data.description } : {}),
      } });
      break;
  }
  return { slug: input.slug, section: input.section };
}

// Restrict staged media to the approved HTTPS hosts used by listing uploads.
function isApprovedMediaUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname === 'lalpurjanepal.com.np' || url.hostname === 'neupgroup.com' || url.hostname.endsWith('.neupgroup.com'));
  } catch {
    return false;
  }
}
