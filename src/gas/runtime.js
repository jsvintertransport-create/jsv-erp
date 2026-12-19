const fs = require('fs');
const vm = require('vm');
const crypto = require('crypto');
const { pool, query } = require('../db');
const notifier = require('../services/notifier');

// ============================================================================
// GAS-ON-NEON RUNTIME ENGINE
// Runs untouched Google Apps Script (Code.gs) inside Node.js backed by Neon PG
// ============================================================================

async function ensureGasTables() {
  await query(`
    CREATE TABLE IF NOT EXISTS gas_sheets (
      app_code    VARCHAR(20) NOT NULL,
      sheet_name  VARCHAR(150) NOT NULL,
      rows_json   JSONB NOT NULL DEFAULT '[]'::jsonb,
      version     BIGINT NOT NULL DEFAULT 1,
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (app_code, sheet_name)
    );
    CREATE TABLE IF NOT EXISTS gas_properties (
      app_code    VARCHAR(20) NOT NULL,
      prop_key    VARCHAR(200) NOT NULL,
      prop_val    TEXT,
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (app_code, prop_key)
    );
    CREATE TABLE IF NOT EXISTS gas_backups (
      backup_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      app_code      VARCHAR(20) NOT NULL,
      backup_name   VARCHAR(250) NOT NULL,
      snapshot_json JSONB NOT NULL,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

function colLettersToIndex(letters) {
  let idx = 0;
  for (const ch of letters.toUpperCase()) {
    idx = idx * 26 + (ch.charCodeAt(0) - 64);
  }
  return idx;
}

function indexToColLetters(col) {
  let c = col;
  let out = '';
  while (c > 0) {
    const rem = (c - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    c = Math.floor((c - 1) / 26);
  }
  return out || 'A';
}

function parseA1Notation(a1, maxRows, maxCols) {
  const clean = String(a1 || 'A1').replace(/^.*!/, '').replace(/\$/g, '').trim();
  const [startStr, endStr] = clean.split(':');
  const parseCell = (s, isEnd) => {
    const m = /^([A-Za-z]+)?(\d+)?$/.exec(s.trim());
    if (!m) return { r: 1, c: 1 };
    const c = m[1] ? colLettersToIndex(m[1]) : (isEnd ? Math.max(1, maxCols) : 1);
    const r = m[2] ? Number(m[2]) : (isEnd ? Math.max(1, maxRows) : 1);
    return { r, c };
  };
  const s = parseCell(startStr, false);
  const e = endStr ? parseCell(endStr, true) : s;
  return {
    row: Math.min(s.r, e.r),
    col: Math.min(s.c, e.c),
    numRows: Math.abs(e.r - s.r) + 1,
    numCols: Math.abs(e.c - s.c) + 1
  };
}

function formatDateTz(dateInput, timeZone, pattern) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  // Default Bangkok GMT+7 (also handles GMT+07:00, Asia/Bangkok, UTC)
  let offsetMin = 7 * 60;
  const tz = String(timeZone || 'Asia/Bangkok').trim();
  if (tz === 'UTC' || tz === 'GMT' || tz === 'GMT+0' || tz === 'GMT+00:00') offsetMin = 0;
  else {
    const m = /^GMT([+-])(\d{1,2})(?::?(\d{2}))?$/i.exec(tz);
    if (m) offsetMin = (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0));
  }
  const shifted = new Date(d.getTime() + offsetMin * 60000);
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  const Y = shifted.getUTCFullYear();
  const M = shifted.getUTCMonth() + 1;
  const D = shifted.getUTCDate();
  const H = shifted.getUTCHours();
  const m = shifted.getUTCMinutes();
  const s = shifted.getUTCSeconds();
  const ms = shifted.getUTCMilliseconds();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absOff = Math.abs(offsetMin);
  const offStr = `${sign}${pad(Math.floor(absOff / 60))}:${pad(absOff % 60)}`;

  // Replace literal quoted segments first
  const literals = [];
  let pat = String(pattern || 'yyyy-MM-dd').replace(/'([^']*)'/g, (_, lit) => {
    literals.push(lit === '' ? "'" : lit);
    return `\u0000${literals.length - 1}\u0000`;
  });

  pat = pat
    .replace(/yyyy/g, String(Y))
    .replace(/yy/g, String(Y).slice(-2))
    .replace(/MM/g, pad(M))
    .replace(/dd/g, pad(D))
    .replace(/HH/g, pad(H))
    .replace(/mm/g, pad(m))
    .replace(/ss/g, pad(s))
    .replace(/SSS/g, pad(ms, 3))
    .replace(/XXX/g, offStr)
    .replace(/Z/g, offStr.replace(':', ''));

  return pat.replace(/\u0000(\d+)\u0000/g, (_, idx) => literals[Number(idx)]);
}

function normalizeCellForStorage(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toISOString();
  if (typeof v === 'number' && !Number.isFinite(v)) return 0;
  return v;
}

class GasRange {
  constructor(sheet, row, col, numRows, numCols) {
    this._sheet = sheet;
    this._row = Math.max(1, Number(row) || 1);
    this._col = Math.max(1, Number(col) || 1);
    this._numRows = Math.max(1, Number(numRows) || 1);
    this._numCols = Math.max(1, Number(numCols) || 1);
  }
  getRow() { return this._row; }
  getColumn() { return this._col; }
  getNumRows() { return this._numRows; }
  getNumColumns() { return this._numCols; }
  getLastRow() { return this._row + this._numRows - 1; }
  getLastColumn() { return this._col + this._numCols - 1; }
  getA1Notation() {
    const start = `${indexToColLetters(this._col)}${this._row}`;
    if (this._numRows === 1 && this._numCols === 1) return start;
    return `${start}:${indexToColLetters(this.getLastColumn())}${this.getLastRow()}`;
  }
  getValues() {
    const data = this._sheet._rows;
    const out = [];
    for (let r = 0; r < this._numRows; r++) {
      const srcRow = data[this._row - 1 + r] || [];
      const rowCopy = [];
      for (let c = 0; c < this._numCols; c++) {
        const v = srcRow[this._col - 1 + c];
        rowCopy.push(v === undefined || v === null ? '' : v);
      }
      out.push(rowCopy);
    }
    return out;
  }
  getDisplayValues() {
    return this.getValues().map((row) => row.map((v) => (v === null || v === undefined ? '' : String(v))));
  }
  getValue() {
    const vals = this.getValues();
    return vals[0] ? vals[0][0] : '';
  }
  getDisplayValue() {
    const v = this.getValue();
    return v === null || v === undefined ? '' : String(v);
  }
  setValues(values) {
    if (!Array.isArray(values)) return this;
    const data = this._sheet._rows;
    const needRows = this._row - 1 + values.length;
    while (data.length < needRows) data.push([]);
    for (let r = 0; r < values.length; r++) {
      const targetRow = data[this._row - 1 + r];
      const srcRow = Array.isArray(values[r]) ? values[r] : [values[r]];
      const needCols = this._col - 1 + srcRow.length;
      while (targetRow.length < needCols) targetRow.push('');
      for (let c = 0; c < srcRow.length; c++) {
        targetRow[this._col - 1 + c] = normalizeCellForStorage(srcRow[c]);
      }
    }
    this._sheet._markDirty();
    return this;
  }
  setValue(value) {
    return this.setValues([[value]]);
  }
  clearContent() {
    const empty = Array.from({ length: this._numRows }, () => Array(this._numCols).fill(''));
    return this.setValues(empty);
  }
  clear() { return this.clearContent(); }
  clearDataValidations() { return this; }
  setDataValidation() { return this; }
  setNumberFormat() { return this; }
  setNumberFormats() { return this; }
  setFontWeight() { return this; }
  setFontSize() { return this; }
  setFontFamily() { return this; }
  setFontColor() { return this; }
  setBackground() { return this; }
  setBackgrounds() { return this; }
  setHorizontalAlignment() { return this; }
  setVerticalAlignment() { return this; }
  setWrap() { return this; }
  setBorder() { return this; }
  setNote() { return this; }
  merge() { return this; }
  breakApart() { return this; }
  sort() { return this; }
}

class GasSheet {
  constructor(workbook, name, rows) {
    this._wb = workbook;
    this._name = String(name);
    this._rows = Array.isArray(rows) ? rows : [];
  }
  _markDirty() {
    this._wb._dirtySheets.add(this._name);
  }
  getName() { return this._name; }
  getSheetName() { return this._name; }
  setName(newName) {
    const n = String(newName);
    if (n && n !== this._name) {
      this._wb._sheets.delete(this._name);
      this._wb._deletedSheets.add(this._name);
      this._name = n;
      this._wb._sheets.set(n, this);
      this._markDirty();
    }
    return this;
  }
  getLastRow() {
    for (let i = this._rows.length - 1; i >= 0; i--) {
      const r = this._rows[i];
      if (Array.isArray(r) && r.some((c) => c !== '' && c !== null && c !== undefined)) {
        return i + 1;
      }
    }
    return 0;
  }
  getLastColumn() {
    let maxC = 0;
    const lastR = this.getLastRow();
    for (let i = 0; i < lastR; i++) {
      const r = this._rows[i];
      if (!Array.isArray(r)) continue;
      for (let c = r.length - 1; c >= 0; c--) {
        if (r[c] !== '' && r[c] !== null && r[c] !== undefined) {
          if (c + 1 > maxC) maxC = c + 1;
          break;
        }
      }
    }
    return maxC;
  }
  getMaxRows() { return Math.max(this._rows.length, 1000); }
  getMaxColumns() { return Math.max(this.getLastColumn(), 26); }
  getDataRange() {
    const lr = Math.max(1, this.getLastRow());
    const lc = Math.max(1, this.getLastColumn());
    return new GasRange(this, 1, 1, lr, lc);
  }
  getRange(a, b, c, d) {
    if (typeof a === 'string') {
      const p = parseA1Notation(a, this.getLastRow(), this.getLastColumn());
      return new GasRange(this, p.row, p.col, p.numRows, p.numCols);
    }
    return new GasRange(this, a, b, c ?? 1, d ?? 1);
  }
  appendRow(rowValues) {
    const lr = this.getLastRow();
    const row = Array.isArray(rowValues) ? rowValues.map(normalizeCellForStorage) : [normalizeCellForStorage(rowValues)];
    this._rows[lr] = row;
    this._markDirty();
    return this;
  }
  deleteRow(rowPosition) {
    const idx = Number(rowPosition) - 1;
    if (idx >= 0 && idx < this._rows.length) {
      this._rows.splice(idx, 1);
      this._markDirty();
    }
    return this;
  }
  deleteRows(rowPosition, howMany) {
    const idx = Number(rowPosition) - 1;
    const cnt = Math.max(0, Number(howMany) || 0);
    if (idx >= 0 && cnt > 0) {
      this._rows.splice(idx, cnt);
      this._markDirty();
    }
    return this;
  }
  insertRowBefore(beforePosition) {
    const idx = Math.max(0, Number(beforePosition) - 1);
    this._rows.splice(idx, 0, []);
    this._markDirty();
    return this;
  }
  insertRowAfter(afterPosition) {
    const idx = Math.max(0, Number(afterPosition));
    this._rows.splice(idx, 0, []);
    this._markDirty();
    return this;
  }
  insertRowsAfter(afterPosition, howMany) {
    const idx = Math.max(0, Number(afterPosition));
    const empties = Array.from({ length: Math.max(0, Number(howMany) || 0) }, () => []);
    this._rows.splice(idx, 0, ...empties);
    this._markDirty();
    return this;
  }
  clear() {
    this._rows = [];
    this._markDirty();
    return this;
  }
  clearContents() { return this.clear(); }
  clearFormats() { return this; }
  setFrozenRows() { return this; }
  setFrozenColumns() { return this; }
  autoResizeColumn() { return this; }
  autoResizeColumns() { return this; }
  setColumnWidth() { return this; }
  setRowHeight() { return this; }
  hideSheet() { return this; }
  showSheet() { return this; }
  getSheetId() { return this._name.length; }
}

class GasWorkbook {
  constructor(appCode) {
    this.appCode = appCode;
    this._sheets = new Map();
    this._dirtySheets = new Set();
    this._deletedSheets = new Set();
    this._props = new Map();
    this._dirtyProps = new Set();
    this._deletedProps = new Set();
    this._hydrated = false;
  }

  async hydrate() {
    if (this._hydrated) return;
    const [shRes, prRes] = await Promise.all([
      query('SELECT sheet_name, rows_json FROM gas_sheets WHERE app_code = $1', [this.appCode]),
      query('SELECT prop_key, prop_val FROM gas_properties WHERE app_code = $1', [this.appCode])
    ]);
    this._sheets.clear();
    for (const r of shRes.rows) {
      this._sheets.set(r.sheet_name, new GasSheet(this, r.sheet_name, Array.isArray(r.rows_json) ? r.rows_json : []));
    }
    this._props.clear();
    for (const r of prRes.rows) {
      this._props.set(r.prop_key, r.prop_val);
    }
    this._hydrated = true;
  }

  async flushToNeon() {
    const dirtySheets = [...this._dirtySheets];
    const deletedSheets = [...this._deletedSheets];
    const dirtyProps = [...this._dirtyProps];
    const deletedProps = [...this._deletedProps];
    if (!dirtySheets.length && !deletedSheets.length && !dirtyProps.length && !deletedProps.length) {
      return;
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const name of deletedSheets) {
        if (!this._sheets.has(name)) {
          await client.query('DELETE FROM gas_sheets WHERE app_code = $1 AND sheet_name = $2', [this.appCode, name]);
        }
      }
      for (const name of dirtySheets) {
        const sh = this._sheets.get(name);
        if (!sh) continue;
        // Trim trailing empty rows before saving to keep JSONB compact
        const lr = sh.getLastRow();
        const trimmed = sh._rows.slice(0, lr);
        await client.query(
          `INSERT INTO gas_sheets (app_code, sheet_name, rows_json, version, updated_at)
           VALUES ($1, $2, $3::jsonb, 1, NOW())
           ON CONFLICT (app_code, sheet_name) DO UPDATE SET
             rows_json = EXCLUDED.rows_json,
             version = gas_sheets.version + 1,
             updated_at = NOW()`,
          [this.appCode, name, JSON.stringify(trimmed)]
        );
      }
      for (const k of deletedProps) {
        await client.query('DELETE FROM gas_properties WHERE app_code = $1 AND prop_key = $2', [this.appCode, k]);
      }
      for (const k of dirtyProps) {
        const v = this._props.get(k);
        await client.query(
          `INSERT INTO gas_properties (app_code, prop_key, prop_val, updated_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (app_code, prop_key) DO UPDATE SET
             prop_val = EXCLUDED.prop_val,
             updated_at = NOW()`,
          [this.appCode, k, v ?? '']
        );
      }
      await client.query('COMMIT');
      this._dirtySheets.clear();
      this._deletedSheets.clear();
      this._dirtyProps.clear();
      this._deletedProps.clear();
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  getSpreadsheetApi() {
    const wb = this;
    return {
      getId: () => `NEON_${wb.appCode.toUpperCase()}`,
      getName: () => `JSV_${wb.appCode.toUpperCase()}_NEON`,
      getSpreadsheetTimeZone: () => 'Asia/Bangkok',
      getSheetByName: (name) => wb._sheets.get(String(name)) || null,
      getSheets: () => [...wb._sheets.values()],
      insertSheet: (name) => {
        const n = String(name || `Sheet${wb._sheets.size + 1}`);
        if (wb._sheets.has(n)) return wb._sheets.get(n);
        const sh = new GasSheet(wb, n, []);
        wb._sheets.set(n, sh);
        wb._dirtySheets.add(n);
        return sh;
      },
      deleteSheet: (sheet) => {
        const n = typeof sheet === 'string' ? sheet : sheet?.getName?.();
        if (n && wb._sheets.has(n)) {
          wb._sheets.delete(n);
          wb._deletedSheets.add(n);
        }
      },
      flush: () => {}
    };
  }
}

class GasAppEngine {
  constructor(appCode, codeFilePath, opts = {}) {
    this.appCode = appCode;
    this.codeFilePath = codeFilePath;
    this.workbook = new GasWorkbook(appCode);
    this.cacheMap = new Map(); // key -> { val, exp }
    this._script = null;
    this._queue = Promise.resolve();
    this._pendingBackups = [];
    this._bridgeDispatcher = opts.bridgeDispatcher || null;
    this._onAfterRun = opts.onAfterRun || null;
  }

  _compile() {
    if (!this._script) {
      const code = fs.readFileSync(this.codeFilePath, 'utf8');
      this._script = new vm.Script(code, { filename: `${this.appCode}/Code.gs` });
    }
    return this._script;
  }

  putCache(key, value, ttlSec = 21600) {
    this.cacheMap.set(String(key), {
      val: String(value),
      exp: Date.now() + Math.max(1, Number(ttlSec || 600)) * 1000
    });
  }

  getCache(key) {
    const hit = this.cacheMap.get(String(key));
    if (!hit) return null;
    if (hit.exp < Date.now()) {
      this.cacheMap.delete(String(key));
      return null;
    }
    return hit.val;
  }

  _buildSandbox(activeUserEmail = '') {
    const engine = this;
    const wb = this.workbook;
    const ssApi = wb.getSpreadsheetApi();

    const makeCacheApi = () => ({
      get: (k) => engine.getCache(k),
      getAll: (keys) => {
        const out = {};
        for (const k of (keys || [])) {
          const v = engine.getCache(k);
          if (v !== null) out[k] = v;
        }
        return out;
      },
      put: (k, v, ttl) => engine.putCache(k, v, ttl),
      putAll: (obj, ttl) => {
        for (const [k, v] of Object.entries(obj || {})) engine.putCache(k, v, ttl);
      },
      remove: (k) => { engine.cacheMap.delete(String(k)); },
      removeAll: (keys) => { for (const k of (keys || [])) engine.cacheMap.delete(String(k)); }
    });

    const makePropsApi = () => ({
      getProperty: (k) => (wb._props.has(String(k)) ? wb._props.get(String(k)) : null),
      getProperties: () => Object.fromEntries(wb._props.entries()),
      setProperty: (k, v) => {
        wb._props.set(String(k), String(v ?? ''));
        wb._dirtyProps.add(String(k));
        wb._deletedProps.delete(String(k));
      },
      setProperties: (obj) => {
        for (const [k, v] of Object.entries(obj || {})) {
          wb._props.set(String(k), String(v ?? ''));
          wb._dirtyProps.add(String(k));
          wb._deletedProps.delete(String(k));
        }
      },
      deleteProperty: (k) => {
        wb._props.delete(String(k));
        wb._deletedProps.add(String(k));
        wb._dirtyProps.delete(String(k));
      },
      deleteAllProperties: () => {
        for (const k of wb._props.keys()) wb._deletedProps.add(k);
        wb._props.clear();
        wb._dirtyProps.clear();
      }
    });

    const makeBlob = (data, contentType = 'application/octet-stream', name = 'file') => {
      const buf = Buffer.isBuffer(data)
        ? data
        : (Array.isArray(data) ? Buffer.from(data) : Buffer.from(String(data ?? ''), 'utf8'));
      let blobName = name;
      let blobMime = contentType;
      return {
        getBytes: () => Array.from(buf, (b) => (b > 127 ? b - 256 : b)),
        getDataAsString: (cs) => buf.toString(cs && /ascii/i.test(cs) ? 'ascii' : 'utf8'),
        getContentType: () => blobMime,
        setContentType: (m) => { blobMime = m; return this; },
        getName: () => blobName,
        setName: (n) => { blobName = n; return this; },
        copyBlob: () => makeBlob(Buffer.from(buf), blobMime, blobName)
      };
    };

    const makeFakeFile = (name) => ({
      getId: () => `NEON_FILE_${crypto.randomUUID().slice(0, 8)}`,
      getName: () => name,
      getUrl: () => '#neon-backup-saved',
      setSharing: () => {},
      makeCopy: (copyName) => {
        engine._pendingBackups.push({ name: String(copyName || name) });
        return makeFakeFile(String(copyName || name));
      }
    });

    const makeFakeFolder = (name) => ({
      getId: () => `NEON_FOLDER_${engine.appCode}`,
      getName: () => name || `JSV_${engine.appCode}_BACKUPS`,
      isTrashed: () => false,
      setSharing: () => {},
      createFile: (blobOrName) => {
        const fn = typeof blobOrName === 'string' ? blobOrName : (blobOrName?.getName?.() || 'backup.json');
        engine._pendingBackups.push({ name: fn });
        return makeFakeFile(fn);
      },
      getFiles: () => ({ hasNext: () => false, next: () => null }),
      getFoldersByName: () => ({ hasNext: () => false, next: () => null })
    });

    const sandbox = {
      console,
      Logger: { log: (...args) => console.log(`[GAS:${engine.appCode}]`, ...args) },
      SpreadsheetApp: {
        openById: () => ssApi,
        openByUrl: () => ssApi,
        getActiveSpreadsheet: () => ssApi,
        getActive: () => ssApi,
        flush: () => {},
        newDataValidation: () => ({
          requireValueInList: () => ({ setAllowInvalid: () => ({ build: () => ({}) }), build: () => ({}) }),
          build: () => ({})
        })
      },
      CacheService: {
        getScriptCache: makeCacheApi,
        getUserCache: makeCacheApi,
        getDocumentCache: makeCacheApi
      },
      PropertiesService: {
        getScriptProperties: makePropsApi,
        getUserProperties: makePropsApi,
        getDocumentProperties: makePropsApi
      },
      LockService: {
        getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, hasLock: () => true, releaseLock: () => {} }),
        getDocumentLock: () => ({ tryLock: () => true, waitLock: () => {}, hasLock: () => true, releaseLock: () => {} }),
        getUserLock: () => ({ tryLock: () => true, waitLock: () => {}, hasLock: () => true, releaseLock: () => {} })
      },
      Session: {
        getScriptTimeZone: () => 'Asia/Bangkok',
        getActiveUser: () => ({ getEmail: () => activeUserEmail }),
        getEffectiveUser: () => ({ getEmail: () => activeUserEmail })
      },
      Utilities: {
        DigestAlgorithm: { SHA_256: 'sha256', MD5: 'md5', SHA_1: 'sha1', SHA_512: 'sha512' },
        Charset: { UTF_8: 'utf8', US_ASCII: 'ascii' },
        computeDigest: (alg, input) => {
          const algo = String(alg || 'sha256').toLowerCase().replace('_', '');
          const buf = Buffer.isBuffer(input)
            ? input
            : (Array.isArray(input) ? Buffer.from(input) : Buffer.from(String(input ?? ''), 'utf8'));
          const digest = crypto.createHash(algo).update(buf).digest();
          return Array.from(digest, (b) => (b > 127 ? b - 256 : b));
        },
        computeHmacSha256Signature: (value, key) => {
          const valBuf = Buffer.isBuffer(value) ? value : Buffer.from(String(value ?? ''), 'utf8');
          const keyBuf = Buffer.isBuffer(key) ? key : Buffer.from(String(key ?? ''), 'utf8');
          const sig = crypto.createHmac('sha256', keyBuf).update(valBuf).digest();
          return Array.from(sig, (b) => (b > 127 ? b - 256 : b));
        },
        getUuid: () => crypto.randomUUID(),
        formatDate: (d, tz, fmt) => formatDateTz(d, tz, fmt),
        newBlob: makeBlob,
        base64Encode: (data) => {
          const buf = Buffer.isBuffer(data) ? data : (Array.isArray(data) ? Buffer.from(data) : Buffer.from(String(data ?? ''), 'utf8'));
          return buf.toString('base64');
        },
        base64Decode: (str) => Array.from(Buffer.from(String(str || ''), 'base64'), (b) => (b > 127 ? b - 256 : b)),
        sleep: () => {}
      },
      DriveApp: {
        Access: { PRIVATE: 'PRIVATE', ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' },
        Permission: { NONE: 'NONE', VIEW: 'VIEW' },
        getFileById: () => makeFakeFile(`JSV_${engine.appCode}`),
        getFolderById: () => makeFakeFolder(`JSV_${engine.appCode}`),
        createFolder: (name) => makeFakeFolder(name),
        getFoldersByName: () => ({ hasNext: () => false, next: () => null })
      },
      UrlFetchApp: {
        fetch: (url, opts) => {
          if (typeof engine._bridgeDispatcher === 'function') {
            try {
              const dispatched = engine._bridgeDispatcher(engine.appCode, String(url || ''), opts || {});
              if (dispatched) {
                return {
                  getResponseCode: () => dispatched.status || 200,
                  getContentText: () => String(dispatched.text ?? '{}')
                };
              }
            } catch (bErr) {
              console.error(`[GAS Bridge:${engine.appCode}]`, bErr.message);
              const errBody = JSON.stringify({ success: false, ok: false, error: bErr.message });
              return { getResponseCode: () => 500, getContentText: () => errBody };
            }
          }
          console.log(`[GAS:${engine.appCode}] UrlFetchApp.fetch fallback:`, url);
          const body = JSON.stringify({ success: true, ok: true, message: 'Cloud Run internal bridge mode', url });
          return {
            getResponseCode: () => 200,
            getContentText: () => body
          };
        }
      },
      ContentService: {
        MimeType: { JSON: 'application/json', TEXT: 'text/plain' },
        createTextOutput: (txt) => ({
          _text: String(txt ?? ''),
          setMimeType() { return this; },
          getContent() { return this._text; }
        })
      },
      HtmlService: {
        XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
        createHtmlOutputFromFile: () => ({
          setTitle() { return this; },
          setXFrameOptionsMode() { return this; },
          addMetaTag() { return this; }
        })
      },
      ScriptApp: {
        getProjectTriggers: () => [],
        deleteTrigger: () => {},
        newTrigger: () => ({
          timeBased: () => ({
            everyHours: () => ({ create: () => {} }),
            everyDays: () => ({ atHour: () => ({ create: () => {} }), create: () => {} }),
            atHour: () => ({ everyDays: () => ({ create: () => {} }), create: () => {} })
          })
        })
      },
      JSV_NOTIFY: {
        sendJobOpened: (info) => { try { notifier.sendJobOpened(info); } catch (_) {} },
        sendInboundPlanCreated: (info) => { try { notifier.sendInboundPlanCreated(info); } catch (_) {} },
        sendApprovalAlert: (info) => { try { notifier.sendApprovalAlert(info); } catch (_) {} },
        sendApprovalDecision: (info) => { try { notifier.sendApprovalDecision(info); } catch (_) {} },
        sendArCashflowDigest: (report) => { try { notifier.sendArCashflowDigest(report); } catch (_) {} },
        sendArPaymentClaimAlert: (info) => { try { notifier.sendArPaymentClaimAlert(info); } catch (_) {} },
        sendStockCountSubmitted: (info) => { try { notifier.sendStockCountSubmitted(info); } catch (_) {} },
        sendImsAnomalyAndReorderDigest: (report) => { try { notifier.sendImsAnomalyAndReorderDigest(report); } catch (_) {} },
        sendPurchaseRequisitionAlert: (info) => { try { notifier.sendPurchaseRequisitionAlert(info); } catch (_) {} },
        sendIncomingReceiptAlert: (info) => { try { notifier.sendIncomingReceiptAlert(info); } catch (_) {} },
        sendShiftClosingAlert: (info) => { try { notifier.sendShiftClosingAlert(info); } catch (_) {} },
        sendJobPackagingCheckAlert: (info) => { try { notifier.sendJobPackagingCheckAlert(info); } catch (_) {} },
        sendResinRequestAlert: (info) => { try { notifier.sendResinRequestAlert(info); } catch (_) {} },
        sendSupplyShortageAlert: (info) => { try { notifier.sendSupplyShortageAlert(info); } catch (_) {} }
      }
    };
    return vm.createContext(sandbox);
  }

  // Synchronous in-process doPost execution for 3-App Bridge (PROD <-> IMS <-> COST)
  runSyncBridgePost(rawPayload) {
    if (!this.workbook._hydrated) {
      return { status: 503, text: JSON.stringify({ success: false, error: `Peer ${this.appCode} not hydrated yet` }) };
    }
    const ctx = this._buildSandbox('bridge@jsv.local');
    const script = this._compile();
    script.runInContext(ctx);
    if (typeof ctx.doPost !== 'function') {
      return { status: 404, text: JSON.stringify({ success: false, error: `doPost not found in ${this.appCode}` }) };
    }
    const e = {
      postData: { contents: typeof rawPayload === 'string' ? rawPayload : JSON.stringify(rawPayload || {}), type: 'application/json' },
      parameter: {}
    };
    const out = ctx.doPost(e);
    const text = out && typeof out.getContent === 'function' ? out.getContent() : JSON.stringify(out ?? {});
    return { status: 200, text };
  }

  // Serialized per-app RPC execution with automatic Neon hydration & dirty flush
  runFunction(fnName, args = [], activeUserEmail = '') {
    const task = this._queue.then(async () => {
      await this.workbook.hydrate();
      const ctx = this._buildSandbox(activeUserEmail);
      const script = this._compile();
      script.runInContext(ctx);
      const fn = ctx[fnName];
      if (typeof fn !== 'function') {
        throw new Error(`Function "${fnName}" not found in ${this.appCode}/Code.gs`);
      }
      const result = fn.apply(ctx, args);
      await this.workbook.flushToNeon();
      if (typeof this._onAfterRun === 'function') {
        await this._onAfterRun(this.appCode);
      }
      if (this._pendingBackups.length) {
        const bks = this._pendingBackups.splice(0);
        const snap = {};
        for (const [k, sh] of this.workbook._sheets.entries()) snap[k] = sh._rows;
        for (const b of bks) {
          await query(
            'INSERT INTO gas_backups (app_code, backup_name, snapshot_json) VALUES ($1, $2, $3::jsonb)',
            [this.appCode, b.name, JSON.stringify(snap)]
          ).catch(() => {});
        }
      }
      return result;
    });
    this._queue = task.catch(() => {});
    return task;
  }
}

module.exports = {
  ensureGasTables,
  GasAppEngine
};
