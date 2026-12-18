/**
 * ============================================================================
 * JSV STRETCH FILM COSTING SYSTEM & MES (V3.4 TEXT PARSER & GROSS WEIGHT PRODUCTION)
 * บริษัท เจเอสวี อินเตอร์โปรดักส์ จำกัด (JSV INTER PRODUCTS CO., LTD.)
 * ============================================================================
 * File: Code.gs (Google Apps Script Backend, Database Engine & REST/RPC API)
 * Architecture:
 *  - 16-Sheet Google Sheets Relational Database with Schema Normalization
 *  - Concurrency Control via LockService.getScriptLock().tryLock(10000)
 *  - Strict Role-Based Access Control (enforceAdminRole)
 *  - Express Accounting CSV Parser (STTRN5 Internal Issues & 773 Sales Summary)
 *  - FIFO Resin Mixing & Weighted Average WIP Pool Engine
 *  - 3-Pathway Extrusion & Buddhist Era Date Jumbo Lot Engine (DD/MM/YYYY)
 *  - Auto-FIFO LOT Spillover Rewinding & Slitting Engine with Full Reversal
 *  - 1-Sheet Production Order (JOB) Costing & Packaging Variance Engine
 *  - Sales Matching, COGS Allocation, Credit Notes & FG Inventory Valuation
 *  - Safe Demo Data Engine (-DEMO / [DEMO] Isolation)
 * ============================================================================
 */

const SYSTEM_CONFIG = {
  SPREADSHEET_ID: '1UTkvwpHbTRWFxiQbF4YZsTPmkQFf56r11lc2YQ8ihAU',
  BACKUP_FOLDER_ID: '12OgSeVdWG4ac6vPef0fn_bFPWmrE-kXD',
  DRIVE_ARCHIVE_FOLDER_ID: '1XCLfmNjgJY7ZepxpdW4YI-bNHsGA1vxB',
  GAS_EXEC_URL: 'https://script.google.com/macros/s/AKfycbw7Pq5thIMzwrL4upSAmofkGF3chlPpAvUli_2-nmnKj27CxsRJ2oSk50DkXYfgxo1x/exec',
  COMPANY_LOGO_URL: 'https://i.ibb.co/zhCpP59z/JSV.jpg',
  COMPANY_NAME_TH: 'บริษัท เจเอสวี อินเตอร์โปรดักส์ จำกัด',
  COMPANY_NAME_EN: 'JSV INTER PRODUCTS CO., LTD.',
  SYSTEM_VERSION: '8.34.0-PRODUCTION',
  LOCK_TIMEOUT_MS: 10000
};

/**
 * โครงสร้างตารางฐานข้อมูล Google Sheets ทั้ง 16 ชีต (ตรงกับ index.html 100%)
 */
const DB_SCHEMA = {
  system_settings: [
    'setting_key', 'setting_label', 'setting_value', 'unit', 'category', 'updated_at', 'updated_by'
  ],
  users: [
    'user_id', 'username', 'full_name', 'role', 'email', 'status', 'last_login', 'password_hash', 'password_updated_at'
  ],
  master_items: [
    'item_id', 'item_category', 'item_code', 'item_name', 'bag_weight_kg', 'std_unit_cost', 'status'
  ],
  standard_formulas: [
    'formula_id', 'formula_type', 'formula_name', 'bags_7420A', 'bags_3518', 'bags_3812',
    'kg_glue', 'total_bags_main', 'total_kg_per_batch', 'updated_at', 'status', 'components_json'
  ],
  import_batches: [
    'batch_id', 'import_date', 'source_system', 'doc_type', 'file_name', 'drive_file_id',
    'drive_file_url', 'total_rows', 'valid_rows', 'error_rows', 'imported_by', 'status', 'file_hash'
  ],
  material_issues: [
    'issue_id', 'express_doc_no', 'issue_date', 'shift_code', 'material_code', 'material_name',
    'issued_qty_kg', 'used_mixing_qty_kg', 'remaining_unmixed_kg', 'unit_cost_thb', 'total_cost_thb',
    'fifo_status', 'status'
  ],
  mixing_runs: [
    'mixing_run_id', 'operational_date', 'shift_code', 'shift_window', 'formula_type', 'mic',
    'bags_7420A', 'bags_3518', 'bags_3812', 'kg_glue', 'prev_wip_carry_in_kg', 'prev_wip_cost_thb',
    'fresh_mixed_bags', 'fresh_mixed_kg', 'fresh_mixed_cost_thb', 'total_pool_available_kg',
    'used_in_production_kg', 'remaining_wip_carry_out_kg', 'pool_unit_cost_per_kg', 'recorded_by', 'status', 'kg_regrind', 'components_json'
  ],
  production_runs: [
    'prod_run_id', 'timestamp_recorded', 'operational_date', 'shift_code', 'shift_window',
    'pathway_type', 'formula_type', 'mic', 'machine_code', 'width_spec', 'jumbo_rolls_count',
    'weight_per_roll_kg', 'mixing_run_ref', 'input_resin_kg', 'good_output_weight_kg', 'scrap_kg', 'unit_cost_per_kg',
    'total_film_cost_thb', 'jumbo_lot_id', 'direct_job_no', 'direct_rolls_qty', 'recorded_by', 'status'
  ],
  jumbo_rolls: [
    'jumbo_lot_id', 'prod_run_id', 'operational_date', 'shift_code', 'formula_type', 'spec_desc',
    'mic', 'original_weight_kg', 'rewound_weight_kg', 'slit_weight_kg', 'remaining_weight_kg',
    'unit_cost_per_kg', 'total_remaining_cost_thb', 'mass_balance_status', 'status', 'width_spec'
  ],
  rewinding_runs: [
    'rewind_run_id', 'rewind_date', 'shift_code', 'process_mode', 'jumbo_lot_id',
    'lots_used_breakdown_json', 'job_no', 'product_spec', 'rolls_produced_qty',
    'net_film_weight_per_roll_kg', 'total_net_film_weight_kg', 'lot_unit_cost_per_kg',
    'allocated_film_cost_thb', 'recorded_by', 'status'
  ],
  jobs: [
    'job_no', 'job_date', 'customer_code', 'customer_name', 'product_code', 'product_desc',
    'pathway_type', 'formula_type', 'mic', 'film_spec', 'net_film_weight_per_roll_kg',
    'order_rolls_qty', 'produced_rolls_qty', 'total_net_film_weight_kg', 'core_code',
    'core_qty_req', 'core_unit_cost', 'box_code', 'box_qty_req', 'box_unit_cost',
    'plug_code', 'plug_qty_req', 'plug_unit_cost', 'jumbo_lot_ref', 'film_cost_thb',
    'packaging_cost_thb', 'conversion_cost_thb', 'total_job_cost_thb', 'cost_per_roll_thb',
    'cost_per_kg_thb', 'prod_status', 'costing_status', 'version', 'core_weight_kg', 'packaging_ref_doc'
  ],
  job_material_issues: [
    'job_issue_doc_id', 'job_no', 'issue_date', 'customer_ref', 'core_code', 'core_req_qty',
    'core_issued_qty', 'core_unit_cost', 'core_total_cost', 'box_code', 'box_req_qty',
    'box_issued_qty', 'box_unit_cost', 'box_total_cost', 'plug_code', 'plug_req_qty',
    'plug_issued_qty', 'plug_unit_cost', 'plug_total_cost', 'total_allocated_pkg_cost',
    'over_issue_variance_thb', 'express_ref_docs', 'version', 'recorded_by', 'status'
  ],
  sales_allocations: [
    'alloc_id', 'invoice_no', 'invoice_date', 'doc_sub_type', 'customer_code', 'customer_name',
    'product_code', 'product_desc', 'job_no', 'jumbo_lot_id', 'matching_method', 'sold_rolls_qty',
    'net_film_weight_sold_kg', 'selling_price_per_roll', 'discount_thb', 'net_sales_thb',
    'unit_cost_per_roll_thb', 'cogs_thb', 'gross_profit_thb', 'gross_margin_pct', 'verified_by', 'status'
  ],
  unmatched_sales_queue: [
    'queue_id', 'invoice_no', 'invoice_date', 'customer_name', 'product_code', 'product_desc',
    'sold_rolls_qty', 'selling_price_per_roll', 'net_sales_thb', 'suggested_job_no', 'reason', 'status'
  ],
  inventory_valuation: [
    'inv_id', 'job_no', 'jumbo_lot_id', 'prod_date', 'product_code', 'product_desc',
    'pathway_type', 'produced_rolls_qty', 'sold_rolls_qty', 'remaining_rolls_qty',
    'net_weight_per_roll_kg', 'remaining_net_weight_kg', 'cost_per_roll_thb', 'cost_per_kg_thb',
    'total_inventory_value_thb', 'aging_days', 'core_weight_kg', 'amount_thb', 'status'
  ],
  cost_adjustments: [
    'adjustment_id', 'adjustment_date', 'job_no', 'adjustment_type', 'amount_thb',
    'reason', 'created_by', 'status', 'approved_by', 'approved_at'
  ],
  accounting_periods: [
    'period_id', 'period_year', 'period_month', 'status', 'closed_by',
    'closed_at', 'reopened_by', 'reopened_at', 'note'
  ],
  approval_audit_logs: [
    'log_id', 'timestamp', 'module_name', 'record_id', 'action_type', 'previous_status',
    'new_status', 'actor_name', 'actor_role', 'reason_note', 'snapshot_json'
  ],
  cost_spike_alerts: [
    'alert_id', 'detected_at', 'source_doc_no', 'doc_date', 'item_code', 'item_name',
    'item_category', 'old_unit_cost', 'new_unit_cost', 'pct_change', 'abs_diff_thb',
    'rule_layer', 'alert_reason', 'status', 'resolved_by', 'resolved_at', 'resolution_note'
  ]
};

const DATE_ONLY_FIELDS = [
  'import_date', 'issue_date', 'operational_date', 'rewind_date',
  'job_date', 'invoice_date', 'prod_date', 'jumbo_lot_id', 'jumbo_lot_ref'
];

const NUMERIC_FIELDS = [
  'bag_weight_kg', 'std_unit_cost', 'bags_7420A', 'bags_3518', 'bags_3812', 'kg_glue',
  'total_bags_main', 'total_kg_per_batch', 'total_rows', 'valid_rows', 'error_rows',
  'issued_qty_kg', 'used_mixing_qty_kg', 'remaining_unmixed_kg', 'unit_cost_thb', 'total_cost_thb',
  'prev_wip_carry_in_kg', 'prev_wip_cost_thb', 'fresh_mixed_bags', 'fresh_mixed_kg',
  'fresh_mixed_cost_thb', 'total_pool_available_kg', 'used_in_production_kg',
  'remaining_wip_carry_out_kg', 'pool_unit_cost_per_kg', 'jumbo_rolls_count',
  'weight_per_roll_kg', 'input_resin_kg', 'good_output_weight_kg', 'scrap_kg', 'unit_cost_per_kg', 'total_film_cost_thb',
  'direct_rolls_qty', 'original_weight_kg', 'rewound_weight_kg', 'slit_weight_kg',
  'remaining_weight_kg', 'total_remaining_cost_thb', 'rolls_produced_qty',
  'net_film_weight_per_roll_kg', 'total_net_film_weight_kg', 'lot_unit_cost_per_kg',
  'allocated_film_cost_thb', 'order_rolls_qty', 'produced_rolls_qty', 'core_qty_req',
  'core_unit_cost', 'box_qty_req', 'box_unit_cost', 'plug_qty_req', 'plug_unit_cost',
  'film_cost_thb', 'packaging_cost_thb', 'conversion_cost_thb', 'total_job_cost_thb',
  'cost_per_roll_thb', 'cost_per_kg_thb', 'core_req_qty', 'core_issued_qty', 'core_total_cost',
  'box_req_qty', 'box_issued_qty', 'box_total_cost', 'plug_req_qty', 'plug_issued_qty',
  'plug_total_cost', 'total_allocated_pkg_cost', 'over_issue_variance_thb', 'sold_rolls_qty',
  'net_film_weight_sold_kg', 'selling_price_per_roll', 'discount_thb', 'net_sales_thb',
  'unit_cost_per_roll_thb', 'cogs_thb', 'gross_profit_thb', 'gross_margin_pct',
  'remaining_rolls_qty', 'net_weight_per_roll_kg', 'remaining_net_weight_kg',
  'total_inventory_value_thb', 'aging_days', 'core_weight_kg', 'amount_thb',
  'old_unit_cost', 'new_unit_cost', 'pct_change', 'abs_diff_thb'
];

/**
 * ============================================================================
 * 1. WEB APP ENTRY POINTS (doGet, doPost, processClientRequest)
 * ============================================================================
 */
function doGet(e) {
  try {
    if (e && e.parameter && e.parameter.action) {
      const action = String(e.parameter.action).trim();
      let payload = {};
      if (e.parameter.payload) {
        try {
          payload = JSON.parse(e.parameter.payload);
        } catch (parseErr) {
          payload = {};
        }
      }
      const responseObj = processClientRequest(action, payload);
      const jsonText = JSON.stringify(responseObj);
      if (e.parameter.callback) {
        return ContentService
          .createTextOutput(e.parameter.callback + '(' + jsonText + ');')
          .setMimeType(ContentService.MimeType.JAVASCRIPT);
      }
      return ContentService
        .createTextOutput(jsonText)
        .setMimeType(ContentService.MimeType.JSON);
    }

    const template = HtmlService.createTemplateFromFile('index');
    return template.evaluate()
      .setTitle('JSV Stretch Film Costing System & MES (V3.3 Production)')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no');
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({
        status: 'error',
        success: false,
        message: 'doGet Error: ' + (err && err.message ? err.message : String(err))
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doPost(e) {
  try {
    let body = {};
    if (e && e.postData && e.postData.contents) {
      body = JSON.parse(e.postData.contents);
    } else if (e && e.parameter) {
      body = {
        action: e.parameter.action,
        payload: e.parameter.payload ? JSON.parse(e.parameter.payload) : {}
      };
    }
    const bridgeRes = handleCostingBridgePostIfApplicable(body);
    if (bridgeRes) {
      return ContentService
        .createTextOutput(JSON.stringify(bridgeRes))
        .setMimeType(ContentService.MimeType.JSON);
    }
    const action = String(body.action || '').trim();
    const payload = body.payload || {};
    const result = processClientRequest(action, payload);
    return ContentService
      .createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({
        status: 'error',
        success: false,
        message: 'doPost Error: ' + (err && err.message ? err.message : String(err))
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * ฟังก์ชันกลางสำหรับรับคำสั่งจากทั้ง google.script.run, doGet (JSONP) และ doPost (fetch)
 * ใช้ LockService ป้องกันการตัดสต็อก FIFO ชนกันเมื่อมีผู้ใช้งานพร้อมกันหลายคน
 */
function processClientRequest(action, payload) {
  const readOnlyActions = ['GET_INITIAL_DATA', 'GET_ESSENTIAL_DATA', 'GET_BACKGROUND_DATA', 'PING_CONNECTION', 'GET_REPORT_DATA', 'GET_BRIDGE_INBOX', 'GET_PROD_COSTING_BATCHES', 'GET_COST_SPIKE_ALERTS'];
  const needsLock = readOnlyActions.indexOf(action) === -1;
  const lock = LockService.getScriptLock();
  let lockAcquired = false;

  try {
    startTransactionContext();
    if (needsLock) {
      lockAcquired = lock.tryLock(SYSTEM_CONFIG.LOCK_TIMEOUT_MS);
      if (!lockAcquired) {
        return {
          status: 'error',
          success: false,
          message: 'ระบบกำลังประมวลผลรายการของพนักงานท่านอื่นอยู่ กรุณารอสักครู่แล้วกดทำรายการใหม่อีกครั้ง (Concurrency Lock Busy)'
        };
      }
    }
    const result = executeActionLogic(action, payload || {});
    return result;
  } catch (err) {
    return {
      status: 'error',
      success: false,
      message: err && err.message ? err.message : String(err),
      stack: err && err.stack ? String(err.stack) : ''
    };
  } finally {
    if (lockAcquired) {
      try {
        lock.releaseLock();
      } catch (ignoreErr) {}
    }
    clearTransactionContext();
  }
}

/**
 * ============================================================================
 * 2. DATE FORMATTING (พ.ศ. DD/MM/YYYY) & SCHEMA NORMALIZATION
 * ============================================================================
 */
function getThaiNowTimestamp() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  let yyyy = now.getFullYear();
  if (yyyy < 2400) yyyy += 543;
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return dd + '/' + mm + '/' + yyyy + ' ' + hh + ':' + min + ':' + ss;
}

function getThaiTodayDateString() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  let yyyy = now.getFullYear();
  if (yyyy < 2400) yyyy += 543;
  return dd + '/' + mm + '/' + yyyy;
}

/**
 * แปลงค่าวันที่ทุกรูปแบบให้เป็น DD/MM/YYYY (พ.ศ. เช่น 05/11/2569) เสมอ
 * หากมี suffix เช่น -DEMO ต่อท้ายรหัส Lot (05/11/2569-DEMO) จะคง suffix ไว้ให้ครบถ้วน
 */
function formatDateToThaiBE(val) {
  if (val === null || val === undefined || val === '') return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    const dd = String(val.getDate()).padStart(2, '0');
    const mm = String(val.getMonth() + 1).padStart(2, '0');
    let yyyy = val.getFullYear();
    if (yyyy < 2400) yyyy += 543;
    return dd + '/' + mm + '/' + yyyy;
  }

  const rawStr = String(val).trim();
  if (!rawStr || rawStr === '-' || rawStr === 'DIRECT') return rawStr;

  const demoSuffixMatch = rawStr.match(/(-DEMO.*)$/i);
  const suffix = demoSuffixMatch ? demoSuffixMatch[1] : '';
  const cleanStr = demoSuffixMatch ? rawStr.slice(0, rawStr.length - suffix.length).trim() : rawStr;

  // รูปแบบ DD/MM/YYYY หรือ D/M/YY
  const dmyMatch = cleanStr.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmyMatch) {
    const d = String(parseInt(dmyMatch[1], 10)).padStart(2, '0');
    const m = String(parseInt(dmyMatch[2], 10)).padStart(2, '0');
    let y = parseInt(dmyMatch[3], 10);
    if (y < 100) {
      y = y >= 50 ? 2500 + y : 2500 + y;
    } else if (y < 2400) {
      y += 543;
    }
    return d + '/' + m + '/' + y + suffix;
  }

  // รูปแบบ YYYY-MM-DD หรือ ISO
  const ymdMatch = cleanStr.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (ymdMatch) {
    let y = parseInt(ymdMatch[1], 10);
    const m = String(parseInt(ymdMatch[2], 10)).padStart(2, '0');
    const d = String(parseInt(ymdMatch[3], 10)).padStart(2, '0');
    if (y < 2400) y += 543;
    return d + '/' + m + '/' + y + suffix;
  }

  return rawStr;
}

function parseThaiDateToComparableNumber(dateStr) {
  const formatted = formatDateToThaiBE(dateStr);
  const m = String(formatted).match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return 0;
  return parseInt(m[3] + m[2] + m[1], 10);
}

function toSafeNumber(val, decimals) {
  if (val === null || val === undefined || val === '') return 0;
  const cleaned = String(val).replace(/,/g, '').trim();
  const num = parseFloat(cleaned);
  if (isNaN(num) || !isFinite(num)) return 0;
  if (typeof decimals === 'number') {
    const factor = Math.pow(10, decimals);
    return Math.round((num + Number.EPSILON) * factor) / factor;
  }
  return num;
}

/**
 * ป้องกันชื่อฟิลด์เหลื่อมกัน และจัดรูปแบบข้อมูลให้ตรงตาม DB_SCHEMA[sheetName] ทุกคอลัมน์
 */
function normalizeRecordForSchema(sheetName, rawRecord) {
  const schemaCols = DB_SCHEMA[sheetName];
  if (!schemaCols) return rawRecord || {};
  const src = rawRecord || {};
  const normalized = {};

  for (let i = 0; i < schemaCols.length; i++) {
    const col = schemaCols[i];
    let val = src[col];

    if (val === undefined) {
      if (col === 'operational_date' && src.prod_date) val = src.prod_date;
      else if (col === 'prod_date' && src.operational_date) val = src.operational_date;
      else if (col === 'jumbo_lot_ref' && src.jumbo_lot_id) val = src.jumbo_lot_id;
      else if (col === 'jumbo_lot_id' && src.jumbo_lot_ref) val = src.jumbo_lot_ref;
      else if (col === 'status' && src.prod_status) val = src.prod_status;
    }
    if (sheetName === 'jumbo_rolls' && col === 'width_spec' && (!val || String(val).trim() === '')) {
      const specMatch = String(src.spec_desc || '').match(/(\d+\s*CM)/i);
      val = specMatch ? specMatch[1].replace(/\s+/g, '').toUpperCase() : '50CM';
    }

    if (DATE_ONLY_FIELDS.indexOf(col) !== -1 && val !== undefined && val !== null && val !== '') {
      val = formatDateToThaiBE(String(val).replace(/^'+/, ''));
    } else if (NUMERIC_FIELDS.indexOf(col) !== -1) {
      val = toSafeNumber(val, 4);
    } else if (val === undefined || val === null) {
      val = '';
    } else if (Object.prototype.toString.call(val) === '[object Date]') {
      val = formatDateToThaiBE(val);
    } else {
      val = String(val);
      if (val.indexOf("'00-") === 0 || (val.charAt(0) === "'" && /code$/i.test(col))) {
        val = val.slice(1);
      }
    }

    normalized[col] = val;
  }

  return normalized;
}

/**
 * ============================================================================
 * 3. MASTER SEED DATA (PRODUCTION CLEAN STATE - NO MOCK TRANSACTIONS)
 * ============================================================================
 */
function getDefaultMtoSpecCatalog() {
  return [
    {
      mto_code: 'HR-1',
      express_code: '00-0085-',
      product_desc: 'ฟิล์มยืดพันมือ 50cm x 15mic x 2.0kg (สุทธิ) [HR-1]',
      pathway_type: 'HAND_JUMBO',
      formula_type: 'HAND',
      mic: '15',
      film_spec: '50CM x 15MIC',
      net_film_weight_per_roll_kg: 2.00,
      core_code: '00-0167-',
      rolls_per_box: 6,
      box_code: '00-0173-',
      plug_code: '00-0172-',
      plugs_per_roll: 0
    },
    {
      mto_code: 'HR-2',
      express_code: '00-0086-',
      product_desc: 'ฟิล์มยืดพันมือ 50cm x 17mic x 2.2kg (สุทธิ) [HR-2]',
      pathway_type: 'HAND_JUMBO',
      formula_type: 'HAND',
      mic: '17',
      film_spec: '50CM x 17MIC',
      net_film_weight_per_roll_kg: 2.20,
      core_code: '00-0167-',
      rolls_per_box: 6,
      box_code: '00-0173-',
      plug_code: '00-0172-',
      plugs_per_roll: 2
    },
    {
      mto_code: 'HR-3',
      express_code: '00-0089-',
      product_desc: 'ฟิล์มยืดพันมือ 50cm x 20mic x 2.5kg (สุทธิ) [HR-3]',
      pathway_type: 'HAND_JUMBO',
      formula_type: 'HAND',
      mic: '20',
      film_spec: '50CM x 20MIC',
      net_film_weight_per_roll_kg: 2.50,
      core_code: '00-0167-',
      rolls_per_box: 6,
      box_code: '00-0218-',
      plug_code: '00-0172-',
      plugs_per_roll: 2
    },
    {
      mto_code: 'MR-1',
      express_code: '00-0102-',
      product_desc: 'ฟิล์มยืดพันเครื่อง 50cm x 20mic x 15.0kg (สุทธิ) [MR-1]',
      pathway_type: 'MACHINE_JUMBO',
      formula_type: 'MACHINE',
      mic: '20',
      film_spec: '50CM x 20MIC',
      net_film_weight_per_roll_kg: 15.00,
      core_code: '00-0338-',
      rolls_per_box: 1,
      box_code: '00-0218-',
      plug_code: '00-0172-',
      plugs_per_roll: 0
    },
    {
      mto_code: 'MR-2',
      express_code: '00-0105-',
      product_desc: 'ฟิล์มยืดพันเครื่อง 50cm x 25mic x 16.0kg (สุทธิ) [MR-2]',
      pathway_type: 'MACHINE_JUMBO',
      formula_type: 'MACHINE',
      mic: '25',
      film_spec: '50CM x 25MIC',
      net_film_weight_per_roll_kg: 16.00,
      core_code: '00-0338-',
      rolls_per_box: 1,
      box_code: '00-0218-',
      plug_code: '00-0172-',
      plugs_per_roll: 0
    },
    {
      mto_code: 'SL-1',
      express_code: '00-0215-',
      product_desc: 'ฟิล์มยืดม้วนสลิต 10cm x 15mic x 0.45kg (สุทธิ) [SL-1]',
      pathway_type: 'HAND_JUMBO',
      formula_type: 'HAND',
      mic: '15',
      film_spec: '10CM x 15MIC',
      net_film_weight_per_roll_kg: 0.45,
      core_code: '00-0340-',
      rolls_per_box: 24,
      box_code: '00-0173-',
      plug_code: '00-0172-',
      plugs_per_roll: 0
    }
  ];
}

function getDefaultMasterSeedData() {
  const nowStr = getThaiNowTimestamp();
  return {
    system_settings: [
      {
        setting_key: 'CONV_COST_MACHINE_JUMBO',
        setting_label: 'อัตราต้นทุนแปรรูป - สูตรพันเครื่อง (Machine Jumbo)',
        setting_value: '8.50',
        unit: 'บาท/กก.',
        category: 'CONVERSION_COST',
        updated_at: nowStr,
        updated_by: 'System Init'
      },
      {
        setting_key: 'CONV_COST_HAND_JUMBO',
        setting_label: 'อัตราต้นทุนแปรรูป - สูตรพันมือ (Hand Jumbo)',
        setting_value: '9.20',
        unit: 'บาท/กก.',
        category: 'CONVERSION_COST',
        updated_at: nowStr,
        updated_by: 'System Init'
      },
      {
        setting_key: 'CONV_COST_DIRECT_INLINE',
        setting_label: 'อัตราต้นทุนแปรรูป - เป่าจบหน้าเครื่อง (Direct Inline)',
        setting_value: '7.80',
        unit: 'บาท/กก.',
        category: 'CONVERSION_COST',
        updated_at: nowStr,
        updated_by: 'System Init'
      },
      {
        setting_key: 'CONV_COST_SLITTING_EXTRA',
        setting_label: 'อัตราต้นทุนแปรรูปส่วนเพิ่ม - ซอยม้วนสลิต (Slitting Extra)',
        setting_value: '1.50',
        unit: 'บาท/กก.',
        category: 'CONVERSION_COST',
        updated_at: nowStr,
        updated_by: 'System Init'
      },
      {
        setting_key: 'AVAILABLE_MIC_LIST',
        setting_label: 'รายการความหนาไมครอน (MIC) ที่เปิดใช้งาน',
        setting_value: '9,11,12,15,17,20,25,30',
        unit: 'MIC',
        category: 'PRODUCTION_CONFIG',
        updated_at: nowStr,
        updated_by: 'System Init'
      },
      {
        setting_key: 'SHIFT_MORNING_WINDOW',
        setting_label: 'ช่วงเวลากะเช้า (Morning Shift)',
        setting_value: '08:00 - 20:00',
        unit: 'เวลา',
        category: 'PRODUCTION_CONFIG',
        updated_at: nowStr,
        updated_by: 'System Init'
      },
      {
        setting_key: 'SHIFT_NIGHT_WINDOW',
        setting_label: 'ช่วงเวลากะดึก (Night Shift)',
        setting_value: '20:00 - 08:00 (+1)',
        unit: 'เวลา',
        category: 'PRODUCTION_CONFIG',
        updated_at: nowStr,
        updated_by: 'System Init'
      },
      {
        setting_key: 'ACCOUNTING_PERIOD_LOCK',
        setting_label: 'สถานะการปิดงวดบัญชีต้นทุน (OPEN / LOCKED)',
        setting_value: 'OPEN',
        unit: 'สถานะ',
        category: 'ACCOUNTING_CONTROL',
        updated_at: nowStr,
        updated_by: 'System Init'
      },
      {
        setting_key: 'ACTIVE_PERIOD_MONTH',
        setting_label: 'งวดเดือนบัญชีปัจจุบัน (ดด/ปปปป)',
        setting_value: '11/2569',
        unit: 'งวด',
        category: 'ACCOUNTING_CONTROL',
        updated_at: nowStr,
        updated_by: 'System Init'
      },
      {
        setting_key: 'MTO_SPEC_CATALOG_JSON',
        setting_label: 'ตารางเชื่อมรหัสผลิต MTO (HR/MR/SL) กับรหัสบัญชี Express',
        setting_value: JSON.stringify(getDefaultMtoSpecCatalog()),
        unit: 'JSON',
        category: 'MTO_CATALOG',
        updated_at: nowStr,
        updated_by: 'System Init'
      }
    ],
    users: [
      {
        user_id: 'USR-001',
        username: 'admin',
        full_name: 'ผู้จัดการบัญชีต้นทุนและระบบ (Admin)',
        role: 'Admin',
        email: 'admin@jsvinterproducts.co.th',
        status: 'Active',
        last_login: nowStr
      },
      {
        user_id: 'USR-002',
        username: 'costing01',
        full_name: 'เจ้าหน้าที่บัญชีต้นทุน (Costing Officer)',
        role: 'Costing',
        email: 'costing@jsvinterproducts.co.th',
        status: 'Active',
        last_login: nowStr
      },
      {
        user_id: 'USR-003',
        username: 'prod01',
        full_name: 'หัวหน้ากะฝ่ายผลิต (Production Supervisor)',
        role: 'Production',
        email: 'production@jsvinterproducts.co.th',
        status: 'Active',
        last_login: nowStr
      },
      {
        user_id: 'USR-004',
        username: 'wh01',
        full_name: 'เจ้าหน้าที่คลังสินค้าและจัดส่ง (Warehouse)',
        role: 'Warehouse',
        email: 'warehouse@jsvinterproducts.co.th',
        status: 'Active',
        last_login: nowStr
      }
    ],
    master_items: [
      { item_id: 'ITM-001', item_category: 'RESIN', item_code: '00-0160-', item_name: 'เม็ดพลาสติก LLDPE 7420A', bag_weight_kg: 25, std_unit_cost: 47.50, status: 'Active' },
      { item_id: 'ITM-002', item_category: 'RESIN', item_code: '00-0161-', item_name: 'เม็ดพลาสติก EXCEED 3518', bag_weight_kg: 25, std_unit_cost: 54.50, status: 'Active' },
      { item_id: 'ITM-003', item_category: 'RESIN', item_code: '00-0162-', item_name: 'เม็ดพลาสติก 3812', bag_weight_kg: 25, std_unit_cost: 52.00, status: 'Active' },
      { item_id: 'ITM-004', item_category: 'RESIN', item_code: '00-0478-', item_name: 'เม็ดกาว Vistamaxx 6202', bag_weight_kg: 1, std_unit_cost: 82.00, status: 'Active' },
      { item_id: 'ITM-005', item_category: 'CORE', item_code: '00-0167-', item_name: 'แกนกระดาษ 2" x 51 CM. x T4.5', bag_weight_kg: 1, std_unit_cost: 7.15, status: 'Active' },
      { item_id: 'ITM-006', item_category: 'CORE', item_code: '00-0338-', item_name: 'แกนกระดาษ 3" x 51 CM. x 850g', bag_weight_kg: 1, std_unit_cost: 23.27, status: 'Active' },
      { item_id: 'ITM-007', item_category: 'CORE', item_code: '00-0340-', item_name: 'แกนกระดาษ 1" สำหรับม้วน Slit 10-15CM', bag_weight_kg: 1, std_unit_cost: 2.50, status: 'Active' },
      { item_id: 'ITM-008', item_category: 'BOX', item_code: '00-0173-', item_name: 'กล่องกระดาษ(B24) 530*290*195', bag_weight_kg: 1, std_unit_cost: 11.34, status: 'Active' },
      { item_id: 'ITM-009', item_category: 'BOX', item_code: '00-0218-', item_name: 'กล่องกระดาษ(E24) 530*215*225M', bag_weight_kg: 1, std_unit_cost: 10.61, status: 'Active' },
      { item_id: 'ITM-010', item_category: 'PLUG', item_code: '00-0172-', item_name: 'จุกพลาสติกสีดำ', bag_weight_kg: 1, std_unit_cost: 1.00, status: 'Active' }
    ],
    standard_formulas: [
      {
        formula_id: 'FML-MACHINE',
        formula_type: 'MACHINE',
        formula_name: 'สูตรพันเครื่องมาตรฐาน (Machine Stretch Film)',
        bags_7420A: 5,
        bags_3518: 7,
        bags_3812: 2,
        kg_glue: 8,
        total_bags_main: 14,
        total_kg_per_batch: 358,
        updated_at: nowStr,
        status: 'Active'
      },
      {
        formula_id: 'FML-HAND',
        formula_type: 'HAND',
        formula_name: 'สูตรพันมือมาตรฐาน (Hand Stretch Film)',
        bags_7420A: 7,
        bags_3518: 5,
        bags_3812: 2,
        kg_glue: 5,
        total_bags_main: 14,
        total_kg_per_batch: 355,
        updated_at: nowStr,
        status: 'Active'
      }
    ]
  };
}

/**
 * ============================================================================
 * 4. GOOGLE SHEETS DATABASE ENGINE & LOW-LEVEL I/O
 * ============================================================================
 */
// V3.5 PERFORMANCE OPTIMIZATION: IN-MEMORY CACHE & TRANSACTION CONTEXT
let _cachedSpreadsheet = null;
let _cachedSheets = {};
let _transactionContext = null;

function getSpreadsheet() {
  if (_cachedSpreadsheet) return _cachedSpreadsheet;
  try {
    _cachedSpreadsheet = SpreadsheetApp.openById(SYSTEM_CONFIG.SPREADSHEET_ID);
  } catch (err) {
    _cachedSpreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  }
  return _cachedSpreadsheet;
}

function getSheetByNameFast(sheetName) {
  if (_cachedSheets[sheetName]) return _cachedSheets[sheetName];
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    initializeDatabaseSheets(false);
    sheet = ss.getSheetByName(sheetName);
  }
  _cachedSheets[sheetName] = sheet;
  return sheet;
}

function startTransactionContext() {
  _transactionContext = {
    reads: {},
    writes: {},
    snapshots: {}
  };
}

function clearTransactionContext() {
  _transactionContext = null;
  _cachedSheets = {};
  _cachedSpreadsheet = null;
}

function initializeDatabaseSheets(forceReseedMaster) {
  const ss = getSpreadsheet();
  const seedData = getDefaultMasterSeedData();
  const sheetNames = Object.keys(DB_SCHEMA);

  for (let i = 0; i < sheetNames.length; i++) {
    const sheetName = sheetNames[i];
    const headers = DB_SCHEMA[sheetName];
    let sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
      _cachedSheets[sheetName] = sheet;
    }

    const lastCol = sheet.getLastColumn();
    const lastRow = sheet.getLastRow();
    let needHeaderWrite = false;

    if (lastRow === 0 || lastCol < headers.length) {
      needHeaderWrite = true;
    } else {
      const currentHeaders = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
      for (let c = 0; c < headers.length; c++) {
        if (String(currentHeaders[c]).trim() !== headers[c]) {
          needHeaderWrite = true;
          break;
        }
      }
    }

    if (needHeaderWrite) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length)
        .setBackground('#0f172a')
        .setFontColor('#ffffff')
        .setFontWeight('bold');
      sheet.setFrozenRows(1);
    }

    if (seedData[sheetName] && (sheet.getLastRow() <= 1 || forceReseedMaster === true)) {
      writeSheetRecords(sheetName, seedData[sheetName]);
    }
  }
  return true;
}

function readSheetRecords(sheetName) {
  // If transaction context is active and sheet already read in this transaction, use in-memory data
  if (_transactionContext && _transactionContext.reads[sheetName]) {
    return _transactionContext.reads[sheetName];
  }

  const headers = DB_SCHEMA[sheetName];
  if (!headers) throw new Error('ไม่พบโครงสร้างตาราง: ' + sheetName);

  const sheet = getSheetByNameFast(sheetName);
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) {
    if (_transactionContext) _transactionContext.reads[sheetName] = [];
    return [];
  }

  const lastCol = Math.max(sheet.getLastColumn(), headers.length);
  const sheetHeaderRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const colIndexMap = {};
  let hasNamedHeaders = false;
  for (let h = 0; h < sheetHeaderRow.length; h++) {
    const hName = String(sheetHeaderRow[h] || '').trim();
    if (hName) {
      colIndexMap[hName] = h;
      hasNamedHeaders = true;
    }
  }

  const values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  const records = [];
  for (let r = 0; r < values.length; r++) {
    const row = values[r];
    let isEmpty = true;
    const rawObj = {};
    for (let c = 0; c < headers.length; c++) {
      const colName = headers[c];
      const idx = hasNamedHeaders ? colIndexMap[colName] : c;
      const cellVal = (idx !== undefined && idx < row.length) ? row[idx] : '';
      if (cellVal !== '' && cellVal !== null && cellVal !== undefined) {
        isEmpty = false;
      }
      rawObj[colName] = cellVal;
    }
    if (!isEmpty) {
      records.push(normalizeRecordForSchema(sheetName, rawObj));
    }
  }

  if (_transactionContext) {
    _transactionContext.reads[sheetName] = records;
  }
  return records;
}

function readSheetsBatch(sheetNames) {
  const result = {};
  const requested = Array.isArray(sheetNames) ? sheetNames : [];
  for (let i = 0; i < requested.length; i++) {
    const sName = requested[i];
    result[sName] = readSheetRecords(sName);
  }
  return result;
}

function writeSheetRecords(sheetName, recordsArray) {
  const headers = DB_SCHEMA[sheetName];
  if (!headers) throw new Error('ไม่พบโครงสร้างตาราง: ' + sheetName);

  let sheet = getSheetByNameFast(sheetName);
  let isNew = false;
  if (!sheet) {
    const ss = getSpreadsheet();
    sheet = ss.insertSheet(sheetName);
    _cachedSheets[sheetName] = sheet;
    isNew = true;
  }

  const prevLastRow = sheet.getLastRow();
  let targetHeaders = headers.slice();

  if (!isNew && prevLastRow > 0 && sheet.getLastColumn() > 0) {
    const existingRow = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    const existingHeaders = [];
    for (let e = 0; e < existingRow.length; e++) {
      const hName = String(existingRow[e] || '').trim();
      if (hName) existingHeaders.push(hName);
    }
    if (existingHeaders.length > 0) {
      targetHeaders = existingHeaders.slice();
      let addedNew = false;
      for (let h = 0; h < headers.length; h++) {
        if (targetHeaders.indexOf(headers[h]) === -1) {
          targetHeaders.push(headers[h]);
          addedNew = true;
        }
      }
      if (addedNew) {
        sheet.getRange(1, 1, 1, targetHeaders.length).setValues([targetHeaders]);
      }
    } else {
      sheet.getRange(1, 1, 1, targetHeaders.length).setValues([targetHeaders]);
    }
  } else {
    sheet.getRange(1, 1, 1, targetHeaders.length).setValues([targetHeaders]);
    sheet.getRange(1, 1, 1, targetHeaders.length)
      .setBackground('#0f172a')
      .setFontColor('#ffffff')
      .setFontWeight('bold');
    sheet.setFrozenRows(1);
  }

  if (!recordsArray || recordsArray.length === 0) {
    if (prevLastRow > 1) {
      sheet.getRange(2, 1, prevLastRow - 1, targetHeaders.length).clearContent();
    }
    if (_transactionContext) _transactionContext.reads[sheetName] = [];
    return 0;
  }

  const isNeonRuntime = String((getSpreadsheet().getId && getSpreadsheet().getId()) || '').indexOf('NEON_') === 0;
  const rowsToWrite = [];
  for (let i = 0; i < recordsArray.length; i++) {
    const norm = normalizeRecordForSchema(sheetName, recordsArray[i]);
    const rowArr = [];
    for (let c = 0; c < targetHeaders.length; c++) {
      const colName = targetHeaders[c];
      let v = norm[colName] !== undefined ? norm[colName] : '';
      if (!isNeonRuntime && (DATE_ONLY_FIELDS.indexOf(colName) !== -1 || String(v).indexOf('00-') === 0)) {
        v = "'" + String(v);
      }
      rowArr.push(v);
    }
    rowsToWrite.push(rowArr);
  }

  // Batch Write data starting row 2 without clearContents() or re-formatting
  sheet.getRange(2, 1, rowsToWrite.length, targetHeaders.length).setValues(rowsToWrite);

  // Clear surplus rows if previous data was longer
  if (prevLastRow > rowsToWrite.length + 1) {
    sheet.getRange(rowsToWrite.length + 2, 1, prevLastRow - (rowsToWrite.length + 1), targetHeaders.length).clearContent();
  }

  if (_transactionContext) {
    _transactionContext.reads[sheetName] = recordsArray;
  }
  return rowsToWrite.length;
}

function batchAppendSheetRecords(sheetName, newRecordsArray) {
  if (!newRecordsArray || newRecordsArray.length === 0) return 0;
  const headers = DB_SCHEMA[sheetName];
  if (!headers) throw new Error('ไม่พบโครงสร้างตาราง: ' + sheetName);

  const sheet = getSheetByNameFast(sheetName);
  const startRow = sheet.getLastRow() + 1;

  const rowsToWrite = [];
  for (let i = 0; i < newRecordsArray.length; i++) {
    const norm = normalizeRecordForSchema(sheetName, newRecordsArray[i]);
    const rowArr = [];
    for (let c = 0; c < headers.length; c++) {
      const colName = headers[c];
      let v = norm[colName];
      if (DATE_ONLY_FIELDS.indexOf(colName) !== -1 || String(v).indexOf('00-') === 0) {
        v = "'" + String(v);
      }
      rowArr.push(v);
    }
    rowsToWrite.push(rowArr);
  }

  sheet.getRange(startRow, 1, rowsToWrite.length, headers.length).setValues(rowsToWrite);

  if (_transactionContext && _transactionContext.reads[sheetName]) {
    _transactionContext.reads[sheetName] = _transactionContext.reads[sheetName].concat(newRecordsArray);
  }
  return rowsToWrite.length;
}

function appendSheetRecord(sheetName, recordObj) {
  return batchAppendSheetRecords(sheetName, [recordObj]);
}

function hashUserPassword_(rawPassword) {
  const pwd = String(rawPassword || '');
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'JSV-COSTING-V1::' + pwd, Utilities.Charset.UTF_8);
  return bytes.map(function(b) {
    const v = (b < 0) ? (b + 256) : b;
    return (v < 16 ? '0' : '') + v.toString(16);
  }).join('');
}

function sanitizeUsersForClient_(users) {
  return (users || []).map(function(u) {
    return {
      user_id: u.user_id,
      username: u.username,
      full_name: u.full_name,
      role: u.role,
      email: u.email,
      status: u.status,
      last_login: u.last_login,
      password_updated_at: u.password_updated_at || '',
      has_custom_password: Boolean(String(u.password_hash || '').trim())
    };
  });
}

function getAllDatabaseTables() {
  initializeDatabaseSheets(false);
  const db = {};
  const sheetNames = Object.keys(DB_SCHEMA);
  for (let i = 0; i < sheetNames.length; i++) {
    const sName = sheetNames[i];
    const rows = readSheetRecords(sName);
    db[sName] = (sName === 'users') ? sanitizeUsersForClient_(rows) : rows;
  }
  return db;
}

/** Read only the requested sheets after a targeted operation such as Express import. */
function getDatabaseTablesByName(sheetNames) {
  const db = {};
  const requested = Array.isArray(sheetNames) ? sheetNames : [];
  for (let i = 0; i < requested.length; i++) {
    const sheetName = requested[i];
    if (DB_SCHEMA[sheetName]) {
      const rows = readSheetRecords(sheetName);
      db[sheetName] = (sheetName === 'users') ? sanitizeUsersForClient_(rows) : rows;
    }
  }
  return db;
}

/**
 * ============================================================================
 * 5. SECURITY, ROLE ENFORCEMENT & AUDIT LOGGING
 * ============================================================================
 */
function isAdminOrManagerRole_(roleStr) {
  const norm = String(roleStr || '').trim().toLowerCase();
  return norm === 'admin' || norm === 'manager' || norm === 'ผู้จัดการ';
}

function enforceAdminRole(payload, actionDesc) {
  const role = String((payload && (payload.actor_role || payload.role || payload.userRole)) || '').trim();
  if (!isAdminOrManagerRole_(role)) {
    throw new Error('ปฏิเสธการเข้าถึง (Access Denied): รายการ "' + (actionDesc || 'ผู้ดูแลระบบ') + '" ต้องดำเนินการโดยผู้ใช้งานสิทธิ์ Admin หรือ Manager (ผู้จัดการ) เท่านั้น (สิทธิ์ปัจจุบัน: ' + (role || 'ไม่ระบุ') + ')');
  }
  return true;
}

function enforceAdminOrSupervisorRole(payload, actionDesc) {
  const role = String((payload && (payload.actor_role || payload.role || payload.userRole)) || '').trim();
  const norm = role.toLowerCase();
  if (!isAdminOrManagerRole_(role) && norm !== 'supervisor' && norm !== 'production') {
    throw new Error('ปฏิเสธการเข้าถึง (Access Denied): รายการ "' + (actionDesc || 'อนุมัติส่งเม็ดเข้าถัง') + '" ต้องดำเนินการโดยสิทธิ์ Admin, Manager หรือ Supervisor เท่านั้น (สิทธิ์ปัจจุบัน: ' + (role || 'ไม่ระบุ') + ')');
  }
  return true;
}

/**
 * Dynamic Resin Component Helpers (Backward-Compatible with Legacy 4 Columns)
 */
function getWipTankGroup_(formulaType) {
  const s = String(formulaType || '').toUpperCase().trim();
  if (s.indexOf('MACHINE') !== -1 || s.indexOf('พันเครื่อง') !== -1) return 'MACHINE';
  return 'HAND';
}

function buildMasterByCodeMap_(masterItems) {
  const map = {};
  (masterItems || []).forEach(function(m) {
    if (m && m.item_code) map[String(m.item_code).trim()] = m;
  });
  return map;
}

function parseResinComponents_(sourceObj, masterByCode) {
  const mMap = masterByCode || {};
  let rawList = null;
  if (sourceObj && Array.isArray(sourceObj.components) && sourceObj.components.length > 0) {
    rawList = sourceObj.components;
  } else if (sourceObj && sourceObj.components_json) {
    try {
      const parsed = typeof sourceObj.components_json === 'string'
        ? JSON.parse(sourceObj.components_json)
        : sourceObj.components_json;
      if (Array.isArray(parsed) && parsed.length > 0) rawList = parsed;
    } catch (e) {}
  }

  if (rawList) {
    const out = [];
    const merged = {};
    for (let i = 0; i < rawList.length; i++) {
      const c = rawList[i] || {};
      const code = String(c.item_code || c.material_code || '').trim();
      if (!code) continue;
      const master = mMap[code] || null;
      const itemNameCheck = String(c.item_name || (master ? master.item_name : '')).toLowerCase();
      const isGlueItem = (code === '00-0478-' || /กาว|glue|vistamaxx/.test(itemNameCheck));
      const defaultBagW = isGlueItem ? 1 : (master ? toSafeNumber(master.bag_weight_kg, 2) : 25);
      const bagW = isGlueItem ? 1 : (toSafeNumber(c.bag_weight_kg, 2) > 0 ? toSafeNumber(c.bag_weight_kg, 2) : (defaultBagW > 0 ? defaultBagW : 25));
      const unit = isGlueItem ? 'KG' : String(c.unit || (bagW <= 1 ? 'KG' : 'BAG')).toUpperCase().trim();
      const qty = toSafeNumber(c.qty, 4);
      const kg = (c.kg !== undefined && c.kg !== null && c.kg !== '' && toSafeNumber(c.kg, 4) > 0 && qty <= 0)
        ? toSafeNumber(c.kg, 4)
        : toSafeNumber(unit === 'BAG' ? (qty * bagW) : qty, 4);
      if (qty <= 0 && kg <= 0) continue;
      if (merged[code]) {
        merged[code].qty = toSafeNumber(merged[code].qty + qty, 4);
        merged[code].kg = toSafeNumber(merged[code].kg + kg, 4);
      } else {
        const item = {
          item_code: code,
          item_name: String(c.item_name || (master ? master.item_name : code)).trim(),
          unit: unit,
          bag_weight_kg: bagW,
          qty: qty,
          kg: kg
        };
        merged[code] = item;
        out.push(item);
      }
    }
    return out;
  }

  // Fallback to legacy 4 columns
  const legacy = [];
  const b7420 = toSafeNumber(sourceObj && sourceObj.bags_7420A, 2);
  const b3518 = toSafeNumber(sourceObj && sourceObj.bags_3518, 2);
  const b3812 = toSafeNumber(sourceObj && sourceObj.bags_3812, 2);
  const kGlue = toSafeNumber(sourceObj && sourceObj.kg_glue, 4);
  if (b7420 > 0) legacy.push({ item_code: '00-0160-', item_name: (mMap['00-0160-'] && mMap['00-0160-'].item_name) || 'เม็ดพลาสติก LLDPE 7420A', unit: 'BAG', bag_weight_kg: 25, qty: b7420, kg: toSafeNumber(b7420 * 25, 4) });
  if (b3518 > 0) legacy.push({ item_code: '00-0161-', item_name: (mMap['00-0161-'] && mMap['00-0161-'].item_name) || 'เม็ดพลาสติก EXCEED 3518', unit: 'BAG', bag_weight_kg: 25, qty: b3518, kg: toSafeNumber(b3518 * 25, 4) });
  if (b3812 > 0) legacy.push({ item_code: '00-0162-', item_name: (mMap['00-0162-'] && mMap['00-0162-'].item_name) || 'เม็ดพลาสติก 3812', unit: 'BAG', bag_weight_kg: 25, qty: b3812, kg: toSafeNumber(b3812 * 25, 4) });
  if (kGlue > 0) legacy.push({ item_code: '00-0478-', item_name: (mMap['00-0478-'] && mMap['00-0478-'].item_name) || 'เม็ดกาว Vistamaxx 6202', unit: 'KG', bag_weight_kg: 1, qty: kGlue, kg: kGlue });
  return legacy;
}

function summarizeResinComponents_(components) {
  let b7420 = 0, b3518 = 0, b3812 = 0, kGlue = 0, totalBags = 0, totalKg = 0;
  (components || []).forEach(function(c) {
    const code = String(c.item_code || '').trim();
    const unit = String(c.unit || 'BAG').toUpperCase();
    const qty = toSafeNumber(c.qty, 4);
    const kg = toSafeNumber(c.kg, 4);
    if (unit === 'BAG') totalBags += qty;
    totalKg += kg;
    if (code === '00-0160-') b7420 = unit === 'BAG' ? qty : toSafeNumber(kg / 25, 2);
    else if (code === '00-0161-') b3518 = unit === 'BAG' ? qty : toSafeNumber(kg / 25, 2);
    else if (code === '00-0162-') b3812 = unit === 'BAG' ? qty : toSafeNumber(kg / 25, 2);
    else if (code === '00-0478-' || unit === 'KG' || toSafeNumber(c.bag_weight_kg, 2) <= 1) kGlue = toSafeNumber(kGlue + kg, 4);
  });
  return {
    bags_7420A: toSafeNumber(b7420, 2),
    bags_3518: toSafeNumber(b3518, 2),
    bags_3812: toSafeNumber(b3812, 2),
    kg_glue: toSafeNumber(kGlue, 4),
    total_bags: toSafeNumber(totalBags, 2),
    total_kg: toSafeNumber(totalKg, 4),
    components_json: JSON.stringify(components || [])
  };
}

function ensurePeriodOpen(settingsList) {
  const list = settingsList || readSheetRecords('system_settings');
  for (let i = 0; i < list.length; i++) {
    if (list[i].setting_key === 'ACCOUNTING_PERIOD_LOCK' && String(list[i].setting_value).toUpperCase() === 'LOCKED') {
      throw new Error('งวดบัญชีปัจจุบันถูกล็อกแล้ว (LOCKED) ไม่สามารถเพิ่ม แก้ไข หรือยกเลิกรายการได้ กรุณาติดต่อ Admin เพื่อปลดล็อกงวดบัญชี');
    }
  }
  return true;
}

function getActivePeriodString(settingsList) {
  try {
    const list = settingsList || readSheetRecords('system_settings');
    for (let i = 0; i < list.length; i++) {
      if (list[i].setting_key === 'ACTIVE_PERIOD_MONTH' && String(list[i].setting_value || '').trim()) {
        return String(list[i].setting_value).trim();
      }
    }
  } catch (ignore) {}
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyyBE = d.getFullYear() + 543;
  return mm + '/' + yyyyBE;
}

function appendAuditLog(moduleName, recordId, actionType, prevStatus, newStatus, actorName, actorRole, reasonNote, snapshotObj) {
  const logEntry = {
    log_id: 'LOG-' + new Date().getTime() + '-' + Math.floor(Math.random() * 900 + 100),
    timestamp: getThaiNowTimestamp(),
    module_name: moduleName || 'SYSTEM',
    record_id: recordId || '-',
    action_type: actionType || 'UPDATE',
    previous_status: prevStatus || '-',
    new_status: newStatus || '-',
    actor_name: actorName || 'System User',
    actor_role: actorRole || 'User',
    reason_note: reasonNote || '',
    snapshot_json: snapshotObj ? JSON.stringify(snapshotObj) : '{}'
  };
  appendSheetRecord('approval_audit_logs', logEntry);
  return logEntry;
}

function getConversionRateFromSettings(pathwayType, isSlitting, settingsRecords) {
  const settings = settingsRecords || readSheetRecords('system_settings');
  const map = {};
  for (let i = 0; i < settings.length; i++) {
    map[settings[i].setting_key] = toSafeNumber(settings[i].setting_value, 4);
  }
  let baseRate = 8.50;
  if (pathwayType === 'HAND_JUMBO') {
    baseRate = map.CONV_COST_HAND_JUMBO !== undefined ? map.CONV_COST_HAND_JUMBO : 9.20;
  } else if (pathwayType === 'DIRECT_INLINE') {
    baseRate = map.CONV_COST_DIRECT_INLINE !== undefined ? map.CONV_COST_DIRECT_INLINE : 7.80;
  } else {
    baseRate = map.CONV_COST_MACHINE_JUMBO !== undefined ? map.CONV_COST_MACHINE_JUMBO : 8.50;
  }
  if (isSlitting) {
    baseRate += (map.CONV_COST_SLITTING_EXTRA !== undefined ? map.CONV_COST_SLITTING_EXTRA : 1.50);
  }
  return toSafeNumber(baseRate, 4);
}

/**
 * คำนวณตารางมูลค่าสินค้าสำเร็จรูปคงเหลือ (inventory_valuation) อัตโนมัติจาก jobs และ sales_allocations
 */
function recalculateInventoryValuation(existingJobs, existingSales) {
  // Use in-memory arrays if supplied; otherwise read from sheets
  const jobs = (Array.isArray(existingJobs) && existingJobs.length >= 0) ? existingJobs : readSheetRecords('jobs');
  const sales = (Array.isArray(existingSales) && existingSales.length >= 0) ? existingSales : readSheetRecords('sales_allocations');
  const todayStr = getThaiTodayDateString();
  const todayParts = todayStr.split('/');
  const todayDateObj = new Date(parseInt(todayParts[2], 10) - 543, parseInt(todayParts[1], 10) - 1, parseInt(todayParts[0], 10));

  // รวมจำนวนม้วนที่ขายสุทธิแยกตาม job_no
  const soldByJob = {};
  for (let s = 0; s < sales.length; s++) {
    const sale = sales[s];
    if (sale.status === 'Cancelled') continue;
    const jNo = String(sale.job_no || '').trim();
    if (!jNo) continue;
    if (!soldByJob[jNo]) soldByJob[jNo] = 0;
    if (sale.doc_sub_type === 'CREDIT_NOTE_GOOD') {
      soldByJob[jNo] -= toSafeNumber(sale.sold_rolls_qty, 2);
    } else if (sale.doc_sub_type === 'CREDIT_NOTE_PRICE') {
      // ลดหนี้ราคาอย่างเดียว ไม่ลดจำนวนม้วน
    } else {
      soldByJob[jNo] += toSafeNumber(sale.sold_rolls_qty, 2);
    }
  }

  const valuationList = [];
  for (let j = 0; j < jobs.length; j++) {
    const job = jobs[j];
    if (job.prod_status === 'Cancelled') continue;
    const producedRolls = toSafeNumber(job.produced_rolls_qty, 2);
    if (producedRolls <= 0) continue;

    const isDemo = String(job.job_no).indexOf('-DEMO') !== -1;
    const soldRolls = Math.max(0, toSafeNumber(soldByJob[job.job_no] || 0, 2));
    const remainingRolls = Math.max(0, toSafeNumber(producedRolls - soldRolls, 2));
    const netWeightPerRoll = toSafeNumber(job.net_film_weight_per_roll_kg, 4);
    const remainingNetKg = toSafeNumber(remainingRolls * netWeightPerRoll, 4);
    const costPerRoll = toSafeNumber(job.cost_per_roll_thb, 4);
    const costPerKg = toSafeNumber(job.cost_per_kg_thb, 4);
    const totalInvValue = toSafeNumber(remainingRolls * costPerRoll, 2);

    let agingDays = 1;
    const jobDateFmt = formatDateToThaiBE(job.job_date).replace(/-DEMO.*$/i, '');
    const p = jobDateFmt.split('/');
    if (p.length === 3) {
      const jDateObj = new Date(parseInt(p[2], 10) - 543, parseInt(p[1], 10) - 1, parseInt(p[0], 10));
      const diffMs = todayDateObj.getTime() - jDateObj.getTime();
      agingDays = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
    }

    let invStatus = 'In Stock';
    if (remainingRolls <= 0) {
      invStatus = 'Sold Out';
    } else if (agingDays > 60) {
      invStatus = 'Slow Moving';
    }

    valuationList.push({
      inv_id: 'INV-' + job.job_no,
      job_no: job.job_no,
      jumbo_lot_id: job.jumbo_lot_ref || '-',
      prod_date: job.job_date,
      product_code: job.product_code,
      product_desc: job.product_desc + (isDemo && String(job.product_desc).indexOf('[DEMO]') === -1 ? ' [DEMO]' : ''),
      pathway_type: job.pathway_type,
      produced_rolls_qty: producedRolls,
      sold_rolls_qty: soldRolls,
      remaining_rolls_qty: remainingRolls,
      net_weight_per_roll_kg: netWeightPerRoll,
      remaining_net_weight_kg: remainingNetKg,
      cost_per_roll_thb: costPerRoll,
      cost_per_kg_thb: costPerKg,
      total_inventory_value_thb: totalInvValue,
      aging_days: agingDays,
      core_weight_kg: toSafeNumber(job.core_weight_kg, 4),
      amount_thb: toSafeNumber(job.amount_thb || totalInvValue, 2),
      status: invStatus
    });
  }

  writeSheetRecords('inventory_valuation', valuationList);
  return valuationList;
}

/**
 * ============================================================================
 * 6. EXPRESS ACCOUNTING CSV PARSER (STTRN5 & 773.CSV) + DRIVE ARCHIVE
 * ============================================================================
 */
function archiveImportFileToDrive(fileName, rawContent, base64Data) {
  try {
    const folder = DriveApp.getFolderById(SYSTEM_CONFIG.DRIVE_ARCHIVE_FOLDER_ID);
    let blob;
    if (base64Data) {
      const bytes = Utilities.base64Decode(base64Data);
      blob = Utilities.newBlob(bytes, 'text/csv', fileName || ('EXPRESS_IMPORT_' + new Date().getTime() + '.csv'));
    } else {
      blob = Utilities.newBlob(String(rawContent || ''), 'text/csv', fileName || ('EXPRESS_IMPORT_' + new Date().getTime() + '.csv'));
    }
    const driveFile = folder.createFile(blob);
    return {
      drive_file_id: driveFile.getId(),
      drive_file_url: driveFile.getUrl()
    };
  } catch (err) {
    return {
      drive_file_id: 'LOCAL-ARCHIVE-' + new Date().getTime(),
      drive_file_url: 'https://drive.google.com/drive/folders/' + SYSTEM_CONFIG.DRIVE_ARCHIVE_FOLDER_ID
    };
  }
}

function splitCsvLineRespectingQuotes(line) {
  const result = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(cur.replace(/^["'\s]+|["'\s]+$/g, ''));
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.replace(/^["'\s]+|["'\s]+$/g, ''));
  return result;
}

/**
 * ถอดรหัสและแยกข้อมูลใบจ่ายสินค้าภายใน Express (STTRN5.csv / PDxxxxxxx)
 * - หากเป็นเม็ดพลาสติก (RESIN) นำเข้าตาราง material_issues เพื่อรอตัดผสมแบบ FIFO
 * - หากเป็นแกน/กล่อง/จุกดำ (CORE, BOX, PLUG) อัปเดตราคาทุนมาตรฐานใน master_items
 */

/**
 * ============================================================================
 * V3.4 TEXT REPORT PARSER ENGINE FOR EXPRESS ACCOUNTING (.TXT / CP874 / TIS-620)
 * ============================================================================
 */

/**
 * แยกข้อมูลรายงานสรุปยอดขายแยกตามลูกค้าจาก Express (773.txt / 773.CSV)
 * - ดึงเลขที่ใบกำกับภาษีจริง (เช่น IV6902939) และวันที่บิล
 * - ดึงชื่อและรหัสลูกค้า (Customer Code 4 หลัก)
 * - ดึงรหัสสินค้า (00-xxxx-) และชื่อสินค้า
 * - ดึงเลขที่ JOB/SO จากคอลัมน์ "เพื่อเอกสาร" (เช่น SO0000809- 1 -> SO0000809)
 */
function parse773TextReport(rawText) {
  const source = String(rawText || '').replace(/\r\n?/g, '\n').replace(/\u00A0/g, ' ').replace(/\x1b[A-Za-z0-9]/g, '').replace(/[\u2500-\u257F €]/g, ' ');
  const lines = source.split('\n');
  const records = [];
  let customerName = '';
  let customerCode = '';
  let productName = '';
  let productCode = '';
  let invoiceRows = 0;
  let errorRows = 0;

  function parseCsvLine(line) {
    const cells = [];
    let value = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') { value += '"'; i++; }
        else quoted = !quoted;
      } else if (ch === ',' && !quoted) {
        cells.push(value.trim()); value = '';
      } else value += ch;
    }
    cells.push(value.trim());
    return cells;
  }
  function numberAt(value) {
    const n = parseFloat(String(value || '').replace(/,/g, '').replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(n) ? n : 0;
  }
  function isFilm(desc, code) {
    return /ฟิล์มยืด|stretch\s*film|hand\s*roll|handroll|machine\s*roll|ฟิล์มพัน/i.test(String(desc || ''));
  }
  function invoiceParts(value) {
    const m = String(value || '').trim().match(/^(IV\d+)\s*(?:-\s*(\d+))?$/i);
    return m ? { no: m[1].toUpperCase(), seq: m[2] || '' } : null;
  }
  function pushInvoice(inv, date, qty, amount, unit, unitPrice, note) {
    invoiceRows++;
    if (!isFilm(productName, productCode)) return;
    if (!inv || qty <= 0 || amount < 0) { errorRows++; return; }
    records.push({
      customer_code: customerCode || '',
      customer_name: customerName || 'ลูกค้าทั่วไป',
      item_code: productCode || '',
      item_name: productName || '',
      invoice_no: inv.no + (inv.seq ? '-' + inv.seq : ''),
      doc_date: date || '',
      quantity: qty,
      unit: unit || 'ม้วน',
      unit_price: unitPrice > 0 ? unitPrice : (qty > 0 ? amount / qty : 0),
      total_amount: amount,
      suggested_job_no: (String(note || '').match(/\b(SO\d+|JOB\d+)\b/i) || [])[1] || '-'
    });
  }

  const csv = /\"IV\d+[^\"]*\"\s*,\s*\d{1,2}\/\d{1,2}\//i.test(source);
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li].trim();
    if (!line) continue;
    if (csv) {
      const cells = parseCsvLine(line);
      if (cells[1] && /^\d{4}$/.test(cells[2] || '') && !/รวมลูกค้า|บริษัท/.test(cells[1])) {
        customerName = cells[1].trim(); customerCode = cells[2].trim(); continue;
      }
      if (cells[3] && /^\d{2}-\d{4}-?$/.test(cells[4] || '')) {
        productName = cells[3].trim(); productCode = cells[4].endsWith('-') ? cells[4] : cells[4] + '-'; continue;
      }
      let idx = -1;
      for (let c = 0; c < cells.length; c++) { if (invoiceParts(cells[c])) { idx = c; break; } }
      if (idx < 0) continue;
      const inv = invoiceParts(cells[idx]);
      const date = cells[idx + 1] || '';
      const qty = numberAt(cells[idx + 2]);
      const amount = numberAt(cells[idx + 16] || cells[idx + 4]);
      const unit = cells[idx + 11] || '';
      const unitPrice = numberAt(cells[idx + 13]);
      const note = cells[idx + 18] || '';
      pushInvoice(inv, date, qty, amount, unit, unitPrice, note);
    } else {
      const customer = line.match(/^\s*(.*?)\s+(\d{4})\s*$/);
      if (customer && !/รวมลูกค้า|รวมทั้งสิ้น|รายงาน|บริษัท/.test(customer[1])) {
        customerName = customer[1].trim(); customerCode = customer[2]; continue;
      }
      const product = line.match(/^\s*(.*?)\s+(\d{2}-\d{4}-?)\s*$/);
      if (product && /ฟิล์ม|film|roll/i.test(product[1])) {
        productName = product[1].trim(); productCode = product[2].endsWith('-') ? product[2] : product[2] + '-'; continue;
      }
      const invMatch = line.match(/\b(IV\d+)\s*-\s*(\d+)\s+(\d{1,2}\/\d{1,2}\/\d{2,4})(.*)$/i);
      if (!invMatch) continue;
      const tail = invMatch[4].trim().split(/\s+/).filter(Boolean);
      let qty = 0, amount = 0, unitPrice = 0;
      for (let n = 0; n < tail.length; n++) {
        if (!qty && /^\d[\d,]*(?:\.\d+)?$/.test(tail[n])) { qty = numberAt(tail[n]); continue; }
        if (qty && /^\d[\d,]*\.\d{2,}$/.test(tail[n])) { amount = numberAt(tail[n]); break; }
      }
      const unitMatch = line.match(/\b(กก\.?|ม้วน|มว\.?|KG)\b/i);
      const unit = unitMatch ? unitMatch[1] : 'ม้วน';
      const noteMatch = line.match(/\b(SO\d+|JOB\d+)\b/i);
      pushInvoice({ no: invMatch[1].toUpperCase(), seq: invMatch[2] }, invMatch[3], qty, amount, unit, unitPrice, noteMatch ? noteMatch[1] : '');
    }
  }
  return { doc_type: '773_SALES', total_rows: invoiceRows, valid_rows: records.length, error_rows: errorRows, items: records };
}

function parseSttrn5InternalIssue(rawText) {
  const cleaned = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00A0/g, ' ')
    .replace(/["€]/g, '');

  const lines = cleaned.split('\n');
  let docNo = 'PD' + String(new Date().getTime()).slice(-7);
  let docDate = getThaiTodayDateString();
  let remark = '';
  let additionalRemark = '';
  let remarkJobNo = '';
  let inspector = '';
  const items = [];
  let inAdditionalRemarkSection = false;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trim();
    if (!line) continue;

    // เลขที่เอกสาร
    const docMatch = line.match(/เลขที่เอกสาร\s+([A-Z0-9]+)/);
    if (docMatch) {
      docNo = docMatch[1].trim();
    }

    // วันที่
    const dateMatch = line.match(/วันที่\s+(\d{1,2}\/\d{1,2}\/\d{2,4})/);
    if (dateMatch) {
      let dStr = dateMatch[1].trim();
      const parts = dStr.split('/');
      if (parts.length === 3) {
        let yr = parseInt(parts[2], 10);
        if (yr < 100) yr += 2500;
        docDate = parts[0].padStart(2, '0') + '/' + parts[1].padStart(2, '0') + '/' + yr;
      }
    }

    // หมายเหตุหลัก
    const remarkMatch = line.match(/หมายเหตุ\s*:\s*(.+?)(?:\s+วันที่|$)/);
    if (remarkMatch && !line.includes('เพิ่มเติม')) {
      remark = remarkMatch[1].trim();
      const jobMatch = remark.match(/(?:JOB|SO)[0-9A-Z\-]+/i);
      if (jobMatch) {
        remarkJobNo = jobMatch[0].trim();
      }
    }

    // จุดเริ่มหมายเหตุเพิ่มเติม
    if (line.includes('หมายเหตุเพิ่มเติม')) {
      inAdditionalRemarkSection = true;
      continue;
    }

    // สิ้นสุดหมายเหตุเพิ่มเติมเมื่อเจอบรรทัดผู้ตรวจสอบ
    if (line.includes('ผู้ตรวจสอบ')) {
      inAdditionalRemarkSection = false;
      const inspMatch = line.match(/ผู้ตรวจสอบ\s*_+([A-Za-z0-9ก-๙]+)_+/);
      if (inspMatch) {
        inspector = inspMatch[1].trim();
      }
      continue;
    }

    // ดึงข้อมูลใต้หมายเหตุเพิ่มเติม (บรรทัดระหว่างหมายเหตุเพิ่มเติมกับผู้ตรวจสอบ)
    if (inAdditionalRemarkSection) {
      const soMatch = line.match(/\b((?:SO|JOB)\d+[A-Za-z0-9\-]*)\b/i);
      if (soMatch && !remarkJobNo) {
        remarkJobNo = soMatch[1].trim();
      }
      const cleanLine = line.replace(/[\x00-\x1F\x7F-\x9F…]/g, '').trim();
      if (cleanLine) {
        additionalRemark += (additionalRemark ? ' ' : '') + cleanLine;
      }
    }

    // แถวรายการสินค้า
    const itemMatch = line.match(/^(\d+)\s+([0-9]{2}-[0-9]{4}-?)\s+(.+?)\s+([\d,]+(?:\.\d+)?)\s+([^\d\s]+)\s+([\d,]+(?:\.\d+)?)\s+([\d,]+(?:\.\d+)?)$/);
    if (itemMatch) {
      const itemSeq = parseInt(itemMatch[1], 10);
      let itemCode = itemMatch[2].trim();
      if (!itemCode.endsWith('-')) itemCode += '-';
      const itemName = itemMatch[3].trim();
      const qty = parseFloat(itemMatch[4].replace(/,/g, ''));
      const unit = itemMatch[5].trim();
      const unitPrice = parseFloat(itemMatch[6].replace(/,/g, ''));
      const totalAmount = parseFloat(itemMatch[7].replace(/,/g, ''));

      let category = 'PACKAGING';
      let subCategory = 'OTHER';
      if (itemName.includes('กล่อง')) subCategory = 'BOX';
      else if (itemName.includes('แกน')) subCategory = 'CORE';
      else if (itemName.includes('จุก')) subCategory = 'PLUG';
      else if (itemName.includes('เม็ด') || itemName.includes('RESIN') || ['00-0160-', '00-0161-', '00-0162-', '00-0478-'].indexOf(itemCode) !== -1) {
        category = 'RESIN';
        subCategory = 'RESIN';
      }

      let coreWeightKg = 0;
      const gMatch = itemName.match(/(\d+)\s*g\b/i);
      if (gMatch) {
        coreWeightKg = parseFloat(gMatch[1]) / 1000.0;
      }

      items.push({
        seq: itemSeq,
        express_doc_no: docNo,
        issue_date: docDate,
        material_code: itemCode,
        material_name: itemName,
        category: category,
        sub_category: subCategory,
        raw_qty: qty,
        unit_name: unit,
        unit_cost_raw: unitPrice,
        total_cost_thb: totalAmount,
        core_weight_kg: coreWeightKg,
        remark_job_no: remarkJobNo
      });
    }
  }

  // อัปเดต remark_job_no ให้กับทุกรายการในเอกสารใบจ่ายนี้
  for (let k = 0; k < items.length; k++) {
    items[k].remark_job_no = remarkJobNo;
  }

  return {
    doc_no: docNo,
    doc_date: docDate,
    remark: remark,
    additional_remark: additionalRemark.trim(),
    remark_job_no: remarkJobNo,
    inspector: inspector,
    total_rows: items.length,
    valid_rows: items.length,
    error_rows: 0,
    items: items
  };
}

function parseExpressInternalIssueCsv(csvText, defaultShift, actorName) {
  const lines = String(csvText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let currentDocNo = 'PD' + String(new Date().getTime()).slice(-7);
  let currentDocDate = getThaiTodayDateString();
  const parsedItems = [];
  let totalRowsRead = 0;
  let errorRowsCount = 0;

  const lineRegex = /^(\d+)\s+([0-9]{2}-[0-9]{4}-?)\s+(.+?)\s+([0-9,]+(?:\.[0-9]+)?)\s+(\S+)\s+([0-9,]+(?:\.[0-9]+)?)\s+([0-9,]+(?:\.[0-9]+)?)$/;

  for (let i = 0; i < lines.length; i++) {
    let rawLine = lines[i];
    if (!rawLine) continue;

    // กรองเส้นตาราง --- === และอักขระควบคุม !
    let cleaned = rawLine.replace(/[!|]/g, ' ').replace(/[-=]{3,}/g, '').trim();
    if (!cleaned) continue;

    // ตรวจหาเลขที่เอกสาร เช่น PD0006351, PD0006378, PD0006380
    const docMatch = rawLine.match(/(PD\d{5,10}|ISS-\d{3,10})/i);
    if (docMatch) {
      currentDocNo = docMatch[1].toUpperCase();
    }
    const dateMatch = rawLine.match(/(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/);
    if (dateMatch && (rawLine.indexOf('วันที่') !== -1 || rawLine.indexOf('PD') !== -1 || i < 12)) {
      currentDocDate = formatDateToThaiBE(dateMatch[1]);
    }

    // 1. ทดสอบจับด้วย Regex มาตรฐานของรายงาน Express แบบ Text/Space-delimited
    const spaceNormalized = cleaned.replace(/"/g, ' ').replace(/\s+/g, ' ').trim();
    const m = spaceNormalized.match(lineRegex);
    if (m) {
      totalRowsRead++;
      parsedItems.push({
        seq: parseInt(m[1], 10),
        express_doc_no: currentDocNo,
        issue_date: currentDocDate,
        shift_code: defaultShift || 'MORNING',
        material_code: m[2].endsWith('-') ? m[2] : (m[2] + '-'),
        material_name: m[3].trim(),
        raw_qty: toSafeNumber(m[4], 4),
        unit_name: m[5].trim(),
        unit_cost_raw: toSafeNumber(m[6], 4),
        total_cost_thb: toSafeNumber(m[7], 2)
      });
      continue;
    }

    // 2. ทดสอบจับกรณีไฟล์ CSV คั่นด้วยเครื่องหมายจุลภาค (Comma-Separated Columns)
    if (rawLine.indexOf(',') !== -1) {
      const cols = splitCsvLineRespectingQuotes(rawLine);
      let codeIdx = -1;
      for (let c = 0; c < cols.length; c++) {
        if (/^[0-9]{2}-[0-9]{4}-?$/.test(cols[c])) {
          codeIdx = c;
          break;
        }
      }
      if (codeIdx !== -1) {
        totalRowsRead++;
        const matCodeRaw = cols[codeIdx];
        const matCode = matCodeRaw.endsWith('-') ? matCodeRaw : (matCodeRaw + '-');
        const matName = cols[codeIdx + 1] || matCode;
        // ค้นหาตัวเลขจำนวน, หน่วยนับ, ราคาต่อหน่วย, มูลค่ารวม จากคอลัมน์ถัดไป
        const tail = cols.slice(codeIdx + 2).filter(function(x) { return x !== ''; });
        let qtyVal = 0;
        let unitStr = 'กก.';
        let uCostVal = 0;
        let tCostVal = 0;

        if (tail.length >= 4) {
          qtyVal = toSafeNumber(tail[0], 4);
          unitStr = tail[1] || 'กก.';
          uCostVal = toSafeNumber(tail[2], 4);
          tCostVal = toSafeNumber(tail[3], 2);
        } else if (tail.length === 3) {
          qtyVal = toSafeNumber(tail[0], 4);
          uCostVal = toSafeNumber(tail[1], 4);
          tCostVal = toSafeNumber(tail[2], 2);
        }

        if (qtyVal > 0) {
          parsedItems.push({
            seq: parsedItems.length + 1,
            express_doc_no: currentDocNo,
            issue_date: currentDocDate,
            shift_code: defaultShift || 'MORNING',
            material_code: matCode,
            material_name: matName,
            raw_qty: qtyVal,
            unit_name: unitStr,
            unit_cost_raw: uCostVal,
            total_cost_thb: tCostVal > 0 ? tCostVal : toSafeNumber(qtyVal * uCostVal, 2)
          });
        } else {
          errorRowsCount++;
        }
      }
    }
  }

  return {
    doc_no: currentDocNo,
    doc_date: currentDocDate,
    total_rows: totalRowsRead,
    valid_rows: parsedItems.length,
    error_rows: errorRowsCount,
    items: parsedItems
  };
}

/**
 * ถอดรหัสและแยกข้อมูลรายงานสรุปยอดขายแยกตามลูกค้า Express (773.CSV)
 * - ตรวจจับแถวหัวลูกค้า เช่น ["", "เทย์แม็กซ์ ไวร์ โรป อินดัสตรี้ คอร์ป จำกัด", "0009"]
 * - ตรวจจับแถวรายการขายสินค้าที่มีรหัส 00-xxxx- ในคอลัมน์ที่ 4 (หรือค้นหาอัตโนมัติ)
 */
function parseExpressSalesSummaryCsv(csvText, defaultDate) {
  const lines = String(csvText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let currentCustomerName = 'ลูกค้าทั่วไป (Express 773)';
  let currentCustomerCode = 'CUST-GEN';
  const salesRows = [];
  let totalRowsRead = 0;
  let errorRowsCount = 0;
  const fallbackDate = formatDateToThaiBE(defaultDate || getThaiTodayDateString());

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!rawLine || !rawLine.trim()) continue;
    const cols = splitCsvLineRespectingQuotes(rawLine);

    // ตรวจจับแถวหัวลูกค้า เช่น ["", "เทย์แม็กซ์ ไวร์ โรป อินดัสตรี้ คอร์ป จำกัด", "0009"]
    if (cols.length >= 3 && cols[1] && cols[2] && /^[0-9A-Z\-]{3,10}$/i.test(cols[2]) && !/^[0-9]{2}-[0-9]{4}/.test(cols[1])) {
      if (cols[1].indexOf('รหัส') === -1 && cols[1].indexOf('วันที่') === -1 && cols[1].indexOf('รวม') === -1) {
        currentCustomerName = cols[1].trim();
        currentCustomerCode = cols[2].trim();
        continue;
      }
    }

    // ตรวจจับรหัสสินค้า 00-xxxx- ในคอลัมน์ที่ 4 (index 3 หรือ 4) หรือคอลัมน์ใดๆ
    let prodColIdx = -1;
    if (cols[3] && /^[0-9]{2}-[0-9]{4}-?$/.test(cols[3])) {
      prodColIdx = 3;
    } else if (cols[4] && /^[0-9]{2}-[0-9]{4}-?$/.test(cols[4])) {
      prodColIdx = 4;
    } else {
      for (let c = 0; c < Math.min(cols.length, 8); c++) {
        if (/^[0-9]{2}-[0-9]{4}-?$/.test(cols[c])) {
          prodColIdx = c;
          break;
        }
      }
    }

    if (prodColIdx !== -1) {
      totalRowsRead++;
      const rawCode = cols[prodColIdx];
      const productCode = rawCode.endsWith('-') ? rawCode : (rawCode + '-');
      const productDesc = (cols[prodColIdx + 1] || cols[prodColIdx + 2] || ('สินค้า ' + productCode)).trim();

      // ดึงจำนวนขายสุทธิ (คอลัมน์ที่ 12 -> index 11 หรือ 12) และมูลค่าขายสุทธิ (คอลัมน์ที่ 18 -> index 17 หรือ 18)
      let soldQty = toSafeNumber(cols[11] || cols[12], 2);
      let unitLabel = String(cols[12] || cols[13] || 'ม้วน').trim();
      let netSalesThb = toSafeNumber(cols[17] || cols[18] || cols[cols.length - 1], 2);

      // กรณีไฟล์ CSV แบบย่อที่มีคอลัมน์น้อยกว่า 18 คอลัมน์ ให้ดึงตัวเลขจากท้ายแถวอัตโนมัติ
      if (soldQty <= 0 || netSalesThb <= 0) {
        const numericTail = [];
        for (let k = prodColIdx + 1; k < cols.length; k++) {
          const cleanNum = String(cols[k]).replace(/,/g, '').trim();
          if (/^-?\d+(\.\d+)?$/.test(cleanNum) && parseFloat(cleanNum) > 0) {
            numericTail.push(parseFloat(cleanNum));
          }
        }
        if (soldQty <= 0 && numericTail.length >= 1) soldQty = toSafeNumber(numericTail[0], 2);
        if (netSalesThb <= 0 && numericTail.length >= 2) netSalesThb = toSafeNumber(numericTail[numericTail.length - 1], 2);
      }

      if (soldQty > 0) {
        const sellingPricePerRoll = toSafeNumber(netSalesThb / soldQty, 4);
        // ตรวจหาเลขที่บิลหากมีในแถว มิฉะนั้นสร้างรหัสอ้างอิงจาก 773
        let invNo = '';
        for (let c = 0; c < cols.length; c++) {
          if (/^(IV|SI|IN|CN|773)[0-9A-Z\-]{3,15}$/i.test(cols[c])) {
            invNo = cols[c].toUpperCase();
            break;
          }
        }
        if (!invNo) {
          invNo = '773-' + currentCustomerCode + '-' + String(salesRows.length + 1).padStart(3, '0');
        }

        salesRows.push({
          invoice_no: invNo,
          invoice_date: fallbackDate,
          customer_code: currentCustomerCode,
          customer_name: currentCustomerName,
          product_code: productCode,
          product_desc: productDesc,
          unit_name: unitLabel,
          sold_rolls_qty: soldQty,
          selling_price_per_roll: sellingPricePerRoll,
          net_sales_thb: netSalesThb
        });
      } else {
        errorRowsCount++;
      }
    }
  }

  return {
    total_rows: totalRowsRead,
    valid_rows: salesRows.length,
    error_rows: errorRowsCount,
    items: salesRows
  };
}

/**
 * ============================================================================
 * 7. CORE BUSINESS LOGIC & ACTION ROUTER (executeActionLogic)
 * ============================================================================
 */
function executeActionLogic(action, payload) {
  const actorName = String(payload.actor_name || payload.recorded_by || payload.userFullName || 'เจ้าหน้าที่ระบบ').trim();
  const actorRole = String(payload.actor_role || payload.role || payload.userRole || 'Costing').trim();

  // --------------------------------------------------------------------------
  // 7.1 INITIALIZATION, HEALTH CHECK & FULL STATE SYNC
  // --------------------------------------------------------------------------
  // --------------------------------------------------------------------------
  // STAFF LOGIN & AUTHENTICATION (CONDITION 5: รหัสเริ่มต้น Admin / 1234)
  // --------------------------------------------------------------------------
  if (action === 'AUTHENTICATE_STAFF_LOGIN') {
    const username = String(payload.username || payload.staff_id || '').trim().toLowerCase();
    const password = String(payload.password || '').trim();

    if (!username || !password) {
      throw new Error('กรุณาระบุรหัสพนักงาน/Username และรหัสผ่าน');
    }

    const users = readSheetRecords('users');
    let matchedUser = null;
    const inputHash = hashUserPassword_(password);

    const sheetUser = users.find(function(x) {
      const uName = String(x.username || '').trim().toLowerCase();
      const uId = String(x.user_id || '').trim().toLowerCase();
      const uMail = String(x.email || '').trim().toLowerCase();
      if (uName === username || uId === username || (uMail && uMail === username)) return true;
      if ((username === 'administrator' || username === 'usr-admin') && uName === 'admin') return true;
      return false;
    });

    if (sheetUser) {
      const st = String(sheetUser.status || 'Active').trim().toLowerCase();
      if (st === 'inactive' || st === 'suspended' || st === 'disabled') {
        throw new Error('บัญชีผู้ใช้งานนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้จัดการระบบ');
      }
      const storedHash = String(sheetUser.password_hash || '').trim();
      const legacyPlain = String(sheetUser.password || '').trim();
      if (storedHash) {
        // Strict SHA-256 verification (default 1234 is permanently disabled once password is set)
        if (inputHash === storedHash) matchedUser = sheetUser;
      } else if (legacyPlain) {
        if (password === legacyPlain) {
          sheetUser.password_hash = inputHash;
          sheetUser.password_updated_at = getThaiNowTimestamp();
          writeSheetRecords('users', users);
          matchedUser = sheetUser;
        }
      } else if (password === '1234') {
        // Initial default password allowed ONLY before user sets a custom password
        matchedUser = sheetUser;
      }
    } else {
      // Fallback ONLY when users sheet has not been seeded with that account yet
      if ((username === 'admin' || username === 'administrator' || username === 'usr-admin') && password === '1234') {
        matchedUser = {
          user_id: 'USR-001',
          username: 'admin',
          full_name: 'ผู้จัดการบัญชีต้นทุนและระบบ (Admin)',
          role: 'Admin',
          email: 'admin@jsvinterproducts.co.th',
          status: 'Active'
        };
      } else if ((username === 'costing01' || username === 'coststaff' || username === 'staff01' || username === 'staff') && password === '1234') {
        matchedUser = {
          user_id: 'USR-002',
          username: 'costing01',
          full_name: 'เจ้าหน้าที่บัญชีต้นทุน (Costing Officer)',
          role: 'Costing',
          email: 'costing@jsvinterproducts.co.th',
          status: 'Active'
        };
      }
    }

    if (!matchedUser) {
      throw new Error('รหัสพนักงานหรือรหัสผ่านไม่ถูกต้อง');
    }

    // Update last_login in users table if exists
    try {
      const allUsers = readSheetRecords('users');
      const uIdx = allUsers.findIndex(function(x) { return x.user_id === matchedUser.user_id; });
      if (uIdx >= 0) {
        allUsers[uIdx].last_login = getThaiNowTimestamp();
        writeSheetRecords('users', allUsers);
      }
    } catch (ignoreErr) {}

    appendAuditLog('AUTH', matchedUser.user_id, 'LOGIN', 'LOGOUT', 'ACTIVE', matchedUser.full_name, matchedUser.role, 'เข้าสู่ระบบสำเร็จ');

    return {
      status: 'success',
      success: true,
      message: 'เข้าสู่ระบบสำเร็จ ยินดีต้อนรับคุณ ' + matchedUser.full_name,
      user: matchedUser
    };
  }

  if (action === 'PING_CONNECTION') {
    return {
      status: 'success',
      success: true,
      version: SYSTEM_CONFIG.SYSTEM_VERSION,
      server_time: getThaiNowTimestamp(),
      spreadsheet_id: SYSTEM_CONFIG.SPREADSHEET_ID
    };
  }

  if (action === 'GET_ESSENTIAL_DATA') {
    const essentialTables = ['system_settings', 'master_items', 'standard_formulas', 'jumbo_rolls', 'jobs', 'sales_allocations', 'unmatched_sales_queue'];
    const db = readSheetsBatch(essentialTables);
    return {
      status: 'success',
      success: true,
      tier: 'ESSENTIAL',
      version: SYSTEM_CONFIG.SYSTEM_VERSION,
      server_time: getThaiNowTimestamp(),
      data: db
    };
  }

  if (action === 'GET_BACKGROUND_DATA') {
    const bgTables = ['material_issues', 'mixing_runs', 'production_runs', 'rewinding_runs', 'job_material_issues', 'inventory_valuation', 'users', 'import_batches', 'cost_adjustments', 'accounting_periods', 'approval_audit_logs'];
    const db = readSheetsBatch(bgTables);
    return {
      status: 'success',
      success: true,
      tier: 'BACKGROUND',
      version: SYSTEM_CONFIG.SYSTEM_VERSION,
      server_time: getThaiNowTimestamp(),
      data: db
    };
  }

  if (action === 'GET_INITIAL_DATA' || action === 'INIT_DATABASE') {
    const db = getAllDatabaseTables();
    return {
      status: 'success',
      success: true,
      version: SYSTEM_CONFIG.SYSTEM_VERSION,
      server_time: getThaiNowTimestamp(),
      data: db
    };
  }

  if (action === 'SYNC_FULL_DATABASE') {
    if (payload.tables && typeof payload.tables === 'object') {
      const sheetNames = Object.keys(DB_SCHEMA);
      for (let i = 0; i < sheetNames.length; i++) {
        const sName = sheetNames[i];
        if (Array.isArray(payload.tables[sName])) {
          writeSheetRecords(sName, payload.tables[sName]);
        }
      }
      recalculateInventoryValuation();
    }
    return {
      status: 'success',
      success: true,
      message: 'ซิงค์ฐานข้อมูลทั้ง 16 ชีตกับ Google Sheets สำเร็จ',
      data: getAllDatabaseTables()
    };
  }

  // --------------------------------------------------------------------------
  // 7.2 MENU 2: EXPRESS CSV IMPORT ENGINE & MATERIAL ISSUES CRUD
  // --------------------------------------------------------------------------
  if (action === 'IMPORT_EXPRESS_CSV') {
    ensurePeriodOpen();
    const docType = String(payload.doc_type || 'STTRN5_ISSUE').trim();
    const fileName = String(payload.file_name || (docType.indexOf('773') !== -1 ? '773.CSV' : 'STTRN5.csv')).trim();
    const csvContent = String(payload.csv_content || payload.raw_csv_text || payload.csv_text || payload.text || '');
    const shiftCode = String(payload.shift_code || payload.shift || 'MORNING').trim();
    const forceReimport = Boolean(payload.force_reimport || payload.allow_duplicate);
    const fileHash = String(payload.file_hash || ('HASH-' + fileName + '-' + csvContent.length));

    if (!csvContent) {
      throw new Error('ไม่พบข้อมูลเนื้อหาไฟล์สำหรับการนำเข้า กรุณาเลือกไฟล์ .CSV หรือ .TXT หรือวางข้อความ');
    }

    const importBatches = readSheetRecords('import_batches');
    for (let b = 0; b < importBatches.length; b++) {
      if (importBatches[b].file_hash === fileHash && importBatches[b].status === 'Completed' && !forceReimport) {
        throw new Error('ไฟล์ "' + fileName + '" เคยถูกนำเข้าเรียบร้อยแล้ว (Batch: ' + importBatches[b].batch_id + ') ป้องกันการนำเข้าซ้ำ');
      }
    }

    const driveInfo = archiveImportFileToDrive(fileName, csvContent, payload.base64_data);
    const batchId = 'IMP-' + new Date().getTime();
    const masterItems = readSheetRecords('master_items');
    const masterByCode = {};
    for (let m = 0; m < masterItems.length; m++) {
      masterByCode[masterItems[m].item_code] = masterItems[m];
    }

    let totalRows = 0;
    let validRows = 0;
    let errorRows = 0;
    let summaryMsg = '';
    let parsedStats = {};
    const changedSheets = ['import_batches', 'approval_audit_logs'];

    // V3.4 Smart File Parser Dispatch: ตรวจจับว่าเป็นไฟล์ 773 หรือ STTRN5
    const isText773 = (docType === '773_SALES' || fileName.indexOf('773') !== -1 || csvContent.indexOf('รายงานสรุปยอดขาย') !== -1 || csvContent.indexOf('เพื่อเอกสาร') !== -1 || csvContent.indexOf('IV69') !== -1);
    const isTextSttrn = !isText773 && (docType === 'STTRN5_ISSUE' || docType === 'STTRN5_RESIN' || docType === 'STTRN5_PKG' || fileName.toUpperCase().indexOf('STTRN') !== -1 || csvContent.indexOf('ใบจ่ายสินค้าภายใน') !== -1 || csvContent.indexOf('หมายเหตุเพิ่มเติม') !== -1 || csvContent.indexOf('PD') !== -1);

    if (isTextSttrn) {
      // เรียกใช้ตัวแยกใบจ่ายสินค้าภายใน V3.4 รองรับทั้งไฟล์ .TXT และ .CSV
      const parsed = parseSttrn5InternalIssue(csvContent);

      totalRows = parsed.total_rows;
      validRows = parsed.valid_rows;
      errorRows = parsed.error_rows;

      const matIssues = readSheetRecords('material_issues');
      const pkgIssues = readSheetRecords('job_material_issues');
      ensureCostSpikeAlertsSheet_();
      const spikeAlerts = readSheetRecords('cost_spike_alerts');
      const triggeredSpikeAlerts = [];
      let addedResinCount = 0;
      let updatedPkgCount = 0;

      let coreCode = '-', coreReq = 0, coreIss = 0, coreCost = 0, coreTotal = 0, coreWeightDetected = parsed.core_weight_kg || 0;
      let boxCode = '-', boxReq = 0, boxIss = 0, boxCost = 0, boxTotal = 0;
      let plugCode = '-', plugReq = 0, plugIss = 0, plugCost = 0, plugTotal = 0;
      let hasPackaging = false;

      for (let i = 0; i < parsed.items.length; i++) {
        const item = parsed.items[i];
        const master = masterByCode[item.material_code];
        const isResin = (master && master.item_category === 'RESIN') || ['00-0160-', '00-0161-', '00-0162-', '00-0478-'].indexOf(item.material_code) !== -1;

        if (isResin) {
          const bagWeight = master ? toSafeNumber(master.bag_weight_kg, 2) : (item.material_code === '00-0478-' ? 1 : 25);
          const isBagUnit = item.unit_name.indexOf('ถุง') !== -1 || item.unit_name.indexOf('กระสอบ') !== -1 || item.unit_name.toUpperCase() === 'BAG';
          const issuedKg = isBagUnit ? toSafeNumber(item.raw_qty * bagWeight, 4) : toSafeNumber(item.raw_qty, 4);
          const totalCost = item.total_cost_thb > 0 ? item.total_cost_thb : toSafeNumber(item.raw_qty * item.unit_cost_raw, 2);
          const unitCostPerKg = issuedKg > 0 ? toSafeNumber(totalCost / issuedKg, 4) : (master ? toSafeNumber(master.std_unit_cost, 4) : item.unit_cost_raw);
          // Guardrail: validate unit cost via 3-layer cost spike detector before overwriting std_unit_cost
          if (master) {
            const guardRes = evaluateAndApplyMasterCostUpdate_(
              master,
              unitCostPerKg,
              item.express_doc_no || parsed.doc_no,
              formatDateToThaiBE(item.issue_date || parsed.doc_date),
              spikeAlerts
            );
            if (guardRes.applied) {
              updatedPkgCount++;
            } else if (guardRes.alert) {
              triggeredSpikeAlerts.push(guardRes.alert);
            }
          }

          matIssues.push({
            issue_id: 'ISS-' + parsed.doc_no + '-' + String(matIssues.length + 1).padStart(3, '0'),
            express_doc_no: item.express_doc_no || parsed.doc_no,
            issue_date: formatDateToThaiBE(item.issue_date || parsed.doc_date),
            shift_code: item.shift_code || shiftCode,
            material_code: item.material_code,
            material_name: master ? master.item_name : item.material_name,
            issued_qty_kg: issuedKg,
            used_mixing_qty_kg: 0,
            remaining_unmixed_kg: issuedKg,
            unit_cost_thb: unitCostPerKg,
            total_cost_thb: totalCost,
            fifo_status: 'Available',
            status: 'Active',
            remark_job_no: item.remark_job_no || parsed.remark_job_no || '-'
          });
          addedResinCount++;
        } else {
          // บรรจุภัณฑ์: แกน / กล่อง / จุก
          hasPackaging = true;
          if (item.sub_category === 'CORE' || item.material_code.indexOf('0167') !== -1 || item.material_code.indexOf('0338') !== -1 || item.unit_name.indexOf('แกน') !== -1) {
            coreCode = item.material_code;
            coreReq += item.raw_qty;
            coreIss += item.raw_qty;
            coreCost = item.unit_cost_raw;
            coreTotal += (item.total_cost_thb || (item.raw_qty * item.unit_cost_raw));
            if (item.core_weight_kg > 0) coreWeightDetected = item.core_weight_kg;
          } else if (item.sub_category === 'BOX' || item.material_code.indexOf('0178') !== -1 || item.material_code.indexOf('0218') !== -1 || item.unit_name.indexOf('กล่อง') !== -1) {
            boxCode = item.material_code;
            boxReq += item.raw_qty;
            boxIss += item.raw_qty;
            boxCost = item.unit_cost_raw;
            boxTotal += (item.total_cost_thb || (item.raw_qty * item.unit_cost_raw));
          } else if (item.sub_category === 'PLUG' || item.material_code.indexOf('0172') !== -1 || item.unit_name.indexOf('จุก') !== -1 || item.unit_name.indexOf('อัน') !== -1) {
            plugCode = item.material_code;
            plugReq += item.raw_qty;
            plugIss += item.raw_qty;
            plugCost = item.unit_cost_raw;
            plugTotal += (item.total_cost_thb || (item.raw_qty * item.unit_cost_raw));
          }

          if (master) {
            let changed = false;
            const guardPkg = evaluateAndApplyMasterCostUpdate_(
              master,
              item.unit_cost_raw,
              item.express_doc_no || parsed.doc_no,
              formatDateToThaiBE(item.issue_date || parsed.doc_date),
              spikeAlerts
            );
            if (guardPkg.applied) {
              changed = true;
            } else if (guardPkg.alert) {
              triggeredSpikeAlerts.push(guardPkg.alert);
            }
            if (item.core_weight_kg && item.core_weight_kg > 0) {
              master.core_weight_kg = toSafeNumber(item.core_weight_kg, 4);
              changed = true;
            }
            if (changed) updatedPkgCount++;
          }
        }
      }

      if (addedResinCount > 0) {
        writeSheetRecords('material_issues', matIssues);
        changedSheets.push('material_issues');
      }

      if (hasPackaging) {
        const pkgDocId = 'PKG-' + parsed.doc_no;
        let existingPkgIdx = -1;
        for (let k = 0; k < pkgIssues.length; k++) {
          if (pkgIssues[k].job_issue_doc_id === pkgDocId || pkgIssues[k].express_ref_docs === parsed.doc_no) {
            existingPkgIdx = k;
            break;
          }
        }

        const totalPkgCost = toSafeNumber(coreTotal + boxTotal + plugTotal, 2);
        const pkgDoc = {
          job_issue_doc_id: pkgDocId,
          job_no: parsed.remark_job_no || '-',
          issue_date: formatDateToThaiBE(parsed.doc_date),
          customer_ref: parsed.remark_job_no || '-',
          core_code: coreCode,
          core_req_qty: coreReq,
          core_issued_qty: coreIss,
          core_unit_cost: coreCost,
          core_total_cost: coreTotal,
          box_code: boxCode,
          box_req_qty: boxReq,
          box_issued_qty: boxIss,
          box_unit_cost: boxCost,
          box_total_cost: boxTotal,
          plug_code: plugCode,
          plug_req_qty: plugReq,
          plug_issued_qty: plugIss,
          plug_unit_cost: plugCost,
          plug_total_cost: plugTotal,
          total_allocated_pkg_cost: totalPkgCost,
          over_issue_variance_thb: 0,
          express_ref_docs: parsed.doc_no,
          version: 1,
          recorded_by: actorName,
          status: 'Available'
        };

        if (existingPkgIdx >= 0) {
          pkgIssues[existingPkgIdx] = pkgDoc;
        } else {
          pkgIssues.push(pkgDoc);
        }
        writeSheetRecords('job_material_issues', pkgIssues);
        changedSheets.push('job_material_issues');
      }

      if (updatedPkgCount > 0) {
        writeSheetRecords('master_items', masterItems);
        changedSheets.push('master_items');
      }
      if (triggeredSpikeAlerts.length > 0) {
        writeSheetRecords('cost_spike_alerts', spikeAlerts);
        changedSheets.push('cost_spike_alerts');
      }

      summaryMsg = 'นำเข้าใบจ่ายภายใน Express (' + parsed.doc_no + ') สำเร็จ: ' + (addedResinCount > 0 ? 'เม็ดพลาสติกเข้าคิว FIFO ' + addedResinCount + ' รายการ, ' : '') + (hasPackaging ? 'บันทึกใบเบิกบรรจุภัณฑ์รอจับคู่ JOB, ' : '') + 'อัปเดตราคาทุน ' + updatedPkgCount + ' รายการ' + (triggeredSpikeAlerts.length > 0 ? ' (ระงับรอตรวจสอบราคาทุนกระโดด ' + triggeredSpikeAlerts.length + ' รายการ)' : '');

      parsedStats = {
        doc_no: parsed.doc_no,
        doc_date: parsed.doc_date,
        remark_job_no: parsed.remark_job_no || '-',
        total_rows: totalRows,
        valid_rows: validRows,
        error_rows: errorRows,
        core_weight_kg: coreWeightDetected,
        added_resin_count: addedResinCount,
        has_packaging: hasPackaging,
        cost_spike_alerts_count: triggeredSpikeAlerts.length
      };
    } else {
      // รายงานสรุปยอดขายแยกตามลูกค้า V3.4 (773.txt / 773.CSV)
      const parsedSales = parse773TextReport(csvContent);
      totalRows = parsedSales.total_rows;
      validRows = parsedSales.valid_rows;
      errorRows = parsedSales.error_rows;

      const queueList = readSheetRecords('unmatched_sales_queue');
      const jobs = readSheetRecords('jobs');
      let sumRolls = 0;
      let sumAmount = 0;

      for (let i = 0; i < parsedSales.items.length; i++) {
        const sItem = parsedSales.items[i];
        let suggestedJob = '';
        for (let j = jobs.length - 1; j >= 0; j--) {
          if (jobs[j].prod_status !== 'Cancelled' && (jobs[j].product_code === sItem.item_code || jobs[j].customer_name === sItem.customer_name)) {
            suggestedJob = jobs[j].job_no;
            break;
          }
        }
        const targetJobNo = (sItem.suggested_job_no && sItem.suggested_job_no !== '-') ? sItem.suggested_job_no : suggestedJob;
        const qRolls = toSafeNumber(sItem.quantity, 2);
        const qAmt = toSafeNumber(sItem.total_amount, 2);
        sumRolls += qRolls;
        sumAmount += qAmt;

        queueList.push({
          queue_id: 'QUE-' + new Date().getTime() + '-' + String(i + 1).padStart(3, '0'),
          invoice_no: sItem.invoice_no,
          invoice_date: formatDateToThaiBE(sItem.doc_date || getThaiTodayDateString()),
          customer_name: sItem.customer_name || 'ลูกค้าทั่วไป',
          product_code: sItem.item_code || '00-0085-',
          product_desc: sItem.item_name || 'ฟิล์มยืด',
          sold_rolls_qty: qRolls,
          selling_price_per_roll: toSafeNumber(sItem.unit_price, 4),
          net_sales_thb: qAmt,
          suggested_job_no: targetJobNo || '-',
          reason: targetJobNo ? ('พบเลข JOB/SO จากหมายเหตุ (' + targetJobNo + ') รอยืนยันตัดต้นทุน') : 'รอผู้ดูแลเลือกผูก JOB ต้นทุนการผลิต',
          status: 'Pending Match'
        });
      }
      writeSheetRecords('unmatched_sales_queue', queueList);
      changedSheets.push('unmatched_sales_queue');
      summaryMsg = 'นำเข้ารายงานยอดขาย Express (773.CSV) เข้าคิวรอจับคู่ต้นทุนสำเร็จ ' + parsedSales.items.length + ' รายการ (รวม ' + sumRolls.toLocaleString() + ' ม้วน, ยอดรวม ' + sumAmount.toLocaleString() + ' บาท)';

      parsedStats = {
        total_invoices: parsedSales.items.length,
        total_rolls: sumRolls,
        total_amount_thb: sumAmount,
        total_rows: totalRows,
        valid_rows: validRows,
        error_rows: errorRows
      };
    }

    importBatches.push({
      batch_id: batchId,
      import_date: getThaiTodayDateString(),
      source_system: 'EXPRESS_ACCOUNTING',
      doc_type: docType,
      file_name: fileName,
      drive_file_id: driveInfo.drive_file_id,
      drive_file_url: driveInfo.drive_file_url,
      total_rows: totalRows,
      valid_rows: validRows,
      error_rows: errorRows,
      imported_by: actorName,
      status: 'Completed',
      file_hash: fileHash
    });
    writeSheetRecords('import_batches', importBatches);
    appendAuditLog('IMPORT_ENGINE', batchId, 'IMPORT_CSV', '-', 'Completed', actorName, actorRole, summaryMsg, { file_name: fileName, valid_rows: validRows });

    return {
      status: 'success',
      success: true,
      message: summaryMsg,
      batch_id: batchId,
      parsed_stats: parsedStats,
      data: getDatabaseTablesByName(changedSheets)
    };
  }

  if (action === 'ADD_MATERIAL_ISSUE' || action === 'UPDATE_MATERIAL_ISSUE') {
    ensurePeriodOpen();
    const issues = readSheetRecords('material_issues');
    const masterItems = readSheetRecords('master_items');
    let matName = payload.material_name || '';
    for (let m = 0; m < masterItems.length; m++) {
      if (masterItems[m].item_code === payload.material_code) {
        matName = masterItems[m].item_name;
        break;
      }
    }

    const issuedKg = toSafeNumber(payload.issued_qty_kg, 4);
    const unitCost = toSafeNumber(payload.unit_cost_thb, 4);
    const totalCost = toSafeNumber(issuedKg * unitCost, 2);

    if (action === 'ADD_MATERIAL_ISSUE') {
      const newIssue = {
        issue_id: payload.issue_id || ('ISS-' + new Date().getTime().toString().slice(-6)),
        express_doc_no: String(payload.express_doc_no || 'PD-MANUAL').trim(),
        issue_date: formatDateToThaiBE(payload.issue_date || getThaiTodayDateString()),
        shift_code: payload.shift_code || 'MORNING',
        material_code: payload.material_code || '00-0160-',
        material_name: matName || 'เม็ดพลาสติก',
        issued_qty_kg: issuedKg,
        used_mixing_qty_kg: 0,
        remaining_unmixed_kg: issuedKg,
        unit_cost_thb: unitCost,
        total_cost_thb: totalCost,
        fifo_status: 'Available',
        status: 'Active'
      };
      issues.push(newIssue);
      writeSheetRecords('material_issues', issues);
      appendAuditLog('MATERIAL_ISSUES', newIssue.issue_id, 'CREATE', '-', 'Active', actorName, actorRole, 'บันทึกใบเบิกเม็ดพลาสติกเข้าคิว FIFO', newIssue);
    } else {
      let found = false;
      for (let i = 0; i < issues.length; i++) {
        if (issues[i].issue_id === payload.issue_id) {
          const usedKg = toSafeNumber(issues[i].used_mixing_qty_kg, 4);
          if (issuedKg < usedKg) {
            throw new Error('ไม่สามารถแก้ไขน้ำหนักเบิกให้น้อยกว่าน้ำหนักที่ถูกตักผสมไปแล้ว (' + usedKg + ' กก.) ได้');
          }
          issues[i].express_doc_no = payload.express_doc_no || issues[i].express_doc_no;
          issues[i].issue_date = formatDateToThaiBE(payload.issue_date || issues[i].issue_date);
          issues[i].shift_code = payload.shift_code || issues[i].shift_code;
          issues[i].material_code = payload.material_code || issues[i].material_code;
          issues[i].material_name = matName || issues[i].material_name;
          issues[i].issued_qty_kg = issuedKg;
          issues[i].remaining_unmixed_kg = toSafeNumber(issuedKg - usedKg, 4);
          issues[i].unit_cost_thb = unitCost;
          issues[i].total_cost_thb = totalCost;
          issues[i].fifo_status = issues[i].remaining_unmixed_kg <= 0 ? 'Depleted' : (usedKg > 0 ? 'Partial' : 'Available');
          found = true;
          break;
        }
      }
      if (!found) throw new Error('ไม่พบรายการใบเบิกเม็ดพลาสติกที่ต้องการแก้ไข');
      writeSheetRecords('material_issues', issues);
      appendAuditLog('MATERIAL_ISSUES', payload.issue_id, 'UPDATE', 'Active', 'Active', actorName, actorRole, 'แก้ไขใบเบิกเม็ดพลาสติก', payload);
    }
    return { status: 'success', success: true, message: 'บันทึกข้อมูลใบเบิกเม็ดพลาสติกสำเร็จ', data: { material_issues: issues, master_items: readSheetRecords('master_items') } };
  }

  if (action === 'CANCEL_MATERIAL_ISSUE' || action === 'DELETE_MATERIAL_ISSUE') {
    ensurePeriodOpen();
    const issues = readSheetRecords('material_issues');
    const targetId = payload.issue_id;
    const updated = [];
    for (let i = 0; i < issues.length; i++) {
      if (issues[i].issue_id === targetId) {
        if (toSafeNumber(issues[i].used_mixing_qty_kg, 4) > 0 && action === 'DELETE_MATERIAL_ISSUE') {
          throw new Error('ใบเบิกนี้ถูกนำไปตักผสมแล้ว (' + issues[i].used_mixing_qty_kg + ' กก.) กรุณายกเลิกรอบผสมเม็ดก่อนลบใบเบิก');
        }
        if (action === 'CANCEL_MATERIAL_ISSUE') {
          issues[i].remaining_unmixed_kg = 0;
          issues[i].fifo_status = 'Cancelled';
          issues[i].status = 'Cancelled';
          updated.push(issues[i]);
        }
      } else {
        updated.push(issues[i]);
      }
    }
    writeSheetRecords('material_issues', updated);
    appendAuditLog('MATERIAL_ISSUES', targetId, action, 'Active', 'Cancelled/Deleted', actorName, actorRole, 'ยกเลิก/ลบใบเบิกเม็ดพลาสติก', payload);
    return { status: 'success', success: true, message: 'ดำเนินการยกเลิก/ลบใบเบิกเม็ดพลาสติกสำเร็จ', data: { material_issues: updated } };
  }

  if (action === 'DELETE_IMPORT_BATCH') {
    const batches = readSheetRecords('import_batches').filter(function(b) { return b.batch_id !== payload.batch_id; });
    writeSheetRecords('import_batches', batches);
    return { status: 'success', success: true, message: 'ลบประวัติการนำเข้าไฟล์สำเร็จ', data: { import_batches: batches } };
  }

  // --------------------------------------------------------------------------
  // 7.3 MENU 3: RESIN MIXING & WEIGHTED AVERAGE WIP POOL (FIFO DEDUCTION)
  // --------------------------------------------------------------------------
  if (action === 'CREATE_MIXING_RUN') {
    ensurePeriodOpen();
    const masterItemsForMix = readSheetRecords('master_items');
    const masterByCodeForMix = buildMasterByCodeMap_(masterItemsForMix);
    const components = parseResinComponents_(payload, masterByCodeForMix);
    const sumComp = summarizeResinComponents_(components);
    const kgRegrind = toSafeNumber(payload.kg_regrind, 4);

    const freshBags = sumComp.total_bags;
    const freshKg = toSafeNumber(sumComp.total_kg + kgRegrind, 4);
    if (freshKg <= 0) {
      throw new Error('กรุณาระบุจำนวนเม็ดพลาสติกที่ต้องการผสม (น้ำหนักรวมต้องมากกว่า 0 กก.)');
    }

    const mixingRuns = readSheetRecords('mixing_runs');
    const formulaType = String(payload.formula_type || 'MACHINE').trim();

    const newMixRun = {
      mixing_run_id: payload.mixing_run_id || ('MIX-' + new Date().getTime().toString().slice(-6)),
      operational_date: formatDateToThaiBE(payload.operational_date || getThaiTodayDateString()),
      shift_code: payload.shift_code || 'MORNING',
      shift_window: payload.shift_window || (payload.shift_code === 'NIGHT' ? '20:00 - 08:00 (+1)' : '08:00 - 20:00'),
      formula_type: formulaType,
      mic: String(payload.mic || '15'),
      bags_7420A: sumComp.bags_7420A,
      bags_3518: sumComp.bags_3518,
      bags_3812: sumComp.bags_3812,
      kg_glue: sumComp.kg_glue,
      kg_regrind: kgRegrind,
      components_json: sumComp.components_json,
      prev_wip_carry_in_kg: 0,
      prev_wip_cost_thb: 0,
      fresh_mixed_bags: freshBags,
      fresh_mixed_kg: freshKg,
      fresh_mixed_cost_thb: 0,
      total_pool_available_kg: 0,
      used_in_production_kg: 0,
      remaining_wip_carry_out_kg: 0,
      pool_unit_cost_per_kg: 0,
      recorded_by: actorName,
      status: 'Pending'
    };

    mixingRuns.push(newMixRun);
    writeSheetRecords('mixing_runs', mixingRuns);
    appendAuditLog('MIXING_WIP_POOL', newMixRun.mixing_run_id, 'CREATE', '-', 'Pending', actorName, actorRole, 'บันทึกใบผสมเม็ดพลาสติกรออนุมัติส่งเข้าถัง (Pending)', newMixRun);

    return {
      status: 'success',
      success: true,
      message: 'บันทึกผสมรอไว้แล้ว (' + newMixRun.mixing_run_id + ') น้ำหนัก ' + freshKg.toFixed(2) + ' กก. (รอ Admin / Supervisor อนุมัติส่งเข้าถัง)',
      data: getAllDatabaseTables()
    };
  }

  if (action === 'APPROVE_MIXING_RUN') {
    ensurePeriodOpen();
    enforceAdminOrSupervisorRole(payload, 'อนุมัติส่งเม็ดพลาสติกเข้าถังพัก WIP');
    const mixingRuns = readSheetRecords('mixing_runs');
    const targetId = payload.mixing_run_id;
    let targetIdx = -1;
    for (let i = 0; i < mixingRuns.length; i++) {
      if (mixingRuns[i].mixing_run_id === targetId) {
        targetIdx = i;
        break;
      }
    }
    if (targetIdx === -1) {
      throw new Error('ไม่พบรอบการผสมเม็ดพลาสติกที่ต้องการอนุมัติ');
    }
    const targetRun = mixingRuns[targetIdx];
    if (targetRun.status !== 'Pending') {
      throw new Error('รอบการผสมนี้ไม่อยู่ในสถานะรออนุมัติ (สถานะปัจจุบัน: ' + targetRun.status + ')');
    }

    const issues = readSheetRecords('material_issues');
    const masterItems = readSheetRecords('master_items');
    const masterByCodeApp = buildMasterByCodeMap_(masterItems);
    const compApp = parseResinComponents_(targetRun, masterByCodeApp);
    const sumApp = summarizeResinComponents_(compApp);
    const kgRegrind = toSafeNumber(targetRun.kg_regrind, 4);
    const freshBags = sumApp.total_bags;
    const freshKg = toSafeNumber(sumApp.total_kg + kgRegrind, 4);

    const reqByCode = {};
    for (let ci = 0; ci < compApp.length; ci++) {
      const cItem = compApp[ci];
      if (toSafeNumber(cItem.kg, 4) > 0) {
        reqByCode[cItem.item_code] = toSafeNumber((reqByCode[cItem.item_code] || 0) + toSafeNumber(cItem.kg, 4), 4);
      }
    }
    const stdCostMap = {};
    for (let m = 0; m < masterItems.length; m++) {
      stdCostMap[masterItems[m].item_code] = toSafeNumber(masterItems[m].std_unit_cost, 4);
    }

    // ตัดสต็อกเม็ดพลาสติกแบบ FIFO เรียงตามวันที่ใบเบิกเก่าไปใหม่เมื่ออนุมัติส่งเข้าถัง
    let freshMixedCostThb = 0;
    const matCodes = Object.keys(reqByCode);
    for (let c = 0; c < matCodes.length; c++) {
      const mCode = matCodes[c];
      let neededKg = reqByCode[mCode];
      if (neededKg <= 0) continue;

      const candidateIndices = [];
      let totalAvailForCode = 0;
      for (let i = 0; i < issues.length; i++) {
        if (issues[i].status !== 'Cancelled' && issues[i].material_code === mCode && toSafeNumber(issues[i].remaining_unmixed_kg, 4) > 0) {
          candidateIndices.push(i);
          totalAvailForCode += toSafeNumber(issues[i].remaining_unmixed_kg, 4);
        }
      }

      if (totalAvailForCode < neededKg && !payload.allow_std_cost_fallback) {
        throw new Error('เม็ดพลาสติกรหัส ' + mCode + ' ในสต็อกใบเบิก FIFO มีไม่พอ! (ต้องการใช้ ' + neededKg.toFixed(2) + ' กก. แต่มีคงเหลือ ' + totalAvailForCode.toFixed(2) + ' กก.) กรุณานำเข้าใบจ่ายเม็ดพลาสติกหรือเบิกเพิ่มก่อนอนุมัติ');
      }

      candidateIndices.sort(function(a, b) {
        return parseThaiDateToComparableNumber(issues[a].issue_date) - parseThaiDateToComparableNumber(issues[b].issue_date);
      });

      for (let k = 0; k < candidateIndices.length && neededKg > 0; k++) {
        const idx = candidateIndices[k];
        const avail = toSafeNumber(issues[idx].remaining_unmixed_kg, 4);
        const takeKg = Math.min(avail, neededKg);
        issues[idx].used_mixing_qty_kg = toSafeNumber(toSafeNumber(issues[idx].used_mixing_qty_kg, 4) + takeKg, 4);
        issues[idx].remaining_unmixed_kg = toSafeNumber(avail - takeKg, 4);
        issues[idx].fifo_status = issues[idx].remaining_unmixed_kg <= 0.0001 ? 'Depleted' : 'Partial';
        freshMixedCostThb += takeKg * toSafeNumber(issues[idx].unit_cost_thb, 4);
        neededKg = toSafeNumber(neededKg - takeKg, 4);
      }

      if (neededKg > 0) {
        const fallbackRate = stdCostMap[mCode] || 50.00;
        freshMixedCostThb += neededKg * fallbackRate;
      }
    }

    freshMixedCostThb = toSafeNumber(freshMixedCostThb, 2);

    const formulaType = String(targetRun.formula_type || 'MACHINE').trim();
    let prevCarryInKg = 0;
    let prevCarryInCostThb = 0;

    for (let r = 0; r < mixingRuns.length; r++) {
      if (r !== targetIdx && mixingRuns[r].status === 'Active' && getWipTankGroup_(mixingRuns[r].formula_type) === getWipTankGroup_(formulaType)) {
        const remKg = toSafeNumber(mixingRuns[r].remaining_wip_carry_out_kg, 4);
        if (remKg > 0) {
          prevCarryInKg += remKg;
          prevCarryInCostThb += remKg * toSafeNumber(mixingRuns[r].pool_unit_cost_per_kg, 4);
          mixingRuns[r].remaining_wip_carry_out_kg = 0;
          mixingRuns[r].status = 'Merged to Next Pool';
        }
      }
    }

    prevCarryInKg = toSafeNumber(prevCarryInKg, 4);
    prevCarryInCostThb = toSafeNumber(prevCarryInCostThb, 2);
    const totalPoolKg = toSafeNumber(prevCarryInKg + freshKg, 4);
    const totalPoolCost = toSafeNumber(prevCarryInCostThb + freshMixedCostThb, 2);
    const poolUnitCostPerKg = totalPoolKg > 0 ? toSafeNumber(totalPoolCost / totalPoolKg, 4) : 0;

    targetRun.prev_wip_carry_in_kg = prevCarryInKg;
    targetRun.prev_wip_cost_thb = prevCarryInCostThb;
    targetRun.fresh_mixed_bags = freshBags;
    targetRun.fresh_mixed_kg = freshKg;
    targetRun.fresh_mixed_cost_thb = freshMixedCostThb;
    targetRun.total_pool_available_kg = totalPoolKg;
    targetRun.used_in_production_kg = 0;
    targetRun.remaining_wip_carry_out_kg = totalPoolKg;
    targetRun.pool_unit_cost_per_kg = poolUnitCostPerKg;
    targetRun.status = 'Active';

    writeSheetRecords('material_issues', issues);
    writeSheetRecords('mixing_runs', mixingRuns);
    appendAuditLog('MIXING_WIP_POOL', targetRun.mixing_run_id, 'APPROVE', 'Pending', 'Active', actorName, actorRole, 'อนุมัติส่งเม็ดพลาสติกเข้าถังพัก WIP และตัดสต็อกใบเบิก FIFO', targetRun);

    return {
      status: 'success',
      success: true,
      message: 'อนุมัติส่งเม็ดเข้าถัง (' + targetRun.mixing_run_id + ') สำเร็จ น้ำหนักรวมในถังพัก ' + totalPoolKg.toFixed(2) + ' กก. ต้นทุนถัวเฉลี่ย ' + poolUnitCostPerKg.toFixed(4) + ' บาท/กก.',
      data: getAllDatabaseTables()
    };
  }

  if (action === 'UPDATE_MIXING_RUN') {
    ensurePeriodOpen();
    const mixingRuns = readSheetRecords('mixing_runs');
    let found = false;
    let updatedStatus = 'Active';
    for (let i = 0; i < mixingRuns.length; i++) {
      if (mixingRuns[i].mixing_run_id === payload.mixing_run_id) {
        const mr = mixingRuns[i];
        mr.operational_date = formatDateToThaiBE(payload.operational_date || mr.operational_date);
        mr.shift_code = payload.shift_code || mr.shift_code;
        mr.shift_window = mr.shift_code === 'NIGHT' ? '20:00 - 08:00 (+1)' : '08:00 - 20:00';
        mr.mic = String(payload.mic || mr.mic);
        if (mr.status === 'Pending') {
          if (payload.formula_type) mr.formula_type = String(payload.formula_type).trim();
          const masterByCodeUpd = buildMasterByCodeMap_(readSheetRecords('master_items'));
          const hasCompPayload = (Array.isArray(payload.components) && payload.components.length > 0) || Boolean(payload.components_json);
          const updSource = hasCompPayload ? payload : {
            bags_7420A: payload.bags_7420A !== undefined ? toSafeNumber(payload.bags_7420A, 2) : toSafeNumber(mr.bags_7420A, 2),
            bags_3518: payload.bags_3518 !== undefined ? toSafeNumber(payload.bags_3518, 2) : toSafeNumber(mr.bags_3518, 2),
            bags_3812: payload.bags_3812 !== undefined ? toSafeNumber(payload.bags_3812, 2) : toSafeNumber(mr.bags_3812, 2),
            kg_glue: payload.kg_glue !== undefined ? toSafeNumber(payload.kg_glue, 4) : toSafeNumber(mr.kg_glue, 4),
            components_json: mr.components_json
          };
          const updComps = parseResinComponents_(updSource, masterByCodeUpd);
          const updSum = summarizeResinComponents_(updComps);
          const kReg = payload.kg_regrind !== undefined ? toSafeNumber(payload.kg_regrind, 4) : toSafeNumber(mr.kg_regrind, 4);
          const fBags = updSum.total_bags;
          const fKg = toSafeNumber(updSum.total_kg + kReg, 4);
          if (fKg <= 0) throw new Error('น้ำหนักรวมเม็ดที่ผสมต้องมากกว่า 0 กก.');
          mr.bags_7420A = updSum.bags_7420A;
          mr.bags_3518 = updSum.bags_3518;
          mr.bags_3812 = updSum.bags_3812;
          mr.kg_glue = updSum.kg_glue;
          mr.kg_regrind = kReg;
          mr.components_json = updSum.components_json;
          mr.fresh_mixed_bags = fBags;
          mr.fresh_mixed_kg = fKg;
        }
        mr.recorded_by = actorName;
        updatedStatus = mr.status;
        found = true;
        break;
      }
    }
    if (!found) throw new Error('ไม่พบรอบการผสมเม็ดพลาสติกที่ต้องการแก้ไข');
    writeSheetRecords('mixing_runs', mixingRuns);
    appendAuditLog('MIXING_WIP_POOL', payload.mixing_run_id, 'UPDATE', updatedStatus, updatedStatus, actorName, actorRole, 'แก้ไขข้อมูลรอบการผสมเม็ดพลาสติก', payload);
    return { status: 'success', success: true, message: 'อัปเดตข้อมูลรอบการผสมเม็ดสำเร็จ', data: getAllDatabaseTables() };
  }

  if (action === 'CANCEL_MIXING_RUN' || action === 'DELETE_MIXING_RUN') {
    ensurePeriodOpen();
    const mixingRuns = readSheetRecords('mixing_runs');
    const issues = readSheetRecords('material_issues');
    const targetId = payload.mixing_run_id;
    let targetRun = null;

    for (let i = 0; i < mixingRuns.length; i++) {
      if (mixingRuns[i].mixing_run_id === targetId) {
        targetRun = mixingRuns[i];
        break;
      }
    }
    if (!targetRun) throw new Error('ไม่พบรอบการผสมเม็ดพลาสติกที่ต้องการยกเลิก/ลบ');
    if (toSafeNumber(targetRun.used_in_production_kg, 4) > 0 && targetRun.status !== 'Cancelled') {
      const prodRuns = readSheetRecords('production_runs');
      const hasActiveProdRef = prodRuns.some(function(pr) {
        if (pr.status === 'Cancelled') return false;
        const refs = String(pr.mixing_run_ref || '').split(',').map(function(x) { return x.trim(); });
        return refs.indexOf(targetId) !== -1;
      });
      if (hasActiveProdRef) {
        throw new Error('รอบการผสมนี้ถูกดึงไปเดินเครื่องเป่าฟิล์มแล้ว (' + targetRun.used_in_production_kg + ' กก.) กรุณายกเลิกรอบเดินเครื่องเป่าฟิล์มก่อน');
      }
    }

    // คืนยอดเม็ดพลาสติกกลับเข้า material_issues (เฉพาะรอบที่อนุมัติเข้าถังแล้ว ไม่รวม Pending)
    if (targetRun.status !== 'Cancelled' && targetRun.status !== 'Pending') {
      const masterByCodeCan = buildMasterByCodeMap_(readSheetRecords('master_items'));
      const compCan = parseResinComponents_(targetRun, masterByCodeCan);
      const restoreMap = {};
      for (let ci = 0; ci < compCan.length; ci++) {
        const cItem = compCan[ci];
        if (toSafeNumber(cItem.kg, 4) > 0) {
          restoreMap[cItem.item_code] = toSafeNumber((restoreMap[cItem.item_code] || 0) + toSafeNumber(cItem.kg, 4), 4);
        }
      }
      const codes = Object.keys(restoreMap);
      for (let c = 0; c < codes.length; c++) {
        const code = codes[c];
        let toRestore = restoreMap[code];
        for (let k = issues.length - 1; k >= 0 && toRestore > 0; k--) {
          if (issues[k].material_code === code && toSafeNumber(issues[k].used_mixing_qty_kg, 4) > 0) {
            const usedVal = toSafeNumber(issues[k].used_mixing_qty_kg, 4);
            const giveBack = Math.min(usedVal, toRestore);
            issues[k].used_mixing_qty_kg = toSafeNumber(usedVal - giveBack, 4);
            issues[k].remaining_unmixed_kg = toSafeNumber(toSafeNumber(issues[k].remaining_unmixed_kg, 4) + giveBack, 4);
            issues[k].fifo_status = issues[k].used_mixing_qty_kg <= 0 ? 'Available' : 'Partial';
            toRestore = toSafeNumber(toRestore - giveBack, 4);
          }
        }
      }
      writeSheetRecords('material_issues', issues);
    }

    if (targetRun.status === 'Merged to Next Pool') {
      const hasLaterActive = mixingRuns.some(function(mr) {
        return mr.mixing_run_id !== targetId && getWipTankGroup_(mr.formula_type) === getWipTankGroup_(targetRun.formula_type) && mr.status === 'Active';
      });
      if (hasLaterActive) {
        throw new Error('รอบการผสมนี้ถูกรวมยอดเข้าถังพักรอบถัดไปแล้ว กรุณายกเลิกรอบล่าสุดที่เป็น Active ก่อน');
      }
    }

    // คืนยอดยกมา (prev_wip_carry_in_kg) กลับให้รอบก่อนหน้าที่เป็น Merged to Next Pool
    const carryInToRestore = toSafeNumber(targetRun.prev_wip_carry_in_kg, 4);
    let targetIdx = -1;
    for (let i = 0; i < mixingRuns.length; i++) {
      if (mixingRuns[i].mixing_run_id === targetId) { targetIdx = i; break; }
    }
    if (carryInToRestore > 0 && targetIdx > 0) {
      for (let p = targetIdx - 1; p >= 0; p--) {
        if (getWipTankGroup_(mixingRuns[p].formula_type) === getWipTankGroup_(targetRun.formula_type) && mixingRuns[p].status !== 'Cancelled') {
          if (mixingRuns[p].status === 'Merged to Next Pool') {
            const restoredRem = Math.max(0, toSafeNumber(toSafeNumber(mixingRuns[p].total_pool_available_kg, 4) - toSafeNumber(mixingRuns[p].used_in_production_kg, 4), 4));
            mixingRuns[p].remaining_wip_carry_out_kg = restoredRem > 0 ? restoredRem : carryInToRestore;
            mixingRuns[p].status = 'Active';
          }
          break;
        }
      }
    }

    const updatedMix = [];
    for (let i = 0; i < mixingRuns.length; i++) {
      if (mixingRuns[i].mixing_run_id === targetId) {
        if (action === 'CANCEL_MIXING_RUN') {
          mixingRuns[i].used_in_production_kg = 0;
          mixingRuns[i].remaining_wip_carry_out_kg = 0;
          mixingRuns[i].status = 'Cancelled';
          updatedMix.push(mixingRuns[i]);
        }
      } else {
        updatedMix.push(mixingRuns[i]);
      }
    }
    writeSheetRecords('mixing_runs', updatedMix);
    appendAuditLog('MIXING_WIP_POOL', targetId, action, 'Active', 'Cancelled/Deleted', actorName, actorRole, 'ยกเลิก/ลบรอบผสมเม็ดพลาสติกและคืนยอดสต็อกเข้าใบเบิก FIFO', targetRun);

    return {
      status: 'success',
      success: true,
      message: 'ยกเลิก/ลบรอบการผสมเม็ดพลาสติก และคืนยอดสต็อกเม็ดพลาสติกกลับเข้าใบเบิก FIFO สำเร็จ',
      data: getAllDatabaseTables()
    };
  }

  // --------------------------------------------------------------------------
  // 7.4 MENU 4: EXTRUSION PRODUCTION RUNS & JUMBO ROLL LOTS (DD/MM/YYYY)
  // --------------------------------------------------------------------------
  if (action === 'MANAGE_MIC_LIST') {
    const settings = readSheetRecords('system_settings');
    const op = String(payload.operation || 'ADD').toUpperCase();
    const micVal = String(payload.mic_value || '').trim();
    const micNum = Number(micVal);
    if (!Number.isFinite(micNum) || micNum <= 0) throw new Error('กรุณาระบุค่าความหนา MIC เป็นตัวเลขที่มากกว่า 0');
    if (op !== 'ADD' && op !== 'REMOVE') throw new Error('ไม่รองรับคำสั่งจัดการ MIC นี้');

    let settingIndex = -1;
    for (let i = 0; i < settings.length; i++) {
      if (String(settings[i].setting_key || '').trim() === 'AVAILABLE_MIC_LIST') { settingIndex = i; break; }
    }
    let currentList = '9,11,12,15,17,20,25,30';
    if (settingIndex >= 0 && String(settings[settingIndex].setting_value || '').trim()) {
      currentList = String(settings[settingIndex].setting_value);
    }
    let micArr = currentList.split(',').map(function(x) { return x.trim(); }).filter(function(x) { return x !== ''; });
    const normalizedMic = String(micNum);
    if (op === 'ADD') {
      if (!micArr.some(function(x) { return Number(x) === micNum; })) micArr.push(normalizedMic);
      micArr.sort(function(a, b) { return Number(a) - Number(b); });
    } else {
      micArr = micArr.filter(function(x) { return Number(x) !== micNum; });
      if (micArr.length === 0) throw new Error('ต้องมีรายการความหนา (MIC) อย่างน้อย 1 ค่าในระบบ');
    }
    const updatedMicListStr = micArr.join(',');
    const now = getThaiNowTimestamp();
    if (settingIndex >= 0) {
      settings[settingIndex].setting_value = updatedMicListStr;
      settings[settingIndex].updated_at = now;
      settings[settingIndex].updated_by = actorName;
    } else {
      settings.push({ setting_key: 'AVAILABLE_MIC_LIST', setting_label: 'รายการความหนา MIC', setting_value: updatedMicListStr, unit: 'MIC', category: 'PRODUCTION', updated_at: now, updated_by: actorName });
    }
    writeSheetRecords('system_settings', settings);
    appendAuditLog('PRODUCTION_CONFIG', 'AVAILABLE_MIC_LIST', op + '_MIC', currentList, updatedMicListStr, actorName, actorRole, 'ปรับปรุงรายการความหนาไมครอน (MIC): ' + normalizedMic, { mic: normalizedMic, list: updatedMicListStr });
    return {
      status: 'success',
      success: true,
      message: (op === 'ADD' ? 'เพิ่มความหนา ' : 'ลบความหนา ') + normalizedMic + ' MIC สำเร็จ',
      mic_list: updatedMicListStr,
      data: { system_settings: settings }
    };
  }

  if (action === 'CREATE_PRODUCTION_RUN') {
    ensurePeriodOpen();
    const opDate = formatDateToThaiBE(payload.operational_date || getThaiTodayDateString());
    const pathwayType = String(payload.pathway_type || 'MACHINE_JUMBO').trim();
    const formulaType = String(payload.formula_type || (pathwayType === 'HAND_JUMBO' ? 'HAND' : 'MACHINE')).trim();
    const mic = String(payload.mic || '15').trim();
    const machineCode = String(payload.machine_code || 'MC-01').trim();
    const widthSpec = String(payload.width_spec || '50CM').trim();
    const jumboCount = toSafeNumber(payload.jumbo_rolls_count || 1, 2);
    const weightPerRoll = toSafeNumber(payload.weight_per_roll_kg, 4);
    const goodOutputKg = toSafeNumber(payload.good_output_weight_kg || (jumboCount * weightPerRoll), 4);
    const inputResinKg = toSafeNumber(payload.input_resin_kg, 4) > 0 ? toSafeNumber(payload.input_resin_kg, 4) : goodOutputKg;
    const scrapKg = Math.max(0, toSafeNumber(inputResinKg - goodOutputKg, 4));

    if (goodOutputKg <= 0) {
      throw new Error('น้ำหนักผลผลิตฟิล์มดี (Good Output Weight) ต้องมากกว่า 0 กก.');
    }

    const mixingRuns = readSheetRecords('mixing_runs');
    let neededFromMixKg = inputResinKg;
    let totalFilmCostThb = 0;
    const usedMixRefs = [];

    // ดึงเม็ดพลาสติกจากถังพัก WIP (สูตรเดียวกัน หรือถังที่ระบุ)
    const preferredMixId = String(payload.mixing_run_ref || '').trim();
    const candidateMixIndices = [];
    let totalMixAvailKg = 0;

    for (let m = 0; m < mixingRuns.length; m++) {
      if (mixingRuns[m].status !== 'Cancelled' && toSafeNumber(mixingRuns[m].remaining_wip_carry_out_kg, 4) > 0) {
        if (mixingRuns[m].mixing_run_id === preferredMixId || getWipTankGroup_(mixingRuns[m].formula_type) === getWipTankGroup_(formulaType)) {
          candidateMixIndices.push(m);
          totalMixAvailKg += toSafeNumber(mixingRuns[m].remaining_wip_carry_out_kg, 4);
        }
      }
    }

    if (totalMixAvailKg < neededFromMixKg && !payload.allow_std_cost_fallback) {
      throw new Error('น้ำหนักเม็ดพลาสติกในถังพัก WIP สูตร ' + formulaType + ' มีไม่พอ! (ต้องการเป่า ' + neededFromMixKg.toFixed(2) + ' กก. แต่มีในถังพัก ' + totalMixAvailKg.toFixed(2) + ' กก.) กรุณาบันทึกการผสมเม็ดพลาสติกก่อน');
    }

    // หากระบุถังผสมมา ให้ตัดจากถังที่ระบุก่อน แล้วจึงไล่ FIFO
    candidateMixIndices.sort(function(a, b) {
      if (mixingRuns[a].mixing_run_id === preferredMixId) return -1;
      if (mixingRuns[b].mixing_run_id === preferredMixId) return 1;
      return parseThaiDateToComparableNumber(mixingRuns[a].operational_date) - parseThaiDateToComparableNumber(mixingRuns[b].operational_date);
    });

    for (let k = 0; k < candidateMixIndices.length && neededFromMixKg > 0; k++) {
      const idx = candidateMixIndices[k];
      const avail = toSafeNumber(mixingRuns[idx].remaining_wip_carry_out_kg, 4);
      const takeKg = Math.min(avail, neededFromMixKg);
      mixingRuns[idx].used_in_production_kg = toSafeNumber(toSafeNumber(mixingRuns[idx].used_in_production_kg, 4) + takeKg, 4);
      mixingRuns[idx].remaining_wip_carry_out_kg = toSafeNumber(avail - takeKg, 4);
      if (mixingRuns[idx].remaining_wip_carry_out_kg <= 0.0001) {
        mixingRuns[idx].status = 'Depleted';
      }
      totalFilmCostThb += takeKg * toSafeNumber(mixingRuns[idx].pool_unit_cost_per_kg, 4);
      usedMixRefs.push(mixingRuns[idx].mixing_run_id);
      neededFromMixKg = toSafeNumber(neededFromMixKg - takeKg, 4);
    }

    if (neededFromMixKg > 0) {
      totalFilmCostThb += neededFromMixKg * (formulaType === 'MACHINE' ? 52.00 : 50.50);
    }

    totalFilmCostThb = toSafeNumber(totalFilmCostThb, 2);
    const unitCostPerKg = goodOutputKg > 0 ? toSafeNumber(totalFilmCostThb / goodOutputKg, 4) : 0;
    const prodRunId = payload.prod_run_id || ('PRD-' + new Date().getTime().toString().slice(-6));

    // กฎเหล็ก: Lot ม้วนจัมโบ้ใช้วัน/เดือน/ปีพ.ศ. เท่านั้น (ไม่มีการแบ่งกะเช้า/กะดึก)
    const isDemo = String(prodRunId).indexOf('-DEMO') !== -1 || String(opDate).indexOf('-DEMO') !== -1;
    const cleanDateLot = opDate.replace(/-DEMO.*$/i, '') + (isDemo ? '-DEMO' : '');
    const jumboLotId = cleanDateLot;

    const newProdRun = {
      prod_run_id: prodRunId,
      timestamp_recorded: getThaiNowTimestamp(),
      operational_date: opDate,
      shift_code: payload.shift_code || 'MORNING',
      shift_window: payload.shift_window || (payload.shift_code === 'NIGHT' ? '20:00 - 08:00 (+1)' : '08:00 - 20:00'),
      pathway_type: pathwayType,
      formula_type: formulaType,
      mic: mic,
      machine_code: machineCode,
      width_spec: widthSpec,
      jumbo_rolls_count: jumboCount,
      weight_per_roll_kg: weightPerRoll > 0 ? weightPerRoll : toSafeNumber(goodOutputKg / Math.max(1, jumboCount), 4),
      mixing_run_ref: usedMixRefs.join(', ') || preferredMixId || '-',
      input_resin_kg: inputResinKg,
      good_output_weight_kg: goodOutputKg,
      scrap_kg: scrapKg,
      unit_cost_per_kg: unitCostPerKg,
      total_film_cost_thb: totalFilmCostThb,
      jumbo_lot_id: jumboLotId,
      direct_job_no: pathwayType === 'DIRECT_INLINE' ? (payload.direct_job_no || '-') : '-',
      direct_rolls_qty: pathwayType === 'DIRECT_INLINE' ? toSafeNumber(payload.direct_rolls_qty, 2) : 0,
      recorded_by: actorName,
      status: 'Active'
    };

    const prodRuns = readSheetRecords('production_runs');
    prodRuns.push(newProdRun);
    writeSheetRecords('mixing_runs', mixingRuns);
    writeSheetRecords('production_runs', prodRuns);

    if (pathwayType !== 'DIRECT_INLINE' || !payload.direct_job_no || payload.direct_job_no === '-') {
      // บวกสะสมน้ำหนักเข้า Lot ตาม วัน/เดือน/ปี + สูตร + หน้ากว้าง + MIC และถัวเฉลี่ยต้นทุนต่อ กก. อัตโนมัติ
      const jumboRolls = readSheetRecords('jumbo_rolls');
      const normalizedWidth = String(widthSpec).replace(/\s+/g, '').toUpperCase();
      let existingIdx = -1;
      for (let j = 0; j < jumboRolls.length; j++) {
        const jrWidth = String(jumboRolls[j].width_spec || '50CM').replace(/\s+/g, '').toUpperCase();
        const jrIsDirect = String(jumboRolls[j].spec_desc || '').toUpperCase().indexOf('DIRECT') !== -1;
        if (jumboRolls[j].jumbo_lot_id === jumboLotId
            && jumboRolls[j].formula_type === formulaType
            && jrWidth === normalizedWidth
            && String(jumboRolls[j].mic || '').trim() === String(mic).trim()
            && jrIsDirect === (pathwayType === 'DIRECT_INLINE')
            && jumboRolls[j].status !== 'Cancelled') {
          existingIdx = j;
          break;
        }
      }

      if (existingIdx !== -1) {
        const cur = jumboRolls[existingIdx];
        const prevRemKg = toSafeNumber(cur.remaining_weight_kg, 4);
        const prevRemCost = toSafeNumber(cur.total_remaining_cost_thb || (prevRemKg * toSafeNumber(cur.unit_cost_per_kg, 4)), 2);
        const newOrigKg = toSafeNumber(toSafeNumber(cur.original_weight_kg, 4) + goodOutputKg, 4);
        const newRemKg = toSafeNumber(prevRemKg + goodOutputKg, 4);
        const newRemCost = toSafeNumber(prevRemCost + totalFilmCostThb, 2);
        const newAvgUnitCost = newRemKg > 0 ? toSafeNumber(newRemCost / newRemKg, 4) : unitCostPerKg;

        cur.prod_run_id = cur.prod_run_id + ', ' + prodRunId;
        cur.original_weight_kg = newOrigKg;
        cur.remaining_weight_kg = newRemKg;
        cur.unit_cost_per_kg = newAvgUnitCost;
        cur.total_remaining_cost_thb = newRemCost;
        cur.mass_balance_status = 'Balanced';
        cur.status = newRemKg > 0 ? 'Available' : 'Depleted';
      } else {
        jumboRolls.push({
          jumbo_lot_id: jumboLotId,
          prod_run_id: prodRunId,
          operational_date: opDate,
          shift_code: 'ALL_DAY',
          formula_type: formulaType,
          spec_desc: (pathwayType === 'DIRECT_INLINE' ? 'DIRECT ' : 'JUMBO ') + formulaType + ' ' + widthSpec + ' ' + mic + 'MIC',
          mic: mic,
          original_weight_kg: goodOutputKg,
          rewound_weight_kg: 0,
          slit_weight_kg: 0,
          remaining_weight_kg: goodOutputKg,
          unit_cost_per_kg: unitCostPerKg,
          total_remaining_cost_thb: totalFilmCostThb,
          mass_balance_status: 'Balanced',
          status: 'Available',
          width_spec: normalizedWidth
        });
      }
      writeSheetRecords('jumbo_rolls', jumboRolls);
    } else if (payload.direct_job_no && payload.direct_job_no !== '-') {
      // กรณี DIRECT_INLINE เป่าจบหน้าเครื่องเข้า JOB/SO โดยตรง (สร้าง JOB อัตโนมัติถ้ายังไม่มีในชีต jobs เพื่อเชื่อมต้นทุน กล่อง แกน จุก)
      const jobs = readSheetRecords('jobs');
      const settings = readSheetRecords('system_settings');
      const convRate = getConversionRateFromSettings('DIRECT_INLINE', false, settings);
      const targetJobNo = String(payload.direct_job_no).trim();
      const targetSoKey = normalizeSoKey(targetJobNo);
      const pkgIssues = readSheetRecords('job_material_issues');
      let pMatch = null;
      for (let p = 0; p < pkgIssues.length; p++) {
        if (pkgIssues[p].status === 'Available') {
          const pj = normalizeSoKey(pkgIssues[p].job_no);
          const pc = normalizeSoKey(pkgIssues[p].customer_ref);
          if (targetSoKey && (pj === targetSoKey || pc === targetSoKey)) {
            pMatch = pkgIssues[p];
            break;
          }
        }
      }
      let matchedJob = false;

      for (let j = 0; j < jobs.length; j++) {
        if (jobs[j].job_no === targetJobNo) {
          const directRolls = toSafeNumber(payload.direct_rolls_qty || jobs[j].order_rolls_qty, 2);
          if (pMatch && toSafeNumber(jobs[j].packaging_cost_thb, 2) <= 0) {
            jobs[j].core_code = pMatch.core_code || jobs[j].core_code || '-';
            jobs[j].core_qty_req = toSafeNumber(pMatch.core_issued_qty, 2);
            jobs[j].core_unit_cost = toSafeNumber(pMatch.core_unit_cost, 3);
            jobs[j].box_code = pMatch.box_code || jobs[j].box_code || '-';
            jobs[j].box_qty_req = toSafeNumber(pMatch.box_issued_qty, 2);
            jobs[j].box_unit_cost = toSafeNumber(pMatch.box_unit_cost, 3);
            jobs[j].plug_code = pMatch.plug_code || jobs[j].plug_code || '-';
            jobs[j].plug_qty_req = toSafeNumber(pMatch.plug_issued_qty, 2);
            jobs[j].plug_unit_cost = toSafeNumber(pMatch.plug_unit_cost, 3);
            jobs[j].packaging_cost_thb = toSafeNumber(pMatch.total_allocated_pkg_cost || pMatch.total_packaging_cost_thb, 2);
            jobs[j].packaging_ref_doc = pMatch.express_ref_docs || pMatch.job_issue_doc_id || '-';
            pMatch.job_no = targetJobNo;
            pMatch.status = 'Linked to JOB';
            writeSheetRecords('job_material_issues', pkgIssues);
          }
          const pkgCost = toSafeNumber(jobs[j].packaging_cost_thb, 2);
          const convCost = toSafeNumber(goodOutputKg * convRate, 2);
          const totalJobCost = toSafeNumber(totalFilmCostThb + pkgCost + convCost, 2);
          jobs[j].pathway_type = 'DIRECT_INLINE';
          jobs[j].formula_type = formulaType;
          jobs[j].mic = mic;
          jobs[j].produced_rolls_qty = directRolls;
          jobs[j].total_net_film_weight_kg = goodOutputKg;
          jobs[j].jumbo_lot_ref = 'DIRECT (' + prodRunId + ')';
          jobs[j].film_cost_thb = totalFilmCostThb;
          jobs[j].conversion_cost_thb = convCost;
          jobs[j].total_job_cost_thb = totalJobCost;
          jobs[j].cost_per_roll_thb = directRolls > 0 ? toSafeNumber(totalJobCost / directRolls, 4) : 0;
          jobs[j].cost_per_kg_thb = goodOutputKg > 0 ? toSafeNumber(totalJobCost / goodOutputKg, 4) : 0;
          jobs[j].prod_status = 'Completed';
          jobs[j].costing_status = 'Calculated';
          matchedJob = true;
          break;
        }
      }

      if (!matchedJob) {
        const uQueue = readSheetRecords('unmatched_sales_queue');
        let qMatch = null;
        for (let q = 0; q < uQueue.length; q++) {
          const sugKey = normalizeSoKey(uQueue[q].suggested_job_no);
          if (sugKey && sugKey === targetSoKey) {
            qMatch = uQueue[q];
            break;
          }
        }

        const directRolls = toSafeNumber(payload.direct_rolls_qty || (qMatch ? qMatch.sold_rolls_qty : 0) || 1, 2);
        const pkgCost = pMatch ? toSafeNumber(pMatch.total_allocated_pkg_cost || pMatch.total_packaging_cost_thb, 2) : 0;
        const convCost = toSafeNumber(goodOutputKg * convRate, 2);
        const totalJobCost = toSafeNumber(totalFilmCostThb + pkgCost + convCost, 2);
        const netPerRoll = directRolls > 0 ? toSafeNumber(goodOutputKg / directRolls, 4) : 0;

        jobs.push({
          job_no: targetJobNo,
          job_date: opDate,
          customer_code: qMatch ? (qMatch.customer_code || '-') : '-',
          customer_name: qMatch ? (qMatch.customer_name || '-') : '-',
          product_code: qMatch ? (qMatch.product_code || '-') : '-',
          product_desc: qMatch ? (qMatch.product_desc || ('เป่าจบหน้าเครื่อง ' + formulaType + ' ' + mic + 'MIC')) : ('เป่าจบหน้าเครื่อง ' + formulaType + ' ' + mic + 'MIC'),
          pathway_type: 'DIRECT_INLINE',
          formula_type: formulaType,
          mic: mic,
          film_spec: widthSpec + ' x ' + mic + 'MIC',
          net_film_weight_per_roll_kg: netPerRoll,
          order_rolls_qty: directRolls,
          produced_rolls_qty: directRolls,
          total_net_film_weight_kg: goodOutputKg,
          core_code: pMatch ? (pMatch.core_code || '-') : '-',
          core_qty_req: pMatch ? toSafeNumber(pMatch.core_issued_qty, 2) : 0,
          core_unit_cost: pMatch ? toSafeNumber(pMatch.core_unit_cost, 3) : 0,
          box_code: pMatch ? (pMatch.box_code || '-') : '-',
          box_qty_req: pMatch ? toSafeNumber(pMatch.box_issued_qty, 2) : 0,
          box_unit_cost: pMatch ? toSafeNumber(pMatch.box_unit_cost, 3) : 0,
          plug_code: pMatch ? (pMatch.plug_code || '-') : '-',
          plug_qty_req: pMatch ? toSafeNumber(pMatch.plug_issued_qty, 2) : 0,
          plug_unit_cost: pMatch ? toSafeNumber(pMatch.plug_unit_cost, 3) : 0,
          packaging_cost_thb: pkgCost,
          jumbo_lot_ref: 'DIRECT (' + prodRunId + ')',
          film_cost_thb: totalFilmCostThb,
          conversion_cost_thb: convCost,
          total_job_cost_thb: totalJobCost,
          cost_per_roll_thb: directRolls > 0 ? toSafeNumber(totalJobCost / directRolls, 4) : 0,
          cost_per_kg_thb: goodOutputKg > 0 ? toSafeNumber(totalJobCost / goodOutputKg, 4) : 0,
          prod_status: 'Completed',
          costing_status: 'Calculated',
          core_weight_kg: 0,
          packaging_ref_doc: pMatch ? (pMatch.express_ref_docs || pMatch.job_issue_doc_id || '-') : '-'
        });
        if (pMatch) {
          pMatch.job_no = targetJobNo;
          pMatch.status = 'Linked to JOB';
          writeSheetRecords('job_material_issues', pkgIssues);
        }
      }

      writeSheetRecords('jobs', jobs);
      recalculateInventoryValuation();
    }

    appendAuditLog('PRODUCTION_RUNS', prodRunId, 'CREATE', '-', 'Active', actorName, actorRole, 'บันทึกเดินเครื่องเป่าฟิล์ม Lot: ' + jumboLotId, newProdRun);
    return {
      status: 'success',
      success: true,
      message: 'บันทึกการเดินเครื่องเป่าฟิล์ม (' + prodRunId + ') สำเร็จ -> Lot ม้วนจัมโบ้: ' + jumboLotId + ' น้ำหนัก ' + goodOutputKg.toFixed(2) + ' กก.',
      data: getAllDatabaseTables()
    };
  }

  if (action === 'UPDATE_PRODUCTION_RUN') {
    const settings = readSheetRecords('system_settings');
    ensurePeriodOpen(settings);
    const targetId = String(payload.prod_run_id || '').trim();
    if (!targetId) throw new Error('ไม่พบรหัสรอบการผลิตสำหรับแก้ไข MC');
    const prodRuns = readSheetRecords('production_runs');
    let targetRun = null;
    for (let i = 0; i < prodRuns.length; i++) {
      if (String(prodRuns[i].prod_run_id || '').trim() === targetId) { targetRun = prodRuns[i]; break; }
    }
    if (!targetRun) throw new Error('ไม่พบรอบการผลิต ' + targetId + ' จึงไม่ได้บันทึกการแก้ไข');
    if (targetRun.status === 'Cancelled') throw new Error('รอบการผลิต ' + targetId + ' ถูกยกเลิกแล้ว ไม่สามารถแก้ไข MC ได้');
    const before = { machine_code: targetRun.machine_code, mic: targetRun.mic, width_spec: targetRun.width_spec, shift_code: targetRun.shift_code };
    if (payload.operational_date !== undefined && String(payload.operational_date).trim()) targetRun.operational_date = formatDateToThaiBE(payload.operational_date);
    if (payload.machine_code !== undefined && String(payload.machine_code).trim()) targetRun.machine_code = String(payload.machine_code).trim();
    if (payload.mic !== undefined && String(payload.mic).trim()) targetRun.mic = String(payload.mic).trim();
    if (payload.width_spec !== undefined && String(payload.width_spec).trim()) targetRun.width_spec = String(payload.width_spec).trim();
    if (payload.shift_code !== undefined && String(payload.shift_code).trim()) {
      targetRun.shift_code = String(payload.shift_code).trim();
      targetRun.shift_window = targetRun.shift_code === 'NIGHT' ? '20:00 - 08:00 (+1)' : '08:00 - 20:00';
    }
    writeSheetRecords('production_runs', prodRuns);
    const after = { machine_code: targetRun.machine_code, mic: targetRun.mic, width_spec: targetRun.width_spec, shift_code: targetRun.shift_code };
    appendAuditLog('PRODUCTION_RUNS', targetId, 'UPDATE', 'Active', 'Active', actorName, actorRole, 'แก้ไขข้อมูลการเดินเครื่องเป่าฟิล์ม', { prod_run_id: targetId, before: before, after: after });
    return { status: 'success', success: true, message: 'อัปเดตรอบการผลิต ' + targetId + ' สำเร็จ', updated_record: targetRun, data: getDatabaseTablesByName(['production_runs']) };
  }

  if (action === 'CANCEL_PRODUCTION_RUN' || action === 'DELETE_PRODUCTION_RUN') {
    ensurePeriodOpen();
    const prodRuns = readSheetRecords('production_runs');
    const mixingRuns = readSheetRecords('mixing_runs');
    const jumboRolls = readSheetRecords('jumbo_rolls');
    const targetId = payload.prod_run_id;
    let targetRun = null;

    for (let i = 0; i < prodRuns.length; i++) {
      if (prodRuns[i].prod_run_id === targetId) {
        targetRun = prodRuns[i];
        break;
      }
    }
    if (!targetRun) throw new Error('ไม่พบรอบการเดินเครื่องผลิตที่ต้องการยกเลิก/ลบ');

    if (targetRun.status !== 'Cancelled') {
      const weightToReverse = toSafeNumber(targetRun.good_output_weight_kg, 4);
      const costToReverse = toSafeNumber(targetRun.total_film_cost_thb, 2);

      // 1. หักยอดออกจาก jumbo_rolls
      if (targetRun.pathway_type !== 'DIRECT_INLINE') {
        for (let j = 0; j < jumboRolls.length; j++) {
          if (jumboRolls[j].jumbo_lot_id === targetRun.jumbo_lot_id && jumboRolls[j].formula_type === targetRun.formula_type) {
            if (toSafeNumber(jumboRolls[j].remaining_weight_kg, 4) < weightToReverse) {
              throw new Error('ไม่สามารถยกเลิกรอบการผลิตนี้ได้ เนื่องจากม้วนจัมโบ้ Lot ' + targetRun.jumbo_lot_id + ' ถูกนำไปกรอแบ่งม้วนเข้า JOB แล้ว กรุณายกเลิกรอบการกรอม้วนก่อน');
            }
            jumboRolls[j].original_weight_kg = Math.max(0, toSafeNumber(jumboRolls[j].original_weight_kg - weightToReverse, 4));
            jumboRolls[j].remaining_weight_kg = Math.max(0, toSafeNumber(jumboRolls[j].remaining_weight_kg - weightToReverse, 4));
            jumboRolls[j].total_remaining_cost_thb = Math.max(0, toSafeNumber(jumboRolls[j].total_remaining_cost_thb - costToReverse, 2));
            if (jumboRolls[j].remaining_weight_kg <= 0 && jumboRolls[j].original_weight_kg <= 0) {
              jumboRolls[j].status = 'Cancelled';
            }
            break;
          }
        }
        writeSheetRecords('jumbo_rolls', jumboRolls);
      }

      // 2. คืนน้ำหนักเม็ดพลาสติกกลับเข้าถังผสม mixing_runs
      let restoreMixKg = weightToReverse;
      const refIds = String(targetRun.mixing_run_ref || '').split(',').map(function(x) { return x.trim(); });
      for (let m = mixingRuns.length - 1; m >= 0 && restoreMixKg > 0; m--) {
        if (refIds.indexOf(mixingRuns[m].mixing_run_id) !== -1 || getWipTankGroup_(mixingRuns[m].formula_type) === getWipTankGroup_(targetRun.formula_type)) {
          const usedVal = toSafeNumber(mixingRuns[m].used_in_production_kg, 4);
          if (usedVal > 0) {
            const giveBack = Math.min(usedVal, restoreMixKg);
            mixingRuns[m].used_in_production_kg = toSafeNumber(usedVal - giveBack, 4);
            mixingRuns[m].remaining_wip_carry_out_kg = toSafeNumber(toSafeNumber(mixingRuns[m].remaining_wip_carry_out_kg, 4) + giveBack, 4);
            if (mixingRuns[m].status === 'Depleted') mixingRuns[m].status = 'Active';
            restoreMixKg = toSafeNumber(restoreMixKg - giveBack, 4);
          }
        }
      }
      writeSheetRecords('mixing_runs', mixingRuns);
    }

    const updatedProd = [];
    for (let i = 0; i < prodRuns.length; i++) {
      if (prodRuns[i].prod_run_id === targetId) {
        if (action === 'CANCEL_PRODUCTION_RUN') {
          prodRuns[i].status = 'Cancelled';
          updatedProd.push(prodRuns[i]);
        }
      } else {
        updatedProd.push(prodRuns[i]);
      }
    }
    writeSheetRecords('production_runs', updatedProd);
    appendAuditLog('PRODUCTION_RUNS', targetId, action, 'Active', 'Cancelled/Deleted', actorName, actorRole, 'ยกเลิก/ลบรอบเดินเครื่องผลิตและคืนยอดเข้าถังผสม WIP', targetRun);

    return {
      status: 'success',
      success: true,
      message: 'ยกเลิก/ลบรอบการเดินเครื่องผลิต คืนยอดเม็ดพลาสติกเข้าถังพัก WIP และปรับปรุงยอด Lot ม้วนจัมโบ้สำเร็จ',
      data: getAllDatabaseTables()
    };
  }

  if (action === 'DISPOSE_JUMBO_OFFSPEC') {
    ensurePeriodOpen();
    const opDate = formatDateToThaiBE(payload.operational_date || getThaiTodayDateString());
    const shiftCode = String(payload.shift_code || 'MORNING').trim();
    const destType = String(payload.dest_type || 'OFFSPEC_REGRIND').trim(); // OFFSPEC_REGRIND | OFFSPEC_BGRADE
    const offspecKg = toSafeNumber(payload.offspec_kg, 4);
    if (offspecKg <= 0) throw new Error('กรุณาระบุน้ำหนักฟิล์มตกสเปก (กก.) มากกว่า 0');

    const rawLotKey = String(payload.jumbo_lot_key || '').trim();
    const parts = rawLotKey.split('|');
    const targetLotId = parts[0] || '';
    const targetFormula = parts[1] || '';
    const targetWidth = parts[2] || '';
    const targetMic = parts[3] || '';
    if (!targetLotId) throw new Error('กรุณาเลือก Lot ม้วนจัมโบ้ที่ต้องการตัดยอดตกสเปก');

    const jumboRolls = readSheetRecords('jumbo_rolls');
    let targetIdx = -1;
    for (let i = 0; i < jumboRolls.length; i++) {
      const jr = jumboRolls[i];
      if (jr.status === 'Cancelled' || toSafeNumber(jr.remaining_weight_kg, 4) <= 0.0001) continue;
      const jrW = String(jr.width_spec || '50CM').replace(/\s+/g, '').toUpperCase();
      if (jr.jumbo_lot_id === targetLotId
          && (!targetFormula || jr.formula_type === targetFormula)
          && (!targetWidth || jrW === targetWidth)
          && (!targetMic || String(jr.mic || '').trim() === String(targetMic).trim())) {
        targetIdx = i;
        break;
      }
    }
    if (targetIdx === -1) throw new Error('ไม่พบ Lot ม้วนจัมโบ้ที่มีน้ำหนักคงเหลือตามที่เลือก');

    const lot = jumboRolls[targetIdx];
    const availKg = toSafeNumber(lot.remaining_weight_kg, 4);
    if (offspecKg > availKg + 0.0001) {
      throw new Error('น้ำหนักตกสเปก (' + offspecKg.toFixed(2) + ' กก.) มากกว่าน้ำหนักคงเหลือใน Lot (' + availKg.toFixed(2) + ' กก.)');
    }

    const uCost = toSafeNumber(lot.unit_cost_per_kg, 4);
    const costThb = toSafeNumber(offspecKg * uCost, 2);
    lot.rewound_weight_kg = toSafeNumber(toSafeNumber(lot.rewound_weight_kg, 4) + offspecKg, 4);
    lot.remaining_weight_kg = Math.max(0, toSafeNumber(availKg - offspecKg, 4));
    lot.total_remaining_cost_thb = toSafeNumber(lot.remaining_weight_kg * uCost, 2);
    lot.status = lot.remaining_weight_kg <= 0.0001 ? 'Depleted' : 'Partial';
    lot.mass_balance_status = 'Balanced';

    const rewindRuns = readSheetRecords('rewinding_runs');
    const rwId = (destType === 'OFFSPEC_BGRADE' ? 'BGR-' : 'RGR-') + new Date().getTime().toString().slice(-6);
    const noteStr = String(payload.note || '').trim();
    const specLabel = (destType === 'OFFSPEC_BGRADE' ? 'รอคัดเกรด B-Grade' : 'ส่งบดเศษ Regrind')
      + ' (' + lot.formula_type + ' ' + (lot.width_spec || '50CM') + ' ' + (lot.mic || '-') + 'MIC)'
      + (noteStr ? ' - ' + noteStr : '');

    const breakdown = [{
      jumbo_lot_id: lot.jumbo_lot_id,
      formula_type: lot.formula_type,
      width_spec: lot.width_spec || '',
      mic: lot.mic || '',
      process_mode: destType,
      used_kg: offspecKg,
      unit_cost_per_kg: uCost,
      cost_thb: costThb
    }];

    rewindRuns.push({
      rewind_run_id: rwId,
      rewind_date: opDate,
      shift_code: shiftCode,
      process_mode: destType,
      jumbo_lot_id: lot.jumbo_lot_id,
      lots_used_breakdown_json: JSON.stringify(breakdown),
      job_no: destType,
      product_spec: specLabel,
      rolls_produced_qty: 0,
      net_film_weight_per_roll_kg: 0,
      total_net_film_weight_kg: offspecKg,
      lot_unit_cost_per_kg: uCost,
      allocated_film_cost_thb: costThb,
      recorded_by: actorName,
      status: 'Active'
    });

    writeSheetRecords('jumbo_rolls', jumboRolls);
    writeSheetRecords('rewinding_runs', rewindRuns);
    appendAuditLog('REWINDING_RUNS', rwId, 'CREATE', '-', 'Active', actorName, actorRole, 'ตัดยอดจัมโบ้ตกสเปกท้ายกะ: ' + specLabel, breakdown[0]);

    return {
      status: 'success',
      success: true,
      message: 'บันทึกตัดยอดตกสเปก (' + rwId + ') จำนวน ' + offspecKg.toFixed(2) + ' กก. ออกจาก Lot ' + lot.jumbo_lot_id + ' สำเร็จ',
      data: getAllDatabaseTables()
    };
  }

  if (action === 'UPDATE_JUMBO_LOT' || action === 'CANCEL_JUMBO_LOT' || action === 'DELETE_JUMBO_LOT') {
    ensurePeriodOpen();
    const jumboRolls = readSheetRecords('jumbo_rolls');
    const targetLot = payload.jumbo_lot_id;
    const targetFormula = payload.formula_type;
    const updatedLots = [];

    const matchWidthFilter = payload.orig_width_spec !== undefined ? payload.orig_width_spec : (action === 'UPDATE_JUMBO_LOT' ? '' : payload.width_spec);
    const matchMicFilter = payload.orig_mic !== undefined ? payload.orig_mic : payload.mic_filter;
    for (let i = 0; i < jumboRolls.length; i++) {
      const isMatch = jumboRolls[i].jumbo_lot_id === targetLot
        && (!targetFormula || jumboRolls[i].formula_type === targetFormula)
        && (!matchWidthFilter || String(jumboRolls[i].width_spec || '').toUpperCase() === String(matchWidthFilter).toUpperCase())
        && (!matchMicFilter || String(jumboRolls[i].mic || '') === String(matchMicFilter));
      if (isMatch) {
        if (action === 'UPDATE_JUMBO_LOT') {
          jumboRolls[i].spec_desc = payload.spec_desc || jumboRolls[i].spec_desc;
          if (payload.width_spec !== undefined && String(payload.width_spec).trim()) {
            jumboRolls[i].width_spec = String(payload.width_spec).trim().toUpperCase();
          }
          jumboRolls[i].mic = String(payload.mic || jumboRolls[i].mic);
          updatedLots.push(jumboRolls[i]);
        } else if (action === 'CANCEL_JUMBO_LOT') {
          jumboRolls[i].status = 'Cancelled';
          updatedLots.push(jumboRolls[i]);
        }
      } else {
        updatedLots.push(jumboRolls[i]);
      }
    }
    writeSheetRecords('jumbo_rolls', updatedLots);
    return { status: 'success', success: true, message: 'อัปเดตข้อมูล Lot ม้วนจัมโบ้สำเร็จ', data: getAllDatabaseTables() };
  }

  // --------------------------------------------------------------------------
  // 7.5 MENU 5: REWINDING / SLITTING & AUTO-FIFO LOT SPILLOVER ENGINE
  // --------------------------------------------------------------------------
  if (action === 'CREATE_REWIND_RUN') {
    ensurePeriodOpen();
    const processMode = String(payload.process_mode || 'STANDARD_REWIND').trim();
    const primaryLotId = formatDateToThaiBE(payload.jumbo_lot_id || '');
    const jobNo = String(payload.job_no || '').trim();
    const rollsProduced = toSafeNumber(payload.rolls_produced_qty, 2);
    const netWeightPerRoll = toSafeNumber(payload.net_film_weight_per_roll_kg, 4);
    const totalNetFilmKg = toSafeNumber(payload.total_net_film_weight_kg || (rollsProduced * netWeightPerRoll), 4);

    if (rollsProduced <= 0 || totalNetFilmKg <= 0) {
      throw new Error('จำนวนม้วนที่กรอได้และน้ำหนักเนื้อฟิล์มสุทธิรวมต้องมากกว่า 0');
    }

    const jumboRolls = readSheetRecords('jumbo_rolls');
    const jobs = readSheetRecords('jobs');
    const settings = readSheetRecords('system_settings');

    // ค้นหาสูตรที่ต้องการจาก Lot หลัก หรือจาก JOB
    let targetFormula = String(payload.formula_type || '').trim();
    for (let i = 0; i < jumboRolls.length; i++) {
      if (jumboRolls[i].jumbo_lot_id === primaryLotId && jumboRolls[i].status !== 'Cancelled') {
        if (!targetFormula) targetFormula = jumboRolls[i].formula_type;
        break;
      }
    }
    if (!targetFormula && jobNo) {
      for (let j = 0; j < jobs.length; j++) {
        if (jobs[j].job_no === jobNo) {
          targetFormula = jobs[j].formula_type;
          break;
        }
      }
    }
    if (!targetFormula) targetFormula = 'HAND';

    // จัดลำดับคิว Lot ม้วนจัมโบ้: ให้ Lot ที่ผู้ใช้เลือกเป็นอันดับ 1 ตามด้วย Lot สูตรเดียวกันเรียงจากเก่าไปใหม่ (Auto-FIFO Spillover)
    const candidateIndices = [];
    let totalAvailKg = 0;
    for (let i = 0; i < jumboRolls.length; i++) {
      const lot = jumboRolls[i];
      if (lot.status !== 'Cancelled' && toSafeNumber(lot.remaining_weight_kg, 4) > 0) {
        if (lot.jumbo_lot_id === primaryLotId || lot.formula_type === targetFormula) {
          candidateIndices.push(i);
          totalAvailKg += toSafeNumber(lot.remaining_weight_kg, 4);
        }
      }
    }

    if (totalAvailKg < totalNetFilmKg) {
      throw new Error('น้ำหนักม้วนจัมโบ้คงเหลือรวมทุก Lot ในสูตร ' + targetFormula + ' มีไม่พอสำหรับกรอ! (ต้องการใช้ฟิล์มสุทธิ ' + totalNetFilmKg.toFixed(2) + ' กก. แต่มีจัมโบ้คงเหลือรวม ' + totalAvailKg.toFixed(2) + ' กก.)');
    }

    candidateIndices.sort(function(a, b) {
      if (jumboRolls[a].jumbo_lot_id === primaryLotId) return -1;
      if (jumboRolls[b].jumbo_lot_id === primaryLotId) return 1;
      return parseThaiDateToComparableNumber(jumboRolls[a].operational_date) - parseThaiDateToComparableNumber(jumboRolls[b].operational_date);
    });

    let neededKg = totalNetFilmKg;
    let allocatedFilmCostThb = 0;
    const breakdownList = [];
    const lotIdsUsed = [];

    for (let k = 0; k < candidateIndices.length && neededKg > 0; k++) {
      const idx = candidateIndices[k];
      const lot = jumboRolls[idx];
      const availKg = toSafeNumber(lot.remaining_weight_kg, 4);
      const takeKg = Math.min(availKg, neededKg);
      const lotUnitCost = toSafeNumber(lot.unit_cost_per_kg, 4);
      const lotCostThb = toSafeNumber(takeKg * lotUnitCost, 2);

      if (processMode === 'SLITTING_MINI') {
        lot.slit_weight_kg = toSafeNumber(toSafeNumber(lot.slit_weight_kg, 4) + takeKg, 4);
      } else {
        lot.rewound_weight_kg = toSafeNumber(toSafeNumber(lot.rewound_weight_kg, 4) + takeKg, 4);
      }
      lot.remaining_weight_kg = toSafeNumber(availKg - takeKg, 4);
      lot.total_remaining_cost_thb = toSafeNumber(lot.remaining_weight_kg * lotUnitCost, 2);
      lot.status = lot.remaining_weight_kg <= 0.0001 ? 'Depleted' : 'Partial';
      lot.mass_balance_status = 'Balanced';

      allocatedFilmCostThb = toSafeNumber(allocatedFilmCostThb + lotCostThb, 2);
      neededKg = toSafeNumber(neededKg - takeKg, 4);

      breakdownList.push({
        jumbo_lot_id: lot.jumbo_lot_id,
        formula_type: lot.formula_type,
        process_mode: processMode,
        used_kg: takeKg,
        unit_cost_per_kg: lotUnitCost,
        cost_thb: lotCostThb
      });
      if (lotIdsUsed.indexOf(lot.jumbo_lot_id) === -1) {
        lotIdsUsed.push(lot.jumbo_lot_id);
      }
    }

    const weightedLotUnitCost = totalNetFilmKg > 0 ? toSafeNumber(allocatedFilmCostThb / totalNetFilmKg, 4) : 0;
    const rewindRunId = payload.rewind_run_id || ('RWD-' + new Date().getTime().toString().slice(-6));
    const combinedLotLabel = lotIdsUsed.join(' + ');

    const newRewindRun = {
      rewind_run_id: rewindRunId,
      rewind_date: formatDateToThaiBE(payload.rewind_date || getThaiTodayDateString()),
      shift_code: payload.shift_code || 'MORNING',
      process_mode: processMode,
      jumbo_lot_id: combinedLotLabel || primaryLotId,
      lots_used_breakdown_json: JSON.stringify(breakdownList),
      job_no: jobNo || '-',
      product_spec: payload.product_spec || (processMode === 'SLITTING_MINI' ? 'SLIT MINI ROLL' : 'STANDARD ROLL'),
      rolls_produced_qty: rollsProduced,
      net_film_weight_per_roll_kg: netWeightPerRoll,
      total_net_film_weight_kg: totalNetFilmKg,
      lot_unit_cost_per_kg: weightedLotUnitCost,
      allocated_film_cost_thb: allocatedFilmCostThb,
      recorded_by: actorName,
      status: 'Active'
    };

    const rewindRuns = readSheetRecords('rewinding_runs');
    rewindRuns.push(newRewindRun);

    // อัปเดตต้นทุนและสถานะของ JOB ที่ผูกไว้ทันที
    if (jobNo && jobNo !== '-') {
      const isSlit = processMode === 'SLITTING_MINI';
      for (let j = 0; j < jobs.length; j++) {
        if (jobs[j].job_no === jobNo) {
          const pathway = jobs[j].pathway_type || (targetFormula === 'MACHINE' ? 'MACHINE_JUMBO' : 'HAND_JUMBO');
          const convRate = getConversionRateFromSettings(pathway, isSlit, settings);
          const convCostThb = toSafeNumber(totalNetFilmKg * convRate, 2);
          const pkgCostThb = toSafeNumber(jobs[j].packaging_cost_thb, 2);
          const totalJobCost = toSafeNumber(allocatedFilmCostThb + pkgCostThb + convCostThb, 2);

          jobs[j].produced_rolls_qty = rollsProduced;
          jobs[j].net_film_weight_per_roll_kg = netWeightPerRoll;
          jobs[j].total_net_film_weight_kg = totalNetFilmKg;
          jobs[j].jumbo_lot_ref = combinedLotLabel;
          jobs[j].film_cost_thb = allocatedFilmCostThb;
          jobs[j].conversion_cost_thb = convCostThb;
          jobs[j].total_job_cost_thb = totalJobCost;
          jobs[j].cost_per_roll_thb = rollsProduced > 0 ? toSafeNumber(totalJobCost / rollsProduced, 4) : 0;
          jobs[j].cost_per_kg_thb = totalNetFilmKg > 0 ? toSafeNumber(totalJobCost / totalNetFilmKg, 4) : 0;
          jobs[j].prod_status = 'Completed';
          jobs[j].costing_status = 'Calculated';
          break;
        }
      }
      writeSheetRecords('jobs', jobs);
    }

    writeSheetRecords('jumbo_rolls', jumboRolls);
    writeSheetRecords('rewinding_runs', rewindRuns);
    recalculateInventoryValuation();
    appendAuditLog('REWINDING_RUNS', rewindRunId, 'CREATE', '-', 'Active', actorName, actorRole, 'บันทึกการกรอแบ่งม้วนเข้า JOB ' + jobNo + ' (Lots: ' + combinedLotLabel + ')', newRewindRun);

    return {
      status: 'success',
      success: true,
      message: 'บันทึกการกรอแบ่งม้วน (' + rewindRunId + ') สำเร็จ ตัดม้วนจัมโบ้ Lot: ' + combinedLotLabel + ' น้ำหนักสุทธิ ' + totalNetFilmKg.toFixed(2) + ' กก.',
      data: getAllDatabaseTables()
    };
  }

  if (action === 'UPDATE_REWIND_RUN') {
    ensurePeriodOpen();
    const rewindRuns = readSheetRecords('rewinding_runs');
    for (let i = 0; i < rewindRuns.length; i++) {
      if (rewindRuns[i].rewind_run_id === payload.rewind_run_id) {
        rewindRuns[i].rewind_date = formatDateToThaiBE(payload.rewind_date || rewindRuns[i].rewind_date);
        rewindRuns[i].shift_code = payload.shift_code || rewindRuns[i].shift_code;
        rewindRuns[i].product_spec = payload.product_spec || rewindRuns[i].product_spec;
        break;
      }
    }
    writeSheetRecords('rewinding_runs', rewindRuns);
    return { status: 'success', success: true, message: 'อัปเดตข้อมูลรอบการกรอม้วนสำเร็จ', data: getAllDatabaseTables() };
  }

  if (action === 'CANCEL_REWIND_RUN' || action === 'DELETE_REWIND_RUN') {
    ensurePeriodOpen();
    const rewindRuns = readSheetRecords('rewinding_runs');
    const jumboRolls = readSheetRecords('jumbo_rolls');
    const jobs = readSheetRecords('jobs');
    const targetId = payload.rewind_run_id;
    let targetRewind = null;

    for (let i = 0; i < rewindRuns.length; i++) {
      if (rewindRuns[i].rewind_run_id === targetId) {
        targetRewind = rewindRuns[i];
        break;
      }
    }
    if (!targetRewind) throw new Error('ไม่พบรอบการกรอม้วนที่ต้องการยกเลิก/ลบ');

    if (targetRewind.status !== 'Cancelled') {
      // อ่าน lots_used_breakdown_json เพื่อคืนน้ำหนักฟิล์มกลับเข้า jumbo_rolls ทุก Lot ที่เคยถูกตัดไป
      let breakdown = [];
      try {
        breakdown = JSON.parse(targetRewind.lots_used_breakdown_json || '[]');
      } catch (e) {
        breakdown = [];
      }
      if (!Array.isArray(breakdown) || breakdown.length === 0) {
        breakdown = [{
          jumbo_lot_id: targetRewind.jumbo_lot_id,
          used_kg: toSafeNumber(targetRewind.total_net_film_weight_kg, 4),
          process_mode: targetRewind.process_mode
        }];
      }

      for (let b = 0; b < breakdown.length; b++) {
        const item = breakdown[b];
        const restoreKg = toSafeNumber(item.used_kg, 4);
        for (let j = 0; j < jumboRolls.length; j++) {
          const matchLot = jumboRolls[j].jumbo_lot_id === item.jumbo_lot_id;
          const matchFormula = !item.formula_type || jumboRolls[j].formula_type === item.formula_type;
          const matchWidth = !item.width_spec || String(jumboRolls[j].width_spec || '').trim().toUpperCase() === String(item.width_spec).trim().toUpperCase();
          const matchMic = !item.mic || String(jumboRolls[j].mic || '').trim() === String(item.mic).trim();
          if (matchLot && matchFormula && matchWidth && matchMic) {
            if ((item.process_mode || targetRewind.process_mode) === 'SLITTING_MINI') {
              jumboRolls[j].slit_weight_kg = Math.max(0, toSafeNumber(toSafeNumber(jumboRolls[j].slit_weight_kg, 4) - restoreKg, 4));
            } else {
              jumboRolls[j].rewound_weight_kg = Math.max(0, toSafeNumber(toSafeNumber(jumboRolls[j].rewound_weight_kg, 4) - restoreKg, 4));
            }
            jumboRolls[j].remaining_weight_kg = toSafeNumber(toSafeNumber(jumboRolls[j].remaining_weight_kg, 4) + restoreKg, 4);
            jumboRolls[j].total_remaining_cost_thb = toSafeNumber(jumboRolls[j].remaining_weight_kg * toSafeNumber(jumboRolls[j].unit_cost_per_kg, 4), 2);
            jumboRolls[j].status = jumboRolls[j].remaining_weight_kg >= (toSafeNumber(jumboRolls[j].original_weight_kg, 4) - 0.0001) ? 'Available' : 'Partial';
            break;
          }
        }
      }
      writeSheetRecords('jumbo_rolls', jumboRolls);

      // รีเซ็ตสถานะของ JOB ที่ผูกไว้กลับเป็น Pending Formula Link
      if (targetRewind.job_no && targetRewind.job_no !== '-') {
        for (let j = 0; j < jobs.length; j++) {
          if (jobs[j].job_no === targetRewind.job_no) {
            const pkgCost = toSafeNumber(jobs[j].packaging_cost_thb, 2);
            jobs[j].film_cost_thb = 0;
            jobs[j].conversion_cost_thb = 0;
            jobs[j].total_job_cost_thb = pkgCost;
            jobs[j].cost_per_roll_thb = 0;
            jobs[j].cost_per_kg_thb = 0;
            jobs[j].prod_status = 'Pending Formula Link';
            jobs[j].costing_status = 'Pending Film Cost';
            break;
          }
        }
        writeSheetRecords('jobs', jobs);
      }
    }

    const updatedRewinds = [];
    for (let i = 0; i < rewindRuns.length; i++) {
      if (rewindRuns[i].rewind_run_id === targetId) {
        if (action === 'CANCEL_REWIND_RUN') {
          rewindRuns[i].status = 'Cancelled';
          updatedRewinds.push(rewindRuns[i]);
        }
      } else {
        updatedRewinds.push(rewindRuns[i]);
      }
    }
    writeSheetRecords('rewinding_runs', updatedRewinds);
    recalculateInventoryValuation();
    appendAuditLog('REWINDING_RUNS', targetId, action, 'Active', 'Cancelled/Deleted', actorName, actorRole, 'ยกเลิก/ลบรอบการกรอม้วนและคืนน้ำหนักฟิล์มกลับเข้า Lot ม้วนจัมโบ้', targetRewind);

    return {
      status: 'success',
      success: true,
      message: 'ยกเลิก/ลบรอบการกรอม้วน คืนน้ำหนักฟิล์มเข้า Lot ม้วนจัมโบ้ และรีเซ็ตสถานะ JOB สำเร็จ',
      data: getAllDatabaseTables()
    };
  }

  // --------------------------------------------------------------------------
  
  // --------------------------------------------------------------------------
  // 7.6.1 MENU 6 (NEW V3.4): SINGLE-SCREEN JOB COSTING & UNIFIED BINDING
  // รวมการสร้าง JOB, สเป็ก, ยอดผลิตจริง (คำนวณเนื้อฟิล์มจากน้ำหนักรวมแกน),
  // การตัด Lot จัมโบ้/เป่าตรงแบบ Auto-FIFO, การผูกใบเบิกบรรจุภัณฑ์,
  // และการผูกตัดยอดขาย/ใบกำกับภาษี (INV) ไว้ในขั้นตอนบันทึกเดียว (Single Transaction)
  // --------------------------------------------------------------------------
  if (action === 'SAVE_JOB_COSTING_SINGLE_SCREEN' || action === 'CREATE_JOB_COSTING_UNIFIED') {
    ensurePeriodOpen();
    // V3.5: Batch In-Memory Read - Read 8 sheets in a single coordinated memory cache
    const batchData = readSheetsBatch([
      'jobs', 'jumbo_rolls', 'rewinding_runs', 'job_material_issues',
      'sales_allocations', 'unmatched_sales_queue', 'master_items', 'system_settings'
    ]);
    const jobs = batchData.jobs;
    const jumboRolls = batchData.jumbo_rolls;
    const rewindRuns = batchData.rewinding_runs;
    const pkgIssues = batchData.job_material_issues;
    const salesRecords = batchData.sales_allocations;
    const queueRecords = batchData.unmatched_sales_queue;
    const masterItems = batchData.master_items;
    const settings = batchData.system_settings;

    const itemCostMap = {};
    for (let m = 0; m < masterItems.length; m++) {
      itemCostMap[masterItems[m].item_code] = toSafeNumber(masterItems[m].std_unit_cost, 4);
    }

    // 1. ตรวจสอบเลขที่ JOB และวันผลิต
    const jobNo = String(payload.job_no || ('JOB-' + new Date().getTime().toString().slice(-6))).trim();
    if (!jobNo) throw new Error('กรุณาระบุเลขที่ใบสั่งผลิต (JOB No.)');

    const isUpdate = Boolean(payload.is_update);
    let existingJobIdx = -1;
    for (let j = 0; j < jobs.length; j++) {
      if (jobs[j].job_no === jobNo) {
        if (!isUpdate && jobs[j].prod_status !== 'Cancelled') {
          throw new Error('เลขที่จ๊อบ ' + jobNo + ' มีอยู่ในระบบแล้ว กรุณาใช้เลขจ๊อบใหม่ หรือเลือกโหมดแก้ไขจ๊อบ');
        }
        existingJobIdx = j;
        break;
      }
    }

    // V3.5: ป้องกันการจับคู่ใบเบิกบรรจุภัณฑ์ซ้ำซ้อนในโหมดสร้างจ๊อบใหม่
    const candidatePkgRef = String(payload.packaging_ref_doc || payload.express_ref_docs || '').trim();
    if (!isUpdate && candidatePkgRef && candidatePkgRef !== 'STTRN5-AUTO') {
      for (let j = 0; j < jobs.length; j++) {
        if (jobs[j].prod_status !== 'Cancelled' && jobs[j].packaging_ref_doc === candidatePkgRef && jobs[j].job_no !== jobNo) {
          throw new Error('ใบเบิกบรรจุภัณฑ์ ' + candidatePkgRef + ' ถูกผูกกับจ๊อบ ' + jobs[j].job_no + ' ไปแล้ว เพื่อป้องกันการจับคู่ซ้ำ กรุณาตรวจสอบหรือเปิดโหมดแก้ไขงานเดิม');
        }
      }
    }

    const jobDate = formatDateToThaiBE(payload.job_date || getThaiTodayDateString());
    const customerCode = String(payload.customer_code || 'CUST-001').trim();
    const customerName = String(payload.customer_name || 'ลูกค้าทั่วไป').trim();
    const productCode = String(payload.product_code || '00-0085-').trim();
    const productDesc = String(payload.product_desc || 'ฟิล์มยืดพันพาเลท').trim();
    const filmSpec = String(payload.film_spec || ('50CM x ' + (payload.mic || '15') + 'MIC')).trim();
    const mic = String(payload.mic || '15').trim();
    const formulaType = String(payload.formula_type || 'HAND').toUpperCase().trim();

    // 2. วิธีกระบวนการผลิต: กรอ (REWIND), สลิต (SLIT), หรือ เป่าตรงเข้า JOB (DIRECT_BLOW / DIRECT)
    const processMode = String(payload.process_mode || 'REWIND').toUpperCase().trim();
    const isBGrade = (processMode === 'BGRADE' || processMode === 'BGRADE_REWIND');
    const isDirect = (!isBGrade && (processMode === 'DIRECT' || processMode === 'DIRECT_BLOW' || processMode === 'DIRECT_INLINE' || String(payload.film_source_type || '').toUpperCase() === 'DIRECT'));
    const isSlit = (!isBGrade && (processMode === 'SLIT' || processMode === 'SLITTING_MINI' || filmSpec.indexOf('10CM') !== -1 || filmSpec.indexOf('15CM') !== -1));
    const pathwayType = isBGrade ? 'BGRADE_REWIND' : (isDirect ? 'DIRECT_INLINE' : (formulaType === 'MACHINE' ? 'MACHINE_JUMBO' : 'HAND_JUMBO'));

    // 3. ยอดผลิตจริง & คำนวณเนื้อฟิล์มสุทธิจากน้ำหนักรวมแกน (Gross Weight - Core Weight)
    const orderRolls = toSafeNumber(payload.order_rolls_qty || payload.produced_rolls_qty, 2);
    const producedRolls = toSafeNumber(payload.produced_rolls_qty || orderRolls, 2);
    if (producedRolls <= 0) throw new Error('จำนวนม้วนที่ผลิตได้จริงต้องมากกว่า 0');

    let grossWeightPerRoll = toSafeNumber(payload.gross_weight_per_roll_kg, 4);
    let coreWeightPerRoll = toSafeNumber(payload.core_weight_kg, 4);
    let netFilmWeightPerRoll = toSafeNumber(payload.net_film_weight_per_roll_kg, 4);

    // สูตรบังคับ: เนื้อฟิล์ม = ม้วน x (น้ำหนักรวมแกน - น้ำหนักแกน)
    if (grossWeightPerRoll > 0 && coreWeightPerRoll > 0 && netFilmWeightPerRoll <= 0) {
      netFilmWeightPerRoll = toSafeNumber(grossWeightPerRoll - coreWeightPerRoll, 4);
    } else if (netFilmWeightPerRoll > 0 && coreWeightPerRoll > 0 && grossWeightPerRoll <= 0) {
      grossWeightPerRoll = toSafeNumber(netFilmWeightPerRoll + coreWeightPerRoll, 4);
    } else if (grossWeightPerRoll > 0 && netFilmWeightPerRoll <= 0) {
      netFilmWeightPerRoll = grossWeightPerRoll;
    }

    if (netFilmWeightPerRoll <= 0) {
      throw new Error('กรุณาระบุน้ำหนักเนื้อฟิล์มต่อม้วน หรือน้ำหนักรวมแกนต่อม้วนให้ถูกต้อง (> 0)');
    }

    const totalNetFilmKg = toSafeNumber(payload.total_net_film_weight_kg || (producedRolls * netFilmWeightPerRoll), 4);
    if (totalNetFilmKg <= 0) throw new Error('น้ำหนักเนื้อฟิล์มรวมต้องมากกว่า 0');

    // 4. แหล่งฟิล์ม: ตัด Lot จัมโบ้ หรือ ยอดเป่าตรง (Auto-FIFO Cascade / Spillover)
    const rawLotKey = String(payload.jumbo_lot_id || payload.jumbo_lot_ref || '').trim();
    const lotKeyParts = rawLotKey.split('|');
    const primaryLotId = formatDateToThaiBE(lotKeyParts[0] || '');
    const primaryWidthSpec = lotKeyParts[2] ? String(lotKeyParts[2]).trim().toUpperCase() : '';
    const primaryMic = lotKeyParts[3] ? String(lotKeyParts[3]).trim() : '';

    // หากเป็นโหมดแก้ไขจ๊อบเดิม ให้คืนยอดม้วนจัมโบ้และยกเลิก rewinding_runs เดิมก่อนตัดใหม่
    if (isUpdate && existingJobIdx >= 0) {
      for (let rwIdx = 0; rwIdx < rewindRuns.length; rwIdx++) {
        if (rewindRuns[rwIdx].job_no === jobNo && rewindRuns[rwIdx].status !== 'Cancelled') {
          let prevBreakdown = [];
          try { prevBreakdown = JSON.parse(rewindRuns[rwIdx].lots_used_breakdown_json || '[]'); } catch (e) { prevBreakdown = []; }
          for (let pb = 0; pb < prevBreakdown.length; pb++) {
            const bItem = prevBreakdown[pb];
            const rKg = toSafeNumber(bItem.used_kg, 4);
            for (let jr = 0; jr < jumboRolls.length; jr++) {
              const mLot = jumboRolls[jr].jumbo_lot_id === bItem.jumbo_lot_id;
              const mFormula = !bItem.formula_type || jumboRolls[jr].formula_type === bItem.formula_type;
              const mWidth = !bItem.width_spec || String(jumboRolls[jr].width_spec || '').trim().toUpperCase() === String(bItem.width_spec).trim().toUpperCase();
              const mMic = !bItem.mic || String(jumboRolls[jr].mic || '').trim() === String(bItem.mic).trim();
              if (mLot && mFormula && mWidth && mMic) {
                if ((bItem.process_mode || rewindRuns[rwIdx].process_mode) === 'SLITTING_MINI') {
                  jumboRolls[jr].slit_weight_kg = Math.max(0, toSafeNumber(toSafeNumber(jumboRolls[jr].slit_weight_kg, 4) - rKg, 4));
                } else {
                  jumboRolls[jr].rewound_weight_kg = Math.max(0, toSafeNumber(toSafeNumber(jumboRolls[jr].rewound_weight_kg, 4) - rKg, 4));
                }
                jumboRolls[jr].remaining_weight_kg = toSafeNumber(toSafeNumber(jumboRolls[jr].remaining_weight_kg, 4) + rKg, 4);
                jumboRolls[jr].total_remaining_cost_thb = toSafeNumber(jumboRolls[jr].remaining_weight_kg * toSafeNumber(jumboRolls[jr].unit_cost_per_kg, 4), 2);
                jumboRolls[jr].status = jumboRolls[jr].remaining_weight_kg >= (toSafeNumber(jumboRolls[jr].original_weight_kg, 4) - 0.0001) ? 'Available' : 'Partial';
                break;
              }
            }
          }
          rewindRuns[rwIdx].status = 'Cancelled';
        }
      }
    }

    let allocatedFilmCostThb = 0;
    let weightedLotUnitCost = 0;
    let combinedLotLabel = primaryLotId || '-';
    const lotsUsedBreakdown = [];

    if (isBGrade) {
      let bGradeInKg = 0;
      let bGradeInCostThb = 0;
      for (let r = 0; r < rewindRuns.length; r++) {
        const rw = rewindRuns[r];
        if (rw.status !== 'Cancelled' && rw.process_mode === 'OFFSPEC_BGRADE') {
          bGradeInKg += toSafeNumber(rw.total_net_film_weight_kg, 4);
          bGradeInCostThb += toSafeNumber(rw.allocated_film_cost_thb, 2);
        }
      }
      let bGradeUsedKg = 0;
      for (let r2 = 0; r2 < rewindRuns.length; r2++) {
        const rw2 = rewindRuns[r2];
        if (rw2.status !== 'Cancelled' && rw2.process_mode === 'BGRADE_REWIND') {
          bGradeUsedKg += toSafeNumber(rw2.total_net_film_weight_kg, 4);
        }
      }
      const bGradeAvailKg = Math.max(0, toSafeNumber(bGradeInKg - bGradeUsedKg, 4));
      if (bGradeAvailKg + 0.0001 < totalNetFilmKg) {
        throw new Error('ยอดรอคัดเกรด B-Grade คงเหลือไม่พอ! (ต้องการใช้ ' + totalNetFilmKg.toFixed(2) + ' กก. แต่มีรอคัดเกรด ' + bGradeAvailKg.toFixed(2) + ' กก. — กรุณาบันทึกยอดรอคัดเกรดในเมนู 4 ก่อน)');
      }
      weightedLotUnitCost = bGradeInKg > 0 ? toSafeNumber(bGradeInCostThb / bGradeInKg, 4) : 0;
      allocatedFilmCostThb = toSafeNumber(totalNetFilmKg * weightedLotUnitCost, 2);
      combinedLotLabel = 'BGRADE-POOL';

      const rewindRunId = 'RWD-' + new Date().getTime().toString().slice(-6);
      rewindRuns.push({
        rewind_run_id: rewindRunId,
        rewind_date: jobDate,
        shift_code: payload.shift_code || 'MORNING',
        process_mode: 'BGRADE_REWIND',
        jumbo_lot_id: combinedLotLabel,
        lots_used_breakdown_json: '[]',
        job_no: jobNo,
        product_spec: productDesc,
        rolls_produced_qty: producedRolls,
        net_film_weight_per_roll_kg: netFilmWeightPerRoll,
        total_net_film_weight_kg: totalNetFilmKg,
        lot_unit_cost_per_kg: weightedLotUnitCost,
        allocated_film_cost_thb: allocatedFilmCostThb,
        recorded_by: actorName,
        status: 'Active'
      });
    } else {
    const candidateIndices = [];
    let totalAvailKg = 0;

    for (let i = 0; i < jumboRolls.length; i++) {
      const lot = jumboRolls[i];
      if (lot.status !== 'Cancelled' && toSafeNumber(lot.remaining_weight_kg, 4) > 0.0001) {
        const isLotDirect = (lot.pool_type === 'DIRECT' || String(lot.spec_desc || '').toUpperCase().indexOf('DIRECT') !== -1);
        if (isDirect) {
          if (isLotDirect && (lot.formula_type === formulaType || lot.jumbo_lot_id === primaryLotId)) {
            candidateIndices.push(i);
            totalAvailKg += toSafeNumber(lot.remaining_weight_kg, 4);
          }
        } else {
          if (!isLotDirect && (lot.jumbo_lot_id === primaryLotId || lot.formula_type === formulaType)) {
            candidateIndices.push(i);
            totalAvailKg += toSafeNumber(lot.remaining_weight_kg, 4);
          }
        }
      }
    }

    if (totalAvailKg < totalNetFilmKg) {
      throw new Error('ยอดฟิล์มคงเหลือในสต็อก (สูตร ' + formulaType + (isDirect ? ' เป่าตรง' : ' จัมโบ้') + ') มีไม่พอสำหรับตัดต้นทุน JOB นี้! (ต้องการใช้ฟิล์มสุทธิ ' + totalNetFilmKg.toFixed(2) + ' กก. แต่มีคงเหลือรวม ' + totalAvailKg.toFixed(2) + ' กก.)');
    }

    // จัดลำดับ: Lot ที่ตรงทั้ง Lot + Width + MIC มาก่อน จากนั้นตามด้วยวันผลิตเก่าไปใหม่ (Auto-FIFO)
    function isExactLotMatch(lot) {
      if (lot.jumbo_lot_id !== primaryLotId) return false;
      if (primaryWidthSpec && String(lot.width_spec || '').toUpperCase() !== primaryWidthSpec) return false;
      if (primaryMic && String(lot.mic || '') !== primaryMic) return false;
      return true;
    }
    candidateIndices.sort(function(a, b) {
      const aExact = isExactLotMatch(jumboRolls[a]);
      const bExact = isExactLotMatch(jumboRolls[b]);
      if (aExact && !bExact) return -1;
      if (!aExact && bExact) return 1;
      if (jumboRolls[a].jumbo_lot_id === primaryLotId && jumboRolls[b].jumbo_lot_id !== primaryLotId) return -1;
      if (jumboRolls[b].jumbo_lot_id === primaryLotId && jumboRolls[a].jumbo_lot_id !== primaryLotId) return 1;
      return parseThaiDateToComparableNumber(jumboRolls[a].operational_date) - parseThaiDateToComparableNumber(jumboRolls[b].operational_date);
    });

    let neededKg = totalNetFilmKg;
    const lotIdsUsed = [];

    for (let k = 0; k < candidateIndices.length && neededKg > 0.0001; k++) {
      const idx = candidateIndices[k];
      const lot = jumboRolls[idx];
      const availKg = toSafeNumber(lot.remaining_weight_kg, 4);
      const takeKg = Math.min(availKg, neededKg);
      const lotUnitCost = toSafeNumber(lot.unit_cost_per_kg, 4);
      const lotCostThb = toSafeNumber(takeKg * lotUnitCost, 2);

      if (isSlit) {
        lot.slit_weight_kg = toSafeNumber(toSafeNumber(lot.slit_weight_kg, 4) + takeKg, 4);
      } else {
        lot.rewound_weight_kg = toSafeNumber(toSafeNumber(lot.rewound_weight_kg, 4) + takeKg, 4);
      }
      lot.remaining_weight_kg = toSafeNumber(availKg - takeKg, 4);
      lot.total_remaining_cost_thb = toSafeNumber(lot.remaining_weight_kg * lotUnitCost, 2);
      lot.status = lot.remaining_weight_kg <= 0.0001 ? 'Depleted' : 'Partial';
      lot.mass_balance_status = 'Balanced';

      allocatedFilmCostThb = toSafeNumber(allocatedFilmCostThb + lotCostThb, 2);
      neededKg = toSafeNumber(neededKg - takeKg, 4);

      lotsUsedBreakdown.push({
        jumbo_lot_id: lot.jumbo_lot_id,
        formula_type: lot.formula_type,
        width_spec: lot.width_spec || '',
        mic: lot.mic || '',
        process_mode: processMode,
        used_kg: takeKg,
        unit_cost_per_kg: lotUnitCost,
        cost_thb: lotCostThb
      });
      if (lotIdsUsed.indexOf(lot.jumbo_lot_id) === -1) {
        lotIdsUsed.push(lot.jumbo_lot_id);
      }
    }

    weightedLotUnitCost = totalNetFilmKg > 0 ? toSafeNumber(allocatedFilmCostThb / totalNetFilmKg, 4) : 0;
    combinedLotLabel = lotIdsUsed.join(' + ') || primaryLotId || '-';

    // บันทึก rewinding_runs เพื่อเป็นหลักฐาน Mass Balance
    const rewindRunId = 'RWD-' + new Date().getTime().toString().slice(-6);
    rewindRuns.push({
      rewind_run_id: rewindRunId,
      rewind_date: jobDate,
      shift_code: payload.shift_code || 'MORNING',
      process_mode: isSlit ? 'SLITTING_MINI' : (isDirect ? 'DIRECT_INLINE' : 'STANDARD_REWIND'),
      jumbo_lot_id: combinedLotLabel,
      lots_used_breakdown_json: JSON.stringify(lotsUsedBreakdown),
      job_no: jobNo,
      product_spec: productDesc,
      rolls_produced_qty: producedRolls,
      net_film_weight_per_roll_kg: netFilmWeightPerRoll,
      total_net_film_weight_kg: totalNetFilmKg,
      lot_unit_cost_per_kg: weightedLotUnitCost,
      allocated_film_cost_thb: allocatedFilmCostThb,
      recorded_by: actorName,
      status: 'Active'
    });
    }

    // 5. บรรจุภัณฑ์ (แกน, กล่อง, จุก)
    const coreCode = String(payload.core_code || '00-0167-').trim();
    const coreQty = toSafeNumber(payload.core_issued_qty !== undefined ? payload.core_issued_qty : (payload.core_qty_req || producedRolls), 2);
    const coreUnitCost = toSafeNumber(payload.core_unit_cost || itemCostMap[coreCode] || 7.15, 4);
    const coreTotalCost = toSafeNumber(coreQty * coreUnitCost, 2);

    const boxCode = String(payload.box_code || '00-0173-').trim();
    const boxQty = toSafeNumber(payload.box_issued_qty !== undefined ? payload.box_issued_qty : (payload.box_qty_req || Math.ceil(producedRolls / 6)), 2);
    const boxUnitCost = toSafeNumber(payload.box_unit_cost || itemCostMap[boxCode] || 11.34, 4);
    const boxTotalCost = toSafeNumber(boxQty * boxUnitCost, 2);

    const plugCode = String(payload.plug_code || '00-0172-').trim();
    const plugQty = toSafeNumber(payload.plug_issued_qty !== undefined ? payload.plug_issued_qty : (payload.plug_qty_req || 0), 2);
    const plugUnitCost = toSafeNumber(payload.plug_unit_cost || itemCostMap[plugCode] || 1.00, 4);
    const plugTotalCost = toSafeNumber(plugQty * plugUnitCost, 2);

    const packagingCostThb = toSafeNumber(coreTotalCost + boxTotalCost + plugTotalCost, 2);

    // บันทึก/อัปเดตใบเบิกวัสดุประกอบใน job_material_issues
    const pkgDoc = {
      job_issue_doc_id: 'JPK-' + jobNo,
      job_no: jobNo,
      issue_date: jobDate,
      customer_ref: customerName,
      core_code: coreCode,
      core_req_qty: coreQty,
      core_issued_qty: coreQty,
      core_unit_cost: coreUnitCost,
      core_total_cost: coreTotalCost,
      box_code: boxCode,
      box_req_qty: boxQty,
      box_issued_qty: boxQty,
      box_unit_cost: boxUnitCost,
      box_total_cost: boxTotalCost,
      plug_code: plugCode,
      plug_req_qty: plugQty,
      plug_issued_qty: plugQty,
      plug_unit_cost: plugUnitCost,
      plug_total_cost: plugTotalCost,
      total_allocated_pkg_cost: packagingCostThb,
      over_issue_variance_thb: 0,
      express_ref_docs: String(payload.packaging_ref_doc || payload.express_ref_docs || 'STTRN5-AUTO').trim(),
      version: '1',
      recorded_by: actorName,
      status: 'Approved'
    };

    let foundPkg = false;
    for (let p = 0; p < pkgIssues.length; p++) {
      if (pkgIssues[p].job_no === jobNo) {
        pkgIssues[p] = pkgDoc;
        foundPkg = true;
        break;
      }
    }
    if (!foundPkg) pkgIssues.push(pkgDoc);

    // Mark the selected imported packaging issue as used without deleting its history.
    const packagingRef = String(payload.packaging_ref_doc || payload.express_ref_docs || '').trim();
    if (packagingRef && packagingRef !== 'STTRN5-AUTO') {
      for (let pi = 0; pi < pkgIssues.length; pi++) {
        const issueRef = String(pkgIssues[pi].express_ref_docs || pkgIssues[pi].job_issue_doc_id || '').trim();
        if (issueRef === packagingRef) {
          pkgIssues[pi].status = 'Matched';
          pkgIssues[pi].matched_at = getThaiNowTimestamp();
          break;
        }
      }
    }

    // 6. ค่าแปรรูป (Conversion Cost) และสรุปต้นทุนรวม
    const convRate = payload.conversion_cost_rate !== undefined
      ? toSafeNumber(payload.conversion_cost_rate, 4)
      : getConversionRateFromSettings(pathwayType, isSlit, settings);
    const conversionCostThb = toSafeNumber(totalNetFilmKg * convRate, 2);
    const totalJobCostThb = toSafeNumber(allocatedFilmCostThb + packagingCostThb + conversionCostThb, 2);
    const costPerRollThb = producedRolls > 0 ? toSafeNumber(totalJobCostThb / producedRolls, 4) : 0;
    const costPerKgThb = totalNetFilmKg > 0 ? toSafeNumber(totalJobCostThb / totalNetFilmKg, 4) : 0;

    // 7. บันทึกจ๊อบลงตาราง jobs
    const jobRecord = {
      job_no: jobNo,
      job_date: jobDate,
      customer_code: customerCode,
      customer_name: customerName,
      product_code: productCode,
      product_desc: productDesc,
      pathway_type: pathwayType,
      formula_type: formulaType,
      mic: mic,
      film_spec: filmSpec,
      net_film_weight_per_roll_kg: netFilmWeightPerRoll,
      order_rolls_qty: orderRolls,
      produced_rolls_qty: producedRolls,
      total_net_film_weight_kg: totalNetFilmKg,
      core_code: coreCode,
      core_qty_req: coreQty,
      core_unit_cost: coreUnitCost,
      box_code: boxCode,
      box_qty_req: boxQty,
      box_unit_cost: boxUnitCost,
      plug_code: plugCode,
      plug_qty_req: plugQty,
      plug_unit_cost: plugUnitCost,
      jumbo_lot_ref: combinedLotLabel,
      film_cost_thb: allocatedFilmCostThb,
      packaging_cost_thb: packagingCostThb,
      conversion_cost_thb: conversionCostThb,
      total_job_cost_thb: totalJobCostThb,
      cost_per_roll_thb: costPerRollThb,
      cost_per_kg_thb: costPerKgThb,
      prod_status: 'Completed',
      costing_status: 'Calculated',
      version: String(payload.version || '1'),
      core_weight_kg: coreWeightPerRoll,
      packaging_ref_doc: String(payload.packaging_ref_doc || payload.express_ref_docs || 'STTRN5-AUTO').trim()
    };

    if (existingJobIdx >= 0) {
      jobs[existingJobIdx] = jobRecord;
    } else {
      jobs.push(jobRecord);
    }

    // 8. ผูกใบกำกับภาษี (INV) และตัดยอดขายในขั้นตอนบันทึกเดียวกัน (Single Transaction)
    const rawInvoices = Array.isArray(payload.sales_invoices) ? payload.sales_invoices : (
      (payload.invoice_no || payload.inv_no) ? [{
        invoice_no: payload.invoice_no || payload.inv_no,
        customer_code: payload.customer_code || customerCode,
        customer_name: payload.customer_name || customerName,
        sales_unit: payload.sales_unit || 'ROLLS',
        sold_qty: payload.sold_qty || payload.quantity || producedRolls,
        selling_price: payload.selling_price || payload.selling_price_per_roll || 0,
        discount_thb: payload.discount_thb || 0,
        queue_id: payload.queue_id || payload.unmatched_queue_id,
        doc_date: payload.invoice_date || jobDate
      }] : []
    );

    const seenInvoiceNos = {};
    for (let s = 0; s < rawInvoices.length; s++) {
      const candidateInvoiceNo = String(rawInvoices[s].invoice_no || rawInvoices[s].inv_no || '').trim();
      if (!candidateInvoiceNo) continue;
      const normalizedInvoiceNo = candidateInvoiceNo.toUpperCase();
      if (seenInvoiceNos[normalizedInvoiceNo]) throw new Error('พบเลข INV ซ้ำในรายการที่จะบันทึก: ' + candidateInvoiceNo);
      seenInvoiceNos[normalizedInvoiceNo] = true;
      let matchingPendingQueue = false;
      if (rawInvoices[s].queue_id) {
        for (let pendingIndex = 0; pendingIndex < queueRecords.length; pendingIndex++) {
          const pendingRow = queueRecords[pendingIndex];
          if (String(pendingRow.queue_id) === String(rawInvoices[s].queue_id)
              && String(pendingRow.invoice_no || '').trim().toUpperCase() === normalizedInvoiceNo
              && (pendingRow.status === 'Pending Match' || pendingRow.status === 'Partial Match' || pendingRow.status === 'Pending' || !pendingRow.status)) {
            matchingPendingQueue = true;
            break;
          }
        }
      }
      for (let existingSaleIndex = 0; existingSaleIndex < salesRecords.length; existingSaleIndex++) {
        const existingSale = salesRecords[existingSaleIndex];
        if (String(existingSale.invoice_no || '').trim().toUpperCase() === normalizedInvoiceNo && existingSale.status !== 'Cancelled' && !matchingPendingQueue) {
          throw new Error('เลข INV ' + candidateInvoiceNo + ' ถูกบันทึกจัดสรรแล้วใน JOB ' + (existingSale.job_no || '-') + ' กรุณาตรวจสอบประวัติก่อนส่งซ้ำ');
        }
      }
    }

    const createdAllocations = [];
    const queueAllocationSnapshots = [];
    let cumulativeJobSoldRolls = 0;
    salesRecords.forEach(function(existingSale) {
      if (existingSale.job_no !== jobNo || existingSale.status === 'Cancelled') return;
      if (existingSale.doc_sub_type === 'CREDIT_NOTE_GOOD') cumulativeJobSoldRolls -= toSafeNumber(existingSale.sold_rolls_qty, 4);
      else if (existingSale.doc_sub_type !== 'CREDIT_NOTE_PRICE') cumulativeJobSoldRolls += toSafeNumber(existingSale.sold_rolls_qty, 4);
    });
    for (let s = 0; s < rawInvoices.length; s++) {
      const inv = rawInvoices[s];
      const invNo = String(inv.invoice_no || inv.inv_no || '').trim();
      if (!invNo) continue;

      const saleUnit = String(inv.sales_unit || 'ROLLS').toUpperCase().trim();
      const inputQty = toSafeNumber(inv.sold_qty || inv.quantity, 4);
      if (inputQty <= 0) continue;

      const sellingPrice = toSafeNumber(inv.selling_price || inv.selling_price_per_roll || inv.unit_price, 4);
      const discountThb = toSafeNumber(inv.discount_thb || 0, 2);

      let soldRolls = inputQty;
      let netWeightSoldKg = 0;
      let grossWeightSoldKg = 0;

      // จัดการหน่วยขาย: ม้วน หรือ กก. (ชั่งรวมแกน)
      if (saleUnit === 'KG' || saleUnit === 'KG_GROSS') {
        grossWeightSoldKg = inputQty;
        soldRolls = grossWeightPerRoll > 0 ? toSafeNumber(grossWeightSoldKg / grossWeightPerRoll, 2) : inputQty;
        netWeightSoldKg = toSafeNumber(soldRolls * netFilmWeightPerRoll, 4);
      } else {
        soldRolls = inputQty;
        netWeightSoldKg = toSafeNumber(soldRolls * netFilmWeightPerRoll, 4);
        grossWeightSoldKg = toSafeNumber(soldRolls * grossWeightPerRoll, 4);
      }

      if (cumulativeJobSoldRolls + soldRolls > producedRolls + 0.0001) {
        const availableForThisInvoice = Math.max(0, producedRolls - cumulativeJobSoldRolls);
        throw new Error('ยอดขายสะสมของ JOB ' + jobNo + ' เกินยอดผลิตจริง: INV ' + invNo + ' ขอขาย ' + soldRolls.toFixed(2) + ' ม้วน แต่คงเหลือ ' + availableForThisInvoice.toFixed(2) + ' ม้วน จากยอดผลิต ' + producedRolls.toFixed(2) + ' ม้วน');
      }
      cumulativeJobSoldRolls = toSafeNumber(cumulativeJobSoldRolls + soldRolls, 4);
      if (inv.queue_id) {
        const selectedQueue = queueRecords.find(function(qr) { return String(qr.queue_id) === String(inv.queue_id); });
        if (!selectedQueue) throw new Error('ไม่พบรายการคิวขาย ' + inv.queue_id);
        const queueInvoice = String(selectedQueue.invoice_no || '').trim().toUpperCase();
        if (queueInvoice !== invNo.toUpperCase()) throw new Error('เลข INV ไม่ตรงกับรายการคิวที่เลือก');
        const queuedQty = toSafeNumber(selectedQueue.sold_rolls_qty, 4);
        if (soldRolls > queuedQty + 0.0001) throw new Error('จำนวนที่จับคู่ (' + soldRolls.toFixed(2) + ') มากกว่ายอดคงเหลือในคิว (' + queuedQty.toFixed(2) + ')');
        if (!(selectedQueue.status === 'Pending Match' || selectedQueue.status === 'Partial Match' || selectedQueue.status === 'Pending' || !selectedQueue.status)) throw new Error('รายการคิวนี้ไม่ได้อยู่ในสถานะรอจับคู่');
      }
      let totalRevenue = toSafeNumber((inputQty * sellingPrice) - discountThb, 2);
      if (inv.queue_id) {
        const selectedQueueForRevenue = queueRecords.find(function(qr) { return String(qr.queue_id) === String(inv.queue_id); });
        const queuedQtyForRevenue = selectedQueueForRevenue ? toSafeNumber(selectedQueueForRevenue.sold_rolls_qty, 4) : 0;
        const queuedSalesForRevenue = selectedQueueForRevenue ? toSafeNumber(selectedQueueForRevenue.net_sales_thb, 2) : 0;
        if (queuedQtyForRevenue > 0) totalRevenue = toSafeNumber(queuedSalesForRevenue * Math.min(1, soldRolls / queuedQtyForRevenue), 2);
      }
      const totalCogs = toSafeNumber(soldRolls * costPerRollThb, 2);
      const grossProfit = toSafeNumber(totalRevenue - totalCogs, 2);
      const grossMarginPct = totalRevenue > 0 ? toSafeNumber((grossProfit / totalRevenue) * 100, 2) : 0;

      const allocDoc = {
        alloc_id: 'SAL-' + jobNo + '-' + String(salesRecords.length + 1).padStart(3, '0'),
        invoice_no: invNo,
        invoice_date: formatDateToThaiBE(inv.doc_date || jobDate),
        doc_sub_type: 'INVOICE',
        customer_code: String(inv.customer_code || customerCode).trim(),
        customer_name: String(inv.customer_name || customerName).trim(),
        product_code: productCode,
        product_desc: productDesc,
        job_no: jobNo,
        jumbo_lot_id: combinedLotLabel || primaryLotId || '-',
        matching_method: inv.queue_id ? 'EXPRESS_QUEUE_MATCH' : 'SINGLE_SCREEN_JOB_CREATION',
        sold_rolls_qty: soldRolls,
        net_film_weight_sold_kg: netWeightSoldKg,
        selling_price_per_roll: sellingPrice,
        discount_thb: discountThb,
        net_sales_thb: totalRevenue,
        unit_cost_per_roll_thb: costPerRollThb,
        cogs_thb: totalCogs,
        gross_profit_thb: grossProfit,
        gross_margin_pct: grossMarginPct,
        verified_by: actorName,
        status: 'Allocated'
      };

      salesRecords.push(allocDoc);
      createdAllocations.push(allocDoc);

      // อัปเดตสถานะใน unmatched_sales_queue หากมีการเลือกจากคิว
      if (inv.queue_id) {
        for (let q = 0; q < queueRecords.length; q++) {
          if (String(queueRecords[q].queue_id) === String(inv.queue_id)) {
            const queueRow = queueRecords[q];
            const sourceQty = toSafeNumber(queueRow.sold_rolls_qty, 4);
            const sourceSales = toSafeNumber(queueRow.net_sales_thb, 2);
            const remainingQty = Math.max(0, toSafeNumber(sourceQty - soldRolls, 4));
            const remainingSales = Math.max(0, toSafeNumber(sourceSales - totalRevenue, 2));
            if (remainingQty <= 0.0001) {
              queueRow.status = 'Matched';
              queueRow.reason = 'จับคู่ครบกับ JOB ' + jobNo;
            } else {
              // Keep only DB_SCHEMA fields; record the source and allocation in the audit log below.
              queueRow.status = 'Partial Match';
              queueRow.sold_rolls_qty = remainingQty;
              queueRow.net_sales_thb = remainingSales;
              queueRow.reason = 'จับคู่บางส่วนกับ JOB ' + jobNo + ' (ตัด ' + soldRolls.toFixed(2) + ' ม้วน) คงเหลือ ' + remainingQty.toFixed(2) + ' ม้วน';
            }
            queueAllocationSnapshots.push({ queue_id: queueRow.queue_id, invoice_no: queueRow.invoice_no, original_rolls: sourceQty, original_sales_thb: sourceSales, allocated_rolls: soldRolls, allocated_sales_thb: totalRevenue, remaining_rolls: remainingQty, remaining_sales_thb: remainingSales, job_no: jobNo });
            break;
          }
        }
      }
    }

    // 9. TRANSACTION ROLLBACK JOURNAL STRATEGY FOR GOOGLE SHEETS (V3.5)
    // Google Sheets does not provide native multi-sheet ACID transactions.
    // We maintain in-memory snapshots of all affected sheets prior to writing.
    // If any write operation fails, the journal automatically reverts previous writes in reverse order.
    const snapshotJobs = JSON.parse(JSON.stringify(jobs));
    const snapshotJumbo = JSON.parse(JSON.stringify(jumboRolls));
    const snapshotRewind = JSON.parse(JSON.stringify(rewindRuns));
    const snapshotPkg = JSON.parse(JSON.stringify(pkgIssues));
    const snapshotSales = JSON.parse(JSON.stringify(salesRecords));
    const snapshotQueue = JSON.parse(JSON.stringify(queueRecords));

    const writtenSheetsJournal = [];
    let valuationList = [];
    try {
      writeSheetRecords('jobs', jobs);
      writtenSheetsJournal.push({ sheet: 'jobs', data: snapshotJobs });

      writeSheetRecords('jumbo_rolls', jumboRolls);
      writtenSheetsJournal.push({ sheet: 'jumbo_rolls', data: snapshotJumbo });

      writeSheetRecords('rewinding_runs', rewindRuns);
      writtenSheetsJournal.push({ sheet: 'rewinding_runs', data: snapshotRewind });

      // ปิดสถานะใบเบิกบรรจุภัณฑ์ (แกน/กล่อง/จุก) ต้นทางที่ถูกจับคู่ทำต้นทุนครบแล้วให้หายจากคิวรอจับคู่
      const matchedRefDoc = String(payload.express_ref_docs || '').trim();
      for (let pi = 0; pi < pkgIssues.length; pi++) {
        const pr = pkgIssues[pi];
        const sameRef = matchedRefDoc && matchedRefDoc !== 'STD-1SHEET' &&
          (String(pr.express_ref_docs || '').trim() === matchedRefDoc || String(pr.job_issue_doc_id || '').trim() === matchedRefDoc);
        const sameJob = String(pr.job_no || '').trim() === String(jobNo).trim();
        if ((sameRef || sameJob) && (pr.status === 'Available' || pr.status === 'Active' || !pr.status)) {
          pr.status = 'Matched';
          if (!pr.job_no || pr.job_no === '-') pr.job_no = jobNo;
        }
      }
      writeSheetRecords('job_material_issues', pkgIssues);
      writtenSheetsJournal.push({ sheet: 'job_material_issues', data: snapshotPkg });

      if (createdAllocations.length > 0) {
        writeSheetRecords('sales_allocations', salesRecords);
        writtenSheetsJournal.push({ sheet: 'sales_allocations', data: snapshotSales });

        writeSheetRecords('unmatched_sales_queue', queueRecords);
        writtenSheetsJournal.push({ sheet: 'unmatched_sales_queue', data: snapshotQueue });
      }

      // 10. คำนวณมูลค่าสินค้าคงเหลือใหม่โดยใช้อาร์เรย์ในหน่วยความจำ (Zero redundant sheet reads)
      valuationList = recalculateInventoryValuation(jobs, salesRecords);
    } catch (writeErr) {
      // Execute Rollback across all modified sheets
      for (let w = writtenSheetsJournal.length - 1; w >= 0; w--) {
        try {
          writeSheetRecords(writtenSheetsJournal[w].sheet, writtenSheetsJournal[w].data);
        } catch (revertErr) {
          console.error('Critical Rollback Failure on ' + writtenSheetsJournal[w].sheet, revertErr);
        }
      }
      appendAuditLog('JOBS', jobNo, 'ROLLBACK', 'FAILURE', 'ROLLED_BACK', actorName, actorRole, 'Rollback จากข้อผิดพลาดการเขียนข้อมูล: ' + (writeErr.message || String(writeErr)));
      throw new Error('การบันทึกทรานแซกชันล้มเหลว ระบบได้ทำการ Rollback คืนสถานะข้อมูลทุกชีตแล้ว: ' + (writeErr.message || String(writeErr)));
    }
    appendAuditLog('JOBS', jobNo, action, existingJobIdx >= 0 ? 'Updated' : 'New', 'Completed', actorName, actorRole, 'บันทึกทำต้นทุน JOB แบบหน้าเดียว (Single Screen) สำเร็จ รวมตัดจัมโบ้, บรรจุภัณฑ์ และผูก INV', {
      job_no: jobNo,
      produced_rolls: producedRolls,
      total_net_film_kg: totalNetFilmKg,
      total_cost_thb: totalJobCostThb,
      cost_per_roll_thb: costPerRollThb,
      cost_per_kg_thb: costPerKgThb,
      lots_used: lotsUsedBreakdown,
      allocations_count: createdAllocations.length,
      packaging_ref_doc: String(payload.packaging_ref_doc || payload.express_ref_docs || ''),
      queue_allocations: queueAllocationSnapshots
    });

        const expressFgReceipt = {
      job_no: jobNo,
      fg_item_code: productCode,
      fg_item_name: productDesc,
      produced_qty_rolls: producedRolls,
      unit_cost_thb: costPerRollThb,
      total_cost_thb: totalJobCostThb,
      film_weight_kg: totalNetFilmKg,
      reference_inv: (createdAllocations.length > 0 ? createdAllocations[0].invoice_no : '-'),
      so_no: String(payload.so_no || payload.remark_job_no || '-').trim(),
      customer_name: customerName,
      guide_entry: 'โปรแกรม Express -> เมนูสินค้า -> ข้อ 1 จ่าย/รับ -> ข้อ 3 รับสินค้าสำเร็จรูปจากการผลิต: รหัสสินค้า ' + productCode + ' จำนวน ' + producedRolls + ' ม้วน ทุน ' + costPerRollThb.toFixed(2) + ' บ./ม้วน รวม ' + totalJobCostThb.toFixed(2) + ' บาท'
    };

    return {
      status: 'success',
      success: true,
      message: 'บันทึกทำต้นทุน ' + jobNo + ' สำเร็จในขั้นตอนเดียว: ตัดฟิล์ม ' + totalNetFilmKg.toFixed(2) + ' กก., คิดต้นทุน ' + totalJobCostThb.toFixed(2) + ' บาท (' + costPerRollThb.toFixed(2) + ' บ./ม้วน)' + (createdAllocations.length > 0 ? ' และผูกตัดใบกำกับภาษี ' + createdAllocations.length + ' รายการ' : ''),
      job: jobRecord,
      lots_used: lotsUsedBreakdown,
      sales_allocations: createdAllocations,
      express_fg_receipt: expressFgReceipt,
      calculation: {
        job_no: jobNo,
        jumbo_lot_ref: combinedLotLabel,
        film_cost_thb: allocatedFilmCostThb,
        packaging_cost_thb: packagingCostThb,
        conversion_cost_thb: conversionCostThb,
        total_job_cost_thb: totalJobCostThb,
        cost_per_roll_thb: costPerRollThb,
        cost_per_kg_thb: costPerKgThb,
        invoice_no: createdAllocations.length ? createdAllocations[0].invoice_no : '',
        cogs_thb: createdAllocations.length ? createdAllocations[0].cogs_thb : 0,
        gross_profit_thb: createdAllocations.length ? createdAllocations[0].gross_profit_thb : 0,
        gross_margin_pct: createdAllocations.length ? createdAllocations[0].gross_margin_pct : 0
      },
      // V3.5 INCREMENTAL DELTA PAYLOAD (Drop from 302KB down to < 3KB)
      delta: {
        jobs: [jobRecord],
        jumbo_rolls: lotsUsedBreakdown.map(function(u) {
          for (let j = 0; j < jumboRolls.length; j++) {
            if (jumboRolls[j].jumbo_lot_id === u.jumbo_lot_id) return jumboRolls[j];
          }
          return null;
        }).filter(Boolean),
        rewinding_runs: [rewindRuns[rewindRuns.length - 1]],
        job_material_issues: [pkgDoc],
        sales_allocations: createdAllocations,
        unmatched_sales_queue: queueRecords.filter(function(q) {
          return rawInvoices.some(function(inv) { return String(inv.queue_id) === String(q.queue_id); });
        }),
        inventory_valuation: valuationList.filter(function(v) { return v.job_no === jobNo; })
      },
      // ส่งข้อมูลเฉพาะตารางที่ปรับปรุงจาก Memory โดยตรง ไม่ต้องอ่านกลับจากชีตซ้ำอีก 7 รอบ
      data: {
        jobs: jobs,
        jumbo_rolls: jumboRolls,
        rewinding_runs: rewindRuns,
        job_material_issues: pkgIssues,
        sales_allocations: salesRecords,
        unmatched_sales_queue: queueRecords,
        inventory_valuation: valuationList
      }
    };

  }

  // 7.6 MENU 6: JOB ORDER (1-SHEET PRODUCTION ORDER), MTO & PACKAGING ISSUES
  // --------------------------------------------------------------------------
  if (action === 'CREATE_JOB_ORDER' || action === 'UPDATE_JOB_ORDER') {
    ensurePeriodOpen();
    const jobs = readSheetRecords('jobs');
    const pkgIssues = readSheetRecords('job_material_issues');
    const masterItems = readSheetRecords('master_items');
    const settings = readSheetRecords('system_settings');

    const itemCostMap = {};
    for (let m = 0; m < masterItems.length; m++) {
      itemCostMap[masterItems[m].item_code] = toSafeNumber(masterItems[m].std_unit_cost, 4);
    }

    const jobNo = String(payload.job_no || ('JOB-' + new Date().getTime().toString().slice(-6))).trim();
    const jobDate = formatDateToThaiBE(payload.job_date || getThaiTodayDateString());
    const orderRolls = toSafeNumber(payload.order_rolls_qty || payload.produced_rolls_qty, 2);
    const producedRolls = toSafeNumber(payload.produced_rolls_qty || orderRolls, 2);
    const netFilmPerRoll = toSafeNumber(payload.net_film_weight_per_roll_kg, 4);
    const totalNetFilmKg = toSafeNumber(producedRolls * netFilmPerRoll, 4);

    const coreCode = String(payload.core_code || '00-0167-').trim();
    const coreQtyReq = toSafeNumber(payload.core_qty_req !== undefined ? payload.core_qty_req : producedRolls, 2);
    const coreUnitCost = toSafeNumber(payload.core_unit_cost || itemCostMap[coreCode] || 7.15, 4);

    const boxCode = String(payload.box_code || '00-0173-').trim();
    const boxQtyReq = toSafeNumber(payload.box_qty_req !== undefined ? payload.box_qty_req : Math.ceil(producedRolls / 6), 2);
    const boxUnitCost = toSafeNumber(payload.box_unit_cost || itemCostMap[boxCode] || 11.34, 4);

    const plugCode = String(payload.plug_code || '00-0172-').trim();
    const plugQtyReq = toSafeNumber(payload.plug_qty_req !== undefined ? payload.plug_qty_req : 0, 2);
    const plugUnitCost = toSafeNumber(payload.plug_unit_cost || itemCostMap[plugCode] || 1.00, 4);

    const coreIssuedQty = toSafeNumber(payload.core_issued_qty !== undefined ? payload.core_issued_qty : coreQtyReq, 2);
    const boxIssuedQty = toSafeNumber(payload.box_issued_qty !== undefined ? payload.box_issued_qty : boxQtyReq, 2);
    const plugIssuedQty = toSafeNumber(payload.plug_issued_qty !== undefined ? payload.plug_issued_qty : plugQtyReq, 2);

    const stdPkgCostThb = toSafeNumber((coreQtyReq * coreUnitCost) + (boxQtyReq * boxUnitCost) + (plugQtyReq * plugUnitCost), 2);
    const actualPkgCostThb = toSafeNumber((coreIssuedQty * coreUnitCost) + (boxIssuedQty * boxUnitCost) + (plugIssuedQty * plugUnitCost), 2);
    const overIssueVarianceThb = Math.max(0, toSafeNumber(actualPkgCostThb - stdPkgCostThb, 2));

    const pathwayType = String(payload.pathway_type || 'HAND_JUMBO').trim();
    const formulaType = String(payload.formula_type || (pathwayType === 'MACHINE_JUMBO' ? 'MACHINE' : 'HAND')).trim();
    const jumboLotRef = formatDateToThaiBE(payload.jumbo_lot_ref || '-');
    const linkImmediately = Boolean(payload.link_immediately);

    const jobRecord = {
      job_no: jobNo,
      job_date: jobDate,
      customer_code: String(payload.customer_code || 'CUST-001').trim(),
      customer_name: String(payload.customer_name || 'ลูกค้าทั่วไป').trim(),
      product_code: String(payload.product_code || '00-0085-').trim(),
      product_desc: String(payload.product_desc || 'ฟิล์มยืดพันพาเลท').trim(),
      pathway_type: pathwayType,
      formula_type: formulaType,
      mic: String(payload.mic || '15').trim(),
      film_spec: String(payload.film_spec || ('50CM x ' + (payload.mic || '15') + 'MIC')).trim(),
      net_film_weight_per_roll_kg: netFilmPerRoll,
      order_rolls_qty: orderRolls,
      produced_rolls_qty: producedRolls,
      total_net_film_weight_kg: totalNetFilmKg,
      core_code: coreCode,
      core_qty_req: coreQtyReq,
      core_unit_cost: coreUnitCost,
      box_code: boxCode,
      box_qty_req: boxQtyReq,
      box_unit_cost: boxUnitCost,
      plug_code: plugCode,
      plug_qty_req: plugQtyReq,
      plug_unit_cost: plugUnitCost,
      jumbo_lot_ref: jumboLotRef,
      film_cost_thb: toSafeNumber(payload.film_cost_thb || 0, 2),
      packaging_cost_thb: stdPkgCostThb,
      conversion_cost_thb: toSafeNumber(payload.conversion_cost_thb || 0, 2),
      total_job_cost_thb: stdPkgCostThb,
      cost_per_roll_thb: 0,
      cost_per_kg_thb: 0,
      prod_status: 'Pending Formula Link',
      costing_status: 'Pending Film Cost',
      version: String(payload.version || '1')
    };

    if (action === 'CREATE_JOB_ORDER') {
      for (let i = 0; i < jobs.length; i++) {
        if (jobs[i].job_no === jobNo && jobs[i].prod_status !== 'Cancelled') {
          throw new Error('เลขที่จ๊อบ ' + jobNo + ' มีอยู่ในระบบแล้ว กรุณาตรวจสอบหรือใช้การแก้ไขจ๊อบ');
        }
      }
      jobs.push(jobRecord);
    } else {
      let updatedJob = false;
      for (let i = 0; i < jobs.length; i++) {
        if (jobs[i].job_no === jobNo) {
          const prevFilmCost = toSafeNumber(jobs[i].film_cost_thb, 2);
          const prevConvCost = toSafeNumber(jobs[i].conversion_cost_thb, 2);
          jobRecord.film_cost_thb = prevFilmCost;
          jobRecord.conversion_cost_thb = prevConvCost;
          if (jobs[i].prod_status === 'Completed' && prevFilmCost > 0) {
            const newTotalCost = toSafeNumber(prevFilmCost + stdPkgCostThb + prevConvCost, 2);
            jobRecord.total_job_cost_thb = newTotalCost;
            jobRecord.cost_per_roll_thb = producedRolls > 0 ? toSafeNumber(newTotalCost / producedRolls, 4) : 0;
            jobRecord.cost_per_kg_thb = totalNetFilmKg > 0 ? toSafeNumber(newTotalCost / totalNetFilmKg, 4) : 0;
            jobRecord.prod_status = 'Completed';
            jobRecord.costing_status = 'Calculated';
          }
          jobRecord.version = String(parseInt(jobs[i].version || '1', 10) + 1);
          jobs[i] = jobRecord;
          updatedJob = true;
          break;
        }
      }
      if (!updatedJob) throw new Error('ไม่พบเลขที่จ๊อบ ' + jobNo + ' ที่ต้องการแก้ไข');
    }

    // บันทึกหรืออัปเดตใบเบิกวัสดุประกอบ (1 JOB = 1 เอกสาร)
    const pkgDoc = {
      job_issue_doc_id: 'JPK-' + jobNo,
      job_no: jobNo,
      issue_date: jobDate,
      customer_ref: jobRecord.customer_name,
      core_code: coreCode,
      core_req_qty: coreQtyReq,
      core_issued_qty: coreIssuedQty,
      core_unit_cost: coreUnitCost,
      core_total_cost: toSafeNumber(coreIssuedQty * coreUnitCost, 2),
      box_code: boxCode,
      box_req_qty: boxQtyReq,
      box_issued_qty: boxIssuedQty,
      box_unit_cost: boxUnitCost,
      box_total_cost: toSafeNumber(boxIssuedQty * boxUnitCost, 2),
      plug_code: plugCode,
      plug_req_qty: plugQtyReq,
      plug_issued_qty: plugIssuedQty,
      plug_unit_cost: plugUnitCost,
      plug_total_cost: toSafeNumber(plugIssuedQty * plugUnitCost, 2),
      total_allocated_pkg_cost: stdPkgCostThb,
      over_issue_variance_thb: overIssueVarianceThb,
      express_ref_docs: String(payload.express_ref_docs || 'STD-1SHEET').trim(),
      version: jobRecord.version,
      recorded_by: actorName,
      status: overIssueVarianceThb > 0 ? 'Pending Admin Approval' : 'Approved'
    };

    let foundPkg = false;
    for (let p = 0; p < pkgIssues.length; p++) {
      if (pkgIssues[p].job_no === jobNo) {
        pkgIssues[p] = pkgDoc;
        foundPkg = true;
        break;
      }
    }
    if (!foundPkg) pkgIssues.push(pkgDoc);
    const refDocKey = String(payload.express_ref_docs || '').trim();
    if (refDocKey && refDocKey !== 'STD-1SHEET') {
      for (let pi = 0; pi < pkgIssues.length; pi++) {
        const pr = pkgIssues[pi];
        if (pr !== pkgDoc && (String(pr.express_ref_docs || '').trim() === refDocKey || String(pr.job_issue_doc_id || '').trim() === refDocKey)) {
          pr.status = 'Matched';
          if (!pr.job_no || pr.job_no === '-') pr.job_no = jobNo;
        }
      }
    }

    writeSheetRecords('jobs', jobs);
    writeSheetRecords('job_material_issues', pkgIssues);

    // หากกดปุ่มที่ 2: "สร้างจ๊อบ + ผูกสูตรตัดจัมโบ้ทันที"
    if (linkImmediately) {
      return executeActionLogic('LINK_JOB_FORMULA_JUMBO', {
        job_no: jobNo,
        jumbo_lot_id: jumboLotRef,
        formula_type: formulaType,
        pathway_type: pathwayType,
        process_mode: String(payload.product_code || '').indexOf('SL') === 0 ? 'SLITTING_MINI' : 'STANDARD_REWIND',
        actor_name: actorName,
        actor_role: actorRole
      });
    }

    recalculateInventoryValuation();
    appendAuditLog('JOBS', jobNo, action, '-', jobRecord.prod_status, actorName, actorRole, 'บันทึกใบสั่งผลิต JOB (รอผูกสูตรตัดจัมโบ้)', jobRecord);
    return {
      status: 'success',
      success: true,
      message: 'บันทึกใบสั่งผลิต ' + jobNo + ' (สถานะ: รอผูกสูตรตัดจัมโบ้) และใบเบิกวัสดุประกอบสำเร็จ',
      data: getAllDatabaseTables()
    };
  }

  if (action === 'LINK_JOB_FORMULA_JUMBO') {
    ensurePeriodOpen();
    const jobNo = String(payload.job_no || '').trim();
    const jobs = readSheetRecords('jobs');
    let targetJob = null;
    for (let i = 0; i < jobs.length; i++) {
      if (jobs[i].job_no === jobNo) {
        targetJob = jobs[i];
        break;
      }
    }
    if (!targetJob) throw new Error('ไม่พบเลขที่จ๊อบ ' + jobNo);
    if (targetJob.prod_status === 'Completed' && toSafeNumber(targetJob.film_cost_thb, 2) > 0) {
      throw new Error('จ๊อบ ' + jobNo + ' ผูกสูตรและตัดสต็อกม้วนจัมโบ้เรียบร้อยแล้ว');
    }

    const chosenLot = formatDateToThaiBE(payload.jumbo_lot_id || targetJob.jumbo_lot_ref || '');
    const formulaType = String(payload.formula_type || targetJob.formula_type || 'HAND').trim();
    const processMode = String(payload.process_mode || (String(targetJob.film_spec).indexOf('10CM') !== -1 || String(targetJob.film_spec).indexOf('15CM') !== -1 ? 'SLITTING_MINI' : 'STANDARD_REWIND')).trim();

    // เรียกใช้ CREATE_REWIND_RUN เพื่อตัดม้วนจัมโบ้แบบ Auto-FIFO Spillover และคำนวณต้นทุน JOB ครบวงจร
    return executeActionLogic('CREATE_REWIND_RUN', {
      rewind_date: targetJob.job_date || getThaiTodayDateString(),
      shift_code: 'MORNING',
      process_mode: processMode,
      jumbo_lot_id: chosenLot,
      formula_type: formulaType,
      job_no: jobNo,
      product_spec: targetJob.product_desc,
      rolls_produced_qty: toSafeNumber(targetJob.produced_rolls_qty || targetJob.order_rolls_qty, 2),
      net_film_weight_per_roll_kg: toSafeNumber(targetJob.net_film_weight_per_roll_kg, 4),
      total_net_film_weight_kg: toSafeNumber(targetJob.total_net_film_weight_kg, 4),
      actor_name: actorName,
      actor_role: actorRole
    });
  }

  if (action === 'CANCEL_JOB_ORDER' || action === 'DELETE_JOB_ORDER') {
    ensurePeriodOpen();
    const jobNo = String(payload.job_no || '').trim();
    const rewindRuns = readSheetRecords('rewinding_runs');

    // หากจ๊อบนี้เคยตัดม้วนจัมโบ้ผ่าน rewinding_runs แล้ว ให้ยกเลิกและคืนยอดม้วนจัมโบ้อัตโนมัติก่อน
    for (let r = 0; r < rewindRuns.length; r++) {
      if (rewindRuns[r].job_no === jobNo && rewindRuns[r].status !== 'Cancelled') {
        executeActionLogic(action === 'DELETE_JOB_ORDER' ? 'DELETE_REWIND_RUN' : 'CANCEL_REWIND_RUN', {
          rewind_run_id: rewindRuns[r].rewind_run_id,
          actor_name: actorName,
          actor_role: actorRole
        });
      }
    }

    const jobs = readSheetRecords('jobs');
    const pkgIssues = readSheetRecords('job_material_issues');
    let targetJobPkgRef = '';
    const updatedJobs = [];
    for (let i = 0; i < jobs.length; i++) {
      if (jobs[i].job_no === jobNo) {
        targetJobPkgRef = String(jobs[i].packaging_ref_doc || '').trim();
        if (action === 'CANCEL_JOB_ORDER') {
          jobs[i].prod_status = 'Cancelled';
          jobs[i].costing_status = 'Cancelled';
          updatedJobs.push(jobs[i]);
        }
      } else {
        updatedJobs.push(jobs[i]);
      }
    }
    // Normalize JOB/SO token (e.g. JOB-S003362 <-> S003362 <-> 3362) & collect ALL linked Express PD refs
    const normJobKey_ = function(s) {
      return String(s || '').trim().toUpperCase().replace(/^JOB[-_\s]*/i, '');
    };
    const targetNormKey = normJobKey_(jobNo);
    const linkedPkgRefs = {};
    if (targetJobPkgRef && targetJobPkgRef !== '-' && targetJobPkgRef !== 'STD-1SHEET') {
      targetJobPkgRef.split(',').forEach(function(tok) {
        const t = String(tok || '').trim();
        if (t && t !== '-' && t !== 'STD-1SHEET') linkedPkgRefs[t.toUpperCase()] = true;
      });
    }
    pkgIssues.forEach(function(p) {
      const pj = String(p.job_no || '').trim();
      const pc = String(p.customer_ref || '').trim();
      const matchJob = (pj === jobNo) || (targetNormKey && (normJobKey_(pj) === targetNormKey || normJobKey_(pc) === targetNormKey));
      if (matchJob) {
        const ref = String(p.express_ref_docs || '').trim();
        if (ref && ref !== '-' && ref !== 'STD-1SHEET') {
          ref.split(',').forEach(function(tok) {
            const t = String(tok || '').trim();
            if (t && t !== '-' && t !== 'STD-1SHEET') linkedPkgRefs[t.toUpperCase()] = true;
          });
        }
      }
    });

    let restoredPkgCount = 0;
    const updatedPkg = pkgIssues.filter(function(p) {
      const docIdStr = String(p.job_issue_doc_id || '').trim();
      const issueRef = String(p.express_ref_docs || '').trim();
      const pj = String(p.job_no || '').trim();
      const pc = String(p.customer_ref || '').trim();
      const isGeneratedAllocRow = docIdStr.indexOf('JMI-') === 0;
      const isSourcePkgDoc = !isGeneratedAllocRow && (docIdStr.indexOf('PKG-') === 0 || (issueRef && issueRef !== 'STD-1SHEET') || String(p.status || '') === 'Matched');
      const refMatches = (issueRef && linkedPkgRefs[issueRef.toUpperCase()]) || (docIdStr && linkedPkgRefs[docIdStr.toUpperCase()]);
      const jobMatches = (pj === jobNo) || (targetNormKey && (normJobKey_(pj) === targetNormKey || normJobKey_(pc) === targetNormKey));

      if (isSourcePkgDoc && (refMatches || jobMatches)) {
        p.status = 'Available';
        if (pj === jobNo && pc && pc !== '-') {
          p.job_no = pc;
        } else if (pj === jobNo && targetNormKey && targetNormKey !== jobNo.toUpperCase()) {
          p.job_no = targetNormKey;
        }
        restoredPkgCount++;
        return true;
      }
      if (isGeneratedAllocRow && (pj === jobNo || refMatches)) {
        if (action === 'CANCEL_JOB_ORDER') {
          p.status = 'Cancelled';
          return true;
        }
        return false;
      }
      return true;
    });

    writeSheetRecords('jobs', updatedJobs);
    writeSheetRecords('job_material_issues', updatedPkg);

    // V3.6: ยกเลิก sales_allocations ที่ผูกกับ job_no นี้ และคืนสถานะ+ยอดม้วนกลับเข้า unmatched_sales_queue ครบถ้วน
    const salesAllocs = readSheetRecords('sales_allocations');
    const uQueue = readSheetRecords('unmatched_sales_queue');
    let hasSalesChange = false;
    const restoredInvKeys = {};
    for (let sa = 0; sa < salesAllocs.length; sa++) {
      if (String(salesAllocs[sa].job_no || '').trim() === jobNo && salesAllocs[sa].status !== 'Cancelled') {
        const cancelledRec = Object.assign({}, salesAllocs[sa]);
        salesAllocs[sa].status = 'Cancelled';
        hasSalesChange = true;
        if (restoreSalesQueueFromCancelledAllocation_(cancelledRec, uQueue, 'คืนคิวอัตโนมัติจากการยกเลิก JOB ' + jobNo)) {
          restoredInvKeys[String(cancelledRec.invoice_no || '').trim().toUpperCase()] = true;
        }
      }
    }
    // fallback: คืนคิวที่อ้างถึง jobNo โดยตรงหากยังไม่ถูกคืนข้างบน
    for (let uq = 0; uq < uQueue.length; uq++) {
      const invKey = String(uQueue[uq].invoice_no || '').trim().toUpperCase();
      if (restoredInvKeys[invKey]) continue;
      if (uQueue[uq].suggested_job_no === jobNo || String(uQueue[uq].reason || '').indexOf(jobNo) !== -1) {
        uQueue[uq].status = 'Pending Match';
        uQueue[uq].suggested_job_no = '-';
        uQueue[uq].reason = 'คืนคิวอัตโนมัติจากการยกเลิก JOB ' + jobNo;
        hasSalesChange = true;
      }
    }
    if (hasSalesChange) {
      writeSheetRecords('sales_allocations', salesAllocs);
      writeSheetRecords('unmatched_sales_queue', uQueue);
    }
    recalculateInventoryValuation();
    appendAuditLog('JOBS', jobNo, action, 'Active', 'Cancelled/Deleted', actorName, actorRole, 'ยกเลิก/ลบใบสั่งผลิต JOB และคืนสต็อกม้วนจัมโบ้', { job_no: jobNo });

    return {
      status: 'success',
      success: true,
      message: 'ยกเลิก/ลบใบสั่งผลิต ' + jobNo + ' คืนสต็อกม้วนจัมโบ้' + (restoredPkgCount > 0 ? (' และคืนคิวใบเบิกแกน-กล่อง-จุก ' + restoredPkgCount + ' รายการ') : '') + ' สำเร็จ',
      data: getAllDatabaseTables()
    };
  }

  if (action === 'SAVE_JOB_PACKAGING_ISSUE') {
    ensurePeriodOpen();
    const pkgIssues = readSheetRecords('job_material_issues');
    const targetDocId = payload.job_issue_doc_id;
    let found = false;
    for (let i = 0; i < pkgIssues.length; i++) {
      if (pkgIssues[i].job_issue_doc_id === targetDocId || pkgIssues[i].job_no === payload.job_no) {
        const cIss = toSafeNumber(payload.core_issued_qty, 2);
        const bIss = toSafeNumber(payload.box_issued_qty, 2);
        const pIss = toSafeNumber(payload.plug_issued_qty, 2);
        const cCost = toSafeNumber(cIss * toSafeNumber(pkgIssues[i].core_unit_cost, 4), 2);
        const bCost = toSafeNumber(bIss * toSafeNumber(pkgIssues[i].box_unit_cost, 4), 2);
        const pCost = toSafeNumber(pIss * toSafeNumber(pkgIssues[i].plug_unit_cost, 4), 2);
        const actualTotal = toSafeNumber(cCost + bCost + pCost, 2);
        const stdAlloc = toSafeNumber(pkgIssues[i].total_allocated_pkg_cost, 2);
        const overVar = Math.max(0, toSafeNumber(actualTotal - stdAlloc, 2));

        pkgIssues[i].core_issued_qty = cIss;
        pkgIssues[i].core_total_cost = cCost;
        pkgIssues[i].box_issued_qty = bIss;
        pkgIssues[i].box_total_cost = bCost;
        pkgIssues[i].plug_issued_qty = pIss;
        pkgIssues[i].plug_total_cost = pCost;
        pkgIssues[i].over_issue_variance_thb = overVar;
        pkgIssues[i].express_ref_docs = payload.express_ref_docs || pkgIssues[i].express_ref_docs;
        pkgIssues[i].status = overVar > 0 ? 'Pending Admin Approval' : 'Approved';
        found = true;
        break;
      }
    }
    if (!found) throw new Error('ไม่พบเอกสารเบิกวัสดุประกอบที่ต้องการแก้ไข');
    writeSheetRecords('job_material_issues', pkgIssues);
    return { status: 'success', success: true, message: 'อัปเดตใบเบิกวัสดุประกอบสำเร็จ', data: getDatabaseTablesByName(['job_material_issues']) };
  }

  if (action === 'APPROVE_OVER_ISSUE_VARIANCE') {
    enforceAdminRole(payload, 'อนุมัติผลต่างเบิกวัสดุบรรจุภัณฑ์เกินมาตรฐาน (Over-Issue Variance)');
    const pkgIssues = readSheetRecords('job_material_issues');
    const docId = payload.job_issue_doc_id;
    for (let i = 0; i < pkgIssues.length; i++) {
      if (pkgIssues[i].job_issue_doc_id === docId) {
        const prevStatus = pkgIssues[i].status;
        pkgIssues[i].status = payload.decision === 'REJECT' ? 'Rejected' : 'Approved by Admin';
        appendAuditLog('JOB_PACKAGING', docId, 'APPROVE_VARIANCE', prevStatus, pkgIssues[i].status, actorName, actorRole, payload.reason_note || 'Admin อนุมัติรายการเบิกเกินมาตรฐาน', pkgIssues[i]);
        break;
      }
    }
    writeSheetRecords('job_material_issues', pkgIssues);
    return { status: 'success', success: true, message: 'บันทึกผลการอนุมัติรายการเบิกวัสดุเกินมาตรฐานสำเร็จ', data: getDatabaseTablesByName(['job_material_issues']) };
  }

  if (action === 'SAVE_MTO_SPEC_CATALOG') {
    const settings = readSheetRecords('system_settings');
    const catalogArr = Array.isArray(payload.catalog) ? payload.catalog : getDefaultMtoSpecCatalog();
    for (let i = 0; i < settings.length; i++) {
      if (settings[i].setting_key === 'MTO_SPEC_CATALOG_JSON') {
        settings[i].setting_value = JSON.stringify(catalogArr);
        settings[i].updated_at = getThaiNowTimestamp();
        settings[i].updated_by = actorName;
        break;
      }
    }
    writeSheetRecords('system_settings', settings);
    return { status: 'success', success: true, message: 'บันทึกตารางเชื่อมรหัสผลิต MTO (HR/MR/SL) กับรหัสบัญชี Express สำเร็จ', data: getAllDatabaseTables() };
  }

  // --------------------------------------------------------------------------
  // 7.7 MENU 7 & 8: SALES ALLOCATIONS, COGS, CREDIT NOTES & FG INVENTORY
  // --------------------------------------------------------------------------
  if (action === 'CREATE_SALES_ALLOCATION' || action === 'MATCH_UNMATCHED_QUEUE_ITEM' || action === 'UPDATE_SALES_ALLOCATION') {
    ensurePeriodOpen();
    const sales = readSheetRecords('sales_allocations');
    const queue = readSheetRecords('unmatched_sales_queue');
    const jobs = readSheetRecords('jobs');

    const jobNo = String(payload.job_no || '').trim();
    let linkedJob = null;
    for (let j = 0; j < jobs.length; j++) {
      if (jobs[j].job_no === jobNo) {
        linkedJob = jobs[j];
        break;
      }
    }
    if (!linkedJob) {
      throw new Error('กรุณาเลือกเลขที่จ๊อบ (JOB No.) ที่ต้องการผูกตัดต้นทุนขาย');
    }

    const docSubType = String(payload.doc_sub_type || 'INVOICE').trim();
    const salesUnit = String(payload.sales_unit || 'ROLLS').toUpperCase();
    const inputQty = toSafeNumber(payload.sold_rolls_qty || payload.quantity, 4);
    const sellingPrice = toSafeNumber(payload.selling_price_per_roll, 4);
    const discountThb = toSafeNumber(payload.discount_thb || 0, 2);

    const jobCostPerRoll = toSafeNumber(payload.unit_cost_per_roll_thb || linkedJob.cost_per_roll_thb, 4);
    const netWeightPerRoll = toSafeNumber(linkedJob.net_film_weight_per_roll_kg, 4);
    const coreWeightPerRoll = toSafeNumber(linkedJob.core_weight_kg || 0, 4);
    const grossWeightPerRoll = toSafeNumber(linkedJob.gross_weight_per_roll_kg || (netWeightPerRoll + coreWeightPerRoll), 4);

    let soldRolls = inputQty;
    let netWeightSoldKg = 0;
    let grossWeightSoldKg = 0;

    // V3.4: รองรับกรณีขายเป็น กก. ชั่งรวมแกน
    if (salesUnit === 'KG' || salesUnit === 'KG_GROSS') {
      grossWeightSoldKg = inputQty;
      soldRolls = grossWeightPerRoll > 0 ? toSafeNumber(grossWeightSoldKg / grossWeightPerRoll, 2) : inputQty;
      netWeightSoldKg = toSafeNumber(soldRolls * netWeightPerRoll, 4);
    } else {
      // ขายตามจำนวนม้วน
      soldRolls = inputQty;
      netWeightSoldKg = toSafeNumber(soldRolls * netWeightPerRoll, 4);
      grossWeightSoldKg = toSafeNumber(soldRolls * grossWeightPerRoll, 4);
    }

    let grossSales = toSafeNumber((salesUnit === 'KG' || salesUnit === 'KG_GROSS' ? grossWeightSoldKg : soldRolls) * sellingPrice, 2);
    let netSalesThb = toSafeNumber(payload.net_sales_thb !== undefined && payload.net_sales_thb !== '' ? payload.net_sales_thb : (grossSales - discountThb), 2);
    let cogsThb = toSafeNumber(soldRolls * jobCostPerRoll, 2);

    // ตรวจสอบยอดขายสะสมเทียบกับยอดผลิตจริงของ JOB
    const targetAllocId = payload.alloc_id || '';
    let currentJobSoldRolls = 0;
    for (let s = 0; s < sales.length; s++) {
      if (sales[s].job_no === jobNo && sales[s].status !== 'Cancelled') {
        if (action === 'UPDATE_SALES_ALLOCATION' && sales[s].alloc_id === targetAllocId) {
          continue; // ข้ามรายการเดิมที่กำลังแก้ไข
        }
        if (sales[s].doc_sub_type === 'CREDIT_NOTE_GOOD') {
          currentJobSoldRolls -= toSafeNumber(sales[s].sold_rolls_qty, 4);
        } else if (sales[s].doc_sub_type === 'CREDIT_NOTE_PRICE') {
          // ไม่กระทบจำนวนม้วน
        } else {
          currentJobSoldRolls += toSafeNumber(sales[s].sold_rolls_qty, 4);
        }
      }
    }
    const producedRolls = toSafeNumber(linkedJob.produced_rolls_qty, 4);
    const remainingRollsInJob = Math.max(0, toSafeNumber(producedRolls - currentJobSoldRolls, 4));

    if (docSubType !== 'CREDIT_NOTE_GOOD' && docSubType !== 'CREDIT_NOTE_PRICE') {
      if (remainingRollsInJob <= 0.0001) {
        throw new Error('ใบสั่งผลิต (JOB No.) ' + jobNo + ' ขายหมดแล้ว (ผลิต ' + producedRolls.toFixed(0) + ' ม้วน, ขายแล้ว ' + currentJobSoldRolls.toFixed(0) + ' ม้วน) ไม่สามารถจับคู่ขายเพิ่มได้');
      }
      if (soldRolls > remainingRollsInJob + 0.0001) {
        throw new Error('จำนวนขาย ' + soldRolls.toFixed(2) + ' ม้วน เกินกว่ายอดคงเหลือใน JOB ' + jobNo + ' (คงเหลือ ' + remainingRollsInJob.toFixed(2) + ' ม้วน จากยอดผลิต ' + producedRolls.toFixed(2) + ' ม้วน)');
      }
    }

    if (docSubType === 'CREDIT_NOTE_GOOD') {
      // ใบลดหนี้รับคืนสินค้าดีเข้าสต็อก: ยอดขายติดลบ และลด COGS คืนสต็อก
      netSalesThb = -Math.abs(netSalesThb);
      cogsThb = -Math.abs(cogsThb);
      netWeightSoldKg = -Math.abs(netWeightSoldKg);
    } else if (docSubType === 'CREDIT_NOTE_PRICE') {
      // ใบลดหนี้ปรับลดราคาอย่างเดียว: ยอดขายติดลบ แต่ไม่กระทบจำนวนม้วนและ COGS
      netSalesThb = -Math.abs(netSalesThb);
      cogsThb = 0;
      netWeightSoldKg = 0;
    }

    const grossProfitThb = toSafeNumber(netSalesThb - cogsThb, 2);
    const grossMarginPct = Math.abs(netSalesThb) > 0 ? toSafeNumber((grossProfitThb / Math.abs(netSalesThb)) * 100, 2) : 0;

    const reqInvNo = String(payload.invoice_no || '').trim();
    if (!reqInvNo) {
      throw new Error('กรุณาระบุเลขที่ใบกำกับภาษี / บิลขาย (Invoice No.)');
    }
    const reqCustName = String(payload.customer_name || linkedJob.customer_name || '').trim();
    if (!reqCustName) {
      throw new Error('กรุณาระบุชื่อลูกค้า');
    }

    const allocRecord = {
      alloc_id: payload.alloc_id || ('SAL-' + new Date().getTime().toString().slice(-6)),
      invoice_no: reqInvNo,
      invoice_date: formatDateToThaiBE(payload.invoice_date || getThaiTodayDateString()),
      doc_sub_type: docSubType,
      customer_code: String(payload.customer_code || linkedJob.customer_code || '-').trim(),
      customer_name: reqCustName,
      product_code: String(payload.product_code || linkedJob.product_code).trim(),
      product_desc: String(payload.product_desc || linkedJob.product_desc).trim(),
      job_no: jobNo,
      jumbo_lot_id: String(linkedJob.jumbo_lot_ref || '-'),
      matching_method: payload.queue_id ? 'EXPRESS_QUEUE_MATCH' : (payload.matching_method || 'MANUAL_DIRECT'),
      sold_rolls_qty: soldRolls,
      net_film_weight_sold_kg: netWeightSoldKg,
      selling_price_per_roll: sellingPrice,
      discount_thb: discountThb,
      net_sales_thb: netSalesThb,
      unit_cost_per_roll_thb: jobCostPerRoll,
      cogs_thb: cogsThb,
      gross_profit_thb: grossProfitThb,
      gross_margin_pct: grossMarginPct,
      verified_by: actorName,
      status: 'Matched'
    };

    if (action === 'UPDATE_SALES_ALLOCATION') {
      for (let i = 0; i < sales.length; i++) {
        if (sales[i].alloc_id === payload.alloc_id) {
          sales[i] = allocRecord;
          break;
        }
      }
    } else {
      sales.push(allocRecord);
    }

    if (payload.queue_id) {
      for (let q = 0; q < queue.length; q++) {
        if (String(queue[q].queue_id) === String(payload.queue_id)) {
          const sourceQty = toSafeNumber(queue[q].sold_rolls_qty, 4);
          const sourceSales = toSafeNumber(queue[q].net_sales_thb, 2);
          const remainingQty = Math.max(0, toSafeNumber(sourceQty - soldRolls, 4));
          const remainingSales = Math.max(0, toSafeNumber(sourceSales - Math.abs(netSalesThb), 2));
          queue[q].suggested_job_no = jobNo;
          if (remainingQty <= 0.0001) {
            queue[q].reason = 'จับคู่ครบกับ ' + jobNo + ' สำเร็จ (' + allocRecord.alloc_id + ')';
            queue[q].status = 'Matched';
          } else {
            queue[q].sold_rolls_qty = remainingQty;
            queue[q].net_sales_thb = remainingSales;
            queue[q].reason = 'จับคู่บางส่วน ' + soldRolls.toFixed(2) + ' ม้วน (' + jobNo + ') คงเหลือ ' + remainingQty.toFixed(2) + ' ม้วน';
            queue[q].status = 'Partial Match';
          }
          break;
        }
      }
      writeSheetRecords('unmatched_sales_queue', queue);
    }

    writeSheetRecords('sales_allocations', sales);
    recalculateInventoryValuation();
    appendAuditLog('SALES_COGS', allocRecord.alloc_id, action, '-', 'Matched', actorName, actorRole, 'จับคู่บิลขาย Express ' + allocRecord.invoice_no + ' เข้ากับ ' + jobNo, allocRecord);

    return {
      status: 'success',
      success: true,
      message: 'บันทึกการจับคู่ขายและคำนวณ COGS (' + allocRecord.invoice_no + ' -> ' + jobNo + ') สำเร็จ กำไรขั้นต้น ' + grossProfitThb.toFixed(2) + ' บาท (' + grossMarginPct.toFixed(2) + '%)',
      data: getAllDatabaseTables()
    };
  }

  if (action === 'CANCEL_SALES_ALLOCATION' || action === 'DELETE_SALES_ALLOCATION') {
    ensurePeriodOpen();
    const sales = readSheetRecords('sales_allocations');
    const uQueue = readSheetRecords('unmatched_sales_queue');
    const targetId = payload.alloc_id;
    const updatedSales = [];
    let cancelledSaleRec = null;
    for (let i = 0; i < sales.length; i++) {
      if (sales[i].alloc_id === targetId) {
        if (sales[i].status !== 'Cancelled') {
          cancelledSaleRec = Object.assign({}, sales[i]);
        }
        if (action === 'CANCEL_SALES_ALLOCATION') {
          sales[i].status = 'Cancelled';
          updatedSales.push(sales[i]);
        }
      } else {
        updatedSales.push(sales[i]);
      }
    }
    writeSheetRecords('sales_allocations', updatedSales);
    if (cancelledSaleRec) {
      restoreSalesQueueFromCancelledAllocation_(cancelledSaleRec, uQueue, 'คืนคิวอัตโนมัติจากการยกเลิก/ลบเอกสาร ' + (cancelledSaleRec.invoice_no || targetId));
      writeSheetRecords('unmatched_sales_queue', uQueue);
    }
    recalculateInventoryValuation();
    appendAuditLog('SALES_COGS', targetId, action, 'Matched', 'Cancelled/Deleted', actorName, actorRole, 'ยกเลิก/ลบรายการจับคู่ขายและคืนสถานะเอกสารกลับเข้าคิวรอจับคู่', { alloc_id: targetId, invoice_no: cancelledSaleRec ? cancelledSaleRec.invoice_no : '' });
    return { status: 'success', success: true, message: 'ยกเลิก/ลบรายการจับคู่ขาย คืนสถานะบิล INV กลับคิวรอจับคู่ และคำนวณสต็อกใหม่สำเร็จ', data: getAllDatabaseTables() };
  }

  if (action === 'ADD_UNMATCHED_QUEUE_ITEM' || action === 'UPDATE_UNMATCHED_QUEUE_ITEM') {
    const queue = readSheetRecords('unmatched_sales_queue');
    const item = {
      queue_id: payload.queue_id || ('QUE-' + new Date().getTime().toString().slice(-6)),
      invoice_no: String(payload.invoice_no || 'IV-PENDING').trim(),
      invoice_date: formatDateToThaiBE(payload.invoice_date || getThaiTodayDateString()),
      customer_name: String(payload.customer_name || 'ลูกค้าทั่วไป').trim(),
      product_code: String(payload.product_code || '00-0085-').trim(),
      product_desc: String(payload.product_desc || 'ฟิล์มยืด').trim(),
      sold_rolls_qty: toSafeNumber(payload.sold_rolls_qty, 2),
      selling_price_per_roll: toSafeNumber(payload.selling_price_per_roll, 4),
      net_sales_thb: toSafeNumber(payload.net_sales_thb || (toSafeNumber(payload.sold_rolls_qty, 2) * toSafeNumber(payload.selling_price_per_roll, 4)), 2),
      suggested_job_no: String(payload.suggested_job_no || '-').trim(),
      reason: String(payload.reason || 'รอจับคู่ JOB ต้นทุน').trim(),
      status: String(payload.status || 'Pending Match').trim()
    };
    if (action === 'ADD_UNMATCHED_QUEUE_ITEM') {
      queue.push(item);
    } else {
      for (let i = 0; i < queue.length; i++) {
        if (queue[i].queue_id === item.queue_id) {
          queue[i] = item;
          break;
        }
      }
    }
    writeSheetRecords('unmatched_sales_queue', queue);
    return { status: 'success', success: true, message: 'บันทึกรายการคิวบิลขายรอจับคู่สำเร็จ', data: getDatabaseTablesByName(['unmatched_sales_queue']) };
  }

  if (action === 'DELETE_UNMATCHED_QUEUE_ITEM') {
    const queue = readSheetRecords('unmatched_sales_queue').filter(function(q) { return q.queue_id !== payload.queue_id; });
    writeSheetRecords('unmatched_sales_queue', queue);
    return { status: 'success', success: true, message: 'ลบรายการคิวรอจับคู่สำเร็จ', data: getDatabaseTablesByName(['unmatched_sales_queue']) };
  }

  if (action === 'RECALCULATE_INVENTORY_VALUATION') {
    recalculateInventoryValuation();
    return { status: 'success', success: true, message: 'คำนวณมูลค่าสินค้าสำเร็จรูปคงเหลือและอายุสต็อก (Aging) ใหม่สำเร็จ', data: getAllDatabaseTables() };
  }

  // --------------------------------------------------------------------------
  // 7.8 MENU 10: ADMIN SETTINGS, MASTER DATA & SAFE DEMO DATA ENGINE
  // --------------------------------------------------------------------------
  if (action === 'SAVE_SYSTEM_SETTINGS') {
    enforceAdminRole(payload, 'ตั้งค่าอัตราต้นทุนแปรรูปและระบบควบคุมงวดบัญชี');
    const settings = readSheetRecords('system_settings');
    const updates = payload.settings_map || {};
    const nowStr = getThaiNowTimestamp();
    const defaultMeta = {
      CONV_COST_MACHINE_JUMBO: { label: 'อัตราต้นทุนแปรรูป - สูตรพันเครื่อง (Machine Jumbo)', unit: 'บาท/กก.', category: 'CONVERSION_COST' },
      CONV_COST_HAND_JUMBO: { label: 'อัตราต้นทุนแปรรูป - สูตรพันมือ (Hand Jumbo)', unit: 'บาท/กก.', category: 'CONVERSION_COST' },
      CONV_COST_DIRECT_INLINE: { label: 'อัตราต้นทุนแปรรูป - เป่าจบหน้าเครื่อง (Direct Inline)', unit: 'บาท/กก.', category: 'CONVERSION_COST' },
      CONV_COST_SLITTING_EXTRA: { label: 'อัตราต้นทุนแปรรูปส่วนเพิ่ม - ซอยม้วนสลิต (Slitting Extra)', unit: 'บาท/กก.', category: 'CONVERSION_COST' },
      ACTIVE_PERIOD_MONTH: { label: 'งวดเดือนบัญชีปัจจุบัน (ดด/ปปปป)', unit: 'งวด', category: 'ACCOUNTING_CONTROL' },
      ACCOUNTING_PERIOD_LOCK: { label: 'สถานะการปิดงวดบัญชีต้นทุน (OPEN / LOCKED)', unit: 'สถานะ', category: 'ACCOUNTING_CONTROL' }
    };

    const existingKeys = {};
    for (let i = 0; i < settings.length; i++) {
      const k = String(settings[i].setting_key || '').trim();
      settings[i].setting_key = k;
      existingKeys[k] = true;
      if (updates[k] !== undefined) {
        settings[i].setting_value = String(updates[k]);
        settings[i].updated_at = nowStr;
        settings[i].updated_by = actorName;
      }
    }
    Object.keys(updates).forEach(function(k) {
      const cleanKey = String(k || '').trim();
      if (cleanKey && !existingKeys[cleanKey] && updates[k] !== undefined) {
        const meta = defaultMeta[cleanKey] || { label: cleanKey, unit: '', category: 'SYSTEM' };
        settings.push({
          setting_key: cleanKey,
          setting_label: meta.label,
          setting_value: String(updates[k]),
          unit: meta.unit,
          category: meta.category,
          updated_at: nowStr,
          updated_by: actorName
        });
      }
    });
    writeSheetRecords('system_settings', settings);
    appendAuditLog('SYSTEM_SETTINGS', 'ALL_SETTINGS', 'UPDATE_SETTINGS', '-', 'Updated', actorName, actorRole, 'ปรับปรุงค่าตั้งต้นระบบและอัตราต้นทุนแปรรูป', updates);
    return { status: 'success', success: true, message: 'บันทึกการตั้งค่าระบบและอัตราต้นทุนแปรรูปสำเร็จ', data: { system_settings: settings } };
  }

  if (action === 'SAVE_MASTER_ITEM') {
    enforceAdminRole(payload, 'เพิ่ม/แก้ไขข้อมูลรหัสวัตถุดิบและบรรจุภัณฑ์มาตรฐาน (Master Items)');
    const items = readSheetRecords('master_items');
    const itemObj = {
      item_id: payload.item_id || ('ITM-' + String(items.length + 1).padStart(3, '0')),
      item_category: String(payload.item_category || 'RESIN').trim(),
      item_code: String(payload.item_code || '').trim(),
      item_name: String(payload.item_name || '').trim(),
      bag_weight_kg: toSafeNumber(payload.bag_weight_kg || 1, 2),
      std_unit_cost: toSafeNumber(payload.std_unit_cost || 0, 4),
      status: String(payload.status || 'Active').trim()
    };
    let found = false;
    for (let i = 0; i < items.length; i++) {
      if (items[i].item_id === itemObj.item_id || items[i].item_code === itemObj.item_code) {
        items[i] = itemObj;
        found = true;
        break;
      }
    }
    if (!found) items.push(itemObj);
    writeSheetRecords('master_items', items);
    appendAuditLog('MASTER_ITEMS', itemObj.item_code, 'SAVE_ITEM', '-', 'Active', actorName, actorRole, 'บันทึกข้อมูล Master Item: ' + itemObj.item_name, itemObj);
    return { status: 'success', success: true, message: 'บันทึกข้อมูลวัตถุดิบ/บรรจุภัณฑ์สำเร็จ', data: { master_items: items } };
  }

  if (action === 'DELETE_MASTER_ITEM') {
    enforceAdminRole(payload, 'ลบข้อมูล Master Item');
    const items = readSheetRecords('master_items').filter(function(x) { return x.item_id !== payload.item_id && x.item_code !== payload.item_code; });
    writeSheetRecords('master_items', items);
    return { status: 'success', success: true, message: 'ลบรายการวัตถุดิบ/บรรจุภัณฑ์สำเร็จ', data: { master_items: items } };
  }

  if (action === 'GET_COST_SPIKE_ALERTS') {
    ensureCostSpikeAlertsSheet_();
    const alerts = readSheetRecords('cost_spike_alerts');
    return {
      status: 'success',
      success: true,
      data: {
        cost_spike_alerts: alerts,
        pending_count: alerts.filter(function(a) { return String(a.status || '') === 'PENDING_REVIEW'; }).length
      }
    };
  }

  if (action === 'RESOLVE_COST_SPIKE_ALERT') {
    ensureCostSpikeAlertsSheet_();
    const alertId = String(payload.alert_id || '').trim();
    const decision = String(payload.decision || '').trim().toUpperCase();
    const note = String(payload.resolution_note || '').trim();
    if (!alertId || ['APPROVE_NEW_COST', 'KEEP_OLD_COST'].indexOf(decision) === -1) {
      throw new Error('ข้อมูลคำขอตรวจสอบราคาทุนไม่ถูกต้อง (alert_id / decision)');
    }
    const alerts = readSheetRecords('cost_spike_alerts');
    const targetIdx = alerts.findIndex(function(a) { return String(a.alert_id || '') === alertId; });
    if (targetIdx === -1) throw new Error('ไม่พบรายการแจ้งเตือนราคาทุน ' + alertId);

    const alertRow = alerts[targetIdx];
    const prevStatus = String(alertRow.status || 'PENDING_REVIEW');
    const masterItems = readSheetRecords('master_items');
    let updatedMaster = false;

    if (decision === 'APPROVE_NEW_COST') {
      const nextCost = toSafeNumber(alertRow.new_unit_cost, 4);
      if (nextCost <= 0) throw new Error('ไม่สามารถอนุมัติราคาทุนที่ <= 0 บาทได้ กรุณาแก้ไขใน Master Item ด้วยตนเอง');
      for (let m = 0; m < masterItems.length; m++) {
        if (String(masterItems[m].item_code || '').trim() === String(alertRow.item_code || '').trim()) {
          masterItems[m].std_unit_cost = nextCost;
          updatedMaster = true;
          break;
        }
      }
      if (updatedMaster) writeSheetRecords('master_items', masterItems);
    }

    const nowTs = getThaiNowTimestamp();
    alertRow.status = decision === 'APPROVE_NEW_COST' ? 'APPROVED_NEW_COST' : 'KEPT_OLD_COST';
    alertRow.resolved_by = actorName;
    alertRow.resolved_at = nowTs;
    alertRow.resolution_note = note || (decision === 'APPROVE_NEW_COST' ? 'อนุมัติใช้ราคาทุนใหม่จาก Express' : 'ยืนยันคงราคาทุนเดิม (ไม่ปรับทับ)');
    alerts[targetIdx] = alertRow;
    writeSheetRecords('cost_spike_alerts', alerts);

    appendAuditLog(
      'COST_SPIKE_GUARDRAIL',
      alertId,
      decision,
      prevStatus,
      alertRow.status,
      actorName,
      actorRole,
      alertRow.item_code + ': ' + alertRow.old_unit_cost + ' -> ' + alertRow.new_unit_cost + ' (' + alertRow.resolution_note + ')',
      alertRow
    );

    const changed = ['cost_spike_alerts', 'approval_audit_logs'];
    if (updatedMaster) changed.push('master_items');
    return {
      status: 'success',
      success: true,
      message: decision === 'APPROVE_NEW_COST'
        ? ('อนุมัติใช้ราคาทุนใหม่ ฿' + toSafeNumber(alertRow.new_unit_cost, 4) + ' สำหรับ ' + alertRow.item_code + ' แล้ว')
        : ('คงราคาทุนมาตรฐานเดิม ฿' + toSafeNumber(alertRow.old_unit_cost, 4) + ' สำหรับ ' + alertRow.item_code + ' แล้ว'),
      data: getDatabaseTablesByName(changed)
    };
  }

  if (action === 'AUTO_MATCH_EXPRESS_QUEUES') {
    ensurePeriodOpen();
    const matchRes = runCostingAutoMatchEngine_(actorName, actorRole);
    const totalMatched = matchRes.matchedSalesCount + matchRes.matchedPkgCount;
    return {
      status: 'success',
      success: true,
      match_stats: matchRes,
      message: totalMatched > 0
        ? ('Auto-Match สำเร็จ: จับคู่บิลขายตัด COGS ' + matchRes.matchedSalesCount + ' บิล และผูกใบเบิกบรรจุภัณฑ์ ' + matchRes.matchedPkgCount + ' รายการ' + (matchRes.skippedAmbiguousCount > 0 ? ' (คงคิวรอยืนยัน ' + matchRes.skippedAmbiguousCount + ' รายการ)' : ''))
        : ('ยังไม่มีรายการที่ตรงเงื่อนไข 100% เพิ่มเติม (คิวขายรอยืนยัน ' + matchRes.skippedAmbiguousCount + ' รายการ)'),
      data: getDatabaseTablesByName(['jobs', 'job_material_issues', 'sales_allocations', 'unmatched_sales_queue', 'inventory_valuation', 'approval_audit_logs'])
    };
  }

  if (action === 'SAVE_STANDARD_FORMULA') {
    enforceAdminRole(payload, 'แก้ไขสูตรผสมเม็ดพลาสติกมาตรฐาน');
    const formulas = readSheetRecords('standard_formulas');
    const requestedType = String(payload.formula_type || '').toUpperCase().trim();
    if (!requestedType) throw new Error('กรุณาระบุรหัสสูตร');
    if (String(payload.operation || '').toUpperCase() === 'ADD' && formulas.some(function(f) { return String(f.formula_type || '').toUpperCase() === requestedType || String(f.formula_id || '') === String(payload.formula_id || ''); })) {
      throw new Error('รหัสสูตรนี้มีอยู่แล้ว กรุณาใช้รหัสใหม่');
    }
    const masterByCodeFml = buildMasterByCodeMap_(readSheetRecords('master_items'));
    const fmlComponents = parseResinComponents_(payload, masterByCodeFml);
    const fmlSum = summarizeResinComponents_(fmlComponents);
    const b7420 = fmlSum.bags_7420A;
    const b3518 = fmlSum.bags_3518;
    const b3812 = fmlSum.bags_3812;
    const glueKg = fmlSum.kg_glue;
    const totalBags = fmlSum.total_bags;
    const totalKg = fmlSum.total_kg;

    let formulaFound = false;
    for (let i = 0; i < formulas.length; i++) {
      if (formulas[i].formula_id === payload.formula_id || formulas[i].formula_type === payload.formula_type) {
        formulas[i].formula_name = payload.formula_name || formulas[i].formula_name;
        formulas[i].bags_7420A = b7420;
        formulas[i].bags_3518 = b3518;
        formulas[i].bags_3812 = b3812;
        formulas[i].kg_glue = glueKg;
        formulas[i].total_bags_main = totalBags;
        formulas[i].total_kg_per_batch = totalKg;
        formulas[i].components_json = fmlSum.components_json;
        formulas[i].updated_at = getThaiNowTimestamp();
        formulaFound = true;
        break;
      }
    }
    if (!formulaFound) {
      const fType = String(payload.formula_type || 'CUSTOM').toUpperCase().trim();
      const fId = payload.formula_id || ('FML-' + fType.replace(/[^A-Z0-9]/g, ''));
      formulas.push({
        formula_id: fId,
        formula_type: fType,
        formula_name: String(payload.formula_name || ('สูตร ' + fType)).trim(),
        bags_7420A: b7420,
        bags_3518: b3518,
        bags_3812: b3812,
        kg_glue: glueKg,
        total_bags_main: totalBags,
        total_kg_per_batch: totalKg,
        updated_at: getThaiNowTimestamp(),
        status: 'Active',
        components_json: fmlSum.components_json
      });
    }
    writeSheetRecords('standard_formulas', formulas);
    appendAuditLog('STANDARD_FORMULAS', payload.formula_type, formulaFound ? 'UPDATE_FORMULA' : 'ADD_FORMULA', '-', 'Active', actorName, actorRole, 'บันทึกสูตรผสมมาตรฐาน ' + payload.formula_type, payload);
    return { status: 'success', success: true, message: 'บันทึกสูตรผสมมาตรฐานสำเร็จ (น้ำหนักรวมต่อชุด: ' + totalKg.toFixed(2) + ' กก.)', data: { standard_formulas: formulas } };
  }

  if (action === 'SAVE_USER_ACCOUNT' || action === 'DELETE_USER_ACCOUNT') {
    enforceAdminRole(payload, 'จัดการบัญชีผู้ใช้งานและสิทธิ์ระบบ');
    let users = readSheetRecords('users');
    if (action === 'DELETE_USER_ACCOUNT') {
      const delId = String(payload.user_id || '').trim();
      const targetUser = users.find(function(u) { return String(u.user_id) === delId; });
      if (!targetUser) throw new Error('ไม่พบบัญชีผู้ใช้งานที่ต้องการลบ');
      const remainingAdmins = users.filter(function(u) {
        return String(u.user_id) !== delId && String(u.status || 'Active').toLowerCase() === 'active' && isAdminOrManagerRole_(u.role);
      });
      if (isAdminOrManagerRole_(targetUser.role) && remainingAdmins.length === 0) {
        throw new Error('ไม่สามารถลบผู้ดูแลระบบ/ผู้จัดการคนสุดท้ายได้ (ต้องมีบัญชี Admin/Manager ที่ใช้งานได้อย่างน้อย 1 บัญชี)');
      }
      users = users.filter(function(u) { return String(u.user_id) !== delId; });
      writeSheetRecords('users', users);
      appendAuditLog('USERS_SECURITY', delId, 'DELETE_USER', targetUser.role, 'Deleted', actorName, actorRole, 'ลบบัญชีผู้ใช้งาน ' + targetUser.username, { user_id: delId, username: targetUser.username });
      return { status: 'success', success: true, message: 'ลบบัญชีผู้ใช้งาน ' + targetUser.username + ' เรียบร้อยแล้ว', data: getDatabaseTablesByName(['users']) };
    } else {
      const reqUsername = String(payload.username || '').trim();
      const reqFullName = String(payload.full_name || '').trim();
      const reqRole = String(payload.role || 'Costing').trim();
      const reqStatus = String(payload.status || 'Active').trim();
      const newPwd = String(payload.new_password || '').trim();
      if (!reqUsername) throw new Error('กรุณาระบุ Username / รหัสพนักงาน');
      if (!reqFullName) throw new Error('กรุณาระบุชื่อ-นามสกุลผู้ใช้งาน');
      if (newPwd && newPwd.length < 4) throw new Error('รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 4 ตัวอักษร');

      const existingIdx = payload.user_id
        ? users.findIndex(function(u) { return String(u.user_id) === String(payload.user_id); })
        : -1;
      const dupUsername = users.some(function(u, idx) {
        return idx !== existingIdx && String(u.username || '').trim().toLowerCase() === reqUsername.toLowerCase();
      });
      if (dupUsername) throw new Error('Username "' + reqUsername + '" มีอยู่ในระบบแล้ว กรุณาใช้ชื่ออื่น');

      const nowTs = getThaiNowTimestamp();
      if (existingIdx >= 0) {
        const prev = users[existingIdx];
        const prevRole = prev.role;
        // Prevent demoting/disabling the last active Admin/Manager
        if (isAdminOrManagerRole_(prev.role) && (!isAdminOrManagerRole_(reqRole) || reqStatus.toLowerCase() !== 'active')) {
          const otherAdmins = users.filter(function(u, idx) {
            return idx !== existingIdx && String(u.status || 'Active').toLowerCase() === 'active' && isAdminOrManagerRole_(u.role);
          });
          if (otherAdmins.length === 0) {
            throw new Error('ไม่สามารถลดสิทธิ์หรือปิดใช้งาน Admin/Manager คนสุดท้ายของระบบได้');
          }
        }
        prev.username = reqUsername;
        prev.full_name = reqFullName;
        prev.role = reqRole;
        prev.email = String(payload.email || '').trim();
        prev.status = reqStatus;
        if (newPwd) {
          prev.password_hash = hashUserPassword_(newPwd);
          prev.password_updated_at = nowTs;
        }
        writeSheetRecords('users', users);
        appendAuditLog('USERS_SECURITY', prev.user_id, 'UPDATE_USER', prevRole, reqRole, actorName, actorRole, 'แก้ไขบัญชี/สิทธิ์ผู้ใช้ ' + reqUsername + (newPwd ? ' (พร้อมเปลี่ยนรหัสผ่าน)' : ''), { user_id: prev.user_id, username: reqUsername, role: reqRole, status: reqStatus });
      } else {
        const nextNum = users.reduce(function(mx, u) {
          const m = String(u.user_id || '').match(/USR-(\d+)/);
          return m ? Math.max(mx, parseInt(m[1], 10)) : mx;
        }, 0) + 1;
        const newId = 'USR-' + String(nextNum).padStart(3, '0');
        const userObj = {
          user_id: newId,
          username: reqUsername,
          full_name: reqFullName,
          role: reqRole,
          email: String(payload.email || '').trim(),
          status: reqStatus,
          last_login: '-',
          password_hash: newPwd ? hashUserPassword_(newPwd) : '',
          password_updated_at: newPwd ? nowTs : ''
        };
        users.push(userObj);
        writeSheetRecords('users', users);
        appendAuditLog('USERS_SECURITY', newId, 'CREATE_USER', '-', reqRole, actorName, actorRole, 'เพิ่มบัญชีผู้ใช้งานใหม่ ' + reqUsername + ' (' + reqRole + ')', { user_id: newId, username: reqUsername, role: reqRole });
      }
      return { status: 'success', success: true, message: 'บันทึกข้อมูลผู้ใช้งานและสิทธิ์เรียบร้อยแล้ว', data: getDatabaseTablesByName(['users']) };
    }
  }

  if (action === 'CHANGE_USER_PASSWORD') {
    const targetUserId = String(payload.target_user_id || payload.user_id || '').trim();
    const targetUsername = String(payload.target_username || '').trim().toLowerCase();
    const currentPwd = String(payload.current_password || '').trim();
    const newPwd = String(payload.new_password || '').trim();
    if (!newPwd || newPwd.length < 4) {
      throw new Error('รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 4 ตัวอักษร');
    }

    const isMgr = isAdminOrManagerRole_(actorRole);
    const users = readSheetRecords('users');
    let idx = users.findIndex(function(u) {
      if (targetUserId && String(u.user_id) === targetUserId) return true;
      if (targetUsername && String(u.username || '').trim().toLowerCase() === targetUsername) return true;
      return false;
    });

    // If changing own password for fallback admin/costing01 before row exists, seed it
    if (idx < 0 && (targetUsername === 'admin' || targetUserId === 'USR-ADMIN' || targetUserId === 'USR-001')) {
      idx = users.findIndex(function(u) { return String(u.username || '').trim().toLowerCase() === 'admin'; });
      if (idx < 0) {
        users.push({
          user_id: 'USR-001',
          username: 'admin',
          full_name: 'ผู้จัดการบัญชีต้นทุนและระบบ (Admin)',
          role: 'Admin',
          email: 'admin@jsvinterproducts.co.th',
          status: 'Active',
          last_login: getThaiNowTimestamp(),
          password_hash: '',
          password_updated_at: ''
        });
        idx = users.length - 1;
      }
    }
    if (idx < 0) throw new Error('ไม่พบบัญชีผู้ใช้งานที่ต้องการเปลี่ยนรหัสผ่าน');

    const target = users[idx];
    const isSelf = (String(payload.actor_username || '').trim().toLowerCase() === String(target.username || '').trim().toLowerCase()) ||
                   (String(payload.actor_user_id || '').trim() === String(target.user_id || '').trim());

    if (!isMgr && !isSelf) {
      throw new Error('ปฏิเสธการเข้าถึง: คุณสามารถเปลี่ยนรหัสผ่านได้เฉพาะบัญชีของตนเอง (ผู้จัดการ/Admin เท่านั้นที่รีเซ็ตรหัสผู้อื่นได้)');
    }

    // If changing own password (non-manager OR explicitly verified self-change with current_password), verify current password
    if (!isMgr || (isSelf && payload.require_current_password)) {
      if (!currentPwd) throw new Error('กรุณาระบุรหัสผ่านเดิมเพื่อยืนยันตัวตน');
      const storedHash = String(target.password_hash || '').trim();
      const validCurrent = storedHash ? (hashUserPassword_(currentPwd) === storedHash) : (currentPwd === '1234');
      if (!validCurrent) throw new Error('รหัสผ่านเดิมไม่ถูกต้อง');
    }

    target.password_hash = hashUserPassword_(newPwd);
    target.password_updated_at = getThaiNowTimestamp();
    writeSheetRecords('users', users);
    appendAuditLog('USERS_SECURITY', target.user_id, 'CHANGE_PASSWORD', 'Active', 'Active', actorName, actorRole, (isSelf ? 'ผู้ใช้งานเปลี่ยนรหัสผ่านตนเอง: ' : 'ผู้จัดการ/Admin เปลี่ยนรหัสผ่านให้: ') + target.username, { user_id: target.user_id, username: target.username });

    return {
      status: 'success',
      success: true,
      message: 'เปลี่ยนรหัสผ่านสำหรับบัญชี "' + target.username + '" เรียบร้อยแล้ว (รหัสผ่านเดิมไม่สามารถใช้ได้อีกต่อไป)',
      data: getDatabaseTablesByName(['users'])
    };
  }

  if (action === 'GENERATE_DEMO_DATA') {
    enforceAdminRole(payload, 'สร้างชุดข้อมูลจำลองครบวงจร (CREATE DEMO DATA)');
    return generateDemoData(actorName, actorRole);
  }

  if (action === 'CLEAR_ONLY_DEMO_DATA') {
    enforceAdminRole(payload, 'ล้างเฉพาะข้อมูลจำลอง (CLEAR DEMO DATA)');
    return clearOnlyDemoData(actorName, actorRole);
  }

  if (action === 'RESET_TRANSACTIONS_FOR_GOLIVE') {
    enforceAdminRole(payload, 'ล้างข้อมูลทดลองเป็น 0 (Go-Live Reset)');
    const confirmText = String(payload.confirm_text || '').trim().toUpperCase();
    if (confirmText !== 'RESET-GOLIVE') {
      throw new Error('กรุณาพิมพ์คำยืนยัน RESET-GOLIVE ให้ถูกต้อง');
    }
    const ss = getSpreadsheet();
    // Transaction sheets ONLY — system_settings, master_items, standard_formulas, users are 100% preserved!
    const txSheets = [
      'material_issues', 'mixing_runs', 'production_runs', 'jumbo_rolls',
      'rewinding_runs', 'jobs', 'job_material_issues', 'inventory_valuation',
      'sales_allocations', 'unmatched_sales_queue', 'cost_adjustments',
      'costing_bridge_inbox', 'ims_packaging_issues', 'ims_fg_dispatches',
      'ims_bridge_inbox', 'ims_returns_inbox'
    ];
    let clearedSheets = 0;
    let totalRowsRemoved = 0;
    for (let i = 0; i < txSheets.length; i++) {
      const sh = ss.getSheetByName(txSheets[i]);
      if (!sh) continue;
      const lastRow = sh.getLastRow();
      if (lastRow > 1) {
        totalRowsRemoved += (lastRow - 1);
        sh.deleteRows(2, lastRow - 1);
        clearedSheets++;
      }
    }
    try { SpreadsheetApp.flush(); } catch (eFl) {}
    try {
      appendAuditLog('SYSTEM', 'RESET-GOLIVE', 'GOLIVE_RESET', 'Trial Data', 'Clean 0', actorName, actorRole,
        'ล้างข้อมูลทดลองเป็น 0 รอวัน Cut-off (' + clearedSheets + ' ชีต / ' + totalRowsRemoved + ' แถว) — Master Data คงเดิม 100%',
        { cleared_sheets: clearedSheets, rows_removed: totalRowsRemoved });
    } catch (ignoreAudit) {}
    return {
      status: 'success',
      success: true,
      cleared_sheets: clearedSheets,
      rows_removed: totalRowsRemoved,
      message: 'ล้างข้อมูลทดลองฝ่ายต้นทุนเป็น 0 เรียบร้อยแล้ว (' + clearedSheets + ' ชีต / ' + totalRowsRemoved + ' แถว) — ตั้งค่าระบบ สูตรมาตรฐาน และรหัสผู้ใช้คงเดิม 100%'
    };
  }

  if (action === 'CREATE_SCRAP_SALE_ADJUSTMENT') {
    ensurePeriodOpen();
    const saleDate = formatDateToThaiBE(payload.adjustment_date || getThaiTodayDateString());
    const periodStr = String(payload.period_str || getActivePeriodString()).trim();
    const scrapKg = toSafeNumber(payload.scrap_weight_kg, 2);
    const amountThb = toSafeNumber(payload.amount_thb, 2);
    if (amountThb <= 0) {
      throw new Error('กรุณาระบุยอดเงินขายเศษ Scrap (บาท) มากกว่า 0');
    }
    const noteText = String(payload.note || '').trim();
    const reasonText = 'ขายเศษ Scrap ประจำเดือน ' + periodStr + ' (' + scrapKg.toFixed(2) + ' กก.)' + (noteText ? ' - ' + noteText : '');
    const adjs = readSheetRecords('cost_adjustments');
    const newAdj = {
      adjustment_id: 'SCRAP-' + new Date().getTime().toString().slice(-6),
      adjustment_date: saleDate,
      job_no: periodStr,
      adjustment_type: 'SCRAP_SALE_CREDIT',
      amount_thb: amountThb,
      reason: reasonText,
      created_by: actorName,
      status: 'Active',
      approved_by: actorName,
      approved_at: Utilities.formatDate(new Date(), 'Asia/Bangkok', 'dd/MM/yyyy HH:mm')
    };
    adjs.push(newAdj);
    writeSheetRecords('cost_adjustments', adjs);
    appendAuditLog('COST_ADJUSTMENTS', newAdj.adjustment_id, 'CREATE', '-', 'Active', actorName, actorRole, reasonText, newAdj);
    return {
      status: 'success',
      success: true,
      message: 'บันทึกยอดขายเศษ Scrap ประจำเดือน ' + periodStr + ' จำนวน ' + amountThb.toFixed(2) + ' บาท สำเร็จ',
      data: getAllDatabaseTables()
    };
  }

  if (action === 'DELETE_SCRAP_SALE_ADJUSTMENT') {
    ensurePeriodOpen();
    const adjId = String(payload.adjustment_id || '').trim();
    const adjs = readSheetRecords('cost_adjustments');
    const filtered = adjs.filter(function(a) { return a.adjustment_id !== adjId; });
    if (filtered.length === adjs.length) {
      throw new Error('ไม่พบรายการขายเศษ Scrap ที่ต้องการลบ');
    }
    writeSheetRecords('cost_adjustments', filtered);
    appendAuditLog('COST_ADJUSTMENTS', adjId, 'DELETE', 'Active', 'Deleted', actorName, actorRole, 'ลบรายการขายเศษ Scrap ประจำเดือน', { adjustment_id: adjId });
    return {
      status: 'success',
      success: true,
      message: 'ลบรายการขายเศษ Scrap สำเร็จ',
      data: getAllDatabaseTables()
    };
  }

  if (action === 'BACKUP_COSTING_NOW') {
    enforceAdminRole(payload, 'สำรองข้อมูลระบบต้นทุนทันที (BACKUP NOW)');
    const bRes = runCostingSnapshotBackup(actorName, 'MANUAL');
    return {
      status: 'success',
      success: true,
      message: 'สำรองข้อมูลสเปรดชีตลง Google Drive สำเร็จ: ' + bRes.file_name,
      backup: bRes,
      data: getAllDatabaseTables()
    };
  }

  if (action === 'GET_BACKUP_STATUS') {
    return {
      status: 'success',
      success: true,
      backup_status: getBackupAndArchiveStatus()
    };
  }

  if (action === 'SETUP_DAILY_BACKUP_TRIGGER') {
    enforceAdminRole(payload, 'เปิดใช้งาน Auto-Backup รายวัน');
    const triggers = ScriptApp.getProjectTriggers();
    for (let i = 0; i < triggers.length; i++) {
      if (triggers[i].getHandlerFunction() === 'runDailyCostingAutoBackup') {
        ScriptApp.deleteTrigger(triggers[i]);
      }
    }
    ScriptApp.newTrigger('runDailyCostingAutoBackup')
      .timeBased()
      .everyDays(1)
      .atHour(2)
      .create();
    appendAuditLog('SYSTEM_BACKUP', 'AUTO_DAILY', 'ENABLE_TRIGGER', 'Disabled', 'Daily 02:00', actorName, actorRole, 'เปิดใช้งาน Auto-Backup รายวันอัตโนมัติ เวลา 02:00 น.', {});
    return {
      status: 'success',
      success: true,
      message: 'เปิดใช้งาน Auto-Backup รายวัน (เวลา ~02:00 น.) สำเร็จ',
      backup_status: getBackupAndArchiveStatus(),
      data: getAllDatabaseTables()
    };
  }

  if (action === 'DISABLE_DAILY_BACKUP_TRIGGER') {
    enforceAdminRole(payload, 'ปิดใช้งาน Auto-Backup รายวัน');
    const triggers = ScriptApp.getProjectTriggers();
    let removed = 0;
    for (let i = 0; i < triggers.length; i++) {
      if (triggers[i].getHandlerFunction() === 'runDailyCostingAutoBackup') {
        ScriptApp.deleteTrigger(triggers[i]);
        removed++;
      }
    }
    appendAuditLog('SYSTEM_BACKUP', 'AUTO_DAILY', 'DISABLE_TRIGGER', 'Enabled', 'Disabled', actorName, actorRole, 'ปิดใช้งาน Auto-Backup รายวันอัตโนมัติ (' + removed + ' trigger)', {});
    return {
      status: 'success',
      success: true,
      message: 'ปิดใช้งาน Auto-Backup รายวันเรียบร้อยแล้ว',
      backup_status: getBackupAndArchiveStatus(),
      data: getAllDatabaseTables()
    };
  }

  if (action === 'RUN_YEAR_END_ARCHIVE') {
    enforceAdminRole(payload, 'ปิดปีและแยกฐานข้อมูลรายปี (YEAR-END ARCHIVE)');
    const archiveYear = String(payload.archive_year || '').trim();
    const nextPeriod = String(payload.next_period_str || '').trim();
    if (!archiveYear) throw new Error('กรุณาระบุปี พ.ศ. ที่ต้องการปิดงบและแยกไฟล์ (เช่น 2569)');
    if (!nextPeriod) throw new Error('กรุณาระบุงวดบัญชีเริ่มต้นปีใหม่ (เช่น 01/2570)');
    const archRes = executeYearEndArchiveAndRollover(archiveYear, nextPeriod, actorName, actorRole);
    return {
      status: 'success',
      success: true,
      message: 'ปิดปี ' + archiveYear + ' และแยกไฟล์ Archive สำเร็จ! ยกยอดคงเหลือข้ามปีเข้าสู่งวด ' + nextPeriod + ' เรียบร้อยแล้ว',
      archive: archRes,
      backup_status: getBackupAndArchiveStatus(),
      data: getAllDatabaseTables()
    };
  }

  if (action === 'GET_PROD_COSTING_BATCHES') {
    const ss = getSpreadsheet();
    const sh = ensureCostingBridgeSheet_(ss);
    const vals = sh.getDataRange().getValues();
    if (vals.length <= 1) return { status: 'success', success: true, items: [] };
    const hdr = vals[0];
    const items = vals.slice(1).map(function(r) {
      const obj = {};
      hdr.forEach(function(h, idx) { obj[h] = r[idx]; });
      return obj;
    }).reverse();
    return { status: 'success', success: true, items: items };
  }

  if (action === 'GET_BRIDGE_INBOX') {
    const ss = getSpreadsheet();
    let imsSh = ss.getSheetByName('ims_material_issues');
    if (!imsSh) {
      imsSh = ss.insertSheet('ims_material_issues');
      imsSh.appendRow(['issue_id', 'request_id', 'issue_no', 'issue_date', 'issued_by', 'material_code', 'material_name', 'lot_no', 'qty_kg', 'express_status', 'express_doc_no', 'received_at']);
      imsSh.setFrozenRows(1);
    }
    const imsVals = imsSh.getDataRange().getValues();
    const imsHdr = imsVals.length > 0 ? imsVals[0] : [];
    const serVal_ = function(v) {
      if (v instanceof Date) {
        return Utilities.formatDate(v, 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
      }
      return v === null || v === undefined ? '' : v;
    };
    const masterByCodeInbox = buildMasterByCodeMap_(readSheetRecords('master_items'));
    const imsIssuesRaw = imsVals.length > 1 ? imsVals.slice(1).map(function(r) {
      const o = {};
      imsHdr.forEach(function(h, idx) { o[String(h)] = serVal_(r[idx]); });
      return o;
    }).reverse() : [];
    const imsIssues = [];
    const legacyPkgFromMat = [];
    imsIssuesRaw.forEach(function(o) {
      if (isPackagingBridgeItem_(o.material_code, o.material_name, masterByCodeInbox)) {
        const expSt = String(o.express_status || '').trim();
        const procSt = String(o.processing_status || '').trim();
        const isClosed = (expSt === 'ตัด Express แล้ว' || expSt === 'Cancelled' || procSt === 'รับทราบแล้ว' || procSt === 'ปิดคิวแล้ว');
        legacyPkgFromMat.push({
          pkg_issue_id: o.issue_id,
          issue_no: o.issue_no,
          issue_date: o.issue_date,
          so_no: o.so_no || '-',
          job_no: o.job_no || '-',
          sku: o.material_code,
          item_code: o.material_code,
          item_name: o.material_name,
          lot_no: o.lot_no || '-',
          qty: o.qty_kg,
          unit: o.unit || 'ชิ้น',
          receive_status: 'คัดแยกจากคิว WH-02 อัตโนมัติ',
          processing_status: isClosed ? 'รับทราบแล้ว' : 'รอตรวจสอบ',
          pending_reason: o.pending_reason || 'ส่งมาจาก Endpoint เบิกเม็ด (คัดแยกอัตโนมัติ)',
          _source_sheet: 'ims_material_issues'
        });
      } else {
        imsIssues.push(o);
      }
    });

    const prodSh = ensureCostingBridgeSheet_(ss);
    const prodVals = prodSh.getDataRange().getValues();
    const prodHdr = prodVals.length > 0 ? prodVals[0] : [];
    const prodBatches = prodVals.length > 1 ? prodVals.slice(1).map(function(r) {
      const o = {};
      prodHdr.forEach(function(h, idx) { o[String(h)] = serVal_(r[idx]); });
      return o;
    }).reverse() : [];

    const fgJumboFeed = [];
    prodBatches.forEach(function(b) {
      let parsed = {};
      try { parsed = JSON.parse(b.payload_json || '{}'); } catch (e) {}
      const mList = Array.isArray(parsed.mixings) ? parsed.mixings : [];
      const jList = Array.isArray(parsed.jumbos) ? parsed.jumbos : [];
      const rList = Array.isArray(parsed.rewinds) ? parsed.rewinds : [];
      b.mix_count = mList.length;
      b.mix_weight_kg = mList.reduce(function(acc, m) {
        return acc + Number(m.TotalBatchKg || m.total_batch_kg || m.FreshMixedKg || 0);
      }, 0);

      // แสดงเฉพาะรายการจาก Batch ที่ยังไม่ปิดคิว (ตัดแถวที่ Posted / Costed & Posted / Rejected ออก)
      const st = String(b.status || 'Pending');
      if (st === 'Posted' || st === 'Costed & Posted' || st === 'Rejected') return;

      jList.forEach(function(j) {
        const soVal = String(j.SONumber || j.SONo || j.so_no || '').trim() || '-';
        const jobVal = String(j.JobNo || j.job_no || '').trim() || '-';
        const custVal = String(j.CustomerName || j.Customer || j.customer_name || '').trim() || '-';
        const codeVal = String(j.ItemCode || j.ProductCode || j.product_code || '').trim();
        const nameVal = String(j.Specification || j.ItemName || j.ProductName || j.Spec || j.spec_desc || '').trim();
        fgJumboFeed.push({
          batch_id: b.batch_id,
          batch_status: st,
          prod_date: String(j.ProductionDate || b.period_date || '').slice(0, 10),
          so_no: soVal,
          job_no: jobVal,
          lot_no: String(j.JumboLOT || j.JumboLotNo || j.LotNo || '-'),
          customer_name: custVal,
          item_desc: (codeVal + ' ' + nameVal).trim() || '-',
          item_type: 'จัมโบ้',
          qty_display: Number(j.ActualWeightKg || j.NetWeightKg || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 }) + ' กก.'
        });
      });
      rList.forEach(function(rw) {
        const rolls = Number(rw.GoodQty || rw.OutputRolls || 0);
        const wt = Number(rw.ActualWeightKG || rw.OutputWeightKg || 0);
        const soVal = String(rw.SONumber || rw.SONo || rw.so_no || '').trim() || '-';
        const jobVal = String(rw.JobNo || rw.job_no || '').trim() || '-';
        const custVal = String(rw.CustomerName || rw.Customer || rw.customer_name || '').trim() || '-';
        const codeVal = String(rw.ItemCode || rw.ProductCode || rw.product_code || '').trim();
        const nameVal = String(rw.ItemName || rw.ProductName || rw.Specification || rw.Spec || '').trim();
        fgJumboFeed.push({
          batch_id: b.batch_id,
          batch_status: st,
          prod_date: String(rw.ProductionDate || b.period_date || '').slice(0, 10),
          so_no: soVal,
          job_no: jobVal,
          lot_no: String(rw.LotNo || rw.LOTNo || rw.JumboLOT || rw.EntryID || '-'),
          customer_name: custVal,
          item_desc: (codeVal + ' ' + nameVal).trim() || '-',
          item_type: 'FG',
          qty_display: rolls.toLocaleString('th-TH') + ' ม้วน / ' + wt.toLocaleString('th-TH', { maximumFractionDigits: 2 }) + ' กก.'
        });
      });
    });
    const dispSh = ensureImsFgDispatchesSheet_(ss);
    const dispVals = dispSh.getDataRange().getValues();
    const dispHdr = dispVals.length > 0 ? dispVals[0] : [];
    const invRows = readSheetRecords('inventory_valuation');
    const saleRows = readSheetRecords('sales_allocations');

    const invByJob = {};
    invRows.forEach(function(iv) {
      const k = String(iv.job_no || '').trim();
      if (k) invByJob[k] = iv;
    });
    const salesByJob = {};
    saleRows.forEach(function(sl) {
      if (sl.status === 'Cancelled') return;
      const k = String(sl.job_no || '').trim();
      if (!k) return;
      if (!salesByJob[k]) salesByJob[k] = [];
      salesByJob[k].push(sl);
    });

    const fgDispatches = dispVals.length > 1 ? dispVals.slice(1).map(function(r) {
      const o = {};
      dispHdr.forEach(function(h, idx) { o[String(h)] = serVal_(r[idx]); });
      const jNo = String(o.job_no || '').trim();
      const iv = jNo ? invByJob[jNo] : null;
      const slList = jNo && salesByJob[jNo] ? salesByJob[jNo] : [];
      o.inv_remaining_rolls = iv ? toSafeNumber(iv.remaining_rolls_qty, 2) : null;
      o.inv_cost_per_roll = iv ? toSafeNumber(iv.cost_per_roll_thb, 4) : 0;
      o.suggested_invoice_no = slList.length > 0 ? String(slList[slList.length - 1].invoice_no || '') : '';
      o.suggested_alloc_id = slList.length > 0 ? String(slList[slList.length - 1].alloc_id || '') : '';
      return o;
    }).reverse() : [];

    const pkgSh = ensureImsPackagingIssuesSheet_(ss);
    const pkgVals = pkgSh.getDataRange().getValues();
    const pkgHdr = pkgVals.length > 0 ? pkgVals[0] : [];
    const imsPackagingIssues = (pkgVals.length > 1 ? pkgVals.slice(1).map(function(r) {
      const o = {};
      pkgHdr.forEach(function(h, idx) { o[String(h)] = serVal_(r[idx]); });
      return o;
    }).reverse() : []).concat(legacyPkgFromMat);

    const revSh = ensureImsReversalEventsSheet_(ss);
    const revVals = revSh.getDataRange().getValues();
    const revHdr = revVals.length > 0 ? revVals[0] : [];
    const imsReversals = revVals.length > 1 ? revVals.slice(1).map(function(r) {
      const o = {};
      revHdr.forEach(function(h, idx) { o[String(h)] = serVal_(r[idx]); });
      return o;
    }).reverse() : [];

    return {
      status: 'success',
      success: true,
      imsIssues: imsIssues.slice(0, 500),
      prodBatches: prodBatches.slice(0, 500),
      fgJumboFeed: fgJumboFeed.slice(0, 500),
      fgDispatches: fgDispatches.slice(0, 500),
      imsPackagingIssues: imsPackagingIssues.slice(0, 500),
      imsReversals: imsReversals.slice(0, 500)
    };
  }

  if (action === 'MARK_IMS_ISSUE_EXPRESS_DONE') {
    const issueId = String(payload.issue_id || '').trim();
    const expressDocNo = String(payload.express_doc_no || '').trim();
    const unitCost = Number(payload.unit_cost_thb || 0);
    const addToMatIssues = payload.also_add_to_material_issues !== false;
    if (!issueId) throw new Error('กรุณาระบุ issue_id');
    if (!expressDocNo) throw new Error('กรุณาระบุเลขที่เอกสาร Express');

    const ss = getSpreadsheet();
    const sh = ss.getSheetByName('ims_material_issues');
    if (!sh) throw new Error('ไม่พบชีต ims_material_issues');
    const vals = sh.getDataRange().getValues();
    const hdr = vals[0];
    const idxId = hdr.indexOf('issue_id');
    const idxStatus = hdr.indexOf('express_status');
    const idxDoc = hdr.indexOf('express_doc_no');
    let matchedRow = null;
    for (let r = 1; r < vals.length; r++) {
      if (String(vals[r][idxId]) === issueId) {
        sh.getRange(r + 1, idxStatus + 1).setValue('ตัด Express แล้ว');
        sh.getRange(r + 1, idxDoc + 1).setValue(expressDocNo);
        matchedRow = {};
        hdr.forEach(function(h, c) { matchedRow[h] = vals[r][c]; });
        matchedRow.express_status = 'ตัด Express แล้ว';
        matchedRow.express_doc_no = expressDocNo;
        break;
      }
    }
    if (!matchedRow) throw new Error('ไม่พบรายการใบแจ้งเบิก: ' + issueId);

    if (addToMatIssues) {
      const matRows = readSheetRecords('material_issues');
      const alreadyExists = matRows.some(function(m) {
        return String(m.issue_id) === issueId || (String(m.express_doc_no) === expressDocNo && String(m.material_code) === String(matchedRow.material_code));
      });
      if (!alreadyExists) {
        const qtyKg = Number(matchedRow.qty_kg || 0);
        matRows.push({
          issue_id: issueId,
          express_doc_no: expressDocNo,
          issue_date: String(matchedRow.issue_date || ''),
          shift_code: 'SHIFT-A',
          material_code: String(matchedRow.material_code || ''),
          material_name: String(matchedRow.material_name || '') + (matchedRow.lot_no ? ' (Lot ' + matchedRow.lot_no + ')' : ''),
          issued_qty_kg: qtyKg,
          used_mixing_qty_kg: 0,
          remaining_unmixed_kg: qtyKg,
          unit_cost_thb: unitCost,
          total_cost_thb: Number((qtyKg * unitCost).toFixed(2)),
          fifo_status: 'Available',
          status: 'Active'
        });
        writeSheetRecords('material_issues', matRows);
      }
    }

    try {
      appendAuditLog('IMS_BRIDGE', issueId, 'MARK_EXPRESS_DONE', 'รอตัด Express', 'ตัด Express แล้ว', actorName, actorRole, 'ตัด Express เลขที่ ' + expressDocNo, { unit_cost_thb: unitCost });
    } catch (ignoreAudit) {}

    return {
      status: 'success',
      success: true,
      item: matchedRow,
      data: { material_issues: readSheetRecords('material_issues') },
      message: 'บันทึกตัด Express เลขที่ ' + expressDocNo + ' และตั้งยอด FIFO (Available) เรียบร้อยแล้ว'
    };
  }

  if (action === 'POST_PROD_COSTING_BATCH') {
    const batchId = String(payload.batch_id || '').trim();
    if (!batchId) throw new Error('กรุณาระบุ batch_id');
    const ss = getSpreadsheet();
    const sh = ensureCostingBridgeSheet_(ss);
    const vals = sh.getDataRange().getValues();
    const hdr = vals[0];
    const idxBatch = hdr.indexOf('batch_id');
    const idxPayload = hdr.indexOf('payload_json');
    const idxStatus = hdr.indexOf('status');
    let rowIndex = -1;
    let rawJson = '';
    let currentStatus = '';
    for (let r = 1; r < vals.length; r++) {
      if (String(vals[r][idxBatch]) === batchId) {
        rowIndex = r + 1;
        rawJson = String(vals[r][idxPayload] || '{}');
        currentStatus = String(vals[r][idxStatus] || '');
        break;
      }
    }
    if (rowIndex < 0) throw new Error('ไม่พบ Batch ID: ' + batchId);
    if (currentStatus === 'Posted' || currentStatus === 'Costed & Posted') {
      return { status: 'success', success: true, duplicate: true, status_label: currentStatus, message: 'Batch ' + batchId + ' ผ่านการคิดต้นทุนและปิดคิวแล้ว' };
    }

    const parsed = JSON.parse(rawJson || '{}');
    const mixings = Array.isArray(parsed.mixings) ? parsed.mixings : [];
    const jumbos = Array.isArray(parsed.jumbos) ? parsed.jumbos : [];
    const rewinds = Array.isArray(parsed.rewinds) ? parsed.rewinds : [];
    const quality = Array.isArray(parsed.quality) ? parsed.quality : [];

    // Normalize JumboLOT across all production payloads and run Mass Balance + FIFO pre-checks
    const normMixings = mixings.map(function(m, idx) {
      return {
        mix_run_id: String(m.MixRunID || m.mix_run_id || (batchId + '-MIX-' + idx)),
        operational_date: String(m.MixingDate || parsed.periodDate || '').slice(0, 10),
        shift_code: String(m.Shift || 'SHIFT-A'),
        formula_type: String(m.FormulaCode || m.Formula || 'HAND'),
        mic: String(m.Micron || ''),
        total_batch_kg: toSafeNumber(m.TotalBatchKg || 0, 4),
        recorded_by: String(m.RecordedBy || parsed.sentBy || actorName),
        components_json: String(m.GradeDetailsJson || m.ComponentsJson || '[]')
      };
    });

    const normJumbos = jumbos.map(function(j, idx) {
      const lotId = String(j.JumboLOT || j.JumboLotNo || j.LotNo || (batchId + '-JMB-' + idx)).trim();
      return {
        jumbo_lot_id: lotId,
        prod_run_id: String(j.JumboID || j.ProdRunID || batchId),
        operational_date: String(j.ProductionDate || parsed.periodDate || '').slice(0, 10),
        shift_code: String(j.Shift || 'SHIFT-A'),
        formula_type: String(j.Formula || 'HAND'),
        spec_desc: String(j.Specification || j.ProductName || j.ItemName || j.Spec || ''),
        mic: String(j.Micron || ''),
        width_spec: String(j.WidthMm || ''),
        weight_kg: toSafeNumber(j.ActualWeightKg || j.NetWeightKg || 0, 4),
        so_no: String(j.SONumber || ''),
        job_no: String(j.JobNo || ''),
        customer_name: String(j.CustomerName || '')
      };
    });

    const normRewinds = rewinds.map(function(rw, idx) {
      const rolls = toSafeNumber(rw.GoodQty || rw.OutputRolls || 0, 2);
      const totalKg = toSafeNumber(rw.ActualWeightKG || rw.OutputWeightKg || 0, 4);
      const perRoll = rolls > 0 ? toSafeNumber(totalKg / rolls, 4) : 0;
      return {
        rewind_run_id: String(rw.EntryID || rw.RewindID || (batchId + '-REW-' + idx)),
        rewind_date: String(rw.ProductionDate || parsed.periodDate || '').slice(0, 10),
        shift_code: String(rw.Shift || 'SHIFT-A'),
        jumbo_lot_id: String(rw.JumboLOT || rw.JumboLotNo || rw.LotNo || rw.LOTNo || '').trim(),
        so_no: String(rw.SONumber || ''),
        job_no: String(rw.JobNo || ''),
        customer_name: String(rw.CustomerName || ''),
        product_code: String(rw.ItemCode || rw.ProductCode || ''),
        product_name: String(rw.ItemName || rw.ProductName || ''),
        rolls_qty: rolls,
        net_kg_per_roll: perRoll,
        total_net_kg: totalKg
      };
    });

    const totalMixKg = normMixings.reduce(function(acc, x) { return acc + x.total_batch_kg; }, 0);
    const totalJumboKg = normJumbos.reduce(function(acc, x) { return acc + x.weight_kg; }, 0);
    const totalRewindKg = normRewinds.reduce(function(acc, x) { return acc + x.total_net_kg; }, 0);
    const totalRewindRolls = normRewinds.reduce(function(acc, x) { return acc + x.rolls_qty; }, 0);
    const totalOffSpecKg = quality.reduce(function(acc, q) { return acc + toSafeNumber(q.WeightKg || q.ScrapKg || q.OffSpecKg || 0, 4); }, 0);

    // Check available priced FIFO resin in material_issues & Active WIP Pool in mixing_runs (Menu 3)
    const matIssues = readSheetRecords('material_issues');
    let pricedFifoKg = 0;
    matIssues.forEach(function(m) {
      if (m.status !== 'Cancelled' && toSafeNumber(m.remaining_unmixed_kg, 4) > 0.0001 && toSafeNumber(m.unit_cost_thb, 4) > 0) {
        pricedFifoKg += toSafeNumber(m.remaining_unmixed_kg, 4);
      }
    });

    const mixingRunsAll = readSheetRecords('mixing_runs');
    let wipPoolAvailableKg = 0;
    let wipPoolMachineKg = 0;
    let wipPoolHandKg = 0;
    mixingRunsAll.forEach(function(mr) {
      if (mr.status === 'Active') {
        const rem = toSafeNumber(mr.remaining_wip_carry_out_kg, 4);
        if (rem > 0) {
          wipPoolAvailableKg += rem;
          if (getWipTankGroup_(mr.formula_type) === 'MACHINE') wipPoolMachineKg += rem;
          else wipPoolHandKg += rem;
        }
      }
    });

    const warnings = [];
    if (totalJumboKg > 0 && wipPoolAvailableKg < totalJumboKg) {
      warnings.push('ยอดเม็ดผสมคงเหลือในถังพัก WIP เมนู 3 (' + wipPoolAvailableKg.toFixed(2) + ' กก.) น้อยกว่าน้ำหนักจัมโบ้รายวันใน Batch (' + totalJumboKg.toFixed(2) + ' กก.) กรุณาบันทึกและอนุมัติผสมเม็ดที่เมนู 3 ก่อนดึงจัมโบ้เข้าเมนู 4');
    }
    if (totalJumboKg > 0 && (totalRewindKg + totalOffSpecKg) > (totalJumboKg + 0.5)) {
      warnings.push('ยอดกรอ FG + ของเสีย (' + (totalRewindKg + totalOffSpecKg).toFixed(2) + ' กก.) เกินน้ำหนักจัมโบ้ใน Batch (' + totalJumboKg.toFixed(2) + ' กก.) กรุณาตรวจ Mass Balance');
    }
    const missingJumboRef = normRewinds.filter(function(r) { return !r.jumbo_lot_id; }).length;
    if (missingJumboRef > 0) {
      warnings.push('มีรายการกรอ FG จำนวน ' + missingJumboRef + ' รายการที่ยังไม่ระบุเลขล็อตจัมโบ้ (JumboLOT)');
    }

    // Move status from Pending -> In Review (never blind-post with 0 THB cost!)
    const nextStatus = (currentStatus === 'In Review') ? 'In Review' : 'Pending Costing';
    if (idxStatus >= 0 && currentStatus !== nextStatus) {
      sh.getRange(rowIndex, idxStatus + 1).setValue(nextStatus);
    }

    try {
      appendAuditLog('COSTING_BRIDGE', batchId, 'STAGE_PENDING_COSTING', currentStatus, nextStatus, actorName, actorRole, 'เปิดตรวจคิว Pending Costing (ป้องกันการ Post ต้นทุน 0 บาท)', {
        mixings: normMixings.length,
        jumbos: normJumbos.length,
        rewinds: normRewinds.length,
        warnings_count: warnings.length
      });
    } catch (ignoreAudit) {}

    return {
      status: 'success',
      success: true,
      staged_only: true,
      batch_id: batchId,
      batch_status: nextStatus,
      summary: {
        mixings_count: normMixings.length,
        mixings_kg: toSafeNumber(totalMixKg, 2),
        jumbos_count: normJumbos.length,
        jumbos_kg: toSafeNumber(totalJumboKg, 2),
        rewinds_count: normRewinds.length,
        rewinds_rolls: toSafeNumber(totalRewindRolls, 2),
        rewinds_kg: toSafeNumber(totalRewindKg, 2),
        off_spec_kg: toSafeNumber(totalOffSpecKg, 2),
        priced_fifo_available_kg: toSafeNumber(pricedFifoKg, 2),
        wip_pool_available_kg: toSafeNumber(wipPoolAvailableKg, 2),
        wip_pool_machine_kg: toSafeNumber(wipPoolMachineKg, 2),
        wip_pool_hand_kg: toSafeNumber(wipPoolHandKg, 2)
      },
      warnings: warnings,
      prefill: {
        mixings: normMixings,
        jumbos: normJumbos,
        rewinds: normRewinds
      },
      message: 'ตรวจสอบคิว ' + batchId + ' พร้อมดึงเข้าเมนูคำนวณต้นทุนจริง (เมนู 3 / 4 / 6) แล้ว — ระบบระงับการ Post ตรงด้วยต้นทุน 0 บาทเพื่อรักษา Mass Balance'
    };
  }

  if (action === 'AUTO_COST_PROD_BATCH') {
    const batchId = String(payload.batch_id || '').trim();
    const runMode = String(payload.mode || 'PREVIEW').trim().toUpperCase(); // 'PREVIEW' | 'EXECUTE'
    if (!batchId) throw new Error('กรุณาระบุ batch_id');
    if (runMode === 'EXECUTE') {
      ensurePeriodOpen();
    }

    const ss = getSpreadsheet();
    const sh = ensureCostingBridgeSheet_(ss);
    const vals = sh.getDataRange().getValues();
    const hdr = vals[0];
    const idxBatch = hdr.indexOf('batch_id');
    const idxPayload = hdr.indexOf('payload_json');
    const idxStatus = hdr.indexOf('status');

    let rowIndex = -1;
    let rawJson = '';
    let currentStatus = '';
    for (let r = 1; r < vals.length; r++) {
      if (String(vals[r][idxBatch]) === batchId) {
        rowIndex = r + 1;
        rawJson = String(vals[r][idxPayload] || '{}');
        currentStatus = String(vals[r][idxStatus] || '');
        break;
      }
    }
    if (rowIndex < 0) throw new Error('ไม่พบ Batch ID: ' + batchId);
    if (currentStatus === 'Posted' || currentStatus === 'Costed & Posted') {
      return {
        status: 'success',
        success: true,
        duplicate: true,
        mode: runMode,
        batch_id: batchId,
        message: 'Batch ' + batchId + ' คำนวณต้นทุนและปิดคิวแล้ว'
      };
    }

    const parsed = JSON.parse(rawJson || '{}');
    const mixings = Array.isArray(parsed.mixings) ? parsed.mixings : [];
    const jumbos = Array.isArray(parsed.jumbos) ? parsed.jumbos : [];
    const rewinds = Array.isArray(parsed.rewinds) ? parsed.rewinds : [];
    const quality = Array.isArray(parsed.quality) ? parsed.quality : [];

    const settings = readSheetRecords('system_settings');
    let regrindUnitCost = 0;
    for (let s = 0; s < settings.length; s++) {
      const k = String(settings[s].setting_key || '').toLowerCase();
      if (k === 'regrind_unit_cost' || k === 'regrind_cost_per_kg') {
        regrindUnitCost = toSafeNumber(settings[s].setting_value, 4);
      }
    }
    const convRateJumboRewind = toSafeNumber(getConversionRateFromSettings('JUMBO_REWIND', false, settings), 4);

    // Clone material_issues for dry-run / commit FIFO allocation (Pure Express-Price FIFO)
    const matIssues = readSheetRecords('material_issues').map(function(m) {
      return Object.assign({}, m);
    });

    const blockingErrors = [];
    const resinBreakdown = [];
    const newMixingRuns = [];
    let totalResinKg = 0;
    let totalResinCostThb = 0;

    function normGradeKey_(code, name) {
      return String(code || name || '').trim().toUpperCase();
    }

    function matchMaterialIssue_(issue, codeKey, nameKey) {
      const mCode = String(issue.material_code || '').trim().toUpperCase();
      const mName = String(issue.material_name || '').trim().toUpperCase();
      if (codeKey && (mCode === codeKey || mCode.indexOf(codeKey) >= 0 || codeKey.indexOf(mCode) >= 0 && mCode.length >= 3)) return true;
      if (nameKey && (mName === nameKey || mName.indexOf(nameKey) >= 0)) return true;
      return false;
    }

    // Step 1: Allocate Mixing Runs against Priced Express FIFO (material_issues)
    for (let mi = 0; mi < mixings.length; mi++) {
      const m = mixings[mi] || {};
      const mixRunId = String(m.MixRunID || m.mix_run_id || (batchId + '-MIX-' + (mi + 1))).trim();
      const opDate = String(m.MixingDate || parsed.periodDate || getThaiTodayDateString()).slice(0, 10);
      const shiftCode = String(m.Shift || 'SHIFT-A').trim();
      const formulaType = String(m.FormulaCode || m.TankCode || m.Formula || 'HAND').trim();
      const micVal = String(m.Micron || '').trim();

      let compList = [];
      const rawComp = m.GradeDetailsJson || m.ComponentsJson || m.components_json || '[]';
      try {
        compList = typeof rawComp === 'string' ? JSON.parse(rawComp || '[]') : (Array.isArray(rawComp) ? rawComp : []);
      } catch (eComp) {
        compList = [];
      }

      let runKg = 0;
      let runCost = 0;
      let runRegrindKg = 0;
      let bags7420 = 0, bags3518 = 0, bags3812 = 0, kgGlue = 0;
      const runComponentsOut = [];

      for (let ci = 0; ci < compList.length; ci++) {
        const comp = compList[ci] || {};
        const reqKg = toSafeNumber(comp.kg || comp.weight_kg || comp.qty_kg || 0, 4);
        if (reqKg <= 0) continue;
        const cCode = String(comp.code || comp.material_code || comp.grade || '').trim();
        const cName = String(comp.name || comp.material_name || cCode).trim();
        const codeKey = normGradeKey_(cCode, cName);
        const nameKey = normGradeKey_(cName, cCode);
        const isRegrind = Boolean(comp.isRegrind) || codeKey.indexOf('REGRIND') >= 0 || nameKey.indexOf('เม็ดบด') >= 0;

        if (isRegrind) {
          const rgCost = toSafeNumber(reqKg * regrindUnitCost, 2);
          runKg += reqKg;
          runCost += rgCost;
          runRegrindKg += reqKg;
          totalResinKg += reqKg;
          totalResinCostThb += rgCost;
          runComponentsOut.push({
            material_code: cCode || 'REGRIND',
            material_name: cName || 'เม็ดบดหน้าเครื่อง',
            kg: reqKg,
            unit_cost_thb: regrindUnitCost,
            cost_thb: rgCost,
            is_regrind: true
          });
          resinBreakdown.push({
            mix_run_id: mixRunId,
            material_code: cCode || 'REGRIND',
            material_name: cName || 'เม็ดบดหน้าเครื่อง',
            req_kg: reqKg,
            allocated_kg: reqKg,
            unit_cost_thb: regrindUnitCost,
            cost_thb: rgCost,
            source: 'REGRIND'
          });
          continue;
        }

        let needKg = reqKg;
        let allocKg = 0;
        let allocCost = 0;
        const lotsUsed = [];

        for (let k = 0; k < matIssues.length && needKg > 0.0001; k++) {
          const iss = matIssues[k];
          if (iss.status === 'Cancelled') continue;
          const remKg = toSafeNumber(iss.remaining_unmixed_kg, 4);
          const uCost = toSafeNumber(iss.unit_cost_thb, 4);
          if (remKg <= 0.0001 || uCost <= 0) continue;
          if (!matchMaterialIssue_(iss, codeKey, nameKey)) continue;

          const take = Math.min(remKg, needKg);
          const lineCost = toSafeNumber(take * uCost, 4);
          iss.used_mixing_qty_kg = toSafeNumber(toSafeNumber(iss.used_mixing_qty_kg, 4) + take, 4);
          iss.remaining_unmixed_kg = toSafeNumber(Math.max(0, remKg - take), 4);
          iss.fifo_status = iss.remaining_unmixed_kg <= 0.0001 ? 'Fully Used' : 'Partially Used';

          needKg = toSafeNumber(needKg - take, 4);
          allocKg = toSafeNumber(allocKg + take, 4);
          allocCost = toSafeNumber(allocCost + lineCost, 4);
          lotsUsed.push({ issue_id: iss.issue_id, take_kg: take, unit_cost_thb: uCost });
        }

        if (needKg > 0.01) {
          blockingErrors.push('เม็ดพลาสติก ' + (cCode || cName) + ' (' + cName + ') มีสต็อก Express FIFO ที่มีราคาไม่พอ ขาดอีก ' + needKg.toFixed(2) + ' กก. (กรุณานำเข้าใบเบิก/รับเม็ดจาก Express ในเมนู 2 ก่อน)');
        }

        const avgCost = allocKg > 0 ? toSafeNumber(allocCost / allocKg, 4) : 0;
        runKg = toSafeNumber(runKg + allocKg, 4);
        runCost = toSafeNumber(runCost + allocCost, 2);
        totalResinKg = toSafeNumber(totalResinKg + allocKg, 4);
        totalResinCostThb = toSafeNumber(totalResinCostThb + allocCost, 2);

        if (codeKey.indexOf('7420') >= 0) bags7420 += toSafeNumber(allocKg / 25, 2);
        else if (codeKey.indexOf('3518') >= 0) bags3518 += toSafeNumber(allocKg / 25, 2);
        else if (codeKey.indexOf('3812') >= 0) bags3812 += toSafeNumber(allocKg / 25, 2);
        else if (codeKey.indexOf('GLUE') >= 0 || nameKey.indexOf('กาว') >= 0) kgGlue += allocKg;

        runComponentsOut.push({
          material_code: cCode,
          material_name: cName,
          kg: allocKg,
          unit_cost_thb: avgCost,
          cost_thb: toSafeNumber(allocCost, 2),
          lots: lotsUsed
        });
        resinBreakdown.push({
          mix_run_id: mixRunId,
          material_code: cCode,
          material_name: cName,
          req_kg: reqKg,
          allocated_kg: allocKg,
          short_kg: needKg > 0.01 ? needKg : 0,
          unit_cost_thb: avgCost,
          cost_thb: toSafeNumber(allocCost, 2),
          source: 'EXPRESS_FIFO'
        });
      }

      const poolUnitCost = runKg > 0 ? toSafeNumber(runCost / runKg, 4) : 0;
      newMixingRuns.push({
        mixing_run_id: mixRunId,
        operational_date: opDate,
        shift_code: shiftCode,
        shift_window: shiftCode,
        formula_type: formulaType,
        mic: micVal,
        bags_7420A: toSafeNumber(bags7420, 2),
        bags_3518: toSafeNumber(bags3518, 2),
        bags_3812: toSafeNumber(bags3812, 2),
        kg_glue: toSafeNumber(kgGlue, 2),
        prev_wip_carry_in_kg: 0,
        prev_wip_cost_thb: 0,
        fresh_mixed_bags: toSafeNumber((runKg - runRegrindKg - kgGlue) / 25, 2),
        fresh_mixed_kg: toSafeNumber(runKg, 4),
        fresh_mixed_cost_thb: toSafeNumber(runCost, 2),
        total_pool_available_kg: toSafeNumber(runKg, 4),
        used_in_production_kg: 0,
        remaining_wip_carry_out_kg: toSafeNumber(runKg, 4),
        pool_unit_cost_per_kg: poolUnitCost,
        recorded_by: String(m.RecordedBy || parsed.sentBy || actorName) + ' (Auto V8.34)',
        status: 'Active',
        kg_regrind: toSafeNumber(runRegrindKg, 4),
        components_json: JSON.stringify(runComponentsOut)
      });
    }

    // Blended resin unit cost per kg across this batch (or fallback to existing Active WIP pool if batch has no mixings)
    let blendedResinUnitCost = totalResinKg > 0 ? toSafeNumber(totalResinCostThb / totalResinKg, 4) : 0;
    if (blendedResinUnitCost <= 0 && jumbos.length > 0) {
      const existingMixes = readSheetRecords('mixing_runs');
      let wipKgSum = 0, wipCostSum = 0;
      for (let em = 0; em < existingMixes.length; em++) {
        if (existingMixes[em].status === 'Active' && toSafeNumber(existingMixes[em].remaining_wip_carry_out_kg, 4) > 0) {
          const rKg = toSafeNumber(existingMixes[em].remaining_wip_carry_out_kg, 4);
          wipKgSum += rKg;
          wipCostSum += rKg * toSafeNumber(existingMixes[em].pool_unit_cost_per_kg, 4);
        }
      }
      if (wipKgSum > 0) {
        blendedResinUnitCost = toSafeNumber(wipCostSum / wipKgSum, 4);
      } else {
        blockingErrors.push('ไม่พบต้นทุนเม็ดผสมใน Batch นี้ และไม่มีเม็ดผสม WIP คงเหลือในเมนู 3');
      }
    }

    // Step 2: Cost Jumbo Rolls (absorbing scrap into good Jumbo output weight)
    const jumbosPreview = [];
    const newProdRuns = [];
    const newJumboRolls = [];
    const jumboCostMap = {};
    let totalJumboGoodKg = 0;
    let totalJumboScrapKg = 0;

    for (let ji = 0; ji < jumbos.length; ji++) {
      const j = jumbos[ji] || {};
      const lotId = String(j.JumboLOT || j.JumboLotNo || j.LotNo || (batchId + '-JMB-' + (ji + 1))).trim();
      const prodRunId = String(j.JumboID || j.ProdRunID || (batchId + '-PR-' + (ji + 1))).trim();
      const opDate = String(j.ProductionDate || parsed.periodDate || getThaiTodayDateString()).slice(0, 10);
      const shiftCode = String(j.Shift || 'SHIFT-A').trim();
      const formulaType = String(j.Formula || 'HAND').trim();
      const micVal = String(j.Micron || '').trim();
      const widthVal = String(j.WidthMm || '').trim();
      const goodKg = toSafeNumber(j.ActualWeightKg || j.NetWeightKg || 0, 4);
      const scrapKg = toSafeNumber(j.ScrapKg || 0, 4);
      const totalInputKg = toSafeNumber(goodKg + scrapKg, 4);
      const inputCostThb = toSafeNumber(totalInputKg * blendedResinUnitCost, 2);
      const jumboUnitCost = goodKg > 0 ? toSafeNumber(inputCostThb / goodKg, 4) : 0;

      totalJumboGoodKg = toSafeNumber(totalJumboGoodKg + goodKg, 4);
      totalJumboScrapKg = toSafeNumber(totalJumboScrapKg + scrapKg, 4);

      // Deduct consumed input from newMixingRuns WIP pool
      let toDeductWip = totalInputKg;
      for (let nm = 0; nm < newMixingRuns.length && toDeductWip > 0.0001; nm++) {
        const rem = toSafeNumber(newMixingRuns[nm].remaining_wip_carry_out_kg, 4);
        if (rem <= 0) continue;
        const used = Math.min(rem, toDeductWip);
        newMixingRuns[nm].used_in_production_kg = toSafeNumber(newMixingRuns[nm].used_in_production_kg + used, 4);
        newMixingRuns[nm].remaining_wip_carry_out_kg = toSafeNumber(Math.max(0, rem - used), 4);
        toDeductWip = toSafeNumber(toDeductWip - used, 4);
      }

      const jumboRec = {
        jumbo_lot_id: lotId,
        prod_run_id: prodRunId,
        operational_date: opDate,
        shift_code: shiftCode,
        formula_type: formulaType,
        mic: micVal,
        width_spec: widthVal,
        initial_weight_kg: goodKg,
        used_weight_kg: 0,
        remaining_weight_kg: goodKg,
        unit_cost_per_kg: jumboUnitCost,
        total_initial_cost_thb: inputCostThb,
        status: 'Available'
      };
      newJumboRolls.push(jumboRec);
      jumboCostMap[lotId] = jumboRec;

      newProdRuns.push({
        prod_run_id: prodRunId,
        operational_date: opDate,
        shift_code: shiftCode,
        pathway_type: 'JUMBO_REWIND',
        formula_type: formulaType,
        mic: micVal,
        width_spec: widthVal,
        good_output_kg: goodKg,
        scrap_weight_kg: scrapKg,
        total_resin_consumed_kg: totalInputKg,
        wip_unit_cost_used: blendedResinUnitCost,
        total_film_cost_thb: inputCostThb,
        unit_cost_after_scrap: jumboUnitCost,
        jumbo_lot_id: lotId,
        recorded_by: actorName + ' (Auto V8.34)',
        status: 'Active'
      });

      jumbosPreview.push({
        jumbo_lot_id: lotId,
        good_kg: goodKg,
        scrap_kg: scrapKg,
        total_input_kg: totalInputKg,
        total_cost_thb: inputCostThb,
        unit_cost_per_kg: jumboUnitCost
      });
    }

    // Step 3: Load IMS Packaging Issues (ims_packaging_issues sheet) for Packaging Cost lookup by job_no / so_no
    const pkgCostByJob = {};
    const pkgCostBySo = {};
    try {
      const pkgSh = ss ? ss.getSheetByName('ims_packaging_issues') : null;
      if (pkgSh && pkgSh.getLastRow() > 1) {
        const pVals = pkgSh.getDataRange().getValues();
        const pHdr = pVals[0].map(function(h) { return String(h || '').trim().toLowerCase(); });
        const iJob = pHdr.indexOf('job_no');
        const iSo = pHdr.indexOf('so_no');
        const iQty = pHdr.indexOf('qty');
        const iUcost = pHdr.indexOf('unit_cost_thb');
        const iTotal = pHdr.indexOf('total_cost_thb');
        for (let pr = 1; pr < pVals.length; pr++) {
          const row = pVals[pr];
          const jKey = iJob >= 0 ? String(row[iJob] || '').trim().toUpperCase() : '';
          const sKey = iSo >= 0 ? String(row[iSo] || '').trim().toUpperCase() : '';
          const lineAmt = (iTotal >= 0 && toSafeNumber(row[iTotal], 2) > 0)
            ? toSafeNumber(row[iTotal], 2)
            : toSafeNumber(toSafeNumber(iQty >= 0 ? row[iQty] : 0, 4) * toSafeNumber(iUcost >= 0 ? row[iUcost] : 0, 4), 2);
          if (lineAmt <= 0) continue;
          if (jKey) pkgCostByJob[jKey] = toSafeNumber((pkgCostByJob[jKey] || 0) + lineAmt, 2);
          if (sKey) pkgCostBySo[sKey] = toSafeNumber((pkgCostBySo[sKey] || 0) + lineAmt, 2);
        }
      }
    } catch (ignorePkgSh) {}

    // Step 4: Cost Rewinds -> FG Jobs & Inventory Valuation
    // Supports BOTH:
    //   (a) Multi-Jumbo splits inside a single Rewind entry (JumboSplitsJson)
    //   (b) Multiple Rewind rows belonging to the SAME job_no (aggregates into 1 JOB row,
    //       charging packaging cost ONCE per job_no — never double-counting!).
    const jobsPreview = [];
    const newRewindRuns = [];
    const newJobs = [];
    const newInvVal = [];
    const existingJumbos = readSheetRecords('jumbo_rolls');
    const jobAggMap = {};
    const jobAggOrder = [];

    function deductJumboAndCost_(lotId, kgUsed) {
      let unitCost = 0;
      let fType = 'HAND';
      let fMic = '';
      if (jumboCostMap[lotId]) {
        unitCost = jumboCostMap[lotId].unit_cost_per_kg;
        fType = jumboCostMap[lotId].formula_type || 'HAND';
        fMic = jumboCostMap[lotId].mic || '';
        jumboCostMap[lotId].used_weight_kg = toSafeNumber(jumboCostMap[lotId].used_weight_kg + kgUsed, 4);
        jumboCostMap[lotId].remaining_weight_kg = toSafeNumber(Math.max(0, jumboCostMap[lotId].initial_weight_kg - jumboCostMap[lotId].used_weight_kg), 4);
        jumboCostMap[lotId].status = jumboCostMap[lotId].remaining_weight_kg <= 0.01 ? 'Depleted' : 'Available';
      } else {
        for (let ej = 0; ej < existingJumbos.length; ej++) {
          if (String(existingJumbos[ej].jumbo_lot_id || '').trim() === lotId) {
            unitCost = toSafeNumber(existingJumbos[ej].unit_cost_per_kg, 4);
            fType = existingJumbos[ej].formula_type || 'HAND';
            fMic = existingJumbos[ej].mic || '';
            existingJumbos[ej].used_weight_kg = toSafeNumber(toSafeNumber(existingJumbos[ej].used_weight_kg, 4) + kgUsed, 4);
            existingJumbos[ej].remaining_weight_kg = toSafeNumber(Math.max(0, toSafeNumber(existingJumbos[ej].remaining_weight_kg, 4) - kgUsed), 4);
            existingJumbos[ej].status = existingJumbos[ej].remaining_weight_kg <= 0.01 ? 'Depleted' : 'Available';
            break;
          }
        }
        if (unitCost <= 0) unitCost = blendedResinUnitCost;
      }
      return { filmCost: toSafeNumber(kgUsed * unitCost, 2), formulaType: fType, mic: fMic };
    }

    for (let ri = 0; ri < rewinds.length; ri++) {
      const rw = rewinds[ri] || {};
      const rewindId = String(rw.EntryID || rw.RewindID || (batchId + '-REW-' + (ri + 1))).trim();
      const opDate = String(rw.ProductionDate || parsed.periodDate || getThaiTodayDateString()).slice(0, 10);
      const shiftCode = String(rw.Shift || 'SHIFT-A').trim();
      const jumboLotId = String(rw.JumboLOT || rw.JumboLotNo || rw.LotNo || rw.LOTNo || '').trim();
      const jobNo = String(rw.JobNo || rw.SONumber || (batchId + '-JOB-' + (ri + 1))).trim();
      const soNo = String(rw.SONumber || '').trim();
      const custName = String(rw.CustomerName || '-').trim();
      const prodCode = String(rw.ItemCode || rw.ProductCode || '-').trim();
      const prodDesc = String(rw.ItemName || rw.ProductName || '-').trim();
      const rollsQty = toSafeNumber(rw.GoodQty || rw.OutputRolls || 0, 2);
      const totalNetKg = toSafeNumber(rw.ActualWeightKG || rw.OutputWeightKg || 0, 4);
      const netPerRoll = rollsQty > 0 ? toSafeNumber(totalNetKg / rollsQty, 4) : 0;

      // Support Multi-Jumbo splits (JumboSplitsJson) or single JumboLOT
      let splits = [];
      if (rw.JumboSplitsJson) {
        try {
          const parsedSp = typeof rw.JumboSplitsJson === 'string' ? JSON.parse(rw.JumboSplitsJson) : rw.JumboSplitsJson;
          if (Array.isArray(parsedSp)) {
            splits = parsedSp.filter(function(s) { return s && s.jumboLot && toSafeNumber(s.usedKg, 4) > 0; });
          }
        } catch (ignoreSp) {}
      }
      if (!splits.length) {
        splits = [{ jumboLot: jumboLotId, usedKg: totalNetKg }];
      }

      let rwFilmCost = 0;
      let rwFormula = 'HAND';
      let rwMic = '';
      const rwLotNames = [];
      for (let si = 0; si < splits.length; si++) {
        const spLot = String(splits[si].jumboLot || '').trim();
        const spKg = toSafeNumber(splits[si].usedKg, 4);
        const resJ = deductJumboAndCost_(spLot, spKg);
        rwFilmCost = toSafeNumber(rwFilmCost + resJ.filmCost, 2);
        if (si === 0) { rwFormula = resJ.formulaType; rwMic = resJ.mic; }
        if (spLot && rwLotNames.indexOf(spLot) < 0) rwLotNames.push(spLot);
      }

      newRewindRuns.push({
        rewind_run_id: rewindId,
        rewind_date: opDate,
        shift_code: shiftCode,
        process_mode: 'NORMAL_FG',
        jumbo_lot_id: rwLotNames.join(', ') || jumboLotId,
        job_no: jobNo,
        rolls_produced_qty: rollsQty,
        net_film_weight_per_roll_kg: netPerRoll,
        total_net_film_weight_kg: totalNetKg,
        allocated_film_cost_thb: rwFilmCost,
        recorded_by: actorName + ' (Auto V8.34)',
        status: 'Active'
      });

      const jobKey = jobNo.toUpperCase();
      if (!jobAggMap[jobKey]) {
        jobAggMap[jobKey] = {
          job_no: jobNo,
          so_no: soNo,
          job_date: opDate,
          customer_name: custName,
          product_code: prodCode,
          product_desc: prodDesc,
          formula_type: rwFormula,
          mic: rwMic,
          rolls_qty: 0,
          total_net_kg: 0,
          film_cost_thb: 0,
          jumbo_lots: []
        };
        jobAggOrder.push(jobKey);
      }
      const agg = jobAggMap[jobKey];
      agg.rolls_qty = toSafeNumber(agg.rolls_qty + rollsQty, 2);
      agg.total_net_kg = toSafeNumber(agg.total_net_kg + totalNetKg, 4);
      agg.film_cost_thb = toSafeNumber(agg.film_cost_thb + rwFilmCost, 2);
      rwLotNames.forEach(function(ln) { if (agg.jumbo_lots.indexOf(ln) < 0) agg.jumbo_lots.push(ln); });
    }

    // Build 1 consolidated JOB + Inventory Valuation row per unique job_no (packaging charged ONCE!)
    for (let gi = 0; gi < jobAggOrder.length; gi++) {
      const agg = jobAggMap[jobAggOrder[gi]];
      const jobNo = agg.job_no;
      const soNo = agg.so_no;
      const rollsQty = agg.rolls_qty;
      const totalNetKg = agg.total_net_kg;
      const netPerRoll = rollsQty > 0 ? toSafeNumber(totalNetKg / rollsQty, 4) : 0;
      const filmCostThb = agg.film_cost_thb;
      const pkgCostThb = toSafeNumber(
        pkgCostByJob[jobNo.toUpperCase()] || pkgCostBySo[soNo.toUpperCase()] || 0,
        2
      );
      const convCostThb = toSafeNumber(totalNetKg * convRateJumboRewind, 2);
      const totalJobCostThb = toSafeNumber(filmCostThb + pkgCostThb + convCostThb, 2);
      const costPerRoll = rollsQty > 0 ? toSafeNumber(totalJobCostThb / rollsQty, 4) : 0;
      const costPerKg = totalNetKg > 0 ? toSafeNumber(totalJobCostThb / totalNetKg, 4) : 0;
      const jumboLotRefStr = agg.jumbo_lots.join(', ');

      newJobs.push({
        job_no: jobNo,
        job_date: agg.job_date,
        customer_code: '-',
        customer_name: agg.customer_name,
        product_code: agg.product_code,
        product_desc: agg.product_desc,
        pathway_type: 'JUMBO_REWIND',
        formula_type: agg.formula_type,
        mic: agg.mic,
        film_spec: agg.product_desc,
        net_film_weight_per_roll_kg: netPerRoll,
        order_rolls_qty: rollsQty,
        produced_rolls_qty: rollsQty,
        total_net_film_weight_kg: totalNetKg,
        core_code: '-',
        core_qty_req: 0,
        core_unit_cost: 0,
        box_code: '-',
        box_qty_req: 0,
        box_unit_cost: 0,
        plug_code: '-',
        plug_qty_req: 0,
        plug_unit_cost: 0,
        packaging_cost_thb: pkgCostThb,
        packaging_ref_doc: soNo || jobNo,
        jumbo_lot_ref: jumboLotRefStr,
        film_cost_thb: filmCostThb,
        conversion_cost_thb: convCostThb,
        total_job_cost_thb: totalJobCostThb,
        cost_per_roll_thb: costPerRoll,
        cost_per_kg_thb: costPerKg,
        prod_status: 'Completed',
        costing_status: 'Calculated'
      });

      newInvVal.push({
        inv_id: 'INV-' + jobNo + '-' + (gi + 1),
        job_no: jobNo,
        product_code: agg.product_code,
        product_desc: agg.product_desc,
        customer_name: agg.customer_name,
        received_rolls_qty: rollsQty,
        sold_rolls_qty: 0,
        remaining_rolls_qty: rollsQty,
        unit_cost_per_roll: costPerRoll,
        remaining_inventory_value_thb: totalJobCostThb,
        last_updated: getThaiNowTimestamp()
      });

      jobsPreview.push({
        job_no: jobNo,
        so_no: soNo,
        customer_name: agg.customer_name,
        product_code: agg.product_code,
        product_desc: agg.product_desc,
        rolls_qty: rollsQty,
        total_net_kg: totalNetKg,
        jumbo_lot_id: jumboLotRefStr,
        film_cost_thb: filmCostThb,
        packaging_cost_thb: pkgCostThb,
        conversion_cost_thb: convCostThb,
        total_job_cost_thb: totalJobCostThb,
        cost_per_roll_thb: costPerRoll,
        cost_per_kg_thb: costPerKg
      });
    }

    const canExecute = blockingErrors.length === 0;
    const summaryObj = {
      mixings_count: newMixingRuns.length,
      total_resin_kg: toSafeNumber(totalResinKg, 2),
      total_resin_cost_thb: toSafeNumber(totalResinCostThb, 2),
      blended_resin_unit_cost: blendedResinUnitCost,
      jumbos_count: newJumboRolls.length,
      total_jumbo_good_kg: toSafeNumber(totalJumboGoodKg, 2),
      total_jumbo_scrap_kg: toSafeNumber(totalJumboScrapKg, 2),
      jobs_count: newJobs.length,
      conv_rate_used: convRateJumboRewind
    };

    if (runMode !== 'EXECUTE') {
      return {
        status: 'success',
        success: true,
        mode: 'PREVIEW',
        batch_id: batchId,
        can_execute: canExecute,
        blocking_errors: blockingErrors,
        summary: summaryObj,
        resin_breakdown: resinBreakdown,
        jumbos_preview: jumbosPreview,
        jobs_preview: jobsPreview,
        message: canExecute
          ? 'คำนวณจำลองต้นทุนจริงจากราคา Express FIFO เรียบร้อย พร้อมกดยืนยันบันทึกจริง'
          : 'พบรายการเม็ดพลาสติกที่ยังไม่มีสต็อก Express FIFO เพียงพอ (' + blockingErrors.length + ' รายการ)'
      };
    }

    if (!canExecute) {
      throw new Error('ไม่สามารถบันทึกต้นทุนอัตโนมัติได้: ' + blockingErrors.join(' | '));
    }

    // EXECUTE MODE: Commit atomically to sheets
    writeSheetRecords('material_issues', matIssues);

    const existingMixList = readSheetRecords('mixing_runs');
    writeSheetRecords('mixing_runs', existingMixList.concat(newMixingRuns));

    const existingProdList = readSheetRecords('production_runs');
    writeSheetRecords('production_runs', existingProdList.concat(newProdRuns));

    writeSheetRecords('jumbo_rolls', existingJumbos.concat(newJumboRolls));

    const existingRewindList = readSheetRecords('rewinding_runs');
    writeSheetRecords('rewinding_runs', existingRewindList.concat(newRewindRuns));

    const existingJobsList = readSheetRecords('jobs');
    writeSheetRecords('jobs', existingJobsList.concat(newJobs));

    const existingInvList = readSheetRecords('inventory_valuation');
    writeSheetRecords('inventory_valuation', existingInvList.concat(newInvVal));

    if (idxStatus >= 0) {
      sh.getRange(rowIndex, idxStatus + 1).setValue('Costed & Posted');
    }

    try {
      appendAuditLog('COSTING_BRIDGE', batchId, 'AUTO_COST_EXECUTE_V834', currentStatus, 'Costed & Posted', actorName, actorRole, 'คำนวณต้นทุนจริงอัตโนมัติจากราคา Express FIFO (V8.34)', summaryObj);
    } catch (ignoreAudit2) {}

    return {
      status: 'success',
      success: true,
      mode: 'EXECUTE',
      batch_id: batchId,
      batch_status: 'Costed & Posted',
      summary: summaryObj,
      resin_breakdown: resinBreakdown,
      jumbos_preview: jumbosPreview,
      jobs_preview: jobsPreview,
      message: 'บันทึกต้นทุนจริงอัตโนมัติ (V8.34) สำหรับ ' + batchId + ' สำเร็จ — ตัด FIFO, สร้างจัมโบ้ ' + newJumboRolls.length + ' ม้วน, บันทึก JOB ' + newJobs.length + ' รายการ และปิดคิวเรียบร้อยแล้ว'
    };
  }

  if (action === 'UPDATE_PROD_BATCH_STATUS') {
    const batchId = String(payload.batch_id || '').trim();
    const targetStatus = String(payload.new_status || '').trim();
    const note = String(payload.note || '').trim();
    const allowedStatuses = ['Pending', 'Pending Costing', 'In Review', 'Costed & Posted', 'Rejected'];
    if (!batchId) throw new Error('กรุณาระบุ batch_id');
    if (allowedStatuses.indexOf(targetStatus) < 0) {
      throw new Error('สถานะไม่ถูกต้อง: ' + targetStatus);
    }
    const ss = getSpreadsheet();
    const sh = ensureCostingBridgeSheet_(ss);
    const vals = sh.getDataRange().getValues();
    const hdr = vals[0];
    const idxBatch = hdr.indexOf('batch_id');
    const idxStatus = hdr.indexOf('status');
    let rowIndex = -1;
    let prevStatus = '';
    for (let r = 1; r < vals.length; r++) {
      if (String(vals[r][idxBatch]) === batchId) {
        rowIndex = r + 1;
        prevStatus = String(vals[r][idxStatus] || '');
        break;
      }
    }
    if (rowIndex < 0) throw new Error('ไม่พบ Batch ID: ' + batchId);
    sh.getRange(rowIndex, idxStatus + 1).setValue(targetStatus);
    try {
      appendAuditLog('COSTING_BRIDGE', batchId, 'UPDATE_BATCH_STATUS', prevStatus, targetStatus, actorName, actorRole, note || ('เปลี่ยนสถานะคิวผลิตเป็น ' + targetStatus), { batch_id: batchId });
    } catch (ignoreAudit) {}
    return {
      status: 'success',
      success: true,
      batch_id: batchId,
      previous_status: prevStatus,
      new_status: targetStatus,
      message: 'อัปเดตสถานะ Batch ' + batchId + ' เป็น "' + targetStatus + '" เรียบร้อยแล้ว'
    };
  }

  if (action === 'MATCH_IMS_FG_DISPATCH_EXPRESS') {
    const dispatchId = String(payload.dispatch_id || '').trim();
    const expressInvNo = String(payload.express_invoice_no || '').trim();
    const targetJobNo = String(payload.job_no || '').trim();
    const sellingPrice = toSafeNumber(payload.selling_price_per_roll || 0, 4);
    const createSaleAlloc = payload.also_create_sale_allocation === true;
    if (!dispatchId) throw new Error('กรุณาระบุ dispatch_id');
    if (!expressInvNo) throw new Error('กรุณาระบุเลขที่บิลขาย Express 773');

    const ss = getSpreadsheet();
    const sh = ensureImsFgDispatchesSheet_(ss);
    const vals = sh.getDataRange().getValues();
    const hdr = vals[0];
    const idxId = hdr.indexOf('dispatch_id');
    const idxJob = hdr.indexOf('job_no');
    const idxStatus = hdr.indexOf('match_status');
    const idxInv = hdr.indexOf('express_invoice_no');
    const idxAlloc = hdr.indexOf('matched_alloc_id');

    let rowIndex = -1;
    let matchedRow = null;
    for (let r = 1; r < vals.length; r++) {
      if (String(vals[r][idxId]) === dispatchId) {
        rowIndex = r + 1;
        matchedRow = {};
        hdr.forEach(function(h, c) { matchedRow[String(h)] = vals[r][c]; });
        break;
      }
    }
    if (rowIndex < 0 || !matchedRow) throw new Error('ไม่พบรายการจ่าย FG: ' + dispatchId);

    const finalJobNo = targetJobNo || String(matchedRow.job_no || '').trim();
    let linkedAllocId = String(payload.matched_alloc_id || '').trim();
    let updatedSales = null;
    let updatedInv = null;

    const salesRows = readSheetRecords('sales_allocations');
    if (!linkedAllocId) {
      const existingSale = salesRows.find(function(sl) {
        return sl.status !== 'Cancelled' &&
          String(sl.invoice_no || '').trim() === expressInvNo &&
          (!finalJobNo || String(sl.job_no || '').trim() === finalJobNo);
      });
      if (existingSale) linkedAllocId = String(existingSale.alloc_id || '');
    }

    if (createSaleAlloc && !linkedAllocId) {
      if (!finalJobNo) throw new Error('กรุณาระบุ JOB No. เพื่อบันทึกตัดขายลงตาราง sales_allocations');
      const jobsRows = readSheetRecords('jobs');
      const jobObj = jobsRows.find(function(jb) { return String(jb.job_no || '').trim() === finalJobNo && jb.prod_status !== 'Cancelled'; });
      if (!jobObj) throw new Error('ไม่พบ JOB No. ' + finalJobNo + ' ในระบบต้นทุน');
      const qtyRolls = toSafeNumber(matchedRow.qty_rolls || 0, 2);
      const netKg = toSafeNumber(matchedRow.net_weight_kg || (qtyRolls * toSafeNumber(jobObj.net_film_weight_per_roll_kg, 4)), 4);
      const unitCostRoll = toSafeNumber(jobObj.cost_per_roll_thb, 4);
      const cogsThb = toSafeNumber(qtyRolls * unitCostRoll, 2);
      const netSalesThb = toSafeNumber(qtyRolls * sellingPrice, 2);
      const grossProfit = toSafeNumber(netSalesThb - cogsThb, 2);
      const grossMarginPct = netSalesThb > 0 ? toSafeNumber((grossProfit / netSalesThb) * 100, 2) : 0;

      linkedAllocId = 'SAL-DO-' + new Date().getTime();
      salesRows.push({
        alloc_id: linkedAllocId,
        invoice_no: expressInvNo,
        invoice_date: formatDateToThaiBE(matchedRow.dispatch_date || getThaiTodayDateString()),
        doc_sub_type: 'SALE_INVOICE',
        customer_code: String(jobObj.customer_code || ''),
        customer_name: String(matchedRow.customer_name || jobObj.customer_name || ''),
        product_code: String(matchedRow.item_code || jobObj.product_code || ''),
        product_desc: String(matchedRow.item_name || jobObj.product_desc || ''),
        job_no: finalJobNo,
        jumbo_lot_id: String(matchedRow.lot_no || jobObj.jumbo_lot_ref || '-'),
        matching_method: 'IMS_WH03_3WAY',
        sold_rolls_qty: qtyRolls,
        net_film_weight_sold_kg: netKg,
        selling_price_per_roll: sellingPrice,
        discount_thb: 0,
        net_sales_thb: netSalesThb,
        unit_cost_per_roll_thb: unitCostRoll,
        cogs_thb: cogsThb,
        gross_profit_thb: grossProfit,
        gross_margin_pct: grossMarginPct,
        verified_by: actorName,
        status: 'Matched'
      });
      writeSheetRecords('sales_allocations', salesRows);
      updatedSales = salesRows;
      updatedInv = recalculateInventoryValuation(jobsRows, salesRows);
    }

    if (idxJob >= 0 && finalJobNo) sh.getRange(rowIndex, idxJob + 1).setValue(finalJobNo);
    if (idxStatus >= 0) sh.getRange(rowIndex, idxStatus + 1).setValue('Matched & Sold');
    if (idxInv >= 0) sh.getRange(rowIndex, idxInv + 1).setValue(expressInvNo);
    if (idxAlloc >= 0) sh.getRange(rowIndex, idxAlloc + 1).setValue(linkedAllocId || 'LINKED-773');

    try {
      appendAuditLog('IMS_FG_DISPATCH', dispatchId, 'MATCH_3WAY_EXPRESS', String(matchedRow.match_status || 'Pending Express 773'), 'Matched & Sold', actorName, actorRole, 'เทียบ 3 ทางสำเร็จ เลขที่บิล ' + expressInvNo + (finalJobNo ? ' (JOB ' + finalJobNo + ')' : ''), {
        express_invoice_no: expressInvNo,
        job_no: finalJobNo,
        alloc_id: linkedAllocId,
        created_sale_alloc: createSaleAlloc
      });
    } catch (ignoreAudit) {}

    const respData = {};
    if (updatedSales) respData.sales_allocations = updatedSales;
    if (updatedInv) respData.inventory_valuation = updatedInv;

    return {
      status: 'success',
      success: true,
      dispatch_id: dispatchId,
      express_invoice_no: expressInvNo,
      matched_alloc_id: linkedAllocId || 'LINKED-773',
      data: Object.keys(respData).length ? respData : undefined,
      message: 'จับคู่ 3 ทางและปิดคิวจ่าย FG (' + dispatchId + ') กับบิล ' + expressInvNo + ' เรียบร้อยแล้ว'
    };
  }

  if (action === 'UPDATE_IMS_FG_DISPATCH_STATUS') {
    const dispatchId = String(payload.dispatch_id || '').trim();
    const newStatus = String(payload.new_status || '').trim();
    const note = String(payload.note || '').trim();
    const allowed = ['Pending Express 773', 'Discrepancy', 'Matched & Sold', 'Cancelled'];
    if (!dispatchId) throw new Error('กรุณาระบุ dispatch_id');
    if (allowed.indexOf(newStatus) < 0) throw new Error('สถานะไม่ถูกต้อง: ' + newStatus);

    const ss = getSpreadsheet();
    const sh = ensureImsFgDispatchesSheet_(ss);
    const vals = sh.getDataRange().getValues();
    const hdr = vals[0];
    const idxId = hdr.indexOf('dispatch_id');
    const idxStatus = hdr.indexOf('match_status');
    let rowIndex = -1;
    let prevStatus = '';
    for (let r = 1; r < vals.length; r++) {
      if (String(vals[r][idxId]) === dispatchId) {
        rowIndex = r + 1;
        prevStatus = String(vals[r][idxStatus] || '');
        break;
      }
    }
    if (rowIndex < 0) throw new Error('ไม่พบรายการจ่าย FG: ' + dispatchId);
    sh.getRange(rowIndex, idxStatus + 1).setValue(newStatus);
    try {
      appendAuditLog('IMS_FG_DISPATCH', dispatchId, 'UPDATE_DISPATCH_STATUS', prevStatus, newStatus, actorName, actorRole, note || ('อัปเดตสถานะเป็น ' + newStatus), { dispatch_id: dispatchId });
    } catch (ignoreAudit) {}
    return { status: 'success', success: true, dispatch_id: dispatchId, new_status: newStatus, message: 'อัปเดตสถานะรายการจ่าย FG เป็น "' + newStatus + '" แล้ว' };
  }

  if (action === 'TRANSFER_IMS_RETURN_TO_BGRADE') {
    ensurePeriodOpen();
    const recordId = String(payload.record_id || '').trim();
    const weightKg = toSafeNumber(payload.weight_kg, 4);
    const note = String(payload.note || '').trim();
    if (!recordId) throw new Error('กรุณาระบุรหัสรายการรับคืนสินค้า');
    if (weightKg <= 0) throw new Error('น้ำหนักที่จะโอนเข้า B-Grade Pool ต้องมากกว่า 0 กก.');

    const ss = getSpreadsheet();
    const sh = ensureImsReversalEventsSheet_(ss);
    const vals = sh.getDataRange().getValues();
    if (vals.length <= 1) throw new Error('ไม่พบข้อมูลในตารางรับคืนสินค้า');
    const hdr = vals[0];
    const idxId = hdr.indexOf('reversal_id');
    const idxProc = hdr.indexOf('processing_status');
    const idxReason = hdr.indexOf('pending_reason');
    const idxDoc = hdr.indexOf('rev_doc_no');
    const idxOrig = hdr.indexOf('original_doc_no');
    const idxSku = hdr.indexOf('item_code');
    const idxQty = hdr.indexOf('qty');
    let rowIdx = -1;
    let revDoc = recordId;
    let origDoc = '';
    let skuStr = '';
    let qtyRolls = 0;
    for (let r = 1; r < vals.length; r++) {
      if (String(vals[r][idxId] || '').trim() === recordId) {
        rowIdx = r + 1;
        revDoc = idxDoc >= 0 ? String(vals[r][idxDoc] || recordId) : recordId;
        origDoc = idxOrig >= 0 ? String(vals[r][idxOrig] || '') : '';
        skuStr = idxSku >= 0 ? String(vals[r][idxSku] || '') : '';
        qtyRolls = idxQty >= 0 ? toSafeNumber(vals[r][idxQty], 2) : 0;
        break;
      }
    }
    if (rowIdx < 0) throw new Error('ไม่พบรายการรับคืน: ' + recordId);

    const rewinds = readSheetRecords('rewinding_runs');
    const rwId = 'BGR-RET-' + new Date().getTime().toString().slice(-6);
    const specLabel = 'ของเคลมรับคืนเข้า B-Grade (' + revDoc + (origDoc ? ' / อ้างอิง ' + origDoc : '') + (skuStr ? ' · ' + skuStr : '') + ')';
    rewinds.push({
      rewind_run_id: rwId,
      rewind_date: getThaiTodayDateString(),
      shift_code: 'MORNING',
      process_mode: 'OFFSPEC_BGRADE',
      jumbo_lot_id: revDoc,
      lots_used_breakdown_json: JSON.stringify([{ source: 'IMS_SALES_RETURN', reversal_id: recordId, rev_doc_no: revDoc, original_doc_no: origDoc, weight_kg: weightKg, unit_cost_per_kg: 0 }]),
      job_no: 'BGRADE-POOL',
      product_spec: specLabel,
      rolls_produced_qty: qtyRolls,
      net_film_weight_per_roll_kg: qtyRolls > 0 ? toSafeNumber(weightKg / qtyRolls, 4) : weightKg,
      total_net_film_weight_kg: weightKg,
      lot_unit_cost_per_kg: 0,
      allocated_film_cost_thb: 0,
      recorded_by: actorName,
      status: 'Active'
    });
    writeSheetRecords('rewinding_runs', rewinds);

    if (idxProc >= 0) sh.getRange(rowIdx, idxProc + 1).setValue('โอนเข้า B-Grade แล้ว');
    if (idxReason >= 0) sh.getRange(rowIdx, idxReason + 1).setValue(note || ('โอนเข้า B-Grade Pool ' + weightKg.toFixed(2) + ' กก. (ทุน 0 บ./กก. · ' + rwId + ')'));
    try {
      appendAuditLog('IMS_REVERSAL_EVENT', recordId, 'TRANSFER_BGRADE', 'รอตรวจสอบ', 'โอนเข้า B-Grade แล้ว', actorName, actorRole, specLabel + ' = ' + weightKg.toFixed(2) + ' กก. (0 บ./กก.)', { rewind_run_id: rwId, weight_kg: weightKg });
    } catch (ignoreAudit) {}

    return {
      status: 'success',
      success: true,
      rewind_run_id: rwId,
      message: 'โอนของรับคืน (' + revDoc + ') น้ำหนัก ' + weightKg.toFixed(2) + ' กก. เข้า B-Grade Pool (ทุน 0 บ./กก.) และปิดคิวเรียบร้อยแล้ว',
      data: getDatabaseTablesByName(['rewinding_runs'])
    };
  }

  if (action === 'UPDATE_IMS_BRIDGE_ITEM_STATUS') {
    const sheetType = String(payload.sheet_type || '').toUpperCase().trim();
    const recordId = String(payload.record_id || '').trim();
    const newStatus = String(payload.new_status || 'รับทราบแล้ว').trim();
    const note = String(payload.note || '').trim();
    if (!recordId) throw new Error('กรุณาระบุรหัสรายการ');
    const ss = getSpreadsheet();
    const isPkg = (sheetType === 'PACKAGING');
    const isLegacyMatPkg = isPkg && recordId.indexOf('IMI-') === 0;
    const sh = isLegacyMatPkg
      ? ensureImsMaterialIssuesSheet_(ss)
      : (isPkg ? ensureImsPackagingIssuesSheet_(ss) : ensureImsReversalEventsSheet_(ss));
    const idColName = isLegacyMatPkg ? 'issue_id' : (isPkg ? 'pkg_issue_id' : 'reversal_id');
    const vals = sh.getDataRange().getValues();
    if (vals.length <= 1) throw new Error('ไม่พบข้อมูลในตาราง');
    const hdr = vals[0];
    const idxId = hdr.indexOf(idColName);
    const idxProc = hdr.indexOf('processing_status');
    const idxExp = hdr.indexOf('express_status');
    const idxReason = hdr.indexOf('pending_reason');
    let rowIdx = -1;
    let prevStatus = '';
    for (let r = 1; r < vals.length; r++) {
      if (String(vals[r][idxId] || '').trim() === recordId) {
        rowIdx = r + 1;
        prevStatus = idxProc >= 0 ? String(vals[r][idxProc] || '') : (idxExp >= 0 ? String(vals[r][idxExp] || '') : '');
        break;
      }
    }
    if (rowIdx < 0) throw new Error('ไม่พบรายการที่ต้องการอัปเดต: ' + recordId);
    if (idxProc >= 0) sh.getRange(rowIdx, idxProc + 1).setValue(newStatus);
    if (isLegacyMatPkg && idxExp >= 0 && (newStatus === 'รับทราบแล้ว' || newStatus === 'ปิดคิวแล้ว')) {
      sh.getRange(rowIdx, idxExp + 1).setValue('ตัด Express แล้ว');
    }
    if (idxReason >= 0 && (newStatus === 'รับทราบแล้ว' || newStatus === 'ปิดคิวแล้ว')) {
      sh.getRange(rowIdx, idxReason + 1).setValue(note || '');
    }
    try {
      appendAuditLog(isPkg ? 'IMS_PACKAGING_ISSUE' : 'IMS_REVERSAL_EVENT', recordId, 'ACK_BRIDGE_ITEM', prevStatus, newStatus, actorName, actorRole, note || ('อัปเดตสถานะเป็น ' + newStatus), { record_id: recordId });
    } catch (ignoreAudit) {}
    return { status: 'success', success: true, record_id: recordId, new_status: newStatus, message: 'อัปเดตสถานะเป็น "' + newStatus + '" เรียบร้อยแล้ว' };
  }

  throw new Error('ไม่พบคำสั่ง Action ที่ระบุ: ' + action);
}

/**
 * ============================================================================
 * 7.10 GOOGLE DRIVE AUTO-BACKUP & YEAR-END ARCHIVE ENGINE
 * ============================================================================
 */
function getOrCreateBackupSubfolder(parentFolderId, subName) {
  const parent = DriveApp.getFolderById(parentFolderId || SYSTEM_CONFIG.BACKUP_FOLDER_ID);
  const iter = parent.getFoldersByName(subName);
  if (iter.hasNext()) return iter.next();
  return parent.createFolder(subName);
}

function runDailyCostingAutoBackup() {
  return runCostingSnapshotBackup('Auto-Scheduler (Daily)', 'AUTO_DAILY');
}

function runCostingSnapshotBackup(actorName, triggerMode) {
  const folder = getOrCreateBackupSubfolder(SYSTEM_CONFIG.BACKUP_FOLDER_ID, '01_Auto_Snapshots');
  const now = new Date();
  const stamp = Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd_HHmm');
  const fileName = 'JSV_Costing_Backup_' + stamp;
  const srcFile = DriveApp.getFileById(SYSTEM_CONFIG.SPREADSHEET_ID);
  const copyFile = srcFile.makeCopy(fileName, folder);

  // เก็บ Snapshot ล่าสุดอย่างน้อย 7 ไฟล์ และลบไฟล์ที่เก่ากว่า 30 วัน
  const files = [];
  const fIter = folder.getFiles();
  while (fIter.hasNext()) {
    const f = fIter.next();
    if (!f.isTrashed()) {
      files.push({ file: f, created: f.getDateCreated().getTime() });
    }
  }
  files.sort(function(a, b) { return b.created - a.created; });
  const cutoffMs = now.getTime() - (30 * 24 * 60 * 60 * 1000);
  for (let i = 7; i < files.length; i++) {
    if (files[i].created < cutoffMs) {
      files[i].file.setTrashed(true);
    }
  }

  appendAuditLog('SYSTEM_BACKUP', fileName, triggerMode || 'MANUAL', '-', copyFile.getUrl(), actorName || 'System', 'Admin', 'สำรองข้อมูลสเปรดชีตลงโฟลเดอร์ 01_Auto_Snapshots', { file_id: copyFile.getId() });
  return {
    file_id: copyFile.getId(),
    file_name: fileName,
    file_url: copyFile.getUrl(),
    created_at: Utilities.formatDate(now, 'Asia/Bangkok', 'dd/MM/yyyy HH:mm')
  };
}

function getBackupAndArchiveStatus() {
  const triggers = ScriptApp.getProjectTriggers();
  let autoEnabled = false;
  for (let i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'runDailyCostingAutoBackup') {
      autoEnabled = true;
      break;
    }
  }

  const snapFolder = getOrCreateBackupSubfolder(SYSTEM_CONFIG.BACKUP_FOLDER_ID, '01_Auto_Snapshots');
  const archFolder = getOrCreateBackupSubfolder(SYSTEM_CONFIG.BACKUP_FOLDER_ID, '02_Yearly_Archives');

  const listFolderFiles = function(fld, typeLabel, limitCount) {
    const arr = [];
    const it = fld.getFiles();
    while (it.hasNext()) {
      const f = it.next();
      if (!f.isTrashed()) {
        arr.push({
          type: typeLabel,
          id: f.getId(),
          name: f.getName(),
          url: f.getUrl(),
          created_ms: f.getDateCreated().getTime(),
          created_at: Utilities.formatDate(f.getDateCreated(), 'Asia/Bangkok', 'dd/MM/yyyy HH:mm')
        });
      }
    }
    arr.sort(function(a, b) { return b.created_ms - a.created_ms; });
    return limitCount ? arr.slice(0, limitCount) : arr;
  };

  return {
    folder_url: 'https://drive.google.com/drive/folders/' + SYSTEM_CONFIG.BACKUP_FOLDER_ID,
    auto_daily_enabled: autoEnabled,
    snapshots: listFolderFiles(snapFolder, 'Snapshot', 8),
    archives: listFolderFiles(archFolder, 'Yearly Archive', 20)
  };
}

function executeYearEndArchiveAndRollover(archiveYear, nextPeriodStr, actorName, actorRole) {
  // 1. สร้างสำเนาเต็มทั้ง 16 ชีตเข้าโฟลเดอร์ 02_Yearly_Archives
  const archFolder = getOrCreateBackupSubfolder(SYSTEM_CONFIG.BACKUP_FOLDER_ID, '02_Yearly_Archives');
  const stamp = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd_HHmm');
  const archiveName = 'JSV_Costing_Archive_' + archiveYear + '_' + stamp;
  const srcFile = DriveApp.getFileById(SYSTEM_CONFIG.SPREADSHEET_ID);
  const archiveFile = srcFile.makeCopy(archiveName, archFolder);
  const archiveUrl = archiveFile.getUrl();

  // 2. คัดกรองยอดคงเหลือข้ามปี (Carry-Forward Open Balances) สำหรับไฟล์หลัก
  const todayStr = getThaiTodayDateString();
  const settings = readSheetRecords('system_settings');
  let foundPeriod = false;
  for (let s = 0; s < settings.length; s++) {
    if (settings[s].setting_key === 'ACTIVE_PERIOD_MONTH') {
      settings[s].setting_value = nextPeriodStr;
      settings[s].updated_at = getThaiNowTimestamp();
      settings[s].updated_by = actorName;
      foundPeriod = true;
    }
  }
  if (!foundPeriod) {
    settings.push({
      setting_key: 'ACTIVE_PERIOD_MONTH',
      setting_label: 'งวดบัญชีที่กำลังใช้งาน',
      setting_value: nextPeriodStr,
      unit: 'MM/YYYY',
      category: 'PERIOD',
      updated_at: getThaiNowTimestamp(),
      updated_by: actorName
    });
  }
  writeSheetRecords('system_settings', settings);

  // 2a. วัตถุดิบ FIFO คงเหลือ > 0
  const matIssues = readSheetRecords('material_issues').filter(function(m) {
    return m.status !== 'Cancelled' && toSafeNumber(m.remaining_unmixed_kg, 4) > 0.0001;
  });
  writeSheetRecords('material_issues', matIssues);

  // 2b. ม้วนจัมโบ้คงเหลือ > 0
  const jumbos = readSheetRecords('jumbo_rolls').filter(function(jr) {
    return jr.status !== 'Cancelled' && toSafeNumber(jr.remaining_weight_kg, 4) > 0.0001;
  });
  writeSheetRecords('jumbo_rolls', jumbos);

  // 2c. สต๊อก FG คงเหลือ > 0 และ JOB ที่ยังไม่ปิด
  const invVal = readSheetRecords('inventory_valuation').filter(function(iv) {
    return toSafeNumber(iv.remaining_rolls_qty, 2) > 0.0001;
  });
  const openJobNos = {};
  for (let i = 0; i < invVal.length; i++) openJobNos[invVal[i].job_no] = true;
  const jobs = readSheetRecords('jobs').filter(function(jb) {
    return jb.prod_status !== 'Cancelled' && openJobNos[jb.job_no];
  });
  const pkgIssues = readSheetRecords('job_material_issues').filter(function(pk) {
    return openJobNos[pk.job_no];
  });
  writeSheetRecords('inventory_valuation', invVal);
  writeSheetRecords('jobs', jobs);
  writeSheetRecords('job_material_issues', pkgIssues);

  // 2d. บิลขายรอจับคู่ (Pending)
  const queue = readSheetRecords('unmatched_sales_queue').filter(function(q) {
    return q.status !== 'Matched' && q.status !== 'Cancelled';
  });
  writeSheetRecords('unmatched_sales_queue', queue);

  // 2e. ยุบยอด WIP ผสมเม็ดล่าสุดเป็นยอดยกมา 1 แถว
  const allMix = readSheetRecords('mixing_runs');
  let lastApprovedMix = null;
  const pendingMixes = [];
  for (let m = 0; m < allMix.length; m++) {
    if (allMix[m].status === 'Pending') pendingMixes.push(allMix[m]);
    else if (allMix[m].status === 'Active' || allMix[m].status === 'Approved') lastApprovedMix = allMix[m];
  }
  const nextMixes = [];
  if (lastApprovedMix && toSafeNumber(lastApprovedMix.remaining_wip_carry_out_kg, 4) > 0.0001) {
    const wipKg = toSafeNumber(lastApprovedMix.remaining_wip_carry_out_kg, 4);
    const wipUnitCost = toSafeNumber(lastApprovedMix.pool_unit_cost_per_kg, 4);
    nextMixes.push({
      mixing_run_id: 'MIX-OPEN-' + archiveYear,
      operational_date: todayStr,
      shift_code: 'MORNING',
      shift_window: lastApprovedMix.shift_window || '08:00-20:00',
      formula_type: lastApprovedMix.formula_type || 'HAND',
      mic: lastApprovedMix.mic || '',
      bags_7420A: 0,
      bags_3518: 0,
      bags_3812: 0,
      kg_glue: 0,
      prev_wip_carry_in_kg: wipKg,
      prev_wip_cost_thb: toSafeNumber(wipKg * wipUnitCost, 2),
      fresh_mixed_bags: 0,
      fresh_mixed_kg: 0,
      fresh_mixed_cost_thb: 0,
      total_pool_available_kg: wipKg,
      used_in_production_kg: 0,
      remaining_wip_carry_out_kg: wipKg,
      pool_unit_cost_per_kg: wipUnitCost,
      recorded_by: actorName + ' (Carry-Forward)',
      status: 'Active',
      kg_regrind: 0,
      components_json: lastApprovedMix.components_json || '[]'
    });
  }
  for (let pm = 0; pm < pendingMixes.length; pm++) nextMixes.push(pendingMixes[pm]);
  writeSheetRecords('mixing_runs', nextMixes);

  // 2f. ยุบยอด Regrind & B-Grade คงเหลือสุทธิเป็นยอดยกมา
  const allRw = readSheetRecords('rewinding_runs');
  let regrindIn = 0, regrindUsed = 0, bGradeIn = 0, bGradeInCost = 0, bGradeUsed = 0;
  for (let r = 0; r < allRw.length; r++) {
    if (allRw[r].status === 'Cancelled') continue;
    if (allRw[r].process_mode === 'OFFSPEC_REGRIND') regrindIn += toSafeNumber(allRw[r].total_net_film_weight_kg, 4);
    else if (allRw[r].process_mode === 'OFFSPEC_BGRADE') {
      bGradeIn += toSafeNumber(allRw[r].total_net_film_weight_kg, 4);
      bGradeInCost += toSafeNumber(allRw[r].allocated_film_cost_thb, 2);
    }
  }
  for (let m = 0; m < allMix.length; m++) {
    if (allMix[m].status !== 'Cancelled') regrindUsed += toSafeNumber(allMix[m].kg_regrind, 4);
  }
  const allJobsBefore = readSheetRecords('jobs'); // already filtered? Wait: check BGRADE_REWIND from archive logic:
  const remRegrindKg = Math.max(0, toSafeNumber(regrindIn - regrindUsed, 4));
  // Note: calculate bGradeUsed from rewinding_runs BGRADE_REWIND entries before purge
  for (let r = 0; r < allRw.length; r++) {
    if (allRw[r].status !== 'Cancelled' && allRw[r].process_mode === 'BGRADE_REWIND') {
      bGradeUsed += toSafeNumber(allRw[r].total_net_film_weight_kg, 4);
    }
  }
  const remBGradeKg = Math.max(0, toSafeNumber(bGradeIn - bGradeUsed, 4));
  const bGradeAvgCost = bGradeIn > 0 ? toSafeNumber(bGradeInCost / bGradeIn, 4) : 0;

  const nextRw = [];
  if (remRegrindKg > 0.0001) {
    nextRw.push({
      rewind_run_id: 'RGR-OPEN-' + archiveYear,
      rewind_date: todayStr,
      shift_code: 'MORNING',
      process_mode: 'OFFSPEC_REGRIND',
      jumbo_lot_id: 'OPENING-REGRIND-' + archiveYear,
      lots_used_breakdown_json: '[]',
      job_no: '-',
      product_spec: 'ยอดยกมาเม็ดบดรีไซเคิล (ปี ' + archiveYear + ')',
      rolls_produced_qty: 0,
      net_film_weight_per_roll_kg: 0,
      total_net_film_weight_kg: remRegrindKg,
      lot_unit_cost_per_kg: 0,
      allocated_film_cost_thb: 0,
      recorded_by: actorName + ' (Carry-Forward)',
      status: 'Active'
    });
  }
  if (remBGradeKg > 0.0001) {
    nextRw.push({
      rewind_run_id: 'BGR-OPEN-' + archiveYear,
      rewind_date: todayStr,
      shift_code: 'MORNING',
      process_mode: 'OFFSPEC_BGRADE',
      jumbo_lot_id: 'OPENING-BGRADE-' + archiveYear,
      lots_used_breakdown_json: '[]',
      job_no: '-',
      product_spec: 'ยอดยกมารอคัดเกรด B-Grade (ปี ' + archiveYear + ')',
      rolls_produced_qty: 0,
      net_film_weight_per_roll_kg: 0,
      total_net_film_weight_kg: remBGradeKg,
      lot_unit_cost_per_kg: bGradeAvgCost,
      allocated_film_cost_thb: toSafeNumber(remBGradeKg * bGradeAvgCost, 2),
      recorded_by: actorName + ' (Carry-Forward)',
      status: 'Active'
    });
  }
  writeSheetRecords('rewinding_runs', nextRw);

  // 2g. ล้างประวัติธุรกรรมที่ปิดจบแล้วออกจากไฟล์หลัก
  writeSheetRecords('import_batches', []);
  writeSheetRecords('production_runs', []);
  writeSheetRecords('sales_allocations', []);
  writeSheetRecords('cost_adjustments', []);
  writeSheetRecords('approval_audit_logs', []);

  appendAuditLog('YEAR_END_ARCHIVE', archiveName, 'ARCHIVE_ROLLOVER', 'Year ' + archiveYear, 'Period ' + nextPeriodStr, actorName, actorRole, 'ปิดปี ' + archiveYear + ' สำรองไฟล์ถาวรที่ ' + archiveUrl + ' และยกยอดคงเหลือขึ้นปีใหม่', {
    archive_url: archiveUrl,
    kept_mat_issues: matIssues.length,
    kept_jumbos: jumbos.length,
    kept_jobs: jobs.length,
    kept_queue: queue.length,
    carry_regrind_kg: remRegrindKg,
    carry_bgrade_kg: remBGradeKg
  });

  return {
    archive_name: archiveName,
    archive_url: archiveUrl,
    kept_mat_issues: matIssues.length,
    kept_jumbos: jumbos.length,
    kept_jobs: jobs.length,
    kept_queue: queue.length
  };
}

/**
 * ============================================================================
 * 8. SAFE DEMO DATA ENGINE (CREATE DEMO DATA & CLEAR DEMO DATA ONLY)
 * ============================================================================
 * กฎเหล็ก:
 *  - generateDemoData สร้างข้อมูลจำลองครบวงจร 1 ชุด ที่มีรหัส -DEMO และป้าย [DEMO] ชัดเจน
 *  - clearOnlyDemoData ลบเฉพาะแถวที่มีคำว่า -DEMO หรือ [DEMO] เท่านั้น ห้ามแตะข้อมูลจริงเด็ดขาด
 */
function isDemoRecordRow(rec) {
  if (!rec || typeof rec !== 'object') return false;
  const keys = Object.keys(rec);
  for (let i = 0; i < keys.length; i++) {
    const val = String(rec[keys[i]] || '');
    if (val.indexOf('-DEMO') !== -1 || val.indexOf('[DEMO]') !== -1) {
      return true;
    }
  }
  return false;
}

function clearOnlyDemoData(actorName, actorRole) {
  const transactionSheets = [
    'import_batches', 'material_issues', 'mixing_runs', 'production_runs',
    'jumbo_rolls', 'rewinding_runs', 'jobs', 'job_material_issues',
    'sales_allocations', 'unmatched_sales_queue', 'inventory_valuation', 'approval_audit_logs'
  ];

  let totalRemoved = 0;
  for (let s = 0; s < transactionSheets.length; s++) {
    const sName = transactionSheets[s];
    const currentRows = readSheetRecords(sName);
    const keptRows = [];
    for (let r = 0; r < currentRows.length; r++) {
      if (isDemoRecordRow(currentRows[r])) {
        totalRemoved++;
      } else {
        keptRows.push(currentRows[r]);
      }
    }
    if (keptRows.length !== currentRows.length) {
      writeSheetRecords(sName, keptRows);
    }
  }

  recalculateInventoryValuation();
  appendAuditLog('SAFE_DEMO_ENGINE', 'CLEAR-DEMO', 'CLEAR_DEMO_ONLY', 'Demo Active', 'Clean Production', actorName || 'Admin', actorRole || 'Admin', 'ล้างเฉพาะข้อมูลจำลอง (-DEMO / [DEMO]) ออกทั้งหมด ' + totalRemoved + ' แถว โดยไม่กระทบข้อมูลจริง', { removed_rows: totalRemoved });

  return {
    status: 'success',
    success: true,
    removed_count: totalRemoved,
    message: 'ล้างเฉพาะข้อมูลจำลอง (-DEMO / [DEMO]) จำนวน ' + totalRemoved + ' รายการเรียบร้อยแล้ว ข้อมูลจริงทั้งหมดปลอดภัย 100%',
    data: getAllDatabaseTables()
  };
}

function generateDemoData(actorName, actorRole) {
  // ล้างข้อมูล Demo ชุดเก่าก่อนสร้างใหม่เพื่อไม่ให้ซ้ำซ้อน
  clearOnlyDemoData(actorName, actorRole);

  const demoDate1 = '04/11/2569';
  const demoDate2 = '05/11/2569';
  const nowStr = getThaiNowTimestamp();

  // 1. import_batches (-DEMO)
  const importBatches = readSheetRecords('import_batches');
  importBatches.push({
    batch_id: 'IMP-25691105-DEMO',
    import_date: demoDate2,
    source_system: 'EXPRESS_ACCOUNTING',
    doc_type: 'STTRN5_ISSUE',
    file_name: 'STTRN5-DEMO.CSV [DEMO]',
    drive_file_id: 'DRIVE-DEMO-FILE-01',
    drive_file_url: 'https://drive.google.com/drive/folders/' + SYSTEM_CONFIG.DRIVE_ARCHIVE_FOLDER_ID,
    total_rows: 5,
    valid_rows: 5,
    error_rows: 0,
    imported_by: actorName || 'Admin',
    status: 'Completed',
    file_hash: 'HASH-STTRN5-DEMO'
  });
  writeSheetRecords('import_batches', importBatches);

  // 2. material_issues (-DEMO)
  const matIssues = readSheetRecords('material_issues');
  const demoIssues = [
    {
      issue_id: 'ISS-PD6351-01-DEMO',
      express_doc_no: 'PD0006351-DEMO',
      issue_date: demoDate1,
      shift_code: 'MORNING',
      material_code: '00-0160-',
      material_name: 'เม็ดพลาสติก LLDPE 7420A [DEMO]',
      issued_qty_kg: 500,
      used_mixing_qty_kg: 300,
      remaining_unmixed_kg: 200,
      unit_cost_thb: 47.50,
      total_cost_thb: 23750.00,
      fifo_status: 'Partial',
      status: 'Active'
    },
    {
      issue_id: 'ISS-PD6351-02-DEMO',
      express_doc_no: 'PD0006351-DEMO',
      issue_date: demoDate1,
      shift_code: 'MORNING',
      material_code: '00-0161-',
      material_name: 'เม็ดพลาสติก EXCEED 3518 [DEMO]',
      issued_qty_kg: 500,
      used_mixing_qty_kg: 300,
      remaining_unmixed_kg: 200,
      unit_cost_thb: 54.50,
      total_cost_thb: 27250.00,
      fifo_status: 'Partial',
      status: 'Active'
    },
    {
      issue_id: 'ISS-PD6351-03-DEMO',
      express_doc_no: 'PD0006351-DEMO',
      issue_date: demoDate1,
      shift_code: 'MORNING',
      material_code: '00-0162-',
      material_name: 'เม็ดพลาสติก 3812 [DEMO]',
      issued_qty_kg: 200,
      used_mixing_qty_kg: 100,
      remaining_unmixed_kg: 100,
      unit_cost_thb: 52.00,
      total_cost_thb: 10400.00,
      fifo_status: 'Partial',
      status: 'Active'
    },
    {
      issue_id: 'ISS-PD6351-04-DEMO',
      express_doc_no: 'PD0006351-DEMO',
      issue_date: demoDate1,
      shift_code: 'MORNING',
      material_code: '00-0478-',
      material_name: 'เม็ดกาว Vistamaxx 6202 [DEMO]',
      issued_qty_kg: 50,
      used_mixing_qty_kg: 13,
      remaining_unmixed_kg: 37,
      unit_cost_thb: 82.00,
      total_cost_thb: 4100.00,
      fifo_status: 'Partial',
      status: 'Active'
    }
  ];
  for (let i = 0; i < demoIssues.length; i++) matIssues.push(demoIssues[i]);
  writeSheetRecords('material_issues', matIssues);

  // 3. mixing_runs (-DEMO)
  const mixingRuns = readSheetRecords('mixing_runs');
  mixingRuns.push({
    mixing_run_id: 'MIX-25691104-01-DEMO',
    operational_date: demoDate1,
    shift_code: 'MORNING',
    shift_window: '08:00 - 20:00',
    formula_type: 'HAND',
    mic: '15',
    bags_7420A: 7,
    bags_3518: 5,
    bags_3812: 2,
    kg_glue: 5,
    prev_wip_carry_in_kg: 0,
    prev_wip_cost_thb: 0,
    fresh_mixed_bags: 14,
    fresh_mixed_kg: 355,
    fresh_mixed_cost_thb: 18147.50,
    total_pool_available_kg: 355,
    used_in_production_kg: 300,
    remaining_wip_carry_out_kg: 55,
    pool_unit_cost_per_kg: 51.1197,
    recorded_by: actorName || 'Admin [DEMO]',
    status: 'Active'
  });
  mixingRuns.push({
    mixing_run_id: 'MIX-25691105-02-DEMO',
    operational_date: demoDate2,
    shift_code: 'MORNING',
    shift_window: '08:00 - 20:00',
    formula_type: 'MACHINE',
    mic: '20',
    bags_7420A: 5,
    bags_3518: 7,
    bags_3812: 2,
    kg_glue: 8,
    prev_wip_carry_in_kg: 0,
    prev_wip_cost_thb: 0,
    fresh_mixed_bags: 14,
    fresh_mixed_kg: 358,
    fresh_mixed_cost_thb: 18781.00,
    total_pool_available_kg: 358,
    used_in_production_kg: 320,
    remaining_wip_carry_out_kg: 38,
    pool_unit_cost_per_kg: 52.4609,
    recorded_by: actorName || 'Admin [DEMO]',
    status: 'Active'
  });
  writeSheetRecords('mixing_runs', mixingRuns);

  // 4. production_runs (-DEMO)
  const prodRuns = readSheetRecords('production_runs');
  prodRuns.push({
    prod_run_id: 'PRD-25691104-01-DEMO',
    timestamp_recorded: nowStr,
    operational_date: demoDate1,
    shift_code: 'MORNING',
    shift_window: '08:00 - 20:00',
    pathway_type: 'HAND_JUMBO',
    formula_type: 'HAND',
    mic: '15',
    machine_code: 'MC-01',
    width_spec: '50CM',
    jumbo_rolls_count: 6,
    weight_per_roll_kg: 50,
    mixing_run_ref: 'MIX-25691104-01-DEMO',
    good_output_weight_kg: 300,
    unit_cost_per_kg: 51.1197,
    total_film_cost_thb: 15335.91,
    jumbo_lot_id: '04/11/2569-DEMO',
    direct_job_no: '-',
    direct_rolls_qty: 0,
    recorded_by: actorName || 'Admin [DEMO]',
    status: 'Active'
  });
  prodRuns.push({
    prod_run_id: 'PRD-25691105-02-DEMO',
    timestamp_recorded: nowStr,
    operational_date: demoDate2,
    shift_code: 'MORNING',
    shift_window: '08:00 - 20:00',
    pathway_type: 'MACHINE_JUMBO',
    formula_type: 'MACHINE',
    mic: '20',
    machine_code: 'MC-02',
    width_spec: '50CM',
    jumbo_rolls_count: 6,
    weight_per_roll_kg: 53.3333,
    mixing_run_ref: 'MIX-25691105-02-DEMO',
    good_output_weight_kg: 320,
    unit_cost_per_kg: 52.4609,
    total_film_cost_thb: 16787.49,
    jumbo_lot_id: '05/11/2569-DEMO',
    direct_job_no: '-',
    direct_rolls_qty: 0,
    recorded_by: actorName || 'Admin [DEMO]',
    status: 'Active'
  });
  writeSheetRecords('production_runs', prodRuns);

  // 5. jumbo_rolls (-DEMO)
  const jumboRolls = readSheetRecords('jumbo_rolls');
  jumboRolls.push({
    jumbo_lot_id: '04/11/2569-DEMO',
    prod_run_id: 'PRD-25691104-01-DEMO',
    operational_date: demoDate1,
    shift_code: 'ALL_DAY',
    formula_type: 'HAND',
    spec_desc: 'JUMBO HAND 50CM 15MIC [DEMO]',
    mic: '15',
    original_weight_kg: 300,
    rewound_weight_kg: 240,
    slit_weight_kg: 0,
    remaining_weight_kg: 60,
    unit_cost_per_kg: 51.1197,
    total_remaining_cost_thb: 3067.18,
    mass_balance_status: 'Balanced',
    status: 'Partial'
  });
  jumboRolls.push({
    jumbo_lot_id: '05/11/2569-DEMO',
    prod_run_id: 'PRD-25691105-02-DEMO',
    operational_date: demoDate2,
    shift_code: 'ALL_DAY',
    formula_type: 'MACHINE',
    spec_desc: 'JUMBO MACHINE 50CM 20MIC [DEMO]',
    mic: '20',
    original_weight_kg: 320,
    rewound_weight_kg: 150,
    slit_weight_kg: 0,
    remaining_weight_kg: 170,
    unit_cost_per_kg: 52.4609,
    total_remaining_cost_thb: 8918.35,
    mass_balance_status: 'Balanced',
    status: 'Partial'
  });
  writeSheetRecords('jumbo_rolls', jumboRolls);

  // 6. rewinding_runs (-DEMO)
  const rewindRuns = readSheetRecords('rewinding_runs');
  rewindRuns.push({
    rewind_run_id: 'RWD-25691104-01-DEMO',
    rewind_date: demoDate1,
    shift_code: 'MORNING',
    process_mode: 'STANDARD_REWIND',
    jumbo_lot_id: '04/11/2569-DEMO',
    lots_used_breakdown_json: JSON.stringify([{
      jumbo_lot_id: '04/11/2569-DEMO',
      formula_type: 'HAND',
      process_mode: 'STANDARD_REWIND',
      used_kg: 240,
      unit_cost_per_kg: 51.1197,
      cost_thb: 12268.73
    }]),
    job_no: 'JOB-256911-01-DEMO',
    product_spec: 'ฟิล์มยืดพันมือ 50cm x 15mic x 2.0kg [HR-1] [DEMO]',
    rolls_produced_qty: 120,
    net_film_weight_per_roll_kg: 2.00,
    total_net_film_weight_kg: 240.00,
    lot_unit_cost_per_kg: 51.1197,
    allocated_film_cost_thb: 12268.73,
    recorded_by: actorName || 'Admin [DEMO]',
    status: 'Active'
  });
  rewindRuns.push({
    rewind_run_id: 'RWD-25691105-02-DEMO',
    rewind_date: demoDate2,
    shift_code: 'MORNING',
    process_mode: 'STANDARD_REWIND',
    jumbo_lot_id: '05/11/2569-DEMO',
    lots_used_breakdown_json: JSON.stringify([{
      jumbo_lot_id: '05/11/2569-DEMO',
      formula_type: 'MACHINE',
      process_mode: 'STANDARD_REWIND',
      used_kg: 150,
      unit_cost_per_kg: 52.4609,
      cost_thb: 7869.14
    }]),
    job_no: 'JOB-256911-02-DEMO',
    product_spec: 'ฟิล์มยืดพันเครื่อง 50cm x 20mic x 15.0kg [MR-1] [DEMO]',
    rolls_produced_qty: 10,
    net_film_weight_per_roll_kg: 15.00,
    total_net_film_weight_kg: 150.00,
    lot_unit_cost_per_kg: 52.4609,
    allocated_film_cost_thb: 7869.14,
    recorded_by: actorName || 'Admin [DEMO]',
    status: 'Active'
  });
  writeSheetRecords('rewinding_runs', rewindRuns);

  // 7. jobs (-DEMO)
  const jobs = readSheetRecords('jobs');
  jobs.push({
    job_no: 'JOB-256911-01-DEMO',
    job_date: demoDate1,
    customer_code: '0009',
    customer_name: 'บจก. เทย์แม็กซ์ ไวร์ โรป อินดัสตรี้ คอร์ป [DEMO]',
    product_code: '00-0085-',
    product_desc: 'ฟิล์มยืดพันมือ 50cm x 15mic x 2.0kg (สุทธิ) [HR-1] [DEMO]',
    pathway_type: 'HAND_JUMBO',
    formula_type: 'HAND',
    mic: '15',
    film_spec: '50CM x 15MIC',
    net_film_weight_per_roll_kg: 2.00,
    order_rolls_qty: 120,
    produced_rolls_qty: 120,
    total_net_film_weight_kg: 240.00,
    core_code: '00-0167-',
    core_qty_req: 120,
    core_unit_cost: 7.15,
    box_code: '00-0173-',
    box_qty_req: 20,
    box_unit_cost: 11.34,
    plug_code: '00-0172-',
    plug_qty_req: 0,
    plug_unit_cost: 1.00,
    jumbo_lot_ref: '04/11/2569-DEMO',
    film_cost_thb: 12268.73,
    packaging_cost_thb: 1084.80,
    conversion_cost_thb: 2208.00,
    total_job_cost_thb: 15561.53,
    cost_per_roll_thb: 129.6794,
    cost_per_kg_thb: 64.8397,
    prod_status: 'Completed',
    costing_status: 'Calculated',
    version: '1'
  });
  jobs.push({
    job_no: 'JOB-256911-02-DEMO',
    job_date: demoDate2,
    customer_code: '0015',
    customer_name: 'บจก. สยามโลจิสติกส์ แอนด์ แพ็คเกจจิ้ง [DEMO]',
    product_code: '00-0102-',
    product_desc: 'ฟิล์มยืดพันเครื่อง 50cm x 20mic x 15.0kg (สุทธิ) [MR-1] [DEMO]',
    pathway_type: 'MACHINE_JUMBO',
    formula_type: 'MACHINE',
    mic: '20',
    film_spec: '50CM x 20MIC',
    net_film_weight_per_roll_kg: 15.00,
    order_rolls_qty: 10,
    produced_rolls_qty: 10,
    total_net_film_weight_kg: 150.00,
    core_code: '00-0338-',
    core_qty_req: 10,
    core_unit_cost: 23.27,
    box_code: '00-0218-',
    box_qty_req: 10,
    box_unit_cost: 10.61,
    plug_code: '00-0172-',
    plug_qty_req: 0,
    plug_unit_cost: 1.00,
    jumbo_lot_ref: '05/11/2569-DEMO',
    film_cost_thb: 7869.14,
    packaging_cost_thb: 338.80,
    conversion_cost_thb: 1275.00,
    total_job_cost_thb: 9482.94,
    cost_per_roll_thb: 948.2940,
    cost_per_kg_thb: 63.2196,
    prod_status: 'Completed',
    costing_status: 'Calculated',
    version: '1'
  });
  writeSheetRecords('jobs', jobs);

  // 8. job_material_issues (-DEMO)
  const pkgIssues = readSheetRecords('job_material_issues');
  pkgIssues.push({
    job_issue_doc_id: 'JPK-JOB-256911-01-DEMO',
    job_no: 'JOB-256911-01-DEMO',
    issue_date: demoDate1,
    customer_ref: 'บจก. เทย์แม็กซ์ ไวร์ โรป อินดัสตรี้ คอร์ป [DEMO]',
    core_code: '00-0167-',
    core_req_qty: 120,
    core_issued_qty: 122,
    core_unit_cost: 7.15,
    core_total_cost: 872.30,
    box_code: '00-0173-',
    box_req_qty: 20,
    box_issued_qty: 20,
    box_unit_cost: 11.34,
    box_total_cost: 226.80,
    plug_code: '00-0172-',
    plug_req_qty: 0,
    plug_issued_qty: 0,
    plug_unit_cost: 1.00,
    plug_total_cost: 0,
    total_allocated_pkg_cost: 1084.80,
    over_issue_variance_thb: 14.30,
    express_ref_docs: 'PD0006378-DEMO',
    version: '1',
    recorded_by: actorName || 'Admin [DEMO]',
    status: 'Pending Admin Approval'
  });
  pkgIssues.push({
    job_issue_doc_id: 'JPK-JOB-256911-02-DEMO',
    job_no: 'JOB-256911-02-DEMO',
    issue_date: demoDate2,
    customer_ref: 'บจก. สยามโลจิสติกส์ แอนด์ แพ็คเกจจิ้ง [DEMO]',
    core_code: '00-0338-',
    core_req_qty: 10,
    core_issued_qty: 10,
    core_unit_cost: 23.27,
    core_total_cost: 232.70,
    box_code: '00-0218-',
    box_req_qty: 10,
    box_issued_qty: 10,
    box_unit_cost: 10.61,
    box_total_cost: 106.10,
    plug_code: '00-0172-',
    plug_req_qty: 0,
    plug_issued_qty: 0,
    plug_unit_cost: 1.00,
    plug_total_cost: 0,
    total_allocated_pkg_cost: 338.80,
    over_issue_variance_thb: 0,
    express_ref_docs: 'PD0006380-DEMO',
    version: '1',
    recorded_by: actorName || 'Admin [DEMO]',
    status: 'Approved'
  });
  writeSheetRecords('job_material_issues', pkgIssues);

  // 9. sales_allocations (-DEMO)
  const sales = readSheetRecords('sales_allocations');
  sales.push({
    alloc_id: 'SAL-25691105-01-DEMO',
    invoice_no: 'IV6911-001-DEMO',
    invoice_date: demoDate2,
    doc_sub_type: 'INVOICE',
    customer_code: '0009',
    customer_name: 'บจก. เทย์แม็กซ์ ไวร์ โรป อินดัสตรี้ คอร์ป [DEMO]',
    product_code: '00-0085-',
    product_desc: 'ฟิล์มยืดพันมือ 50cm x 15mic x 2.0kg [HR-1] [DEMO]',
    job_no: 'JOB-256911-01-DEMO',
    jumbo_lot_id: '04/11/2569-DEMO',
    matching_method: 'EXPRESS_QUEUE_MATCH',
    sold_rolls_qty: 90,
    net_film_weight_sold_kg: 180.00,
    selling_price_per_roll: 165.00,
    discount_thb: 0,
    net_sales_thb: 14850.00,
    unit_cost_per_roll_thb: 129.6794,
    cogs_thb: 11671.15,
    gross_profit_thb: 3178.85,
    gross_margin_pct: 21.41,
    verified_by: actorName || 'Admin [DEMO]',
    status: 'Matched'
  });
  writeSheetRecords('sales_allocations', sales);

  // 10. unmatched_sales_queue (-DEMO)
  const queue = readSheetRecords('unmatched_sales_queue');
  queue.push({
    queue_id: 'QUE-25691105-01-DEMO',
    invoice_no: '773-0015-01-DEMO',
    invoice_date: demoDate2,
    customer_name: 'บจก. สยามโลจิสติกส์ แอนด์ แพ็คเกจจิ้ง [DEMO]',
    product_code: '00-0102-',
    product_desc: 'ฟิล์มยืดพันเครื่อง 50cm x 20mic x 15.0kg [MR-1] [DEMO]',
    sold_rolls_qty: 6,
    selling_price_per_roll: 1220.00,
    net_sales_thb: 7320.00,
    suggested_job_no: 'JOB-256911-02-DEMO',
    reason: 'พบ JOB สินค้าตรงกัน รอยืนยันตัดต้นทุน [DEMO]',
    status: 'Pending Match'
  });
  writeSheetRecords('unmatched_sales_queue', queue);

  // 11. inventory_valuation & audit log (-DEMO)
  recalculateInventoryValuation();
  appendAuditLog('SAFE_DEMO_ENGINE', 'CREATE-DEMO-SET', 'GENERATE_DEMO_DATA', 'Clean State', 'Demo Loaded [DEMO]', actorName || 'Admin', actorRole || 'Admin', 'สร้างชุดข้อมูลจำลองครบวงจร (-DEMO) สำหรับทดสอบระบบและรายงาน R01-R20', { demo_tag: '-DEMO' });

  return {
    status: 'success',
    success: true,
    message: 'สร้างชุดข้อมูลจำลองครบวงจร (-DEMO / [DEMO]) สำเร็จ! สามารถทดสอบดูความเชื่อมโยงทุกเมนูได้ทันที และกด CLEAR DEMO DATA เพื่อลบออกได้ทุกเมื่อ',
    data: getAllDatabaseTables()
  };
}

/**
 * ============================================================================
 * JSV PRODUCTION <-> JSV COSTING BRIDGE PATCH
 * ============================================================================
 * วิธีตั้งค่าใน Script Properties ของ JSV Costing:
 *   BRIDGE_SHARED_SECRET = JSVINTER2026 (ต้องตรงกับฝั่ง Production และ IMS)
 * ============================================================================
 */
function ensureCostingBridgeSheet_(ss) {
  const name = 'prod_costing_batches';
  let sh = ss.getSheetByName(name);
  const headers = [
    'batch_id', 'request_id', 'period_date', 'sent_by',
    'jumbo_count', 'jumbo_weight_kg', 'rewind_count', 'rewind_rolls',
    'rewind_weight_kg', 'off_spec_kg', 'payload_json', 'status', 'received_at'
  ];
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers])
      .setBackground('#0f172a').setFontColor('#ffffff').setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function ensureSheetColumnsAdditive_(sh, requiredHeaders) {
  const lastCol = sh.getLastColumn();
  if (lastCol === 0) {
    sh.getRange(1, 1, 1, requiredHeaders.length).setValues([requiredHeaders]);
    sh.setFrozenRows(1);
    return requiredHeaders.slice();
  }
  const existing = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function(h) { return String(h || '').trim(); });
  const missing = requiredHeaders.filter(function(h) { return existing.indexOf(h) === -1; });
  if (missing.length > 0) {
    sh.getRange(1, existing.length + 1, 1, missing.length).setValues([missing]);
    return existing.concat(missing);
  }
  return existing;
}

function ensureImsBridgeReceiptsSheet_(ss) {
  let sh = ss.getSheetByName('ims_bridge_receipts');
  const headers = [
    'receipt_id', 'event_id', 'request_id', 'event_type', 'payload_version',
    'source_system', 'source_doc_no', 'revision', 'original_doc_no', 'line_count',
    'receive_status', 'processing_status', 'pending_reason', 'received_at', 'updated_at'
  ];
  if (!sh) sh = ss.insertSheet('ims_bridge_receipts');
  ensureSheetColumnsAdditive_(sh, headers);
  return sh;
}

function ensureImsMaterialIssuesSheet_(ss) {
  let sh = ss.getSheetByName('ims_material_issues');
  const headers = [
    'issue_id', 'request_id', 'issue_no', 'issue_date', 'issued_by',
    'material_code', 'material_name', 'lot_no', 'qty_kg', 'express_status',
    'express_doc_no', 'received_at',
    'event_id', 'line_id', 'unit', 'weight_basis', 'costing_receipt_id',
    'receive_status', 'processing_status', 'pending_reason'
  ];
  if (!sh) sh = ss.insertSheet('ims_material_issues');
  ensureSheetColumnsAdditive_(sh, headers);
  return sh;
}

function ensureImsFgDispatchesSheet_(ss) {
  let sh = ss.getSheetByName('ims_fg_dispatches');
  const headers = [
    'dispatch_id', 'request_id', 'do_no', 'dispatch_date', 'warehouse_code',
    'so_no', 'job_no', 'lot_no', 'item_code', 'item_name', 'customer_name',
    'qty_rolls', 'net_weight_kg', 'dispatched_by', 'match_status',
    'express_invoice_no', 'matched_alloc_id', 'received_at',
    'event_id', 'line_id', 'sku', 'spec_detail', 'unit', 'weight_basis',
    'costing_receipt_id', 'receive_status', 'processing_status', 'pending_reason'
  ];
  if (!sh) sh = ss.insertSheet('ims_fg_dispatches');
  ensureSheetColumnsAdditive_(sh, headers);
  return sh;
}

function isPackagingBridgeItem_(itemCode, itemName, masterByCode) {
  const rawCode = String(itemCode || '').trim();
  const codeNoDash = rawCode.replace(/-+$/, '');
  const mMap = masterByCode || {};
  const master = mMap[rawCode] || mMap[rawCode + '-'] || mMap[codeNoDash] || mMap[codeNoDash + '-'] || null;
  if (master) {
    const cat = String(master.item_category || '').toUpperCase().trim();
    if (cat === 'CORE' || cat === 'BOX' || cat === 'PLUG' || cat === 'PACKAGING') return true;
    if (cat === 'RESIN') return false;
  }
  const nameLower = String(itemName || '').toLowerCase();
  if (/เม็ด|resin|lldpe|exceed|vistamaxx|กาว/.test(nameLower)) return false;
  if (/กล่อง|แกน|จุก|carton|box|core|plug/.test(nameLower)) return true;
  return false;
}

function ensureImsPackagingIssuesSheet_(ss) {
  let sh = ss.getSheetByName('ims_packaging_issues');
  const headers = [
    'pkg_issue_id', 'event_id', 'request_id', 'issue_no', 'issue_date',
    'from_warehouse', 'so_no', 'job_no', 'customer_name', 'sku',
    'item_code', 'item_name', 'lot_no', 'qty', 'unit',
    'issued_by', 'costing_receipt_id', 'receive_status', 'processing_status',
    'pending_reason', 'received_at'
  ];
  if (!sh) sh = ss.insertSheet('ims_packaging_issues');
  ensureSheetColumnsAdditive_(sh, headers);
  return sh;
}

function ensureImsReversalEventsSheet_(ss) {
  let sh = ss.getSheetByName('ims_reversal_events');
  const headers = [
    'reversal_id', 'event_id', 'request_id', 'event_type', 'rev_doc_no',
    'original_doc_no', 'original_event_id', 'tx_date', 'from_warehouse',
    'sku', 'item_code', 'lot_no', 'job_no', 'so_no', 'customer_name',
    'qty', 'unit', 'weight_kg', 'reason', 'issued_by',
    'costing_receipt_id', 'receive_status', 'processing_status', 'pending_reason', 'received_at'
  ];
  if (!sh) sh = ss.insertSheet('ims_reversal_events');
  ensureSheetColumnsAdditive_(sh, headers);
  return sh;
}

function findImsBridgeReceipt_(ss, eventId, requestId) {
  const sh = ensureImsBridgeReceiptsSheet_(ss);
  const vals = sh.getDataRange().getValues();
  if (vals.length <= 1) return null;
  const hdr = vals[0];
  const idxEvt = hdr.indexOf('event_id');
  const idxReq = hdr.indexOf('request_id');
  const keyE = String(eventId || '').trim();
  const keyR = String(requestId || '').trim();
  for (let i = 1; i < vals.length; i++) {
    const rE = idxEvt >= 0 ? String(vals[i][idxEvt] || '').trim() : '';
    const rR = idxReq >= 0 ? String(vals[i][idxReq] || '').trim() : '';
    if ((keyE && rE === keyE) || (keyR && rR === keyR)) {
      const obj = { _rowIndex: i + 1 };
      hdr.forEach(function(h, ci) { obj[String(h)] = vals[i][ci]; });
      return obj;
    }
  }
  return null;
}

function checkStaleRevision_(ss, eventType, sourceDocNo, incomingRev) {
  if (!sourceDocNo) return null;
  const sh = ensureImsBridgeReceiptsSheet_(ss);
  const vals = sh.getDataRange().getValues();
  if (vals.length <= 1) return null;
  const hdr = vals[0];
  const iType = hdr.indexOf('event_type');
  const iDoc = hdr.indexOf('source_doc_no');
  const iRev = hdr.indexOf('revision');
  for (let i = 1; i < vals.length; i++) {
    if (String(vals[i][iType] || '') === String(eventType) && String(vals[i][iDoc] || '').trim().toLowerCase() === String(sourceDocNo).trim().toLowerCase()) {
      const existingRev = Number(vals[i][iRev] || 1);
      if (Number(incomingRev || 1) < existingRev) {
        return existingRev;
      }
    }
  }
  return null;
}

function recordImsBridgeReceipt_(ss, rec) {
  const sh = ensureImsBridgeReceiptsSheet_(ss);
  const hdr = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function(h) { return String(h || '').trim(); });
  const rowArr = hdr.map(function(h) { return rec[h] !== undefined && rec[h] !== null ? rec[h] : ''; });
  const nextRow = Math.max(sh.getLastRow() + 1, 2);
  sh.getRange(nextRow, 1, 1, hdr.length).setValues([rowArr]);
  return rec;
}

function buildImsBridgeReceiptResponse_(opts) {
  return {
    status: opts.success === false ? 'error' : 'success',
    success: opts.success !== false,
    code: String(opts.code || (opts.success === false ? 'ERROR' : 'OK')),
    duplicate: opts.duplicate === true,
    eventId: String(opts.eventId || ''),
    requestId: String(opts.requestId || opts.eventId || ''),
    sourceDocNo: String(opts.sourceDocNo || ''),
    costingReceiptId: String(opts.costingReceiptId || ''),
    receiveStatus: String(opts.receiveStatus || 'รับข้อมูลแล้ว'),
    processingStatus: String(opts.processingStatus || ''),
    pendingReason: String(opts.pendingReason || ''),
    receivedAt: String(opts.receivedAt || ''),
    count: Number(opts.count || 0),
    message: String(opts.message || '')
  };
}

function handleCostingBridgePostIfApplicable(body) {
  const supported = [
    'receiveProductionCostingBatch',
    'receiveImsMaterialIssue',
    'receiveImsFgDispatch',
    'receiveImsPackagingIssue',
    'receiveImsReversalEvent',
    'checkImsEventStatus',
    'getSalesKpiBridge'
  ];
  if (!body || supported.indexOf(body.action) === -1) return null;
  const props = PropertiesService.getScriptProperties();
  const expectedSecret = props.getProperty('BRIDGE_SHARED_SECRET') || '';
  let isTrustedInternalBridge = false;
  try {
    isTrustedInternalBridge = (typeof Session !== 'undefined' && Session.getActiveUser && String(Session.getActiveUser().getEmail() || '') === 'bridge@jsv.local');
  } catch (eBridge) {}
  if (body.action === 'getSalesKpiBridge') {
    if (!isTrustedInternalBridge && expectedSecret && body.authToken !== expectedSecret) {
      return { status: 'error', success: false, code: 'UNAUTHORIZED', message: 'Invalid BRIDGE_SHARED_SECRET' };
    }
    return getSalesKpiBridge_(body.payload || {});
  }
  if (!isTrustedInternalBridge && (!expectedSecret || body.authToken !== expectedSecret)) {
    return { status: 'error', success: false, code: 'UNAUTHORIZED', message: 'Invalid BRIDGE_SHARED_SECRET' };
  }
  const meta = {
    eventId: String(body.eventId || body.requestId || '').trim(),
    requestId: String(body.requestId || body.eventId || '').trim(),
    eventType: String(body.eventType || '').trim(),
    payloadVersion: String(body.payloadVersion || '1.0').trim(),
    sourceSystem: String(body.sourceSystem || 'JSV_IMS').trim(),
    revision: Number(body.revision || 1)
  };
  if (body.action === 'receiveImsMaterialIssue') return receiveImsMaterialIssue(body.payload || {}, meta.requestId, meta);
  if (body.action === 'receiveImsFgDispatch') return receiveImsFgDispatch(body.payload || {}, meta.requestId, meta);
  if (body.action === 'receiveImsPackagingIssue') return receiveImsPackagingIssue(body.payload || {}, meta);
  if (body.action === 'receiveImsReversalEvent') return receiveImsReversalEvent(body.payload || {}, meta);
  if (body.action === 'checkImsEventStatus') return checkImsEventStatus(body.payload || {});
  return receiveProductionCostingBatch(body.payload || {}, meta.requestId);
}

function parseCostDateToYearMonth_(val) {
  const s = String(val || '').replace(/^'+/, '').trim();
  if (!s) return '';
  const iso = s.match(/^(\d{4})-(\d{1,2})/);
  if (iso) {
    let y = parseInt(iso[1], 10);
    if (y > 2400) y -= 543;
    return y + '-' + String(parseInt(iso[2], 10)).padStart(2, '0');
  }
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (dmy) {
    let y = parseInt(dmy[3], 10);
    if (y < 100) y += 2500;
    if (y > 2400) y -= 543;
    return y + '-' + String(parseInt(dmy[2], 10)).padStart(2, '0');
  }
  return '';
}

function getSalesKpiBridge_(payload) {
  const ym = String((payload && payload.yearMonth) || '').trim();
  const allocRows = readSheetRecords('sales_allocations') || [];
  const queueRows = readSheetRecords('unmatched_sales_queue') || [];
  const allocations = [];
  const pendingFilm = [];

  allocRows.forEach(function(r) {
    if (String(r.status || '') === 'Cancelled') return;
    const rowYm = parseCostDateToYearMonth_(r.invoice_date);
    if (ym && rowYm && rowYm !== ym) return;
    if (ym && !rowYm) return;
    allocations.push({
      invoice_no: String(r.invoice_no || '').trim(),
      invoice_date: String(r.invoice_date || '').trim(),
      year_month: rowYm,
      customer_code: String(r.customer_code || '').trim(),
      customer_name: String(r.customer_name || '').trim(),
      product_code: String(r.product_code || '').replace(/^'+/, '').trim(),
      net_sales_thb: toSafeNumber(r.net_sales_thb, 2),
      cogs_thb: toSafeNumber(r.cogs_thb, 2),
      gross_profit_thb: toSafeNumber(r.gross_profit_thb, 2),
      gross_margin_pct: toSafeNumber(r.gross_margin_pct, 2)
    });
  });

  queueRows.forEach(function(q) {
    const st = String(q.status || '');
    if (st === 'Matched' || st === 'Cancelled') return;
    const rowYm = parseCostDateToYearMonth_(q.invoice_date);
    if (ym && rowYm && rowYm !== ym) return;
    if (ym && !rowYm) return;
    pendingFilm.push({
      invoice_no: String(q.invoice_no || '').trim(),
      invoice_date: String(q.invoice_date || '').trim(),
      year_month: rowYm,
      customer_name: String(q.customer_name || '').trim(),
      product_code: String(q.product_code || '').replace(/^'+/, '').trim(),
      net_sales_thb: toSafeNumber(q.net_sales_thb, 2)
    });
  });

  return {
    status: 'success',
    success: true,
    yearMonth: ym,
    allocations: allocations,
    pendingFilm: pendingFilm
  };
}

function checkImsEventStatus(payload) {
  const ss = getSpreadsheet();
  const eventId = String(payload.eventId || payload.requestId || '').trim();
  const docNo = String(payload.docNo || '').trim();
  const found = findImsBridgeReceipt_(ss, eventId, eventId);
  if (found) {
    return {
      status: 'success',
      success: true,
      found: true,
      eventId: String(found.event_id || eventId),
      sourceDocNo: String(found.source_doc_no || docNo),
      costingReceiptId: String(found.receipt_id || ''),
      receiveStatus: String(found.receive_status || 'รับข้อมูลแล้ว'),
      processingStatus: String(found.processing_status || ''),
      pendingReason: String(found.pending_reason || ''),
      receivedAt: String(found.received_at || '')
    };
  }
  return {
    status: 'success',
    success: true,
    found: false,
    eventId: eventId,
    sourceDocNo: docNo,
    message: 'ยังไม่พบ EventId นี้ในระบบ Costing'
  };
}

function receiveProductionCostingBatch(payload, requestId) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { status: 'error', success: false, message: 'Lock busy, please retry' };
  }
  try {
    const ss = getSpreadsheet();
    const sh = ensureCostingBridgeSheet_(ss);
    const data = sh.getDataRange().getValues();
    if (requestId && data.length > 1) {
      for (let i = 1; i < data.length; i++) {
        if (String(data[i][1]) === String(requestId)) {
          return {
            status: 'success',
            success: true,
            duplicate: true,
            batchId: String(data[i][0]),
            message: 'Batch already received (Idempotent)'
          };
        }
      }
    }

    const batchId = 'PCB-' + new Date().getTime();
    const nowStr = getThaiNowTimestamp();
    sh.appendRow([
      batchId,
      requestId || ('REQ-' + new Date().getTime()),
      String(payload.periodDate || ''),
      String(payload.sentBy || 'SYSTEM'),
      Number(payload.jumboCount || 0),
      Number(payload.jumboWeightKg || 0),
      Number(payload.rewindCount || 0),
      Number(payload.rewindRolls || 0),
      Number(payload.rewindWeightKg || 0),
      Number(payload.offSpecKg || 0),
      JSON.stringify(payload),
      'Pending Costing Review',
      nowStr
    ]);

    try {
      appendAuditLog(
        'COSTING_BRIDGE',
        batchId,
        'RECEIVE_PROD_BATCH',
        '-',
        'Pending Costing Review',
        String(payload.sentBy || 'JSV_PRODUCTION'),
        'Bridge',
        'รับยอดผลิตประจำวันที่ ' + (payload.periodDate || '-') + ' (Jumbo ' + (payload.jumboWeightKg || 0) + ' กก. / Rewind ' + (payload.rewindWeightKg || 0) + ' กก.)',
        { requestId: requestId }
      );
    } catch (ignoreAudit) {}

    return {
      status: 'success',
      success: true,
      batchId: batchId,
      message: 'รับข้อมูลผลิตเข้าคิว Costing สำเร็จ (' + batchId + ')'
    };
  } finally {
    lock.releaseLock();
  }
}


function receiveImsMaterialIssue(payload, requestId, meta) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return buildImsBridgeReceiptResponse_({ success: false, code: 'LOCK_BUSY', message: 'Lock busy, please retry' });
  try {
    const ss = getSpreadsheet();
    const sh = ensureImsMaterialIssuesSheet_(ss);
    const items = Array.isArray(payload.items) ? payload.items : [];
    const issueNoStr = String(payload.issueNo || payload.docNo || '').trim();
    const eventId = String((meta && meta.eventId) || requestId || issueNoStr || '').trim();
    const reqKey = String(requestId || eventId || issueNoStr || '').trim();
    const revision = Number((meta && meta.revision) || 1);

    if (!issueNoStr) return buildImsBridgeReceiptResponse_({ success: false, code: 'INVALID_PAYLOAD', eventId: eventId, message: 'Missing issueNo/docNo' });
    if (!items.length) return buildImsBridgeReceiptResponse_({ success: false, code: 'INVALID_PAYLOAD', eventId: eventId, sourceDocNo: issueNoStr, message: 'Empty items array' });

    // Validate all lines BEFORE writing any row (prevent partial-line ingestion)
    const pendingReasons = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i] || {};
      const matCode = String(it.materialCode || it.sku || it.itemCode || '').trim();
      const qtyKg = toSafeNumber(it.qtyKg !== undefined ? it.qtyKg : (it.weightKg !== undefined ? it.weightKg : it.qty), 4);
      if (!matCode) return buildImsBridgeReceiptResponse_({ success: false, code: 'INVALID_PAYLOAD', eventId: eventId, sourceDocNo: issueNoStr, message: 'Line ' + (i + 1) + ': missing materialCode/sku' });
      if (qtyKg <= 0) return buildImsBridgeReceiptResponse_({ success: false, code: 'INVALID_PAYLOAD', eventId: eventId, sourceDocNo: issueNoStr, message: 'Line ' + (i + 1) + ': qtyKg must be > 0 (unit=' + String(it.unit || '') + ')' });
      if (!String(it.lotNo || '').trim()) pendingReasons.push('รายการที่ ' + (i + 1) + ' (' + matCode + ') ไม่มี LOT');
    }

    // Idempotency check via durable receipts ledger first
    const prevReceipt = findImsBridgeReceipt_(ss, eventId, reqKey);
    if (prevReceipt) {
      return buildImsBridgeReceiptResponse_({
        success: true,
        code: 'DUPLICATE_EVENT',
        duplicate: true,
        eventId: String(prevReceipt.event_id || eventId),
        sourceDocNo: String(prevReceipt.source_doc_no || issueNoStr),
        costingReceiptId: String(prevReceipt.receipt_id || ''),
        receiveStatus: String(prevReceipt.receive_status || 'รับข้อมูลแล้ว'),
        processingStatus: String(prevReceipt.processing_status || 'รอตัด Express'),
        pendingReason: String(prevReceipt.pending_reason || ''),
        receivedAt: String(prevReceipt.received_at || ''),
        count: 0,
        message: 'ได้รับใบแจ้งเบิกวัตถุดิบ ' + eventId + ' แล้ว (Idempotent)'
      });
    }

    const newerRev = checkStaleRevision_(ss, 'IMS_RESIN_ISSUE', issueNoStr, revision);
    if (newerRev !== null) {
      return buildImsBridgeReceiptResponse_({
        success: false,
        code: 'STALE_REVISION',
        eventId: eventId,
        sourceDocNo: issueNoStr,
        message: 'ได้รับ revision เก่ากว่า (incoming=' + revision + ' < existing=' + newerRev + ')'
      });
    }

    // Composite key idempotency guard on target sheet
    const existingVals = sh.getDataRange().getValues();
    const hdr = existingVals[0].map(function(h) { return String(h || '').trim(); });
    const idxReq = hdr.indexOf('request_id');
    const idxNo = hdr.indexOf('issue_no');
    const idxMat = hdr.indexOf('material_code');
    const idxLot = hdr.indexOf('lot_no');
    const existingCompositeSet = {};
    for (let r = 1; r < existingVals.length; r++) {
      const comp = [
        idxNo >= 0 ? String(existingVals[r][idxNo] || '').trim() : '',
        idxMat >= 0 ? String(existingVals[r][idxMat] || '').trim() : '',
        idxLot >= 0 ? String(existingVals[r][idxLot] || '').trim() : ''
      ].join('|');
      if (comp !== '||') existingCompositeSet[comp] = true;
    }

    // Check if an out-of-order cancellation/reversal arrived BEFORE this document
    const priorReversal = findPriorReversalForDoc_(ss, issueNoStr);
    if (priorReversal) {
      pendingReasons.push('พบเอกสารยกเลิก/รับคืนล่วงหน้า (' + priorReversal.rev_doc_no + ')');
    }

    const nowStr = getThaiNowTimestamp();
    const receiptId = 'CRCP-MAT-' + new Date().getTime();
    const procStatus = pendingReasons.length > 0 ? 'รอตรวจสอบ' : 'รอตัด Express';
    const pendingReasonStr = pendingReasons.join(' | ');
    const masterByCodeRcv = buildMasterByCodeMap_(readSheetRecords('master_items'));
    const pkgShAuto = ensureImsPackagingIssuesSheet_(ss);
    const pkgHdrAuto = pkgShAuto.getDataRange().getValues()[0].map(function(h) { return String(h || '').trim(); });
    const rowsToInsert = [];
    const pkgRowsToInsert = [];

    items.forEach(function(it, idx) {
      const matCode = String(it.materialCode || it.sku || it.itemCode || '').trim();
      const matName = String(it.materialName || it.specName || '').trim();
      const lotNo = String(it.lotNo || '').trim();
      const compKey = issueNoStr + '|' + matCode + '|' + lotNo;
      if (issueNoStr && existingCompositeSet[compKey]) return;
      const qtyVal = toSafeNumber(it.qtyKg !== undefined ? it.qtyKg : (it.weightKg !== undefined ? it.weightKg : it.qty), 4);

      if (isPackagingBridgeItem_(matCode, matName, masterByCodeRcv)) {
        const pkgObj = {
          pkg_issue_id: 'IPK-' + new Date().getTime() + '-' + idx,
          event_id: eventId,
          request_id: reqKey,
          issue_no: issueNoStr,
          issue_date: String(payload.issueDate || payload.txDate || ''),
          from_warehouse: String(payload.fromWarehouse || payload.warehouseCode || 'WH-02'),
          so_no: String(it.soNo || payload.soNo || ''),
          job_no: String(it.jobNo || payload.jobNo || ''),
          customer_name: String(it.customerName || payload.customerName || ''),
          sku: String(it.sku || matCode),
          item_code: matCode,
          item_name: matName,
          lot_no: lotNo,
          qty: qtyVal,
          unit: String(it.unit || 'ชิ้น'),
          issued_by: String(payload.issuedBy || 'Warehouse'),
          costing_receipt_id: receiptId,
          receive_status: 'รับข้อมูลแล้ว (คัดแยกอัตโนมัติ)',
          processing_status: 'รอตรวจสอบ',
          pending_reason: pendingReasonStr,
          received_at: nowStr
        };
        pkgRowsToInsert.push(pkgHdrAuto.map(function(h) { return pkgObj[h] !== undefined ? pkgObj[h] : ''; }));
        existingCompositeSet[compKey] = true;
        return;
      }

      const rowObj = {
        issue_id: 'IMI-' + new Date().getTime() + '-' + idx,
        request_id: reqKey,
        issue_no: issueNoStr,
        issue_date: String(payload.issueDate || payload.txDate || ''),
        issued_by: String(payload.issuedBy || 'Warehouse'),
        material_code: matCode,
        material_name: matName,
        lot_no: lotNo,
        qty_kg: qtyVal,
        express_status: procStatus,
        express_doc_no: '',
        received_at: nowStr,
        event_id: eventId,
        line_id: String(it.lineId || it.txId || (issueNoStr + '-L' + (idx + 1))),
        unit: String(it.unit || 'กก.'),
        weight_basis: String(it.weightBasis || 'NET'),
        costing_receipt_id: receiptId,
        receive_status: 'รับข้อมูลแล้ว',
        processing_status: procStatus,
        pending_reason: pendingReasonStr
      };
      rowsToInsert.push(hdr.map(function(h) { return rowObj[h] !== undefined ? rowObj[h] : ''; }));
      existingCompositeSet[compKey] = true;
    });

    // Atomic batch write (all lines together) + durable receipt record BEFORE returning confirmation
    if (rowsToInsert.length > 0) {
      const startRow = Math.max(sh.getLastRow() + 1, 2);
      sh.getRange(startRow, 1, rowsToInsert.length, hdr.length).setValues(rowsToInsert);
    }
    if (pkgRowsToInsert.length > 0) {
      const startPkgRow = Math.max(pkgShAuto.getLastRow() + 1, 2);
      pkgShAuto.getRange(startPkgRow, 1, pkgRowsToInsert.length, pkgHdrAuto.length).setValues(pkgRowsToInsert);
    }

    recordImsBridgeReceipt_(ss, {
      receipt_id: receiptId,
      event_id: eventId,
      request_id: reqKey,
      event_type: 'IMS_RESIN_ISSUE',
      payload_version: String((meta && meta.payloadVersion) || '2.0'),
      source_system: String((meta && meta.sourceSystem) || 'JSV_IMS'),
      source_doc_no: issueNoStr,
      revision: revision,
      original_doc_no: '',
      line_count: rowsToInsert.length + pkgRowsToInsert.length,
      receive_status: 'รับข้อมูลแล้ว',
      processing_status: procStatus,
      pending_reason: pendingReasonStr,
      received_at: nowStr,
      updated_at: nowStr
    });
    SpreadsheetApp.flush();

    const totalInserted = rowsToInsert.length + pkgRowsToInsert.length;
    return buildImsBridgeReceiptResponse_({
      success: true,
      code: 'OK',
      duplicate: totalInserted === 0 && items.length > 0,
      eventId: eventId,
      requestId: reqKey,
      sourceDocNo: issueNoStr,
      costingReceiptId: receiptId,
      receiveStatus: 'รับข้อมูลแล้ว',
      processingStatus: procStatus,
      pendingReason: pendingReasonStr,
      receivedAt: nowStr,
      count: totalInserted,
      message: totalInserted > 0
        ? 'บันทึกใบแจ้งเบิกเข้าคิว Costing แล้ว (เม็ด ' + rowsToInsert.length + ' / บรรจุภัณฑ์ ' + pkgRowsToInsert.length + ' รายการ)'
        : 'ใบแจ้งเบิกนี้ถูกบันทึกไว้แล้ว (ไม่บันทึกซ้ำ)'
    });
  } finally {
    lock.releaseLock();
  }
}

/**
 * Webhook ปลายทางรับรายการจ่ายสินค้าสำเร็จรูป (FG Dispatch) จากคลัง IMS WH-03
 * พักไว้ในคิว ims_fg_dispatches (Pending Express 773 หรือ รอตรวจสอบ) เพื่อทำ 3-Way Check ก่อนตัด COGS
 */
function receiveImsFgDispatch(payload, requestId, meta) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return buildImsBridgeReceiptResponse_({ success: false, code: 'LOCK_BUSY', message: 'Lock busy, please retry' });
  try {
    const ss = getSpreadsheet();
    const sh = ensureImsFgDispatchesSheet_(ss);
    const doNo = String(payload.doNo || payload.docNo || payload.dispatchNo || '').trim();
    const eventId = String((meta && meta.eventId) || requestId || payload.requestId || doNo || '').trim();
    const reqKey = String(requestId || eventId || doNo || '').trim();
    const revision = Number((meta && meta.revision) || 1);
    const dispatchDate = String(payload.dispatchDate || payload.txDate || payload.date || getThaiTodayDateString()).trim();
    const whCode = String(payload.warehouseCode || payload.fromWarehouse || payload.warehouse || 'WH-03').trim();
    const dispatchedBy = String(payload.dispatchedBy || payload.issuedBy || 'Warehouse WH-03').trim();

    if (!doNo) return buildImsBridgeReceiptResponse_({ success: false, code: 'INVALID_PAYLOAD', eventId: eventId, message: 'Missing doNo/docNo' });

    const items = Array.isArray(payload.items) && payload.items.length > 0
      ? payload.items
      : (payload.itemCode || payload.productCode ? [{
          soNo: payload.soNo || payload.SONo || '',
          jobNo: payload.jobNo || payload.JobNo || '',
          lotNo: payload.lotNo || payload.LotNo || '',
          itemCode: payload.itemCode || payload.productCode || '',
          itemName: payload.itemName || payload.productName || '',
          customerName: payload.customerName || payload.CustomerName || '',
          qtyRolls: payload.qtyRolls || payload.qty || 0,
          netWeightKg: payload.netWeightKg || payload.netKg || 0
        }] : []);
    if (!items.length) return buildImsBridgeReceiptResponse_({ success: false, code: 'INVALID_PAYLOAD', eventId: eventId, sourceDocNo: doNo, message: 'Empty items array' });

    // Validate all lines BEFORE writing any row (prevent partial-line ingestion)
    const pendingReasons = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i] || {};
      const code = String(it.itemCode || it.sku || it.productCode || '').trim();
      const qtyRolls = toSafeNumber(it.qtyRolls !== undefined ? it.qtyRolls : it.qty, 4);
      if (!code) return buildImsBridgeReceiptResponse_({ success: false, code: 'INVALID_PAYLOAD', eventId: eventId, sourceDocNo: doNo, message: 'Line ' + (i + 1) + ': missing itemCode/sku' });
      if (qtyRolls <= 0) return buildImsBridgeReceiptResponse_({ success: false, code: 'INVALID_PAYLOAD', eventId: eventId, sourceDocNo: doNo, message: 'Line ' + (i + 1) + ': qty must be > 0' });
      const jNo = String(it.jobNo || it.JobNo || payload.jobNo || '').trim();
      const lNo = String(it.lotNo || it.LotNo || it.finishedLot || '').trim();
      if (!jNo) pendingReasons.push('รายการที่ ' + (i + 1) + ' (' + code + ') ไม่มีเลข JOB');
      if (!lNo) pendingReasons.push('รายการที่ ' + (i + 1) + ' (' + code + ') ไม่มีเลข LOT');
    }

    // Idempotency check via durable receipts ledger
    const prevReceipt = findImsBridgeReceipt_(ss, eventId, reqKey);
    if (prevReceipt) {
      return buildImsBridgeReceiptResponse_({
        success: true,
        code: 'DUPLICATE_EVENT',
        duplicate: true,
        eventId: String(prevReceipt.event_id || eventId),
        sourceDocNo: String(prevReceipt.source_doc_no || doNo),
        costingReceiptId: String(prevReceipt.receipt_id || ''),
        receiveStatus: String(prevReceipt.receive_status || 'รับข้อมูลแล้ว'),
        processingStatus: String(prevReceipt.processing_status || 'Pending Express 773'),
        pendingReason: String(prevReceipt.pending_reason || ''),
        receivedAt: String(prevReceipt.received_at || ''),
        count: 0,
        message: 'ได้รับใบจ่ายสินค้า FG ' + eventId + ' แล้ว (Idempotent)'
      });
    }

    const newerRev = checkStaleRevision_(ss, 'IMS_FG_DISPATCH', doNo, revision);
    if (newerRev !== null) {
      return buildImsBridgeReceiptResponse_({
        success: false,
        code: 'STALE_REVISION',
        eventId: eventId,
        sourceDocNo: doNo,
        message: 'ได้รับ revision เก่ากว่า (incoming=' + revision + ' < existing=' + newerRev + ')'
      });
    }

    const existingVals = sh.getDataRange().getValues();
    const hdr = existingVals[0].map(function(h) { return String(h || '').trim(); });
    const idxDo = hdr.indexOf('do_no');
    const idxJob = hdr.indexOf('job_no');
    const idxLot = hdr.indexOf('lot_no');
    const idxCode = hdr.indexOf('item_code');
    const idxLine = hdr.indexOf('line_id');
    const existingCompositeSet = {};
    for (let r = 1; r < existingVals.length; r++) {
      const comp = [
        idxDo >= 0 ? String(existingVals[r][idxDo] || '').trim() : '',
        idxJob >= 0 ? String(existingVals[r][idxJob] || '').trim() : '',
        idxLot >= 0 ? String(existingVals[r][idxLot] || '').trim() : '',
        idxCode >= 0 ? String(existingVals[r][idxCode] || '').trim() : '',
        idxLine >= 0 ? String(existingVals[r][idxLine] || '').trim() : ''
      ].join('|');
      if (comp !== '||||') existingCompositeSet[comp] = true;
    }

    const priorReversal = findPriorReversalForDoc_(ss, doNo);
    if (priorReversal) {
      pendingReasons.push('พบเอกสารยกเลิก/รับคืนล่วงหน้า (' + priorReversal.rev_doc_no + ')');
    }

    const nowStr = getThaiNowTimestamp();
    const receiptId = 'CRCP-FG-' + new Date().getTime();
    const procStatus = pendingReasons.length > 0 ? 'รอตรวจสอบ' : 'Pending Express 773';
    const pendingReasonStr = pendingReasons.join(' | ');
    const rowsToInsert = [];

    items.forEach(function(it, idx) {
      const soNo = String(it.soNo || it.SONo || payload.soNo || payload.SONo || '').trim();
      const jobNo = String(it.jobNo || it.JobNo || payload.jobNo || payload.JobNo || '').trim();
      const lotNo = String(it.lotNo || it.LotNo || it.finishedLot || '').trim();
      const itemCode = String(it.itemCode || it.sku || it.productCode || '').trim();
      const itemName = String(it.specName || it.itemName || it.productName || '').trim();
      const customerName = String(it.customerName || it.CustomerName || payload.customerName || payload.CustomerName || '').trim();
      const lineId = String(it.lineId || it.txId || (doNo + '-L' + (idx + 1))).trim();
      const compKey = [doNo, jobNo, lotNo, itemCode, lineId].join('|');
      if (doNo && existingCompositeSet[compKey]) return;

      const rowObj = {
        dispatch_id: 'FGD-' + new Date().getTime() + '-' + idx,
        request_id: reqKey,
        do_no: doNo,
        dispatch_date: dispatchDate,
        warehouse_code: whCode,
        so_no: soNo,
        job_no: jobNo,
        lot_no: lotNo,
        item_code: itemCode,
        item_name: itemName,
        customer_name: customerName,
        qty_rolls: toSafeNumber(it.qtyRolls !== undefined ? it.qtyRolls : it.qty, 2),
        net_weight_kg: toSafeNumber(it.netWeightKg !== undefined ? it.netWeightKg : (it.weightKg !== undefined ? it.weightKg : it.netKg), 4),
        dispatched_by: dispatchedBy,
        match_status: procStatus,
        express_invoice_no: '',
        matched_alloc_id: '',
        received_at: nowStr,
        event_id: eventId,
        line_id: lineId,
        sku: String(it.sku || ''),
        spec_detail: String(it.specDetail || ''),
        unit: String(it.unit || 'ม้วน'),
        weight_basis: String(it.weightBasis || 'NET'),
        costing_receipt_id: receiptId,
        receive_status: 'รับข้อมูลแล้ว',
        processing_status: procStatus,
        pending_reason: pendingReasonStr
      };
      rowsToInsert.push(hdr.map(function(h) { return rowObj[h] !== undefined ? rowObj[h] : ''; }));
      existingCompositeSet[compKey] = true;
    });

    if (rowsToInsert.length > 0) {
      const startRow = Math.max(sh.getLastRow() + 1, 2);
      sh.getRange(startRow, 1, rowsToInsert.length, hdr.length).setValues(rowsToInsert);
    }

    recordImsBridgeReceipt_(ss, {
      receipt_id: receiptId,
      event_id: eventId,
      request_id: reqKey,
      event_type: 'IMS_FG_DISPATCH',
      payload_version: String((meta && meta.payloadVersion) || '2.0'),
      source_system: String((meta && meta.sourceSystem) || 'JSV_IMS'),
      source_doc_no: doNo,
      revision: revision,
      original_doc_no: '',
      line_count: rowsToInsert.length,
      receive_status: 'รับข้อมูลแล้ว',
      processing_status: procStatus,
      pending_reason: pendingReasonStr,
      received_at: nowStr,
      updated_at: nowStr
    });
    SpreadsheetApp.flush();

    try {
      if (rowsToInsert.length > 0) {
        appendAuditLog('IMS_FG_DISPATCH', doNo || reqKey, 'RECEIVE_WH03_DISPATCH', 'WH-03 Dispatched', procStatus, dispatchedBy, 'IMS_BRIDGE', 'รับแจ้งจ่ายสินค้า FG จากคลัง ' + whCode + ' จำนวน ' + rowsToInsert.length + ' รายการ (' + receiptId + ')', { do_no: doNo, count: rowsToInsert.length, receipt_id: receiptId });
      }
    } catch (ignoreAudit) {}

    return buildImsBridgeReceiptResponse_({
      success: true,
      code: 'OK',
      duplicate: rowsToInsert.length === 0 && items.length > 0,
      eventId: eventId,
      requestId: reqKey,
      sourceDocNo: doNo,
      costingReceiptId: receiptId,
      receiveStatus: 'รับข้อมูลแล้ว',
      processingStatus: procStatus,
      pendingReason: pendingReasonStr,
      receivedAt: nowStr,
      count: rowsToInsert.length,
      message: rowsToInsert.length > 0
        ? 'บันทึกรายการจ่ายสินค้า FG เข้าคิว Costing แล้ว (' + rowsToInsert.length + ' รายการ | ' + procStatus + ')'
        : 'ใบจ่ายสินค้า FG นี้ถูกบันทึกไว้แล้ว (ไม่บันทึกซ้ำ)'
    });
  } finally {
    lock.releaseLock();
  }
}

function receiveImsPackagingIssue(payload, meta) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return buildImsBridgeReceiptResponse_({ success: false, code: 'LOCK_BUSY', message: 'Lock busy, please retry' });
  try {
    const ss = getSpreadsheet();
    const sh = ensureImsPackagingIssuesSheet_(ss);
    const docNo = String(payload.docNo || payload.issueNo || '').trim();
    const eventId = String((meta && meta.eventId) || docNo || '').trim();
    const reqKey = String((meta && meta.requestId) || eventId || '').trim();
    const revision = Number((meta && meta.revision) || 1);
    const items = Array.isArray(payload.items) ? payload.items : [];

    if (!docNo) return buildImsBridgeReceiptResponse_({ success: false, code: 'INVALID_PAYLOAD', eventId: eventId, message: 'Missing docNo' });
    if (!items.length) return buildImsBridgeReceiptResponse_({ success: false, code: 'INVALID_PAYLOAD', eventId: eventId, sourceDocNo: docNo, message: 'Empty packaging items array' });

    const pendingReasons = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i] || {};
      const sku = String(it.sku || it.itemCode || it.materialCode || '').trim();
      const qty = toSafeNumber(it.qty, 4);
      if (!sku) return buildImsBridgeReceiptResponse_({ success: false, code: 'INVALID_PAYLOAD', eventId: eventId, sourceDocNo: docNo, message: 'Line ' + (i + 1) + ': missing sku/itemCode' });
      if (qty <= 0) return buildImsBridgeReceiptResponse_({ success: false, code: 'INVALID_PAYLOAD', eventId: eventId, sourceDocNo: docNo, message: 'Line ' + (i + 1) + ': qty must be > 0' });
      const soNo = String(it.soNo || payload.soNo || payload.refDoc || '').trim();
      const jobNo = String(it.jobNo || '').trim();
      if (!soNo && !jobNo) pendingReasons.push('รายการที่ ' + (i + 1) + ' (' + sku + ') ไม่ระบุ SO/JOB อ้างอิง');
    }

    const prevReceipt = findImsBridgeReceipt_(ss, eventId, reqKey);
    if (prevReceipt) {
      return buildImsBridgeReceiptResponse_({
        success: true,
        code: 'DUPLICATE_EVENT',
        duplicate: true,
        eventId: String(prevReceipt.event_id || eventId),
        sourceDocNo: String(prevReceipt.source_doc_no || docNo),
        costingReceiptId: String(prevReceipt.receipt_id || ''),
        receiveStatus: String(prevReceipt.receive_status || 'รับข้อมูลแล้ว'),
        processingStatus: String(prevReceipt.processing_status || ''),
        pendingReason: String(prevReceipt.pending_reason || ''),
        receivedAt: String(prevReceipt.received_at || ''),
        count: 0,
        message: 'ได้รับใบเบิกบรรจุภัณฑ์ ' + eventId + ' แล้ว (Idempotent)'
      });
    }

    const hdr = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function(h) { return String(h || '').trim(); });
    const nowStr = getThaiNowTimestamp();
    const receiptId = 'CRCP-PKG-' + new Date().getTime();
    const procStatus = pendingReasons.length > 0 ? 'รอตรวจสอบ' : 'รอตรวจสอบ/ตัดบรรจุภัณฑ์';
    const pendingReasonStr = pendingReasons.join(' | ');

    const rowsToInsert = items.map(function(it, idx) {
      const rowObj = {
        pkg_issue_id: 'PKGI-' + new Date().getTime() + '-' + idx,
        event_id: eventId,
        request_id: reqKey,
        issue_no: docNo,
        issue_date: String(payload.txDate || payload.issueDate || ''),
        from_warehouse: String(payload.fromWarehouse || 'WH-02'),
        so_no: String(it.soNo || payload.soNo || payload.refDoc || ''),
        job_no: String(it.jobNo || ''),
        customer_name: String(it.customerName || payload.customerName || ''),
        sku: String(it.sku || it.materialCode || ''),
        item_code: String(it.itemCode || it.sku || ''),
        item_name: String(it.specName || it.materialName || ''),
        lot_no: String(it.lotNo || ''),
        qty: toSafeNumber(it.qty, 4),
        unit: String(it.unit || 'ชิ้น'),
        issued_by: String(payload.issuedBy || 'Warehouse'),
        costing_receipt_id: receiptId,
        receive_status: 'รับข้อมูลแล้ว',
        processing_status: procStatus,
        pending_reason: pendingReasonStr,
        received_at: nowStr
      };
      return hdr.map(function(h) { return rowObj[h] !== undefined ? rowObj[h] : ''; });
    });

    if (rowsToInsert.length > 0) {
      const startRow = Math.max(sh.getLastRow() + 1, 2);
      sh.getRange(startRow, 1, rowsToInsert.length, hdr.length).setValues(rowsToInsert);
    }

    recordImsBridgeReceipt_(ss, {
      receipt_id: receiptId,
      event_id: eventId,
      request_id: reqKey,
      event_type: 'IMS_PACKAGING_ISSUE',
      payload_version: String((meta && meta.payloadVersion) || '2.0'),
      source_system: String((meta && meta.sourceSystem) || 'JSV_IMS'),
      source_doc_no: docNo,
      revision: revision,
      original_doc_no: '',
      line_count: rowsToInsert.length,
      receive_status: 'รับข้อมูลแล้ว',
      processing_status: procStatus,
      pending_reason: pendingReasonStr,
      received_at: nowStr,
      updated_at: nowStr
    });
    SpreadsheetApp.flush();

    return buildImsBridgeReceiptResponse_({
      success: true,
      code: 'OK',
      duplicate: false,
      eventId: eventId,
      requestId: reqKey,
      sourceDocNo: docNo,
      costingReceiptId: receiptId,
      receiveStatus: 'รับข้อมูลแล้ว',
      processingStatus: procStatus,
      pendingReason: pendingReasonStr,
      receivedAt: nowStr,
      count: rowsToInsert.length,
      message: 'บันทึกรายการเบิกบรรจุภัณฑ์เข้าคิว Costing แล้ว (' + rowsToInsert.length + ' รายการ)'
    });
  } finally {
    lock.releaseLock();
  }
}

function findPriorReversalForDoc_(ss, origDocNo) {
  const sh = ss.getSheetByName('ims_reversal_events');
  if (!sh) return null;
  const vals = sh.getDataRange().getValues();
  if (vals.length <= 1) return null;
  const hdr = vals[0];
  const iOrig = hdr.indexOf('original_doc_no');
  const iRev = hdr.indexOf('rev_doc_no');
  for (let i = 1; i < vals.length; i++) {
    if (iOrig >= 0 && String(vals[i][iOrig] || '').trim().toLowerCase() === String(origDocNo || '').trim().toLowerCase()) {
      return { rev_doc_no: iRev >= 0 ? String(vals[i][iRev] || '') : '' };
    }
  }
  return null;
}

function receiveImsReversalEvent(payload, meta) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return buildImsBridgeReceiptResponse_({ success: false, code: 'LOCK_BUSY', message: 'Lock busy, please retry' });
  try {
    const ss = getSpreadsheet();
    const revSh = ensureImsReversalEventsSheet_(ss);
    const revDocNo = String(payload.docNo || '').trim();
    const origDocNo = String(payload.originalDocNo || payload.refDoc || '').trim();
    const eventType = String((meta && meta.eventType) || 'IMS_ISSUE_CANCEL').trim();
    const eventId = String((meta && meta.eventId) || revDocNo || '').trim();
    const reqKey = String((meta && meta.requestId) || eventId || '').trim();
    const items = Array.isArray(payload.items) ? payload.items : [];

    if (!revDocNo || !origDocNo) return buildImsBridgeReceiptResponse_({ success: false, code: 'INVALID_PAYLOAD', eventId: eventId, message: 'Missing docNo or originalDocNo' });
    if (!items.length) return buildImsBridgeReceiptResponse_({ success: false, code: 'INVALID_PAYLOAD', eventId: eventId, sourceDocNo: revDocNo, message: 'Empty reversal items array' });

    const prevReceipt = findImsBridgeReceipt_(ss, eventId, reqKey);
    if (prevReceipt) {
      return buildImsBridgeReceiptResponse_({
        success: true,
        code: 'DUPLICATE_EVENT',
        duplicate: true,
        eventId: String(prevReceipt.event_id || eventId),
        sourceDocNo: String(prevReceipt.source_doc_no || revDocNo),
        costingReceiptId: String(prevReceipt.receipt_id || ''),
        receiveStatus: String(prevReceipt.receive_status || 'รับข้อมูลแล้ว'),
        processingStatus: String(prevReceipt.processing_status || ''),
        pendingReason: String(prevReceipt.pending_reason || ''),
        receivedAt: String(prevReceipt.received_at || ''),
        count: 0,
        message: 'ได้รับรายการยกเลิก/รับคืน ' + eventId + ' แล้ว (Idempotent)'
      });
    }

    // Locate original document across FG Dispatches, Material Issues, and Packaging Issues
    const targetSheets = [
      { sh: ensureImsFgDispatchesSheet_(ss), docCol: 'do_no', statusCol: 'match_status', costedValues: ['Matched Express 773', 'Matched', 'Costed'] },
      { sh: ensureImsMaterialIssuesSheet_(ss), docCol: 'issue_no', statusCol: 'express_status', costedValues: ['ตัด Express แล้ว', 'Posted'] },
      { sh: ensureImsPackagingIssuesSheet_(ss), docCol: 'issue_no', statusCol: 'processing_status', costedValues: ['ประมวลผลต้นทุนแล้ว', 'Posted'] }
    ];

    let foundOrigRows = 0;
    let alreadyCosted = false;
    const isCancel = eventType === 'IMS_ISSUE_CANCEL';
    const newOrigStatus = isCancel ? 'Cancelled (IMS)' : 'Returned (IMS)';

    targetSheets.forEach(function(cfg) {
      const vals = cfg.sh.getDataRange().getValues();
      if (vals.length <= 1) return;
      const hdr = vals[0].map(function(h) { return String(h || '').trim(); });
      const iDoc = hdr.indexOf(cfg.docCol);
      const iSt = hdr.indexOf(cfg.statusCol);
      const iProc = hdr.indexOf('processing_status');
      const iPend = hdr.indexOf('pending_reason');
      if (iDoc < 0) return;

      for (let r = 1; r < vals.length; r++) {
        if (String(vals[r][iDoc] || '').trim().toLowerCase() !== origDocNo.toLowerCase()) continue;
        foundOrigRows++;
        const curSt = iSt >= 0 ? String(vals[r][iSt] || '').trim() : '';
        const isCosted = cfg.costedValues.indexOf(curSt) !== -1;
        if (isCosted) {
          alreadyCosted = true;
          if (iProc >= 0) cfg.sh.getRange(r + 1, iProc + 1).setValue('รอตรวจสอบ');
          if (iPend >= 0) cfg.sh.getRange(r + 1, iPend + 1).setValue('ต้นทางถูกยกเลิก/รับคืนหลังตัดต้นทุนแล้ว (' + revDocNo + ')');
        } else {
          if (iSt >= 0) cfg.sh.getRange(r + 1, iSt + 1).setValue(newOrigStatus);
          if (iProc >= 0) cfg.sh.getRange(r + 1, iProc + 1).setValue(newOrigStatus);
          if (iPend >= 0) cfg.sh.getRange(r + 1, iPend + 1).setValue((isCancel ? 'ยกเลิกจาก IMS: ' : 'รับคืนจาก IMS: ') + revDocNo);
        }
      }
    });

    const pendingReasons = [];
    if (foundOrigRows === 0) {
      pendingReasons.push('ได้รับรายการยกเลิก/รับคืนก่อนเอกสารต้นทาง (' + origDocNo + ')');
    }
    if (alreadyCosted) {
      pendingReasons.push('เอกสารต้นทาง ' + origDocNo + ' ถูกจับคู่/ตัดต้นทุนไปแล้ว ต้องตรวจสอบปรับปรุงต้นทุนด้วยมือ');
    }

    const nowStr = getThaiNowTimestamp();
    const receiptId = 'CRCP-REV-' + new Date().getTime();
    const procStatus = pendingReasons.length > 0 ? 'รอตรวจสอบ' : 'ปรับสถานะคิวแล้ว';
    const pendingReasonStr = pendingReasons.join(' | ');
    const hdr = revSh.getRange(1, 1, 1, revSh.getLastColumn()).getValues()[0].map(function(h) { return String(h || '').trim(); });

    const rowsToInsert = items.map(function(it, idx) {
      const rowObj = {
        reversal_id: 'REV-' + new Date().getTime() + '-' + idx,
        event_id: eventId,
        request_id: reqKey,
        event_type: eventType,
        rev_doc_no: revDocNo,
        original_doc_no: origDocNo,
        original_event_id: String(payload.originalEventId || ''),
        tx_date: String(payload.txDate || ''),
        from_warehouse: String(it.fromWarehouse || payload.fromWarehouse || ''),
        sku: String(it.sku || ''),
        item_code: String(it.itemCode || it.sku || ''),
        lot_no: String(it.lotNo || ''),
        job_no: String(it.jobNo || ''),
        so_no: String(it.soNo || ''),
        customer_name: String(it.customerName || ''),
        qty: toSafeNumber(it.qty, 4),
        unit: String(it.unit || ''),
        weight_kg: toSafeNumber(it.weightKg, 4),
        reason: String(payload.reason || ''),
        issued_by: String(payload.issuedBy || 'Warehouse'),
        costing_receipt_id: receiptId,
        receive_status: 'รับข้อมูลแล้ว',
        processing_status: procStatus,
        pending_reason: pendingReasonStr,
        received_at: nowStr
      };
      return hdr.map(function(h) { return rowObj[h] !== undefined ? rowObj[h] : ''; });
    });

    if (rowsToInsert.length > 0) {
      const startRow = Math.max(revSh.getLastRow() + 1, 2);
      revSh.getRange(startRow, 1, rowsToInsert.length, hdr.length).setValues(rowsToInsert);
    }

    recordImsBridgeReceipt_(ss, {
      receipt_id: receiptId,
      event_id: eventId,
      request_id: reqKey,
      event_type: eventType,
      payload_version: String((meta && meta.payloadVersion) || '2.0'),
      source_system: String((meta && meta.sourceSystem) || 'JSV_IMS'),
      source_doc_no: revDocNo,
      revision: Number((meta && meta.revision) || 1),
      original_doc_no: origDocNo,
      line_count: rowsToInsert.length,
      receive_status: 'รับข้อมูลแล้ว',
      processing_status: procStatus,
      pending_reason: pendingReasonStr,
      received_at: nowStr,
      updated_at: nowStr
    });
    SpreadsheetApp.flush();

    return buildImsBridgeReceiptResponse_({
      success: true,
      code: 'OK',
      duplicate: false,
      eventId: eventId,
      requestId: reqKey,
      sourceDocNo: revDocNo,
      costingReceiptId: receiptId,
      receiveStatus: 'รับข้อมูลแล้ว',
      processingStatus: procStatus,
      pendingReason: pendingReasonStr,
      receivedAt: nowStr,
      count: rowsToInsert.length,
      message: 'บันทึกรายการยกเลิก/รับคืนอ้างอิง ' + origDocNo + ' แล้ว (' + procStatus + ')'
    });
  } finally {
    lock.releaseLock();
  }
}

/**
 * คืนสถานะเอกสารบิลขาย (INV) และยอดจำนวนม้วน/ยอดเงินกลับเข้าคิว unmatched_sales_queue
 * เมื่อมีการยกเลิกหรือลบ JOB หรือรายการจับคู่ขาย (รองรับทั้งจับคู่เต็มจำนวนและ Partial Match)
 */
function restoreSalesQueueFromCancelledAllocation_(cancelledSale, queueRecords, reasonPrefix) {
  if (!cancelledSale || !Array.isArray(queueRecords)) return false;
  const invNo = String(cancelledSale.invoice_no || '').trim();
  if (!invNo) return false;
  const invUpper = invNo.toUpperCase();
  const prodCode = String(cancelledSale.product_code || '').trim();
  const cancelledRolls = Math.abs(toSafeNumber(cancelledSale.sold_rolls_qty, 4));
  const cancelledSales = Math.abs(toSafeNumber(cancelledSale.net_sales_thb, 2));
  if (cancelledRolls <= 0 && cancelledSales <= 0) return false;

  // หาแถวเดิมใน unmatched_sales_queue (เน้นตรงทั้ง invoice_no และ product_code ก่อน ถ้าไม่เจอค่อยหาจาก invoice_no)
  let matchIdx = -1;
  for (let i = 0; i < queueRecords.length; i++) {
    if (String(queueRecords[i].invoice_no || '').trim().toUpperCase() === invUpper
        && (!prodCode || String(queueRecords[i].product_code || '').trim() === prodCode)) {
      matchIdx = i;
      break;
    }
  }
  if (matchIdx === -1) {
    for (let i = 0; i < queueRecords.length; i++) {
      if (String(queueRecords[i].invoice_no || '').trim().toUpperCase() === invUpper) {
        matchIdx = i;
        break;
      }
    }
  }

  if (matchIdx >= 0) {
    const q = queueRecords[matchIdx];
    const prevSt = String(q.status || '');
    if (prevSt === 'Partial Match' || prevSt === 'Pending Match' || prevSt === 'Pending' || !prevSt) {
      q.sold_rolls_qty = toSafeNumber(toSafeNumber(q.sold_rolls_qty, 4) + cancelledRolls, 4);
      q.net_sales_thb = toSafeNumber(toSafeNumber(q.net_sales_thb, 2) + cancelledSales, 2);
    } else {
      // เคยถูกปิดเป็น Matched ไปแล้ว ให้คืนสถานะกลับมาเป็น Pending Match และกู้ยอดม้วน/ยอดเงินให้ไม่ต่ำกว่ายอดที่ยกเลิก
      q.sold_rolls_qty = Math.max(toSafeNumber(q.sold_rolls_qty, 4), cancelledRolls);
      q.net_sales_thb = Math.max(toSafeNumber(q.net_sales_thb, 2), cancelledSales);
    }
    q.status = 'Pending Match';
    q.suggested_job_no = '-';
    q.reason = reasonPrefix + ' (คืนยอด ' + cancelledRolls.toFixed(2) + ' ม้วน)';
    return true;
  }

  // หากไม่พบแถวเดิมในคิว (เช่น เคยลบคิวหรือบันทึกตรง) ให้สร้างแถวคืนคิวใหม่ให้อัตโนมัติ
  queueRecords.push({
    queue_id: 'QUE-RET-' + new Date().getTime().toString().slice(-6),
    invoice_no: invNo,
    invoice_date: formatDateToThaiBE(cancelledSale.invoice_date || getThaiTodayDateString()),
    customer_name: String(cancelledSale.customer_name || 'ลูกค้าทั่วไป').trim(),
    product_code: prodCode || '-',
    product_desc: String(cancelledSale.product_desc || 'ฟิล์มยืด').trim(),
    sold_rolls_qty: cancelledRolls,
    selling_price_per_roll: toSafeNumber(cancelledSale.selling_price_per_roll, 4),
    net_sales_thb: cancelledSales,
    suggested_job_no: '-',
    reason: reasonPrefix + ' (คืนยอด ' + cancelledRolls.toFixed(2) + ' ม้วน)',
    status: 'Pending Match'
  });
  return true;
}

// ============================================================================
// PHASE D (ROUTE 3): EXPRESS STTRN/ARTRN AUTO SYNC + 3-LAYER COST SPIKE GUARDRAIL
// ============================================================================
function ensureCostSpikeAlertsSheet_() {
  const ss = getSpreadsheet();
  let sh = ss.getSheetByName('cost_spike_alerts');
  if (!sh) {
    sh = ss.insertSheet('cost_spike_alerts');
    _cachedSheets.cost_spike_alerts = sh;
  }
  const headers = DB_SCHEMA.cost_spike_alerts;
  if (sh.getLastRow() === 0 || sh.getLastColumn() < headers.length) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  return sh;
}

function evaluateAndApplyMasterCostUpdate_(master, candidateCost, sourceDocNo, docDateStr, spikeAlertsArr) {
  if (!master) return { applied: false, blocked: false, alert: null };
  const oldCost = toSafeNumber(master.std_unit_cost, 4);
  const newCost = toSafeNumber(candidateCost, 4);
  if (newCost === oldCost) return { applied: false, blocked: false, alert: null };

  const itemCode = String(master.item_code || '').trim();
  const itemCat = String(master.item_category || '').toUpperCase().trim() || 'OTHER';
  const docNo = String(sourceDocNo || '-').trim();
  const isResinGroup = itemCat === 'RESIN' || itemCat === 'ADDITIVE' || ['00-0160-', '00-0161-', '00-0162-', '00-0478-'].indexOf(itemCode) !== -1;

  let ruleLayer = '';
  let alertReason = '';
  const absDiff = toSafeNumber(newCost - oldCost, 4);
  const pctChange = oldCost > 0 ? toSafeNumber(((newCost - oldCost) / oldCost) * 100, 2) : 0;
  const absPct = Math.abs(pctChange);
  const absDiffVal = Math.abs(absDiff);

  // Layer 1: Hard Sanity Check (<= 0 OR > +100% OR < -50%)
  if (newCost <= 0) {
    ruleLayer = 'LAYER1_HARD_BLOCK';
    alertReason = 'ราคาทุนใหม่จาก Express <= 0 (' + newCost + ' บาท) — ระบบระงับการทับราคาเดิมอัตโนมัติ';
  } else if (oldCost > 0 && (newCost > oldCost * 2.0 || newCost < oldCost * 0.5)) {
    ruleLayer = 'LAYER1_HARD_BLOCK';
    alertReason = 'ราคาทุนกระโดดผิดปกติ (' + (pctChange > 0 ? '+' : '') + pctChange.toFixed(1) + '% เกินกรอบ Hard Limit +100% / -50%) — ระบบระงับ 100%';
  } else if (oldCost > 0) {
    // Layer 2: Category Threshold
    if (isResinGroup && absPct > 10 && absDiffVal > 2.0) {
      ruleLayer = 'LAYER2_SPIKE_ALERT';
      alertReason = 'กลุ่มเม็ดพลาสติก/สารเติมแต่ง เปลี่ยนเกิน ±10% และ ±2.00 บาท/กก. (' + (pctChange > 0 ? '+' : '') + pctChange.toFixed(1) + '%, ' + (absDiff > 0 ? '+' : '') + absDiff.toFixed(2) + ' บาท)';
    } else if (!isResinGroup && absPct > 20 && absDiffVal > 1.0) {
      ruleLayer = 'LAYER2_SPIKE_ALERT';
      alertReason = 'กลุ่มบรรจุภัณฑ์ (' + itemCat + ') เปลี่ยนเกิน ±20% และ ±1.00 บาท/หน่วย (' + (pctChange > 0 ? '+' : '') + pctChange.toFixed(1) + '%, ' + (absDiff > 0 ? '+' : '') + absDiff.toFixed(2) + ' บาท)';
    }
  }

  if (ruleLayer) {
    const existingPending = (spikeAlertsArr || []).find(function(a) {
      return String(a.status || '') === 'PENDING_REVIEW' &&
        String(a.item_code || '').trim() === itemCode &&
        String(a.source_doc_no || '').trim() === docNo;
    });
    if (existingPending) {
      existingPending.detected_at = getThaiNowTimestamp();
      existingPending.new_unit_cost = newCost;
      existingPending.pct_change = pctChange;
      existingPending.abs_diff_thb = absDiff;
      existingPending.rule_layer = ruleLayer;
      existingPending.alert_reason = alertReason;
      return { applied: false, blocked: true, alert: existingPending };
    }
    const newAlert = {
      alert_id: 'SPK-' + new Date().getTime().toString().slice(-8) + '-' + String((spikeAlertsArr || []).length + 1).padStart(3, '0'),
      detected_at: getThaiNowTimestamp(),
      source_doc_no: docNo,
      doc_date: docDateStr || getThaiTodayDateString(),
      item_code: itemCode,
      item_name: String(master.item_name || itemCode),
      item_category: itemCat,
      old_unit_cost: oldCost,
      new_unit_cost: newCost,
      pct_change: pctChange,
      abs_diff_thb: absDiff,
      rule_layer: ruleLayer,
      alert_reason: alertReason,
      status: 'PENDING_REVIEW',
      resolved_by: '',
      resolved_at: '',
      resolution_note: ''
    };
    if (Array.isArray(spikeAlertsArr)) spikeAlertsArr.push(newAlert);
    return { applied: false, blocked: true, alert: newAlert };
  }

  master.std_unit_cost = newCost;
  return { applied: true, blocked: false, alert: null };
}

function syncExpressMaterialIssuesBatch_(rows, sourceTag) {
  const inputRows = Array.isArray(rows) ? rows : [];
  const lock = LockService.getScriptLock();
  const locked = lock.tryLock(20000);
  try {
    startTransactionContext();
    ensureCostSpikeAlertsSheet_();

    const masterItems = readSheetRecords('master_items');
    const masterByCode = buildMasterByCodeMap_(masterItems);
    const matIssues = readSheetRecords('material_issues');
    const pkgIssues = readSheetRecords('job_material_issues');
    const spikeAlerts = readSheetRecords('cost_spike_alerts');
    const importBatches = readSheetRecords('import_batches');

    const existingIssueKeys = {};
    matIssues.forEach(function(m) {
      existingIssueKeys[(String(m.express_doc_no || '').trim().toUpperCase() + '||' + String(m.material_code || '').trim().toUpperCase())] = true;
    });

    const groupedByDoc = {};
    inputRows.forEach(function(r) {
      const docNo = String((r && (r.docNo || r.expressDocNo)) || '').trim();
      const matCode = String((r && (r.materialCode || r.sku)) || '').replace(/^'+/, '').trim();
      // Only accept production material issues (PD*); skip internal company/office docs (OU*, PI*)
      if (!docNo || !/^PD/i.test(docNo) || !matCode) return;
      if (!groupedByDoc[docNo]) {
        groupedByDoc[docNo] = {
          docNo: docNo,
          docDate: formatDateToThaiBE(r.docDate || getThaiTodayDateString()),
          shiftCode: String(r.shiftCode || 'MORNING').trim() || 'MORNING',
          remarkJobNo: String(r.remarkJobNo || '-').trim() || '-',
          items: []
        };
      }
      groupedByDoc[docNo].items.push(r);
    });

    let addedResin = 0;
    let updatedPkgDocs = 0;
    let updatedMasterCosts = 0;
    let spikeAlertsCreated = 0;
    let skippedDuplicates = 0;

    Object.keys(groupedByDoc).forEach(function(docNo) {
      const grp = groupedByDoc[docNo];
      let coreCode = '-', coreReq = 0, coreIss = 0, coreCost = 0, coreTotal = 0;
      let boxCode = '-', boxReq = 0, boxIss = 0, boxCost = 0, boxTotal = 0;
      let plugCode = '-', plugReq = 0, plugIss = 0, plugCost = 0, plugTotal = 0;
      let hasPackaging = false;

      grp.items.forEach(function(item) {
        const matCode = String(item.materialCode || item.sku || '').trim();
        const master = masterByCode[matCode];
        const unitName = String(item.unitName || item.unit || '').trim();
        const rawQty = toSafeNumber(item.qty || 0, 4);
        const unitCostRaw = toSafeNumber(item.unitCostRaw != null ? item.unitCostRaw : item.unitCost, 4);
        const totalCostThb = toSafeNumber(item.totalCostThb != null ? item.totalCostThb : (rawQty * unitCostRaw), 2);
        const matNameStr = String((master && master.item_name) || item.materialName || '').trim();
        const isResin = (master && (master.item_category === 'RESIN' || master.item_category === 'ADDITIVE')) ||
          ['00-0160-', '00-0161-', '00-0162-', '00-0410-', '00-0478-'].indexOf(matCode) !== -1 ||
          /เม็ดพลาสติก|เม็ด|LLDPE|LDPE|HDPE|RESIN|ADDITIVE|กาว|สารเติมแต่ง/i.test(matNameStr);

        if (isResin) {
          const dupKey = docNo.toUpperCase() + '||' + matCode.toUpperCase();
          if (existingIssueKeys[dupKey]) {
            skippedDuplicates++;
            return;
          }
          const bagWeight = master ? toSafeNumber(master.bag_weight_kg, 2) : (matCode === '00-0478-' ? 1 : 25);
          const isBagUnit = unitName.indexOf('ถุง') !== -1 || unitName.indexOf('กระสอบ') !== -1 || unitName.toUpperCase() === 'BAG';
          const issuedKg = isBagUnit ? toSafeNumber(rawQty * bagWeight, 4) : rawQty;
          const unitCostPerKg = issuedKg > 0 ? toSafeNumber(totalCostThb / issuedKg, 4) : unitCostRaw;

          if (master) {
            const gRes = evaluateAndApplyMasterCostUpdate_(master, unitCostPerKg, docNo, grp.docDate, spikeAlerts);
            if (gRes.applied) updatedMasterCosts++;
            if (gRes.blocked && gRes.alert) spikeAlertsCreated++;
          }

          matIssues.push({
            issue_id: 'ISS-' + docNo + '-' + String(matIssues.length + 1).padStart(3, '0'),
            express_doc_no: docNo,
            issue_date: grp.docDate,
            shift_code: grp.shiftCode,
            material_code: matCode,
            material_name: master ? master.item_name : String(item.materialName || matCode),
            issued_qty_kg: issuedKg,
            used_mixing_qty_kg: 0,
            remaining_unmixed_kg: issuedKg,
            unit_cost_thb: unitCostPerKg,
            total_cost_thb: totalCostThb,
            fifo_status: 'Available',
            status: 'Active',
            remark_job_no: String(item.remarkJobNo || grp.remarkJobNo || '-')
          });
          existingIssueKeys[dupKey] = true;
          addedResin++;
        } else {
          const subCat = master ? String(master.item_category || '').toUpperCase() : '';
          const isCoreItem = subCat === 'CORE' || /0167|0168|0169|0170|0171|0177|0224|0331|0338|0340|0465|0556|0557|0558|0559|0575|0576/.test(matCode) || /แกน|CORE/i.test(matNameStr + ' ' + unitName);
          const isBoxItem = !isCoreItem && (subCat === 'BOX' || /0173|0174|0175|0176|0178|0179|0181|0182|0183|0184|0218|0339/.test(matCode) || /กล่อง|BOX/i.test(matNameStr + ' ' + unitName));
          const isPlugItem = !isCoreItem && !isBoxItem && (subCat === 'PLUG' || /0172/.test(matCode) || /จุก|PLUG/i.test(matNameStr + ' ' + unitName));
          if (isCoreItem) {
            hasPackaging = true;
            coreCode = matCode; coreReq += rawQty; coreIss += rawQty; coreCost = unitCostRaw; coreTotal += totalCostThb;
          } else if (isBoxItem) {
            hasPackaging = true;
            boxCode = matCode; boxReq += rawQty; boxIss += rawQty; boxCost = unitCostRaw; boxTotal += totalCostThb;
          } else if (isPlugItem) {
            hasPackaging = true;
            plugCode = matCode; plugReq += rawQty; plugIss += rawQty; plugCost = unitCostRaw; plugTotal += totalCostThb;
          }
          if (master) {
            const gPkg = evaluateAndApplyMasterCostUpdate_(master, unitCostRaw, docNo, grp.docDate, spikeAlerts);
            if (gPkg.applied) updatedMasterCosts++;
            if (gPkg.blocked && gPkg.alert) spikeAlertsCreated++;
          }
        }
      });

      if (hasPackaging) {
        const cleanSoRef = (function(raw) {
          const s = String(raw || '').trim();
          if (!s || s === '-' || /เบิกวัตถุดิบเข้าสู่กระบวนการผลิต/.test(s)) return '-';
          return s;
        })(grp.remarkJobNo);
        const pkgDocId = 'PKG-' + docNo;
        const existingPkg = pkgIssues.find(function(p) {
          return p.job_issue_doc_id === pkgDocId || p.express_ref_docs === docNo;
        });
        if (existingPkg && String(existingPkg.status || '') !== 'Available') {
          skippedDuplicates++;
        } else if (existingPkg) {
          if (cleanSoRef !== '-' && (String(existingPkg.job_no || '-') === '-' || /เบิกวัตถุดิบเข้าสู่กระบวนการผลิต/.test(String(existingPkg.job_no || '')))) {
            existingPkg.job_no = cleanSoRef;
            existingPkg.customer_ref = cleanSoRef;
            updatedPkgDocs++;
          } else {
            skippedDuplicates++;
          }
        } else {
          pkgIssues.push({
            job_issue_doc_id: pkgDocId,
            job_no: cleanSoRef,
            issue_date: grp.docDate,
            customer_ref: cleanSoRef,
            core_code: coreCode, core_req_qty: coreReq, core_issued_qty: coreIss, core_unit_cost: coreCost, core_total_cost: toSafeNumber(coreTotal, 2),
            box_code: boxCode, box_req_qty: boxReq, box_issued_qty: boxIss, box_unit_cost: boxCost, box_total_cost: toSafeNumber(boxTotal, 2),
            plug_code: plugCode, plug_req_qty: plugReq, plug_issued_qty: plugIss, plug_unit_cost: plugCost, plug_total_cost: toSafeNumber(plugTotal, 2),
            total_allocated_pkg_cost: toSafeNumber(coreTotal + boxTotal + plugTotal, 2),
            over_issue_variance_thb: 0,
            express_ref_docs: docNo,
            version: 1,
            recorded_by: String(sourceTag || 'EXPRESS_STTRN_DBF'),
            status: 'Available'
          });
          updatedPkgDocs++;
        }
      }
    });

    if (addedResin > 0) writeSheetRecords('material_issues', matIssues);
    if (updatedPkgDocs > 0) writeSheetRecords('job_material_issues', pkgIssues);
    if (updatedMasterCosts > 0) writeSheetRecords('master_items', masterItems);
    if (spikeAlertsCreated > 0) writeSheetRecords('cost_spike_alerts', spikeAlerts);

    if (addedResin > 0 || updatedPkgDocs > 0 || spikeAlertsCreated > 0) {
      importBatches.push({
        batch_id: 'IMP-DBF-' + new Date().getTime().toString().slice(-6),
        import_date: getThaiTodayDateString(),
        source_system: String(sourceTag || 'EXPRESS_STTRN_DBF'),
        doc_type: 'STTRN_AUTO_SYNC',
        file_name: 'STTRN.DBF',
        drive_file_id: '-',
        drive_file_url: '-',
        total_rows: inputRows.length,
        valid_rows: addedResin + updatedPkgDocs,
        error_rows: 0,
        imported_by: 'Express Auto Sync',
        status: 'Completed',
        file_hash: 'DBF-STTRN-' + new Date().toISOString().slice(0, 10)
      });
      writeSheetRecords('import_batches', importBatches);
    }

    let autoMatchRes = { matchedPkgCount: 0, matchedSalesCount: 0 };
    if (updatedPkgDocs > 0) {
      autoMatchRes = runCostingAutoMatchEngine_('EXPRESS_STTRN_AUTO', 'System');
    }

    return {
      success: true,
      synced: addedResin + updatedPkgDocs,
      addedResin: addedResin,
      updatedPkgDocs: updatedPkgDocs,
      autoMatchedPkgCount: autoMatchRes.matchedPkgCount || 0,
      updatedMasterCosts: updatedMasterCosts,
      spikeAlertsCreated: spikeAlertsCreated,
      pendingSpikeAlertsTotal: spikeAlerts.filter(function(a) { return String(a.status || '') === 'PENDING_REVIEW'; }).length,
      skippedDuplicates: skippedDuplicates,
      timestamp: new Date().toISOString()
    };
  } finally {
    if (locked) try { lock.releaseLock(); } catch (e) {}
    clearTransactionContext();
  }
}

function normalizeSoKey(val) {
  const s = String(val || '').trim().toUpperCase().replace(/^JOB-/, '');
  const m = s.match(/^SO0*(\d+)$/);
  return m ? ('SO' + m[1]) : s;
}

function normalizeCostCodeKey_(code) {
  return String(code || '').replace(/^'+/, '').trim().toUpperCase();
}

function normalizeCostCustKey_(name) {
  return String(name || '')
    .replace(/^(บริษัท|ห้างหุ้นส่วนจำกัด|หจก\.?|บจก\.?)\s*/g, '')
    .replace(/\s*(จำกัด|\(มหาชน\))\s*$/g, '')
    .replace(/[\s\.\-]+/g, '')
    .toLowerCase();
}

function isManufacturedFilmSalesItem_(prodCode, prodDesc, jobsList, mtoCatalog) {
  const normCode = normalizeCostCodeKey_(prodCode);
  const desc = String(prodDesc || '').trim();
  if (/ถุงมือ|สายรัด|กระดาษชำระ|ถุงขยะ|เศษผ้า|เทปใส|เทปผ้า|เทปน้ำตาล|สก๊อตเทป/i.test(desc)) return false;
  if (/ฟิล์มยืด|stretch\s*film|hand\s*roll|machine\s*roll|jumbo|mini\s*roll|slit/i.test(desc)) return true;
  if (normCode && (mtoCatalog || []).some(function(m) { return normalizeCostCodeKey_(m.express_code) === normCode; })) return true;
  if (normCode && (jobsList || []).some(function(j) { return normalizeCostCodeKey_(j.product_code) === normCode; })) return true;
  return false;
}

function runCostingAutoMatchEngine_(actorName, actorRole) {
  const actor = String(actorName || 'Express Auto Match');
  const role = String(actorRole || 'System');
  const jobs = readSheetRecords('jobs');
  const pkgIssues = readSheetRecords('job_material_issues');
  const sales = readSheetRecords('sales_allocations');
  const queue = readSheetRecords('unmatched_sales_queue');
  const sysSettings = readSheetRecords('system_settings');

  let mtoCatalog = [];
  const mtoRow = sysSettings.find(function(s) { return s.setting_key === 'MTO_SPEC_CATALOG_JSON'; });
  if (mtoRow && mtoRow.setting_value) {
    try { mtoCatalog = JSON.parse(mtoRow.setting_value); } catch (e) {}
  }
  if (!Array.isArray(mtoCatalog) || !mtoCatalog.length) mtoCatalog = getDefaultMtoSpecCatalog();

  let matchedPkgCount = 0;
  let pkgDirty = false;
  let jobsDirty = false;

  // Pass 1: Auto-link Available packaging issues (PKG-PD*) where express SO/JOB matches a non-cancelled JOB
  for (let p = 0; p < pkgIssues.length; p++) {
    const pkg = pkgIssues[p];
    if (String(pkg.status || '') !== 'Available') continue;
    const key1 = normalizeSoKey(pkg.job_no);
    const key2 = normalizeSoKey(pkg.customer_ref);
    if (!key1 && !key2) continue;

    for (let j = 0; j < jobs.length; j++) {
      const job = jobs[j];
      if (job.prod_status === 'Cancelled') continue;
      const jKey = normalizeSoKey(job.job_no);
      if (!jKey) continue;
      if ((key1 && jKey === key1) || (key2 && jKey === key2)) {
        if (toSafeNumber(job.packaging_cost_thb, 2) <= 0) {
          job.core_code = normalizeCostCodeKey_(pkg.core_code) || job.core_code || '-';
          job.core_qty_req = toSafeNumber(pkg.core_issued_qty, 2);
          job.core_unit_cost = toSafeNumber(pkg.core_unit_cost, 3);
          job.box_code = normalizeCostCodeKey_(pkg.box_code) || job.box_code || '-';
          job.box_qty_req = toSafeNumber(pkg.box_issued_qty, 2);
          job.box_unit_cost = toSafeNumber(pkg.box_unit_cost, 3);
          job.plug_code = normalizeCostCodeKey_(pkg.plug_code) || job.plug_code || '-';
          job.plug_qty_req = toSafeNumber(pkg.plug_issued_qty, 2);
          job.plug_unit_cost = toSafeNumber(pkg.plug_unit_cost, 3);
          job.packaging_cost_thb = toSafeNumber(pkg.total_allocated_pkg_cost || 0, 2);
          job.packaging_ref_doc = pkg.express_ref_docs || pkg.job_issue_doc_id || '-';

          const totalJobCost = toSafeNumber(toSafeNumber(job.film_cost_thb, 2) + job.packaging_cost_thb + toSafeNumber(job.conversion_cost_thb, 2), 2);
          const prodRolls = toSafeNumber(job.produced_rolls_qty || job.order_rolls_qty, 2);
          const netKg = toSafeNumber(job.total_net_film_weight_kg, 4);
          job.total_job_cost_thb = totalJobCost;
          job.cost_per_roll_thb = prodRolls > 0 ? toSafeNumber(totalJobCost / prodRolls, 4) : 0;
          job.cost_per_kg_thb = netKg > 0 ? toSafeNumber(totalJobCost / netKg, 4) : 0;
          jobsDirty = true;
        }
        pkg.job_no = job.job_no;
        pkg.status = 'Linked to JOB';
        pkgDirty = true;
        matchedPkgCount++;
        break;
      }
    }
  }

  // Pass 2: Build live remaining rolls per eligible Calculated JOB
  const soldByJob = {};
  sales.forEach(function(s) {
    if (s.status === 'Cancelled') return;
    const jNo = String(s.job_no || '').trim();
    if (!jNo) return;
    if (s.doc_sub_type === 'CREDIT_NOTE_GOOD') soldByJob[jNo] = (soldByJob[jNo] || 0) - toSafeNumber(s.sold_rolls_qty, 4);
    else if (s.doc_sub_type !== 'CREDIT_NOTE_PRICE') soldByJob[jNo] = (soldByJob[jNo] || 0) + toSafeNumber(s.sold_rolls_qty, 4);
  });

  const eligibleJobs = [];
  const remainingByJob = {};
  jobs.forEach(function(job) {
    if (job.prod_status === 'Cancelled') return;
    const costPerRoll = toSafeNumber(job.cost_per_roll_thb, 4);
    if (String(job.costing_status || '') !== 'Calculated' && costPerRoll <= 0) return;
    const rem = Math.max(0, toSafeNumber(toSafeNumber(job.produced_rolls_qty, 4) - (soldByJob[job.job_no] || 0), 4));
    if (rem > 0.0001) {
      remainingByJob[job.job_no] = rem;
      eligibleJobs.push(job);
    }
  });

  let matchedSalesCount = 0;
  let skippedAmbiguousCount = 0;
  let salesDirty = false;
  let queueDirty = false;

  for (let q = 0; q < queue.length; q++) {
    const item = queue[q];
    if (item.status === 'Matched' || item.status === 'Cancelled') continue;
    const qRolls = toSafeNumber(item.sold_rolls_qty, 4);
    if (qRolls <= 0) continue;
    if (!isManufacturedFilmSalesItem_(item.product_code, item.product_desc, jobs, mtoCatalog)) {
      continue;
    }

    const qProdKey = normalizeCostCodeKey_(item.product_code);
    const qSoKey = normalizeSoKey(item.suggested_job_no);
    const qCustKey = normalizeCostCustKey_(item.customer_name);
    const qReason = String(item.reason || '');
    const hasExplicitSoRef = Boolean(qSoKey && qSoKey !== '-' && (qReason.indexOf('อ้างอิงเลข SO/JOB') === 0 || qReason.indexOf('พบเลข JOB/SO (') === 0));

    let chosenJob = null;
    // Rule A: Explicit SO / JOB ref from Express + matching SKU + sufficient remaining rolls
    if (hasExplicitSoRef) {
      const exactMatches = eligibleJobs.filter(function(j) {
        return normalizeSoKey(j.job_no) === qSoKey &&
          normalizeCostCodeKey_(j.product_code) === qProdKey &&
          (remainingByJob[j.job_no] || 0) >= qRolls - 0.0001;
      });
      if (exactMatches.length === 1) {
        chosenJob = exactMatches[0];
      }
    }

    // Rule B: Unique eligible JOB matching normalized Customer Name + matching SKU + sufficient rolls
    if (!chosenJob && qCustKey && qProdKey) {
      const uniqueMatches = eligibleJobs.filter(function(j) {
        return normalizeCostCustKey_(j.customer_name) === qCustKey &&
          normalizeCostCodeKey_(j.product_code) === qProdKey &&
          (remainingByJob[j.job_no] || 0) >= qRolls - 0.0001;
      });
      if (uniqueMatches.length === 1) {
        chosenJob = uniqueMatches[0];
      } else if (uniqueMatches.length > 1) {
        const latestSuggest = uniqueMatches[uniqueMatches.length - 1].job_no;
        if (item.suggested_job_no !== latestSuggest) {
          item.suggested_job_no = latestSuggest;
          item.reason = 'พบหลาย JOB ที่ตรงสเป็ก (' + uniqueMatches.length + ' JOB) รอผู้ดูแลเลือกยืนยัน';
          queueDirty = true;
        }
      }
    }

    if (!chosenJob) {
      skippedAmbiguousCount++;
      continue;
    }

    const jobCostPerRoll = toSafeNumber(chosenJob.cost_per_roll_thb, 4);
    const netWeightPerRoll = toSafeNumber(chosenJob.net_film_weight_per_roll_kg, 4);
    const netWeightSold = toSafeNumber(qRolls * netWeightPerRoll, 4);
    const netSales = toSafeNumber(item.net_sales_thb, 2);
    const cogs = toSafeNumber(qRolls * jobCostPerRoll, 2);
    const gp = toSafeNumber(netSales - cogs, 2);
    const gpPct = Math.abs(netSales) > 0 ? toSafeNumber((gp / Math.abs(netSales)) * 100, 2) : 0;
    const allocId = 'SAL-AM-' + new Date().getTime().toString().slice(-6) + '-' + String(matchedSalesCount + 1).padStart(2, '0');

    sales.push({
      alloc_id: allocId,
      invoice_no: String(item.invoice_no || '').trim(),
      invoice_date: formatDateToThaiBE(item.invoice_date || getThaiTodayDateString()),
      doc_sub_type: 'INVOICE',
      customer_code: String(chosenJob.customer_code || '-').trim(),
      customer_name: String(item.customer_name || chosenJob.customer_name || '').trim(),
      product_code: String(item.product_code || chosenJob.product_code || '').replace(/^'+/, '').trim(),
      product_desc: String(item.product_desc || chosenJob.product_desc || '').trim(),
      job_no: chosenJob.job_no,
      jumbo_lot_id: String(chosenJob.jumbo_lot_ref || '-'),
      matching_method: 'EXPRESS_AUTO_MATCH',
      sold_rolls_qty: qRolls,
      net_film_weight_sold_kg: netWeightSold,
      selling_price_per_roll: toSafeNumber(item.selling_price_per_roll, 4),
      discount_thb: 0,
      net_sales_thb: netSales,
      unit_cost_per_roll_thb: jobCostPerRoll,
      cogs_thb: cogs,
      gross_profit_thb: gp,
      gross_margin_pct: gpPct,
      verified_by: actor,
      status: 'Matched'
    });

    remainingByJob[chosenJob.job_no] = Math.max(0, toSafeNumber(remainingByJob[chosenJob.job_no] - qRolls, 4));
    item.suggested_job_no = chosenJob.job_no;
    item.status = 'Matched';
    item.reason = 'Auto-Matched เข้ากับ ' + chosenJob.job_no + ' (' + allocId + ')';
    matchedSalesCount++;
    salesDirty = true;
    queueDirty = true;

    appendAuditLog('SALES_COGS', allocId, 'AUTO_MATCH', 'Pending Match', 'Matched', actor, role, 'Auto-Match บิลขาย ' + item.invoice_no + ' -> ' + chosenJob.job_no, { invoice_no: item.invoice_no, job_no: chosenJob.job_no, cogs: cogs, gp: gp });
  }

  if (jobsDirty) writeSheetRecords('jobs', jobs);
  if (pkgDirty) writeSheetRecords('job_material_issues', pkgIssues);
  if (salesDirty) writeSheetRecords('sales_allocations', sales);
  if (queueDirty) writeSheetRecords('unmatched_sales_queue', queue);
  if (salesDirty || jobsDirty || pkgDirty) {
    recalculateInventoryValuation();
  }

  return {
    matchedPkgCount: matchedPkgCount,
    matchedSalesCount: matchedSalesCount,
    skippedAmbiguousCount: skippedAmbiguousCount
  };
}

function syncExpressSalesInvoicesBatch_(rows, sourceTag) {
  const inputRows = Array.isArray(rows) ? rows : [];
  const lock = LockService.getScriptLock();
  const locked = lock.tryLock(20000);
  try {
    startTransactionContext();
    const queueList = readSheetRecords('unmatched_sales_queue');
    const allocations = readSheetRecords('sales_allocations');
    const jobs = readSheetRecords('jobs');
    const importBatches = readSheetRecords('import_batches');
    const sysSettings = readSheetRecords('system_settings');

    let mtoCatalog = [];
    const mtoRow = sysSettings.find(function(s) { return s.setting_key === 'MTO_SPEC_CATALOG_JSON'; });
    if (mtoRow && mtoRow.setting_value) {
      try { mtoCatalog = JSON.parse(mtoRow.setting_value); } catch (e) {}
    }
    if (!Array.isArray(mtoCatalog) || !mtoCatalog.length) mtoCatalog = getDefaultMtoSpecCatalog();

    const seenKeys = {};
    queueList.forEach(function(q) {
      const key = String(q.invoice_no || '').trim().toUpperCase() + '||' + normalizeCostCodeKey_(q.product_code);
      seenKeys[key] = true;
    });
    allocations.forEach(function(s) {
      const key = String(s.invoice_no || '').trim().toUpperCase() + '||' + normalizeCostCodeKey_(s.product_code);
      seenKeys[key] = true;
    });

    let queued = 0;
    let skippedDuplicates = 0;
    let skippedTrading = 0;

    inputRows.forEach(function(item, idx) {
      const invNo = String((item && item.invoiceNo) || '').trim();
      const prodCode = String((item && (item.itemCode || item.productCode)) || '00-0085-').replace(/^'+/, '').trim();
      const itemName = String((item && item.itemName) || 'ฟิล์มยืด').trim();
      if (!invNo) return;
      if (!item.includeTrading && !isManufacturedFilmSalesItem_(prodCode, itemName, jobs, mtoCatalog)) {
        skippedTrading++;
        return;
      }
      const key = invNo.toUpperCase() + '||' + normalizeCostCodeKey_(prodCode);
      if (seenKeys[key]) {
        skippedDuplicates++;
        return;
      }

      const custName = String(item.customerName || 'ลูกค้าทั่วไป').trim();
      const qCustKey = normalizeCostCustKey_(custName);
      const qProdKey = normalizeCostCodeKey_(prodCode);
      let suggestedJob = String(item.suggestedJobNo || '').trim();
      let queueReason = '';
      if (suggestedJob && suggestedJob !== '-') {
        queueReason = 'อ้างอิงเลข SO/JOB จาก Express (' + suggestedJob + ')';
      } else {
        suggestedJob = '';
        const prodCustMatches = jobs.filter(function(j) {
          return j.prod_status !== 'Cancelled' &&
            normalizeCostCodeKey_(j.product_code) === qProdKey &&
            qCustKey && normalizeCostCustKey_(j.customer_name) === qCustKey;
        });
        if (prodCustMatches.length === 1) {
          suggestedJob = prodCustMatches[0].job_no;
          queueReason = 'แนะนำตามลูกค้าและสินค้าตรงกัน (' + suggestedJob + ') รอยืนยัน';
        } else if (prodCustMatches.length > 1) {
          suggestedJob = prodCustMatches[prodCustMatches.length - 1].job_no;
          queueReason = 'พบหลาย JOB ที่ตรงสเป็ก (' + prodCustMatches.length + ' JOB) รอผู้ดูแลเลือกยืนยัน';
        } else {
          for (let j = jobs.length - 1; j >= 0; j--) {
            if (jobs[j].prod_status !== 'Cancelled' && normalizeCostCodeKey_(jobs[j].product_code) === qProdKey) {
              suggestedJob = jobs[j].job_no;
              queueReason = 'แนะนำตามรหัสสินค้าตรงกัน (' + suggestedJob + ') รอยืนยัน';
              break;
            }
          }
        }
      }

      const qRolls = toSafeNumber(item.qtyRolls != null ? item.qtyRolls : item.qty, 2);
      const qPrice = toSafeNumber(item.unitPrice, 4);
      const qAmt = toSafeNumber(item.totalAmount != null ? item.totalAmount : (qRolls * qPrice), 2);
      if (qRolls <= 0 && qAmt <= 0) return;

      queueList.push({
        queue_id: 'QUE-DBF-' + new Date().getTime().toString().slice(-6) + '-' + String(idx + 1).padStart(3, '0'),
        invoice_no: invNo,
        invoice_date: formatDateToThaiBE(item.invoiceDate || getThaiTodayDateString()),
        customer_name: custName,
        product_code: prodCode,
        product_desc: itemName,
        sold_rolls_qty: qRolls,
        selling_price_per_roll: qPrice,
        net_sales_thb: qAmt,
        suggested_job_no: suggestedJob || '-',
        reason: queueReason || 'รอผู้ดูแลเลือกผูก JOB ต้นทุนการผลิต',
        status: 'Pending Match'
      });
      seenKeys[key] = true;
      queued++;
    });

    if (queued > 0) {
      writeSheetRecords('unmatched_sales_queue', queueList);
      importBatches.push({
        batch_id: 'IMP-773-' + new Date().getTime().toString().slice(-6),
        import_date: getThaiTodayDateString(),
        source_system: String(sourceTag || 'EXPRESS_ARTRN_DBF'),
        doc_type: '773_SALES_AUTO_SYNC',
        file_name: 'ARTRN_STCRD.DBF',
        drive_file_id: '-',
        drive_file_url: '-',
        total_rows: inputRows.length,
        valid_rows: queued,
        error_rows: 0,
        imported_by: 'Express Auto Sync',
        status: 'Completed',
        file_hash: 'DBF-773-' + new Date().toISOString().slice(0, 10)
      });
      writeSheetRecords('import_batches', importBatches);
    }

    const autoMatchRes = runCostingAutoMatchEngine_('EXPRESS_ARTRN_AUTO', 'System');

    return {
      success: true,
      synced: queued,
      queued: queued,
      skippedTrading: skippedTrading,
      skippedDuplicates: skippedDuplicates,
      autoMatchedSalesCount: autoMatchRes.matchedSalesCount || 0,
      autoMatchedPkgCount: autoMatchRes.matchedPkgCount || 0,
      timestamp: new Date().toISOString()
    };
  } finally {
    if (locked) try { lock.releaseLock(); } catch (e) {}
    clearTransactionContext();
  }
}