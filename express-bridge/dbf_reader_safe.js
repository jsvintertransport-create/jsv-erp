/**
 * JSV ERP — Safe Express .DBF Reader & Signed Sync Transport
 *
 * 1. Copy-Before-Read: copies live .DBF via Windows `robocopy` (or fs.copyFileSync fallback)
 *    to an isolated temp snapshot folder so accounting never hits file locks or dirty reads.
 * 2. Integrity Verification: verifies DBF header terminator (0x0D) and fileSize >= headerLen + recordCount * recordLen;
 *    retries automatically up to 3 times if caught mid-write.
 * 3. TIS-620 / Windows-874 Thai decoding with zero external dependencies.
 * 4. Signed HTTPS transport: sends x-sync-key + x-sync-ts + x-sync-sig (HMAC-SHA256).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

function sleepSyncMs(ms) {
  const sab = new SharedArrayBuffer(4);
  Atomics.wait(new Int32Array(sab), 0, 0, ms);
}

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

function copyToTempSnapshot(srcFile, tempDir) {
  fs.mkdirSync(tempDir, { recursive: true });
  const fileName = path.basename(srcFile);
  const srcDir = path.dirname(srcFile);
  const dstFile = path.join(tempDir, fileName);

  if (process.platform === 'win32') {
    const res = spawnSync('robocopy', [srcDir, tempDir, fileName, '/R:2', '/W:1', '/NP', '/NJH', '/NJS'], {
      stdio: 'ignore',
      windowsHide: true
    });
    // Robocopy exit codes 0..7 are success/copy completed
    if (res.status !== null && res.status <= 7 && fs.existsSync(dstFile)) {
      return dstFile;
    }
  }
  fs.copyFileSync(srcFile, dstFile);
  return dstFile;
}

function parseDbfBufferValidated(buf) {
  if (!buf || buf.length < 34) {
    throw new Error('DBF snapshot too small');
  }
  const recordCount = buf.readUInt32LE(4);
  const headerLen = buf.readUInt16LE(8);
  const recordLen = buf.readUInt16LE(10);

  if (headerLen < 33 || recordLen < 2) {
    throw new Error(`Invalid DBF header metadata (headerLen=${headerLen}, recordLen=${recordLen})`);
  }
  const expectedMinBytes = headerLen + recordCount * recordLen;
  if (buf.length < expectedMinBytes) {
    throw new Error(`Incomplete DBF snapshot (${buf.length} < ${expectedMinBytes} bytes)`);
  }

  const fields = [];
  let offsetInRec = 1; // byte 0 is delete marker (' ' or '*')
  let foundTerminator = false;
  for (let pos = 32; pos < headerLen; pos += 32) {
    if (buf[pos] === 0x0D) {
      foundTerminator = true;
      break;
    }
    if (pos + 32 > buf.length) break;
    const name = buf.slice(pos, pos + 11).toString('ascii').replace(/\0.*$/, '').trim().toUpperCase();
    const type = String.fromCharCode(buf[pos + 11]);
    const length = buf[pos + 16];
    if (name && length > 0) {
      fields.push({ name, type, length, offset: offsetInRec });
      offsetInRec += length;
    }
  }
  if (!foundTerminator && fields.length === 0) {
    throw new Error('Missing DBF field descriptor terminator');
  }

  const records = [];
  for (let i = 0; i < recordCount; i++) {
    const recStart = headerLen + i * recordLen;
    const isDeleted = buf[recStart] === 0x2A;
    const row = { _deleted: isDeleted };
    for (const f of fields) {
      const fStart = recStart + f.offset;
      if (f.type === 'B' && f.length === 8 && fStart + 8 <= buf.length) {
        const val = buf.readDoubleLE(fStart);
        row[f.name] = Number.isFinite(val) ? Number(val.toFixed(6)) : 0;
      } else if (f.type === 'I' && f.length === 4 && fStart + 4 <= buf.length) {
        row[f.name] = buf.readInt32LE(fStart);
      } else if (f.type === 'Y' && f.length === 8 && fStart + 8 <= buf.length) {
        const val = Number(buf.readBigInt64LE(fStart)) / 10000;
        row[f.name] = Number.isFinite(val) ? Number(val.toFixed(4)) : 0;
      } else if (f.type === 'L') {
        const ch = String.fromCharCode(buf[fStart]).toUpperCase();
        row[f.name] = ch === 'T' || ch === 'Y';
      } else {
        row[f.name] = decodeTis620(buf, fStart, f.length);
      }
    }
    records.push(row);
  }
  return { fields, records, recordCount };
}

function readDbfWithCopyBeforeRead(srcFilePath, opts = {}) {
  if (!fs.existsSync(srcFilePath)) {
    throw new Error(`DBF file not found at: ${srcFilePath}`);
  }
  const maxRetries = Math.max(1, Number(opts.maxRetries || 3));
  let lastErr = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const tempDir = path.join(os.tmpdir(), 'jsv_express_snapshot', `${Date.now()}_${process.pid}_${attempt}`);
    try {
      const snapFile = copyToTempSnapshot(srcFilePath, tempDir);
      const buf = fs.readFileSync(snapFile);
      return parseDbfBufferValidated(buf);
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) sleepSyncMs(1000);
    } finally {
      try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
    }
  }
  throw lastErr || new Error('Failed to read DBF snapshot safely');
}

function postSignedSyncJson(urlStr, apiKey, bodyObj) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const jsonStr = JSON.stringify(bodyObj);
    const data = Buffer.from(jsonStr, 'utf8');
    const tsStr = String(Date.now());
    const hmacSig = crypto.createHmac('sha256', apiKey).update(`${tsStr}.${jsonStr}`).digest('hex');
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request({
      hostname: u.hostname,
      port: u.port || (u.protocol === 'https:' ? 443 : 80),
      path: u.pathname + u.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': data.length,
        'x-sync-key': apiKey,
        'x-sync-ts': tsStr,
        'x-sync-sig': hmacSig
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
        } catch {
          reject(new Error(`Invalid JSON (HTTP ${res.statusCode}): ${txt.slice(0, 200)}`));
        }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function normalizeDbfDate(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  // Compact YYYYMMDD (Express DBF standard, AD or Buddhist Era >= 2400)
  const m8 = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (m8) {
    let y = Number(m8[1]);
    if (y >= 2400) y -= 543;
    const mm = Number(m8[2]), dd = Number(m8[3]);
    if (y >= 1990 && y <= 2100 && mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${String(y).padStart(4, '0')}-${m8[2]}-${m8[3]}`;
    }
  }
  const mIso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (mIso) {
    let y = Number(mIso[1]);
    if (y >= 2400) y -= 543;
    return `${String(y).padStart(4, '0')}-${mIso[2]}-${mIso[3]}`;
  }
  const mSlash = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/.exec(s);
  if (mSlash) {
    let y = Number(mSlash[3]);
    if (y < 100) y += (y >= 40 ? 2500 - 543 : 2000);
    else if (y >= 2400) y -= 543;
    return `${String(y).padStart(4, '0')}-${String(Number(mSlash[2])).padStart(2, '0')}-${String(Number(mSlash[1])).padStart(2, '0')}`;
  }
  return null;
}

module.exports = {
  decodeTis620,
  normalizeDbfDate,
  readDbfWithCopyBeforeRead,
  postSignedSyncJson
};
