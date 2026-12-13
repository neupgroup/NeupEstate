import type { CreateListingFormValues, ListingCreationPayload } from '@/types/listing';
import { CreateListingSchema, ListingCreationPayloadSchema } from '@/types/listing';
import { prisma } from '@neup/core/database/prisma';
import { parseListingSlugId } from '@/services/listings/slug';
import { requestListingChange } from '@/services/listings/review';
import { saveStagedListingPayload, saveStagedListingSection } from '@/services/listings/create/staged';
import {
  createListingDraftRequest,
  editUncreatedListingDraftRequest,
  getCanvasListing,
  saveCanvasPayload,
  submitListingCreation,
} from '@/services/listings/canvas';

export type ListingCreationContext = {
  actorAccountId: string;
  workingProfileId?: string | null;
  stagedListingSlug?: string | null;
};

export {
  createListingDraftRequest,
  editUncreatedListingDraftRequest,
  submitListingCreation,
  saveStagedListingPayload,
  saveStagedListingSection,
};

// Convert the shared section-based mobile/web payload into the validated listing form and submit it to the existing review workflow.
export async function createListing(payload: ListingCreationPayload, context: ListingCreationContext) {
  const sections = ListingCreationPayloadSchema.parse(payload);
  let stagedListingId: string | undefined;
  if (context.stagedListingSlug) {
    const staged = await getCanvasListing({ slug: context.stagedListingSlug, accountId: context.actorAccountId });
    stagedListingId = staged.id;
    await saveCanvasPayload({ listingId: staged.id, accountId: context.actorAccountId }, sections);
  }
  const details = sections.specifics ?? sections.propertySpecifics ?? {};
  const spacings = sections.spacings;
  const spacingCount = (...keys: string[]) => {
    const value = keys.map((key) => spacings[key]).find((entry) => typeof entry === 'number');
    return typeof value === 'number' ? value : undefined;
  };
  const landDetails = isRecord(details.landDetails) ? details.landDetails : {};
  const apartmentDetails = isRecord(details.apartmentDetails) ? details.apartmentDetails : {};
  const roadAccessDetails = Array.isArray(sections.roadAccess)
    ? sections.roadAccess[0] ?? {}
    : { ...sections.roadAccess, ...(sections.roadAccess.width !== undefined ? { width: sections.roadAccess.width } : {}) };
  const roadAccessFormDetails = { ...roadAccessDetails, rows: Array.isArray(sections.roadAccess) ? sections.roadAccess : [roadAccessDetails] };
  const construction = sections.construction;
  const constructionEndDate = construction?.endedOn == null ? undefined : constructionDateForForm(construction.endedOn, construction.endedOnType);
  const representative = sections.representative?.find((entry) => entry.role === 'listingSubParty');
  const roadAccessPayload = Array.isArray(sections.roadAccess) ? sections.roadAccess : Object.keys(sections.roadAccess).length ? [sections.roadAccess] : [];
  const constructionStarted = construction?.startedOn == null ? undefined : constructionDateForForm(construction.startedOn, construction.startedOnType);
  const formCandidate = {
    ...details,
    ...(constructionStarted ? { buildStart: Number(constructionStarted.replaceAll('-', '')) } : {}),
    ...(constructionEndDate ? { buildCompleted: constructionEndDate } : {}),
    ...(sections.earnings ? { earnings: sections.earnings } : {}),
    ...(sections.publishing?.isPrivate !== undefined ? { isPrivate: sections.publishing.isPrivate } : {}),
    ...(sections.publishing?.showMap !== undefined ? { showMap: sections.publishing.showMap } : {}),
    ...(sections.publishing?.showOwnerInformation !== undefined ? { showOwnerInformation: sections.publishing.showOwnerInformation } : {}),
    ...(typeof details.subType === 'string' ? { subType: details.subType } : {}),
    ...spacings,
    bedrooms: spacingCount('bedroom', 'bedrooms') ?? 0,
    bathrooms: spacingCount('bathroom', 'bathrooms') ?? 0,
    kitchens: spacingCount('kitchen', 'kitchens'),
    diningRooms: spacingCount('dining', 'diningRooms'),
    livingRooms: spacingCount('livingRoom', 'livingRooms'),
    attachedBathrooms: spacingCount('bedroom.attachedBathroom', 'attachedBathrooms'),
    poojaRooms: spacingCount('poojaRoom', 'poojaRooms'),
    studyRooms: spacingCount('studyRoom', 'studyRooms'),
    storeRooms: spacingCount('storeRoom', 'storeRooms'),
    distancing: spacings,
    title: sections.listingCopy.title,
    description: sections.listingCopy.description,
    purpose: sections.basics.purpose,
    soldOn: sections.soldOn,
    category: sections.basics.type === 'Space' ? 'Commercial Space' : sections.basics.type,
    types: sections.basics.nature,
    images: sections.media.map(({ resource }) => resource),
    locationId: sections.location.id,
    ...(sections.location.geo ? { latitude: sections.location.geo.latitude, longitude: sections.location.geo.longitude } : {}),
    ...(sections.location.structured ? { structuredLocation: sections.location.structured } : {}),
    ...(Object.keys(landDetails).length ? { landDetails } : {}),
    ...(Object.keys(apartmentDetails).length ? { apartmentDetails } : {}),
    ...(roadAccessPayload.length ? { roadAccess: roadAccessPayload, roadAccessDetails: roadAccessFormDetails } : {}),
    ...(Object.keys(sections.pricing).length ? { pricing: sections.pricing } : {}),
    ...(sections.owner?.owners ? { owners: sections.owner.owners } : {}),
    ...(sections.documents ? { documents: sections.documents } : {}),
    ...(representative ? { listingAgentAccountId: representative.accountId } : {}),
    ...(sections.publishing?.isPrivate !== undefined ? { isPrivate: sections.publishing.isPrivate } : {}),
    ...(sections.publishing?.showMap !== undefined ? { showMap: sections.publishing.showMap } : {}),
    ...(sections.publishing?.showOwnerInformation !== undefined ? { showOwnerInformation: sections.publishing.showOwnerInformation } : {}),
    ...(sections.features.length ? { features: sections.features } : {}),
    ...(construction ? { construction: {
      ...(construction.startedOn !== undefined ? { startedOn: construction.startedOn, startedOnType: construction.startedOnType } : {}),
      ...(construction.endedOn !== undefined ? { endedOn: construction.endedOn, endedOnType: construction.endedOnType } : {}),
    } } : {}),
  };
  const listing = CreateListingSchema.parse(formCandidate);
  const result = await submitListingCreation(listing as CreateListingFormValues, context, stagedListingId);
  const media = sections.media.map(({ type, meta, resource, alt }) => ({ type, meta, url: resource, alt: alt ?? '' }));
  await prisma.listing.update({ where: { id: result.propertyId }, data: { media: media as never } });
  const creationRequest = await prisma.listingChange.findUnique({ where: { id: result.requestId }, select: { data: true } });
  if (creationRequest?.data && typeof creationRequest.data === 'object' && !Array.isArray(creationRequest.data)) {
    await prisma.listingChange.update({ where: { id: result.requestId }, data: { data: { ...(creationRequest.data as Record<string, unknown>), images: media } as never } });
  }
  return { requestId: result.requestId };
}

// Convert a construction date with known precision to the legacy form's ISO date input.
function constructionDateForForm(value: string | number, type?: 'YYYY' | 'YYYYMM' | 'YYYYMMDD'): string {
  const digits = String(value).replaceAll('-', '');
  const precision = type ?? (digits.length === 4 ? 'YYYY' : digits.length === 6 ? 'YYYYMM' : 'YYYYMMDD');
  if (precision === 'YYYY') return `${digits.slice(0, 4)}-01-01`;
  if (precision === 'YYYYMM') return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-01`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
}

// Check whether a section value is a plain object before mapping its fields.
function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}
export {
  addListing,
  createListingRecord,
  updateListing as updateListingRecord,
  updateListingImages,
  updateListingWithExtractedData,
} from '@/services/listings/_07_persistence';

type CreationContext = {
  actorId: string;
  postingAgencyId?: string | null;
  workingProfileId?: string | null;
};

type ListingCreationInput = CreationContext & { data: CreateListingFormValues };
type ListingUpdateInput = { slug: string; accountId: string; data: Record<string, unknown> };

const CATEGORIES = {
  house: ['House', 'Bungalow', 'Villa', 'Multiplex'],
  land: ['Land'],
  apartment: ['Apartment', 'Penthouse', 'Flat'],
} as const;

// Validate that the submitted creation form belongs to the requested listing category family.
function requireCreationCategory(data: CreateListingFormValues, category: keyof typeof CATEGORIES): void {
  if (!(CATEGORIES[category] as readonly string[]).includes(data.category)) {
    throw new Error(`This operation only creates ${category} listings.`);
  }
}

// Create a house family listing and send it to the existing review workflow.
export async function requestHouseListingCreation(input: ListingCreationInput) {
  requireCreationCategory(input.data, 'house');
  return createListingDraftRequest(input);
}

// Create a land listing and send it to the existing review workflow.
export async function requestLandListingCreation(input: ListingCreationInput) {
  requireCreationCategory(input.data, 'land');
  return createListingDraftRequest(input);
}

// Create an apartment family listing and send it to the existing review workflow.
export async function requestApartmentListingCreation(input: ListingCreationInput) {
  requireCreationCategory(input.data, 'apartment');
  return createListingDraftRequest(input);
}

// Verify that an approved listing's stored database category matches the requested update operation.
async function requireUpdateCategory(slug: string, category: keyof typeof CATEGORIES): Promise<void> {
  const parsedSlug = parseListingSlugId(slug);
  if (!parsedSlug) throw new Error('A valid listing slug--id value is required.');
  const listing = await prisma.listing.findFirst({
    where: { id: parsedSlug.id, slug: parsedSlug.slug },
    select: { type: true },
  });
  const expectedType = category === 'house' ? 'HOUSE' : category === 'land' ? 'LAND' : 'APARTMENT';
  if (!listing || listing.type !== expectedType) throw new Error(`This operation only updates ${category} listings.`);
}

// Save a house listing change request for review.
export async function requestHouseListingUpdate(input: ListingUpdateInput) {
  await requireUpdateCategory(input.slug, 'house');
  return requestListingChange(input);
}

// Save a land listing change request for review.
export async function requestLandListingUpdate(input: ListingUpdateInput) {
  await requireUpdateCategory(input.slug, 'land');
  return requestListingChange(input);
}

// Save an apartment listing change request for review.
export async function requestApartmentListingUpdate(input: ListingUpdateInput) {
  await requireUpdateCategory(input.slug, 'apartment');
  return requestListingChange(input);
}

export type { CreateListingContext, CreateListingResult } from '@/services/listings/canvas';
