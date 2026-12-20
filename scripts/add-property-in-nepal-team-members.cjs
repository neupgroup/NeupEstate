#!/usr/bin/env node

require('dotenv').config();
const { Pool } = require('pg');

const AGENCY_NAME = 'Property in Nepal';
const MEMBER_NAMES = ['Kishor Neupane', 'Bhawani Khanal'];

// Resolve an account by an exact case-insensitive display name and reject ambiguity.
async function findAccountByName(pool, name) {
  const { rows } = await pool.query(
    `SELECT id, display_name, neupid
     FROM accounts
     WHERE lower(trim(display_name)) = lower(trim($1))
     ORDER BY id`,
    [name],
  );
  if (rows.length !== 1) {
    throw new Error(`Expected exactly one account named "${name}", found ${rows.length}.`);
  }
  return rows[0];
}

// Preview or add the selected accounts as accepted members of Property in Nepal.
async function addPropertyInNepalTeamMembers() {
  const applyChanges = process.argv.includes('--apply');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  try {
    const agency = await findAccountByName(pool, AGENCY_NAME);
    const members = await Promise.all(MEMBER_NAMES.map((name) => findAccountByName(pool, name)));
    const membershipRows = members.map((member) => ({
      agencyId: agency.id,
      agencyName: agency.display_name,
      accountId: member.id,
      memberName: member.display_name,
      neupId: member.neupid,
    }));

    console.log(`${applyChanges ? 'Applying' : 'Previewing'} team membership changes:`);
    membershipRows.forEach((row) => console.log(JSON.stringify(row)));
    if (!applyChanges) {
      console.log('No data was changed. Re-run with --apply to add the memberships.');
      return;
    }

    await pool.query('BEGIN');
    try {
      for (const member of members) {
        await pool.query(
          `INSERT INTO agency_agent_map (agency_id, agent_id, status, is_admin)
           VALUES ($1, $2, 'accepted', false)
           ON CONFLICT (agency_id, agent_id)
           DO UPDATE SET status = 'accepted'`,
          [agency.id, member.id],
        );
      }
      await pool.query('COMMIT');
      console.log(`Added ${members.length} accepted team memberships.`);
    } catch (error) {
      await pool.query('ROLLBACK');
      throw error;
    }
  } finally {
    await pool.end();
  }
}

addPropertyInNepalTeamMembers().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
