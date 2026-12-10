const crypto = require('crypto');
const dns = require('dns').promises;

const COOKIE_NAME = 'jsv_erp_token';
const DDNS_CACHE = new Map(); // hostname -> { ips: string[], exp: number }
const TOKEN_TTL_SECONDS = 60 * 60 * 12; // 12 hours

const ROLE_DEFINITIONS = {
  ADMIN: {
    code: 'ADMIN',
    label: 'ผู้ดูแลระบบ (Admin)',
    modules: ['dashboard', 'sales_mes', 'wms', 'costing_finance', 'admin']
  },
  EXECUTIVE: {
    code: 'EXECUTIVE',
    label: 'ผู้บริหาร (Executive)',
    modules: ['dashboard', 'sales_mes', 'wms', 'costing_finance']
  },
  SALES_MGR: {
    code: 'SALES_MGR',
    label: 'ผู้จัดการฝ่ายขาย',
    modules: ['dashboard', 'sales_mes', 'wms']
  },
  SALES: {
    code: 'SALES',
    label: 'พนักงานขาย',
    modules: ['dashboard', 'sales_mes']
  },
  PLANNER: {
    code: 'PLANNER',
    label: 'วางแผนผลิต (Planner)',
    modules: ['dashboard', 'sales_mes', 'wms']
  },
  PROD_MGR: {
    code: 'PROD_MGR',
    label: 'ผู้จัดการฝ่ายผลิต',
    modules: ['dashboard', 'sales_mes', 'wms']
  },
  PROD_SUP: {
    code: 'PROD_SUP',
    label: 'หัวหน้างานผลิต',
    modules: ['dashboard', 'sales_mes']
  },
  OPERATOR: {
    code: 'OPERATOR',
    label: 'พนักงานเครื่องจักร',
    modules: ['dashboard', 'sales_mes']
  },
  WAREHOUSE: {
    code: 'WAREHOUSE',
    label: 'เจ้าหน้าที่คลังสินค้า (WMS)',
    modules: ['dashboard', 'wms']
  },
  PURCHASING: {
    code: 'PURCHASING',
    label: 'ฝ่ายจัดซื้อ (Purchasing)',
    modules: ['dashboard', 'wms']
  },
  ACCOUNTING: {
    code: 'ACCOUNTING',
    label: 'บัญชี / ต้นทุน (Costing & AR/AP)',
    modules: ['dashboard', 'costing_finance', 'wms']
  }
};

function getAuthSecret() {
  return process.env.AUTH_SECRET || process.env.SYNC_API_KEY || 'jsv-erp-dev-secret-2026';
}

function hashPassword(plainPassword) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plainPassword), salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifySingleHash(plainPassword, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const pwd = String(plainPassword);
  if (storedHash.startsWith('scrypt:')) {
    const parts = storedHash.split(':');
    if (parts.length !== 3) return false;
    const [, salt, keyHex] = parts;
    const derived = crypto.scryptSync(pwd, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  }
  if (storedHash.startsWith('gas-sha256:')) {
    const parts = storedHash.split(':');
    if (parts.length !== 3) return false;
    const [, salt, expected] = parts;
    const exp = expected.toLowerCase();
    const h1 = crypto.createHash('sha256').update(pwd + salt).digest('hex').toLowerCase();
    const h2 = crypto.createHash('sha256').update(salt + pwd).digest('hex').toLowerCase();
    const h3 = crypto.createHash('sha256').update(pwd).digest('hex').toLowerCase();
    return h1 === exp || h2 === exp || h3 === exp;
  }
  if (storedHash.startsWith('costing-sha256:')) {
    const expected = storedHash.slice('costing-sha256:'.length).toLowerCase();
    const h = crypto.createHash('sha256').update('JSV-COSTING-V1::' + pwd).digest('hex').toLowerCase();
    return h === expected;
  }
  // Plain SHA-256 hex (IMS GAS format)
  const sha = crypto.createHash('sha256').update(pwd).digest('hex').toLowerCase();
  return sha === storedHash.toLowerCase();
}

function verifyPassword(plainPassword, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  if (storedHash.startsWith('multi:')) {
    return storedHash
      .slice('multi:'.length)
      .split('|')
      .some((part) => verifySingleHash(plainPassword, part));
  }
  return verifySingleHash(plainPassword, storedHash);
}

function b64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function fromB64url(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64').toString('utf8');
}

function signToken(payload, ttlSeconds = TOKEN_TTL_SECONDS) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = b64url(JSON.stringify({ ...payload, iat: now, exp: now + ttlSeconds }));
  const sig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${header}.${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(fromB64url(body));
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function extractToken(req) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req);
  return cookies[COOKIE_NAME] || null;
}

function setAuthCookie(res, req, token, maxAgeSeconds = TOKEN_TTL_SECONDS) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https' || process.env.NODE_ENV === 'production';
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`
  ];
  if (isHttps) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearAuthCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

const APP_META = {
  prod: { code: 'prod', module: 'sales_mes', label: 'ระบบผลิต & ขาย (Production & Sales)' },
  ims: { code: 'ims', module: 'wms', label: 'ระบบคลังสินค้า (IMS Warehouse)' },
  cost: { code: 'cost', module: 'costing_finance', label: 'ระบบต้นทุน & บัญชี (Costing)' }
};

function getRoleMeta(roleCode) {
  return ROLE_DEFINITIONS[String(roleCode || '').toUpperCase()] || {
    code: String(roleCode || 'SALES').toUpperCase(),
    label: String(roleCode || 'พนักงาน'),
    modules: ['dashboard']
  };
}

function normalizeCustomApps(customApps) {
  if (!Array.isArray(customApps)) return null;
  const valid = [];
  for (const item of customApps) {
    const code = String(item || '').trim().toLowerCase();
    if (APP_META[code] && !valid.includes(code)) valid.push(code);
  }
  return valid;
}

function resolveUserPermissions(userOrRole) {
  const isObj = userOrRole && typeof userOrRole === 'object';
  const roleCode = String(isObj ? (userOrRole.role_code || '') : (userOrRole || '')).trim().toUpperCase();
  const meta = getRoleMeta(roleCode);
  const customApps = isObj ? normalizeCustomApps(userOrRole.custom_apps) : null;

  if (customApps !== null) {
    const modules = ['dashboard'];
    for (const appCode of customApps) {
      const mod = APP_META[appCode]?.module;
      if (mod && !modules.includes(mod)) modules.push(mod);
    }
    if (meta.code === 'ADMIN' && !modules.includes('admin')) {
      modules.push('admin');
    }
    return {
      role_code: meta.code,
      role_label: meta.label,
      modules,
      allowed_apps: customApps,
      has_custom_apps: true
    };
  }

  const defaultApps = Object.keys(APP_META).filter(
    (code) => meta.code === 'ADMIN' || meta.modules.includes(APP_META[code].module)
  );
  return {
    role_code: meta.code,
    role_label: meta.label,
    modules: [...meta.modules],
    allowed_apps: defaultApps,
    has_custom_apps: false
  };
}

function canAccessApp(roleOrUser, appCode) {
  const code = String(appCode || '').trim().toLowerCase();
  const meta = APP_META[code];
  if (!meta) return false;
  if (roleOrUser && typeof roleOrUser === 'object') {
    if (Array.isArray(roleOrUser.allowed_apps)) {
      return roleOrUser.allowed_apps.includes(code);
    }
    if (Array.isArray(roleOrUser.custom_apps)) {
      return resolveUserPermissions(roleOrUser).allowed_apps.includes(code);
    }
    const rCode = String(roleOrUser.role_code || '').trim().toUpperCase();
    if (rCode === 'ADMIN') return true;
    return getRoleMeta(rCode).modules.includes(meta.module);
  }
  const rCode = String(roleOrUser || '').trim().toUpperCase();
  if (rCode === 'ADMIN') return true;
  return getRoleMeta(rCode).modules.includes(meta.module);
}

function getAllowedApps(roleOrUser) {
  if (roleOrUser && typeof roleOrUser === 'object') {
    return resolveUserPermissions(roleOrUser).allowed_apps;
  }
  return Object.keys(APP_META).filter((appCode) => canAccessApp(roleOrUser, appCode));
}

function requireAuth(req, res, next) {
  const token = extractToken(req);
  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ ok: false, error: 'กรุณาเข้าสู่ระบบก่อนใช้งาน (Unauthorized)' });
  }
  req.user = payload;
  next();
}

function requireModule(moduleName) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }
    if (Array.isArray(req.user.modules)) {
      if (req.user.modules.includes(moduleName)) {
        return next();
      }
      if (moduleName === 'admin' && req.user.role_code === 'ADMIN') {
        return next();
      }
      return res.status(403).json({ ok: false, error: 'คุณไม่มีสิทธิ์เข้าถึงเมนูนี้ (Forbidden)' });
    }
    const meta = getRoleMeta(req.user.role_code);
    if (meta.modules.includes(moduleName) || req.user.role_code === 'ADMIN') {
      return next();
    }
    return res.status(403).json({ ok: false, error: 'คุณไม่มีสิทธิ์เข้าถึงเมนูนี้ (Forbidden)' });
  };
}

function getClientIp(req) {
  const xff = String(req?.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  const raw = xff || req?.ip || req?.socket?.remoteAddress || '';
  return raw.replace(/^::ffff:/i, '').trim();
}

function ipv4ToInt(ip) {
  const m = String(ip || '').trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const parts = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if (parts.some((n) => n < 0 || n > 255)) return null;
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function isIpAllowedByList(clientIp, allowedIpsRaw) {
  const ip = String(clientIp || '').trim();
  if (!ip) return false;
  if (ip === '127.0.0.1' || ip === '::1') return true;
  const rules = String(allowedIpsRaw || '').split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
  if (rules.length === 0) return true;

  const ipInt = ipv4ToInt(ip);
  for (const rule of rules) {
    if (rule === '*') return true;
    if (rule === ip) return true;
    if (rule.endsWith('.*') && ip.startsWith(rule.slice(0, -1))) return true;
    if (rule.endsWith('.') && ip.startsWith(rule)) return true;
    if (rule.includes('/') && ipInt !== null) {
      const [netStr, bitsStr] = rule.split('/');
      const bits = Number(bitsStr);
      const netInt = ipv4ToInt(netStr);
      if (netInt !== null && Number.isInteger(bits) && bits >= 0 && bits <= 32) {
        const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
        if ((ipInt & mask) === (netInt & mask)) return true;
      }
    }
  }
  return false;
}

async function resolveDdnsHostnameIps(hostname) {
  const host = String(hostname || '').trim().toLowerCase();
  if (!host || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return [];
  const cached = DDNS_CACHE.get(host);
  if (cached && cached.exp > Date.now()) return cached.ips;
  try {
    const res = await dns.lookup(host, { all: true });
    const ips = res.map((x) => String(x.address || '').replace(/^::ffff:/i, '').trim()).filter(Boolean);
    DDNS_CACHE.set(host, { ips, exp: Date.now() + 60 * 1000 });
    return ips;
  } catch {
    return (cached && cached.ips) || [];
  }
}

/**
 * Supports both static IP/CIDR rules AND DDNS hostnames (e.g. jsvfactory.duckdns.org)
 * for factories running on Dynamic Public IP (Wi-Fi Fiber).
 */
async function isIpAllowedWithDdns(clientIp, allowedIpsRaw) {
  if (isIpAllowedByList(clientIp, allowedIpsRaw)) return true;
  const ip = String(clientIp || '').trim();
  if (!ip) return false;
  const rules = String(allowedIpsRaw || '').split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
  for (const rule of rules) {
    if (ipv4ToInt(rule) !== null || rule.includes('/') || rule.includes('*') || rule === '*') continue;
    const resolvedIps = await resolveDdnsHostnameIps(rule);
    if (resolvedIps.includes(ip)) return true;
  }
  return false;
}

module.exports = {
  COOKIE_NAME,
  ROLE_DEFINITIONS,
  APP_META,
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  setAuthCookie,
  clearAuthCookie,
  getRoleMeta,
  normalizeCustomApps,
  resolveUserPermissions,
  canAccessApp,
  getAllowedApps,
  getClientIp,
  isIpAllowedByList,
  isIpAllowedWithDdns,
  requireAuth,
  requireModule
};
