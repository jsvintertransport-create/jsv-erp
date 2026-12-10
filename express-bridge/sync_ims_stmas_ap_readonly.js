/**
 * JSV ERP — Express STMAS.DBF + APTRN/STCRD Safe Copy-Before-Read Stock & Purchase Receipt Sync (Route 2)
 *
 * 1. Reads STMAS.DBF (Stock Balances & Avg Cost) -> POST /api/express-sync/stock
 * 2. Reads STCRD.DBF / APTRN.DBF purchase bills (RR / RE / PU) -> POST /api/express-sync/ap-receipts
 *    for real-time 3-Way Matching (PO <-> IMS GR <-> Express Accounting Bill).
 *
 * Usage:
 *   set EXPRESS_STMAS_PATH=\\EXPRESS-SERVER\ExpressI\DATA\STMAS.DBF
 *   set EXPRESS_STCRD_PATH=\\EXPRESS-SERVER\ExpressI\DATA\STCRD.DBF
 *   set JSV_CLOUD_URL=https://your-cloud-run-url
 *   set SYNC_API_KEY=your-sync-api-key
 *   node express-bridge/sync_ims_stmas_ap_readonly.js --dry-run
 *   node express-bridge/sync_ims_stmas_ap_readonly.js
 */
const fs = require('fs');
const path = require('path');
const { readDbfWithCopyBeforeRead, normalizeDbfDate, postSignedSyncJson } = require('./dbf_reader_safe');

const DATA_DIR = process.env.EXPRESS_DATA_DIR || '';
const STMAS_PATH = process.env.EXPRESS_STMAS_PATH || (DATA_DIR ? path.join(DATA_DIR, 'STMAS.DBF') : '');
const STCRD_PATH = process.env.EXPRESS_STCRD_PATH || (DATA_DIR ? path.join(DATA_DIR, 'STCRD.DBF') : '');
const JSV_CLOUD_URL = (process.env.JSV_CLOUD_URL || '').replace(/\/+$/, '');
const SYNC_API_KEY = process.env.SYNC_API_KEY || '';
const DRY_RUN = process.argv.includes('--dry-run');
const BATCH_SIZE = 100;

function extractExpressStock(stmasPath) {
  if (!stmasPath || !fs.existsSync(stmasPath)) return [];
  const dbf = readDbfWithCopyBeforeRead(stmasPath);
  const items = [];
  for (const r of dbf.records) {
    if (r._deleted) continue;
    const sku = String(r.STKCOD || '').trim();
    if (!sku) continue;
    const qty = Number(String(r.TOTBAL ?? r.ONHAND ?? r.BALQTY ?? '0').replace(/[^\d.-]/g, '')) || 0;
    const totVal = Number(String(r.TOTVAL ?? '0').replace(/[^\d.-]/g, '')) || 0;
    const rawUnitPr = Number(String(r.AVGCOS ?? r.UNITPR ?? r.STNPR ?? r.STDCOST ?? '0').replace(/[^\d.-]/g, '')) || 0;
    const avgCost = (qty > 0 && totVal > 0) ? (totVal / qty) : rawUnitPr;
    const wh = String(r.LOCCOD || r.WH || 'WH-01').trim() || 'WH-01';
    items.push({
      express_sku: sku,
      name: String(r.STKDES || '').trim(),
      unit: String(r.QUCOD || r.PQUCOD || '').trim(),
      warehouse_code: wh,
      qty: Number(qty.toFixed(4)),
      avg_cost: Number(avgCost.toFixed(4))
    });
  }
  return items;
}

function extractExpressAPReceipts(stcrdPath) {
  if (!stcrdPath || !fs.existsSync(stcrdPath)) return [];
  const dbf = readDbfWithCopyBeforeRead(stcrdPath);
  const items = [];
  const cutoffMs = Date.now() - (180 * 86400000);
  for (const r of dbf.records) {
    if (r._deleted) continue;
    const docNum = String(r.DOCNUM || '').trim();
    const docGroup = String(r.POSOPR || r.RECTYP || '').trim().toUpperCase();
    const isPurchaseReceipt = /^(RR|RE|PU|RC)/i.test(docNum) || ['0', '1', 'RR', 'RE', 'PU'].includes(docGroup);
    if (!docNum || !isPurchaseReceipt) continue;

    const recDate = normalizeDbfDate(r.DOCDAT);
    if (recDate) {
      const ms = Date.parse(recDate);
      if (!isNaN(ms) && ms < cutoffMs) continue;
    }

    const sku = String(r.STKCOD || '').trim();
    const qty = Number(String(r.TRNQTY ?? r.QTY ?? '0').replace(/[^\d.-]/g, '')) || 0;
    if (!sku || qty <= 0) continue;

    const unitCost = Number(String(r.UNITPR ?? '0').replace(/[^\d.-]/g, '')) || 0;
    const totalAmt = Number(String(r.TRNVAL ?? r.NETVAL ?? r.NETAMT ?? (qty * unitCost)).replace(/[^\d.-]/g, '')) || 0;
    // Express STCRD stores reference PO as e.g. "PO6900559 1" in RDOCNUM
    const rawRef = String(r.PONUM || r.RDOCNUM || r.YOUREF || '').trim();
    const poMatch = rawRef.match(/^([A-Z0-9\-/]+)/i);
    const poNo = poMatch ? poMatch[1] : rawRef;

    items.push({
      receiptNo: docNum,
      poNo: poNo,
      supplierCode: String(r.PEOPLE || r.SUPCOD || '').trim(),
      supplierName: String(r.SUPNAM || '').trim(),
      receiptDate: recDate || '',
      sku: sku,
      itemName: String(r.STKDES || '').trim(),
      qty: Number(qty.toFixed(4)),
      unitCost: Number(unitCost.toFixed(4)),
      totalAmount: Number(totalAmt.toFixed(2)),
      status: 'BILLED'
    });
  }
  return items;
}

(async () => {
  const stockItems = extractExpressStock(STMAS_PATH);
  const apReceipts = extractExpressAPReceipts(STCRD_PATH);
  console.log(`[Express-Stock/AP] Parsed stock=${stockItems.length}, apReceipts=${apReceipts.length}`);
  if (DRY_RUN) {
    console.log('[DRY-RUN] Sample stock:', JSON.stringify(stockItems.slice(0, 2), null, 2));
    console.log('[DRY-RUN] Sample AP receipts:', JSON.stringify(apReceipts.slice(0, 2), null, 2));
    return;
  }
  if (!JSV_CLOUD_URL || !SYNC_API_KEY) {
    throw new Error('Please set JSV_CLOUD_URL and SYNC_API_KEY environment variables');
  }
  for (let i = 0; i < stockItems.length; i += BATCH_SIZE) {
    const batch = stockItems.slice(i, i + BATCH_SIZE);
    const res = await postSignedSyncJson(`${JSV_CLOUD_URL}/api/express-sync/stock`, SYNC_API_KEY, {
      source: 'EXPRESS_STMAS_DBF',
      items: batch
    });
    console.log(`[Stock Batch ${Math.floor(i / BATCH_SIZE) + 1}] SQL=${res.upserted}, HMAC=${res.hmacVerified}`);
  }
  for (let i = 0; i < apReceipts.length; i += BATCH_SIZE) {
    const batch = apReceipts.slice(i, i + BATCH_SIZE);
    const res = await postSignedSyncJson(`${JSV_CLOUD_URL}/api/express-sync/ap-receipts`, SYNC_API_KEY, {
      source: 'EXPRESS_STCRD_AP_DBF',
      items: batch
    });
    console.log(`[AP Receipt Batch ${Math.floor(i / BATCH_SIZE) + 1}] Applied=${res.received}, HMAC=${res.hmacVerified}`);
  }
})().catch((err) => {
  console.error('[ERROR]', err.message);
  process.exit(1);
});
