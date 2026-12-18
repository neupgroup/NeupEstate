ALTER TABLE "listings_logs"
  ALTER COLUMN "status" DROP DEFAULT;

CREATE TYPE "ListingChangeType" AS ENUM (
  'initialized', 'creation', 'update', 'deletion', 'snapshot'
);

CREATE TYPE "ListingLogStatus_new" AS ENUM (
  'initialized', 'creating', 'created', 'pending', 'approved', 'rejected'
);

ALTER TABLE "listings_logs"
  ADD COLUMN "request_type" "ListingChangeType";

UPDATE "listings_logs"
SET "request_type" = CASE "status"::text
      WHEN 'initialized' THEN 'initialized'::"ListingChangeType"
      WHEN 'creation_draft' THEN 'creation'::"ListingChangeType"
      WHEN 'creation_pending' THEN 'creation'::"ListingChangeType"
      WHEN 'creating' THEN 'creation'::"ListingChangeType"
      WHEN 'changing' THEN 'update'::"ListingChangeType"
      WHEN 'deleting' THEN 'deletion'::"ListingChangeType"
      ELSE 'update'::"ListingChangeType"
    END;

-- Historical approved/accepted entries may be deletion records or update records.
-- Deletion lifecycle/data markers are retained in their JSON payloads; deleted
-- listing state is a second signal for historical deletion events.
UPDATE "listings_logs" AS log
SET "request_type" = CASE
  WHEN log."data"::text ILIKE '%delet%' OR log."data"::text ILIKE '%isDeleted%' THEN 'deletion'::"ListingChangeType"
  WHEN listing."status"::text = 'deleted' THEN 'deletion'::"ListingChangeType"
  WHEN jsonb_typeof(log."data") = 'array'
       AND (SELECT count(*) FROM jsonb_array_elements(log."data")) > 8
       AND EXISTS (SELECT 1 FROM jsonb_array_elements(log."data") AS entry WHERE entry->>'field' = 'id')
       AND EXISTS (SELECT 1 FROM jsonb_array_elements(log."data") AS entry WHERE entry->>'field' = 'title')
    THEN 'snapshot'::"ListingChangeType"
  ELSE 'update'::"ListingChangeType"
END
FROM "listings" AS listing
WHERE log."listing_id" = listing."id"
  AND log."status"::text IN ('approved', 'accepted');

-- Preserve classification for historical rows whose listing reference is now absent.
UPDATE "listings_logs" AS log
SET "request_type" = CASE
  WHEN log."data"::text ILIKE '%delet%' OR log."data"::text ILIKE '%isDeleted%' THEN 'deletion'::"ListingChangeType"
  WHEN jsonb_typeof(log."data") = 'array'
       AND (SELECT count(*) FROM jsonb_array_elements(log."data")) > 8
       AND EXISTS (SELECT 1 FROM jsonb_array_elements(log."data") AS entry WHERE entry->>'field' = 'id')
       AND EXISTS (SELECT 1 FROM jsonb_array_elements(log."data") AS entry WHERE entry->>'field' = 'title')
    THEN 'snapshot'::"ListingChangeType"
  ELSE 'update'::"ListingChangeType"
END
WHERE log."status"::text IN ('approved', 'accepted')
  AND NOT EXISTS (SELECT 1 FROM "listings" AS listing WHERE listing."id" = log."listing_id");

ALTER TABLE "listings_logs"
  ALTER COLUMN "request_type" SET NOT NULL,
  ALTER COLUMN "request_type" SET DEFAULT 'update',
  ALTER COLUMN "status" TYPE "ListingLogStatus_new"
  USING (
    CASE "status"::text
      WHEN 'initialized' THEN 'initialized'
      WHEN 'creation_draft' THEN 'creating'
      WHEN 'creation_pending' THEN 'creating'
      WHEN 'creating' THEN 'creating'
      WHEN 'changing' THEN 'pending'
      WHEN 'deleting' THEN 'pending'
      WHEN 'accepted' THEN 'approved'
      ELSE "status"::text
    END
  )::"ListingLogStatus_new",
  ALTER COLUMN "status" SET DEFAULT 'creating';

ALTER TYPE "ListingLogStatus" RENAME TO "ListingLogStatus_old";
ALTER TYPE "ListingLogStatus_new" RENAME TO "ListingLogStatus";
DROP TYPE "ListingLogStatus_old";

CREATE INDEX "listings_logs_request_type_idx" ON "listings_logs"("request_type");

ALTER TABLE "listings_logs"
  DROP COLUMN IF EXISTS "legacy_is_approved",
  DROP COLUMN IF EXISTS "is_deleted",
  DROP COLUMN IF EXISTS "created_by_id";
