import { Prisma, prisma } from '@neup/core/database/prisma';
import { CreateListingSchema, ListingPriceBasisSchema, areaValueToSqm, type ApartmentUnit, type CreateListingFormValues, type CreateListingInput, type LandDetails, type PlotDetails } from '@/types';
import { mapPurposeToEnum, mapTypeToEnum } from '@/inapp/database/adapters';
import { resolveListingCreateContext, type ListingCreateContext } from '@/services/listings/create/context';
import { createListingDraft, getListingCreationDraft, saveListingCreationDraft } from '@/services/listings/create/_listingDraft';
import { cleanPricing, firstPositivePrice, formatLocationString, normalizeOwnerEntries } from '@/services/listings/action-helpers';
import { getListingCreationRequirements, getListingCreationStep, initializeListingCreation, type ListingCreationInitialization, type ListingCreationStep } from '@/services/listings/create/initialize';

export type CreateListingContext = Pick<ListingCreateContext, 'actorAccountId'> & { actorId?: string; postingAgencyId?: string | null; workingProfileId?: string | null };
export type CreateListingResult = { requestId: string; propertyId: string };

// Convert validated JSON-compatible values to Prisma's accepted JSON input type.
function toPrismaJsonValue(value: unknown): Prisma.InputJsonValue {
  const serializedValue = JSON.stringify(value);
  if (serializedValue === undefined) {
    throw new Error('Listing data must be JSON serializable.');
  }
  return JSON.parse(serializedValue) as Prisma.InputJsonValue;
}

// Merge a dotted request key into a nested listing-data object without replacing sibling values.
function setNestedValue(target: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split('.').filter(Boolean);
  let current = target;
  for (const key of keys.slice(0, -1)) {
    const child = current[key];
    if (!child || typeof child !== 'object' || Array.isArray(child)) current[key] = {};
    current = current[key] as Record<string, unknown>;
  }
  if (keys.length) current[keys[keys.length - 1]] = value;
}

// Read a dotted value from a nested request object.
function getNestedValue(target: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((value, key) => value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined, target);
}

// Validate a number against the precision and scale declared by its API type.
function matchesNumericType(value: unknown, type: string): boolean {
  const integerMatch = /^int\((\d+)\)$/.exec(type);
  const decimalMatch = /^decimal\((\d+),(\d+)\)$/.exec(type);
  if (!integerMatch && !decimalMatch) return true;
  if (integerMatch && Number(integerMatch[1]) < 1) return false;
  if (decimalMatch && (Number(decimalMatch[1]) < 1 || Number(decimalMatch[2]) < 0 || Number(decimalMatch[2]) >= Number(decimalMatch[1]))) return false;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return false;
  const text = String(value);
  const [whole, fraction = ''] = text.split('.');
  if (integerMatch) return Number.isInteger(value) && /^\d+$/.test(text) && whole.length <= Number(integerMatch[1]);
  const precision = Number(decimalMatch?.[1]);
  const scale = Number(decimalMatch?.[2]);
  return /^\d+(?:\.\d+)?$/.test(text) && whole.length <= precision - scale && fraction.length <= scale;
}

// Resolve a user-facing location name to the internal location record required by listing storage.
async function resolveListingLocation(value: string, structuredLocation: unknown): Promise<{ locationId: string; structuredLocation?: unknown }> {
  const locationText = value.trim();
  if (!locationText) throw Object.assign(new Error('Location is required.'), { details: { location: ['Enter a location name.'] } });

  const locationParts = locationText.split(',').map((part) => part.trim()).filter(Boolean);
  const structured = structuredLocation && typeof structuredLocation === 'object' && !Array.isArray(structuredLocation)
    ? structuredLocation as Record<string, unknown>
    : {};
  const structuredCandidates = [structured.municipality, structured.district, structured.province]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .map((part) => part.trim());
  const candidates = [...new Set([...structuredCandidates, locationText, ...locationParts])];
  let record: { id: string } | null = null;
  for (const candidate of candidates) {
    record = await prisma.location.findFirst({
      where: {
        status: 'active',
        OR: [
          { title: { equals: candidate, mode: 'insensitive' } },
          { slug: { equals: candidate, mode: 'insensitive' } },
        ],
      },
      orderBy: [{ type: 'asc' }, { title: 'asc' }],
      select: { id: true },
    });
    if (record) break;
  }
  if (!record) {
    throw Object.assign(new Error(`No active location matches "${locationText}".`), {
      details: { location: ['Use a location name available in the location list.'] },
    });
  }

  return {
    locationId: record.id,
    ...(Object.keys(structured).length ? {} : { structuredLocation: { street: locationText } }),
  };
}

// Normalize category and location aliases, then validate fields supplied in this incremental update.
async function normalizeListingCreationPatch(patch: Record<string, unknown>): Promise<Record<string, unknown>> {
  const normalized = { ...patch };
  if (Object.prototype.hasOwnProperty.call(normalized, 'priceBasis') && !ListingPriceBasisSchema.safeParse(normalized.priceBasis).success) {
    throw Object.assign(new Error(`Invalid value for priceBasis. Expected one of: ${ListingPriceBasisSchema.options.join(', ')}.`), {
      code: 'invalid_price_basis',
      details: { priceBasis: ['Choose a valid listing price basis.'] },
    });
  }
  const fieldCodePaths: Record<string, string> = {
    propertyType: 'category',
    propertyNature: 'types',
    houseArea: 'area',
    propertyArea: 'area',
    apartmentArea: 'area',
    landArea: 'landDetails.area',
    houseFacing: 'facing',
    propertyFacing: 'facing',
    apartmentFacing: 'facing',
    landFacing: 'landDetails.facing',
    roadType: 'roadAccessDetails.type',
    buildingStarted: 'buildStart',
    buildingCompleted: 'buildCompleted',
    landFrontage: 'landDetails.frontage',
    landDepth: 'landDetails.depth',
    landUsage: 'landDetails.usage',
    landZoning: 'landDetails.zoning',
    landTopography: 'landDetails.topography',
    furnishing: 'apartmentDetails.furnishing',
    onFloor: 'apartmentDetails.onFloor',
    priceBasis: 'pricing.basis',
    askingPrice: 'pricing.listed',
    priceCurrency: 'pricing.priceCurrency',
  };
  for (const [fieldCode, path] of Object.entries(fieldCodePaths)) {
    if (!Object.prototype.hasOwnProperty.call(normalized, fieldCode)) continue;
    const value = normalized[fieldCode];
    delete normalized[fieldCode];
    if (path.includes('.')) setNestedValue(normalized, path, value);
    else normalized[path] = value;
  }
  for (const key of Object.keys(normalized)) {
    if (key.includes('.')) {
      const value = normalized[key];
      delete normalized[key];
      setNestedValue(normalized, key, value);
    }
  }
  if (normalized.type && !normalized.category) normalized.category = normalized.type;
  delete normalized.type;
  if (typeof normalized.category === 'string') {
    const categoryOptions = ['House', 'Bungalow', 'Villa', 'Multiplex', 'Land', 'Apartment', 'Penthouse', 'Commercial Space', 'Shop Space', 'Flat'];
    normalized.category = categoryOptions.find((option) => option.toLowerCase() === normalized.category?.toString().toLowerCase()) ?? normalized.category;
  }
  const locationText = typeof normalized.location === 'string' ? normalized.location : undefined;
  if (locationText && typeof normalized.locationId !== 'string') {
    const resolvedLocation = await resolveListingLocation(locationText, normalized.structuredLocation);
    normalized.locationId = resolvedLocation.locationId;
    if (resolvedLocation.structuredLocation) normalized.structuredLocation = resolvedLocation.structuredLocation;
  }
  const parsed = CreateListingSchema.partial().safeParse(normalized);
  if (!parsed.success) {
    const details = parsed.error.flatten().fieldErrors;
    throw Object.assign(new Error('Invalid listing information.'), { details });
  }
  return { ...parsed.data, ...(locationText ? { location: locationText.trim() } : {}) } as Record<string, unknown>;
}

// Validate and persist an incremental guided-form update for an existing creation ID.
export async function addListingCreationInfo(input: {
  creationId: string;
  actorAccountId: string;
  workingProfileId?: string | null;
  patch: Record<string, unknown>;
  step?: ListingCreationStep;
}): Promise<ListingCreationInitialization & { complete: boolean }> {
  const request = await prisma.listing.findUnique({
    where: { id: input.creationId },
    select: { id: true, status: true },
  });
  const savedDraft = request ? await getListingCreationDraft(request.id, input.actorAccountId) : null;
  if (!request || !savedDraft || request.status !== 'PENDING') {
    throw new Error('Creation request not found or unavailable.');
  }

  const savedData = savedDraft.data && typeof savedDraft.data === 'object' && !Array.isArray(savedDraft.data)
    ? savedDraft.data as Record<string, unknown>
    : {};
  const guidedFormData = savedData._guidedFormData && typeof savedData._guidedFormData === 'object' && !Array.isArray(savedData._guidedFormData)
    ? savedData._guidedFormData as Record<string, unknown>
    : savedData;
  const current = guidedFormData
    ? { ...guidedFormData }
    : {};
  if (input.workingProfileId !== undefined) {
    const postingContext = await resolveListingCreateContext({ actorAccountId: input.actorAccountId, requestedWorkingProfileId: input.workingProfileId });
    current.createdById = postingContext.createdById;
    current.createdForId = postingContext.createdForId;
    current.workingProfileId = postingContext.workingProfileId;
    current.postingAgencyId = postingContext.postingAgencyId;
    current.listingOwner = postingContext.effectiveProfileId;
    current.transferToId = postingContext.transferToId;
    current.workingProfileType = postingContext.profileType;
  }
  const incoming = await normalizeListingCreationPatch(input.patch);
  const validationData = {
    ...current,
    ...(incoming.category !== undefined ? { category: incoming.category } : {}),
    ...(incoming.purpose !== undefined ? { purpose: incoming.purpose } : {}),
    _guidedStep: input.step ?? getListingCreationStep(current),
  };
  const submittedRequirements = getListingCreationRequirements(validationData);
  for (const requirement of submittedRequirements) {
    const value = getNestedValue(incoming, requirement.key);
    if (value !== undefined && !matchesNumericType(
      (requirement.key === 'area' || requirement.key === 'landDetails.area') && value && typeof value === 'object'
        ? (value as Record<string, unknown>).sqft
        : value,
      requirement.type,
    )) {
      throw Object.assign(new Error(`${requirement.title ?? requirement.key} must match ${requirement.type}.`), {
        code: 'invalid_field_precision',
        details: { [requirement.fieldCode ?? requirement.key]: [`Expected ${requirement.type}.`] },
      });
    }
  }
  const purposeChanged = typeof incoming.purpose === 'string' && incoming.purpose !== current.purpose;
  const categoryChanged = typeof incoming.category === 'string' && incoming.category !== current.category;
  for (const [key, value] of Object.entries(incoming)) setNestedValue(current, key, value);
  if (incoming.purpose !== undefined) current.purpose = incoming.purpose;
  if (incoming.category !== undefined) current.category = incoming.category;
  if ((purposeChanged || categoryChanged) && current.pricing && typeof current.pricing === 'object') {
    const pricing = { ...(current.pricing as Record<string, unknown>) };
    delete pricing.basis;
    delete pricing.basisPrices;
    delete pricing.basisNegotiable;
    delete pricing.basisNegotiablePrices;
    delete pricing.basisFrequencies;
    delete pricing.basisUnits;
    delete pricing.listed;
    current.pricing = pricing;
  }
  if (categoryChanged) {
    delete current.landDetails;
    delete current.plots;
    delete current.apartmentDetails;
    delete current.apartmentUnits;
  }
  const activeStep = input.step ?? getListingCreationStep(current);
  if (activeStep === 'pricing') {
    current.bedrooms ??= 0;
    current.bathrooms ??= 0;
  }
  current._guidedStep = activeStep;
  current.stage = 'collecting';

  // Save the guided form state directly on the listing as each stage changes.
  if (typeof current.category === 'string' && typeof current.purpose === 'string') {
    await saveListingCreationDraft(request.id, current, input.actorAccountId);
  } else {
    await saveListingCreationDraft(request.id, current, input.actorAccountId);
  }

  if (activeStep === 'basics' && getListingCreationRequirements(current).length === 0) current._guidedStep = 'photos';
  if (activeStep === 'photos' && getListingCreationRequirements(current).length === 0) current._guidedStep = 'property-details';
  if (activeStep === 'property-details') current._guidedStep = 'road-access';
  if (activeStep === 'road-access') current._guidedStep = 'location';
  if (activeStep === 'location' && typeof current.locationId === 'string') current._guidedStep = 'pricing';
  if (activeStep === 'pricing' && getListingCreationRequirements(current).length === 0) current._guidedStep = 'listing-copy';

  const completeParse = CreateListingSchema.safeParse(current);
  const required = getListingCreationRequirements(current);
  const complete = completeParse.success && required.length === 0;
  if (completeParse.success) {
    await submitListingCreation(completeParse.data as CreateListingFormValues, {
      actorAccountId: input.actorAccountId,
      workingProfileId: typeof current.workingProfileId === 'string' ? current.workingProfileId : null,
    }, request.id);
    return {
      creationId: request.id,
      stage: 'ready_for_review',
      step: 'listing-copy',
      type: typeof current.category === 'string' ? current.category : null,
      purpose: typeof current.purpose === 'string' ? current.purpose : null,
      required,
      complete: true,
    };
  }
  await saveListingCreationDraft(request.id, current, input.actorAccountId);

  return {
    creationId: request.id,
    stage: complete ? 'ready_for_review' : 'collecting',
    step: getListingCreationStep(current),
    type: typeof current.category === 'string' ? current.category : null,
    purpose: typeof current.purpose === 'string' ? current.purpose : null,
    required,
    complete,
  };
}

// Apply one guided creation request, initializing a draft when no creation ID is supplied.
export async function updateGuidedListingCreation(input: {
  actorAccountId: string;
  workingProfileId?: string | null;
  creationId?: string | null;
  patch?: Record<string, unknown>;
  step?: ListingCreationStep;
}): Promise<ListingCreationInitialization & { complete?: boolean }> {
  if (!input.creationId) {
    return initializeListingCreation({ actorAccountId: input.actorAccountId, workingProfileId: input.workingProfileId });
  }
  if (!input.patch || Object.keys(input.patch).length === 0) {
    const [record, draft] = await Promise.all([
      prisma.listing.findFirst({ where: { id: input.creationId, status: 'PENDING' }, select: { id: true, status: true } }),
      getListingCreationDraft(input.creationId, input.actorAccountId),
    ]);
    if (!record || !draft) throw Object.assign(new Error('Creation request not found or unavailable.'), { status: 404, code: 'creation_not_found' });
    const stored = draft.data && typeof draft.data === 'object' && !Array.isArray(draft.data) ? draft.data as Record<string, unknown> : {};
    const data = stored._guidedFormData && typeof stored._guidedFormData === 'object' && !Array.isArray(stored._guidedFormData)
      ? stored._guidedFormData as Record<string, unknown>
      : stored;
    const complete = data.stage === 'ready_for_review';
    const required = complete ? [] : getListingCreationRequirements(data);
    return {
      creationId: record.id,
      stage: complete ? 'ready_for_review' : data.stage === 'collecting' ? 'collecting' : 'initialized',
      step: getListingCreationStep(data),
      type: typeof data.category === 'string' ? data.category : null,
      purpose: typeof data.purpose === 'string' ? data.purpose : null,
      required,
      complete,
    };
  }
  return addListingCreationInfo({ creationId: input.creationId, actorAccountId: input.actorAccountId, workingProfileId: input.workingProfileId, patch: input.patch, step: input.step });
}



/** Creates or refreshes the actor's awaiting-review property draft. */
/**
 * createProperty handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function submitListingCreation(input: CreateListingFormValues, context: CreateListingContext, targetRequestId?: string): Promise<CreateListingResult> {
  const actorId = context.actorId ?? context.actorAccountId;
  const validatedData = CreateListingSchema.parse(input);
  const postingContext = await resolveListingCreateContext({ actorAccountId: actorId, requestedWorkingProfileId: context.workingProfileId ?? null });
  const priceDisplayMode = validatedData.pricing?.priceDisplayMode ?? 'show-price';
  const price = firstPositivePrice(validatedData.pricing);
  if (priceDisplayMode === 'show-price' && price <= 0) throw new Error('Show price requires at least one price.');
  const serviceInput: CreateListingInput = {
    ...validatedData, location: formatLocationString(validatedData.structuredLocation), locationId: validatedData.locationId, price,
    details: { priceDisplayMode, showMap: validatedData.showMap ?? true, showOwnerInformation: validatedData.showOwnerInformation ?? true, isPrivate: validatedData.isPrivate ?? false },
    area: areaValueToSqm(validatedData.area), amenities: validatedData.amenities?.split(',').map((item) => item.trim()).filter(Boolean) || [],
    images: validatedData.images?.filter((image) => image.trim() !== '') || [], pricing: cleanPricing(validatedData.pricing), owners: normalizeOwnerEntries(validatedData.owners),
    landDetails: validatedData.landDetails ? { ...validatedData.landDetails, area: areaValueToSqm(validatedData.landDetails.area) } as unknown as LandDetails : undefined,
    plots: validatedData.plots?.map((plot) => ({ ...plot, area: areaValueToSqm(plot.area) })) as unknown as PlotDetails[],
    apartmentUnits: validatedData.apartmentUnits?.map((unit) => ({ ...unit, area: areaValueToSqm(unit.area) })) as unknown as ApartmentUnit[],
    agency: postingContext.postingAgencyId, listingOwner: postingContext.effectiveProfileId,
  };
  const existingDraft = targetRequestId
    ? await prisma.listing.findFirst({ where: { id: targetRequestId, status: 'PENDING' } })
    : null;
  const existingCreationLog = targetRequestId ? await getListingCreationDraft(targetRequestId, actorId) : null;
  if (targetRequestId && (!existingDraft || !existingCreationLog)) throw new Error('Creation request not found or unavailable.');
  const data = { ...serviceInput, postingAgencyId: postingContext.postingAgencyId, createdById: postingContext.createdById, createdForId: postingContext.createdForId, workingProfileId: postingContext.workingProfileId, transferToId: postingContext.transferToId, created_by: postingContext.createdById, transfer_to: postingContext.transferToId, workingProfileType: postingContext.profileType } as any;
  const listing = existingDraft ?? await createListingDraft({ ownerId: postingContext.ownedById, formData: data });
  if (existingDraft) await saveListingCreationDraft(existingDraft.id, data, actorId);
  const existingReviewRequest = existingDraft?.status === 'PENDING'
      ? await prisma.listingChange.findFirst({ where: { propertyId: listing.id, status: 'creation_pending', isApproved: null }, orderBy: { modifiedOn: 'desc' } })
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



/**
 * createPropertyDraftRequest handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function createListingDraftRequest(input: { actorId: string; postingAgencyId?: string | null; workingProfileId?: string | null; data: CreateListingFormValues }) {
  return submitListingCreation(input.data, { actorAccountId: input.actorId, postingAgencyId: input.postingAgencyId, workingProfileId: input.workingProfileId });
}



/**
 * editUncreatedPropertyDraftRequest handles the property-service operation, including its input normalization, domain rules, persistence, and returned application value.
 *
 * Callers should provide the typed values described by the signature; transport-specific parsing and response handling remain outside this service.
 */
export async function editUncreatedListingDraftRequest(input: { requestId: string; actorId?: string; postingAgencyId?: string | null; workingProfileId?: string | null; data: CreateListingFormValues }) {
  const request = await prisma.listing.findUnique({ where: { id: input.requestId }, select: { id: true, status: true } });
  const creationLog = request ? await getListingCreationDraft(request.id, input.actorId) : null;
  if (!request || request.status !== 'PENDING' || !creationLog?.accountId) throw new Error('Pending create request not found.');
  const result = await submitListingCreation(input.data, { actorAccountId: creationLog.accountId, postingAgencyId: input.postingAgencyId, workingProfileId: input.workingProfileId }, request.id);
  if (result.propertyId !== request.id) throw new Error('The provided requestId does not match the active pending create listing.');
  return result;
}
