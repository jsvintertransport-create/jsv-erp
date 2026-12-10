/**
 * JSV ERP — Express ARMAS.DBF Safe Copy-Before-Read Sync Agent
 *
 * Uses Copy-Before-Read (robocopy/copy to OS temp) + header integrity validation +
 * HMAC-SHA256 signed HTTPS transport to update Neon SQL `customers` and Production `Customers`.
 *
 * Usage:
 *   set EXPRESS_ARMAS_PATH=\\EXPRESS-SERVER\ExpressI\DATA\ARMAS.DBF
 *   set JSV_CLOUD_URL=https://your-cloud-run-url
 *   set SYNC_API_KEY=your-sync-api-key
 *   node express-bridge/sync_armas_readonly.js --dry-run
 *   node express-bridge/sync_armas_readonly.js
 */
const path = require('path');
const { readDbfWithCopyBeforeRead, postSignedSyncJson } = require('./dbf_reader_safe');

const DATA_DIR = process.env.EXPRESS_DATA_DIR || 'C:\\ExpressI\\DATA';
const ARMAS_PATH = process.env.EXPRESS_ARMAS_PATH || path.join(DATA_DIR, 'ARMAS.DBF');
const JSV_CLOUD_URL = (process.env.JSV_CLOUD_URL || '').replace(/\/+$/, '');
const SYNC_API_KEY = process.env.SYNC_API_KEY || '';
const DRY_RUN = process.argv.includes('--dry-run');
const BATCH_SIZE = 100;

function extractArmasCustomers(filePath) {
  const parsed = readDbfWithCopyBeforeRead(filePath);
  const items = [];
  for (const rec of parsed.records) {
    const rawCode = String(rec.CUSCOD || '').trim();
    const cusName = [rec.PRENAM, rec.CUSNAM].filter(Boolean).join(' ').trim() || String(rec.CUSNAM || '').trim();
    if (!rawCode || !cusName) continue;
    const expCode = /^\d{1,4}$/.test(rawCode) ? rawCode.padStart(4, '0') : rawCode;
    const payTerm = Number(String(rec.PAYTRM || '0').replace(/[^\d.-]/g, '')) || 0;
    const crLine = Number(String(rec.CRLINE || '0').replace(/[^\d.-]/g, '')) || 0;
    const addr = [rec.ADDR01, rec.ADDR02, rec.ADDR03, rec.ZIPCOD].filter(Boolean).join(' ').trim();
    const isDeletedOrInactive = rec._deleted || String(rec.STATUS || '').toUpperCase() === 'I';

    items.push({
      express_code: expCode,
      customer_name: cusName,
      tax_id: rec.TAXID || '',
      address: addr,
      shipping_address: rec.DLVBY ? (addr + ' (' + rec.DLVBY + ')') : addr,
      contact_name: rec.CONTACT || '',
      phone: rec.TELNUM || '',
      sales_owner: rec.SLMCOD || '',
      credit_days: payTerm,
      credit_limit_thb: crLine,
      billing_schedule: rec.REMARK || '',
      payment_schedule: payTerm > 0 ? (`เครดิต ${payTerm} วัน`) : 'เงินสด',
      status: isDeletedOrInactive ? 'INACTIVE' : 'ACTIVE'
    });
  }
  return items;
}

(async () => {
  const items = extractArmasCustomers(ARMAS_PATH);
  console.log(`[Express-DBF] Safe Copy-Before-Read parsed ${items.length} customer records from ${ARMAS_PATH}`);
  if (DRY_RUN) {
    console.log('[DRY-RUN] Sample 3 records:', JSON.stringify(items.slice(0, 3), null, 2));
    return;
  }
  if (!JSV_CLOUD_URL || !SYNC_API_KEY) {
    throw new Error('Please set JSV_CLOUD_URL and SYNC_API_KEY environment variables');
  }
  let totalSql = 0, totalInserted = 0, totalUpdated = 0;
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = items.slice(i, i + BATCH_SIZE);
    const res = await postSignedSyncJson(`${JSV_CLOUD_URL}/api/express-sync/customers`, SYNC_API_KEY, {
      source: 'EXPRESS_ARMAS_DBF',
      items: batch
    });
    totalSql += Number(res.upserted || 0);
    if (res.prodSync) {
      totalInserted += Number(res.prodSync.insertedCount || 0);
      totalUpdated += Number(res.prodSync.updatedCount || 0);
    }
    console.log(`[Batch ${Math.floor(i / BATCH_SIZE) + 1}] SQL=${res.upserted}, HMAC=${res.hmacVerified}, Prod(+${res.prodSync?.insertedCount || 0}/~${res.prodSync?.updatedCount || 0})`);
  }
  console.log(`[DONE] Synced ${totalSql} SQL rows, Prod inserted=${totalInserted}, updated=${totalUpdated}`);
})().catch((err) => {
  console.error('[ERROR]', err.message);
  process.exit(1);
});
