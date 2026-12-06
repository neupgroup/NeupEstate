import { prisma } from '@neup/core/database/prisma';
import { resolveListingCreateContext } from '@/services/listings/create/context';
import { createListingShell } from '@/services/listings/create/_listingShell';
import { firstPositivePrice } from '@/services/listings/action-helpers';

export type ListingCreationInitialization = {
  creationId: string;
  stage: 'initialized' | 'collecting' | 'ready_for_review';
  step: 1 | 2 | 3 | 4 | 5 | 6;
  type: string | null;
  purpose: string | null;
  required: ListingCreationRequirement[];
};

export type ListingCreationValueType = 'string' | 'boolean' | 'date' | 'date.yyyy' | 'date.yyyymm' | 'date.yyyymmdd' | 'datetime' | 'enum' | 'object' | 'array' | `int(${number})` | `decimal(${number},${number})`;

export type ListingCreationRequirement = {
  key: string;
  fieldCode?: string;
  title?: string;
  section?: string;
  unit?: string;
  format?: string;
  value?: unknown;
  type: ListingCreationValueType;
  options?: string[];
};

const PURPOSE_OPTIONS = ['Sale', 'Rent', 'Lease', 'Exchange'];
const CATEGORY_OPTIONS = ['House', 'Bungalow', 'Villa', 'Multiplex', 'Land', 'Apartment', 'Penthouse', 'Commercial Space', 'Shop Space', 'Flat'];
const PROPERTY_NATURE_OPTIONS = ['Residential', 'Semi-Commercial', 'Commercial', 'Industrial', 'Agricultural'];
const FACING_OPTIONS = ['North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West'];

// Add stable client-facing field IDs, labels, sections, and current values to API field definitions.
function describeRequirements(requirements: ListingCreationRequirement[], data: Record<string, unknown>): ListingCreationRequirement[] {
  const houseCategories = ['house', 'bungalow', 'villa', 'multiplex'];
  return requirements.map((requirement) => {
    const { key } = requirement;
    const isHouse = houseCategories.includes(String(data.category).toLowerCase());
    const isApartment = ['apartment', 'penthouse'].includes(String(data.category).toLowerCase());
    const metadata: Record<string, { fieldCode: string; title: string; section?: string; unit?: string; format?: string; type?: ListingCreationRequirement['type'] }> = {
      area: { fieldCode: isHouse ? 'houseArea' : isApartment ? 'apartmentArea' : 'propertyArea', title: isHouse ? 'House Built Up Area (sq ft)' : isApartment ? 'Apartment Area (sq ft)' : 'Property Area (sq ft)', section: 'Property Areas', unit: 'sq ft', type: 'decimal(10,2)' },
      'landDetails.area': { fieldCode: 'landArea', title: 'Land Area (sq ft)', section: 'Property Areas', unit: 'sq ft', type: 'decimal(10,2)' },
      facing: { fieldCode: isHouse ? 'houseFacing' : isApartment ? 'apartmentFacing' : 'propertyFacing', title: isHouse ? 'House Facing Direction' : isApartment ? 'Apartment Facing Direction' : 'Property Facing Direction', section: 'Facing Direction', type: 'enum' },
      'landDetails.facing': { fieldCode: 'landFacing', title: 'Land Facing Direction', section: 'Facing Direction', type: 'enum' },
      floors: { fieldCode: 'floors', title: 'Number of Floors', section: 'Construction', type: 'int(2)' },
      buildStart: { fieldCode: 'buildingStarted', title: 'Building Construction Started At', section: 'Construction', type: 'date.yyyy' },
      buildCompleted: { fieldCode: 'buildingCompleted', title: 'Building Construction Ended At', section: 'Construction', format: 'YYYY-MM-DD', type: 'string' },
      roadAccess: { fieldCode: 'roadAccess', title: 'Road Access Width (m)', section: 'Access', unit: 'm', type: 'decimal(10,2)' },
      roadType: { fieldCode: 'roadType', title: 'Road Type', section: 'Access', type: 'enum' },
      'landDetails.frontage': { fieldCode: 'landFrontage', title: 'Land Frontage (ft)', section: 'Land Details', unit: 'ft', type: 'decimal(10,2)' },
      'landDetails.depth': { fieldCode: 'landDepth', title: 'Land Depth (ft)', section: 'Land Details', unit: 'ft', type: 'decimal(10,2)' },
      'landDetails.usage': { fieldCode: 'landUsage', title: 'Land Usage', section: 'Land Details', type: 'enum' },
      'landDetails.zoning': { fieldCode: 'landZoning', title: 'Land Zoning', section: 'Land Details', type: 'enum' },
      'landDetails.topography': { fieldCode: 'landTopography', title: 'Land Topography', section: 'Land Details', type: 'enum' },
      'apartmentDetails.furnishing': { fieldCode: 'furnishing', title: 'Furnishing', section: 'Construction', type: 'enum' },
      'apartmentDetails.onFloor': { fieldCode: 'onFloor', title: 'On Floor Number', section: 'Construction', type: 'int(2)' },
      bedrooms: { fieldCode: 'bedrooms', title: 'Bedrooms', section: 'Rooms', type: 'int(2)' },
      bathrooms: { fieldCode: 'bathrooms', title: 'Bathrooms', section: 'Rooms', type: 'int(2)' },
      purpose: { fieldCode: 'purpose', title: 'I want to', section: 'Basic Information', type: 'enum' },
      type: { fieldCode: 'propertyType', title: 'Property Type', section: 'Basic Information', type: 'enum' },
      types: { fieldCode: 'propertyNature', title: 'Property Nature', section: 'Basic Information', type: 'array' },
      'pricing.basis': { fieldCode: 'priceBasis', title: 'Price Basis', section: 'Pricing', type: 'enum' },
      'pricing.listed': { fieldCode: 'askingPrice', title: 'Asking Price', section: 'Pricing', type: 'decimal(14,2)' },
      'pricing.priceCurrency': { fieldCode: 'priceCurrency', title: 'Currency', section: 'Pricing', type: 'enum' },
      location: { fieldCode: 'location', title: 'Location', section: 'Location', type: 'string' },
      title: { fieldCode: 'title', title: 'Listing Title', section: 'Listing Copy', type: 'string' },
      description: { fieldCode: 'description', title: 'Description', section: 'Listing Copy', type: 'string' },
    };
    let value = key.split('.').reduce<unknown>((current, part) =>
      current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, data);
    if ((key === 'area' || key === 'landDetails.area') && value && typeof value === 'object') {
      value = (value as Record<string, unknown>).sqft ?? null;
    }
    if (key === 'buildCompleted' && typeof value === 'number') {
      const digits = String(value);
      value = digits.length === 8 ? `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}` : digits;
    }
    const fallbackField = key.split('.').pop() ?? key;
    const fallbackCode = fallbackField.replace(/[^A-Za-z0-9_]/g, '');
    const fallbackTitle = fallbackField.replace(/[._-]+/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase());
    return { ...requirement, ...(metadata[key] ?? { fieldCode: fallbackCode, title: fallbackTitle }), value: value ?? null };
  });
}

// Build the Step 2 fields shown by the full listing creation form for the selected category.
function getPropertySpecificRequirements(category: string): ListingCreationRequirement[] {
  const categoryName = category.toLowerCase();
  const houseCategories = ['house', 'bungalow', 'villa', 'multiplex'];
  const dualAreaCategories = [...houseCategories, 'commercial space', 'shop space', 'flat'];
  const requirements: ListingCreationRequirement[] = [];

  if (houseCategories.includes(categoryName)) {
    requirements.push(
      { key: 'area', type: 'object' },
      { key: 'facing', type: 'enum', options: FACING_OPTIONS },
      { key: 'landDetails.area', type: 'object' },
      { key: 'landDetails.facing', type: 'enum', options: FACING_OPTIONS },
      { key: 'floors', type: 'int(2)' },
      { key: 'buildStart', type: 'date.yyyy' },
      { key: 'buildCompleted', type: 'string' },
    );
  } else if (dualAreaCategories.includes(categoryName)) {
    requirements.push({ key: 'area', type: 'object' }, { key: 'facing', type: 'enum', options: FACING_OPTIONS });
  } else if (categoryName === 'land') {
    requirements.push(
      { key: 'landDetails.area', type: 'object' },
      { key: 'landDetails.facing', type: 'enum', options: FACING_OPTIONS },
    );
  } else if (['apartment', 'penthouse'].includes(categoryName)) {
    requirements.push(
      { key: 'area', type: 'object' },
      { key: 'facing', type: 'enum', options: FACING_OPTIONS },
      { key: 'apartmentDetails.onFloor', type: 'int(2)' },
    );
  }

  return requirements;
}

// Build the small road access section shown after the property-specific fields.
function getRoadAccessRequirements(): ListingCreationRequirement[] {
  return [
    { key: 'roadAccess', type: 'decimal(10,2)' },
    { key: 'roadType', type: 'enum', options: ['Blacktop', 'Gravel', 'Dirt'] },
  ];
}

// Determine the current guided step from the saved values so API clients can render consistent progress.
export function getListingCreationStep(data: Record<string, unknown>): 1 | 2 | 3 | 4 | 5 | 6 {
  const savedStep = Number(data._guidedStep);
  if (savedStep >= 1 && savedStep <= 6) return savedStep as 1 | 2 | 3 | 4 | 5 | 6;
  if (typeof data.purpose !== 'string' || typeof data.category !== 'string' || !Array.isArray(data.types) || data.types.length === 0) return 1;
  if (!data.locationId) return 4;
  return typeof data.title === 'string' && typeof data.description === 'string' ? 5 : 6;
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
    return describeRequirements(requirements.filter(({ key }) => key === 'type' ? typeof data.category !== 'string' : key === 'types' ? !Array.isArray(data.types) || data.types.length === 0 : typeof data.purpose !== 'string'), data);
  }
  if (step === 2) return describeRequirements(getPropertySpecificRequirements(String(data.category)).filter(({ key }) => {
    const value = key.split('.').reduce<unknown>((current, part) =>
      current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, data);
    return value === undefined || value === null || value === '' || (typeof value === 'object' && Object.keys(value as Record<string, unknown>).length === 0);
  }) as ListingCreationRequirement[], data);
  if (step === 3) return describeRequirements(getRoadAccessRequirements().filter(({ key }) => {
    const value = key.split('.').reduce<unknown>((current, part) => current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, data);
    return value === undefined || value === null || value === '';
  }), data);
  if (step === 4) return describeRequirements([{ key: 'location', type: 'string' }], data);
  if (step === 6) return describeRequirements(([
    { key: 'title', type: 'string' },
    { key: 'description', type: 'string' },
  ] as ListingCreationRequirement[]).filter(({ key }) => typeof data[key] !== 'string' || !(data[key] as string).trim()), data);

  const requirements: ListingCreationRequirement[] = [];

  const category = String(data.category).toLowerCase();
  if (category === 'house' || category === 'bungalow' || category === 'multiplex' || category === 'apartment' || category === 'penthouse') {
    requirements.push(
      { key: 'bedrooms', type: 'int(2)' },
      { key: 'bathrooms', type: 'int(2)' },
    );
  }

  const pricing = data.pricing && typeof data.pricing === 'object' ? data.pricing as Record<string, unknown> : {};
  if (!pricing.priceCurrency) {
    requirements.push({ key: 'pricing.priceCurrency', type: 'enum', options: ['NPR', 'USD', 'INR'] });
  }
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
  return describeRequirements(requirements.filter(({ key }) => {
    const value = key.split('.').reduce<unknown>((current, part) =>
      current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, data);
    if (value === undefined || value === null || value === '') return true;
    if (Array.isArray(value)) return value.length === 0;
    if (typeof value === 'object') return Object.keys(value as Record<string, unknown>).length === 0;
    return false;
  }), data);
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
  const listing = await createListingShell();
  const creation = await prisma.listingChange.create({
    data: {
      accountId: input.actorAccountId,
      propertyId: listing.id,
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
