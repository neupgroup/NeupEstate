CREATE TABLE "movement_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "device_id" UUID NOT NULL,
    "coordinates" VARCHAR(24) NOT NULL,
    "positional_info" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "activity" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "device_info" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "recorded_at" TIMESTAMP(3) NOT NULL,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movement_history_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "movement_history_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "movement_history_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "movement_history_account_id_idx" ON "movement_history"("account_id");
CREATE INDEX "movement_history_owner_id_idx" ON "movement_history"("owner_id");
CREATE INDEX "movement_history_device_id_idx" ON "movement_history"("device_id");
CREATE INDEX "movement_history_recorded_at_idx" ON "movement_history"("recorded_at");
