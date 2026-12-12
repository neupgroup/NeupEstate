CREATE TABLE "masterdata_features" (
    "code" VARCHAR(100) NOT NULL,
    CONSTRAINT "masterdata_features_pkey" PRIMARY KEY ("code")
);

INSERT INTO "masterdata_features" ("code") VALUES
    ('ATTACHED_BATHROOM'),
    ('FIREPLACE'),
    ('MODULAR_KITCHEN'),
    ('OPEN_KITCHEN'),
    ('KITCHEN_ISLAND'),
    ('BUILT_IN_WARDROBE'),
    ('WALK_IN_CLOSET'),
    ('FALSE_CEILING'),
    ('WOODEN_FLOORING'),
    ('MARBLE_FLOORING'),
    ('PARQUET_FLOORING'),
    ('SOUNDPROOF_WINDOWS'),
    ('DOUBLE_GLAZED_WINDOWS'),
    ('SKYLIGHT'),
    ('HIGH_CEILING'),
    ('FLOOR_TO_CEILING_WINDOWS'),
    ('BUILT_IN_BOOKSHELVES'),
    ('BATHTUB'),
    ('SHOWER_ENCLOSURE'),
    ('SEPARATE_DINING_AREA'),
    ('BREAKFAST_COUNTER'),
    ('BUILT_IN_FURNITURE'),
    ('BALCONY'),
    ('ELEVATOR'),
    ('POOJA_ROOM'),
    ('SERVICE_QUARTER'),
    ('STORE_ROOM'),
    ('STUDY_ROOM'),
    ('BASEMENT'),
    ('ATTIC'),
    ('MEZZANINE_FLOOR'),
    ('ROOFTOP_TERRACE'),
    ('VERANDA'),
    ('PATIO'),
    ('COURTYARD'),
    ('LAUNDRY_ROOM'),
    ('UTILITY_ROOM'),
    ('PANTRY'),
    ('DRESSING_ROOM'),
    ('HOME_OFFICE'),
    ('SEPARATE_ENTRANCE'),
    ('PRIVATE_ENTRANCE'),
    ('EXTERNAL_STAIRCASE'),
    ('INTERNAL_STAIRCASE'),
    ('DOUBLE_HEIGHT_LIVING_ROOM'),
    ('COVERED_PORCH'),
    ('PRIVATE_GARAGE'),
    ('ROOFTOP_ACCESS'),
    ('DRAINAGE'),
    ('ELECTRICITY'),
    ('INTERNET'),
    ('SOLAR_WATER_HEATING'),
    ('TELEPHONE'),
    ('WATER_SUPPLY'),
    ('AIR_CONDITIONING'),
    ('CENTRAL_HEATING'),
    ('UNDERFLOOR_HEATING'),
    ('CENTRAL_COOLING'),
    ('SOLAR_ELECTRICITY'),
    ('POWER_BACKUP'),
    ('INVERTER_BACKUP'),
    ('BACKUP_GENERATOR'),
    ('UNDERGROUND_WATER_TANK'),
    ('OVERHEAD_WATER_TANK'),
    ('WATER_FILTRATION_SYSTEM'),
    ('WATER_SOFTENER'),
    ('RAINWATER_HARVESTING'),
    ('BOREWELL'),
    ('SEPTIC_TANK'),
    ('GAS_PIPELINE'),
    ('THREE_PHASE_ELECTRICITY'),
    ('FIBER_OPTIC_CONNECTIVITY'),
    ('ELECTRIC_WATER_HEATER'),
    ('MECHANICAL_VENTILATION'),
    ('CCTV'),
    ('EARTHQUAKE_RESISTANCE'),
    ('FIRE_EXTINGUISHER'),
    ('VIDEO_DOOR_PHONE'),
    ('SMART_DOOR_LOCK'),
    ('BIOMETRIC_ACCESS'),
    ('BURGLAR_ALARM'),
    ('SMOKE_DETECTOR'),
    ('FIRE_ALARM'),
    ('FIRE_SPRINKLER_SYSTEM'),
    ('EMERGENCY_EXIT'),
    ('EMERGENCY_LIGHTING'),
    ('INTERCOM_SYSTEM'),
    ('MOTION_SENSOR_LIGHTING'),
    ('AUTOMATED_GATE'),
    ('ELECTRIC_FENCING'),
    ('BOUNDARY_WALL'),
    ('SECURITY_GRILLS'),
    ('SMART_LIGHTING'),
    ('HOME_AUTOMATION'),
    ('GAS_LEAKAGE_DETECTOR'),
    ('LIGHTNING_PROTECTION'),
    ('CHILD_SAFETY_LOCKS'),
    ('PANIC_ALARM'),
    ('WHEELCHAIR_RAMP'),
    ('WHEELCHAIR_ACCESSIBLE_BATHROOM'),
    ('COVERED_PARKING'),
    ('UNDERGROUND_PARKING'),
    ('OPEN_PARKING'),
    ('PRIVATE_DRIVEWAY'),
    ('EV_CHARGING_POINT'),
    ('OUTDOOR_LIGHTING'),
    ('AUTOMATED_IRRIGATION'),
    ('RETAINING_WALL'),
    ('COMPOUND_GATE'),
    ('PRIVATE_ROAD_ACCESS'),
    ('MULTIPLE_ROAD_ACCESS'),
    ('HEAT_INSULATION'),
    ('ACOUSTIC_INSULATION'),
    ('WATERPROOF_ROOFING'),
    ('ENERGY_EFFICIENT_LIGHTING'),
    ('COMMERCIAL_LOADING_BAY'),
    ('GOODS_LIFT'),
    ('SEPARATE_UTILITY_METER');

CREATE TABLE "masterdata_ammenities" (
    "code" VARCHAR(100) NOT NULL,
    CONSTRAINT "masterdata_ammenities_pkey" PRIMARY KEY ("code")
);

INSERT INTO "masterdata_ammenities" ("code") VALUES
    ('GYM'),
    ('SWIMMING_POOL'),
    ('BASKETBALL_COURT'),
    ('TENNIS_COURT'),
    ('BADMINTON_COURT'),
    ('SQUASH_COURT'),
    ('VOLLEYBALL_COURT'),
    ('FOOTBALL_GROUND'),
    ('FUTSAL_COURT'),
    ('CRICKET_PRACTICE_AREA'),
    ('TABLE_TENNIS'),
    ('BILLIARDS_ROOM'),
    ('BOWLING_ALLEY'),
    ('GOLF_COURSE'),
    ('MINI_GOLF'),
    ('JOGGING_TRACK'),
    ('CYCLING_TRACK'),
    ('OUTDOOR_FITNESS_AREA'),
    ('YOGA_STUDIO'),
    ('PILATES_STUDIO'),
    ('DANCE_STUDIO'),
    ('INDOOR_SPORTS_HALL'),
    ('GARDEN'),
    ('CLUBHOUSE'),
    ('COMMUNITY_HALL'),
    ('BANQUET_HALL'),
    ('PARTY_HALL'),
    ('PRIVATE_CINEMA'),
    ('GAMING_LOUNGE'),
    ('RECREATION_ROOM'),
    ('LIBRARY'),
    ('READING_LOUNGE'),
    ('MUSIC_ROOM'),
    ('ART_STUDIO'),
    ('BARBECUE_AREA'),
    ('PICNIC_AREA'),
    ('OUTDOOR_AMPHITHEATRE'),
    ('ROOFTOP_LOUNGE'),
    ('RESIDENTS_LOUNGE'),
    ('SOCIAL_CLUB'),
    ('VIEWING_DECK'),
    ('OBSERVATION_LOUNGE'),
    ('ENTERTAINMENT_ZONE'),
    ('JACUZZI'),
    ('SAUNA'),
    ('SPA'),
    ('STEAM_ROOM'),
    ('MASSAGE_CENTER'),
    ('MEDITATION_CENTER'),
    ('WELLNESS_CENTER'),
    ('BEAUTY_SALON'),
    ('CHILDRENS_PLAYGROUND'),
    ('INDOOR_PLAY_AREA'),
    ('CHILDRENS_POOL'),
    ('DAYCARE_CENTER'),
    ('NURSERY'),
    ('SENIOR_CITIZENS_LOUNGE'),
    ('PET_PARK'),
    ('PET_GROOMING_CENTER'),
    ('PET_CARE_FACILITY'),
    ('FIRST_AID_CENTER'),
    ('MEDICAL_CLINIC'),
    ('PHYSIOTHERAPY_CENTER'),
    ('OUTDOOR_MEDITATION_AREA'),
    ('COMMUNITY_FARMING_AREA'),
    ('CONVENIENCE_STORE'),
    ('SUPERMARKET'),
    ('SHOPPING_CENTER'),
    ('RESTAURANT'),
    ('CAFE'),
    ('FOOD_COURT'),
    ('BAKERY'),
    ('PHARMACY'),
    ('ATM'),
    ('BANKING_FACILITY'),
    ('BUSINESS_CENTER'),
    ('COWORKING_SPACE'),
    ('CONFERENCE_ROOM'),
    ('MEETING_ROOMS'),
    ('RECEPTION_AREA'),
    ('VISITOR_LOUNGE'),
    ('GUEST_ACCOMMODATION'),
    ('PUBLIC_RESTROOMS'),
    ('SHARED_KITCHEN'),
    ('SHARED_LAUNDRY_FACILITY'),
    ('GARBAGE_DISPOSAL'),
    ('SECURITY_GUARD'),
    ('CONCIERGE_SERVICE'),
    ('HOUSEKEEPING_SERVICE'),
    ('LAUNDRY_SERVICE'),
    ('DRY_CLEANING_SERVICE'),
    ('MAINTENANCE_SERVICE'),
    ('PLUMBING_SERVICE'),
    ('ELECTRICAL_MAINTENANCE_SERVICE'),
    ('PEST_CONTROL_SERVICE'),
    ('VALET_PARKING'),
    ('VISITOR_PARKING'),
    ('SHUTTLE_SERVICE'),
    ('CAR_RENTAL_SERVICE'),
    ('BICYCLE_RENTAL'),
    ('CAR_WASHING_FACILITY'),
    ('PARCEL_RECEIVING_SERVICE'),
    ('MAILROOM'),
    ('ONSITE_PROPERTY_MANAGEMENT'),
    ('SHARED_WIFI'),
    ('COMMUNITY_EVENT_SERVICES'),
    ('RECYCLING_FACILITY');

-- Preserve recognized legacy values as normalized master-data references.
CREATE TABLE "listings_ammenities" (
    "listing_id" UUID NOT NULL,
    "ammenity_code" VARCHAR(100) NOT NULL,
    CONSTRAINT "listings_ammenities_pkey" PRIMARY KEY ("listing_id", "ammenity_code")
);

WITH "legacy_codes" ("label", "code", "kind") AS (
  VALUES
    ('Attached Bathroom', 'ATTACHED_BATHROOM', 'feature'),
    ('Balcony', 'BALCONY', 'feature'),
    ('CCTV', 'CCTV', 'feature'),
    ('Drainage', 'DRAINAGE', 'feature'),
    ('Earthquake Resistance', 'EARTHQUAKE_RESISTANCE', 'feature'),
    ('Electricity', 'ELECTRICITY', 'feature'),
    ('Elevator', 'ELEVATOR', 'feature'),
    ('Fire extinguiser', 'FIRE_EXTINGUISHER', 'feature'),
    ('Fire place', 'FIREPLACE', 'feature'),
    ('Telephone', 'TELEPHONE', 'feature'),
    ('Water Supply', 'WATER_SUPPLY', 'feature'),
    ('Solar Water', 'SOLAR_WATER_HEATING', 'feature'),
    ('Pooja Room', 'POOJA_ROOM', 'feature'),
    ('service quarter', 'SERVICE_QUARTER', 'feature'),
    ('Store Room', 'STORE_ROOM', 'feature'),
    ('Study Room', 'STUDY_ROOM', 'feature'),
    ('Video door phone', 'VIDEO_DOOR_PHONE', 'feature'),
    ('Garbage Disposal', 'GARBAGE_DISPOSAL', 'amenity'),
    ('Garden', 'GARDEN', 'amenity'),
    ('Gym', 'GYM', 'amenity'),
    ('Swimming pool', 'SWIMMING_POOL', 'amenity'),
    ('Security Guard', 'SECURITY_GUARD', 'amenity'),
    ('sauna', 'SAUNA', 'amenity'),
    ('Jacuzzi', 'JACUZZI', 'amenity')
), "mapped_values" AS (
  SELECT l."id" AS "listing_id", COALESCE(m."code", feature_code."code", amenity_code."code") AS "code", COALESCE(m."kind", CASE WHEN feature_code."code" IS NOT NULL THEN 'feature' ELSE 'amenity' END) AS "kind"
  FROM "listings" l
  CROSS JOIN LATERAL unnest(l."amenities") AS source("value")
  LEFT JOIN "legacy_codes" m ON lower(trim(source."value")) = lower(m."label")
  LEFT JOIN "masterdata_features" feature_code ON feature_code."code" = trim(source."value")
  LEFT JOIN "masterdata_ammenities" amenity_code ON amenity_code."code" = trim(source."value")
  WHERE m."code" IS NOT NULL OR feature_code."code" IS NOT NULL OR amenity_code."code" IS NOT NULL
)
INSERT INTO "listings_ammenities" ("listing_id", "ammenity_code")
SELECT DISTINCT "listing_id", "code" FROM "mapped_values" WHERE "kind" = 'amenity';

WITH "legacy_codes" ("label", "code", "kind") AS (
  VALUES
    ('Attached Bathroom', 'ATTACHED_BATHROOM', 'feature'),
    ('Balcony', 'BALCONY', 'feature'),
    ('CCTV', 'CCTV', 'feature'),
    ('Drainage', 'DRAINAGE', 'feature'),
    ('Earthquake Resistance', 'EARTHQUAKE_RESISTANCE', 'feature'),
    ('Electricity', 'ELECTRICITY', 'feature'),
    ('Elevator', 'ELEVATOR', 'feature'),
    ('Fire extinguiser', 'FIRE_EXTINGUISHER', 'feature'),
    ('Fire place', 'FIREPLACE', 'feature'),
    ('Telephone', 'TELEPHONE', 'feature'),
    ('Water Supply', 'WATER_SUPPLY', 'feature'),
    ('Solar Water', 'SOLAR_WATER_HEATING', 'feature'),
    ('Pooja Room', 'POOJA_ROOM', 'feature'),
    ('service quarter', 'SERVICE_QUARTER', 'feature'),
    ('Store Room', 'STORE_ROOM', 'feature'),
    ('Study Room', 'STUDY_ROOM', 'feature'),
    ('Video door phone', 'VIDEO_DOOR_PHONE', 'feature'),
    ('Garbage Disposal', 'GARBAGE_DISPOSAL', 'amenity'),
    ('Garden', 'GARDEN', 'amenity'),
    ('Gym', 'GYM', 'amenity'),
    ('Swimming pool', 'SWIMMING_POOL', 'amenity'),
    ('Security Guard', 'SECURITY_GUARD', 'amenity'),
    ('sauna', 'SAUNA', 'amenity'),
    ('Jacuzzi', 'JACUZZI', 'amenity')
), "mapped_features" AS (
  SELECT l."id" AS "listing_id", COALESCE(m."code", feature_code."code") AS "code"
  FROM "listings" l
  CROSS JOIN LATERAL unnest(l."amenities") AS source("value")
  LEFT JOIN "legacy_codes" m ON lower(trim(source."value")) = lower(m."label") AND m."kind" = 'feature'
  LEFT JOIN "masterdata_features" feature_code ON feature_code."code" = trim(source."value")
  WHERE m."code" IS NOT NULL OR feature_code."code" IS NOT NULL
)
INSERT INTO "listings_features" ("id", "listing_id", "feature", "added_on")
SELECT gen_random_uuid(), "listing_id", "code", CURRENT_TIMESTAMP
FROM (SELECT DISTINCT "listing_id", "code" FROM "mapped_features") mapped
ON CONFLICT ("listing_id", "feature") DO NOTHING;

ALTER TABLE "listings" DROP COLUMN "amenities";

CREATE INDEX "listings_ammenities_ammenity_code_idx"
ON "listings_ammenities"("ammenity_code");

ALTER TABLE "listings_ammenities"
ADD CONSTRAINT "listings_ammenities_listing_id_fkey"
FOREIGN KEY ("listing_id") REFERENCES "listings"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "listings_ammenities"
ADD CONSTRAINT "listings_ammenities_ammenity_code_fkey"
FOREIGN KEY ("ammenity_code") REFERENCES "masterdata_ammenities"("code")
ON DELETE RESTRICT ON UPDATE CASCADE;

-- Retain only canonical feature identifiers before enforcing the master-data reference.
DELETE FROM "listings_features" lf
WHERE NOT EXISTS (
  SELECT 1 FROM "masterdata_features" mf WHERE mf."code" = lf."feature"
);

ALTER TABLE "listings_features"
ADD CONSTRAINT "listings_features_feature_fkey"
FOREIGN KEY ("feature") REFERENCES "masterdata_features"("code")
ON DELETE RESTRICT ON UPDATE CASCADE;
