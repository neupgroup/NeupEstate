-- Move land-specific fields into the existing land detail table.
ALTER TABLE public.listings_details__land
  ADD COLUMN IF NOT EXISTS "frontage" numeric(18,8),
  ADD COLUMN IF NOT EXISTS "depth" numeric(18,8),
  ADD COLUMN IF NOT EXISTS "usage" varchar(50),
  ADD COLUMN IF NOT EXISTS "zoning" varchar(50),
  ADD COLUMN IF NOT EXISTS "topography" varchar(50),
  ADD COLUMN IF NOT EXISTS "plots" jsonb;

INSERT INTO public.listings_details__land (
  listings_id, area, facing, "roadAccess", "plotShape", "cornerPlot", "waterAvailable",
  "electricityAvailable", "boundaryWall", "frontage", "depth", "usage", "zoning", "topography", "plots"
)
SELECT listing.id,
  COALESCE(NULLIF(listing."landDetails"->'area'->>'sqm', '')::numeric,
           NULLIF(listing."landDetails"->'area'->>'sqft', '')::numeric * 0.092903,
           NULLIF(listing."landDetails"->>'area', '')::numeric,
           0),
  COALESCE(listing."landDetails"->>'facing', ''), 0, '', false, false, false, false,
  NULLIF(listing."landDetails"->>'frontage', '')::numeric,
  NULLIF(listing."landDetails"->>'depth', '')::numeric,
  listing."landDetails"->>'usage', listing."landDetails"->>'zoning', listing."landDetails"->>'topography', listing.plots
FROM public.listings AS listing
WHERE listing.type = 'LAND'::"PropertyType"
  AND (listing."landDetails" IS NOT NULL OR listing.plots IS NOT NULL)
ON CONFLICT (listings_id) DO UPDATE SET
  area = CASE WHEN EXCLUDED.area <> 0 THEN EXCLUDED.area ELSE public.listings_details__land.area END,
  facing = CASE WHEN EXCLUDED.facing <> '' THEN EXCLUDED.facing ELSE public.listings_details__land.facing END,
  "frontage" = COALESCE(EXCLUDED."frontage", public.listings_details__land."frontage"),
  "depth" = COALESCE(EXCLUDED."depth", public.listings_details__land."depth"),
  "usage" = COALESCE(EXCLUDED."usage", public.listings_details__land."usage"),
  "zoning" = COALESCE(EXCLUDED."zoning", public.listings_details__land."zoning"),
  "topography" = COALESCE(EXCLUDED."topography", public.listings_details__land."topography"),
  "plots" = COALESCE(EXCLUDED."plots", public.listings_details__land."plots");

-- Store one or more road records per listing. Road width is retained as a number; legacy units were feet.
CREATE TABLE public.listing_details_road (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  direction_from_property varchar(50),
  listings_id uuid NOT NULL,
  type varchar(50),
  width numeric(18,8),
  CONSTRAINT listing_details_road_pkey PRIMARY KEY (id),
  CONSTRAINT listing_details_road_listings_id_fkey FOREIGN KEY (listings_id)
    REFERENCES public.listings(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX listing_details_road_listings_id_idx ON public.listing_details_road(listings_id);

INSERT INTO public.listing_details_road (listings_id, type, width)
SELECT listing.id,
       listing."roadAccessDetails"->>'type',
       COALESCE(NULLIF(listing."roadAccessDetails"->>'width', '')::numeric,
                NULLIF(listing."roadAccessDetails"->>'widthValue', '')::numeric)
FROM public.listings AS listing
WHERE listing."roadAccessDetails" IS NOT NULL
  AND (listing."roadAccessDetails" ? 'type' OR listing."roadAccessDetails" ? 'width' OR listing."roadAccessDetails" ? 'widthValue');

ALTER TABLE public.listings
  DROP COLUMN "roadAccessDetails",
  DROP COLUMN "landDetails",
  DROP COLUMN plots;
