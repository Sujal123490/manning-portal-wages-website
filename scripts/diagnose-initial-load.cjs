#!/usr/bin/env node
const path = require('node:path');
const fs = require('node:fs');
try { require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') }); } catch {}

async function main() {
  const root = path.resolve(__dirname, '..');
  const datasetPath = path.join(root, 'data', 'singapore-flag-initial-load.json');
  let datasetOk = false;
  try {
    const data = JSON.parse(fs.readFileSync(datasetPath, 'utf8'));
    datasetOk = Array.isArray(data.nationalities) && Array.isArray(data.rankLevels)
      && Array.isArray(data.masterControl) && Array.isArray(data.cbas);
    console.log(`${datasetOk ? 'OK' : 'FAIL'} bundled dataset: ${datasetOk ? `${data.rankLevels.length} rank-level rows, ${data.cbas.length} CBAs` : 'required arrays are missing'}`);
  } catch (error) {
    console.log(`FAIL bundled dataset: ${error.message}`);
  }

  if (!process.env.DATABASE_URL) {
    console.error('FAIL database connection: DATABASE_URL is not configured in the project-root .env file.');
    process.exitCode = 1;
    return;
  }
  let Pool;
  try { ({ Pool } = require('pg')); }
  catch {
    console.error('FAIL database connection: the pg package is unavailable. Run npm install from the project root.');
    process.exitCode = 1;
    return;
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1, connectionTimeoutMillis: 8000 });
  try {
    const info = await pool.query(`SELECT current_database() AS database, current_schema() AS schema,
      to_regclass('wage_initial_load_runs') AS initial_load_table,
      to_regclass('organisations') AS organisations_table,
      to_regclass('rank_levels') AS rank_levels_table,
      to_regclass('master_control_base_totals') AS base_totals_table`);
    const row = info.rows[0];
    console.log(`OK database connection: database=${row.database}, schema=${row.schema}`);
    for (const [label, key] of [
      ['wage_initial_load_runs', 'initial_load_table'],
      ['organisations', 'organisations_table'],
      ['rank_levels', 'rank_levels_table'],
      ['master_control_base_totals', 'base_totals_table'],
    ]) console.log(`${row[key] ? 'OK' : 'MISSING'} table: ${label}`);
    if (!row.initial_load_table) {
      console.error('ACTION REQUIRED: run npm run db:migrate from the project root, then restart the API.');
      process.exitCode = 1;
    } else {
      await pool.query('SELECT id, organisation_id FROM wage_initial_load_runs LIMIT 0');
      console.log('OK ledger permissions: API database user can read wage_initial_load_runs.');
    }
    if (!datasetOk || !row.organisations_table || !row.rank_levels_table || !row.base_totals_table) process.exitCode = 1;
  } catch (error) {
    console.error(`FAIL database diagnostic: ${error.code || 'NO_CODE'} ${error.message}`);
    console.error('Check that DATABASE_URL points to the same database used by the running API and that its role has the required table permissions.');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
main().catch((error) => { console.error(`FAIL diagnostic: ${error.message}`); process.exitCode = 1; });
