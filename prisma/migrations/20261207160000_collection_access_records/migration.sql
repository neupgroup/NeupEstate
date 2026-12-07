CREATE TYPE "ListingCollectionRole" AS ENUM ('owner', 'creator', 'modifier');

CREATE TABLE "access_collection" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "collection_id" UUID NOT NULL,
    "target_id" TEXT NOT NULL,
    "role" "ListingCollectionRole" NOT NULL,
    CONSTRAINT "access_collection_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "access_collection_collection_target_key" ON "access_collection"("collection_id", "target_id");
CREATE INDEX "access_collection_target_id_idx" ON "access_collection"("target_id");

INSERT INTO "access_collection" ("collection_id", "target_id", "role")
SELECT "id", "owned_by", 'creator'::"ListingCollectionRole"
FROM "listings_collections";

ALTER TABLE "access_collection"
    ADD CONSTRAINT "access_collection_collection_id_fkey"
    FOREIGN KEY ("collection_id") REFERENCES "listings_collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "access_collection"
    ADD CONSTRAINT "access_collection_target_id_fkey"
    FOREIGN KEY ("target_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

DROP INDEX "listings_collections_owned_by_idx";
ALTER TABLE "listings_collections" DROP CONSTRAINT "listings_collections_owned_by_fkey";
ALTER TABLE "listings_collections" DROP COLUMN "owned_by";
