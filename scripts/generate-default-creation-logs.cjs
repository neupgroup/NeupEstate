#!/usr/bin/env node

require('dotenv').config();
const { Pool } = require('pg');

// Convert a stored listing enum into the public value used by creation forms.
function listingTypeValue(value) {
  return ({ HOUSE: 'House', APARTMENT: 'Apartment', LAND: 'Land', COMMERCIAL: 'Space' })[value] ?? value;
}

// Convert a stored purpose enum into the public value used by creation forms.
function listingPurposeValue(value) {
  return ({ SALE: 'Sale', RENT: 'Rent', LEASE: 'Lease' })[value] ?? value;
}

// Read eligible listings and create one informational initial-basics log per listing.
async function generateDefaultCreationLogs() {
  const apply = process.argv.includes('--apply');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  try {
    const { rows: enumRows } = await pool.query(`
      SELECT EXISTS (
        SELECT 1
        FROM pg_enum e
        JOIN pg_type t ON t.oid = e.enumtypid
        WHERE t.typname = 'ListingLogStatus' AND e.enumlabel = 'initialized'
      ) AS has_initialized
    `);
    if (!enumRows[0]?.has_initialized) {
      throw new Error('The ListingLogStatus enum is missing initialized. Apply its Prisma migration first.');
    }

    const { rows } = await pool.query(`
      SELECT
        l."id" AS listing_id,
        l."purpose"::text AS purpose,
        l."type"::text AS listing_type,
        l."details" AS details,
        party.representative_id AS party_id,
        owner.representative_id AS owner_id,
        COALESCE(creation_log."requested_by", party.representative_id, owner.representative_id) AS actor_id,
        COALESCE(creation_log."requested_on", l."createdAt") AS created_on,
        EXISTS (
          SELECT 1 FROM "listings_logs" existing
          WHERE existing."listing_id" = l."id"
            AND existing."status"::text = 'initialized'
            AND existing."data" ? 'purpose'
        ) AS has_basics_log,
        EXISTS (
          SELECT 1 FROM "listings_logs" existing
          WHERE existing."listing_id" = l."id"
            AND existing."status"::text = 'initialized'
            AND existing."data" ? 'representatives'
        ) AS has_representatives_log
      FROM "listings" l
      LEFT JOIN LATERAL (
        SELECT log."requested_by", log."requested_on"
        FROM "listings_logs" log
        WHERE log."listing_id" = l."id"
          AND log."status"::text IN ('creation_draft', 'creation_pending', 'creating')
        ORDER BY log."requested_on" ASC
        LIMIT 1
      ) creation_log ON true
      LEFT JOIN LATERAL (
        SELECT representative."representative_id"
        FROM "listings_representatives" representative
        WHERE representative."listing_id" = l."id" AND representative."role"::text = 'listingParty'
        ORDER BY representative."id"
        LIMIT 1
      ) party ON true
      LEFT JOIN LATERAL (
        SELECT representative."representative_id"
        FROM "listings_representatives" representative
        WHERE representative."listing_id" = l."id" AND representative."role"::text = 'listingOwner'
        ORDER BY representative."id"
        LIMIT 1
      ) owner ON true
      WHERE l."status"::text IN ('PENDING', 'DRAFT')
        AND (NOT EXISTS (
          SELECT 1 FROM "listings_logs" existing
          WHERE existing."listing_id" = l."id"
            AND existing."status"::text = 'initialized'
            AND existing."data" ? 'purpose'
        ) OR NOT EXISTS (
          SELECT 1 FROM "listings_logs" existing
          WHERE existing."listing_id" = l."id"
            AND existing."status"::text = 'initialized'
            AND existing."data" ? 'representatives'
        ))
      ORDER BY l."createdAt", l."id"
    `);

    let basicsCreated = 0;
    let representativesCreated = 0;
    let skipped = 0;
    if (apply) await pool.query('BEGIN');
    try {
      for (const row of rows) {
        if (!row.actor_id) {
          console.warn(`SKIP ${row.listing_id}: no creator or listing representative account could be identified`);
          skipped += 1;
          continue;
        }

        if (!row.has_basics_log) {
          const details = row.details && typeof row.details === 'object' ? row.details : {};
          const nature = Array.isArray(details.types) ? details.types : Array.isArray(details.nature) ? details.nature : [];
          const basics = {
            purpose: listingPurposeValue(row.purpose),
            type: listingTypeValue(row.listing_type),
            nature,
          };
          if (!basics.purpose || !basics.type || nature.length === 0) {
            console.warn(`SKIP BASICS ${row.listing_id}: purpose, type, or nature is missing from the listing`);
            skipped += 1;
          } else {
            if (apply) {
              await pool.query(`
                INSERT INTO "listings_logs" (
                  "listing_id", "requested_by", "data", "status", "requested_on", "modified_on", "is_deleted"
                ) VALUES ($1, $2, $3::jsonb, 'initialized'::"ListingLogStatus", $4, $4, false)
              `, [row.listing_id, row.actor_id, JSON.stringify(basics), row.created_on]);
            } else {
              console.log(`WOULD CREATE BASICS ${row.listing_id}: ${JSON.stringify({ actorId: row.actor_id, createdOn: row.created_on, ...basics })}`);
            }
            basicsCreated += 1;
          }
        }

        if (!row.has_representatives_log) {
          if (!row.owner_id || !row.party_id) {
            console.warn(`SKIP REPRESENTATIVES ${row.listing_id}: listingOwner or listingParty is missing`);
            skipped += 1;
          } else {
            const representatives = [
              { accountId: row.owner_id, role: 'listingOwner' },
              { accountId: row.party_id, role: 'listingParty' },
            ];
            if (apply) {
              await pool.query(`
                INSERT INTO "listings_logs" (
                  "listing_id", "requested_by", "data", "status", "requested_on", "modified_on", "is_deleted"
                ) VALUES ($1, $2, $3::jsonb, 'initialized'::"ListingLogStatus", $4, $4, false)
              `, [row.listing_id, row.actor_id, JSON.stringify({ representatives }), row.created_on]);
            } else {
              console.log(`WOULD CREATE REPRESENTATIVES ${row.listing_id}: ${JSON.stringify({ actorId: row.actor_id, createdOn: row.created_on, representatives })}`);
            }
            representativesCreated += 1;
          }
        }
      }

      if (apply) await pool.query('COMMIT');
    } catch (error) {
      if (apply) await pool.query('ROLLBACK');
      throw error;
    }

    console.log(`${apply ? 'Created' : 'Previewed'} ${basicsCreated} basics log(s) and ${representativesCreated} representative log(s); skipped ${skipped}.`);
    if (!apply) console.log('Run with --apply to create the logs.');
  } finally {
    await pool.end();
  }
}

generateDefaultCreationLogs().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
