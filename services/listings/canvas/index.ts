import { prisma } from '@neup/core/database/prisma';
import { listingSlugWhere } from '@/services/listings/slug';
import { saveBasics } from './_basics';
import {
  approveConstructionUpdate,
  approveUpdateConstructionEnd,
  approveUpdateConstructionStart,
  rejectConstructionUpdate,
  rejectUpdateConstructionEnd,
  rejectUpdateConstructionStart,
  requestConstructionUpdate,
  requestUpdateConstruction,
  requestUpdateConstructionEnd,
  requestUpdateConstructionStart,
  saveConstruction,
} from './_construction';
import { approveUpdateEarnings, getEarnings, rejectUpdateEarnings, requestUpdateEarnings } from './_earnings';
import { approveLocationUpdate, findNearbyLocations, getLocations, rejectLocationUpdate, requestLocationUpdate, saveLocation, searchLocations } from './_location';
import { updateGeoCoordinates } from './_location';
import { approveMediaUpdate, getCoverImage, getCoverMedia, listMedia, rejectMediaUpdate, requestMediaUpdate, updateMedia } from './_media';
import { requestUpdateOwners, saveOwner } from './_owner';
import { approvePricingUpdate, getPricing, rejectPricingUpdate, requestPricingUpdate, savePricing } from './_pricing';
import { approvePublishingUpdate, rejectPublishingUpdate, requestPublishingUpdate, savePublishing } from './_publishing';
import { requestRepresentativeUpdate, saveRepresentative } from './_representative';
import {
  approveAddRoadAccess,
  approveDropRoadAccess,
  rejectAddRoadAccess,
  rejectDropRoadAccess,
  requestAddRoadAccess,
  requestDropRoadAccess,
  requestUpdateRoadAccess,
  saveRoadAccess,
} from './_roadAccess';
import { approveUpdateSpacings, rejectUpdateSpacings, requestUpdateSpacings, saveSpacings } from './_spacings';
import {
  approveUpdateLandArea,
  approveUpdatePropertyArea,
  approveUpdateSubType,
  rejectUpdateLandArea,
  rejectUpdatePropertyArea,
  rejectUpdateSubType,
  requestUpdateLandArea,
  requestUpdatePropertyArea,
  requestUpdateSpecifics,
  requestUpdateSubType,
  saveSpecifics,
} from './_specifics';
import {
  createListing,
  createListingDraft,
  createListingDraftRequest,
  createListingEntry,
  editUncreatedListingDraftRequest,
  getListingCreationDraft,
  saveListingCreationDraft,
  submitListingCreation,
} from './__create';
import { updateListingEntry } from './__update';
import { getListingEntry } from './__read';

export type CanvasSection =
  | 'basics'
  | 'owner'
  | 'construction'
  | 'earnings'
  | 'roadAccess'
  | 'publishing'
  | 'representative'
  | 'location'
  | 'pricing'
  | 'media'
  | 'specifics'
  | 'spacings';

export type CanvasContext = {
  listingId: string;
  accountId: string;
};

export {
  createListing,
  createListingEntry,
  updateListingEntry,
  getListingEntry,
  createListingDraft,
  getListingCreationDraft,
  saveListingCreationDraft,
  createListingDraftRequest,
  editUncreatedListingDraftRequest,
  submitListingCreation,
};
export type { CreateListingContext, CreateListingResult } from './__create';

const sectionNames: CanvasSection[] = [
  'basics',
  'owner',
  'construction',
  'earnings',
  'roadAccess',
  'publishing',
  'representative',
  'location',
  'pricing',
  'media',
  'specifics',
  'spacings',
];

// Resolve the canonical listing identity and verify the caller may edit its draft.
export async function getCanvasListing(input: { slug: string; accountId: string }) {
  const identity = listingSlugWhere(input.slug);
  if (!identity) {
    throw Object.assign(new Error('A canonical slug--id listing identifier is required.'), {
      code: 'invalid_slug',
      status: 400,
    });
  }

  const listing = await prisma.listing.findFirst({
    where: {
      ...identity,
      OR: [
        { status: 'AWAITING_CREATION' },
        {
          status: 'PENDING',
        },
      ],
      changes: {
        some: {
          OR: [{ accountId: input.accountId }, { createdById: input.accountId }],
          status: { in: ['creation_draft', 'creation_pending', 'creating'] },
          isApproved: null,
        },
      },
    },
    select: { id: true },
  });

  if (!listing) {
    throw Object.assign(new Error('Owned listing draft was not found.'), {
      code: 'listing_not_found',
      status: 404,
    });
  }

  const creationChange = await prisma.listingChange.findFirst({
    where: {
      propertyId: listing.id,
      OR: [{ accountId: input.accountId }, { createdById: input.accountId }],
      status: { in: ['creation_draft', 'creation_pending', 'creating'] },
      isApproved: null,
    },
    orderBy: { modifiedOn: 'desc' },
    select: { accountId: true },
  });

  return { ...listing, accountId: creationChange?.accountId ?? input.accountId };
}

// Route one supported section to its section-owned validation and persistence logic.
export async function saveCanvasSection(
  context: CanvasContext,
  section: string,
  input: unknown,
) {
  if (!sectionNames.includes(section as CanvasSection)) {
    throw Object.assign(new Error('Unsupported listing canvas section.'), {
      code: 'invalid_section',
      status: 400,
    });
  }

  switch (section as CanvasSection) {
    case 'basics':
      return saveBasics(context, input);
    case 'owner':
      return requestUpdateOwners(context, input);
    case 'construction':
      return requestUpdateConstruction(context, input);
    case 'earnings':
      return requestUpdateEarnings(context, input);
    case 'roadAccess':
      return requestUpdateRoadAccess(context, input);
    case 'publishing':
      return requestPublishingUpdate(context, input);
    case 'representative':
      return requestRepresentativeUpdate(context, input);
    case 'location':
      return requestLocationUpdate(context, input);
    case 'pricing':
      return requestPricingUpdate(context, input);
    case 'media':
      return requestMediaUpdate(context, input);
    case 'specifics':
      return requestUpdateSpecifics(context, input);
    case 'spacings':
      return requestUpdateSpacings(context, input);
  }
}

// Read a complete payload and retain recognized sections in their original form.
function getCanvasSections(payload: Record<string, unknown>): Array<[CanvasSection, unknown]> {
  return [
    ['owner', payload.owner],
    ['construction', payload.construction],
    ['earnings', payload.earnings],
    ['roadAccess', payload.roadAccess],
    ['publishing', payload.publishing],
    ['representative', payload.representative],
    ['location', payload.location],
    ['pricing', payload.pricing],
    ['media', payload.media],
    ['specifics', payload.specifics ?? payload.propertySpecifics],
    ['spacings', payload.spacings],
  ];
}

// Add top-level features to specifics when older payloads send them separately.
function mergeSpecificsFeatures(specifics: unknown, features: unknown) {
  if (!specifics || typeof specifics !== 'object' || Array.isArray(specifics)) {
    return specifics;
  }

  if (!Array.isArray(features)) return specifics;

  return {
    ...(specifics as Record<string, unknown>),
    features,
  };
}

// Break a full publish payload into sections and delegate each save operation.
export async function saveCanvasPayload(context: CanvasContext, input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw Object.assign(new Error('Listing payload must be an object.'), {
      code: 'invalid_data',
      status: 400,
    });
  }

  const payload = input as Record<string, unknown>;
  const sections = getCanvasSections(payload);
  const specifics = mergeSpecificsFeatures(
    payload.specifics ?? payload.propertySpecifics,
    payload.features,
  );
  const saved: Partial<Record<CanvasSection, unknown>> = {};

  for (const [section, value] of sections) {
    if (value === undefined) continue;
    const sectionInput = section === 'specifics' ? specifics : value;
    saved[section] = await saveCanvasSection(context, section, sectionInput);
  }

  return saved;
}

export { saveBasics } from './_basics';
export { saveOwner } from './_owner';
export {
  addOwner,
  updateOwner,
  dropOwner,
  getOwners,
  listOwners,
  requestOwnerAddition,
  requestOwnerDrop,
  requestOwnerUpdate,
  requestUpdateOwners,
  approveOwnerUpdate,
  rejectOwnerUpdate,
} from './_owner';
export {
  saveConstruction,
  requestConstructionUpdate,
  requestUpdateConstruction,
  requestUpdateConstructionStart,
  requestUpdateConstructionEnd,
  approveUpdateConstructionStart,
  rejectUpdateConstructionStart,
  approveUpdateConstructionEnd,
  rejectUpdateConstructionEnd,
  approveConstructionUpdate,
  rejectConstructionUpdate,
} from './_construction';
export { getEarnings, requestUpdateEarnings, approveUpdateEarnings, rejectUpdateEarnings } from './_earnings';
export {
  saveRoadAccess,
  requestUpdateRoadAccess,
  requestAddRoadAccess,
  requestDropRoadAccess,
  approveAddRoadAccess,
  approveDropRoadAccess,
  rejectAddRoadAccess,
  rejectDropRoadAccess,
} from './_roadAccess';
export { savePublishing, requestPublishingUpdate, approvePublishingUpdate, rejectPublishingUpdate } from './_publishing';
export { saveSpacings, requestUpdateSpacings, approveUpdateSpacings, rejectUpdateSpacings } from './_spacings';
export {
  saveRepresentative,
  approveRepresentativeAddition,
  approveRepresentativeDrop,
  approveRepresentativeUpdate,
  addListingOwner,
  updateListingOwner,
  updateListingParty,
  addListingSubParty,
  dropListingSubParty,
  addPropertyOwner,
  dropPropertyOwner,
} from './_representative';
export {
  saveLocation,
  requestLocationUpdate,
  approveLocationUpdate,
  rejectLocationUpdate,
} from './_location';
export {
  updateGeoCoordinates,
  getLocations,
  searchLocations,
  findNearbyLocations,
  getGeoLocationFromMedia,
  getReverseLocationFromGeo,
  getLocation,
} from './_location';
export { savePricing, getPricing, requestPricingUpdate, approvePricingUpdate, rejectPricingUpdate } from './_pricing';
export {
  saveSpecifics,
  requestUpdateSpecifics,
  requestUpdateSubType,
  approveUpdateSubType,
  rejectUpdateSubType,
  requestUpdatePropertyArea,
  approveUpdatePropertyArea,
  rejectUpdatePropertyArea,
  requestUpdateLandArea,
  approveUpdateLandArea,
  rejectUpdateLandArea,
} from './_specifics';
export { listMedia, updateMedia, getCoverImage, getCoverMedia, requestMediaUpdate, approveMediaUpdate, rejectMediaUpdate } from './_media';
