const express = require('express');
const { pool, query } = require('../db');
const { requireAuth, requireModule } = require('../auth');

const router = express.Router();

function pad(n, len = 4) {
  return String(n).padStart(len, '0');
}

function yyyymm(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}${m}`;
}

function yymmdd(d = new Date()) {
  const y = String(d.getFullYear()).slice(-2);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

async function nextDocNo(client, table, col, prefix) {
  const likePattern = `${prefix}-%`;
  const r = await client.query(
    `SELECT ${col} AS doc_no FROM ${table} WHERE ${col} LIKE $1 ORDER BY ${col} DESC LIMIT 1`,
    [likePattern]
  );
  let nextNum = 1;
  if (r.rows[0]?.doc_no) {
    const parts = String(r.rows[0].doc_no).split('-');
    const last = Number(parts[parts.length - 1]);
    if (Number.isFinite(last) && last >= 1) nextNum = last + 1;
  }
  return `${prefix}-${pad(nextNum, 4)}`;
}

// ============================================================================
// 1. QUOTATIONS (ใบเสนอราคา + แปลงเป็น SO/JOB)
// ============================================================================
router.get('/api/sales/quotations', requireAuth, requireModule('sales_mes'), async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const status = String(req.query.status || 'ALL').trim().toUpperCase();
    const conditions = [];
    const params = [];
    if (q) {
      params.push(`%${q}%`);
      conditions.push(`(qt.quote_no ILIKE $${params.length} OR qt.customer_name ILIKE $${params.length})`);
    }
    if (status && status !== 'ALL') {
      params.push(status);
      conditions.push(`qt.status = $${params.length}`);
    }
    const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const r = await query(
      `SELECT qt.*,
              u.full_name AS sales_name,
              (SELECT COUNT(*)::int FROM quotation_items qi WHERE qi.quote_id = qt.quote_id) AS item_count
       FROM quotations qt
       LEFT JOIN users u ON u.user_id = qt.sales_user_id
       ${whereSql}
       ORDER BY qt.created_at DESC
       LIMIT 120`,
      params
    );
    res.json({ ok: true, items: r.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.get('/api/sales/quotations/:id', requireAuth, requireModule('sales_mes'), async (req, res) => {
  try {
    const qtRes = await query(
      `SELECT qt.*,
              c.express_code AS customer_code, c.tax_id, c.address AS customer_address,
              c.contact_name, c.phone AS customer_phone, c.email AS customer_email,
              u.full_name AS sales_name, u.phone AS sales_phone
       FROM quotations qt
       LEFT JOIN customers c ON c.customer_id = qt.customer_id
       LEFT JOIN users u ON u.user_id = qt.sales_user_id
       WHERE qt.quote_id = $1`,
      [req.params.id]
    );
    if (!qtRes.rows[0]) return res.status(404).json({ ok: false, error: 'ไม่พบใบเสนอราคา' });
    const itemsRes = await query(
      `SELECT qi.*, p.product_group, p.pack_info, p.core_code, p.box_code, p.rolls_per_carton
       FROM quotation_items qi
       LEFT JOIN products p ON p.product_id = qi.product_id
       WHERE qi.quote_id = $1
       ORDER BY qi.line_no ASC`,
      [req.params.id]
    );
    res.json({ ok: true, quotation: qtRes.rows[0], items: itemsRes.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.post('/api/sales/quotations', requireAuth, requireModule('sales_mes'), async (req, res) => {
  const client = await pool.connect();
  try {
    const b = req.body || {};
    const items = Array.isArray(b.items) ? b.items : [];
    const customerName = String(b.customer_name || '').trim();
    if (!customerName) return res.status(400).json({ ok: false, error: 'กรุณาเลือกลูกค้า' });
    if (!items.length) return res.status(400).json({ ok: false, error: 'กรุณาเพิ่มรายการสินค้าอย่างน้อย 1 รายการ' });

    await client.query('BEGIN');
    const quoteNo = await nextDocNo(client, 'quotations', 'quote_no', `QT-${yyyymm()}`);
    const quoteDate = b.quote_date || new Date().toISOString().slice(0, 10);
    const validUntil = b.valid_until || new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);

    let subtotal = 0;
    const normalizedItems = items.map((it, idx) => {
      const qty = Math.max(0.01, Number(it.quantity || 1));
      const price = Math.max(0, Number(it.unit_price_thb || 0));
      const disc = Math.max(0, Number(it.discount_thb || 0));
      const lineTotal = Math.max(0, Number((qty * price - disc).toFixed(2)));
      subtotal += lineTotal;
      return {
        line_no: idx + 1,
        product_id: it.product_id || null,
        item_code: String(it.item_code || '').trim() || null,
        item_name: String(it.item_name || '').trim() || 'สินค้า',
        quantity: qty,
        unit: String(it.unit || 'ม้วน').trim(),
        unit_price_thb: price,
        discount_thb: disc,
        line_total_thb: lineTotal,
        spec_notes: String(it.spec_notes || '').trim() || null
      };
    });

    const discount = Math.max(0, Number(b.discount_thb || 0));
    const taxable = Math.max(0, subtotal - discount);
    const includeVat = b.include_vat !== false;
    const vat = includeVat ? Number((taxable * 0.07).toFixed(2)) : 0;
    const grandTotal = Number((taxable + vat).toFixed(2));

    const qtRes = await client.query(
      `INSERT INTO quotations (
         quote_no, quote_date, valid_until, customer_id, customer_name,
         payment_term, credit_days, subtotal_thb, discount_thb, vat_thb,
         grand_total_thb, status, remarks, sales_user_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       RETURNING *`,
      [
        quoteNo, quoteDate, validUntil, b.customer_id || null, customerName,
        String(b.payment_term || 'CREDIT').toUpperCase(), Number(b.credit_days ?? 30),
        subtotal, discount, vat, grandTotal,
        String(b.status || 'DRAFT').toUpperCase(),
        String(b.remarks || '').trim() || null,
        req.user.user_id
      ]
    );
    const quoteId = qtRes.rows[0].quote_id;

    for (const it of normalizedItems) {
      await client.query(
        `INSERT INTO quotation_items (
           quote_id, line_no, product_id, item_code, item_name,
           quantity, unit, unit_price_thb, discount_thb, line_total_thb, spec_notes
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          quoteId, it.line_no, it.product_id, it.item_code, it.item_name,
          it.quantity, it.unit, it.unit_price_thb, it.discount_thb, it.line_total_thb, it.spec_notes
        ]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({ ok: true, quotation: qtRes.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    client.release();
  }
});

router.patch('/api/sales/quotations/:id', requireAuth, requireModule('sales_mes'), async (req, res) => {
  const client = await pool.connect();
  try {
    const b = req.body || {};
    await client.query('BEGIN');

    if (Array.isArray(b.items) && b.items.length > 0) {
      let subtotal = 0;
      const normalized = b.items.map((it, idx) => {
        const qty = Math.max(0.01, Number(it.quantity || 1));
        const price = Math.max(0, Number(it.unit_price_thb || 0));
        const disc = Math.max(0, Number(it.discount_thb || 0));
        const lineTotal = Math.max(0, Number((qty * price - disc).toFixed(2)));
        subtotal += lineTotal;
        return {
          line_no: idx + 1,
          product_id: it.product_id || null,
          item_code: String(it.item_code || '').trim() || null,
          item_name: String(it.item_name || '').trim() || 'สินค้า',
          quantity: qty,
          unit: String(it.unit || 'ม้วน').trim(),
          unit_price_thb: price,
          discount_thb: disc,
          line_total_thb: lineTotal,
          spec_notes: String(it.spec_notes || '').trim() || null
        };
      });
      const discount = Math.max(0, Number(b.discount_thb || 0));
      const taxable = Math.max(0, subtotal - discount);
      const vat = b.include_vat === false ? 0 : Number((taxable * 0.07).toFixed(2));
      const grandTotal = Number((taxable + vat).toFixed(2));

      await client.query('DELETE FROM quotation_items WHERE quote_id = $1', [req.params.id]);
      for (const it of normalized) {
        await client.query(
          `INSERT INTO quotation_items (
             quote_id, line_no, product_id, item_code, item_name,
             quantity, unit, unit_price_thb, discount_thb, line_total_thb, spec_notes
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [
            req.params.id, it.line_no, it.product_id, it.item_code, it.item_name,
            it.quantity, it.unit, it.unit_price_thb, it.discount_thb, it.line_total_thb, it.spec_notes
          ]
        );
      }

      const upd = await client.query(
        `UPDATE quotations
         SET customer_id     = COALESCE($2, customer_id),
             customer_name   = COALESCE($3, customer_name),
             payment_term    = COALESCE($4, payment_term),
             credit_days     = COALESCE($5, credit_days),
             subtotal_thb    = $6,
             discount_thb    = $7,
             vat_thb         = $8,
             grand_total_thb = $9,
             status          = COALESCE($10, status),
             remarks         = COALESCE($11, remarks),
             valid_until     = COALESCE($12, valid_until),
             updated_at      = NOW()
         WHERE quote_id = $1
         RETURNING *`,
        [
          req.params.id, b.customer_id || null, b.customer_name || null,
          b.payment_term || null, b.credit_days !== undefined ? Number(b.credit_days) : null,
          subtotal, discount, vat, grandTotal,
          b.status ? String(b.status).toUpperCase() : null,
          b.remarks !== undefined ? String(b.remarks) : null,
          b.valid_until || null
        ]
      );
      await client.query('COMMIT');
      return res.json({ ok: true, quotation: upd.rows[0] });
    }

    // Status-only or header update
    const upd = await client.query(
      `UPDATE quotations
       SET status = COALESCE($2, status),
           remarks = COALESCE($3, remarks),
           updated_at = NOW()
       WHERE quote_id = $1
       RETURNING *`,
      [req.params.id, b.status ? String(b.status).toUpperCase() : null, b.remarks ?? null]
    );
    if (!upd.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ ok: false, error: 'ไม่พบใบเสนอราคา' });
    }
    await client.query('COMMIT');
    res.json({ ok: true, quotation: upd.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    client.release();
  }
});

// Convert Quotation -> Sales Order + Production Jobs in 1 atomic transaction
router.post('/api/sales/quotations/:id/convert-to-jobs', requireAuth, requireModule('sales_mes'), async (req, res) => {
  const client = await pool.connect();
  try {
    const dueDate = req.body?.due_date || new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    const customerPo = String(req.body?.customer_po || '').trim() || null;

    await client.query('BEGIN');
    const qtRes = await client.query('SELECT * FROM quotations WHERE quote_id = $1 FOR UPDATE', [req.params.id]);
    const qt = qtRes.rows[0];
    if (!qt) {
      await client.query('ROLLBACK');
      return res.status(404).json({ ok: false, error: 'ไม่พบใบเสนอราคา' });
    }
    const itemsRes = await client.query(
      `SELECT qi.*, p.core_code, p.box_code, p.core_weight_kg, p.net_film_weight_kg,
              p.rolls_per_carton, p.product_group
       FROM quotation_items qi
       LEFT JOIN products p ON p.product_id = qi.product_id
       WHERE qi.quote_id = $1
       ORDER BY qi.line_no ASC`,
      [qt.quote_id]
    );
    if (!itemsRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(400).json({ ok: false, error: 'ใบเสนอราคานี้ไม่มีรายการสินค้า' });
    }

    const soNo = await nextDocNo(client, 'sales_orders', 'so_no', `SO-${yyyymm()}`);
    const soRes = await client.query(
      `INSERT INTO sales_orders (
         so_no, delivery_date, customer_id, customer_name, customer_po, quote_id,
         payment_term, credit_days, total_amount_thb, remarks, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [
        soNo, dueDate, qt.customer_id, qt.customer_name, customerPo, qt.quote_id,
        qt.payment_term, qt.credit_days, qt.grand_total_thb, qt.remarks, req.user.username
      ]
    );
    const so = soRes.rows[0];
    const createdJobs = [];

    for (const it of itemsRes.rows) {
      const rpc = Math.max(1, Number(it.rolls_per_carton || 6));
      const qtyRolls = it.unit === 'ลัง' ? Number(it.quantity) * rpc : Number(it.quantity);
      const qtyCartons = Number((qtyRolls / rpc).toFixed(2));

      const soiRes = await client.query(
        `INSERT INTO sales_order_items (
           so_id, line_no, product_id, item_code, item_name,
           quantity_rolls, quantity_cartons, unit, unit_price_thb,
           core_code, box_code, core_weight_kg, net_film_wt_kg, production_note, line_status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'PLANNED')
         RETURNING *`,
        [
          so.so_id, it.line_no, it.product_id, it.item_code, it.item_name,
          qtyRolls, qtyCartons, it.unit, it.unit_price_thb,
          it.core_code || null, it.box_code || null,
          Number(it.core_weight_kg || 0), Number(it.net_film_weight_kg || 0),
          it.spec_notes || null
        ]
      );

      // Create Production Job for non-supply film items (or all items if requested)
      if (it.product_group !== 'SUPPLY') {
        const jobNo = await nextDocNo(client, 'production_jobs', 'job_no', `JOB-${yyyymm()}`);
        const jobRes = await client.query(
          `INSERT INTO production_jobs (
             job_no, due_date, so_id, so_item_id, customer_id, product_id,
             production_route, target_rolls, core_code, box_code,
             core_weight_kg, net_film_wt_kg, rolls_per_carton, production_note,
             job_status, created_by
           ) VALUES ($1,$2,$3,$4,$5,$6,'JUMBO_REWIND',$7,$8,$9,$10,$11,$12,$13,'PLANNED',$14)
           RETURNING *`,
          [
            jobNo, dueDate, so.so_id, soiRes.rows[0].so_item_id, qt.customer_id, it.product_id,
            qtyRolls, it.core_code || null, it.box_code || null,
            Number(it.core_weight_kg || 0), Number(it.net_film_weight_kg || 0),
            rpc, it.spec_notes || qt.remarks || null, req.user.username
          ]
        );
        createdJobs.push(jobRes.rows[0]);
      }
    }

    await client.query("UPDATE quotations SET status = 'CONVERTED', updated_at = NOW() WHERE quote_id = $1", [qt.quote_id]);
    await client.query('COMMIT');
    res.json({ ok: true, sales_order: so, jobs: createdJobs });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    client.release();
  }
});

// ============================================================================
// 2. PRODUCTION JOBS (ใบสั่งผลิต + พิมพ์ใบ JOB บาร์โค้ด CODE128)
// ============================================================================
router.get('/api/mes/jobs', requireAuth, requireModule('sales_mes'), async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const status = String(req.query.status || 'ALL').trim().toUpperCase();
    const conditions = [];
    const params = [];
    if (q) {
      params.push(`%${q}%`);
      conditions.push(
        `(j.job_no ILIKE $${params.length} OR COALESCE(c.customer_name,'') ILIKE $${params.length} OR COALESCE(p.item_code,'') ILIKE $${params.length} OR COALESCE(p.item_name,'') ILIKE $${params.length} OR COALESCE(so.so_no,'') ILIKE $${params.length})`
      );
    }
    if (status && status !== 'ALL') {
      params.push(status);
      conditions.push(`j.job_status = $${params.length}`);
    }
    const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const r = await query(
      `SELECT j.*,
              so.so_no, so.customer_po,
              c.express_code AS customer_code, c.customer_name,
              p.item_code, p.item_name, p.product_group,
              cm.core_name, cm.express_sku AS core_express_sku,
              bm.box_name, bm.express_sku AS box_express_sku
       FROM production_jobs j
       LEFT JOIN sales_orders so ON so.so_id = j.so_id
       LEFT JOIN customers c ON c.customer_id = j.customer_id
       LEFT JOIN products p ON p.product_id = j.product_id
       LEFT JOIN core_master cm ON cm.core_code = j.core_code
       LEFT JOIN box_master bm ON bm.box_code = j.box_code
       ${whereSql}
       ORDER BY j.created_at DESC
       LIMIT 150`,
      params
    );
    res.json({ ok: true, items: r.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.post('/api/mes/jobs', requireAuth, requireModule('sales_mes'), async (req, res) => {
  const client = await pool.connect();
  try {
    const b = req.body || {};
    const targetRolls = Number(b.target_rolls || 0);
    if (!b.product_id || targetRolls <= 0) {
      return res.status(400).json({ ok: false, error: 'กรุณาเลือกสินค้าและระบุจำนวนม้วนที่ต้องผลิต' });
    }
    await client.query('BEGIN');
    const pRes = await client.query('SELECT * FROM products WHERE product_id = $1', [b.product_id]);
    const prod = pRes.rows[0];
    if (!prod) {
      await client.query('ROLLBACK');
      return res.status(404).json({ ok: false, error: 'ไม่พบข้อมูลสินค้า' });
    }
    const jobNo = await nextDocNo(client, 'production_jobs', 'job_no', `JOB-${yyyymm()}`);
    const dueDate = b.due_date || new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    const r = await client.query(
      `INSERT INTO production_jobs (
         job_no, due_date, customer_id, product_id, production_route,
         target_rolls, core_code, box_code, core_weight_kg, net_film_wt_kg,
         rolls_per_carton, production_note, job_status, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'PLANNED',$13)
       RETURNING *`,
      [
        jobNo, dueDate, b.customer_id || prod.customer_id || null, prod.product_id,
        String(b.production_route || 'JUMBO_REWIND').toUpperCase(),
        targetRolls,
        b.core_code || prod.core_code || null,
        b.box_code || prod.box_code || null,
        Number(b.core_weight_kg ?? prod.core_weight_kg ?? 0),
        Number(b.net_film_wt_kg ?? prod.net_film_weight_kg ?? 0),
        Math.max(1, Number(b.rolls_per_carton ?? prod.rolls_per_carton ?? 6)),
        String(b.production_note || prod.production_note || '').trim() || null,
        req.user.username
      ]
    );
    await client.query('COMMIT');
    res.status(201).json({ ok: true, job: r.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    client.release();
  }
});

router.patch('/api/mes/jobs/:id/status', requireAuth, requireModule('sales_mes'), async (req, res) => {
  try {
    const status = String(req.body?.job_status || '').trim().toUpperCase();
    const allowed = ['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CLOSED', 'CANCELLED'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ ok: false, error: 'สถานะ JOB ไม่ถูกต้อง' });
    }
    const r = await query(
      `UPDATE production_jobs SET job_status = $2, updated_at = NOW() WHERE job_id = $1 RETURNING *`,
      [req.params.id, status]
    );
    if (!r.rows[0]) return res.status(404).json({ ok: false, error: 'ไม่พบใบสั่งผลิต' });
    res.json({ ok: true, job: r.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ============================================================================
// 3. JUMBO ROLLS & MULTI-JUMBO REWINDING (เป่าจัมโบ้ + กรอม้วนตัดสต็อกทันที)
// ============================================================================
router.get('/api/mes/jumbos', requireAuth, requireModule('sales_mes'), async (req, res) => {
  try {
    const status = String(req.query.status || 'OPEN').trim().toUpperCase();
    let whereSql = '';
    if (status === 'OPEN') whereSql = "WHERE status IN ('AVAILABLE', 'PARTIAL') AND remaining_weight_kg > 0";
    else if (status !== 'ALL') whereSql = 'WHERE status = $1';
    const params = status !== 'OPEN' && status !== 'ALL' ? [status] : [];
    const r = await query(
      `SELECT * FROM jumbo_rolls ${whereSql} ORDER BY created_at DESC LIMIT 150`,
      params
    );
    res.json({ ok: true, items: r.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.post('/api/mes/jumbos', requireAuth, requireModule('sales_mes'), async (req, res) => {
  const client = await pool.connect();
  try {
    const b = req.body || {};
    const initialKg = Number(b.initial_weight_kg || 0);
    if (initialKg <= 0) return res.status(400).json({ ok: false, error: 'กรุณาระบุน้ำหนักม้วนจัมโบ้ (กก.)' });

    await client.query('BEGIN');
    const prefix = `JMB-${yymmdd()}`;
    const jumboLotId = String(b.jumbo_lot_id || '').trim() || (await nextDocNo(client, 'jumbo_rolls', 'jumbo_lot_id', prefix));
    const scrapKg = Math.max(0, Number(b.scrap_weight_kg || 0));
    const unitCost = Math.max(0, Number(b.unit_cost_per_kg || 0));
    const totalCost = Number((initialKg * unitCost).toFixed(2));

    const r = await client.query(
      `INSERT INTO jumbo_rolls (
         jumbo_lot_id, production_date, shift_code, machine_code, formula_type,
         micron, width_mm, initial_weight_kg, scrap_weight_kg, used_weight_kg,
         remaining_weight_kg, unit_cost_per_kg, total_cost_thb, status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,0,$8,$10,$11,'AVAILABLE')
       RETURNING *`,
      [
        jumboLotId,
        b.production_date || new Date().toISOString().slice(0, 10),
        String(b.shift_code || 'DAY').toUpperCase(),
        String(b.machine_code || 'BLOW-01').toUpperCase(),
        String(b.formula_type || 'HAND').toUpperCase(),
        String(b.micron || '15').trim(),
        Number(b.width_mm || 500),
        initialKg,
        scrapKg,
        unitCost,
        totalCost
      ]
    );
    await client.query('COMMIT');
    res.status(201).json({ ok: true, jumbo: r.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') return res.status(409).json({ ok: false, error: 'เลข Jumbo LOT นี้มีอยู่แล้ว' });
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    client.release();
  }
});

router.get('/api/mes/rewinds', requireAuth, requireModule('sales_mes'), async (_req, res) => {
  try {
    const r = await query(
      `SELECT rw.*,
              j.job_no, j.target_rolls, j.produced_rolls, j.rolls_per_carton,
              p.item_code, p.item_name,
              c.customer_name
       FROM rewind_runs rw
       JOIN production_jobs j ON j.job_id = rw.job_id
       LEFT JOIN products p ON p.product_id = j.product_id
       LEFT JOIN customers c ON c.customer_id = j.customer_id
       ORDER BY rw.created_at DESC
       LIMIT 120`
    );
    res.json({ ok: true, items: r.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Multi-Jumbo Split Rewind + Auto-Deduct Jumbo + Auto-Receive FG to WH-03 in ONE Transaction
router.post('/api/mes/rewinds', requireAuth, requireModule('sales_mes'), async (req, res) => {
  const client = await pool.connect();
  try {
    const b = req.body || {};
    const jobId = b.job_id;
    const goodRolls = Number(b.good_rolls || 0);
    const offGradeRolls = Math.max(0, Number(b.off_grade_rolls || 0));
    const scrapKg = Math.max(0, Number(b.scrap_kg || 0));
    const splits = Array.isArray(b.jumbo_splits) ? b.jumbo_splits : [];

    if (!jobId) return res.status(400).json({ ok: false, error: 'กรุณาเลือกใบสั่งผลิต (JOB)' });
    if (goodRolls <= 0) return res.status(400).json({ ok: false, error: 'กรุณาระบุจำนวนม้วนดีที่กรอได้' });

    await client.query('BEGIN');
    const jobRes = await client.query('SELECT * FROM production_jobs WHERE job_id = $1 FOR UPDATE', [jobId]);
    const job = jobRes.rows[0];
    if (!job) {
      await client.query('ROLLBACK');
      return res.status(404).json({ ok: false, error: 'ไม่พบใบสั่งผลิต' });
    }

    const cleanSplits = [];
    let totalUsedKg = 0;
    let allocatedFilmCost = 0;

    for (const sp of splits) {
      const lotId = String(sp.jumbo_lot_id || sp.jumboLot || '').trim();
      const usedKg = Number(sp.used_kg || sp.usedKg || 0);
      if (!lotId || usedKg <= 0) continue;

      const jRes = await client.query('SELECT * FROM jumbo_rolls WHERE jumbo_lot_id = $1 FOR UPDATE', [lotId]);
      const jr = jRes.rows[0];
      if (!jr) {
        await client.query('ROLLBACK');
        return res.status(404).json({ ok: false, error: `ไม่พบม้วนจัมโบ้ ${lotId}` });
      }
      const rem = Number(jr.remaining_weight_kg || 0);
      if (usedKg > rem + 0.05) {
        await client.query('ROLLBACK');
        return res.status(400).json({ ok: false, error: `ม้วนจัมโบ้ ${lotId} คงเหลือ ${rem.toFixed(2)} กก. ไม่พอตัด ${usedKg.toFixed(2)} กก.` });
      }
      const newUsed = Number((Number(jr.used_weight_kg) + usedKg).toFixed(4));
      const newRem = Math.max(0, Number((rem - usedKg).toFixed(4)));
      const newStatus = newRem <= 0.05 ? 'CONSUMED' : 'PARTIAL';

      await client.query(
        `UPDATE jumbo_rolls SET used_weight_kg = $2, remaining_weight_kg = $3, status = $4 WHERE jumbo_lot_id = $1`,
        [lotId, newUsed, newRem, newStatus]
      );
      totalUsedKg += usedKg;
      allocatedFilmCost += usedKg * Number(jr.unit_cost_per_kg || 0);
      cleanSplits.push({ jumboLot: lotId, usedKg: Number(usedKg.toFixed(4)) });
    }

    const actualFilmKg = Number(b.actual_film_kg || totalUsedKg || (goodRolls * Number(job.net_film_wt_kg || 0)));
    const fgLotNo = await nextDocNo(client, 'rewind_runs', 'fg_lot_no', `FG-${yymmdd()}`);
    const summaryText = cleanSplits.map((x) => `${x.jumboLot} (${x.usedKg}kg)`).join(', ') || 'DIRECT';

    const rwRes = await client.query(
      `INSERT INTO rewind_runs (
         job_id, production_date, shift_code, machine_code, fg_lot_no,
         jumbo_lot_summary, jumbo_splits_json, good_rolls, off_grade_rolls,
         actual_film_kg, scrap_kg, allocated_film_cost, recorded_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13)
       RETURNING *`,
      [
        job.job_id,
        b.production_date || new Date().toISOString().slice(0, 10),
        String(b.shift_code || 'DAY').toUpperCase(),
        String(b.machine_code || 'RW-01').toUpperCase(),
        fgLotNo,
        summaryText,
        JSON.stringify(cleanSplits),
        goodRolls,
        offGradeRolls,
        Number(actualFilmKg.toFixed(4)),
        scrapKg,
        Number(allocatedFilmCost.toFixed(2)),
        req.user.username
      ]
    );

    // Update job progress
    const newProduced = Number((Number(job.produced_rolls || 0) + goodRolls).toFixed(2));
    const newJobStatus = newProduced >= Number(job.target_rolls || 0) ? 'COMPLETED' : 'IN_PROGRESS';
    await client.query(
      `UPDATE production_jobs SET produced_rolls = $2, job_status = $3, updated_at = NOW() WHERE job_id = $1`,
      [job.job_id, newProduced, newJobStatus]
    );

    // Real-time WMS FG Receive into WH-03 (No GAS Bridge required!)
    if (job.product_id) {
      const unitCostPerRoll = goodRolls > 0 ? Number((allocatedFilmCost / goodRolls).toFixed(4)) : 0;
      await client.query(
        `INSERT INTO inventory_lots (
           warehouse_code, product_id, lot_no, pallet_no, job_no, customer_id,
           qty_on_hand, weight_kg, unit_cost_thb, status
         ) VALUES ('WH-03', $1, $2, 'P01', $3, $4, $5, $6, $7, 'ACTIVE')
         ON CONFLICT (warehouse_code, product_id, lot_no, pallet_no)
         DO UPDATE SET qty_on_hand = inventory_lots.qty_on_hand + EXCLUDED.qty_on_hand,
                       weight_kg = inventory_lots.weight_kg + EXCLUDED.weight_kg,
                       updated_at = NOW()`,
        [job.product_id, fgLotNo, job.job_no, job.customer_id, goodRolls, Number(actualFilmKg.toFixed(4)), unitCostPerRoll]
      );
      await client.query(
        `INSERT INTO stock_movements (
           tx_type, doc_no, ref_doc, warehouse_code, product_id, lot_no,
           qty_delta, unit_cost_thb, notes, created_by
         ) VALUES ('RECEIVE_FG', $1, $2, 'WH-03', $3, $1, $4, $5, $6, $7)`,
        [fgLotNo, job.job_no, job.product_id, goodRolls, unitCostPerRoll, `รับเข้า FG จากกรอม้วน (${summaryText})`, req.user.username]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({ ok: true, rewind: rwRes.rows[0], job_status: newJobStatus, produced_rolls: newProduced });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    client.release();
  }
});

// ============================================================================
// 4. SUPPLY PRODUCTS + DYNAMIC CATEGORIES (สินค้าซัพพลาย)
// ============================================================================
router.get('/api/sales/supplies', requireAuth, requireModule('sales_mes'), async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const category = String(req.query.category || 'ALL').trim();
    const params = [];
    const conds = ["product_group = 'SUPPLY'"];
    if (q) {
      params.push(`%${q}%`);
      conds.push(`(item_code ILIKE $${params.length} OR item_name ILIKE $${params.length} OR COALESCE(pack_info,'') ILIKE $${params.length})`);
    }
    if (category && category !== 'ALL') {
      params.push(category);
      conds.push(`COALESCE(category_name, 'ทั่วไป') = $${params.length}`);
    }
    const itemsRes = await query(
      `SELECT * FROM products WHERE ${conds.join(' AND ')} ORDER BY category_name ASC NULLS LAST, item_code ASC`,
      params
    );
    const catRes = await query(
      `SELECT COALESCE(category_name, 'ทั่วไป') AS category_name, COUNT(*)::int AS count
       FROM products
       WHERE product_group = 'SUPPLY'
       GROUP BY COALESCE(category_name, 'ทั่วไป')
       ORDER BY category_name ASC`
    );
    res.json({ ok: true, items: itemsRes.rows, categories: catRes.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.post('/api/sales/supplies', requireAuth, requireModule('sales_mes'), async (req, res) => {
  const client = await pool.connect();
  try {
    const b = req.body || {};
    const name = String(b.item_name || '').trim();
    if (!name) return res.status(400).json({ ok: false, error: 'กรุณากรอกชื่อสินค้าซัพพลาย' });

    await client.query('BEGIN');
    const code = String(b.item_code || '').trim().toUpperCase() || (await nextDocNo(client, 'products', 'item_code', 'SUP'));
    const r = await client.query(
      `INSERT INTO products (
         item_code, express_sku, item_name, product_group, category_name,
         base_unit, pack_info, price_min_thb, price_std_thb, std_cost_thb,
         default_wh_code, production_note, is_active
       ) VALUES ($1,$2,$3,'SUPPLY',$4,$5,$6,$7,$8,$9,'WH-01',$10,TRUE)
       RETURNING *`,
      [
        code,
        String(b.express_sku || '').trim() || null,
        name,
        String(b.category_name || 'เทปกาวและอุปกรณ์แพ็ค').trim(),
        String(b.base_unit || 'ม้วน').trim(),
        String(b.pack_info || '').trim() || null,
        Number(b.price_min_thb || 0),
        Number(b.price_std_thb || 0),
        Number(b.std_cost_thb || 0),
        String(b.production_note || '').trim() || null
      ]
    );
    await client.query('COMMIT');
    res.status(201).json({ ok: true, item: r.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') return res.status(409).json({ ok: false, error: 'รหัสสินค้าซัพพลายนี้มีอยู่แล้ว' });
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    client.release();
  }
});

router.patch('/api/sales/supplies/:id', requireAuth, requireModule('sales_mes'), async (req, res) => {
  try {
    const b = req.body || {};
    const r = await query(
      `UPDATE products
       SET item_name       = COALESCE($2, item_name),
           express_sku     = COALESCE($3, express_sku),
           category_name   = COALESCE($4, category_name),
           base_unit       = COALESCE($5, base_unit),
           pack_info       = COALESCE($6, pack_info),
           price_min_thb   = COALESCE($7, price_min_thb),
           price_std_thb   = COALESCE($8, price_std_thb),
           std_cost_thb    = COALESCE($9, std_cost_thb),
           production_note = COALESCE($10, production_note),
           is_active       = COALESCE($11, is_active),
           updated_at      = NOW()
       WHERE product_id = $1 AND product_group = 'SUPPLY'
       RETURNING *`,
      [
        req.params.id,
        b.item_name !== undefined ? String(b.item_name).trim() : null,
        b.express_sku !== undefined ? String(b.express_sku).trim() || null : null,
        b.category_name !== undefined ? String(b.category_name).trim() : null,
        b.base_unit !== undefined ? String(b.base_unit).trim() : null,
        b.pack_info !== undefined ? String(b.pack_info).trim() || null : null,
        b.price_min_thb !== undefined ? Number(b.price_min_thb) : null,
        b.price_std_thb !== undefined ? Number(b.price_std_thb) : null,
        b.std_cost_thb !== undefined ? Number(b.std_cost_thb) : null,
        b.production_note !== undefined ? String(b.production_note).trim() || null : null,
        b.is_active !== undefined ? Boolean(b.is_active) : null
      ]
    );
    if (!r.rows[0]) return res.status(404).json({ ok: false, error: 'ไม่พบสินค้าซัพพลาย' });
    res.json({ ok: true, item: r.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.post('/api/sales/supply-categories/rename', requireAuth, requireModule('sales_mes'), async (req, res) => {
  try {
    const oldName = String(req.body?.old_name || '').trim();
    const newName = String(req.body?.new_name || '').trim();
    if (!oldName || !newName) return res.status(400).json({ ok: false, error: 'กรุณาระบุชื่อหมวดหมู่เดิมและชื่อใหม่' });
    const r = await query(
      `UPDATE products SET category_name = $2, updated_at = NOW()
       WHERE product_group = 'SUPPLY' AND COALESCE(category_name, 'ทั่วไป') = $1`,
      [oldName, newName]
    );
    res.json({ ok: true, updated: r.rowCount });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

module.exports = router;
