import type { CreateListingFormValues } from '@/types/listing';
import { prisma } from '@neup/core/database/prisma';
import { parseListingSlugId } from '@/services/listings/slug';
import {
  addListingCreationInfo,
  createListingDraftRequest,
  editUncreatedListingDraftRequest,
  submitListingCreation,
  updateGuidedListingCreation,
} from '@/services/listings/create/addinfo';
import { handleGuidedListingCreation } from '@/services/listings/create/guide';
import { getListingCreationRequirements, initializeListingCreation } from '@/services/listings/create/initialize';
import { requestListingChange } from '@/services/listings/review';

export {
  addListingCreationInfo,
  createListingDraftRequest,
  editUncreatedListingDraftRequest,
  getListingCreationRequirements,
  handleGuidedListingCreation,
  initializeListingCreation,
  submitListingCreation,
  updateGuidedListingCreation,
};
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

export type { CreateListingContext, CreateListingResult } from '@/services/listings/create/addinfo';
export type { ListingCreationInitialization, ListingCreationRequirement, ListingCreationStep } from '@/services/listings/create/initialize';
