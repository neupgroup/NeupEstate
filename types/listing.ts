

import {z} from 'zod';
import type {Agency, User} from './personnel';
import type {ExtractedListingData} from './ai';

const allowedImageHosts = ['lalpurjanepal.com.np'];

function isValidImageUrl(url: string): boolean {
    if (!url) return true; // Allow empty strings, they will be filtered out later
    try {
        const hostname = new URL(url).hostname;
        // Check for exact match or if it's a subdomain of neupgroup.com
        return allowedImageHosts.includes(hostname) || hostname === 'neupgroup.com' || hostname.endsWith('.neupgroup.com');
    } catch (e) {
        return false; // Invalid URL format
    }
}


// Base Enums
export const ListingPurposeOptions = ['Sale', 'Rent', 'Lease', 'Exchange'] as const;
export const ListingPurposeSchema = z.preprocess(
    (val) => {
        if (typeof val === 'string') {
            const lowerVal = val.toLowerCase();
            const capitalizedVal = lowerVal.charAt(0).toUpperCase() + lowerVal.slice(1);
            if (ListingPurposeOptions.map(o => o.toLowerCase()).includes(lowerVal)) {
                return capitalizedVal;
            }
        }
        return val;
    },
    z.enum(ListingPurposeOptions)
);
export const ListingPurposesSchema = z.array(z.enum(ListingPurposeOptions)).min(1, "Please select at least one purpose.");
export const ListingCategorySchema = z.enum(['House', 'Bungalow', 'Villa', 'Multiplex', 'Land', 'Apartment', 'Penthouse', 'Commercial Space', 'Shop Space', 'Flat']);
export const ListingBaseTypeSchema = z.enum(['House', 'Land', 'Apartment', 'Space']);
export const ListingUsageTypeSchema = z.enum(['Residential', 'Semi-Commercial', 'Commercial', 'Industrial', 'Agricultural']);
export const LandFacingSchema = z.enum(['North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West']);

// Area value schema — matches the nested shape written by AreaInput
export const AreaValueSchema = z.object({
    // Aana system
    ropani: z.coerce.number().optional(),
    aana:   z.coerce.number().optional(),
    paisa:  z.coerce.number().optional(),
    daam:   z.coerce.number().optional(),
    // Kattha system
    bigha:  z.coerce.number().optional(),
    kattha: z.coerce.number().optional(),
    dhur:   z.coerce.number().optional(),
    // Metric
    sqft:   z.coerce.number().optional(),
    sqm:    z.coerce.number().optional(),
}).optional();
export type AreaValue = z.infer<typeof AreaValueSchema>;

/** Convert entered area values to square metres for storage. */
export function areaValueToSqm(v: AreaValue | number | undefined | null): number {
    if (v == null) return 0;
    if (typeof v === 'number') return v;
    const ropani = (v.ropani ?? 0) * 508.72;
    const aana   = (v.aana   ?? 0) * 31.8;
    const paisa  = (v.paisa  ?? 0) * 7.95;
    const daam   = (v.daam   ?? 0) * 1.9875;
    const bigha  = (v.bigha  ?? 0) * 6772.63;
    const kattha = (v.kattha ?? 0) * 338.63;
    const dhur   = (v.dhur   ?? 0) * 16.93;
    const sqft   = (v.sqft   ?? 0) * 0.092903;
    const sqm    = (v.sqm    ?? 0);
    return ropani + aana + paisa + daam + bigha + kattha + dhur + sqft + sqm;
}

// Land Schemas
export const LandUsageSchema = z.enum(['Vacant', 'Developed', 'Under-Construction']);
export const LandZoningSchema = z.enum(['Residential', 'Commercial', 'Industrial', 'Agricultural']);
export const LandTopographySchema = z.enum(['Flat', 'Hilly', 'Sloped']);
export const LandDetailsSchema = z.object({
    area: AreaValueSchema,
    frontage: z.coerce.number({invalid_type_error: "Frontage must be a number"}).optional(),
    depth: z.coerce.number({invalid_type_error: "Depth must be a number"}).optional(),
    facing: LandFacingSchema.optional(),
    usage: LandUsageSchema.optional(),
    zoning: LandZoningSchema.optional(),
    topography: LandTopographySchema.optional(),
});
export type LandDetails = z.infer<typeof LandDetailsSchema>;
export const PlotDetailsSchema = z.object({
    id: z.string().min(1, "Plot ID is required."),
    area: AreaValueSchema,
    frontage: z.coerce.number({invalid_type_error: "Frontage must be a number"}).optional(),
    depth: z.coerce.number({invalid_type_error: "Depth must be a number"}).optional(),
    zoning: LandZoningSchema.optional(),
    topography: LandTopographySchema.optional(),
});
export type PlotDetails = z.infer<typeof PlotDetailsSchema>;

// Apartment Schemas
export const FurnishingStatusSchema = z.enum(['Furnished', 'Semi-Furnished', 'Unfurnished']);
export const ApartmentDetailsSchema = z.object({
    furnishing: FurnishingStatusSchema.optional(),
    onFloor: z.coerce.number().optional(),
});
export type ApartmentDetails = z.infer<typeof ApartmentDetailsSchema>;
export const ApartmentUnitSchema = z.object({
    id: z.string().min(1, "Unit ID is required."),
    area: AreaValueSchema,
    onFloor: z.coerce.number().optional(),
    furnishing: FurnishingStatusSchema.optional(),
    bedrooms: z.coerce.number().optional(),
    bathrooms: z.coerce.number().optional(),
    kitchens: z.coerce.number().optional(),
    diningRooms: z.coerce.number().optional(),
});
export type ApartmentUnit = z.infer<typeof ApartmentUnitSchema>;

function stripHtmlTags(value: string) {
    return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

// Detailed Schemas (Location, Pricing, etc.)
export const CurrencySchema = z.enum(['NPR', 'USD', 'INR']);
export const ListingPriceBasisSchema = z.enum(['total', 'perUnit', 'perMonth', 'perYear', 'perUnitPerMonth', 'perUnitPerYear']);
export type ListingPriceBasis = z.infer<typeof ListingPriceBasisSchema>;
export const DistanceUnitSchema = z.enum(['km', 'miles', 'meters', 'feet', 'yards']);
export const RoadTypeSchema = z.enum(['Blacktop', 'Gravel', 'Dirt']);
export const RoadConditionSchema = z.enum(['Good', 'Fair', 'Poor']);
export const RoadAccessibilitySchema = z.enum(['All-Weather', 'Seasonal', 'Unpaved']);
export const PricingBasisSchema = z.enum([
    'house-rent',
    'land-sale-unit',
    'land-rent-unit',
    'land-rent-flat',
    'apartment-rent',
    'house-sale-flat',
    'house-rent-monthly',
    'house-rent-annual',
    'land-sale-per-aana',
    'land-sale-per-ropani',
    'land-sale-per-sqft',
    'land-sale-flat',
    'land-rent-monthly-per-aana',
    'land-rent-monthly-per-ropani',
    'land-rent-monthly-per-sqft',
    'land-rent-monthly-flat',
    'land-rent-annual-flat',
    'apartment-sale-flat',
    'apartment-rent-monthly',
    'apartment-rent-annual',
    'flat-price',
    'per-month',
    'per-annum',
    'per-aana',
    'per-ropani',
    'per-sqft',
    'per-month-flat',
    'per-annum-flat',
    'per-month-per-aana',
    'per-month-per-ropani',
    'per-month-per-sqft',
    'one-time-total(house/apartment)',
    'per-unit-once(land)',
    'per-unit-timely(rental)',
    'per-unit-once-range(apartments)',
]).or(ListingPriceBasisSchema);
export const PricingOptionsSchema = z.enum(['cash', 'loan', 'mortgage', 'instalment']);
export const EarningsTypeSchema = z.enum(['rental', 'income']);

// Preprocessors for empty strings in forms
const emptyStringToUndefinedNumber = z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.coerce.number().optional()
);
const emptyPriceMapValueToUndefinedNumber = z.preprocess(
    (val) => (val === "" || (typeof val === "number" && Number.isNaN(val)) ? undefined : val),
    z.coerce.number().min(0).optional()
);
const optionalPriceMapSchema = z.preprocess((val) => {
    if (!val || typeof val !== "object" || Array.isArray(val)) return undefined;
    const cleaned = Object.fromEntries(
        Object.entries(val as Record<string, unknown>).filter(([, entry]) =>
            entry !== undefined &&
            entry !== null &&
            entry !== "" &&
            !(typeof entry === "number" && Number.isNaN(entry))
        )
    );
    return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}, z.record(z.coerce.number().min(0)).optional());
const optionalBooleanMapSchema = z.preprocess((val) => {
    if (!val || typeof val !== "object" || Array.isArray(val)) return undefined;
    const cleaned = Object.fromEntries(
        Object.entries(val as Record<string, unknown>).filter(([, entry]) =>
            entry !== undefined && entry !== null && entry !== ""
        )
    );
    return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}, z.record(z.boolean()).optional());
const optionalStringMapSchema = z.preprocess((val) => {
    if (!val || typeof val !== "object" || Array.isArray(val)) return undefined;
    const cleaned = Object.fromEntries(
        Object.entries(val as Record<string, unknown>).filter(([, entry]) =>
            entry !== undefined && entry !== null && entry !== ""
        )
    );
    return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}, z.record(z.string()).optional());
const emptyStringToUndefinedInt = z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.coerce.number().int().optional()
);

export const StructuredLocationSchema = z.object({
    country: z.string().optional(),
    province: z.string().optional(),
    district: z.string().optional(),
    municipality: z.string().optional(),
    ward: emptyStringToUndefinedInt,
    street: z.string().optional(),
    landmark: z.string().optional(),
    coordinates: z.string().optional(),
});
export type StructuredLocation = z.infer<typeof StructuredLocationSchema>;

export const PricingSchema = z.object({
    priceCurrency: CurrencySchema.default('NPR'),
    priceDisplayMode: z.enum(['show-price', 'price-on-call', 'offer-yours-first']).default('show-price'),
    maximum: emptyStringToUndefinedNumber,
    minimum: emptyStringToUndefinedNumber,
    listed: emptyPriceMapValueToUndefinedNumber,
    negotiable: emptyPriceMapValueToUndefinedNumber.nullable().default(null),
    basis: PricingBasisSchema.optional(),
    basisPrices: optionalPriceMapSchema,
    basisNegotiable: optionalBooleanMapSchema,
    basisNegotiablePrices: optionalPriceMapSchema,
    basisFrequencies: optionalStringMapSchema,
    basisUnits: optionalStringMapSchema,
    options: z.string().optional(), // Comma-separated string from form
});
export type Pricing = z.infer<typeof PricingSchema>;

export const RoadAccessDetailsSchema = z.object({
    type: RoadTypeSchema.optional(),
    width: emptyStringToUndefinedNumber,
    widthUnit: z.enum(['ft', 'm']).default('ft'),
    directionFromProperty: z.string().optional(),
});
export type RoadAccessDetails = z.infer<typeof RoadAccessDetailsSchema>;

export const DistancingSchema = z.object({
    unit: DistanceUnitSchema.default('km'),
    temple: emptyStringToUndefinedNumber,
    mainRoad: emptyStringToUndefinedNumber,
    airport: emptyStringToUndefinedNumber,
    school: emptyStringToUndefinedNumber,
});
export type Distancing = z.infer<typeof DistancingSchema>;

export const EarningsSchema = z.object({
    type: EarningsTypeSchema.optional(),
    monthly: emptyStringToUndefinedNumber,
    yearly: emptyStringToUndefinedNumber,
    currency: CurrencySchema.default('USD'),
});
export type Earnings = z.infer<typeof EarningsSchema>;

// Document and Owner Schemas
export const ListingDocumentUrlSchema = z.object({
    value: z.string().url({message: "Please enter a valid URL."}).or(z.literal('')),
});

export const ListingDocumentSchema = z.object({
    name: z.string().min(1, "Document name is required."),
    urls: z.array(ListingDocumentUrlSchema),
});
export type ListingDocument = z.infer<typeof ListingDocumentSchema>;

export const OwnerSchema = z.object({
    ownerClientId: z.string({ required_error: "Please select a client owner." }).min(1, "Please select a client owner."),
    isPrimaryOwner: z.boolean().optional().default(false),
    clientName: z.string().optional(),
    clientEmail: z.string().optional(),
    clientPhone: z.string().optional(),
});
export type Owner = z.infer<typeof OwnerSchema>;

export type ListingMarketingContent = {
    id: string;
    platform: string;
    url: string;
    content: string | null;
    addedOn: string;
};

// Main Property Interface and Schemas
export interface Listing {
    id: string;
    title: string;
    description: string;
    price: {
        currency: string;
        basis: ListingPriceBasis | null;
        amount: number | null;
    };
    locationId: string;
    location: string;
    bedrooms: number;
    bathrooms: number;
    area: number;
    facing?: z.infer<typeof LandFacingSchema>;
    buildStart?: number;
    buildCompleted?: string;
    purpose: z.infer<typeof ListingPurposeSchema>;
    category: z.infer<typeof ListingCategorySchema>;
    subType?: string;
    type: z.infer<typeof ListingUsageTypeSchema>;
    images: string[];
    features?: string[];
    amenities: string[];
    agency: Agency;
    listingAgent?: string;
    listingAgentId?: string;
    listingAgentImage?: string;
    isOwnerListing?: boolean;
    isFeatured?: boolean;
    isApproved?: boolean;
    status?: 'drafting' | 'pending' | 'active' | 'sold' | 'on_hold' | 'archieved' | 'inactive' | 'rejected' | 'deleted';
    soldOn?: string | null;
    createdAt?: string; // ISO 8601 date string
    updatedAt?: string; // ISO 8601 date string
    embedding?: number[];
    floors?: number;
    onFloor?: number;
    roadAccess?: number; // stored in meters
    latitude?: number;
    longitude?: number;
    kitchens?: number;
    diningRooms?: number;
    livingRooms?: number;
    attachedBathrooms?: number;
    homeOffices?: number;
    libraries?: number;
    studyRooms?: number;
    meetingRooms?: number;
    guestRooms?: number;
    workersCabins?: number;
    poojaRooms?: number;
    storeRooms?: number;
    carParkingSpots?: number;
    bikeParkingSpots?: number;
    slug?: string;
    landDetails?: LandDetails;
    plots?: PlotDetails[];
    apartmentDetails?: ApartmentDetails;
    apartmentUnits?: ApartmentUnit[];
    structuredLocation?: StructuredLocation;
    details?: Record<string, any>;
    pricing?: Omit<Pricing, 'listed' | 'basis' | 'basisPrices' | 'basisNegotiable' | 'basisNegotiablePrices' | 'basisFrequencies' | 'basisUnits' | 'priceCurrency'> & { options?: string[] };
    roadAccessDetails?: RoadAccessDetails;
    distancing?: Distancing;
    earnings?: Earnings;
    owner?: Owner; // For backward compatibility
    owners?: Owner[];
    marketingContent?: ListingMarketingContent[];
    documents?: ListingDocument[];
}

export const CreateListingSchema = z.object({
    title: z.string().min(3, {message: "Title must be at least 3 characters long."}),
    description: z.preprocess(
        (val) => typeof val === "string" ? stripHtmlTags(val) : val,
        z.string().min(10, {message: "Description must be at least 10 characters long."})
    ),
    purpose: ListingPurposeSchema,
    category: ListingCategorySchema,
    subType: z.string().trim().min(1).optional(),
    types: z.array(ListingUsageTypeSchema).min(1, "Please select at least one property nature."),

    // Property Details
    area: AreaValueSchema,
    facing: LandFacingSchema.optional(),
    buildStart: emptyStringToUndefinedInt,
    buildCompleted: z.preprocess(
        (value) => typeof value === 'number'
            ? /^\d{8}$/.test(String(value))
                ? `${String(value).slice(0, 4)}-${String(value).slice(4, 6)}-${String(value).slice(6, 8)}`
                : String(value)
            : value,
        z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD for the construction end date.').optional()
            .refine((value) => {
                if (!value) return true;
                const [year, month, day] = value.split('-').map(Number);
                return month >= 1 && month <= 12 && day >= 1 && day <= new Date(year, month, 0).getDate();
            }, 'Enter a real calendar date.')
    ),

    // Room Details
    bedrooms: z.coerce.number().int().min(0),
    bathrooms: z.coerce.number().int().min(0),
    kitchens: emptyStringToUndefinedInt,
    diningRooms: emptyStringToUndefinedInt,
    livingRooms: emptyStringToUndefinedInt,
    attachedBathrooms: emptyStringToUndefinedInt,
    homeOffices: emptyStringToUndefinedInt,
    libraries: emptyStringToUndefinedInt,
    studyRooms: emptyStringToUndefinedInt,
    meetingRooms: emptyStringToUndefinedInt,
    guestRooms: emptyStringToUndefinedInt,
    workersCabins: emptyStringToUndefinedInt,
    poojaRooms: emptyStringToUndefinedInt,
    storeRooms: emptyStringToUndefinedInt,
    carParkingSpots: emptyStringToUndefinedInt,
    bikeParkingSpots: emptyStringToUndefinedInt,

    // Generic Details
    floors: emptyStringToUndefinedInt,
    onFloor: emptyStringToUndefinedInt,
    roadAccess: emptyStringToUndefinedNumber,
    amenities: z.string().optional(), // Raw string from textarea
    features: z.array(z.string().min(1)).optional().default([]),

    // SEO Fields — removed
    // metaTitle, metaDescription, metaTags, slug are no longer part of the form

    // Listing/Agent Details
    listingAgent: z.string().optional(),
    listingAgentAccountId: z.string().optional(),
    isOwnerListing: z.boolean().optional().default(false),
    isPrivate: z.boolean().optional().default(false),
    showMap: z.boolean().optional().default(true),
    showOwnerInformation: z.boolean().optional().default(true),

    // Land Details
    landDetails: LandDetailsSchema.optional(),
    plots: z.array(PlotDetailsSchema).optional(),
    // Apartment Details
    apartmentDetails: ApartmentDetailsSchema.optional(),
    apartmentUnits: z.array(ApartmentUnitSchema).optional(),
    // New Detailed Schemas for Form
    locationId: z.string().uuid({ message: 'Select a location from the location list.' }),
    structuredLocation: StructuredLocationSchema.optional(),
    pricing: PricingSchema.optional(),
    roadAccessDetails: RoadAccessDetailsSchema.optional(),
    distancing: DistancingSchema.optional(),
    earnings: EarningsSchema.optional(),
    owners: z.array(OwnerSchema)
        .max(4, 'You can add up to 4 owners.')
        .refine((owners) => new Set(owners.map((owner) => owner.ownerClientId)).size === owners.length, {
            message: 'The same client cannot be selected more than once.',
        })
        .optional(),
    documents: z.array(ListingDocumentSchema).optional(),
    images: z.array(z.string().url({message: "Please enter a valid URL."}).or(z.literal(''))).optional()
        .refine(
            (images) => images ? images.every(isValidImageUrl) : true,
            {
                message: "One or more image URLs are from an unauthorized domain. Please use an approved image domain such as lalpurjanepal.com.np or neupgroup.com."
            }
        ),
});
export const UpdateListingSchema = CreateListingSchema;
export type CreateListingFormValues = z.infer<typeof CreateListingSchema>;
export type UpdateListingFormValues = CreateListingFormValues;

export const ListingCreationPayloadSchema = z.object({
    soldOn: z.string().datetime().nullable().optional(),
    basics: z.object({
        type: ListingBaseTypeSchema,
        nature: z.array(ListingUsageTypeSchema).min(1),
        purpose: ListingPurposeSchema,
    }),
    media: z.array(z.object({
        type: z.string().min(1),
        meta: z.record(z.unknown()).or(z.string()),
        resource: z.string().url(),
        alt: z.string().optional(),
    })).min(1, 'Select or capture at least one photo.'),
    specifics: z.record(z.unknown()).optional(),
    propertySpecifics: z.record(z.unknown()).optional(),
    construction: z.object({
        startedOn: z.union([z.string(), z.number()]).optional(),
        startedOnType: z.enum(['YYYY', 'YYYYMM', 'YYYYMMDD']).optional(),
        endedOn: z.union([z.string(), z.number()]).optional(),
        endedOnType: z.enum(['YYYY', 'YYYYMM', 'YYYYMMDD']).optional(),
    }).optional(),
    earnings: EarningsSchema.optional(),
    spacings: z.record(z.unknown()).default({}),
    roadAccess: z.union([z.record(z.unknown()), z.array(z.record(z.unknown()))]).default({}),
    features: z.array(z.string().min(1)).optional().default([]),
    location: z.object({
        id: z.string().uuid(),
        geo: z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).optional(),
        structured: StructuredLocationSchema.optional(),
    }),
    pricing: z.record(z.unknown()).default({}),
    listingCopy: z.object({ title: z.string().min(3), description: z.string().min(10) }),
    owner: z.object({ owners: z.array(OwnerSchema).max(4).optional() }).optional(),
    documents: z.array(ListingDocumentSchema).optional(),
    representative: z.array(z.object({ accountId: z.string().min(1), role: z.enum(['listingOwner', 'listingParty', 'listingSubParty']) })).optional(),
    publishing: z.object({ isPrivate: z.boolean().optional(), showMap: z.boolean().optional(), showOwnerInformation: z.boolean().optional() }).optional(),
}).strict().refine((payload) => payload.specifics !== undefined || payload.propertySpecifics !== undefined, {
    message: 'Provide listing specifics.',
    path: ['specifics'],
});

export type ListingCreationPayload = z.input<typeof ListingCreationPayloadSchema>;
export type ValidatedListingCreationPayload = z.output<typeof ListingCreationPayloadSchema>;

export type CreateListingInput =
    Omit<CreateListingFormValues, 'amenities' | 'images' | 'pricing' | 'owners' | 'purpose' | 'area' | 'landDetails' | 'plots' | 'apartmentUnits'>
    & {
    purpose: Listing['purpose'];
    price: number;
    location: string;
    area: number;
    agency?: string | null;
    listingOwner?: string | null;
    /** @deprecated Use listingOwner for persisted property ownership. */
    agent?: string | null;
    amenities: string[];
    features?: string[];
    images: string[];
    metaTags?: string[];
    landDetails?: LandDetails;
    plots?: PlotDetails[];
    apartmentDetails?: ApartmentDetails;
    apartmentUnits?: ApartmentUnit[];
    pricing?: Omit<Pricing, 'options'> & { options?: string[] };
    details?: Record<string, any>;
    owners?: Owner[];
};
export type UpdateListingInput = CreateListingInput;


// Property Request
export const ListingRequestStatusSchema = z.enum(['new', 'contacted', 'closed']);

export const CreateListingRequestSchema = z.object({
  name: z.string().min(2, "Name is required."),
  email: z.string().email("Please enter a valid email address."),
  phone: z.string().optional(),
  location: z.string().optional(),
  propertyType: ListingCategorySchema.optional(),
  bedrooms: z.coerce.number().optional(),
  bathrooms: z.coerce.number().optional(),
  budget: z.coerce.number().optional(),
  remarks: z.string().optional(),
  submittedBy: z.string().optional(), // Verified accountId from gRPC session
});
export type CreateListingRequestFormValues = z.infer<typeof CreateListingRequestSchema>;

export interface ListingRequest {
  id: string;
  name: string;
  email: string;
  phone?: string;
  location?: string;
  propertyType?: z.infer<typeof ListingCategorySchema>;
  bedrooms?: number;
  bathrooms?: number;
  budget?: number;
  remarks?: string;
  submittedBy?: string; // Verified accountId
  status: z.infer<typeof ListingRequestStatusSchema>;
  createdAt: string; // ISO string
}

// Sales Request
export const SalesRequestStatusSchema = z.enum(['new', 'contacted', 'closed']);

export const CreateSalesRequestSchema = z.object({
  name: z.string().min(2, "Name is required."),
  email: z.string().email("Please enter a valid email address."),
  phone: z.string().min(1, "Phone number is required."),
  propertyLocation: z.string().min(5, "Please provide a property location."),
  propertyType: z.string().min(3, "Please specify the property type."),
  remarks: z.string().optional(),
  submittedBy: z.string().optional(), // Verified accountId from gRPC session
});
export type CreateSalesRequestFormValues = z.infer<typeof CreateSalesRequestSchema>;

export interface SalesRequest {
  id: string;
  name: string;
  email: string;
  phone: string;
  propertyLocation: string;
  propertyType: string;
  remarks?: string;
  submittedBy?: string; // Verified accountId
  status: z.infer<typeof SalesRequestStatusSchema>;
  createdAt: string; // ISO string
}

// Visit Request
export const VisitRequestStatusSchema = z.enum(['new', 'confirmed', 'completed', 'cancelled']);

export const CreateVisitRequestSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(2, "Name is required."),
  email: z.string().email("Please enter a valid email address."),
  phone: z.string().optional(),
  preferred_date: z.string().min(1, "Please select a date."),
  preferred_time: z.string().optional(),
  submittedBy: z.string().optional(), // Verified accountId from gRPC session
});
export type CreateVisitRequestFormValues = z.infer<typeof CreateVisitRequestSchema>;

export interface VisitRequest {
    id: string;
    slug?: string;
    propertyTitle: string; // Denormalized
    agentId: string; // Denormalized
    agentName: string; // Denormalized
    name: string;
    email: string;
    phone?: string;
    preferred_date: string; // YYYY-MM-DD
    preferred_time?: string; // HH:mm
    submittedBy?: string; // Verified accountId
    status: z.infer<typeof VisitRequestStatusSchema>;
    createdAt: string; // ISO string
}

// User Preferences and Activity Tracking
export type ListingActivityEvent = {
    type: 'view' | 'save' | 'share' | 'call' | 'inquiry' | 'visit_request' | 'mortgage_request' | 'page_view';
    duration?: number; // in seconds, only for 'page_view'
    page?: string; // The page where the event occurred
};

export interface UserPreferences {
    userId: string;
    updatedAt: string; // ISO String
    preferences: {
        location: { [key: string]: { [key in ListingActivityEvent['type']]?: number } };
        district: { [key: string]: { [key in ListingActivityEvent['type']]?: number } };
        budget_range: { [key: string]: { [key in ListingActivityEvent['type']]?: number } };
        type: { [key: string]: { [key in ListingActivityEvent['type']]?: number } };
        category: { [key: string]: { [key in ListingActivityEvent['type']]?: number } };
    };
    totalViews: number;
    totalSaves: number;
    totalInquiries: number;
    totalTimeSpentInSeconds: number;
}
