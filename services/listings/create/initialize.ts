import { prisma } from '@neup/core/database/prisma';
import { resolveListingCreateContext } from '@/services/listings/create/context';
import { firstPositivePrice } from '@/services/listings/action-helpers';

export type ListingCreationInitialization = {
  creationId: string;
  stage: 'initialized' | 'collecting' | 'ready_for_review';
  step: 1 | 2 | 3 | 4 | 5;
  type: string | null;
  purpose: string | null;
  required: ListingCreationRequirement[];
};

export type ListingCreationRequirement = {
  key: string;
  type: 'string' | 'number' | 'boolean' | 'enum' | 'object' | 'array';
  options?: string[];
};

const PURPOSE_OPTIONS = ['Sale', 'Rent', 'Lease', 'Exchange'];
const CATEGORY_OPTIONS = ['House', 'Bungalow', 'Villa', 'Multiplex', 'Land', 'Apartment', 'Penthouse', 'Commercial Space', 'Shop Space', 'Flat'];
const PROPERTY_NATURE_OPTIONS = ['Residential', 'Semi-Commercial', 'Commercial', 'Industrial', 'Agricultural'];
const FACING_OPTIONS = ['North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West'];

// Build the Step 2 fields shown by the full listing creation form for the selected category.
function getPropertySpecificRequirements(category: string): ListingCreationRequirement[] {
  const categoryName = category.toLowerCase();
  const houseCategories = ['house', 'bungalow', 'villa', 'multiplex'];
  const dualAreaCategories = [...houseCategories, 'commercial space', 'shop space', 'flat'];
  const requirements: ListingCreationRequirement[] = [];

  if (dualAreaCategories.includes(categoryName)) {
    requirements.push(
      { key: 'area', type: 'object' },
      { key: 'landDetails.area', type: 'object' },
      { key: 'facing', type: 'enum', options: FACING_OPTIONS },
      { key: 'landDetails.facing', type: 'enum', options: FACING_OPTIONS },
    );
  } else if (categoryName === 'land') {
    requirements.push(
      { key: 'landDetails.area', type: 'object' },
      { key: 'landDetails.facing', type: 'enum', options: FACING_OPTIONS },
      { key: 'landDetails.frontage', type: 'number' },
      { key: 'landDetails.depth', type: 'number' },
      { key: 'landDetails.usage', type: 'enum', options: ['Vacant', 'Developed', 'Under-Construction'] },
      { key: 'landDetails.zoning', type: 'enum', options: ['Residential', 'Commercial', 'Industrial', 'Agricultural'] },
      { key: 'landDetails.topography', type: 'enum', options: ['Flat', 'Hilly', 'Sloped'] },
    );
  } else if (['apartment', 'penthouse'].includes(categoryName)) {
    requirements.push(
      { key: 'area', type: 'object' },
      { key: 'facing', type: 'enum', options: FACING_OPTIONS },
      { key: 'apartmentDetails.onFloor', type: 'number' },
    );
  }

  if (houseCategories.includes(categoryName) || ['commercial space', 'shop space', 'flat', 'apartment', 'penthouse'].includes(categoryName)) {
    requirements.push(
      { key: 'floors', type: 'number' },
      { key: 'buildStart', type: 'number' },
      { key: 'buildCompleted', type: 'number' },
      { key: 'roadAccess', type: 'number' },
      { key: 'apartmentDetails.furnishing', type: 'enum', options: ['Furnished', 'Semi-Furnished', 'Unfurnished'] },
    );
  } else if (categoryName === 'land') {
    requirements.push({ key: 'roadAccess', type: 'number' });
  }

  return requirements;
}

// Determine the current guided step from the saved values so API clients can render consistent progress.
export function getListingCreationStep(data: Record<string, unknown>): 1 | 2 | 3 | 4 | 5 {
  const savedStep = Number(data._guidedStep);
  if (savedStep >= 1 && savedStep <= 5) return savedStep as 1 | 2 | 3 | 4 | 5;
  if (typeof data.purpose !== 'string' || typeof data.category !== 'string' || !Array.isArray(data.types) || data.types.length === 0) return 1;
  if (!data.locationId) return 3;
  return typeof data.title === 'string' && typeof data.description === 'string' ? 5 : 4;
}

// Describe the minimum next fields using the same listing vocabulary and enums as the form schema.
export function getListingCreationRequirements(data: Record<string, unknown>): ListingCreationRequirement[] {
  const step = getListingCreationStep(data);
  if (step === 1) {
    const requirements: ListingCreationRequirement[] = [
      { key: 'purpose', type: 'enum', options: PURPOSE_OPTIONS },
      { key: 'type', type: 'enum', options: CATEGORY_OPTIONS },
      { key: 'types', type: 'array', options: PROPERTY_NATURE_OPTIONS },
    ];
    return requirements.filter(({ key }) => key === 'type' ? typeof data.category !== 'string' : key === 'types' ? !Array.isArray(data.types) || data.types.length === 0 : typeof data.purpose !== 'string');
  }
  if (step === 2) return getPropertySpecificRequirements(String(data.category)).filter(({ key }) => {
    const value = key.split('.').reduce<unknown>((current, part) =>
      current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, data);
    return value === undefined || value === null || value === '' || (typeof value === 'object' && Object.keys(value as Record<string, unknown>).length === 0);
  }) as ListingCreationRequirement[];
  if (step === 3) return [{ key: 'location', type: 'string' }];
  if (step === 5) return ([
    { key: 'title', type: 'string' },
    { key: 'description', type: 'string' },
  ] as ListingCreationRequirement[]).filter(({ key }) => typeof data[key] !== 'string' || !(data[key] as string).trim());

  const requirements: ListingCreationRequirement[] = [];

  const category = String(data.category).toLowerCase();
  if (category === 'house' || category === 'bungalow' || category === 'villa' || category === 'multiplex') {
    requirements.push(
      { key: 'bedrooms', type: 'number' },
      { key: 'bathrooms', type: 'number' },
    );
  } else if (category === 'apartment' || category === 'flat' || category === 'penthouse') {
    requirements.push(
      { key: 'bedrooms', type: 'number' },
      { key: 'bathrooms', type: 'number' },
    );
  }

  const pricing = data.pricing && typeof data.pricing === 'object' ? data.pricing as Record<string, unknown> : {};
  if (!pricing.basis) {
    const purpose = String(data.purpose).toLowerCase();
    const category = String(data.category).toLowerCase();
    const options = category === 'land'
      ? purpose === 'rent' || purpose === 'lease'
        ? ['land-rent-unit', 'land-rent-flat', 'land-rent-monthly', 'land-rent-annual-flat']
        : ['land-sale-unit', 'land-sale-flat', 'land-sale-per-aana', 'land-sale-per-ropani', 'land-sale-per-sqft']
      : purpose === 'rent' || purpose === 'lease'
        ? ['house-rent', 'house-rent-monthly', 'house-rent-annual', 'apartment-rent', 'apartment-rent-monthly', 'apartment-rent-annual']
        : ['house-sale-flat', 'apartment-sale-flat', 'flat-price'];
    requirements.push({ key: 'pricing.basis', type: 'enum', options });
  }
  const displayMode = pricing.priceDisplayMode ?? 'show-price';
  if (displayMode !== 'price-on-call' && displayMode !== 'offer-yours-first' && firstPositivePrice(pricing as never) <= 0) {
    requirements.push({ key: 'pricing.listed', type: 'object' });
  }
  return requirements.filter(({ key }) => {
    const value = key.split('.').reduce<unknown>((current, part) =>
      current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, data);
    if (value === undefined || value === null || value === '') return true;
    if (Array.isArray(value)) return value.length === 0;
    if (typeof value === 'object') return Object.keys(value as Record<string, unknown>).length === 0;
    return false;
  });
}

// Create the actor's initial listing change row and return the first guided-form stage.
export async function initializeListingCreation(input: {
  actorAccountId: string;
  workingProfileId?: string | null;
}): Promise<ListingCreationInitialization> {
  const postingContext = await resolveListingCreateContext({
    actorAccountId: input.actorAccountId,
    requestedWorkingProfileId: input.workingProfileId,
  });
  const data = {
    stage: 'initialized',
    _guidedStep: 1,
    purpose: null,
    category: null,
    types: [],
    createdById: postingContext.createdById,
    createdForId: postingContext.createdForId,
    workingProfileId: postingContext.workingProfileId,
    postingAgencyId: postingContext.postingAgencyId,
    transferToId: postingContext.transferToId,
    workingProfileType: postingContext.profileType,
  };
  const creation = await prisma.listingChange.create({
    data: {
      accountId: input.actorAccountId,
      propertyId: null,
      status: 'creation_draft',
      isApproved: null,
      createdById: postingContext.createdById,
      createdForId: postingContext.createdForId,
      workingProfileId: postingContext.workingProfileId,
      data,
      modifiedOn: new Date(),
    },
    select: { id: true },
  });

  return {
    creationId: creation.id,
    stage: 'initialized',
    step: 1,
    type: null,
    purpose: null,
    required: getListingCreationRequirements(data),
  };
}
