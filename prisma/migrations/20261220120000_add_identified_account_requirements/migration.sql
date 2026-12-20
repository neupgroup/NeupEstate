CREATE TYPE "AccountRequirementType" AS ENUM ('identified', 'manual');

ALTER TABLE "account_requirements"
ADD COLUMN "type" "AccountRequirementType" NOT NULL DEFAULT 'manual';

ALTER TABLE "requirements"
ADD COLUMN "min_area" DECIMAL(18,8),
ADD COLUMN "max_area" DECIMAL(18,8),
ADD COLUMN "nature" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
