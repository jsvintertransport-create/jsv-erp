/**
 * JSV ERP — Express ARMAS.DBF Read-Only Sync Agent
 *
 * Strictly opens Express's ARMAS.DBF in READ-ONLY mode ('r'), decodes TIS-620/Windows-874 Thai text,
 * and pushes batches of customers to Cloud Run (/api/express-sync/customers), updating both
 * Neon SQL `customers` and Production's `Customers` sheet automatically.
 *
 * Usage:
 *   set EXPRESS_ARMAS_PATH=\\EXPRESS-SERVER\ExpressI\DATA\ARMAS.DBF
 *   set JSV_CLOUD_URL=https://your-cloud-run-url
 *   set SYNC_API_KEY=your-sync-api-key
 *   node express-bridge/sync_armas_readonly.js --dry-run
 *   node express-bridge/sync_armas_readonly.js
 */
const fs = require('fs');
const http = require('http');
const https = require('https');

const ARMAS_PATH = process.env.EXPRESS_ARMAS_PATH || 'C:\\ExpressI\\DATA\\ARMAS.DBF';
const JSV_CLOUD_URL = (process.env.JSV_CLOUD_URL || '').replace(/\/+$/, '');
const SYNC_API_KEY = process.env.SYNC_API_KEY || '';
const DRY_RUN = process.argv.includes('--dry-run');
const BATCH_SIZE = 100;

function decodeTis620(buf, start, len) {
  let out = '';
  for (let i = 0; i < len; i++) {
    const b = buf[start + i];
    if (b === 0) break;
    if (b < 0x80) {
      out += String.fromCharCode(b);
    } else if (b >= 0xA1 && b <= 0xFB) {
      out += String.fromCharCode(0x0E00 + (b - 0xA0));
    } else if (b === 0x80) {
      out += '\u20AC';
    } else {
      out += ' ';
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function readArmasDbfReadOnly(filePath) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const headerBuf = Buffer.alloc(32);
    fs.readSync(fd, headerBuf, 0, 32, 0);
    const recordCount = headerBuf.readUInt32LE(4);
    const headerLen = headerBuf.readUInt16LE(8);
    const recordLen = headerBuf.readUInt16LE(10);

    const descLen = Math.max(0, headerLen - 32);
    const descBuf = Buffer.alloc(descLen);
    fs.readSync(fd, descBuf, 0, descLen, 32);

    const fields = [];
    let offsetInRec = 1; // byte 0 is delete flag (' ' or '*')
    for (let pos = 0; pos + 32 <= descBuf.length; pos += 32) {
      if (descBuf[pos] === 0x0D) break;
      const name = descBuf.slice(pos, pos + 11).toString('ascii').replace(/\0.*$/, '').trim().toUpperCase();
      const type = String.fromCharCode(descBuf[pos + 11]);
      const length = descBuf[pos + 16];
      fields.push({ name, type, length, offset: offsetInRec });
      offsetInRec += length;
    }

    const totalDataBytes = recordCount * recordLen;
    const dataBuf = Buffer.alloc(totalDataBytes);
    fs.readSync(fd, dataBuf, 0, totalDataBytes, headerLen);

    const items = [];
    for (let i = 0; i < recordCount; i++) {
      const recStart = i * recordLen;
      const delFlag = dataBuf[recStart];
      const rec = {};
      for (const f of fields) {
        rec[f.name] = decodeTis620(dataBuf, recStart + f.offset, f.length);
      }
      const rawCode = String(rec.CUSCOD || '').trim();
      const cusName = [rec.PRENAM, rec.CUSNAM].filter(Boolean).join(' ').trim() || String(rec.CUSNAM || '').trim();
      if (!rawCode || !cusName) continue;
      const expCode = /^\d{1,4}$/.test(rawCode) ? rawCode.padStart(4, '0') : rawCode;
      const payTerm = Number(String(rec.PAYTRM || '0').replace(/[^\d.-]/g, '')) || 0;
      const crLine = Number(String(rec.CRLINE || '0').replace(/[^\d.-]/g, '')) || 0;
      const addr = [rec.ADDR01, rec.ADDR02, rec.ADDR03, rec.ZIPCOD].filter(Boolean).join(' ').trim();
      const isDeletedOrInactive = delFlag === 0x2A || String(rec.STATUS || '').toUpperCase() === 'I';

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
  } finally {
    fs.closeSync(fd);
  }
}

function postJson(urlStr, apiKey, bodyObj) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const data = Buffer.from(JSON.stringify(bodyObj), 'utf8');
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request({
      hostname: u.hostname,
      port: u.port || (u.protocol === 'https:' ? 443 : 80),
      path: u.pathname + u.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': data.length,
        'x-sync-key': apiKey
      }
    }, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const txt = Buffer.concat(chunks).toString('utf8');
        try {
          const parsed = JSON.parse(txt);
          if (res.statusCode >= 400 || parsed.ok === false) {
            return reject(new Error(parsed.error || `HTTP ${res.statusCode}`));
          }
          resolve(parsed);
        } catch (e) {
          reject(new Error(`Invalid JSON (HTTP ${res.statusCode}): ${txt.slice(0, 200)}`));
        }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

(async () => {
  if (!fs.existsSync(ARMAS_PATH)) {
    throw new Error(`ARMAS.DBF not found at: ${ARMAS_PATH}`);
  }
  const items = readArmasDbfReadOnly(ARMAS_PATH);
  console.log(`[Express-DBF] Read ${items.length} customer records from ${ARMAS_PATH} (Read-Only)`);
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
    const res = await postJson(`${JSV_CLOUD_URL}/api/express-sync/customers`, SYNC_API_KEY, {
      source: 'EXPRESS_ARMAS_DBF',
      items: batch
    });
    totalSql += Number(res.upserted || 0);
    if (res.prodSync) {
      totalInserted += Number(res.prodSync.insertedCount || 0);
      totalUpdated += Number(res.prodSync.updatedCount || 0);
    }
    console.log(`[Batch ${Math.floor(i / BATCH_SIZE) + 1}] SQL: ${res.upserted}, Prod(+${res.prodSync?.insertedCount || 0} / ~${res.prodSync?.updatedCount || 0})`);
  }
  console.log(`[DONE] Synced ${totalSql} SQL rows, Prod inserted=${totalInserted}, updated=${totalUpdated}`);
})().catch((err) => {
  console.error('[ERROR]', err.message);
  process.exit(1);
});
