ALTER TABLE "listings"
ADD COLUMN "sold_on" TIMESTAMP(3);

UPDATE "listings"
SET "sold_on" = to_date("details" ->> 'soldDate', 'YYYY-MM-DD')::timestamp(3)
WHERE "details" ->> 'soldDate' ~ '^\d{4}-\d{2}-\d{2}$';

ALTER TABLE "listings_logs"
ADD COLUMN "deleted_on" TIMESTAMP(3),
ADD COLUMN "is_deleted" BOOLEAN NOT NULL DEFAULT false;

-- Preserve listing rows that were already marked deleted by recording their state in the change log.
INSERT INTO "listings_logs" (
    "id",
    "listing_id",
    "data",
    "status",
    "legacy_is_approved",
    "requested_on",
    "modified_on",
    "responded_on",
    "is_deleted",
    "deleted_on"
)
SELECT
    gen_random_uuid(),
    listing."id",
    jsonb_build_array(jsonb_build_object('field', 'isDeleted', 'value', true)),
    'approved'::"ListingLogStatus",
    true,
    COALESCE(listing."updatedAt", listing."createdAt", CURRENT_TIMESTAMP),
    COALESCE(listing."updatedAt", listing."createdAt", CURRENT_TIMESTAMP),
    COALESCE(listing."updatedAt", listing."createdAt", CURRENT_TIMESTAMP),
    true,
    COALESCE(listing."updatedAt", listing."createdAt", CURRENT_TIMESTAMP)
FROM "listings" AS listing
WHERE listing."isDeleted" = true;

ALTER TABLE "listings"
DROP COLUMN "isDeleted";
