CREATE TYPE "ListingCollectionAccess" AS ENUM ('unlisted', 'public', 'private');

CREATE TABLE "listings_collections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "title" TEXT NOT NULL,
    "access" "ListingCollectionAccess" NOT NULL,
    "created_on" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_on" TIMESTAMP(3) NOT NULL,
    "owned_by" TEXT NOT NULL,
    CONSTRAINT "listings_collections_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "listings_collections_properties" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "collection_id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    CONSTRAINT "listings_collections_properties_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "listings_collections_owned_by_idx" ON "listings_collections"("owned_by");
CREATE INDEX "listings_collections_properties_listing_id_idx" ON "listings_collections_properties"("listing_id");
CREATE UNIQUE INDEX "listings_collections_properties_collection_listing_key" ON "listings_collections_properties"("collection_id", "listing_id");

ALTER TABLE "listings_collections"
    ADD CONSTRAINT "listings_collections_owned_by_fkey"
    FOREIGN KEY ("owned_by") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "listings_collections_properties"
    ADD CONSTRAINT "listings_collections_properties_collection_id_fkey"
    FOREIGN KEY ("collection_id") REFERENCES "listings_collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "listings_collections_properties"
    ADD CONSTRAINT "listings_collections_properties_listing_id_fkey"
    FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
