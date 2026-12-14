UPDATE "listings_logs"
SET "status" = CASE
  WHEN "legacy_is_approved" IS TRUE THEN 'approved'::"ListingLogStatus"
  WHEN "legacy_is_approved" IS FALSE THEN 'rejected'::"ListingLogStatus"
  ELSE "status"
END
WHERE "legacy_is_approved" IS NOT NULL;

UPDATE "listings" AS listing
SET "status" = 'deleted'::"PropertyStatus"
WHERE EXISTS (
  SELECT 1
  FROM "listings_logs" AS log
  WHERE log."listing_id" = listing."id"
    AND log."is_deleted" = true
);

ALTER TABLE "listings_logs"
  DROP CONSTRAINT IF EXISTS "listings_logs_created_by_id_fkey",
  DROP CONSTRAINT IF EXISTS "listings_logs_working_profile_id_fkey";

DROP INDEX IF EXISTS "listings_logs_listing_id_is_deleted_idx";
DROP INDEX IF EXISTS "listings_logs_created_by_id_idx";
DROP INDEX IF EXISTS "listings_logs_working_profile_id_idx";
DROP INDEX IF EXISTS "listings_logs_modified_on_idx";

ALTER TABLE "listings_logs" RENAME COLUMN "created_for_id" TO "owner_id";
ALTER INDEX IF EXISTS "listings_logs_created_for_id_idx" RENAME TO "listings_logs_owner_id_idx";
ALTER TABLE "listings_logs" RENAME CONSTRAINT "listings_logs_created_for_id_fkey" TO "listings_logs_owner_id_fkey";

ALTER TABLE "listings_logs"
  DROP COLUMN "created_by_id",
  DROP COLUMN "working_profile_id",
  DROP COLUMN "modified_on",
  DROP COLUMN "deleted_on",
  DROP COLUMN "legacy_is_approved",
  DROP COLUMN "is_deleted";
