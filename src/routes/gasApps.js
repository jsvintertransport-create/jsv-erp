const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { requireAuth, requireModule, canAccessApp } = require('../auth');
const { ensureGasTables, GasAppEngine } = require('../gas/runtime');

const router = express.Router();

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
  if (act.includes('PACKAGINGFORSO') || act.includes('RESINREQUEST') || act.includes('FGTRANSFER') || act.includes('PROD_TRANSFER')) {
    return 'ims';
  }
  if (act.includes('IMS_RESIN_REQUEST_STATUS') || act.includes('IMS_RECEIPT_CALLBACK')) {
    return 'prod';
  }
  if (act.includes('COSTING') || act.includes('CHECKIMSEVENT') || act.includes('PROD_BATCH') || act.includes('MATERIAL_ISSUE') || act.includes('INGEST')) {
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

// Build browser shim for google.script.run -> POST /api/gas/:app/rpc
function buildGasShimScript(appCode, ssoInitCode = '') {
  return `<script>
(function(){
  try { ${ssoInitCode} } catch (e) { console.warn('SSO init:', e); }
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
          fetch('/api/gas/${appCode}/rpc', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fn: String(prop), args: args })
          })
          .then(function(r) { return r.json().then(function(d){ return { status: r.status, data: d }; }); })
          .then(function(res) {
            if (res.status === 401) {
              if (window.parent && window.parent !== window) {
                window.parent.postMessage({ type: 'JSV_SSO_EXPIRED' }, '*');
              }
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
async function mintProdSsoToken(unifiedUser) {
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
    const idxRl = hdr.indexOf('RoleCode');
    const idxSt = hdr.indexOf('Status');
    const target = String(unifiedUser.username || '').trim().toLowerCase();
    for (let i = 1; i < vals.length; i++) {
      const row = vals[i];
      if (String(row[idxU] || '').trim().toLowerCase() === target) {
        prodUser = {
          UserID: String(row[idxId] || `USR-${target.toUpperCase()}`),
          Username: String(row[idxU] || unifiedUser.username),
          FullName: String(row[idxFn] || unifiedUser.full_name || unifiedUser.username),
          Email: String(row[idxEm] || unifiedUser.email || ''),
          Department: String(row[idxDp] || unifiedUser.sales_zone || 'Management'),
          RoleCode: String(row[idxRl] || unifiedUser.role_code || 'ADMIN').toUpperCase(),
          Status: String(row[idxSt] || 'ACTIVE').toUpperCase(),
          MustChangePassword: false
        };
        break;
      }
    }
  }

  if (!prodUser) {
    prodUser = {
      UserID: `USR-${String(unifiedUser.user_id || unifiedUser.username).slice(0, 12)}`,
      Username: unifiedUser.username,
      FullName: unifiedUser.full_name || unifiedUser.username,
      Email: unifiedUser.email || '',
      Department: unifiedUser.sales_zone || 'JSV Cloud',
      RoleCode: String(unifiedUser.role_code || 'SALES').toUpperCase(),
      Status: 'ACTIVE',
      MustChangePassword: false
    };
  }

  const token = `SSO-${crypto.randomUUID()}-${crypto.randomBytes(8).toString('hex')}`;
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
    for (let i = 1; i < vals.length; i++) {
      const row = vals[i];
      if (String(row[idxEmp] || '').trim().toLowerCase() === target) {
        imsUser = {
          EmpId: String(row[idxEmp] || unifiedUser.username).toUpperCase(),
          Name: String(row[idxName] || unifiedUser.full_name || unifiedUser.username),
          Role: String(row[idxRole] || 'Warehouse'),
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
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(html);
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
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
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
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(html);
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
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(html);
  } catch (err) {
    res.status(500).send(`Failed to load Costing app: ${err.message}`);
  }
});

// Unified GAS RPC endpoint for all embedded legacy apps
router.post('/api/gas/:app/rpc', requireAuth, async (req, res) => {
  try {
    const appCode = String(req.params.app || '').trim().toLowerCase();
    if (!canAccessApp(req.user.role_code, appCode)) {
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
    const result = await engine.runFunction(fn, args, req.user?.email || '');
    res.json({ ok: true, result });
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

ensureGasTables().catch((err) => console.warn('[GAS-RUNTIME] Table init skipped:', err.message));

module.exports = { router, getEngine, hydrateAllEngines, mintProdSsoToken, mintImsSsoSession, mintCostSsoUser };
