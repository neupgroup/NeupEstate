-- Negotiability is represented by an optional amount; NULL means non-negotiable.
ALTER TABLE "listings"
  ALTER COLUMN "priceNegotiable" TYPE DECIMAL(22,10)
  USING NULL::DECIMAL(22,10);
