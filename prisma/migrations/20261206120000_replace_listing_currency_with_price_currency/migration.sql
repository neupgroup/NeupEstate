-- Preserve each listing's currency before removing the duplicate currency column.
UPDATE "listings"
SET "priceCurrency" = LEFT(COALESCE(NULLIF("priceCurrency", ''), NULLIF("currency", ''), 'NPR'), 3)
WHERE "priceCurrency" IS NULL OR "priceCurrency" = '';

ALTER TABLE "listings" ALTER COLUMN "priceCurrency" SET NOT NULL;
ALTER TABLE "listings" DROP COLUMN "currency";
