-- Preserve the combined role as separate listing owner and listing party records.
INSERT INTO "listings_representatives" ("id", "listing_id", "representative_id", "role", "status")
SELECT gen_random_uuid(), combined."listing_id", combined."representative_id", 'listingParty', combined."status"
FROM "listings_representatives" AS combined
WHERE combined."role"::text = 'listingOwner.propertyOwner'
  AND NOT EXISTS (
    SELECT 1
    FROM "listings_representatives" AS existing_party
    WHERE existing_party."listing_id" = combined."listing_id"
      AND existing_party."representative_id" = combined."representative_id"
      AND existing_party."role"::text = 'listingParty'
  );

UPDATE "listings_representatives"
SET "role" = 'listingOwner'
WHERE "role"::text = 'listingOwner.propertyOwner';

ALTER TABLE "listings_representatives"
  ALTER COLUMN "role" TYPE TEXT USING "role"::text;

ALTER TYPE "PropertyRepresentativeRole" RENAME TO "PropertyRepresentativeRole_old";
CREATE TYPE "PropertyRepresentativeRole" AS ENUM ('propertyOwner', 'listingOwner', 'listingParty');

ALTER TABLE "listings_representatives"
  ALTER COLUMN "role" TYPE "PropertyRepresentativeRole"
  USING "role"::"PropertyRepresentativeRole";

DROP TYPE "PropertyRepresentativeRole_old";
