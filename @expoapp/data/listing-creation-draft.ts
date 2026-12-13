import type { ListingCreationPayload, ListingLocationOption } from '@/data/listings';

export type ListingCreationDraft = {
  basics: ListingCreationPayload['basics'];
  media: ListingCreationPayload['media'];
  fields: Record<string, string>;
  location: ListingLocationOption | null;
  locationQuery: string;
  locationGeo: { latitude: number; longitude: number } | null;
  roads: Array<{ width: string; type: string; directionFromProperty: string }>;
  slug: string | null;
};

const initialDraft: ListingCreationDraft = {
  basics: { type: 'House', nature: ['Residential'], purpose: 'Sale' },
  media: [],
  fields: {
    title: '', description: '', subtype: '', area: '', landArea: '', constructionStartDate: '', constructionStartType: 'YYYY', constructionEndDate: '', constructionEndType: 'YYYYMMDD', bedrooms: '0', bathrooms: '0', floors: '',
    areaSystem: 'feet', landAreaSystem: 'feet',
    facing: '', landFacing: '', roadWidth: '', roadType: 'Blacktop', roadFacing: '', carParkingSpots: '0',
    bikeParkingSpots: '0', kitchens: '0', livingRooms: '0', diningRooms: '0', price: '', isNegotiable: 'false', negotiablePrice: '', priceBasis: 'total', currency: 'NPR',
    features: '', earningsType: '', monthlyEarnings: '', yearlyEarnings: '', ownerClientId: '', ownerName: '', ownerEmail: '', ownerPhone: '', representativeAccountId: '', documentName: '', documentUrl: '', isPrivate: 'false', showMap: 'true', showOwnerInformation: 'true',
  },
  location: null,
  locationQuery: '',
  locationGeo: null,
  roads: [],
  slug: null,
};

let listingCreationDraft = cloneDraft(initialDraft);

// Begin a fresh listing creation flow with its initial values.
export function resetListingCreationDraft(): ListingCreationDraft {
  listingCreationDraft = cloneDraft(initialDraft);
  return cloneDraft(listingCreationDraft);
}

// Populate the shared canvas draft from a listing returned by the listing API.
export function hydrateListingCreationDraft(listing: Record<string, any>): ListingCreationDraft {
  const next = cloneDraft(initialDraft);
  const price = listing.price && typeof listing.price === 'object' ? listing.price : {};
  const area = areaValueInSquareMeters(listing.area);
  const landArea = areaValueInSquareMeters(listing.landDetails?.area);
  const location = listing.location && typeof listing.location === 'object' ? listing.location : null;
  const owners = Array.isArray(listing.owners) ? listing.owners : listing.owner ? [listing.owner] : [];
  const roadRows = Array.isArray(listing.roadAccess) && listing.roadAccess.length
    ? listing.roadAccess
    : listing.roadAccessDetails ? [listing.roadAccessDetails] : [];
  next.basics = {
    purpose: String(listing.purpose ?? 'Sale'),
    type: ['Commercial', 'Commercial Space', 'Shop Space'].includes(String(listing.category ?? listing.type)) ? 'Space' : String(listing.category ?? listing.type ?? 'House'),
    nature: Array.isArray(listing.details?.types) ? listing.details.types : ['Residential'],
  };
  next.media = Array.isArray(listing.media) ? listing.media.map((item: any) => ({
    type: String(item.type ?? 'image/jpeg'), meta: item.meta && typeof item.meta === 'object' ? item.meta : {}, resource: String(item.resource ?? item.url ?? ''), alt: String(item.alt ?? ''),
  })).filter((item: any) => item.resource) : Array.isArray(listing.images) ? listing.images.map((url: string) => ({ type: 'image/jpeg', meta: {}, resource: url, alt: '' })) : [];
  next.fields = {
    ...next.fields,
    title: String(listing.title ?? ''), description: String(listing.description ?? ''), subtype: String(listing.subType ?? ''),
    area: area == null ? '' : String(area), landArea: landArea == null ? '' : String(landArea),
    constructionStartDate: String(listing.buildStart ?? '').replace(/-/g, ''), constructionEndDate: String(listing.buildCompleted ?? '').replace(/-/g, ''),
    bedrooms: String(listing.bedrooms ?? 0), bathrooms: String(listing.bathrooms ?? 0), floors: String(listing.floors ?? ''),
    facing: String(listing.facing ?? ''), landFacing: String(listing.landDetails?.facing ?? ''), roadWidth: '',
    roadType: 'Blacktop', roadFacing: '',
    carParkingSpots: String(listing.carParkingSpots ?? 0), bikeParkingSpots: String(listing.bikeParkingSpots ?? 0),
    kitchens: String(listing.kitchens ?? 0), livingRooms: String(listing.livingRooms ?? 0), diningRooms: String(listing.diningRooms ?? 0),
    price: String(price.amount ?? listing.priceListed ?? ''), currency: String(price.currency ?? listing.priceCurrency ?? 'NPR'), priceBasis: String(price.basis ?? listing.priceBasis ?? 'total'),
    features: Array.isArray(listing.features) ? listing.features.join(', ') : '',
    monthlyEarnings: String(listing.earnings?.monthly ?? ''), yearlyEarnings: String(listing.earnings?.yearly ?? ''), earningsType: String(listing.earnings?.type ?? ''),
    ownerClientId: String(owners[0]?.ownerClientId ?? ''), ownerName: String(owners[0]?.clientName ?? ''), ownerEmail: String(owners[0]?.clientEmail ?? ''), ownerPhone: String(owners[0]?.clientPhone ?? ''),
    representativeAccountId: String(listing.representatives?.listingSubParty?.[0]?.accountId ?? ''),
    isPrivate: String(Boolean(listing.isPrivate)), showMap: String(listing.showMap !== false), showOwnerInformation: String(listing.showOwnerInformation !== false),
  };
  next.location = location ? { id: String(location.id ?? listing.locationId ?? ''), title: String(location.title ?? ''), type: String(location.type ?? '') } : listing.locationId ? { id: String(listing.locationId), title: String(listing.locationText ?? ''), type: 'location' } : null;
  next.roads = roadRows.map((row: any) => ({ width: row?.width == null ? '' : String(row.width), type: String(row?.type ?? 'Blacktop'), directionFromProperty: String(row?.directionFromProperty ?? '') }));
  next.slug = typeof listing.slug === 'string' ? listing.slug : null;
  return next;
}

// Normalize an API area value into the canvas square-metre value.
function areaValueInSquareMeters(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const area = value as Record<string, unknown>;
  if (typeof area.sqm === 'number' && Number.isFinite(area.sqm)) return area.sqm;
  if (typeof area.sqft === 'number' && Number.isFinite(area.sqft)) return area.sqft * 0.092903;
  return null;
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
    roads: patch.roads ?? listingCreationDraft.roads,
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
    roads: draft.roads.map((road) => ({ ...road })),
    slug: draft.slug,
  };
}
