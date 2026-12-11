/**
 * JSV ERP — Express STTRN.DBF + ARTRN.DBF Safe Copy-Before-Read Costing Sync Agent (Route 3)
 *
 * 1. Reads STTRN.DBF / STCRD.DBF internal production material issues (PD* docs)
 *    -> POST /api/express-sync/material-issues (with 3-Layer Cost Spike Alert guardrail)
 * 2. Reads ARTRN.DBF + STCRD.DBF sales invoices (IV* / 773 equivalent)
 *    -> POST /api/express-sync/sales-summary (into Costing unmatched_sales_queue)
 *
 * Usage:
 *   set EXPRESS_STTRN_PATH=\\EXPRESS-SERVER\ExpressI\DATA\STTRN.DBF
 *   set EXPRESS_ARTRN_PATH=\\EXPRESS-SERVER\ExpressI\DATA\ARTRN.DBF
 *   set EXPRESS_STCRD_PATH=\\EXPRESS-SERVER\ExpressI\DATA\STCRD.DBF
 *   set JSV_CLOUD_URL=https://your-cloud-run-url
 *   set SYNC_API_KEY=your-sync-api-key
 *   node express-bridge/sync_cost_sttrn_artrn_readonly.js --dry-run
 *   node express-bridge/sync_cost_sttrn_artrn_readonly.js
 */
const fs = require('fs');
const path = require('path');
const { readDbfWithCopyBeforeRead, normalizeDbfDate, postSignedSyncJson } = require('./dbf_reader_safe');

const DATA_DIR = process.env.EXPRESS_DATA_DIR || '';
const STTRN_PATH = process.env.EXPRESS_STTRN_PATH || (DATA_DIR ? path.join(DATA_DIR, 'STTRN.DBF') : '');
const STCRD_PATH = process.env.EXPRESS_STCRD_PATH || (DATA_DIR ? path.join(DATA_DIR, 'STCRD.DBF') : '');
const ARTRN_PATH = process.env.EXPRESS_ARTRN_PATH || (DATA_DIR ? path.join(DATA_DIR, 'ARTRN.DBF') : '');
const ARMAS_PATH = process.env.EXPRESS_ARMAS_PATH || (DATA_DIR ? path.join(DATA_DIR, 'ARMAS.DBF') : '');
const STMAS_PATH = process.env.EXPRESS_STMAS_PATH || (DATA_DIR ? path.join(DATA_DIR, 'STMAS.DBF') : '');
const INCLUDE_TRADING = process.env.EXPRESS_SALES_INCLUDE_TRADING === 'true';
const JSV_CLOUD_URL = (process.env.JSV_CLOUD_URL || '').replace(/\/+$/, '');
const SYNC_API_KEY = process.env.SYNC_API_KEY || '';
const DRY_RUN = process.argv.includes('--dry-run');
const BATCH_SIZE = 80;

function extractInternalMaterialIssues(sttrnPath, stcrdPath) {
  const hdrByDoc = {};
  let trnRecords = [];
  if (sttrnPath && fs.existsSync(sttrnPath)) {
    const trnDbf = readDbfWithCopyBeforeRead(sttrnPath);
    trnRecords = trnDbf.records || [];
    for (const h of trnRecords) {
      if (h._deleted) continue;
      const docNo = String(h.DOCNUM || h.PDNO || '').trim();
      if (!docNo) continue;
      hdrByDoc[docNo.toUpperCase()] = h;
    }
  }

  // Express I stores PD headers in STTRN.DBF and line items in STCRD.DBF; fallback to STTRN lines when STCRD has no PD lines
  let lineRecords = [];
  if (stcrdPath && fs.existsSync(stcrdPath)) {
    lineRecords = (readDbfWithCopyBeforeRead(stcrdPath).records || []).filter(r => !r._deleted && r.STKCOD);
  }
  const hasPdInCrd = lineRecords.some(r => /^PD/i.test(String(r.DOCNUM || '').trim()));
  if (!hasPdInCrd && trnRecords.length > 0) {
    lineRecords = trnRecords;
  }
  if (!lineRecords.length) return [];

  // Read Express extended remarks ("หมายเหตุเพิ่มเติม") from ARTRNRM.DBF / STTRNRM.DBF where SO/JOB refs are stored
  const extraRemarksByDoc = {};
  const rmCandidates = [
    DATA_DIR ? path.join(DATA_DIR, 'ARTRNRM.DBF') : '',
    DATA_DIR ? path.join(DATA_DIR, 'STTRNRM.DBF') : ''
  ].filter(p => p && fs.existsSync(p));
  for (const rmPath of rmCandidates) {
    try {
      const rmDbf = readDbfWithCopyBeforeRead(rmPath);
      for (const rm of (rmDbf.records || [])) {
        if (rm._deleted) continue;
        const dKey = String(rm.DOCNUM || '').trim().toUpperCase();
        const txt = String(rm.REMARK || '').trim();
        if (!dKey || !txt || !/^PD/i.test(dKey)) continue;
        if (!extraRemarksByDoc[dKey]) extraRemarksByDoc[dKey] = [];
        extraRemarksByDoc[dKey].push(txt);
      }
    } catch (_) {}
  }

  const cutoffMs = Date.now() - (90 * 86400000);
  const items = [];

  for (const r of lineRecords) {
    if (r._deleted) continue;
    const docNo = String(r.DOCNUM || r.PDNO || '').trim();
    // Accept ONLY production internal material issues (PD*); exclude office/company-use docs (OU*, PI*)
    if (!docNo || !/^PD/i.test(docNo)) continue;

    const hdr = hdrByDoc[docNo.toUpperCase()] || {};
    const docStat = String(hdr.DOCSTAT || '').trim().toUpperCase();
    if (docStat === 'C' || docStat === 'X') continue;

    const docDate = normalizeDbfDate(r.DOCDAT || hdr.DOCDAT);
    if (docDate) {
      const ms = Date.parse(docDate);
      if (!isNaN(ms) && ms < cutoffMs) continue;
    }

    const matCode = String(r.STKCOD || '').trim();
    const qty = Number(String(r.TRNQTY ?? r.QTY ?? '0').replace(/[^\d.-]/g, '')) || 0;
    if (!matCode || qty <= 0) continue;

    const unitCost = Number(String(r.UNITPR ?? r.AVGCOS ?? '0').replace(/[^\d.-]/g, '')) || 0;
    const totalCost = Number(String(r.TRNVAL ?? r.NETAMT ?? (qty * unitCost)).replace(/[^\d.-]/g, '')) || 0;
    const extRm = (extraRemarksByDoc[docNo.toUpperCase()] || []).join(' ');
    const refPool = [extRm, hdr.YOUREF, hdr.REFNUM, r.YOUREF, r.REFNUM, r.JOBCOD, r.JOBNO, hdr.REMARK, r.REMARK]
      .map(v => String(v || '').trim())
      .filter(v => v && !/^เบิกวัตถุดิบเข้าสู่กระบวนการผลิต$/i.test(v))
      .join(' ');
    const jobMatch = refPool.match(/\b((?:JOB|SO)[0-9A-Z\-\/]+)\b/i);
    const cleanFallback = extRm || String(hdr.YOUREF || hdr.REFNUM || r.YOUREF || r.JOBCOD || '').trim();
    const resolvedRef = jobMatch ? jobMatch[1].toUpperCase() : (cleanFallback && !/เบิกวัตถุดิบเข้าสู่กระบวนการผลิต/.test(cleanFallback) ? cleanFallback.slice(0, 60) : '-');

    items.push({
      docNo: docNo,
      docDate: docDate || new Date().toISOString().slice(0, 10),
      shiftCode: /NIGHT|ดึก|N$/i.test(String(r.SHIFT || refPool)) ? 'NIGHT' : 'MORNING',
      materialCode: matCode,
      materialName: String(r.STKDES || '').trim(),
      qty: Number(qty.toFixed(4)),
      unitName: String(r.TQUCOD || r.QUOCOD || r.UNIT || '').trim() || 'KG',
      unitCostRaw: Number(unitCost.toFixed(4)),
      totalCostThb: Number(totalCost.toFixed(2)),
      remarkJobNo: resolvedRef
    });
  }
  return items;
}

function isStretchFilmSaleItem(sku, itemName, stkGrpMap) {
  if (INCLUDE_TRADING) return true;
  const grp = String((stkGrpMap && stkGrpMap[sku]) || '').trim();
  const desc = String(itemName || '').trim();
  if (/ถุงมือ|สายรัด|กระดาษชำระ|ถุงขยะ|เศษผ้า|เทปใส|เทปผ้า|เทปน้ำตาล|สก๊อตเทป/i.test(desc)) return false;
  if (grp === '99') return true;
  return /ฟิล์มยืด|stretch\s*film|hand\s*roll|machine\s*roll|jumbo|mini\s*roll|slit/i.test(desc);
}

function extractSalesInvoicesSummary(artrnPath, stcrdPath, armasPath, stmasPath) {
  if (!artrnPath || !fs.existsSync(artrnPath)) return [];
  const custNameMap = {};
  if (armasPath && fs.existsSync(armasPath)) {
    try {
      const cusDbf = readDbfWithCopyBeforeRead(armasPath);
      for (const c of cusDbf.records) {
        if (c._deleted) continue;
        const code = String(c.CUSCOD || '').trim();
        const name = [c.PRENAM, c.CUSNAM].filter(Boolean).join(' ').trim() || String(c.CUSNAM || '').trim();
        if (code && name) custNameMap[code] = name;
      }
    } catch {}
  }

  const stkGrpMap = {};
  if (stmasPath && fs.existsSync(stmasPath)) {
    try {
      const masDbf = readDbfWithCopyBeforeRead(stmasPath);
      for (const m of masDbf.records) {
        if (m._deleted) continue;
        const code = String(m.STKCOD || '').trim();
        if (code) stkGrpMap[code] = String(m.STKGRP || '').trim();
      }
    } catch {}
  }

  const arDbf = readDbfWithCopyBeforeRead(artrnPath);
  const cutoffMs = Date.now() - (90 * 86400000);
  const headerByInv = {};

  for (const h of arDbf.records) {
    if (h._deleted) continue;
    const docNum = String(h.DOCNUM || '').trim();
    const docStat = String(h.DOCSTAT || '').trim().toUpperCase();
    const rectyp = String(h.RECTYP || '').trim();
    // Skip cancelled/void invoices or receipts; keep sales invoices (IV* / RECTYP=3)
    if (!docNum || docStat === 'C' || docStat === 'X') continue;
    const isInvoice = /^(IV|IN|HS|SO)/i.test(docNum) || rectyp === '3' || rectyp === '1';
    if (!isInvoice) continue;

    const docDate = normalizeDbfDate(h.DOCDAT);
    if (docDate) {
      const ms = Date.parse(docDate);
      if (!isNaN(ms) && ms < cutoffMs) continue;
    }

    const cusCode = String(h.CUSCOD || '').trim();
    const youRef = String(h.YOUREF || h.REMARK || '').trim();
    const jobMatch = youRef.match(/\b((?:JOB|SO)[0-9A-Z\-]+)\b/i);
    headerByInv[docNum.toUpperCase()] = {
      invoiceNo: docNum,
      invoiceDate: docDate || new Date().toISOString().slice(0, 10),
      customerCode: cusCode,
      customerName: String(h.CUSNAM || custNameMap[cusCode] || '').trim(),
      netAmt: Number(String(h.NETAMT ?? h.AMOUNT ?? '0').replace(/[^\d.-]/g, '')) || 0,
      suggestedJobNo: jobMatch ? jobMatch[1].toUpperCase() : '-'
    };
  }

  const lines = [];
  if (stcrdPath && fs.existsSync(stcrdPath)) {
    const crdDbf = readDbfWithCopyBeforeRead(stcrdPath);
    for (const l of crdDbf.records) {
      if (l._deleted) continue;
      const docNum = String(l.DOCNUM || '').trim();
      const hdr = headerByInv[docNum.toUpperCase()];
      if (!hdr) continue;

      const qty = Number(String(l.TRNQTY ?? l.QTY ?? '0').replace(/[^\d.-]/g, '')) || 0;
      const unitPrice = Number(String(l.UNITPR ?? '0').replace(/[^\d.-]/g, '')) || 0;
      const lineAmt = Number(String(l.TRNVAL ?? l.NETAMT ?? (qty * unitPrice)).replace(/[^\d.-]/g, '')) || 0;
      if (qty <= 0 && lineAmt <= 0) continue;

      hdr._matchedLine = true;
      const itemCode = String(l.STKCOD || '00-0085-').trim();
      const itemName = String(l.STKDES || 'ฟิล์มยืด').trim();
      if (!isStretchFilmSaleItem(itemCode, itemName, stkGrpMap)) continue;

      lines.push({
        invoiceNo: hdr.invoiceNo,
        invoiceDate: hdr.invoiceDate,
        customerCode: hdr.customerCode,
        customerName: hdr.customerName,
        itemCode: itemCode,
        itemName: itemName,
        qtyRolls: Number(qty.toFixed(2)),
        unitPrice: Number(unitPrice.toFixed(4)),
        totalAmount: Number(lineAmt.toFixed(2)),
        suggestedJobNo: hdr.suggestedJobNo
      });
    }
  }

  // Fallback for invoice headers without matching STCRD lines
  for (const k of Object.keys(headerByInv)) {
    const hdr = headerByInv[k];
    if (!hdr._matchedLine && hdr.netAmt > 0) {
      lines.push({
        invoiceNo: hdr.invoiceNo,
        invoiceDate: hdr.invoiceDate,
        customerCode: hdr.customerCode,
        customerName: hdr.customerName,
        itemCode: '00-0085-',
        itemName: 'ฟิล์มยืด (จาก ARTRN)',
        qtyRolls: 1,
        unitPrice: Number(hdr.netAmt.toFixed(4)),
        totalAmount: Number(hdr.netAmt.toFixed(2)),
        suggestedJobNo: hdr.suggestedJobNo
      });
    }
  }
  return lines;
}

(async () => {
  const materialIssues = extractInternalMaterialIssues(STTRN_PATH, STCRD_PATH);
  const salesLines = extractSalesInvoicesSummary(ARTRN_PATH, STCRD_PATH, ARMAS_PATH, STMAS_PATH);
  console.log(`[Express-Costing] Parsed materialIssues=${materialIssues.length}, salesLines=${salesLines.length}`);

  if (DRY_RUN) {
    console.log('[DRY-RUN] Sample materialIssues:', JSON.stringify(materialIssues.slice(0, 2), null, 2));
    console.log('[DRY-RUN] Sample salesLines:', JSON.stringify(salesLines.slice(0, 2), null, 2));
    return;
  }

  if (!JSV_CLOUD_URL || !SYNC_API_KEY) {
    throw new Error('Please set JSV_CLOUD_URL and SYNC_API_KEY environment variables');
  }

  let syncedIssues = 0, alertsCreated = 0, syncedSales = 0;
  for (let i = 0; i < materialIssues.length; i += BATCH_SIZE) {
    const batch = materialIssues.slice(i, i + BATCH_SIZE);
    const res = await postSignedSyncJson(
      `${JSV_CLOUD_URL}/api/express-sync/material-issues`,
      SYNC_API_KEY,
      { source: 'EXPRESS_STTRN_DBF', items: batch }
    );
    syncedIssues += Number(res.costSync?.synced || 0);
    alertsCreated += Number(res.costSync?.spikeAlertsCreated || 0);
  }

  for (let i = 0; i < salesLines.length; i += BATCH_SIZE) {
    const batch = salesLines.slice(i, i + BATCH_SIZE);
    const res = await postSignedSyncJson(
      `${JSV_CLOUD_URL}/api/express-sync/sales-summary`,
      SYNC_API_KEY,
      { source: 'EXPRESS_ARTRN_DBF', items: batch }
    );
    syncedSales += Number(res.costSync?.synced || 0);
  }

  console.log(`[Express-Costing] DONE: syncedIssues=${syncedIssues}, spikeAlertsCreated=${alertsCreated}, syncedSales=${syncedSales}`);
})().catch((err) => {
  console.error('[Express-Costing] ERROR:', err.message);
  process.exit(1);
});
