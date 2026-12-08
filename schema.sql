-- ============================================================================
-- JSV INTERPRODUCTS CO., LTD. — UNIFIED ERP / MES / WMS / COSTING / AR-AP
-- Target Database : Neon PostgreSQL 16+ (jsv-erp-db, Region: Singapore)
-- Architecture    : Express (Accounting Master, Read-Only Sync)
--                   + Web App (Real-time Sales, MES, WMS WH-01/02/03, Costing, AR/AP)
-- Safe to re-run  : Uses IF NOT EXISTS & ON CONFLICT DO NOTHING
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- MODULE 1: CORE AUTH, RBAC & MASTER DATA
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
  user_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username        VARCHAR(60) UNIQUE NOT NULL,
  full_name       VARCHAR(150) NOT NULL,
  role_code       VARCHAR(30) NOT NULL, -- ADMIN, EXECUTIVE, SALES_MGR, SALES, PLANNER, PROD_MGR, PROD_SUP, OPERATOR, WAREHOUSE, ACCOUNTING
  password_hash   TEXT NOT NULL,
  phone           VARCHAR(40),
  line_id         VARCHAR(80),
  email           VARCHAR(120),
  sales_zone      VARCHAR(60),
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS system_settings (
  setting_key     VARCHAR(100) PRIMARY KEY,
  setting_label   VARCHAR(200),
  setting_value   TEXT NOT NULL,
  category        VARCHAR(50) DEFAULT 'GENERAL',
  updated_by      VARCHAR(80),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS warehouses (
  warehouse_code  VARCHAR(20) PRIMARY KEY, -- WH-01, WH-02, WH-03
  warehouse_name  VARCHAR(150) NOT NULL,
  warehouse_type  VARCHAR(30) NOT NULL,    -- TRADING, RAW_PACKAGING, FINISHED_GOODS
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customers (
  customer_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  express_code      VARCHAR(40) UNIQUE,    -- รหัสลูกค้า Express (เช่น 0001-0434)
  customer_name     VARCHAR(250) NOT NULL,
  tax_id            VARCHAR(30),
  branch_name       VARCHAR(80) DEFAULT 'สำนักงานใหญ่',
  address           TEXT,
  contact_name      VARCHAR(120),
  phone             VARCHAR(80),
  email             VARCHAR(150),
  sales_owner       VARCHAR(80),
  payment_term      VARCHAR(20) NOT NULL DEFAULT 'CREDIT', -- CASH, CREDIT
  credit_days       INTEGER NOT NULL DEFAULT 30,
  credit_limit_thb  NUMERIC(14,2) NOT NULL DEFAULT 0,
  billing_schedule  TEXT,                  -- รอบวางบิล (จาก 1F3.csv เช่น ทุกวันที่ 25 / สิ้นเดือน)
  payment_schedule  TEXT,                  -- รอบโอนจ่าย (เช่น ทุกวันที่ 15, 30 ของเดือนถัดไป)
  is_cash_only      BOOLEAN NOT NULL DEFAULT FALSE, -- ล็อคขายเงินสด (กรณีหนี้เสีย/เกินกำหนด)
  status            VARCHAR(20) NOT NULL DEFAULT 'ACTIVE', -- ACTIVE, INACTIVE, HOLD
  notes             TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS suppliers (
  supplier_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  express_code      VARCHAR(40) UNIQUE,    -- รหัสผู้จำหน่าย Express (APMAS)
  supplier_name     VARCHAR(250) NOT NULL,
  tax_id            VARCHAR(30),
  address           TEXT,
  contact_name      VARCHAR(120),
  phone             VARCHAR(80),
  email             VARCHAR(150),
  payment_term      VARCHAR(20) NOT NULL DEFAULT 'CREDIT',
  credit_days       INTEGER NOT NULL DEFAULT 30,
  category          VARCHAR(60),           -- RESIN, CORE_BOX, SUPPLY, GENERAL
  status            VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS core_master (
  core_code         VARCHAR(40) PRIMARY KEY, -- เช่น CORE-2IN-50CM-270, CORE-3IN-50CM
  core_name         VARCHAR(180) NOT NULL,
  diameter_inch     NUMERIC(4,1) NOT NULL DEFAULT 2,
  length_mm         INTEGER NOT NULL DEFAULT 500,
  weight_kg         NUMERIC(8,4) NOT NULL DEFAULT 0,
  express_sku       VARCHAR(40),             -- เช่น 00-0168, 00-0338
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS box_master (
  box_code          VARCHAR(40) PRIMARY KEY, -- เช่น A24, B24, C24, D24
  box_name          VARCHAR(180) NOT NULL,
  rolls_per_carton  INTEGER NOT NULL DEFAULT 6,
  weight_kg         NUMERIC(8,4) NOT NULL DEFAULT 0,
  express_sku       VARCHAR(40),             -- เช่น 00-0173
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  product_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_code           VARCHAR(50) UNIQUE NOT NULL, -- HR-94, MR-12, SL-05, SUP-001, 00-0168
  express_sku         VARCHAR(50),                 -- รหัสสินค้า Express (normalize ตัดขีดท้าย)
  item_name           VARCHAR(250) NOT NULL,
  product_group       VARCHAR(30) NOT NULL,        -- HAND_ROLL, MACHINE_ROLL, SLIT_ROLL, SUPPLY, RESIN, CORE, BOX, CAP
  category_name       VARCHAR(120),                -- หมวดหมู่สินค้า (แก้ไขได้อิสระ)
  base_unit           VARCHAR(30) NOT NULL DEFAULT 'ม้วน', -- หน่วยฐานสำหรับเทียบยอด WMS vs Express
  rolls_per_carton    INTEGER DEFAULT 6,
  pack_info           VARCHAR(200),                -- เช่น 72 ม้วน/ลัง · จำหน่ายยกลัง
  net_film_weight_kg  NUMERIC(10,4) DEFAULT 0,
  core_weight_kg      NUMERIC(10,4) DEFAULT 0,
  gross_weight_kg     NUMERIC(10,4) DEFAULT 0,
  core_code           VARCHAR(40) REFERENCES core_master(core_code),
  box_code            VARCHAR(40) REFERENCES box_master(box_code),
  customer_id         UUID REFERENCES customers(customer_id),
  price_min_thb       NUMERIC(12,2) DEFAULT 0,     -- ราคาขาย 1 (ขั้นต่ำ)
  price_std_thb       NUMERIC(12,2) DEFAULT 0,     -- ราคาขาย 2 (มาตรฐาน)
  std_cost_thb        NUMERIC(12,4) DEFAULT 0,
  min_stock_qty       NUMERIC(12,2) DEFAULT 0,     -- จุดสั่งซื้อ (MRP / Reorder Point)
  default_wh_code     VARCHAR(20) REFERENCES warehouses(warehouse_code),
  production_note     TEXT,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_products_express_sku ON products(express_sku);
CREATE INDEX IF NOT EXISTS idx_products_group ON products(product_group);

-- ตารางกลางจับคู่รหัสสินค้า Express ↔ รหัสภายในเว็บ (กัน Diff ปลอมจากรหัส/หน่วยไม่ตรงกัน)
CREATE TABLE IF NOT EXISTS sku_crosswalk (
  crosswalk_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  express_sku_raw   VARCHAR(60) NOT NULL,          -- เช่น '00-0382-'
  express_sku_norm  VARCHAR(60) NOT NULL,          -- เช่น '00-0382'
  product_id        UUID NOT NULL REFERENCES products(product_id),
  uom_factor        NUMERIC(12,4) NOT NULL DEFAULT 1, -- ตัวคูณแปลงหน่วย Express -> Base Unit เว็บ
  notes             VARCHAR(200),
  UNIQUE (express_sku_norm, product_id)
);

-- ============================================================================
-- MODULE 2: SALES & PRODUCTION MES
-- ============================================================================

CREATE TABLE IF NOT EXISTS quotations (
  quote_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_no          VARCHAR(40) UNIQUE NOT NULL,
  quote_date        DATE NOT NULL DEFAULT CURRENT_DATE,
  valid_until       DATE,
  customer_id       UUID REFERENCES customers(customer_id),
  customer_name     VARCHAR(250) NOT NULL,
  payment_term      VARCHAR(20) DEFAULT 'CREDIT',
  credit_days       INTEGER DEFAULT 30,
  subtotal_thb      NUMERIC(14,2) NOT NULL DEFAULT 0,
  discount_thb      NUMERIC(14,2) NOT NULL DEFAULT 0,
  vat_thb           NUMERIC(14,2) NOT NULL DEFAULT 0,
  grand_total_thb   NUMERIC(14,2) NOT NULL DEFAULT 0,
  status            VARCHAR(30) NOT NULL DEFAULT 'DRAFT', -- DRAFT, SENT, APPROVED, CONVERTED, CANCELLED
  remarks           TEXT,
  sales_user_id     UUID REFERENCES users(user_id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS quotation_items (
  quote_item_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id          UUID NOT NULL REFERENCES quotations(quote_id) ON DELETE CASCADE,
  line_no           INTEGER NOT NULL,
  product_id        UUID REFERENCES products(product_id),
  item_code         VARCHAR(50),
  item_name         VARCHAR(250) NOT NULL,
  quantity          NUMERIC(12,2) NOT NULL,
  unit              VARCHAR(30) NOT NULL,
  unit_price_thb    NUMERIC(12,2) NOT NULL,
  discount_thb      NUMERIC(12,2) NOT NULL DEFAULT 0,
  line_total_thb    NUMERIC(14,2) NOT NULL,
  policy_pass       BOOLEAN NOT NULL DEFAULT TRUE,
  spec_notes        TEXT
);

CREATE TABLE IF NOT EXISTS sales_orders (
  so_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  so_no             VARCHAR(40) UNIQUE NOT NULL,
  so_date           DATE NOT NULL DEFAULT CURRENT_DATE,
  delivery_date     DATE,
  customer_id       UUID REFERENCES customers(customer_id),
  customer_name     VARCHAR(250) NOT NULL,
  customer_po       VARCHAR(80),
  quote_id          UUID REFERENCES quotations(quote_id),
  payment_term      VARCHAR(20) DEFAULT 'CREDIT',
  credit_days       INTEGER DEFAULT 30,
  credit_check_pass BOOLEAN NOT NULL DEFAULT TRUE, -- ผลเช็กวงเงิน/หนี้ค้าง AR ก่อนเปิด SO
  approval_status   VARCHAR(30) NOT NULL DEFAULT 'APPROVED', -- PENDING_APPROVAL, APPROVED, REJECTED, CANCELLED
  approved_by       VARCHAR(80),
  approved_at       TIMESTAMPTZ,
  total_amount_thb  NUMERIC(14,2) NOT NULL DEFAULT 0,
  remarks           TEXT,
  created_by        VARCHAR(80),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sales_order_items (
  so_item_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  so_id             UUID NOT NULL REFERENCES sales_orders(so_id) ON DELETE CASCADE,
  line_no           INTEGER NOT NULL,
  product_id        UUID REFERENCES products(product_id),
  item_code         VARCHAR(50),
  item_name         VARCHAR(250) NOT NULL,
  quantity_rolls    NUMERIC(12,2) NOT NULL,
  quantity_cartons  NUMERIC(12,2) DEFAULT 0,
  unit              VARCHAR(30) NOT NULL DEFAULT 'ม้วน',
  unit_price_thb    NUMERIC(12,2) NOT NULL DEFAULT 0,
  core_code         VARCHAR(40),
  box_code          VARCHAR(40),
  core_weight_kg    NUMERIC(8,4) DEFAULT 0,
  net_film_wt_kg    NUMERIC(8,4) DEFAULT 0,
  production_note   TEXT,
  line_status       VARCHAR(30) NOT NULL DEFAULT 'OPEN' -- OPEN, PARTIAL_PLANNED, PLANNED, COMPLETED, CANCELLED
);

CREATE TABLE IF NOT EXISTS production_jobs (
  job_id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_no              VARCHAR(40) UNIQUE NOT NULL,
  job_date            DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date            DATE,
  so_id               UUID REFERENCES sales_orders(so_id),
  so_item_id          UUID REFERENCES sales_order_items(so_item_id),
  customer_id         UUID REFERENCES customers(customer_id),
  product_id          UUID REFERENCES products(product_id),
  production_route    VARCHAR(30) NOT NULL DEFAULT 'JUMBO_REWIND', -- JUMBO_REWIND, DIRECT_BLOW
  target_rolls        NUMERIC(12,2) NOT NULL,
  produced_rolls      NUMERIC(12,2) NOT NULL DEFAULT 0,
  core_code           VARCHAR(40),
  box_code            VARCHAR(40),
  core_weight_kg      NUMERIC(8,4) DEFAULT 0,
  net_film_wt_kg      NUMERIC(8,4) DEFAULT 0,
  rolls_per_carton    INTEGER DEFAULT 6,
  production_note     TEXT,
  job_status          VARCHAR(30) NOT NULL DEFAULT 'PLANNED', -- PLANNED, IN_PROGRESS, COMPLETED, CLOSED, CANCELLED
  created_by          VARCHAR(80),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mixing_runs (
  mix_run_id          VARCHAR(50) PRIMARY KEY,
  operational_date    DATE NOT NULL,
  shift_code          VARCHAR(20) NOT NULL,
  formula_type        VARCHAR(30) NOT NULL DEFAULT 'HAND', -- HAND, MACHINE, SPECIAL
  components_json     JSONB NOT NULL DEFAULT '[]'::jsonb,  -- สูตรเม็ดแบบ Dynamic [{code, name, kg, unit_cost}]
  fresh_mixed_kg      NUMERIC(12,4) NOT NULL DEFAULT 0,
  fresh_mixed_cost    NUMERIC(14,2) NOT NULL DEFAULT 0,
  remaining_wip_kg    NUMERIC(12,4) NOT NULL DEFAULT 0,
  pool_unit_cost_kg   NUMERIC(12,4) NOT NULL DEFAULT 0,
  status              VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  recorded_by         VARCHAR(80),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS jumbo_rolls (
  jumbo_lot_id        VARCHAR(50) PRIMARY KEY,
  production_date     DATE NOT NULL,
  shift_code          VARCHAR(20),
  machine_code        VARCHAR(30),
  formula_type        VARCHAR(30) DEFAULT 'HAND',
  micron              VARCHAR(20),
  width_mm            INTEGER,
  initial_weight_kg   NUMERIC(12,4) NOT NULL,
  scrap_weight_kg     NUMERIC(12,4) NOT NULL DEFAULT 0,
  used_weight_kg      NUMERIC(12,4) NOT NULL DEFAULT 0,
  remaining_weight_kg NUMERIC(12,4) NOT NULL,
  unit_cost_per_kg    NUMERIC(12,4) NOT NULL DEFAULT 0, -- หลังดูดซับ Scrap แล้ว
  total_cost_thb      NUMERIC(14,2) NOT NULL DEFAULT 0,
  status              VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE', -- AVAILABLE, PARTIAL, CONSUMED
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rewind_runs (
  rewind_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id              UUID NOT NULL REFERENCES production_jobs(job_id),
  production_date     DATE NOT NULL,
  shift_code          VARCHAR(20),
  machine_code        VARCHAR(30),
  fg_lot_no           VARCHAR(50) UNIQUE NOT NULL,
  jumbo_lot_summary   TEXT,                               -- เช่น 'JMB-01, JMB-02'
  jumbo_splits_json   JSONB NOT NULL DEFAULT '[]'::jsonb, -- รองรับ Multi-Jumbo Split [{jumboLot, usedKg}]
  good_rolls          NUMERIC(12,2) NOT NULL DEFAULT 0,
  off_grade_rolls     NUMERIC(12,2) NOT NULL DEFAULT 0,
  actual_film_kg      NUMERIC(12,4) NOT NULL DEFAULT 0,
  scrap_kg            NUMERIC(12,4) NOT NULL DEFAULT 0,
  allocated_film_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
  recorded_by         VARCHAR(80),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- MODULE 3: WMS REAL-TIME INVENTORY (WH-01, WH-02, WH-03) & PACKAGING MRP
-- ============================================================================

CREATE TABLE IF NOT EXISTS inventory_lots (
  lot_id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_code      VARCHAR(20) NOT NULL REFERENCES warehouses(warehouse_code),
  product_id          UUID NOT NULL REFERENCES products(product_id),
  lot_no              VARCHAR(60) NOT NULL DEFAULT '',
  pallet_no           VARCHAR(40) DEFAULT '',
  job_no              VARCHAR(40),
  customer_id         UUID REFERENCES customers(customer_id),
  qty_on_hand         NUMERIC(14,4) NOT NULL DEFAULT 0,  -- Physical Qty (ในหน่วย Base Unit)
  weight_kg           NUMERIC(12,4) DEFAULT 0,
  unit_cost_thb       NUMERIC(12,4) NOT NULL DEFAULT 0,  -- ราคาทุน FIFO จาก Express
  received_date       DATE NOT NULL DEFAULT CURRENT_DATE,
  status              VARCHAR(20) NOT NULL DEFAULT 'ACTIVE', -- ACTIVE, DEPLETED, HOLD
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (warehouse_code, product_id, lot_no, pallet_no)
);
CREATE INDEX IF NOT EXISTS idx_inv_lots_wh_prod ON inventory_lots(warehouse_code, product_id);

CREATE TABLE IF NOT EXISTS stock_movements (
  movement_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  movement_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  tx_type             VARCHAR(30) NOT NULL, -- OPENING, RECEIVE_PO, RECEIVE_FG, ISSUE_PROD, ISSUE_PKG, DISPATCH_SALE, TRANSFER, ADJUST_COUNT, RETURN
  doc_no              VARCHAR(60) NOT NULL,
  ref_doc             VARCHAR(80),          -- PO / SO / JOB / Express INV
  warehouse_code      VARCHAR(20) NOT NULL REFERENCES warehouses(warehouse_code),
  product_id          UUID NOT NULL REFERENCES products(product_id),
  lot_no              VARCHAR(60) DEFAULT '',
  qty_delta           NUMERIC(14,4) NOT NULL, -- + รับเข้า / - จ่ายออก
  unit_cost_thb       NUMERIC(12,4) DEFAULT 0,
  notes               TEXT,
  created_by          VARCHAR(80)
);
CREATE INDEX IF NOT EXISTS idx_stock_mov_wh_prod ON stock_movements(warehouse_code, product_id, movement_at DESC);

CREATE TABLE IF NOT EXISTS so_packaging_queue (
  queue_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  so_id               UUID REFERENCES sales_orders(so_id),
  so_no               VARCHAR(40) NOT NULL,
  delivery_date       DATE,
  customer_name       VARCHAR(250),
  core_product_id     UUID REFERENCES products(product_id),
  box_product_id      UUID REFERENCES products(product_id),
  req_core_qty        NUMERIC(12,2) NOT NULL DEFAULT 0,
  issued_core_qty     NUMERIC(12,2) NOT NULL DEFAULT 0,
  req_box_qty         NUMERIC(12,2) NOT NULL DEFAULT 0,
  issued_box_qty      NUMERIC(12,2) NOT NULL DEFAULT 0,
  status              VARCHAR(20) NOT NULL DEFAULT 'PENDING', -- PENDING, PARTIAL, ISSUED
  closed_manually     BOOLEAN NOT NULL DEFAULT FALSE,
  issue_history_json  JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_counts (
  count_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  count_no            VARCHAR(40) UNIQUE NOT NULL,
  warehouse_code      VARCHAR(20) NOT NULL REFERENCES warehouses(warehouse_code),
  snapshot_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- จุด Cut-off ถ่ายยอดระบบก่อนเริ่มนับ
  status              VARCHAR(20) NOT NULL DEFAULT 'OPEN', -- OPEN, PENDING_APPROVAL, APPROVED, CANCELLED
  counted_by          VARCHAR(80),
  approved_by         VARCHAR(80),
  approved_at         TIMESTAMPTZ,
  notes               TEXT
);

CREATE TABLE IF NOT EXISTS stock_count_items (
  count_item_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  count_id            UUID NOT NULL REFERENCES stock_counts(count_id) ON DELETE CASCADE,
  product_id          UUID NOT NULL REFERENCES products(product_id),
  lot_no              VARCHAR(60) DEFAULT '',
  snapshot_qty        NUMERIC(14,4) NOT NULL,
  actual_qty          NUMERIC(14,4) NOT NULL,
  diff_qty            NUMERIC(14,4) GENERATED ALWAYS AS (actual_qty - snapshot_qty) STORED,
  reason              TEXT
);

-- ============================================================================
-- MODULE 4: COSTING ENGINE (PURE EXPRESS FIFO + JOB COSTING)
-- ============================================================================

CREATE TABLE IF NOT EXISTS job_costing_summary (
  job_cost_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id              UUID UNIQUE REFERENCES production_jobs(job_id),
  job_no              VARCHAR(40) NOT NULL,
  produced_rolls      NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_net_film_kg   NUMERIC(12,4) NOT NULL DEFAULT 0,
  film_cost_thb       NUMERIC(14,2) NOT NULL DEFAULT 0,
  packaging_cost_thb  NUMERIC(14,2) NOT NULL DEFAULT 0,
  conversion_cost_thb NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_job_cost_thb  NUMERIC(14,2) NOT NULL DEFAULT 0,
  cost_per_roll_thb   NUMERIC(12,4) NOT NULL DEFAULT 0,
  cost_per_kg_thb     NUMERIC(12,4) NOT NULL DEFAULT 0,
  calculated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  calculated_by       VARCHAR(80)
);

-- ============================================================================
-- MODULE 5: AR (ลูกหนี้การค้า) / AP (เจ้าหนี้การค้า) — ตัดบิลตามยอดโอน & รอบบิล
-- ============================================================================

-- 5A. ลูกหนี้การค้า (AR) — ซิงค์จาก Express ARTRN (บิลชั่วคราว / INV / CN / DN)
CREATE TABLE IF NOT EXISTS ar_invoices (
  ar_invoice_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  express_doc_no      VARCHAR(50) UNIQUE NOT NULL, -- เลขที่บิล Express (Idempotent Sync Key)
  doc_type            VARCHAR(20) NOT NULL,        -- TEMP_BILL (บิลชั่วคราว), TAX_INV, CN (ลดหนี้), DN (เพิ่มหนี้)
  customer_id         UUID REFERENCES customers(customer_id),
  express_cust_code   VARCHAR(40) NOT NULL,
  so_id               UUID REFERENCES sales_orders(so_id),
  invoice_date        DATE NOT NULL,
  billing_date        DATE,                        -- วันวางบิลจริง (ใช้นับวันครบกำหนดตามรอบลูกค้า)
  due_date            DATE NOT NULL,               -- วันครบกำหนดโอนชำระ
  subtotal_thb        NUMERIC(14,2) NOT NULL DEFAULT 0,
  vat_thb             NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_amount_thb    NUMERIC(14,2) NOT NULL DEFAULT 0, -- CN เป็นค่าติดลบ
  paid_amount_thb     NUMERIC(14,2) NOT NULL DEFAULT 0,
  wht_amount_thb      NUMERIC(14,2) NOT NULL DEFAULT 0,
  outstanding_thb     NUMERIC(14,2) GENERATED ALWAYS AS (total_amount_thb - paid_amount_thb - wht_amount_thb) STORED,
  is_dispatched       BOOLEAN NOT NULL DEFAULT FALSE,   -- true เมื่อคลัง WH-03 ยิงจ่ายขึ้นรถแล้ว (ใช้คำนวณ Committed)
  doc_status          VARCHAR(20) NOT NULL DEFAULT 'OPEN', -- OPEN, PARTIAL, PAID, VOIDED
  synced_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ar_inv_cust_due ON ar_invoices(customer_id, due_date) WHERE doc_status IN ('OPEN', 'PARTIAL');

CREATE TABLE IF NOT EXISTS ar_invoice_items (
  ar_item_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ar_invoice_id       UUID NOT NULL REFERENCES ar_invoices(ar_invoice_id) ON DELETE CASCADE,
  product_id          UUID REFERENCES products(product_id),
  express_sku         VARCHAR(50),
  qty_base_unit       NUMERIC(14,4) NOT NULL DEFAULT 0, -- ใช้คำนวณ Committed Stock กรณีบิลชั่วคราวยังไม่ขึ้นรถ
  unit_price_thb      NUMERIC(12,2) NOT NULL DEFAULT 0,
  line_total_thb      NUMERIC(14,2) NOT NULL DEFAULT 0
);

-- รับชำระเงินโอนจากลูกค้า (1 ยอดโอนสามารถตัดได้หลายบิลพร้อมกัน + หัก ณ ที่จ่าย WHT)
CREATE TABLE IF NOT EXISTS ar_receipts (
  receipt_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_no          VARCHAR(50) UNIQUE NOT NULL,
  customer_id         UUID REFERENCES customers(customer_id),
  receipt_date        DATE NOT NULL,
  payment_method      VARCHAR(20) NOT NULL DEFAULT 'TRANSFER', -- TRANSFER, CASH, CHEQUE
  bank_account        VARCHAR(80),
  cash_received_thb   NUMERIC(14,2) NOT NULL DEFAULT 0,
  wht_deducted_thb    NUMERIC(14,2) NOT NULL DEFAULT 0,
  bank_fee_thb        NUMERIC(12,2) NOT NULL DEFAULT 0,
  notes               TEXT,
  created_by          VARCHAR(80),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ar_receipt_allocations (
  alloc_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_id          UUID NOT NULL REFERENCES ar_receipts(receipt_id) ON DELETE CASCADE,
  ar_invoice_id       UUID NOT NULL REFERENCES ar_invoices(ar_invoice_id),
  allocated_cash_thb  NUMERIC(14,2) NOT NULL DEFAULT 0,
  allocated_wht_thb   NUMERIC(14,2) NOT NULL DEFAULT 0
);

-- 5B. เจ้าหนี้การค้า (AP) — ซิงค์จาก Express APTRN (บิลซื้อเม็ด/แกน/กล่อง/ซัพพลาย)
CREATE TABLE IF NOT EXISTS ap_bills (
  ap_bill_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  express_doc_no      VARCHAR(50) UNIQUE NOT NULL,
  doc_type            VARCHAR(20) NOT NULL DEFAULT 'PURCHASE_INV', -- PURCHASE_INV, CN, DN
  supplier_id         UUID REFERENCES suppliers(supplier_id),
  express_supp_code   VARCHAR(40) NOT NULL,
  po_no               VARCHAR(50),
  bill_date           DATE NOT NULL,
  due_date            DATE NOT NULL,
  subtotal_thb        NUMERIC(14,2) NOT NULL DEFAULT 0,
  vat_thb             NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_amount_thb    NUMERIC(14,2) NOT NULL DEFAULT 0,
  paid_amount_thb     NUMERIC(14,2) NOT NULL DEFAULT 0,
  wht_amount_thb      NUMERIC(14,2) NOT NULL DEFAULT 0,
  outstanding_thb     NUMERIC(14,2) GENERATED ALWAYS AS (total_amount_thb - paid_amount_thb - wht_amount_thb) STORED,
  three_way_matched   BOOLEAN NOT NULL DEFAULT FALSE, -- เทียบ 3 ทาง: PO <-> รับเข้าคลัง <-> บิลซื้อ
  doc_status          VARCHAR(20) NOT NULL DEFAULT 'OPEN', -- OPEN, PARTIAL, PAID, VOIDED
  synced_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ap_bills_supp_due ON ap_bills(supplier_id, due_date) WHERE doc_status IN ('OPEN', 'PARTIAL');

CREATE TABLE IF NOT EXISTS ap_payments (
  payment_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_no          VARCHAR(50) UNIQUE NOT NULL,
  supplier_id         UUID REFERENCES suppliers(supplier_id),
  payment_date        DATE NOT NULL,
  payment_method      VARCHAR(20) NOT NULL DEFAULT 'TRANSFER',
  bank_account        VARCHAR(80),
  cash_paid_thb       NUMERIC(14,2) NOT NULL DEFAULT 0,
  wht_withheld_thb    NUMERIC(14,2) NOT NULL DEFAULT 0,
  notes               TEXT,
  created_by          VARCHAR(80),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ap_payment_allocations (
  alloc_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id          UUID NOT NULL REFERENCES ap_payments(payment_id) ON DELETE CASCADE,
  ap_bill_id          UUID NOT NULL REFERENCES ap_bills(ap_bill_id),
  allocated_cash_thb  NUMERIC(14,2) NOT NULL DEFAULT 0,
  allocated_wht_thb   NUMERIC(14,2) NOT NULL DEFAULT 0
);

-- ============================================================================
-- MODULE 6: EXPRESS READ-ONLY SYNC & DAILY RECONCILIATION
-- ============================================================================

CREATE TABLE IF NOT EXISTS express_sync_runs (
  sync_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at         TIMESTAMPTZ,
  source_host         VARCHAR(100),
  tables_synced       TEXT,          -- STMAS, STCRD, ARMAS, ARTRN, APMAS, APTRN
  records_upserted    INTEGER DEFAULT 0,
  status              VARCHAR(20) NOT NULL DEFAULT 'RUNNING', -- RUNNING, SUCCESS, FAILED
  error_message       TEXT
);

CREATE TABLE IF NOT EXISTS express_stock_snapshots (
  snapshot_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  express_sku_norm    VARCHAR(60) NOT NULL,
  product_id          UUID REFERENCES products(product_id),
  warehouse_code      VARCHAR(20) REFERENCES warehouses(warehouse_code),
  express_qty         NUMERIC(14,4) NOT NULL DEFAULT 0,
  express_avg_cost    NUMERIC(12,4) NOT NULL DEFAULT 0,
  synced_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (express_sku_norm, warehouse_code)
);

CREATE TABLE IF NOT EXISTS reconciliation_daily (
  recon_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recon_date          DATE NOT NULL DEFAULT CURRENT_DATE,
  warehouse_code      VARCHAR(20) REFERENCES warehouses(warehouse_code),
  product_id          UUID REFERENCES products(product_id),
  physical_qty        NUMERIC(14,4) NOT NULL DEFAULT 0,
  committed_qty       NUMERIC(14,4) NOT NULL DEFAULT 0,
  express_qty         NUMERIC(14,4) NOT NULL DEFAULT 0,
  diff_qty            NUMERIC(14,4) GENERATED ALWAYS AS (physical_qty - express_qty) STORED,
  diff_category       VARCHAR(20) NOT NULL DEFAULT 'MATCHED', -- MATCHED, TIMING_DIFF, REAL_DIFF
  resolution_note     TEXT,
  resolved_by         VARCHAR(80),
  resolved_at         TIMESTAMPTZ
);

-- ============================================================================
-- VIEWS: REAL-TIME 3-BUCKET STOCK, AR AGING, AP DUE & CASH FLOW FORECAST
-- ============================================================================

-- 1. ยอดสต็อก 3 ช่อง (Physical / Committed / Available) เทียบกับ Express แบบ Real-Time
CREATE OR REPLACE VIEW v_wms_stock_availability AS
WITH phys AS (
  SELECT warehouse_code, product_id, SUM(qty_on_hand) AS physical_qty
  FROM inventory_lots
  WHERE status = 'ACTIVE'
  GROUP BY warehouse_code, product_id
),
comm AS (
  SELECT i.product_id, SUM(i.qty_base_unit) AS committed_qty
  FROM ar_invoice_items i
  JOIN ar_invoices h ON h.ar_invoice_id = i.ar_invoice_id
  WHERE h.doc_type IN ('TEMP_BILL', 'TAX_INV')
    AND h.doc_status <> 'VOIDED'
    AND h.is_dispatched = FALSE
  GROUP BY i.product_id
),
exp AS (
  SELECT warehouse_code, product_id, SUM(express_qty) AS express_qty
  FROM express_stock_snapshots
  GROUP BY warehouse_code, product_id
)
SELECT
  p.product_id,
  p.item_code,
  p.express_sku,
  p.item_name,
  p.base_unit,
  COALESCE(ph.warehouse_code, e.warehouse_code, p.default_wh_code) AS warehouse_code,
  COALESCE(ph.physical_qty, 0) AS physical_qty,
  COALESCE(c.committed_qty, 0) AS committed_qty,
  COALESCE(ph.physical_qty, 0) - COALESCE(c.committed_qty, 0) AS available_qty,
  COALESCE(e.express_qty, 0) AS express_qty,
  COALESCE(ph.physical_qty, 0) - COALESCE(e.express_qty, 0) AS diff_vs_express
FROM products p
LEFT JOIN phys ph ON ph.product_id = p.product_id
LEFT JOIN comm c  ON c.product_id = p.product_id
LEFT JOIN exp  e  ON e.product_id = p.product_id AND (e.warehouse_code = ph.warehouse_code OR ph.warehouse_code IS NULL)
WHERE p.is_active = TRUE;

-- 2. วิเคราะห์อายุหนี้ลูกหนี้การค้า (AR Aging) + เช็กวงเงินเครดิตก่อนเปิด SO
CREATE OR REPLACE VIEW v_ar_aging AS
SELECT
  c.customer_id,
  c.express_code,
  c.customer_name,
  c.credit_limit_thb,
  c.is_cash_only,
  c.billing_schedule,
  c.payment_schedule,
  COALESCE(SUM(CASE WHEN a.due_date >= CURRENT_DATE THEN a.outstanding_thb ELSE 0 END), 0) AS current_not_due,
  COALESCE(SUM(CASE WHEN CURRENT_DATE - a.due_date BETWEEN 1 AND 30 THEN a.outstanding_thb ELSE 0 END), 0) AS overdue_1_30,
  COALESCE(SUM(CASE WHEN CURRENT_DATE - a.due_date BETWEEN 31 AND 60 THEN a.outstanding_thb ELSE 0 END), 0) AS overdue_31_60,
  COALESCE(SUM(CASE WHEN CURRENT_DATE - a.due_date BETWEEN 61 AND 90 THEN a.outstanding_thb ELSE 0 END), 0) AS overdue_61_90,
  COALESCE(SUM(CASE WHEN CURRENT_DATE - a.due_date > 90 THEN a.outstanding_thb ELSE 0 END), 0) AS overdue_90_plus,
  COALESCE(SUM(a.outstanding_thb), 0) AS total_outstanding_thb
FROM customers c
LEFT JOIN ar_invoices a
  ON a.customer_id = c.customer_id
  AND a.doc_status IN ('OPEN', 'PARTIAL')
GROUP BY c.customer_id, c.express_code, c.customer_name, c.credit_limit_thb, c.is_cash_only, c.billing_schedule, c.payment_schedule;

-- 3. ประมาณการกระแสเงินสด (Cash Flow Forecast: 7 / 15 / 30 วัน)
CREATE OR REPLACE VIEW v_cashflow_forecast_summary AS
SELECT
  'NEXT_7_DAYS' AS bucket,
  (SELECT COALESCE(SUM(outstanding_thb), 0) FROM ar_invoices WHERE doc_status IN ('OPEN','PARTIAL') AND due_date <= CURRENT_DATE + INTERVAL '7 days') AS expected_ar_inflow_thb,
  (SELECT COALESCE(SUM(outstanding_thb), 0) FROM ap_bills    WHERE doc_status IN ('OPEN','PARTIAL') AND due_date <= CURRENT_DATE + INTERVAL '7 days') AS expected_ap_outflow_thb
UNION ALL
SELECT
  'NEXT_15_DAYS',
  (SELECT COALESCE(SUM(outstanding_thb), 0) FROM ar_invoices WHERE doc_status IN ('OPEN','PARTIAL') AND due_date <= CURRENT_DATE + INTERVAL '15 days'),
  (SELECT COALESCE(SUM(outstanding_thb), 0) FROM ap_bills    WHERE doc_status IN ('OPEN','PARTIAL') AND due_date <= CURRENT_DATE + INTERVAL '15 days')
UNION ALL
SELECT
  'NEXT_30_DAYS',
  (SELECT COALESCE(SUM(outstanding_thb), 0) FROM ar_invoices WHERE doc_status IN ('OPEN','PARTIAL') AND due_date <= CURRENT_DATE + INTERVAL '30 days'),
  (SELECT COALESCE(SUM(outstanding_thb), 0) FROM ap_bills    WHERE doc_status IN ('OPEN','PARTIAL') AND due_date <= CURRENT_DATE + INTERVAL '30 days');

-- ============================================================================
-- SEED BASELINE MASTER DATA (IDEMPOTENT)
-- ============================================================================

INSERT INTO warehouses (warehouse_code, warehouse_name, warehouse_type) VALUES
  ('WH-01', 'คลังสินค้าทั่วไป / ซื้อมาขายไป (Trading)', 'TRADING'),
  ('WH-02', 'คลังวัตถุดิบและบรรจุภัณฑ์ (Raw & Packaging)', 'RAW_PACKAGING'),
  ('WH-03', 'คลังสินค้าสำเร็จรูป ฟิล์มยืด FG (Finished Goods)', 'FINISHED_GOODS')
ON CONFLICT (warehouse_code) DO NOTHING;

INSERT INTO core_master (core_code, core_name, diameter_inch, length_mm, weight_kg, express_sku) VALUES
  ('CORE-2IN-50CM-220', 'แกนกระดาษ 2 นิ้ว หน้ากว้าง 50 ซม. (220 กรัม)', 2, 500, 0.220, '00-0331'),
  ('CORE-2IN-50CM-270', 'แกนกระดาษ 2 นิ้ว หน้ากว้าง 50 ซม. (270 กรัม)', 2, 500, 0.270, '00-0168'),
  ('CORE-2IN-50CM-310', 'แกนกระดาษ 2 นิ้ว หน้ากว้าง 50 ซม. (310 กรัม)', 2, 500, 0.310, '00-0167'),
  ('CORE-2IN-50CM-400', 'แกนกระดาษ 2 นิ้ว หน้ากว้าง 50 ซม. (400 กรัม)', 2, 500, 0.400, '00-0169'),
  ('CORE-2IN-50CM-540', 'แกนกระดาษ 2 นิ้ว หน้ากว้าง 50 ซม. (540 กรัม)', 2, 500, 0.540, '00-0224'),
  ('CORE-3IN-50CM',     'แกนกระดาษ 3 นิ้ว หน้ากว้าง 50 ซม. (850 กรัม)', 3, 500, 0.850, '00-0338')
ON CONFLICT (core_code) DO NOTHING;

INSERT INTO system_settings (setting_key, setting_label, setting_value, category) VALUES
  ('COMPANY_NAME_TH', 'ชื่อบริษัท (ไทย)', 'บริษัท เจเอสวี อินเตอร์โปรดักส์ จำกัด', 'COMPANY'),
  ('COMPANY_NAME_EN', 'ชื่อบริษัท (อังกฤษ)', 'JSV INTERPRODUCTS CO., LTD.', 'COMPANY'),
  ('ACTIVE_PERIOD_MONTH', 'งวดบัญชีที่กำลังใช้งาน', '12/2569', 'ACCOUNTING'),
  ('CONV_RATE_JUMBO_REWIND', 'ค่าแปรรูปเป่า+กรอ (บาท/กก.)', '6.50', 'COSTING'),
  ('REGRIND_UNIT_COST', 'ต้นทุนเม็ดบด Regrind (บาท/กก.)', '0.00', 'COSTING')
ON CONFLICT (setting_key) DO NOTHING;
