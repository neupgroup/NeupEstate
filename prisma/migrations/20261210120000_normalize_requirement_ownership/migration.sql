-- Preserve requirement ownership while moving it from requirements.userId
-- into the normalized account_requirements join table.
CREATE TABLE "account_requirements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" TEXT NOT NULL,
    "requirement_id" UUID NOT NULL,

    CONSTRAINT "account_requirements_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "leads_requirements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "lead_id" UUID NOT NULL,
    "requirement_id" UUID NOT NULL,

    CONSTRAINT "leads_requirements_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "requirements" AS requirement
    LEFT JOIN "accounts" AS account ON account."id" = requirement."userId"
    WHERE account."id" IS NULL
  ) THEN
    RAISE EXCEPTION 'Cannot migrate requirement ownership: one or more requirements.userId values do not match accounts.id';
  END IF;
END $$;

INSERT INTO "account_requirements" ("account_id", "requirement_id")
SELECT "userId", "id"::uuid
FROM "requirements";

ALTER TABLE "requirements" DROP CONSTRAINT IF EXISTS "requirements_userId_fkey";
DROP INDEX IF EXISTS "requirements_userId_idx";
ALTER TABLE "requirements" DROP COLUMN "userId";

CREATE UNIQUE INDEX "account_requirements_account_id_requirement_id_key"
    ON "account_requirements"("account_id", "requirement_id");
CREATE INDEX "account_requirements_requirement_id_idx"
    ON "account_requirements"("requirement_id");
CREATE UNIQUE INDEX "leads_requirements_lead_id_requirement_id_key"
    ON "leads_requirements"("lead_id", "requirement_id");
CREATE INDEX "leads_requirements_requirement_id_idx"
    ON "leads_requirements"("requirement_id");

ALTER TABLE "account_requirements"
    ADD CONSTRAINT "account_requirements_account_id_fkey"
    FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "account_requirements_requirement_id_fkey"
    FOREIGN KEY ("requirement_id") REFERENCES "requirements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "leads_requirements"
    ADD CONSTRAINT "leads_requirements_lead_id_fkey"
    FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "leads_requirements_requirement_id_fkey"
    FOREIGN KEY ("requirement_id") REFERENCES "requirements"("id") ON DELETE CASCADE ON UPDATE CASCADE;
