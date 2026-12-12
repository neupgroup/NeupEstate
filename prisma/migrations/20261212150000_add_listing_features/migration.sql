CREATE TABLE "listings_features" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "listing_id" UUID NOT NULL,
    "feature" VARCHAR(100) NOT NULL,
    "added_on" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listings_features_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "listings_features_listing_id_feature_key"
ON "listings_features"("listing_id", "feature");

CREATE INDEX "listings_features_listing_id_idx"
ON "listings_features"("listing_id");

ALTER TABLE "listings_features"
ADD CONSTRAINT "listings_features_listing_id_fkey"
FOREIGN KEY ("listing_id") REFERENCES "listings"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
