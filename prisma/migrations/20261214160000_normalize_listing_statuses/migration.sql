CREATE TYPE "PropertyStatus_new" AS ENUM ('drafting', 'pending', 'active', 'sold', 'on_hold', 'archieved', 'inactive', 'rejected', 'deleted');

ALTER TABLE "listings" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "listings"
  ALTER COLUMN "status" TYPE "PropertyStatus_new"
  USING (
    CASE "status"::text
      WHEN 'AWAITING_CREATION' THEN 'drafting'
      WHEN 'PENDING' THEN 'pending'
      WHEN 'AWAITING_DELETION' THEN 'pending'
      WHEN 'ACTIVE' THEN 'active'
      WHEN 'SOLD' THEN 'sold'
      WHEN 'deleted' THEN 'deleted'
      ELSE "status"::text
    END
  )::"PropertyStatus_new";

DROP TYPE "PropertyStatus";
ALTER TYPE "PropertyStatus_new" RENAME TO "PropertyStatus";
ALTER TABLE "listings" ALTER COLUMN "status" SET DEFAULT 'drafting'::"PropertyStatus";
