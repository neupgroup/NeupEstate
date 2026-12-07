-- Keep existing creation form snapshots in the existing listing creation log before removing draft-only columns.
UPDATE public.listings_logs AS log
SET data = listing.draft_data,
    requested_by = COALESCE(log.requested_by, listing.draft_owner_id),
    modified_on = COALESCE(listing."updatedAt", log.modified_on)
FROM public.listings AS listing
WHERE log.listing_id = listing.id
  AND log.status IN ('creation_draft', 'creation_pending', 'creating')
  AND listing.draft_data IS NOT NULL;

INSERT INTO public.listings_logs (
  id, listing_id, requested_by, data, status, legacy_is_approved, requested_on, modified_on
)
SELECT
  gen_random_uuid(), listing.id, listing.draft_owner_id, listing.draft_data,
  'creation_draft'::"ListingLogStatus", NULL, listing."createdAt", COALESCE(listing."updatedAt", listing."createdAt")
FROM public.listings AS listing
WHERE listing.draft_data IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.listings_logs AS log
    WHERE log.listing_id = listing.id
      AND log.status IN ('creation_draft', 'creation_pending', 'creating')
      AND log.legacy_is_approved IS NULL
  );

-- Move the commonly used form values onto their listing columns.
UPDATE public.listings AS listing
SET title = COALESCE(listing.title, NULLIF(listing.draft_data->>'title', '')),
    description = COALESCE(listing.description, NULLIF(listing.draft_data->>'description', '')),
    type = COALESCE(listing.type, CASE lower(COALESCE(listing.draft_data->>'category', listing.draft_data->>'type', ''))
      WHEN 'house' THEN 'HOUSE'::"PropertyType"
      WHEN 'bungalow' THEN 'HOUSE'::"PropertyType"
      WHEN 'villa' THEN 'HOUSE'::"PropertyType"
      WHEN 'multiplex' THEN 'HOUSE'::"PropertyType"
      WHEN 'apartment' THEN 'APARTMENT'::"PropertyType"
      WHEN 'penthouse' THEN 'APARTMENT'::"PropertyType"
      WHEN 'flat' THEN 'APARTMENT'::"PropertyType"
      WHEN 'land' THEN 'LAND'::"PropertyType"
      WHEN 'commercial' THEN 'COMMERCIAL'::"PropertyType"
      WHEN 'commercial space' THEN 'COMMERCIAL'::"PropertyType"
      WHEN 'shop space' THEN 'COMMERCIAL'::"PropertyType"
      ELSE NULL END),
    purpose = COALESCE(listing.purpose, CASE upper(COALESCE(listing.draft_data->>'purpose', ''))
      WHEN 'SALE' THEN 'SALE'::"PropertyPurpose"
      WHEN 'RENT' THEN 'RENT'::"PropertyPurpose"
      WHEN 'LEASE' THEN 'LEASE'::"PropertyPurpose"
      ELSE NULL END),
    location = COALESCE(listing.location, CASE
      WHEN listing.draft_data->>'locationId' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      THEN (listing.draft_data->>'locationId')::uuid ELSE NULL END),
    "priceCurrency" = COALESCE(listing."priceCurrency", left(NULLIF(listing.draft_data#>>'{pricing,priceCurrency}', ''), 3)),
    "priceBasis" = COALESCE(listing."priceBasis", CASE listing.draft_data#>>'{pricing,basis}'
      WHEN 'total' THEN 'total'::"ListingPriceBasis"
      WHEN 'perUnit' THEN 'perUnit'::"ListingPriceBasis"
      WHEN 'perMonth' THEN 'perMonth'::"ListingPriceBasis"
      WHEN 'perYear' THEN 'perYear'::"ListingPriceBasis"
      WHEN 'perUnitPerMonth' THEN 'perUnitPerMonth'::"ListingPriceBasis"
      WHEN 'perUnitPerYear' THEN 'perUnitPerYear'::"ListingPriceBasis"
      ELSE NULL END),
    "priceListed" = COALESCE(listing."priceListed", CASE
      WHEN listing.draft_data#>>'{pricing,listed}' ~ '^[0-9]+([.][0-9]+)?$'
      THEN (listing.draft_data#>>'{pricing,listed}')::numeric(22,10) ELSE NULL END),
    "priceNegotiable" = COALESCE(listing."priceNegotiable", CASE lower(listing.draft_data#>>'{pricing,negotiable}') WHEN 'true' THEN true WHEN 'false' THEN false ELSE NULL END),
    amenities = CASE WHEN jsonb_typeof(listing.draft_data->'amenities') = 'array'
      THEN ARRAY(SELECT jsonb_array_elements_text(listing.draft_data->'amenities')) ELSE listing.amenities END,
    media = CASE WHEN jsonb_typeof(listing.draft_data->'images') = 'array'
      THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('type', 'image', 'url', image.value, 'alt', '')), '[]'::jsonb)
            FROM jsonb_array_elements_text(listing.draft_data->'images') AS image(value))
      ELSE listing.media END,
    details = COALESCE(listing.details, '{}'::jsonb) || COALESCE(listing.draft_data->'details', '{}'::jsonb) ||
      (listing.draft_data - ARRAY[
        'title','description','category','type','purpose','status','images','media','pricing','location','locationId',
        'structuredLocation','latitude','longitude','amenities','metaTags','details','roadAccessDetails','distancing',
        'earnings','landDetails','plots','apartmentDetails','apartmentUnits','area','bedrooms','bathrooms','floors',
        'kitchens','livingRooms','diningRooms','carParkingSpots','bikeParkingSpots','furnished','buildYear','facing',
        'roadAccess','onFloor','balconies','lifts','blockName','unitNumber','superArea','builtUpArea','maintenanceFee',
        'showMap','showOwnerInformation','isPrivate','attachedBathrooms','homeOffices','libraries','studyRooms',
        'meetingRooms','guestRooms','workersCabins','poojaRooms','storeRooms','owners','documents','listingAgentAccountId',
        'agency','postingAgencyId','createdById','createdForId','workingProfileId','workingProfileType','transferToId',
        'created_by','transfer_to','_guidedStep','_guidedFormData','stage'
      ]::text[])
WHERE listing.draft_data IS NOT NULL;

-- Store apartment draft values in the normalized apartment table.
INSERT INTO public.listings_details__apartment (
  listings_id, bedrooms, bathrooms, "onFloor", "totalFloors", balconies, lifts,
  "carParkingSpots", "bikeParkingSpots", furnished, "blockName", "unitNumber",
  "superArea", "builtUpArea", "maintenanceFee"
)
SELECT listing.id,
  CASE WHEN listing.draft_data->>'bedrooms' ~ '^[0-9]+$' THEN (listing.draft_data->>'bedrooms')::integer ELSE 0 END,
  CASE WHEN listing.draft_data->>'bathrooms' ~ '^[0-9]+$' THEN (listing.draft_data->>'bathrooms')::integer ELSE 0 END,
  CASE WHEN COALESCE(listing.draft_data#>>'{apartmentDetails,onFloor}', listing.draft_data->>'onFloor') ~ '^[0-9]+$' THEN COALESCE(listing.draft_data#>>'{apartmentDetails,onFloor}', listing.draft_data->>'onFloor')::integer ELSE 0 END,
  CASE WHEN listing.draft_data->>'floors' ~ '^[0-9]+$' THEN (listing.draft_data->>'floors')::integer ELSE 0 END,
  CASE WHEN listing.draft_data#>>'{apartmentDetails,balconies}' ~ '^[0-9]+$' THEN (listing.draft_data#>>'{apartmentDetails,balconies}')::integer ELSE 0 END,
  CASE WHEN listing.draft_data#>>'{apartmentDetails,lifts}' ~ '^[0-9]+$' THEN (listing.draft_data#>>'{apartmentDetails,lifts}')::integer ELSE 0 END,
  CASE WHEN listing.draft_data->>'carParkingSpots' ~ '^[0-9]+$' THEN (listing.draft_data->>'carParkingSpots')::integer ELSE 0 END,
  CASE WHEN listing.draft_data->>'bikeParkingSpots' ~ '^[0-9]+$' THEN (listing.draft_data->>'bikeParkingSpots')::integer ELSE 0 END,
  lower(COALESCE(listing.draft_data#>>'{apartmentDetails,furnishing}', listing.draft_data->>'furnished', '')) IN ('true','furnished','semi-furnished'),
  COALESCE(listing.draft_data#>>'{apartmentDetails,blockName}', ''),
  COALESCE(listing.draft_data#>>'{apartmentDetails,unitNumber}', ''),
  CASE WHEN COALESCE(listing.draft_data->>'area', listing.draft_data#>>'{area,sqm}', listing.draft_data#>>'{area,sqft}', listing.draft_data#>>'{apartmentDetails,superArea}') ~ '^[0-9]+([.][0-9]+)?$' THEN COALESCE(listing.draft_data->>'area', listing.draft_data#>>'{area,sqm}', listing.draft_data#>>'{area,sqft}', listing.draft_data#>>'{apartmentDetails,superArea}')::numeric(18,8) ELSE 0 END,
  CASE WHEN COALESCE(listing.draft_data#>>'{apartmentDetails,builtUpArea}', listing.draft_data->>'area', listing.draft_data#>>'{area,sqm}', listing.draft_data#>>'{area,sqft}') ~ '^[0-9]+([.][0-9]+)?$' THEN COALESCE(listing.draft_data#>>'{apartmentDetails,builtUpArea}', listing.draft_data->>'area', listing.draft_data#>>'{area,sqm}', listing.draft_data#>>'{area,sqft}')::numeric(18,8) ELSE 0 END,
  CASE WHEN listing.draft_data#>>'{apartmentDetails,maintenanceFee}' ~ '^[0-9]+([.][0-9]+)?$' THEN (listing.draft_data#>>'{apartmentDetails,maintenanceFee}')::numeric(18,8) ELSE 0 END
FROM public.listings AS listing
WHERE listing.draft_data IS NOT NULL
  AND listing.type = 'APARTMENT'::"PropertyType"
  AND (listing.draft_data ? 'area' OR listing.draft_data ? 'apartmentDetails')
ON CONFLICT (listings_id) DO UPDATE SET
  bedrooms = EXCLUDED.bedrooms,
  bathrooms = EXCLUDED.bathrooms,
  "onFloor" = EXCLUDED."onFloor",
  "totalFloors" = EXCLUDED."totalFloors",
  balconies = EXCLUDED.balconies,
  lifts = EXCLUDED.lifts,
  "carParkingSpots" = EXCLUDED."carParkingSpots",
  "bikeParkingSpots" = EXCLUDED."bikeParkingSpots",
  furnished = EXCLUDED.furnished,
  "blockName" = EXCLUDED."blockName",
  "unitNumber" = EXCLUDED."unitNumber",
  "superArea" = EXCLUDED."superArea",
  "builtUpArea" = EXCLUDED."builtUpArea",
  "maintenanceFee" = EXCLUDED."maintenanceFee";

DROP INDEX IF EXISTS public.listings_draft_owner_status_idx;
ALTER TABLE public.listings
  DROP COLUMN draft_data,
  DROP COLUMN draft_owner_id,
  DROP COLUMN "apartmentDetails";
