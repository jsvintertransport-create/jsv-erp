const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const express = require('express');
const { requireAuth, requireModule, canAccessApp, resolveUserPermissions, hashPassword, ROLE_DEFINITIONS } = require('../auth');
const { query } = require('../db');
const { ensureGasTables, GasAppEngine } = require('../gas/runtime');

const router = express.Router();

function sendGzipHtml(req, res, html) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  const ae = String(req.headers['accept-encoding'] || '');
  if (ae.includes('gzip')) {
    const gz = zlib.gzipSync(Buffer.from(html, 'utf8'), { level: 6 });
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    return res.send(gz);
  }
  return res.send(html);
}

function sendGzipJson(req, res, obj) {
  const raw = JSON.stringify(obj);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const ae = String(req.headers['accept-encoding'] || '');
  if (raw.length > 2048 && ae.includes('gzip')) {
    const gz = zlib.gzipSync(Buffer.from(raw, 'utf8'), { level: 6 });
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    return res.send(gz);
  }
  return res.send(raw);
}

const APPS_DIR = path.join(__dirname, '..', '..', 'apps');
const engines = {};
const touchedByBridge = new Set();

function resolveBridgeTarget(sourceApp, url, payloadStr) {
  const u = String(url || '').toLowerCase();
  if (u.startsWith('internal://ims') || u.includes('/apps/ims')) return 'ims';
  if (u.startsWith('internal://prod') || u.includes('/apps/prod')) return 'prod';
  if (u.startsWith('internal://cost') || u.includes('/apps/cost')) return 'cost';

  let p = {};
  try { p = typeof payloadStr === 'string' ? JSON.parse(payloadStr) : (payloadStr || {}); } catch {}
  const act = String(p.action || p.event || p.eventType || p.sourceModule || '').toUpperCase();

  // Route based on known JSV Bridge contracts across PROD <-> IMS <-> COST
  if (act.includes('PACKAGINGFORSO') || act.includes('JOBPACKAGING') || act.includes('RESINREQUEST') || act.includes('FGTRANSFER') || act.includes('PROD_TRANSFER') || act.includes('PRODUCTIONTRANSFER')) {
    return 'ims';
  }
  if (act.includes('IMS_RESIN_REQUEST_STATUS') || act.includes('IMS_RECEIPT_CALLBACK') || act.includes('IMS_MATERIAL_ISSUE_TO_PROD') || act.includes('IMS_GET_CUSTOMERS_LIST')) {
    return 'prod';
  }
  if (act.includes('COSTING') || act.includes('CHECKIMSEVENT') || act.includes('RECEIVEIMS') || act.includes('IMSFGDISPATCH') || act.includes('PROD_BATCH') || act.includes('MATERIAL_ISSUE') || act.includes('INGEST') || act.includes('SALESKPIBRIDGE') || act.includes('SALES_KPI')) {
    return 'cost';
  }
  if (sourceApp === 'prod' && u.includes('script.google.com')) {
    return (p.action && /cost/i.test(p.action)) ? 'cost' : 'ims';
  }
  if (sourceApp === 'ims' && u.includes('script.google.com')) {
    return p.event ? 'prod' : 'cost';
  }
  return null;
}

function bridgeDispatcher(sourceApp, url, opts) {
  const targetApp = resolveBridgeTarget(sourceApp, url, opts?.payload);
  if (!targetApp || targetApp === sourceApp) return null;
  const targetEngine = getEngine(targetApp);
  if (!targetEngine) return null;
  const res = targetEngine.runSyncBridgePost(opts?.payload || '{}');
  touchedByBridge.add(targetApp);
  console.log(`[3-APP BRIDGE] ${sourceApp} -> ${targetApp} (${res.status})`);
  return res;
}

async function flushTouchedPeers() {
  if (!touchedByBridge.size) return;
  const list = [...touchedByBridge];
  touchedByBridge.clear();
  for (const code of list) {
    const eng = engines[code];
    if (eng) await eng.workbook.flushToNeon().catch((e) => console.error(`[Bridge Flush:${code}]`, e.message));
  }
}

async function hydrateAllEngines() {
  await Promise.all(
    ['prod', 'ims', 'cost'].map(async (c) => {
      const eng = getEngine(c);
      if (eng) await eng.workbook.hydrate();
    })
  );
}

function getEngine(appCode) {
  const code = String(appCode || '').toLowerCase();
  if (engines[code]) return engines[code];
  const gsPath = path.join(APPS_DIR, code, 'Code.gs');
  if (!fs.existsSync(gsPath)) return null;
  engines[code] = new GasAppEngine(code, gsPath, {
    bridgeDispatcher,
    onAfterRun: flushTouchedPeers
  });
  return engines[code];
}

// Build per-app CSS overrides to guarantee zero login flash, zero ugly white boot splash, and crisp sidebar layout
function buildAppInjectStyle(appCode) {
  if (appCode === 'prod') {
    return `<style id="jsv-sso-override">
  #loginOverlayModal, #sessionRestoreOverlay {
    display: none !important;
    visibility: hidden !important;
    opacity: 0 !important;
    pointer-events: none !important;
  }
  #sideNav, .sidebar .nav {
    flex-wrap: nowrap !important;
  }
  .sidebar .nav-scroll {
    overflow-y: auto !important;
    overflow-x: hidden !important;
  }
  .swal2-container {
    z-index: 2050 !important;
  }
</style>`;
  }
  if (appCode === 'ims') {
    return `<style id="jsv-sso-override">
  #jsvLoginScreen, #jsvBootStatus {
    display: none !important;
    visibility: hidden !important;
    opacity: 0 !important;
    pointer-events: none !important;
  }
</style>`;
  }
  if (appCode === 'cost') {
    return `<style id="jsv-sso-override">
  #appLoginOverlay {
    display: none !important;
    visibility: hidden !important;
    opacity: 0 !important;
    pointer-events: none !important;
  }
</style>`;
  }
  return '';
}

// Build browser shim for google.script.run -> POST /api/gas/:app/rpc + SSO ready/logout hooks
function buildGasShimScript(appCode, ssoInitCode = '') {
  const styleTag = buildAppInjectStyle(appCode);
  return `${styleTag}
<script>
(function(){
  try { ${ssoInitCode} } catch (e) { console.warn('SSO init:', e); }

  function notifyParent(type, extra) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(Object.assign({ type: type, app: '${appCode}' }, extra || {}), '*');
      }
    } catch (e) {}
  }

  // Intercept Costing inner logout (sessionStorage.removeItem('jsv_auth_session'))
  if ('${appCode}' === 'cost') {
    try {
      var origRemove = sessionStorage.removeItem.bind(sessionStorage);
      sessionStorage.removeItem = function(k) {
        origRemove(k);
        if (k === 'jsv_auth_session') notifyParent('JSV_SSO_LOGOUT');
      };
    } catch (e) {}
  }

  // Detect when embedded app UI is visually ready and dismiss parent loader smoothly
  var readySent = false;
  function sendReadyOnce() {
    if (readySent) return;
    readySent = true;
    notifyParent('JSV_APP_READY');
  }
  window.addEventListener('DOMContentLoaded', function() {
    var checks = 0;
    var iv = setInterval(function() {
      checks++;
      if ('${appCode}' === 'prod') {
        var sh = document.getElementById('appShell');
        if (sh && !sh.classList.contains('d-none')) { clearInterval(iv); sendReadyOnce(); return; }
      } else if ('${appCode}' === 'ims') {
        var ready = window.jsvBoot && window.jsvBoot.ready;
        var hasNav = document.querySelector('nav, aside, .ims-shell, main');
        if (ready && hasNav) { clearInterval(iv); sendReadyOnce(); return; }
      } else if ('${appCode}' === 'cost') {
        clearInterval(iv);
        setTimeout(sendReadyOnce, 180);
        return;
      }
      if (checks >= 60) { clearInterval(iv); sendReadyOnce(); }
    }, 120);
  });

  function makeRunner(state) {
    return new Proxy({}, {
      get: function(_t, prop) {
        if (prop === 'withSuccessHandler') {
          return function(fn) { return makeRunner(Object.assign({}, state, { onSuccess: fn })); };
        }
        if (prop === 'withFailureHandler') {
          return function(fn) { return makeRunner(Object.assign({}, state, { onFailure: fn })); };
        }
        if (prop === 'withUserObject') {
          return function(obj) { return makeRunner(Object.assign({}, state, { userObj: obj })); };
        }
        return function() {
          var args = Array.prototype.slice.call(arguments);
          var firstArg = String(args[0] || '').toLowerCase();
          if (firstArg === 'logout') {
            notifyParent('JSV_SSO_LOGOUT');
            if (typeof state.onSuccess === 'function') state.onSuccess({ success: true });
            return;
          }
          fetch('/api/gas/${appCode}/rpc', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fn: String(prop), args: args })
          })
          .then(function(r) { return r.json().then(function(d){ return { status: r.status, data: d }; }); })
          .then(function(res) {
            if (res.status === 401) {
              notifyParent('JSV_SSO_EXPIRED');
              throw new Error((res.data && res.data.error) || 'Session expired');
            }
            if (!res.data || res.data.ok !== true) {
              throw new Error((res.data && res.data.error) || 'Server error');
            }
            if (typeof state.onSuccess === 'function') {
              state.onSuccess(res.data.result, state.userObj);
            }
          })
          .catch(function(err) {
            if (typeof state.onFailure === 'function') {
              state.onFailure(err, state.userObj);
            } else {
              console.error('[GAS Shim Error]', prop, err);
            }
          });
        };
      }
    });
  }
  window.google = window.google || {};
  window.google.script = window.google.script || {};
  window.google.script.run = makeRunner({});
})();
</script>`;
}

// Mint an authenticated Production GAS session in CacheService so index.html skips inner login
async function mintProdSsoToken(unifiedUser, existingToken = '') {
  const engine = getEngine('prod');
  if (!engine) return '';
  await engine.workbook.hydrate();

  // Try matching existing Production Users sheet record so UserID / Department / RoleCode match 100%
  let prodUser = null;
  const usersSheet = engine.workbook._sheets.get('Users');
  if (usersSheet && usersSheet.getLastRow() >= 2) {
    const vals = usersSheet.getDataRange().getValues();
    const hdr = vals[0].map((h) => String(h || '').trim());
    const idxU = hdr.indexOf('Username');
    const idxId = hdr.indexOf('UserID');
    const idxFn = hdr.indexOf('FullName');
    const idxEm = hdr.indexOf('Email');
    const idxDp = hdr.indexOf('Department');
    const idxSc = hdr.indexOf('SalesCode');
    const idxRl = hdr.indexOf('RoleCode');
    const idxSt = hdr.indexOf('Status');
    const target = String(unifiedUser.username || '').trim().toLowerCase();
    for (let i = 1; i < vals.length; i++) {
      const row = vals[i];
      if (String(row[idxU] || '').trim().toLowerCase() === target) {
        const unameVal = String(row[idxU] || unifiedUser.username);
        const roleVal = String(row[idxRl] || unifiedUser.role_code || 'ADMIN').toUpperCase();
        prodUser = {
          UserID: String(row[idxId] || `USR-${target.toUpperCase()}`),
          Username: unameVal,
          FullName: String(row[idxFn] || unifiedUser.full_name || unifiedUser.username),
          Email: String(row[idxEm] || unifiedUser.email || ''),
          Department: String(row[idxDp] || unifiedUser.sales_zone || 'Management'),
          SalesCode: (idxSc >= 0 && String(row[idxSc] || '').trim()) ? String(row[idxSc]).trim() : (roleVal === 'SALES' || roleVal === 'SALES_MGR' ? unameVal : ''),
          RoleCode: roleVal,
          Status: String(row[idxSt] || 'ACTIVE').toUpperCase(),
          MustChangePassword: false
        };
        break;
      }
    }
  }

  if (!prodUser) {
    const roleVal = String(unifiedUser.role_code || 'SALES').toUpperCase();
    prodUser = {
      UserID: `USR-${String(unifiedUser.user_id || unifiedUser.username).slice(0, 12)}`,
      Username: unifiedUser.username,
      FullName: unifiedUser.full_name || unifiedUser.username,
      Email: unifiedUser.email || '',
      Department: unifiedUser.sales_zone || 'JSV Cloud',
      SalesCode: (roleVal === 'SALES' || roleVal === 'SALES_MGR') ? unifiedUser.username : '',
      RoleCode: roleVal,
      Status: 'ACTIVE',
      MustChangePassword: false
    };
  }

  const token = String(existingToken || '').trim() || `SSO-${crypto.randomUUID()}-${crypto.randomBytes(8).toString('hex')}`;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAtMs = Date.now() + 12 * 3600 * 1000;

  engine.putCache(
    'PROD_SES_' + tokenHash,
    JSON.stringify({ user: prodUser, expiresAtMs }),
    12 * 3600
  );
  return token;
}

// Mint an authenticated IMS GAS session in CacheService so IMS index.html skips inner login
async function mintImsSsoSession(unifiedUser) {
  const engine = getEngine('ims');
  if (!engine) return { token: '', user: null };
  await engine.workbook.hydrate();

  const roleMap = {
    ADMIN: 'Admin',
    EXECUTIVE: 'Manager',
    WAREHOUSE: 'Warehouse',
    PURCHASING: 'Purchasing',
    SALES_MGR: 'Manager',
    PROD_MGR: 'Manager',
    PLANNER: 'Manager',
    ACCOUNTING: 'Manager',
    SALES: 'Viewer',
    PROD_SUP: 'Warehouse',
    OPERATOR: 'Viewer'
  };

  let imsUser = null;
  const usersSheet = engine.workbook._sheets.get('Users');
  if (usersSheet && usersSheet.getLastRow() >= 2) {
    const vals = usersSheet.getDataRange().getValues();
    const hdr = vals[0].map((h) => String(h || '').trim());
    const idxEmp = hdr.indexOf('EmpId');
    const idxName = hdr.indexOf('Name');
    const idxRole = hdr.indexOf('Role');
    const target = String(unifiedUser.username || '').trim().toLowerCase();
    const expectedRole = roleMap[String(unifiedUser.role_code || '').toUpperCase()];
    for (let i = 1; i < vals.length; i++) {
      const row = vals[i];
      if (String(row[idxEmp] || '').trim().toLowerCase() === target) {
        imsUser = {
          EmpId: String(row[idxEmp] || unifiedUser.username).toUpperCase(),
          Name: String(row[idxName] || unifiedUser.full_name || unifiedUser.username),
          Role: expectedRole || String(row[idxRole] || 'Warehouse'),
          Status: 'Active',
          MustChangePassword: 'No'
        };
        break;
      }
    }
  }

  if (!imsUser) {
    const uRole = String(unifiedUser.role_code || 'WAREHOUSE').toUpperCase();
    imsUser = {
      EmpId: String(unifiedUser.username || 'USER').toUpperCase(),
      Name: unifiedUser.full_name || unifiedUser.username,
      Role: roleMap[uRole] || 'Warehouse',
      Status: 'Active',
      MustChangePassword: 'No'
    };
    // Ensure this Unified SSO user exists in IMS Users sheet so validateSession_ / requireSession_ accepts them
    if (usersSheet && usersSheet.getLastRow() >= 1) {
      const hdr = usersSheet.getRange(1, 1, 1, usersSheet.getLastColumn()).getValues()[0].map((h) => String(h || '').trim());
      const nowIso = new Date().toISOString();
      const rowData = hdr.map((col) => {
        if (col === 'EmpId') return imsUser.EmpId;
        if (col === 'Name') return imsUser.Name;
        if (col === 'Role') return imsUser.Role;
        if (col === 'Status') return 'Active';
        if (col === 'MustChangePassword') return 'No';
        if (col === 'PasswordHash') return 'SSO_MANAGED';
        if (col === 'CreatedAt' || col === 'LastLogin' || col === 'LastActivity') return nowIso;
        return '';
      });
      usersSheet.appendRow(rowData);
      await engine.workbook.flushToNeon();
    }
  }

  const now = new Date();
  const expires = new Date(now.getTime() + 12 * 3600 * 1000);
  const sessionId = `SSO-IMS-${crypto.randomUUID()}`;
  const rec = {
    SessionId: sessionId,
    EmpId: imsUser.EmpId,
    Name: imsUser.Name,
    Role: imsUser.Role,
    Status: 'Active',
    MustChangePassword: 'No',
    IssuedAt: now.toISOString(),
    ExpiresAt: expires.toISOString(),
    LastActivity: now.toISOString(),
    CreatedAt: now.toISOString(),
    RevokedAt: ''
  };
  engine.putCache('JSV_SES_' + sessionId, JSON.stringify(rec), 12 * 3600);
  return { token: sessionId, user: imsUser };
}

// Build authenticated Costing session object for sessionStorage('jsv_auth_session')
async function mintCostSsoUser(unifiedUser) {
  const engine = getEngine('cost');
  if (engine) await engine.workbook.hydrate();

  const roleMap = {
    ADMIN: 'Admin',
    EXECUTIVE: 'Admin',
    ACCOUNTING: 'Costing',
    PROD_MGR: 'Production',
    PROD_SUP: 'Production',
    PLANNER: 'Production',
    WAREHOUSE: 'Costing',
    SALES_MGR: 'Costing',
    SALES: 'Costing',
    OPERATOR: 'Production'
  };

  let costUser = null;
  const usersSheet = engine && engine.workbook._sheets.get('users');
  if (usersSheet && usersSheet.getLastRow() >= 2) {
    const vals = usersSheet.getDataRange().getValues();
    const hdr = vals[0].map((h) => String(h || '').trim().toLowerCase());
    const idxId = hdr.indexOf('user_id');
    const idxU = hdr.indexOf('username');
    const idxFn = hdr.indexOf('full_name');
    const idxRl = hdr.indexOf('role');
    const idxEm = hdr.indexOf('email');
    const target = String(unifiedUser.username || '').trim().toLowerCase();
    for (let i = 1; i < vals.length; i++) {
      const row = vals[i];
      if (String(row[idxU] || '').trim().toLowerCase() === target) {
        costUser = {
          user_id: String(row[idxId] || `USR-${target.toUpperCase()}`),
          username: String(row[idxU] || unifiedUser.username),
          full_name: String(row[idxFn] || unifiedUser.full_name || unifiedUser.username),
          role: String(row[idxRl] || 'Costing'),
          email: String(row[idxEm] || unifiedUser.email || ''),
          status: 'Active'
        };
        break;
      }
    }
  }

  if (!costUser) {
    const uRole = String(unifiedUser.role_code || 'ACCOUNTING').toUpperCase();
    costUser = {
      user_id: `USR-${String(unifiedUser.username || 'USER').toUpperCase()}`,
      username: unifiedUser.username,
      full_name: unifiedUser.full_name || unifiedUser.username,
      role: roleMap[uRole] || 'Costing',
      email: unifiedUser.email || '',
      status: 'Active'
    };
  }
  return costUser;
}

// Serve exact untouched original Production index.html with Auto-SSO & google.script.run Shim
router.get('/apps/prod', requireAuth, requireModule('sales_mes'), async (req, res) => {
  try {
    const htmlPath = path.join(APPS_DIR, 'prod', 'index.html');
    if (!fs.existsSync(htmlPath)) {
      return res.status(404).send('Production app files not installed.');
    }
    const ssoToken = await mintProdSsoToken(req.user);
    const ssoInit = `sessionStorage.setItem('JSV_PROD_TOKEN', ${JSON.stringify(ssoToken)});`;
    const shim = buildGasShimScript('prod', ssoInit);
    let html = fs.readFileSync(htmlPath, 'utf8');
    // Inject shim immediately after <head> so window.google.script.run & JSV_PROD_TOKEN exist before any app script runs
    if (html.includes('<head>')) {
      html = html.replace('<head>', `<head>\n${shim}`);
    } else {
      html = shim + html;
    }
    return sendGzipHtml(req, res, html);
  } catch (err) {
    res.status(500).send(`Failed to load Production app: ${err.message}`);
  }
});

router.get('/apps/prod/scanner', requireAuth, requireModule('sales_mes'), async (req, res) => {
  try {
    const htmlPath = path.join(APPS_DIR, 'prod', 'scanner.html');
    if (!fs.existsSync(htmlPath)) return res.status(404).send('Scanner not found');
    const ssoToken = await mintProdSsoToken(req.user);
    const shim = buildGasShimScript('prod', `sessionStorage.setItem('JSV_PROD_TOKEN', ${JSON.stringify(ssoToken)});`);
    let html = fs.readFileSync(htmlPath, 'utf8');
    html = html.includes('<head>') ? html.replace('<head>', `<head>\n${shim}`) : shim + html;
    return sendGzipHtml(req, res, html);
  } catch (err) {
    res.status(500).send(err.message);
  }
});

// Serve exact untouched original IMS index.html with Auto-SSO & google.script.run Shim
router.get('/apps/ims', requireAuth, requireModule('wms'), async (req, res) => {
  try {
    const htmlPath = path.join(APPS_DIR, 'ims', 'index.html');
    if (!fs.existsSync(htmlPath)) {
      return res.status(404).send('IMS app files not installed.');
    }
    const { token, user } = await mintImsSsoSession(req.user);
    const ssoInit = [
      `localStorage.setItem('jsv_auth_token', ${JSON.stringify(token)});`,
      `sessionStorage.setItem('jsv_auth_token', ${JSON.stringify(token)});`,
      `localStorage.setItem('jsv_current_user', ${JSON.stringify(JSON.stringify(user))});`,
      `sessionStorage.setItem('jsv_current_user', ${JSON.stringify(JSON.stringify(user))});`
    ].join(' ');
    const shim = buildGasShimScript('ims', ssoInit);
    let html = fs.readFileSync(htmlPath, 'utf8');
    if (html.includes('<head>')) {
      html = html.replace('<head>', `<head>\n${shim}`);
    } else {
      html = shim + html;
    }
    return sendGzipHtml(req, res, html);
  } catch (err) {
    res.status(500).send(`Failed to load IMS app: ${err.message}`);
  }
});

// Serve exact untouched original Costing index.html with Auto-SSO & google.script.run Shim
router.get('/apps/cost', requireAuth, requireModule('costing_finance'), async (req, res) => {
  try {
    const htmlPath = path.join(APPS_DIR, 'cost', 'index.html');
    if (!fs.existsSync(htmlPath)) {
      return res.status(404).send('Costing app files not installed.');
    }
    const costUser = await mintCostSsoUser(req.user);
    const ssoInit = `sessionStorage.setItem('jsv_auth_session', ${JSON.stringify(JSON.stringify(costUser))});`;
    const shim = buildGasShimScript('cost', ssoInit);
    let html = fs.readFileSync(htmlPath, 'utf8');
    if (html.includes('<head>')) {
      html = html.replace('<head>', `<head>\n${shim}`);
    } else {
      html = shim + html;
    }
    return sendGzipHtml(req, res, html);
  } catch (err) {
    res.status(500).send(`Failed to load Costing app: ${err.message}`);
  }
});

// Unified GAS RPC endpoint for all embedded legacy apps
router.post('/api/gas/:app/rpc', requireAuth, async (req, res) => {
  try {
    const appCode = String(req.params.app || '').trim().toLowerCase();
    if (!canAccessApp(req.user, appCode)) {
      return res.status(403).json({ ok: false, error: 'คุณไม่มีสิทธิ์เข้าใช้งานระบบนี้ (Forbidden)' });
    }
    const engine = getEngine(appCode);
    if (!engine) {
      return res.status(404).json({ ok: false, error: `App "${req.params.app}" not found` });
    }
    await hydrateAllEngines();
    const fn = String(req.body?.fn || '').trim();
    const args = Array.isArray(req.body?.args) ? req.body.args : [];
    if (!fn) {
      return res.status(400).json({ ok: false, error: 'Missing RPC function name' });
    }
    // Snapshot username before deleteUserAccount removes the row from Users sheet
    let preDeleteUsername = '';
    if (appCode === 'prod' && fn === 'apiCall' && args[0] === 'deleteUserAccount' && args[1]?.userId) {
      try {
        const uSh = engine.workbook._sheets.get('Users');
        if (uSh && uSh.getLastRow() >= 2) {
          const vals = uSh.getDataRange().getValues();
          const hdr = vals[0].map((h) => String(h || '').trim());
          const iId = hdr.indexOf('UserID');
          const iUn = hdr.indexOf('Username');
          if (iId >= 0 && iUn >= 0) {
            const targetId = String(args[1].userId).trim();
            const hit = vals.slice(1).find((r) => String(r[iId] || '').trim() === targetId);
            if (hit) preDeleteUsername = String(hit[iUn] || '').trim().toLowerCase();
          }
        }
      } catch {}
    }

    // Auto-rehydrate Prod GAS Session from verified central JWT cookie (prevents "Session หมดอายุ" after Cloud Run cold-start/redeploy)
    if (appCode === 'prod' && fn === 'apiCall' && args[0] !== 'login' && args[0] !== 'logout') {
      const rawTok = String(args[2] || '').trim();
      const tokHash = rawTok ? crypto.createHash('sha256').update(rawTok).digest('hex') : '';
      const cachedSes = tokHash ? engine.getCache('PROD_SES_' + tokHash) : null;
      if (!cachedSes) {
        args[2] = await mintProdSsoToken(req.user, rawTok);
      }
    }

    const result = await engine.runFunction(fn, args, req.user?.email || '');
    await reverseSyncAppUserToUnified(appCode, fn, args, result, req.user, preDeleteUsername);
    return sendGzipJson(req, res, { ok: true, result });
  } catch (err) {
    console.error(`[GAS RPC:${req.params.app}]`, err);
    res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

// Diagnostics endpoint for admin
router.get('/api/gas/status', requireAuth, async (_req, res) => {
  try {
    await hydrateAllEngines();
    const prod = getEngine('prod');
    const ims = getEngine('ims');
    const cost = getEngine('cost');
    res.json({
      ok: true,
      apps: {
        prod: prod ? { loaded: true, sheetCount: prod.workbook._sheets.size } : { loaded: false },
        ims: ims ? { loaded: true, sheetCount: ims.workbook._sheets.size } : { loaded: false },
        cost: cost ? { loaded: true, sheetCount: cost.workbook._sheets.size } : { loaded: false }
      }
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Sync Unified Admin user changes into all 3 apps' Users sheets (Single Source of Truth)
async function syncUnifiedUserToAllApps(u) {
  if (!u || !u.username) return;
  try {
    await hydrateAllEngines();
    const uname = String(u.username).trim();
    const unameLow = uname.toLowerCase();
    const fullName = String(u.full_name || uname).trim();
    const roleCode = String(u.role_code || 'SALES').trim().toUpperCase();
    const email = String(u.email || '').trim();
    const dept = String(u.sales_zone || 'JSV').trim();
    const isActive = u.is_active !== false;
    const allowedApps = resolveUserPermissions(u).allowed_apps;
    const allowProd = isActive && allowedApps.includes('prod');
    const allowIms = isActive && allowedApps.includes('ims');
    const allowCost = isActive && allowedApps.includes('cost');
    const nowIso = new Date().toISOString();

    const imsRoleMap = {
      ADMIN: 'Admin', EXECUTIVE: 'Manager', WAREHOUSE: 'Warehouse', PURCHASING: 'Purchasing',
      SALES_MGR: 'Manager', PROD_MGR: 'Manager', PLANNER: 'Manager',
      ACCOUNTING: 'Manager', SALES: 'Viewer', PROD_SUP: 'Warehouse', OPERATOR: 'Viewer'
    };
    const costRoleMap = {
      ADMIN: 'Admin', EXECUTIVE: 'Admin', ACCOUNTING: 'Costing', PURCHASING: 'Costing',
      PROD_MGR: 'Production', PROD_SUP: 'Production', PLANNER: 'Production'
    };

    // 1. Production Users sheet
    const prod = getEngine('prod');
    if (prod) {
      const sh = prod.workbook._sheets.get('Users');
      if (sh && sh.getLastRow() >= 1) {
        const vals = sh.getDataRange().getValues();
        const hdr = vals[0].map((h) => String(h || '').trim());
        const iU = hdr.indexOf('Username');
        const setField = (row, col, val) => { const idx = hdr.indexOf(col); if (idx >= 0) row[idx] = val; };
        let foundRow = -1;
        for (let r = 1; r < vals.length; r++) {
          if (String(vals[r][iU] || '').trim().toLowerCase() === unameLow) { foundRow = r; break; }
        }
        if (foundRow >= 1) {
          const row = vals[foundRow].slice();
          setField(row, 'FullName', fullName);
          setField(row, 'Email', email);
          setField(row, 'Department', dept);
          if (hdr.indexOf('SalesCode') >= 0 && !String(row[hdr.indexOf('SalesCode')] || '').trim() && (roleCode === 'SALES' || roleCode === 'SALES_MGR')) {
            setField(row, 'SalesCode', uname);
          }
          setField(row, 'RoleCode', roleCode);
          setField(row, 'Status', allowProd ? 'ACTIVE' : 'INACTIVE');
          setField(row, 'UpdatedAt', nowIso);
          sh.getRange(foundRow + 1, 1, 1, row.length).setValues([row]);
          await prod.workbook.flushToNeon();
        } else if (allowProd) {
          const row = hdr.map(() => '');
          setField(row, 'UserID', `USR-${uname.toUpperCase()}`);
          setField(row, 'Username', uname);
          setField(row, 'FullName', fullName);
          setField(row, 'Email', email);
          setField(row, 'Department', dept);
          if (roleCode === 'SALES' || roleCode === 'SALES_MGR') setField(row, 'SalesCode', uname);
          setField(row, 'RoleCode', roleCode);
          setField(row, 'PasswordHash', 'SSO_MANAGED');
          setField(row, 'Status', 'ACTIVE');
          setField(row, 'CreatedAt', nowIso);
          setField(row, 'UpdatedAt', nowIso);
          sh.appendRow(row);
          await prod.workbook.flushToNeon();
        }
      }
    }

    // 2. IMS Users sheet
    const ims = getEngine('ims');
    if (ims) {
      const sh = ims.workbook._sheets.get('Users');
      if (sh && sh.getLastRow() >= 1) {
        const vals = sh.getDataRange().getValues();
        const hdr = vals[0].map((h) => String(h || '').trim());
        const iE = hdr.indexOf('EmpId');
        const setField = (row, col, val) => { const idx = hdr.indexOf(col); if (idx >= 0) row[idx] = val; };
        let foundRow = -1;
        for (let r = 1; r < vals.length; r++) {
          if (String(vals[r][iE] || '').trim().toLowerCase() === unameLow) { foundRow = r; break; }
        }
        const imsRole = imsRoleMap[roleCode] || 'Warehouse';
        if (foundRow >= 1) {
          const row = vals[foundRow].slice();
          setField(row, 'Name', fullName);
          setField(row, 'Role', imsRole);
          setField(row, 'Status', allowIms ? 'Active' : 'Inactive');
          sh.getRange(foundRow + 1, 1, 1, row.length).setValues([row]);
          await ims.workbook.flushToNeon();
        } else if (allowIms) {
          const row = hdr.map(() => '');
          setField(row, 'EmpId', uname.toUpperCase());
          setField(row, 'PasswordHash', 'SSO_MANAGED');
          setField(row, 'Name', fullName);
          setField(row, 'Role', imsRole);
          setField(row, 'Status', 'Active');
          setField(row, 'MustChangePassword', 'No');
          setField(row, 'CreatedAt', nowIso);
          sh.appendRow(row);
          await ims.workbook.flushToNeon();
        }
      }
    }

    // 3. Costing users sheet
    const cost = getEngine('cost');
    if (cost) {
      const sh = cost.workbook._sheets.get('users');
      if (sh && sh.getLastRow() >= 1) {
        const vals = sh.getDataRange().getValues();
        const hdr = vals[0].map((h) => String(h || '').trim().toLowerCase());
        const iU = hdr.indexOf('username');
        const setField = (row, col, val) => { const idx = hdr.indexOf(col); if (idx >= 0) row[idx] = val; };
        let foundRow = -1;
        for (let r = 1; r < vals.length; r++) {
          if (String(vals[r][iU] || '').trim().toLowerCase() === unameLow) { foundRow = r; break; }
        }
        const costRole = costRoleMap[roleCode] || 'Costing';
        if (foundRow >= 1) {
          const row = vals[foundRow].slice();
          setField(row, 'full_name', fullName);
          setField(row, 'role', costRole);
          setField(row, 'email', email);
          setField(row, 'status', allowCost ? 'Active' : 'Inactive');
          sh.getRange(foundRow + 1, 1, 1, row.length).setValues([row]);
          await cost.workbook.flushToNeon();
        } else if (allowCost) {
          const row = hdr.map(() => '');
          setField(row, 'user_id', `USR-${uname.toUpperCase()}`);
          setField(row, 'username', uname);
          setField(row, 'full_name', fullName);
          setField(row, 'role', costRole);
          setField(row, 'email', email);
          setField(row, 'status', 'Active');
          sh.appendRow(row);
          await cost.workbook.flushToNeon();
        }
      }
    }
  } catch (err) {
    console.warn('[UserSync3Apps] skipped:', err.message);
  }
}

// 2-Way Reverse Sync: when Admin creates/edits/deletes a user or changes password inside any legacy app,
// mirror the change back to the central Neon `users` table (used by Unified Login) and peer apps.
async function reverseSyncAppUserToUnified(appCode, fn, args, result, reqUser, preDeleteUsername = '') {
  try {
    if (!result || result.success === false || result.ok === false) return;

    // 1. Production app user management RPCs
    if (appCode === 'prod' && fn === 'apiCall') {
      const action = String(args[0] || '').trim();
      const payload = (args[1] && typeof args[1] === 'object') ? args[1] : {};

      if (action === 'saveUserAccount') {
        const uname = String(payload.username || '').trim().toLowerCase();
        const fullName = String(payload.fullName || uname).trim();
        const rawRole = String(payload.roleCode || 'SALES').trim().toUpperCase();
        const roleCode = ROLE_DEFINITIONS[rawRole] ? rawRole : 'SALES';
        const email = String(payload.email || '').trim() || null;
        const dept = String(payload.department || '').trim() || null;
        const isActive = String(payload.status || 'ACTIVE').trim().toUpperCase() === 'ACTIVE';
        const password = String(payload.password || '');
        if (!uname) return;

        const existing = await query('SELECT user_id FROM users WHERE LOWER(username) = $1 LIMIT 1', [uname]);
        if (existing.rows.length > 0) {
          const uid = existing.rows[0].user_id;
          if (password) {
            await query(
              `UPDATE users SET full_name = $1, role_code = $2, email = $3, sales_zone = $4, is_active = $5, password_hash = $6, updated_at = NOW() WHERE user_id = $7`,
              [fullName, roleCode, email, dept, isActive, hashPassword(password), uid]
            );
          } else {
            await query(
              `UPDATE users SET full_name = $1, role_code = $2, email = $3, sales_zone = $4, is_active = $5, updated_at = NOW() WHERE user_id = $6`,
              [fullName, roleCode, email, dept, isActive, uid]
            );
          }
        } else if (password) {
          await query(
            `INSERT INTO users (username, full_name, role_code, password_hash, email, sales_zone, is_active)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             ON CONFLICT (username) DO UPDATE SET
               full_name = EXCLUDED.full_name,
               role_code = EXCLUDED.role_code,
               password_hash = EXCLUDED.password_hash,
               email = EXCLUDED.email,
               sales_zone = EXCLUDED.sales_zone,
               is_active = EXCLUDED.is_active,
               updated_at = NOW()`,
            [uname, fullName, roleCode, hashPassword(password), email, dept, isActive]
          );
        }
        await syncUnifiedUserToAllApps({
          username: uname,
          full_name: fullName,
          role_code: roleCode,
          email,
          sales_zone: dept,
          is_active: isActive
        });
        console.log(`[ReverseUserSync] prod saveUserAccount -> Neon users (${uname}, ${roleCode})`);
        return;
      }

      if (action === 'deleteUserAccount' && preDeleteUsername && preDeleteUsername !== 'admin') {
        await query('UPDATE users SET is_active = FALSE, updated_at = NOW() WHERE LOWER(username) = $1', [preDeleteUsername]);
        console.log(`[ReverseUserSync] prod deleteUserAccount -> deactivated Neon user (${preDeleteUsername})`);
        return;
      }

      if (action === 'changePassword' && payload.newPassword && reqUser?.user_id) {
        await query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE user_id = $2', [
          hashPassword(String(payload.newPassword)),
          reqUser.user_id
        ]);
        console.log(`[ReverseUserSync] prod changePassword -> updated Neon password (${reqUser.username})`);
        return;
      }

      if ((action === 'createSalesCustomer' || action === 'updateSalesCustomer') && result?.data?.customer) {
        const c = result.data.customer;
        const expCode = String(c.ExpressCode || '').trim();
        const name = String(c.CustomerName || '').trim();
        if (/^\d{3,6}$/.test(expCode) && name) {
          const creditDays = Math.max(0, Number(c.CreditTermDays || 0));
          await query(
            `INSERT INTO customers (
               express_code, customer_name, tax_id, address, contact_name, phone, email,
               sales_owner, payment_term, credit_days, credit_limit_thb, billing_schedule,
               payment_schedule, status
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
             ON CONFLICT (express_code) DO UPDATE SET
               customer_name = EXCLUDED.customer_name,
               tax_id = COALESCE(EXCLUDED.tax_id, customers.tax_id),
               address = COALESCE(EXCLUDED.address, customers.address),
               contact_name = COALESCE(EXCLUDED.contact_name, customers.contact_name),
               phone = COALESCE(EXCLUDED.phone, customers.phone),
               email = COALESCE(EXCLUDED.email, customers.email),
               credit_days = EXCLUDED.credit_days,
               credit_limit_thb = EXCLUDED.credit_limit_thb,
               billing_schedule = COALESCE(EXCLUDED.billing_schedule, customers.billing_schedule),
               payment_schedule = COALESCE(EXCLUDED.payment_schedule, customers.payment_schedule),
               status = EXCLUDED.status,
               updated_at = NOW()`,
            [
              expCode,
              name,
              String(c.TaxID || '').trim() || null,
              String(c.BillingAddress || c.ShippingAddress || c.Address || '').trim() || null,
              String(c.ContactPerson || c.ContactName || '').trim() || null,
              String(c.Phone || '').trim() || null,
              String(c.Email || '').trim() || null,
              String(c.SalesCode || c.AssignedSalesUsername || '').trim() || null,
              creditDays === 0 ? 'CASH' : 'CREDIT',
              creditDays,
              Math.max(0, Number(c.CreditLimit || 0)),
              String(c.BillingNote || '').trim() || null,
              String(c.PaymentCondition || '').trim() || null,
              String(c.Status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE'
            ]
          );
          console.log(`[ReverseCustomerSync] prod ${action} -> Neon customers (${expCode})`);
        }
        return;
      }
    }
  } catch (err) {
    console.warn('[ReverseUserSync] skipped:', err.message);
  }
}

ensureGasTables()
  .then(() => hydrateAllEngines())
  .then(() => console.log('[GAS-RUNTIME] Pre-hydrated all 3 Neon workbooks'))
  .catch((err) => console.warn('[GAS-RUNTIME] Startup warm-up skipped:', err.message));

module.exports = { router, getEngine, hydrateAllEngines, mintProdSsoToken, mintImsSsoSession, mintCostSsoUser, syncUnifiedUserToAllApps };
