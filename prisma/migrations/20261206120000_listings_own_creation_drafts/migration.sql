-- Keep every listing log attached to a listing, including guided creation drafts.
-- Legacy orphan logs receive an AWAITING_CREATION listing shell before the FK is tightened.
CREATE TEMP TABLE _orphan_listing_log_map AS
SELECT id AS log_id, gen_random_uuid() AS listing_id
FROM public.listings_logs
WHERE listing_id IS NULL;

INSERT INTO public.listings (id, status, "createdAt", "updatedAt")
SELECT mapping.listing_id, 'AWAITING_CREATION'::"PropertyStatus", logs.requested_on, logs.modified_on
FROM _orphan_listing_log_map AS mapping
JOIN public.listings_logs AS logs ON logs.id = mapping.log_id;

UPDATE public.listings_logs AS logs
SET listing_id = mapping.listing_id
FROM _orphan_listing_log_map AS mapping
WHERE logs.id = mapping.log_id;

ALTER TABLE public.listings
  ALTER COLUMN slug DROP NOT NULL,
  ALTER COLUMN title DROP NOT NULL,
  ALTER COLUMN description DROP NOT NULL,
  ALTER COLUMN media DROP NOT NULL,
  ALTER COLUMN type DROP NOT NULL,
  ALTER COLUMN purpose DROP NOT NULL,
  ALTER COLUMN "priceCurrency" DROP NOT NULL,
  ALTER COLUMN "geoLocation" DROP NOT NULL,
  ALTER COLUMN location DROP NOT NULL,
  ALTER COLUMN "updatedAt" DROP NOT NULL;

ALTER TABLE public.listings_logs
  DROP CONSTRAINT IF EXISTS listings_logs_listing_id_fkey,
  ALTER COLUMN listing_id SET NOT NULL;

ALTER TABLE public.listings_logs
  ADD CONSTRAINT listings_logs_listing_id_fkey
  FOREIGN KEY (listing_id) REFERENCES public.listings(id)
  ON DELETE RESTRICT ON UPDATE CASCADE;

DROP TABLE _orphan_listing_log_map;
