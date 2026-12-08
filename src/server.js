require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { query } = require('./db');

const app = express();
const PORT = Number(process.env.PORT || 8080);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

// 1. Health & Neon DB Verification
app.get('/health', async (_req, res) => {
  try {
    const r = await query(
      `SELECT NOW() AS server_time,
              (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS table_count,
              (SELECT COUNT(*) FROM warehouses) AS warehouse_count,
              (SELECT COUNT(*) FROM core_master) AS core_count`
    );
    res.json({ ok: true, service: 'jsv-erp', db: r.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 2. Real-Time 3-Bucket Stock Availability (Physical / Committed / Available / Diff vs Express)
app.get('/api/wms/availability', async (req, res) => {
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

// 3. AR Aging & Credit Gate Summary
app.get('/api/finance/ar-aging', async (_req, res) => {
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

// 4. Cash Flow Forecast (7 / 15 / 30 Days)
app.get('/api/finance/cashflow', async (_req, res) => {
  try {
    const r = await query('SELECT * FROM v_cashflow_forecast_summary');
    res.json({ ok: true, buckets: r.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 5. Express Local Sync Agent Ingestion (Read-Only STMAS Snapshot Upsert)
app.post('/api/express-sync/stock', async (req, res) => {
  try {
    const apiKey = String(req.headers['x-sync-key'] || '');
    if (!process.env.SYNC_API_KEY || apiKey !== process.env.SYNC_API_KEY) {
      return res.status(401).json({ ok: false, error: 'Unauthorized sync key' });
    }
    const items = Array.isArray(req.body && req.body.items) ? req.body.items : [];
    let upserted = 0;
    for (const it of items) {
      const skuNorm = String(it.express_sku || '').trim().replace(/-+$/, '').toUpperCase();
      const wh = String(it.warehouse_code || 'WH-01').trim().toUpperCase();
      if (!skuNorm) continue;
      await query(
        `INSERT INTO express_stock_snapshots (express_sku_norm, warehouse_code, express_qty, express_avg_cost, synced_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (express_sku_norm, warehouse_code)
         DO UPDATE SET express_qty = EXCLUDED.express_qty,
                       express_avg_cost = EXCLUDED.express_avg_cost,
                       synced_at = NOW()`,
        [skuNorm, wh, Number(it.qty || 0), Number(it.avg_cost || 0)]
      );
      upserted++;
    }
    res.json({ ok: true, upserted });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`[JSV-ERP] Listening on port ${PORT}`);
});
