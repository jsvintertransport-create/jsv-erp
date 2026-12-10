/**
 * JSV ERP — Express POPRN.DBF + POPRIT.DBF Safe Copy-Before-Read PO Sync Agent (Route 2)
 *
 * Reads Express Purchase Order headers (POPRN.DBF) & line items (POPRIT.DBF) via Copy-Before-Read
 * and sends grouped POs with HMAC-SHA256 signature to /api/express-sync/po.
 * Unmatched SKUs are held safely in IMS `PendingExpressMappings` rather than auto-creating duplicate SKUs.
 *
 * Usage:
 *   set EXPRESS_POPRN_PATH=\\EXPRESS-SERVER\ExpressI\DATA\POPRN.DBF
 *   set EXPRESS_POPRIT_PATH=\\EXPRESS-SERVER\ExpressI\DATA\POPRIT.DBF
 *   set EXPRESS_APMAS_PATH=\\EXPRESS-SERVER\ExpressI\DATA\APMAS.DBF
 *   set JSV_CLOUD_URL=https://your-cloud-run-url
 *   set SYNC_API_KEY=your-sync-api-key
 *   node express-bridge/sync_ims_poprn_readonly.js --dry-run
 *   node express-bridge/sync_ims_poprn_readonly.js
 */
const fs = require('fs');
const path = require('path');
const { readDbfWithCopyBeforeRead, normalizeDbfDate, postSignedSyncJson } = require('./dbf_reader_safe');

const DATA_DIR = process.env.EXPRESS_DATA_DIR || 'C:\\ExpressI\\DATA';
const POPRN_PATH = process.env.EXPRESS_POPRN_PATH || process.env.EXPRESS_POPR_PATH || (
  fs.existsSync(path.join(DATA_DIR, 'POPR.DBF')) ? path.join(DATA_DIR, 'POPR.DBF') : path.join(DATA_DIR, 'POPRN.DBF')
);
const POPRIT_PATH = process.env.EXPRESS_POPRIT_PATH || path.join(DATA_DIR, 'POPRIT.DBF');
const APMAS_PATH = process.env.EXPRESS_APMAS_PATH || (
  fs.existsSync(path.join(DATA_DIR, 'apmas.DBF')) ? path.join(DATA_DIR, 'apmas.DBF') : path.join(DATA_DIR, 'APMAS.DBF')
);
const JSV_CLOUD_URL = (process.env.JSV_CLOUD_URL || '').replace(/\/+$/, '');
const SYNC_API_KEY = process.env.SYNC_API_KEY || '';
const DRY_RUN = process.argv.includes('--dry-run');
const BATCH_SIZE = 40;

function extractExpressPOs(hdrPath, itemPath, supPath) {
  const hdrDbf = readDbfWithCopyBeforeRead(hdrPath);
  const itemDbf = readDbfWithCopyBeforeRead(itemPath);

  const supMap = {};
  if (supPath && fs.existsSync(supPath)) {
    try {
      const supDbf = readDbfWithCopyBeforeRead(supPath);
      for (const s of supDbf.records) {
        if (s._deleted) continue;
        const code = String(s.SUPCOD || '').trim();
        const name = [s.PRENAM, s.SUPNAM].filter(Boolean).join(' ').trim() || String(s.SUPNAM || '').trim();
        if (code && name) supMap[code] = name;
      }
    } catch {}
  }

  const cutoffMs = Date.now() - (90 * 86400000);
  const linesByPo = {};
  for (const l of itemDbf.records) {
    if (l._deleted) continue;
    const poNo = String(l.PONUM || '').trim();
    const sku = String(l.STKCOD || '').trim();
    const qty = Number(String(l.ORDQTY ?? l.QTY ?? '0').replace(/[^\d.-]/g, '')) || 0;
    const remQty = Number(String(l.REMQTY ?? qty).replace(/[^\d.-]/g, '')) || 0;
    if (!poNo || !sku || qty <= 0) continue;
    if (!linesByPo[poNo]) linesByPo[poNo] = [];
    linesByPo[poNo].push({
      itemNo: String(l.SEQNUM || l.LINENO || (linesByPo[poNo].length + 1)).trim(),
      sku: sku,
      name: String(l.STKDES || '').trim(),
      qty: qty,
      remQty: remQty,
      unit: String(l.TQUCOD || l.QUOCOD || l.UNIT || '').trim() || 'ชิ้น',
      unitPrice: Number(String(l.UNITPR ?? '0').replace(/[^\d.-]/g, '')) || 0,
      locCod: String(l.LOCCOD || '').trim()
    });
  }

  const poList = [];
  for (const h of hdrDbf.records) {
    if (h._deleted) continue;
    const poNo = String(h.PONUM || '').trim();
    if (!poNo) continue;
    const docStat = String(h.DOCSTAT || h.RECSTAT || '').trim().toUpperCase();
    // Skip cancelled/closed POs
    if (docStat === 'C' || docStat === 'X') continue;
    const lines = linesByPo[poNo] || [];
    if (lines.length === 0) continue;
    const poDate = normalizeDbfDate(h.PODAT || h.DOCDAT) || new Date().toISOString().slice(0, 10);
    const poMs = Date.parse(poDate);
    if (!isNaN(poMs) && poMs < cutoffMs) continue;
    const supCode = String(h.SUPCOD || '').trim();
    const expDate = normalizeDbfDate(h.RCVDAT || h.DLVDAT) || poDate;

    const rawLoc = String(h.DEPCOD || h.LOCCOD || lines[0]?.locCod || '').trim();
    const mappedWh = /^\d{1,2}$/.test(rawLoc) ? ('WH-' + rawLoc.padStart(2, '0')) : rawLoc;

    poList.push({
      poNo: poNo,
      poDate: poDate,
      expectedDate: expDate,
      supplierCode: supCode,
      supplierName: String(h.SUPNAM || supMap[supCode] || '').trim(),
      warehouseId: mappedWh,
      items: lines.map(({ remQty: _r, locCod: _l, ...clean }) => clean)
    });
  }
  return poList;
}

(async () => {
  const poList = extractExpressPOs(POPRN_PATH, POPRIT_PATH, APMAS_PATH);
  console.log(`[Express-POPRN] Safe Copy-Before-Read parsed ${poList.length} open POs`);
  if (DRY_RUN) {
    console.log('[DRY-RUN] Sample 2 POs:', JSON.stringify(poList.slice(0, 2), null, 2));
    return;
  }
  if (!JSV_CLOUD_URL || !SYNC_API_KEY) {
    throw new Error('Please set JSV_CLOUD_URL and SYNC_API_KEY environment variables');
  }
  let created = 0, deferred = 0, skipped = 0;
  for (let i = 0; i < poList.length; i += BATCH_SIZE) {
    const batch = poList.slice(i, i + BATCH_SIZE);
    const res = await postSignedSyncJson(`${JSV_CLOUD_URL}/api/express-sync/po`, SYNC_API_KEY, {
      source: 'EXPRESS_POPRN_DBF',
      items: batch
    });
    if (res.imsSync) {
      created += Number(res.imsSync.imported ?? res.imsSync.createdCount ?? 0);
      deferred += Number(res.imsSync.deferred ?? res.imsSync.deferredCount ?? 0);
      skipped += Number(res.imsSync.alreadySynced ?? res.imsSync.skippedCount ?? 0);
    }
    console.log(`[Batch ${Math.floor(i / BATCH_SIZE) + 1}] HMAC=${res.hmacVerified}, Imported=${res.imsSync?.imported ?? 0}, DeferredPendingSKU=${res.imsSync?.deferred ?? 0}, Skipped=${res.imsSync?.alreadySynced ?? 0}`);
  }
  console.log(`[DONE] POs created=${created}, deferredForMapping=${deferred}, skippedExisting=${skipped}`);
})().catch((err) => {
  console.error('[ERROR]', err.message);
  process.exit(1);
});
