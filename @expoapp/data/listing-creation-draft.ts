import type { ListingCreationPayload, ListingLocationOption } from '@/data/listings';

export type ListingCreationDraft = {
  basics: ListingCreationPayload['basics'];
  media: ListingCreationPayload['media'];
  fields: Record<string, string>;
  location: ListingLocationOption | null;
  locationQuery: string;
  locationGeo: { latitude: number; longitude: number } | null;
  slug: string | null;
};

const initialDraft: ListingCreationDraft = {
  basics: { type: 'House', nature: ['Residential'], purpose: 'Sale' },
  media: [],
  fields: {
    title: '', description: '', subtype: '', area: '', landArea: '', constructionStartDate: '', constructionStartType: 'YYYY', constructionEndDate: '', constructionEndType: 'YYYYMMDD', bedrooms: '0', bathrooms: '0', floors: '',
    facing: '', landFacing: '', roadWidth: '', roadType: 'Blacktop', roadFacing: '', carParkingSpots: '0',
    bikeParkingSpots: '0', kitchens: '0', livingRooms: '0', diningRooms: '0', price: '', isNegotiable: 'false', negotiablePrice: '', priceBasis: 'total', currency: 'NPR',
    features: '', earningsType: '', monthlyEarnings: '', yearlyEarnings: '', ownerClientId: '', ownerName: '', ownerEmail: '', ownerPhone: '', representativeAccountId: '', documentName: '', documentUrl: '', isPrivate: 'false', showMap: 'true', showOwnerInformation: 'true',
  },
  location: null,
  locationQuery: '',
  locationGeo: null,
  slug: null,
};

let listingCreationDraft = cloneDraft(initialDraft);

// Begin a fresh listing creation flow with its initial values.
export function resetListingCreationDraft(): ListingCreationDraft {
  listingCreationDraft = cloneDraft(initialDraft);
  return cloneDraft(listingCreationDraft);
}

// Read a copy of the current in-progress listing creation values.
export function getListingCreationDraft(): ListingCreationDraft {
  return cloneDraft(listingCreationDraft);
}

// Save a partial listing creation update while retaining values from other steps.
export function saveListingCreationDraft(patch: Partial<ListingCreationDraft>): ListingCreationDraft {
  listingCreationDraft = {
    ...listingCreationDraft,
    ...patch,
    basics: patch.basics ? { ...listingCreationDraft.basics, ...patch.basics } : listingCreationDraft.basics,
    fields: patch.fields ? { ...listingCreationDraft.fields, ...patch.fields } : listingCreationDraft.fields,
    media: patch.media ?? listingCreationDraft.media,
    location: patch.location === undefined ? listingCreationDraft.location : patch.location,
    locationQuery: patch.locationQuery ?? listingCreationDraft.locationQuery,
    locationGeo: patch.locationGeo === undefined ? listingCreationDraft.locationGeo : patch.locationGeo,
    slug: patch.slug === undefined ? listingCreationDraft.slug : patch.slug,
  };
  return cloneDraft(listingCreationDraft);
}

// Copy the mutable in-memory draft so screens cannot change saved sections by reference.
function cloneDraft(draft: ListingCreationDraft): ListingCreationDraft {
  return {
    ...draft,
    basics: { ...draft.basics, nature: [...draft.basics.nature] },
    media: draft.media.map((item) => ({ ...item, meta: typeof item.meta === 'string' ? item.meta : { ...item.meta } })),
    fields: { ...draft.fields },
    location: draft.location ? { ...draft.location } : null,
    locationGeo: draft.locationGeo ? { ...draft.locationGeo } : null,
    slug: draft.slug,
  };
}
