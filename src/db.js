const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.warn('[JSV-ERP] Warning: DATABASE_URL is not set. Set it in .env or Cloud Run Variables.');
}

const pool = new Pool({
  connectionString,
  ssl: connectionString && connectionString.includes('localhost') ? false : { rejectUnauthorized: false },
  max: 5,
  idleTimeoutMillis: 20000,
  connectionTimeoutMillis: 10000
});

// Dedicated least-privilege pool for automated Express DBF Sync endpoints.
// Set SYNC_DATABASE_URL to the `express_sync_writer` role connection string in Neon.
const syncConnectionString = process.env.SYNC_DATABASE_URL || '';
const syncPool = syncConnectionString
  ? new Pool({
      connectionString: syncConnectionString,
      ssl: syncConnectionString.includes('localhost') ? false : { rejectUnauthorized: false },
      max: 3,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 10000
    })
  : pool;

async function query(text, params) {
  return pool.query(text, params);
}

async function syncQuery(text, params) {
  return syncPool.query(text, params);
}

module.exports = { pool, syncPool, query, syncQuery, hasDedicatedSyncRole: Boolean(syncConnectionString) };
