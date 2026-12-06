-- Move creation drafts to PENDING and map rental completion to SOLD before removing enum values.
UPDATE public.listings
SET status = 'PENDING'::"PropertyStatus"
WHERE status::text = 'pendingCreation';

UPDATE public.listings
SET status = 'SOLD'::"PropertyStatus"
WHERE status::text = 'RENTED';

-- Archived rows remain retained and excluded by isDeleted while using a supported status.
UPDATE public.listings
SET status = 'PENDING'::"PropertyStatus",
    "isDeleted" = true
WHERE status::text = 'ARCHIVED';

CREATE TYPE "PropertyStatus_new" AS ENUM (
  'AWAITING_CREATION',
  'AWAITING_DELETION',
  'PENDING',
  'ACTIVE',
  'SOLD'
);

ALTER TABLE public.listings
  ALTER COLUMN status DROP DEFAULT,
  ALTER COLUMN status TYPE "PropertyStatus_new"
    USING (status::text::"PropertyStatus_new");

DROP TYPE "PropertyStatus";
ALTER TYPE "PropertyStatus_new" RENAME TO "PropertyStatus";

ALTER TABLE public.listings
  ALTER COLUMN status SET DEFAULT 'PENDING'::"PropertyStatus";
