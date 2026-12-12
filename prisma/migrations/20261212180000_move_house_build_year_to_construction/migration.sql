CREATE TYPE "ConstructionDateType" AS ENUM ('YYYYMMDD', 'YYYYMM', 'YYYY');

CREATE TABLE "listings_constructions" (
    "listing_id" UUID NOT NULL,
    "startedOn" TIMESTAMP(3),
    "started_on_type" "ConstructionDateType",
    "endedOn" TIMESTAMP(3),
    "ended_on_type" "ConstructionDateType",

    CONSTRAINT "listings_constructions_pkey" PRIMARY KEY ("listing_id"),
    CONSTRAINT "listings_constructions_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO "listings_constructions" ("listing_id", "endedOn", "ended_on_type")
SELECT "listings_id", make_date("buildYear", 1, 1)::timestamp(3), 'YYYY'::"ConstructionDateType"
FROM "listings_details__house"
WHERE "buildYear" BETWEEN 1 AND 9999;

ALTER TABLE "listings_details__house" DROP COLUMN "buildYear";
