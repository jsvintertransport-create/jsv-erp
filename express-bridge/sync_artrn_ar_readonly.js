/**
 * JSV ERP — Express ARTRN.DBF Safe Copy-Before-Read AR Sync Agent (Route 1)
 *
 * Reads Express ARTRN.DBF via Copy-Before-Read + HMAC-SHA256 signed POST to /api/express-sync/ar-invoices,
 * populating both Neon `ar_invoices` and Production `ExpressARInvoices` (Customer 360° AR Aging + Credit Meter).
 *
 * Usage:
 *   set EXPRESS_ARTRN_PATH=\\EXPRESS-SERVER\ExpressI\DATA\ARTRN.DBF
 *   set JSV_CLOUD_URL=https://your-cloud-run-url
 *   set SYNC_API_KEY=your-sync-api-key
 *   node express-bridge/sync_artrn_ar_readonly.js --dry-run
 *   node express-bridge/sync_artrn_ar_readonly.js
 */
const path = require('path');
const { readDbfWithCopyBeforeRead, normalizeDbfDate, postSignedSyncJson } = require('./dbf_reader_safe');

const DATA_DIR = process.env.EXPRESS_DATA_DIR || 'C:\\ExpressI\\DATA';
const ARTRN_PATH = process.env.EXPRESS_ARTRN_PATH || path.join(DATA_DIR, 'ARTRN.DBF');
const JSV_CLOUD_URL = (process.env.JSV_CLOUD_URL || '').replace(/\/+$/, '');
const SYNC_API_KEY = process.env.SYNC_API_KEY || '';
const DRY_RUN = process.argv.includes('--dry-run');
const BATCH_SIZE = 100;

function extractArInvoices(filePath) {
  const parsed = readDbfWithCopyBeforeRead(filePath);
  const items = [];
  const cutoffMs = Date.now() - (180 * 86400000);

  for (const rec of parsed.records) {
    const docNum = String(rec.DOCNUM || '').trim();
    const rawCus = String(rec.CUSCOD || '').trim();
    if (!docNum || !rawCus) continue;

    // Express ARTRN RECTYP: '1'=Sales IV/Credit, '3'=Debit/Sales, '0'=Cash/Misc, '2'/'4'=Billing/Receipt
    // Keep sales invoices (IV/HS/IN) and open AR balances; mark deleted or 0-balance settled invoices cleanly.
    const docType = String(rec.RECTYP || '').trim() || (docNum.slice(0, 2).toUpperCase() || 'IV');
    const isInvoicePrefix = /^(IV|HS|IN|DN|CN|AR)/i.test(docNum) || ['1', '3', 'IV', 'HS', 'DN', 'CN'].includes(docType.toUpperCase());
    if (!isInvoicePrefix) continue;

    const expCustCode = /^\d{1,4}$/.test(rawCus) ? rawCus.padStart(4, '0') : rawCus;
    const invDate = normalizeDbfDate(rec.DOCDAT);
    const dueDate = normalizeDbfDate(rec.DUEDAT) || invDate;
    const totalAmt = Number(String(rec.NETAMT || rec.TOTAMT || rec.AMOUNT || '0').replace(/[^\d.-]/g, '')) || 0;
    const rawRem = rec.REMAMT !== undefined && rec.REMAMT !== '' ? Number(String(rec.REMAMT).replace(/[^\d.-]/g, '')) : NaN;
    const rawPaid = rec.RCVAMT !== undefined && rec.RCVAMT !== '' ? Number(String(rec.RCVAMT).replace(/[^\d.-]/g, '')) : NaN;

    let balanceAmt = !isNaN(rawRem) ? rawRem : (!isNaN(rawPaid) ? Math.max(0, totalAmt - rawPaid) : totalAmt);
    let paidAmt = !isNaN(rawPaid) ? rawPaid : Math.max(0, totalAmt - balanceAmt);

    const isVoid = rec._deleted || String(rec.DOCSTAT || rec.STATUS || '').toUpperCase() === 'C' || String(rec.DOCSTAT || '').toUpperCase() === 'VOID';
    if (isVoid) balanceAmt = 0;

    let docStatus = 'OPEN';
    if (isVoid) docStatus = 'VOID';
    else if (balanceAmt <= 0.009) {
      balanceAmt = 0;
      docStatus = 'PAID';
    } else if (paidAmt > 0.009) {
      docStatus = 'PARTIAL';
    }

    // Skip ancient already-paid invoices (>180 days) to keep payload lean, while syncing all OPEN/PARTIAL + recent PAID
    if (docStatus === 'PAID' || docStatus === 'VOID') {
      const invMs = invDate ? Date.parse(invDate) : NaN;
      if (!isNaN(invMs) && invMs < cutoffMs) continue;
    }

    items.push({
      express_doc_no: docNum,
      doc_type: /^(IV|HS|IN|DN|CN)/i.test(docNum) ? docNum.slice(0, 2).toUpperCase() : 'IV',
      express_cust_code: expCustCode,
      invoice_date: invDate,
      due_date: dueDate,
      total_amount_thb: Number(totalAmt.toFixed(2)),
      paid_amount_thb: Number(paidAmt.toFixed(2)),
      outstanding_thb: Number(balanceAmt.toFixed(2)),
      reference_so: String(rec.SONUM || rec.YOUREF || '').trim(),
      doc_status: docStatus
    });
  }
  return items;
}

(async () => {
  const items = extractArInvoices(ARTRN_PATH);
  const openCnt = items.filter(x => x.doc_status === 'OPEN' || x.doc_status === 'PARTIAL').length;
  console.log(`[Express-ARTRN] Safe Copy-Before-Read parsed ${items.length} AR invoices (open/partial=${openCnt}) from ${ARTRN_PATH}`);
  if (DRY_RUN) {
    console.log('[DRY-RUN] Sample 3 records:', JSON.stringify(items.slice(0, 3), null, 2));
    return;
  }
  if (!JSV_CLOUD_URL || !SYNC_API_KEY) {
    throw new Error('Please set JSV_CLOUD_URL and SYNC_API_KEY environment variables');
  }
  let totalSql = 0, totalProdUpd = 0, totalProdIns = 0;
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = items.slice(i, i + BATCH_SIZE);
    const res = await postSignedSyncJson(`${JSV_CLOUD_URL}/api/express-sync/ar-invoices`, SYNC_API_KEY, {
      source: 'EXPRESS_ARTRN_DBF',
      items: batch
    });
    totalSql += Number(res.upserted || 0);
    if (res.prodSync) {
      totalProdIns += Number(res.prodSync.insertedCount || 0);
      totalProdUpd += Number(res.prodSync.updatedCount || 0);
    }
    console.log(`[Batch ${Math.floor(i / BATCH_SIZE) + 1}] SQL=${res.upserted}, HMAC=${res.hmacVerified}, Prod(+${res.prodSync?.insertedCount || 0}/~${res.prodSync?.updatedCount || 0})`);
  }
  console.log(`[DONE] Synced ${totalSql} AR invoices, Prod inserted=${totalProdIns}, updated=${totalProdUpd}`);
})().catch((err) => {
  console.error('[ERROR]', err.message);
  process.exit(1);
});
