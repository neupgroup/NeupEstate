-- Listing URLs include the immutable UUID after the slug, so duplicate slugs are valid.
ALTER TABLE "listings" DROP CONSTRAINT IF EXISTS "listings_slug_key";
DROP INDEX IF EXISTS "listings_slug_key";

CREATE INDEX IF NOT EXISTS "listings_slug_idx" ON "listings"("slug");
