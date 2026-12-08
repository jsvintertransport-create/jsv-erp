const express = require('express');
const { pool, query } = require('../db');
const { requireAuth, requireModule } = require('../auth');

const router = express.Router();

function normalizeWh(raw, fallback = 'WH-01') {
  const s = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!s) return fallback;
  if (['WH-01', 'WH01', 'WH-MAIN', 'WHMAIN', 'MAIN', 'WH1', 'คลัง1', 'คลังหลัก'].includes(s)) return 'WH-01';
  if (['WH-02', 'WH02', 'WH2', 'RAW', 'PKG', 'คลัง2'].includes(s)) return 'WH-02';
  if (['WH-03', 'WH03', 'WH3', 'FG', 'คลัง3'].includes(s)) return 'WH-03';
  return ['WH-01', 'WH-02', 'WH-03'].includes(s) ? s : fallback;
}

function yymmdd(d = new Date()) {
  const y = String(d.getFullYear()).slice(-2);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

async function nextMoveDocNo(client, prefix) {
  const r = await client.query(
    `SELECT doc_no FROM stock_movements WHERE doc_no LIKE $1 ORDER BY doc_no DESC LIMIT 1`,
    [`${prefix}-%`]
  );
  let n = 1;
  if (r.rows[0]?.doc_no) {
    const last = Number(String(r.rows[0].doc_no).split('-').pop());
    if (Number.isFinite(last) && last >= 1) n = last + 1;
  }
  return `${prefix}-${String(n).padStart(4, '0')}`;
}

// ============================================================================
// 1. WMS 3-WAREHOUSE SUMMARY & LOT INVENTORY
// ============================================================================
router.get('/api/wms/summary', requireAuth, requireModule('wms'), async (_req, res) => {
  try {
    const whRes = await query(
      `SELECT w.warehouse_code, w.warehouse_name, w.warehouse_type,
              COUNT(DISTINCT l.product_id) FILTER (WHERE l.qty_on_hand > 0)::int AS sku_count,
              COUNT(l.lot_id) FILTER (WHERE l.qty_on_hand > 0)::int AS lot_count,
              COALESCE(SUM(l.qty_on_hand) FILTER (WHERE l.qty_on_hand > 0), 0)::numeric(14,2) AS total_qty,
              COALESCE(SUM(l.qty_on_hand * l.unit_cost_thb) FILTER (WHERE l.qty_on_hand > 0), 0)::numeric(14,2) AS total_value_thb
       FROM warehouses w
       LEFT JOIN inventory_lots l ON l.warehouse_code = w.warehouse_code
       WHERE w.is_active = TRUE
       GROUP BY w.warehouse_code, w.warehouse_name, w.warehouse_type
       ORDER BY w.warehouse_code ASC`
    );

    const extraRes = await query(
      `SELECT
         (SELECT COUNT(*)::int FROM stock_movements WHERE movement_at >= CURRENT_DATE) AS today_movements,
         (SELECT COUNT(*)::int FROM production_jobs WHERE job_status IN ('PLANNED', 'IN_PROGRESS')) AS open_jobs_for_pkg,
         (SELECT COUNT(*)::int FROM (
            SELECT p.product_id
            FROM products p
            LEFT JOIN inventory_lots l ON l.product_id = p.product_id AND l.qty_on_hand > 0
            WHERE p.is_active = TRUE AND p.min_stock_qty > 0
            GROUP BY p.product_id, p.min_stock_qty
            HAVING COALESCE(SUM(l.qty_on_hand), 0) < p.min_stock_qty
         ) t) AS low_stock_count`
    );

    res.json({ ok: true, warehouses: whRes.rows, metrics: extraRes.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.get('/api/wms/lots', requireAuth, requireModule('wms'), async (req, res) => {
  try {
    const whRaw = String(req.query.warehouse || 'ALL').trim().toUpperCase();
    const q = String(req.query.q || '').trim();
    const group = String(req.query.group || 'ALL').trim().toUpperCase();
    const onlyPositive = req.query.only_positive !== 'false';

    const conds = [];
    const params = [];
    if (whRaw && whRaw !== 'ALL') {
      params.push(normalizeWh(whRaw));
      conds.push(`l.warehouse_code = $${params.length}`);
    }
    if (onlyPositive) conds.push('l.qty_on_hand > 0');
    if (group && group !== 'ALL') {
      params.push(group);
      conds.push(`p.product_group = $${params.length}`);
    }
    if (q) {
      params.push(`%${q}%`);
      conds.push(
        `(p.item_code ILIKE $${params.length} OR COALESCE(p.express_sku,'') ILIKE $${params.length} OR p.item_name ILIKE $${params.length} OR COALESCE(l.lot_no,'') ILIKE $${params.length} OR COALESCE(l.job_no,'') ILIKE $${params.length})`
      );
    }

    const whereSql = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const r = await query(
      `SELECT l.lot_id, l.warehouse_code, l.product_id, l.lot_no, l.pallet_no,
              l.job_no, l.qty_on_hand, l.weight_kg, l.unit_cost_thb,
              l.received_date, l.status, l.updated_at,
              p.item_code, p.express_sku, p.item_name, p.product_group,
              p.category_name, p.base_unit, p.min_stock_qty,
              c.customer_name
       FROM inventory_lots l
       JOIN products p ON p.product_id = l.product_id
       LEFT JOIN customers c ON c.customer_id = l.customer_id
       ${whereSql}
       ORDER BY l.warehouse_code ASC, l.updated_at DESC, p.item_code ASC
       LIMIT 300`,
      params
    );
    res.json({ ok: true, count: r.rows.length, items: r.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ============================================================================
// 2. STOCK CARD / MOVEMENTS LEDGER
// ============================================================================
router.get('/api/wms/movements', requireAuth, requireModule('wms'), async (req, res) => {
  try {
    const whRaw = String(req.query.warehouse || 'ALL').trim().toUpperCase();
    const txType = String(req.query.tx_type || 'ALL').trim().toUpperCase();
    const q = String(req.query.q || '').trim();
    const conds = [];
    const params = [];

    if (whRaw && whRaw !== 'ALL') {
      params.push(normalizeWh(whRaw));
      conds.push(`m.warehouse_code = $${params.length}`);
    }
    if (txType && txType !== 'ALL') {
      params.push(txType);
      conds.push(`m.tx_type = $${params.length}`);
    }
    if (q) {
      params.push(`%${q}%`);
      conds.push(
        `(m.doc_no ILIKE $${params.length} OR COALESCE(m.ref_doc,'') ILIKE $${params.length} OR p.item_code ILIKE $${params.length} OR p.item_name ILIKE $${params.length} OR COALESCE(m.lot_no,'') ILIKE $${params.length})`
      );
    }

    const whereSql = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const r = await query(
      `SELECT m.*, p.item_code, p.express_sku, p.item_name, p.base_unit
       FROM stock_movements m
       JOIN products p ON p.product_id = m.product_id
       ${whereSql}
       ORDER BY m.movement_at DESC
       LIMIT 200`,
      params
    );
    res.json({ ok: true, count: r.rows.length, items: r.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ============================================================================
// 3. GOODS RECEIPT (PO / GR / OPENING BALANCE)
// ============================================================================
router.post('/api/wms/receive', requireAuth, requireModule('wms'), async (req, res) => {
  const client = await pool.connect();
  try {
    const b = req.body || {};
    const wh = normalizeWh(b.warehouse_code, 'WH-02');
    const productId = b.product_id;
    const qty = Number(b.qty || 0);
    const weightKg = Number(b.weight_kg || 0);
    const unitCost = Math.max(0, Number(b.unit_cost_thb || 0));
    const txType = ['RECEIVE_PO', 'OPENING', 'RECEIVE_FG', 'RETURN'].includes(String(b.tx_type || '').toUpperCase())
      ? String(b.tx_type).toUpperCase()
      : 'RECEIVE_PO';

    if (!productId || qty <= 0) {
      return res.status(400).json({ ok: false, error: 'กรุณาเลือกสินค้าและระบุจำนวนรับเข้ามากกว่า 0' });
    }

    await client.query('BEGIN');
    const docNo = String(b.doc_no || '').trim() || (await nextMoveDocNo(client, txType === 'OPENING' ? `OP-${yymmdd()}` : `GR-${yymmdd()}`));
    const lotNo = String(b.lot_no || '').trim() || docNo;
    const palletNo = String(b.pallet_no || '').trim();
    const refDoc = String(b.ref_doc || '').trim() || null;
    const notes = String(b.notes || '').trim() || null;

    const lotRes = await client.query(
      `INSERT INTO inventory_lots (
         warehouse_code, product_id, lot_no, pallet_no, qty_on_hand, weight_kg, unit_cost_thb, status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,'ACTIVE')
       ON CONFLICT (warehouse_code, product_id, lot_no, pallet_no)
       DO UPDATE SET
         qty_on_hand = inventory_lots.qty_on_hand + EXCLUDED.qty_on_hand,
         weight_kg = COALESCE(inventory_lots.weight_kg, 0) + EXCLUDED.weight_kg,
         unit_cost_thb = CASE WHEN EXCLUDED.unit_cost_thb > 0 THEN EXCLUDED.unit_cost_thb ELSE inventory_lots.unit_cost_thb END,
         status = 'ACTIVE',
         updated_at = NOW()
       RETURNING *`,
      [wh, productId, lotNo, palletNo, qty, weightKg, unitCost]
    );

    await client.query(
      `INSERT INTO stock_movements (
         tx_type, doc_no, ref_doc, warehouse_code, product_id, lot_no,
         qty_delta, unit_cost_thb, notes, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [txType, docNo, refDoc, wh, productId, lotNo, qty, unitCost, notes, req.user.username]
    );

    await client.query('COMMIT');
    res.status(201).json({ ok: true, doc_no: docNo, lot: lotRes.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    client.release();
  }
});

// ============================================================================
// 4. STOCK ISSUE / DISPATCH (เบิกผลิต, เบิกบรรจุภัณฑ์, จ่ายขาย) — FIFO OR LOT
// ============================================================================
router.post('/api/wms/issue', requireAuth, requireModule('wms'), async (req, res) => {
  const client = await pool.connect();
  try {
    const b = req.body || {};
    const qtyReq = Number(b.qty || 0);
    const txType = ['ISSUE_PROD', 'ISSUE_PKG', 'DISPATCH_SALE'].includes(String(b.tx_type || '').toUpperCase())
      ? String(b.tx_type).toUpperCase()
      : 'ISSUE_PROD';

    if (qtyReq <= 0) {
      return res.status(400).json({ ok: false, error: 'กรุณาระบุจำนวนเบิกจ่ายมากกว่า 0' });
    }

    await client.query('BEGIN');
    const docNo = await nextMoveDocNo(client, txType === 'DISPATCH_SALE' ? `DO-${yymmdd()}` : `ISS-${yymmdd()}`);
    const refDoc = String(b.ref_doc || '').trim() || null;
    const notes = String(b.notes || '').trim() || null;

    if (b.lot_id) {
      const lRes = await client.query('SELECT * FROM inventory_lots WHERE lot_id = $1 FOR UPDATE', [b.lot_id]);
      const lot = lRes.rows[0];
      if (!lot) {
        await client.query('ROLLBACK');
        return res.status(404).json({ ok: false, error: 'ไม่พบ Lot สต็อกที่เลือก' });
      }
      if (Number(lot.qty_on_hand) < qtyReq - 0.0001) {
        await client.query('ROLLBACK');
        return res.status(400).json({ ok: false, error: `ยอดคงเหลือใน Lot นี้มี ${Number(lot.qty_on_hand)} ไม่พอจ่าย ${qtyReq}` });
      }
      const rem = Math.max(0, Number((Number(lot.qty_on_hand) - qtyReq).toFixed(4)));
      await client.query(
        `UPDATE inventory_lots SET qty_on_hand = $2, status = $3, updated_at = NOW() WHERE lot_id = $1`,
        [lot.lot_id, rem, rem <= 0 ? 'DEPLETED' : 'ACTIVE']
      );
      await client.query(
        `INSERT INTO stock_movements (
           tx_type, doc_no, ref_doc, warehouse_code, product_id, lot_no,
           qty_delta, unit_cost_thb, notes, created_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [txType, docNo, refDoc, lot.warehouse_code, lot.product_id, lot.lot_no, -qtyReq, lot.unit_cost_thb, notes, req.user.username]
      );
    } else {
      const wh = normalizeWh(b.warehouse_code, 'WH-02');
      const productId = b.product_id;
      if (!productId) {
        await client.query('ROLLBACK');
        return res.status(400).json({ ok: false, error: 'กรุณาเลือกสินค้าหรือ Lot' });
      }
      const lotsRes = await client.query(
        `SELECT * FROM inventory_lots
         WHERE warehouse_code = $1 AND product_id = $2 AND qty_on_hand > 0
         ORDER BY received_date ASC, updated_at ASC
         FOR UPDATE`,
        [wh, productId]
      );
      const totalAvail = lotsRes.rows.reduce((s, r) => s + Number(r.qty_on_hand), 0);
      if (totalAvail < qtyReq - 0.0001) {
        await client.query('ROLLBACK');
        return res.status(400).json({ ok: false, error: `สต็อกในคลัง ${wh} มีคงเหลือ ${totalAvail} ไม่พอจ่าย ${qtyReq}` });
      }
      let need = qtyReq;
      for (const lot of lotsRes.rows) {
        if (need <= 0.0001) break;
        const avail = Number(lot.qty_on_hand);
        const take = Math.min(avail, need);
        const rem = Math.max(0, Number((avail - take).toFixed(4)));
        await client.query(
          `UPDATE inventory_lots SET qty_on_hand = $2, status = $3, updated_at = NOW() WHERE lot_id = $1`,
          [lot.lot_id, rem, rem <= 0 ? 'DEPLETED' : 'ACTIVE']
        );
        await client.query(
          `INSERT INTO stock_movements (
             tx_type, doc_no, ref_doc, warehouse_code, product_id, lot_no,
             qty_delta, unit_cost_thb, notes, created_by
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [txType, docNo, refDoc, wh, productId, lot.lot_no, -take, lot.unit_cost_thb, notes, req.user.username]
        );
        need -= take;
      }
    }

    await client.query('COMMIT');
    res.json({ ok: true, doc_no: docNo });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    client.release();
  }
});

// ============================================================================
// 5. INTER-WAREHOUSE TRANSFER (โอนย้ายระหว่าง WH-01 / WH-02 / WH-03)
// ============================================================================
router.post('/api/wms/transfer', requireAuth, requireModule('wms'), async (req, res) => {
  const client = await pool.connect();
  try {
    const b = req.body || {};
    const lotId = b.lot_id;
    const toWh = normalizeWh(b.to_warehouse, '');
    const qty = Number(b.qty || 0);
    if (!lotId || !toWh || qty <= 0) {
      return res.status(400).json({ ok: false, error: 'กรุณาระบุ Lot ต้นทาง, คลังปลายทาง และจำนวนที่โอน' });
    }

    await client.query('BEGIN');
    const lRes = await client.query('SELECT * FROM inventory_lots WHERE lot_id = $1 FOR UPDATE', [lotId]);
    const src = lRes.rows[0];
    if (!src) {
      await client.query('ROLLBACK');
      return res.status(404).json({ ok: false, error: 'ไม่พบ Lot ต้นทาง' });
    }
    if (src.warehouse_code === toWh) {
      await client.query('ROLLBACK');
      return res.status(400).json({ ok: false, error: 'คลังปลายทางต้องต่างจากคลังต้นทาง' });
    }
    if (Number(src.qty_on_hand) < qty - 0.0001) {
      await client.query('ROLLBACK');
      return res.status(400).json({ ok: false, error: `ยอดคงเหลือ ${Number(src.qty_on_hand)} ไม่พอโอน ${qty}` });
    }

    const docNo = await nextMoveDocNo(client, `TR-${yymmdd()}`);
    const rem = Math.max(0, Number((Number(src.qty_on_hand) - qty).toFixed(4)));
    await client.query(
      `UPDATE inventory_lots SET qty_on_hand = $2, status = $3, updated_at = NOW() WHERE lot_id = $1`,
      [src.lot_id, rem, rem <= 0 ? 'DEPLETED' : 'ACTIVE']
    );
    await client.query(
      `INSERT INTO inventory_lots (
         warehouse_code, product_id, lot_no, pallet_no, job_no, customer_id,
         qty_on_hand, unit_cost_thb, status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'ACTIVE')
       ON CONFLICT (warehouse_code, product_id, lot_no, pallet_no)
       DO UPDATE SET qty_on_hand = inventory_lots.qty_on_hand + EXCLUDED.qty_on_hand, status = 'ACTIVE', updated_at = NOW()`,
      [toWh, src.product_id, src.lot_no, src.pallet_no, src.job_no, src.customer_id, qty, src.unit_cost_thb]
    );

    const noteText = String(b.notes || '').trim() || `โอนจาก ${src.warehouse_code} → ${toWh}`;
    await client.query(
      `INSERT INTO stock_movements (tx_type, doc_no, ref_doc, warehouse_code, product_id, lot_no, qty_delta, unit_cost_thb, notes, created_by)
       VALUES ('TRANSFER', $1, $2, $3, $4, $5, $6, $7, $8, $9),
              ('TRANSFER', $1, $2, $10, $4, $5, $11, $7, $8, $9)`,
      [docNo, src.job_no || null, src.warehouse_code, src.product_id, src.lot_no, -qty, src.unit_cost_thb, noteText, req.user.username, toWh, qty]
    );

    await client.query('COMMIT');
    res.json({ ok: true, doc_no: docNo, from: src.warehouse_code, to: toWh, qty });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    client.release();
  }
});

// ============================================================================
// 6. STOCK ADJUSTMENT (ปรับยอดตรวจนับสต็อก)
// ============================================================================
router.post('/api/wms/adjust', requireAuth, requireModule('wms'), async (req, res) => {
  const client = await pool.connect();
  try {
    const b = req.body || {};
    const lotId = b.lot_id;
    const actualQty = Number(b.actual_qty);
    const reason = String(b.reason || 'ปรับยอดตรวจนับสต็อก').trim();
    if (!lotId || !Number.isFinite(actualQty) || actualQty < 0) {
      return res.status(400).json({ ok: false, error: 'กรุณาระบุยอดตรวจนับจริง (>= 0)' });
    }
    await client.query('BEGIN');
    const lRes = await client.query('SELECT * FROM inventory_lots WHERE lot_id = $1 FOR UPDATE', [lotId]);
    const lot = lRes.rows[0];
    if (!lot) {
      await client.query('ROLLBACK');
      return res.status(404).json({ ok: false, error: 'ไม่พบ Lot สต็อก' });
    }
    const delta = Number((actualQty - Number(lot.qty_on_hand)).toFixed(4));
    const docNo = await nextMoveDocNo(client, `ADJ-${yymmdd()}`);
    await client.query(
      `UPDATE inventory_lots SET qty_on_hand = $2, status = $3, updated_at = NOW() WHERE lot_id = $1`,
      [lot.lot_id, actualQty, actualQty <= 0 ? 'DEPLETED' : 'ACTIVE']
    );
    await client.query(
      `INSERT INTO stock_movements (tx_type, doc_no, ref_doc, warehouse_code, product_id, lot_no, qty_delta, unit_cost_thb, notes, created_by)
       VALUES ('ADJUST_COUNT', $1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [docNo, lot.job_no || null, lot.warehouse_code, lot.product_id, lot.lot_no, delta, lot.unit_cost_thb, reason, req.user.username]
    );
    await client.query('COMMIT');
    res.json({ ok: true, doc_no: docNo, delta });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    client.release();
  }
});

// ============================================================================
// 7. PACKAGING PREP QUEUE & MRP SHORTAGE ALERTS
// ============================================================================
router.get('/api/wms/packaging-mrp', requireAuth, requireModule('wms'), async (_req, res) => {
  try {
    // A. Open Production Jobs requiring Cores & Boxes vs live WH-02 stock (matched via Express SKU)
    const queueRes = await query(
      `WITH wh_stock AS (
         SELECT p.product_id, p.item_code, p.express_sku, p.item_name,
                COALESCE(SUM(l.qty_on_hand) FILTER (WHERE l.qty_on_hand > 0), 0)::numeric(14,2) AS on_hand_qty
         FROM products p
         LEFT JOIN inventory_lots l ON l.product_id = p.product_id AND l.warehouse_code IN ('WH-01','WH-02')
         GROUP BY p.product_id, p.item_code, p.express_sku, p.item_name
       ),
       issued_pkg AS (
         SELECT ref_doc AS job_no,
                SUM(ABS(qty_delta)) FILTER (WHERE notes ILIKE '%แกน%' OR notes ILIKE '%CORE%')::numeric(14,2) AS issued_cores,
                SUM(ABS(qty_delta)) FILTER (WHERE notes ILIKE '%กล่อง%' OR notes ILIKE '%BOX%')::numeric(14,2) AS issued_boxes
         FROM stock_movements
         WHERE tx_type = 'ISSUE_PKG' AND ref_doc IS NOT NULL
         GROUP BY ref_doc
       )
       SELECT j.job_id, j.job_no, j.due_date, j.job_status, j.target_rolls, j.produced_rolls,
              j.rolls_per_carton, j.core_code, j.box_code,
              c.customer_name,
              p.item_code, p.item_name,
              cm.express_sku AS core_sku, cm.core_name,
              bm.express_sku AS box_sku, bm.box_name,
              cs.product_id AS core_product_id, COALESCE(cs.on_hand_qty, 0) AS core_stock_qty,
              bs.product_id AS box_product_id, COALESCE(bs.on_hand_qty, 0) AS box_stock_qty,
              COALESCE(ip.issued_cores, 0) AS issued_cores,
              COALESCE(ip.issued_boxes, 0) AS issued_boxes
       FROM production_jobs j
       LEFT JOIN customers c ON c.customer_id = j.customer_id
       LEFT JOIN products p ON p.product_id = j.product_id
       LEFT JOIN core_master cm ON cm.core_code = j.core_code
       LEFT JOIN box_master bm ON bm.box_code = j.box_code
       LEFT JOIN wh_stock cs ON cs.express_sku IS NOT NULL AND cs.express_sku = cm.express_sku
       LEFT JOIN wh_stock bs ON bs.express_sku IS NOT NULL AND bs.express_sku = bm.express_sku
       LEFT JOIN issued_pkg ip ON ip.job_no = j.job_no
       WHERE j.job_status IN ('PLANNED', 'IN_PROGRESS')
       ORDER BY j.due_date ASC NULLS LAST, j.created_at DESC
       LIMIT 100`
    );

    const prepQueue = queueRes.rows.map((r) => {
      const reqCores = Math.ceil(Number(r.target_rolls || 0));
      const reqBoxes = Math.ceil(Number(r.target_rolls || 0) / Math.max(1, Number(r.rolls_per_carton || 6)));
      const remCores = Math.max(0, reqCores - Number(r.issued_cores || 0));
      const remBoxes = Math.max(0, reqBoxes - Number(r.issued_boxes || 0));
      const coreShort = Math.max(0, remCores - Number(r.core_stock_qty || 0));
      const boxShort = Math.max(0, remBoxes - Number(r.box_stock_qty || 0));
      return {
        ...r,
        req_cores: reqCores,
        req_boxes: reqBoxes,
        rem_cores: remCores,
        rem_boxes: remBoxes,
        core_shortage: coreShort,
        box_shortage: boxShort,
        prep_status: remCores === 0 && remBoxes === 0
          ? 'ISSUED'
          : (coreShort > 0 || boxShort > 0 ? 'SHORTAGE' : 'READY')
      };
    });

    // B. Low-Stock MRP Alerts (Products with min_stock_qty > 0 and below reorder point)
    const mrpRes = await query(
      `SELECT p.product_id, p.item_code, p.express_sku, p.item_name, p.product_group,
              p.category_name, p.base_unit, p.min_stock_qty, p.default_wh_code,
              COALESCE(SUM(l.qty_on_hand) FILTER (WHERE l.qty_on_hand > 0), 0)::numeric(14,2) AS on_hand_qty
       FROM products p
       LEFT JOIN inventory_lots l ON l.product_id = p.product_id
       WHERE p.is_active = TRUE AND p.min_stock_qty > 0
       GROUP BY p.product_id
       HAVING COALESCE(SUM(l.qty_on_hand) FILTER (WHERE l.qty_on_hand > 0), 0) < p.min_stock_qty
       ORDER BY (p.min_stock_qty - COALESCE(SUM(l.qty_on_hand) FILTER (WHERE l.qty_on_hand > 0), 0)) DESC
       LIMIT 100`
    );

    res.json({ ok: true, prep_queue: prepQueue, mrp_alerts: mrpRes.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

module.exports = router;
