ALTER TABLE public.listing_details_road RENAME TO listings_road;
ALTER TABLE public.listings_road RENAME COLUMN listings_id TO listing_id;
ALTER TABLE public.listings_road RENAME CONSTRAINT listing_details_road_pkey TO listings_road_pkey;
ALTER TABLE public.listings_road RENAME CONSTRAINT listing_details_road_listings_id_fkey TO listings_road_listing_id_fkey;
ALTER INDEX public.listing_details_road_listings_id_idx RENAME TO listings_road_listing_id_idx;

WITH source AS (
  SELECT listings_id AS listing_id, "roadAccess" AS width
  FROM public.listings_details__house
  WHERE "roadAccess" IS NOT NULL
  UNION ALL
  SELECT listings_id AS listing_id, "roadAccess" AS width
  FROM public.listings_details__land
  WHERE "roadAccess" IS NOT NULL
)
UPDATE public.listings_road AS road
SET width = source.width
FROM source
WHERE road.listing_id = source.listing_id
  AND road.width IS NULL;

WITH source AS (
  SELECT listings_id AS listing_id, "roadAccess" AS width
  FROM public.listings_details__house
  WHERE "roadAccess" IS NOT NULL
  UNION ALL
  SELECT listings_id AS listing_id, "roadAccess" AS width
  FROM public.listings_details__land
  WHERE "roadAccess" IS NOT NULL
)
INSERT INTO public.listings_road (listing_id, width)
SELECT source.listing_id, source.width
FROM source
WHERE NOT EXISTS (
  SELECT 1 FROM public.listings_road AS road
  WHERE road.listing_id = source.listing_id
);

ALTER TABLE public.listings_details__house DROP COLUMN "roadAccess";
ALTER TABLE public.listings_details__land DROP COLUMN "roadAccess";
