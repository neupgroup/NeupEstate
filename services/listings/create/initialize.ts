import { resolveListingCreateContext } from '@/services/listings/create/context';
import { createListingDraft } from '@/services/listings/create/_listingDraft';
import { firstPositivePrice } from '@/services/listings/action-helpers';

export type ListingCreationInitialization = {
  creationId: string;
  stage: 'initialized' | 'collecting' | 'ready_for_review';
  step: ListingCreationStep;
  type: string | null;
  purpose: string | null;
  required: ListingCreationRequirement[];
};

export const LISTING_CREATION_STEPS = ['basics', 'photos', 'property-details', 'road-access', 'location', 'pricing', 'listing-copy'] as const;
export type ListingCreationStep = typeof LISTING_CREATION_STEPS[number];
const LEGACY_STEP_MAP: Record<number, ListingCreationStep> = {
  1: 'basics', 2: 'photos', 3: 'property-details', 4: 'road-access', 5: 'location', 6: 'pricing', 7: 'listing-copy',
};

// Convert persisted numeric step markers from existing drafts to stable string keys.
function normalizeSavedStep(value: unknown): ListingCreationStep | null {
  if (typeof value === 'string' && (LISTING_CREATION_STEPS as readonly string[]).includes(value)) return value as ListingCreationStep;
  const legacyStep = Number(value);
  return Number.isInteger(legacyStep) ? LEGACY_STEP_MAP[legacyStep] ?? null : null;
}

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
  readAs?: Record<string, string>;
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

// Build the property-specific fields shown after the required photo step.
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
export function getListingCreationStep(data: Record<string, unknown>): ListingCreationStep {
  const savedStep = normalizeSavedStep(data._guidedStep);
  if (savedStep) return savedStep;
  if (typeof data.purpose !== 'string' || typeof data.category !== 'string' || !Array.isArray(data.types) || data.types.length === 0) return 'basics';
  if (!Array.isArray(data.images) || data.images.filter((image) => typeof image === 'string' && image.trim()).length === 0) return 'photos';
  if (!data.locationId) return 'location';
  if (typeof data.title !== 'string' || typeof data.description !== 'string') return 'listing-copy';
  return 'pricing';
}

// Describe the minimum next fields using the same listing vocabulary and enums as the form schema.
export function getListingCreationRequirements(data: Record<string, unknown>): ListingCreationRequirement[] {
  const step = getListingCreationStep(data);
  if (step === 'basics') {
    const requirements: ListingCreationRequirement[] = [
      { key: 'purpose', type: 'enum', options: PURPOSE_OPTIONS },
      { key: 'type', type: 'enum', options: CATEGORY_OPTIONS },
      { key: 'types', type: 'array', options: PROPERTY_NATURE_OPTIONS },
    ];
    return describeRequirements(requirements.filter(({ key }) => key === 'type' ? typeof data.category !== 'string' : key === 'types' ? !Array.isArray(data.types) || data.types.length === 0 : typeof data.purpose !== 'string'), data);
  }
  if (step === 'photos') return describeRequirements([
    { key: 'images', fieldCode: 'photos', title: 'Property Photos', section: 'Photos', type: 'array' as const },
  ].filter(() => !Array.isArray(data.images) || data.images.filter((image) => typeof image === 'string' && image.trim()).length === 0), data);
  if (step === 'property-details') return describeRequirements(getPropertySpecificRequirements(String(data.category)).filter(({ key }) => {
    const value = key.split('.').reduce<unknown>((current, part) =>
      current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, data);
    return value === undefined || value === null || value === '' || (typeof value === 'object' && Object.keys(value as Record<string, unknown>).length === 0);
  }) as ListingCreationRequirement[], data);
  if (step === 'road-access') return describeRequirements(getRoadAccessRequirements().filter(({ key }) => {
    const value = key.split('.').reduce<unknown>((current, part) => current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, data);
    return value === undefined || value === null || value === '';
  }), data);
  if (step === 'location') return describeRequirements([{ key: 'location', type: 'string' }], data);
  if (step === 'listing-copy') return describeRequirements(([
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
    const options = purpose === 'rent' || purpose === 'lease'
      ? ['perMonth', 'perYear', 'perUnitPerMonth', 'perUnitPerYear']
      : ['total', 'perUnit'];
    requirements.push({
      key: 'pricing.basis',
      type: 'enum',
      options,
      readAs: {
        total: 'Flat Price',
        perUnit: 'Per Unit',
        perMonth: 'Per Month',
        perYear: 'Per Year',
        perUnitPerMonth: 'Per Unit per Month',
        perUnitPerYear: 'Per Unit per Year',
      },
    });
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
    _guidedStep: 'basics',
    purpose: null,
    category: null,
    types: [],
    createdById: postingContext.createdById,
    createdForId: postingContext.createdForId,
    workingProfileId: postingContext.workingProfileId,
    postingAgencyId: postingContext.postingAgencyId,
    listingOwner: postingContext.effectiveProfileId,
    transferToId: postingContext.transferToId,
    workingProfileType: postingContext.profileType,
  };
  const listing = await createListingDraft({ ownerId: postingContext.ownedById, formData: data });

  return {
    creationId: listing.id,
    stage: 'initialized',
    step: 'basics',
    type: null,
    purpose: null,
    required: getListingCreationRequirements(data),
  };
}
