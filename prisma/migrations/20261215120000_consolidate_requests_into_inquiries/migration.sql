-- Consolidate property inquiries and all request types into inquiries.
ALTER TABLE "inquiries" RENAME COLUMN "createdAt" TO "created_at";
ALTER TABLE "inquiries" ADD COLUMN "type" TEXT NOT NULL DEFAULT 'property';
ALTER TABLE "inquiries" ADD COLUMN "owned_by" TEXT;
ALTER TABLE "inquiries" ADD COLUMN "details" JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE "inquiries" ADD COLUMN "property_id" UUID;
UPDATE "inquiries" SET "property_id" = "propertyId"::uuid,
  "details" = jsonb_strip_nulls(jsonb_build_object('propertyId', "propertyId", 'propertyTitle', "propertyTitle", 'agentName', "agentName", 'name', "name", 'email', "email", 'phone', "phone", 'question', "question"));
ALTER TABLE "inquiries" DROP COLUMN "propertyId", DROP COLUMN "propertyTitle", DROP COLUMN "agentName", DROP COLUMN "name", DROP COLUMN "email", DROP COLUMN "phone", DROP COLUMN "question";

INSERT INTO "inquiries" ("id", "type", "status", "owned_by", "property_id", "details", "created_at")
SELECT r."id", 'property_request', COALESCE(r."requestStatus", 'new'), ar."account_id", NULL,
 jsonb_strip_nulls(jsonb_build_object('name',r."requestName",'email',r."requestEmail",'phone',r."requestPhone",'question',r."requestRemarks",'location',r."location",'propertyType',r."propertyType",'purpose',r."purpose",'minBudget',r."minBudget",'maxBudget',r."maxBudget",'minBedrooms',r."minBedrooms",'minBathrooms',r."minBathrooms",'urgency',r."urgency",'requiredTime',r."requiredTime",'paymentMethod',r."paymentMethod",'loan',r."loan")), r."createdAt"
FROM "requirements" r LEFT JOIN "account_requirements" ar ON ar."requirement_id"=r."id"
WHERE r."requestStatus" IS NOT NULL;
DELETE FROM "requirements" WHERE "requestStatus" IS NOT NULL;

INSERT INTO "inquiries" ("id","type","status","details","created_at")
SELECT "id",'mortgage_request',"status",jsonb_strip_nulls(jsonb_build_object('name',"name",'email',"email",'phone',"phone",'question',"moreDetails",'address',"address",'age',"age",'income',"income",'contactMethods',"contactMethods")),"createdAt" FROM "mortgage_requests";
INSERT INTO "inquiries" ("id","type","status","details","created_at")
SELECT "id",'sales_request',"status",jsonb_strip_nulls(jsonb_build_object('name',"name",'email',"email",'phone',"phone",'question',"remarks",'propertyLocation',"propertyLocation",'propertyType',"propertyType')),"createdAt" FROM "sales_requests";
INSERT INTO "inquiries" ("id","type","status","property_id","details","created_at")
SELECT "id",'visit_request',"status",NULLIF("propertyId",'')::uuid,jsonb_strip_nulls(jsonb_build_object('name',"name",'email',"email",'phone',"phone",'question',NULL,'propertyTitle',"propertyTitle",'agentId',"agentId",'agentName',"agentName",'preferredDate',"preferredDate",'preferredTime',"preferredTime')),"createdAt" FROM "visit_requests";
DROP TABLE "mortgage_requests";
DROP TABLE "sales_requests";
DROP TABLE "visit_requests";
ALTER TABLE "inquiries" ALTER COLUMN "type" DROP DEFAULT;
ALTER TABLE "inquiries" ALTER COLUMN "details" DROP DEFAULT;
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_owned_by_fkey" FOREIGN KEY ("owned_by") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "inquiries_type_created_at_idx" ON "inquiries"("type","created_at");
CREATE INDEX "inquiries_owned_by_idx" ON "inquiries"("owned_by");
CREATE INDEX "inquiries_property_id_idx" ON "inquiries"("property_id");
