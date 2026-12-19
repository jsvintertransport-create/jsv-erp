require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { query, syncQuery, hasDedicatedSyncRole } = require('./db');
const phase2Router = require('./routes/phase2');
const phase3Router = require('./routes/phase3');
const { router: gasAppsRouter, getEngine, syncUnifiedUserToAllApps } = require('./routes/gasApps');
const {
  ROLE_DEFINITIONS,
  APP_META,
  hashPassword,
  verifyPassword,
  signToken,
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
} = require('./auth');

const app = express();
const PORT = Number(process.env.PORT || 8080);

app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false, frameguard: { action: 'sameorigin' } }));
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({
  limit: '10mb',
  verify: (req, _res, buf) => { req.rawBody = buf; }
}));
app.use(express.static(path.join(__dirname, '..', 'public')));

// Ensure default admin account and security/geofencing columns & settings exist cleanly
async function ensureBootstrapAdmin() {
  try {
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS custom_apps JSONB DEFAULT NULL');
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS allow_external_access BOOLEAN NOT NULL DEFAULT TRUE');
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_attempts INT NOT NULL DEFAULT 0');
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ DEFAULT NULL');
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE');
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ DEFAULT NULL');
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_ip VARCHAR(64) DEFAULT NULL');
    await query(
      `INSERT INTO system_settings (setting_key, setting_label, setting_value, category)
       VALUES
         ('IP_GEOFENCE_ENABLED', 'เปิดใช้งานล็อก IP โรงงาน (Geofencing)', 'false', 'SECURITY'),
         ('ALLOWED_FACTORY_IPS', 'รายการ Public IP / Subnet ของโรงงาน', '', 'SECURITY'),
         ('MAX_FAILED_ATTEMPTS', 'จำนวนครั้งสูงสุดที่กรอกรหัสผิดก่อนล็อกบัญชี', '5', 'SECURITY'),
         ('LOCKOUT_MINUTES', 'ระยะเวลาล็อกบัญชีอัตโนมัติ (นาที)', '15', 'SECURITY')
       ON CONFLICT (setting_key) DO NOTHING`
    );
    await query(
      `CREATE TABLE IF NOT EXISTS express_sync_logs (
         log_id         SERIAL PRIMARY KEY,
         sync_route     VARCHAR(80) NOT NULL,
         source_ip      VARCHAR(64),
         rows_received  INT NOT NULL DEFAULT 0,
         rows_applied   INT NOT NULL DEFAULT 0,
         hmac_verified  BOOLEAN NOT NULL DEFAULT FALSE,
         status         VARCHAR(24) NOT NULL,
         error_message  TEXT,
         duration_ms    INT NOT NULL DEFAULT 0,
         created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
       )`
    );
    const existing = await query('SELECT COUNT(*)::int AS cnt FROM users');
    if ((existing.rows[0]?.cnt || 0) === 0) {
      const defaultPass = process.env.DEFAULT_ADMIN_PASSWORD || 'Jsv@2026';
      await query(
        `INSERT INTO users (username, full_name, role_code, password_hash, email, is_active)
         VALUES ($1, $2, 'ADMIN', $3, $4, TRUE)
         ON CONFLICT (username) DO NOTHING`,
        ['admin', 'ผู้ดูแลระบบ JSV (Admin)', hashPassword(defaultPass), 'admin@jsvinterproducts.com']
      );
      console.log('[JSV-ERP] Seeded default admin account (username: admin)');
    }
  } catch (err) {
    console.warn('[JSV-ERP] Bootstrap admin check skipped:', err.message);
  }
}

// ============================================================================
// 1. PUBLIC HEALTH CHECK (Cloud Run Readiness / Liveness)
// ============================================================================
app.get('/health', async (_req, res) => {
  try {
    const r = await query(
      `SELECT NOW() AS server_time,
              (SELECT COUNT(*)::int FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS table_count,
              (SELECT COUNT(*)::int FROM warehouses) AS warehouse_count,
              (SELECT COUNT(*)::int FROM core_master) AS core_count,
              (SELECT COUNT(*)::int FROM customers) AS customer_count,
              (SELECT COUNT(*)::int FROM products) AS product_count,
              (SELECT COUNT(*)::int FROM users WHERE is_active = TRUE) AS active_user_count`
    );
    res.json({ ok: true, service: 'jsv-erp', phase: 'Phase 1 (Unified Auth + Master Data)', db: r.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

async function getSecuritySettings() {
  const out = {
    ip_geofence_enabled: false,
    allowed_factory_ips: '',
    max_failed_attempts: 5,
    lockout_minutes: 15
  };
  try {
    const r = await query(
      `SELECT setting_key, setting_value FROM system_settings
       WHERE setting_key IN ('IP_GEOFENCE_ENABLED','ALLOWED_FACTORY_IPS','MAX_FAILED_ATTEMPTS','LOCKOUT_MINUTES')`
    );
    for (const row of r.rows) {
      if (row.setting_key === 'IP_GEOFENCE_ENABLED') out.ip_geofence_enabled = String(row.setting_value).toLowerCase() === 'true';
      if (row.setting_key === 'ALLOWED_FACTORY_IPS') out.allowed_factory_ips = String(row.setting_value || '').trim();
      if (row.setting_key === 'MAX_FAILED_ATTEMPTS') out.max_failed_attempts = Math.max(3, Number(row.setting_value || 5));
      if (row.setting_key === 'LOCKOUT_MINUTES') out.lockout_minutes = Math.max(1, Number(row.setting_value || 15));
    }
  } catch {}
  return out;
}

// ============================================================================
// 2. UNIFIED SINGLE LOGIN & SESSION AUTH
// ============================================================================
app.post('/api/auth/login', async (req, res) => {
  try {
    const username = String(req.body?.username || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const remember = Boolean(req.body?.remember);
    const targetApp = String(req.body?.target_app || '').trim().toLowerCase();
    const clientIp = getClientIp(req);

    if (!username || !password) {
      return res.status(400).json({ ok: false, error: 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน' });
    }

    const secCfg = await getSecuritySettings();
    const normNum = /^\d+$/.test(username) ? (username.replace(/^0+/, '') || '0') : '';
    const r = await query(
      `SELECT user_id, username, full_name, role_code, custom_apps, password_hash, phone, email, sales_zone,
              is_active, allow_external_access, failed_attempts, locked_until, must_change_password
       FROM users
       WHERE LOWER(username) = $1
          OR LOWER(COALESCE(email, '')) = $1
          OR ($2 <> '' AND username ~ '^[0-9]+$' AND COALESCE(NULLIF(LTRIM(username, '0'), ''), '0') = $2)
       LIMIT 1`,
      [username, normNum]
    );
    const user = r.rows[0];

    if (user && user.locked_until && new Date(user.locked_until) > new Date()) {
      const minsLeft = Math.max(1, Math.ceil((new Date(user.locked_until).getTime() - Date.now()) / 60000));
      return res.status(423).json({
        ok: false,
        code: 'ACCOUNT_LOCKED',
        error: `บัญชี "@${user.username}" ถูกล็อกชั่วคราวเนื่องจากกรอกรหัสผิดเกิน ${secCfg.max_failed_attempts} ครั้ง กรุณารออีก ${minsLeft} นาที หรือแจ้ง Admin ปลดล็อก`
      });
    }

    const pwOk = user && (verifyPassword(password, user.password_hash) || verifyPassword(password.trim(), user.password_hash));
    if (!pwOk) {
      if (user) {
        const nextFails = Number(user.failed_attempts || 0) + 1;
        if (nextFails >= secCfg.max_failed_attempts) {
          await query(
            `UPDATE users
             SET failed_attempts = $2,
                 locked_until = NOW() + ($3 || ' minutes')::interval,
                 updated_at = NOW()
             WHERE user_id = $1`,
            [user.user_id, nextFails, String(secCfg.lockout_minutes)]
          );
          return res.status(423).json({
            ok: false,
            code: 'ACCOUNT_LOCKED',
            error: `กรอกรหัสผ่านผิดครบ ${secCfg.max_failed_attempts} ครั้ง ระบบล็อกบัญชี "@${user.username}" ชั่วคราว ${secCfg.lockout_minutes} นาที`
          });
        }
        await query('UPDATE users SET failed_attempts = $2, updated_at = NOW() WHERE user_id = $1', [user.user_id, nextFails]);
        const left = secCfg.max_failed_attempts - nextFails;
        return res.status(401).json({
          ok: false,
          error: `รหัสผ่านไม่ถูกต้อง (เหลือโอกาสอีก ${left} ครั้งก่อนถูกล็อก)`
        });
      }
      return res.status(401).json({ ok: false, error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
    }
    if (!user.is_active) {
      return res.status(403).json({ ok: false, error: 'บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ' });
    }

    const perms = resolveUserPermissions(user);
    const allowedApps = perms.allowed_apps;

    // Enforce IP Geofencing when enabled (Admin always retains recovery access)
    if (
      secCfg.ip_geofence_enabled &&
      secCfg.allowed_factory_ips &&
      perms.role_code !== 'ADMIN' &&
      user.allow_external_access === false &&
      !(await isIpAllowedWithDdns(clientIp, secCfg.allowed_factory_ips))
    ) {
      return res.status(403).json({
        ok: false,
        code: 'IP_FORBIDDEN',
        error: `บัญชี "@${user.username}" อนุญาตให้เข้าใช้งานเฉพาะเครือข่าย IP โรงงานเท่านั้น (IP ปัจจุบันของคุณ: ${clientIp || 'ไม่ทราบ'})`
      });
    }

    // Reset failed attempts & log latest IP on successful auth
    await query(
      `UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = NOW(), last_login_ip = $2 WHERE user_id = $1`,
      [user.user_id, clientIp || null]
    );

    // Enforce target system access check right at Login
    if (targetApp && APP_META[targetApp] && !canAccessApp(perms, targetApp)) {
      const allowedLabels = allowedApps.map((code) => APP_META[code]?.label || code);
      return res.status(403).json({
        ok: false,
        code: 'APP_FORBIDDEN',
        error: `บัญชี "@${user.username}" (${perms.role_label}) ไม่มีสิทธิ์เข้าใช้งาน "${APP_META[targetApp].label}"` +
               (allowedLabels.length ? ` — ระบบที่คุณมีสิทธิ์คือ: ${allowedLabels.join(', ')}` : ''),
        allowed_apps: allowedApps,
        allowed_labels: allowedLabels
      });
    }

    const resolvedApp = (targetApp && APP_META[targetApp]) ? targetApp : (allowedApps[0] || 'portal');
    const ttl = remember ? 60 * 60 * 24 * 7 : 60 * 60 * 12;
    const tokenPayload = {
      user_id: user.user_id,
      username: user.username,
      full_name: user.full_name,
      role_code: perms.role_code,
      sales_zone: user.sales_zone || '',
      allowed_apps: allowedApps,
      modules: perms.modules
    };
    const token = signToken(tokenPayload, ttl);
    setAuthCookie(res, req, token, ttl);

    res.json({
      ok: true,
      target_app: resolvedApp,
      user: {
        ...tokenPayload,
        role_label: perms.role_label,
        has_custom_apps: perms.has_custom_apps,
        allow_external_access: user.allow_external_access !== false,
        must_change_password: Boolean(user.must_change_password),
        phone: user.phone || '',
        email: user.email || ''
      }
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/auth/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  try {
    const r = await query(
      `SELECT user_id, username, full_name, role_code, custom_apps, phone, email, sales_zone,
              is_active, allow_external_access, must_change_password
       FROM users WHERE user_id = $1 LIMIT 1`,
      [req.user.user_id]
    );
    const user = r.rows[0];
    if (!user || !user.is_active) {
      clearAuthCookie(res);
      return res.status(401).json({ ok: false, error: 'Session expired' });
    }
    const secCfg = await getSecuritySettings();
    const clientIp = getClientIp(req);
    const perms = resolveUserPermissions(user);
    if (
      secCfg.ip_geofence_enabled &&
      secCfg.allowed_factory_ips &&
      perms.role_code !== 'ADMIN' &&
      user.allow_external_access === false &&
      !(await isIpAllowedWithDdns(clientIp, secCfg.allowed_factory_ips))
    ) {
      clearAuthCookie(res);
      return res.status(403).json({ ok: false, code: 'IP_FORBIDDEN', error: 'จำกัดการใช้งานเฉพาะเครือข่าย IP โรงงานเท่านั้น' });
    }
    if (
      req.user.role_code !== perms.role_code ||
      JSON.stringify(req.user.allowed_apps || []) !== JSON.stringify(perms.allowed_apps) ||
      JSON.stringify(req.user.modules || []) !== JSON.stringify(perms.modules)
    ) {
      const refreshedPayload = {
        user_id: user.user_id,
        username: user.username,
        full_name: user.full_name,
        role_code: perms.role_code,
        sales_zone: user.sales_zone || '',
        allowed_apps: perms.allowed_apps,
        modules: perms.modules
      };
      setAuthCookie(res, req, signToken(refreshedPayload));
    }
    res.json({
      ok: true,
      user: {
        user_id: user.user_id,
        username: user.username,
        full_name: user.full_name,
        role_code: perms.role_code,
        role_label: perms.role_label,
        modules: perms.modules,
        allowed_apps: perms.allowed_apps,
        has_custom_apps: perms.has_custom_apps,
        allow_external_access: user.allow_external_access !== false,
        must_change_password: Boolean(user.must_change_password),
        phone: user.phone || '',
        email: user.email || '',
        sales_zone: user.sales_zone || ''
      }
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/auth/change-password', requireAuth, async (req, res) => {
  try {
    const currentPassword = String(req.body?.current_password || '');
    const newPassword = String(req.body?.new_password || '');
    if (newPassword.length < 6) {
      return res.status(400).json({ ok: false, error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร' });
    }
    const r = await query('SELECT password_hash FROM users WHERE user_id = $1', [req.user.user_id]);
    if (!r.rows[0] || !verifyPassword(currentPassword, r.rows[0].password_hash)) {
      return res.status(400).json({ ok: false, error: 'รหัสผ่านเดิมไม่ถูกต้อง' });
    }
    await query('UPDATE users SET password_hash = $1, must_change_password = FALSE, updated_at = NOW() WHERE user_id = $2', [
      hashPassword(newPassword),
      req.user.user_id
    ]);
    res.json({ ok: true, message: 'เปลี่ยนรหัสผ่านเรียบร้อยแล้ว' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ============================================================================
// 3. EXECUTIVE DASHBOARD SUMMARY
// ============================================================================
app.get('/api/dashboard/summary', requireAuth, async (_req, res) => {
  try {
    const r = await query(
      `SELECT
         NOW() AS server_time,
         (SELECT COUNT(*)::int FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS table_count,
         (SELECT COUNT(*)::int FROM customers) AS customer_count,
         (SELECT COUNT(*)::int FROM customers WHERE is_cash_only = TRUE) AS cash_only_customers,
         (SELECT COUNT(*)::int FROM products) AS product_count,
         (SELECT COUNT(*)::int FROM warehouses WHERE is_active = TRUE) AS warehouse_count,
         (SELECT COUNT(*)::int FROM core_master WHERE is_active = TRUE) AS core_count,
         (SELECT COUNT(*)::int FROM box_master WHERE is_active = TRUE) AS box_count,
         (SELECT COUNT(*)::int FROM users WHERE is_active = TRUE) AS active_user_count,
         (SELECT COUNT(*)::int FROM quotations) AS quotation_count,
         (SELECT COUNT(*)::int FROM production_jobs) AS job_count,
         (SELECT COUNT(*)::int FROM production_jobs WHERE job_status IN ('PLANNED','IN_PROGRESS')) AS open_job_count,
         (SELECT COUNT(*)::int FROM jumbo_rolls WHERE status IN ('AVAILABLE','PARTIAL') AND remaining_weight_kg > 0) AS open_jumbo_count,
         (SELECT COUNT(*)::int FROM products WHERE product_group = 'SUPPLY') AS supply_count`
    );
    res.json({ ok: true, summary: r.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ============================================================================
// 4. ADMIN — USERS & RBAC MANAGEMENT
// ============================================================================
app.get('/api/admin/roles', requireAuth, (_req, res) => {
  const roles = Object.values(ROLE_DEFINITIONS).map((r) => ({
    ...r,
    allowed_apps: getAllowedApps(r.code)
  }));
  res.json({ ok: true, roles });
});

app.get('/api/admin/users', requireAuth, requireModule('admin'), async (_req, res) => {
  try {
    const r = await query(
      `SELECT user_id, username, full_name, role_code, custom_apps, phone, email, sales_zone,
              is_active, allow_external_access, failed_attempts, locked_until, must_change_password,
              last_login_at, last_login_ip, created_at, updated_at
       FROM users
       ORDER BY is_active DESC, created_at ASC`
    );
    const nowMs = Date.now();
    const users = r.rows.map((u) => {
      const perms = resolveUserPermissions(u);
      const isLocked = Boolean(u.locked_until && new Date(u.locked_until).getTime() > nowMs);
      return {
        ...u,
        role_label: perms.role_label,
        modules: perms.modules,
        allowed_apps: perms.allowed_apps,
        has_custom_apps: perms.has_custom_apps,
        is_locked: isLocked
      };
    });
    res.json({ ok: true, users });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/admin/users', requireAuth, requireModule('admin'), async (req, res) => {
  try {
    const username = String(req.body?.username || '').trim().toLowerCase();
    const fullName = String(req.body?.full_name || '').trim();
    const roleCode = String(req.body?.role_code || 'SALES').trim().toUpperCase();
    const password = String(req.body?.password || '');
    const phone = String(req.body?.phone || '').trim() || null;
    const email = String(req.body?.email || '').trim() || null;
    const salesZone = String(req.body?.sales_zone || '').trim() || null;
    const hasCustomProp = Object.prototype.hasOwnProperty.call(req.body || {}, 'custom_apps');
    const customApps = hasCustomProp ? normalizeCustomApps(req.body.custom_apps) : null;
    const defaultExternal = !['OPERATOR', 'PROD_SUP'].includes(roleCode);
    const allowExternal = req.body?.allow_external_access !== undefined ? Boolean(req.body.allow_external_access) : defaultExternal;
    const mustChange = Boolean(req.body?.must_change_password);

    if (!username || !/^[a-z0-9._-]{2,40}$/.test(username)) {
      return res.status(400).json({ ok: false, error: 'Username ต้องเป็นภาษาอังกฤษ/ตัวเลข 2–40 ตัวอักษร' });
    }
    if (!fullName) {
      return res.status(400).json({ ok: false, error: 'กรุณากรอกชื่อ-นามสกุล' });
    }
    if (!ROLE_DEFINITIONS[roleCode]) {
      return res.status(400).json({ ok: false, error: 'ตำแหน่ง (Role) ไม่ถูกต้อง' });
    }
    if (password.length < 4) {
      return res.status(400).json({ ok: false, error: 'รหัสผ่านต้องมีอย่างน้อย 4 ตัวอักษร' });
    }
    if (customApps !== null && customApps.length === 0) {
      return res.status(400).json({ ok: false, error: 'กรุณาเลือกโมดูลที่เข้าถึงได้อย่างน้อย 1 ระบบ' });
    }

    const r = await query(
      `INSERT INTO users (username, full_name, role_code, custom_apps, password_hash, phone, email, sales_zone, allow_external_access, must_change_password, is_active)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10, TRUE)
       RETURNING user_id, username, full_name, role_code, custom_apps, phone, email, sales_zone, allow_external_access, must_change_password, is_active, created_at`,
      [username, fullName, roleCode, customApps ? JSON.stringify(customApps) : null, hashPassword(password), phone, email, salesZone, allowExternal, mustChange]
    );
    await syncUnifiedUserToAllApps(r.rows[0]);
    res.status(201).json({ ok: true, user: r.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ ok: false, error: 'ชื่อผู้ใช้นี้มีอยู่ในระบบแล้ว' });
    }
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.patch('/api/admin/users/:id', requireAuth, requireModule('admin'), async (req, res) => {
  try {
    const id = req.params.id;
    const fullName = req.body?.full_name !== undefined ? String(req.body.full_name).trim() : null;
    const roleCode = req.body?.role_code !== undefined ? String(req.body.role_code).trim().toUpperCase() : null;
    const phone = req.body?.phone !== undefined ? String(req.body.phone).trim() : null;
    const email = req.body?.email !== undefined ? String(req.body.email).trim() : null;
    const salesZone = req.body?.sales_zone !== undefined ? String(req.body.sales_zone).trim() : null;
    const isActive = req.body?.is_active !== undefined ? Boolean(req.body.is_active) : null;
    const allowExternal = req.body?.allow_external_access !== undefined ? Boolean(req.body.allow_external_access) : null;
    const mustChange = req.body?.must_change_password !== undefined ? Boolean(req.body.must_change_password) : null;
    const unlockUser = Boolean(req.body?.unlock);
    const newPassword = req.body?.new_password ? String(req.body.new_password) : null;
    const updateCustomApps = Object.prototype.hasOwnProperty.call(req.body || {}, 'custom_apps');
    const customApps = updateCustomApps ? normalizeCustomApps(req.body.custom_apps) : null;

    if (roleCode && !ROLE_DEFINITIONS[roleCode]) {
      return res.status(400).json({ ok: false, error: 'ตำแหน่ง (Role) ไม่ถูกต้อง' });
    }
    if (newPassword && newPassword.length < 4) {
      return res.status(400).json({ ok: false, error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 4 ตัวอักษร' });
    }
    if (updateCustomApps && customApps !== null && customApps.length === 0) {
      return res.status(400).json({ ok: false, error: 'กรุณาเลือกโมดูลที่เข้าถึงได้อย่างน้อย 1 ระบบ' });
    }

    const r = await query(
      `UPDATE users
       SET full_name             = COALESCE($2, full_name),
           role_code             = COALESCE($3, role_code),
           phone                 = COALESCE($4, phone),
           email                 = COALESCE($5, email),
           sales_zone            = COALESCE($6, sales_zone),
           is_active             = COALESCE($7, is_active),
           password_hash         = COALESCE($8, password_hash),
           custom_apps           = CASE WHEN $9::boolean THEN $10::jsonb ELSE custom_apps END,
           allow_external_access = COALESCE($11, allow_external_access),
           must_change_password  = COALESCE($12, must_change_password),
           failed_attempts       = CASE WHEN $13::boolean OR $8 IS NOT NULL THEN 0 ELSE failed_attempts END,
           locked_until          = CASE WHEN $13::boolean OR $8 IS NOT NULL THEN NULL ELSE locked_until END,
           updated_at            = NOW()
       WHERE user_id = $1
       RETURNING user_id, username, full_name, role_code, custom_apps, phone, email, sales_zone, allow_external_access, must_change_password, is_active, updated_at`,
      [
        id,
        fullName,
        roleCode,
        phone,
        email,
        salesZone,
        isActive,
        newPassword ? hashPassword(newPassword) : null,
        updateCustomApps,
        customApps ? JSON.stringify(customApps) : null,
        allowExternal,
        mustChange,
        unlockUser
      ]
    );
    if (!r.rows[0]) {
      return res.status(404).json({ ok: false, error: 'ไม่พบผู้ใช้งาน' });
    }
    await syncUnifiedUserToAllApps(r.rows[0]);
    res.json({ ok: true, user: r.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/admin/security', requireAuth, requireModule('admin'), async (req, res) => {
  try {
    const settings = await getSecuritySettings();
    res.json({ ok: true, settings, current_ip: getClientIp(req) });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.put('/api/admin/security', requireAuth, requireModule('admin'), async (req, res) => {
  try {
    const enabled = Boolean(req.body?.ip_geofence_enabled) ? 'true' : 'false';
    const ips = String(req.body?.allowed_factory_ips || '').trim();
    const maxFails = String(Math.max(3, Math.min(20, Number(req.body?.max_failed_attempts || 5))));
    const lockMins = String(Math.max(1, Math.min(1440, Number(req.body?.lockout_minutes || 15))));

    if (enabled === 'true' && !ips) {
      return res.status(400).json({ ok: false, error: 'กรุณาระบุ Public IP ของโรงงานอย่างน้อย 1 รายการก่อนเปิดใช้งาน IP Geofencing' });
    }

    const pairs = [
      ['IP_GEOFENCE_ENABLED', enabled],
      ['ALLOWED_FACTORY_IPS', ips],
      ['MAX_FAILED_ATTEMPTS', maxFails],
      ['LOCKOUT_MINUTES', lockMins]
    ];
    for (const [k, v] of pairs) {
      await query(
        `UPDATE system_settings SET setting_value = $2, updated_by = $3, updated_at = NOW() WHERE setting_key = $1`,
        [k, v, req.user.username]
      );
    }
    res.json({ ok: true, settings: await getSecuritySettings() });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.delete('/api/admin/users/:id', requireAuth, requireModule('admin'), async (req, res) => {
  try {
    if (String(req.params.id) === String(req.user.user_id)) {
      return res.status(400).json({ ok: false, error: 'ไม่สามารถลบบัญชีที่กำลังใช้งานอยู่ได้' });
    }
    const r = await query(
      `DELETE FROM users WHERE user_id = $1 RETURNING user_id, username, full_name, role_code`,
      [req.params.id]
    );
    if (!r.rows[0]) return res.status(404).json({ ok: false, error: 'ไม่พบผู้ใช้งาน' });
    await syncUnifiedUserToAllApps({ ...r.rows[0], is_active: false });
    res.json({ ok: true, deleted: r.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/admin/test-notifications', requireAuth, requireModule('admin'), async (req, res) => {
  try {
    const notifier = require('./services/notifier');
    const channel = String((req.body && req.body.channel) || 'all').toLowerCase();
    const out = {};
    if (channel === 'all' || channel === 'prod') {
      out.prod = await notifier.sendJobOpened({
        jobNumber: 'JOB-TEST-0001',
        soNumber: 'SO-TEST-0001',
        customerName: 'ทดสอบระบบแจ้งเตือน JSV ERP',
        itemCode: 'HR-38',
        itemName: '15MC x 50CM x 160M',
        targetQuantity: 60,
        unit: 'ม้วน',
        targetCartons: 10,
        targetWeightKg: 66.24,
        productionRoute: 'BLOW_AND_REWIND',
        dueDate: new Date().toISOString().slice(0, 10),
        createdBy: req.user.username
      });
    }
    if (channel === 'all' || channel === 'ims') {
      out.ims = await notifier.sendInboundPlanCreated({
        poNo: 'PO-TEST-0001',
        poDate: new Date().toISOString().slice(0, 10),
        expectedDate: new Date().toISOString().slice(0, 10),
        supplierName: 'ทดสอบระบบแจ้งเตือนคลัง (IMS)',
        source: 'EXPRESS_DBF_POPRN',
        items: [{ sku: 'TEST-SKU', name: 'รายการทดสอบแผนสินค้าเข้า', qty: 100, unit: 'ชิ้น' }]
      });
    }
    if (channel === 'all' || channel === 'approval') {
      out.approval = await notifier.sendApprovalAlert({
        category: 'QUOTATION',
        docNumber: 'QT-TEST-0001',
        customerName: 'ทดสอบระบบแจ้งเตือนศูนย์อนุมัติกลาง',
        amount: 25000,
        summary: 'ทดสอบการเชื่อมต่อ Telegram + Email',
        reason: 'ทดสอบระบบแจ้งเตือน (Admin Test)',
        requestedBy: req.user.username
      });
    }
    res.json({ ok: true, results: out });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Scheduled / On-demand AR & Cashflow Email Digest (Cloud Scheduler or Admin trigger)
app.post('/api/cron/ar-digest', async (req, res) => {
  try {
    const cronSecret = String(process.env.CRON_SECRET || process.env.SYNC_API_KEY || '').trim();
    const hdrSecret = String(req.headers['x-cron-secret'] || req.headers['x-sync-key'] || '').trim();
    if (!cronSecret || !hdrSecret || !timingSafeEqualStr(cronSecret, hdrSecret)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized cron trigger' });
    }
    const { getEngine } = require('./routes/gasApps');
    const prodEngine = getEngine('prod');
    const report = await prodEngine.runFunction('buildArCashflowReportForDigest_', [{}], 'cron@jsv.local');
    const notifier = require('./services/notifier');
    const mailRes = await notifier.sendArCashflowDigest(report);
    res.json({ ok: true, email: mailRes, kpi: report && report.kpi });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Scheduled / On-demand IMS Stock Anomaly & Reorder Email + Telegram Digest (Phase 4)
app.post('/api/cron/ims-digest', async (req, res) => {
  try {
    const cronSecret = String(process.env.CRON_SECRET || process.env.SYNC_API_KEY || '').trim();
    const hdrSecret = String(req.headers['x-cron-secret'] || req.headers['x-sync-key'] || '').trim();
    if (!cronSecret || !hdrSecret || !timingSafeEqualStr(cronSecret, hdrSecret)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized cron trigger' });
    }
    const { getEngine } = require('./routes/gasApps');
    const imsEngine = getEngine('ims');
    const body = req.body || {};
    const report = await imsEngine.runFunction('buildImsAnomalyAndReorderReport_', [body], 'cron@jsv.local');
    const notifier = require('./services/notifier');
    const notifyPayload = Object.assign({}, report, {
      warehouseOnly: body.warehouseOnly === true,
      skipEmail: body.skipEmail === true,
      onlyWhenAnomaly: body.onlyWhenAnomaly === true
    });
    const notifyRes = await notifier.sendImsAnomalyAndReorderDigest(notifyPayload);
    res.json({ ok: true, notify: notifyRes, kpi: report && report.kpi });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ============================================================================
// 5. CUSTOMERS MASTER DATA (SALES & MES)
// ============================================================================
app.get('/api/customers', requireAuth, requireModule('sales_mes'), async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const filter = String(req.query.filter || 'ALL').trim().toUpperCase();
    const limit = Math.min(Math.max(Number(req.query.limit || 60), 1), 1200);
    const offset = Math.max(Number(req.query.offset || 0), 0);

    const conditions = [];
    const params = [];
    if (q) {
      params.push(`%${q}%`);
      conditions.push(
        `(express_code ILIKE $${params.length} OR customer_name ILIKE $${params.length} OR COALESCE(tax_id,'') ILIKE $${params.length} OR COALESCE(phone,'') ILIKE $${params.length} OR COALESCE(sales_owner,'') ILIKE $${params.length})`
      );
    }
    if (filter === 'CASH_ONLY') conditions.push('is_cash_only = TRUE');
    else if (filter === 'CREDIT') conditions.push("payment_term = 'CREDIT' AND is_cash_only = FALSE");
    else if (filter === 'ACTIVE') conditions.push("status = 'ACTIVE'");

    const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRes = await query(`SELECT COUNT(*)::int AS total FROM customers ${whereSql}`, params);

    params.push(limit, offset);
    const listRes = await query(
      `SELECT customer_id, express_code, customer_name, tax_id, branch_name, address,
              contact_name, phone, email, sales_owner, payment_term, credit_days,
              credit_limit_thb, billing_schedule, payment_schedule, is_cash_only, status, notes
       FROM customers
       ${whereSql}
       ORDER BY express_code ASC NULLS LAST, customer_name ASC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    res.json({
      ok: true,
      total: countRes.rows[0]?.total || 0,
      count: listRes.rows.length,
      items: listRes.rows
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/customers', requireAuth, requireModule('sales_mes'), async (req, res) => {
  try {
    const b = req.body || {};
    const customerName = String(b.customer_name || '').trim();
    if (!customerName) {
      return res.status(400).json({ ok: false, error: 'กรุณากรอกชื่อลูกค้า' });
    }
    const expressCode = String(b.express_code || '').trim() || null;
    const r = await query(
      `INSERT INTO customers (
         express_code, customer_name, tax_id, branch_name, address,
         contact_name, phone, email, sales_owner, payment_term,
         credit_days, credit_limit_thb, is_cash_only, status, notes
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       RETURNING *`,
      [
        expressCode,
        customerName,
        String(b.tax_id || '').trim() || null,
        String(b.branch_name || 'สำนักงานใหญ่').trim(),
        String(b.address || '').trim() || null,
        String(b.contact_name || '').trim() || null,
        String(b.phone || '').trim() || null,
        String(b.email || '').trim() || null,
        String(b.sales_owner || req.user.full_name || '').trim() || null,
        String(b.payment_term || 'CREDIT').trim().toUpperCase(),
        Number(b.credit_days ?? 30),
        Number(b.credit_limit_thb ?? 0),
        Boolean(b.is_cash_only),
        String(b.status || 'ACTIVE').trim().toUpperCase(),
        String(b.notes || '').trim() || null
      ]
    );
    res.status(201).json({ ok: true, customer: r.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ ok: false, error: 'รหัสลูกค้า Express นี้มีอยู่แล้วในระบบ' });
    }
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.patch('/api/customers/:id', requireAuth, requireModule('sales_mes'), async (req, res) => {
  try {
    const b = req.body || {};
    const r = await query(
      `UPDATE customers
       SET express_code     = COALESCE($2, express_code),
           customer_name    = COALESCE($3, customer_name),
           tax_id           = COALESCE($4, tax_id),
           branch_name      = COALESCE($5, branch_name),
           address          = COALESCE($6, address),
           contact_name     = COALESCE($7, contact_name),
           phone            = COALESCE($8, phone),
           email            = COALESCE($9, email),
           sales_owner      = COALESCE($10, sales_owner),
           payment_term     = COALESCE($11, payment_term),
           credit_days      = COALESCE($12, credit_days),
           credit_limit_thb = COALESCE($13, credit_limit_thb),
           is_cash_only     = COALESCE($14, is_cash_only),
           status           = COALESCE($15, status),
           notes            = COALESCE($16, notes),
           updated_at       = NOW()
       WHERE customer_id = $1
       RETURNING *`,
      [
        req.params.id,
        b.express_code !== undefined ? String(b.express_code).trim() || null : null,
        b.customer_name !== undefined ? String(b.customer_name).trim() : null,
        b.tax_id !== undefined ? String(b.tax_id).trim() : null,
        b.branch_name !== undefined ? String(b.branch_name).trim() : null,
        b.address !== undefined ? String(b.address).trim() : null,
        b.contact_name !== undefined ? String(b.contact_name).trim() : null,
        b.phone !== undefined ? String(b.phone).trim() : null,
        b.email !== undefined ? String(b.email).trim() : null,
        b.sales_owner !== undefined ? String(b.sales_owner).trim() : null,
        b.payment_term !== undefined ? String(b.payment_term).trim().toUpperCase() : null,
        b.credit_days !== undefined ? Number(b.credit_days) : null,
        b.credit_limit_thb !== undefined ? Number(b.credit_limit_thb) : null,
        b.is_cash_only !== undefined ? Boolean(b.is_cash_only) : null,
        b.status !== undefined ? String(b.status).trim().toUpperCase() : null,
        b.notes !== undefined ? String(b.notes).trim() : null
      ]
    );
    if (!r.rows[0]) return res.status(404).json({ ok: false, error: 'ไม่พบข้อมูลลูกค้า' });
    res.json({ ok: true, customer: r.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ============================================================================
// 6. PRODUCTS, CORE MASTER, BOX MASTER & WAREHOUSES
// ============================================================================
app.get('/api/products', requireAuth, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const group = String(req.query.group || 'ALL').trim().toUpperCase();
    const limit = Math.min(Math.max(Number(req.query.limit || 60), 1), 1200);
    const offset = Math.max(Number(req.query.offset || 0), 0);

    const conditions = [];
    const params = [];
    if (q) {
      params.push(`%${q}%`);
      conditions.push(
        `(p.item_code ILIKE $${params.length} OR p.item_name ILIKE $${params.length} OR COALESCE(p.express_sku,'') ILIKE $${params.length} OR COALESCE(c.customer_name,'') ILIKE $${params.length})`
      );
    }
    if (group && group !== 'ALL') {
      params.push(group);
      conditions.push(`p.product_group = $${params.length}`);
    }
    const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRes = await query(
      `SELECT COUNT(*)::int AS total FROM products p LEFT JOIN customers c ON c.customer_id = p.customer_id ${whereSql}`,
      params
    );

    params.push(limit, offset);
    const listRes = await query(
      `SELECT p.product_id, p.item_code, p.express_sku, p.item_name, p.product_group,
              p.category_name, p.base_unit, p.rolls_per_carton, p.pack_info,
              p.net_film_weight_kg, p.core_weight_kg, p.gross_weight_kg,
              p.core_code, p.box_code, p.price_min_thb, p.price_std_thb,
              p.default_wh_code, p.is_active,
              c.customer_name, cm.express_sku AS core_express_sku, bm.express_sku AS box_express_sku
       FROM products p
       LEFT JOIN customers c ON c.customer_id = p.customer_id
       LEFT JOIN core_master cm ON cm.core_code = p.core_code
       LEFT JOIN box_master bm ON bm.box_code = p.box_code
       ${whereSql}
       ORDER BY p.item_code ASC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    res.json({
      ok: true,
      total: countRes.rows[0]?.total || 0,
      count: listRes.rows.length,
      items: listRes.rows
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/master/warehouses', requireAuth, async (_req, res) => {
  try {
    const r = await query('SELECT * FROM warehouses ORDER BY warehouse_code ASC');
    res.json({ ok: true, items: r.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/master/cores', requireAuth, async (_req, res) => {
  try {
    const r = await query('SELECT * FROM core_master ORDER BY diameter_inch ASC, weight_kg ASC, core_code ASC');
    res.json({ ok: true, items: r.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/master/boxes', requireAuth, async (_req, res) => {
  try {
    const r = await query('SELECT * FROM box_master ORDER BY box_code ASC');
    res.json({ ok: true, items: r.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ============================================================================
// 7. WMS & FINANCE LIVE VIEWS (Protected by Unified Auth + RBAC)
// ============================================================================
app.get('/api/wms/availability', requireAuth, requireModule('wms'), async (req, res) => {
  try {
    const wh = String(req.query.warehouse || '').trim().toUpperCase();
    const params = [];
    let sql = 'SELECT * FROM v_wms_stock_availability';
    if (wh && wh !== 'ALL') {
      params.push(wh);
      sql += ' WHERE warehouse_code = $1';
    }
    sql += ' ORDER BY warehouse_code, item_code LIMIT 500';
    const r = await query(sql, params);
    res.json({ ok: true, count: r.rows.length, items: r.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/finance/ar-aging', requireAuth, requireModule('costing_finance'), async (_req, res) => {
  try {
    const r = await query(
      `SELECT * FROM v_ar_aging
       WHERE total_outstanding_thb <> 0 OR is_cash_only = TRUE
       ORDER BY total_outstanding_thb DESC LIMIT 200`
    );
    res.json({ ok: true, count: r.rows.length, items: r.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/finance/cashflow', requireAuth, requireModule('costing_finance'), async (_req, res) => {
  try {
    const r = await query('SELECT * FROM v_cashflow_forecast_summary');
    res.json({ ok: true, buckets: r.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ============================================================================
// 8. EXPRESS LOCAL SYNC AGENT INGESTION (HTTPS + Timing-Safe Key + HMAC + DDNS IP)
// ============================================================================
function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (!bufA.length || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function recordSyncAuditLog(routeName, sourceIp, rowsReceived, rowsApplied, hmacVerified, status, errMsg, durationMs) {
  try {
    await syncQuery(
      `INSERT INTO express_sync_logs (sync_route, source_ip, rows_received, rows_applied, hmac_verified, status, error_message, duration_ms)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        String(routeName || '').slice(0, 80),
        String(sourceIp || '').slice(0, 64) || null,
        Math.max(0, Number(rowsReceived || 0)),
        Math.max(0, Number(rowsApplied || 0)),
        Boolean(hmacVerified),
        String(status || 'SUCCESS').slice(0, 24),
        errMsg ? String(errMsg).slice(0, 1000) : null,
        Math.max(0, Math.round(Number(durationMs || 0)))
      ]
    );
  } catch (logErr) {
    console.warn('[ExpressSyncLog] write skipped:', logErr.message);
  }
}

async function requireExpressSyncAuth(req, res, next) {
  const startMs = Date.now();
  const clientIp = getClientIp(req);
  const routeName = req.path || '/api/express-sync';
  try {
    const isProd = Boolean(process.env.K_SERVICE || process.env.NODE_ENV === 'production');
    const isHttps = req.secure || String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https';
    const isLocal = clientIp === '127.0.0.1' || clientIp === '::1';
    if (isProd && !isLocal && !isHttps) {
      await recordSyncAuditLog(routeName, clientIp, 0, 0, false, 'BLOCKED_HTTP', 'HTTPS required', Date.now() - startMs);
      return res.status(403).json({ ok: false, error: 'HTTPS is required for Express Sync' });
    }

    const expectedKey = String(process.env.SYNC_API_KEY || '');
    const apiKey = String(req.headers['x-sync-key'] || '');
    if (!expectedKey || !timingSafeEqualStr(apiKey, expectedKey)) {
      await recordSyncAuditLog(routeName, clientIp, 0, 0, false, 'UNAUTHORIZED_KEY', 'Invalid sync key', Date.now() - startMs);
      return res.status(401).json({ ok: false, error: 'Unauthorized sync key' });
    }

    // Optional IP / DDNS whitelist for Express Sync Agent (recommended for Dynamic Wi-Fi DDNS or Static IP)
    let syncAllowedIps = String(process.env.EXPRESS_SYNC_ALLOWED_IPS || '').trim();
    if (!syncAllowedIps && process.env.EXPRESS_SYNC_USE_FACTORY_GEOFENCE === 'true') {
      const secCfg = await getSecuritySettings();
      if (secCfg.ip_geofence_enabled) syncAllowedIps = secCfg.allowed_factory_ips;
    }
    if (syncAllowedIps && !(await isIpAllowedWithDdns(clientIp, syncAllowedIps))) {
      await recordSyncAuditLog(routeName, clientIp, 0, 0, false, 'BLOCKED_IP', `IP not in whitelist: ${clientIp}`, Date.now() - startMs);
      return res.status(403).json({ ok: false, error: `Express Sync IP not allowed (${clientIp || 'unknown'})` });
    }

    // Verify HMAC-SHA256 timestamp signature when provided or required
    const requireHmac = process.env.EXPRESS_SYNC_REQUIRE_HMAC === 'true';
    const sig = String(req.headers['x-sync-sig'] || '').trim().toLowerCase();
    const tsStr = String(req.headers['x-sync-ts'] || '').trim();
    let hmacVerified = false;
    if (requireHmac || sig) {
      const ts = Number(tsStr);
      const maxSkewMs = Math.max(300000, Number(process.env.EXPRESS_SYNC_MAX_SKEW_MS || 1800000));
      if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > maxSkewMs) {
        await recordSyncAuditLog(routeName, clientIp, 0, 0, false, 'INVALID_TS', 'Sync timestamp missing or expired (>30m)', Date.now() - startMs);
        return res.status(401).json({ ok: false, error: 'Sync signature timestamp expired or invalid' });
      }
      const rawText = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body || {});
      const expectedSig = crypto.createHmac('sha256', expectedKey).update(`${tsStr}.${rawText}`).digest('hex');
      if (!timingSafeEqualStr(sig, expectedSig)) {
        await recordSyncAuditLog(routeName, clientIp, 0, 0, false, 'INVALID_HMAC', 'HMAC signature mismatch', Date.now() - startMs);
        return res.status(401).json({ ok: false, error: 'Invalid HMAC signature' });
      }
      hmacVerified = true;
    }

    req.syncAuthMeta = { ip: clientIp, hmacVerified, startMs };
    return next();
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}

app.post('/api/express-sync/stock', requireExpressSyncAuth, async (req, res) => {
  const { ip, hmacVerified, startMs } = req.syncAuthMeta || { ip: getClientIp(req), hmacVerified: false, startMs: Date.now() };
  const rawItems = Array.isArray(req.body && req.body.items) ? req.body.items : [];
  try {
    const dedupMap = new Map();
    for (const it of rawItems) {
      const expressSkuRaw = String(it.express_sku || it.expressSku || it.STKCOD || '').trim();
      const skuNorm = expressSkuRaw.replace(/-+$/, '').toUpperCase();
      const wh = String(it.warehouse_code || it.warehouseCode || 'WH-01').trim().toUpperCase();
      if (!skuNorm) continue;
      dedupMap.set(`${skuNorm}|${wh}`, {
        skuNorm,
        express_sku: expressSkuRaw || skuNorm,
        name: String(it.name || it.expressName || '').trim(),
        unit: String(it.unit || '').trim(),
        warehouse_code: wh,
        wh,
        qty: Number(it.qty || 0) || 0,
        avg_cost: Number(it.avg_cost || it.avgCost || 0) || 0,
        avgCost: Number(it.avg_cost || it.avgCost || 0) || 0
      });
    }
    const rows = Array.from(dedupMap.values());
    if (rows.length > 0) {
      await syncQuery(
        `INSERT INTO express_stock_snapshots (express_sku_norm, warehouse_code, express_qty, express_avg_cost, synced_at)
         SELECT * FROM UNNEST($1::varchar[], $2::varchar[], $3::numeric[], $4::numeric[], ARRAY_FILL(NOW(), ARRAY[$5::int]))
         ON CONFLICT (express_sku_norm, warehouse_code)
         DO UPDATE SET express_qty = EXCLUDED.express_qty,
                       express_avg_cost = EXCLUDED.express_avg_cost,
                       synced_at = NOW()`,
        [
          rows.map(r => r.skuNorm),
          rows.map(r => r.wh),
          rows.map(r => r.qty),
          rows.map(r => r.avgCost),
          rows.length
        ]
      );
    }
    let imsSync = null;
    if (rows.length > 0) {
      const imsEngine = getEngine('ims');
      if (imsEngine) {
        const sourceTag = String((req.body && req.body.source) || 'EXPRESS_STMAS_DBF').trim();
        imsSync = await imsEngine.runFunction('syncExpressStockSnapshotsBatch_', [rows, sourceTag]);
      }
    }
    await recordSyncAuditLog('/api/express-sync/stock', ip, rawItems.length, rows.length, hmacVerified, 'SUCCESS', null, Date.now() - startMs);
    res.json({ ok: true, upserted: rows.length, hmacVerified, imsSync });
  } catch (err) {
    await recordSyncAuditLog('/api/express-sync/stock', ip, rawItems.length, 0, hmacVerified, 'ERROR', err.message, Date.now() - startMs);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 8B. EXPRESS ARMAS.DBF CUSTOMER MASTER SYNC (Updates Neon `customers` via Batch UNNEST + Production `Customers` sheet)
app.post('/api/express-sync/customers', requireExpressSyncAuth, async (req, res) => {
  const { ip, hmacVerified, startMs } = req.syncAuthMeta || { ip: getClientIp(req), hmacVerified: false, startMs: Date.now() };
  const rawItems = Array.isArray(req.body && req.body.items) ? req.body.items : [];
  try {
    const sourceTag = String((req.body && req.body.source) || 'EXPRESS_SYNC').trim() || 'EXPRESS_SYNC';
    const dedupMap = new Map();
    for (const it of rawItems) {
      const rawCode = String(it.express_code || it.ExpressCode || it.CUSCOD || '').trim();
      const expCode = /^\d{1,4}$/.test(rawCode) ? rawCode.padStart(4, '0') : rawCode;
      const name = String(it.customer_name || it.CustomerName || it.CUSNAM || '').trim();
      if (!expCode || !name) continue;
      const creditDaysRaw = Number(it.credit_days ?? it.CreditTermDays ?? it.PAYTRM ?? 30);
      const creditDays = isNaN(creditDaysRaw) ? 0 : Math.max(0, Math.round(creditDaysRaw));
      const status = String(it.status || it.Status || 'ACTIVE').trim().toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
      dedupMap.set(expCode, {
        expCode,
        name,
        taxId: String(it.tax_id || it.TaxID || it.TAXID || '').trim() || null,
        address: String(it.address || it.BillingAddress || it.ADDR01 || '').trim() || null,
        contact: String(it.contact_name || it.ContactPerson || it.CONTACT || '').trim() || null,
        phone: String(it.phone || it.Phone || it.TELNUM || '').trim() || null,
        email: String(it.email || it.Email || '').trim() || null,
        salesOwner: String(it.sales_owner || it.SalesCode || it.SLMCOD || '').trim() || null,
        payTerm: creditDays === 0 ? 'CASH' : 'CREDIT',
        creditDays,
        creditLimit: Number(it.credit_limit_thb ?? it.CreditLimit ?? it.CRLINE ?? 0) || 0,
        billSched: String(it.billing_schedule || it.BillingNote || '').trim() || null,
        paySched: String(it.payment_schedule || it.PaymentCondition || '').trim() || null,
        status
      });
    }
    const rows = Array.from(dedupMap.values());
    if (rows.length > 0) {
      await syncQuery(
        `INSERT INTO customers (
           express_code, customer_name, tax_id, address, contact_name, phone, email,
           sales_owner, payment_term, credit_days, credit_limit_thb, billing_schedule,
           payment_schedule, status
         )
         SELECT * FROM UNNEST(
           $1::varchar[], $2::varchar[], $3::varchar[], $4::text[], $5::varchar[], $6::varchar[], $7::varchar[],
           $8::varchar[], $9::varchar[], $10::int[], $11::numeric[], $12::text[], $13::text[], $14::varchar[]
         )
         ON CONFLICT (express_code) DO UPDATE SET
           customer_name = EXCLUDED.customer_name,
           tax_id = COALESCE(EXCLUDED.tax_id, customers.tax_id),
           address = COALESCE(EXCLUDED.address, customers.address),
           contact_name = COALESCE(EXCLUDED.contact_name, customers.contact_name),
           phone = COALESCE(EXCLUDED.phone, customers.phone),
           email = COALESCE(EXCLUDED.email, customers.email),
           sales_owner = COALESCE(EXCLUDED.sales_owner, customers.sales_owner),
           credit_days = EXCLUDED.credit_days,
           credit_limit_thb = EXCLUDED.credit_limit_thb,
           billing_schedule = COALESCE(EXCLUDED.billing_schedule, customers.billing_schedule),
           payment_schedule = COALESCE(EXCLUDED.payment_schedule, customers.payment_schedule),
           status = EXCLUDED.status,
           updated_at = NOW()`,
        [
          rows.map(r => r.expCode),
          rows.map(r => r.name),
          rows.map(r => r.taxId),
          rows.map(r => r.address),
          rows.map(r => r.contact),
          rows.map(r => r.phone),
          rows.map(r => r.email),
          rows.map(r => r.salesOwner),
          rows.map(r => r.payTerm),
          rows.map(r => r.creditDays),
          rows.map(r => r.creditLimit),
          rows.map(r => r.billSched),
          rows.map(r => r.paySched),
          rows.map(r => r.status)
        ]
      );
    }

    let prodSync = null;
    if (rows.length > 0) {
      const prodEngine = getEngine('prod');
      if (prodEngine) {
        prodSync = await prodEngine.runFunction('syncExpressCustomersBatch_', [rawItems, sourceTag]);
      }
    }
    await recordSyncAuditLog('/api/express-sync/customers', ip, rawItems.length, rows.length, hmacVerified, 'SUCCESS', null, Date.now() - startMs);
    res.json({ ok: true, upserted: rows.length, hmacVerified, prodSync });
  } catch (err) {
    await recordSyncAuditLog('/api/express-sync/customers', ip, rawItems.length, 0, hmacVerified, 'ERROR', err.message, Date.now() - startMs);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 8C. EXPRESS ARTRN.DBF AR INVOICES SYNC (Route 1: Updates Neon `ar_invoices` + Prod `ExpressARInvoices`)
app.post('/api/express-sync/ar-invoices', requireExpressSyncAuth, async (req, res) => {
  const { ip, hmacVerified, startMs } = req.syncAuthMeta || { ip: getClientIp(req), hmacVerified: false, startMs: Date.now() };
  const rawItems = Array.isArray(req.body && req.body.items) ? req.body.items : [];
  try {
    const sourceTag = String((req.body && req.body.source) || 'EXPRESS_ARTRN_DBF').trim() || 'EXPRESS_ARTRN_DBF';
    const dedupMap = new Map();
    for (const it of rawItems) {
      const docNo = String(it.express_doc_no || it.InvoiceNo || it.DOCNUM || '').trim();
      const rawCust = String(it.express_cust_code || it.ExpressCode || it.CUSCOD || '').trim();
      if (!docNo || !rawCust) continue;
      const expCustCode = /^\d{1,4}$/.test(rawCust) ? rawCust.padStart(4, '0') : rawCust;
      const docType = String(it.doc_type || it.DocType || it.RECTYP || 'IV').trim().slice(0, 10).toUpperCase() || 'IV';
      const invDate = /^\d{4}-\d{2}-\d{2}$/.test(String(it.invoice_date || it.InvoiceDate || '')) ? String(it.invoice_date || it.InvoiceDate) : null;
      const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(it.due_date || it.DueDate || '')) ? String(it.due_date || it.DueDate) : invDate;
      const totalAmt = Number(it.total_amount_thb ?? it.TotalAmount ?? it.NETAMT ?? 0) || 0;
      const rawOut = it.outstanding_thb ?? it.OutstandingAmount ?? it.REMAMT;
      const outAmt = (rawOut !== undefined && rawOut !== '')
        ? Math.max(0, Number(rawOut) || 0)
        : Math.max(0, totalAmt - (Number(it.paid_amount_thb ?? 0) || 0));
      const paidAmt = Number((it.paid_amount_thb !== undefined && it.paid_amount_thb !== '') ? it.paid_amount_thb : Math.max(0, totalAmt - outAmt)) || 0;
      const effectivePaidAmt = outAmt >= 0 && totalAmt >= outAmt ? Number((totalAmt - outAmt).toFixed(2)) : Number(paidAmt.toFixed(2));
      const rawSt = String(it.doc_status || it.Status || '').trim().toUpperCase();
      const docStatus = rawSt === 'VOID' ? 'VOID' : (outAmt <= 0.009 ? 'PAID' : (rawSt === 'PARTIAL' || effectivePaidAmt > 0.009 ? 'PARTIAL' : 'OPEN'));
      dedupMap.set(docNo, {
        docNo,
        docType,
        expCustCode,
        invDate,
        dueDate,
        totalAmt: Number(totalAmt.toFixed(2)),
        paidAmt: effectivePaidAmt,
        outAmt: Number(outAmt.toFixed(2)),
        refSo: String(it.reference_so || it.ReferenceSO || '').trim(),
        docStatus
      });
    }
    const rows = Array.from(dedupMap.values());
    if (rows.length > 0) {
      await syncQuery(
        `INSERT INTO ar_invoices (
           express_doc_no, doc_type, customer_id, express_cust_code,
           invoice_date, due_date, total_amount_thb, paid_amount_thb,
           doc_status, synced_at
         )
         SELECT
           u.doc_no, u.doc_type, c.customer_id, u.exp_cust_code,
           u.inv_date, u.due_date, u.total_amt, u.paid_amt,
           u.doc_status, NOW()
         FROM UNNEST(
           $1::varchar[], $2::varchar[], $3::varchar[], $4::date[], $5::date[],
           $6::numeric[], $7::numeric[], $8::varchar[]
         ) AS u(doc_no, doc_type, exp_cust_code, inv_date, due_date, total_amt, paid_amt, doc_status)
         LEFT JOIN customers c ON c.express_code = u.exp_cust_code
         ON CONFLICT (express_doc_no) DO UPDATE SET
           doc_type = EXCLUDED.doc_type,
           customer_id = COALESCE(EXCLUDED.customer_id, ar_invoices.customer_id),
           express_cust_code = EXCLUDED.express_cust_code,
           invoice_date = COALESCE(EXCLUDED.invoice_date, ar_invoices.invoice_date),
           due_date = COALESCE(EXCLUDED.due_date, ar_invoices.due_date),
           total_amount_thb = EXCLUDED.total_amount_thb,
           paid_amount_thb = EXCLUDED.paid_amount_thb,
           doc_status = EXCLUDED.doc_status,
           synced_at = NOW()`,
        [
          rows.map(r => r.docNo),
          rows.map(r => r.docType),
          rows.map(r => r.expCustCode),
          rows.map(r => r.invDate),
          rows.map(r => r.dueDate),
          rows.map(r => r.totalAmt),
          rows.map(r => r.paidAmt),
          rows.map(r => r.docStatus)
        ]
      );
    }

    let prodSync = null;
    if (rows.length > 0) {
      const prodEngine = getEngine('prod');
      if (prodEngine) {
        prodSync = await prodEngine.runFunction('syncExpressARInvoicesBatch_', [rows, sourceTag]);
      }
    }
    await recordSyncAuditLog('/api/express-sync/ar-invoices', ip, rawItems.length, rows.length, hmacVerified, 'SUCCESS', null, Date.now() - startMs);
    res.json({ ok: true, upserted: rows.length, hmacVerified, prodSync });
  } catch (err) {
    await recordSyncAuditLog('/api/express-sync/ar-invoices', ip, rawItems.length, 0, hmacVerified, 'ERROR', err.message, Date.now() - startMs);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 8C2. EXPRESS ARBIL.DBF + ARTRN.DBF BILLING NOTES SYNC (Detects single & multi-invoice Billing Notes BI...)
app.post('/api/express-sync/billing-notes', requireExpressSyncAuth, async (req, res) => {
  const { ip, hmacVerified, startMs } = req.syncAuthMeta || { ip: getClientIp(req), hmacVerified: false, startMs: Date.now() };
  const rawItems = Array.isArray(req.body && req.body.items) ? req.body.items : [];
  try {
    const sourceTag = String((req.body && req.body.source) || 'EXPRESS_ARBIL_DBF').trim() || 'EXPRESS_ARBIL_DBF';
    let prodSync = null;
    if (rawItems.length > 0) {
      const prodEngine = getEngine('prod');
      if (prodEngine) {
        prodSync = await prodEngine.runFunction('syncExpressBillingNotesBatch_', [rawItems, sourceTag]);
      }
    }
    const applied = prodSync ? Number((prodSync.inserted || 0) + (prodSync.updated || 0)) : 0;
    await recordSyncAuditLog('/api/express-sync/billing-notes', ip, rawItems.length, applied, hmacVerified, 'SUCCESS', null, Date.now() - startMs);
    res.json({ ok: true, received: rawItems.length, hmacVerified, prodSync });
  } catch (err) {
    await recordSyncAuditLog('/api/express-sync/billing-notes', ip, rawItems.length, 0, hmacVerified, 'ERROR', err.message, Date.now() - startMs);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 8D. EXPRESS POPRN.DBF PURCHASE ORDER SYNC (Route 2: IMS Incoming Plan + Pending SKU Mapping Guardrail)
app.post('/api/express-sync/po', requireExpressSyncAuth, async (req, res) => {
  const { ip, hmacVerified, startMs } = req.syncAuthMeta || { ip: getClientIp(req), hmacVerified: false, startMs: Date.now() };
  const rawItems = Array.isArray(req.body && req.body.items) ? req.body.items : [];
  try {
    const sourceTag = String((req.body && req.body.source) || 'EXPRESS_POPRN_DBF').trim() || 'EXPRESS_POPRN_DBF';
    let imsSync = null;
    if (rawItems.length > 0) {
      const imsEngine = getEngine('ims');
      if (imsEngine) {
        imsSync = await imsEngine.runFunction('syncExpressPOsBatch_', [rawItems, sourceTag]);
      }
    }
    const applied = imsSync ? (Number(imsSync.imported ?? imsSync.createdCount ?? 0) + Number(imsSync.deferred ?? imsSync.deferredCount ?? 0)) : 0;
    await recordSyncAuditLog('/api/express-sync/po', ip, rawItems.length, applied, hmacVerified, 'SUCCESS', null, Date.now() - startMs);
    res.json({ ok: true, received: rawItems.length, hmacVerified, imsSync });
  } catch (err) {
    await recordSyncAuditLog('/api/express-sync/po', ip, rawItems.length, 0, hmacVerified, 'ERROR', err.message, Date.now() - startMs);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 8E. EXPRESS APTRN / RR PURCHASE BILL RECEIPT SYNC (Route 2: 3-Way Matching PO <-> GR <-> Accounting Bill)
app.post('/api/express-sync/ap-receipts', requireExpressSyncAuth, async (req, res) => {
  const { ip, hmacVerified, startMs } = req.syncAuthMeta || { ip: getClientIp(req), hmacVerified: false, startMs: Date.now() };
  const rawItems = Array.isArray(req.body && req.body.items) ? req.body.items : [];
  try {
    const sourceTag = String((req.body && req.body.source) || 'EXPRESS_AP_DBF').trim() || 'EXPRESS_AP_DBF';
    let imsSync = null;
    if (rawItems.length > 0) {
      const imsEngine = getEngine('ims');
      if (imsEngine) {
        imsSync = await imsEngine.runFunction('syncExpressAPReceiptsBatch_', [rawItems, sourceTag]);
      }
    }
    const applied = imsSync ? Number(imsSync.synced ?? imsSync.totalParsed ?? 0) : 0;
    await recordSyncAuditLog('/api/express-sync/ap-receipts', ip, rawItems.length, applied, hmacVerified, 'SUCCESS', null, Date.now() - startMs);
    res.json({ ok: true, received: rawItems.length, hmacVerified, imsSync });
  } catch (err) {
    await recordSyncAuditLog('/api/express-sync/ap-receipts', ip, rawItems.length, 0, hmacVerified, 'ERROR', err.message, Date.now() - startMs);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 8E2. EXPRESS APMAS.DBF SUPPLIERS MASTER SYNC (Route 2: Populates IMS `Suppliers` with Address, Phone, TaxId, CreditDays)
app.post('/api/express-sync/suppliers', requireExpressSyncAuth, async (req, res) => {
  const { ip, hmacVerified, startMs } = req.syncAuthMeta || { ip: getClientIp(req), hmacVerified: false, startMs: Date.now() };
  const rawItems = Array.isArray(req.body && req.body.items) ? req.body.items : [];
  try {
    const sourceTag = String((req.body && req.body.source) || 'EXPRESS_APMAS_DBF').trim() || 'EXPRESS_APMAS_DBF';
    let imsSync = null;
    if (rawItems.length > 0) {
      const imsEngine = getEngine('ims');
      if (imsEngine) {
        imsSync = await imsEngine.runFunction('syncExpressSuppliersBatch_', [rawItems, sourceTag]);
      }
    }
    const applied = imsSync ? Number((imsSync.inserted || 0) + (imsSync.updated || 0)) : 0;
    await recordSyncAuditLog('/api/express-sync/suppliers', ip, rawItems.length, applied, hmacVerified, 'SUCCESS', null, Date.now() - startMs);
    res.json({ ok: true, received: rawItems.length, hmacVerified, imsSync });
  } catch (err) {
    await recordSyncAuditLog('/api/express-sync/suppliers', ip, rawItems.length, 0, hmacVerified, 'ERROR', err.message, Date.now() - startMs);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Sync Express Dead Stock / Slow-Moving snapshot (STLOC.DBF + STMAS.DBF + STCRD.DBF) into IMS
app.post('/api/express-sync/dead-stock', requireExpressSyncAuth, async (req, res) => {
  const { ip, hmacVerified, startMs } = req.syncAuthMeta || { ip: getClientIp(req), hmacVerified: false, startMs: Date.now() };
  const rawItems = Array.isArray(req.body && req.body.items) ? req.body.items : [];
  try {
    const sourceTag = String((req.body && req.body.source) || 'EXPRESS_STCRD_STLOC').trim() || 'EXPRESS_STCRD_STLOC';
    let imsSync = null;
    if (rawItems.length > 0) {
      const imsEngine = getEngine('ims');
      if (imsEngine) {
        imsSync = await imsEngine.runFunction('syncExpressDeadStockBatch_', [rawItems, sourceTag]);
      }
    }
    const applied = imsSync ? Number(imsSync.saved || 0) : 0;
    await recordSyncAuditLog('/api/express-sync/dead-stock', ip, rawItems.length, applied, hmacVerified, 'SUCCESS', null, Date.now() - startMs);
    res.json({ ok: true, received: rawItems.length, hmacVerified, imsSync });
  } catch (err) {
    await recordSyncAuditLog('/api/express-sync/dead-stock', ip, rawItems.length, 0, hmacVerified, 'ERROR', err.message, Date.now() - startMs);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Sync Express Daily Sales Invoices (ARTRN + STCRD -> Supply & Film) into IMS Dispatch Queue
app.post('/api/express-sync/ims-sales-dispatch', requireExpressSyncAuth, async (req, res) => {
  const { ip, hmacVerified, startMs } = req.syncAuthMeta || { ip: getClientIp(req), hmacVerified: false, startMs: Date.now() };
  const rawItems = Array.isArray(req.body && req.body.items) ? req.body.items : [];
  try {
    const sourceTag = String((req.body && req.body.source) || 'EXPRESS_ARTRN_STCRD_IMS').trim() || 'EXPRESS_ARTRN_STCRD_IMS';
    let imsSync = null;
    if (rawItems.length > 0) {
      const imsEngine = getEngine('ims');
      if (imsEngine) {
        imsSync = await imsEngine.runFunction('syncExpressSalesDispatchBatch_', [rawItems, sourceTag]);
      }
    }
    const applied = imsSync ? Number((imsSync.inserted || 0) + (imsSync.updated || 0)) : 0;
    await recordSyncAuditLog('/api/express-sync/ims-sales-dispatch', ip, rawItems.length, applied, hmacVerified, 'SUCCESS', null, Date.now() - startMs);
    res.json({ ok: true, received: rawItems.length, hmacVerified, imsSync });
  } catch (err) {
    await recordSyncAuditLog('/api/express-sync/ims-sales-dispatch', ip, rawItems.length, 0, hmacVerified, 'ERROR', err.message, Date.now() - startMs);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Sync STTRN.DBF internal material issues (PD*) into Costing App (with 3-Layer Cost Spike Guardrail)
app.post('/api/express-sync/material-issues', requireExpressSyncAuth, async (req, res) => {
  const { ip, hmacVerified, startMs } = req.syncAuthMeta || { ip: getClientIp(req), hmacVerified: false, startMs: Date.now() };
  const rawItems = Array.isArray(req.body && req.body.items) ? req.body.items : [];
  try {
    const sourceTag = String((req.body && req.body.source) || 'EXPRESS_STTRN_DBF').trim() || 'EXPRESS_STTRN_DBF';
    let costSync = null;
    if (rawItems.length > 0) {
      const costEngine = getEngine('cost');
      if (costEngine) {
        costSync = await costEngine.runFunction('syncExpressMaterialIssuesBatch_', [rawItems, sourceTag]);
      }
    }
    const applied = costSync ? Number(costSync.synced || 0) : 0;
    await recordSyncAuditLog('/api/express-sync/material-issues', ip, rawItems.length, applied, hmacVerified, 'SUCCESS', null, Date.now() - startMs);
    res.json({ ok: true, received: rawItems.length, hmacVerified, costSync });
  } catch (err) {
    await recordSyncAuditLog('/api/express-sync/material-issues', ip, rawItems.length, 0, hmacVerified, 'ERROR', err.message, Date.now() - startMs);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Sync ARTRN.DBF + STCRD.DBF sales summary (IV* / 773 equivalent) into Costing unmatched_sales_queue
app.post('/api/express-sync/sales-summary', requireExpressSyncAuth, async (req, res) => {
  const { ip, hmacVerified, startMs } = req.syncAuthMeta || { ip: getClientIp(req), hmacVerified: false, startMs: Date.now() };
  const rawItems = Array.isArray(req.body && req.body.items) ? req.body.items : [];
  try {
    const sourceTag = String((req.body && req.body.source) || 'EXPRESS_ARTRN_DBF').trim() || 'EXPRESS_ARTRN_DBF';
    let costSync = null;
    if (rawItems.length > 0) {
      const costEngine = getEngine('cost');
      if (costEngine) {
        costSync = await costEngine.runFunction('syncExpressSalesInvoicesBatch_', [rawItems, sourceTag]);
      }
    }
    const applied = costSync ? Number(costSync.synced || 0) : 0;
    await recordSyncAuditLog('/api/express-sync/sales-summary', ip, rawItems.length, applied, hmacVerified, 'SUCCESS', null, Date.now() - startMs);
    res.json({ ok: true, received: rawItems.length, hmacVerified, costSync });
  } catch (err) {
    await recordSyncAuditLog('/api/express-sync/sales-summary', ip, rawItems.length, 0, hmacVerified, 'ERROR', err.message, Date.now() - startMs);
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/express-sync/status', requireAuth, requireModule('admin'), async (_req, res) => {
  try {
    const sqlRes = await query("SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active_cnt, MAX(updated_at) AS last_updated FROM customers");
    const arRes = await query("SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE doc_status IN ('OPEN','PARTIAL') AND outstanding_thb > 0)::int AS open_cnt, COALESCE(SUM(outstanding_thb) FILTER (WHERE doc_status IN ('OPEN','PARTIAL') AND outstanding_thb > 0), 0)::numeric(14,2) AS open_thb FROM ar_invoices").catch(() => ({ rows: [{ total: 0, open_cnt: 0, open_thb: 0 }] }));
    const prodSheetRes = await query("SELECT rows_json, updated_at FROM gas_sheets WHERE app_code = 'prod' AND sheet_name = 'Customers' LIMIT 1");
    const auditRes = await query("SELECT rows_json FROM gas_sheets WHERE app_code = 'prod' AND sheet_name = 'AuditLogs' LIMIT 1");
    const syncLogsRes = await query("SELECT sync_route, source_ip, rows_received, rows_applied, hmac_verified, status, error_message, duration_ms, created_at FROM express_sync_logs ORDER BY log_id DESC LIMIT 10").catch(() => ({ rows: [] }));
    const imsSnapCountRes = await query("SELECT COUNT(*)::int AS cnt FROM express_stock_snapshots").catch(() => ({ rows: [{ cnt: 0 }] }));
    const imsSheetsRes = await query("SELECT sheet_name, rows_json FROM gas_sheets WHERE app_code = 'ims' AND sheet_name IN ('PendingExpressMappings', 'ExpressAPReceipts', 'IncomingHeaders')").catch(() => ({ rows: [] }));
    const costSheetsRes = await query("SELECT sheet_name, rows_json FROM gas_sheets WHERE app_code = 'cost' AND sheet_name IN ('cost_spike_alerts', 'material_issues', 'unmatched_sales_queue')").catch(() => ({ rows: [] }));
    let pendingCostSpikesCnt = 0, costMaterialIssuesCnt = 0, costUnmatchedSalesCnt = 0;
    for (const cr of costSheetsRes.rows) {
      const rJson = Array.isArray(cr.rows_json) ? cr.rows_json : [];
      if (rJson.length <= 1) continue;
      if (cr.sheet_name === 'cost_spike_alerts') {
        const idxSt = (rJson[0] || []).indexOf('status');
        for (let i = 1; i < rJson.length; i++) {
          if (String((rJson[i] || [])[idxSt] || '').toUpperCase() === 'PENDING_REVIEW') pendingCostSpikesCnt++;
        }
      } else if (cr.sheet_name === 'material_issues') {
        costMaterialIssuesCnt = rJson.length - 1;
      } else if (cr.sheet_name === 'unmatched_sales_queue') {
        const idxSt = (rJson[0] || []).indexOf('status');
        for (let i = 1; i < rJson.length; i++) {
          if (String((rJson[i] || [])[idxSt] || '') !== 'Matched') costUnmatchedSalesCnt++;
        }
      }
    }
    let pendingMappingsCnt = 0, apReceiptsCnt = 0, imsIncomingPosCnt = 0;
    for (const sr of imsSheetsRes.rows) {
      const rJson = Array.isArray(sr.rows_json) ? sr.rows_json : [];
      if (rJson.length <= 1) continue;
      if (sr.sheet_name === 'PendingExpressMappings') {
        const idxSt = (rJson[0] || []).indexOf('Status');
        for (let i = 1; i < rJson.length; i++) {
          if (String((rJson[i] || [])[idxSt] || '').toUpperCase() === 'PENDING') pendingMappingsCnt++;
        }
      } else if (sr.sheet_name === 'ExpressAPReceipts') {
        apReceiptsCnt = rJson.length - 1;
      } else if (sr.sheet_name === 'IncomingHeaders') {
        imsIncomingPosCnt = rJson.length - 1;
      }
    }
    let prodTotal = 0, prodActive = 0, prodInactive = 0, prodWithExpress = 0;
    const rows = prodSheetRes.rows[0] && prodSheetRes.rows[0].rows_json;
    if (Array.isArray(rows) && rows.length > 1) {
      const hdr = rows[0] || [];
      const idxExp = hdr.indexOf('ExpressCode');
      const idxStatus = hdr.indexOf('Status');
      const idxAct = hdr.indexOf('IsActive');
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i] || [];
        if (!r.some(v => v !== '' && v !== null && v !== undefined)) continue;
        prodTotal++;
        const st = idxStatus >= 0 ? String(r[idxStatus] || 'ACTIVE').toUpperCase() : 'ACTIVE';
        const isAct = idxAct >= 0 ? (r[idxAct] !== false && String(r[idxAct]).toLowerCase() !== 'false') : true;
        if (st === 'INACTIVE' || !isAct) prodInactive++;
        else prodActive++;
        if (idxExp >= 0 && String(r[idxExp] || '').trim()) prodWithExpress++;
      }
    }
    const recentSyncs = [];
    const audRows = auditRes.rows[0] && auditRes.rows[0].rows_json;
    if (Array.isArray(audRows) && audRows.length > 1) {
      const hdr = audRows[0] || [];
      const idxTs = hdr.indexOf('Timestamp') >= 0 ? hdr.indexOf('Timestamp') : hdr.indexOf('CreatedAt');
      const idxAct = hdr.indexOf('Action');
      const idxDet = hdr.indexOf('Details');
      const idxBy = hdr.indexOf('Username');
      for (let i = audRows.length - 1; i >= 1 && recentSyncs.length < 5; i--) {
        const r = audRows[i] || [];
        if (idxAct >= 0 && String(r[idxAct] || '').toUpperCase() === 'IMPORT_EXPRESS') {
          recentSyncs.push({
            timestamp: idxTs >= 0 ? r[idxTs] : '',
            by: idxBy >= 0 ? r[idxBy] : '',
            details: idxDet >= 0 ? r[idxDet] : ''
          });
        }
      }
    }
    res.json({
      ok: true,
      syncKeyConfigured: Boolean(process.env.SYNC_API_KEY),
      hasDedicatedSyncRole,
      requireHmac: process.env.EXPRESS_SYNC_REQUIRE_HMAC === 'true',
      syncAllowedIpsConfigured: Boolean(process.env.EXPRESS_SYNC_ALLOWED_IPS),
      sql: sqlRes.rows[0] || { total: 0, active_cnt: 0, last_updated: null },
      arInvoices: arRes.rows[0] || { total: 0, open_cnt: 0, open_thb: 0 },
      imsSync: {
        stockSnapshots: Number(imsSnapCountRes.rows[0]?.cnt || 0),
        pendingMappings: pendingMappingsCnt,
        apReceipts: apReceiptsCnt,
        incomingPOs: imsIncomingPosCnt
      },
      costSync: {
        pendingCostSpikes: pendingCostSpikesCnt,
        materialIssues: costMaterialIssuesCnt,
        unmatchedSales: costUnmatchedSalesCnt
      },
      prod: {
        total: prodTotal,
        active: prodActive,
        inactive: prodInactive,
        withExpressCode: prodWithExpress,
        updatedAt: prodSheetRes.rows[0] ? prodSheetRes.rows[0].updated_at : null
      },
      recentSyncs,
      syncLogs: syncLogsRes.rows || []
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.use(phase2Router);
app.use(phase3Router);
app.use(gasAppsRouter);

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

ensureBootstrapAdmin().finally(() => {
  app.listen(PORT, () => {
    console.log(`[JSV-ERP] Unified Server listening on port ${PORT}`);
  });
});
