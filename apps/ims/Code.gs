// =========================================================================
// JSV Inventory Management System - Enterprise Backend (Version 2.9.0-JEDS-PERF)
// High-Performance Architecture (1,000-10,000 SKUs & 10-20 Concurrent Users):
// - Lightweight 1-Request Dashboard Bootstrap + Reference CacheService
// - Server-Side Search, Filtering & Pagination (Default 25 rows/page)
// - Full Batch I/O (getValues/setValues), Request Idempotency & Transfer Recovery
// - Automated Daily Backup (Asia/Bangkok), Point-in-Time Checksum & QA Test Restore
// =========================================================================

const SCRIPT_VERSION = "2.9.1-JSV-ACCESS-UI";
const DEFAULT_SPREADSHEET_ID = "1rs5plPSx6U4LffTQN0qV22XJgp9IV6zT-erQ6J6jMrg";
const FEATURE_FLAGS = { INCOMING_ENABLED: true };
const SESSION_MAX_HOURS = 8;
const SESSION_IDLE_MINUTES = 60;
const CACHE_TTL_REF_SECONDS = 300; // 5 minutes cache for reference data

const USER_HEADER_ALIASES = {
  EmpId: ['EmpId','EmployeeID','EmployeeId','Username','UserId','User','EmpCode','Code','รหัสพนักงาน','รหัสผู้ใช้'],
  PasswordHash: ['PasswordHash','PassHash','Hash'],
  PasswordSalt: ['PasswordSalt','Salt','PassSalt'],
  Password: ['Password','Pass','Pwd','Pin','รหัสผ่าน'],
  Name: ['Name','EmployeeName','FullName','DisplayName','ชื่อ','ชื่อ-นามสกุล','ชื่อพนักงาน'],
  Role: ['Role','Position','Permission','UserRole','ตำแหน่ง','สิทธิ์','บทบาท'],
  Status: ['Status','State','Active','UserStatus','สถานะ'],
  MustChangePassword: ['MustChangePassword','MustChange'],
  LastLogin: ['LastLogin','LastLoginAt'],
  LastActivity: ['LastActivity','LastActiveAt'],
  CustomPermissionsJson: ['CustomPermissionsJson','CustomPermissions','PermissionsJson']
};

const DATE_ONLY_HEADERS = {
  Date: true,
  PODate: true,
  ExpectedDate: true,
  CountDate: true,
  CutoffDate: true,
  ReceivedDate: true,
  CheckDate: true,
  RequestDate: true
};

const SHEET_NAMES = ['Products', 'Warehouses', 'StockBalances', 'Transactions', 'StockCounts', 'IssueChecks', 'Users', 'Notifications', 'Settings', 'AuditLogs'];
const NEW_SHEET_HEADERS = {
  Suppliers: ['SupplierId','SupplierCode','SupplierName','ContactName','Phone','Email','Address','Status','Note','CreatedBy','CreatedAt','UpdatedBy','UpdatedAt'],
  IncomingHeaders: ['IncomingId','PONo','PODate','SupplierId','Purchaser','ExpectedDate','WarehouseId','BaseStatus','DueStatus','Note','AttachmentUrl','CreatedBy','CreatedAt','UpdatedBy','UpdatedAt'],
  IncomingItems: ['IncomingItemId','IncomingId','ProductId','POOrderedQty','ScheduledQty','ReceivedQty','CancelledRemainingQty','RemainingQty','Unit','ExpectedDate','BaseStatus','DueStatus','Note','CreatedAt','UpdatedAt','LotNo'],
  IncomingReceipts: ['IncomingReceiptId','IncomingId','IncomingItemId','TxId','ReceivedQty','ReceivedDate','ReceivedBy','ApprovalStatus','ApprovedBy','ApprovedAt','Note','RequestId','CreatedAt','LotNo'],
  IncomingAuditLogs: ['LogId','IncomingId','IncomingItemId','Action','FieldName','OldValue','NewValue','Reason','User','Timestamp'],
  Sessions: ['SessionId','EmpId','Role','IssuedAt','ExpiresAt','LastActivity','Status','CreatedAt','RevokedAt'],
  Backups: ['BackupId','BackupDate','BackupBy','FileId','FileName','FileUrl','Status','Note','Checksum','SummaryJson'],
  SOPackagingQueue: ['QueueId','SONumber','SODate','DeliveryDate','CustomerName','ApprovalStatus','ItemCode','ItemName','RollsQty','CartonsQty','BoxCode','CoreCode','CapCode','BoxSKU','CoreSKU','CoreWeightKg','StockSummary','Status','IssueDocNo','IssuedBy','IssuedAt','CreatedAt','IssuedCoreQty','IssuedBoxQty','IssuedCapQty','IssueHistoryJson','ClosedManually'],
  WH02IssueRequests: ['RequestId','RequestNo','RequestDate','RequestType','ShiftCode','SourceSystem','ExternalRequestId','Note','ItemsJson','TotalItems','TotalQty','Status','RevisionNo','RevisedFromRequestNo','RequestedBy','RequestedAt','ApprovedBy','ApprovedAt','RejectReason','IssueDocNo','CostingQueueId','UpdatedBy','UpdatedAt'],
  ProductionFGQueue: ['FGQueueId','TransferId','TransferNo','VersionNo','SONumber','JobNo','LOTNo','CustomerId','CustomerName','ItemCode','SKU','ItemName','FgType','SpecDetail','SpecPackSize','Qty','Unit','WeightKG','NetWeightKg','CoreWeightKg','GrossWeightKg','AllocationType','WarehouseCode','QCStatus','ReceivedQty','HeldQty','VarianceQty','Status','SentBy','ConfirmedBy','ConfirmedAt','CreatedAt','RevisionAction','CancelReason'],
  CostingOutboundQueue: ['QueueId','IssueNo','IssueDate','IssuedBy','PayloadJson','Status','AttemptCount','LastError','CreatedAt','LastAttemptAt','EventId','EventType','PayloadVersion','Revision','LineCount','FromWarehouse','RefDoc','OriginalDocNo','NextRetryAt','CostingReceiptId','CostingReceivedAt','CostingStatus','ProcessingStatus','ClaimedAt','ClaimedBy'],
  ArchiveLogs: ['ArchiveId','ArchivedAt','ArchivedBy','CutoffDate','RetentionDays','ArchiveFileId','ArchiveFileName','ArchiveFileUrl','PreBackupId','MovedCountsJson','Status','Note'],
  FGSpecMaster: ['SpecId','ItemCode','SKU','ProductId','FgType','SpecName','ThicknessMicron','WidthCm','LengthM','CoreDetail','PackSize','NetWeightKg','CoreWeightKg','GrossWeightKg','Status','Source','UpdatedAt'],
  FGAllocationLogs: ['AllocLogId','BalanceId','SKU','ItemCode','LotNo','OldAllocationType','NewAllocationType','OldCustomerId','OldCustomerName','OldSO','NewCustomerId','NewCustomerName','NewSO','ReservedQty','Reason','ChangedBy','ChangedAt'],
  ExpressSkuAliases: ['AliasId','ExpressSKU','ExpressName','ProductId','TargetSKU','LinkedBy','LinkedAt','Note'],
  PendingExpressMappings: ['MappingId','PONo','ExpressSKU','ExpressName','ExpressUnit','Qty','SupplierCode','SupplierName','PODate','ExpectedDate','Status','PoPayloadJson','Source','ResolvedAction','ResolvedProductId','ResolvedSKU','ResolvedBy','ResolvedAt','CreatedAt'],
  ExpressStockSnapshots: ['SnapshotId','ExpressSKU','ExpressName','Unit','ExpressQty','ExpressUnitCost','WarehouseCode','AsOfDate','Source','UpdatedAt'],
  ExpressAPReceipts: ['APReceiptId','DocNo','DocDate','DocType','PONo','SupplierCode','SupplierName','ExpressSKU','ExpressName','Qty','UnitCost','Amount','WarehouseCode','Status','Source','UpdatedAt'],
  IncomingSchedules: ['ScheduleId','IncomingId','PONo','RoundNo','ScheduledDate','ScheduledQty','ReceivedQty','Status','Note','CreatedBy','CreatedAt','UpdatedAt'],
  CustomerSupplyOrders: ['OrderId','CustomerPONo','CustomerName','ProductId','SKU','ProductName','Unit','OrderedQty','DeliveredQty','RemainingQty','DeliveryDate','RoundLabel','Note','Status','CreatedBy','CreatedAt','UpdatedAt'],
  ExpressSalesDispatchQueue: ['QueueId','QueueKey','DocNo','DocDate','DocStatus','CustomerCode','CustomerName','CustomerPONo','SONo','ProductId','SKU','ProductName','Qty','Unit','WarehouseId','ItemCategory','MatchedOrderId','MatchStatus','DispatchStatus','IssueDocNo','DispatchedBy','DispatchedAt','SyncedAt']
};

const BASE_HEADERS = {
  Products: ['ProductId','SKU','Barcode','Name','Category','Unit','PackSize','UnitCost','MinStock','Description','Status','CreatedAt','UpdatedAt','RequireLot'],
  Warehouses: ['WarehouseId','Code','Name','Location','Manager','Status','CreatedAt'],
  StockBalances: ['BalanceId','ProductId','WarehouseId','Qty','UpdatedAt','LotNo','CustomerName','WeightKg','StockStatus','ItemCode','SpecName','SpecDetail','FgType','CustomerId','AllocationType','AllocatedCustomerId','AllocatedCustomerName','AllocatedSO','ReservedQty','SONumber','JobNo','TransferNo','TransferLineId','SpecPackSize','NetWeightKg','CoreWeightKg','GrossWeightKg','LinkStatus'],
  Transactions: ['TxId','TxType','DocNo','RefDoc','Date','ProductId','FromWarehouse','ToWarehouse','Qty','Unit','User','Status','Note','Timestamp','RequestId','Reason','BeforeQty','AfterQty','LotNo','BalanceId','ItemCode','SpecName','SpecDetail','CustomerId','CustomerName','SONumber','JobNo','TransferNo','TransferLineId','WeightKg'],
  StockCounts: ['CountId','WarehouseId','ProductId','SystemQty','ActualQty','Diff','Counter','Approver','Status','Note','Timestamp','CycleType','CountDate','ApprovedAt','ApprovalNote','CountRoundId','ReviewNote','Unit','ExpressQty','LotNo'],
  IssueChecks: ['CheckId','TxId','DocNo','IsCorrect','ErrorType','Checker','Timestamp'],
  Users: ['EmpId','PasswordHash','Name','Role','Status','LastLogin'],
  Notifications: ['NotifId','Message','Type','IsRead','RoleTarget','Timestamp','Title','TargetEmpId','RecipientEmpId','ReferenceType','ReferenceId','CreatedAt','ReadAt'],
  Settings: ['Key','Value','Description'],
  AuditLogs: ['LogId','Timestamp','EmpId','Action','Details']
};

const PERMISSIONS = {
  Admin: ['*'],
  Manager: ['*'],
  Purchasing: [
    'VALUATION_VIEW','RECONCILIATION_VIEW','RECONCILIATION_CREATE',
    'INCOMING_VIEW','INCOMING_CREATE','INCOMING_EDIT','INCOMING_CONFIRM','INCOMING_RESCHEDULE','INCOMING_CANCEL','INCOMING_RECEIVE','INCOMING_REPORT',
    'SUPPLIER_VIEW','SUPPLIER_EDIT','PRODUCT_VIEW','PRODUCT_EDIT','WAREHOUSE_VIEW','WAREHOUSE_EDIT',
    'EXPRESS_IMPORT','PR_CREATE','PR_VIEW','PR_APPROVE','STOCK_COUNT_APPROVE','AUDIT_VIEW'
  ],
  Warehouse: [
    'RECONCILIATION_VIEW','RECONCILIATION_CREATE','INCOMING_VIEW','INCOMING_RECEIVE','INCOMING_REPORT',
    'SUPPLIER_VIEW','PRODUCT_VIEW','WAREHOUSE_VIEW',
    'STOCK_RECEIVE','STOCK_ISSUE','STOCK_TRANSFER','STOCK_COUNT',
    'PR_CREATE','PR_VIEW'
  ],
  Employee: [
    'PRODUCT_VIEW','WAREHOUSE_VIEW','INCOMING_VIEW','INCOMING_RECEIVE',
    'STOCK_RECEIVE','STOCK_ISSUE','STOCK_TRANSFER','STOCK_COUNT',
    'PR_CREATE','PR_VIEW'
  ]
};

// มาตรฐานรหัสคลังสินค้า 3 คลังหลักของ JSV (รองรับรหัสเดิม WH-MAIN / WH-SUB อัตโนมัติ)
const WAREHOUSE_ALIAS_GROUPS = [
  ['WH-01', 'WH01', 'WH-MAIN', 'คลังสินค้าหลัก', 'คลังสินค้าทั่วไป', 'คลังสินค้าหลัก (main warehouse)'],
  ['WH-02', 'WH02', 'WH-SUB', 'คลังวัตถุดิบ', 'คลังวัตถุดิบ ( raw material warehouse)', 'คลังวัตถุดิบและบรรจุภัณฑ์'],
  ['WH-03', 'WH03', 'WH-FG', 'คลังฟิล์มยืด', 'คลังฟิล์มยืด fg', 'คลังฟิล์มยืด fg จากการผลิต', 'คลังสินค้าสำเร็จรูป']
];

function normalizeWhToken_(val) {
  return String(val == null ? '' : val).replace(/\uFEFF/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function getWarehouseAliasTokens_(wIdOrCode, warehousesList) {
  const token = normalizeWhToken_(wIdOrCode);
  if (!token) return [];
  const set = {};
  set[token] = true;

  for (let i = 0; i < WAREHOUSE_ALIAS_GROUPS.length; i++) {
    const grp = WAREHOUSE_ALIAS_GROUPS[i].map(normalizeWhToken_);
    if (grp.indexOf(token) >= 0) {
      grp.forEach(g => { set[g] = true; });
    }
  }

  if (Array.isArray(warehousesList)) {
    warehousesList.forEach(w => {
      const wTokens = [w.WarehouseId, w.Code, w.Name].map(normalizeWhToken_).filter(Boolean);
      if (wTokens.some(t => set[t])) {
        wTokens.forEach(t => { set[t] = true; });
        for (let i = 0; i < WAREHOUSE_ALIAS_GROUPS.length; i++) {
          const grp = WAREHOUSE_ALIAS_GROUPS[i].map(normalizeWhToken_);
          if (wTokens.some(t => grp.indexOf(t) >= 0)) {
            grp.forEach(g => { set[g] = true; });
          }
        }
      }
    });
  }
  return Object.keys(set);
}

function sameWarehouseId_(a, b, warehousesList) {
  const na = normalizeWhToken_(a);
  const nb = normalizeWhToken_(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const aliasesA = getWarehouseAliasTokens_(a, warehousesList);
  const aliasesB = getWarehouseAliasTokens_(b, warehousesList);
  return aliasesA.some(x => aliasesB.indexOf(x) >= 0);
}

function resolveCanonicalWarehouse_(warehouseIdOrCode, warehousesList) {
  const list = Array.isArray(warehousesList) ? warehousesList : getCachedWarehouses_();
  return list.find(w => sameWarehouseId_(w.WarehouseId, warehouseIdOrCode, list) || sameWarehouseId_(w.Code, warehouseIdOrCode, list));
}

// =========================================================================
// CACHE LAYER FOR REFERENCE DATA (Warehouses, Categories, Product Index)
// =========================================================================
function getCachedWarehouses_() {
  const cache = CacheService.getScriptCache();
  try {
    const raw = cache.get('JSV_REF_WAREHOUSES');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {}
  const list = getSheetData_('Warehouses');
  try {
    const json = JSON.stringify(list);
    if (json.length < 95000) cache.put('JSV_REF_WAREHOUSES', json, CACHE_TTL_REF_SECONDS);
  } catch (e) {}
  return list;
}

function getCachedProductCatalog_() {
  const cache = CacheService.getScriptCache();
  try {
    const metaRaw = cache.get('JSV_REF_PRODUCTS_META');
    if (metaRaw) {
      const meta = JSON.parse(metaRaw);
      const chunks = [];
      let ok = true;
      for (let i = 0; i < meta.chunks; i++) {
        const part = cache.get('JSV_REF_PRODUCTS_' + i);
        if (!part) { ok = false; break; }
        chunks.push(part);
      }
      if (ok) return JSON.parse(chunks.join(''));
    }
  } catch (e) {}

  const products = getSheetData_('Products');
  try {
    const json = JSON.stringify(products);
    const chunkSize = 90000;
    const totalChunks = Math.ceil(json.length / chunkSize);
    if (totalChunks <= 20) {
      for (let i = 0; i < totalChunks; i++) {
        cache.put('JSV_REF_PRODUCTS_' + i, json.slice(i * chunkSize, (i + 1) * chunkSize), CACHE_TTL_REF_SECONDS);
      }
      cache.put('JSV_REF_PRODUCTS_META', JSON.stringify({ chunks: totalChunks, count: products.length }), CACHE_TTL_REF_SECONDS);
    }
  } catch (e) {}
  return products;
}

function invalidateReferenceCache_(type) {
  const cache = CacheService.getScriptCache();
  try {
    if (!type || type === 'warehouses') cache.remove('JSV_REF_WAREHOUSES');
    if (!type || type === 'products') {
      const metaRaw = cache.get('JSV_REF_PRODUCTS_META');
      if (metaRaw) {
        const meta = JSON.parse(metaRaw);
        for (let i = 0; i < Number(meta.chunks || 0); i++) {
          cache.remove('JSV_REF_PRODUCTS_' + i);
        }
      }
      cache.remove('JSV_REF_PRODUCTS_META');
    }
  } catch (e) {}
}

// =========================================================================
// HTTP & GAS RPC ENTRYPOINTS
// =========================================================================
function doGet(e) {
  if (e && e.parameter && (e.parameter.callback || e.parameter.action)) {
    const callback = e.parameter.callback || 'callback';
    const action = e.parameter.action || '';
    const token = e.parameter.token || '';
    const requestId = e.parameter.requestId || '';
    let payload = {};
    try {
      if (e.parameter.payload) payload = JSON.parse(e.parameter.payload);
      const result = routeAction(action, payload, token, requestId);
      return createJsonpResponse_(callback, result);
    } catch (err) {
      return createJsonpResponse_(callback, errorResponse_(normalizeErrorCode_(err), friendlyError_(err)));
    }
  }
  return HtmlService.createTemplateFromFile('index').evaluate()
    .setTitle('ระบบบริหารคลังสินค้า JSV Inventory Management System')
    .addMetaTag('viewport','width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function doPost(e) {
  try {
    const body = e && e.postData && e.postData.contents ? JSON.parse(e.postData.contents) : {};
    const bridgeResult = handleWarehouseBridgeWebhook_(body);
    if (bridgeResult) {
      return ContentService.createTextOutput(JSON.stringify(bridgeResult)).setMimeType(ContentService.MimeType.JSON);
    }
    const result = routeAction(String(body.action || ''), body.payload || {}, String(body.token || ''), String(body.requestId || ''));
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify(errorResponse_(normalizeErrorCode_(err), friendlyError_(err)))).setMimeType(ContentService.MimeType.JSON);
  }
}

function createJsonpResponse_(callback, dataObj) {
  const safeCallback = String(callback || 'callback').replace(/[^A-Za-z0-9_.$]/g, '');
  return ContentService.createTextOutput(safeCallback + '(' + JSON.stringify(dataObj) + ');')
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}

function okResponse_(message, data) { return { success:true, code:'OK', message:message || 'ดำเนินการสำเร็จ', data:data === undefined ? null : data }; }
function errorResponse_(code, message, data) { return { success:false, code:code || 'SYSTEM_ERROR', message:message || 'เกิดข้อผิดพลาด', data:data === undefined ? null : data }; }
function friendlyError_(err) { return err && err.message ? err.message : String(err || 'เกิดข้อผิดพลาด'); }
function normalizeErrorCode_(err) { return (err && err.code) || 'SYSTEM_ERROR'; }
function fail_(code, message, data) { const e = new Error(message); e.code = code; e.data = data === undefined ? null : data; throw e; }

const ROUTE_IDEMPOTENT_ACTIONS_ = {
  saveProduct: true, saveWarehouse: true, saveSupplier: true,
  saveIncomingPlan: true, updateIncomingStatus: true, receiveIncomingItem: true,
  importExpressProducts: true, importExpressPO: true, importExpressData: true, importOpeningBalances: true,
  processTransaction: true, cancelTransaction: true,
  submitStockCount: true, approveStockCount: true, rejectStockCount: true, adjustStock: true,
  saveReconciliationBatch: true, approveReconciliationBatch: true, rejectReconciliationBatch: true, cancelReconciliationBatch: true,
  savePurchaseRequisition: true, createPurchaseRequisition: true, approvePurchaseRequisition: true, rejectPurchaseRequisition: true,
  createDataBackup: true, createSystemBackup: true, saveBackupSettings: true, installDailyBackupTrigger: true,
  testRestoreBackupToQA: true, executeAnnualArchive: true, recordIssueCheck: true, saveSystemUser: true,
  recoverIncompleteTransfers: true,
  createWh02ResinRequest: true, approveWh02ResinRequest: true, rejectWh02ResinRequest: true,
  issueResinToProduction: true, editStockBalanceLot: true,
  confirmSOPackagingIssue: true, confirmPackagingPrep: true, closeSOPackagingQueue: true,
  confirmProductionReceipt: true, confirmWH03FGReceipt: true,
  saveFGSpecMaster: true, updateFGAllocation: true, resolveUnlinkedFGRow: true,
  retryCostingOutbound: true,
  resolveExpressSkuMapping: true,
  dismissPendingExpressMapping: true
};

function getDashboardCacheVersion_() {
  try {
    return CacheService.getScriptCache().get('JSV_DASH_VER') || '1';
  } catch (e) { return '1'; }
}

function invalidateDashboardCache_() {
  try {
    const ver = String(Date.now());
    const cache = CacheService.getScriptCache();
    cache.put('JSV_DASH_VER', ver, 21600);
    cache.put('JSV_HOT_VER', ver, 21600);
  } catch (e) {}
  try { invalidateHotReadCaches_(); } catch (e) {}
}

function putChunkedScriptCache_(key, obj, ttlSec) {
  try {
    const raw = JSON.stringify(obj);
    const cache = CacheService.getScriptCache();
    const ttl = Math.max(15, Math.min(21600, Number(ttlSec || 60)));
    if (raw.length <= 85000) {
      cache.put(key, raw, ttl);
      return true;
    }
    const chunkSize = 80000;
    const count = Math.ceil(raw.length / chunkSize);
    if (count > 8) return false;
    const pairs = {};
    pairs[key] = '__CHUNKED__:' + count;
    for (let i = 0; i < count; i++) {
      pairs[key + '__' + i] = raw.slice(i * chunkSize, (i + 1) * chunkSize);
    }
    cache.putAll(pairs, ttl);
    return true;
  } catch (e) {
    return false;
  }
}

function getChunkedScriptCache_(key) {
  try {
    const cache = CacheService.getScriptCache();
    const first = cache.get(key);
    if (!first) return null;
    if (first.indexOf('__CHUNKED__:') !== 0) {
      return JSON.parse(first);
    }
    const count = parseInt(first.slice(12), 10);
    if (!Number.isFinite(count) || count <= 0 || count > 8) return null;
    const keys = [];
    for (let i = 0; i < count; i++) keys.push(key + '__' + i);
    const parts = cache.getAll(keys) || {};
    let joined = '';
    for (let i = 0; i < count; i++) {
      const part = parts[keys[i]];
      if (typeof part !== 'string') return null;
      joined += part;
    }
    return JSON.parse(joined);
  } catch (e) {
    return null;
  }
}

const PRODUCT_MUTATING_ACTIONS_ = {
  saveProduct: true, importExpressProducts: true, importExpressData: true,
  importOpeningBalances: true, saveFGSpecMaster: true
};

function routeAction(action, payload, token, requestId) {
  try {
    resetImsReqSheetCache_();
    if (action === 'getSystemStatus') return okResponse_('ระบบพร้อมเชื่อมต่อ', { version: SCRIPT_VERSION, serverTime: new Date().toISOString() });
    ensureDatabaseInitialized_();
    if (action === 'login') return loginUser_(payload || {});
    if (action === 'validateSession') return validateSession_(token);

    const user = requireSession_(token);
    const reqId = String(requestId || (payload && (payload.requestId || payload._requestId)) || '').trim();
    const ctx = { user:user, token:token, requestId:reqId };

    // Global Route-level Idempotency Replay (Phase 2 Async Save safe retry)
    const idemKey = (reqId && ROUTE_IDEMPOTENT_ACTIONS_[action])
      ? ('JSV_ROUTE_IDEM_' + String(action).slice(0, 40) + '_' + reqId.slice(0, 80))
      : '';
    if (idemKey) {
      try {
        const cached = CacheService.getScriptCache().get(idemKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          parsed._idempotentReplay = true;
          return parsed;
        }
      } catch (e) {}
    }

    const response = dispatchAction_(action, payload, ctx);
    const sanitized = sanitizeClientResponse_(response, ctx);
    if (ROUTE_IDEMPOTENT_ACTIONS_[action] && sanitized && sanitized.success !== false) {
      if (PRODUCT_MUTATING_ACTIONS_[action]) {
        try { invalidateReferenceCache_('products'); } catch (e) {}
      }
      if (action === 'saveWarehouse') {
        try { invalidateReferenceCache_('warehouses'); } catch (e) {}
      }
      invalidateDashboardCache_();
    }
    if (idemKey && sanitized && sanitized.success !== false) {
      try {
        const raw = JSON.stringify(sanitized);
        if (raw.length <= 90000) {
          CacheService.getScriptCache().put(idemKey, raw, 600);
        }
      } catch (e) {}
    }
    return sanitized;
  } catch (err) {
    return errorResponse_(normalizeErrorCode_(err), friendlyError_(err));
  }
}

function dispatchAction_(action, payload, ctx) {
    switch(action) {
      case 'logout': return logoutUser_(ctx);
      case 'setupInventorySystem': requirePermission_(ctx,'USER_MANAGE'); return setupInventorySystem_();
      case 'getPurchasingDashboard': requirePermission_(ctx,'VALUATION_VIEW'); return getPurchasingDashboard_(payload || {}, ctx);
      case 'getDashboardBootstrap': requirePermission_(ctx,'PRODUCT_VIEW'); return getDashboardBootstrap_(payload || {}, ctx);
      case 'getBootstrapData': requirePermission_(ctx,'PRODUCT_VIEW'); return getBootstrapData_(ctx);
      case 'getIncomingPlansData': requirePermission_(ctx,'PRODUCT_VIEW'); return getIncomingPlansData_(payload || {}, ctx);
      case 'searchStockBalances': requirePermission_(ctx,'PRODUCT_VIEW'); return searchStockBalances_(payload || {}, ctx);
      case 'exportStockBalancesFull': requirePermission_(ctx,'PRODUCT_VIEW'); return exportStockBalancesFull_(payload || {}, ctx);
      case 'searchProducts': requirePermission_(ctx,'PRODUCT_VIEW'); return searchProducts_(payload || {}, ctx);
      case 'searchProductQuick': requirePermission_(ctx,'PRODUCT_VIEW'); return searchProductQuick_(payload || {}, ctx);
      case 'getSourceStockBalance': requirePermission_(ctx,'PRODUCT_VIEW'); return getSourceStockBalance_(payload || {}, ctx);
      case 'getSourceStockBalances': requirePermission_(ctx,'PRODUCT_VIEW'); return getSourceStockBalances_(payload || {}, ctx);
      case 'getDeadStockReport': requirePermission_(ctx,'PRODUCT_VIEW'); return getDeadStockReport_(payload || {}, ctx);
      case 'getExpressDeadStock': requirePermission_(ctx,'PRODUCT_VIEW'); return getExpressDeadStock_(payload || {}, ctx);
      case 'getCountSheetPage': requirePermission_(ctx,'STOCK_COUNT'); return getCountSheetPage_(payload || {}, ctx);
      case 'checkTransactionStatus': requirePermission_(ctx,'PRODUCT_VIEW'); return checkTransactionStatus_(payload || {}, ctx);
      case 'recoverIncompleteTransfers': requirePermission_(ctx,'USER_MANAGE'); return recoverIncompleteTransfers_(payload || {}, ctx);
      case 'saveProduct': requirePermission_(ctx,'PRODUCT_EDIT'); return saveProduct_(payload || {}, ctx);
      case 'saveWarehouse': requirePermission_(ctx,'WAREHOUSE_EDIT'); return saveWarehouse_(payload || {}, ctx);
      case 'saveSupplier': requirePermission_(ctx,'SUPPLIER_EDIT'); return saveSupplier_(payload || {}, ctx);
      case 'saveIncomingPlan': requirePermission_(ctx, (payload && payload.IncomingId) ? 'INCOMING_EDIT' : 'INCOMING_CREATE'); return saveIncomingPlan_(payload || {}, ctx);
      case 'createStandalonePO': requirePermission_(ctx,'INCOMING_CREATE'); return createStandalonePO_(payload || {}, ctx);
      case 'getIncomingSchedules': requirePermission_(ctx,'INCOMING_VIEW'); return getIncomingSchedules_(payload || {}, ctx);
      case 'saveIncomingSchedules': requirePermission_(ctx,'INCOMING_EDIT'); return saveIncomingSchedules_(payload || {}, ctx);
      case 'updateIncomingStatus': return updateIncomingStatus_(payload || {}, ctx);
      case 'receiveIncomingItem': requirePermission_(ctx,'INCOMING_RECEIVE'); return receiveIncomingItem_(payload || {}, ctx);
      case 'importExpressProducts': requirePermission_(ctx,'PRODUCT_EDIT'); return importExpressProducts_(payload || {}, ctx);
      case 'importExpressPO': requirePermission_(ctx,'INCOMING_CREATE'); return importExpressPO_(payload || {}, ctx);
      case 'importExpressData': requirePermission_(ctx,'PRODUCT_EDIT'); return importExpressData_(payload || {}, ctx);
      case 'getPendingExpressMappings': requirePermission_(ctx,'INCOMING_VIEW'); return getPendingExpressMappings_(payload || {}, ctx);
      case 'resolveExpressSkuMapping': requirePermission_(ctx,'PRODUCT_EDIT'); return resolveExpressSkuMapping_(payload || {}, ctx);
      case 'dismissPendingExpressMapping': requirePermission_(ctx,'INCOMING_CREATE'); return dismissPendingExpressMapping_(payload || {}, ctx);
      case 'getExpress3WayMatching': requirePermission_(ctx,'RECONCILIATION_VIEW'); return getExpress3WayMatching_(payload || {}, ctx);
      case 'importOpeningBalances': requirePermission_(ctx,'PRODUCT_EDIT'); return importOpeningBalances_(payload || {}, ctx);
      case 'processTransaction': requirePermission_(ctx, permissionForTransaction_(payload && payload.type)); return processTransaction_(payload || {}, ctx);
      case 'submitStockCount': requirePermission_(ctx,'STOCK_COUNT'); return submitStockCount_(payload || {}, ctx);
      case 'approveStockCount': requirePermission_(ctx,'STOCK_COUNT_APPROVE'); return approveStockCount_(payload || {}, ctx);
      case 'rejectStockCount': requirePermission_(ctx,'STOCK_COUNT_APPROVE'); return rejectStockCount_(payload || {}, ctx);
      case 'adjustStock': requirePermission_(ctx,'STOCK_ADJUST'); return adjustStock_(payload || {}, ctx);
      case 'getStockCardData': requirePermission_(ctx,'PRODUCT_VIEW'); return getStockCardData_(payload || {}, ctx);
      case 'getAllProductsStockCardSummary': requirePermission_(ctx,'PRODUCT_VIEW'); return getAllProductsStockCardSummary_(payload || {}, ctx);
      case 'saveReconciliationBatch': requirePermission_(ctx,'RECONCILIATION_CREATE'); return saveReconciliationBatch_(payload || {}, ctx);
      case 'getReconciliationBatches': requirePermission_(ctx,'RECONCILIATION_VIEW'); return getReconciliationBatches_(payload || {}, ctx);
      case 'getReconciliationBatchDetails': requirePermission_(ctx,'RECONCILIATION_VIEW'); return getReconciliationBatchDetails_(payload || {}, ctx);
      case 'approveReconciliationBatch': requirePermission_(ctx,'RECONCILIATION_APPROVE'); return approveReconciliationBatch_(payload || {}, ctx);
      case 'rejectReconciliationBatch': requirePermission_(ctx,'RECONCILIATION_APPROVE'); return rejectReconciliationBatch_(payload || {}, ctx);
      case 'cancelReconciliationBatch': requirePermission_(ctx,'RECONCILIATION_CREATE'); return cancelReconciliationBatch_(payload || {}, ctx);
      case 'getInventoryValuationReport': requirePermission_(ctx,'VALUATION_VIEW'); return getInventoryValuationReport_(payload || {}, ctx);
      case 'getStockReports': requirePermission_(ctx,'PRODUCT_VIEW'); return getStockReports_(payload || {}, ctx);
      case 'getStockMovementReport': requirePermission_(ctx,'PRODUCT_VIEW'); return getStockReports_(payload || {}, ctx);
      case 'getImsAnomalyReorderReport': requirePermission_(ctx,'PRODUCT_VIEW'); return getImsAnomalyReorderReport_(payload || {}, ctx);
      case 'sendImsAnomalyReorderDigest': requirePermission_(ctx,'PRODUCT_VIEW'); return sendImsAnomalyReorderDigest_(payload || {}, ctx);
      case 'createDataBackup': requirePermission_(ctx,'BACKUP_MANAGE'); return createDataBackup_(payload || {}, ctx);
      case 'createSystemBackup': requirePermission_(ctx,'BACKUP_MANAGE'); return createDataBackup_(payload || {}, ctx);
      case 'getBackupHistory': requirePermission_(ctx,'BACKUP_MANAGE'); return getBackupHistory_(ctx);
      case 'saveBackupSettings': requirePermission_(ctx,'BACKUP_MANAGE'); return saveBackupSettings_(payload || {}, ctx);
      case 'installDailyBackupTrigger': requirePermission_(ctx,'BACKUP_MANAGE'); return installDailyBackupTrigger_(payload || {}, ctx);
      case 'testRestoreBackupToQA': requirePermission_(ctx,'BACKUP_MANAGE'); return testRestoreBackupToQA_(payload || {}, ctx);
      case 'previewAnnualArchive': requirePermission_(ctx,'BACKUP_MANAGE'); return previewAnnualArchive_(payload || {}, ctx);
      case 'executeAnnualArchive': requirePermission_(ctx,'BACKUP_MANAGE'); return executeAnnualArchive_(payload || {}, ctx);
      case 'getArchiveHistory': requirePermission_(ctx,'BACKUP_MANAGE'); return getArchiveHistory_(ctx);
      case 'recordIssueCheck': requirePermission_(ctx,'ISSUE_CHECK'); return recordIssueCheck_(payload || {}, ctx);
      case 'getSystemUsers': requirePermission_(ctx,'USER_MANAGE'); return okResponse_('โหลดรายชื่อพนักงานสำเร็จ', { users: getCanonicalUsersList_() });
      case 'saveSystemUser': requirePermission_(ctx,'USER_MANAGE'); return saveSystemUser_(payload || {}, ctx);
      case 'getNotifications': return getNotifications_(ctx);
      case 'markNotificationRead': return markNotificationRead_(payload || {}, ctx);
      case 'markAllNotificationsRead': return markAllNotificationsRead_(ctx);
      case 'reconcileStock': requirePermission_(ctx,'PRODUCT_VIEW'); return reconcileStock_(ctx);
      case 'getProductMovementHistory': requirePermission_(ctx,'PRODUCT_VIEW'); return getProductMovementHistory_(payload || {}, ctx);
      case 'runMigration': requirePermission_(ctx,'USER_MANAGE'); return runMigration_(ctx);
      case 'savePurchaseRequisition': requirePermission_(ctx,'PR_CREATE'); return savePurchaseRequisition_(payload || {}, ctx);
      case 'createPurchaseRequisition': requirePermission_(ctx,'PR_CREATE'); return savePurchaseRequisition_(payload || {}, ctx);
      case 'getPurchaseRequisitions': requirePermission_(ctx,'PR_VIEW'); return getPurchaseRequisitions_(payload || {}, ctx);
      case 'approvePurchaseRequisition': requirePermission_(ctx,'PR_APPROVE'); return approvePurchaseRequisition_(payload || {}, ctx);
      case 'rejectPurchaseRequisition': requirePermission_(ctx,'PR_APPROVE'); return rejectPurchaseRequisition_(payload || {}, ctx);
      case 'getPendingTasksSummary': return getPendingTasksSummary_(payload || {}, ctx);
      case 'getSidebarBadgeCounts': return getSidebarBadgeCounts_(payload || {}, ctx);
      case 'getSOPackagingQueue': requirePermission_(ctx,'PRODUCT_VIEW'); return getSOPackagingQueue_(payload || {}, ctx);
      case 'confirmSOPackagingIssue': requirePermission_(ctx,'STOCK_ISSUE'); return confirmSOPackagingIssue_(payload || {}, ctx);
      case 'closeSOPackagingQueue': requirePermission_(ctx,'STOCK_ISSUE'); return closeSOPackagingQueue_(payload || {}, ctx);
      case 'getPackagingPrepAlerts': requirePermission_(ctx,'PRODUCT_VIEW'); return getPackagingPrepAlerts_(payload || {}, ctx);
      case 'getPackagingMrpPlan': requirePermission_(ctx,'PRODUCT_VIEW'); return getPackagingMrpPlan_(payload || {}, ctx);
      case 'confirmPackagingPrep': requirePermission_(ctx,'STOCK_ISSUE'); return confirmPackagingPrep_(payload || {}, ctx);
      case 'getWh02ResinStock': requirePermission_(ctx,'PRODUCT_VIEW'); return getWh02ResinStock_(payload || {}, ctx);
      case 'getWh02PackagingStock': requirePermission_(ctx,'PRODUCT_VIEW'); return getWh02PackagingStock_(payload || {}, ctx);
      case 'getWh02ResinRequests': requirePermission_(ctx,'PRODUCT_VIEW'); return getWh02ResinRequests_(payload || {}, ctx);
      case 'createWh02ResinRequest': requirePermission_(ctx,'STOCK_ISSUE'); return createWh02ResinRequest_(payload || {}, ctx);
      case 'approveWh02ResinRequest': requirePermission_(ctx,'STOCK_ISSUE'); return approveWh02ResinRequest_(payload || {}, ctx);
      case 'rejectWh02ResinRequest': requirePermission_(ctx,'STOCK_ISSUE'); return rejectWh02ResinRequest_(payload || {}, ctx);
      case 'editStockBalanceLot': requirePermission_(ctx,'STOCK_ADJUST'); return editStockBalanceLot_(payload || {}, ctx);
      case 'resetTransactionsForGoLive': return resetTransactionsForGoLive_(payload || {}, ctx);
      case 'issueResinToProduction': requirePermission_(ctx,'STOCK_ISSUE'); return issueResinToProduction_(payload || {}, ctx);
      case 'getPendingProductionTransfers': requirePermission_(ctx,'PRODUCT_VIEW'); return getPendingProductionTransfers_(payload || {}, ctx);
      case 'confirmProductionReceipt': requirePermission_(ctx,'STOCK_RECEIVE'); return confirmProductionReceipt_(payload || {}, ctx);
      case 'getProductionFGQueue': requirePermission_(ctx,'PRODUCT_VIEW'); return getProductionFGQueue_(payload || {}, ctx);
      case 'confirmWH03FGReceipt': requirePermission_(ctx,'STOCK_RECEIVE'); return confirmWH03FGReceipt_(payload || {}, ctx);
      case 'searchFGStockBalances': requirePermission_(ctx,'PRODUCT_VIEW'); return searchFGStockBalances_(payload || {}, ctx);
      case 'getFGSpecsForProduct': requirePermission_(ctx,'PRODUCT_VIEW'); return getFGSpecsForProduct_(payload || {}, ctx);
      case 'saveFGSpecMaster': requirePermission_(ctx,'PRODUCT_EDIT'); return saveFGSpecMaster_(payload || {}, ctx);
      case 'updateFGAllocation': requirePermission_(ctx,'STOCK_ADJUST'); return updateFGAllocation_(payload || {}, ctx);
      case 'getFGAllocationLogs': requirePermission_(ctx,'PRODUCT_VIEW'); return getFGAllocationLogs_(payload || {}, ctx);
      case 'auditLegacyFGStock': requirePermission_(ctx,'USER_MANAGE'); return auditLegacyFGStock_(payload || {}, ctx);
      case 'migrateLegacyFGStock': requirePermission_(ctx,'USER_MANAGE'); return migrateLegacyFGStock_(payload || {}, ctx);
      case 'resolveUnlinkedFGRow': requirePermission_(ctx,'STOCK_ADJUST'); return resolveUnlinkedFGRow_(payload || {}, ctx);
      case 'cancelTransaction': requirePermission_(ctx,'STOCK_ADJUST'); return cancelTransaction_(payload || {}, ctx);
      case 'getSupplyAtpDashboard': requirePermission_(ctx,'PRODUCT_VIEW'); return getSupplyAtpDashboard_(payload || {}, ctx);
      case 'saveCustomerSupplyOrder': requirePermission_(ctx,'PRODUCT_VIEW'); return saveCustomerSupplyOrder_(payload || {}, ctx);
      case 'updateCustomerSupplyOrderDelivery': requirePermission_(ctx,'PRODUCT_VIEW'); return updateCustomerSupplyOrderDelivery_(payload || {}, ctx);
      case 'confirmExpressSalesDispatch': requirePermission_(ctx,'STOCK_ISSUE'); return confirmExpressSalesDispatch_(payload || {}, ctx);
      case 'dismissExpressSalesDispatch': requirePermission_(ctx,'STOCK_ISSUE'); return dismissExpressSalesDispatch_(payload || {}, ctx);
      case 'getCostingOutboundQueue': requirePermission_(ctx,'PRODUCT_VIEW'); return getCostingOutboundQueue_(payload || {}, ctx);
      case 'getCostingOutboundDetail': requirePermission_(ctx,'PRODUCT_VIEW'); return getCostingOutboundDetail_(payload || {}, ctx);
      case 'retryCostingOutbound': requirePermission_(ctx,'STOCK_ISSUE'); return retryCostingOutbound_(payload || {}, ctx);
      case 'checkCostingEventStatus': requirePermission_(ctx,'STOCK_ISSUE'); return checkCostingEventStatus_(payload || {}, ctx);
      case 'reconcileCostingOutbound': requirePermission_(ctx,'STOCK_ISSUE'); return reconcileCostingOutbound_(payload || {}, ctx);
      case 'runCostingOutboundRetryBatch': requirePermission_(ctx,'STOCK_ISSUE'); return runCostingOutboundRetryBatch_(payload || {}, ctx);
      default: fail_('NOT_FOUND','ไม่พบคำสั่ง Action: ' + action);
    }
}

function permissionForTransaction_(type) {
  if (type === 'Receive') return 'STOCK_RECEIVE';
  if (type === 'Issue') return 'STOCK_ISSUE';
  if (type === 'Transfer') return 'STOCK_TRANSFER';
  return 'STOCK_ADJUST';
}

const BASELINE_READ_PERMS = ['PRODUCT_VIEW','WAREHOUSE_VIEW','SUPPLIER_VIEW','PR_VIEW','INCOMING_VIEW','INCOMING_REPORT','RECONCILIATION_VIEW'];

function parseUserCustomPermissions_(raw) {
  if (!raw) return null;
  let obj = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try { obj = JSON.parse(trimmed); } catch (e) { return null; }
  }
  if (!obj || typeof obj !== 'object' || obj.mode !== 'custom') return null;
  const menus = Array.isArray(obj.menus) ? Array.from(new Set(obj.menus.map(x => String(x || '').trim()).filter(Boolean))) : [];
  const permissions = Array.isArray(obj.permissions) ? Array.from(new Set(obj.permissions.map(x => String(x || '').trim()).filter(Boolean))) : [];
  return { mode: 'custom', menus: menus, permissions: permissions };
}

function hasPermission_(roleOrUser, permission) {
  if (!roleOrUser) return false;
  if (typeof roleOrUser === 'object') {
    const role = String(roleOrUser.Role || '').trim();
    if (role === 'Admin') return true;
    const custom = parseUserCustomPermissions_(roleOrUser.CustomPermissions);
    if (custom) {
      if (BASELINE_READ_PERMS.indexOf(permission) >= 0) return true;
      if (permission === 'BACKUP_MANAGE' && custom.permissions.indexOf('USER_MANAGE') >= 0) return true;
      return custom.permissions.indexOf('*') >= 0 || custom.permissions.indexOf(permission) >= 0;
    }
    const list = PERMISSIONS[role] || [];
    if (permission === 'BACKUP_MANAGE' && (list.indexOf('*') >= 0 || list.indexOf('USER_MANAGE') >= 0)) return true;
    return list.indexOf('*') >= 0 || list.indexOf(permission) >= 0;
  }
  const roleStr = String(roleOrUser || '').trim();
  const list = PERMISSIONS[roleStr] || [];
  if (permission === 'BACKUP_MANAGE' && (list.indexOf('*') >= 0 || list.indexOf('USER_MANAGE') >= 0)) return true;
  return list.indexOf('*') >= 0 || list.indexOf(permission) >= 0;
}
function requirePermission_(ctx, permission) {
  if (!ctx || !ctx.user) fail_('AUTH_REQUIRED','กรุณาเข้าสู่ระบบ');
  if (!hasPermission_(ctx.user, permission)) fail_('PERMISSION_DENIED','คุณไม่มีสิทธิ์ดำเนินการรายการนี้');
}

let _cachedSs = null;
function getActiveSs_() {
  if (_cachedSs) return _cachedSs;
  let ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) {}
  if (!ss && DEFAULT_SPREADSHEET_ID) {
    try { ss = SpreadsheetApp.openById(DEFAULT_SPREADSHEET_ID); } catch (e) {}
  }
  if (!ss) fail_('SYSTEM_ERROR','ไม่พบ Google Sheet ที่ผูกกับสคริปต์นี้ กรุณาตรวจสอบสิทธิ์หรือเปิดผ่าน Extensions > Apps Script');
  _cachedSs = ss;
  return ss;
}

function ensureDatabaseInitialized_(forceVerify) {
  const cache = CacheService.getScriptCache();
  if (!forceVerify && cache.get('JSV_DB_VERIFIED_' + SCRIPT_VERSION) === 'OK') {
    return;
  }

  const ss = getActiveSs_();
  const props = PropertiesService.getScriptProperties();

  let missingAnySheet = false;
  const allSheetNames = Object.keys(BASE_HEADERS).concat(Object.keys(NEW_SHEET_HEADERS));
  for (let i = 0; i < allSheetNames.length; i++) {
    if (!ss.getSheetByName(allSheetNames[i])) {
      missingAnySheet = true;
      break;
    }
  }

  if (!forceVerify && props.getProperty('JSV_FOUNDATION_VERSION') === SCRIPT_VERSION && !missingAnySheet) {
    ensureThreeStandardWarehouses_(ss);
    cache.put('JSV_DB_VERIFIED_' + SCRIPT_VERSION, 'OK', 21600);
    return;
  }

  Object.keys(BASE_HEADERS).forEach(name => ensureSheetWithHeaders_(ss, name, BASE_HEADERS[name]));
  Object.keys(NEW_SHEET_HEADERS).forEach(name => ensureSheetWithHeaders_(ss, name, NEW_SHEET_HEADERS[name]));
  migrateExistingSchemas_(ss);
  addMissingHeaders_(ss.getSheetByName('IncomingHeaders'), ['ApprovedBy','ApprovedName','ApprovedAt','ReviewedBy','ReviewedName','ReviewedAt','Revision']);
  migrateUsersSecurity_(ss);
  // User accounts are managed explicitly by Admin/Manager; do not recreate demo accounts.
  ensureThreeStandardWarehouses_(ss);
  ensureSetting_('INCOMING_ENABLED', String(FEATURE_FLAGS.INCOMING_ENABLED));
  ensureSetting_('BACKUP_RETENTION_DAYS', '30');
  ensureSetting_('BACKUP_HOUR_BKK', '2');
  props.setProperty('JSV_FOUNDATION_VERSION', SCRIPT_VERSION);
  cache.put('JSV_DB_VERIFIED_' + SCRIPT_VERSION, 'OK', 21600);
}

function ensureThreeStandardWarehouses_(ss) {
  const wSheet = ss.getSheetByName('Warehouses');
  if (!wSheet) return;
  const existing = getSheetData_('Warehouses');
  const hasWh01 = existing.some(w => sameWarehouseId_(w.WarehouseId, 'WH-01', existing) || sameWarehouseId_(w.Code, 'WH-01', existing));
  const hasWh02 = existing.some(w => sameWarehouseId_(w.WarehouseId, 'WH-02', existing) || sameWarehouseId_(w.Code, 'WH-02', existing));
  const hasWh03 = existing.some(w => sameWarehouseId_(w.WarehouseId, 'WH-03', existing) || sameWarehouseId_(w.Code, 'WH-03', existing));

  if (!hasWh01) {
    appendSheetData_('Warehouses', { WarehouseId: 'WH-MAIN', Code: 'WH-01', Name: 'คลังสินค้าทั่วไป ซื้อมาขายไป (Trading)', Location: 'อาคาร A', Manager: 'System Admin', Status: 'Active', CreatedAt: new Date() });
    invalidateReferenceCache_('warehouses');
  }
  if (!hasWh02) {
    appendSheetData_('Warehouses', { WarehouseId: 'WH-SUB', Code: 'WH-02', Name: 'คลังวัตถุดิบ (Raw Material)', Location: 'อาคาร B', Manager: 'System Admin', Status: 'Active', CreatedAt: new Date() });
    invalidateReferenceCache_('warehouses');
  }
  if (!hasWh03) {
    appendSheetData_('Warehouses', { WarehouseId: 'WH-FG', Code: 'WH-03', Name: 'คลังฟิล์มยืด FG จากการผลิต (Finished Goods)', Location: 'อาคาร C (FG)', Manager: 'System Admin', Status: 'Active', CreatedAt: new Date() });
    invalidateReferenceCache_('warehouses');
  }
}

function ensureSheetWithHeaders_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1,1,1,headers.length).setValues([headers]).setFontWeight('bold').setBackground('#e2e8f0');
    return sheet;
  }
  if (sheet.getLastColumn() === 0) {
    sheet.getRange(1,1,1,headers.length).setValues([headers]).setFontWeight('bold').setBackground('#e2e8f0');
  } else if (Array.isArray(headers) && headers.length) {
    addMissingHeaders_(sheet, headers);
  }
  return sheet;
}

function migrateExistingSchemas_(ss) {
  addMissingHeaders_(ss.getSheetByName('Products'), ['RequireLot']);
  addMissingHeaders_(ss.getSheetByName('StockBalances'), ['LotNo','StockStatus']);
  addMissingHeaders_(ss.getSheetByName('Transactions'), ['RequestId','Reason','BeforeQty','AfterQty','LotNo']);
  addMissingHeaders_(ss.getSheetByName('StockCounts'), ['CountRoundId','CycleType','CountDate','ApprovedAt','ApprovalNote','ReviewNote','Unit','ExpressQty','LotNo']);
  const notificationAdds = ['Title','TargetEmpId','RecipientEmpId','ReferenceType','ReferenceId','CreatedAt','ReadAt'];
  const userAdds = ['PasswordHash','MustChangePassword','LastActivity'];
  addMissingHeaders_(ss.getSheetByName('Notifications'), notificationAdds);
  addMissingHeaders_(ss.getSheetByName('Users'), userAdds);
  addMissingHeaders_(ss.getSheetByName('Sessions'), NEW_SHEET_HEADERS.Sessions);
  addMissingHeaders_(ss.getSheetByName('Suppliers'), NEW_SHEET_HEADERS.Suppliers);
  addMissingHeaders_(ss.getSheetByName('IncomingHeaders'), NEW_SHEET_HEADERS.IncomingHeaders);
  addMissingHeaders_(ss.getSheetByName('IncomingItems'), NEW_SHEET_HEADERS.IncomingItems);
  addMissingHeaders_(ss.getSheetByName('IncomingReceipts'), NEW_SHEET_HEADERS.IncomingReceipts);
  addMissingHeaders_(ss.getSheetByName('Backups'), NEW_SHEET_HEADERS.Backups);
  addMissingHeaders_(ss.getSheetByName('SOPackagingQueue'), NEW_SHEET_HEADERS.SOPackagingQueue);
  addMissingHeaders_(ss.getSheetByName('WH02IssueRequests'), NEW_SHEET_HEADERS.WH02IssueRequests);
  addMissingHeaders_(ss.getSheetByName('ProductionFGQueue'), NEW_SHEET_HEADERS.ProductionFGQueue);
  addMissingHeaders_(ss.getSheetByName('CostingOutboundQueue'), NEW_SHEET_HEADERS.CostingOutboundQueue);
}

function addMissingHeaders_(sheet, headersToAdd) {
  if (!sheet) return;
  const lastCol = sheet.getLastColumn();
  const current = lastCol ? sheet.getRange(1,1,1,lastCol).getValues()[0].map(h => String(h == null ? '' : h).replace(/\uFEFF/g, '').trim()) : [];
  const currentLower = current.map(h => h.toLowerCase());
  const missing = headersToAdd.filter(h => currentLower.indexOf(String(h).toLowerCase()) < 0);
  if (missing.length) sheet.getRange(1,current.length + 1,1,missing.length).setValues([missing]).setFontWeight('bold').setBackground('#e2e8f0');
}

function migrateUsersSecurity_(ss) {
  const sheet = ss.getSheetByName('Users');
  if (!sheet || sheet.getLastRow() <= 1) return;
  const data = sheet.getDataRange().getValues();
  const displayData = sheet.getDataRange().getDisplayValues();
  const headers = data[0].map(String);
  const empIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.EmpId);
  const hashIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.PasswordHash);
  const saltIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.PasswordSalt);
  const plainIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.Password);
  const roleIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.Role);
  const statusIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.Status);
  const mustChangeIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.MustChangePassword);
  const hashRe = /^[a-f0-9]{64}$/i;
  const emptyHashes = [hashPassword_(''), hashPassword_('undefined'), hashPassword_('null')];
  const defaultRoles = { MGR01: 'Manager', PUR01: 'Purchasing', WH01: 'Warehouse' };

  for (let r = 1; r < data.length; r++) {
    const rowEmp = empIdx >= 0 ? normalizeLoginText_(displayData[r][empIdx] || data[r][empIdx]) : '';
    if (!rowEmp) continue;
    const rawHashCell = hashIdx >= 0 ? String(displayData[r][hashIdx] || data[r][hashIdx] || '').trim() : '';
    const rawSaltCell = saltIdx >= 0 ? String(displayData[r][saltIdx] || data[r][saltIdx] || '').trim() : '';
    const rawPlainCell = plainIdx >= 0 ? String(displayData[r][plainIdx] || data[r][plainIdx] || '').trim() : '';
    const isBogusEmptyHash = rawHashCell && emptyHashes.indexOf(rawHashCell.toLowerCase()) >= 0;
    const effectiveHash = isBogusEmptyHash ? '' : rawHashCell;

    if (hashIdx >= 0) {
      if (effectiveHash && !hashRe.test(effectiveHash) && !/^\$2[aby]\$/.test(effectiveHash)) {
        sheet.getRange(r+1, hashIdx+1).setValue(hashPassword_(effectiveHash));
      } else if (!effectiveHash && rawPlainCell) {
        const upgraded = hashRe.test(rawPlainCell) ? rawPlainCell.toLowerCase() : hashPassword_(rawPlainCell);
        sheet.getRange(r+1, hashIdx+1).setValue(upgraded);
        if (plainIdx >= 0 && plainIdx !== hashIdx) sheet.getRange(r+1, plainIdx+1).setValue('');

      }
    }
    if (roleIdx >= 0) {
      const currentRole = normalizeRole_(data[r][roleIdx]);
      if (!currentRole || !PERMISSIONS[currentRole]) {
        const inferred = defaultRoles[rowEmp] || (rowEmp.indexOf('MGR') === 0 ? 'Manager' : (rowEmp.indexOf('PUR') === 0 ? 'Purchasing' : 'Warehouse'));
        sheet.getRange(r+1, roleIdx+1).setValue(inferred);
      }
    }
    if (statusIdx >= 0 && !String(data[r][statusIdx] || '').trim()) {
      sheet.getRange(r+1, statusIdx+1).setValue('Active');
    }
    if (mustChangeIdx >= 0 && !String(data[r][mustChangeIdx] || '').trim()) {
      sheet.getRange(r+1, mustChangeIdx+1).setValue('No');
    }
  }
}

function ensureSetting_(key, value) {
  const rows = getSheetData_('Settings');
  if (!rows.some(r => String(r.Key) === key)) appendSheetData_('Settings',{Key:key,Value:value,Description:'System configuration'});
}

function getSettingValue_(key, defaultValue) {
  const rows = getSheetData_('Settings');
  const found = rows.find(r => String(r.Key || '').trim() === String(key).trim());
  return found && found.Value !== '' && found.Value !== null && found.Value !== undefined ? String(found.Value) : String(defaultValue);
}

function upsertSettingValue_(key, value, description) {
  const ss = getActiveSs_();
  const sheet = ensureSheetWithHeaders_(ss, 'Settings', BASE_HEADERS.Settings);
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const data = sheet.getRange(1, 1, lastRow, sheet.getLastColumn()).getValues();
    const headers = data[0].map(String);
    const kCol = headers.indexOf('Key');
    const vCol = headers.indexOf('Value');
    const dCol = headers.indexOf('Description');
    for (let r = 1; r < data.length; r++) {
      if (String(data[r][kCol]).trim() === String(key).trim()) {
        sheet.getRange(r + 1, vCol + 1).setValue(String(value));
        if (description && dCol >= 0) sheet.getRange(r + 1, dCol + 1).setValue(String(description));
        return;
      }
    }
  }
  appendSheetData_('Settings', { Key: String(key), Value: String(value), Description: String(description || 'System configuration') });
}

function setupInventorySystem_() {
  ensureDatabaseInitialized_(true);
  invalidateReferenceCache_();
  return okResponse_('ตั้งค่าและตรวจสอบโครงสร้างฐานข้อมูลเรียบร้อยแล้ว',{scriptVersion:SCRIPT_VERSION,incomingEnabled:FEATURE_FLAGS.INCOMING_ENABLED});
}

function hashPassword_(rawPassword) {
  const raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(rawPassword), Utilities.Charset.UTF_8);
  return raw.map(b => ('0' + (b & 0xFF).toString(16)).slice(-2)).join('');
}

function generateId_(prefix) {
  return String(prefix) + '-' + Utilities.getUuid().replace(/-/g,'').substring(0,20).toUpperCase();
}
function generateRequestId_() { return Utilities.getUuid(); }
function normalizeExpressSku_(value) {
  return String(value == null ? '' : value).replace(/\uFEFF/g, '').trim().replace(/-$/, '').toUpperCase();
}

function formatSheetCellDate_(val, headerName) {
  if (!(val instanceof Date) || isNaN(val.getTime())) return val;
  const hStr = Utilities.formatDate(val, 'Asia/Bangkok', 'HH:mm:ss');
  if (DATE_ONLY_HEADERS[headerName] || hStr === '00:00:00') {
    return Utilities.formatDate(val, 'Asia/Bangkok', 'yyyy-MM-dd');
  }
  return Utilities.formatDate(val, 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
}

let _IMS_REQ_SHEET_CACHE_ = Object.create(null);

function resetImsReqSheetCache_() {
  _IMS_REQ_SHEET_CACHE_ = Object.create(null);
}

function invalidateImsReqSheetCache_(sheetName) {
  if (sheetName) delete _IMS_REQ_SHEET_CACHE_[sheetName];
  else _IMS_REQ_SHEET_CACHE_ = Object.create(null);
}

function getSheetData_(sheetName, bypassReqCache) {
  if (!bypassReqCache && Object.prototype.hasOwnProperty.call(_IMS_REQ_SHEET_CACHE_, sheetName)) {
    return _IMS_REQ_SHEET_CACHE_[sheetName];
  }
  const sheet = getActiveSs_().getSheetByName(sheetName);
  if (!sheet) return [];
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol < 1) {
    _IMS_REQ_SHEET_CACHE_[sheetName] = [];
    return [];
  }
  const data = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = data.shift().map(h => String(h == null ? '' : h).replace(/\uFEFF/g, '').trim());
  const out = data.map(row => {
    const obj = {};
    for (let i = 0; i < headers.length; i++) {
      const h = headers[i];
      if (!h) continue;
      obj[h] = row[i] instanceof Date ? formatSheetCellDate_(row[i], h) : row[i];
    }
    return obj;
  });
  _IMS_REQ_SHEET_CACHE_[sheetName] = out;
  return out;
}

function getRecentSheetData_(sheetName, maxRows) {
  const sheet = getActiveSs_().getSheetByName(sheetName);
  if (!sheet) return [];
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol < 1) return [];
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h == null ? '' : h).replace(/\uFEFF/g, '').trim());
  const totalDataRows = lastRow - 1;
  const take = Math.min(totalDataRows, Math.max(1, Number(maxRows || 500)));
  const startRow = lastRow - take + 1;
  const data = sheet.getRange(startRow, 1, take, lastCol).getValues();
  return data.map(row => {
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = row[i] instanceof Date ? formatSheetCellDate_(row[i], h) : row[i];
    });
    return obj;
  });
}

function appendSheetData_(sheetName, dataObj) {
  const sheet = getActiveSs_().getSheetByName(sheetName);
  if (!sheet) fail_('SYSTEM_ERROR','ไม่พบตาราง ' + sheetName);
  const headers = sheet.getRange(1,1,1,sheet.getLastColumn()).getValues()[0].map(h => String(h == null ? '' : h).replace(/\uFEFF/g, '').trim());
  sheet.appendRow(headers.map(h => dataObj[h] !== undefined && dataObj[h] !== null ? dataObj[h] : ''));
  invalidateImsReqSheetCache_(sheetName);
}

function appendSheetRows_(sheetName, rows) {
  const sheet = getActiveSs_().getSheetByName(sheetName);
  if (!sheet) fail_('SYSTEM_ERROR', 'ไม่พบตาราง ' + sheetName);
  const lastCol = sheet.getLastColumn();
  if (lastCol < 1) fail_('DATA_INTEGRITY_ISSUE', 'ไม่พบหัวตารางของ ' + sheetName);
  if (!Array.isArray(rows) || !rows.length) return null;
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h == null ? '' : h).replace(/\uFEFF/g, '').trim());
  if (!headers.some(Boolean)) fail_('DATA_INTEGRITY_ISSUE', 'หัวตารางของ ' + sheetName + ' ว่าง');
  const values = rows.map(obj => headers.map(h => h && obj[h] !== undefined && obj[h] !== null ? obj[h] : ''));
  const startRow = Math.max(sheet.getLastRow() + 1, 2);
  sheet.getRange(startRow, 1, values.length, headers.length).setValues(values);
  invalidateImsReqSheetCache_(sheetName);
  return { sheet: sheet, startRow: startRow, count: values.length };
}

function updateSheetData_(sheetName, keyCol, keyVal, updateObj) {
  const sheet = getActiveSs_().getSheetByName(sheetName);
  if (!sheet) return false;
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol < 1) return false;
  // Read ONLY header row + ONLY the single key column (cuts cells read by ~90-95%)
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h == null ? '' : h).replace(/\uFEFF/g, '').trim());
  const keyIndex = findHeaderIndex_(headers, [keyCol]);
  if (keyIndex < 0) return false;
  const targetNorm = String(keyVal).trim().toLowerCase();
  const keyColVals = sheet.getRange(2, keyIndex + 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < keyColVals.length; i++) {
    if (String(keyColVals[i][0]).trim().toLowerCase() === targetNorm) {
      const targetRowNum = i + 2;
      const rowValues = sheet.getRange(targetRowNum, 1, 1, lastCol).getValues()[0].slice();
      Object.keys(updateObj).forEach(k => {
        const c = findHeaderIndex_(headers, [k]);
        if (c > -1) rowValues[c] = updateObj[k];
      });
      sheet.getRange(targetRowNum, 1, 1, lastCol).setValues([rowValues]);
      invalidateImsReqSheetCache_(sheetName);
      return true;
    }
  }
  return false;
}

function updateSheetRow_(sheetName, keyCol, keyVal, updateObj) {
  const updated = updateSheetData_(sheetName, keyCol, keyVal, updateObj || {});
  if (!updated) fail_('DATA_NOT_UPDATED', 'ไม่สามารถปรับปรุงข้อมูลในตาราง ' + sheetName + ' ได้: ไม่พบแถวหรือคอลัมน์ ' + keyCol + ' = ' + keyVal);
  return true;
}

function appendNotification_(message, type, target, titleOrRefType, refTypeOrId, refIdOpt) {
  try {
    const targetText = String(target || 'ALL').trim();
    const isRole = targetText === 'ALL' || Object.prototype.hasOwnProperty.call(PERMISSIONS, targetText);
    const now = new Date();
    const titleText = String(titleOrRefType || message || 'แจ้งเตือนระบบ');
    appendSheetData_('Notifications', {
      NotifId: generateId_('NTF'),
      Message: String(message || ''),
      Type: String(type || 'Info'),
      IsRead: 'No',
      UserEmail: '',
      Timestamp: now,
      RoleTarget: isRole ? targetText : 'ALL',
      RecipientEmpId: isRole ? '' : targetText,
      ReadAt: '',
      Title: titleText,
      TargetEmpId: isRole ? '' : targetText,
      ReferenceType: String(refTypeOrId || ''),
      ReferenceId: String(refIdOpt || ''),
      CreatedAt: now
    });
    return true;
  } catch (err) {
    console.error('appendNotification failed: ' + friendlyError_(err));
    return false;
  }
}

function findSheetRow_(sheetName,keyCol,keyVal) {
  const sheet=getActiveSs_().getSheetByName(sheetName); if(!sheet||sheet.getLastRow()<=1)return null;
  const data=sheet.getDataRange().getValues(), headers=data[0].map(h=>String(h==null?'':h).replace(/\uFEFF/g,'').trim()), idx=findHeaderIndex_(headers,[keyCol]); if(idx<0)return null;
  for(let i=1;i<data.length;i++) if(String(data[i][idx]).trim().toLowerCase()===String(keyVal).trim().toLowerCase()) return {row:i+1,headers:headers,values:data[i]};
  return null;
}

// =========================================================================
// SESSION & AUTHENTICATION
// =========================================================================
function createSession_(user) {
  const ss = getActiveSs_();
  const sheet = ensureSheetWithHeaders_(ss, 'Sessions', NEW_SHEET_HEADERS.Sessions);
  addMissingHeaders_(sheet, NEW_SHEET_HEADERS.Sessions);
  const now = new Date(), expires = new Date(now.getTime() + SESSION_MAX_HOURS * 3600000);
  const nowIso = now.toISOString(), expiresIso = expires.toISOString();
  const sessionId = Utilities.getUuid();
  const rec = {
    SessionId:sessionId,
    EmpId:user.EmpId,
    Name:user.Name || user.EmpId,
    Role:user.Role,
    Status:'Active',
    MustChangePassword:user.MustChangePassword || 'No',
    IssuedAt:nowIso,
    ExpiresAt:expiresIso,
    LastActivity:nowIso,
    CreatedAt:nowIso,
    RevokedAt:''
  };
  appendSheetData_('Sessions', rec);
  const rawJson = JSON.stringify(rec);
  try { CacheService.getScriptCache().put('JSV_SES_' + sessionId, rawJson, 21600); } catch (e) {}
  try { PropertiesService.getScriptProperties().setProperty('JSV_SES_' + sessionId, rawJson); } catch (e) {}
  return sessionId;
}

function isDateOnlyMidnight_(val) {
  if (val instanceof Date) {
    return val.getHours() === 0 && val.getMinutes() === 0 && val.getSeconds() === 0 && val.getMilliseconds() === 0;
  }
  const s = String(val || '').trim();
  return /^\d{1,4}[\/\-]\d{1,2}[\/\-]\d{1,4}$/.test(s);
}

function getSession_(token) {
  if(!token) fail_('AUTH_REQUIRED','กรุณาเข้าสู่ระบบ');
  
  let propRec = null;
  try {
    const cached = CacheService.getScriptCache().get('JSV_SES_' + token);
    if (cached) propRec = JSON.parse(cached);
  } catch (e) {}
  
  if (!propRec) {
    try {
      const rawProp = PropertiesService.getScriptProperties().getProperty('JSV_SES_' + token);
      if (rawProp) propRec = JSON.parse(rawProp);
    } catch (e) {}
  }

  let row = null;
  if (!propRec) {
    const ss = getActiveSs_();
    const sheet = ss.getSheetByName('Sessions');
    if (sheet && sheet.getLastRow() > 1) {
      const data = sheet.getDataRange().getValues();
      const headers = data[0].map(h => String(h == null ? '' : h).replace(/\uFEFF/g, '').trim());
      const idx = findHeaderIndex_(headers, ['SessionId','Token','SessionToken','Id']);
      if (idx >= 0) {
        for (let i = data.length - 1; i >= 1; i--) {
          if (String(data[i][idx]).trim().toLowerCase() === String(token).trim().toLowerCase()) {
            row = { row: i + 1, headers: headers, values: data[i] };
            break;
          }
        }
      }
    }
  }

  if (!row && !propRec) fail_('SESSION_EXPIRED','Session ไม่ถูกต้องหรือหมดอายุ');
  const obj = Object.assign({}, propRec || {});
  if (row) {
    row.headers.forEach((h, i) => {
      if (row.values[i] !== '' && row.values[i] !== null && row.values[i] !== undefined) {
        obj[h] = row.values[i];
      }
    });
  }
  const statusVal = obj.Status || (propRec && propRec.Status) || 'Active';
  if (normalizeStatus_(statusVal) !== 'Active' || String(statusVal) === 'Revoked' || String(statusVal) === 'Expired') {
    fail_('SESSION_EXPIRED','Session ถูกยกเลิกแล้ว');
  }
  const now = new Date();
  const expSource = (propRec && propRec.ExpiresAt) ? propRec.ExpiresAt : obj.ExpiresAt;
  if (expSource && !isDateOnlyMidnight_(expSource)) {
    const expTime = new Date(expSource).getTime();
    if (Number.isFinite(expTime) && expTime <= now.getTime()) {
      updateSheetData_('Sessions','SessionId',token,{Status:'Expired'});
      try { CacheService.getScriptCache().remove('JSV_SES_' + token); } catch (e) {}
      try { PropertiesService.getScriptProperties().deleteProperty('JSV_SES_' + token); } catch (e) {}
      fail_('SESSION_EXPIRED','Session หมดอายุแล้ว');
    }
  }
  const lastActSource = (propRec && propRec.LastActivity) ? propRec.LastActivity : (obj.LastActivity || obj.IssuedAt);
  if (lastActSource && !isDateOnlyMidnight_(lastActSource)) {
    const lastActTime = new Date(lastActSource).getTime();
    if (Number.isFinite(lastActTime) && (now.getTime() - lastActTime) > SESSION_IDLE_MINUTES * 60000) {
      updateSheetData_('Sessions','SessionId',token,{Status:'Expired'});
      try { CacheService.getScriptCache().remove('JSV_SES_' + token); } catch (e) {}
      try { PropertiesService.getScriptProperties().deleteProperty('JSV_SES_' + token); } catch (e) {}
      fail_('SESSION_EXPIRED','Session หมดอายุเนื่องจากไม่มีการใช้งานเกิน ' + SESSION_IDLE_MINUTES + ' นาที กรุณาเข้าสู่ระบบใหม่');
    }
  }
  return obj;
}

function getCanonicalUserByEmpId_(empId) {
  const cache = CacheService.getScriptCache();
  const cacheKey = 'JSV_USR_' + normalizeLoginText_(empId);
  try {
    const cached = cache.get(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch (e) {}

  const sheet = getActiveSs_().getSheetByName('Users');
  if (!sheet || sheet.getLastRow() <= 1) return null;
  const values = sheet.getDataRange().getValues();
  const displayValues = sheet.getDataRange().getDisplayValues();
  const headers = values[0].map(String);
  const empIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.EmpId);
  const nameIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.Name);
  const roleIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.Role);
  const statusIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.Status);
  const mustChangeIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.MustChangePassword);
  const customPermIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.CustomPermissionsJson);
  if (empIdx < 0 || roleIdx < 0 || statusIdx < 0) return null;
  const target = normalizeLoginText_(empId);
  const targetLoose = normalizeEmpIdLoose_(empId);
  for (let r = 1; r < values.length; r++) {
    const rawEmp = normalizeLoginText_(values[r][empIdx]);
    const dispEmp = normalizeLoginText_(displayValues[r][empIdx]);
    if (rawEmp !== target && dispEmp !== target && normalizeEmpIdLoose_(rawEmp) !== targetLoose && normalizeEmpIdLoose_(dispEmp) !== targetLoose) continue;
    const canonicalEmpId = String(displayValues[r][empIdx] || values[r][empIdx] || '').replace(/\uFEFF/g, '').trim();
    const normRole = normalizeRole_(values[r][roleIdx]);
    const userObj = {
      EmpId: canonicalEmpId,
      Name: nameIdx >= 0 ? String(values[r][nameIdx] || canonicalEmpId).trim() : canonicalEmpId,
      Role: normRole,
      Status: normalizeStatus_(values[r][statusIdx]),
      MustChangePassword: mustChangeIdx >= 0 ? String(values[r][mustChangeIdx] || 'No').trim() : 'No',
      CustomPermissions: normRole === 'Admin' ? null : (customPermIdx >= 0 ? parseUserCustomPermissions_(values[r][customPermIdx]) : null)
    };
    try { cache.put(cacheKey, JSON.stringify(userObj), 1800); } catch (e) {}
    return userObj;
  }
  return null;
}

function getCanonicalUsersList_() {
  const sheet = getActiveSs_().getSheetByName('Users');
  if (!sheet || sheet.getLastRow() <= 1) return [];
  const values = sheet.getDataRange().getValues();
  const displayValues = sheet.getDataRange().getDisplayValues();
  const headers = values[0].map(String);
  const empIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.EmpId);
  const nameIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.Name);
  const roleIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.Role);
  const statusIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.Status);
  const lastLoginIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.LastLogin);
  const customPermIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.CustomPermissionsJson);
  if (empIdx < 0) return [];
  const list = [];
  for (let r = 1; r < values.length; r++) {
    const empId = String(displayValues[r][empIdx] || values[r][empIdx] || '').replace(/\uFEFF/g, '').trim();
    if (!empId) continue;
    const lastLoginVal = lastLoginIdx >= 0 ? values[r][lastLoginIdx] : '';
    const normRole = roleIdx >= 0 ? normalizeRole_(values[r][roleIdx]) : '';
    list.push({
      EmpId: empId,
      Name: nameIdx >= 0 ? String(values[r][nameIdx] || empId).trim() : empId,
      Role: normRole,
      Status: statusIdx >= 0 ? normalizeStatus_(values[r][statusIdx]) : 'Active',
      LastLogin: lastLoginVal instanceof Date ? formatSheetCellDate_(lastLoginVal, 'LastLogin') : String(lastLoginVal || ''),
      CustomPermissions: normRole === 'Admin' ? null : (customPermIdx >= 0 ? parseUserCustomPermissions_(values[r][customPermIdx]) : null)
    });
  }
  return list;
}

function requireSession_(token) {
  const s = getSession_(token);
  const u = getCanonicalUserByEmpId_(s.EmpId);
  const nowIso = new Date().toISOString();
  if (!u || u.Status !== 'Active') {
    updateSheetData_('Sessions','SessionId',token,{Status:'Revoked',RevokedAt:nowIso});
    try { CacheService.getScriptCache().remove('JSV_SES_' + token); } catch (e) {}
    try { PropertiesService.getScriptProperties().deleteProperty('JSV_SES_' + token); } catch (e) {}
    fail_('ACCOUNT_DISABLED','บัญชีผู้ใช้งานถูกระงับ');
  }
  if (String(u.Role) !== String(normalizeRole_(s.Role))) {
    updateSheetData_('Sessions','SessionId',token,{Status:'Revoked',RevokedAt:nowIso});
    try { CacheService.getScriptCache().remove('JSV_SES_' + token); } catch (e) {}
    try { PropertiesService.getScriptProperties().deleteProperty('JSV_SES_' + token); } catch (e) {}
    fail_('SESSION_EXPIRED','สิทธิ์ผู้ใช้งานเปลี่ยนแปลง กรุณาเข้าสู่ระบบใหม่');
  }
  try {
    s.LastActivity = nowIso;
    const raw = JSON.stringify(s);
    CacheService.getScriptCache().put('JSV_SES_' + token, raw, 21600);
    PropertiesService.getScriptProperties().setProperty('JSV_SES_' + token, raw);
  } catch (e) {}
  return u;
}

function validateSession_(token) {
  try {
    const user = requireSession_(token);
    return okResponse_('Session ใช้งานได้',{user:user,expiresInMinutes:SESSION_MAX_HOURS*60});
  } catch(e) {
    return errorResponse_(normalizeErrorCode_(e),friendlyError_(e));
  }
}

function logoutUser_(ctx) {
  updateSheetData_('Sessions','SessionId',ctx.token,{Status:'Revoked',RevokedAt:new Date().toISOString()});
  try { CacheService.getScriptCache().remove('JSV_SES_' + ctx.token); } catch (e) {}
  try { PropertiesService.getScriptProperties().deleteProperty('JSV_SES_' + ctx.token); } catch (e) {}
  logAudit_(ctx.user.EmpId,'Logout','Session revoked');
  return okResponse_('ออกจากระบบเรียบร้อย');
}

function normalizeLoginText_(value) {
  return String(value == null ? '' : value).replace(/\uFEFF/g, '').trim().toUpperCase();
}
function normalizeEmpIdLoose_(value) {
  return normalizeLoginText_(value).replace(/[\s\-_]/g, '');
}
function normalizeRole_(value) {
  const v = String(value == null ? '' : value).replace(/\uFEFF/g, '').trim();
  if (!v) return '';
  const lower = v.toLowerCase();
  if (lower === 'admin' || lower === 'admin_exec' || lower === 'executive' || lower === 'exec' || lower === 'แอดมิน' || lower === 'ผู้ดูแลระบบ' || lower === 'ผู้บริหาร' || lower === 'ผู้บริหารระดับสูง' || lower.indexOf('admin') >= 0 || lower.indexOf('ผู้บริหาร') >= 0 || lower.indexOf('แอดมิน') >= 0) return 'Admin';
  if (lower === 'mgr' || lower === 'manager' || lower === 'ผู้จัดการ' || lower.indexOf('manager') >= 0) return 'Manager';
  if (lower === 'purchasing' || lower === 'accounting' || lower === 'ฝ่ายจัดซื้อ' || lower === 'จัดซื้อ' || lower === 'บัญชี' || lower.indexOf('purchas') >= 0 || lower.indexOf('account') >= 0) return 'Purchasing';
  if (lower === 'warehouse' || lower === 'staff' || lower === 'คลังสินค้า' || lower === 'เจ้าหน้าที่คลังสินค้า' || lower === 'พนักงานคลัง' || lower.indexOf('warehouse') >= 0 || lower.indexOf('staff') >= 0) return 'Warehouse';
  if (lower === 'employee' || lower === 'พนักงาน') return 'Warehouse';
  return v;
}
function normalizeStatus_(value) {
  const v = String(value == null ? '' : value).replace(/\uFEFF/g, '').trim().toLowerCase();
  if (!v) return 'Active';
  if (v === 'inactive' || v === 'disabled' || v === 'ระงับ' || v === 'ระงับสิทธิ์' || v === 'ยกเลิก' || v === 'false' || v === '0' || v === 'no' || v.indexOf('inactive') >= 0 || v.indexOf('ระงับ') >= 0) {
    return 'Inactive';
  }
  if (v === 'active' || v === 'ใช้งาน' || v === 'ปกติ' || v === 'enabled' || v === 'true' || v === '1' || v === 'yes' || v.indexOf('active') >= 0 || v.indexOf('ปกติ') >= 0 || v.indexOf('ใช้งาน') >= 0) {
    return 'Active';
  }
  return v;
}
function findHeaderIndex_(headers, candidates) {
  const normHeaders = headers.map(h => String(h == null ? '' : h).replace(/\uFEFF/g, '').trim().toLowerCase());
  for (let i = 0; i < candidates.length; i++) {
    const target = String(candidates[i]).trim().toLowerCase();
    const idx = normHeaders.indexOf(target);
    if (idx >= 0) return idx;
  }
  return -1;
}

function loginUser_(payload) {
  const empId = normalizeLoginText_(payload.empId);
  const empIdLoose = normalizeEmpIdLoose_(payload.empId);
  const password = String(payload.password == null ? '' : payload.password);
  const trimmedPassword = password.trim();
  if (!empId || !password) fail_('INVALID_INPUT','กรุณากรอกรหัสพนักงานและรหัสผ่าน');

  const loginCache = CacheService.getScriptCache();
  const failKey = 'JSV_LOGIN_FAIL_' + empId;
  const failCount = Number(loginCache.get(failKey) || 0);
  if (failCount >= 5) {
    fail_('ACCOUNT_LOCKED','บัญชีถูกระงับการเข้าสู่ระบบชั่วคราว 15 นาที เนื่องจากกรอกรหัสผ่านผิดเกิน 5 ครั้ง');
  }

  const ss = getActiveSs_();
  const sheet = ss.getSheetByName('Users');
  if (!sheet || sheet.getLastRow() <= 1) fail_('AUTH_REQUIRED','ไม่พบบัญชีผู้ใช้งานในระบบ กรุณาตรวจสอบการตั้งค่าระบบ');

  let values = sheet.getDataRange().getValues();
  let displayValues = sheet.getDataRange().getDisplayValues();
  let headers = values[0].map(String);
  let hashIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.PasswordHash);
  let plainIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.Password);
  if (hashIdx < 0) {
    addMissingHeaders_(sheet, ['PasswordHash','MustChangePassword','LastActivity']);
    migrateUsersSecurity_(ss);
    values = sheet.getDataRange().getValues();
    displayValues = sheet.getDataRange().getDisplayValues();
    headers = values[0].map(String);
    hashIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.PasswordHash);
    plainIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.Password);
  }

  const empIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.EmpId);
  const saltIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.PasswordSalt);
  const nameIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.Name);
  const roleIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.Role);
  const statusIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.Status);
  const mustChangeIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.MustChangePassword);
  const lastLoginIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.LastLogin);
  const lastActivityIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.LastActivity);
  const customPermIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.CustomPermissionsJson);

  if (empIdx < 0 || roleIdx < 0 || statusIdx < 0 || (hashIdx < 0 && plainIdx < 0)) {
    fail_('SYSTEM_ERROR','โครงสร้าง Users ไม่ครบสำหรับการเข้าสู่ระบบ กรุณาตรวจสอบหัวตาราง Users');
  }

  const hashed = hashPassword_(password);
  const hashedTrimmed = hashPassword_(trimmedPassword);
  const hashRe = /^[a-f0-9]{64}$/i;
  const emptyHashes = [hashPassword_(''), hashPassword_('undefined'), hashPassword_('null')];
  let found = null;
  for (let r = 1; r < values.length; r++) {
    const rowEmp = normalizeLoginText_(values[r][empIdx]);
    const dispEmp = normalizeLoginText_(displayValues[r][empIdx]);
    const matchExact = (rowEmp === empId || dispEmp === empId);
    const matchLoose = (empIdLoose && (normalizeEmpIdLoose_(rowEmp) === empIdLoose || normalizeEmpIdLoose_(dispEmp) === empIdLoose));
    if (!matchExact && !matchLoose) continue;

    const status = normalizeStatus_(values[r][statusIdx]);
    if (status !== 'Active') fail_('ACCOUNT_DISABLED','บัญชีผู้ใช้งาน "' + empId + '" ถูกระงับสิทธิ์');

    const rawStoredHashOrig = hashIdx >= 0 ? String(values[r][hashIdx] == null ? '' : values[r][hashIdx]).trim() : '';
    const dispStoredHashOrig = hashIdx >= 0 ? String(displayValues[r][hashIdx] == null ? '' : displayValues[r][hashIdx]).trim() : '';
    const rawSalt = saltIdx >= 0 ? String(displayValues[r][saltIdx] || values[r][saltIdx] || '').trim() : '';
    const isBogusHash = rawStoredHashOrig && emptyHashes.indexOf(rawStoredHashOrig.toLowerCase()) >= 0;
    const rawStoredHash = isBogusHash ? '' : rawStoredHashOrig;
    const dispStoredHash = isBogusHash ? '' : dispStoredHashOrig;
    const rawLegacyPass = plainIdx >= 0 ? String(values[r][plainIdx] == null ? '' : values[r][plainIdx]) : '';
    const dispLegacyPass = plainIdx >= 0 ? String(displayValues[r][plainIdx] == null ? '' : displayValues[r][plainIdx]).trim() : '';

    let valid = false;
    if (/^\$2[aby]\$/.test(rawStoredHash)) {
      valid = verifyPassword_(password, rawStoredHash);
    } else if (rawStoredHash && hashRe.test(rawStoredHash)) {
      const lowerHash = rawStoredHash.toLowerCase();
      valid = (lowerHash === hashed || lowerHash === hashedTrimmed);
      if (!valid && rawSalt) {
        const hmacBytes = Utilities.computeHmacSha256Signature(trimmedPassword, rawSalt);
        const hmacHex = hmacBytes.map(b => ('0' + (b & 0xFF).toString(16)).slice(-2)).join('');
        const saltCandidates = [
          hmacHex,
          hashPassword_(rawSalt + trimmedPassword),
          hashPassword_(trimmedPassword + rawSalt),
          hashPassword_(rawSalt + ':' + trimmedPassword),
          hashPassword_(trimmedPassword + ':' + rawSalt),
          hashPassword_(rowEmp + ':' + trimmedPassword + ':' + rawSalt),
          hashPassword_(rawSalt + ':' + rowEmp + ':' + trimmedPassword)
        ];
        if (saltCandidates.indexOf(lowerHash) >= 0) {
          valid = true;
          sheet.getRange(r+1, hashIdx+1).setValue(hashedTrimmed);
          if (saltIdx >= 0) sheet.getRange(r+1, saltIdx+1).setValue('');
        }
      }
    } else if (rawStoredHash && !hashRe.test(rawStoredHash)) {
      if (rawStoredHash === password || rawStoredHash === trimmedPassword || dispStoredHash === password || dispStoredHash === trimmedPassword || ('0' + rawStoredHash) === trimmedPassword) {
        valid = true;
        sheet.getRange(r+1, hashIdx+1).setValue(hashedTrimmed);
      }
    }

    if (!valid && !/^\$2[aby]\$/.test(rawStoredHash) && (rawLegacyPass || dispLegacyPass)) {
      const legTrim = rawLegacyPass.trim();
      if (legTrim && hashRe.test(legTrim) && (legTrim.toLowerCase() === hashed || legTrim.toLowerCase() === hashedTrimmed)) {
        valid = true;
        if (hashIdx >= 0) {
          sheet.getRange(r+1, hashIdx+1).setValue(hashedTrimmed);
          if (plainIdx >= 0 && plainIdx !== hashIdx) sheet.getRange(r+1, plainIdx+1).setValue('');
        }
      } else if (rawLegacyPass === password || legTrim === trimmedPassword || dispLegacyPass === password || dispLegacyPass === trimmedPassword || ('0' + legTrim) === trimmedPassword) {
        valid = true;
        if (hashIdx >= 0) {
          sheet.getRange(r+1, hashIdx+1).setValue(hashedTrimmed);
          if (plainIdx >= 0 && plainIdx !== hashIdx) sheet.getRange(r+1, plainIdx+1).setValue('');
        }
      }
    }

    if (!valid) {
      loginCache.put(failKey, String(failCount + 1), 900);
      logAudit_(empId, 'Login Failed', 'Attempt ' + (failCount + 1));
      fail_('AUTH_REQUIRED','รหัสผ่านไม่ถูกต้องสำหรับรหัสพนักงาน "' + empId + '"');
    }
    if (!/^\$2[aby]\$/.test(rawStoredHash)) {
      const upgradePassword = (rawStoredHash && rawStoredHash.toLowerCase() === hashed) ? password : trimmedPassword;
      sheet.getRange(r+1, hashIdx+1).setValue(makePasswordHash_(upgradePassword));
      if (saltIdx >= 0) sheet.getRange(r+1, saltIdx+1).setValue('');
      if (plainIdx >= 0 && plainIdx !== hashIdx) sheet.getRange(r+1, plainIdx+1).setValue('');
    }
    loginCache.remove(failKey);
    const canonicalEmpId = String(displayValues[r][empIdx] || values[r][empIdx] || empId).replace(/\uFEFF/g, '').trim();
    const canonicalRole = normalizeRole_(values[r][roleIdx]) || (canonicalEmpId.indexOf('MGR') === 0 ? 'Manager' : (canonicalEmpId.indexOf('PUR') === 0 ? 'Purchasing' : 'Warehouse'));
    found = {
      row: r+1,
      empId: canonicalEmpId,
      name: nameIdx >= 0 ? String(values[r][nameIdx] || canonicalEmpId).trim() : canonicalEmpId,
      role: canonicalRole,
      status: 'Active',
      mustChange: mustChangeIdx >= 0 ? String(values[r][mustChangeIdx] || 'No').trim() : 'No',
      customPermissions: canonicalRole === 'Admin' ? null : (customPermIdx >= 0 ? parseUserCustomPermissions_(values[r][customPermIdx]) : null)
    };
    break;
  }
  if (!found) fail_('AUTH_REQUIRED','ไม่พบรหัสพนักงาน "' + empId + '" ในระบบ');
  if (!PERMISSIONS[found.role]) fail_('SYSTEM_ERROR','Role ของผู้ใช้งานไม่ถูกต้อง: ' + found.role);

  const userObj = {EmpId:String(found.empId),Name:String(found.name||found.empId),Role:String(found.role),Status:'Active',MustChangePassword:String(found.mustChange||'No'),CustomPermissions:found.customPermissions || null};
  const sessionId = createSession_(userObj);
  const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
  // Batch update LastLogin & LastActivity in a single row write instead of cell-by-cell
  if (lastLoginIdx >= 0 || lastActivityIdx >= 0) {
    const updatedRow = values[found.row - 1].slice();
    if (lastLoginIdx >= 0) updatedRow[lastLoginIdx] = nowStr;
    if (lastActivityIdx >= 0) updatedRow[lastActivityIdx] = nowStr;
    sheet.getRange(found.row, 1, 1, updatedRow.length).setValues([updatedRow]);
    invalidateImsReqSheetCache_('Users');
  }
  logAudit_(found.empId,'Login','User logged in successfully');

  const loginResult = { token: sessionId, user: userObj };
  if (payload && payload.includeBootstrap !== false && hasPermission_(userObj, 'PRODUCT_VIEW')) {
    try {
      const bootRes = getDashboardBootstrap_(
        {
          deadStockDays: Number(payload.deadStockDays !== undefined ? payload.deadStockDays : 30),
          purchasingDays: Number(payload.purchasingDays !== undefined ? payload.purchasingDays : 30)
        },
        { user: userObj, token: sessionId, requestId: '' }
      );
      if (bootRes && bootRes.success !== false && bootRes.data) {
        loginResult.bootstrap = bootRes.data;
      }
    } catch (bootErr) {
      // Never block login if initial dashboard bootstrap fails; client will fallback cleanly
      loginResult.bootstrapError = friendlyError_(bootErr);
    }
  }
  
  return okResponse_('เข้าสู่ระบบสำเร็จ', loginResult);
}

function revokeUserSessions_(empId) {
  const sheet=getActiveSs_().getSheetByName('Sessions'); if(!sheet||sheet.getLastRow()<=1)return;
  const data=sheet.getDataRange().getValues(), headers=data[0].map(String), idCol=findHeaderIndex_(headers,['SessionId','Token','SessionToken','Id']), e=findHeaderIndex_(headers,USER_HEADER_ALIASES.EmpId), s=findHeaderIndex_(headers,USER_HEADER_ALIASES.Status), r=findHeaderIndex_(headers,['RevokedAt']);
  if(e<0||s<0)return;
  const target=normalizeLoginText_(empId), nowIso=new Date().toISOString();
  let changed = false;
  const cacheKeysToRemove = [];
  for(let i=data.length-1; i>=1; i--) {
    if(normalizeLoginText_(data[i][e])===target && normalizeStatus_(data[i][s])==='Active') {
      data[i][s] = 'Revoked';
      if(r>=0) data[i][r] = nowIso;
      changed = true;
      if(idCol>=0 && data[i][idCol]) {
        const sid = String(data[i][idCol]).trim();
        cacheKeysToRemove.push('JSV_SES_' + sid);
        try { PropertiesService.getScriptProperties().deleteProperty('JSV_SES_' + sid); } catch (err) {}
      }
    }
  }
  if (changed) {
    sheet.getRange(2, 1, data.length - 1, headers.length).setValues(data.slice(1));
    invalidateImsReqSheetCache_('Sessions');
    if (cacheKeysToRemove.length > 0) {
      try { CacheService.getScriptCache().removeAll(cacheKeysToRemove); } catch (err) {}
    }
  }
}

function logAudit_(empId,action,details) { appendSheetData_('AuditLogs',{LogId:generateId_('LOG'),Timestamp:new Date(),EmpId:empId||'SYSTEM',Action:action,Details:typeof details==='string'?details:JSON.stringify(details)}); }

function checkIdempotency_(requestId,action) {
  if(!requestId) return null;
  try {
    const hit = CacheService.getScriptCache().get('JSV_IDEM_' + action + '_' + requestId);
    if (hit) return { Action: action, Details: requestId, cachedResult: hit };
  } catch (e) {}
  return null;
}
function markIdempotency_(requestId,action,userId,resultObj) {
  if(!requestId) return;
  try {
    const val = resultObj ? JSON.stringify(resultObj) : '1';
    CacheService.getScriptCache().put('JSV_IDEM_' + action + '_' + requestId, val, 21600);
  } catch (e) {}
}

function computeIncomingDueStatus_(expectedDateVal, baseStatus) {
  const st = String(baseStatus || 'Planned').trim();
  if (st === 'Completed' || st === 'Cancelled') return st;
  if (!expectedDateVal) return 'Upcoming';
  const todayStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
  let expStr = String(expectedDateVal).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(expStr)) {
    expStr = expStr.substring(0, 10);
  } else {
    const d = new Date(expectedDateVal);
    if (!isNaN(d.getTime())) expStr = Utilities.formatDate(d, 'Asia/Bangkok', 'yyyy-MM-dd');
  }
  if (expStr < todayStr) return 'Overdue';
  if (expStr === todayStr) return 'DueToday';
  return 'Upcoming';
}

function logIncomingAudit_(incomingId, itemId, action, fieldName, oldVal, newVal, reason, userEmpId) {
  appendSheetData_('IncomingAuditLogs', {
    LogId: generateId_('ILOG'),
    IncomingId: incomingId || '',
    IncomingItemId: itemId || '',
    Action: action || '',
    FieldName: fieldName || '',
    OldValue: oldVal === undefined || oldVal === null ? '' : String(oldVal),
    NewValue: newVal === undefined || newVal === null ? '' : String(newVal),
    Reason: reason || '',
    User: userEmpId || 'SYSTEM',
    Timestamp: new Date()
  });
}

function isPurchaseRequisitionHeader_(header) {
  const h = header || {};
  return String(h.BaseStatus || '').indexOf('PR_') === 0 ||
    String(h.PONo || '').indexOf('PR-') === 0 ||
    String(h.IncomingId || '').indexOf('PR-') === 0;
}

function normalizePRStatusBackend_(statusVal) {
  const s = String(statusVal || '').trim().toUpperCase();
  if (s === 'PR_APPROVED' || s === 'APPROVED') return 'PR_APPROVED';
  if (s === 'PR_REJECTED' || s === 'REJECTED' || s === 'CANCELLED') return 'PR_REJECTED';
  return 'PR_PENDING';
}

// =========================================================================
// HIGH-PERFORMANCE LIGHTWEIGHT DASHBOARD BOOTSTRAP (1-REQUEST STARTUP)
// =========================================================================
function computePendingBadges_(ctx, preloaded) {
  const pre = preloaded || {};
  const role = String((ctx && ctx.user && ctx.user.Role) || '');
  const empId = String((ctx && ctx.user && ctx.user.EmpId) || '');
  const canVal = hasPermission_(ctx.user, 'VALUATION_VIEW');
  const canApprovePR = hasPermission_(ctx.user, 'PR_APPROVE');
  const canApproveCounts = hasPermission_(ctx.user, 'STOCK_COUNT_APPROVE');
  const canIssue = hasPermission_(ctx.user, 'STOCK_ISSUE');
  const canIncoming = hasPermission_(ctx.user, 'INCOMING_VIEW');
  const canProdReceipt = ['Admin', 'Manager', 'Warehouse'].indexOf(role) >= 0;

  const rawHeaders = pre.rawHeaders || getSheetData_('IncomingHeaders');
  const rawItems = pre.rawItems || getSheetData_('IncomingItems');
  const counts = pre.counts || getSheetData_('StockCounts');

  const pendingPRCount = rawHeaders.filter(h =>
    isPurchaseRequisitionHeader_(h) &&
    normalizePRStatusBackend_(h.BaseStatus) === 'PR_PENDING' &&
    (canApprovePR || String(h.CreatedBy || '') === empId)
  ).length;

  let pendingIncomingCount = 0;
  let dueOrOverdueIncomingCount = 0;
  if (canIncoming) {
    const planHeaders = rawHeaders.filter(h => !isPurchaseRequisitionHeader_(h));
    const planHeaderMap = {};
    planHeaders.forEach(h => {
      planHeaderMap[String(h.IncomingId)] = h;
      const st = String(h.BaseStatus || '');
      if (st === 'Confirmed' || st === 'Partial' || st === 'Rescheduled' || st === 'Receiving') {
        pendingIncomingCount++;
      }
    });
    rawItems.forEach(it => {
      const h = planHeaderMap[String(it.IncomingId)];
      if (!h) return;
      if (Number(it.RemainingQty || 0) > 0 && String(it.BaseStatus) !== 'Cancelled' && String(h.BaseStatus) !== 'Cancelled') {
        const due = computeIncomingDueStatus_(it.ExpectedDate || h.ExpectedDate, it.BaseStatus);
        if (due === 'Overdue' || due === 'DueToday') dueOrOverdueIncomingCount++;
      }
    });
  }

  const pendingCountCount = canApproveCounts
    ? counts.filter(c => String(c.Status) === 'Pending').length
    : 0;

  const pendingReconCount = canVal
    ? reconciliationReadRecords_('RECON_BATCH:').filter(b => b && b.status === 'Pending Approval').length
    : 0;

  let pendingProdTransferCount = 0;
  if (canProdReceipt) {
    const fgQueue = getSheetData_('ProductionFGQueue');
    pendingProdTransferCount = fgQueue.filter(t =>
      ['Pending Receipt', 'Partially Received', 'Held for Discrepancy'].indexOf(String(t.Status || '')) >= 0
    ).length;
  }

  let pendingWh02ResinCount = 0;
  let pendingSoPackagingCount = 0;
  if (canIssue) {
    const resinReqs = getSheetData_('WH02IssueRequests');
    pendingWh02ResinCount = resinReqs.filter(r => ['PENDING_APPROVAL', 'PENDING'].indexOf(String(r.Status || '').toUpperCase()) >= 0).length;

    const pkgQueue = getSheetData_('SOPackagingQueue');
    pendingSoPackagingCount = pkgQueue.filter(q => ['PENDING', 'PENDING_ISSUE', 'NEW'].indexOf(String(q.Status || '').toUpperCase()) >= 0).length;
  }

  return {
    pendingPRCount: pendingPRCount,
    pendingCountCount: pendingCountCount,
    pendingIncomingCount: pendingIncomingCount,
    dueOrOverdueIncomingCount: dueOrOverdueIncomingCount,
    pendingReconCount: pendingReconCount,
    pendingProdTransferCount: pendingProdTransferCount,
    pendingWh02ResinCount: pendingWh02ResinCount,
    pendingSoPackagingCount: pendingSoPackagingCount
  };
}

function getSidebarBadgeCounts_(payload, ctx) {
  const t0 = Date.now();
  const ver = getDashboardCacheVersion_();
  const cacheKey = 'JSV_BADGE_V' + ver + '_' + String(ctx.user.Role || '') + '_' + String(ctx.user.EmpId || '');
  try {
    const cached = CacheService.getScriptCache().get(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached);
      parsed.cacheHit = true;
      parsed.elapsedMs = Date.now() - t0;
      return okResponse_('โหลดตัวเลขคิวงานสำเร็จ (Cache)', parsed);
    }
  } catch (e) {}

  const badges = computePendingBadges_(ctx);
  badges.cacheHit = false;
  badges.elapsedMs = Date.now() - t0;
  try {
    CacheService.getScriptCache().put(cacheKey, JSON.stringify(badges), 45);
  } catch (e) {}
  return okResponse_('โหลดตัวเลขคิวงานสำเร็จ', badges);
}

function getDashboardBootstrap_(payload, ctx) {
  const t0 = Date.now();
  const deadStockDays = Number(payload && payload.deadStockDays !== undefined ? payload.deadStockDays : 30);
  const purchasingDays = Number(payload && payload.purchasingDays !== undefined ? payload.purchasingDays : 30);
  const canVal = hasPermission_(ctx.user, 'VALUATION_VIEW');

  const dashVer = getDashboardCacheVersion_();
  const dashCacheKey = 'JSV_DASH_V' + dashVer + '_' + String(ctx.user.Role || '') + '_' + String(ctx.user.EmpId || '') + '_' + deadStockDays + '_' + purchasingDays;
  if (!(payload && payload.forceRefresh === true)) {
    const cachedDash = getChunkedScriptCache_(dashCacheKey);
    if (cachedDash) {
      if (cachedDash.perfMetrics) {
        cachedDash.perfMetrics.cacheHit = true;
        cachedDash.perfMetrics.elapsedMs = Date.now() - t0;
      }
      return okResponse_('โหลดข้อมูลหน้าแรกสำเร็จ (Cache)', cachedDash);
    }
  }

  const warehouses = getCachedWarehouses_();
  const allProducts = getCachedProductCatalog_();
  const categoriesSet = {};
  const prodMap = {};
  let activeSkuCount = 0;

  allProducts.forEach(p => {
    const pid = String(p.ProductId || '').trim();
    if (!pid) return;
    prodMap[pid] = p;
    if (p.Category) categoriesSet[String(p.Category).trim()] = true;
    if (String(p.Status || 'Active') === 'Active') activeSkuCount++;
  });

  // 1. Aggregate StockBalances in RAM (O(N) single pass)
  const rawBalances = getSheetData_('StockBalances');
  const stockByProduct = {};
  rawBalances.forEach(b => {
    const pid = String(b.ProductId || '').trim();
    if (!prodMap[pid]) return;
    stockByProduct[pid] = (stockByProduct[pid] || 0) + Number(b.Qty || 0);
  });

  let totalUnits = 0;
  let totalStockValue = 0;
  let lowStockCount = 0;

  allProducts.forEach(p => {
    if (String(p.Status || 'Active') !== 'Active') return;
    const pid = String(p.ProductId || '').trim();
    const qty = stockByProduct[pid] || 0;
    const cost = Number(p.UnitCost || 0);
    const minStock = Number(p.MinStock || 0);
    totalUnits += qty;
    if (qty > 0 && canVal) totalStockValue += (qty * cost);
    if (qty < minStock) lowStockCount++;
  });

  // 2. Scan Transactions once for Dead Stock (real movement history only — no fabricated dates) + latest 15 recent transactions
  const allTxs = getSheetData_('Transactions');
  const dsAnalysis = computeDeadStockAnalysis_(allProducts, rawBalances, allTxs, warehouses, canVal);
  const dsTierForDash = (deadStockDays === 15) ? dsAnalysis.summary.d15
    : (deadStockDays === 60) ? dsAnalysis.summary.d60
    : (deadStockDays === 90) ? dsAnalysis.summary.d90
    : (deadStockDays === 30) ? dsAnalysis.summary.d30
    : null;
  let deadStockCount = 0;
  let deadStockValue = 0;
  if (dsTierForDash) {
    deadStockCount = dsTierForDash.skuCount;
    deadStockValue = dsTierForDash.totalValue;
  } else {
    dsAnalysis.items.forEach(item => {
      if (item.HasMovementHistory && item.DaysInactive >= deadStockDays) {
        deadStockCount++;
        if (canVal) deadStockValue += Number(item.StuckValue || 0);
      }
    });
  }

  const recentTx = allTxs.slice(-15).reverse().map(t => {
    const p = prodMap[String(t.ProductId || '').trim()] || {};
    return Object.assign({}, t, {
      SKU: p.SKU || t.ProductId,
      ProductName: p.Name || '',
      UnitCost: canVal ? Number(p.UnitCost || 0) : 0
    });
  });

  // 3. KPI 1 & KPI 2 + Pending Counts
  const counts = getSheetData_('StockCounts');
  const approvedCounts = counts.filter(c => String(c.Status) === 'Approved');
  const correctCounts = approvedCounts.filter(c => Number(c.Diff) === 0);
  const kpi1 = approvedCounts.length > 0 ? ((correctCounts.length / approvedCounts.length) * 100).toFixed(2) : null;

  const canApproveCounts = hasPermission_(ctx.user, 'STOCK_COUNT_APPROVE');
  const pendingCounts = (canApproveCounts ? counts.filter(c => String(c.Status) === 'Pending') : []).map(c => {
    const p = prodMap[String(c.ProductId || '').trim()] || {};
    return Object.assign({}, c, {
      SKU: p.SKU || c.ProductId,
      ProductName: p.Name || '',
      UnitCost: canVal ? Number(p.UnitCost || 0) : 0
    });
  });

  const checks = getSheetData_('IssueChecks');
  const kpi2Total = checks.length;
  const kpi2Correct = checks.filter(c => String(c.IsCorrect) === 'Yes').length;
  const kpi2 = kpi2Total > 0 ? ((kpi2Correct / kpi2Total) * 100).toFixed(2) : null;

  // 4. Pending Tasks Summary (all 7 Sidebar badges in 1 single pass)
  const rawHeaders = getSheetData_('IncomingHeaders');
  const rawItems = getSheetData_('IncomingItems');
  const pendingBadges = computePendingBadges_(ctx, { rawHeaders: rawHeaders, rawItems: rawItems, counts: counts });

  // 5. Notifications (latest 50) & Latest Verified Backup Status
  const notifications = getRecentSheetData_('Notifications', 50);
  let latestVerifiedBackup = null;
  if (hasPermission_(ctx.user, 'USER_MANAGE')) {
    const bkps = getRecentSheetData_('Backups', 20).reverse();
    latestVerifiedBackup = bkps.find(b => String(b.Status) === 'VERIFIED_OK' || String(b.Status) === 'Success') || null;
  }

  const dashPayload = {
    warehouses: warehouses,
    categories: Object.keys(categoriesSet).sort(),
    suppliers: getSheetData_('Suppliers'),
    users: hasPermission_(ctx.user, 'USER_MANAGE') ? getCanonicalUsersList_() : [],
    notifications: notifications,
    latestVerifiedBackup: latestVerifiedBackup,
    dashSummary: {
      totalSKU: activeSkuCount,
      totalUnits: totalUnits,
      totalStockValue: totalStockValue,
      lowStockCount: lowStockCount,
      deadStockCount: deadStockCount,
      deadStockValue: deadStockValue,
      deadStockSummary: dsAnalysis.summary,
      kpi1: kpi1,
      kpi1Total: approvedCounts.length,
      kpi1Correct: correctCounts.length,
      kpi1Wrong: approvedCounts.length - correctCounts.length,
      kpi2: kpi2,
      kpi2Total: kpi2Total,
      kpi2Correct: kpi2Correct,
      kpi2Wrong: kpi2Total - kpi2Correct,
      pendingCounts: pendingCounts,
      recentTx: recentTx
    },
    purchasing: canVal ? buildPurchasingDashboard_(allProducts, rawBalances, allTxs, rawHeaders, rawItems, purchasingDays) : null,
    pendingTasks: pendingBadges,
    perfMetrics: {
      elapsedMs: Date.now() - t0,
      cacheHit: false,
      catalogCount: allProducts.length,
      balanceRowCount: rawBalances.length,
      txRowCount: allTxs.length
    }
  };
  putChunkedScriptCache_(dashCacheKey, dashPayload, 90);
  return okResponse_('โหลดข้อมูลหน้าแรกสำเร็จ', dashPayload);
}

// =========================================================================
// SERVER-SIDE SEARCH, FILTERING & PAGINATION (DEFAULT 25 ROWS/PAGE)
// =========================================================================
function searchStockBalances_(payload, ctx) {
  const t0 = Date.now();
  const query = String(payload.query || '').trim().toLowerCase();
  const targetWh = String(payload.warehouseId || '').trim();
  const lotQuery = String(payload.lotNo || '').trim().toLowerCase();
  const lowStockOnly = payload.lowStockOnly === true || String(payload.lowStockOnly) === 'true';
  const expressFilter = String(payload.expressFilter || '').trim().toUpperCase();
  const page = Math.max(1, parseInt(payload.page || 1, 10));
  const pageSize = Math.min(200, Math.max(5, parseInt(payload.pageSize || 25, 10)));
  const searchSeq = Number(payload.searchSeq || 0);
  const canVal = hasPermission_(ctx.user, 'VALUATION_VIEW');
  const force = payload && payload.force === true;
  const balCacheKey = (!query && !lotQuery)
    ? ('JSV_BAL_V2_' + getHotCacheVersion_() + '_' + (canVal ? '1' : '0') + '_' + targetWh + '_' + (lowStockOnly ? 'L' : 'A') + '_' + (expressFilter || 'ALL') + '_' + page + '_' + pageSize)
    : '';
  if (balCacheKey && !force) {
    const cachedBal = getChunkedScriptCache_(balCacheKey);
    if (cachedBal) {
      return okResponse_('ค้นหายอดคงเหลือสำเร็จ (Cache)', Object.assign({}, cachedBal, { searchSeq: searchSeq, elapsedMs: Date.now() - t0, cached: true }));
    }
  }

  const warehouses = getCachedWarehouses_();
  const allProducts = getCachedProductCatalog_();
  const rawBalances = getSheetData_('StockBalances');

  const prodMap = {};
  allProducts.forEach(p => {
    if (String(p.Status || 'Active') === 'Active') {
      prodMap[String(p.ProductId || '').trim()] = p;
    }
  });

  // Aggregate balances in memory
  const whProductPresence = {};
  const qtyByProd = {};
  const lotsByProd = {};

  rawBalances.forEach(b => {
    const pid = String(b.ProductId || '').trim();
    if (!prodMap[pid]) return;
    if (targetWh && !sameWarehouseId_(b.WarehouseId, targetWh, warehouses)) return;

    const lotStr = String(b.LotNo || '').trim();
    if (lotQuery && lotStr.toLowerCase().indexOf(lotQuery) < 0) return;

    whProductPresence[pid] = true;
    const q = Number(b.Qty || 0);
    qtyByProd[pid] = (qtyByProd[pid] || 0) + q;

    if (lotStr || b.ItemCode || b.CustomerName || b.SONumber || b.JobNo) {
      if (!lotsByProd[pid]) lotsByProd[pid] = [];
      const reservedQty = Number(b.ReservedQty || 0);
      lotsByProd[pid].push({
        balanceId: String(b.BalanceId || ''),
        lotNo: lotStr,
        qty: q,
        reservedQty: reservedQty,
        availableQty: Math.max(0, q - reservedQty),
        stockStatus: String(b.StockStatus || 'AVAILABLE'),
        warehouseId: String(b.WarehouseId || ''),
        itemCode: String(b.ItemCode || ''),
        specName: String(b.SpecName || ''),
        specDetail: String(b.SpecDetail || ''),
        fgType: String(b.FgType || ''),
        customerId: String(b.CustomerId || ''),
        customerName: String(b.CustomerName || ''),
        allocationType: String(b.AllocationType || ''),
        allocatedCustomerId: String(b.AllocatedCustomerId || ''),
        allocatedCustomerName: String(b.AllocatedCustomerName || ''),
        allocatedSO: String(b.AllocatedSO || ''),
        soNumber: String(b.SONumber || ''),
        jobNo: String(b.JobNo || ''),
        transferNo: String(b.TransferNo || ''),
        weightKg: b.WeightKg !== '' && b.WeightKg !== undefined ? Number(b.WeightKg) : '',
        specPackSize: b.SpecPackSize !== '' && b.SpecPackSize !== undefined ? b.SpecPackSize : '',
        linkStatus: String(b.LinkStatus || '')
      });
    }
  });

  // Build Express stock lookup by normalized SKU (from ExpressStockSnapshots)
  const expQtyBySkuAll = {};
  const expQtyBySkuWh = {};
  try {
    const snaps = getSheetData_('ExpressStockSnapshots') || [];
    snaps.forEach(s => {
      const k = normalizeExpressSku_(s.ExpressSKU || '').toUpperCase();
      if (!k) return;
      const eq = Number(s.ExpressQty || 0);
      expQtyBySkuAll[k] = (expQtyBySkuAll[k] || 0) + eq;
      if (targetWh && sameWarehouseId_(s.WarehouseCode || '', targetWh, warehouses)) {
        expQtyBySkuWh[k] = (expQtyBySkuWh[k] || 0) + eq;
      }
    });
  } catch (_eSnapBal) {}

  const matched = [];
  let sumTotalQty = 0;
  let sumTotalVal = 0;
  let expMatchedCount = 0;
  let expMinorCount = 0;
  let expCriticalCount = 0;

  allProducts.forEach(p => {
    if (String(p.Status || 'Active') !== 'Active') return;
    const pid = String(p.ProductId || '').trim();
    if ((targetWh || lotQuery) && !whProductPresence[pid]) return;

    if (query) {
      const matchSku = String(p.SKU || '').toLowerCase().indexOf(query) >= 0;
      const matchName = String(p.Name || '').toLowerCase().indexOf(query) >= 0;
      const matchBarcode = String(p.Barcode || '').toLowerCase().indexOf(query) >= 0;
      const matchCat = String(p.Category || '').toLowerCase().indexOf(query) >= 0;
      const matchLotOrFg = (lotsByProd[pid] || []).some(l =>
        l.lotNo.toLowerCase().indexOf(query) >= 0 ||
        l.itemCode.toLowerCase().indexOf(query) >= 0 ||
        l.specName.toLowerCase().indexOf(query) >= 0 ||
        l.customerName.toLowerCase().indexOf(query) >= 0 ||
        l.customerId.toLowerCase().indexOf(query) >= 0 ||
        l.allocatedCustomerName.toLowerCase().indexOf(query) >= 0 ||
        l.soNumber.toLowerCase().indexOf(query) >= 0 ||
        l.jobNo.toLowerCase().indexOf(query) >= 0 ||
        l.transferNo.toLowerCase().indexOf(query) >= 0
      );
      if (!matchSku && !matchName && !matchBarcode && !matchCat && !matchLotOrFg) return;
    }

    const qty = qtyByProd[pid] || 0;
    const minStock = Number(p.MinStock || 0);
    if (lowStockOnly && qty >= minStock) return;

    const skuNorm = normalizeExpressSku_(p.SKU || '').toUpperCase();
    let expressQty = null;
    if (targetWh && expQtyBySkuWh[skuNorm] !== undefined) expressQty = Number(expQtyBySkuWh[skuNorm].toFixed(2));
    else if (expQtyBySkuAll[skuNorm] !== undefined) expressQty = Number(expQtyBySkuAll[skuNorm].toFixed(2));
    const expressDiff = expressQty !== null ? Number((qty - expressQty).toFixed(2)) : null;
    let expressStatus = 'NO_EXPRESS';
    if (expressQty !== null) {
      if (Math.abs(expressDiff) < 0.005) {
        expressStatus = 'MATCH';
        expMatchedCount++;
      } else if ((qty === 0 && expressQty > 0) || (qty > 0 && expressQty === 0) || qty < 0 || Math.abs(expressDiff) >= Math.max(50, expressQty * 0.25)) {
        expressStatus = 'CRITICAL';
        expCriticalCount++;
      } else {
        expressStatus = 'MINOR';
        expMinorCount++;
      }
    }

    if (expressFilter === 'MATCH' && expressStatus !== 'MATCH') return;
    if (expressFilter === 'MISMATCH' && expressStatus !== 'CRITICAL' && expressStatus !== 'MINOR') return;
    if (expressFilter === 'CRITICAL' && expressStatus !== 'CRITICAL') return;

    const unitCost = canVal ? Number(p.UnitCost || 0) : 0;
    const totalVal = canVal && qty > 0 ? (qty * unitCost) : 0;
    sumTotalQty += qty;
    sumTotalVal += totalVal;

    matched.push({
      ProductId: pid,
      WarehouseId: targetWh || 'ALL',
      SKU: String(p.SKU || ''),
      Barcode: String(p.Barcode || ''),
      Name: String(p.Name || ''),
      Category: String(p.Category || 'ทั่วไป'),
      Unit: String(p.Unit || 'ชิ้น'),
      PackSize: String(p.PackSize || '1'),
      MinStock: minStock,
      UnitCost: unitCost,
      TotalValue: totalVal,
      RequireLot: String(p.RequireLot || 'No'),
      Qty: qty,
      ExpressQty: expressQty,
      ExpressDiff: expressDiff,
      ExpressStatus: expressStatus,
      lotDetails: lotsByProd[pid] || []
    });
  });

  const totalCount = matched.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pageItems = matched.slice(startIdx, startIdx + pageSize);

  const balResp = {
    items: pageItems,
    totalCount: totalCount,
    page: safePage,
    pageSize: pageSize,
    totalPages: totalPages,
    summary: {
      skuCount: totalCount,
      totalQty: sumTotalQty,
      totalVal: canVal ? sumTotalVal : 0,
      expressMatched: expMatchedCount,
      expressMinor: expMinorCount,
      expressCritical: expCriticalCount,
      expressMismatch: expMinorCount + expCriticalCount
    },
    searchSeq: searchSeq,
    elapsedMs: Date.now() - t0
  };
  if (balCacheKey) putChunkedScriptCache_(balCacheKey, balResp, 60);
  return okResponse_('ค้นหายอดคงเหลือสำเร็จ', balResp);
}

function exportStockBalancesFull_(payload, ctx) {
  const query = String(payload.query || '').trim().toLowerCase();
  const targetWh = String(payload.warehouseId || '').trim();
  const lotQuery = String(payload.lotNo || '').trim().toLowerCase();
  const lowStockOnly = payload.lowStockOnly === true || String(payload.lowStockOnly) === 'true';
  const canVal = hasPermission_(ctx.user, 'VALUATION_VIEW');

  const warehouses = getCachedWarehouses_();
  const allProducts = getCachedProductCatalog_();
  const rawBalances = getSheetData_('StockBalances');

  const prodMap = {};
  allProducts.forEach(p => { if (String(p.Status || 'Active') === 'Active') prodMap[String(p.ProductId || '').trim()] = p; });

  const whProductPresence = {};
  const qtyByProd = {};
  const lotsByProd = {};

  rawBalances.forEach(b => {
    const pid = String(b.ProductId || '').trim();
    if (!prodMap[pid]) return;
    if (targetWh && !sameWarehouseId_(b.WarehouseId, targetWh, warehouses)) return;
    const lotStr = String(b.LotNo || '').trim();
    if (lotQuery && lotStr.toLowerCase().indexOf(lotQuery) < 0) return;
    whProductPresence[pid] = true;
    const q = Number(b.Qty || 0);
    qtyByProd[pid] = (qtyByProd[pid] || 0) + q;
    if (lotStr) {
      if (!lotsByProd[pid]) lotsByProd[pid] = [];
      lotsByProd[pid].push({ lotNo: lotStr, qty: q, stockStatus: String(b.StockStatus || 'AVAILABLE') });
    }
  });

  const items = [];
  allProducts.forEach(p => {
    if (String(p.Status || 'Active') !== 'Active') return;
    const pid = String(p.ProductId || '').trim();
    if ((targetWh || lotQuery) && !whProductPresence[pid]) return;
    if (query) {
      const matchSku = String(p.SKU || '').toLowerCase().indexOf(query) >= 0;
      const matchName = String(p.Name || '').toLowerCase().indexOf(query) >= 0;
      const matchBarcode = String(p.Barcode || '').toLowerCase().indexOf(query) >= 0;
      const matchCat = String(p.Category || '').toLowerCase().indexOf(query) >= 0;
      const matchLot = (lotsByProd[pid] || []).some(l => l.lotNo.toLowerCase().indexOf(query) >= 0);
      if (!matchSku && !matchName && !matchBarcode && !matchCat && !matchLot) return;
    }
    const qty = qtyByProd[pid] || 0;
    const minStock = Number(p.MinStock || 0);
    if (lowStockOnly && qty >= minStock) return;
    const unitCost = canVal ? Number(p.UnitCost || 0) : 0;
    items.push({
      ProductId: pid,
      WarehouseId: targetWh || 'ALL',
      SKU: String(p.SKU || ''),
      Name: String(p.Name || ''),
      Category: String(p.Category || 'ทั่วไป'),
      Unit: String(p.Unit || 'ชิ้น'),
      PackSize: String(p.PackSize || '1'),
      MinStock: minStock,
      UnitCost: unitCost,
      TotalValue: canVal && qty > 0 ? (qty * unitCost) : 0,
      Qty: qty,
      lotDetails: lotsByProd[pid] || []
    });
  });

  return okResponse_('ดึงข้อมูลรายงานยอดคงเหลือครบถ้วนสำเร็จ', {
    items: items,
    summary: res.data.summary
  });
}

function getCachedStockQtyByProduct_() {
  const ver = getHotCacheVersion_();
  const key = 'JSV_QTY_BY_PROD_' + ver;
  try {
    const hit = CacheService.getScriptCache().get(key);
    if (hit) return JSON.parse(hit);
  } catch (e) {}
  // Read ONLY ProductId and Qty columns from StockBalances when possible
  const rawBalances = getSheetData_('StockBalances');
  const qtyByProd = {};
  for (let i = 0; i < rawBalances.length; i++) {
    const b = rawBalances[i];
    const pid = String(b.ProductId || '').trim();
    if (!pid) continue;
    qtyByProd[pid] = (qtyByProd[pid] || 0) + Number(b.Qty || 0);
  }
  try {
    const raw = JSON.stringify(qtyByProd);
    if (raw.length <= 90000) CacheService.getScriptCache().put(key, raw, 90);
  } catch (e) {}
  return qtyByProd;
}

function searchProducts_(payload, ctx) {
  const t0 = Date.now();
  const query = String(payload.query || '').trim().toLowerCase();
  const category = String(payload.category || '').trim();
  const status = String(payload.status || '').trim();
  const page = Math.max(1, parseInt(payload.page || 1, 10));
  const pageSize = Math.min(200, Math.max(5, parseInt(payload.pageSize || 25, 10)));
  const searchSeq = Number(payload.searchSeq || 0);
  const canVal = hasPermission_(ctx.user, 'VALUATION_VIEW');

  const allProducts = getCachedProductCatalog_();
  const qtyByProd = getCachedStockQtyByProduct_();

  const numericQuery = /^\d+$/.test(query) ? query.replace(/^0+/, '') || '0' : '';
  const scoreProduct = p => {
    if (!query) return 4;
    const sku = String(p.SKU || '').toLowerCase();
    const barcode = String(p.Barcode || '').toLowerCase();
    const name = String(p.Name || '').toLowerCase();
    if (sku === query || barcode === query) return 0;
    const suffix = sku.split('-').pop();
    if (numericQuery && /^\d+$/.test(suffix) && (suffix.replace(/^0+/, '') || '0') === numericQuery) return 1;
    if (sku.startsWith(query) || (barcode && barcode.startsWith(query))) return 2;
    if (sku.includes(query) || name.includes(query) || (barcode && barcode.includes(query))) return 3;
    return 99;
  };

  const filtered = allProducts.filter(p => {
    if (category && String(p.Category || '') !== category) return false;
    if (status && String(p.Status || 'Active') !== status) return false;
    return scoreProduct(p) < 99;
  });
  if (query) {
    filtered.sort((a, b) => scoreProduct(a) - scoreProduct(b) || String(a.SKU || '').localeCompare(String(b.SKU || '')));
  }

  const totalCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;

  const pageItems = filtered.slice(startIdx, startIdx + pageSize).map(p => {
    const pid = String(p.ProductId || '').trim();
    return Object.assign({}, p, {
      UnitCost: canVal ? Number(p.UnitCost || 0) : 0,
      TotalQty: qtyByProd[pid] || 0
    });
  });

  return okResponse_('ค้นหารายการสินค้าสำเร็จ', {
    items: pageItems,
    totalCount: totalCount,
    page: safePage,
    pageSize: pageSize,
    totalPages: totalPages,
    searchSeq: searchSeq,
    elapsedMs: Date.now() - t0
  });
}

function searchProductQuick_(payload, ctx) {
  const query = String(payload.query || '').trim().toLowerCase();
  const warehouseId = String(payload.warehouseId || '').trim();
  const limit = Math.min(100, Math.max(5, parseInt(payload.limit || 30, 10)));
  const canVal = hasPermission_(ctx.user, 'VALUATION_VIEW');

  const ver = getHotCacheVersion_();
  const qCacheKey = 'JSV_QS_' + ver + '_' + (canVal ? '1' : '0') + '_' + limit + '_' + warehouseId.slice(0, 12) + '_' + query.slice(0, 40);
  try {
    const cached = CacheService.getScriptCache().get(qCacheKey);
    if (cached) {
      return okResponse_('ค้นหาสินค้าสำเร็จ', { items: JSON.parse(cached), cached: true });
    }
  } catch (e) {}

  const warehouses = getCachedWarehouses_();
  const allProducts = getCachedProductCatalog_().filter(p => String(p.Status || 'Active') === 'Active');
  const rawBalances = getSheetData_('StockBalances');

  const numericQuery = /^\d+$/.test(query) ? query.replace(/^0+/, '') || '0' : '';
  const score = p => {
    const sku = String(p.SKU || '').toLowerCase();
    const barcode = String(p.Barcode || '').toLowerCase();
    const name = String(p.Name || '').toLowerCase();
    if (!query) return 4;
    if (sku === query || barcode === query) return 0;
    const suffix = sku.split('-').pop();
    if (numericQuery && /^\d+$/.test(suffix) && (suffix.replace(/^0+/, '') || '0') === numericQuery) return 1;
    if (sku.startsWith(query) || (barcode && barcode.startsWith(query))) return 2;
    if (sku.includes(query) || name.includes(query) || (barcode && barcode.includes(query))) return 3;
    return 99;
  };
  const chosen = allProducts.map(p => ({ product: p, rank: score(p) }))
    .filter(x => x.rank < 99)
    .sort((a,b) => a.rank - b.rank || String(a.product.SKU).localeCompare(String(b.product.SKU)))
    .slice(0, limit).map(x => x.product);
  const chosenIds = {};
  chosen.forEach(p => { chosenIds[String(p.ProductId).trim()] = true; });

  const whStockMap = {};
  const totalStockMap = {};
  const lotMap = {};

  rawBalances.forEach(b => {
    const pid = String(b.ProductId || '').trim();
    if (!chosenIds[pid]) return;
    const q = Number(b.Qty || 0);
    const reserved = Number(b.ReservedQty || 0);
    const st = String(b.StockStatus || 'AVAILABLE').trim().toUpperCase();
    const issuable = ['HOLD', 'QUARANTINE', 'REJECTED'].indexOf(st) < 0;
    const avail = issuable ? Math.max(0, q - reserved) : 0;
    totalStockMap[pid] = (totalStockMap[pid] || 0) + avail;
    if (!warehouseId || sameWarehouseId_(b.WarehouseId, warehouseId, warehouses)) {
      whStockMap[pid] = (whStockMap[pid] || 0) + avail;
      const lotStr = String(b.LotNo || '').trim();
      if (lotStr && (q > 0 || avail > 0)) {
        if (!lotMap[pid]) lotMap[pid] = [];
        lotMap[pid].push({
          lotNo: lotStr,
          qty: avail,
          rawQty: q,
          reservedQty: reserved,
          availableQty: avail,
          stockStatus: st,
          issuable: issuable
        });
      }
    }
  });

  const items = chosen.map(p => {
    const pid = String(p.ProductId).trim();
    return {
      ProductId: pid,
      SKU: p.SKU,
      Barcode: p.Barcode || '',
      Name: p.Name,
      Category: p.Category || 'ทั่วไป',
      Unit: p.Unit || 'ชิ้น',
      PackSize: p.PackSize || '1',
      MinStock: Number(p.MinStock || 0),
      UnitCost: canVal ? Number(p.UnitCost || 0) : 0,
      RequireLot: String(p.RequireLot || 'No'),
      warehouseId: warehouseId,
      lotsComplete: !!warehouseId,
      warehouseQty: warehouseId ? (whStockMap[pid] || 0) : (totalStockMap[pid] || 0),
      totalQty: totalStockMap[pid] || 0,
      lots: lotMap[pid] || []
    };
  });

  try {
    const raw = JSON.stringify(items);
    if (raw.length < 40000) CacheService.getScriptCache().put(qCacheKey, raw, 45);
  } catch (e) {}
  return okResponse_('ค้นหาสินค้าสำเร็จ', { items: items });
}

/**
 * Targeted key-based stock balance lookup for (WarehouseId, ProductId, LotNo).
 * Uses versioned CacheService per (ver, wh, productId) (auto-invalidated on every stock mutation)
 * and on cold miss reads ONLY the ProductId column + matched rows of StockBalances instead of a full sheet scan.
 */
function getStockSnapshotForWhProducts_(warehouseId, productIds, forceRefresh) {
  const wh = String(warehouseId || '').trim();
  const uniquePids = [];
  const pidSet = {};
  (productIds || []).forEach(p => {
    const s = String(p || '').trim();
    if (s && !pidSet[s]) {
      pidSet[s] = true;
      uniquePids.push(s);
    }
  });
  const result = {};
  if (!wh || !uniquePids.length) return result;

  const ver = getHotCacheVersion_();
  const cache = CacheService.getScriptCache();
  const keyFor = (pid) => 'JSV_WPB_' + ver + '_' + wh.slice(0, 16) + '_' + pid.slice(0, 32);
  const missingPids = [];

  if (!forceRefresh) {
    try {
      uniquePids.forEach(pid => {
        const raw = cache.get(keyFor(pid));
        if (raw) {
          try { result[pid] = JSON.parse(raw); } catch (e) { missingPids.push(pid); }
        } else {
          missingPids.push(pid);
        }
      });
    } catch (e) {
      uniquePids.forEach(pid => missingPids.push(pid));
    }
  } else {
    uniquePids.forEach(pid => missingPids.push(pid));
  }

  if (!missingPids.length) return result;

  const warehouses = getCachedWarehouses_();
  const missingSet = {};
  missingPids.forEach(pid => {
    missingSet[pid] = true;
    result[pid] = { warehouseId: wh, productId: pid, warehouseQty: 0, noLotAvailableQty: 0, lots: [], lotsByKey: {} };
  });

  const sh = getActiveSs_().getSheetByName('StockBalances');
  if (sh && sh.getLastRow() >= 2 && sh.getLastColumn() >= 1) {
    const lastRow = sh.getLastRow();
    const lastCol = sh.getLastColumn();
    const headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h || '').trim());
    const idxWh = headers.indexOf('WarehouseId');
    const idxProd = headers.indexOf('ProductId');
    const idxLot = headers.indexOf('LotNo');
    const idxQty = headers.indexOf('Qty');
    const idxRes = headers.indexOf('ReservedQty');
    const idxStatus = headers.indexOf('StockStatus');

    if (idxProd >= 0 && idxWh >= 0 && idxQty >= 0) {
      // Read ONLY the 1-column ProductId index first (2,000 cells vs 52,000 cells!)
      const prodColVals = sh.getRange(2, idxProd + 1, lastRow - 1, 1).getValues();
      const matchedRowNums = [];
      for (let r = 0; r < prodColVals.length; r++) {
        const pid = String(prodColVals[r][0] || '').trim();
        if (pid && missingSet[pid]) matchedRowNums.push(r + 2);
      }

      // Coalesce contiguous row numbers into minimal getRange() reads
      const ranges = [];
      for (let i = 0; i < matchedRowNums.length; i++) {
        const rn = matchedRowNums[i];
        if (!ranges.length || rn > ranges[ranges.length - 1].end + 1) {
          ranges.push({ start: rn, end: rn });
        } else {
          ranges[ranges.length - 1].end = rn;
        }
      }

      ranges.forEach(rg => {
        const rows = sh.getRange(rg.start, 1, rg.end - rg.start + 1, lastCol).getValues();
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          const pid = String(row[idxProd] || '').trim();
          const rowWh = row[idxWh];
          if (!pid || !missingSet[pid] || !sameWarehouseId_(rowWh, wh, warehouses)) continue;

          const q = Number(row[idxQty] || 0);
          const reserved = idxRes >= 0 ? Number(row[idxRes] || 0) : 0;
          const st = idxStatus >= 0 ? String(row[idxStatus] || 'AVAILABLE').trim().toUpperCase() : 'AVAILABLE';
          const issuable = ['HOLD', 'QUARANTINE', 'REJECTED'].indexOf(st) < 0;
          const avail = issuable ? Math.max(0, q - reserved) : 0;
          const lotStr = idxLot >= 0 ? String(row[idxLot] || '').trim() : '';
          const lotKey = lotStr.toUpperCase();

          const snap = result[pid];
          snap.warehouseQty = Number((snap.warehouseQty + avail).toFixed(4));
          if (!lotStr) {
            snap.noLotAvailableQty = Number((snap.noLotAvailableQty + avail).toFixed(4));
          } else {
            if (!snap.lotsByKey[lotKey]) {
              snap.lotsByKey[lotKey] = {
                lotNo: lotStr,
                qty: 0,
                rawQty: 0,
                reservedQty: 0,
                availableQty: 0,
                stockStatus: st,
                issuable: issuable
              };
            }
            const entry = snap.lotsByKey[lotKey];
            entry.qty = Number((entry.qty + avail).toFixed(4));
            entry.availableQty = entry.qty;
            entry.rawQty = Number((entry.rawQty + q).toFixed(4));
            entry.reservedQty = Number((entry.reservedQty + reserved).toFixed(4));
            if (issuable) entry.issuable = true;
          }
        }
      });

      missingPids.forEach(pid => {
        const snap = result[pid];
        snap.lots = Object.keys(snap.lotsByKey)
          .map(k => snap.lotsByKey[k])
          .filter(l => l.rawQty > 0 || l.availableQty > 0)
          .sort((a, b) => String(a.lotNo).localeCompare(String(b.lotNo)));
      });
    }
  }

  try {
    missingPids.forEach(pid => {
      const compact = {
        warehouseId: wh,
        productId: pid,
        warehouseQty: result[pid].warehouseQty,
        noLotAvailableQty: result[pid].noLotAvailableQty,
        lots: result[pid].lots
      };
      const raw = JSON.stringify(compact);
      if (raw.length < 40000) cache.put(keyFor(pid), raw, 60);
    });
  } catch (e) {}

  return result;
}

function buildSourceBalanceItemResp_(snap, warehouseId, productId, lotNo) {
  const normLot = String(lotNo || '').trim();
  const lotKey = normLot.toUpperCase();
  const lots = (snap && Array.isArray(snap.lots)) ? snap.lots : [];
  const whQty = snap ? Number(snap.warehouseQty || 0) : 0;
  const noLotQty = snap ? Number(snap.noLotAvailableQty || 0) : 0;

  let availableQty = whQty;
  let lotStatus = 'AVAILABLE';
  let foundLot = null;

  if (normLot) {
    foundLot = lots.find(l => String(l.lotNo || '').trim().toUpperCase() === lotKey) || null;
    if (foundLot) {
      availableQty = Number(foundLot.availableQty !== undefined ? foundLot.availableQty : foundLot.qty || 0);
      lotStatus = String(foundLot.stockStatus || 'AVAILABLE');
    } else {
      availableQty = 0;
      lotStatus = 'NOT_FOUND';
    }
  }

  return {
    warehouseId: String(warehouseId || ''),
    productId: String(productId || ''),
    lotNo: normLot,
    availableQty: availableQty,
    warehouseQty: whQty,
    noLotAvailableQty: noLotQty,
    lotStatus: lotStatus,
    lots: lots,
    lotsComplete: true,
    confirmed: true
  };
}

function getSourceStockBalance_(payload, ctx) {
  const warehouseId = String((payload && payload.warehouseId) || '').trim();
  const productId = String((payload && payload.productId) || '').trim();
  const lotNo = String((payload && payload.lotNo) || '').trim();
  const force = !!(payload && payload.force);
  if (!warehouseId || !productId) {
    fail_('INVALID_INPUT', 'กรุณาระบุคลังต้นทางและรหัสสินค้า');
  }
  const snapMap = getStockSnapshotForWhProducts_(warehouseId, [productId], force);
  const item = buildSourceBalanceItemResp_(snapMap[productId], warehouseId, productId, lotNo);
  return okResponse_('ดึงยอดคงเหลือต้นทางสำเร็จ', item);
}

function getSourceStockBalances_(payload, ctx) {
  const warehouseId = String((payload && payload.warehouseId) || '').trim();
  const reqItems = Array.isArray(payload && payload.items) ? payload.items : [];
  const force = !!(payload && payload.force);
  if (!warehouseId) fail_('INVALID_INPUT', 'กรุณาระบุคลังต้นทาง');
  const pids = reqItems.map(it => String((it && it.productId) || '').trim()).filter(Boolean);
  const snapMap = getStockSnapshotForWhProducts_(warehouseId, pids, force);
  const items = reqItems.map(it => {
    const pid = String((it && it.productId) || '').trim();
    const lotNo = String((it && it.lotNo) || '').trim();
    return buildSourceBalanceItemResp_(snapMap[pid], warehouseId, pid, lotNo);
  });
  return okResponse_('ดึงยอดคงเหลือต้นทางแบบชุดสำเร็จ', { warehouseId: warehouseId, items: items, confirmed: true });
}

function normalizeDeadStockDateStr_(val) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'Asia/Bangkok', 'yyyy-MM-dd');
  }
  const s = String(val || '').trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function computeDeadStockAnalysis_(allProducts, rawBalances, allTxs, warehouses, canVal) {
  const whList = Array.isArray(warehouses) ? warehouses : [];
  const whById = Object.create(null);
  whList.forEach(w => {
    const wid = String(w.WarehouseId || '').trim();
    if (wid) whById[wid] = w;
  });

  // Aggregate positive stock balances per ProductId and per canonical WarehouseId
  const stockByProd = Object.create(null);
  const whQtyByProd = Object.create(null);
  (rawBalances || []).forEach(b => {
    const pid = String(b.ProductId || '').trim();
    const qty = Number(b.Qty || 0);
    if (!pid || !Number.isFinite(qty) || qty <= 0) return;
    stockByProd[pid] = (stockByProd[pid] || 0) + qty;
    const canonWh = resolveCanonicalWarehouse_(b.WarehouseId, whList);
    const wid = canonWh ? String(canonWh.WarehouseId || '').trim() : String(b.WarehouseId || '').trim();
    if (!whQtyByProd[pid]) whQtyByProd[pid] = Object.create(null);
    if (wid) whQtyByProd[pid][wid] = (whQtyByProd[pid][wid] || 0) + qty;
  });

  // Track real movement history from Transactions (NEVER fabricate dates from CreatedAt or today)
  // Primary movement: Issue (excluding ADJ-/REV-/Cancelled); Fallback real movement: Receive / Transfer (excluding ADJ-/REV-/Cancelled)
  const lastIssueByProd = Object.create(null);
  const lastRealMoveByProd = Object.create(null);
  const lastRealMoveTypeByProd = Object.create(null);
  (allTxs || []).forEach(t => {
    const pid = String(t.ProductId || '').trim();
    if (!pid) return;
    const statusLower = String(t.Status || '').trim().toLowerCase();
    if (statusLower === 'cancelled' || statusLower === 'void' || statusLower === 'voided') return;
    const docNo = String(t.DocNo || '').trim().toUpperCase();
    if (docNo.indexOf('ADJ-') === 0 || docNo.indexOf('REV-') === 0) return;
    const txType = String(t.TxType || '').trim();
    if (txType !== 'Issue' && txType !== 'Receive' && txType !== 'Transfer') return;
    const dStr = normalizeDeadStockDateStr_(t.Date || t.Timestamp);
    if (!dStr) return;

    if (txType === 'Issue') {
      if (!lastIssueByProd[pid] || dStr > lastIssueByProd[pid]) lastIssueByProd[pid] = dStr;
    }
    if (!lastRealMoveByProd[pid] || dStr > lastRealMoveByProd[pid]) {
      lastRealMoveByProd[pid] = dStr;
      lastRealMoveTypeByProd[pid] = txType;
    }
  });

  const todayStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
  const todayMs = new Date(todayStr + 'T00:00:00Z').getTime();

  const summary = {
    asOfDate: todayStr,
    isCumulative: true,
    allInStock: { skuCount: 0, totalValue: 0 },
    d15: { days: 15, skuCount: 0, totalValue: 0 },
    d30: { days: 30, skuCount: 0, totalValue: 0 },
    d60: { days: 60, skuCount: 0, totalValue: 0 },
    d90: { days: 90, skuCount: 0, totalValue: 0 },
    neverMoved: { skuCount: 0, totalValue: 0 }
  };

  const items = [];
  (allProducts || []).forEach(p => {
    if (String(p.Status || 'Active') !== 'Active') return;
    const pid = String(p.ProductId || '').trim();
    const totalQty = Number(stockByProd[pid] || 0);
    if (totalQty <= 0) return;

    const unitCost = canVal ? Number(p.UnitCost || 0) : 0;
    const stuckValue = canVal ? (totalQty * unitCost) : 0;

    // Build real warehouse breakdown for this SKU
    const whMap = whQtyByProd[pid] || {};
    const whIds = Object.keys(whMap).filter(wid => whMap[wid] > 0);
    const whBreakdown = whIds.map(wid => {
      const wObj = whById[wid] || resolveCanonicalWarehouse_(wid, whList);
      const code = wObj ? String(wObj.Code || wid) : wid;
      const name = wObj ? String(wObj.Name || wid) : wid;
      const qty = Number(whMap[wid] || 0);
      return {
        warehouseId: wObj ? String(wObj.WarehouseId || wid) : wid,
        code: code,
        name: name,
        qty: qty,
        value: canVal ? (qty * unitCost) : 0
      };
    });
    const whCodes = whBreakdown.map(w => w.code);
    const whLabel = whBreakdown.length === 0
      ? '-'
      : (whBreakdown.length === 1
        ? (whBreakdown[0].code + (whBreakdown[0].name && whBreakdown[0].name !== whBreakdown[0].code ? (' - ' + whBreakdown[0].name) : ''))
        : whBreakdown.map(w => w.code + ' (' + w.qty + ')').join(', '));

    const lastIssue = lastIssueByProd[pid] || '';
    const lastMoveDate = lastIssue || lastRealMoveByProd[pid] || '';
    const lastMoveType = lastIssue ? 'Issue' : (lastRealMoveTypeByProd[pid] || '');
    const hasMovementHistory = Boolean(lastMoveDate);
    let daysInactive = null;
    if (hasMovementHistory) {
      const refMs = new Date(lastMoveDate + 'T00:00:00Z').getTime();
      daysInactive = Number.isFinite(refMs) ? Math.max(0, Math.floor((todayMs - refMs) / 86400000)) : null;
    }

    summary.allInStock.skuCount++;
    summary.allInStock.totalValue += stuckValue;

    if (!hasMovementHistory || daysInactive === null) {
      summary.neverMoved.skuCount++;
      summary.neverMoved.totalValue += stuckValue;
    } else {
      if (daysInactive >= 15) { summary.d15.skuCount++; summary.d15.totalValue += stuckValue; }
      if (daysInactive >= 30) { summary.d30.skuCount++; summary.d30.totalValue += stuckValue; }
      if (daysInactive >= 60) { summary.d60.skuCount++; summary.d60.totalValue += stuckValue; }
      if (daysInactive >= 90) { summary.d90.skuCount++; summary.d90.totalValue += stuckValue; }
    }

    items.push({
      ProductId: pid,
      SKU: String(p.SKU || ''),
      Barcode: String(p.Barcode || ''),
      Name: String(p.Name || ''),
      Category: String(p.Category || 'ทั่วไป'),
      Unit: String(p.Unit || 'ชิ้น'),
      PackSize: String(p.PackSize || ''),
      MinStock: Number(p.MinStock || 0),
      Status: String(p.Status || 'Active'),
      UnitCost: unitCost,
      TotalQty: totalQty,
      StuckValue: stuckValue,
      LastIssueDate: lastIssue || null,
      LastMovementDate: lastMoveDate || null,
      LastMovementType: lastMoveType || null,
      HasMovementHistory: hasMovementHistory && daysInactive !== null,
      DaysInactive: daysInactive,
      WarehouseIds: whBreakdown.map(w => w.warehouseId),
      WarehouseCodes: whCodes,
      WarehouseLabel: whLabel,
      WarehouseBreakdown: whBreakdown
    });
  });

  // Sort: longest idle first, never-moved grouped cleanly after timed items (by value desc)
  items.sort((a, b) => {
    if (a.HasMovementHistory && b.HasMovementHistory) {
      if (b.DaysInactive !== a.DaysInactive) return b.DaysInactive - a.DaysInactive;
      return b.StuckValue - a.StuckValue;
    }
    if (a.HasMovementHistory !== b.HasMovementHistory) return a.HasMovementHistory ? -1 : 1;
    return b.StuckValue - a.StuckValue;
  });

  return { items: items, summary: summary, asOfDate: todayStr };
}

function getDeadStockReport_(payload, ctx) {
  const deadStockDays = Number(payload && payload.days !== undefined ? payload.days : 30);
  const includeAllTiers = !(payload && payload.includeAllTiers === false);
  const canVal = hasPermission_(ctx.user, 'VALUATION_VIEW');
  const force = payload && payload.force === true;
  const cacheKey = 'JSV_DS_V2_' + getHotCacheVersion_() + '_' + (canVal ? '1' : '0');

  let analysis = null;
  if (!force) {
    analysis = getChunkedScriptCache_(cacheKey);
  }
  const cacheHit = Boolean(analysis);
  if (!analysis) {
    const allProducts = getCachedProductCatalog_().filter(p => String(p.Status || 'Active') === 'Active');
    const rawBalances = getSheetData_('StockBalances');
    const allTxs = getSheetData_('Transactions');
    const warehouses = getCachedWarehouses_();
    analysis = computeDeadStockAnalysis_(allProducts, rawBalances, allTxs, warehouses, canVal);
    putChunkedScriptCache_(cacheKey, analysis, 90);
  }

  // Backward-compatible filtered subset for callers specifying `days`
  const filteredForDays = analysis.items.filter(it => it.HasMovementHistory && it.DaysInactive >= deadStockDays);
  const filteredValue = filteredForDays.reduce((s, it) => s + Number(it.StuckValue || 0), 0);

  return okResponse_('โหลดรายงานสินค้าไม่เคลื่อนไหวสำเร็จ', {
    items: includeAllTiers ? analysis.items : filteredForDays,
    allItems: analysis.items,
    summary: analysis.summary,
    asOfDate: analysis.asOfDate,
    totalCount: filteredForDays.length,
    totalStuckValue: filteredValue,
    cached: cacheHit
  });
}

function getCountSheetPage_(payload, ctx) {
  const warehouseId = String(payload.warehouseId || '').trim();
  if (!warehouseId) fail_('INVALID_INPUT', 'กรุณาเลือกคลังสินค้าที่ต้องการตรวจนับ');
  const category = String(payload.category || '').trim();
  const keyword = String(payload.keyword || '').trim().toLowerCase();
  const page = Math.max(1, parseInt(payload.page || 1, 10));
  const pageSize = Math.min(200, Math.max(5, parseInt(payload.pageSize || 25, 10)));

  const warehouses = getCachedWarehouses_();
  const allProducts = getCachedProductCatalog_().filter(p => String(p.Status || 'Active') === 'Active');
  const rawBalances = getSheetData_('StockBalances');
  const pendingCounts = getSheetData_('StockCounts').filter(c => String(c.Status) === 'Pending' && sameWarehouseId_(c.WarehouseId, warehouseId, warehouses));

  const pendingMap = {};
  pendingCounts.forEach(c => { pendingMap[String(c.ProductId).trim()] = true; });

  const whQtyByProd = {};
  const whProdPresent = {};
  rawBalances.forEach(b => {
    if (sameWarehouseId_(b.WarehouseId, warehouseId, warehouses)) {
      const pid = String(b.ProductId || '').trim();
      whProdPresent[pid] = true;
      whQtyByProd[pid] = (whQtyByProd[pid] || 0) + Number(b.Qty || 0);
    }
  });

  const hasAnyWhStock = Object.keys(whProdPresent).length > 0;
  const matched = allProducts.filter(p => {
    const pid = String(p.ProductId || '').trim();
    if (hasAnyWhStock && !whProdPresent[pid]) return false;
    if (category && String(p.Category || '') !== category) return false;
    if (keyword) {
      const mSku = String(p.SKU || '').toLowerCase().indexOf(keyword) >= 0;
      const mName = String(p.Name || '').toLowerCase().indexOf(keyword) >= 0;
      if (!mSku && !mName) return false;
    }
    return true;
  });

  const totalCount = matched.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;

  const rows = matched.slice(startIdx, startIdx + pageSize).map(p => {
    const pid = String(p.ProductId || '').trim();
    return {
      ProductId: pid,
      SKU: p.SKU,
      Barcode: p.Barcode || '',
      Name: p.Name,
      Category: p.Category || 'ทั่วไป',
      Unit: p.Unit || 'ชิ้น',
      PackSize: p.PackSize || '1',
      systemQty: whQtyByProd[pid] || 0,
      isPending: !!pendingMap[pid]
    };
  });

  return okResponse_('สร้างใบตรวจนับสำเร็จ', {
    rows: rows,
    totalCount: totalCount,
    page: safePage,
    pageSize: pageSize,
    totalPages: totalPages
  });
}

function getBootstrapData_(ctx) {
  const safeUsers = hasPermission_(ctx.user, 'USER_MANAGE') ? getCanonicalUsersList_() : [];
  const warehouses = getCachedWarehouses_();
  const allProducts = getCachedProductCatalog_();
  const validProductIds = {};
  allProducts.forEach(p => {
    if (p.ProductId) validProductIds[String(p.ProductId).trim()] = true;
  });

  const validBalances = getSheetData_('StockBalances').filter(b => validProductIds[String(b.ProductId).trim()]);

  const rawHeaders = getSheetData_('IncomingHeaders');
  const rawItems = getSheetData_('IncomingItems');
  const planHeaders = rawHeaders.filter(h => !isPurchaseRequisitionHeader_(h));
  const planHeaderIds = {};
  planHeaders.forEach(h => { planHeaderIds[String(h.IncomingId)] = true; });
  const planItems = rawItems.filter(it => planHeaderIds[String(it.IncomingId)]);

  const incomingHeaders = planHeaders.map(h => Object.assign({}, h, { DueStatus: computeIncomingDueStatus_(h.ExpectedDate, h.BaseStatus) }));
  const incomingItems = planItems.map(it => Object.assign({}, it, { DueStatus: computeIncomingDueStatus_(it.ExpectedDate, it.BaseStatus) }));

  const recentTxs = getRecentSheetData_('Transactions', 500);
  const recentChecks = getRecentSheetData_('IssueChecks', 500);
  const allNotifications = getRecentSheetData_('Notifications', 100);

  return okResponse_('โหลดข้อมูลระบบสำเร็จ',{
    products:hasPermission_(ctx.user,'VALUATION_VIEW')?allProducts:allProducts.map(p=>Object.assign({},p,{UnitCost:0})),
    warehouses:warehouses,
    balances:validBalances,
    transactions:recentTxs,
    counts:getSheetData_('StockCounts'),
    checks:recentChecks,
    users:safeUsers,
    suppliers:getSheetData_('Suppliers'),
    incomingHeaders:incomingHeaders,
    incomingItems:incomingItems,
    incomingReceipts:getSheetData_('IncomingReceipts'),
    notifications:allNotifications
  });
}

function getProductMovementHistory_(payload, ctx) {
  const pId = String(payload.productId || '').trim();
  if (!pId) fail_('INVALID_INPUT', 'กรุณาระบุรหัสสินค้าที่ต้องการเรียกดูประวัติ');
  const allTx = getSheetData_('Transactions');
  const history = allTx.filter(t => String(t.ProductId) === pId);
  return okResponse_('โหลดประวัติความเคลื่อนไหวสำเร็จ', { history: history });
}

function ensureActiveProduct_(productId) {
  const p = getCachedProductCatalog_().find(x => String(x.ProductId).trim() === String(productId).trim()) ||
            getSheetData_('Products').find(x => String(x.ProductId).trim() === String(productId).trim());
  if(!p) fail_('NOT_FOUND','ไม่พบสินค้า');
  if(String(p.Status)!=='Active') fail_('PRODUCT_INACTIVE','สินค้านี้ถูกระงับการใช้งาน');
  return p;
}

function ensureActiveWarehouse_(warehouseId) {
  const list = getCachedWarehouses_();
  const w = resolveCanonicalWarehouse_(warehouseId, list);
  if(!w) fail_('NOT_FOUND','ไม่พบคลังสินค้า: '+warehouseId);
  if(String(w.Status)!=='Active') fail_('WAREHOUSE_INACTIVE','คลังสินค้านี้ถูกระงับการใช้งาน');
  return w;
}

function uniqueBalanceRows_() {
  const products = getCachedProductCatalog_();
  const validPIds = {};
  products.forEach(p => { if (p.ProductId) validPIds[String(p.ProductId).trim()] = true; });
  const balances=getSheetData_('StockBalances').filter(b => validPIds[String(b.ProductId).trim()]);
  const seen={}, dup=[];
  balances.forEach(b=>{
    const lotKey = String(b.LotNo || '').trim().toUpperCase();
    const k=String(b.ProductId)+'|'+String(b.WarehouseId)+'|'+lotKey;
    if(seen[k]) dup.push({key:k,first:seen[k].BalanceId,duplicate:b.BalanceId});
    else seen[k]=b;
  });
  if(dup.length) fail_('DATA_INTEGRITY_ISSUE','พบยอด StockBalances ซ้ำ ProductId + WarehouseId + LotNo กรุณาตรวจสอบก่อนทำรายการ',dup);
}

function saveProduct_(data,ctx) {
  const lock=LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const sku=String(data.SKU||'').trim(); if(!sku||!String(data.Name||'').trim()) fail_('INVALID_INPUT','กรุณาระบุ SKU และชื่อสินค้า');
    const products=getSheetData_('Products'), id=String(data.ProductId||'').trim();
    const duplicate=products.find(p=>String(p.SKU||'').trim().toLowerCase()===sku.toLowerCase() && String(p.ProductId)!==id);
    if(duplicate) fail_('DUPLICATE_MASTER','รหัส SKU นี้มีอยู่ในระบบแล้ว');

    function normalizeRequireLotVal(val, fallbackVal) {
      if (val === undefined || val === null || val === '') return fallbackVal || 'No';
      if (val === true) return 'Yes';
      if (val === false) return 'No';
      const s = String(val).trim().toLowerCase();
      if (s === 'yes' || s === 'true' || s === '1') return 'Yes';
      if (s === 'no' || s === 'false' || s === '0') return 'No';
      return fallbackVal || 'No';
    }

    if(!id){
      data.ProductId=generateId_('PRD');
      data.CreatedAt=new Date();
      data.UpdatedAt=new Date();
      data.RequireLot=normalizeRequireLotVal(data.RequireLot, 'No');
      appendSheetData_('Products',data);
      logAudit_(ctx.user.EmpId,'Create Product',data.ProductId);
    } else {
      const existingProd = products.find(p=>String(p.ProductId)===id);
      if(!existingProd) fail_('NOT_FOUND','ไม่พบสินค้า');
      if(String(data.Status)==='Inactive') {
        const hasStock=getSheetData_('StockBalances').some(b=>String(b.ProductId)===id && Number(b.Qty)>0);
        if(hasStock) fail_('INVALID_STATUS','ไม่สามารถระงับสินค้าที่ยังมียอดสต็อกคงเหลือได้');
        const hasPendingCount=getSheetData_('StockCounts').some(c=>String(c.ProductId)===id && String(c.Status)==='Pending');
        if(hasPendingCount) fail_('INVALID_STATUS','ไม่สามารถระงับสินค้าที่มีรายการตรวจนับรออนุมัติได้');
      }
      const updatePayload=Object.assign({},data);
      delete updatePayload.CreatedAt;
      updatePayload.UpdatedAt=new Date();
      if (Object.prototype.hasOwnProperty.call(data, 'RequireLot')) {
        updatePayload.RequireLot = normalizeRequireLotVal(data.RequireLot, normalizeRequireLotVal(existingProd.RequireLot, 'No'));
      } else {
        updatePayload.RequireLot = normalizeRequireLotVal(existingProd.RequireLot, 'No');
      }
      updateSheetData_('Products','ProductId',id,updatePayload);
      logAudit_(ctx.user.EmpId,'Update Product',id);
    }
    invalidateReferenceCache_('products');
    return okResponse_('บันทึกข้อมูลสินค้าสำเร็จ',{productId:data.ProductId || id});
  } finally { lock.releaseLock(); }
}

function saveWarehouse_(data,ctx) {
  const lock=LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const code=String(data.Code||'').trim(), name=String(data.Name||'').trim(); if(!code||!name) fail_('INVALID_INPUT','กรุณาระบุรหัสและชื่อคลังสินค้า');
    const id=String(data.WarehouseId||'').trim(), rows=getSheetData_('Warehouses');
    if(rows.some(w=>String(w.Code||'').trim().toLowerCase()===code.toLowerCase()&&String(w.WarehouseId)!==id)) fail_('DUPLICATE_MASTER','รหัสคลังสินค้านี้มีอยู่แล้ว');
    if(!id){
      data.WarehouseId=code.toUpperCase(); data.CreatedAt=new Date();
      appendSheetData_('Warehouses',data); logAudit_(ctx.user.EmpId,'Create Warehouse',data.WarehouseId);
    } else {
      if(!rows.some(w=>String(w.WarehouseId)===id)) fail_('NOT_FOUND','ไม่พบคลังสินค้า');
      if(String(data.Status)==='Inactive') {
        const hasStock=getSheetData_('StockBalances').some(b=>sameWarehouseId_(b.WarehouseId,id,rows) && Number(b.Qty)>0);
        if(hasStock) fail_('INVALID_STATUS','ไม่สามารถระงับคลังสินค้าที่ยังมียอดสต็อกคงเหลือได้');
        const hasPendingCount=getSheetData_('StockCounts').some(c=>sameWarehouseId_(c.WarehouseId,id,rows) && String(c.Status)==='Pending');
        if(hasPendingCount) fail_('INVALID_STATUS','ไม่สามารถระงับคลังสินค้าที่มีรายการตรวจนับรออนุมัติได้');
      }
      const updatePayload=Object.assign({},data);
      delete updatePayload.CreatedAt;
      updateSheetData_('Warehouses','WarehouseId',id,updatePayload);
      logAudit_(ctx.user.EmpId,'Update Warehouse',id);
    }
    invalidateReferenceCache_('warehouses');
    return okResponse_('บันทึกข้อมูลคลังสินค้าสำเร็จ',{warehouses:getCachedWarehouses_()});
  } finally { lock.releaseLock(); }
}

function saveSupplier_(data,ctx) {
  const lock=LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const code=String(data.SupplierCode||'').trim(), name=String(data.SupplierName||'').trim();
    if(!code||!name) fail_('INVALID_INPUT','กรุณาระบุรหัสและชื่อผู้จำหน่าย (Supplier)');
    const id=String(data.SupplierId||'').trim(), rows=getSheetData_('Suppliers');
    if(rows.some(s=>String(s.SupplierCode||'').trim().toLowerCase()===code.toLowerCase()&&String(s.SupplierId)!==id)) fail_('DUPLICATE_MASTER','รหัสผู้จำหน่ายนี้มีอยู่แล้ว');
    const now=new Date();
    if(!id){
      const rec={SupplierId:generateId_('SUP'),SupplierCode:code,SupplierName:name,ContactName:String(data.ContactName||''),Phone:String(data.Phone||''),Email:String(data.Email||''),Address:String(data.Address||''),Status:String(data.Status||'Active'),Note:String(data.Note||''),CreatedBy:ctx.user.EmpId,CreatedAt:now,UpdatedBy:ctx.user.EmpId,UpdatedAt:now};
      appendSheetData_('Suppliers',rec); logAudit_(ctx.user.EmpId,'Create Supplier',rec.SupplierId);
    } else {
      if(!rows.some(s=>String(s.SupplierId)===id)) fail_('NOT_FOUND','ไม่พบข้อมูลผู้จำหน่าย');
      const upd={SupplierCode:code,SupplierName:name,ContactName:String(data.ContactName||''),Phone:String(data.Phone||''),Email:String(data.Email||''),Address:String(data.Address||''),Status:String(data.Status||'Active'),Note:String(data.Note||''),UpdatedBy:ctx.user.EmpId,UpdatedAt:now};
      updateSheetData_('Suppliers','SupplierId',id,upd); logAudit_(ctx.user.EmpId,'Update Supplier',id);
    }
    return okResponse_('บันทึกข้อมูลผู้จำหน่ายสำเร็จ',{suppliers:getSheetData_('Suppliers')});
  } finally { lock.releaseLock(); }
}

function getIncomingPayloadBundle_() {
  const rawHeaders = getSheetData_('IncomingHeaders');
  const rawItems = getSheetData_('IncomingItems');
  const planHeaders = rawHeaders.filter(h => !isPurchaseRequisitionHeader_(h));
  const planHeaderIds = {};
  planHeaders.forEach(h => { planHeaderIds[String(h.IncomingId)] = true; });
  const planItems = rawItems.filter(it => planHeaderIds[String(it.IncomingId)]);
  let planSchedules = [];
  try {
    planSchedules = (getSheetData_('IncomingSchedules') || [])
      .filter(s => planHeaderIds[String(s.IncomingId)])
      .sort((a, b) => Number(a.RoundNo || 0) - Number(b.RoundNo || 0));
  } catch (_eSch) { planSchedules = []; }
  return {
    incomingHeaders: planHeaders.map(h => Object.assign({}, h, { DueStatus: computeIncomingDueStatus_(h.ExpectedDate, h.BaseStatus) })),
    incomingItems: planItems.map(it => Object.assign({}, it, { DueStatus: computeIncomingDueStatus_(it.ExpectedDate, it.BaseStatus) })),
    incomingReceipts: getSheetData_('IncomingReceipts'),
    incomingSchedules: planSchedules
  };
}

function getIncomingPlansData_(payload, ctx) {
  const force = payload && payload.force === true;
  const cacheKey = 'JSV_INC_V2_' + getHotCacheVersion_();
  if (!force) {
    const cached = getChunkedScriptCache_(cacheKey);
    if (cached) {
      return okResponse_('โหลดแผนสินค้าเข้าสำเร็จ (Cache)', Object.assign({}, cached, { cached: true }));
    }
  }
  const bundle = getIncomingPayloadBundle_();
  const suppliers = getSheetData_('Suppliers');
  const warehouses = getCachedWarehouses_();
  const allProducts = getCachedProductCatalog_();
  const neededIds = Object.create(null);
  (bundle.incomingItems || []).forEach(it => {
    const pid = String(it.ProductId || '').trim();
    if (pid) neededIds[pid] = true;
  });
  const productLookup = {};
  allProducts.forEach(p => {
    const pid = String(p.ProductId || '').trim();
    if (pid && neededIds[pid]) {
      productLookup[pid] = {
        ProductId: pid,
        SKU: String(p.SKU || ''),
        Name: String(p.Name || ''),
        Unit: String(p.Unit || 'ชิ้น'),
        Category: String(p.Category || 'ทั่วไป'),
        RequireLot: p.RequireLot === true || String(p.RequireLot || '').toUpperCase() === 'TRUE' || String(p.RequireLot || '').toUpperCase() === 'YES'
      };
    }
  });
  const result = {
    incomingHeaders: bundle.incomingHeaders,
    incomingItems: bundle.incomingItems,
    incomingReceipts: bundle.incomingReceipts,
    incomingSchedules: bundle.incomingSchedules || [],
    suppliers: suppliers,
    warehouses: warehouses,
    productLookup: productLookup
  };
  putChunkedScriptCache_(cacheKey, result, 90);
  return okResponse_('โหลดแผนสินค้าเข้าสำเร็จ', Object.assign({}, result, { cached: false }));
}

function saveIncomingPlan_(payload,ctx,internalOptions) {
  const options = internalOptions || {};
  const lock = options.lockAlreadyHeld ? null : LockService.getScriptLock();
  if (lock) lock.waitLock(10000);
  try {
    const reqId=ctx.requestId||(payload&&payload.requestId)||'';
    if(checkIdempotency_(reqId,'saveIncomingPlan')) fail_('DUPLICATE_REQUEST','คำขอนี้ถูกประมวลผลไปแล้ว');
    const poNo=String(payload.PONo||'').trim();
    const expectedDate=String(payload.ExpectedDate||'').trim();
    let warehouseId=String(payload.WarehouseId||'').trim();
    const supplierId=String(payload.SupplierId||'').trim();
    const items=Array.isArray(payload.items)?payload.items:[];
    if(!poNo) fail_('INVALID_INPUT','กรุณาระบุเลขที่ใบสั่งซื้อ (PO No.)');
    if(!expectedDate) fail_('INVALID_INPUT','กรุณาระบุวันที่คาดว่าสินค้าจะเข้า (Expected Date)');
    
    const activeWhs = getCachedWarehouses_().filter(w => String(w.Status) === 'Active');
    if (!warehouseId) {
      if (activeWhs.length > 0) warehouseId = String(activeWhs[0].WarehouseId);
    } else {
      const whObj = ensureActiveWarehouse_(warehouseId);
      warehouseId = String(whObj.WarehouseId);
    }
    if(!items.length) fail_('INVALID_INPUT','กรุณาเพิ่มรายการสินค้าในแผนอย่างน้อย 1 รายการ');

    const headers=getSheetData_('IncomingHeaders');
    const incomingId=String(payload.IncomingId||'').trim();
    if(headers.some(h=>String(h.PONo||'').trim().toLowerCase()===poNo.toLowerCase() && String(h.IncomingId)!==incomingId && String(h.BaseStatus)!=='Cancelled')) {
      fail_('DUPLICATE_DOCUMENT','เลขที่ PO นี้มีอยู่ในแผนรับสินค้าเข้าแล้ว');
    }

    const now=new Date();
    const baseStatus=String(payload.BaseStatus||'Confirmed').trim() || 'Confirmed';
    const dueStatus=computeIncomingDueStatus_(expectedDate, baseStatus);

    if(!incomingId) {
      const newIncomingId=generateId_('INC');
      const headerRec={
        IncomingId:newIncomingId,
        PONo:poNo,
        PODate:String(payload.PODate||Utilities.formatDate(now,'Asia/Bangkok','yyyy-MM-dd')),
        SupplierId:supplierId,
        Purchaser:String(payload.Purchaser||ctx.user.Name||ctx.user.EmpId),
        ExpectedDate:expectedDate,
        WarehouseId:warehouseId,
        BaseStatus:baseStatus,
        DueStatus:dueStatus,
        Note:String(payload.Note||''),
        AttachmentUrl:String(payload.AttachmentUrl||''),
        CreatedBy:ctx.user.EmpId,
        CreatedAt:now,
        UpdatedBy:ctx.user.EmpId,
        UpdatedAt:now
      };
      appendSheetData_('IncomingHeaders',headerRec);

      const newItemRows = items.map(it=>{
        const p=ensureActiveProduct_(it.ProductId);
        const schedQty=Number(it.ScheduledQty||it.POOrderedQty||0);
        if(!Number.isFinite(schedQty)||schedQty<=0) fail_('INVALID_INPUT','จำนวนสินค้าตามแผนต้องมากกว่า 0');
        const poQty=Number(it.POOrderedQty||schedQty);
        const itemExp=String(it.ExpectedDate||expectedDate);
        return {
          IncomingItemId:generateId_('INCI'),
          IncomingId:newIncomingId,
          ProductId:p.ProductId,
          POOrderedQty:poQty,
          ScheduledQty:schedQty,
          ReceivedQty:0,
          CancelledRemainingQty:0,
          RemainingQty:schedQty,
          Unit:String(it.Unit||p.Unit||'ชิ้น'),
          UnitPrice:Number(it.UnitPrice||0)||'',
          DiscountExpr:String(it.DiscountExpr||''),
          LineTotal:Number(it.LineTotal||0)||'',
          NetUnitCost:Number(it.NetUnitCost||0)||'',
          ExpectedDate:itemExp,
          BaseStatus:baseStatus,
          DueStatus:computeIncomingDueStatus_(itemExp, baseStatus),
          Note:String(it.Note||''),
          LotNo:String(it.LotNo||''),
          CreatedAt:now,
          UpdatedAt:now
        };
      });
      appendSheetRows_('IncomingItems', newItemRows);
      logIncomingAudit_(newIncomingId,'','CREATE_PLAN','PONo','',poNo,'สร้างแผนสินค้าเข้าจัดซื้อ',ctx.user.EmpId);
      logAudit_(ctx.user.EmpId,'Create Incoming Plan',poNo);
      appendNotification_(`แผนสินค้าเข้าใหม่ PO ${poNo} กำหนดเข้า ${expectedDate} (${items.length} รายการ)`, 'Info', 'ALL', 'สร้างแผนสินค้าเข้า (PO)', 'INCOMING', newIncomingId);
      try {
        if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendInboundPlanCreated === 'function') {
          const supRows = getSheetData_('Suppliers');
          const supObj = supRows.find(s => String(s.SupplierId) === String(supplierId)) || {};
          const prodRows = getSheetData_('Products');
          const prodById = {};
          prodRows.forEach(pr => { prodById[String(pr.ProductId)] = pr; });
          JSV_NOTIFY.sendInboundPlanCreated({
            incomingId: newIncomingId,
            poNo: poNo,
            poDate: String(payload.PODate || ''),
            expectedDate: expectedDate,
            supplierId: supplierId,
            supplierName: supObj.Name || supObj.SupplierName || supplierId || '-',
            source: (options && options.allowCreateFromExpressImport) ? 'EXPRESS_DBF_POPRN' : 'IMS_MANUAL',
            items: newItemRows.map(r => {
              const pr = prodById[String(r.ProductId)] || {};
              return {
                productId: r.ProductId,
                sku: pr.SKU || r.ProductId,
                name: pr.Name || '',
                qty: r.ScheduledQty,
                unit: r.Unit || pr.Unit || 'ชิ้น'
              };
            })
          });
        }
      } catch (_) {}
    } else {
      const existingHeader=headers.find(h=>String(h.IncomingId)===incomingId);
      if(!existingHeader) fail_('NOT_FOUND','ไม่พบแผนสินค้าเข้าที่ต้องการแก้ไข');
      if(String(existingHeader.BaseStatus)==='Completed' || String(existingHeader.BaseStatus)==='Cancelled') {
        fail_('INVALID_STATUS','ไม่สามารถแก้ไขแผนที่รับครบแล้วหรือยกเลิกแล้วได้');
      }
      updateSheetData_('IncomingHeaders','IncomingId',incomingId,{
        PONo:poNo,
        PODate:String(payload.PODate||existingHeader.PODate||''),
        SupplierId:supplierId,
        ExpectedDate:expectedDate,
        WarehouseId:warehouseId || existingHeader.WarehouseId || '',
        BaseStatus:baseStatus,
        DueStatus:dueStatus,
        Note:String(payload.Note||''),
        UpdatedBy:ctx.user.EmpId,
        UpdatedAt:now
      });
      const existingItems=getSheetData_('IncomingItems').filter(x=>String(x.IncomingId)===incomingId);
      items.forEach(it=>{
        const p=ensureActiveProduct_(it.ProductId);
        const schedQty=Number(it.ScheduledQty||it.POOrderedQty||0);
        if(!Number.isFinite(schedQty)||schedQty<=0) fail_('INVALID_INPUT','จำนวนสินค้าตามแผนต้องมากกว่า 0');
        const matchItem=existingItems.find(x=>String(x.IncomingItemId)===String(it.IncomingItemId||'') || String(x.ProductId)===String(p.ProductId));
        if(matchItem) {
          const rcvQty=Number(matchItem.ReceivedQty||0);
          const cancelRem=Number(matchItem.CancelledRemainingQty||0);
          const remQty=Math.max(0, schedQty - rcvQty - cancelRem);
          const itemSt=remQty===0 && rcvQty>0 ? 'Completed' : (rcvQty>0 ? 'Partial' : baseStatus);
          const itemExp=String(it.ExpectedDate||expectedDate);
          updateSheetData_('IncomingItems','IncomingItemId',matchItem.IncomingItemId,{
            POOrderedQty:Number(it.POOrderedQty||schedQty),
            ScheduledQty:schedQty,
            RemainingQty:remQty,
            Unit:String(it.Unit||p.Unit||'ชิ้น'),
            ExpectedDate:itemExp,
            BaseStatus:itemSt,
            DueStatus:computeIncomingDueStatus_(itemExp, itemSt),
            Note:String(it.Note||''),
            UpdatedAt:now
          });
        } else {
          const itemExp=String(it.ExpectedDate||expectedDate);
          appendSheetData_('IncomingItems',{
            IncomingItemId:generateId_('INCI'),
            IncomingId:incomingId,
            ProductId:p.ProductId,
            POOrderedQty:Number(it.POOrderedQty||schedQty),
            ScheduledQty:schedQty,
            ReceivedQty:0,
            CancelledRemainingQty:0,
            RemainingQty:schedQty,
            Unit:String(it.Unit||p.Unit||'ชิ้น'),
            ExpectedDate:itemExp,
            BaseStatus:baseStatus,
            DueStatus:computeIncomingDueStatus_(itemExp, baseStatus),
            Note:String(it.Note||''),
            CreatedAt:now,
            UpdatedAt:now
          });
        }
      });
      logIncomingAudit_(incomingId,'','UPDATE_PLAN','ExpectedDate',existingHeader.ExpectedDate,expectedDate,String(payload.Note||'แก้ไขแผนสินค้าเข้า'),ctx.user.EmpId);
      logAudit_(ctx.user.EmpId,'Update Incoming Plan',poNo);
    }
    markIdempotency_(reqId,'saveIncomingPlan',ctx.user.EmpId);
    return okResponse_('บันทึกแผนสินค้าเข้าจัดซื้อเรียบร้อยแล้ว', getIncomingPayloadBundle_());
  } finally { if (lock) lock.releaseLock(); }
}

function updateIncomingStatus_(payload,ctx) {
  const lock=LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const incomingId=String(payload.IncomingId||'').trim();
    const actionType=String(payload.actionType||'').trim();
    if(!incomingId||!actionType) fail_('INVALID_INPUT','ข้อมูลคำสั่งไม่ครบถ้วน');
    if(actionType==='CONFIRM') requirePermission_(ctx,'INCOMING_CONFIRM');
    else if(actionType==='RESCHEDULE') requirePermission_(ctx,'INCOMING_RESCHEDULE');
    else if(actionType==='CANCEL') requirePermission_(ctx,'INCOMING_CANCEL');
    else fail_('INVALID_INPUT','ไม่รู้จักประเภทคำสั่ง: '+actionType);

    const header=getSheetData_('IncomingHeaders').find(h=>String(h.IncomingId)===incomingId);
    if(!header) fail_('NOT_FOUND','ไม่พบแผนสินค้าเข้า');
    if(String(header.BaseStatus)==='Completed' || String(header.BaseStatus)==='Cancelled') {
      fail_('INVALID_STATUS','แผนนี้เสร็จสมบูรณ์หรือถูกยกเลิกไปแล้ว');
    }

    const now=new Date();
    const items=getSheetData_('IncomingItems').filter(x=>String(x.IncomingId)===incomingId);
    if(actionType==='CONFIRM') {
      const due=computeIncomingDueStatus_(header.ExpectedDate,'Confirmed');
      updateSheetData_('IncomingHeaders','IncomingId',incomingId,{BaseStatus:'Confirmed',DueStatus:due,UpdatedBy:ctx.user.EmpId,UpdatedAt:now});
      items.forEach(it=>{
        if(String(it.BaseStatus)==='Planned') {
          updateSheetData_('IncomingItems','IncomingItemId',it.IncomingItemId,{BaseStatus:'Confirmed',DueStatus:computeIncomingDueStatus_(it.ExpectedDate,'Confirmed'),UpdatedAt:now});
        }
      });
      logIncomingAudit_(incomingId,'','CONFIRM','BaseStatus',header.BaseStatus,'Confirmed',String(payload.reason||'ยืนยันแผนสินค้าเข้า'),ctx.user.EmpId);
    } else if(actionType==='RESCHEDULE') {
      const newDate=String(payload.ExpectedDate||'').trim();
      if(!newDate) fail_('INVALID_INPUT','กรุณาระบุวันกำหนดเข้าใหม่');
      const newSt=Number(items.reduce((s,x)=>s+Number(x.ReceivedQty||0),0))>0 ? 'Partial' : 'Rescheduled';
      const due=computeIncomingDueStatus_(newDate,newSt);
      updateSheetData_('IncomingHeaders','IncomingId',incomingId,{ExpectedDate:newDate,BaseStatus:newSt,DueStatus:due,UpdatedBy:ctx.user.EmpId,UpdatedAt:now});
      items.forEach(it=>{
        if(Number(it.RemainingQty||0)>0) {
          updateSheetData_('IncomingItems','IncomingItemId',it.IncomingItemId,{ExpectedDate:newDate,BaseStatus:newSt,DueStatus:computeIncomingDueStatus_(newDate,newSt),UpdatedAt:now});
        }
      });
      logIncomingAudit_(incomingId,'','RESCHEDULE','ExpectedDate',header.ExpectedDate,newDate,String(payload.reason||'เลื่อนกำหนดสินค้าเข้า'),ctx.user.EmpId);
    } else if(actionType==='CANCEL') {
      const anyReceived=items.some(it=>Number(it.ReceivedQty||0)>0);
      if(anyReceived && !hasPermission_(ctx.user,'INCOMING_CANCEL_REMAINING') && !hasPermission_(ctx.user,'INCOMING_CANCEL')) {
        fail_('INVALID_STATUS','คุณไม่มีสิทธิ์ยกเลิกยอดค้างรับของแผนนี้');
      }
      const nextHeaderStatus=anyReceived?'Completed':'Cancelled';
      updateSheetData_('IncomingHeaders','IncomingId',incomingId,{BaseStatus:nextHeaderStatus,DueStatus:nextHeaderStatus,UpdatedBy:ctx.user.EmpId,UpdatedAt:now});
      items.forEach(it=>{
        const rem=Number(it.RemainingQty||0);
        const rcv=Number(it.ReceivedQty||0);
        const nextItSt=rcv>0?'Completed':'Cancelled';
        updateSheetData_('IncomingItems','IncomingItemId',it.IncomingItemId,{
          CancelledRemainingQty:Number(it.CancelledRemainingQty||0)+rem,
          RemainingQty:0,
          BaseStatus:nextItSt,
          DueStatus:nextItSt,
          UpdatedAt:now
        });
      });
      logIncomingAudit_(incomingId,'','CANCEL','BaseStatus',header.BaseStatus,nextHeaderStatus,String(payload.reason||'ยกเลิกแผน/ยอดค้างรับ'),ctx.user.EmpId);
    }
    return okResponse_('อัปเดตสถานะแผนสินค้าเข้าเรียบร้อยแล้ว', getIncomingPayloadBundle_());
  } finally { lock.releaseLock(); }
}

function receiveIncomingItem_(payload,ctx) {
  const lock=LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const reqId=ctx.requestId||(payload&&payload.requestId)||'';
    if(checkIdempotency_(reqId,'receiveIncomingItem')) fail_('DUPLICATE_REQUEST','คำขอนี้ถูกประมวลผลไปแล้ว');
    const incomingId=String(payload.IncomingId||'').trim();
    const incomingItemId=String(payload.IncomingItemId||'').trim();
    const qty=Number(payload.ReceivedQty);
    const docNo=String(payload.DocNo||'').trim() || ('PRCV-' + Utilities.formatDate(new Date(),'Asia/Bangkok','yyyyMMdd-HHmmss'));
    const rcvDate=String(payload.ReceivedDate||Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd'));
    if(!incomingId||!incomingItemId) fail_('INVALID_INPUT','ไม่พบรหัสแผนสินค้าเข้า');
    if(!Number.isFinite(qty)||qty<=0) fail_('INVALID_INPUT','จำนวนที่รับต้องมากกว่า 0');

    const header=getSheetData_('IncomingHeaders').find(h=>String(h.IncomingId)===incomingId);
    if(!header) fail_('NOT_FOUND','ไม่พบหัวเอกสารแผนสินค้าเข้า');
    if(String(header.BaseStatus)==='Cancelled') fail_('INVALID_STATUS','แผนสินค้าเข้านี้ถูกยกเลิกแล้ว');

    const item=getSheetData_('IncomingItems').find(it=>String(it.IncomingItemId)===incomingItemId && String(it.IncomingId)===incomingId);
    if(!item) fail_('NOT_FOUND','ไม่พบรายการสินค้าในแผน');
    const currentRem=Number(item.RemainingQty||0);
    if(qty>currentRem && !hasPermission_(ctx.user,'INCOMING_OVER_RECEIVE_APPROVE')) {
      fail_('INVALID_INPUT','จำนวนที่รับ ('+qty+') เกินกว่ายอดค้างรับตามแผน ('+currentRem+') หากต้องการรับเกินแผนต้องใช้สิทธิ์ผู้จัดการ');
    }

    const prod = ensureActiveProduct_(item.ProductId);

    const now=new Date();
    const receiveToStock = payload.receiveToStock !== false && String(payload.receiveToStock || '').toLowerCase() !== 'false';
    const targetWh = String(payload.WarehouseId || payload.warehouseId || item.WarehouseId || header.WarehouseId || 'WH-02').trim() || 'WH-02';
    const lotNo = String(payload.LotNo || item.LotNo || '').trim();
    let stockReceiveDocNo = '';
    if (receiveToStock) {
      processTransactionCore_({
        type: 'Receive',
        docNo: docNo,
        refDoc: String(header.PONo || incomingId),
        date: rcvDate,
        reason: 'รับเข้าสินค้าตามใบสั่งซื้อ PO ' + String(header.PONo || ''),
        note: String(payload.Note || 'รับเข้าสต็อกจาก Incoming PO Schedule'),
        requestId: 'PO-RCV-' + (reqId || docNo),
        skipAutoCostingPush: true,
        items: [{
          productId: prod.ProductId,
          toWarehouse: targetWh,
          qty: qty,
          unit: item.Unit || prod.Unit || 'ชิ้น',
          lotNo: lotNo,
          stockStatus: 'AVAILABLE'
        }]
      }, ctx.user);
      stockReceiveDocNo = docNo;
    }

    const newRcv=Number(item.ReceivedQty||0)+qty;
    const newRem=Math.max(0, Number(item.ScheduledQty||0)-newRcv-Number(item.CancelledRemainingQty||0));
    const itemStatus=newRem===0?'Completed':'Partial';

    updateSheetData_('IncomingItems','IncomingItemId',incomingItemId,{
      ReceivedQty:newRcv,
      RemainingQty:newRem,
      BaseStatus:itemStatus,
      DueStatus:computeIncomingDueStatus_(item.ExpectedDate,itemStatus),
      UpdatedAt:now
    });

    const receiptRec={
      IncomingReceiptId:generateId_('INCR'),
      IncomingId:incomingId,
      IncomingItemId:incomingItemId,
      TxId:docNo,
      ReceivedQty:qty,
      ReceivedDate:rcvDate,
      ReceivedBy:ctx.user.EmpId,
      ApprovalStatus:qty>currentRem?'ApprovedByManager':(receiveToStock?'ReceivedToStock':'PlanReceivedOnly'),
      ApprovedBy:qty>currentRem?ctx.user.EmpId:'',
      ApprovedAt:qty>currentRem?now:'',
      Note:String(payload.Note||(receiveToStock?('รับเข้าสต็อกคลัง '+targetWh+' ตาม PO '+header.PONo):'บันทึกตรวจรับตามแผนจัดซื้อ')),
      LotNo:lotNo,
      RequestId:reqId,
      CreatedAt:now
    };
    appendSheetData_('IncomingReceipts',receiptRec);

    const allItems=getSheetData_('IncomingItems').filter(it=>String(it.IncomingId)===incomingId);
    const allCompleted=allItems.every(it=>Number(it.RemainingQty||0)===0);
    const headerStatus=allCompleted?'Completed':'Partial';

    // If receiving against a specific split-delivery round (ScheduleId), update that round automatically
    let nextExpectedDate = header.ExpectedDate;
    const scheduleId = String(payload.ScheduleId || payload.scheduleId || '').trim();
    if (scheduleId) {
      try {
        const allSch = getSheetData_('IncomingSchedules').filter(s => String(s.IncomingId) === incomingId);
        const targetSch = allSch.find(s => String(s.ScheduleId) === scheduleId);
        if (targetSch) {
          const newSchRcv = Number(targetSch.ReceivedQty || 0) + qty;
          const schQty = Number(targetSch.ScheduledQty || 0);
          const newSchStatus = newSchRcv >= schQty ? 'Completed' : 'Partial';
          const nowStrSch = Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
          updateSheetData_('IncomingSchedules', 'ScheduleId', scheduleId, {
            ReceivedQty: newSchRcv,
            Status: newSchStatus,
            UpdatedAt: nowStrSch
          });
          const updatedAll = allSch.map(s => String(s.ScheduleId) === scheduleId ? Object.assign({}, s, { ReceivedQty: newSchRcv, Status: newSchStatus }) : s)
            .sort((a, b) => Number(a.RoundNo || 0) - Number(b.RoundNo || 0));
          const nextOpen = updatedAll.find(s => String(s.Status) !== 'Completed');
          if (nextOpen && nextOpen.ScheduledDate) nextExpectedDate = String(nextOpen.ScheduledDate).slice(0, 10);
        }
      } catch (_eSchUpd) {}
    }

    updateSheetData_('IncomingHeaders','IncomingId',incomingId,{
      BaseStatus:headerStatus,
      ExpectedDate:nextExpectedDate,
      DueStatus:computeIncomingDueStatus_(nextExpectedDate,headerStatus),
      UpdatedBy:ctx.user.EmpId,
      UpdatedAt:now
    });

    logIncomingAudit_(incomingId,incomingItemId,receiveToStock?'RECEIVE_TO_STOCK':'RECEIVE_PLAN_ONLY','ReceivedQty',item.ReceivedQty,newRcv,'บันทึกตรวจรับเลขที่ '+docNo+(receiveToStock?(' บวกสต็อกคลัง '+targetWh+' แล้ว'):'')+' (ทยอยรับ: '+newRcv+'/'+item.ScheduledQty+')',ctx.user.EmpId);
    appendNotification_(`ตรวจรับตาม PO ${header.PONo}: ${prod.SKU} จำนวน ${qty} ${item.Unit || prod.Unit || ''}${receiveToStock ? ' (รับเข้าสต็อก ' + targetWh + ' แล้ว)' : ''} โดย ${ctx.user.EmpId}`, 'Success', 'ALL', 'ตรวจรับตามแผน PO', 'INCOMING', incomingId);
    try {
      if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendIncomingReceiptAlert === 'function') {
        JSV_NOTIFY.sendIncomingReceiptAlert({
          poNo: String(header.PONo || incomingId),
          docNo: docNo,
          sku: prod.SKU || item.ProductId,
          name: prod.Name || '',
          receivedQty: qty,
          unit: item.Unit || prod.Unit || '',
          cumulativeReceived: newRcv,
          orderedQty: Number(item.ScheduledQty || 0),
          remainingQty: newRem,
          warehouseId: targetWh,
          lotNo: lotNo,
          receivedBy: ctx.user.Name || ctx.user.EmpId,
          note: String(payload.Note || '')
        });
      }
    } catch (_eRcvTg) {}
    markIdempotency_(reqId,'receiveIncomingItem',ctx.user.EmpId);
    try { CacheService.getScriptCache().removeAll(['JSV_CACHE_WH02_RESIN_V2', 'JSV_CACHE_PKG_ALERTS_V2']); } catch (e) {}
    return okResponse_(
      `บันทึกการรับตาม PO ${header.PONo} เรียบร้อย${receiveToStock ? ' และบวกเข้าสต็อกคลัง ' + targetWh + ' แล้ว' : ''} (รับสะสม ${newRcv}/${item.ScheduledQty} | ค้างรับ ${newRem})`,
      Object.assign({ docNo: docNo, stockReceiveDocNo: stockReceiveDocNo, warehouseId: targetWh, lotNo: lotNo, receivedToStock: receiveToStock, receivedQty: qty, cumulativeReceived: newRcv, remainingQty: newRem, status: itemStatus }, getIncomingPayloadBundle_())
    );
  } finally { lock.releaseLock(); }
}

// =========================================================================
// CONCURRENT TRANSACTION CORE (FULL BATCH WRITE, IDEMPOTENCY & TRANSFER JOURNAL)
// =========================================================================
function checkTransactionStatus_(payload, ctx) {
  const reqId = String(payload.requestId || ctx.requestId || '').trim();
  const docNo = String(payload.docNo || '').trim();
  if (!reqId && !docNo) fail_('INVALID_INPUT', 'กรุณาระบุ requestId หรือ docNo ที่ต้องการตรวจสอบ');

  if (reqId) {
    const cached = checkIdempotency_(reqId, 'processTransaction');
    if (cached && cached.cachedResult && cached.cachedResult !== '1') {
      try {
        const parsed = JSON.parse(cached.cachedResult);
        return okResponse_('พบรายการที่บันทึกสำเร็จแล้ว', Object.assign({ found: true, status: 'COMMITTED' }, parsed));
      } catch (e) {}
    }
  }

  const allTxs = getSheetData_('Transactions');
  const matched = allTxs.filter(t =>
    (reqId && String(t.RequestId || '').trim() === reqId) ||
    (docNo && String(t.DocNo || '').trim().toLowerCase() === docNo.toLowerCase())
  );
  if (matched.length > 0) {
    return okResponse_('พบรายการที่บันทึกสำเร็จแล้วในฐานข้อมูล', {
      found: true,
      status: matched[0].Status || 'Completed',
      docNo: matched[0].DocNo,
      txCount: matched.length
    });
  }
  return okResponse_('ยังไม่พบรายการนี้ในฐานข้อมูล', { found: false, status: 'NOT_FOUND' });
}

function processTransactionCore_(payload, user) {
  const tReadStart = Date.now();
  const type = String(payload.type || '').trim();
  const docNo = String(payload.docNo || '').trim();
  const refDoc = String(payload.refDoc || '').trim();
  const date = String(payload.date || '').trim();
  const note = String(payload.note || '');
  const reason = String(payload.reason || '');
  const items = payload.items || [];

  if (!['Receive', 'Issue', 'Transfer', 'Adjust'].includes(type)) fail_('INVALID_INPUT', 'ประเภท Transaction ไม่ถูกต้อง');
  if (!docNo) fail_('INVALID_INPUT', 'กรุณาระบุเลขที่เอกสาร');
  if (!items.length) fail_('INVALID_INPUT', 'ไม่พบรายการสินค้า');

  const ss = getActiveSs_();
  const txSheet = ss.getSheetByName('Transactions');
  const balSheet = ss.getSheetByName('StockBalances');

  const warehousesList = getCachedWarehouses_();
  const catalogList = getCachedProductCatalog_();

  // Build O(1) lookup maps ONCE per request (replaces O(N) linear scans inside item loops)
  const prodById = Object.create(null);
  for (let i = 0; i < catalogList.length; i++) {
    const p = catalogList[i];
    const pid = String(p.ProductId || '').trim();
    if (pid) prodById[pid] = p;
  }
  const whCanonicalCache = Object.create(null);
  function resolveActiveWarehouseFast_(wId) {
    const raw = String(wId || '').trim();
    if (!raw) fail_('INVALID_INPUT', 'กรุณาระบุคลังสินค้า');
    if (whCanonicalCache[raw]) return whCanonicalCache[raw];
    const wh = warehousesList.find(w => sameWarehouseId_(w.WarehouseId, raw, warehousesList) || sameWarehouseId_(w.Code, raw, warehousesList));
    if (!wh) fail_('NOT_FOUND', 'ไม่พบคลังสินค้า: ' + raw);
    if (String(wh.Status || 'Active').trim().toLowerCase() !== 'active') fail_('INACTIVE_MASTER', 'คลังสินค้านี้ถูกระงับการใช้งาน');
    whCanonicalCache[raw] = wh;
    return wh;
  }
  function resolveActiveProductFast_(pId) {
    const raw = String(pId || '').trim();
    const p = prodById[raw];
    if (!p) fail_('NOT_FOUND', 'ไม่พบข้อมูลสินค้าในระบบ');
    if (String(p.Status || 'Active').trim().toLowerCase() !== 'active') fail_('INACTIVE_MASTER', 'สินค้า ' + (p.SKU || raw) + ' ถูกระงับการใช้งาน');
    return p;
  }

  // Read Transactions header ONCE; only call addMissingHeaders_ if actually missing
  const fgFieldsPresent = items.some(it => it && (it.balanceId || it.itemCode || it.specName || it.customerName || it.soNumber || it.jobNo || it.transferNo));
  let txHeadersFresh = txSheet.getRange(1, 1, 1, Math.max(1, txSheet.getLastColumn())).getValues()[0].map(h => String(h == null ? '' : h).replace(/\uFEFF/g, '').trim());
  const neededTxCols = fgFieldsPresent ? BASE_HEADERS.Transactions : ['RequestId', 'Reason', 'BeforeQty', 'AfterQty', 'LotNo'];
  if (neededTxCols.some(c => txHeadersFresh.indexOf(c) < 0)) {
    addMissingHeaders_(txSheet, neededTxCols);
    txHeadersFresh = txSheet.getRange(1, 1, 1, txSheet.getLastColumn()).getValues()[0].map(h => String(h == null ? '' : h).replace(/\uFEFF/g, '').trim());
  }

  const txLastRow = txSheet.getLastRow();
  const docNoIdx = findHeaderIndex_(txHeadersFresh, ['DocNo']);
  const reqIdx = payload.requestId ? findHeaderIndex_(txHeadersFresh, ['RequestId']) : -1;
  if (txLastRow > 1 && (docNoIdx >= 0 || reqIdx >= 0)) {
    const docLower = docNo.toLowerCase();
    const reqStr = String(payload.requestId || '');
    if (docNoIdx >= 0) {
      const existingDocs = txSheet.getRange(2, docNoIdx + 1, txLastRow - 1, 1).getValues();
      for (let r = 0; r < existingDocs.length; r++) {
        if (String(existingDocs[r][0]).trim().toLowerCase() === docLower) {
          fail_('DUPLICATE_DOCUMENT', 'เลขที่เอกสารนี้ถูกใช้แล้ว');
        }
      }
    }
    if (reqIdx >= 0 && reqStr) {
      const existingReqs = txSheet.getRange(2, reqIdx + 1, txLastRow - 1, 1).getValues();
      for (let r = 0; r < existingReqs.length; r++) {
        if (String(existingReqs[r][0]).trim() === reqStr) {
          fail_('DUPLICATE_REQUEST', 'คำขอนี้ถูกประมวลผลไปแล้ว');
        }
      }
    }
  }

  // Always read fresh live StockBalances ONCE inside LockService
  let balLastRow = balSheet.getLastRow();
  let balLastCol = Math.max(1, balSheet.getLastColumn());
  let balDataFresh = balLastRow > 1
    ? balSheet.getRange(1, 1, balLastRow, balLastCol).getValues()
    : [balSheet.getRange(1, 1, 1, balLastCol).getValues()[0]];
  let headersFresh = balDataFresh[0].map(h => String(h == null ? '' : h).replace(/\uFEFF/g, '').trim());
  const neededBalCols = fgFieldsPresent ? BASE_HEADERS.StockBalances : ['LotNo', 'StockStatus'];
  const missingBalCols = neededBalCols.filter(c => headersFresh.indexOf(c) < 0);
  if (missingBalCols.length > 0) {
    addMissingHeaders_(balSheet, missingBalCols);
    missingBalCols.forEach(c => {
      headersFresh.push(c);
      balDataFresh[0].push(c);
      for (let r = 1; r < balDataFresh.length; r++) balDataFresh[r].push('');
    });
  }

  const tReadEnd = Date.now();
  const sheetReadMs = tReadEnd - tReadStart;
  const tCalcStart = tReadEnd;

  // Build O(1) StockBalances lookup maps ONCE (replaces O(N) linear .find() per item!)
  const balById = Object.create(null);
  const balByStdKey = Object.create(null);
  const balByFgKey = Object.create(null);
  const hBalId = headersFresh.indexOf('BalanceId');
  const hWhId = headersFresh.indexOf('WarehouseId');
  const hProdId = headersFresh.indexOf('ProductId');
  const hLot = headersFresh.indexOf('LotNo');
  const hItemCode = headersFresh.indexOf('ItemCode');
  const hLineId = headersFresh.indexOf('TransferLineId');
  const hJobNo = headersFresh.indexOf('JobNo');

  // Pre-map warehouse aliases to canonical WarehouseId for O(1) key normalization
  const whAliasToCanon = Object.create(null);
  warehousesList.forEach(w => {
    const cid = String(w.WarehouseId);
    getWarehouseAliasTokens_(cid, warehousesList).forEach(tok => { whAliasToCanon[tok] = cid; });
    if (w.Code) getWarehouseAliasTokens_(w.Code, warehousesList).forEach(tok => { whAliasToCanon[tok] = cid; });
  });
  function canonWhFast_(val) {
    const tok = normalizeWhToken_(val);
    return whAliasToCanon[tok] || String(val || '').trim();
  }

  for (let i = 1; i < balDataFresh.length; i++) {
    const row = balDataFresh[i];
    const obj = { _rowIndex: i + 1 };
    for (let c = 0; c < headersFresh.length; c++) obj[headersFresh[c]] = row[c];
    const bId = hBalId >= 0 ? String(row[hBalId] || '').trim() : '';
    const cWh = hWhId >= 0 ? canonWhFast_(row[hWhId]) : '';
    const pId = hProdId >= 0 ? String(row[hProdId] || '').trim() : '';
    const lKey = hLot >= 0 ? String(row[hLot] || '').trim().toUpperCase() : '';
    const icKey = hItemCode >= 0 ? String(row[hItemCode] || '').trim().toUpperCase() : '';
    const lnKey = (hLineId >= 0 && row[hLineId] ? String(row[hLineId]) : (hJobNo >= 0 ? String(row[hJobNo] || '') : '')).trim().toUpperCase();

    if (bId) balById[bId] = obj;
    const stdKey = cWh + '|' + pId + '|' + lKey;
    if (!balByStdKey[stdKey]) balByStdKey[stdKey] = obj;
    if (icKey) {
      const fgKeyExact = cWh + '|' + pId + '|' + lKey + '|' + icKey + '|' + lnKey;
      const fgKeyLoose = cWh + '|' + pId + '|' + lKey + '|' + icKey + '|';
      if (!balByFgKey[fgKeyExact]) balByFgKey[fgKeyExact] = obj;
      if (!balByFgKey[fgKeyLoose]) balByFgKey[fgKeyLoose] = obj;
    }
  }

  const updates = [], inserts = [], txRows = [], pending = {};
  const transferJournalLegs = [];
  const updatedBalancesSummary = [];

  function adjust(wId, pId, delta, lotNo, stockStatusOpt, fgMeta) {
    if (!wId) fail_('INVALID_INPUT', 'กรุณาระบุคลังสินค้า');
    const product = resolveActiveProductFast_(pId);
    const wh = resolveActiveWarehouseFast_(wId);
    const canonicalWhId = String(wh.WarehouseId);
    const normLot = String(lotNo || '').trim();
    const requireLot = String(product.RequireLot || '').trim().toLowerCase() === 'yes' || String(product.RequireLot || '').trim().toLowerCase() === 'true';
    if (requireLot && !normLot) {
      fail_('LOT_REQUIRED', 'สินค้า ' + product.SKU + ' เปิดการคุม LOT กรุณาระบุเลข LOT / Batch ก่อนทำรายการ');
    }
    const meta = fgMeta || {};
    const reqBalanceId = String(meta.balanceId || '').trim();
    const normItemCode = String(meta.itemCode || '').trim();
    const normLineKey = String(meta.transferLineId || meta.jobNo || '').trim();
    const lotKey = normLot.toUpperCase();
    const key = reqBalanceId
      ? ('BAL:' + reqBalanceId)
      : (normItemCode
          ? (canonicalWhId + '|' + pId + '|' + lotKey + '|' + normItemCode.toUpperCase() + '|' + normLineKey.toUpperCase())
          : (canonicalWhId + '|' + pId + '|' + lotKey));
    let current;
    if (Object.prototype.hasOwnProperty.call(pending, key)) {
      current = pending[key].qty;
    } else {
      let bal = null;
      if (reqBalanceId) {
        bal = balById[reqBalanceId] || null;
        if (!bal) fail_('NOT_FOUND', 'ไม่พบรายการสต็อก (BalanceId: ' + reqBalanceId + ') กรุณารีเฟรชและเลือกใหม่');
        if (!sameWarehouseId_(bal.WarehouseId, canonicalWhId, warehousesList) || String(bal.ProductId).trim() !== String(pId).trim()) {
          fail_('INVALID_INPUT', 'รายการสต็อก ' + reqBalanceId + ' ไม่ตรงกับคลังหรือสินค้าที่เลือก');
        }
      } else if (normItemCode) {
        const exactKey = canonicalWhId + '|' + pId + '|' + lotKey + '|' + normItemCode.toUpperCase() + '|' + normLineKey.toUpperCase();
        const looseKey = canonicalWhId + '|' + pId + '|' + lotKey + '|' + normItemCode.toUpperCase() + '|';
        bal = balByFgKey[exactKey] || (!normLineKey ? balByFgKey[looseKey] : null) || null;
      } else {
        bal = balByStdKey[canonicalWhId + '|' + pId + '|' + lotKey] || null;
      }
      if (delta < 0 && bal) {
        const curStatus = String(bal.StockStatus || 'AVAILABLE').trim().toUpperCase();
        if (['HOLD', 'QUARANTINE', 'REJECTED'].indexOf(curStatus) >= 0) {
          fail_('STOCK_STATUS_BLOCKED', 'ไม่สามารถเบิกจ่ายสินค้า ' + product.SKU + (normLot ? ' (LOT: ' + normLot + ')' : '') + ' ได้ เนื่องจากติดสถานะ ' + curStatus);
        }
        const curLinkStatus = String(bal.LinkStatus || '').trim().toUpperCase();
        if (curLinkStatus === 'UNLINKED' && !meta.allowUnlinkedIssue) {
          fail_('FG_SPEC_UNVERIFIED', 'รายการสต็อก ' + (bal.BalanceId || product.SKU) + ' ยังไม่ผ่านการยืนยันสเปกผลิต กรุณาตรวจสอบและเชื่อมสเปกก่อนเบิกจ่าย');
        }
        const reserved = Number(bal.ReservedQty || 0);
        const targetSO = String(meta.targetSO || payload.refDoc || '').trim();
        const allocSO = String(bal.AllocatedSO || '').trim();
        if (reserved > 0 && (!allocSO || targetSO.indexOf(allocSO) < 0)) {
          const avail = Number(bal.Qty || 0) - reserved;
          if (Math.abs(delta) > avail + 0.0001) {
            fail_('STOCK_RESERVED', 'ยอดพร้อมจ่ายไม่เพียงพอ (คงเหลือ ' + Number(bal.Qty || 0) + ', จองไว้ ' + reserved + (allocSO ? ' สำหรับ ' + allocSO : '') + ', พร้อมจ่าย ' + Math.max(0, avail) + ')');
          }
        }
      }
      current = bal && bal.Qty !== '' && bal.Qty !== null && bal.Qty !== undefined ? Number(bal.Qty) : 0;
      if (!Number.isFinite(current)) fail_('DATA_INTEGRITY_ISSUE', 'พบข้อมูลยอดคงเหลือใน StockBalances ที่ไม่ใช่ตัวเลข');
      pending[key] = {
        qty: current,
        bal: bal,
        oldQty: current,
        stockStatus: bal ? String(bal.StockStatus || 'AVAILABLE') : (stockStatusOpt || 'AVAILABLE'),
        fgMeta: meta
      };
    }
    const next = current + delta;
    if (next < 0) fail_('INSUFFICIENT_STOCK', 'ยอดคงเหลือในคลังไม่เพียงพอ (เหลือ ' + current + ' ต้องการตัด ' + Math.abs(delta) + (normLot ? ' | LOT: ' + normLot : '') + ')');
    pending[key].qty = next;
    pending[key].product = product;
    pending[key].warehouse = wh;
    pending[key].lotNo = normLot || (pending[key].bal ? String(pending[key].bal.LotNo || '') : '');
    if (stockStatusOpt) pending[key].stockStatus = String(stockStatusOpt).trim().toUpperCase();
    if (meta && Object.keys(meta).length > 0) pending[key].fgMeta = Object.assign({}, pending[key].fgMeta || {}, meta);
    const effBal = pending[key].bal;
    return {
      beforeQty: current,
      afterQty: next,
      canonicalWhId: canonicalWhId,
      balanceId: effBal ? String(effBal.BalanceId || '') : '',
      itemCode: normItemCode || (effBal ? String(effBal.ItemCode || '') : ''),
      specName: String(meta.specName || (effBal ? effBal.SpecName : '') || ''),
      specDetail: String(meta.specDetail || (effBal ? effBal.SpecDetail : '') || ''),
      customerId: String(meta.customerId || (effBal ? effBal.CustomerId : '') || ''),
      customerName: String(meta.customerName || (effBal ? effBal.CustomerName : '') || ''),
      soNumber: String(meta.soNumber || (effBal ? effBal.SONumber : '') || ''),
      jobNo: String(meta.jobNo || (effBal ? effBal.JobNo : '') || ''),
      transferNo: String(meta.transferNo || (effBal ? effBal.TransferNo : '') || ''),
      transferLineId: String(meta.transferLineId || (effBal ? effBal.TransferLineId : '') || ''),
      weightKg: meta.weightKg !== undefined && meta.weightKg !== '' ? Number(meta.weightKg) : (effBal && effBal.WeightKg !== '' ? Number(effBal.WeightKg) : ''),
      netWeightKg: meta.netWeightKg !== undefined && meta.netWeightKg !== '' ? Number(meta.netWeightKg) : (effBal && effBal.NetWeightKg !== '' ? Number(effBal.NetWeightKg) : ''),
      coreWeightKg: meta.coreWeightKg !== undefined && meta.coreWeightKg !== '' ? Number(meta.coreWeightKg) : (effBal && effBal.CoreWeightKg !== '' ? Number(effBal.CoreWeightKg) : ''),
      grossWeightKg: meta.grossWeightKg !== undefined && meta.grossWeightKg !== '' ? Number(meta.grossWeightKg) : (effBal && effBal.GrossWeightKg !== '' ? Number(effBal.GrossWeightKg) : ''),
      specPackSize: meta.specPackSize !== undefined && meta.specPackSize !== '' ? meta.specPackSize : (effBal && effBal.SpecPackSize !== undefined ? effBal.SpecPackSize : '')
    };
  }

  // Sales Return validation when Receive references an original Issue doc
  const isSalesReturn = type === 'Receive' && (payload.isSalesReturn === true || Boolean(String(payload.returnRefDoc || '').trim()));
  const returnRefDoc = String(payload.returnRefDoc || (isSalesReturn ? refDoc : '') || '').trim();
  if (isSalesReturn) {
    if (!returnRefDoc) fail_('INVALID_INPUT', 'กรุณาระบุเลขที่เอกสารจ่ายเดิม (returnRefDoc) สำหรับรายการรับคืนสินค้า');
    const allTxsRet = getSheetData_('Transactions');
    const origIssueRows = allTxsRet.filter(t => String(t.DocNo || '').trim().toLowerCase() === returnRefDoc.toLowerCase() && String(t.TxType || '') === 'Issue');
    if (!origIssueRows.length) fail_('NOT_FOUND', 'ไม่พบเอกสารจ่ายเดิมเลขที่ ' + returnRefDoc + ' สำหรับอ้างอิงการรับคืน');
    if (origIssueRows.every(t => String(t.Status || '') === 'Cancelled')) fail_('INVALID_STATUS', 'เอกสารจ่ายเดิม ' + returnRefDoc + ' ถูกยกเลิกไปแล้ว ไม่สามารถรับคืนซ้ำได้');
    const priorReturnRows = allTxsRet.filter(t => String(t.RefDoc || '').trim().toLowerCase() === returnRefDoc.toLowerCase() && String(t.TxType || '') === 'Receive' && String(t.Status || 'Completed') !== 'Cancelled');
    const origQtyByKey = Object.create(null);
    origIssueRows.forEach(t => {
      if (String(t.Status || 'Completed') === 'Cancelled') return;
      const k = String(t.ProductId || '').trim() + '|' + String(t.LotNo || '').trim().toUpperCase();
      origQtyByKey[k] = (origQtyByKey[k] || 0) + Math.abs(Number(t.Qty || 0));
    });
    const priorRetByKey = Object.create(null);
    priorReturnRows.forEach(t => {
      const k = String(t.ProductId || '').trim() + '|' + String(t.LotNo || '').trim().toUpperCase();
      priorRetByKey[k] = (priorRetByKey[k] || 0) + Math.abs(Number(t.Qty || 0));
    });
    const curRetByKey = Object.create(null);
    items.forEach(it => {
      const k = String(it.productId || '').trim() + '|' + String(it.lotNo || it.LotNo || payload.lotNo || '').trim().toUpperCase();
      const q = Number(it.qty || 0);
      curRetByKey[k] = (curRetByKey[k] || 0) + q;
      const allowed = Number(origQtyByKey[k] || 0);
      const already = Number(priorRetByKey[k] || 0);
      if (allowed <= 0) fail_('INVALID_INPUT', 'ไม่พบสินค้า/LOT ในเอกสารจ่ายเดิม ' + returnRefDoc + ' สำหรับการรับคืน');
      if (already + curRetByKey[k] > allowed + 0.0001) {
        fail_('INVALID_INPUT', 'จำนวนรับคืนสะสม (' + (already + curRetByKey[k]) + ') เกินกว่ายอดจ่ายเดิม (' + allowed + ') ของเอกสาร ' + returnRefDoc);
      }
    });
  }

  const committedTxSnapshots = [];
  items.forEach(item => {
    const qty = Number(item.qty);
    if (!Number.isFinite(qty) || qty <= 0) fail_('INVALID_INPUT', 'จำนวนสินค้าต้องมากกว่า 0');
    const p = resolveActiveProductFast_(item.productId);
    const lotNo = String(item.lotNo || item.LotNo || payload.lotNo || '').trim();
    const itemStockStatus = String(item.stockStatus || payload.stockStatus || '').trim().toUpperCase();
    const fgMeta = {
      balanceId: String(item.balanceId || item.BalanceId || '').trim(),
      itemCode: String(item.itemCode || item.ItemCode || '').trim(),
      specName: String(item.specName || item.SpecName || item.itemName || '').trim(),
      specDetail: String(item.specDetail || item.SpecDetail || '').trim(),
      fgType: String(item.fgType || item.FgType || '').trim(),
      customerId: String(item.customerId || item.CustomerId || '').trim(),
      customerName: String(item.customerName || item.CustomerName || '').trim(),
      allocationType: String(item.allocationType || item.AllocationType || '').trim(),
      allocatedCustomerId: String(item.allocatedCustomerId || '').trim(),
      allocatedCustomerName: String(item.allocatedCustomerName || '').trim(),
      allocatedSO: String(item.allocatedSO || '').trim(),
      soNumber: String(item.soNumber || item.SONumber || '').trim(),
      jobNo: String(item.jobNo || item.JobNo || '').trim(),
      transferNo: String(item.transferNo || item.TransferNo || '').trim(),
      transferLineId: String(item.transferLineId || item.TransferLineId || '').trim(),
      specPackSize: item.specPackSize !== undefined ? item.specPackSize : '',
      weightKg: item.weightKg !== undefined ? item.weightKg : '',
      netWeightKg: item.netWeightKg !== undefined ? item.netWeightKg : '',
      coreWeightKg: item.coreWeightKg !== undefined ? item.coreWeightKg : '',
      grossWeightKg: item.grossWeightKg !== undefined ? item.grossWeightKg : '',
      linkStatus: String(item.linkStatus || '').trim(),
      targetSO: String(item.targetSO || payload.refDoc || '').trim(),
      allowUnlinkedIssue: item.allowUnlinkedIssue === true
    };
    let snap = { beforeQty: item.beforeQty !== undefined ? item.beforeQty : '', afterQty: item.afterQty !== undefined ? item.afterQty : '' };
    const fromWhCanon = item.fromWarehouse ? String(resolveActiveWarehouseFast_(item.fromWarehouse).WarehouseId) : '';
    const toWhCanon = item.toWarehouse ? String(resolveActiveWarehouseFast_(item.toWarehouse).WarehouseId) : '';

    if (type === 'Receive') {
      snap = adjust(toWhCanon, item.productId, qty, lotNo, itemStockStatus || 'AVAILABLE', fgMeta);
    } else if (type === 'Issue') {
      snap = adjust(fromWhCanon, item.productId, -qty, lotNo, '', fgMeta);
    } else if (type === 'Adjust') {
      if (toWhCanon) snap = adjust(toWhCanon, item.productId, qty, lotNo, itemStockStatus || 'AVAILABLE', fgMeta);
      else if (fromWhCanon) snap = adjust(fromWhCanon, item.productId, -qty, lotNo, '', fgMeta);
      else fail_('INVALID_INPUT', 'กรุณาระบุคลังสินค้าสำหรับรายการปรับปรุงสต็อก');
    } else {
      if (sameWarehouseId_(fromWhCanon, toWhCanon, warehousesList)) fail_('INVALID_INPUT', 'คลังต้นทางและปลายทางต้องไม่ซ้ำกัน');
      const srcSnap = adjust(fromWhCanon, item.productId, -qty, lotNo, '', fgMeta);
      const dstMeta = Object.assign({}, fgMeta, {
        balanceId: '',
        itemCode: srcSnap.itemCode || fgMeta.itemCode,
        specName: srcSnap.specName || fgMeta.specName,
        specDetail: srcSnap.specDetail || fgMeta.specDetail,
        customerId: srcSnap.customerId || fgMeta.customerId,
        customerName: srcSnap.customerName || fgMeta.customerName,
        soNumber: srcSnap.soNumber || fgMeta.soNumber,
        jobNo: srcSnap.jobNo || fgMeta.jobNo,
        transferNo: srcSnap.transferNo || fgMeta.transferNo,
        transferLineId: srcSnap.transferLineId || fgMeta.transferLineId
      });
      snap = adjust(toWhCanon, item.productId, qty, lotNo, itemStockStatus || 'AVAILABLE', dstMeta);
      transferJournalLegs.push({
        productId: item.productId,
        fromWarehouse: fromWhCanon,
        toWarehouse: toWhCanon,
        qty: qty,
        lotNo: lotNo,
        unit: item.unit || p.Unit
      });
    }

    const rowMap = {
      TxId: generateId_('TX'),
      TxType: type,
      DocNo: docNo,
      RefDoc: refDoc,
      Date: date || Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd'),
      ProductId: item.productId,
      FromWarehouse: (type === 'Issue' || type === 'Transfer' || (type === 'Adjust' && fromWhCanon)) ? fromWhCanon : '',
      ToWarehouse: (type === 'Receive' || type === 'Transfer' || (type === 'Adjust' && toWhCanon)) ? toWhCanon : '',
      Qty: qty,
      Unit: item.unit || p.Unit,
      User: user.EmpId,
      Status: 'Completed',
      Note: (lotNo ? '[LOT: ' + lotNo + (snap.itemCode ? ' | ' + snap.itemCode : '') + '] ' : '') + note,
      Timestamp: new Date(),
      RequestId: payload.requestId || '',
      Reason: item.reason || reason || '',
      BeforeQty: item.beforeQty !== undefined ? item.beforeQty : snap.beforeQty,
      AfterQty: item.afterQty !== undefined ? item.afterQty : snap.afterQty,
      LotNo: lotNo,
      BalanceId: snap.balanceId || fgMeta.balanceId || '',
      ItemCode: snap.itemCode || fgMeta.itemCode || '',
      SpecName: snap.specName || fgMeta.specName || '',
      SpecDetail: snap.specDetail || fgMeta.specDetail || '',
      CustomerId: snap.customerId || fgMeta.customerId || '',
      CustomerName: snap.customerName || fgMeta.customerName || '',
      SONumber: snap.soNumber || fgMeta.soNumber || '',
      JobNo: snap.jobNo || fgMeta.jobNo || '',
      TransferNo: snap.transferNo || fgMeta.transferNo || '',
      TransferLineId: snap.transferLineId || fgMeta.transferLineId || '',
      WeightKg: snap.weightKg !== undefined ? snap.weightKg : ''
    };
    txRows.push(txHeadersFresh.map(h => rowMap[h] !== undefined ? rowMap[h] : ''));
    committedTxSnapshots.push({
      rowMap: rowMap,
      product: p,
      snap: snap,
      fgMeta: fgMeta,
      rawItem: item
    });
  });

  Object.keys(pending).forEach(key => {
    const x = pending[key];
    const m = x.fgMeta || {};
    if (x.bal) {
      updates.push({ row: x.bal._rowIndex, qty: x.qty, oldQty: x.oldQty, lotNo: x.lotNo, stockStatus: x.stockStatus, fgMeta: m });
      updatedBalancesSummary.push({ balanceId: String(x.bal.BalanceId || ''), productId: x.product.ProductId, sku: x.product.SKU, warehouseId: x.warehouse.WarehouseId, lotNo: x.lotNo || '', beforeQty: x.oldQty, afterQty: x.qty });
    } else {
      const newBalId = generateId_('BAL');
      updatedBalancesSummary.push({ balanceId: newBalId, productId: x.product.ProductId, sku: x.product.SKU, warehouseId: x.warehouse.WarehouseId, lotNo: x.lotNo || '', beforeQty: 0, afterQty: x.qty });
      inserts.push({
        BalanceId: newBalId,
        ProductId: x.product.ProductId,
        WarehouseId: x.warehouse.WarehouseId,
        Qty: x.qty,
        UpdatedAt: new Date(),
        LotNo: x.lotNo || '',
        CustomerName: m.customerName || '',
        WeightKg: m.weightKg !== undefined && m.weightKg !== '' ? Number(m.weightKg) : '',
        StockStatus: x.stockStatus || 'AVAILABLE',
        ItemCode: m.itemCode || '',
        SpecName: m.specName || '',
        SpecDetail: m.specDetail || '',
        FgType: m.fgType || '',
        CustomerId: m.customerId || '',
        AllocationType: m.allocationType || (m.customerName || m.customerId ? 'CUSTOMER_ORDER' : (m.itemCode ? 'UNSPECIFIED' : '')),
        AllocatedCustomerId: m.allocatedCustomerId || '',
        AllocatedCustomerName: m.allocatedCustomerName || '',
        AllocatedSO: m.allocatedSO || '',
        ReservedQty: 0,
        SONumber: m.soNumber || '',
        JobNo: m.jobNo || '',
        TransferNo: m.transferNo || '',
        TransferLineId: m.transferLineId || '',
        SpecPackSize: m.specPackSize !== undefined && m.specPackSize !== '' ? m.specPackSize : '',
        NetWeightKg: m.netWeightKg !== undefined && m.netWeightKg !== '' ? Number(m.netWeightKg) : '',
        CoreWeightKg: m.coreWeightKg !== undefined && m.coreWeightKg !== '' ? Number(m.coreWeightKg) : '',
        GrossWeightKg: m.grossWeightKg !== undefined && m.grossWeightKg !== '' ? Number(m.grossWeightKg) : '',
        LinkStatus: m.linkStatus || (m.itemCode ? ((m.customerName || m.customerId || m.allocationType === 'CENTRAL_STOCK') ? 'VERIFIED' : 'PARTIAL') : '')
      });
    }
  });

  // Write Transfer crash-recovery checkpoint before mutating StockBalances
  const props = PropertiesService.getScriptProperties();
  const journalKey = type === 'Transfer' ? ('JSV_TX_JOURNAL_' + docNo) : '';
  if (journalKey) {
    try {
      props.setProperty(journalKey, JSON.stringify({
        docNo: docNo,
        user: user.EmpId,
        date: date || Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd'),
        legs: transferJournalLegs,
        state: 'IN_FLIGHT',
        startedAt: new Date().toISOString()
      }));
    } catch (e) {}
  }

  const validateCalcMs = Date.now() - tCalcStart;
  const tWriteStart = Date.now();
  const originalBalSnapshot = balDataFresh.slice(1).map(r => r.slice());
  let insertedStartRow = null, insertedCount = 0, txStartRow = null, committed = false;
  let pendingCostingPush = null;
  let sheetWriteMs = 0;

  try {
    const now = new Date();
    const qtyCol = headersFresh.indexOf('Qty');
    const updatedCol = headersFresh.indexOf('UpdatedAt');
    const lotCol = headersFresh.indexOf('LotNo');
    const statusCol = headersFresh.indexOf('StockStatus');

    // Update only changed rows for small batches to avoid rewriting 10,000-row StockBalances
    if (updates.length > 0 && balDataFresh.length > 1) {
      updates.forEach(x => {
        const arrIdx = x.row - 1;
        if (qtyCol >= 0) balDataFresh[arrIdx][qtyCol] = x.qty;
        if (updatedCol >= 0) balDataFresh[arrIdx][updatedCol] = now;
        if (lotCol >= 0 && x.lotNo) balDataFresh[arrIdx][lotCol] = x.lotNo;
        if (statusCol >= 0 && x.stockStatus) balDataFresh[arrIdx][statusCol] = x.stockStatus;
        const m = x.fgMeta || {};
        const setIfEmpty = (colName, val) => {
          const ci = headersFresh.indexOf(colName);
          if (ci >= 0 && val !== undefined && val !== '' && !balDataFresh[arrIdx][ci]) balDataFresh[arrIdx][ci] = val;
        };
        setIfEmpty('ItemCode', m.itemCode);
        setIfEmpty('SpecName', m.specName);
        setIfEmpty('SpecDetail', m.specDetail);
        setIfEmpty('FgType', m.fgType);
        setIfEmpty('CustomerId', m.customerId);
        setIfEmpty('CustomerName', m.customerName);
        setIfEmpty('SONumber', m.soNumber);
        setIfEmpty('JobNo', m.jobNo);
        setIfEmpty('TransferNo', m.transferNo);
        setIfEmpty('TransferLineId', m.transferLineId);
        setIfEmpty('SpecPackSize', m.specPackSize);
        setIfEmpty('WeightKg', m.weightKg);
        setIfEmpty('NetWeightKg', m.netWeightKg);
        setIfEmpty('CoreWeightKg', m.coreWeightKg);
        setIfEmpty('GrossWeightKg', m.grossWeightKg);
        setIfEmpty('AllocationType', m.allocationType);
        setIfEmpty('LinkStatus', m.linkStatus);
      });
      if (updates.length <= 50) {
        updates.forEach(x => {
          balSheet.getRange(x.row, 1, 1, headersFresh.length).setValues([balDataFresh[x.row - 1]]);
        });
      } else {
        balSheet.getRange(2, 1, balDataFresh.length - 1, headersFresh.length).setValues(balDataFresh.slice(1));
      }
    }

    // Batch insert new balance rows -> single setValues() call
    if (inserts.length > 0) {
      const insValues = inserts.map(ins => headersFresh.map(h => ins[h] !== undefined && ins[h] !== null ? ins[h] : ''));
      insertedStartRow = Math.max(balSheet.getLastRow() + 1, 2);
      insertedCount = insValues.length;
      balSheet.getRange(insertedStartRow, 1, insertedCount, headersFresh.length).setValues(insValues);
    }

    // Batch append transaction ledger rows -> single setValues() call
    txStartRow = Math.max(txSheet.getLastRow() + 1, 2);
    if (txRows.length > 0) {
      txSheet.getRange(txStartRow, 1, txRows.length, txHeadersFresh.length).setValues(txRows);
    }

    SpreadsheetApp.flush();
    sheetWriteMs = Date.now() - tWriteStart;
    if (journalKey) {
      try { props.deleteProperty(journalKey); } catch (e) {}
    }

    if (!payload.deferPostLogs) {
      logAudit_(user.EmpId, type, { docNo: docNo, items: items.length, requestId: payload.requestId || '' });
      appendNotification_(`บันทึกรายการ ${type} เลขที่ ${docNo} (${items.length} รายการ) โดย ${user.EmpId}`, 'Info', 'ALL', `ธุรกรรมคลังสินค้า (${type})`, 'TRANSACTION', docNo);
    }

    if (!payload.skipAutoCostingPush && (type === 'Issue' || isSalesReturn)) {
      const builtEvents = buildCostingBridgeEventsFromSnapshots_({
        type: type,
        isSalesReturn: isSalesReturn,
        returnRefDoc: returnRefDoc,
        docNo: docNo,
        refDoc: refDoc,
        date: date || Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd'),
        issuedBy: user.Name || user.EmpId,
        reason: reason || '',
        note: note || '',
        requestId: payload.requestId || docNo,
        snapshots: committedTxSnapshots,
        warehousesList: warehousesList
      });
      if (builtEvents.length > 0) {
        pendingCostingPush = [];
        builtEvents.forEach(ev => {
          const enq = enqueueCostingBridgeEvent_(ev);
          if (enq && enq.queueId) {
            pendingCostingPush.push({
              queueId: enq.queueId,
              eventId: enq.eventId,
              eventType: ev.eventType,
              status: enq.status
            });
          }
        });
      }
    }
    committed = true;
  } catch (e) {
    try {
      if (updates.length > 0 && originalBalSnapshot.length > 0) {
        if (updates.length <= 50) {
          updates.forEach(x => {
            const snapRow = originalBalSnapshot[x.row - 2];
            if (snapRow) balSheet.getRange(x.row, 1, 1, headersFresh.length).setValues([snapRow]);
          });
        } else {
          balSheet.getRange(2, 1, originalBalSnapshot.length, headersFresh.length).setValues(originalBalSnapshot);
        }
      }
      if (insertedStartRow !== null && insertedCount > 0 && insertedStartRow <= balSheet.getLastRow()) {
        const delCount = Math.min(insertedCount, balSheet.getLastRow() - insertedStartRow + 1);
        if (delCount > 0) balSheet.deleteRows(insertedStartRow, delCount);
      }
      if (txStartRow !== null && txRows.length > 0 && txStartRow <= txSheet.getLastRow()) {
        const available = Math.min(txRows.length, txSheet.getLastRow() - txStartRow + 1);
        if (available > 0) txSheet.deleteRows(txStartRow, available);
      }
      SpreadsheetApp.flush();
      if (journalKey) {
        try { props.deleteProperty(journalKey); } catch (je) {}
      }
    } catch (rollbackErr) {
      logAudit_(user.EmpId, 'ROLLBACK_FAILED', { docNo: docNo, error: String(rollbackErr) });
    }
    throw e;
  }
  if (!committed) fail_('SYSTEM_ERROR', 'ไม่สามารถบันทึก Transaction ได้');
  invalidateHotReadCaches_();
  return {
    message: `บันทึกรายการ ${type} เลขที่ ${docNo} เรียบร้อยแล้ว`,
    data: {
      docNo: docNo,
      txCount: txRows.length,
      updatedBalances: updatedBalancesSummary,
      timings: { sheetReadMs: sheetReadMs, validateCalcMs: validateCalcMs, sheetWriteMs: sheetWriteMs }
    },
    pendingCostingPush: pendingCostingPush,
    postLogs: { empId: user.EmpId, type: type, docNo: docNo, itemCount: items.length, requestId: payload.requestId || '' }
  };
}

function recoverIncompleteTransfers_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const props = PropertiesService.getScriptProperties();
    const allProps = props.getProperties();
    const allTxs = getSheetData_('Transactions');
    const incomplete = [];
    const cleaned = [];

    Object.keys(allProps).forEach(k => {
      if (k.indexOf('JSV_TX_JOURNAL_') !== 0) return;
      let rec = null;
      try { rec = JSON.parse(allProps[k]); } catch (e) {}
      if (!rec || !rec.docNo) {
        props.deleteProperty(k);
        return;
      }
      const docExists = allTxs.some(t => String(t.DocNo || '').trim().toLowerCase() === String(rec.docNo).trim().toLowerCase());
      if (docExists) {
        props.deleteProperty(k);
        cleaned.push(rec.docNo);
      } else {
        incomplete.push({
          docNo: rec.docNo,
          startedAt: rec.startedAt,
          legsCount: (rec.legs || []).length,
          status: 'NEEDS_MANUAL_VERIFY'
        });
      }
    });

    logAudit_(ctx.user.EmpId, 'Recover Incomplete Transfers', { cleaned: cleaned, incomplete: incomplete });
    const msg = incomplete.length > 0
      ? `พบรายการโอนย้ายค้าง ${incomplete.length} รายการที่ต้องตรวจสอบด้วยมือ (ระบบไม่แก้ยอดอัตโนมัติ) และเคลียร์ Journal ที่บันทึกครบแล้ว ${cleaned.length} รายการ`
      : `ตรวจสอบแล้วไม่พบรายการโอนย้ายค้าง (เคลียร์ Journal ที่บันทึกครบแล้ว ${cleaned.length} รายการ)`;
    return okResponse_(msg, {
      mode: incomplete.length > 0 ? 'MANUAL_VERIFY_REQUIRED' : 'CLEAN',
      cleanedCompletedCount: cleaned.length,
      incompleteFoundCount: incomplete.length,
      incompleteItems: incomplete
    });
  } finally {
    lock.releaseLock();
  }
}

function processTransaction_(payload,ctx) {
  const tTotalStart = Date.now();
  const requestId = ctx.requestId || payload.requestId || '';
  const action = 'processTransaction';
  const lock = LockService.getScriptLock();
  const tLockStart = Date.now();
  lock.waitLock(15000);
  const lockWaitMs = Date.now() - tLockStart;
  let result = null;
  try {
    if (requestId) {
      const prev = checkIdempotency_(requestId, action);
      if (prev) {
        if (prev.cachedResult && prev.cachedResult !== '1') {
          try {
            const parsed = JSON.parse(prev.cachedResult);
            return okResponse_('รายการนี้ถูกบันทึกสำเร็จแล้ว (Idempotent)', parsed);
          } catch (e) {}
        }
        fail_('DUPLICATE_REQUEST', 'คำขอนี้ถูกประมวลผลไปแล้ว');
      }
    }
    payload.requestId = requestId;
    payload.deferPostLogs = true;
    result = processTransactionCore_(payload, ctx.user);
    markIdempotency_(requestId, action, ctx.user.EmpId, result.data);
  } finally { lock.releaseLock(); }

  // Execute non-critical audit/notification & external bridge AFTER releasing ScriptLock
  if (result && result.postLogs) {
    try {
      const pl = result.postLogs;
      logAudit_(pl.empId, pl.type, { docNo: pl.docNo, items: pl.itemCount, requestId: pl.requestId });
      appendNotification_(`บันทึกรายการ ${pl.type} เลขที่ ${pl.docNo} (${pl.itemCount} รายการ) โดย ${pl.empId}`, 'Info', 'ALL', `ธุรกรรมคลังสินค้า (${pl.type})`, 'TRANSACTION', pl.docNo);
    } catch (logErr) {}
  }

  let externalSyncMs = 0;
  let costingSyncStatus = '';
  const costingEvents = [];
  if (result && Array.isArray(result.pendingCostingPush) && result.pendingCostingPush.length > 0) {
    const tExtStart = Date.now();
    result.pendingCostingPush.forEach(evInfo => {
      try {
        const cRes = dispatchCostingOutboundQueueItem_(evInfo.queueId, { actor: ctx.user.EmpId });
        costingEvents.push({
          queueId: evInfo.queueId,
          eventId: evInfo.eventId,
          eventType: evInfo.eventType,
          status: (cRes && cRes.status) || evInfo.status || 'QUEUED',
          costingReceiptId: (cRes && cRes.costingReceiptId) || '',
          processingStatus: (cRes && cRes.processingStatus) || '',
          message: (cRes && cRes.message) || ''
        });
      } catch (pushErr) {
        costingEvents.push({
          queueId: evInfo.queueId,
          eventId: evInfo.eventId,
          eventType: evInfo.eventType,
          status: 'ERROR',
          message: friendlyError_(pushErr)
        });
        console.error('Post-lock costing push failed: ' + friendlyError_(pushErr));
      }
    });
    const allSent = costingEvents.every(e => e.status === 'SENT');
    const allStaged = costingEvents.every(e => e.status === 'STAGING_SKIPPED' || e.status === 'STAGING_LOCAL');
    costingSyncStatus = allSent ? 'SENT' : (allStaged ? 'STAGING_LOCAL' : 'PENDING_RETRY');
    externalSyncMs = Date.now() - tExtStart;
  }

  const coreTimings = (result && result.data && result.data.timings) || {};
  const timings = {
    requestId: requestId,
    lockWaitMs: lockWaitMs,
    sheetReadMs: Number(coreTimings.sheetReadMs || 0),
    validateCalcMs: Number(coreTimings.validateCalcMs || 0),
    sheetWriteMs: Number(coreTimings.sheetWriteMs || 0),
    externalSyncMs: externalSyncMs,
    totalServerMs: Date.now() - tTotalStart
  };
  return okResponse_(result.message, Object.assign({}, result.data || {}, {
    costingSyncStatus: costingSyncStatus,
    costingEvents: costingEvents,
    timings: timings
  }));
}

// =========================================================================
// STOCK COUNT & ADJUSTMENT
// =========================================================================
function submitStockCount_(data,ctx) {
  const lock=LockService.getScriptLock(); lock.waitLock(10000);
  try {
    uniqueBalanceRows_();
    const reqId=ctx.requestId||(data&&data.requestId)||'';
    if(checkIdempotency_(reqId,'submitStockCount')) fail_('DUPLICATE_REQUEST','คำขอนี้ถูกประมวลผลไปแล้ว');
    const scSheet = getActiveSs_().getSheetByName('StockCounts');
    addMissingHeaders_(scSheet, ['CountRoundId','CycleType','CountDate','ApprovedAt','ApprovalNote','ReviewNote','Unit','ExpressQty','LotNo']);

    const warehousesList = getCachedWarehouses_();
    const product=ensureActiveProduct_(data.ProductId), wh=ensureActiveWarehouse_(data.WarehouseId), actual=Number(data.ActualQty);
    if(!Number.isFinite(actual)||actual<0) fail_('INVALID_INPUT','จำนวนตรวจนับต้องเป็นตัวเลขและไม่ติดลบ');
    const existingPending=getSheetData_('StockCounts').find(c=>String(c.Status)==='Pending'&&sameWarehouseId_(c.WarehouseId,wh.WarehouseId,warehousesList)&&String(c.ProductId)===String(product.ProductId));
    if(existingPending) fail_('DUPLICATE_COUNT','มีรายการตรวจนับของสินค้านี้ในคลังเดียวกันรออนุมัติอยู่แล้ว ('+existingPending.CountId+')');
    const balances=getSheetData_('StockBalances'), sys=balances.filter(b=>sameWarehouseId_(b.WarehouseId,wh.WarehouseId,warehousesList)&&String(b.ProductId)===String(product.ProductId)).reduce((s,b)=>s+Number(b.Qty||0),0);
    const expressQty = (data.ExpressQty !== '' && data.ExpressQty !== undefined && data.ExpressQty !== null) ? Number(data.ExpressQty) : '';
    const rec={
      CountId:generateId_('CNT'),
      CountRoundId:String(data.CountRoundId||''),
      CycleType:String(data.CycleType||'Monthly'),
      CountDate:String(data.CountDate||Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd')),
      WarehouseId:wh.WarehouseId,
      ProductId:product.ProductId,
      SystemQty:sys,
      ExpressQty:Number.isFinite(expressQty)?expressQty:'',
      ActualQty:actual,
      Diff:actual-sys,
      Unit:String(data.Unit||product.Unit||'ชิ้น'),
      Counter:ctx.user.EmpId,
      Approver:'',
      Status:'Pending',
      ApprovedAt:'',
      ApprovalNote:'',
      ReviewNote:'',
      Note:String(data.Note||''),
      LotNo:String(data.LotNo||''),
      Timestamp:new Date()
    };
    appendSheetData_('StockCounts',rec);
    logAudit_(ctx.user.EmpId,'Submit Count',rec.CountId);
    appendNotification_(`ส่งผลตรวจนับสต็อก ${rec.CountId} (${product.SKU}) ยอดระบบ ${sys} นับจริง ${actual} รออนุมัติ`, 'Info', 'Manager', 'ส่งผลตรวจนับสต็อก', 'COUNT', rec.CountId);
    try {
      if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendStockCountSubmitted === 'function') {
        JSV_NOTIFY.sendStockCountSubmitted({
          eventType: 'SUBMIT',
          countId: rec.CountId,
          cycleType: rec.CycleType,
          warehouseId: wh.WarehouseId,
          warehouseName: wh.WarehouseName || wh.Name || wh.WarehouseId,
          sku: product.SKU,
          productName: product.Name,
          unit: rec.Unit,
          systemQty: sys,
          actualQty: actual,
          diff: rec.Diff,
          expressQty: rec.ExpressQty,
          note: rec.Note,
          actor: ctx.user.Name || ctx.user.EmpId
        });
      }
    } catch (_eTgCnt) {}
    markIdempotency_(reqId,'submitStockCount',ctx.user.EmpId);
    return okResponse_('บันทึกผลการตรวจนับและส่งรออนุมัติเรียบร้อย',{countId:rec.CountId,counts:getRecentSheetData_('StockCounts', 200)});
  } finally { lock.releaseLock(); }
}

function approveStockCount_(payload,ctx) {
  const lock=LockService.getScriptLock(); lock.waitLock(10000);
  try {
    uniqueBalanceRows_();
    const countId=String(payload.countId||''); if(!countId)fail_('INVALID_INPUT','ไม่พบเลขที่ใบตรวจนับ');
    if(checkIdempotency_(ctx.requestId||payload.requestId,'approveStockCount'))fail_('DUPLICATE_REQUEST','คำขอนี้ถูกประมวลผลไปแล้ว');
    const warehousesList = getCachedWarehouses_();
    const rec=getSheetData_('StockCounts').find(c=>String(c.CountId)===countId); if(!rec||rec.Status!=='Pending')fail_('INVALID_STATUS','ไม่พบรายการตรวจนับ หรือรายการถูกอนุมัติไปแล้ว');
    const product=ensureActiveProduct_(rec.ProductId);
    const wh=ensureActiveWarehouse_(rec.WarehouseId);
    const current=getSheetData_('StockBalances').filter(b=>sameWarehouseId_(b.WarehouseId,wh.WarehouseId,warehousesList)&&String(b.ProductId)===String(rec.ProductId)).reduce((s,b)=>s+Number(b.Qty||0),0);
    const snapshot=Number(rec.SystemQty), actual=Number(rec.ActualQty);
    if(current!==snapshot) fail_('CONFLICT','ยอดสต็อกเปลี่ยนแปลงหลังจากตรวจนับ ต้องตรวจนับใหม่ก่อนอนุมัติ');
    const diff=actual-snapshot;
    const approvalNote = String(payload.note || 'อนุมัติปรับยอดตามใบตรวจนับสต็อก');
    if(diff!==0) {
      processTransactionCore_({
        type:diff>0?'Receive':'Issue',
        docNo:'ADJ-'+countId,
        refDoc:countId,
        date:Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd'),
        reason:'ปรับยอดจากการตรวจนับ',
        note:'ปรับปรุงยอดตามใบตรวจนับสต็อก ('+countId+')',
        items:[{
          productId:rec.ProductId,
          fromWarehouse:diff<0?wh.WarehouseId:'',
          toWarehouse:diff>0?wh.WarehouseId:'',
          qty:Math.abs(diff),
          unit:product.Unit||'ชิ้น',
          reason:'ปรับยอดจากการตรวจนับ',
          beforeQty:snapshot,
          afterQty:actual
        }]
      },ctx.user);
    }
    const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    updateSheetData_('StockCounts','CountId',countId,{Status:'Approved',Approver:ctx.user.EmpId,ApprovedAt:nowStr,ApprovalNote:approvalNote,ReviewNote:approvalNote});
    logAudit_(ctx.user.EmpId,'Approve Count',{countId:countId,warehouseId:wh.WarehouseId,productId:rec.ProductId,systemQty:snapshot,actualQty:actual,diff:diff,status:'Approved'});
    appendNotification_(`อนุมัติใบตรวจนับ ${countId} (${product.SKU}) ปรับสต็อกจาก ${snapshot} เป็น ${actual}`, 'Success', 'ALL', 'อนุมัติผลตรวจนับสต็อก', 'COUNT', countId);
    try {
      if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendStockCountSubmitted === 'function') {
        JSV_NOTIFY.sendStockCountSubmitted({
          eventType: 'APPROVE',
          countId: countId,
          cycleType: rec.CycleType || 'Cycle Count',
          warehouseId: wh.WarehouseId,
          warehouseName: wh.WarehouseName || wh.Name || wh.WarehouseId,
          sku: product.SKU,
          productName: product.Name,
          unit: rec.Unit || product.Unit || 'ชิ้น',
          systemQty: snapshot,
          actualQty: actual,
          diff: diff,
          expressQty: rec.ExpressQty,
          note: approvalNote,
          actor: ctx.user.Name || ctx.user.EmpId
        });
      }
    } catch (_eTgCntAppr) {}
    markIdempotency_(ctx.requestId||payload.requestId,'approveStockCount',ctx.user.EmpId);
    
    return okResponse_('อนุมัติผลตรวจนับและปรับยอดสต็อกเรียบร้อย',{
      countId:countId,
      counts:getRecentSheetData_('StockCounts', 200)
    });
  } finally { lock.releaseLock(); }
}

function rejectStockCount_(payload,ctx) {
  const lock=LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const countId=String(payload.countId||'').trim();
    const reason=String(payload.reason||payload.note||'').trim();
    if(!countId) fail_('INVALID_INPUT','ไม่พบเลขที่ใบตรวจนับ');
    if(!reason) fail_('INVALID_INPUT','กรุณาระบุเหตุผลที่ไม่อนุมัติ');
    const reqId=ctx.requestId||payload.requestId||'';
    if(checkIdempotency_(reqId,'rejectStockCount')) fail_('DUPLICATE_REQUEST','คำขอนี้ถูกประมวลผลไปแล้ว');
    const rec=getSheetData_('StockCounts').find(c=>String(c.CountId)===countId);
    if(!rec||String(rec.Status)!=='Pending') fail_('INVALID_STATUS','ไม่พบรายการตรวจนับที่รออนุมัติ');
    const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    updateSheetData_('StockCounts','CountId',countId,{Status:'Rejected',Approver:ctx.user.EmpId,ApprovedAt:nowStr,ApprovalNote:reason,ReviewNote:reason});
    logAudit_(ctx.user.EmpId,'Reject Count',{countId:countId,warehouseId:rec.WarehouseId,productId:rec.ProductId,reason:reason,status:'Rejected'});
    appendNotification_(`ไม่อนุมัติใบตรวจนับ ${countId} เหตุผล: ${reason}`, 'Warning', rec.Counter || 'ALL', 'ไม่อนุมัติผลตรวจนับ', 'COUNT', countId);
    markIdempotency_(reqId,'rejectStockCount',ctx.user.EmpId);
    return okResponse_('ไม่อนุมัติผลตรวจนับและบันทึกเหตุผลแล้ว',{countId:countId,counts:getRecentSheetData_('StockCounts', 200)});
  } finally { lock.releaseLock(); }
}

function adjustStock_(payload,ctx) {
  const lock=LockService.getScriptLock(); lock.waitLock(10000);
  try {
    uniqueBalanceRows_();
    const reqId=ctx.requestId||payload.requestId||'';
    if(checkIdempotency_(reqId,'adjustStock')) fail_('DUPLICATE_REQUEST','คำขอนี้ถูกประมวลผลไปแล้ว');
    const warehousesList = getCachedWarehouses_();
    const product=ensureActiveProduct_(String(payload.productId||''));
    const warehouse=ensureActiveWarehouse_(String(payload.warehouseId||''));
    const reason=String(payload.reason||'').trim();
    const category=String(payload.category||'').trim();
    const allowed=['เพิ่ม Stock','ลด Stock','แก้ไข Stock','สินค้าเสียหาย','สูญหาย','หมดอายุ','คืนสินค้า','ปรับยอดจากการตรวจนับ'];
    if(!allowed.includes(category)) fail_('INVALID_INPUT','ประเภทการปรับสต็อกไม่ถูกต้อง');
    if(!reason) fail_('INVALID_INPUT','กรุณาระบุเหตุผลการปรับสต็อก');
    const value=Number(payload.quantity);
    if(!Number.isFinite(value)||value<0) fail_('INVALID_INPUT','จำนวนต้องเป็นตัวเลขไม่ติดลบ');
    const balances=getSheetData_('StockBalances');
    const before=balances.filter(b=>sameWarehouseId_(b.WarehouseId,warehouse.WarehouseId,warehousesList)&&String(b.ProductId)===String(product.ProductId)).reduce((s,b)=>s+Number(b.Qty||0),0);
    if(!Number.isFinite(before)) fail_('DATA_INTEGRITY_ISSUE','ยอดสต็อกปัจจุบันไม่ใช่ตัวเลข');
    let after=value;
    if(category==='เพิ่ม Stock'||category==='คืนสินค้า') after=before+value;
    else if(category==='ลด Stock'||category==='สินค้าเสียหาย'||category==='สูญหาย'||category==='หมดอายุ'||category==='ปรับยอดจากการตรวจนับ') after=before-value;
    if(after<0) fail_('INSUFFICIENT_STOCK','ยอดคงเหลือไม่เพียงพอ การปรับนี้จะทำให้สต็อกติดลบ');
    const delta=after-before;
    if(delta!==0) {
      const docNo='ADJ-'+Utilities.getUuid().replace(/-/g,'').substring(0,12).toUpperCase();
      const txPayload={
        type:delta>0?'Receive':'Issue',
        docNo:docNo,
        refDoc:String(payload.reference||''),
        date:Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd'),
        reason:category + ' - ' + reason,
        note:'Stock Adjustment | '+category+' | '+reason,
        requestId:reqId,
        items:[{
          productId:product.ProductId,
          fromWarehouse:delta<0?warehouse.WarehouseId:'',
          toWarehouse:delta>0?warehouse.WarehouseId:'',
          qty:Math.abs(delta),
          unit:product.Unit||'ชิ้น',
          reason:category+': '+reason,
          beforeQty:before,
          afterQty:after
        }]
      };
      processTransactionCore_(txPayload,ctx.user);
    }
    const details={category:category,reason:reason,productId:product.ProductId,warehouseId:warehouse.WarehouseId,before:before,after:after,quantity:Math.abs(delta),reference:String(payload.reference||''),requestId:reqId};
    logAudit_(ctx.user.EmpId,'Stock Adjustment',details);
    appendNotification_(`ปรับปรุงสต็อก ${product.SKU} (${category}): ${before} ➔ ${after} ${product.Unit || ''} โดย ${ctx.user.EmpId}`, 'Info', 'ALL', 'ปรับปรุงสต็อก', 'ADJUST', product.ProductId);
    markIdempotency_(reqId,'adjustStock',ctx.user.EmpId);
    return okResponse_('ปรับปรุงสต็อกและบันทึก Audit Log เรียบร้อย',{details:details});
  } finally { lock.releaseLock(); }
}

// =========================================================================
// ENTERPRISE STOCK CARD ENGINE
// =========================================================================
function getStockCardData_(payload, ctx) {
  const productId = String(payload.productId || '').trim();
  if (!productId) fail_('INVALID_INPUT', 'กรุณาระบุรหัสสินค้าที่ต้องการเรียกดู Stock Card');
  
  const warehouseId = String(payload.warehouseId || '').trim();
  const startDate = String(payload.startDate || '').trim() || '1970-01-01';
  const endDate = String(payload.endDate || '').trim() || '2099-12-31';
  const txTypeFilter = String(payload.txType || '').trim();

  const products = getCachedProductCatalog_();
  const warehouses = getCachedWarehouses_();
  const product = products.find(p => String(p.ProductId) === productId);
  if (!product) fail_('NOT_FOUND', 'ไม่พบข้อมูลสินค้ารหัส ' + productId);

  const warehouseMap = {};
  warehouses.forEach(w => {
    warehouseMap[String(w.WarehouseId)] = w.Name;
    if (w.Code) warehouseMap[String(w.Code)] = w.Name;
  });

  const warehouseObj = warehouseId ? resolveCanonicalWarehouse_(warehouseId, warehouses) : null;
  const warehouseName = warehouseObj ? warehouseObj.Name : 'ทุกคลังสินค้า (รวมทั้งองค์กร)';

  const allTxs = getSheetData_('Transactions');
  const productTxs = allTxs.filter(t => String(t.ProductId) === productId);

  function getEffectiveDate(t) {
    const raw = String(t.Date || t.Timestamp || '').trim();
    return raw.substring(0, 10);
  }

  productTxs.sort((a, b) => {
    const da = getEffectiveDate(a), db = getEffectiveDate(b);
    if (da !== db) return da.localeCompare(db);
    const tsa = String(a.Timestamp || ''), tsb = String(b.Timestamp || '');
    if (tsa !== tsb) return tsa.localeCompare(tsb);
    return String(a.TxId || '').localeCompare(String(b.TxId || ''));
  });

  function parseTxEffect(t, targetWh) {
    const rawQty = Number(t.Qty || 0);
    const absQty = Math.abs(rawQty);
    const type = String(t.TxType || '').trim();
    const typeLower = type.toLowerCase();
    const fromWh = String(t.FromWarehouse || '').trim();
    const toWh = String(t.ToWarehouse || '').trim();

    let inQty = 0, outQty = 0, adjQty = 0, affects = false;

    if (targetWh) {
      const matchFrom = sameWarehouseId_(fromWh, targetWh, warehouses);
      const matchTo = sameWarehouseId_(toWh, targetWh, warehouses);
      affects = (matchFrom || matchTo);
      if (!affects) return { affects: false, delta: 0, inQty: 0, outQty: 0, adjQty: 0 };

      if (matchFrom && matchTo) {
        return { affects: true, delta: 0, inQty: 0, outQty: 0, adjQty: 0, isIntra: true };
      }

      if (typeLower === 'receive' || typeLower === 'initial' || typeLower === 'initial_import') {
        inQty = absQty;
      } else if (typeLower === 'issue') {
        outQty = absQty;
      } else if (typeLower === 'transfer') {
        if (matchTo) inQty = absQty;
        else if (matchFrom) outQty = absQty;
      } else if (typeLower === 'adjust') {
        if (rawQty < 0) adjQty = rawQty;
        else if (matchFrom && !toWh) adjQty = -absQty;
        else adjQty = absQty;
      } else {
        if (matchTo) inQty = absQty;
        else if (matchFrom) outQty = absQty;
      }
    } else {
      affects = true;
      if (typeLower === 'receive' || typeLower === 'initial' || typeLower === 'initial_import') {
        inQty = absQty;
      } else if (typeLower === 'issue') {
        outQty = absQty;
      } else if (typeLower === 'transfer') {
        inQty = 0; outQty = 0;
      } else if (typeLower === 'adjust') {
        adjQty = rawQty;
      } else {
        if (toWh && !fromWh) inQty = absQty;
        else if (fromWh && !toWh) outQty = absQty;
      }
    }

    const delta = inQty - outQty + adjQty;
    return { affects: affects, delta: delta, inQty: inQty, outQty: outQty, adjQty: adjQty };
  }

  let beginningBalance = 0;
  productTxs.forEach(t => {
    const d = getEffectiveDate(t);
    if (d < startDate) {
      const effect = parseTxEffect(t, warehouseId);
      if (effect.affects) beginningBalance += effect.delta;
    }
  });

  let runningBalance = beginningBalance;
  let totalIn = 0, totalOut = 0, totalAdjust = 0;
  const periodRows = [];

  productTxs.forEach(t => {
    const d = getEffectiveDate(t);
    if (d >= startDate && d <= endDate) {
      const effect = parseTxEffect(t, warehouseId);
      if (!effect.affects) return;

      runningBalance += effect.delta;
      totalIn += effect.inQty;
      totalOut += effect.outQty;
      totalAdjust += effect.adjQty;

      if (txTypeFilter && String(t.TxType).toLowerCase() !== txTypeFilter.toLowerCase()) return;

      let whDisplay = '-';
      const fromName = warehouseMap[t.FromWarehouse] || t.FromWarehouse || '';
      const toName = warehouseMap[t.ToWarehouse] || t.ToWarehouse || '';
      if (fromName && toName) whDisplay = fromName + ' -> ' + toName;
      else if (toName) whDisplay = toName;
      else if (fromName) whDisplay = fromName;

      let typeLabel = t.TxType;
      if (t.TxType === 'Receive') typeLabel = 'รับสินค้าเข้า';
      else if (t.TxType === 'Issue') typeLabel = 'เบิกจ่ายออก';
      else if (t.TxType === 'Transfer') typeLabel = 'โอนย้ายคลัง';
      else if (t.TxType === 'Adjust') typeLabel = 'ปรับปรุงสต็อก';

      const scShort = formatStretchFilmShortName_({
        ItemCode: t.ItemCode || '',
        Category: product.Category || '',
        SpecName: t.SpecName || '',
        MasterName: product.Name || '',
        SpecDetail: t.SpecDetail || '',
        Qty: Math.abs(Number(t.Qty || 0)),
        Unit: t.Unit || product.Unit || 'ม้วน',
        WeightKg: t.WeightKg
      });
      periodRows.push({
        txId: t.TxId,
        date: d,
        timestamp: String(t.Timestamp || d),
        docNo: t.DocNo || '-',
        refDoc: t.RefDoc || '-',
        txType: t.TxType,
        txTypeLabel: typeLabel,
        fromWarehouse: t.FromWarehouse || '',
        toWarehouse: t.ToWarehouse || '',
        warehouseDisplay: whDisplay,
        lotNo: t.LotNo || '',
        balanceId: t.BalanceId || '',
        itemCode: t.ItemCode || '',
        specName: t.SpecName || '',
        displayName: scShort.displayName,
        missingSpecFields: scShort.missingSpecFields,
        specDetail: t.SpecDetail || '',
        customerId: t.CustomerId || '',
        customerName: t.CustomerName || '',
        soNumber: t.SONumber || '',
        jobNo: t.JobNo || '',
        transferNo: t.TransferNo || '',
        weightKg: t.WeightKg !== undefined && t.WeightKg !== '' ? Number(t.WeightKg) : '',
        inQty: effect.inQty,
        outQty: effect.outQty,
        adjQty: effect.adjQty,
        runningBalance: Math.round(runningBalance * 1000) / 1000,
        unit: t.Unit || product.Unit || 'ชิ้น',
        user: t.User || t.CreatedBy || '-',
        note: t.Note || ''
      });
    }
  });

  const endingBalance = Math.round((beginningBalance + totalIn - totalOut + totalAdjust) * 1000) / 1000;

  return okResponse_('โหลดข้อมูล Stock Card สำเร็จ', {
    product: {
      productId: product.ProductId,
      sku: product.SKU,
      name: product.Name,
      category: product.Category || 'ทั่วไป',
      unit: product.Unit || 'ชิ้น',
      unitCost: Number(product.UnitCost || 0),
      minStock: Number(product.MinStock || 0),
      status: product.Status || 'Active'
    },
    warehouse: {
      warehouseId: warehouseId || 'ALL',
      name: warehouseName
    },
    filter: {
      startDate: startDate,
      endDate: endDate,
      warehouseId: warehouseId,
      txType: txTypeFilter
    },
    beginningBalance: Math.round(beginningBalance * 1000) / 1000,
    endingBalance: endingBalance,
    totalIn: Math.round(totalIn * 1000) / 1000,
    totalOut: Math.round(totalOut * 1000) / 1000,
    totalAdjust: Math.round(totalAdjust * 1000) / 1000,
    transactionCount: periodRows.length,
    transactions: periodRows
  });
}

function getAllProductsStockCardSummary_(payload, ctx) {
  const warehouseId = String(payload.warehouseId || '').trim();
  const category = String(payload.category || '').trim();
  const search = String(payload.search || '').trim().toLowerCase();
  const startDate = String(payload.startDate || '').trim() || '1970-01-01';
  const endDate = String(payload.endDate || '').trim() || '2099-12-31';
  const hideZero = payload.hideZero === true || payload.hideZero === 'true';

  const products = getCachedProductCatalog_();
  const warehouses = getCachedWarehouses_();
  const transactions = getSheetData_('Transactions');

  const whObj = warehouseId ? resolveCanonicalWarehouse_(warehouseId, warehouses) : null;
  const targetWhName = whObj ? whObj.Name : 'ทุกคลังสินค้า (รวมทั้งองค์กร)';

  const filteredProducts = products.filter(p => {
    if (category && String(p.Category || '') !== category) return false;
    if (search) {
      const matchSku = String(p.SKU || '').toLowerCase().includes(search);
      const matchName = String(p.Name || '').toLowerCase().includes(search);
      if (!matchSku && !matchName) return false;
    }
    return true;
  });

  const txByProduct = {};
  transactions.forEach(t => {
    const pId = String(t.ProductId);
    if (!txByProduct[pId]) txByProduct[pId] = [];
    txByProduct[pId].push(t);
  });

  function getEffectiveDate(t) {
    const raw = String(t.Date || t.Timestamp || '').trim();
    return raw.substring(0, 10);
  }

  function parseTxEffect(t, targetWh) {
    const rawQty = Number(t.Qty || 0);
    const absQty = Math.abs(rawQty);
    const type = String(t.TxType || '').trim().toLowerCase();
    const fromWh = String(t.FromWarehouse || '').trim();
    const toWh = String(t.ToWarehouse || '').trim();

    let inQty = 0, outQty = 0, adjQty = 0, affects = false;
    if (targetWh) {
      const matchFrom = sameWarehouseId_(fromWh, targetWh, warehouses);
      const matchTo = sameWarehouseId_(toWh, targetWh, warehouses);
      affects = (matchFrom || matchTo);
      if (!affects) return { affects: false, inQty: 0, outQty: 0, adjQty: 0, delta: 0 };
      if (matchFrom && matchTo) return { affects: true, inQty: 0, outQty: 0, adjQty: 0, delta: 0 };

      if (type === 'receive' || type === 'initial' || type === 'initial_import') inQty = absQty;
      else if (type === 'issue') outQty = absQty;
      else if (type === 'transfer') {
        if (matchTo) inQty = absQty;
        else if (matchFrom) outQty = absQty;
      } else if (type === 'adjust') {
        if (rawQty < 0) adjQty = rawQty;
        else if (matchFrom && !toWh) adjQty = -absQty;
        else adjQty = absQty;
      } else {
        if (matchTo) inQty = absQty;
        else if (matchFrom) outQty = absQty;
      }
    } else {
      affects = true;
      if (type === 'receive' || type === 'initial' || type === 'initial_import') inQty = absQty;
      else if (type === 'issue') outQty = absQty;
      else if (type === 'transfer') { inQty = 0; outQty = 0; }
      else if (type === 'adjust') {
        if (rawQty < 0) adjQty = rawQty;
        else if (fromWh && !toWh) adjQty = -absQty;
        else adjQty = absQty;
      }
      else {
        if (toWh && !fromWh) inQty = absQty;
        else if (fromWh && !toWh) outQty = absQty;
      }
    }
    const delta = inQty - outQty + adjQty;
    return { affects: affects, delta: delta, inQty: inQty, outQty: outQty, adjQty: adjQty };
  }

  let grandBeginning = 0, grandIn = 0, grandOut = 0, grandAdjust = 0, grandEnding = 0, grandValue = 0;
  const items = [];

  filteredProducts.forEach(p => {
    const pId = String(p.ProductId);
    const pTxs = txByProduct[pId] || [];

    let beg = 0, pIn = 0, pOut = 0, pAdj = 0;
    pTxs.forEach(t => {
      const d = getEffectiveDate(t);
      const eff = parseTxEffect(t, warehouseId);
      if (!eff.affects) return;

      if (d < startDate) beg += eff.delta;
      else if (d <= endDate) {
        pIn += eff.inQty;
        pOut += eff.outQty;
        pAdj += eff.adjQty;
      }
    });

    const end = Math.round((beg + pIn - pOut + pAdj) * 1000) / 1000;
    beg = Math.round(beg * 1000) / 1000;
    pIn = Math.round(pIn * 1000) / 1000;
    pOut = Math.round(pOut * 1000) / 1000;
    pAdj = Math.round(pAdj * 1000) / 1000;

    if (hideZero && beg === 0 && pIn === 0 && pOut === 0 && pAdj === 0 && end === 0) return;

    const unitCost = Number(p.UnitCost || 0);
    const endingValue = Math.round(end * unitCost * 100) / 100;
    const minStock = Number(p.MinStock || 0);

    let stockStatus = 'ปกติ';
    let statusClass = 'text-success';
    if (end < 0) {
      stockStatus = 'สต็อกติดลบ';
      statusClass = 'text-danger fw-bold';
    } else if (end === 0) {
      stockStatus = 'สินค้าหมด';
      statusClass = 'text-secondary';
    } else if (minStock > 0 && end <= minStock) {
      stockStatus = 'ใกล้หมด (จุดสั่งซื้อ)';
      statusClass = 'text-warning fw-bold';
    }

    grandBeginning += beg;
    grandIn += pIn;
    grandOut += pOut;
    grandAdjust += pAdj;
    grandEnding += end;
    grandValue += endingValue;

    items.push({
      productId: p.ProductId,
      sku: p.SKU,
      name: p.Name,
      category: p.Category || 'ทั่วไป',
      unit: p.Unit || 'ชิ้น',
      warehouseDisplay: targetWhName,
      unitCost: unitCost,
      minStock: minStock,
      beginningBalance: beg,
      inQty: pIn,
      outQty: pOut,
      adjQty: pAdj,
      endingBalance: end,
      endingValue: endingValue,
      stockStatus: stockStatus,
      statusClass: statusClass
    });
  });

  return okResponse_('โหลดสรุปรายงาน Stock Card รวมทุกสินค้าสำเร็จ', {
    items: items,
    summary: {
      itemCount: items.length,
      grandBeginning: Math.round(grandBeginning * 1000) / 1000,
      grandIn: Math.round(grandIn * 1000) / 1000,
      grandOut: Math.round(grandOut * 1000) / 1000,
      grandAdjust: Math.round(grandAdjust * 1000) / 1000,
      grandEnding: Math.round(grandEnding * 1000) / 1000,
      grandValue: Math.round(grandValue * 100) / 100
    },
    warehouseName: targetWhName,
    startDate: startDate,
    endDate: endDate
  });
}

function getStockReports_(payload,ctx) {
  const start=String(payload.startDate||'').trim(), end=String(payload.endDate||'').trim();
  const warehouseId=String(payload.warehouseId||'').trim(), category=String(payload.category||'').trim(), productId=String(payload.productId||'').trim();
  const warehouses=getCachedWarehouses_();
  const products=getCachedProductCatalog_(), productMap={}; products.forEach(p=>productMap[String(p.ProductId)]=p);
  const withinDate=(value)=>{const d=String(value||'').substring(0,10); return (!start||d>=start)&&(!end||d<=end);};
  const txs=getSheetData_('Transactions').filter(t=>{
    const p=productMap[String(t.ProductId)]||{};
    return withinDate(t.Date||t.Timestamp) &&
      (!productId||String(t.ProductId)===productId) &&
      (!category||String(p.Category||'')===category) &&
      (!warehouseId||sameWarehouseId_(t.FromWarehouse,warehouseId,warehouses)||sameWarehouseId_(t.ToWarehouse,warehouseId,warehouses));
  });
  const audit=getSheetData_('AuditLogs').filter(a=>{
    if(!withinDate(a.Timestamp)) return false;
    if(!productId&&!warehouseId&&!category) return true;
    const detail=String(a.Details||'');
    let parsed={}; try{parsed=JSON.parse(detail);}catch(e){}
    if(productId&&String(parsed.productId||'')!==productId) return false;
    if(warehouseId&&!sameWarehouseId_(parsed.warehouseId,warehouseId,warehouses)) return false;
    if(category&&String((productMap[String(parsed.productId||'')]||{}).Category||'')!==category) return false;
    return true;
  });
  return okResponse_('โหลดรายงานความเคลื่อนไหวและ Audit Log สำเร็จ',{movement:txs,audit:audit,transactions:txs,auditLogs:audit});
}

// =========================================================================
// AUTOMATED DAILY BACKUP, POINT-IN-TIME CONSISTENCY & QA TEST RESTORE
// =========================================================================
function getOrCreateBackupFolder_() {
  const folderId = getSettingValue_('BACKUP_FOLDER_ID', '');
  if (folderId) {
    try {
      const folder = DriveApp.getFolderById(folderId);
      if (folder && !folder.isTrashed()) return folder;
    } catch (e) {}
  }
  const folder = DriveApp.createFolder('JSV_IMS_Automated_Backups');
  try {
    folder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  } catch (e) {}
  upsertSettingValue_('BACKUP_FOLDER_ID', folder.getId(), 'Dedicated Google Drive folder ID for isolated backups');
  return folder;
}

function computeSpreadsheetSnapshotStats_(ss) {
  const pSheet = ss.getSheetByName('Products');
  const bSheet = ss.getSheetByName('StockBalances');
  const tSheet = ss.getSheetByName('Transactions');
  const cSheet = ss.getSheetByName('StockCounts');
  const ihSheet = ss.getSheetByName('IncomingHeaders');
  const iiSheet = ss.getSheetByName('IncomingItems');

  const pRows = pSheet ? Math.max(0, pSheet.getLastRow() - 1) : 0;
  const bRows = bSheet ? Math.max(0, bSheet.getLastRow() - 1) : 0;
  const tRows = tSheet ? Math.max(0, tSheet.getLastRow() - 1) : 0;
  const cRows = cSheet ? Math.max(0, cSheet.getLastRow() - 1) : 0;
  const ihRows = ihSheet ? Math.max(0, ihSheet.getLastRow() - 1) : 0;
  const iiRows = iiSheet ? Math.max(0, iiSheet.getLastRow() - 1) : 0;

  let prodDigest = 'EMPTY';
  if (pSheet && pRows > 0) {
    const pVals = pSheet.getRange(1, 1, pRows + 1, pSheet.getLastColumn()).getValues();
    const ph = pVals[0].map(String);
    const idC = ph.indexOf('ProductId'), skuC = ph.indexOf('SKU'), uC = ph.indexOf('Unit'), stC = ph.indexOf('Status'), lotC = ph.indexOf('RequireLot');
    const lines = [];
    for (let r = 1; r < pVals.length; r++) {
      lines.push([idC >= 0 ? pVals[r][idC] : '', skuC >= 0 ? pVals[r][skuC] : '', uC >= 0 ? pVals[r][uC] : '', stC >= 0 ? pVals[r][stC] : '', lotC >= 0 ? pVals[r][lotC] : ''].join('~'));
    }
    lines.sort();
    prodDigest = hashPassword_(lines.join('\n')).slice(0, 16);
  }

  let totalBalanceQty = 0;
  let balDigest = 'EMPTY';
  if (bSheet && bRows > 0) {
    const bVals = bSheet.getRange(1, 1, bRows + 1, bSheet.getLastColumn()).getValues();
    const bh = bVals[0].map(String);
    const pidC = bh.indexOf('ProductId'), whC = bh.indexOf('WarehouseId'), qtyC = bh.indexOf('Qty'), lotC = bh.indexOf('LotNo'), stC = bh.indexOf('StockStatus');
    const lines = [];
    for (let r = 1; r < bVals.length; r++) {
      const q = Math.round(Number(qtyC >= 0 ? (bVals[r][qtyC] || 0) : 0) * 1000) / 1000;
      totalBalanceQty += q;
      lines.push([
        whC >= 0 ? String(bVals[r][whC] || '').trim() : '',
        pidC >= 0 ? String(bVals[r][pidC] || '').trim() : '',
        lotC >= 0 ? String(bVals[r][lotC] || '').trim() : '',
        stC >= 0 ? String(bVals[r][stC] || '').trim() : '',
        String(q)
      ].join('~'));
    }
    lines.sort();
    balDigest = hashPassword_(lines.join('\n')).slice(0, 16);
  }
  totalBalanceQty = Math.round(totalBalanceQty * 1000) / 1000;

  let lastTxId = '';
  let txDigest = 'EMPTY';
  if (tSheet && tRows > 0) {
    const tVals = tSheet.getRange(1, 1, tRows + 1, tSheet.getLastColumn()).getValues();
    const th = tVals[0].map(String);
    const idC = th.indexOf('TxId'), docC = th.indexOf('DocNo'), typC = th.indexOf('TxType'), pidC = th.indexOf('ProductId'),
          fwC = th.indexOf('FromWarehouse'), twC = th.indexOf('ToWarehouse'), qC = th.indexOf('Qty'), lC = th.indexOf('LotNo'), stC = th.indexOf('Status');
    lastTxId = String(tVals[tVals.length - 1][idC >= 0 ? idC : 0] || '');
    const lines = [];
    for (let r = 1; r < tVals.length; r++) {
      lines.push([
        idC >= 0 ? tVals[r][idC] : '', docC >= 0 ? tVals[r][docC] : '', typC >= 0 ? tVals[r][typC] : '',
        pidC >= 0 ? tVals[r][pidC] : '', fwC >= 0 ? tVals[r][fwC] : '', twC >= 0 ? tVals[r][twC] : '',
        qC >= 0 ? Number(tVals[r][qC] || 0) : 0, lC >= 0 ? tVals[r][lC] : '', stC >= 0 ? tVals[r][stC] : ''
      ].join('~'));
    }
    txDigest = hashPassword_(lines.join('\n')).slice(0, 16);
  }

  let docDigest = 'EMPTY';
  const docLines = [];
  if (ihSheet && ihRows > 0) {
    const ihVals = ihSheet.getRange(1, 1, ihRows + 1, ihSheet.getLastColumn()).getValues();
    const h = ihVals[0].map(String);
    const idC = h.indexOf('IncomingId'), poC = h.indexOf('PONo'), stC = h.indexOf('BaseStatus'), revC = h.indexOf('Revision');
    for (let r = 1; r < ihVals.length; r++) {
      docLines.push(['IH', idC >= 0 ? ihVals[r][idC] : '', poC >= 0 ? ihVals[r][poC] : '', stC >= 0 ? ihVals[r][stC] : '', revC >= 0 ? ihVals[r][revC] : ''].join('~'));
    }
  }
  if (iiSheet && iiRows > 0) {
    const iiVals = iiSheet.getRange(1, 1, iiRows + 1, iiSheet.getLastColumn()).getValues();
    const h = iiVals[0].map(String);
    const idC = h.indexOf('IncomingItemId'), pidC = h.indexOf('ProductId'), scC = h.indexOf('ScheduledQty'), rcC = h.indexOf('ReceivedQty'), rmC = h.indexOf('RemainingQty');
    for (let r = 1; r < iiVals.length; r++) {
      docLines.push(['II', idC >= 0 ? iiVals[r][idC] : '', pidC >= 0 ? iiVals[r][pidC] : '', scC >= 0 ? iiVals[r][scC] : '', rcC >= 0 ? iiVals[r][rcC] : '', rmC >= 0 ? iiVals[r][rmC] : ''].join('~'));
    }
  }
  if (cSheet && cRows > 0) {
    const cVals = cSheet.getRange(1, 1, cRows + 1, cSheet.getLastColumn()).getValues();
    const h = cVals[0].map(String);
    const idC = h.indexOf('CountId'), whC = h.indexOf('WarehouseId'), pidC = h.indexOf('ProductId'), actC = h.indexOf('ActualQty'), stC = h.indexOf('Status');
    for (let r = 1; r < cVals.length; r++) {
      docLines.push(['SC', idC >= 0 ? cVals[r][idC] : '', whC >= 0 ? cVals[r][whC] : '', pidC >= 0 ? cVals[r][pidC] : '', actC >= 0 ? cVals[r][actC] : '', stC >= 0 ? cVals[r][stC] : ''].join('~'));
    }
  }
  if (docLines.length > 0) {
    docLines.sort();
    docDigest = hashPassword_(docLines.join('\n')).slice(0, 16);
  }

  const sig = ['V2', pRows, prodDigest, bRows, totalBalanceQty, balDigest, tRows, lastTxId, txDigest, cRows, ihRows, iiRows, docDigest].join('|');
  const checksum = hashPassword_(sig).slice(0, 16).toUpperCase();
  return {
    checksumVersion: 2,
    productRows: pRows,
    balanceRows: bRows,
    totalBalanceQty: totalBalanceQty,
    transactionRows: tRows,
    lastTxId: lastTxId,
    countRows: cRows,
    incomingHeaderRows: ihRows,
    incomingItemRows: iiRows,
    prodDigest: prodDigest,
    balDigest: balDigest,
    txDigest: txDigest,
    docDigest: docDigest,
    checksum: checksum
  };
}

function cleanupExpiredBackups_(retentionDays) {
  const days = Math.max(1, parseInt(retentionDays || 30, 10));
  const cutoffMs = Date.now() - (days * 86400000);
  const backups = getSheetData_('Backups');
  let cleaned = 0;

  backups.forEach(b => {
    if (!b.FileId || String(b.Status).indexOf('Expired') === 0) return;
    const dStr = String(b.BackupDate || '').slice(0, 10);
    if (!dStr) return;
    const bMs = new Date(dStr + 'T00:00:00Z').getTime();
    if (Number.isFinite(bMs) && bMs < cutoffMs) {
      try {
        const f = DriveApp.getFileById(String(b.FileId));
        if (f && !f.isTrashed()) f.setTrashed(true);
        updateSheetData_('Backups', 'BackupId', b.BackupId, {
          Status: 'Expired_Cleaned',
          Note: (b.Note ? b.Note + ' | ' : '') + 'Auto-cleaned after ' + days + ' days retention'
        });
        cleaned++;
      } catch (e) {}
    }
  });
  return cleaned;
}

function executeVerifiedBackup_(actorEmpId, noteText, isScheduled) {
  const source = getActiveSs_();
  const folder = getOrCreateBackupFolder_();
  const retentionDays = parseInt(getSettingValue_('BACKUP_RETENTION_DAYS', '30'), 10) || 30;
  const maxAttempts = isScheduled ? 2 : 1;
  let lastRecord = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const lock = LockService.getScriptLock();
    let preStats = null;
    try {
      lock.waitLock(15000);
      SpreadsheetApp.flush();
      preStats = computeSpreadsheetSnapshotStats_(source);
    } finally {
      try { lock.releaseLock(); } catch (e) {}
    }

    const stamp = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd-HHmmss');
    const copyName = (isScheduled ? 'JSV_IMS_AutoBackup_' : 'JSV_IMS_ManualBackup_') + stamp + (attempt > 1 ? '_R' + attempt : '');
    const copyFile = DriveApp.getFileById(source.getId()).makeCopy(copyName, folder);
    try {
      copyFile.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    } catch (e) {}

    // Re-open copied backup spreadsheet to verify point-in-time consistency
    const copySs = SpreadsheetApp.openById(copyFile.getId());
    const postStats = computeSpreadsheetSnapshotStats_(copySs);
    const isConsistent = preStats && postStats && preStats.checksum === postStats.checksum;

    const status = isConsistent ? 'VERIFIED_OK' : 'INVALID_INCONSISTENT';
    const rec = {
      BackupId: generateId_('BKP'),
      BackupDate: new Date(),
      BackupBy: actorEmpId || 'SYSTEM_SCHEDULER',
      FileId: copyFile.getId(),
      FileName: copyFile.getName(),
      FileUrl: copyFile.getUrl(),
      Status: status,
      Checksum: postStats.checksum,
      SummaryJson: JSON.stringify(postStats),
      Note: (noteText ? noteText + ' | ' : '') + (isConsistent
        ? `Verified OK (SKUs:${postStats.productRows}, BalQty:${postStats.totalBalanceQty}, Txs:${postStats.transactionRows})`
        : `Checksum mismatch during concurrent write (pre:${preStats.checksum} vs post:${postStats.checksum})`)
    };
    appendSheetData_('Backups', rec);
    lastRecord = rec;

    if (isConsistent) {
      cleanupExpiredBackups_(retentionDays);
      return rec;
    }
  }
  return lastRecord;
}

function createDataBackup_(payload, ctx) {
  try {
    const rec = executeVerifiedBackup_(ctx.user.EmpId, String(payload.note || 'Manual backup'), false);
    logAudit_(ctx.user.EmpId, 'Create Data Backup', { fileId: rec.FileId, fileName: rec.FileName, status: rec.Status, checksum: rec.Checksum });
    const msg = rec.Status === 'VERIFIED_OK'
      ? 'สำรองข้อมูล Google Sheets และตรวจสอบความสอดคล้องของจุดตัดรายการเรียบร้อย (VERIFIED_OK)'
      : 'สำรองข้อมูลเสร็จสิ้น แต่พบการเขียนข้อมูลแทรกระหว่างสำรอง (สถานะ: INVALID_INCONSISTENT) กรุณากดสำรองอีกครั้ง';
    return okResponse_(msg, { backup: rec, backups: getRecentSheetData_('Backups', 50).reverse() });
  } catch (e) {
    try {
      appendSheetData_('Backups', { BackupId: generateId_('BKP'), BackupDate: new Date(), BackupBy: ctx.user.EmpId, FileId: '', FileName: '', FileUrl: '', Status: 'Failed', Checksum: '', SummaryJson: '', Note: String(e && e.message || e) });
    } catch (ignore) {}
    throw e;
  }
}

// Public trigger entrypoint — guarded by verifying e.triggerUid against active project triggers
function runScheduledDailyBackup(e) {
  const uid = e && e.triggerUid ? String(e.triggerUid) : '';
  const validTrigger = uid && ScriptApp.getProjectTriggers().some(t =>
    String(t.getUniqueId()) === uid &&
    ['runScheduledDailyBackup', 'runScheduledDailyBackup_'].indexOf(t.getHandlerFunction()) >= 0
  );
  if (!validTrigger) fail_('PERMISSION_DENIED', 'ฟังก์ชันนี้สงวนไว้สำหรับ Time-driven Trigger เท่านั้น');
  return runScheduledDailyBackup_();
}

function runScheduledDailyBackup_() {
  ensureDatabaseInitialized_();
  try {
    const rec = executeVerifiedBackup_('AUTO_TRIGGER', 'Scheduled daily backup (Asia/Bangkok)', true);
    logAudit_('SYSTEM', 'Scheduled Daily Backup', { backupId: rec.BackupId, status: rec.Status, checksum: rec.Checksum });
    if (rec.Status !== 'VERIFIED_OK') {
      appendNotification_('การสำรองข้อมูลอัตโนมัติรายวันพบความไม่สอดคล้องของจุดตัดรายการ (' + rec.Status + ') กรุณาตรวจสอบ', 'Warning', 'Manager', 'แจ้งเตือนระบบสำรองข้อมูล', 'BACKUP', rec.BackupId);
    }
  } catch (e) {
    try {
      appendSheetData_('Backups', { BackupId: generateId_('BKP'), BackupDate: new Date(), BackupBy: 'AUTO_TRIGGER', FileId: '', FileName: '', FileUrl: '', Status: 'Failed', Checksum: '', SummaryJson: '', Note: friendlyError_(e) });
    } catch (ignore) {}
    appendNotification_('การสำรองข้อมูลอัตโนมัติรายวันล้มเหลว: ' + friendlyError_(e), 'Danger', 'Manager', 'สำรองข้อมูลล้มเหลว', 'BACKUP', '');
  }
}

function saveBackupSettings_(payload, ctx) {
  const days = parseInt(payload.retentionDays, 10);
  const hour = parseInt(payload.backupHour, 10);
  if (!Number.isFinite(days) || days < 1 || days > 3650) fail_('INVALID_INPUT', 'จำนวนวันเก็บสำรองข้อมูลต้องอยู่ระหว่าง 1 ถึง 3650 วัน');
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) fail_('INVALID_INPUT', 'ชั่วโมงสำรองอัตโนมัติต้องอยู่ระหว่าง 0 ถึง 23 น.');

  upsertSettingValue_('BACKUP_RETENTION_DAYS', String(days), 'Backup retention period in days');
  upsertSettingValue_('BACKUP_HOUR_BKK', String(hour), 'Daily backup hour in Asia/Bangkok timezone');
  logAudit_(ctx.user.EmpId, 'Update Backup Settings', { retentionDays: days, backupHour: hour });
  return okResponse_('บันทึกการตั้งค่าสำรองข้อมูลสำเร็จ', {
    retentionDays: days,
    backupHour: hour
  });
}

function installDailyBackupTrigger_(payload, ctx) {
  const hour = parseInt((payload && payload.backupHour !== undefined) ? payload.backupHour : getSettingValue_('BACKUP_HOUR_BKK', '2'), 10);
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) fail_('INVALID_INPUT', 'ชั่วโมงสำรองอัตโนมัติต้องอยู่ระหว่าง 0 ถึง 23 น.');

  const triggers = ScriptApp.getProjectTriggers();
  let removedOld = 0;
  triggers.forEach(tr => {
    if (tr.getHandlerFunction() === 'runScheduledDailyBackup_' || tr.getHandlerFunction() === 'runScheduledDailyBackup') {
      ScriptApp.deleteTrigger(tr);
      removedOld++;
    }
  });

  const newTrigger = ScriptApp.newTrigger('runScheduledDailyBackup')
    .timeBased()
    .atHour(hour)
    .everyDays(1)
    .inTimezone('Asia/Bangkok')
    .create();

  upsertSettingValue_('BACKUP_HOUR_BKK', String(hour), 'Daily backup hour in Asia/Bangkok timezone');
  logAudit_(ctx.user.EmpId, 'Install Daily Backup Trigger', { triggerId: newTrigger.getUniqueId(), hourBkk: hour, replacedTriggers: removedOld });

  return okResponse_(`ติดตั้ง Trigger สำรองข้อมูลอัตโนมัติทุกวันเวลา ${('0' + hour).slice(-2)}:00 น. (Asia/Bangkok) เรียบร้อยแล้ว`, {
    triggerId: newTrigger.getUniqueId(),
    hourBkk: hour,
    replacedTriggers: removedOld
  });
}

function testRestoreBackupToQA_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const backups = getSheetData_('Backups');
    const targetId = String(payload.backupId || '').trim();
    const targetBackup = targetId
      ? backups.find(b => String(b.BackupId) === targetId)
      : backups.slice().reverse().find(b => String(b.Status) === 'VERIFIED_OK' || String(b.Status) === 'Success');

    if (!targetBackup || !targetBackup.FileId) {
      fail_('NOT_FOUND', 'ไม่พบชุดสำรองข้อมูลที่ตรวจสอบผ่าน (VERIFIED_OK) สำหรับทดสอบกู้คืน');
    }
    if (String(targetBackup.Status) === 'INVALID_INCONSISTENT') {
      fail_('INVALID_STATUS', 'ชุดสำรองข้อมูลนี้ถูกทำเครื่องหมายว่าไม่สอดคล้อง (INVALID_INCONSISTENT) ห้ามใช้กู้คืน');
    }

    const backupFile = DriveApp.getFileById(String(targetBackup.FileId));
    if (!backupFile || backupFile.isTrashed()) {
      fail_('NOT_FOUND', 'ไม่พบไฟล์สำรองใน Google Drive (อาจถูกลบหรือย้ายไปถังขยะแล้ว)');
    }

    const folder = getOrCreateBackupFolder_();
    const stamp = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd-HHmmss');
    const qaCopy = backupFile.makeCopy('JSV_QA_RESTORE_TEST_' + stamp, folder);
    try { qaCopy.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (e) {}

    const qaSs = SpreadsheetApp.openById(qaCopy.getId());
    const stats = computeSpreadsheetSnapshotStats_(qaSs);

    // Verify per-warehouse and per-LOT integrity inside restored QA spreadsheet
    const bSheet = qaSs.getSheetByName('StockBalances');
    const whTotals = {};
    let lotRowCount = 0;
    if (bSheet && bSheet.getLastRow() > 1) {
      const bVals = bSheet.getDataRange().getValues();
      const h = bVals[0].map(String);
      const wIdx = h.indexOf('WarehouseId');
      const qIdx = h.indexOf('Qty');
      const lIdx = h.indexOf('LotNo');
      for (let r = 1; r < bVals.length; r++) {
        const w = String(bVals[r][wIdx] || 'UNKNOWN');
        const q = Number(bVals[r][qIdx] || 0);
        whTotals[w] = Math.round(((whTotals[w] || 0) + q) * 1000) / 1000;
        if (lIdx >= 0 && String(bVals[r][lIdx] || '').trim() !== '') lotRowCount++;
      }
    }

    let expectedChecksum = String(targetBackup.Checksum || '').trim();
    const hasExpectedChecksum = expectedChecksum.length > 0;
    const checksumMatched = hasExpectedChecksum && expectedChecksum === stats.checksum;
    const verificationStatus = !hasExpectedChecksum
      ? 'UNVERIFIED_MISSING_CHECKSUM'
      : (checksumMatched ? 'VERIFIED_MATCH' : 'FAILED_CHECKSUM_MISMATCH');

    logAudit_(ctx.user.EmpId, 'Test Restore Backup To QA', {
      sourceBackupId: targetBackup.BackupId,
      qaFileId: qaCopy.getId(),
      qaFileName: qaCopy.getName(),
      checksumMatched: checksumMatched,
      verificationStatus: verificationStatus,
      stats: stats
    });

    const msg = checksumMatched
      ? 'ทดสอบกู้คืนไปยัง Google Sheet ใหม่ (ฐาน QA แยกจากฐานจริง) สำเร็จและ Checksum ตรงกันครบถ้วน'
      : (!hasExpectedChecksum
          ? 'สร้างไฟล์ QA จากชุดสำรองแล้ว แต่ไม่พบ Checksum ต้นทาง (ยังไม่ยืนยันความครบถ้วน)'
          : 'สร้างไฟล์ QA แล้ว แต่ Checksum ไม่ตรงกับชุดสำรองต้นทาง (ตรวจสอบไม่ผ่าน)');

    return okResponse_(msg, {
      sourceBackupId: targetBackup.BackupId,
      sourceBackupName: targetBackup.FileName,
      qaFileId: qaCopy.getId(),
      qaFileName: qaCopy.getName(),
      qaFileUrl: qaCopy.getUrl(),
      checksumMatched: checksumMatched,
      verificationStatus: verificationStatus,
      expectedChecksum: expectedChecksum,
      stats: stats,
      warehouseTotals: whTotals,
      lotRowCount: lotRowCount
    });
  } finally {
    lock.releaseLock();
  }
}

function getBackupHistory_(ctx) {
  const backups = getRecentSheetData_('Backups', 50).reverse();
  const latestVerified = backups.find(b => String(b.Status) === 'VERIFIED_OK' || String(b.Status) === 'Success') || null;
  const retentionDays = parseInt(getSettingValue_('BACKUP_RETENTION_DAYS', '30'), 10) || 30;
  const backupHour = parseInt(getSettingValue_('BACKUP_HOUR_BKK', '2'), 10) || 2;
  let triggerActive = false;
  try {
    triggerActive = ScriptApp.getProjectTriggers().some(t => ['runScheduledDailyBackup_','runScheduledDailyBackup'].includes(t.getHandlerFunction()));
  } catch (e) {}

  return okResponse_('โหลดประวัติสำรองข้อมูลสำเร็จ', {
    backups: backups,
    archives: getRecentSheetData_('ArchiveLogs', 50).reverse(),
    latestVerifiedBackup: latestVerified,
    settings: {
      retentionDays: retentionDays,
      backupHour: backupHour,
      triggerActive: triggerActive
    }
  });
}

// =========================================================================
// ANNUAL BACKUP & 1-YEAR DATA ARCHIVING (ย้ายข้อมูลประวัติเก่ากว่า 1 ปีอย่างปลอดภัย)
// =========================================================================
function parseRowDateIso_(val) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'Asia/Bangkok', 'yyyy-MM-dd');
  }
  const s = String(val).trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const d = new Date(s);
  if (!isNaN(d.getTime())) return Utilities.formatDate(d, 'Asia/Bangkok', 'yyyy-MM-dd');
  return '';
}

function computeAnnualArchivePlan_(ss, retentionDays) {
  const days = Math.max(90, Math.min(3650, parseInt(retentionDays || 365, 10) || 365));
  const cutoffMs = Date.now() - (days * 86400000);
  const cutoffDate = Utilities.formatDate(new Date(cutoffMs), 'Asia/Bangkok', 'yyyy-MM-dd');

  const specs = [
    { sheetName: 'Transactions', dateCols: ['Date', 'Timestamp'], label: 'ประวัติรับ-เบิก-โอน (Transactions)' },
    { sheetName: 'AuditLogs', dateCols: ['Timestamp'], label: 'ประวัติการใช้งานระบบ (AuditLogs)' },
    { sheetName: 'Notifications', dateCols: ['CreatedAt', 'Timestamp'], label: 'การแจ้งเตือน (Notifications)' },
    { sheetName: 'StockCounts', dateCols: ['CountDate', 'Timestamp'], label: 'ผลตรวจนับที่ปิดแล้ว (StockCounts)', closedOnly: true },
    { sheetName: 'IncomingHeaders', dateCols: ['PODate', 'CreatedAt'], label: 'ใบ PO/PR ที่ปิดหรือยกเลิกแล้ว (IncomingHeaders)', incomingHeader: true }
  ];

  const plan = {
    retentionDays: days,
    cutoffDate: cutoffDate,
    sheets: [],
    totalArchiveRows: 0,
    totalKeepRows: 0,
    protectedSheets: ['Products', 'Warehouses', 'Suppliers', 'Users', 'StockBalances', 'Settings', 'Backups', 'ArchiveLogs']
  };

  const archivedIncomingIds = {};

  specs.forEach(sp => {
    const sh = ss.getSheetByName(sp.sheetName);
    if (!sh || sh.getLastRow() <= 1) {
      plan.sheets.push({ sheetName: sp.sheetName, label: sp.label, totalRows: 0, archiveCount: 0, keepCount: 0, headers: [], archiveRows: [], keepRows: [] });
      return;
    }
    const vals = sh.getDataRange().getValues();
    const headers = vals[0].map(String);
    const dateIdx = sp.dateCols.map(c => headers.indexOf(c)).find(i => i >= 0);
    const statusIdx = headers.indexOf('Status') >= 0 ? headers.indexOf('Status') : headers.indexOf('BaseStatus');
    const idIdx = headers.indexOf('IncomingId');

    const archiveRows = [];
    const keepRows = [];
    for (let r = 1; r < vals.length; r++) {
      const row = vals[r];
      let dIso = '';
      if (dateIdx !== undefined && dateIdx >= 0) dIso = parseRowDateIso_(row[dateIdx]);
      if (!dIso && sp.dateCols.length > 1) {
        for (let k = 0; k < sp.dateCols.length && !dIso; k++) {
          const ci = headers.indexOf(sp.dateCols[k]);
          if (ci >= 0) dIso = parseRowDateIso_(row[ci]);
        }
      }
      let eligible = !!dIso && dIso < cutoffDate;
      if (eligible && sp.closedOnly && statusIdx >= 0) {
        const st = String(row[statusIdx] || '').trim().toUpperCase();
        if (st !== 'APPROVED' && st !== 'REJECTED') eligible = false;
      }
      if (eligible && sp.incomingHeader && statusIdx >= 0) {
        const st = String(row[statusIdx] || '').trim().toUpperCase();
        if (['COMPLETED', 'CANCELLED', 'PR_REJECTED', 'CLOSED'].indexOf(st) < 0) eligible = false;
      }
      if (eligible) {
        archiveRows.push(row);
        if (sp.incomingHeader && idIdx >= 0 && row[idIdx]) archivedIncomingIds[String(row[idIdx]).trim()] = true;
      } else {
        keepRows.push(row);
      }
    }
    plan.sheets.push({
      sheetName: sp.sheetName,
      label: sp.label,
      totalRows: vals.length - 1,
      archiveCount: archiveRows.length,
      keepCount: keepRows.length,
      headers: headers,
      archiveRows: archiveRows,
      keepRows: keepRows
    });
    plan.totalArchiveRows += archiveRows.length;
    plan.totalKeepRows += keepRows.length;
  });

  // Match IncomingItems whose parent IncomingHeader is being archived
  const incItemSh = ss.getSheetByName('IncomingItems');
  if (incItemSh && incItemSh.getLastRow() > 1) {
    const vals = incItemSh.getDataRange().getValues();
    const headers = vals[0].map(String);
    const idIdx = headers.indexOf('IncomingId');
    const remIdx = headers.indexOf('RemainingQty');
    const archiveRows = [];
    const keepRows = [];
    for (let r = 1; r < vals.length; r++) {
      const row = vals[r];
      const hid = idIdx >= 0 ? String(row[idIdx] || '').trim() : '';
      const rem = remIdx >= 0 ? Number(row[remIdx] || 0) : 0;
      if (hid && archivedIncomingIds[hid] && rem <= 0) {
        archiveRows.push(row);
      } else {
        keepRows.push(row);
      }
    }
    plan.sheets.push({
      sheetName: 'IncomingItems',
      label: 'รายการย่อยใน PO/PR ที่ปิดแล้ว (IncomingItems)',
      totalRows: vals.length - 1,
      archiveCount: archiveRows.length,
      keepCount: keepRows.length,
      headers: headers,
      archiveRows: archiveRows,
      keepRows: keepRows
    });
    plan.totalArchiveRows += archiveRows.length;
    plan.totalKeepRows += keepRows.length;
  }

  return plan;
}

function previewAnnualArchive_(payload, ctx) {
  requirePermission_(ctx, 'BACKUP_MANAGE');
  const retentionDays = parseInt((payload && payload.retentionDays) || 365, 10) || 365;
  const plan = computeAnnualArchivePlan_(getActiveSs_(), retentionDays);
  return okResponse_('ตรวจสอบข้อมูลเก่าเกิน ' + plan.retentionDays + ' วันเรียบร้อยแล้ว', {
    retentionDays: plan.retentionDays,
    cutoffDate: plan.cutoffDate,
    totalArchiveRows: plan.totalArchiveRows,
    totalKeepRows: plan.totalKeepRows,
    protectedSheets: plan.protectedSheets,
    sheets: plan.sheets.map(s => ({
      sheetName: s.sheetName,
      label: s.label,
      totalRows: s.totalRows,
      archiveCount: s.archiveCount,
      keepCount: s.keepCount
    }))
  });
}

function executeAnnualArchive_(payload, ctx) {
  requirePermission_(ctx, 'BACKUP_MANAGE');
  if (!payload || payload.confirmArchive !== true) {
    fail_('INVALID_INPUT', 'กรุณายืนยันการย้ายข้อมูล (confirmArchive: true) หลังจากตรวจสอบจำนวนรายการแล้ว');
  }
  const retentionDays = parseInt(payload.retentionDays || 365, 10) || 365;
  const ss = getActiveSs_();
  const planPreview = computeAnnualArchivePlan_(ss, retentionDays);
  if (planPreview.totalArchiveRows <= 0) {
    return okResponse_('ไม่พบข้อมูลเก่ากว่า ' + planPreview.cutoffDate + ' ที่ต้องย้าย', {
      movedTotal: 0,
      cutoffDate: planPreview.cutoffDate
    });
  }

  // Step 1: Mandatory full Pre-Archive Safety Backup BEFORE touching any live rows
  const preBkp = createDataBackup_({
    note: 'Pre-Archive Safety Backup (Cutoff ' + planPreview.cutoffDate + ' / ' + planPreview.retentionDays + ' วัน)',
    retentionDays: 365
  }, ctx);
  if (!preBkp || !preBkp.success || !preBkp.data || !preBkp.data.backup || !preBkp.data.backup.FileId) {
    fail_('BACKUP_FAILED', 'ไม่สามารถสร้างชุดสำรองก่อนย้ายข้อมูลได้ จึงยกเลิกการย้ายข้อมูลเพื่อความปลอดภัย');
  }
  const preBackupId = preBkp.data.backup.BackupId || '';

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    // Re-compute under lock to ensure exact consistency
    const plan = computeAnnualArchivePlan_(ss, retentionDays);
    if (plan.totalArchiveRows <= 0) {
      return okResponse_('ไม่พบข้อมูลเก่ากว่า ' + plan.cutoffDate + ' ที่ต้องย้าย', { movedTotal: 0, cutoffDate: plan.cutoffDate, preBackupId: preBackupId });
    }

    const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    const stamp = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd_HHmmss');
    const archiveFileName = 'JSV_IMS_Archive_Before_' + plan.cutoffDate + '_' + stamp;

    // Step 2: Create standalone Archive Spreadsheet in Backup folder
    const archiveSs = SpreadsheetApp.create(archiveFileName);
    const archiveFileId = archiveSs.getId();
    const archiveFileUrl = archiveSs.getUrl();
    try {
      const folder = getOrCreateBackupFolder_();
      if (folder && typeof DriveApp !== 'undefined') {
        const f = DriveApp.getFileById(archiveFileId);
        if (f && typeof f.moveTo === 'function') f.moveTo(folder);
      }
    } catch (e) {}

    const summarySheet = archiveSs.getSheets()[0];
    summarySheet.setName('ArchiveSummary');
    const summaryRows = [
      ['Field', 'Value'],
      ['ArchiveFileName', archiveFileName],
      ['ArchivedAt', nowStr],
      ['ArchivedBy', ctx.user.EmpId],
      ['CutoffDate', plan.cutoffDate],
      ['RetentionDays', plan.retentionDays],
      ['PreBackupId', preBackupId],
      ['TotalMovedRows', plan.totalArchiveRows]
    ];
    summarySheet.getRange(1, 1, summaryRows.length, 2).setValues(summaryRows);

    const movedCounts = {};
    plan.sheets.forEach(s => {
      movedCounts[s.sheetName] = s.archiveCount;
      if (s.archiveCount <= 0) return;
      const aSh = archiveSs.insertSheet(s.sheetName);
      const out = [s.headers].concat(s.archiveRows);
      aSh.getRange(1, 1, out.length, s.headers.length).setValues(out);
    });
    SpreadsheetApp.flush();

    // Step 3: Verify written archive counts match before pruning live sheets
    plan.sheets.forEach(s => {
      if (s.archiveCount <= 0) return;
      const verifySh = archiveSs.getSheetByName(s.sheetName);
      if (!verifySh || (verifySh.getLastRow() - 1) !== s.archiveCount) {
        fail_('ARCHIVE_VERIFY_FAILED', 'จำนวนแถวในไฟล์ Archive ไม่ตรงกับที่คาดไว้ (' + s.sheetName + ') จึงยกเลิกการลบข้อมูลเดิม');
      }
    });

    // Step 4: Rewrite only kept rows back to live sheets (Master & StockBalances untouched!)
    plan.sheets.forEach(s => {
      if (s.archiveCount <= 0) return;
      const liveSh = ss.getSheetByName(s.sheetName);
      if (!liveSh) return;
      liveSh.clearContents();
      const out = [s.headers].concat(s.keepRows);
      liveSh.getRange(1, 1, out.length, s.headers.length).setValues(out);
    });
    SpreadsheetApp.flush();

    // Step 5: Record ArchiveLog & AuditLog
    let archiveLogSh = ss.getSheetByName('ArchiveLogs');
    if (!archiveLogSh) {
      archiveLogSh = ss.insertSheet('ArchiveLogs');
      archiveLogSh.getRange(1, 1, 1, NEW_SHEET_HEADERS.ArchiveLogs.length).setValues([NEW_SHEET_HEADERS.ArchiveLogs]);
    }
    const rec = {
      ArchiveId: generateId_('ARC'),
      ArchivedAt: nowStr,
      ArchivedBy: ctx.user.EmpId,
      CutoffDate: plan.cutoffDate,
      RetentionDays: plan.retentionDays,
      ArchiveFileId: archiveFileId,
      ArchiveFileName: archiveFileName,
      ArchiveFileUrl: archiveFileUrl,
      PreBackupId: preBackupId,
      MovedCountsJson: JSON.stringify(movedCounts),
      Status: 'ARCHIVED_OK',
      Note: String(payload.note || ('ย้ายข้อมูลเก่ากว่า ' + plan.cutoffDate + ' รวม ' + plan.totalArchiveRows + ' แถว'))
    };
    appendSheetData_('ArchiveLogs', rec);
    logAudit_(ctx.user.EmpId, 'Annual Archive Executed', { archiveId: rec.ArchiveId, cutoffDate: plan.cutoffDate, movedCounts: movedCounts, preBackupId: preBackupId });
    invalidateHotReadCaches_();

    return okResponse_('สำรองและย้ายข้อมูลเก่าเกิน ' + plan.retentionDays + ' วัน รวม ' + plan.totalArchiveRows + ' แถว เรียบร้อยแล้ว', {
      archive: rec,
      movedCounts: movedCounts,
      movedTotal: plan.totalArchiveRows,
      archives: getRecentSheetData_('ArchiveLogs', 50).reverse()
    });
  } finally {
    lock.releaseLock();
  }
}

function getArchiveHistory_(ctx) {
  requirePermission_(ctx, 'BACKUP_MANAGE');
  return okResponse_('โหลดประวัติการย้ายข้อมูลสำเร็จ', {
    archives: getRecentSheetData_('ArchiveLogs', 50).reverse()
  });
}

// =========================================================================
// ISSUE CHECKS (KPI 2), USER MANAGEMENT & NOTIFICATIONS
// =========================================================================
function recordIssueCheck_(data,ctx) {
  const lock=LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const reqId=ctx.requestId||(data&&data.requestId)||'';
    if(checkIdempotency_(reqId,'recordIssueCheck')) fail_('DUPLICATE_REQUEST','คำขอนี้ถูกประมวลผลไปแล้ว');
    const docNo=String(data.DocNo||'').trim();
    if(!docNo) fail_('INVALID_INPUT','กรุณาระบุเลขที่เอกสาร');
    if(!['Yes','No'].includes(String(data.IsCorrect||''))) fail_('INVALID_INPUT','ผลการตรวจสอบต้องเป็น Yes หรือ No');
    const issueTx=getSheetData_('Transactions').find(t=>String(t.DocNo||'').trim().toLowerCase()===docNo.toLowerCase() && String(t.TxType)==='Issue' && String(t.DocNo||'').indexOf('ADJ-')!==0);
    if(!issueTx) fail_('NOT_FOUND','ไม่พบเอกสารเบิกจ่าย (Issue) เลขที่: '+docNo);
    const alreadyChecked=getSheetData_('IssueChecks').some(c=>String(c.DocNo||'').trim().toLowerCase()===docNo.toLowerCase());
    if(alreadyChecked) fail_('DUPLICATE_CHECK','เลขที่เอกสารเบิกนี้ได้รับการตรวจสอบ KPI 2 ไปแล้ว');
    const record={CheckId:generateId_('CHK'),TxId:data.TxId||issueTx.TxId||'',DocNo:issueTx.DocNo,IsCorrect:data.IsCorrect,ErrorType:data.IsCorrect==='No'?(data.ErrorType||'อื่นๆ'):'',Checker:ctx.user.EmpId,Timestamp:new Date()};
    appendSheetData_('IssueChecks',record); logAudit_(ctx.user.EmpId,'Issue Check',record.DocNo); markIdempotency_(reqId,'recordIssueCheck',ctx.user.EmpId);
    
    const allChecks = getRecentSheetData_('IssueChecks', 500);
    return okResponse_('บันทึกผลการตรวจสอบการเบิกจ่าย (KPI 2) สำเร็จ',{
      checkId:record.CheckId,
      checks:allChecks
    });
  } finally { lock.releaseLock(); }
}

function saveSystemUser_(userData,ctx) {
  requirePermission_(ctx, 'USER_MANAGE');
  if (userData.Password) validateNewPassword_(userData.Password);
  const lock=LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const empId=normalizeLoginText_(userData.EmpId), name=String(userData.Name||'').trim(), role=normalizeRole_(userData.Role), status=normalizeStatus_(userData.Status||'Active');
    if(!empId||!name||!role) fail_('INVALID_INPUT','กรุณาระบุรหัสพนักงาน ชื่อ และสิทธิ์');
    if(!PERMISSIONS[role]) fail_('INVALID_INPUT','Role ไม่ถูกต้อง');
    if(empId===normalizeLoginText_(ctx.user.EmpId)) {
      if(status!=='Active') fail_('INVALID_INPUT','ไม่สามารถระงับบัญชีของตนเองที่กำลังใช้งานอยู่ได้');
    }

    const parsedCustom = role === 'Admin' ? null : parseUserCustomPermissions_(userData.CustomPermissions);
    const customPermJson = parsedCustom ? JSON.stringify(parsedCustom) : '';

    const sheet=getActiveSs_().getSheetByName('Users');
    if(!sheet) fail_('SYSTEM_ERROR','ไม่พบตาราง Users');
    if (customPermJson) {
      addMissingHeaders_(sheet, ['CustomPermissionsJson']);
    }
    const values=sheet.getDataRange().getValues();
    const displayValues=sheet.getDataRange().getDisplayValues();
    const headers=values[0].map(String);
    const empIdx=findHeaderIndex_(headers,USER_HEADER_ALIASES.EmpId);
    const customIdx=findHeaderIndex_(headers,USER_HEADER_ALIASES.CustomPermissionsJson);
    const empColName=empIdx>=0?headers[empIdx]:'EmpId';
    let existingRow=-1, existingRole='', existingCustomJson='';
    for(let r=1;r<values.length;r++) {
      if(normalizeLoginText_(values[r][empIdx])===empId || normalizeLoginText_(displayValues[r][empIdx])===empId) {
        existingRow=r+1;
        const rIdx=findHeaderIndex_(headers,USER_HEADER_ALIASES.Role);
        existingRole=rIdx>=0?normalizeRole_(values[r][rIdx]):'';
        existingCustomJson=customIdx>=0?String(values[r][customIdx] || '').trim():'';
        break;
      }
    }

    const managers = getCanonicalUsersList_().filter(u => ['Admin','Manager'].includes(u.Role) && u.Status === 'Active');
    if (managers.some(u => normalizeLoginText_(u.EmpId) === empId) &&
        (status !== 'Active' || !['Admin','Manager'].includes(role)) && managers.length <= 1) {
      fail_('LAST_MANAGER', 'ต้องมี Admin หรือผู้จัดการที่ใช้งานได้อย่างน้อยหนึ่งบัญชี');
    }
    if(existingRow>0) {
      const upd={Name:name,Role:role,Status:status};
      if (customIdx >= 0) upd.CustomPermissionsJson = customPermJson;
      if(userData.Password) {
        upd.PasswordHash=makePasswordHash_(userData.Password);
        upd.MustChangePassword='No';
      }
      const rowValues = values[existingRow - 1].slice();
      Object.keys(upd).forEach(k=>{
        const c=findHeaderIndex_(headers, USER_HEADER_ALIASES[k] || [k]);
        if(c>=0) rowValues[c]=upd[k];
      });
      if (userData.Password) {
        [USER_HEADER_ALIASES.Password, USER_HEADER_ALIASES.PasswordSalt].forEach(aliases => {
          const column = findHeaderIndex_(headers, aliases);
          if (column >= 0 && column !== findHeaderIndex_(headers, USER_HEADER_ALIASES.PasswordHash)) rowValues[column] = '';
        });
      }
      sheet.getRange(existingRow,1,1,headers.length).setValues([rowValues]);
      if(status!=='Active' || role!==existingRole || userData.Password || customPermJson!==existingCustomJson) revokeUserSessions_(empId);
    } else {
      if(!userData.Password) fail_('INVALID_INPUT','พนักงานใหม่ต้องกำหนดรหัสผ่าน');
      const newObj={PasswordHash:makePasswordHash_(userData.Password),Name:name,Role:role,Status:status,LastLogin:'',MustChangePassword:'No',LastActivity:'',CustomPermissionsJson:customPermJson};
      newObj[empColName]=empId;
      appendSheetData_('Users',newObj);
    }
    try { CacheService.getScriptCache().remove('JSV_USR_' + empId); } catch (e) {}
    logAudit_(ctx.user.EmpId,userData.Password ? 'Set or Reset User Password' : 'Save User',{empId:empId,role:role,status:status,customMode:parsedCustom?'custom':'role_default'});
    return okResponse_('บันทึกข้อมูลพนักงานเรียบร้อยแล้ว',{users:getCanonicalUsersList_()});
  } finally { lock.releaseLock(); }
}

/**
 * ฟังก์ชันสำหรับกด Run จากเมนูด้านบนใน Apps Script Editor เพื่อรีเซ็ตรหัสผ่าน
 * ความปลอดภัย: ไม่รับพารามิเตอร์จากภายนอก (ต่อให้ถูกเรียกผ่าน google.script.run ก็ส่งค่าเข้ามาไม่ได้)
 * จะอ่านเฉพาะค่าชั่วคราวที่เจ้าของสคริปต์ตั้งไว้ใน Project Settings > Script Properties เท่านั้น:
 *   - RESET_TARGET_EMPID = รหัสพนักงาน เช่น MGR01
 *   - RESET_NEW_PASSWORD = รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร ไม่เกิน 72 ไบต์)
 * และจะลบค่าทั้งสองออกจาก Script Properties อัตโนมัติทันทีใน finally
 */
function resetPasswordFromEditor() {
  return resetPasswordFromEditor_(undefined, undefined);
}

function resetPasswordFromEditor_(empIdOpt, newPasswordOpt) {
  const props = PropertiesService.getScriptProperties();
  const rawEmpId = empIdOpt !== undefined && empIdOpt !== null && String(empIdOpt).trim()
    ? String(empIdOpt)
    : (props.getProperty('RESET_TARGET_EMPID') || '');
  const rawPassword = newPasswordOpt !== undefined && newPasswordOpt !== null && String(newPasswordOpt)
    ? String(newPasswordOpt)
    : (props.getProperty('RESET_NEW_PASSWORD') || '');

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const empId = normalizeLoginText_(rawEmpId);
    if (!empId) fail_('INVALID_INPUT', 'กรุณาระบุ RESET_TARGET_EMPID ใน Script Properties (เช่น MGR01) ก่อนกด Run');
    validateNewPassword_(rawPassword);

    const sheet = getActiveSs_().getSheetByName('Users');
    if (!sheet || sheet.getLastRow() <= 1) fail_('SYSTEM_ERROR', 'ไม่พบตาราง Users');

    const values = sheet.getDataRange().getValues();
    const displayValues = sheet.getDataRange().getDisplayValues();
    const headers = values[0].map(String);
    const empIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.EmpId);
    const hashIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.PasswordHash);
    const saltIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.PasswordSalt);
    const plainIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.Password);
    const mustChangeIdx = findHeaderIndex_(headers, USER_HEADER_ALIASES.MustChangePassword);
    if (empIdx < 0 || hashIdx < 0) fail_('SYSTEM_ERROR', 'โครงสร้างหัวคอลัมน์ Users ไม่ครบ (ต้องมี EmpId และ PasswordHash)');

    let targetRow = -1;
    let canonicalEmpId = empId;
    for (let r = 1; r < values.length; r++) {
      const rowEmp = normalizeLoginText_(values[r][empIdx]);
      const dispEmp = normalizeLoginText_(displayValues[r][empIdx]);
      if (rowEmp === empId || dispEmp === empId) {
        targetRow = r + 1;
        canonicalEmpId = String(displayValues[r][empIdx] || values[r][empIdx] || empId).replace(/\uFEFF/g, '').trim();
        break;
      }
    }
    if (targetRow < 0) fail_('NOT_FOUND', 'ไม่พบรหัสพนักงาน "' + empId + '" ในตาราง Users');

    const rowValues = values[targetRow - 1].slice();
    rowValues[hashIdx] = makePasswordHash_(rawPassword);
    if (saltIdx >= 0 && saltIdx !== hashIdx) rowValues[saltIdx] = '';
    if (plainIdx >= 0 && plainIdx !== hashIdx) rowValues[plainIdx] = '';
    if (mustChangeIdx >= 0) rowValues[mustChangeIdx] = 'No';

    sheet.getRange(targetRow, 1, 1, headers.length).setValues([rowValues]);
    SpreadsheetApp.flush();

    revokeUserSessions_(canonicalEmpId);
    try {
      const cache = CacheService.getScriptCache();
      cache.remove('JSV_LOGIN_FAIL_' + empId);
      cache.remove('JSV_LOGIN_FAIL_' + normalizeLoginText_(canonicalEmpId));
      cache.remove('JSV_USR_' + empId);
      cache.remove('JSV_USR_' + normalizeLoginText_(canonicalEmpId));
    } catch (e) {}

    logAudit_('EDITOR_ADMIN', 'Editor Password Reset', { empId: canonicalEmpId });
    Logger.log('รีเซ็ตรหัสผ่านสำหรับ ' + canonicalEmpId + ' เรียบร้อยแล้ว (bcrypt)');
    return okResponse_('รีเซ็ตรหัสผ่านสำหรับ ' + canonicalEmpId + ' เรียบร้อยแล้ว', { empId: canonicalEmpId });
  } finally {
    try { props.deleteProperty('RESET_TARGET_EMPID'); } catch (e) {}
    try { props.deleteProperty('RESET_NEW_PASSWORD'); } catch (e) {}
    try { lock.releaseLock(); } catch (e) {}
  }
}

function getNotifications_(ctx) {
  const rows=getRecentSheetData_('Notifications', 100).filter(n=>
    String(n.TargetEmpId||'')===String(ctx.user.EmpId) ||
    String(n.RecipientEmpId||'')===String(ctx.user.EmpId) ||
    String(n.RoleTarget||'')===String(ctx.user.Role) ||
    String(n.RoleTarget||'')==='ALL'
  );
  rows.sort((a,b)=>String(b.Timestamp||b.CreatedAt||'').localeCompare(String(a.Timestamp||a.CreatedAt||'')));
  return okResponse_('โหลดการแจ้งเตือนสำเร็จ',{notifications:rows});
}

function markNotificationRead_(payload,ctx) {
  const id=String(payload.NotifId||''); if(!id)fail_('INVALID_INPUT','ไม่พบรหัสการแจ้งเตือน');
  const row=findSheetRow_('Notifications','NotifId',id);
  if(!row) fail_('NOT_FOUND','ไม่พบรายการแจ้งเตือน');
  updateSheetData_('Notifications','NotifId',id,{IsRead:'Yes',ReadAt:new Date()});
  return okResponse_('อ่านการแจ้งเตือนแล้ว');
}

function markAllNotificationsRead_(ctx) {
  const sheet=getActiveSs_().getSheetByName('Notifications');
  if(sheet&&sheet.getLastRow()>1){
    const data=sheet.getDataRange().getValues(),h=data[0],role=h.indexOf('RoleTarget'),target=h.indexOf('TargetEmpId'),read=h.indexOf('IsRead'),readAt=h.indexOf('ReadAt'),recipient=h.indexOf('RecipientEmpId');
    let modified = false;
    const now = new Date();
    for(let i=1;i<data.length;i++){
      if(String(data[i][target])===String(ctx.user.EmpId)||(recipient>=0&&String(data[i][recipient])===String(ctx.user.EmpId))||String(data[i][role])===String(ctx.user.Role)||String(data[i][role])==='ALL'){
        if(String(data[i][read]) !== 'Yes') {
          data[i][read] = 'Yes';
          if(readAt>=0) data[i][readAt] = now;
          modified = true;
        }
      }
    }
    if (modified) {
      sheet.getRange(2, 1, data.length - 1, h.length).setValues(data.slice(1));
    }
  }
  return okResponse_('อ่านการแจ้งเตือนทั้งหมดแล้ว');
}

function reconcileStock_() {
  const products = getCachedProductCatalog_();
  const warehouses = getCachedWarehouses_();
  const validPIds = {};
  products.forEach(p => { if (p.ProductId) validPIds[String(p.ProductId).trim()] = true; });
  const balances=getSheetData_('StockBalances').filter(b => validPIds[String(b.ProductId).trim()]);
  const transactions=getSheetData_('Transactions');
  const seen={}, duplicates=[], negativeOrInvalid=[], txNet={}, mismatches=[];

  function canonWhKey(wVal) {
    const wh = resolveCanonicalWarehouse_(wVal, warehouses);
    return wh ? String(wh.WarehouseId) : String(wVal || '').trim();
  }

  balances.forEach(b=>{
    const lotKey = String(b.LotNo || '').trim().toUpperCase();
    const k=canonWhKey(b.WarehouseId)+'|'+String(b.ProductId).trim()+'|'+lotKey;
    const qty=Number(b.Qty);
    if(seen[k]) duplicates.push({key:k,first:seen[k].BalanceId,duplicate:b.BalanceId});
    else seen[k]=b;
    if(!Number.isFinite(qty)||qty<0) negativeOrInvalid.push({BalanceId:b.BalanceId,WarehouseId:b.WarehouseId,ProductId:b.ProductId,LotNo:b.LotNo||'',Qty:b.Qty});
  });

  transactions.forEach(t=>{
    if(String(t.Status||'Completed')!=='Completed') return;
    const qty=Number(t.Qty||0);
    if(!Number.isFinite(qty)) return;
    const pId=String(t.ProductId||'').trim();
    const lotKey=String(t.LotNo||'').trim().toUpperCase();
    const fromW=t.FromWarehouse ? canonWhKey(t.FromWarehouse) : '';
    const toW=t.ToWarehouse ? canonWhKey(t.ToWarehouse) : '';
    const txType=String(t.TxType||'').trim();

    if((txType==='Receive'||txType==='Transfer') && toW) {
      const k=toW+'|'+pId+'|'+lotKey; txNet[k]=(txNet[k]||0)+qty;
    }
    if((txType==='Issue'||txType==='Transfer') && fromW) {
      const k=fromW+'|'+pId+'|'+lotKey; txNet[k]=(txNet[k]||0)-qty;
    }
    if(txType==='Adjust') {
      if (toW) {
        const k=toW+'|'+pId+'|'+lotKey; txNet[k]=(txNet[k]||0)+qty;
      } else if (fromW) {
        const k=fromW+'|'+pId+'|'+lotKey; txNet[k]=(txNet[k]||0)-Math.abs(qty);
      }
    }
  });

  const allKeys={};
  Object.keys(seen).forEach(k=>allKeys[k]=true);
  Object.keys(txNet).forEach(k=>allKeys[k]=true);
  Object.keys(allKeys).forEach(k=>{
    const balQty=seen[k]?Number(seen[k].Qty||0):0;
    const calcQty=Number(txNet[k]||0);
    if(Math.abs(balQty-calcQty) > 0.0001) {
      const parts=k.split('|');
      mismatches.push({WarehouseId:parts[0],ProductId:parts[1],LotNo:parts[2]||'',BalanceQty:balQty,TransactionNetQty:calcQty,Diff:Number((balQty-calcQty).toFixed(4))});
    }
  });

  return okResponse_('ตรวจสอบความถูกต้องของสต็อกเรียบร้อย',{
    isHealthy: duplicates.length===0 && negativeOrInvalid.length===0 && mismatches.length===0,
    duplicateBalances: duplicates,
    negativeOrInvalidBalances: negativeOrInvalid,
    balanceVsTransactionMismatches: mismatches
  });
}

// =========================================================================
// DOCUMENT CANCELLATION & REVERSAL LEDGER
// =========================================================================
function cancelTransaction_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    uniqueBalanceRows_();
    const docNo = String(payload.docNo || '').trim();
    const reason = String(payload.reason || '').trim();
    if (!docNo) fail_('INVALID_INPUT', 'กรุณาระบุเลขที่เอกสารที่ต้องการยกเลิก');
    if (!reason) fail_('INVALID_INPUT', 'กรุณาระบุเหตุผลการยกเลิกเอกสาร');
    if (!['Admin', 'Manager'].includes(String(ctx.user.Role || ''))) {
      fail_('PERMISSION_DENIED', 'เฉพาะผู้จัดการหรือผู้ดูแลระบบเท่านั้นที่สามารถยกเลิกเอกสารได้');
    }

    const upperDoc = docNo.toUpperCase();
    if (upperDoc.indexOf('REV-') === 0) {
      fail_('INVALID_STATUS', 'ไม่สามารถยกเลิกเอกสารกลับรายการ (REV-) ซ้ำได้');
    }
    if (upperDoc.indexOf('ADJ-') === 0 || upperDoc.indexOf('RECON-') === 0 || upperDoc.indexOf('EXP-') === 0 || upperDoc.indexOf('RCV-FG-') === 0 || upperDoc.indexOf('ISS-PROD-') === 0) {
      fail_('INVALID_STATUS', 'เอกสารเลขที่ ' + docNo + ' ผูกกับกระบวนการเฉพาะ (ตรวจนับ/กระทบยอด/ยอดยกมา/ผลิต) กรุณาดำเนินการผ่านโมดูลต้นทาง');
    }

    const allTxs = getSheetData_('Transactions');
    const docTxs = allTxs.filter(t => String(t.DocNo || '').trim().toLowerCase() === docNo.toLowerCase());
    if (!docTxs.length) fail_('NOT_FOUND', 'ไม่พบเอกสารเลขที่ ' + docNo + ' ในระบบ');

    const alreadyCancelled = docTxs.every(t => String(t.Status || '') === 'Cancelled');
    const hasExistingRev = allTxs.some(t => String(t.RefDoc || '').trim().toLowerCase() === docNo.toLowerCase() && String(t.DocNo || '').toUpperCase().indexOf('REV-') === 0);
    if (alreadyCancelled || hasExistingRev) {
      fail_('DUPLICATE_REQUEST', 'เอกสารเลขที่ ' + docNo + ' ถูกยกเลิกและกลับรายการไปแล้ว');
    }

    const targetTxs = docTxs.filter(t => String(t.Status || 'Completed') === 'Completed');
    if (!targetTxs.length) fail_('INVALID_STATUS', 'ไม่พบรายการที่สถานะ Completed สำหรับเอกสาร ' + docNo);

    const revDocNo = 'REV-' + docNo;
    const todayStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
    const groupedByReverseType = { Receive: [], Issue: [], Transfer: [] };

    targetTxs.forEach(t => {
      const qty = Math.abs(Number(t.Qty || 0));
      if (qty <= 0) return;
      if (t.TxType === 'Receive') {
        groupedByReverseType.Issue.push({ productId: t.ProductId, fromWarehouse: t.ToWarehouse, qty: qty, unit: t.Unit, lotNo: t.LotNo || '' });
      } else if (t.TxType === 'Issue') {
        groupedByReverseType.Receive.push({ productId: t.ProductId, toWarehouse: t.FromWarehouse, qty: qty, unit: t.Unit, lotNo: t.LotNo || '' });
      } else if (t.TxType === 'Transfer') {
        groupedByReverseType.Transfer.push({ productId: t.ProductId, fromWarehouse: t.ToWarehouse, toWarehouse: t.FromWarehouse, qty: qty, unit: t.Unit, lotNo: t.LotNo || '' });
      } else {
        fail_('INVALID_STATUS', 'ไม่รองรับการยกเลิกเอกสารประเภท ' + t.TxType);
      }
    });

    const activeTypes = ['Receive', 'Issue', 'Transfer'].filter(k => groupedByReverseType[k].length > 0);
    activeTypes.forEach(revType => {
      processTransactionCore_({
        type: revType,
        docNo: revDocNo + (activeTypes.length > 1 ? '-' + revType.charAt(0) : ''),
        refDoc: docNo,
        date: todayStr,
        reason: 'ยกเลิกเอกสาร (Reversal): ' + reason,
        note: 'กลับรายการจากเอกสาร ' + docNo + ' | เหตุผล: ' + reason,
        requestId: (ctx.requestId || revDocNo) + '-' + revType,
        skipAutoCostingPush: true,
        items: groupedByReverseType[revType]
      }, ctx.user);
    });

    targetTxs.forEach(t => {
      updateSheetData_('Transactions', 'TxId', t.TxId, { Status: 'Cancelled', Reason: 'Cancelled by ' + ctx.user.EmpId + ': ' + reason });
    });

    // If cancelled document contains Issue lines (WH-03 FG / WH-02 Resin / Packaging), durably enqueue IMS_ISSUE_CANCEL
    const cancelledIssueLines = targetTxs.filter(t => String(t.TxType || '') === 'Issue');
    let queuedCancelEvent = null;
    if (cancelledIssueLines.length > 0) {
      const products = getCachedProductCatalog_();
      const prodById = Object.create(null);
      products.forEach(p => { prodById[String(p.ProductId || '').trim()] = p; });
      const origQueueRows = getSheetData_('CostingOutboundQueue');
      const origQueueRow = origQueueRows.find(q => String(q.IssueNo || '').trim().toLowerCase() === docNo.toLowerCase());
      const cancelItems = cancelledIssueLines.map(t => {
        const p = prodById[String(t.ProductId || '').trim()] || {};
        return {
          lineId: String(t.TxId || ''),
          txId: String(t.TxId || ''),
          originalLineId: String(t.TxId || ''),
          balanceId: String(t.BalanceId || ''),
          sku: String(p.SKU || t.ProductId || ''),
          productId: String(t.ProductId || ''),
          itemCode: String(t.ItemCode || p.SKU || ''),
          specName: String(t.SpecName || p.Name || ''),
          specDetail: String(t.SpecDetail || ''),
          fromWarehouse: String(t.FromWarehouse || ''),
          lotNo: String(t.LotNo || ''),
          finishedLot: String(t.LotNo || ''),
          jobNo: String(t.JobNo || ''),
          soNo: String(t.SONumber || t.RefDoc || ''),
          customerId: String(t.CustomerId || ''),
          customerName: String(t.CustomerName || ''),
          qty: Math.abs(Number(t.Qty || 0)),
          unit: String(t.Unit || p.Unit || ''),
          weightKg: Number(t.WeightKg || 0)
        };
      });
      queuedCancelEvent = enqueueCostingBridgeEvent_({
        action: 'receiveImsReversalEvent',
        eventType: 'IMS_ISSUE_CANCEL',
        eventId: 'EVT-CAN-' + docNo + '-R1',
        revision: 1,
        docNo: revDocNo,
        originalDocNo: docNo,
        originalEventId: origQueueRow ? String(origQueueRow.EventId || '') : '',
        txDate: todayStr,
        issuedBy: ctx.user.Name || ctx.user.EmpId,
        fromWarehouse: String(cancelledIssueLines[0].FromWarehouse || ''),
        refDoc: docNo,
        reason: reason,
        status: 'Cancelled',
        items: cancelItems
      });
    }

    logAudit_(ctx.user.EmpId, 'Cancel Transaction', { docNo: docNo, revDocNo: revDocNo, reason: reason, reversedLines: targetTxs.length });
    appendNotification_(`ยกเลิกเอกสาร ${docNo} และสร้างใบกลับรายการ ${revDocNo} เรียบร้อย (เหตุผล: ${reason})`, 'Warning', 'ALL', 'ยกเลิกเอกสารคลังสินค้า', 'TRANSACTION', revDocNo);

    var cancelRespData = {
      docNo: docNo,
      revDocNo: revDocNo,
      costingCancelQueueId: queuedCancelEvent ? queuedCancelEvent.queueId : '',
      costingCancelEventId: queuedCancelEvent ? queuedCancelEvent.eventId : ''
    };
  } finally {
    lock.releaseLock();
  }

  // Dispatch cancellation reversal event to Costing strictly outside LockService
  let costingSyncStatus = '';
  if (cancelRespData && cancelRespData.costingCancelQueueId) {
    try {
      const cRes = dispatchCostingOutboundQueueItem_(cancelRespData.costingCancelQueueId, { actor: ctx.user.EmpId });
      costingSyncStatus = (cRes && cRes.status) || 'QUEUED';
      cancelRespData.costingReceiptId = (cRes && cRes.costingReceiptId) || '';
      cancelRespData.costingProcessingStatus = (cRes && cRes.processingStatus) || '';
    } catch (e) {
      costingSyncStatus = 'PENDING_RETRY';
    }
    cancelRespData.costingSyncStatus = costingSyncStatus;
  }

  return okResponse_(`ยกเลิกเอกสาร ${cancelRespData.docNo} และบันทึกใบกลับรายการ ${cancelRespData.revDocNo} สำเร็จ`, cancelRespData);
}

// =========================================================================
// MIGRATION, EXPRESS 427/429/POPR IMPORT, RECONCILIATION & VALUATION
// =========================================================================
function runMigration_(ctx) {
  ensureDatabaseInitialized_(true);
  invalidateReferenceCache_();
  const report = validateMigrationState_();
  logAudit_(ctx.user.EmpId, 'Run Migration', report);
  return okResponse_('Migration ตรวจสอบและปรับ Schema แบบ Additive เรียบร้อย', report);
}

function validateMigrationState_() {
  const ss = getActiveSs_();
  const result = { scriptVersion: SCRIPT_VERSION, featureFlags: FEATURE_FLAGS, sheets: {}, duplicateBalances: [], stockIntegrity: null };
  Object.keys(BASE_HEADERS).forEach(n => {
    const s = ss.getSheetByName(n);
    result.sheets[n] = s ? { exists: true, rows: Math.max(0, s.getLastRow() - 1), columns: s.getLastColumn() } : { exists: false };
  });
  Object.keys(NEW_SHEET_HEADERS).forEach(n => {
    const s = ss.getSheetByName(n);
    result.sheets[n] = s ? { exists: true, rows: Math.max(0, s.getLastRow() - 1), columns: s.getLastColumn() } : { exists: false };
  });
  const recon = reconcileStock_().data;
  result.duplicateBalances = recon.duplicateBalances;
  result.stockIntegrity = recon;
  result.existingTransactionCount = getSheetData_('Transactions').length;
  result.existingBalanceCount = getSheetData_('StockBalances').length;
  return result;
}

function importExpressData_(payload, ctx) {
  if (payload && payload.poNo) return importExpressPO_(payload, ctx);
  return importExpressProducts_(payload, ctx);
}

function importExpressProducts_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const rawItems = Array.isArray(payload.items) ? payload.items : [];
    if (!rawItems.length) fail_('INVALID_INPUT', 'ไม่พบรายการสินค้าที่ต้องการนำเข้า');

    const warehousesList = getCachedWarehouses_();
    const activeWhs = warehousesList.filter(w => String(w.Status) === 'Active');
    let warehouseId = String(payload.warehouseId || '').trim();
    if (!warehouseId) {
      if (activeWhs.length > 0) warehouseId = String(activeWhs[0].WarehouseId);
      else fail_('INVALID_INPUT', 'ไม่พบคลังสินค้าที่เปิดใช้งานในระบบ กรุณาสร้างคลังสินค้าก่อน');
    } else {
      const whObj = ensureActiveWarehouse_(warehouseId);
      warehouseId = String(whObj.WarehouseId);
    }

    const ss = getActiveSs_();
    const now = new Date();
    const dateStr = Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd');
    const importBatchId = 'EXP-' + Utilities.formatDate(now, 'Asia/Bangkok', 'yyyyMMdd-HHmmss');

    const pSheet = ss.getSheetByName('Products');
    if (!pSheet) fail_('SYSTEM_ERROR', 'ไม่พบตาราง Products');
    const pLastRow = pSheet.getLastRow();
    const pLastCol = pSheet.getLastColumn();
    const pData = pLastRow > 1 ? pSheet.getRange(1, 1, pLastRow, pLastCol).getValues() : [pSheet.getRange(1, 1, 1, pLastCol).getValues()[0]];
    const pHeaders = pData[0].map(h => String(h == null ? '' : h).replace(/\uFEFF/g, '').trim());

    const idxPId = findHeaderIndex_(pHeaders, ['ProductId']);
    const idxPSku = findHeaderIndex_(pHeaders, ['SKU']);
    const idxPName = findHeaderIndex_(pHeaders, ['Name']);
    const idxPCat = findHeaderIndex_(pHeaders, ['Category']);
    const idxPUnit = findHeaderIndex_(pHeaders, ['Unit']);
    const idxPCost = findHeaderIndex_(pHeaders, ['UnitCost']);
    const idxPMin = findHeaderIndex_(pHeaders, ['MinStock']);
    const idxPStatus = findHeaderIndex_(pHeaders, ['Status']);
    const idxPCreated = findHeaderIndex_(pHeaders, ['CreatedAt']);
    const idxPUpdated = findHeaderIndex_(pHeaders, ['UpdatedAt']);
    const idxPReqLot = findHeaderIndex_(pHeaders, ['RequireLot']);

    const pMapBySku = {};
    for (let r = 1; r < pData.length; r++) {
      const row = pData[r];
      const skuVal = idxPSku > -1 ? normalizeExpressSku_(row[idxPSku]).toLowerCase() : '';
      if (skuVal) {
        if (pMapBySku[skuVal] && pMapBySku[skuVal].productId !== (idxPId > -1 ? String(row[idxPId]) : '')) {
          fail_('DATA_INTEGRITY_ISSUE', 'พบ SKU ซ้ำหลังตัดเครื่องหมายขีดท้าย: ' + skuVal);
        }
        pMapBySku[skuVal] = { rowIndex: r, productId: idxPId > -1 ? String(row[idxPId]) : '' };
      }
    }

    let createdCount = 0;
    let updatedCount = 0;
    let balanceInitCount = 0;
    let pModified = false;
    const newProductRows = [];
    const itemProductIds = [];

    rawItems.forEach(item => {
      const sku = normalizeExpressSku_(item.sku);
      if (!sku) { itemProductIds.push(''); return; }
      const skuKey = sku.toLowerCase();
      const name = String(item.name || '').trim() || ('สินค้า ' + sku);
      const category = String(item.category || '').trim() || 'ทั่วไป';
      const unit = String(item.unit || '').trim() || 'ชิ้น';
      const cost = Number(item.cost || 0);
      const unitCost = Number.isFinite(cost) && cost >= 0 ? cost : 0;

      let productId = '';
      if (pMapBySku[skuKey]) {
        const pInfo = pMapBySku[skuKey];
        productId = pInfo.productId;
        const row = pData[pInfo.rowIndex];
        if (idxPSku > -1) row[idxPSku] = sku;
        if (idxPName > -1) row[idxPName] = name;
        if (idxPCat > -1 && category && (!row[idxPCat] || row[idxPCat] === 'ทั่วไป')) row[idxPCat] = category;
        if (idxPUnit > -1) row[idxPUnit] = unit;
        if (idxPCost > -1) row[idxPCost] = unitCost;
        if (idxPUpdated > -1) row[idxPUpdated] = now;
        pModified = true;
        updatedCount++;
      } else {
        productId = generateId_('PRD');
        const newRow = new Array(pHeaders.length).fill('');
        if (idxPId > -1) newRow[idxPId] = productId;
        if (idxPSku > -1) newRow[idxPSku] = sku;
        if (idxPName > -1) newRow[idxPName] = name;
        if (idxPCat > -1) newRow[idxPCat] = category;
        if (idxPUnit > -1) newRow[idxPUnit] = unit;
        if (idxPCost > -1) newRow[idxPCost] = unitCost;
        if (idxPMin > -1) newRow[idxPMin] = 0;
        if (idxPStatus > -1) newRow[idxPStatus] = 'Active';
        if (idxPCreated > -1) newRow[idxPCreated] = now;
        if (idxPUpdated > -1) newRow[idxPUpdated] = now;
        if (idxPReqLot > -1) newRow[idxPReqLot] = (sameWarehouseId_(warehouseId, 'WH-02', warehousesList) || sameWarehouseId_(warehouseId, 'WH-03', warehousesList)) ? 'Yes' : 'No';

        pData.push(newRow);
        pMapBySku[skuKey] = { rowIndex: pData.length - 1, productId: productId };
        newProductRows.push(newRow);
        createdCount++;
      }
      itemProductIds.push(productId);
    });

    if (pModified && pData.length > 1) {
      pSheet.getRange(2, 1, pData.length - 1, pHeaders.length).setValues(pData.slice(1));
    } else if (newProductRows.length > 0) {
      pSheet.getRange(pLastRow + 1, 1, newProductRows.length, pHeaders.length).setValues(newProductRows);
    }

    const bSheet = ss.getSheetByName('StockBalances');
    if (!bSheet) fail_('SYSTEM_ERROR', 'ไม่พบตาราง StockBalances');
    addMissingHeaders_(bSheet, ['LotNo', 'StockStatus']);
    const bLastRow = bSheet.getLastRow();
    const bLastCol = bSheet.getLastColumn();
    const bData = bLastRow > 1 ? bSheet.getRange(1, 1, bLastRow, bLastCol).getValues() : [bSheet.getRange(1, 1, 1, bLastCol).getValues()[0]];
    const bHeaders = bData[0].map(h => String(h == null ? '' : h).replace(/\uFEFF/g, '').trim());

    const idxBId = findHeaderIndex_(bHeaders, ['BalanceId']);
    const idxBWh = findHeaderIndex_(bHeaders, ['WarehouseId']);
    const idxBPId = findHeaderIndex_(bHeaders, ['ProductId']);
    const idxBQty = findHeaderIndex_(bHeaders, ['Qty']);
    const idxBUpdated = findHeaderIndex_(bHeaders, ['UpdatedAt']);
    const idxBLot = findHeaderIndex_(bHeaders, ['LotNo']);
    const idxBStatus = findHeaderIndex_(bHeaders, ['StockStatus']);

    const bMap = {};
    for (let r = 1; r < bData.length; r++) {
      const row = bData[r];
      const wVal = idxBWh > -1 ? String(row[idxBWh]).trim() : '';
      const pVal = idxBPId > -1 ? String(row[idxBPId]).trim() : '';
      const lotVal = idxBLot > -1 ? String(row[idxBLot] || '').trim().toUpperCase() : '';
      if (wVal && pVal && sameWarehouseId_(wVal, warehouseId, warehousesList) && lotVal === '') {
        bMap[pVal] = r;
      }
    }

    let bModified = false;
    const newBalanceRows = [];
    const newTxRows = [];

    const txSheet = ss.getSheetByName('Transactions');
    addMissingHeaders_(txSheet, ['RequestId', 'Reason', 'BeforeQty', 'AfterQty', 'LotNo']);
    const txLastRow = txSheet ? txSheet.getLastRow() : 1;
    const txLastCol = txSheet ? txSheet.getLastColumn() : 1;
    const txHeaders = txSheet ? txSheet.getRange(1, 1, 1, txLastCol).getValues()[0].map(h => String(h == null ? '' : h).replace(/\uFEFF/g, '').trim()) : [];

    rawItems.forEach((item, itemIdx) => {
      const productId = itemProductIds[itemIdx];
      if (!productId || !warehouseId) return;

      const rawQty = Number(item.qty || 0);
      const qty = Number.isFinite(rawQty) ? rawQty : 0;
      let beforeQty = 0;

      if (bMap[productId] !== undefined) {
        const rIdx = bMap[productId];
        beforeQty = idxBQty > -1 ? Number(bData[rIdx][idxBQty] || 0) : 0;
        if (idxBQty > -1) bData[rIdx][idxBQty] = qty;
        if (idxBUpdated > -1) bData[rIdx][idxBUpdated] = now;
        bModified = true;
      } else {
        const balId = generateId_('BAL');
        const newBRow = new Array(bHeaders.length).fill('');
        if (idxBId > -1) newBRow[idxBId] = balId;
        if (idxBWh > -1) newBRow[idxBWh] = warehouseId;
        if (idxBPId > -1) newBRow[idxBPId] = productId;
        if (idxBQty > -1) newBRow[idxBQty] = qty;
        if (idxBUpdated > -1) newBRow[idxBUpdated] = now;
        if (idxBLot > -1) newBRow[idxBLot] = '';
        if (idxBStatus > -1) newBRow[idxBStatus] = 'AVAILABLE';

        bData.push(newBRow);
        bMap[productId] = bData.length - 1;
        newBalanceRows.push(newBRow);
      }
      balanceInitCount++;

      if (txSheet && txHeaders.length > 0 && qty !== 0) {
        const txId = generateId_('TX');
        const txType = qty >= 0 ? 'Receive' : 'Adjust';
        const note = qty >= 0
          ? 'นำเข้ายอดยกมาเริ่มต้นจาก Express'
          : 'นำเข้ายอดยกมาติดลบจาก Express (' + qty + ') รอนับสต็อกและปรับปรุง';
        const refDoc = 'Express ' + (item.category === 'วัตถุดิบ' ? '429-วัตถุดิบ' : '429-สินค้า');

        const txRow = new Array(txHeaders.length).fill('');
        txHeaders.forEach((h, hIdx) => {
          switch (h) {
            case 'TxId': txRow[hIdx] = txId; break;
            case 'TxType':
            case 'Type': txRow[hIdx] = txType; break;
            case 'DocNo': txRow[hIdx] = importBatchId; break;
            case 'RefDoc': txRow[hIdx] = refDoc; break;
            case 'Date': txRow[hIdx] = dateStr; break;
            case 'ProductId': txRow[hIdx] = productId; break;
            case 'FromWarehouse': txRow[hIdx] = ''; break;
            case 'ToWarehouse':
            case 'WarehouseId': txRow[hIdx] = warehouseId; break;
            case 'Qty': txRow[hIdx] = qty; break;
            case 'Unit': txRow[hIdx] = String(item.unit || 'ชิ้น'); break;
            case 'User':
            case 'CreatedBy': txRow[hIdx] = ctx.user.EmpId; break;
            case 'Status': txRow[hIdx] = 'Completed'; break;
            case 'Note': txRow[hIdx] = note; break;
            case 'Timestamp':
            case 'CreatedAt': txRow[hIdx] = now; break;
            case 'RequestId': txRow[hIdx] = importBatchId + '-' + (itemIdx + 1); break;
            case 'Reason': txRow[hIdx] = 'Import Express Opening Balance'; break;
            case 'BeforeQty': txRow[hIdx] = beforeQty; break;
            case 'AfterQty': txRow[hIdx] = qty; break;
            case 'LotNo': txRow[hIdx] = ''; break;
          }
        });
        newTxRows.push(txRow);
      }
    });

    if (bModified && bData.length > 1) {
      bSheet.getRange(2, 1, bData.length - 1, bHeaders.length).setValues(bData.slice(1));
    } else if (newBalanceRows.length > 0) {
      bSheet.getRange(bLastRow + 1, 1, newBalanceRows.length, bHeaders.length).setValues(newBalanceRows);
    }

    if (txSheet && newTxRows.length > 0) {
      txSheet.getRange(txLastRow + 1, 1, newTxRows.length, txHeaders.length).setValues(newTxRows);
    }

    invalidateReferenceCache_('products');
    logAudit_(ctx.user.EmpId, 'Import Express Products', { batchId: importBatchId, createdCount: createdCount, updatedCount: updatedCount, balanceInitCount: balanceInitCount, warehouseId: warehouseId });
    appendNotification_(`นำเข้าสินค้าจาก Express สำเร็จ ${rawItems.length} รายการ (สร้างใหม่ ${createdCount}, อัปเดต ${updatedCount}) เข้าคลัง ${warehouseId}`, 'Success', 'ALL', 'นำเข้าสินค้าจาก Express', 'IMPORT', importBatchId);

    return okResponse_('นำเข้าข้อมูลสินค้าและยอดยกมาจาก Express สำเร็จ', {
      createdCount: createdCount,
      updatedCount: updatedCount,
      balanceInitCount: balanceInitCount,
      totalProcessed: rawItems.length,
      warehouseId: warehouseId,
      batchId: importBatchId
    });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function normalizeOpeningAllocType_(rawAlloc, custId, custName, soNo) {
  const t = String(rawAlloc || '').trim().toUpperCase();
  if (!t) {
    return (custId || custName || soNo) ? 'CUSTOMER_ORDER' : 'CENTRAL_STOCK';
  }
  if (['CENTRAL_STOCK', 'CENTRAL', 'STOCK', 'POOL', 'สต็อกกลาง', 'กลาง', 'สต๊อกกลาง'].indexOf(t) >= 0) {
    return 'CENTRAL_STOCK';
  }
  if (['CUSTOMER_ORDER', 'CUSTOMER', 'SO', 'RESERVED', 'ลูกค้า', 'เจาะจงลูกค้า', 'ตามลูกค้า', 'สต็อกลูกค้า'].indexOf(t) >= 0) {
    return 'CUSTOMER_ORDER';
  }
  return t;
}

function importOpeningBalances_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const rawItems = Array.isArray(payload && payload.items) ? payload.items : [];
    if (!rawItems.length) fail_('INVALID_INPUT', 'ไม่พบรายการยอดยกมาที่ต้องการนำเข้า');
    if (rawItems.length > 2000) fail_('INVALID_INPUT', 'รองรับการนำเข้าสูงสุด 2,000 แถวต่อครั้ง (พบ ' + rawItems.length + ' แถว)');

    const mode = String((payload && payload.mode) || 'SET').trim().toUpperCase() === 'ADD' ? 'ADD' : 'SET';
    const now = new Date();
    const todayStr = Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd');
    const cutoffDate = String((payload && payload.cutoffDate) || todayStr).trim().slice(0, 10) || todayStr;
    const batchId = 'OB-' + Utilities.formatDate(now, 'Asia/Bangkok', 'yyyyMMdd-HHmmss');
    const refDoc = String((payload && payload.refDoc) || '').trim() || ('OPENING-' + cutoffDate);
    const defaultWhRaw = String((payload && payload.defaultWarehouseId) || '').trim();

    const warehousesList = getCachedWarehouses_();
    const activeWhs = warehousesList.filter(w => String(w.Status || 'Active') === 'Active');
    if (!activeWhs.length) fail_('INVALID_INPUT', 'ไม่พบคลังสินค้าที่เปิดใช้งานในระบบ');

    const allowedStatuses = { AVAILABLE: true, HOLD: true, QUARANTINE: true, RESERVED: true };
    const validated = [];
    const rowErrors = [];

    rawItems.forEach((raw, idx) => {
      const rowNo = Number(raw && raw._rowNo) || (idx + 2);
      const whInput = String((raw && (raw.warehouseCode || raw.warehouseId)) || defaultWhRaw || '').trim();
      if (!whInput) {
        rowErrors.push({ rowNo: rowNo, message: 'ไม่ระบุรหัสคลังสินค้า (WH-01 / WH-02 / WH-03)' });
        return;
      }
      const whObj = resolveCanonicalWarehouse_(whInput, activeWhs);
      if (!whObj) {
        rowErrors.push({ rowNo: rowNo, message: 'ไม่พบคลังสินค้าที่เปิดใช้งาน: ' + whInput });
        return;
      }
      const canonicalWhId = String(whObj.WarehouseId);
      const isWh02 = sameWarehouseId_(canonicalWhId, 'WH-02', warehousesList);
      const isWh03 = sameWarehouseId_(canonicalWhId, 'WH-03', warehousesList);
      const whGroup = isWh03 ? 'WH-03' : (isWh02 ? 'WH-02' : 'WH-01');

      const itemCode = String((raw && raw.itemCode) || '').trim();
      let sku = normalizeExpressSku_((raw && raw.sku) || (isWh03 ? itemCode : ''));
      if (!sku) {
        rowErrors.push({ rowNo: rowNo, message: 'กรุณาระบุรหัส SKU' + (isWh03 ? ' หรือ ItemCode' : '') });
        return;
      }
      const lotNo = String((raw && raw.lotNo) || '').trim();
      if (isWh02 && !lotNo) {
        rowErrors.push({ rowNo: rowNo, message: 'คลัง WH-02 (เม็ดพลาสติก) ต้องระบุเลข LOT (LotNo) เพื่อคุม FIFO' });
        return;
      }
      if (isWh03 && !itemCode) {
        rowErrors.push({ rowNo: rowNo, message: 'คลัง WH-03 (FG) ต้องระบุรหัสสเปกผลิต (ItemCode เช่น HR-98)' });
        return;
      }
      if (isWh03 && !lotNo) {
        rowErrors.push({ rowNo: rowNo, message: 'คลัง WH-03 (FG) ต้องระบุเลข LOT (LotNo)' });
        return;
      }

      const qty = Number(String(raw && raw.qty !== undefined ? raw.qty : '').replace(/,/g, ''));
      if (!Number.isFinite(qty) || qty < 0) {
        rowErrors.push({ rowNo: rowNo, message: 'จำนวนยอดยกมา (Qty) ต้องเป็นตัวเลขมากกว่าหรือเท่ากับ 0' });
        return;
      }
      const rawCost = raw && raw.unitCost !== undefined && raw.unitCost !== '' ? Number(String(raw.unitCost).replace(/,/g, '')) : 0;
      const unitCost = Number.isFinite(rawCost) && rawCost >= 0 ? rawCost : 0;
      const rawMin = raw && raw.minStock !== undefined && raw.minStock !== '' ? Number(String(raw.minStock).replace(/,/g, '')) : 0;
      const minStock = Number.isFinite(rawMin) && rawMin >= 0 ? rawMin : 0;

      const stockStatusRaw = String((raw && raw.stockStatus) || 'AVAILABLE').trim().toUpperCase() || 'AVAILABLE';
      const stockStatus = allowedStatuses[stockStatusRaw] ? stockStatusRaw : 'AVAILABLE';

      const defaultUnit = isWh02 ? 'กก.' : (isWh03 ? 'ม้วน' : 'ชิ้น');
      const unit = String((raw && raw.unit) || '').trim() || defaultUnit;
      const defaultCat = isWh02 ? 'วัตถุดิบ' : (isWh03 ? 'ฟิล์มยืด FG' : 'บรรจุภัณฑ์');
      const category = String((raw && raw.category) || '').trim() || defaultCat;
      const specName = String((raw && raw.specName) || '').trim();
      const specDetail = String((raw && raw.specDetail) || '').trim();
      const productName = String((raw && raw.productName) || '').trim() || (isWh03 ? (specDetail || specName || (itemCode ? ('ฟิล์มยืด ' + itemCode) : ('สินค้า ' + sku))) : ('สินค้า ' + sku));

      let netW = raw && raw.netWeightKg !== undefined && raw.netWeightKg !== '' ? Number(String(raw.netWeightKg).replace(/,/g, '')) : '';
      let coreW = raw && raw.coreWeightKg !== undefined && raw.coreWeightKg !== '' ? Number(String(raw.coreWeightKg).replace(/,/g, '')) : '';
      let grossW = raw && raw.grossWeightKg !== undefined && raw.grossWeightKg !== '' ? Number(String(raw.grossWeightKg).replace(/,/g, '')) : '';
      if (netW !== '' && !Number.isFinite(netW)) netW = '';
      if (coreW !== '' && !Number.isFinite(coreW)) coreW = '';
      if (grossW !== '' && !Number.isFinite(grossW)) grossW = '';
      if (grossW === '' && (Number(netW || 0) > 0 || Number(coreW || 0) > 0)) {
        grossW = Number((Number(netW || 0) + Number(coreW || 0)).toFixed(3));
      }

      let weightKg = raw && raw.weightKg !== undefined && raw.weightKg !== '' ? Number(String(raw.weightKg).replace(/,/g, '')) : '';
      if (weightKg !== '' && !Number.isFinite(weightKg)) weightKg = '';
      if (weightKg === '') {
        if (isWh02 && (unit === 'กก.' || unit.toLowerCase() === 'kg')) weightKg = Number(qty.toFixed(3));
        else if (isWh03 && Number(grossW || 0) > 0) weightKg = Number((qty * Number(grossW)).toFixed(3));
      }

      let fgType = '';
      let allocationType = '';
      let customerId = '';
      let customerName = '';
      let soNumber = '';
      let jobNo = '';
      let reservedQty = 0;
      let linkStatus = '';
      const specPackSize = raw && raw.specPackSize !== undefined ? String(raw.specPackSize).trim() : '';

      if (isWh03) {
        fgType = String((raw && raw.fgType) || '').trim().toUpperCase() || inferFGType_(itemCode, category, specName || productName);
        const rawCustId = String((raw && raw.customerId) || '').trim();
        const rawCustName = String((raw && raw.customerName) || '').trim();
        const rawSo = String((raw && raw.soNumber) || '').trim();
        jobNo = String((raw && raw.jobNo) || '').trim();
        allocationType = normalizeOpeningAllocType_(raw && raw.allocationType, rawCustId, rawCustName, rawSo);
        if (allocationType !== 'CENTRAL_STOCK' && allocationType !== 'CUSTOMER_ORDER') {
          rowErrors.push({ rowNo: rowNo, message: 'WH-03 AllocationType ต้องเป็น CENTRAL_STOCK (สต็อกกลาง) หรือ CUSTOMER_ORDER (เจาะจงลูกค้า)' });
          return;
        }
        if (allocationType === 'CUSTOMER_ORDER') {
          if (!rawCustName && !rawCustId) {
            rowErrors.push({ rowNo: rowNo, message: 'WH-03 แบบ CUSTOMER_ORDER ต้องระบุชื่อลูกค้า (CustomerName) หรือรหัสลูกค้า (CustomerId)' });
            return;
          }
          customerId = rawCustId;
          customerName = rawCustName || rawCustId;
          soNumber = rawSo;
          const rawRes = raw && raw.reservedQty !== undefined && raw.reservedQty !== '' ? Number(String(raw.reservedQty).replace(/,/g, '')) : 0;
          if (!Number.isFinite(rawRes) || rawRes < 0 || rawRes > qty + 0.0001) {
            rowErrors.push({ rowNo: rowNo, message: 'ReservedQty (' + rawRes + ') ต้องอยู่ระหว่าง 0 ถึง Qty (' + qty + ')' });
            return;
          }
          reservedQty = rawRes;
        } else {
          customerId = '';
          customerName = '';
          soNumber = '';
          reservedQty = 0;
        }
        linkStatus = 'VERIFIED';
      }

      validated.push({
        rowNo: rowNo,
        warehouseId: canonicalWhId,
        whGroup: whGroup,
        sku: sku,
        productName: productName,
        category: category,
        unit: unit,
        lotNo: lotNo,
        qty: qty,
        unitCost: unitCost,
        minStock: minStock,
        stockStatus: stockStatus,
        weightKg: weightKg,
        itemCode: itemCode,
        fgType: fgType,
        specName: specName || (isWh03 ? productName : ''),
        specDetail: specDetail || (isWh03 ? (specName || productName) : ''),
        specPackSize: specPackSize,
        netWeightKg: netW,
        coreWeightKg: coreW,
        grossWeightKg: grossW,
        allocationType: allocationType,
        customerId: customerId,
        customerName: customerName,
        soNumber: soNumber,
        jobNo: jobNo,
        reservedQty: reservedQty,
        linkStatus: linkStatus,
        note: String((raw && raw.note) || '').trim()
      });
    });

    if (rowErrors.length > 0) {
      fail_('VALIDATION_FAILED', 'พบข้อมูลไม่ถูกต้อง ' + rowErrors.length + ' แถว (แถวที่ ' + rowErrors.slice(0, 5).map(e => e.rowNo + ': ' + e.message).join(' | ') + ')', { errors: rowErrors });
    }

    const ss = getActiveSs_();
    // 1. Batch Upsert Products
    const pSheet = ss.getSheetByName('Products');
    if (!pSheet) fail_('SYSTEM_ERROR', 'ไม่พบตาราง Products');
    addMissingHeaders_(pSheet, BASE_HEADERS.Products);
    const pLastRow = pSheet.getLastRow();
    const pLastCol = pSheet.getLastColumn();
    const pData = pLastRow > 1 ? pSheet.getRange(1, 1, pLastRow, pLastCol).getValues() : [pSheet.getRange(1, 1, 1, pLastCol).getValues()[0]];
    const pHeaders = pData[0].map(h => String(h == null ? '' : h).replace(/\uFEFF/g, '').trim());
    const idxPId = findHeaderIndex_(pHeaders, ['ProductId']);
    const idxPSku = findHeaderIndex_(pHeaders, ['SKU']);
    const idxPName = findHeaderIndex_(pHeaders, ['Name']);
    const idxPCat = findHeaderIndex_(pHeaders, ['Category']);
    const idxPUnit = findHeaderIndex_(pHeaders, ['Unit']);
    const idxPPack = findHeaderIndex_(pHeaders, ['PackSize']);
    const idxPCost = findHeaderIndex_(pHeaders, ['UnitCost']);
    const idxPMin = findHeaderIndex_(pHeaders, ['MinStock']);
    const idxPStatus = findHeaderIndex_(pHeaders, ['Status']);
    const idxPCreated = findHeaderIndex_(pHeaders, ['CreatedAt']);
    const idxPUpdated = findHeaderIndex_(pHeaders, ['UpdatedAt']);
    const idxPReqLot = findHeaderIndex_(pHeaders, ['RequireLot']);

    const pMapBySku = {};
    for (let r = 1; r < pData.length; r++) {
      const skuKey = idxPSku > -1 ? normalizeExpressSku_(pData[r][idxPSku]).toLowerCase() : '';
      if (skuKey && !pMapBySku[skuKey]) {
        pMapBySku[skuKey] = { rowIndex: r, productId: idxPId > -1 ? String(pData[r][idxPId]) : '' };
      }
    }

    let productsCreated = 0, productsUpdated = 0;
    let pModified = false;
    const newProductRows = [];

    validated.forEach(item => {
      const skuKey = item.sku.toLowerCase();
      if (pMapBySku[skuKey]) {
        const info = pMapBySku[skuKey];
        item.productId = info.productId;
        const row = pData[info.rowIndex];
        let touched = false;
        if (idxPCost > -1 && item.unitCost > 0 && (!Number(row[idxPCost] || 0))) { row[idxPCost] = item.unitCost; touched = true; }
        if (idxPMin > -1 && item.minStock > 0 && (!Number(row[idxPMin] || 0))) { row[idxPMin] = item.minStock; touched = true; }
        if (idxPReqLot > -1 && (item.whGroup === 'WH-02' || item.whGroup === 'WH-03') && String(row[idxPReqLot] || '').toLowerCase() !== 'yes') {
          row[idxPReqLot] = 'Yes'; touched = true;
        }
        if (touched) {
          if (idxPUpdated > -1) row[idxPUpdated] = now;
          pModified = true;
          productsUpdated++;
        }
      } else {
        const newPId = generateId_('PRD');
        const newRow = new Array(pHeaders.length).fill('');
        if (idxPId > -1) newRow[idxPId] = newPId;
        if (idxPSku > -1) newRow[idxPSku] = item.sku;
        if (idxPName > -1) newRow[idxPName] = item.productName;
        if (idxPCat > -1) newRow[idxPCat] = item.category;
        if (idxPUnit > -1) newRow[idxPUnit] = item.unit;
        if (idxPPack > -1) newRow[idxPPack] = item.specPackSize || '';
        if (idxPCost > -1) newRow[idxPCost] = item.unitCost;
        if (idxPMin > -1) newRow[idxPMin] = item.minStock;
        if (idxPStatus > -1) newRow[idxPStatus] = 'Active';
        if (idxPCreated > -1) newRow[idxPCreated] = now;
        if (idxPUpdated > -1) newRow[idxPUpdated] = now;
        if (idxPReqLot > -1) newRow[idxPReqLot] = (item.whGroup === 'WH-02' || item.whGroup === 'WH-03') ? 'Yes' : 'No';
        pData.push(newRow);
        pMapBySku[skuKey] = { rowIndex: pData.length - 1, productId: newPId };
        newProductRows.push(newRow);
        item.productId = newPId;
        productsCreated++;
      }
    });

    if (pModified && pData.length > 1) {
      pSheet.getRange(2, 1, pData.length - 1, pHeaders.length).setValues(pData.slice(1));
    } else if (newProductRows.length > 0) {
      pSheet.getRange(pLastRow + 1, 1, newProductRows.length, pHeaders.length).setValues(newProductRows);
    }

    // 2. Batch Upsert StockBalances (WH-01, WH-02 by LOT, WH-03 by Spec/LOT/Allocation/Customer/SO/Job)
    const bSheet = ss.getSheetByName('StockBalances');
    if (!bSheet) fail_('SYSTEM_ERROR', 'ไม่พบตาราง StockBalances');
    addMissingHeaders_(bSheet, BASE_HEADERS.StockBalances);
    const bLastRow = bSheet.getLastRow();
    const bLastCol = bSheet.getLastColumn();
    const bData = bLastRow > 1 ? bSheet.getRange(1, 1, bLastRow, bLastCol).getValues() : [bSheet.getRange(1, 1, 1, bLastCol).getValues()[0]];
    const bHeaders = bData[0].map(h => String(h == null ? '' : h).replace(/\uFEFF/g, '').trim());
    const bCol = {};
    bHeaders.forEach((h, i) => { bCol[h] = i; });

    function makeBalKey_(whId, pId, lotNo, isWh03, itemCode, allocType, custName, soNo, jobNo) {
      const wCanon = resolveCanonicalWarehouse_(whId, warehousesList);
      const wKey = wCanon ? String(wCanon.WarehouseId) : String(whId || '').trim();
      const lKey = String(lotNo || '').trim().toUpperCase();
      if (!isWh03) return wKey + '|' + String(pId).trim() + '|' + lKey;
      const aKey = String(allocType || 'CENTRAL_STOCK').trim().toUpperCase();
      const cKey = aKey === 'CUSTOMER_ORDER' ? String(custName || '').trim().toUpperCase() : '';
      const sKey = aKey === 'CUSTOMER_ORDER' ? String(soNo || '').trim().toUpperCase() : '';
      return wKey + '|' + String(pId).trim() + '|' + lKey + '|' + String(itemCode || '').trim().toUpperCase() + '|' + aKey + '|' + cKey + '|' + sKey + '|' + String(jobNo || '').trim().toUpperCase();
    }

    const bMap = {};
    for (let r = 1; r < bData.length; r++) {
      const row = bData[r];
      const wVal = bCol.WarehouseId !== undefined ? String(row[bCol.WarehouseId] || '').trim() : '';
      const pVal = bCol.ProductId !== undefined ? String(row[bCol.ProductId] || '').trim() : '';
      if (!wVal || !pVal) continue;
      const isRowWh03 = sameWarehouseId_(wVal, 'WH-03', warehousesList);
      const lotVal = bCol.LotNo !== undefined ? String(row[bCol.LotNo] || '').trim() : '';
      const icVal = bCol.ItemCode !== undefined ? String(row[bCol.ItemCode] || '').trim() : '';
      const alVal = bCol.AllocationType !== undefined ? String(row[bCol.AllocationType] || '').trim() : '';
      const cuVal = bCol.CustomerName !== undefined ? String(row[bCol.CustomerName] || '').trim() : '';
      const soVal = bCol.SONumber !== undefined ? String(row[bCol.SONumber] || '').trim() : '';
      const jbVal = bCol.JobNo !== undefined ? String(row[bCol.JobNo] || '').trim() : '';
      const k = makeBalKey_(wVal, pVal, lotVal, isRowWh03, icVal, alVal, cuVal, soVal, jbVal);
      if (bMap[k] === undefined) bMap[k] = r;
    }

    const txSheet = ss.getSheetByName('Transactions');
    if (txSheet) addMissingHeaders_(txSheet, BASE_HEADERS.Transactions);
    const txLastRow = txSheet ? txSheet.getLastRow() : 1;
    const txLastCol = txSheet ? txSheet.getLastColumn() : 1;
    const txHeaders = txSheet ? txSheet.getRange(1, 1, 1, txLastCol).getValues()[0].map(h => String(h == null ? '' : h).replace(/\uFEFF/g, '').trim()) : [];

    let bModified = false;
    const newBalanceRows = [];
    const newTxRows = [];
    const fgSpecUpserts = {};
    const stats = { wh01: 0, wh02: 0, wh03: 0, wh03Customer: 0, wh03Central: 0, balancesCreated: 0, balancesUpdated: 0, txLogged: 0 };

    function setCol_(row, map, name, val) {
      if (map[name] !== undefined) row[map[name]] = val;
    }

    validated.forEach((item, idx) => {
      const isWh03 = item.whGroup === 'WH-03';
      const bKey = makeBalKey_(item.warehouseId, item.productId, item.lotNo, isWh03, item.itemCode, item.allocationType, item.customerName, item.soNumber, item.jobNo);
      let beforeQty = 0, afterQty = item.qty, balId = '';

      if (bMap[bKey] !== undefined) {
        const rIdx = bMap[bKey];
        const row = bData[rIdx];
        beforeQty = bCol.Qty !== undefined ? Number(row[bCol.Qty] || 0) : 0;
        afterQty = mode === 'ADD' ? Number((beforeQty + item.qty).toFixed(4)) : item.qty;
        balId = bCol.BalanceId !== undefined ? String(row[bCol.BalanceId] || '') : '';
        setCol_(row, bCol, 'Qty', afterQty);
        setCol_(row, bCol, 'UpdatedAt', now);
        setCol_(row, bCol, 'StockStatus', item.stockStatus);
        if (item.weightKg !== '') setCol_(row, bCol, 'WeightKg', mode === 'ADD' ? Number((Number(row[bCol.WeightKg] || 0) + Number(item.weightKg)).toFixed(3)) : item.weightKg);
        if (isWh03) {
          setCol_(row, bCol, 'ItemCode', item.itemCode);
          setCol_(row, bCol, 'SpecName', item.specName);
          setCol_(row, bCol, 'SpecDetail', item.specDetail);
          setCol_(row, bCol, 'FgType', item.fgType);
          setCol_(row, bCol, 'CustomerId', item.customerId);
          setCol_(row, bCol, 'CustomerName', item.customerName);
          setCol_(row, bCol, 'AllocationType', item.allocationType);
          setCol_(row, bCol, 'AllocatedCustomerId', item.allocationType === 'CUSTOMER_ORDER' ? item.customerId : '');
          setCol_(row, bCol, 'AllocatedCustomerName', item.allocationType === 'CUSTOMER_ORDER' ? item.customerName : '');
          setCol_(row, bCol, 'AllocatedSO', item.allocationType === 'CUSTOMER_ORDER' ? item.soNumber : '');
          setCol_(row, bCol, 'ReservedQty', item.allocationType === 'CUSTOMER_ORDER' ? item.reservedQty : 0);
          setCol_(row, bCol, 'SONumber', item.soNumber);
          setCol_(row, bCol, 'JobNo', item.jobNo);
          if (item.specPackSize !== '') setCol_(row, bCol, 'SpecPackSize', item.specPackSize);
          if (item.netWeightKg !== '') setCol_(row, bCol, 'NetWeightKg', item.netWeightKg);
          if (item.coreWeightKg !== '') setCol_(row, bCol, 'CoreWeightKg', item.coreWeightKg);
          if (item.grossWeightKg !== '') setCol_(row, bCol, 'GrossWeightKg', item.grossWeightKg);
          setCol_(row, bCol, 'LinkStatus', item.linkStatus);
        }
        bModified = true;
        stats.balancesUpdated++;
      } else {
        balId = generateId_('BAL');
        const newRow = new Array(bHeaders.length).fill('');
        setCol_(newRow, bCol, 'BalanceId', balId);
        setCol_(newRow, bCol, 'ProductId', item.productId);
        setCol_(newRow, bCol, 'WarehouseId', item.warehouseId);
        setCol_(newRow, bCol, 'Qty', afterQty);
        setCol_(newRow, bCol, 'UpdatedAt', now);
        setCol_(newRow, bCol, 'LotNo', item.lotNo);
        setCol_(newRow, bCol, 'WeightKg', item.weightKg);
        setCol_(newRow, bCol, 'StockStatus', item.stockStatus);
        if (isWh03) {
          setCol_(newRow, bCol, 'ItemCode', item.itemCode);
          setCol_(newRow, bCol, 'SpecName', item.specName);
          setCol_(newRow, bCol, 'SpecDetail', item.specDetail);
          setCol_(newRow, bCol, 'FgType', item.fgType);
          setCol_(newRow, bCol, 'CustomerId', item.customerId);
          setCol_(newRow, bCol, 'CustomerName', item.customerName);
          setCol_(newRow, bCol, 'AllocationType', item.allocationType);
          setCol_(newRow, bCol, 'AllocatedCustomerId', item.allocationType === 'CUSTOMER_ORDER' ? item.customerId : '');
          setCol_(newRow, bCol, 'AllocatedCustomerName', item.allocationType === 'CUSTOMER_ORDER' ? item.customerName : '');
          setCol_(newRow, bCol, 'AllocatedSO', item.allocationType === 'CUSTOMER_ORDER' ? item.soNumber : '');
          setCol_(newRow, bCol, 'ReservedQty', item.allocationType === 'CUSTOMER_ORDER' ? item.reservedQty : 0);
          setCol_(newRow, bCol, 'SONumber', item.soNumber);
          setCol_(newRow, bCol, 'JobNo', item.jobNo);
          setCol_(newRow, bCol, 'SpecPackSize', item.specPackSize);
          setCol_(newRow, bCol, 'NetWeightKg', item.netWeightKg);
          setCol_(newRow, bCol, 'CoreWeightKg', item.coreWeightKg);
          setCol_(newRow, bCol, 'GrossWeightKg', item.grossWeightKg);
          setCol_(newRow, bCol, 'LinkStatus', item.linkStatus);
        }
        bData.push(newRow);
        bMap[bKey] = bData.length - 1;
        newBalanceRows.push(newRow);
        stats.balancesCreated++;
      }

      if (item.whGroup === 'WH-01') stats.wh01++;
      else if (item.whGroup === 'WH-02') stats.wh02++;
      else {
        stats.wh03++;
        if (item.allocationType === 'CUSTOMER_ORDER') stats.wh03Customer++;
        else stats.wh03Central++;
        if (item.itemCode) {
          fgSpecUpserts[item.itemCode.toUpperCase()] = {
            ItemCode: item.itemCode,
            SKU: item.sku,
            ProductId: item.productId,
            FgType: item.fgType,
            SpecName: item.specName,
            PackSize: item.specPackSize,
            NetWeightKg: item.netWeightKg,
            CoreWeightKg: item.coreWeightKg,
            GrossWeightKg: item.grossWeightKg,
            Status: 'Active',
            Source: 'OPENING_BALANCE_CSV'
          };
        }
      }

      const delta = Number((afterQty - beforeQty).toFixed(4));
      if (txSheet && txHeaders.length > 0 && delta !== 0) {
        const txType = (beforeQty === 0 && delta > 0) ? 'Initial' : 'Adjust';
        const txQty = txType === 'Initial' ? Math.abs(delta) : delta;
        const noteText = item.note || ('นำเข้ายอดยกมา CSV (' + item.whGroup + (item.lotNo ? ' | LOT: ' + item.lotNo : '') + (isWh03 ? ' | ' + (item.allocationType === 'CENTRAL_STOCK' ? 'สต็อกกลาง' : 'ลูกค้า: ' + item.customerName) : '') + ')');
        const txRow = new Array(txHeaders.length).fill('');
        txHeaders.forEach((h, hIdx) => {
          switch (h) {
            case 'TxId': txRow[hIdx] = generateId_('TX'); break;
            case 'TxType':
            case 'Type': txRow[hIdx] = txType; break;
            case 'DocNo': txRow[hIdx] = batchId; break;
            case 'RefDoc': txRow[hIdx] = refDoc; break;
            case 'Date': txRow[hIdx] = cutoffDate; break;
            case 'ProductId': txRow[hIdx] = item.productId; break;
            case 'FromWarehouse': txRow[hIdx] = ''; break;
            case 'ToWarehouse':
            case 'WarehouseId': txRow[hIdx] = item.warehouseId; break;
            case 'Qty': txRow[hIdx] = txQty; break;
            case 'Unit': txRow[hIdx] = item.unit; break;
            case 'User':
            case 'CreatedBy': txRow[hIdx] = ctx.user.EmpId; break;
            case 'Status': txRow[hIdx] = 'Completed'; break;
            case 'Note': txRow[hIdx] = noteText; break;
            case 'Timestamp':
            case 'CreatedAt': txRow[hIdx] = now; break;
            case 'RequestId': txRow[hIdx] = batchId + '-' + (idx + 1); break;
            case 'Reason': txRow[hIdx] = 'Opening Balance CSV Import (' + mode + ')'; break;
            case 'BeforeQty': txRow[hIdx] = beforeQty; break;
            case 'AfterQty': txRow[hIdx] = afterQty; break;
            case 'LotNo': txRow[hIdx] = item.lotNo; break;
            case 'BalanceId': txRow[hIdx] = balId; break;
            case 'ItemCode': txRow[hIdx] = item.itemCode; break;
            case 'SpecName': txRow[hIdx] = item.specName; break;
            case 'SpecDetail': txRow[hIdx] = item.specDetail; break;
            case 'CustomerId': txRow[hIdx] = item.customerId; break;
            case 'CustomerName': txRow[hIdx] = item.customerName; break;
            case 'SONumber': txRow[hIdx] = item.soNumber; break;
            case 'JobNo': txRow[hIdx] = item.jobNo; break;
            case 'WeightKg': txRow[hIdx] = item.weightKg; break;
          }
        });
        newTxRows.push(txRow);
        stats.txLogged++;
      }
    });

    if (bModified && bData.length > 1) {
      bSheet.getRange(2, 1, bData.length - 1, bHeaders.length).setValues(bData.slice(1));
    } else if (newBalanceRows.length > 0) {
      bSheet.getRange(bLastRow + 1, 1, newBalanceRows.length, bHeaders.length).setValues(newBalanceRows);
    }

    if (txSheet && newTxRows.length > 0) {
      txSheet.getRange(txLastRow + 1, 1, newTxRows.length, txHeaders.length).setValues(newTxRows);
    }

    ['Products', 'StockBalances', 'Transactions', 'FGSpecMaster'].forEach(sn => {
      try { delete _IMS_REQ_SHEET_CACHE_[sn]; } catch (eClr) {}
    });

    Object.keys(fgSpecUpserts).forEach(k => {
      try { upsertFGSpecMasterRow_(ss, fgSpecUpserts[k]); } catch (eSpec) {}
    });

    invalidateReferenceCache_('products');
    invalidateDashboardCache_();
    logAudit_(ctx.user.EmpId, 'Import Opening Balances CSV', {
      batchId: batchId, cutoffDate: cutoffDate, mode: mode, refDoc: refDoc,
      totalRows: validated.length, productsCreated: productsCreated, productsUpdated: productsUpdated, stats: stats
    });
    appendNotification_(
      `นำเข้ายอดยกมา CSV สำเร็จ ${validated.length} รายการ (WH-01: ${stats.wh01}, WH-02 LOT: ${stats.wh02}, WH-03 FG: ${stats.wh03})`,
      'Success', 'ALL', 'นำเข้ายอดยกมา (Opening Balance)', 'IMPORT', batchId
    );

    return okResponse_('นำเข้ายอดยกมาด้วยไฟล์ CSV เรียบร้อยแล้ว (' + validated.length + ' รายการ)', {
      batchId: batchId,
      cutoffDate: cutoffDate,
      mode: mode,
      refDoc: refDoc,
      totalProcessed: validated.length,
      productsCreated: productsCreated,
      productsUpdated: productsUpdated,
      stats: stats
    });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function importExpressPO_(payload, ctx) {
  const lockHeld = !!(payload && payload._lockAlreadyHeld);
  const lock = lockHeld ? null : LockService.getScriptLock();
  if (lock) lock.waitLock(15000);
  try {
    const poNo = String(payload.poNo || '').trim();
    if (!poNo) fail_('INVALID_INPUT', 'ไม่พบเลขที่ใบสั่งซื้อ (PO No.) จากไฟล์');

    const rawItems = Array.isArray(payload.items) ? payload.items : [];
    if (!rawItems.length) fail_('INVALID_INPUT', 'ไม่พบรายการสินค้าในใบสั่งซื้อ');

    let warehouseId = String(payload.warehouseId || '').trim();
    const activeWhs = getCachedWarehouses_().filter(w => String(w.Status) === 'Active');
    if (/^\d{1,2}$/.test(warehouseId)) {
      warehouseId = 'WH-' + warehouseId.padStart(2, '0');
    }
    if (!warehouseId) {
      if (activeWhs.length > 0) warehouseId = String(activeWhs[0].WarehouseId);
      else fail_('INVALID_INPUT', 'ไม่พบคลังสินค้าที่เปิดใช้งานในระบบ');
    } else {
      const resolved = resolveCanonicalWarehouse_(warehouseId, activeWhs);
      if (resolved && String(resolved.Status) === 'Active') {
        warehouseId = String(resolved.WarehouseId);
      } else if ((payload._deferUnknownSku || payload.deferUnknownSku) && activeWhs.length > 0) {
        warehouseId = String(activeWhs[0].WarehouseId);
      } else {
        const whObj = ensureActiveWarehouse_(warehouseId);
        warehouseId = String(whObj.WarehouseId);
      }
    }

    const existingHeaders = getSheetData_('IncomingHeaders');
    const dupPO = existingHeaders.find(h => String(h.PONo || '').trim().toLowerCase() === poNo.toLowerCase() && String(h.BaseStatus) !== 'Cancelled');
    if (dupPO) {
      fail_('DUPLICATE_MASTER', 'เลขที่ใบสั่งซื้อ ' + poNo + ' มีอยู่ในแผนสินค้าเข้าแล้ว (สถานะ: ' + dupPO.BaseStatus + ')');
    }

    let supplierId = String(payload.supplierId || '').trim();
    const supplierCode = String(payload.supplierCode || '').trim();
    const supplierName = String(payload.supplierName || '').trim();
    const existingSuppliers = getSheetData_('Suppliers');

    if (!supplierId && (supplierCode || supplierName)) {
      const matchSup = existingSuppliers.find(s =>
        (supplierCode && String(s.Code || s.SupplierCode || '').trim() === supplierCode) ||
        (supplierName && String(s.Name || s.SupplierName || '').trim().toLowerCase() === supplierName.toLowerCase())
      );
      if (matchSup) {
        supplierId = String(matchSup.SupplierId);
      } else {
        supplierId = generateId_('SUP');
        appendSheetData_('Suppliers', {
          SupplierId: supplierId,
          SupplierCode: supplierCode || ('SUP-' + supplierId.slice(-6)),
          SupplierName: supplierName || ('ผู้จำหน่าย ' + (supplierCode || supplierId)),
          ContactName: '',
          Phone: '',
          Status: 'Active',
          CreatedBy: ctx.user.EmpId,
          CreatedAt: new Date(),
          UpdatedBy: ctx.user.EmpId,
          UpdatedAt: new Date()
        });
      }
    }
    if (!supplierId && existingSuppliers.length > 0) {
      supplierId = String(existingSuppliers[0].SupplierId);
    }

    const existingProducts = getSheetData_('Products');
    const pMap = {};
    const prodById = {};
    existingProducts.forEach(p => {
      if (p.ProductId) prodById[String(p.ProductId)] = p;
      if (p.SKU) pMap[normalizeExpressSku_(p.SKU).toLowerCase()] = p;
    });

    try {
      ensureSheetWithHeaders_(getActiveSs_(), 'ExpressSkuAliases', NEW_SHEET_HEADERS.ExpressSkuAliases);
      const aliases = getSheetData_('ExpressSkuAliases');
      aliases.forEach(a => {
        const aliasKey = normalizeExpressSku_(a.ExpressSKU).toLowerCase();
        const targetProd = prodById[String(a.ProductId || '')] ||
          (a.TargetSKU ? pMap[normalizeExpressSku_(a.TargetSKU).toLowerCase()] : null);
        if (aliasKey && targetProd && !pMap[aliasKey]) {
          pMap[aliasKey] = targetProd;
        }
      });
    } catch (eAlias) {}

    const deferUnknownSku = !!(payload._deferUnknownSku || payload.deferUnknownSku);
    if (deferUnknownSku) {
      const unknownItems = [];
      const seenUnknown = {};
      rawItems.forEach(item => {
        const sku = normalizeExpressSku_(item.sku);
        const qtyVal = Number(item.qty || 0);
        if (!sku || qtyVal <= 0) return;
        const skuKey = sku.toLowerCase();
        if (!pMap[skuKey] && !seenUnknown[skuKey]) {
          seenUnknown[skuKey] = true;
          unknownItems.push({
            sku: sku,
            name: String(item.name || item.desc || item.productName || ('Express ' + sku)).trim(),
            unit: String(item.unit || 'ชิ้น').trim(),
            qty: qtyVal
          });
        }
      });
      if (unknownItems.length > 0) {
        const queuedMappings = enqueuePendingExpressMappings_(poNo, payload, unknownItems, ctx);
        return okResponse_('พักรายการ PO ' + poNo + ' ไว้รอผูก SKU (' + unknownItems.length + ' รายการ)', {
          deferred: true,
          poNo: poNo,
          pendingCount: unknownItems.length,
          unknownSkus: unknownItems.map(u => u.sku),
          queuedMappings: queuedMappings
        });
      }
    }

    const incomingItemsList = [];
    let createdNewProducts = false;
    rawItems.forEach(item => {
      const sku = normalizeExpressSku_(item.sku);
      if (!sku) return;
      const skuKey = sku.toLowerCase();
      let pObj = pMap[skuKey];
      if (!pObj) {
        const newPId = generateId_('PRD');
        const pName = String(item.name || '').trim() || ('สินค้า ' + sku);
        const pUnit = String(item.unit || '').trim() || 'ชิ้น';
        const pCost = Number(item.unitPrice || 0) || 0;
        appendSheetData_('Products', {
          ProductId: newPId,
          SKU: sku,
          Name: pName,
          Category: 'ทั่วไป',
          Unit: pUnit,
          UnitCost: pCost,
          MinStock: 0,
          Status: 'Active',
          RequireLot: 'No',
          CreatedAt: new Date(),
          UpdatedAt: new Date()
        });
        pObj = { ProductId: newPId, SKU: sku, Name: pName, Unit: pUnit };
        pMap[skuKey] = pObj;
        createdNewProducts = true;
      }

      const expQty = Number(item.qty || 0);
      if (expQty > 0) {
        const up = Number(item.unitPrice || 0) || 0;
        const dExpr = String(item.discountExpr || '').trim();
        const rawTot = Number(item.lineTotal || 0) || 0;
        const calcTot = rawTot > 0 ? rawTot : (up > 0 ? parseCascadingDiscount_(expQty * up, dExpr).net : 0);
        incomingItemsList.push({
          ProductId: pObj.ProductId,
          ScheduledQty: expQty,
          POOrderedQty: expQty,
          Unit: pObj.Unit || 'ชิ้น',
          UnitPrice: up,
          DiscountExpr: dExpr,
          LineTotal: calcTot,
          NetUnitCost: expQty > 0 && calcTot > 0 ? Number((calcTot / expQty).toFixed(4)) : up,
          Note: 'PO Line ' + (item.itemNo || '')
        });
      }
    });

    if (createdNewProducts) invalidateReferenceCache_('products');
    if (!incomingItemsList.length) fail_('INVALID_INPUT', 'ไม่พบรายการสินค้าที่มียอดสั่งซื้อมากกว่า 0');

    ensureStandalonePoColumns_();
    const saveRes = saveIncomingPlan_({
      PONo: poNo,
      PODate: String(payload.poDate || Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd')),
      ExpectedDate: String(payload.expectedDate || Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd')),
      SupplierId: supplierId || 'N/A',
      WarehouseId: warehouseId,
      BaseStatus: 'Confirmed',
      Note: '',
      items: incomingItemsList
    }, ctx, { allowCreateFromExpressImport: true, lockAlreadyHeld: true });

    // Persist Express PO pricing onto IncomingItems & IncomingHeaders on first sync
    try {
      let savedIncId = saveRes && saveRes.data && (saveRes.data.IncomingId || saveRes.data.incomingId || (saveRes.data.header && saveRes.data.header.IncomingId));
      if (!savedIncId) {
        const latestHdr = getSheetData_('IncomingHeaders').find(h => String(h.PONo || '').trim().toLowerCase() === poNo.toLowerCase() && String(h.BaseStatus || '') !== 'Cancelled');
        if (latestHdr) savedIncId = latestHdr.IncomingId;
      }
      if (savedIncId) {
        const savedRows = getSheetData_('IncomingItems').filter(r => String(r.IncomingId) === String(savedIncId));
        let subSum = 0;
        savedRows.forEach(r => {
          const matchLn = incomingItemsList.find(x => String(x.ProductId) === String(r.ProductId) && Number(x.POOrderedQty) === Number(r.POOrderedQty));
          if (matchLn && (matchLn.UnitPrice > 0 || matchLn.LineTotal > 0)) {
            subSum += Number(matchLn.LineTotal || 0);
            if (!(Number(r.UnitPrice || 0) > 0 && Number(r.LineTotal || 0) > 0)) {
              updateSheetData_('IncomingItems', 'IncomingItemId', r.IncomingItemId, {
                UnitPrice: matchLn.UnitPrice,
                DiscountExpr: matchLn.DiscountExpr,
                LineTotal: matchLn.LineTotal,
                NetUnitCost: matchLn.NetUnitCost
              });
            }
          }
        });
        if (subSum > 0) {
          const vatAmt = Number((subSum * 0.07).toFixed(2));
          updateSheetData_('IncomingHeaders', 'IncomingId', savedIncId, {
            Subtotal: Number(subSum.toFixed(2)),
            BeforeVat: Number(subSum.toFixed(2)),
            VatRate: 7,
            VatAmount: vatAmt,
            GrandTotal: Number((subSum + vatAmt).toFixed(2))
          });
        }
      }
    } catch (_ePr) {}

    logAudit_(ctx.user.EmpId, 'Import Express PO', { poNo: poNo, itemsCount: incomingItemsList.length });

    return okResponse_('นำเข้าใบสั่งซื้อและสร้างแผนสินค้าเข้าเรียบร้อยแล้ว', {
      poNo: poNo,
      itemsCount: incomingItemsList.length,
      saveResult: saveRes
    });
  } finally {
    if (lock) try { lock.releaseLock(); } catch (e) {}
  }
}

function reconciliationReadRecords_(prefix) {
  return getSheetData_('Settings').filter(r => String(r.Key || '').indexOf(prefix) === 0).map(r => {
    try { return JSON.parse(String(r.Value || '')); } catch (e) { return null; }
  }).filter(Boolean);
}

function reconciliationGetRecord_(key) {
  const row = getSheetData_('Settings').find(r => String(r.Key || '') === key);
  if (!row) return null;
  try { return JSON.parse(String(row.Value || '')); } catch (e) { fail_('DATA_INTEGRITY_ISSUE', 'ข้อมูลกระทบยอดเสียหาย กรุณาติดต่อผู้ดูแล'); }
}

function reconciliationPutRecord_(key, value, description) {
  const ss = getActiveSs_(), sheet = ss.getSheetByName('Settings');
  if (!sheet) fail_('CONFIG_ERROR', 'ไม่พบชีต Settings เดิม');
  const data = sheet.getDataRange().getValues(), headers = data[0].map(String);
  const keyCol = headers.indexOf('Key'), valueCol = headers.indexOf('Value'), descCol = headers.indexOf('Description');
  if (keyCol < 0 || valueCol < 0) fail_('DATA_INTEGRITY_ISSUE', 'โครงสร้างชีต Settings ไม่รองรับการจัดเก็บข้อมูล');
  const json = JSON.stringify(value);
  if (json.length > 45000) fail_('PAYLOAD_TOO_LARGE', 'ข้อมูลรอบกระทบยอดมีขนาดเกินขีดจำกัด กรุณาแบ่งไฟล์เป็นหลายรอบ');
  let row = -1;
  for (let i = 1; i < data.length; i++) if (String(data[i][keyCol]) === key) { row = i + 1; break; }
  if (row < 0) { row = sheet.getLastRow() + 1; sheet.getRange(row, keyCol + 1).setValue(key); }
  sheet.getRange(row, valueCol + 1).setValue(json);
  if (descCol >= 0) sheet.getRange(row, descCol + 1).setValue(description || '');
}

function reconciliationPutItems_(batchId, items) {
  const base = 'RECON_ITEMS:' + batchId;
  const chunks = []; let chunk = [];
  items.forEach(item => {
    const next = chunk.concat([item]);
    if (chunk.length && JSON.stringify(next).length > 35000) { chunks.push(chunk); chunk = [item]; } else chunk = next;
  });
  if (chunk.length) chunks.push(chunk);
  chunks.forEach((part, i) => reconciliationPutRecord_(base + ':' + (i + 1), part, 'Stock reconciliation items'));
  reconciliationPutRecord_(base, { chunks: chunks.length }, 'Stock reconciliation items index');
}

function reconciliationGetItems_(batchId) {
  const base = 'RECON_ITEMS:' + batchId, index = reconciliationGetRecord_(base);
  if (!index) return [];
  if (Array.isArray(index)) return index;
  const result = [];
  for (let i = 1; i <= Number(index.chunks || 0); i++) {
    const part = reconciliationGetRecord_(base + ':' + i);
    if (Array.isArray(part)) result.push(...part);
  }
  return result;
}

function reconciliationDeleteRecord_(key) {
  const sheet = getActiveSs_().getSheetByName('Settings');
  if (!sheet) return;
  const data = sheet.getDataRange().getValues(), headers = data[0].map(String), col = headers.indexOf('Key');
  for (let i = data.length - 1; i >= 1; i--) if (String(data[i][col]) === key) sheet.deleteRow(i + 1);
}

function saveReconciliationBatch_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const title = String(payload.title || '').trim(), cutoffDate = String(payload.cutoffDate || '').trim();
    const warehouseId = String(payload.warehouseId || 'ALL').trim(), actionType = String(payload.actionType || 'draft').toLowerCase();
    const note = String(payload.note || '').trim(), items = Array.isArray(payload.items) ? payload.items : [];
    if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(cutoffDate)) fail_('INVALID_INPUT', 'กรุณาระบุชื่อรอบและวันที่ Cut-off ให้ถูกต้อง');
    if (!items.length) fail_('INVALID_INPUT', 'ไม่พบรายการสินค้าที่ต้องการกระทบยอด');
    if (!['draft', 'submit'].includes(actionType)) fail_('INVALID_INPUT', 'สถานะคำขอกระทบยอดไม่ถูกต้อง');
    let canonWhId = 'ALL';
    if (warehouseId !== 'ALL') {
      const whObj = ensureActiveWarehouse_(warehouseId);
      canonWhId = String(whObj.WarehouseId);
    }
    const products = getCachedProductCatalog_(), skuMap = {};
    products.forEach(p => { const k = normalizeExpressSku_(p.SKU); if (k) skuMap[k] = p; });
    const now = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    const batchId = Utilities.getUuid(), batchNo = 'RECON-' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd-HHmmss');
    const seen = {}, rows = []; let matchCount = 0, surplusCount = 0, shortageCount = 0, netVarianceQty = 0, netVarianceValue = 0, absoluteVarianceValue = 0;

    items.forEach((it, idx) => {
      const sku = String(it.sku || '').trim(), key = normalizeExpressSku_(sku);
      if (!sku) fail_('INVALID_INPUT', 'รายการลำดับ ' + (idx + 1) + ' ไม่มี SKU');
      if (seen[key]) fail_('INVALID_INPUT', 'พบ SKU ซ้ำในไฟล์กระทบยอด: ' + sku); seen[key] = true;
      const product = skuMap[key], expressQty = Number(it.expressQty), jmsQty = Number(it.jmsQty);
      const cost = Number(it.unitCost || (product && product.UnitCost) || 0);
      if (!Number.isFinite(expressQty) || !Number.isFinite(jmsQty) || !Number.isFinite(cost) || cost < 0) fail_('INVALID_INPUT', 'จำนวนหรือต้นทุนไม่ถูกต้อง: ' + sku);
      const diff = Number((expressQty - jmsQty).toFixed(4)), value = Number((diff * cost).toFixed(2));
      if (diff === 0) matchCount++; else if (diff > 0) surplusCount++; else shortageCount++;
      if (actionType === 'submit' && diff !== 0 && (!String(it.varianceReason || '').trim() || !String(it.refDoc || '').trim())) {
        fail_('INVALID_INPUT', 'กรุณาระบุสาเหตุและเอกสารอ้างอิงของผลต่างให้ครบ: ' + sku);
      }
      netVarianceQty += diff; netVarianceValue += value; absoluteVarianceValue += Math.abs(value);
      rows.push({
        itemId: Utilities.getUuid(), sku: sku, barcode: String(it.barcode || (product && product.Barcode) || ''),
        productName: String(it.productName || it.name || (product && product.Name) || ''),
        category: String(it.category || (product && product.Category) || ''),
        unit: String(it.unit || (product && product.Unit) || ''), unitCost: cost,
        expressQty: expressQty, jmsQty: jmsQty, diffQty: diff, diffValue: value,
        status: diff === 0 ? 'Match' : diff > 0 ? 'Surplus' : 'Shortage',
        varianceReason: String(it.varianceReason || ''), refDoc: String(it.refDoc || ''), actionNote: String(it.actionNote || '')
      });
    });

    const status = actionType === 'submit' ? 'Pending Approval' : 'Draft';
    const batch = {
      batchId: batchId, batchNo: batchNo, title: title, cutoffDate: cutoffDate, warehouseId: canonWhId, status: status,
      totalItems: rows.length, matchCount: matchCount, surplusCount: surplusCount, shortageCount: shortageCount,
      netVarianceQty: Number(netVarianceQty.toFixed(4)), netVarianceValue: Number(netVarianceValue.toFixed(2)),
      absoluteVarianceValue: Number(absoluteVarianceValue.toFixed(2)), note: note,
      submittedBy: String(ctx.user.EmpId || ''), submittedAt: now, approvedBy: '', approvedAt: '',
      rejectedBy: '', rejectedAt: '', rejectReason: '', stockAdjusted: 'No', createdAt: now, updatedAt: now
    };
    reconciliationPutRecord_('RECON_BATCH:' + batchId, batch, 'Stock reconciliation batch');
    try { reconciliationPutItems_(batchId, rows); }
    catch (e) { reconciliationDeleteRecord_('RECON_BATCH:' + batchId); throw e; }

    logAudit_(ctx.user.EmpId, 'Create Reconciliation Batch', { batchNo: batchNo, status: status, itemCount: rows.length });
    if (status === 'Pending Approval') {
      appendNotification_(`ส่งรอบกระทบยอดสต็อก ${batchNo} (${title}) รออนุมัติ`, 'Info', 'Manager', 'กระทบยอดสต็อก Express', 'RECON', batchId);
    }
    return okResponse_(status === 'Pending Approval' ? 'ส่งรอบกระทบยอดเพื่อขออนุมัติแล้ว' : 'บันทึกร่างการกระทบยอดแล้ว', {
      batchId: batchId, batchNo: batchNo, status: status, totalItems: rows.length, matchCount: matchCount,
      surplusCount: surplusCount, shortageCount: shortageCount,
      absoluteVarianceValue: hasPermission_(ctx.user, 'VALUATION_VIEW') ? batch.absoluteVarianceValue : 0
    });
  } finally { lock.releaseLock(); }
}

function getReconciliationBatches_(payload, ctx) {
  const warehouses = getCachedWarehouses_();
  const canVal = hasPermission_(ctx.user, 'VALUATION_VIEW');
  const batches = reconciliationReadRecords_('RECON_BATCH:').map(b => {
    const whObj = b.warehouseId === 'ALL' ? null : resolveCanonicalWarehouse_(b.warehouseId, warehouses);
    return Object.assign({}, b, {
      BatchId: b.batchId, BatchNo: b.batchNo, Title: b.title, CutoffDate: b.cutoffDate,
      WarehouseId: b.warehouseId, WarehouseName: b.warehouseId === 'ALL' ? 'ทุกคลังสินค้า' : (whObj ? whObj.Name : b.warehouseId),
      Status: b.status, TotalItems: b.totalItems, MatchCount: b.matchCount, SurplusCount: b.surplusCount, ShortageCount: b.shortageCount,
      NetVarianceValue: canVal ? Number(b.netVarianceValue || 0) : 0,
      AbsoluteVarianceValue: canVal ? Number(b.absoluteVarianceValue || 0) : 0,
      CreatedBy: b.submittedBy, CreatedAt: b.createdAt, SubmittedBy: b.submittedBy, SubmittedAt: b.submittedAt,
      ApprovedBy: b.approvedBy, ApprovedAt: b.approvedAt, RejectedBy: b.rejectedBy, RejectedAt: b.rejectedAt, RejectReason: b.rejectReason,
      CancelledBy: b.cancelledBy, CancelledAt: b.cancelledAt, CancelReason: b.cancelReason,
      RequiresExecutiveApproval: Number(b.absoluteVarianceValue || 0) >= 50000 ? 'Yes' : 'No'
    });
  });
  batches.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return okResponse_('สำเร็จ', { batches: batches });
}

function getReconciliationBatchDetails_(payload, ctx) {
  const id = String(payload.batchId || '').trim();
  if (!id) fail_('INVALID_INPUT', 'กรุณาระบุ BatchId');
  const b = reconciliationGetRecord_('RECON_BATCH:' + id);
  if (!b) fail_('NOT_FOUND', 'ไม่พบรอบกระทบยอด');
  const warehouses = getCachedWarehouses_();
  const whObj = b.warehouseId === 'ALL' ? null : resolveCanonicalWarehouse_(b.warehouseId, warehouses);
  const rawItems = reconciliationGetItems_(id), canValue = hasPermission_(ctx.user, 'VALUATION_VIEW');
  const batch = Object.assign({}, b, {
    absoluteVarianceValue: canValue ? b.absoluteVarianceValue : 0,
    BatchId: b.batchId, BatchNo: b.batchNo, Title: b.title, CutoffDate: b.cutoffDate,
    WarehouseId: b.warehouseId, WarehouseName: b.warehouseId === 'ALL' ? 'ทุกคลังสินค้า' : (whObj ? whObj.Name : b.warehouseId),
    Status: b.status, TotalItems: b.totalItems, MatchCount: b.matchCount, SurplusCount: b.surplusCount, ShortageCount: b.shortageCount,
    NetVarianceValue: canValue ? Number(b.netVarianceValue || 0) : 0,
    AbsoluteVarianceValue: canValue ? Number(b.absoluteVarianceValue || 0) : 0,
    CreatedBy: b.submittedBy, CreatedAt: b.createdAt, SubmittedBy: b.submittedBy, SubmittedAt: b.submittedAt,
    ApprovedBy: b.approvedBy, ApprovedAt: b.approvedAt, RejectedBy: b.rejectedBy, RejectedAt: b.rejectedAt, RejectReason: b.rejectReason,
    RequiresExecutiveApproval: Number(b.absoluteVarianceValue || 0) >= 50000 ? 'Yes' : 'No'
  });
  const items = rawItems.map(it => Object.assign({}, it, {
    unitCost: canValue ? it.unitCost : 0, diffValue: canValue ? it.diffValue : 0,
    ItemId: it.itemId, SKU: it.sku, Barcode: it.barcode, ProductName: it.productName, Category: it.category, Unit: it.unit,
    UnitCost: canValue ? it.unitCost : 0, ExpressQty: it.expressQty, JmsQty: it.jmsQty,
    DiffQty: it.diffQty, VarianceQty: it.diffQty, DiffValue: canValue ? it.diffValue : 0, VarianceValue: canValue ? it.diffValue : 0,
    Status: it.status, VarianceReason: it.varianceReason, RefDoc: it.refDoc
  }));
  return okResponse_('สำเร็จ', { batch: batch, items: items });
}

function approveReconciliationBatch_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const id = String(payload.batchId || '').trim();
    if (!id) fail_('INVALID_INPUT', 'กรุณาระบุ BatchId');
    const b = reconciliationGetRecord_('RECON_BATCH:' + id);
    if (!b) fail_('NOT_FOUND', 'ไม่พบรอบการกระทบยอด');
    if (b.status !== 'Pending Approval') fail_('INVALID_STATUS', 'อนุมัติได้เฉพาะรอบที่ส่งขออนุมัติแล้ว');
    if (String(b.submittedBy) === String(ctx.user.EmpId) && !['Admin', 'Manager'].includes(String(ctx.user.Role))) {
      fail_('SEPARATION_OF_DUTIES', 'ผู้จัดทำไม่สามารถอนุมัติรอบของตนเองได้');
    }
    if (Number(b.absoluteVarianceValue || 0) >= 50000 && !['Admin', 'Manager'].includes(String(ctx.user.Role))) {
      fail_('PERMISSION_DENIED', 'ผลต่างตั้งแต่ 50,000 บาทขึ้นไป ต้องได้รับอนุมัติจากผู้บริหาร / ผู้จัดการ');
    }
    const items = reconciliationGetItems_(id);
    if (!items.length) fail_('DATA_INTEGRITY_ISSUE', 'ไม่มีรายการสินค้าในรอบนี้');
    const doAdjust = payload.adjustStock === true || String(payload.adjustStock) === 'true';
    let adjustedCount = 0;

    if (doAdjust) {
      const wid = String(b.warehouseId || '');
      if (!wid || wid === 'ALL') fail_('INVALID_INPUT', 'ปรับอัตโนมัติได้เฉพาะรอบที่เลือกคลังเดียว กรุณาสร้างรอบแยกตามคลัง');
      const whObj = ensureActiveWarehouse_(wid);
      const canonWhId = String(whObj.WarehouseId);
      const warehousesList = getCachedWarehouses_();
      const bySku = {}, balances = getSheetData_('StockBalances');
      getCachedProductCatalog_().forEach(p => { bySku[normalizeExpressSku_(p.SKU)] = p; });
      const receive = [], issue = [];

      items.forEach(it => {
        const diff = Number(it.diffQty || 0);
        if (!diff) return;
        const p = bySku[normalizeExpressSku_(it.sku)];
        if (!p || String(p.Status) !== 'Active') fail_('PRODUCT_NOT_FOUND', 'ไม่พบสินค้า Active: ' + it.sku);
        if (diff > 0) {
          receive.push({ productId: String(p.ProductId), qty: diff, unit: p.Unit || it.unit || 'ชิ้น' });
        } else {
          const curQty = balances
            .filter(x => String(x.ProductId) === String(p.ProductId) && sameWarehouseId_(x.WarehouseId, canonWhId, warehousesList))
            .reduce((s, x) => s + Number(x.Qty || 0), 0);
          if (curQty < Math.abs(diff)) fail_('INSUFFICIENT_STOCK', 'ยอด JMS ไม่พอปรับลด SKU ' + it.sku);
          issue.push({ productId: String(p.ProductId), qty: Math.abs(diff), unit: p.Unit || it.unit || 'ชิ้น' });
        }
      });

      const suffix = String(b.batchNo).replace(/[^a-zA-Z0-9-]/g, '');
      const date = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
      if (receive.length) {
        processTransactionCore_({
          type: 'Receive', docNo: 'RECON-IN-' + suffix, refDoc: b.batchNo, date: date,
          reason: 'ปรับเพิ่มหลังอนุมัติกระทบยอด ' + b.batchNo, note: 'ปรับหลังอนุมัติกระทบยอด ' + b.batchNo,
          requestId: Utilities.getUuid(), items: receive.map(x => ({ productId: x.productId, qty: x.qty, unit: x.unit, toWarehouse: canonWhId }))
        }, ctx.user);
      }
      if (issue.length) {
        processTransactionCore_({
          type: 'Issue', docNo: 'RECON-OUT-' + suffix, refDoc: b.batchNo, date: date,
          reason: 'ปรับลดหลังอนุมัติกระทบยอด ' + b.batchNo, note: 'ปรับหลังอนุมัติกระทบยอด ' + b.batchNo,
          requestId: Utilities.getUuid(), items: issue.map(x => ({ productId: x.productId, qty: x.qty, unit: x.unit, fromWarehouse: canonWhId }))
        }, ctx.user);
      }
      adjustedCount = receive.length + issue.length;
    }

    b.status = 'Approved';
    b.approvedBy = String(ctx.user.Name || ctx.user.EmpId);
    b.approvedAt = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    b.stockAdjusted = doAdjust ? 'Yes (' + adjustedCount + ' items)' : 'No';
    b.updatedAt = b.approvedAt;
    reconciliationPutRecord_('RECON_BATCH:' + id, b, 'Stock reconciliation batch');
    logAudit_(ctx.user.EmpId, 'Approve Reconciliation Batch', { batchNo: b.batchNo, adjustStock: doAdjust, adjustedCount: adjustedCount });
    appendNotification_(`อนุมัติรอบกระทบยอด ${b.batchNo}` + (doAdjust ? ` และปรับยอดสต็อก ${adjustedCount} รายการแล้ว` : ''), 'Success', 'ALL', 'อนุมัติรอบกระทบยอด', 'RECON', id);
    return okResponse_('อนุมัติรอบกระทบยอดแล้ว' + (doAdjust ? ' และบันทึกการเคลื่อนไหวสต็อกแล้ว' : ''), { batchId: id, status: 'Approved', stockAdjusted: doAdjust, adjustedCount: adjustedCount });
  } finally { lock.releaseLock(); }
}

function rejectReconciliationBatch_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const id = String(payload.batchId || '').trim(), reason = String(payload.reason || '').trim();
    if (!id || !reason) fail_('INVALID_INPUT', 'กรุณาระบุรอบและเหตุผลการไม่อนุมัติ');
    const b = reconciliationGetRecord_('RECON_BATCH:' + id);
    if (!b) fail_('NOT_FOUND', 'ไม่พบรอบกระทบยอด');
    if (b.status !== 'Pending Approval') fail_('INVALID_STATUS', 'ส่งคืนได้เฉพาะรอบที่รออนุมัติ');
    b.status = 'Rejected';
    b.rejectedBy = String(ctx.user.Name || ctx.user.EmpId);
    b.rejectedAt = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    b.rejectReason = reason;
    b.updatedAt = b.rejectedAt;
    reconciliationPutRecord_('RECON_BATCH:' + id, b, 'Stock reconciliation batch');
    logAudit_(ctx.user.EmpId, 'Reject Reconciliation Batch', { batchNo: b.batchNo, reason: reason });
    return okResponse_('ส่งคืนรอบกระทบยอดพร้อมเหตุผลแล้ว', { batchId: id, status: 'Rejected', reason: reason });
  } finally { lock.releaseLock(); }
}

function cancelReconciliationBatch_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const id = String(payload.batchId || '').trim();
    const reason = String(payload.reason || '').trim();
    if (!id) fail_('INVALID_INPUT', 'กรุณาระบุรหัสรอบกระทบยอดที่ต้องการยกเลิก');
    const b = reconciliationGetRecord_('RECON_BATCH:' + id);
    if (!b) fail_('NOT_FOUND', 'ไม่พบรอบกระทบยอด');
    if (b.status !== 'Pending Approval' && b.status !== 'Draft') {
      fail_('INVALID_STATUS', 'ยกเลิกได้เฉพาะรอบที่รออนุมัติหรือแบบร่างเท่านั้น (สถานะปัจจุบัน: ' + b.status + ')');
    }
    const isCreator = String(b.submittedBy) === String(ctx.user.EmpId);
    const isManagerOrAdmin = ['Admin', 'Manager'].includes(ctx.user.Role);
    if (!isCreator && !isManagerOrAdmin) {
      fail_('PERMISSION_DENIED', 'เฉพาะผู้จัดทำหรือผู้จัดการ/ผู้ดูแลระบบเท่านั้นที่สามารถยกเลิกรอบนี้ได้');
    }
    b.status = 'Cancelled';
    b.cancelledBy = String(ctx.user.Name || ctx.user.EmpId);
    b.cancelledAt = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    b.cancelReason = reason || 'ยกเลิกโดยผู้ใช้งาน';
    b.updatedAt = b.cancelledAt;
    reconciliationPutRecord_('RECON_BATCH:' + id, b, 'Stock reconciliation batch');
    logAudit_(ctx.user.EmpId, 'Cancel Reconciliation Batch', { batchNo: b.batchNo, reason: reason });
    return okResponse_('ยกเลิกรอบกระทบยอดเรียบร้อยแล้ว', { batchId: id, status: 'Cancelled', reason: reason });
  } finally { lock.releaseLock(); }
}

function getInventoryValuationReport_(payload, ctx) {
  const warehouseFilter = String(payload.warehouseId || '').trim();
  const categoryFilter = String(payload.category || '').trim();
  const statusFilter = String(payload.status || 'ALL').trim().toUpperCase();
  const force = payload && payload.force === true;
  const cacheKey = 'JSV_VAL_V1_' + getHotCacheVersion_() + '_' + warehouseFilter + '_' + categoryFilter + '_' + statusFilter;
  if (!force) {
    const cached = getChunkedScriptCache_(cacheKey);
    if (cached) return okResponse_('สำเร็จ', Object.assign({}, cached, { cached: true }));
  }

  const products = getCachedProductCatalog_().filter(p => String(p.Status) !== 'Inactive');
  const balances = getSheetData_('StockBalances');
  const warehouses = getCachedWarehouses_();

  const productBalances = {};
  const whProductPresence = {};
  balances.forEach(b => {
    const pid = String(b.ProductId).trim();
    const wid = String(b.WarehouseId).trim();
    if (warehouseFilter && !sameWarehouseId_(wid, warehouseFilter, warehouses)) return;
    whProductPresence[pid] = true;
    if (!productBalances[pid]) productBalances[pid] = 0;
    productBalances[pid] += Number(b.Qty || 0);
  });

  let totalAssetValue = 0, totalNegativeValue = 0, negativeCount = 0, zeroCount = 0, positiveCount = 0, lowStockCount = 0;
  const items = [];

  products.forEach(p => {
    const pid = String(p.ProductId).trim();
    if (categoryFilter && String(p.Category || '') !== categoryFilter) return;
    if (warehouseFilter && !whProductPresence[pid]) return;

    const qty = productBalances[pid] !== undefined ? productBalances[pid] : 0;
    const cost = Number(p.UnitCost || 0);
    const minStock = Number(p.MinStock || 0);
    const val = qty * cost;

    let stockStatus = 'Normal';
    if (qty > 0) {
      positiveCount++;
      totalAssetValue += val;
      if (minStock > 0 && qty <= minStock) {
        stockStatus = 'LowStock';
        lowStockCount++;
      }
    } else if (qty < 0) {
      negativeCount++;
      totalNegativeValue += Math.abs(val);
      stockStatus = 'Negative';
    } else {
      zeroCount++;
      stockStatus = 'Out';
    }

    if (statusFilter === 'POSITIVE' && qty <= 0) return;
    if (statusFilter === 'NEGATIVE' && qty >= 0) return;
    if (statusFilter === 'ZERO' && qty !== 0) return;
    if ((statusFilter === 'LOW' || statusFilter === 'LOWSTOCK') && (qty <= 0 || minStock <= 0 || qty > minStock)) return;

    items.push({
      productId: pid,
      sku: String(p.SKU || ''),
      barcode: String(p.Barcode || ''),
      name: String(p.Name || ''),
      category: String(p.Category || 'ทั่วไป'),
      unit: String(p.Unit || 'ชิ้น'),
      unitCost: cost,
      minStock: minStock,
      currentQty: qty,
      totalValue: val,
      stockStatus: stockStatus,
      qty: qty
    });
  });

  items.sort((a, b) => b.totalValue - a.totalValue);

  const valResult = {
    summary: {
      totalAssetValue: totalAssetValue,
      totalNegativeValue: totalNegativeValue,
      positiveCount: positiveCount,
      negativeCount: negativeCount,
      zeroCount: zeroCount,
      lowStockCount: lowStockCount,
      totalSKUs: items.length
    },
    items: items
  };
  putChunkedScriptCache_(cacheKey, valResult, 90);
  return okResponse_('สำเร็จ', valResult);
}

// =========================================================================
// PURCHASE REQUISITIONS (PR) & PENDING TASKS
// =========================================================================
function savePurchaseRequisition_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const reqId = ctx.requestId || (payload && payload.requestId) || '';
    if (checkIdempotency_(reqId, 'savePurchaseRequisition')) fail_('DUPLICATE_REQUEST', 'คำขอนี้ถูกประมวลผลไปแล้ว');

    const rawWarehouseId = String(payload.warehouseId || '').trim();
    const expectedDate = String(payload.expectedDate || '').trim();
    const supplierId = String(payload.supplierId || '').trim();
    const note = String(payload.note || '').trim();
    const items = Array.isArray(payload.items) ? payload.items : [];

    if (!rawWarehouseId) fail_('INVALID_INPUT', 'กรุณาระบุคลังสินค้าที่ต้องการขอซื้อเข้า');
    const whObj = ensureActiveWarehouse_(rawWarehouseId);
    const warehouseId = String(whObj.WarehouseId);
    if (!expectedDate || !/^\d{4}-\d{2}-\d{2}$/.test(expectedDate)) fail_('INVALID_INPUT', 'กรุณาระบุวันที่ต้องการสินค้า (Expected Date) ให้ถูกต้อง (YYYY-MM-DD)');
    if (!items.length) fail_('INVALID_INPUT', 'กรุณาเพิ่มรายการสินค้าในใบขอซื้ออย่างน้อย 1 รายการ');

    const products = getCachedProductCatalog_();
    const prodMap = {};
    products.forEach(p => { prodMap[String(p.ProductId)] = p; });

    const validItems = [];
    items.forEach((it, idx) => {
      const pid = String(it.productId || it.ProductId || '').trim();
      const qty = Number(it.qty || it.Qty || 0);
      if (!pid || !prodMap[pid]) fail_('INVALID_INPUT', 'รายการสินค้าลำดับที่ ' + (idx + 1) + ' ไม่ถูกต้องในระบบ');
      if (!Number.isFinite(qty) || qty <= 0) fail_('INVALID_INPUT', 'จำนวนขอซื้อของสินค้า ' + (prodMap[pid].Name || pid) + ' ต้องมากกว่า 0');
      validItems.push({
        productId: pid,
        qty: qty,
        unit: String(it.unit || prodMap[pid].Unit || '').trim(),
        note: String(it.note || '').trim()
      });
    });

    if (payload.incomingId) return editPendingPR_(payload, ctx, validItems, warehouseId);
    const now = new Date();
    const nowStr = Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    const datePrefix = Utilities.formatDate(now, 'Asia/Bangkok', 'yyMM');

    const existingHeaders = getSheetData_('IncomingHeaders');
    let seq = 1;
    existingHeaders.forEach(h => {
      const doc = String(h.PONo || '');
      if (doc.indexOf('PR-' + datePrefix) === 0) {
        const parts = doc.split('-');
        if (parts.length >= 3) {
          const num = parseInt(parts[2], 10);
          if (!isNaN(num) && num >= seq) seq = num + 1;
        }
      }
    });

    const prDocNo = 'PR-' + datePrefix + '-' + ('000' + seq).slice(-4);
    const incomingId = 'PR-' + Utilities.getUuid();
    const requesterName = ctx.user.Name ? String(ctx.user.Name).trim() : ctx.user.EmpId;

    const headerRec = {
      IncomingId: incomingId,
      PONo: prDocNo,
      PODate: Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd'),
      SupplierId: supplierId,
      Purchaser: requesterName,
      ExpectedDate: expectedDate,
      WarehouseId: warehouseId,
      BaseStatus: 'PR_PENDING',
      DueStatus: 'Normal',
      Note: (note ? note + ' | ' : '') + 'ใบขอซื้อจากฝ่ายคลัง โดย ' + ctx.user.EmpId,
      AttachmentUrl: '',
      CreatedBy: ctx.user.EmpId,
      CreatedAt: nowStr,
      UpdatedBy: ctx.user.EmpId,
      UpdatedAt: nowStr
    };

    const itemRecs = validItems.map(it => ({
      IncomingItemId: Utilities.getUuid(),
      IncomingId: incomingId,
      ProductId: it.productId,
      POOrderedQty: it.qty,
      ScheduledQty: it.qty,
      ReceivedQty: 0,
      CancelledRemainingQty: 0,
      RemainingQty: it.qty,
      Unit: it.unit,
      ExpectedDate: expectedDate,
      BaseStatus: 'PR_PENDING',
      DueStatus: 'Normal',
      Note: it.note,
      CreatedAt: nowStr,
      UpdatedAt: nowStr
    }));

    let headerWrite = null;
    try {
      headerWrite = appendSheetRows_('IncomingHeaders', [headerRec]);
      appendSheetRows_('IncomingItems', itemRecs);
    } catch (writeErr) {
      if (headerWrite && headerWrite.sheet && headerWrite.count === 1) {
        try { headerWrite.sheet.deleteRow(headerWrite.startRow); } catch (rollbackErr) { console.error('PR header rollback failed', rollbackErr); }
      }
      throw writeErr;
    }

    markIdempotency_(reqId, 'savePurchaseRequisition', ctx.user.EmpId);
    logAudit_(ctx.user.EmpId, 'CREATE_PR', 'สร้างใบขอซื้อ ' + prDocNo + ' (' + validItems.length + ' รายการ) ส่งขออนุมัติ');
    appendNotification_('ใบขอซื้อใหม่ ' + prDocNo + ' รอการตรวจสอบอนุมัติ (' + validItems.length + ' รายการ)', 'Info', 'Manager', 'ใบขอซื้อใหม่ (PR)', 'PR', incomingId);
    try {
      if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendPurchaseRequisitionAlert === 'function') {
        const whObjPr = getCachedWarehouses_().find(w => String(w.WarehouseId) === String(headerRec.WarehouseId)) || {};
        JSV_NOTIFY.sendPurchaseRequisitionAlert({
          event: 'CREATED',
          prNo: prDocNo,
          warehouseName: whObjPr.Name || whObjPr.WarehouseName || headerRec.WarehouseId || '-',
          expectedDate: String(headerRec.ExpectedDate || ''),
          actor: ctx.user.Name || ctx.user.EmpId,
          note: String(headerRec.Note || ''),
          items: validItems.map(vi => ({
            sku: vi.product ? vi.product.SKU : vi.ProductId,
            name: vi.product ? vi.product.Name : '',
            qty: vi.qty,
            unit: vi.unit || (vi.product ? vi.product.Unit : '')
          }))
        });
      }
    } catch (_ePrCreateTg) {}

    return okResponse_('สร้างใบขอซื้อ ' + prDocNo + ' สำเร็จ รอการอนุมัติ', {
      prDocNo: prDocNo,
      incomingId: incomingId,
      itemCount: validItems.length
    });
  } finally {
    lock.releaseLock();
  }
}

function approvePurchaseRequisition_(payload, ctx) {
  requirePermission_(ctx, 'PR_APPROVE');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const incomingId = String(payload.incomingId || '').trim();
    if (!incomingId) fail_('INVALID_INPUT', 'กรุณาระบุรหัสใบขอซื้อ (IncomingId)');

    const headers = getSheetData_('IncomingHeaders');
    const header = headers.find(h => String(h.IncomingId) === incomingId);
    if (!header) fail_('NOT_FOUND', 'ไม่พบเอกสารใบขอซื้อนี้ในระบบ');

    if (normalizeLoginText_(header.CreatedBy) === normalizeLoginText_(ctx.user.EmpId)) fail_('SEPARATION_OF_DUTIES','ผู้ขอซื้อพิจารณาเอกสารของตัวเองไม่ได้');
    if (payload.revision === undefined || payload.revision === null || payload.revision === '' || Number(payload.revision) !== Number(header.Revision || 0)) fail_('CONFLICT','ใบขอซื้อถูกแก้ไขระหว่างตรวจสอบหรือข้อมูล Revision ไม่ตรง กรุณาเปิดรายละเอียดใหม่');
    const currentPrSt = normalizePRStatusBackend_(header.BaseStatus);
    if (currentPrSt !== 'PR_PENDING') {
      fail_('INVALID_STATUS', 'ใบขอซื้อนี้ไม่ได้อยู่ในสถานะรออนุมัติ (สถานะปัจจุบัน: ' + header.BaseStatus + ')');
    }

    const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    const approverNote = String(payload.note || '').trim();
    const updatedNote = (header.Note ? header.Note + ' | ' : '') + 'อนุมัติโดย ' + (ctx.user.Name || ctx.user.EmpId) + ' เมื่อ ' + nowStr + (approverNote ? (' [' + approverNote + ']') : '');

    updateSheetRow_('IncomingHeaders', 'IncomingId', incomingId, {
      BaseStatus: 'PR_APPROVED',
      ApprovedBy: ctx.user.EmpId, ApprovedName: ctx.user.Name, ApprovedAt: nowStr,
      Revision: Number(header.Revision || 0) + 1,
      UpdatedBy: ctx.user.EmpId,
      UpdatedAt: nowStr,
      Note: updatedNote
    });

    const items = getSheetData_('IncomingItems').filter(it => String(it.IncomingId) === incomingId);
    items.forEach(it => {
      updateSheetRow_('IncomingItems', 'IncomingItemId', String(it.IncomingItemId), {
        BaseStatus: 'PR_APPROVED',
        UpdatedAt: nowStr
      });
    });

    logAudit_(ctx.user.EmpId, 'APPROVE_PR', 'อนุมัติใบขอซื้อ ' + header.PONo);
    appendNotification_('ใบขอซื้อ ' + header.PONo + ' ได้รับการอนุมัติแล้ว พร้อมส่งเปิด PO ใน Express', 'Success', header.CreatedBy || 'ALL', 'อนุมัติใบขอซื้อ (PR)', 'PR', incomingId);
    try {
      if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendPurchaseRequisitionAlert === 'function') {
        const whObjPr = getCachedWarehouses_().find(w => String(w.WarehouseId) === String(header.WarehouseId)) || {};
        JSV_NOTIFY.sendPurchaseRequisitionAlert({
          event: 'APPROVED',
          prNo: header.PONo,
          warehouseName: whObjPr.Name || whObjPr.WarehouseName || header.WarehouseId || '-',
          expectedDate: String(header.ExpectedDate || ''),
          actor: ctx.user.Name || ctx.user.EmpId,
          note: approverNote
        });
      }
    } catch (_ePrAppTg) {}

    return okResponse_('อนุมัติใบขอซื้อ ' + header.PONo + ' สำเร็จ', { prDocNo: header.PONo });
  } finally {
    lock.releaseLock();
  }
}

function rejectPurchaseRequisition_(payload, ctx) {
  requirePermission_(ctx, 'PR_APPROVE');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const incomingId = String(payload.incomingId || '').trim();
    const reason = String(payload.reason || '').trim();
    if (!incomingId) fail_('INVALID_INPUT', 'กรุณาระบุรหัสใบขอซื้อ (IncomingId)');
    if (!reason) fail_('INVALID_INPUT', 'กรุณาระบุเหตุผลในการไม่อนุมัติใบขอซื้อ');

    const headers = getSheetData_('IncomingHeaders');
    const header = headers.find(h => String(h.IncomingId) === incomingId);
    if (!header) fail_('NOT_FOUND', 'ไม่พบเอกสารใบขอซื้อนี้ในระบบ');

    if (normalizeLoginText_(header.CreatedBy) === normalizeLoginText_(ctx.user.EmpId)) fail_('SEPARATION_OF_DUTIES','ผู้ขอซื้อพิจารณาเอกสารของตัวเองไม่ได้');
    if (payload.revision === undefined || payload.revision === null || payload.revision === '' || Number(payload.revision) !== Number(header.Revision || 0)) fail_('CONFLICT','ใบขอซื้อถูกแก้ไขระหว่างตรวจสอบหรือข้อมูล Revision ไม่ตรง กรุณาเปิดรายละเอียดใหม่');
    const currentPrSt = normalizePRStatusBackend_(header.BaseStatus);
    if (currentPrSt !== 'PR_PENDING') {
      fail_('INVALID_STATUS', 'ใบขอซื้อนี้ไม่ได้อยู่ในสถานะรออนุมัติ');
    }

    const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    const updatedNote = (header.Note ? header.Note + ' | ' : '') + 'ไม่อนุมัติ: ' + reason + ' โดย ' + (ctx.user.Name || ctx.user.EmpId) + ' เมื่อ ' + nowStr;

    updateSheetRow_('IncomingHeaders', 'IncomingId', incomingId, {
      BaseStatus: 'PR_REJECTED',
      ApprovedBy: ctx.user.EmpId, ApprovedName: ctx.user.Name, ApprovedAt: nowStr,
      Revision: Number(header.Revision || 0) + 1,
      UpdatedBy: ctx.user.EmpId,
      UpdatedAt: nowStr,
      Note: updatedNote
    });

    const items = getSheetData_('IncomingItems').filter(it => String(it.IncomingId) === incomingId);
    items.forEach(it => {
      updateSheetRow_('IncomingItems', 'IncomingItemId', String(it.IncomingItemId), {
        BaseStatus: 'PR_REJECTED',
        UpdatedAt: nowStr
      });
    });

    logAudit_(ctx.user.EmpId, 'REJECT_PR', 'ปฏิเสธใบขอซื้อ ' + header.PONo + ' เหตุผล: ' + reason);
    appendNotification_('ใบขอซื้อ ' + header.PONo + ' ไม่ได้รับการอนุมัติ (เหตุผล: ' + reason + ')', 'Warning', header.CreatedBy || 'ALL', 'ไม่อนุมัติใบขอซื้อ (PR)', 'PR', incomingId);
    try {
      if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendPurchaseRequisitionAlert === 'function') {
        const whObjPr = getCachedWarehouses_().find(w => String(w.WarehouseId) === String(header.WarehouseId)) || {};
        JSV_NOTIFY.sendPurchaseRequisitionAlert({
          event: 'REJECTED',
          prNo: header.PONo,
          warehouseName: whObjPr.Name || whObjPr.WarehouseName || header.WarehouseId || '-',
          expectedDate: String(header.ExpectedDate || ''),
          actor: ctx.user.Name || ctx.user.EmpId,
          note: reason
        });
      }
    } catch (_ePrRejTg) {}

    return okResponse_('บันทึกการไม่อนุมัติใบขอซื้อ ' + header.PONo + ' สำเร็จ', { prDocNo: header.PONo });
  } finally {
    lock.releaseLock();
  }
}

function getPurchaseRequisitions_(payload, ctx) {
  const force = payload && payload.force === true;
  const cacheKey = 'JSV_PR_V1_' + getHotCacheVersion_();
  if (!force) {
    const cached = getChunkedScriptCache_(cacheKey);
    if (cached) return okResponse_('ดึงข้อมูลใบขอซื้อสำเร็จ (Cache)', cached);
  }

  const headers = getSheetData_('IncomingHeaders');
  const prHeaders = headers.filter(h => isPurchaseRequisitionHeader_(h));

  const allItems = getSheetData_('IncomingItems');
  const itemsByHeader = Object.create(null);
  allItems.forEach(it => {
    const hid = String(it.IncomingId || '').trim();
    if (!hid) return;
    if (!itemsByHeader[hid]) itemsByHeader[hid] = [];
    itemsByHeader[hid].push(it);
  });

  const products = getCachedProductCatalog_();
  const prodMap = Object.create(null);
  products.forEach(p => { prodMap[String(p.ProductId)] = p; });

  const warehouses = getCachedWarehouses_();
  const balances = getSheetData_('StockBalances');
  // Pre-index stock quantities by canonical (WarehouseId|ProductId) in O(N)
  const stockByWhProd = Object.create(null);
  balances.forEach(b => {
    const pid = String(b.ProductId || '').trim();
    if (!pid) return;
    const wObj = resolveCanonicalWarehouse_(b.WarehouseId, warehouses);
    const wid = wObj ? String(wObj.WarehouseId || '').trim() : String(b.WarehouseId || '').trim();
    const key = wid + '|' + pid;
    stockByWhProd[key] = (stockByWhProd[key] || 0) + Number(b.Qty || 0);
  });

  // Only inspect recent AuditLogs when at least one approved PR lacks ApprovedBy on the header
  const needsApprovalLookup = prHeaders.some(h => !h.ApprovedBy && normalizePRStatusBackend_(h.BaseStatus) === 'PR_APPROVED');
  const approvalLogs = needsApprovalLookup
    ? getRecentSheetData_('AuditLogs', 300).filter(a => a.Action === 'APPROVE_PR').reverse()
    : [];

  const result = prHeaders.map(h => {
    const hId = String(h.IncomingId);
    const whObj = resolveCanonicalWarehouse_(h.WarehouseId, warehouses);
    const canonWhId = whObj ? String(whObj.WarehouseId || '').trim() : String(h.WarehouseId || '').trim();
    const whName = whObj ? whObj.Name : h.WarehouseId;
    const normStatus = normalizePRStatusBackend_(h.BaseStatus);
    const historicalApproval = (!h.ApprovedBy && approvalLogs.length > 0)
      ? approvalLogs.find(a => String(a.Details || '').indexOf(String(h.PONo || '')) >= 0)
      : null;

    const items = (itemsByHeader[hId] || []).map(it => {
      const pid = String(it.ProductId || '').trim();
      const prod = prodMap[pid] || {};
      const currentStock = Number(stockByWhProd[canonWhId + '|' + pid] || 0);
      return {
        IncomingItemId: it.IncomingItemId,
        ProductId: it.ProductId,
        SKU: prod.SKU || '',
        ProductName: prod.Name || '',
        Category: prod.Category || '',
        Unit: it.Unit || prod.Unit || '',
        MinStock: Number(prod.MinStock || 0),
        CurrentStock: currentStock,
        RequestedQty: Number(it.POOrderedQty || it.ScheduledQty || 0),
        BaseStatus: normalizePRStatusBackend_(it.BaseStatus || normStatus),
        Note: it.Note || ''
      };
    });

    return {
      IncomingId: h.IncomingId,
      PRNo: h.PONo,
      RequestDate: String(h.PODate || '').substring(0, 10),
      ExpectedDate: String(h.ExpectedDate || '').substring(0, 10),
      WarehouseId: canonWhId,
      WarehouseName: whName,
      Purchaser: h.Purchaser,
      CreatedBy: h.CreatedBy,
      Status: normStatus,
      Note: h.Note,
      CreatedAt: h.CreatedAt,
      UpdatedAt: h.UpdatedAt,
      Revision: Number(h.Revision || 0),
      SupplierId: h.SupplierId || '',
      ApprovedBy: h.ApprovedBy || (historicalApproval && historicalApproval.EmpId) || '', ApprovedName: h.ApprovedName || '', ApprovedAt: h.ApprovedAt || (historicalApproval && historicalApproval.Timestamp) || '',
      ReviewedBy: h.ReviewedBy || '', ReviewedName: h.ReviewedName || '', ReviewedAt: h.ReviewedAt || '',
      Items: items,
      ItemCount: items.length,
      TotalRequestedQty: items.reduce((s, it) => s + it.RequestedQty, 0)
    };
  });

  result.sort((a, b) => String(b.CreatedAt || b.PRNo || '').localeCompare(String(a.CreatedAt || a.PRNo || '')));
  putChunkedScriptCache_(cacheKey, result, 90);
  return okResponse_('ดึงข้อมูลใบขอซื้อสำเร็จ', result);
}

function getPendingTasksSummary_(payload, ctx) {
  const headers = getSheetData_('IncomingHeaders');
  const counts = getSheetData_('StockCounts');
  const products = getCachedProductCatalog_();
  const validPIds = {};
  products.forEach(p => { if (p.ProductId) validPIds[String(p.ProductId).trim()] = true; });
  const balances = getSheetData_('StockBalances').filter(b => validPIds[String(b.ProductId).trim()]);

  const canApprovePR = hasPermission_(ctx.user, 'PR_APPROVE');
  const canApproveCounts = hasPermission_(ctx.user, 'STOCK_COUNT_APPROVE');
  const canViewReconQueue = hasPermission_(ctx.user, 'VALUATION_VIEW');
  const pendingPRs = headers.filter(h => isPurchaseRequisitionHeader_(h) && normalizePRStatusBackend_(h.BaseStatus) === 'PR_PENDING' && (canApprovePR || String(h.CreatedBy || '') === String(ctx.user.EmpId)));

  const pendingCounts = canApproveCounts ? counts.filter(c => String(c.Status) === 'Pending') : [];

  const pendingIncoming = headers.filter(h => {
    const st = String(h.BaseStatus);
    return !isPurchaseRequisitionHeader_(h) && (st === 'Confirmed' || st === 'Partial' || st === 'Rescheduled' || st === 'Receiving');
  });

  const batches = reconciliationReadRecords_('RECON_BATCH:');
  const pendingRecons = canViewReconQueue ? batches.filter(b => b && b.status === 'Pending Approval') : [];

  const productStock = {};
  balances.forEach(b => {
    const pId = String(b.ProductId);
    productStock[pId] = (productStock[pId] || 0) + Number(b.Qty || 0);
  });

  let lowStockCount = 0;
  let outOfStockCount = 0;

  products.forEach(p => {
    if (String(p.Status) === 'Inactive') return;
    const pId = String(p.ProductId);
    const totalQty = productStock[pId] || 0;
    const minStock = Number(p.MinStock || 0);

    if (totalQty <= 0) {
      outOfStockCount++;
    } else if (minStock > 0 && totalQty <= minStock) {
      lowStockCount++;
    }
  });

  return okResponse_('สรุปงานค้างและรายการรอตรวจสอบสำเร็จ', {
    pendingPRCount: pendingPRs.length,
    pendingCountCount: pendingCounts.length,
    pendingIncomingCount: pendingIncoming.length,
    pendingReconCount: pendingRecons.length,
    lowStockCount: lowStockCount,
    outOfStockCount: outOfStockCount,
    totalPendingWork: pendingPRs.length + pendingCounts.length + pendingIncoming.length + pendingRecons.length
  });
}

// =========================================================================
// JSV ERP V2.0 CROSS-SYSTEM BRIDGE (SALES SO -> WAREHOUSE -> COSTING)
// =========================================================================
function handleWarehouseBridgeWebhook_(body) {
  if (!body) return null;
  const action = String(body.action || body.event || '').trim();
  const isSoPkg = ['notifyPackagingForSO', 'PACKAGING_PREP_ALERT'].includes(action);
  const isJobPkgCheck = action === 'checkJobPackagingAndAlert';
  const isProdFg = ['receiveProductionTransfer', 'PROD_TRANSFER_CONFIRM'].includes(action);
  const isProdResinReq = ['receiveProdResinRequest', 'PROD_DAILY_RESIN_REQUEST'].includes(action);
  const isProdResinStatus = action === 'getProdResinRequestStatuses';
  if (!isSoPkg && !isJobPkgCheck && !isProdFg && !isProdResinReq && !isProdResinStatus) return null;

  const props = PropertiesService.getScriptProperties();
  const expectedSecret = props.getProperty('BRIDGE_SHARED_SECRET') || '';
  let isTrustedInternalBridge = false;
  try {
    isTrustedInternalBridge = (typeof Session !== 'undefined' && Session.getActiveUser && String(Session.getActiveUser().getEmail() || '') === 'bridge@jsv.local');
  } catch (eBridge) {}
  if (!isTrustedInternalBridge && (!expectedSecret || body.authToken !== expectedSecret)) {
    return errorResponse_('UNAUTHORIZED', 'Invalid BRIDGE_SHARED_SECRET');
  }
  const dataPayload = body.payload || body.data || {};
  if (isSoPkg) {
    return receiveSOPackagingAlert_(dataPayload, String(body.requestId || ''));
  }
  if (isJobPkgCheck) {
    return checkJobPackagingAndAlert_(dataPayload, String(body.requestId || ''));
  }
  if (isProdFg) {
    return receiveProductionFGTransfer_(dataPayload, String(body.requestId || ''));
  }
  if (isProdResinReq) {
    return receiveProdResinRequest_(dataPayload, String(body.requestId || ''));
  }
  if (isProdResinStatus) {
    return getProdResinRequestStatuses_(dataPayload);
  }
  return null;
}

function resolvePackagingItemInIms_(kind, rawCode, explicitSku, coreWeightKg, products, balances, warehouses) {
  const code = String(rawCode || '').replace(/^ิ/, '').trim();
  const skuExplicit = normalizeExpressSku_(explicitSku || '');
  const compactKey = (v) => normalizeExpressSku_(v || '').replace(/[^A-Z0-9]/g, '');
  const isNoBox = kind === 'BOX' && !skuExplicit && (!code || code === '-' || /ไม่ใส่กล่อง|ฟิล์มพัน|แพ็ค|มัด/.test(code));
  if (isNoBox) {
    return { status: 'NO_BOX', sku: '', productId: '', name: '', qty: 0, text: 'กล่อง: ไม่ใช้กล่อง' };
  }

  let prod = null;
  if (skuExplicit) {
    const expCompact = compactKey(skuExplicit);
    prod = products.find(x => normalizeExpressSku_(x.SKU) === skuExplicit)
        || products.find(x => normalizeExpressSku_(x.Barcode) === skuExplicit || normalizeExpressSku_(x.ProductId) === skuExplicit)
        || (expCompact ? products.find(x => compactKey(x.SKU) === expCompact || compactKey(x.Barcode) === expCompact) : null);
  }
  if (!prod && code) {
    const normCode = normalizeExpressSku_(code);
    const codeCompact = compactKey(code);
    prod = products.find(x => normalizeExpressSku_(x.SKU) === normCode)
        || products.find(x => normalizeExpressSku_(x.Barcode) === normCode)
        || (codeCompact ? products.find(x => compactKey(x.SKU) === codeCompact) : null);
  }
  // Smart fallback 1: Box code inside parentheses in IMS Product Name e.g. "(D24)"
  if (!prod && kind === 'BOX' && code) {
    const token = '(' + code.toUpperCase() + ')';
    prod = products.find(x => String(x.Name || '').toUpperCase().indexOf(token) >= 0 && String(x.Name || '').indexOf('กล่อง') >= 0);
  }
  // Smart fallback 2: Core weight match for standard 50cm cores
  if (!prod && kind === 'CORE' && Number(coreWeightKg || 0) > 0) {
    const wt = Number(coreWeightKg);
    let inferredSku = '';
    if (Math.abs(wt - 0.31) < 0.005) inferredSku = '00-0167';
    else if (Math.abs(wt - 0.27) < 0.005) inferredSku = '00-0168';
    else if (Math.abs(wt - 0.40) < 0.005) inferredSku = '00-0169';
    else if (Math.abs(wt - 0.85) < 0.005) inferredSku = '00-0338';
    else if (Math.abs(wt - 0.22) < 0.005) inferredSku = '00-0331';
    else if (Math.abs(wt - 0.54) < 0.01 || Math.abs(wt - 0.50) < 0.01) inferredSku = '00-0224';
    if (inferredSku) prod = products.find(x => normalizeExpressSku_(x.SKU) === inferredSku);
  }

  const label = kind === 'BOX' ? 'กล่อง' : (kind === 'CORE' ? 'แกน' : 'จุก');
  if (!prod) {
    if (kind === 'CAP' && !code && !skuExplicit) return { status: 'NONE', sku: '', productId: '', name: '', qty: 0, text: '' };
    const missingField = kind === 'BOX' ? 'BoxSKU' : (kind === 'CORE' ? 'CoreSKU' : 'CapSKU');
    const dispCode = code || (coreWeightKg ? ('นน.' + coreWeightKg + 'กก.') : '-');
    if (skuExplicit) {
      return {
        status: 'SKU_NOT_IN_IMS',
        sku: skuExplicit,
        productId: '',
        name: '',
        qty: 0,
        text: '⚠️ ' + label + ':' + skuExplicit + (code && code !== skuExplicit ? '(' + code + ')' : '') + ' — ไม่พบรหัส SKU นี้ในฐานข้อมูลสินค้าคลัง IMS'
      };
    }
    return {
      status: 'UNMAPPED',
      sku: '',
      productId: '',
      name: '',
      qty: 0,
      text: '⚠️ ' + label + ':' + dispCode + ' — ยังไม่ผูก ' + missingField + ' คลัง (กรุณาเลือก SKU ก่อนตัดสต็อก)'
    };
  }
  const qty = balances
    .filter(b => {
      if (String(b.ProductId).trim() !== String(prod.ProductId).trim()) return false;
      if (!sameWarehouseId_(b.WarehouseId, 'WH-02', warehouses)) return false;
      const q = Number(b.Qty || 0);
      if (!Number.isFinite(q) || q <= 0) return false;
      const st = String(b.StockStatus || 'AVAILABLE').trim().toUpperCase();
      return ['HOLD', 'QUARANTINE', 'REJECTED'].indexOf(st) < 0;
    })
    .reduce((s, b) => s + Number(b.Qty || 0), 0);
  const prodNameClean = String(prod.Name || '').trim();
  const detailHint = kind === 'CORE'
    ? (prodNameClean ? (' ' + prodNameClean) : (Number(coreWeightKg || 0) > 0 ? (' แกน ' + Number(coreWeightKg).toFixed(3) + ' กก.') : ''))
    : '';
  return {
    status: 'MATCHED',
    sku: String(prod.SKU || ''),
    productId: String(prod.ProductId || ''),
    name: prodNameClean,
    qty: qty,
    text: label + ':' + prod.SKU + (code && code !== prod.SKU ? '(' + code + ')' : '') + detailHint + ' คงเหลือ ' + qty.toLocaleString('th-TH')
  };
}

function buildPackagingStockSummary_(boxCode, coreCode, capCode, boxSku, coreSku, coreWeightKg) {
  const products = getCachedProductCatalog_();
  const balances = getSheetData_('StockBalances');
  const warehouses = getCachedWarehouses_();
  const bRes = resolvePackagingItemInIms_('BOX', boxCode, boxSku, 0, products, balances, warehouses);
  const cRes = resolvePackagingItemInIms_('CORE', coreCode, coreSku, coreWeightKg, products, balances, warehouses);
  const pRes = resolvePackagingItemInIms_('CAP', capCode, '', 0, products, balances, warehouses);
  return [bRes.text, cRes.text, pRes.text].filter(Boolean).join(' | ') || '-';
}

function receiveSOPackagingAlert_(payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = getActiveSs_();
    ensureSheetWithHeaders_(ss, 'SOPackagingQueue', NEW_SHEET_HEADERS.SOPackagingQueue);
    const soNumber = String(payload.soNumber || payload.soNo || '').trim();
    if (!soNumber) fail_('INVALID_INPUT', 'ไม่พบเลขที่ SO');

    const existing = getSheetData_('SOPackagingQueue');
    const alreadyRows = existing.filter(r => String(r.SONumber) === soNumber);
    if (alreadyRows.length > 0) {
      const incomingLines = Array.isArray(payload.lines) ? payload.lines : [];
      alreadyRows.forEach(r => {
        const patch = {};
        if (payload.approvalStatus) patch.ApprovalStatus = String(payload.approvalStatus);
        const matched = incomingLines.find(ln => String(ln.itemCode || '').trim() === String(r.ItemCode || '').trim());
        if (matched && String(r.Status || '') !== 'Issued') {
          const bCode = String(matched.boxCode || r.BoxCode || '').replace(/^ิ/, '').trim();
          const cCode = String(matched.coreCode || r.CoreCode || '').trim();
          const pCode = String(matched.capCode || r.CapCode || '').trim();
          const bSku = String(matched.boxSku || matched.boxSKU || r.BoxSKU || '').trim();
          const cSku = String(matched.coreSku || matched.coreSKU || r.CoreSKU || '').trim();
          const cWt = Number(matched.coreWeightKg || r.CoreWeightKg || 0);
          patch.BoxCode = bCode;
          patch.CoreCode = cCode;
          patch.BoxSKU = bSku;
          patch.CoreSKU = cSku;
          patch.CoreWeightKg = cWt;
          patch.StockSummary = buildPackagingStockSummary_(bCode, cCode, pCode, bSku, cSku, cWt);
        }
        if (Object.keys(patch).length > 0) {
          updateSheetData_('SOPackagingQueue', 'QueueId', r.QueueId, patch);
        }
      });
      return okResponse_('อัปเดตแจ้งเตือน SO ' + soNumber + ' แล้ว', { soNumber: soNumber, updated: true });
    }

    const lines = Array.isArray(payload.lines) ? payload.lines : [];
    const now = new Date();
    const newRows = lines.map((ln) => {
      const boxCode = String(ln.boxCode || '').replace(/^ิ/, '').trim();
      const coreCode = String(ln.coreCode || '').trim();
      const capCode = String(ln.capCode || '').trim();
      const boxSku = String(ln.boxSku || ln.boxSKU || '').trim();
      const coreSku = String(ln.coreSku || ln.coreSKU || '').trim();
      const coreWeightKg = Number(ln.coreWeightKg || 0);
      return {
        QueueId: generateId_('SOPKG'),
        SONumber: soNumber,
        SODate: String(payload.soDate || Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd')).trim().slice(0, 10),
        DeliveryDate: String(payload.deliveryDate || '').trim().slice(0, 10),
        CustomerName: String(payload.customerName || '-'),
        ApprovalStatus: String(payload.approvalStatus || 'APPROVED'),
        ItemCode: String(ln.itemCode || ''),
        ItemName: String(ln.itemName || ''),
        RollsQty: Number(ln.rollsQty || 0),
        CartonsQty: Number(ln.cartonsQty || 0),
        BoxCode: boxCode,
        CoreCode: coreCode,
        CapCode: capCode,
        BoxSKU: boxSku,
        CoreSKU: coreSku,
        CoreWeightKg: coreWeightKg,
        StockSummary: buildPackagingStockSummary_(boxCode, coreCode, capCode, boxSku, coreSku, coreWeightKg),
        Status: 'Pending Prep',
        IssueDocNo: '',
        IssuedBy: '',
        IssuedAt: '',
        CreatedAt: now
      };
    });
    if (newRows.length > 0) appendSheetRows_('SOPackagingQueue', newRows);

    appendNotification_(
      `ฝ่ายขายเปิดใบสั่งขายใหม่ ${soNumber} (ลูกค้า: ${payload.customerName || '-'}) กรุณาเตรียมกล่อง/แกน/จุก`,
      'Info',
      'ALL',
      'แจ้งเตือนเตรียมอุปกรณ์ตาม SO ใหม่',
      'SO_PKG',
      soNumber
    );
    return okResponse_('รับแจ้งเตือนเตรียมอุปกรณ์ตาม SO ' + soNumber + ' สำเร็จ', { soNumber: soNumber, lineCount: lines.length });
  } finally {
    lock.releaseLock();
  }
}

function checkJobPackagingAndAlert_(payload, requestId) {
  const products = getCachedProductCatalog_();
  const balances = getSheetData_('StockBalances');
  const warehouses = getCachedWarehouses_();

  // Compute open incoming PO qty by ProductId
  const poQtyByProd = {};
  try {
    const hdrMap = {};
    getSheetData_('IncomingHeaders').forEach(h => {
      const st = String(h.Status || '').toUpperCase();
      if (!['COMPLETED', 'CANCELLED', 'CLOSED', 'REJECTED'].includes(st)) hdrMap[String(h.IncomingId)] = true;
    });
    getSheetData_('IncomingItems').forEach(it => {
      if (!hdrMap[String(it.IncomingId)]) return;
      const rem = Math.max(0, Number(it.ExpectedQty || it.OrderedQty || 0) - Number(it.ReceivedQty || 0));
      if (rem > 0) poQtyByProd[String(it.ProductId)] = (poQtyByProd[String(it.ProductId)] || 0) + rem;
    });
  } catch (ePo) {}

  const targetQty = Math.max(0, Number(payload.targetQty || 0));
  const cartonsQty = Math.max(0, Number(payload.cartonsQty || 0));
  const boxCode = String(payload.boxCode || '').replace(/^ิ/, '').trim();
  const coreCode = String(payload.coreCode || '').trim();
  const capCode = String(payload.capCode || '').trim();
  const boxSku = String(payload.boxSku || '').trim();
  const coreSku = String(payload.coreSku || '').trim();
  const coreWt = Number(payload.coreWeightKg || 0);

  const bRes = resolvePackagingItemInIms_('BOX', boxCode, boxSku, 0, products, balances, warehouses);
  const cRes = resolvePackagingItemInIms_('CORE', coreCode, coreSku, coreWt, products, balances, warehouses);
  const pRes = resolvePackagingItemInIms_('CAP', capCode, '', 0, products, balances, warehouses);

  const items = [];
  if (bRes.status === 'NO_BOX') {
    items.push({ kind: 'BOX', label: 'กล่อง', status: 'NO_BOX', note: boxCode ? ('ไม่ใช้กล่อง (' + boxCode + ')') : 'ไม่ใช้กล่อง', reqQty: 0, onHandQty: 0, incomingPoQty: 0, shortageQty: 0 });
  } else if (cartonsQty > 0 || boxCode || boxSku) {
    const onH = Number(bRes.qty || 0);
    const poIn = bRes.productId ? Number(poQtyByProd[String(bRes.productId)] || 0) : 0;
    const req = cartonsQty > 0 ? cartonsQty : 0;
    items.push({ kind: 'BOX', label: 'กล่อง', code: boxCode, sku: bRes.sku || boxSku, name: bRes.name || '', status: bRes.status, reqQty: req, onHandQty: onH, incomingPoQty: poIn, shortageQty: bRes.status === 'FOUND' ? Math.max(0, req - onH) : 0 });
  }
  if (coreCode || coreSku) {
    const onH = Number(cRes.qty || 0);
    const poIn = cRes.productId ? Number(poQtyByProd[String(cRes.productId)] || 0) : 0;
    const req = targetQty;
    items.push({ kind: 'CORE', label: 'แกน', code: coreCode, sku: cRes.sku || coreSku, name: cRes.name || '', status: cRes.status, reqQty: req, onHandQty: onH, incomingPoQty: poIn, shortageQty: cRes.status === 'FOUND' ? Math.max(0, req - onH) : 0 });
  }
  if (capCode && capCode !== '-') {
    const onH = Number(pRes.qty || 0);
    const poIn = pRes.productId ? Number(poQtyByProd[String(pRes.productId)] || 0) : 0;
    const req = targetQty * 2;
    items.push({ kind: 'CAP', label: 'จุก', code: capCode, sku: pRes.sku || '', name: pRes.name || '', status: pRes.status, reqQty: req, onHandQty: onH, incomingPoQty: poIn, shortageQty: pRes.status === 'FOUND' ? Math.max(0, req - onH) : 0 });
  }

  const hasShortage = items.some(it => Number(it.shortageQty || 0) > 0);
  if (hasShortage) {
    const shortTxt = items.filter(it => it.shortageQty > 0).map(it => it.label + ' ' + (it.code || it.sku) + ' ขาด ' + it.shortageQty).join(', ');
    appendNotification_(
      `JOB ใหม่ ${payload.jobNumber || '-'} (${payload.customerName || '-'}) พบสต็อกบรรจุภัณฑ์ไม่พอ: ${shortTxt}`,
      'Warning', 'ALL', 'สต็อกแกน/กล่องไม่พอตาม JOB ใหม่', 'JOB_PKG', String(payload.jobNumber || '')
    );
  }
  if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendJobPackagingCheckAlert === 'function') {
    JSV_NOTIFY.sendJobPackagingCheckAlert({
      jobNumber: payload.jobNumber || '',
      soNumber: payload.soNumber || '',
      customerName: payload.customerName || '',
      itemCode: payload.itemCode || '',
      itemName: payload.itemName || '',
      targetQty: targetQty,
      dueDate: payload.dueDate || '',
      items: items
    });
  }
  return okResponse_('ตรวจเช็คสต็อกแกน/กล่องตาม JOB เรียบร้อย', { jobNumber: payload.jobNumber, hasShortage: hasShortage, items: items });
}

function getSOPackagingQueue_(payload, ctx) {
  const ss = getActiveSs_();
  ensureSheetWithHeaders_(ss, 'SOPackagingQueue', NEW_SHEET_HEADERS.SOPackagingQueue);
  const rows = getSheetData_('SOPackagingQueue');
  const products = getCachedProductCatalog_();
  const balances = getSheetData_('StockBalances');
  const warehouses = getCachedWarehouses_();
  const enriched = rows.map(r => {
    const bRes = resolvePackagingItemInIms_('BOX', r.BoxCode, r.BoxSKU, 0, products, balances, warehouses);
    const cRes = resolvePackagingItemInIms_('CORE', r.CoreCode, r.CoreSKU, r.CoreWeightKg, products, balances, warehouses);
    const pRes = resolvePackagingItemInIms_('CAP', r.CapCode, '', 0, products, balances, warehouses);
    const liveSummary = [bRes.text, cRes.text, pRes.text].filter(Boolean).join(' | ') || '-';
    return Object.assign({}, r, {
      StockSummary: liveSummary,
      ResolvedBoxSKU: bRes.sku,
      ResolvedBoxName: bRes.name,
      ResolvedBoxQty: bRes.qty,
      BoxResolveStatus: bRes.status,
      ResolvedCoreSKU: cRes.sku,
      ResolvedCoreName: cRes.name,
      ResolvedCoreQty: cRes.qty,
      CoreResolveStatus: cRes.status
    });
  });
  enriched.sort((a, b) => String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || '')));
  return okResponse_('โหลดคิวเตรียมอุปกรณ์ตาม SO สำเร็จ', { items: enriched });
}

function confirmSOPackagingIssue_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  var pkgResp = null;
  var retryOnlyQueueId = '';
  try {
    const queueId = String(payload.queueId || '').trim();
    if (!queueId) fail_('INVALID_INPUT', 'กรุณาระบุ QueueId ของรายการ SO');

    const queueRow = getSheetData_('SOPackagingQueue').find(r => String(r.QueueId) === queueId);
    if (!queueRow) fail_('NOT_FOUND', 'ไม่พบรายการคิวเตรียมอุปกรณ์ตาม SO');

    // Retry ONLY Costing push for an already-issued document without touching stock
    if (payload.retryCostingOnly === true && String(queueRow.Status) === 'Issued' && queueRow.IssueDocNo) {
      const existingQ = getSheetData_('CostingOutboundQueue').find(q => String(q.IssueNo || '') === String(queueRow.IssueDocNo));
      if (!existingQ) fail_('NOT_FOUND', 'ไม่พบคิวส่งต้นทุนของใบเบิก ' + queueRow.IssueDocNo);
      retryOnlyQueueId = String(existingQ.QueueId);
      pkgResp = {
        issueDocNo: String(queueRow.IssueDocNo),
        soNumber: String(queueRow.SONumber || ''),
        customerName: String(queueRow.CustomerName || ''),
        costingQueueId: retryOnlyQueueId,
        costingEventId: String(existingQ.EventId || ''),
        retriedCostingOnly: true
      };
    } else {
      if (String(queueRow.Status) === 'Issued') {
        // Idempotent replay if same requestId already processed this queue row
        const reqIdIn = String((payload && payload.requestId) || (ctx && ctx.requestId) || '').trim();
        if (reqIdIn) {
          const existingTx = getSheetData_('Transactions').find(t => String(t.DocNo || '') === String(queueRow.IssueDocNo || '') && String(t.RequestId || '') === reqIdIn);
          if (existingTx) {
            const existingQ = getSheetData_('CostingOutboundQueue').find(q => String(q.IssueNo || '') === String(queueRow.IssueDocNo));
            return okResponse_('รายการนี้ถูกตัดจ่ายแล้ว (' + queueRow.IssueDocNo + ')', {
              issueDocNo: String(queueRow.IssueDocNo),
              soNumber: String(queueRow.SONumber || ''),
              customerName: String(queueRow.CustomerName || ''),
              costingQueueId: existingQ ? String(existingQ.QueueId) : '',
              costingSyncStatus: existingQ ? String(existingQ.Status || 'QUEUED') : 'SENT',
              idempotentReplay: true
            });
          }
        }
        fail_('INVALID_STATUS', 'รายการนี้ถูกตัดจ่ายออกใบแจ้งเบิกไปแล้ว (' + queueRow.IssueDocNo + ')');
      }

      // Always enforce canonical WH-02 for SO Packaging Issue (never fallback to WH-01)
      const warehouses = getCachedWarehouses_();
      const wh2Obj = warehouses.find(w => sameWarehouseId_(w.WarehouseId, 'WH-02', warehouses));
      const warehouseId = wh2Obj ? String(wh2Obj.WarehouseId) : 'WH-02';
      if (payload.warehouseId && !sameWarehouseId_(payload.warehouseId, 'WH-02', warehouses)) {
        fail_('INVALID_WAREHOUSE', 'เมนูตัดสต็อกบรรจุภัณฑ์ตามใบ SO รองรับการตัดจ่ายจากคลัง WH-02 เท่านั้น');
      }

      const issueItems = Array.isArray(payload.items) ? payload.items : [];
      const products = getCachedProductCatalog_();
      const balances = getSheetData_('StockBalances');
      const blockedStatuses = { HOLD: true, QUARANTINE: true, REJECTED: true };

      const txItems = [];
      const validationErrors = [];
      const claimedByBalanceId = {};

      issueItems.forEach(it => {
        const sku = normalizeExpressSku_(it.sku || it.code);
        const qty = Number(it.qty || 0);
        if (!sku || qty <= 0) return; // Unselected optional items (e.g. cap) are skipped

        const prod = products.find(p => normalizeExpressSku_(p.SKU) === sku);
        if (!prod) {
          validationErrors.push('• ' + sku + ': ไม่พบรหัสอุปกรณ์นี้ในทะเบียนสินค้าคลัง');
          return;
        }

        const requireLot = prod.RequireLot === true || String(prod.RequireLot || '').trim().toUpperCase() === 'TRUE';
        const reqLot = String(it.lotNo != null ? it.lotNo : '').trim();
        const reqBalId = String(it.balanceId || '').trim();

        // Eligible ready-to-issue rows in WH-02 ONLY (exclude WH-01 and HOLD/QUARANTINE/REJECTED)
        const eligibleRows = balances.filter(b => {
          if (String(b.ProductId).trim() !== String(prod.ProductId).trim()) return false;
          if (!sameWarehouseId_(b.WarehouseId, 'WH-02', warehouses)) return false;
          const q = Number(b.Qty || 0);
          if (!Number.isFinite(q) || q <= 0) return false;
          const st = String(b.StockStatus || 'AVAILABLE').trim().toUpperCase();
          return !blockedStatuses[st];
        });

        let targetRow = null;
        if (reqBalId) {
          targetRow = eligibleRows.find(b => String(b.BalanceId || '').trim() === reqBalId) || null;
          if (!targetRow) {
            const rawBal = balances.find(b => String(b.BalanceId || '').trim() === reqBalId);
            const stInfo = rawBal ? ('สถานะ ' + String(rawBal.StockStatus || 'AVAILABLE') + ' / คลัง ' + String(rawBal.WarehouseId || '-')) : 'ไม่พบแถวสต็อก';
            validationErrors.push(`• ${prod.SKU} (${prod.Name}) | คลัง: WH-02 | LOT: ${reqLot || '(ไม่ระบุ LOT)'} | ไม่พร้อมจ่าย (${stInfo}) | ต้องการตัด: ${qty}`);
            return;
          }
        } else if (requireLot) {
          if (!reqLot) {
            const lotList = eligibleRows.map(b => `${String(b.LotNo || '(ว่าง)')} (${Number(b.Qty || 0)})`).join(', ') || 'ไม่มีสต็อกพร้อมจ่ายใน WH-02';
            validationErrors.push(`• ${prod.SKU} (${prod.Name}) | คลัง: WH-02 | สินค้าคุม LOT กรุณาเลือก LOT ที่พร้อมจ่าย (${lotList}) | ต้องการตัด: ${qty}`);
            return;
          }
          targetRow = eligibleRows.find(b => String(b.LotNo || '').trim().toUpperCase() === reqLot.toUpperCase()) || null;
        } else {
          // Non-RequireLot: if caller specified a LOT, match that LOT; else prefer blank-LOT row,
          // and if stock is stored under real LOT(s), use the real LOT row (never SONumber!).
          if (reqLot) {
            targetRow = eligibleRows.find(b => String(b.LotNo || '').trim().toUpperCase() === reqLot.toUpperCase()) || null;
          } else {
            const blankRow = eligibleRows.find(b => String(b.LotNo || '').trim() === '');
            if (blankRow) {
              targetRow = blankRow;
            } else if (eligibleRows.length === 1) {
              targetRow = eligibleRows[0];
            } else if (eligibleRows.length > 1) {
              // Pick oldest real LOT row that can fulfill qty, else report available LOTs clearly
              const sorted = eligibleRows.slice().sort((a, b) => String(a.LotNo || '').localeCompare(String(b.LotNo || '')));
              targetRow = sorted.find(b => (Number(b.Qty || 0) - Number(claimedByBalanceId[String(b.BalanceId)] || 0)) >= qty) || sorted[0];
            }
          }
        }

        const balKey = targetRow ? String(targetRow.BalanceId || '') : '';
        const alreadyClaimed = balKey ? Number(claimedByBalanceId[balKey] || 0) : 0;
        const availQty = targetRow ? Math.max(0, Number(targetRow.Qty || 0) - alreadyClaimed) : 0;
        const actualLot = targetRow ? String(targetRow.LotNo || '').trim() : reqLot;

        if (!targetRow || availQty < qty) {
          const wh2Total = eligibleRows.reduce((s, b) => s + Number(b.Qty || 0), 0);
          const extraHint = wh2Total > availQty ? ` (รวมทุก LOT พร้อมจ่ายใน WH-02: ${wh2Total})` : '';
          validationErrors.push(`• ${prod.SKU} (${prod.Name}) | คลัง: WH-02 | LOT: ${actualLot || '(ไม่ระบุ LOT)'} | พร้อมจ่าย: ${availQty}${extraHint} | ต้องการตัด: ${qty}`);
          return;
        }

        if (balKey) claimedByBalanceId[balKey] = alreadyClaimed + qty;
        const explicitKind = String(it.kind || '').trim().toUpperCase();
        let itemKind = explicitKind;
        if (!itemKind) {
          const nmLower = String(prod.Name || '').toLowerCase();
          if (nmLower.indexOf('แกน') >= 0 || nmLower.indexOf('core') >= 0 || (queueRow.CoreSKU && normalizeExpressSku_(queueRow.CoreSKU) === sku)) itemKind = 'CORE';
          else if (nmLower.indexOf('กล่อง') >= 0 || nmLower.indexOf('box') >= 0 || (queueRow.BoxSKU && normalizeExpressSku_(queueRow.BoxSKU) === sku)) itemKind = 'BOX';
          else if (nmLower.indexOf('จุก') >= 0 || nmLower.indexOf('cap') >= 0) itemKind = 'CAP';
        }
        txItems.push({
          productId: prod.ProductId,
          balanceId: balKey,
          fromWarehouse: warehouseId,
          qty: qty,
          unit: prod.Unit || 'ชิ้น',
          lotNo: actualLot, // Real stock LOT (or '' for non-LOT row) — NEVER queueRow.SONumber!
          kind: itemKind,
          sku: String(prod.SKU || sku)
        });
      });

      if (validationErrors.length > 0) {
        fail_('INSUFFICIENT_STOCK', 'สต็อกพร้อมจ่ายในคลัง WH-02 ไม่เพียงพอหรือไม่ผ่านเงื่อนไข:\n' + validationErrors.join('\n'));
      }
      if (!txItems.length) {
        fail_('INVALID_INPUT', 'กรุณาระบุจำนวน กล่อง/แกน/จุก ที่ต้องการตัดจ่ายอย่างน้อย 1 รายการ');
      }

      const ssPkg = getActiveSs_();
      ensureSheetWithHeaders_(ssPkg, 'SOPackagingQueue', NEW_SHEET_HEADERS.SOPackagingQueue);

      const jobNo = String(payload.jobNo || '').trim();
      const issueNote = String(payload.issueNote || '').trim();
      const docNo = 'ISS-PROD-' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyMMdd-HHmmss') + '-' + String(Math.floor(100 + Math.random() * 900));
      const txReqId = String((payload && payload.requestId) || (ctx && ctx.requestId) || docNo).trim();
      processTransactionCore_({
        type: 'Issue',
        docNo: docNo,
        refDoc: String(queueRow.SONumber || ''),
        date: Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd'),
        reason: 'ใบแจ้งเบิกสินค้าเพื่อผลิตตาม SO ' + queueRow.SONumber + (jobNo ? (' / ' + jobNo) : ''),
        note: 'ลูกค้า: ' + queueRow.CustomerName + ' | สินค้า: ' + queueRow.ItemName + (issueNote ? (' | ' + issueNote) : ''),
        requestId: txReqId,
        skipAutoCostingPush: true,
        items: txItems
      }, ctx.user);

      // Partial vs Complete accumulation for split production runs
      let deltaCoreQty = 0, deltaBoxQty = 0, deltaCapQty = 0;
      txItems.forEach(ti => {
        if (ti.kind === 'CORE') deltaCoreQty += Number(ti.qty || 0);
        else if (ti.kind === 'BOX') deltaBoxQty += Number(ti.qty || 0);
        else if (ti.kind === 'CAP') deltaCapQty += Number(ti.qty || 0);
      });
      const prevIssuedCore = Number(queueRow.IssuedCoreQty || 0);
      const prevIssuedBox = Number(queueRow.IssuedBoxQty || 0);
      const prevIssuedCap = Number(queueRow.IssuedCapQty || 0);
      const newIssuedCore = prevIssuedCore + deltaCoreQty;
      const newIssuedBox = prevIssuedBox + deltaBoxQty;
      const newIssuedCap = prevIssuedCap + deltaCapQty;

      const reqCoreQty = Math.max(0, Number(queueRow.RollsQty || 0));
      const boxCodeRaw = String(queueRow.BoxCode || '').trim();
      const noBoxFlag = !boxCodeRaw || /^(ไม่มี|ไม่ใช้|no_box|none|-)$/i.test(boxCodeRaw);
      const reqBoxQty = noBoxFlag ? 0 : Math.max(0, Number(queueRow.CartonsQty || 0));
      const coreDone = reqCoreQty <= 0 || newIssuedCore >= reqCoreQty;
      const boxDone = reqBoxQty <= 0 || newIssuedBox >= reqBoxQty;
      const markComplete = payload.markAsComplete === true;
      const isComplete = markComplete || (coreDone && boxDone);
      const newStatus = isComplete ? 'Issued' : 'Partial';

      let prevHistory = [];
      try {
        if (queueRow.IssueHistoryJson) {
          const parsedHist = JSON.parse(String(queueRow.IssueHistoryJson));
          if (Array.isArray(parsedHist)) prevHistory = parsedHist;
        }
      } catch (e) {}
      const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
      prevHistory.push({
        round: prevHistory.length + 1,
        docNo: docNo,
        date: nowStr,
        by: ctx.user.Name || ctx.user.EmpId,
        jobNo: jobNo,
        note: issueNote,
        coreQty: deltaCoreQty,
        boxQty: deltaBoxQty,
        capQty: deltaCapQty,
        items: txItems.map(ti => ({ sku: ti.sku, kind: ti.kind, lotNo: ti.lotNo, qty: ti.qty, unit: ti.unit }))
      });
      const prevDocs = String(queueRow.IssueDocNo || '').trim();
      const mergedDocs = prevDocs ? (prevDocs + ', ' + docNo) : docNo;

      updateSheetData_('SOPackagingQueue', 'QueueId', queueId, {
        Status: newStatus,
        IssueDocNo: mergedDocs,
        IssuedBy: ctx.user.Name || ctx.user.EmpId,
        IssuedAt: nowStr,
        IssuedCoreQty: newIssuedCore,
        IssuedBoxQty: newIssuedBox,
        IssuedCapQty: newIssuedCap,
        IssueHistoryJson: JSON.stringify(prevHistory),
        ClosedManually: markComplete ? 'TRUE' : String(queueRow.ClosedManually || '')
      });

      const pkgCostingItems = txItems.map((ti, idx) => {
        const prod = products.find(p => String(p.ProductId) === String(ti.productId)) || {};
        return {
          lineId: docNo + '-L' + (idx + 1),
          sku: String(prod.SKU || ti.productId),
          productId: String(ti.productId),
          itemCode: String(prod.SKU || ti.productId),
          specName: String(prod.Name || ''),
          specDetail: 'เบิกบรรจุภัณฑ์ตาม SO ' + String(queueRow.SONumber || ''),
          materialCode: String(prod.SKU || ti.productId),
          materialName: String(prod.Name || ''),
          lotNo: String(ti.lotNo || ''),
          soNo: String(queueRow.SONumber || ''),
          jobNo: String(payload.jobNo || ''),
          customerName: String(queueRow.CustomerName || ''),
          qty: Number(ti.qty || 0),
          unit: String(ti.unit || prod.Unit || 'ชิ้น'),
          unitConversion: 1,
          weightKg: 0,
          weightBasis: 'NONE'
        };
      });
      const pkgEnq = enqueueCostingBridgeEvent_({
        action: 'receiveImsPackagingIssue',
        eventType: 'IMS_PACKAGING_ISSUE',
        eventId: 'EVT-PKG-' + docNo + '-R1',
        revision: 1,
        docNo: docNo,
        txDate: Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd'),
        issuedBy: ctx.user.Name || ctx.user.EmpId,
        fromWarehouse: warehouseId,
        refDoc: String(queueRow.SONumber || ''),
        soNo: String(queueRow.SONumber || ''),
        customerName: String(queueRow.CustomerName || ''),
        reason: 'ใบแจ้งเบิกบรรจุภัณฑ์เพื่อผลิตตาม SO ' + queueRow.SONumber,
        status: 'Completed',
        items: pkgCostingItems
      });

      invalidateHotReadCaches_();

      pkgResp = {
        issueDocNo: docNo,
        docNo: docNo,
        soNumber: String(queueRow.SONumber || ''),
        customerName: String(queueRow.CustomerName || ''),
        warehouseId: warehouseId,
        status: newStatus,
        isPartial: newStatus === 'Partial',
        roundNumber: prevHistory.length,
        issuedCoreQty: newIssuedCore,
        issuedBoxQty: newIssuedBox,
        issuedCapQty: newIssuedCap,
        remainingCoreQty: Math.max(0, reqCoreQty - newIssuedCore),
        remainingBoxQty: Math.max(0, reqBoxQty - newIssuedBox),
        issuedItems: txItems.map(ti => ({
          productId: ti.productId,
          sku: ti.sku,
          kind: ti.kind,
          lotNo: ti.lotNo,
          qty: ti.qty,
          unit: ti.unit
        })),
        costingQueueId: pkgEnq ? pkgEnq.queueId : '',
        costingEventId: pkgEnq ? pkgEnq.eventId : ''
      };
    }
  } finally {
    lock.releaseLock();
  }

  let costingOk = false;
  if (pkgResp && pkgResp.costingQueueId) {
    try {
      const cRes = dispatchCostingOutboundQueueItem_(pkgResp.costingQueueId, { actor: ctx.user.EmpId });
      const st = String((cRes && cRes.status) || 'QUEUED').toUpperCase();
      pkgResp.costingSyncStatus = st;
      pkgResp.costingReceiptId = (cRes && cRes.costingReceiptId) || '';
      costingOk = (st === 'SENT' || st === 'DELIVERED' || st === 'SUCCESS' || st === 'CONFIRMED');
      if (!costingOk) {
        pkgResp.costingSyncStatus = 'PENDING_RETRY';
        pkgResp.costingRetryAvailable = true;
        pkgResp.costingError = (cRes && cRes.lastError) || 'ระบบต้นทุนยังไม่ตอบรับ';
      }
    } catch (e) {
      pkgResp.costingSyncStatus = 'PENDING_RETRY';
      pkgResp.costingRetryAvailable = true;
      pkgResp.costingError = String((e && e.message) || e);
    }
  }

  const partialLabel = pkgResp && pkgResp.isPartial ? (' (แบ่งจ่ายรอบที่ ' + pkgResp.roundNumber + ' — ยังมียอดค้างจ่าย)') : ' (ปิดจบยอด SO แล้ว)';
  const msg = costingOk
    ? ('ตัดสต็อก WH-02 และส่งต้นทุนสำเร็จ ใบเบิกเลขที่ ' + pkgResp.issueDocNo + partialLabel)
    : ('ตัดสต็อกแล้ว รอส่งต้นทุน (ใบเบิก ' + pkgResp.issueDocNo + ')' + partialLabel + ' — สามารถกดส่งข้อมูลใบเบิกเดิมอีกครั้งได้โดยไม่ตัดสต็อกซ้ำ');
  return okResponse_(msg, pkgResp);
}

function resetTransactionsForGoLive_(payload, ctx) {
  const role = String((ctx && ctx.user && ctx.user.Role) || '').trim().toLowerCase();
  if (role !== 'admin') {
    throw new Error('สงวนสิทธิ์เฉพาะผู้ดูแลระบบ (Admin) เท่านั้น');
  }
  const confirmText = String((payload && payload.confirmText) || '').trim().toUpperCase();
  if (confirmText !== 'RESET-GOLIVE') {
    throw new Error('กรุณาพิมพ์คำยืนยัน RESET-GOLIVE ให้ถูกต้อง');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    // Transaction sheets ONLY — Products, Warehouses, Suppliers, Users, FGSpecMaster, Settings, Backups are 100% preserved!
    const txSheets = [
      'StockBalances', 'Transactions', 'StockCounts',
      'IncomingHeaders', 'IncomingItems', 'IncomingReceipts', 'IncomingAuditLogs',
      'PurchaseRequisitions', 'PRItems', 'PurchaseOrders', 'POItems',
      'SOPackagingQueue', 'WH02IssueRequests', 'ProductionFGQueue',
      'CostingOutboundQueue', 'FGAllocationLogs', 'ExpressImportLogs',
      'OutboundBatches', 'ReconcileBatches'
    ];
    let clearedSheets = 0;
    let totalRowsRemoved = 0;
    txSheets.forEach(function(name) {
      const sh = ss.getSheetByName(name);
      if (!sh) return;
      const lastRow = sh.getLastRow();
      if (lastRow > 1) {
        totalRowsRemoved += (lastRow - 1);
        sh.deleteRows(2, lastRow - 1);
        clearedSheets++;
      }
    });
    try { SpreadsheetApp.flush(); } catch (eFl) {}
    return {
      success: true,
      data: { clearedSheets: clearedSheets, totalRowsRemoved: totalRowsRemoved },
      message: 'ล้างข้อมูลทดลองคลัง IMS เป็น 0 เรียบร้อยแล้ว (' + clearedSheets + ' ชีต / ' + totalRowsRemoved + ' แถว) — ทะเบียนสินค้า คลัง ซัพพลายเออร์ และผู้ใช้คงเดิม 100%'
    };
  } finally {
    lock.releaseLock();
  }
}

function closeSOPackagingQueue_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const queueId = String((payload && payload.queueId) || '').trim();
    if (!queueId) fail_('INVALID_INPUT', 'กรุณาระบุ QueueId ของรายการ SO');
    const ss = getActiveSs_();
    ensureSheetWithHeaders_(ss, 'SOPackagingQueue', NEW_SHEET_HEADERS.SOPackagingQueue);
    const queueRow = getSheetData_('SOPackagingQueue').find(r => String(r.QueueId) === queueId);
    if (!queueRow) fail_('NOT_FOUND', 'ไม่พบรายการคิวเตรียมอุปกรณ์ตาม SO');
    if (String(queueRow.Status) === 'Issued') return okResponse_('รายการนี้ปิดจบไปแล้ว', { queueId: queueId, status: 'Issued' });

    const reason = String((payload && payload.reason) || 'ปิดจบรายการโดยคลัง').trim();
    let prevHistory = [];
    try {
      if (queueRow.IssueHistoryJson) {
        const parsed = JSON.parse(String(queueRow.IssueHistoryJson));
        if (Array.isArray(parsed)) prevHistory = parsed;
      }
    } catch (e) {}
    const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    prevHistory.push({
      round: prevHistory.length + 1,
      docNo: 'CLOSED-MANUAL',
      date: nowStr,
      by: ctx.user.Name || ctx.user.EmpId,
      jobNo: '',
      note: reason,
      coreQty: 0,
      boxQty: 0,
      capQty: 0,
      items: []
    });
    updateSheetData_('SOPackagingQueue', 'QueueId', queueId, {
      Status: 'Issued',
      ClosedManually: 'TRUE',
      IssuedBy: ctx.user.Name || ctx.user.EmpId,
      IssuedAt: nowStr,
      IssueHistoryJson: JSON.stringify(prevHistory)
    });
    invalidateHotReadCaches_();
    return okResponse_('ปิดจบรายการเตรียมบรรจุภัณฑ์ SO ' + (queueRow.SONumber || '') + ' เรียบร้อยแล้ว', { queueId: queueId, status: 'Issued' });
  } finally {
    lock.releaseLock();
  }
}

function getHotCacheVersion_() {
  try {
    return CacheService.getScriptCache().get('JSV_HOT_VER') || '1';
  } catch (e) { return '1'; }
}

function invalidateHotReadCaches_() {
  invalidateImsReqSheetCache_();
  try {
    const cache = CacheService.getScriptCache();
    cache.put('JSV_HOT_VER', String(Date.now()), 21600);
    cache.removeAll(['JSV_CACHE_WH02_RESIN', 'JSV_CACHE_PKG_ALERTS', 'JSV_CACHE_WH02_RESIN_V2', 'JSV_CACHE_PKG_ALERTS_V2']);
  } catch (e) {}
}

function getPackagingPrepAlerts_(payload, ctx) {
  const force = payload && payload.force === true;
  const ver = getHotCacheVersion_();
  const cacheKey = 'JSV_CACHE_PKG_ALERTS_' + ver;
  const cache = CacheService.getScriptCache();
  if (!force) {
    try {
      const cached = cache.get(cacheKey);
      if (cached) return okResponse_('โหลดรายการแจ้งเตือนเตรียมบรรจุภัณฑ์สำเร็จ', { items: JSON.parse(cached), cached: true });
    } catch (e) {}
  }

  const items = [];
  const seenIds = {};
  const products = getCachedProductCatalog_();
  const balances = getSheetData_('StockBalances');
  const warehouses = getCachedWarehouses_();

  // Pre-index WH-02 ready-to-issue quantities by ProductId ONCE (O(N) instead of O(N*M)!)
  const wh2ReadyByProd = Object.create(null);
  for (let i = 0; i < balances.length; i++) {
    const b = balances[i];
    if (!sameWarehouseId_(b.WarehouseId, 'WH-02', warehouses)) continue;
    const q = Number(b.Qty || 0);
    if (!Number.isFinite(q) || q <= 0) continue;
    const st = String(b.StockStatus || 'AVAILABLE').trim().toUpperCase();
    if (st === 'HOLD' || st === 'QUARANTINE' || st === 'REJECTED') continue;
    const pid = String(b.ProductId || '').trim();
    if (pid) wh2ReadyByProd[pid] = (wh2ReadyByProd[pid] || 0) + q;
  }

  const fastResolve = (kind, rawCode, explicitSku, coreWeightKg) => {
    const r = resolvePackagingItemInIms_(kind, rawCode, explicitSku, coreWeightKg, products, [], warehouses);
    if (r.status === 'MATCHED' && r.productId) {
      const realQty = Number(wh2ReadyByProd[String(r.productId).trim()] || 0);
      r.qty = realQty;
      const code = String(rawCode || '').replace(/^ิ/, '').trim();
      const label = kind === 'BOX' ? 'กล่อง' : (kind === 'CORE' ? 'แกน' : 'จุก');
      const detailHint = kind === 'CORE'
        ? (r.name ? (' ' + r.name) : (Number(coreWeightKg || 0) > 0 ? (' แกน ' + Number(coreWeightKg).toFixed(3) + ' กก.') : ''))
        : '';
      r.text = label + ':' + r.sku + (code && code !== r.sku ? '(' + code + ')' : '') + detailHint + ' คงเหลือ ' + realQty.toLocaleString('th-TH');
    }
    return r;
  };

  getSheetData_('SOPackagingQueue').forEach(r => {
    const id = String(r.QueueId || '');
    if (!id || seenIds[id]) return;
    seenIds[id] = true;
    const rawSt = String(r.Status || 'Pending Prep');
    const isIssued = rawSt === 'Issued';
    const isPartial = rawSt.toUpperCase() === 'PARTIAL';
    const isPrepared = rawSt.toUpperCase() === 'PREPARED';
    const bRes = isIssued ? { status: 'MATCHED', sku: r.BoxSKU || '', name: '', qty: 0, text: '' } : fastResolve('BOX', r.BoxCode, r.BoxSKU, 0);
    const cRes = isIssued ? { status: 'MATCHED', sku: r.CoreSKU || '', name: '', qty: 0, text: '' } : fastResolve('CORE', r.CoreCode, r.CoreSKU, r.CoreWeightKg);
    const pRes = isIssued ? { status: 'NONE', sku: '', name: '', qty: 0, text: '' } : fastResolve('CAP', r.CapCode, '', 0);
    const summaryText = isIssued ? (r.StockSummary || '-') : ([bRes.text, cRes.text, pRes.text].filter(Boolean).join(' | ') || '-');

    const totalRolls = Math.max(0, Number(r.RollsQty || 0));
    const totalCartons = Math.max(0, Number(r.CartonsQty || 0));
    const issuedCoreQty = isIssued && Number(r.IssuedCoreQty || 0) === 0 ? totalRolls : Math.max(0, Number(r.IssuedCoreQty || 0));
    const issuedBoxQty = isIssued && Number(r.IssuedBoxQty || 0) === 0 ? (bRes.status === 'NO_BOX' ? 0 : totalCartons) : Math.max(0, Number(r.IssuedBoxQty || 0));
    const issuedCapQty = Math.max(0, Number(r.IssuedCapQty || 0));
    const remCoreQty = isIssued ? 0 : Math.max(0, totalRolls - issuedCoreQty);
    const remBoxQty = (isIssued || bRes.status === 'NO_BOX') ? 0 : Math.max(0, totalCartons - issuedBoxQty);
    let issueHistory = [];
    try {
      if (r.IssueHistoryJson) {
        const parsed = JSON.parse(String(r.IssueHistoryJson));
        if (Array.isArray(parsed)) issueHistory = parsed;
      }
    } catch (e) {}

    items.push({
      AlertID: id,
      QueueId: id,
      SONo: r.SONumber || '-',
      DeliveryDate: String(r.DeliveryDate || '').trim().slice(0, 10),
      CustomerName: r.CustomerName || '-',
      ProductSpec: (r.ItemCode ? '[' + r.ItemCode + '] ' : '') + (r.ItemName || ''),
      ProductName: r.ItemName || '',
      QtyRolls: totalRolls,
      CartonsQty: totalCartons,
      IssuedCoreQty: issuedCoreQty,
      IssuedBoxQty: issuedBoxQty,
      IssuedCapQty: issuedCapQty,
      RemainingCoreQty: remCoreQty,
      RemainingBoxQty: remBoxQty,
      IssueHistory: issueHistory,
      IssueRoundsCount: issueHistory.length,
      ClosedManually: String(r.ClosedManually || '').toUpperCase() === 'TRUE',
      BoxCode: r.BoxCode || '',
      CoreCode: r.CoreCode || '',
      CapCode: r.CapCode || '',
      BoxSKU: r.BoxSKU || '',
      CoreSKU: r.CoreSKU || '',
      CoreWeightKg: Number(r.CoreWeightKg || 0),
      ResolvedBoxSKU: bRes.sku,
      ResolvedBoxName: bRes.name,
      ResolvedBoxQty: bRes.qty,
      BoxResolveStatus: bRes.status,
      ResolvedCoreSKU: cRes.sku,
      ResolvedCoreName: cRes.name,
      ResolvedCoreQty: cRes.qty,
      CoreResolveStatus: cRes.status,
      StockSummary: summaryText,
      Status: isIssued ? 'ISSUED' : (isPartial ? 'PARTIAL' : (isPrepared ? 'PREPARED' : 'PENDING')),
      IssueDocNo: r.IssueDocNo || '',
      CreatedAt: r.CreatedAt || r.SODate || '',
      UpdatedAt: r.IssuedAt || r.CreatedAt || ''
    });
  });

  const legacySheet = getActiveSs_().getSheetByName('PackagingPrepAlerts');
  if (legacySheet && legacySheet.getLastRow() > 1) {
    getSheetData_('PackagingPrepAlerts').forEach(r => {
      const id = String(r.AlertID || r.AlertId || '');
      if (!id || seenIds[id]) return;
      seenIds[id] = true;
      items.push({
        AlertID: id,
        SONo: r.SONo || r.SONumber || '-',
        CustomerName: r.CustomerName || '-',
        ProductSpec: r.ProductSpec || r.ProductName || '-',
        ProductName: r.ProductName || r.ProductSpec || '-',
        QtyRolls: Number(r.QtyRolls || r.RollsQty || 0),
        StockSummary: r.StockSummary || r.MissingItems || '-',
        Status: String(r.Status || 'PENDING').toUpperCase() === 'PREPARED' ? 'PREPARED' : 'PENDING',
        CreatedAt: r.CreatedAt || '',
        UpdatedAt: r.UpdatedAt || r.CreatedAt || ''
      });
    });
  }

  items.sort((a, b) => String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || '')));
  try {
    const str = JSON.stringify(items);
    if (str.length < 95000) cache.put(cacheKey, str, 60);
  } catch (e) {}
  return okResponse_('โหลดรายการแจ้งเตือนเตรียมบรรจุภัณฑ์สำเร็จ', { items: items });
}

function getPackagingMrpPlan_(payload, ctx) {
  const ss = getActiveSs_();
  ensureSheetWithHeaders_(ss, 'SOPackagingQueue', NEW_SHEET_HEADERS.SOPackagingQueue);
  const queueRows = getSheetData_('SOPackagingQueue');
  const products = getCachedProductCatalog_();
  const balances = getSheetData_('StockBalances');
  const warehouses = getCachedWarehouses_();

  const prodById = Object.create(null);
  products.forEach(p => { prodById[String(p.ProductId || '').trim()] = p; });

  // 1. WH-02 ready-to-issue stock by ProductId
  const wh2ReadyByProd = Object.create(null);
  for (let i = 0; i < balances.length; i++) {
    const b = balances[i];
    if (!sameWarehouseId_(b.WarehouseId, 'WH-02', warehouses)) continue;
    const q = Number(b.Qty || 0);
    if (!Number.isFinite(q) || q <= 0) continue;
    const st = String(b.StockStatus || 'AVAILABLE').trim().toUpperCase();
    if (st === 'HOLD' || st === 'QUARANTINE' || st === 'REJECTED') continue;
    const pid = String(b.ProductId || '').trim();
    if (pid) wh2ReadyByProd[pid] = (wh2ReadyByProd[pid] || 0) + q;
  }

  // 2. Open Incoming PO & Pending PR by ProductId
  const incomingPoByProd = Object.create(null);
  const pendingPrByProd = Object.create(null);
  const poDocsByProd = Object.create(null);
  try {
    const incHdrs = getSheetData_('IncomingHeaders');
    const incItems = getSheetData_('IncomingItems');
    const hdrMap = Object.create(null);
    incHdrs.forEach(h => { hdrMap[String(h.IncomingId || '').trim()] = h; });
    const closedStatuses = { RECEIVED: true, COMPLETED: true, CANCELLED: true, REJECTED: true, CLOSED: true };
    incItems.forEach(it => {
      const h = hdrMap[String(it.IncomingId || '').trim()];
      if (!h) return;
      const hSt = String(h.BaseStatus || '').trim().toUpperCase();
      const iSt = String(it.BaseStatus || '').trim().toUpperCase();
      if (closedStatuses[hSt] || closedStatuses[iSt]) return;
      const pid = String(it.ProductId || '').trim();
      if (!pid) return;
      const rem = Number(it.RemainingQty != null && it.RemainingQty !== '' ? it.RemainingQty : (Number(it.POOrderedQty || it.ScheduledQty || 0) - Number(it.ReceivedQty || 0)));
      if (!Number.isFinite(rem) || rem <= 0) return;
      const isPr = isPurchaseRequisitionHeader_(h) || String(h.PONo || '').toUpperCase().indexOf('PR-') === 0;
      if (isPr) {
        pendingPrByProd[pid] = (pendingPrByProd[pid] || 0) + rem;
      } else {
        incomingPoByProd[pid] = (incomingPoByProd[pid] || 0) + rem;
      }
      if (!poDocsByProd[pid]) poDocsByProd[pid] = [];
      poDocsByProd[pid].push({
        docNo: String(h.PONo || h.IncomingId || ''),
        isPr: isPr,
        qty: rem,
        expectedDate: String(it.ExpectedDate || h.ExpectedDate || '')
      });
    });
  } catch (e) {}

  // 3. Aggregate remaining demand from all active (Status !== 'Issued') SO packaging lines
  const demandByProd = Object.create(null);
  const unmappedAlerts = [];
  let activeSoLines = 0;

  queueRows.forEach(r => {
    const rawSt = String(r.Status || 'Pending Prep').trim();
    if (rawSt === 'Issued') return;
    activeSoLines++;

    const totalRolls = Math.max(0, Number(r.RollsQty || 0));
    const totalCartons = Math.max(0, Number(r.CartonsQty || 0));
    const issuedCore = Math.max(0, Number(r.IssuedCoreQty || 0));
    const issuedBox = Math.max(0, Number(r.IssuedBoxQty || 0));
    const remCore = Math.max(0, totalRolls - issuedCore);
    const remBox = Math.max(0, totalCartons - issuedBox);

    const addDemand = (kind, rawCode, explicitSku, coreWtKg, needQty) => {
      if (needQty <= 0) return;
      const res = resolvePackagingItemInIms_(kind, rawCode, explicitSku, coreWtKg, products, [], warehouses);
      if (res.status === 'NO_BOX' || res.status === 'NONE') return;
      if (res.status !== 'MATCHED' || !res.productId) {
        unmappedAlerts.push({
          queueId: String(r.QueueId || ''),
          soNo: String(r.SONumber || '-'),
          customerName: String(r.CustomerName || '-'),
          deliveryDate: String(r.DeliveryDate || '').trim().slice(0, 10),
          kind: kind,
          rawCode: String(rawCode || explicitSku || (kind === 'CORE' && coreWtKg ? ('แกน ' + Number(coreWtKg).toFixed(3) + ' กก.') : '-')),
          needQty: needQty
        });
        return;
      }
      const pid = String(res.productId).trim();
      const prod = prodById[pid] || {};
      if (!demandByProd[pid]) {
        demandByProd[pid] = {
          productId: pid,
          sku: String(prod.SKU || res.sku || ''),
          name: String(prod.Name || res.name || ''),
          unit: String(prod.Unit || (kind === 'CORE' ? 'แกน' : 'ใบ')),
          kind: kind,
          minStock: Math.max(0, Number(prod.MinStock || 0)),
          wh02Stock: Number(wh2ReadyByProd[pid] || 0),
          incomingPoQty: Number(incomingPoByProd[pid] || 0),
          pendingPrQty: Number(pendingPrByProd[pid] || 0),
          poDocs: poDocsByProd[pid] || [],
          totalDemand: 0,
          soCount: 0,
          earliestDeliveryDate: '',
          soDetails: []
        };
      }
      const entry = demandByProd[pid];
      entry.totalDemand += needQty;
      entry.soCount++;
      const dDate = String(r.DeliveryDate || '').trim().slice(0, 10);
      if (dDate && (!entry.earliestDeliveryDate || dDate < entry.earliestDeliveryDate)) {
        entry.earliestDeliveryDate = dDate;
      }
      entry.soDetails.push({
        queueId: String(r.QueueId || ''),
        soNo: String(r.SONumber || '-'),
        customerName: String(r.CustomerName || '-'),
        deliveryDate: dDate,
        needQty: needQty,
        status: rawSt
      });
    };

    addDemand('CORE', r.CoreCode, r.CoreSKU, r.CoreWeightKg, remCore);
    addDemand('BOX', r.BoxCode, r.BoxSKU, 0, remBox);
  });

  // 4. Compute MRP Shortage, Suggested Order Qty & Status
  const rank = { CRITICAL: 1, WAIT_PO: 2, LOW_SAFETY: 3, OK: 4 };
  let criticalCount = 0, waitPoCount = 0, lowSafetyCount = 0, okCount = 0;
  const items = Object.keys(demandByProd).map(pid => {
    const e = demandByProd[pid];
    e.soDetails.sort((a, b) => String(a.deliveryDate || '9999-99-99').localeCompare(String(b.deliveryDate || '9999-99-99')));
    const netNow = e.wh02Stock - e.totalDemand;
    const netAfterPo = (e.wh02Stock + e.incomingPoQty) - e.totalDemand;
    const netAfterPoPr = (e.wh02Stock + e.incomingPoQty + e.pendingPrQty) - e.totalDemand;
    const shortageQty = Math.max(0, -netAfterPo);
    const suggestedOrderQty = Math.max(0, (e.totalDemand + e.minStock) - (e.wh02Stock + e.incomingPoQty + e.pendingPrQty));
    let mrpStatus = 'OK';
    if (netNow < 0 && netAfterPo < 0) { mrpStatus = 'CRITICAL'; criticalCount++; }
    else if (netNow < 0 && netAfterPo >= 0) { mrpStatus = 'WAIT_PO'; waitPoCount++; }
    else if (e.minStock > 0 && netNow < e.minStock) { mrpStatus = 'LOW_SAFETY'; lowSafetyCount++; }
    else { mrpStatus = 'OK'; okCount++; }
    return Object.assign({}, e, {
      netNow: netNow,
      netAfterPo: netAfterPo,
      netAfterPoPr: netAfterPoPr,
      shortageQty: shortageQty,
      suggestedOrderQty: suggestedOrderQty,
      mrpStatus: mrpStatus
    });
  });

  items.sort((a, b) => {
    const rDiff = (rank[a.mrpStatus] || 9) - (rank[b.mrpStatus] || 9);
    if (rDiff !== 0) return rDiff;
    if (b.shortageQty !== a.shortageQty) return b.shortageQty - a.shortageQty;
    return String(a.earliestDeliveryDate || '9999-99-99').localeCompare(String(b.earliestDeliveryDate || '9999-99-99'));
  });

  return okResponse_('วิเคราะห์แผนสั่งซื้อแกน/กล่อง (MRP) สำเร็จ', {
    summary: {
      totalSkus: items.length,
      criticalCount: criticalCount,
      waitPoCount: waitPoCount,
      lowSafetyCount: lowSafetyCount,
      okCount: okCount,
      unmappedCount: unmappedAlerts.length,
      activeSoLines: activeSoLines
    },
    items: items,
    unmappedAlerts: unmappedAlerts,
    generatedAt: Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss')
  });
}

function confirmPackagingPrep_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const alertId = String(payload.alertId || payload.queueId || '').trim();
    if (!alertId) fail_('INVALID_INPUT', 'กรุณาระบุรหัสรายการ (alertId)');
    const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');

    let updated = updateSheetData_('SOPackagingQueue', 'QueueId', alertId, {
      Status: 'PREPARED',
      IssuedBy: ctx.user.Name || ctx.user.EmpId,
      IssuedAt: nowStr
    });

    if (!updated) {
      const legacySheet = getActiveSs_().getSheetByName('PackagingPrepAlerts');
      if (legacySheet) {
        updated = updateSheetData_('PackagingPrepAlerts', 'AlertID', alertId, {
          Status: 'PREPARED',
          UpdatedAt: nowStr
        });
      }
    }
    if (!updated) fail_('NOT_FOUND', 'ไม่พบรายการแจ้งเตือนเตรียมบรรจุภัณฑ์รหัส ' + alertId);

    logAudit_(ctx.user.EmpId, 'Confirm Packaging Prep', alertId);
    invalidateHotReadCaches_();
    return okResponse_('ยืนยันเตรียมบรรจุภัณฑ์เรียบร้อยแล้ว', { alertId: alertId, status: 'PREPARED' });
  } finally {
    lock.releaseLock();
  }
}

function classifyWh02Product_(prod) {
  const sku = String((prod && prod.SKU) || '').trim().toUpperCase();
  const nm = String((prod && prod.Name) || '').trim();
  const cat = String((prod && prod.Category) || '').trim();
  const text = (nm + ' ' + cat).toLowerCase();

  // Packaging items (Cores, Boxes, Caps, Tape, Pallets)
  if (/แกน|กล่อง|จุก|ปลั๊ก|พาเลท|สติ๊กเกอร์|เทป|บรรจุภัณฑ์/.test(text)) {
    let pkgKind = 'OTHER';
    if (/กล่อง/.test(text)) pkgKind = 'BOX';
    else if (/แกน/.test(text)) pkgKind = 'CORE';
    else if (/จุก|ปลั๊ก/.test(text)) pkgKind = 'CAP';
    return { group: 'PACKAGING', pkgKind: pkgKind };
  }
  // Resin & Film Additives
  if (/เม็ด|lldpe|ldpe|hdpe|exceed|7420|3518|3812|กาว|pib|regrind|สารเติมแต่ง|เม็ดบด/.test(text) || /^RM-/.test(sku) || ['00-0160','00-0161','00-0162'].indexOf(sku) >= 0) {
    return { group: 'RESIN', pkgKind: '' };
  }
  return { group: 'OTHER', pkgKind: '' };
}

function getWh02ResinStock_(payload, ctx) {
  const force = payload && payload.force === true;
  const cache = CacheService.getScriptCache();
  if (!force) {
    try {
      const cached = cache.get('JSV_CACHE_WH02_RESIN_V2');
      if (cached) return okResponse_('โหลดสต็อกเม็ดพลาสติกคลัง WH-02 สำเร็จ', { items: JSON.parse(cached), cached: true });
    } catch (e) {}
  }

  const products = getCachedProductCatalog_();
  const balances = getSheetData_('StockBalances');
  const warehouses = getCachedWarehouses_();
  const prodMap = {};
  products.forEach(p => {
    if (String(p.Status || 'Active') === 'Active') {
      prodMap[String(p.ProductId).trim()] = p;
    }
  });

  const items = [];
  balances.forEach(b => {
    if (!sameWarehouseId_(b.WarehouseId, 'WH-02', warehouses)) return;
    const qty = Number(b.Qty || 0);
    if (!Number.isFinite(qty) || qty <= 0) return;
    const st = String(b.StockStatus || 'AVAILABLE').trim().toUpperCase();
    if (['HOLD', 'QUARANTINE', 'REJECTED'].indexOf(st) >= 0) return;

    const p = prodMap[String(b.ProductId).trim()];
    if (!p) return;
    const cls = classifyWh02Product_(p);
    if (cls.group !== 'RESIN') return; // Show resin/additives ONLY — cores/boxes/caps moved to Packaging menu

    items.push({
      balanceId: b.BalanceId,
      productId: p.ProductId,
      sku: p.SKU || p.ProductId,
      name: p.Name || p.SKU,
      category: p.Category || 'เม็ดพลาสติก',
      unit: p.Unit || 'กก.',
      lotNo: String(b.LotNo || '').trim(),
      stockStatus: st,
      availableKg: qty
    });
  });

  items.sort((a, b) => String(a.sku).localeCompare(String(b.sku)));
  try {
    const str = JSON.stringify(items);
    if (str.length < 90000) cache.put('JSV_CACHE_WH02_RESIN_V2', str, 30);
  } catch (e) {}
  return okResponse_('โหลดสต็อกเม็ดพลาสติกคลัง WH-02 สำเร็จ', { items: items });
}

function getWh02PackagingStock_(payload, ctx) {
  const force = payload && payload.force === true;
  const ver = getHotCacheVersion_();
  const cacheKey = 'JSV_CACHE_WH02_PKG_' + ver;
  const cache = CacheService.getScriptCache();
  if (!force) {
    try {
      const hit = cache.get(cacheKey);
      if (hit) return okResponse_('โหลดสต็อกบรรจุภัณฑ์คลัง WH-02 สำเร็จ', { items: JSON.parse(hit), cached: true });
    } catch (e) {}
  }
  const products = getCachedProductCatalog_();
  const balances = getSheetData_('StockBalances');
  const warehouses = getCachedWarehouses_();
  const prodMap = {};
  products.forEach(p => {
    if (String(p.Status || 'Active') === 'Active') {
      prodMap[String(p.ProductId).trim()] = p;
    }
  });

  const items = [];
  balances.forEach(b => {
    if (!sameWarehouseId_(b.WarehouseId, 'WH-02', warehouses)) return;
    const qty = Number(b.Qty || 0);
    if (!Number.isFinite(qty) || qty <= 0) return;
    const st = String(b.StockStatus || 'AVAILABLE').trim().toUpperCase();
    if (['HOLD', 'QUARANTINE', 'REJECTED'].indexOf(st) >= 0) return;

    const p = prodMap[String(b.ProductId).trim()];
    if (!p) return;
    const cls = classifyWh02Product_(p);
    if (cls.group !== 'PACKAGING') return;

    items.push({
      balanceId: b.BalanceId,
      productId: p.ProductId,
      sku: p.SKU || p.ProductId,
      name: p.Name || p.SKU,
      category: p.Category || 'บรรจุภัณฑ์',
      pkgKind: cls.pkgKind,
      unit: p.Unit || 'ชิ้น',
      minStock: Number(p.MinStock || 0),
      requireLot: p.RequireLot === true || String(p.RequireLot || '').trim().toUpperCase() === 'TRUE',
      lotNo: String(b.LotNo || '').trim(),
      stockStatus: st,
      availableQty: qty
    });
  });

  items.sort((a, b) => String(a.pkgKind).localeCompare(String(b.pkgKind)) || String(a.sku).localeCompare(String(b.sku)));
  try {
    const raw = JSON.stringify(items);
    if (raw.length <= 90000) cache.put(cacheKey, raw, 60);
  } catch (e) {}
  return okResponse_('โหลดสต็อกบรรจุภัณฑ์คลัง WH-02 สำเร็จ', { items: items });
}

function getWh02ResinRequests_(payload, ctx) {
  const ss = getActiveSs_();
  ensureSheetWithHeaders_(ss, 'WH02IssueRequests', NEW_SHEET_HEADERS.WH02IssueRequests);
  const rows = getSheetData_('WH02IssueRequests');
  rows.sort((a, b) => String(b.RequestedAt || '').localeCompare(String(a.RequestedAt || '')));
  const items = rows.slice(0, 200).map(r => {
    let parsedItems = [];
    try { parsedItems = JSON.parse(String(r.ItemsJson || '[]')); } catch (e) {}
    return Object.assign({}, r, { items: parsedItems });
  });
  return okResponse_('โหลดรายการใบขอเบิกเม็ดพลาสติกสำเร็จ', { items: items });
}

function createWh02ResinRequest_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = getActiveSs_();
    ensureSheetWithHeaders_(ss, 'WH02IssueRequests', NEW_SHEET_HEADERS.WH02IssueRequests);
    const rawItems = Array.isArray(payload.items) ? payload.items : [];
    const valid = rawItems.filter(it => it && it.productId && Number(it.qtyKg || 0) > 0);
    if (!valid.length) fail_('INVALID_INPUT', 'กรุณาเลือกรายการเม็ดพลาสติกและระบุจำนวนเบิกมากกว่า 0');

    const catalog = getCachedProductCatalog_();
    const prodById = {};
    catalog.forEach(p => { prodById[String(p.ProductId).trim()] = p; });
    const normalized = valid.map(it => {
      const p = prodById[String(it.productId).trim()];
      if (!p) fail_('NOT_FOUND', 'ไม่พบสินค้า ' + it.productId);
      const cls = classifyWh02Product_(p);
      if (cls.group === 'PACKAGING') fail_('INVALID_CATEGORY', 'รายการ ' + p.SKU + ' เป็นบรรจุภัณฑ์ กรุณาเบิกที่เมนูเตรียมบรรจุภัณฑ์ (WH-02)');
      return {
        productId: String(p.ProductId),
        sku: String(p.SKU || p.ProductId),
        name: String(p.Name || p.SKU),
        lotNo: String(it.lotNo || '').trim(),
        qtyKg: Number(it.qtyKg || 0),
        unit: String(p.Unit || 'กก.')
      };
    });

    const now = new Date();
    const nowStr = Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    const reqDate = Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd');
    const reqId = generateId_('W2R');
    const reqNo = 'REQ-RM-' + Utilities.formatDate(now, 'Asia/Bangkok', 'yyMMdd-HHmmss');
    const totalQty = Number(normalized.reduce((s, x) => s + Number(x.qtyKg || 0), 0).toFixed(2));

    const rec = {
      RequestId: reqId,
      RequestNo: reqNo,
      RequestDate: reqDate,
      RequestType: 'RESIN',
      Note: String(payload.note || '').trim(),
      ItemsJson: JSON.stringify(normalized),
      TotalItems: normalized.length,
      TotalQty: totalQty,
      Status: 'PENDING_APPROVAL',
      RequestedBy: ctx.user.Name || ctx.user.EmpId,
      RequestedAt: nowStr,
      ApprovedBy: '',
      ApprovedAt: '',
      RejectReason: '',
      IssueDocNo: '',
      CostingQueueId: ''
    };
    appendSheetData_('WH02IssueRequests', rec);
    logAudit_(ctx.user.EmpId, 'WH02_RESIN_REQUEST_CREATED', { requestNo: reqNo, totalQty: totalQty, itemCount: normalized.length });
    return okResponse_('บันทึกใบขอเบิกเม็ดพลาสติก ' + reqNo + ' แล้ว (สถานะ: รอตรวจสอบ)', { request: Object.assign({}, rec, { items: normalized }) });
  } finally {
    lock.releaseLock();
  }
}

function approveWh02ResinRequest_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = getActiveSs_();
    ensureSheetWithHeaders_(ss, 'WH02IssueRequests', NEW_SHEET_HEADERS.WH02IssueRequests);
    const reqId = String(payload.requestId || '').trim();
    if (!reqId) fail_('INVALID_INPUT', 'กรุณาระบุ RequestId');
    const row = getSheetData_('WH02IssueRequests').find(r => String(r.RequestId) === reqId);
    if (!row) fail_('NOT_FOUND', 'ไม่พบใบขอเบิกเม็ดพลาสติก ' + reqId);
    if (String(row.Status) !== 'PENDING_APPROVAL') fail_('INVALID_STATUS', 'ใบขอเบิกนี้ไม่อยู่ในสถานะรอตรวจสอบ (' + row.Status + ')');

    let items = [];
    try { items = JSON.parse(String(row.ItemsJson || '[]')); } catch (e) {}
    if (!items.length) fail_('INVALID_INPUT', 'ไม่พบรายการสินค้าในใบขอเบิก');

    const issueRes = issueResinToProduction_({
      items: items,
      note: (row.Note ? row.Note + ' | ' : '') + 'อนุมัติจากใบขอเบิก ' + row.RequestNo,
      requestId: 'APR-' + row.RequestNo
    }, ctx);

    const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    const issueData = (issueRes && issueRes.data) || {};
    updateSheetData_('WH02IssueRequests', 'RequestId', reqId, {
      Status: 'APPROVED',
      ApprovedBy: ctx.user.Name || ctx.user.EmpId,
      ApprovedAt: nowStr,
      IssueDocNo: String(issueData.docNo || ''),
      CostingQueueId: String(issueData.costingQueueId || '')
    });
    if (String(row.SourceSystem || '') === 'JSV_PRODUCTION') {
      notifyProdResinRequestStatus_({
        externalRequestId: row.ExternalRequestId || '',
        requestNo: row.RequestNo || '',
        revisionNo: Number(row.RevisionNo || 1),
        status: 'APPROVED',
        issueDocNo: String(issueData.docNo || ''),
        approvedBy: ctx.user.Name || ctx.user.EmpId,
        approvedAt: nowStr
      });
    }
    try { CacheService.getScriptCache().remove('JSV_CACHE_WH02_RESIN_V2'); } catch (e) {}
    return okResponse_('อนุมัติใบขอเบิก ' + row.RequestNo + ' ตัดสต็อก WH-02 และส่งต้นทุนเรียบร้อยแล้ว', {
      requestId: reqId,
      requestNo: row.RequestNo,
      issueDocNo: issueData.docNo || '',
      costingQueueId: issueData.costingQueueId || ''
    });
  } finally {
    lock.releaseLock();
  }
}

function rejectWh02ResinRequest_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = getActiveSs_();
    ensureSheetWithHeaders_(ss, 'WH02IssueRequests', NEW_SHEET_HEADERS.WH02IssueRequests);
    const reqId = String(payload.requestId || '').trim();
    if (!reqId) fail_('INVALID_INPUT', 'กรุณาระบุ RequestId');
    const row = getSheetData_('WH02IssueRequests').find(r => String(r.RequestId) === reqId);
    if (!row) fail_('NOT_FOUND', 'ไม่พบใบขอเบิก ' + reqId);
    if (String(row.Status) !== 'PENDING_APPROVAL') fail_('INVALID_STATUS', 'ใบขอเบิกไม่อยู่ในสถานะรอตรวจสอบ');
    const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    const reason = String(payload.reason || 'ไม่อนุมัติ').trim();
    updateSheetData_('WH02IssueRequests', 'RequestId', reqId, {
      Status: 'REJECTED',
      ApprovedBy: ctx.user.Name || ctx.user.EmpId,
      ApprovedAt: nowStr,
      RejectReason: reason,
      UpdatedBy: ctx.user.Name || ctx.user.EmpId,
      UpdatedAt: nowStr
    });
    if (String(row.SourceSystem || '') === 'JSV_PRODUCTION') {
      notifyProdResinRequestStatus_({
        externalRequestId: row.ExternalRequestId || '',
        requestNo: row.RequestNo || '',
        revisionNo: Number(row.RevisionNo || 1),
        status: 'CANCELLED',
        rejectReason: reason,
        cancelledBy: ctx.user.Name || ctx.user.EmpId,
        cancelledAt: nowStr,
        approvedBy: ctx.user.Name || ctx.user.EmpId,
        approvedAt: nowStr
      });
    }
    try { CacheService.getScriptCache().remove('JSV_CACHE_WH02_RESIN_V2'); } catch (e) {}
    return okResponse_('ปฏิเสธ/ยกเลิกใบขอเบิก ' + row.RequestNo + ' เรียบร้อยแล้ว', { requestId: reqId, status: 'REJECTED' });
  } finally {
    lock.releaseLock();
  }
}

function receiveProdResinRequest_(payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = getActiveSs_();
    ensureSheetWithHeaders_(ss, 'WH02IssueRequests', NEW_SHEET_HEADERS.WH02IssueRequests);
    const extId = String(payload.externalRequestId || '').trim();
    const reqNo = String(payload.requestNo || requestId || ('DRR-' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyMMdd-HHmmss'))).trim();
    const isRevision = payload.isRevision === true;
    const incomingRev = Math.max(1, Number(payload.revisionNo || 1));

    const catalog = getCachedProductCatalog_();
    const rawItems = Array.isArray(payload.items) ? payload.items : [];
    const normalized = rawItems.map(it => {
      const code = String(it.materialCode || it.sku || '').trim();
      const prod = catalog.find(p => normalizeExpressSku_(p.SKU) === normalizeExpressSku_(code)) ||
                   catalog.find(p => String(p.Name || '').toLowerCase().indexOf(code.toLowerCase()) >= 0);
      return {
        productId: prod ? String(prod.ProductId) : '',
        sku: prod ? String(prod.SKU) : code,
        name: prod ? String(prod.Name) : String(it.materialName || code),
        lotNo: String(it.lotNo || '').trim(),
        qtyKg: Number(it.qtyKg || 0),
        unit: prod ? String(prod.Unit || 'กก.') : 'กก.'
      };
    }).filter(x => x.sku && x.qtyKg > 0);
    if (!normalized.length) fail_('INVALID_INPUT', 'ไม่พบรายการเม็ดพลาสติกที่ขอเบิก');

    const now = new Date();
    const nowStr = Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    const totalQty = Number(normalized.reduce((s, x) => s + Number(x.qtyKg || 0), 0).toFixed(2));
    const existing = getSheetData_('WH02IssueRequests').find(r => (extId && String(r.ExternalRequestId) === extId) || String(r.RequestNo) === reqNo);

    if (existing) {
      const curRev = Number(existing.RevisionNo || 1);
      if (!isRevision) {
        return okResponse_('คำขอเบิกเม็ดจากฝ่ายผลิตนี้มีอยู่ในคิวแล้ว', {
          requestId: existing.RequestId,
          requestNo: existing.RequestNo,
          revisionNo: curRev,
          duplicate: true
        });
      }

      const curStatus = String(existing.Status || '').trim();
      if (curStatus === 'APPROVED') {
        fail_('ALREADY_APPROVED', 'คลังอนุมัติใบขอเบิก ' + existing.RequestNo + ' แล้ว ไม่สามารถรับการแก้ไขได้');
      }
      if (curStatus !== 'PENDING_APPROVAL') {
        fail_('INVALID_STATUS', 'ใบขอเบิก ' + existing.RequestNo + ' อยู่ในสถานะ ' + curStatus + ' แล้ว กรุณาออกใบเบิกใหม่แทน');
      }
      if (incomingRev < curRev) {
        return okResponse_('ข้ามการอัปเดตเวอร์ชันเก่ากว่า (Rev.' + incomingRev + ' < Rev.' + curRev + ')', {
          requestId: existing.RequestId,
          requestNo: existing.RequestNo,
          revisionNo: curRev,
          staleIgnored: true
        });
      }
      if (incomingRev === curRev) {
        return okResponse_('ใบขอเบิกเม็ด ' + existing.RequestNo + ' อัปเดตเป็น Rev.' + curRev + ' อยู่แล้ว', {
          requestId: existing.RequestId,
          requestNo: existing.RequestNo,
          revisionNo: curRev,
          duplicate: true
        });
      }

      const updatedBy = String(payload.updatedBy || payload.requestedBy || 'ฝ่ายผลิต');
      updateSheetData_('WH02IssueRequests', 'RequestId', existing.RequestId, {
        RequestDate: String(payload.requestDate || existing.RequestDate || Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd')).slice(0, 10),
        ShiftCode: String(payload.shiftCode || existing.ShiftCode || 'SHIFT-A'),
        Note: payload.note !== undefined ? String(payload.note || '').trim() : String(existing.Note || ''),
        ItemsJson: JSON.stringify(normalized),
        TotalItems: normalized.length,
        TotalQty: totalQty,
        RevisionNo: incomingRev,
        UpdatedBy: updatedBy,
        UpdatedAt: nowStr
      });
      logAudit_('JSV_PRODUCTION', 'WH02_RESIN_REQUEST_REVISED', {
        requestId: existing.RequestId,
        requestNo: existing.RequestNo,
        oldRevisionNo: curRev,
        newRevisionNo: incomingRev,
        oldTotalQty: Number(existing.TotalQty || 0),
        newTotalQty: totalQty,
        updatedBy: updatedBy
      });
      appendNotification_(
        `ฝ่ายผลิตแก้ไขใบขอเบิกเม็ด ${existing.RequestNo} เป็น Rev.${incomingRev} (${totalQty} กก.) รอคลัง WH-02 ตรวจสอบ`,
        'Warning', 'ALL', 'อัปเดตคำขอเบิกเม็ดจากฝ่ายผลิต', 'WH02_RESIN_REQ', existing.RequestNo
      );
      try {
        if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendResinRequestAlert === 'function') {
          JSV_NOTIFY.sendResinRequestAlert({
            isRevision: true,
            revisionNo: incomingRev,
            requestNo: existing.RequestNo,
            requestDate: String(payload.requestDate || existing.RequestDate || Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd')).slice(0, 10),
            shiftCode: String(payload.shiftCode || existing.ShiftCode || 'SHIFT-A'),
            requestedBy: updatedBy,
            totalQty: totalQty,
            note: payload.note !== undefined ? String(payload.note || '').trim() : String(existing.Note || ''),
            items: normalized
          });
        }
      } catch (eTgRev) {}
      try { CacheService.getScriptCache().remove('JSV_CACHE_WH02_RESIN_V2'); } catch (e) {}
      return okResponse_('อัปเดตใบขอเบิกเม็ดจากฝ่ายผลิต ' + existing.RequestNo + ' (Rev.' + incomingRev + ') เรียบร้อยแล้ว', {
        requestId: existing.RequestId,
        requestNo: existing.RequestNo,
        revisionNo: incomingRev,
        updated: true
      });
    }

    const reqId = generateId_('W2R');
    const rec = {
      RequestId: reqId,
      RequestNo: reqNo,
      RequestDate: String(payload.requestDate || Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd')).slice(0, 10),
      RequestType: 'RESIN',
      ShiftCode: String(payload.shiftCode || 'SHIFT-A'),
      SourceSystem: 'JSV_PRODUCTION',
      ExternalRequestId: extId,
      Note: String(payload.note || '').trim(),
      ItemsJson: JSON.stringify(normalized),
      TotalItems: normalized.length,
      TotalQty: totalQty,
      Status: 'PENDING_APPROVAL',
      RevisionNo: incomingRev,
      RevisedFromRequestNo: String(payload.revisedFromRequestNo || '').trim(),
      RequestedBy: String(payload.requestedBy || 'ฝ่ายผลิต'),
      RequestedAt: nowStr,
      ApprovedBy: '',
      ApprovedAt: '',
      RejectReason: '',
      IssueDocNo: '',
      CostingQueueId: '',
      UpdatedBy: String(payload.requestedBy || 'ฝ่ายผลิต'),
      UpdatedAt: nowStr
    };
    appendSheetData_('WH02IssueRequests', rec);
    appendNotification_(
      `ฝ่ายผลิตส่งคำขอเบิกเม็ดประจำวัน ${reqNo} (${totalQty} กก.) รอคลัง WH-02 ตรวจสอบและอนุมัติ`,
      'Warning', 'ALL', 'คำขอเบิกเม็ดจากฝ่ายผลิต', 'WH02_RESIN_REQ', reqNo
    );
    try {
      if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendResinRequestAlert === 'function') {
        JSV_NOTIFY.sendResinRequestAlert({
          isRevision: false,
          revisionNo: incomingRev,
          requestNo: reqNo,
          requestDate: rec.RequestDate,
          shiftCode: rec.ShiftCode,
          requestedBy: rec.RequestedBy,
          totalQty: totalQty,
          note: rec.Note,
          items: normalized
        });
      }
    } catch (eTgReq) {}
    try { CacheService.getScriptCache().remove('JSV_CACHE_WH02_RESIN_V2'); } catch (e) {}
    return okResponse_('รับคำขอเบิกเม็ดจากฝ่ายผลิต ' + reqNo + ' เข้าคิวรอตรวจสอบแล้ว', { requestId: reqId, requestNo: reqNo, revisionNo: incomingRev });
  } finally {
    lock.releaseLock();
  }
}

function getProdResinRequestStatuses_(payload) {
  const ss = getActiveSs_();
  ensureSheetWithHeaders_(ss, 'WH02IssueRequests', NEW_SHEET_HEADERS.WH02IssueRequests);
  const extIds = new Set((Array.isArray(payload && payload.externalRequestIds) ? payload.externalRequestIds : []).map(x => String(x || '').trim()).filter(Boolean));
  const reqNos = new Set((Array.isArray(payload && payload.requestNos) ? payload.requestNos : []).map(x => String(x || '').trim()).filter(Boolean));
  const rows = getSheetData_('WH02IssueRequests').filter(r => {
    if (extIds.size === 0 && reqNos.size === 0) return String(r.SourceSystem || '') === 'JSV_PRODUCTION';
    return (r.ExternalRequestId && extIds.has(String(r.ExternalRequestId).trim())) || (r.RequestNo && reqNos.has(String(r.RequestNo).trim()));
  });
  const items = rows.map(r => ({
    requestId: String(r.RequestId || ''),
    externalRequestId: String(r.ExternalRequestId || ''),
    requestNo: String(r.RequestNo || ''),
    revisionNo: Number(r.RevisionNo || 1),
    status: String(r.Status || 'PENDING_APPROVAL'),
    issueDocNo: String(r.IssueDocNo || ''),
    approvedBy: String(r.ApprovedBy || ''),
    approvedAt: String(r.ApprovedAt || ''),
    cancelledBy: String(r.Status || '') === 'REJECTED' ? String(r.ApprovedBy || '') : '',
    cancelledAt: String(r.Status || '') === 'REJECTED' ? String(r.ApprovedAt || '') : '',
    rejectReason: String(r.RejectReason || '')
  }));
  return okResponse_('โหลดสถานะคำขอเบิกเม็ดจากคลัง WH-02 สำเร็จ', { items: items });
}

function notifyProdResinRequestStatus_(data) {
  try {
    const props = PropertiesService.getScriptProperties();
    const prodUrl = props.getProperty('PROD_WEBAPP_URL') || 'internal://prod';
    const secret = props.getProperty('BRIDGE_SHARED_SECRET') || 'internal-bridge';
    if (!prodUrl || !secret) {
      logAudit_('SYSTEM', 'PROD_RESIN_CALLBACK_SKIPPED', { reason: !prodUrl ? 'MISSING_PROD_WEBAPP_URL' : 'MISSING_BRIDGE_SHARED_SECRET', requestNo: data && data.requestNo });
      return { ok: false, reason: 'MISSING_CONFIG' };
    }
    const resp = UrlFetchApp.fetch(prodUrl, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        event: 'IMS_RESIN_REQUEST_STATUS',
        authToken: secret,
        requestId: 'CB-DRR-' + String(data.requestNo || Date.now()),
        data: data
      }),
      muteHttpExceptions: true
    });
    const code = resp.getResponseCode();
    if (code < 200 || code >= 300) {
      logAudit_('SYSTEM', 'PROD_RESIN_CALLBACK_HTTP_ERR', { httpCode: code, requestNo: data && data.requestNo, body: String(resp.getContentText() || '').slice(0, 200) });
      return { ok: false, httpCode: code };
    }
    return { ok: true, httpCode: code };
  } catch (e) {
    try { logAudit_('SYSTEM', 'PROD_RESIN_CALLBACK_ERR', { requestNo: data && data.requestNo, error: String((e && e.message) || e) }); } catch (ig) {}
    return { ok: false, error: String((e && e.message) || e) };
  }
}

function editStockBalanceLot_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const balanceId = String(payload.balanceId || '').trim();
    const newLotNo = String(payload.lotNo || '').trim();
    const reason = String(payload.reason || 'แก้ไขเลข LOT สต็อก').trim();
    if (!balanceId) fail_('INVALID_INPUT', 'กรุณาระบุ BalanceId');
    if (!newLotNo) fail_('INVALID_INPUT', 'กรุณาระบุเลข LOT ใหม่');

    const balances = getSheetData_('StockBalances');
    const target = balances.find(b => String(b.BalanceId) === balanceId);
    if (!target) fail_('NOT_FOUND', 'ไม่พบรายการสต็อก ' + balanceId);
    const oldLot = String(target.LotNo || '').trim();
    if (oldLot.toUpperCase() === newLotNo.toUpperCase()) {
      return okResponse_('เลข LOT เหมือนเดิมอยู่แล้ว', { balanceId: balanceId, lotNo: newLotNo });
    }
    const warehousesList = getCachedWarehouses_();
    const collision = balances.find(b =>
      String(b.BalanceId) !== balanceId &&
      sameWarehouseId_(b.WarehouseId, target.WarehouseId, warehousesList) &&
      String(b.ProductId) === String(target.ProductId) &&
      String(b.LotNo || '').trim().toUpperCase() === newLotNo.toUpperCase() &&
      String(b.ItemCode || '').trim().toUpperCase() === String(target.ItemCode || '').trim().toUpperCase()
    );
    if (collision) {
      fail_('DUPLICATE_LOT', 'พบเลข LOT ' + newLotNo + ' ซ้ำในคลังและสินค้าเดียวกันแล้ว (' + collision.BalanceId + ')');
    }
    updateSheetData_('StockBalances', 'BalanceId', balanceId, {
      LotNo: newLotNo,
      UpdatedAt: new Date()
    });
    logAudit_(ctx.user.EmpId, 'EDIT_STOCK_LOT', { balanceId: balanceId, productId: target.ProductId, warehouseId: target.WarehouseId, oldLot: oldLot, newLot: newLotNo, reason: reason });
    try { CacheService.getScriptCache().removeAll(['JSV_CACHE_WH02_RESIN_V2', 'JSV_CACHE_PKG_ALERTS_V2']); } catch (e) {}
    return okResponse_('แก้ไขเลข LOT เป็น ' + newLotNo + ' เรียบร้อยแล้ว', { balanceId: balanceId, oldLot: oldLot, lotNo: newLotNo });
  } finally {
    lock.releaseLock();
  }
}

function expandFifoWh02Items_(validItems, prodById) {
  const balances = getSheetData_('StockBalances');
  const warehouses = getCachedWarehouses_();
  const expanded = [];
  // Track remaining qty per BalanceId in memory for multi-line requests
  const remByBalId = {};
  balances.forEach(b => {
    if (!sameWarehouseId_(b.WarehouseId, 'WH-02', warehouses)) return;
    const st = String(b.StockStatus || 'AVAILABLE').trim().toUpperCase();
    if (['HOLD', 'QUARANTINE', 'REJECTED'].indexOf(st) >= 0) return;
    const q = Number(b.Qty || 0);
    if (q > 0) remByBalId[String(b.BalanceId)] = q;
  });

  validItems.forEach(it => {
    const pId = String(it.productId || '').trim();
    const reqLot = String(it.lotNo || '').trim();
    let need = Number(it.qtyKg || 0);
    if (!pId || need <= 0) return;

    const candidates = balances.filter(b =>
      String(b.ProductId).trim() === pId &&
      sameWarehouseId_(b.WarehouseId, 'WH-02', warehouses) &&
      (remByBalId[String(b.BalanceId)] || 0) > 0
    );

    // If caller specified a lotNo that has enough stock, take from that exact LOT first
    if (reqLot) {
      const exact = candidates.find(b => String(b.LotNo || '').trim().toUpperCase() === reqLot.toUpperCase());
      if (exact && remByBalId[String(exact.BalanceId)] >= need - 0.0001) {
        remByBalId[String(exact.BalanceId)] = Number((remByBalId[String(exact.BalanceId)] - need).toFixed(4));
        expanded.push(Object.assign({}, it, { lotNo: String(exact.LotNo || '').trim(), qtyKg: Number(need.toFixed(4)) }));
        return;
      }
    }

    // Auto-FIFO across WH-02 LOTs sorted oldest-first (UpdatedAt/CreatedAt ascending, then LotNo ascending)
    candidates.sort((a, b) => {
      const ta = a.UpdatedAt ? new Date(a.UpdatedAt).getTime() : 0;
      const tb = b.UpdatedAt ? new Date(b.UpdatedAt).getTime() : 0;
      if (ta !== tb) return ta - tb;
      return String(a.LotNo || '').localeCompare(String(b.LotNo || ''));
    });

    for (let i = 0; i < candidates.length && need > 0.0001; i++) {
      const b = candidates[i];
      const avail = remByBalId[String(b.BalanceId)] || 0;
      if (avail <= 0) continue;
      const take = Math.min(avail, need);
      remByBalId[String(b.BalanceId)] = Number((avail - take).toFixed(4));
      need = Number((need - take).toFixed(4));
      expanded.push(Object.assign({}, it, {
        lotNo: String(b.LotNo || '').trim(),
        qtyKg: Number(take.toFixed(4))
      }));
    }
    if (need > 0.0001) {
      const prod = prodById[pId] || {};
      fail_('INSUFFICIENT_STOCK', 'สต็อกคลัง WH-02 ของ ' + (prod.SKU || pId) + ' ไม่เพียงพอสำหรับตัด FIFO (ขาดอีก ' + need.toFixed(2) + ' กก.)');
    }
  });
  return expanded;
}

function issueResinToProduction_(payload, ctx) {
  const tTotalStart = Date.now();
  const lock = LockService.getScriptLock();
  const tLockStart = Date.now();
  lock.waitLock(20000);
  const lockWaitMs = Date.now() - tLockStart;
  let coreRes = null;
  let docNo = '';
  let todayStr = '';
  let reqId = '';
  let costingItems = [];
  try {
    const rawItems = Array.isArray(payload.items) ? payload.items : [];
    const validItems = rawItems.filter(it => it && it.productId && Number(it.qtyKg || 0) > 0);
    if (!validItems.length) fail_('INVALID_INPUT', 'กรุณาเลือกเม็ดพลาสติกและระบุน้ำหนักที่ต้องการเบิกอย่างน้อย 1 รายการ');

    const now = new Date();
    todayStr = Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd');
    docNo = 'ISS-RM-' + Utilities.formatDate(now, 'Asia/Bangkok', 'yyMMdd-HHmmss') + '-' + Utilities.getUuid().slice(0, 4).toUpperCase();
    const note = String(payload.note || '').trim();
    reqId = ctx.requestId || (payload && payload.requestId) || docNo;

    const prevIdem = checkIdempotency_(reqId, 'issueResinToProduction');
    if (prevIdem) {
      if (prevIdem.cachedResult && prevIdem.cachedResult !== '1') {
        try { return okResponse_('คำขอเบิกเม็ดรายการนี้ถูกบันทึกสำเร็จแล้ว (Idempotent)', JSON.parse(prevIdem.cachedResult)); } catch (e) {}
      }
      fail_('DUPLICATE_REQUEST', 'คำขอเบิกเม็ดรายการนี้ถูกประมวลผลไปแล้ว');
    }

    const catalog = getCachedProductCatalog_();
    const prodById = Object.create(null);
    for (let i = 0; i < catalog.length; i++) prodById[String(catalog[i].ProductId || '').trim()] = catalog[i];

    // Resolve ProductId by SKU if coming from Production daily request + Auto-FIFO split across WH-02 LOTs
    const resolvedValid = validItems.map(it => {
      if (it.productId && prodById[String(it.productId).trim()]) return it;
      const bySku = catalog.find(p => normalizeExpressSku_(p.SKU) === normalizeExpressSku_(it.sku || it.materialCode || ''));
      if (bySku) return Object.assign({}, it, { productId: String(bySku.ProductId) });
      return it;
    });
    const fifoItems = expandFifoWh02Items_(resolvedValid, prodById);

    const txItems = fifoItems.map((it, idx) => {
      const prod = prodById[String(it.productId || '').trim()];
      if (!prod || String(prod.Status || 'Active').toLowerCase() !== 'active') fail_('NOT_FOUND', 'ไม่พบข้อมูลวัตถุดิบ ' + it.productId);
      costingItems.push({
        lineId: docNo + '-L' + (idx + 1),
        sku: String(prod.SKU || it.sku || prod.ProductId),
        productId: String(prod.ProductId),
        itemCode: String(prod.SKU || it.sku || prod.ProductId),
        specName: String(prod.Name || it.name || prod.SKU),
        specDetail: String(prod.Description || ''),
        materialCode: prod.SKU || it.sku || prod.ProductId,
        materialName: prod.Name || it.name || prod.SKU,
        lotNo: String(it.lotNo || docNo).trim(),
        qty: Number(it.qtyKg),
        qtyKg: Number(it.qtyKg),
        unit: String(prod.Unit || 'กก.'),
        unitConversion: 1,
        weightKg: Number(it.qtyKg),
        weightBasis: 'NET'
      });
      return {
        productId: prod.ProductId,
        fromWarehouse: 'WH-02',
        qty: Number(it.qtyKg),
        unit: prod.Unit || 'กก.',
        lotNo: String(it.lotNo || '').trim()
      };
    });

    coreRes = processTransactionCore_({
      type: 'Issue',
      docNo: docNo,
      refDoc: note || 'WH02-PROD-ISSUE',
      date: todayStr,
      reason: 'เบิกเม็ดพลาสติกจาก WH-02 เข้าผลิต/ฝ่ายต้นทุน',
      note: note || 'เบิกเม็ดพลาสติกจาก WH-02',
      requestId: reqId,
      skipAutoCostingPush: true,
      deferPostLogs: true,
      items: txItems
    }, ctx.user);

    var resinEnq = enqueueCostingBridgeEvent_({
      action: 'receiveImsMaterialIssue',
      eventType: 'IMS_RESIN_ISSUE',
      eventId: 'EVT-RESIN-' + docNo + '-R1',
      revision: 1,
      docNo: docNo,
      txDate: todayStr,
      issuedBy: ctx.user.Name || ctx.user.EmpId,
      fromWarehouse: 'WH-02',
      refDoc: note || 'WH02-PROD-ISSUE',
      reason: 'เบิกเม็ดพลาสติกจาก WH-02 เข้าผลิต/ฝ่ายต้นทุน',
      status: 'Completed',
      items: costingItems
    });

    markIdempotency_(reqId, 'issueResinToProduction', ctx.user.EmpId, { docNo: docNo, updatedBalances: coreRes.data.updatedBalances });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }

  // Post-lock audit/notification & external Costing bridge
  if (coreRes && coreRes.postLogs) {
    try {
      const pl = coreRes.postLogs;
      logAudit_(pl.empId, pl.type, { docNo: pl.docNo, items: pl.itemCount, requestId: pl.requestId });
      appendNotification_(`เบิกเม็ดเข้าผลิต ${pl.docNo} (${pl.itemCount} รายการ) โดย ${pl.empId}`, 'Info', 'ALL', 'เบิกเม็ดพลาสติก WH-02', 'TRANSACTION', pl.docNo);
    } catch (logErr) {}
  }

  const tExtStart = Date.now();
  const costingRes = resinEnq && resinEnq.queueId
    ? dispatchCostingOutboundQueueItem_(resinEnq.queueId, { actor: ctx.user.EmpId })
    : { status: 'ERROR', message: 'ไม่สามารถสร้างคิวส่งได้' };
  const externalSyncMs = Date.now() - tExtStart;
  const costingOk = costingRes && costingRes.status === 'SENT';
  const isStaged = costingRes && (costingRes.status === 'STAGING_SKIPPED' || costingRes.status === 'STAGING_LOCAL');
  const coreTimings = (coreRes && coreRes.data && coreRes.data.timings) || {};

  return okResponse_('บันทึกเบิกเม็ดพลาสติกเลขที่ ' + docNo + ' เรียบร้อยแล้ว', {
    docNo: docNo,
    updatedBalances: (coreRes && coreRes.data && coreRes.data.updatedBalances) || [],
    prodSyncStatus: costingOk ? 'SYNCED' : (isStaged ? 'STAGING_LOCAL' : 'PENDING_RETRY'),
    costingSyncStatus: costingOk ? 'SENT' : (isStaged ? 'STAGING_LOCAL' : ('ERROR: ' + (costingRes && costingRes.message ? costingRes.message : 'ตรวจสอบ Script Properties'))),
    costingQueueId: resinEnq ? resinEnq.queueId : '',
    costingEventId: resinEnq ? resinEnq.eventId : '',
    costingReceiptId: (costingRes && costingRes.costingReceiptId) || '',
    costingProcessingStatus: (costingRes && costingRes.processingStatus) || '',
    timings: {
      requestId: reqId,
      lockWaitMs: lockWaitMs,
      sheetReadMs: Number(coreTimings.sheetReadMs || 0),
      validateCalcMs: Number(coreTimings.validateCalcMs || 0),
      sheetWriteMs: Number(coreTimings.sheetWriteMs || 0),
      externalSyncMs: externalSyncMs,
      totalServerMs: Date.now() - tTotalStart
    }
  });
}

function normalizeFGOptionalText_(val) {
  const s = String(val == null ? '' : val).replace(/\uFEFF/g, '').trim();
  if (!s || s === '-' || s === '—' || s === 'N/A' || s.toLowerCase() === 'null' || s.toLowerCase() === 'undefined') return '';
  return s;
}

function formatStretchFilmShortName_(src) {
  const s = src || {};
  const fallbackName = String(s.SpecName || s.ItemName || s.MasterName || s.Name || s.SKU || '').trim();
  const fgType = String(s.FgType || inferFGType_(s.ItemCode, s.Category, fallbackName)).trim().toUpperCase();
  const isStretchFilm = ['SL', 'HR', 'MR'].indexOf(fgType) >= 0 || fallbackName.indexOf('ฟิล์มยืด') >= 0;
  if (!isStretchFilm) {
    return { displayName: fallbackName, isShortFormatted: false, missingSpecFields: [] };
  }

  const combinedText = [s.SpecDetail || '', s.SpecName || '', s.ItemName || '', s.MasterName || ''].join(' ');

  // 1. Thickness (Micron / MC) — never guess or relabel non-micron units
  let thickness = Number(s.ThicknessMicron || 0);
  if (!Number.isFinite(thickness) || thickness <= 0) {
    const mMic = combinedText.match(/(\d+(?:\.\d+)?)\s*(?:ไมครอน|mic(?:ron)?|mc)(?=\s|$|[×x,;/()|])/i);
    if (mMic) thickness = Number(mMic[1]);
  }

  // 2. Width (CM) — only convert explicitly labeled mm -> cm (/10)
  let widthCm = Number(s.WidthCm || 0);
  if (!Number.isFinite(widthCm) || widthCm <= 0) {
    const mCm = combinedText.match(/(?:หน้ากว้าง\s*|x\s*|×\s*)?(\d+(?:\.\d+)?)\s*(?:ซม\.?|cm)(?=\s|$|[×x,;/()|])/i);
    if (mCm) {
      widthCm = Number(mCm[1]);
    } else {
      const mMm = combinedText.match(/(?:หน้ากว้าง\s*|x\s*|×\s*)?(\d+(?:\.\d+)?)\s*(?:มม\.?|mm)(?=\s|$|[×x,;/()|])/i);
      if (mMm) widthCm = Number((Number(mMm[1]) / 10).toFixed(2));
    }
  }

  // 3. Weight per roll (verify Net vs Gross vs Unspecified; preserve exact unit)
  const qty = Number(s.Qty || 0);
  const unitStr = String(s.Unit || '').trim();
  const isRollUnit = !unitStr || unitStr === 'ม้วน' || unitStr.toLowerCase() === 'roll' || unitStr.toLowerCase() === 'rolls';
  let weightVal = 0;
  let weightLabel = 'นน.';
  let weightUnit = String(s.WeightUnit || 'กก.').trim() || 'กก.';

  if (Number(s.NetWeightPerRollKg || 0) > 0) {
    weightVal = Number(s.NetWeightPerRollKg);
    weightLabel = 'นน.สุทธิ';
    weightUnit = 'กก.';
  } else if (Number(s.GrossWeightPerRollKg || 0) > 0) {
    weightVal = Number(s.GrossWeightPerRollKg);
    weightLabel = 'นน.รวมแกน';
    weightUnit = 'กก.';
  } else if (Number(s.NetWeightKg || 0) > 0 && isRollUnit && qty > 0) {
    weightVal = Number((Number(s.NetWeightKg) / qty).toFixed(3));
    weightLabel = 'นน.สุทธิ';
    weightUnit = 'กก.';
  } else if (Number(s.GrossWeightKg || 0) > 0 && isRollUnit && qty > 0) {
    weightVal = Number((Number(s.GrossWeightKg) / qty).toFixed(3));
    weightLabel = 'นน.รวมแกน';
    weightUnit = 'กก.';
  } else if (Number(s.WeightKg || s.WeightKG || 0) > 0 && isRollUnit && qty > 0) {
    weightVal = Number((Number(s.WeightKg || s.WeightKG) / qty).toFixed(3));
    weightLabel = 'นน.';
    weightUnit = 'กก.';
  } else {
    const mW = combinedText.match(/(?:นน\.?|น้ำหนัก)?\s*(สุทธิ|รวมแกน)?\s*(\d+(?:\.\d+)?)\s*(กก\.?|kg|กรัม|g)\s*(?:\/\s*ม้วน)?/i);
    if (mW) {
      weightVal = Number(mW[2]);
      if (mW[1] === 'สุทธิ') weightLabel = 'นน.สุทธิ';
      else if (mW[1] === 'รวมแกน') weightLabel = 'นน.รวมแกน';
      const uRaw = String(mW[3] || '').toLowerCase();
      weightUnit = (uRaw === 'g' || uRaw === 'กรัม') ? 'กรัม' : 'กก.';
    }
  }

  const missing = [];
  if (!fgType) missing.push('ประเภท (SL/HR/MR)');
  if (!Number.isFinite(thickness) || thickness <= 0) missing.push('ความหนา (MC)');
  if (!Number.isFinite(widthCm) || widthCm <= 0) missing.push('หน้ากว้าง (CM)');
  if (!Number.isFinite(weightVal) || weightVal <= 0) missing.push('น้ำหนัก/ม้วน');

  const fmtNum = (n) => Number(n.toFixed(3)).toString();
  const netRoll = Number(s.NetWeightPerRollKg || 0) > 0
    ? Number(s.NetWeightPerRollKg)
    : (Number(s.NetWeightKg || 0) > 0 && isRollUnit && qty > 0 ? Number((Number(s.NetWeightKg) / qty).toFixed(3)) : 0);
  const coreRoll = Number(s.CoreWeightPerRollKg || 0) > 0
    ? Number(s.CoreWeightPerRollKg)
    : (Number(s.CoreWeightKg || 0) > 0 && isRollUnit && qty > 0 ? Number((Number(s.CoreWeightKg) / qty).toFixed(3)) : Number(s.CoreWeightKg || 0));
  const grossRoll = Number(s.GrossWeightPerRollKg || 0) > 0
    ? Number(s.GrossWeightPerRollKg)
    : (Number(s.GrossWeightKg || 0) > 0 && isRollUnit && qty > 0 ? Number((Number(s.GrossWeightKg) / qty).toFixed(3)) : (netRoll > 0 && coreRoll > 0 ? Number((netRoll + coreRoll).toFixed(3)) : 0));
  let weightBreakdown = '';
  if (netRoll > 0 && coreRoll > 0) {
    weightBreakdown = `เนื้อฟิล์ม ${fmtNum(netRoll)} + แกน ${fmtNum(coreRoll)} = รวม ${fmtNum(grossRoll)} กก./ม้วน`;
  } else if (netRoll > 0) {
    weightBreakdown = `เนื้อฟิล์มสุทธิ ${fmtNum(netRoll)} กก./ม้วน`;
  } else if (grossRoll > 0) {
    weightBreakdown = `น้ำหนักรวมแกน ${fmtNum(grossRoll)} กก./ม้วน`;
  }

  if (missing.length > 0) {
    return {
      displayName: fallbackName,
      isShortFormatted: false,
      missingSpecFields: missing,
      weightBreakdown: weightBreakdown
    };
  }

  return {
    displayName: `ฟิล์มยืด ${fgType} ${fmtNum(thickness)} MC × ${fmtNum(widthCm)} CM ${weightLabel} ${fmtNum(weightVal)} ${weightUnit}/ม้วน`,
    isShortFormatted: true,
    missingSpecFields: [],
    weightBreakdown: weightBreakdown
  };
}

function inferFGType_(itemCode, category, name) {
  const code = String(itemCode || '').trim().toUpperCase();
  if (code.indexOf('SL-') === 0 || code.indexOf('SL') === 0) return 'SL';
  if (code.indexOf('HR-') === 0 || code.indexOf('HR') === 0) return 'HR';
  if (code.indexOf('MR-') === 0 || code.indexOf('MR') === 0) return 'MR';
  const txt = (String(category || '') + ' ' + String(name || '')).toUpperCase();
  if (txt.indexOf('SLIT') >= 0 || txt.indexOf('(SL)') >= 0) return 'SL';
  if (txt.indexOf('HAND') >= 0 || txt.indexOf('(HR)') >= 0) return 'HR';
  if (txt.indexOf('MACHINE') >= 0 || txt.indexOf('(MR)') >= 0) return 'MR';
  return '';
}

function upsertFGSpecMasterRow_(ss, specObj) {
  if (!specObj || !specObj.ItemCode) return;
  const sh = ensureSheetWithHeaders_(ss, 'FGSpecMaster', NEW_SHEET_HEADERS.FGSpecMaster);
  const itemCode = String(specObj.ItemCode || '').trim();
  if (!itemCode) return;
  const rows = getSheetData_('FGSpecMaster');
  const existing = rows.find(r => String(r.ItemCode || '').trim().toUpperCase() === itemCode.toUpperCase());
  const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
  if (existing) {
    const upd = { UpdatedAt: nowStr };
    ['SKU','ProductId','FgType','SpecName','ThicknessMicron','WidthCm','LengthM','CoreDetail','PackSize','NetWeightKg','CoreWeightKg','GrossWeightKg','Status','Source'].forEach(k => {
      if (specObj[k] !== undefined && specObj[k] !== '' && (!existing[k] || specObj.overwrite)) upd[k] = specObj[k];
    });
    updateSheetData_('FGSpecMaster', 'SpecId', existing.SpecId, upd);
  } else {
    appendSheetData_('FGSpecMaster', {
      SpecId: generateId_('FGS'),
      ItemCode: itemCode,
      SKU: String(specObj.SKU || '').trim(),
      ProductId: String(specObj.ProductId || '').trim(),
      FgType: String(specObj.FgType || inferFGType_(itemCode, '', specObj.SpecName)).trim(),
      SpecName: String(specObj.SpecName || '').trim(),
      ThicknessMicron: specObj.ThicknessMicron !== undefined ? specObj.ThicknessMicron : '',
      WidthCm: specObj.WidthCm !== undefined ? specObj.WidthCm : '',
      LengthM: specObj.LengthM !== undefined ? specObj.LengthM : '',
      CoreDetail: String(specObj.CoreDetail || '').trim(),
      PackSize: specObj.PackSize !== undefined ? specObj.PackSize : '',
      NetWeightKg: specObj.NetWeightKg !== undefined ? specObj.NetWeightKg : '',
      CoreWeightKg: specObj.CoreWeightKg !== undefined ? specObj.CoreWeightKg : '',
      GrossWeightKg: specObj.GrossWeightKg !== undefined ? specObj.GrossWeightKg : '',
      Status: String(specObj.Status || 'Active'),
      Source: String(specObj.Source || 'PRODUCTION'),
      UpdatedAt: nowStr
    });
  }
}

function receiveProductionFGTransfer_(payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = getActiveSs_();
    const qSheet = ensureSheetWithHeaders_(ss, 'ProductionFGQueue', NEW_SHEET_HEADERS.ProductionFGQueue);
    addMissingHeaders_(qSheet, NEW_SHEET_HEADERS.ProductionFGQueue);

    const transferId = String(payload.transferId || generateId_('TRF')).trim();
    const transferNo = String(payload.transferNo || transferId).trim();
    const incomingVersion = Number(payload.versionNo || 1);
    const reqAction = String(payload.action || payload.event || '').trim().toUpperCase();
    const isCancel = reqAction === 'CANCEL' || reqAction === 'PROD_TRANSFER_CANCELLED' || payload.cancelled === true;

    const existing = getSheetData_('ProductionFGQueue');
    const existingForTransfer = existing.filter(r => String(r.TransferId || '').trim() === transferId);

    if (existingForTransfer.length > 0) {
      const anyReceived = existingForTransfer.some(r => Number(r.ReceivedQty || 0) > 0);
      if (isCancel) {
        if (anyReceived) {
          existingForTransfer.forEach(r => {
            updateSheetData_('ProductionFGQueue', 'FGQueueId', r.FGQueueId, {
              RevisionAction: 'CANCEL_CONFLICT_ALREADY_RECEIVED',
              CancelReason: String(payload.reason || 'Production requested cancellation after IMS receipt')
            });
          });
          appendNotification_(
            `แจ้งเตือนสำคัญ: ฝ่ายผลิตขอยกเลิกใบส่งมอบ ${transferNo} แต่คลัง WH-03 รับเข้าสต็อกไปแล้ว กรุณาตรวจสอบและทำรายการย้อนสต็อกอย่างเป็นขั้นตอน`,
            'Danger', 'Manager', 'ขัดแย้งการยกเลิกใบส่งมอบ FG', 'PROD_TRANSFER', transferNo
          );
          logAudit_('PRODUCTION_BRIDGE', 'FG Transfer Cancel Conflict', { transferId: transferId, transferNo: transferNo, reason: payload.reason || '' });
          return okResponse_('ใบส่งมอบ ' + transferNo + ' ถูกตรวจรับเข้าสต็อกไปแล้ว ระบบไม่หักสต็อกอัตโนมัติและส่งแจ้งเตือนให้ผู้จัดการตรวจสอบ', { conflict: true, status: 'CANCEL_CONFLICT_ALREADY_RECEIVED', transferNo: transferNo });
        }
        existingForTransfer.forEach(r => {
          updateSheetData_('ProductionFGQueue', 'FGQueueId', r.FGQueueId, {
            Status: 'Cancelled',
            RevisionAction: 'CANCELLED_BEFORE_RECEIPT',
            CancelReason: String(payload.reason || 'Cancelled by Production before IMS receipt')
          });
        });
        logAudit_('PRODUCTION_BRIDGE', 'FG Transfer Cancelled Before Receipt', { transferId: transferId, transferNo: transferNo });
        return okResponse_('ยกเลิกคิวใบส่งมอบ ' + transferNo + ' เรียบร้อยแล้ว (ยังไม่มีการรับเข้าสต็อก)', { cancelled: true, transferNo: transferNo });
      }

      const maxPrevVer = Math.max.apply(null, existingForTransfer.map(r => Number(r.VersionNo || 1)));
      if (incomingVersion > maxPrevVer && anyReceived) {
        existingForTransfer.forEach(r => {
          updateSheetData_('ProductionFGQueue', 'FGQueueId', r.FGQueueId, {
            RevisionAction: 'REVISION_REVIEW_REQUIRED_V' + incomingVersion
          });
        });
        appendNotification_(
          `แจ้งเตือน: ฝ่ายผลิตแก้ไขใบส่งมอบ ${transferNo} เป็น V${incomingVersion} หลังคลังรับเข้าแล้ว ระบบไม่แก้ยอดย้อนหลังอัตโนมัติ กรุณาตรวจสอบ`,
          'Warning', 'Manager', 'ใบส่งมอบ FG มีการแก้ไขหลังรับเข้า', 'PROD_TRANSFER', transferNo
        );
        logAudit_('PRODUCTION_BRIDGE', 'FG Transfer Revision Conflict', { transferId: transferId, transferNo: transferNo, versionNo: incomingVersion });
        return okResponse_('ใบส่งมอบ ' + transferNo + ' มีการแก้ไขหลังรับเข้า ระบบบันทึกสถานะรอตรวจสอบโดยไม่แก้ยอดย้อนหลัง', { conflict: true, status: 'REVISION_REVIEW_REQUIRED', transferNo: transferNo });
      }

      return okResponse_('ใบส่งมอบ ' + transferNo + ' อยู่ในคิวรอรับแล้ว', { duplicate: true, transferNo: transferNo });
    }

    const lines = Array.isArray(payload.lines) ? payload.lines : [];
    const now = new Date();
    const products = getCachedProductCatalog_();
    const newRows = lines.map(ln => {
      const cleanSo = normalizeFGOptionalText_(ln.soNumber || payload.soNumber);
      const cleanJob = normalizeFGOptionalText_(ln.jobNo || payload.jobNo);
      const cleanLot = normalizeFGOptionalText_(ln.lotNo);
      const cleanCustId = normalizeFGOptionalText_(ln.customerId || payload.customerId);
      const cleanCustName = normalizeFGOptionalText_(ln.customerName || payload.customerName);
      const cleanItemCode = normalizeFGOptionalText_(ln.itemCode || ln.specCode);
      const cleanSku = normalizeFGOptionalText_(ln.sku || ln.masterSku || cleanItemCode);
      const cleanItemName = normalizeFGOptionalText_(ln.itemName || ln.specName);
      const cleanSpecDetail = normalizeFGOptionalText_(ln.specDetail || ln.specDescription);
      const fgType = normalizeFGOptionalText_(ln.fgType) || inferFGType_(cleanItemCode, '', cleanItemName);
      const rawAlloc = normalizeFGOptionalText_(ln.allocationType || payload.allocationType).toUpperCase();
      const allocType = rawAlloc === 'CENTRAL_STOCK'
        ? 'CENTRAL_STOCK'
        : ((cleanCustId || cleanCustName) ? 'CUSTOMER_ORDER' : 'UNSPECIFIED');

      const skuNorm = normalizeExpressSku_(cleanSku);
      const prod = products.find(p => normalizeExpressSku_(p.SKU) === skuNorm);
      if (cleanItemCode) {
        upsertFGSpecMasterRow_(ss, {
          ItemCode: cleanItemCode,
          SKU: cleanSku,
          ProductId: prod ? prod.ProductId : '',
          FgType: fgType,
          SpecName: cleanItemName || (prod ? prod.Name : ''),
          ThicknessMicron: ln.thicknessMicron !== undefined ? ln.thicknessMicron : '',
          WidthCm: ln.widthCm !== undefined ? ln.widthCm : '',
          LengthM: ln.lengthM !== undefined ? ln.lengthM : '',
          CoreDetail: normalizeFGOptionalText_(ln.coreDetail),
          PackSize: ln.packSize !== undefined ? ln.packSize : (ln.specPackSize !== undefined ? ln.specPackSize : ''),
          NetWeightKg: ln.netWeightKg !== undefined ? ln.netWeightKg : '',
          CoreWeightKg: ln.coreWeightKg !== undefined ? ln.coreWeightKg : '',
          GrossWeightKg: ln.grossWeightKg !== undefined ? ln.grossWeightKg : '',
          Source: 'PRODUCTION_TRANSFER'
        });
      }

      return {
        FGQueueId: String(ln.transferLineId || generateId_('FGQ')),
        TransferId: transferId,
        TransferNo: transferNo,
        VersionNo: incomingVersion,
        SONumber: cleanSo,
        JobNo: cleanJob,
        LOTNo: cleanLot,
        CustomerId: cleanCustId,
        CustomerName: cleanCustName,
        ItemCode: cleanItemCode,
        SKU: cleanSku,
        ItemName: cleanItemName || cleanSku,
        FgType: fgType,
        SpecDetail: cleanSpecDetail,
        SpecPackSize: ln.packSize !== undefined ? ln.packSize : (ln.specPackSize !== undefined ? ln.specPackSize : ''),
        Qty: Number(ln.qty || 0),
        Unit: String(ln.unit || 'ม้วน'),
        WeightKG: Number(ln.weightKg || ln.grossWeightKg || ln.netWeightKg || 0),
        NetWeightKg: ln.netWeightKg !== undefined ? Number(ln.netWeightKg) : '',
        CoreWeightKg: ln.coreWeightKg !== undefined ? Number(ln.coreWeightKg) : '',
        GrossWeightKg: ln.grossWeightKg !== undefined ? Number(ln.grossWeightKg) : '',
        AllocationType: allocType,
        WarehouseCode: String(payload.warehouseCode || 'WH-03'),
        QCStatus: 'AVAILABLE',
        ReceivedQty: 0,
        HeldQty: 0,
        VarianceQty: 0,
        Status: 'Pending Receipt',
        SentBy: String(payload.confirmedBy || payload.sentBy || 'ฝ่ายผลิต'),
        ConfirmedBy: '',
        ConfirmedAt: '',
        CreatedAt: now,
        RevisionAction: '',
        CancelReason: ''
      };
    });
    if (newRows.length > 0) appendSheetRows_('ProductionFGQueue', newRows);

    const firstCust = newRows.length > 0 ? (newRows[0].CustomerName || (newRows[0].AllocationType === 'CENTRAL_STOCK' ? 'สต็อกกลาง' : 'ยังไม่ระบุข้อมูลลูกค้า')) : 'ยังไม่ระบุข้อมูลลูกค้า';
    appendNotification_(
      `ฝ่ายผลิตส่งมอบ FG ใบส่งมอบ ${transferNo} (ลูกค้า: ${firstCust}) เข้าคิวรอตรวจนับรับเข้า WH-03`,
      'Info',
      'ALL',
      'รับสินค้าสำเร็จรูปเข้า WH-03',
      'PROD_TRANSFER',
      transferNo
    );
    return okResponse_('รับข้อมูลส่งมอบ FG เข้าคิวรอตรวจนับ WH-03 สำเร็จ', { transferNo: transferNo, lineCount: lines.length });
  } finally {
    lock.releaseLock();
  }
}

function getPendingProductionTransfers_(payload, ctx) {
  const grouped = {};
  const fgRows = getSheetData_('ProductionFGQueue');

  fgRows.forEach(r => {
    const tId = String(r.TransferId || r.FGQueueId || '').trim();
    if (!tId) return;
    if (!grouped[tId]) {
      grouped[tId] = {
        TransferId: tId,
        TransferNo: r.TransferNo || tId,
        VersionNo: Number(r.VersionNo || 1),
        WarehouseCode: r.WarehouseCode || 'WH-03',
        ConfirmedBy: r.SentBy || r.ConfirmedBy || 'ฝ่ายผลิต',
        ConfirmedAt: r.ConfirmedAt || r.CreatedAt || '',
        CreatedAt: r.CreatedAt || '',
        Status: 'Pending Receipt',
        lines: []
      };
    }
    const sentQty = Number(r.Qty || 0);
    const acceptedQty = Number(r.ReceivedQty || 0);
    const heldQty = Number(r.HeldQty || 0);
    const soVal = String(r.SONumber || '').trim();
    const jobVal = String(r.JobNo || '').trim();
    const custVal = String(r.CustomerName || '').trim();

    const trfShort = formatStretchFilmShortName_({
      FgType: r.FgType || '',
      ItemCode: r.ItemCode || '',
      SpecName: r.ItemName || '',
      SpecDetail: r.SpecDetail || '',
      Qty: sentQty,
      Unit: r.Unit || 'ม้วน',
      WeightKG: r.WeightKG,
      NetWeightKg: r.NetWeightKg,
      GrossWeightKg: r.GrossWeightKg
    });
    grouped[tId].lines.push({
      TransferLineId: r.FGQueueId,
      LotNo: String(r.LOTNo || '').trim() || '—',
      SKU: String(r.SKU || r.ItemCode || '').trim() || '—',
      ItemCode: String(r.ItemCode || r.SKU || '').trim() || '—',
      ItemName: trfShort.displayName || String(r.ItemName || '').trim(),
      RawItemName: String(r.ItemName || '').trim(),
      MissingSpecFields: trfShort.missingSpecFields,
      SONumber: (soVal && soVal !== '-') ? soVal : '—',
      JobNo: (jobVal && jobVal !== '-') ? jobVal : '—',
      CustomerName: (custVal && custVal !== '-') ? custVal : '—',
      SentQty: sentQty,
      AcceptedQty: acceptedQty,
      HeldQty: heldQty,
      Unit: r.Unit || 'ม้วน',
      Status: r.Status || 'Pending Receipt'
    });
  });

  const items = Object.keys(grouped).map(k => {
    const tr = grouped[k];
    const totalSent = tr.lines.reduce((s, l) => s + Number(l.SentQty || 0), 0);
    const totalAcc = tr.lines.reduce((s, l) => s + Number(l.AcceptedQty || 0), 0);
    const totalHeld = tr.lines.reduce((s, l) => s + Number(l.HeldQty || 0), 0);
    if (totalAcc + totalHeld >= totalSent && totalSent > 0) {
      tr.Status = totalHeld > 0 ? 'Held for Discrepancy' : 'Fully Received';
    } else if (totalAcc > 0 || totalHeld > 0) {
      tr.Status = totalHeld > 0 ? 'Held for Discrepancy' : 'Partially Received';
    } else {
      tr.Status = 'Pending Receipt';
    }
    return tr;
  });

  const legacyHdrSheet = getActiveSs_().getSheetByName('ProdTransferHeaders');
  const legacyLnSheet = getActiveSs_().getSheetByName('ProdTransferLines');
  if (legacyHdrSheet && legacyHdrSheet.getLastRow() > 1) {
    const legacyLines = legacyLnSheet && legacyLnSheet.getLastRow() > 1 ? getSheetData_('ProdTransferLines') : [];
    getSheetData_('ProdTransferHeaders').forEach(h => {
      const tId = String(h.TransferId || h.TransferID || '').trim();
      if (!tId || grouped[tId]) return;
      const lines = legacyLines
        .filter(l => String(l.TransferId || l.TransferID || '').trim() === tId)
        .map(l => {
          const soRaw = String(l.SONumber || l.SONo || h.SONumber || h.SONo || '').trim();
          const jobRaw = String(l.JobNo || l.JOBNo || h.JobNo || '').trim();
          const custRaw = String(l.CustomerName || h.CustomerName || '').trim();
          return {
            TransferLineId: l.TransferLineId || l.TransferLineID || '',
            LotNo: String(l.LotNo || l.LOTNo || '').trim() || '—',
            SKU: String(l.SKU || l.ItemCode || '').trim() || '—',
            ItemCode: String(l.ItemCode || l.SKU || '').trim() || '—',
            SONumber: (soRaw && soRaw !== '-') ? soRaw : '—',
            JobNo: (jobRaw && jobRaw !== '-') ? jobRaw : '—',
            CustomerName: (custRaw && custRaw !== '-') ? custRaw : '—',
            SentQty: Number(l.SentQty || l.Qty || 0),
            AcceptedQty: Number(l.AcceptedQty || 0),
            HeldQty: Number(l.HeldQty || 0),
            Unit: l.Unit || 'ม้วน'
          };
        });
      items.push({
        TransferId: tId,
        TransferNo: h.TransferNo || tId,
        VersionNo: Number(h.VersionNo || 1),
        WarehouseCode: h.WarehouseCode || 'WH-03',
        ConfirmedBy: h.ConfirmedBy || 'ฝ่ายผลิต',
        ConfirmedAt: h.ConfirmedAt || h.CreatedAt || '',
        CreatedAt: h.CreatedAt || '',
        Status: h.Status || 'Pending Receipt',
        lines: lines
      });
    });
  }

  items.sort((a, b) => String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || '')));
  return okResponse_('โหลดรายการใบส่งมอบจากฝ่ายผลิตสำเร็จ', { items: items });
}

function getProductionFGQueue_(payload, ctx) {
  const rows = getSheetData_('ProductionFGQueue');
  rows.sort((a, b) => String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || '')));
  return okResponse_('โหลดคิวรับสินค้าสำเร็จรูป WH-03 สำเร็จ', { items: rows });
}

function confirmProductionReceipt_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const transferId = String(payload.transferId || '').trim();
    const reqLines = Array.isArray(payload.lines) ? payload.lines : [];
    const reqId = ctx.requestId || (payload && payload.requestId) || '';
    if (!transferId) fail_('INVALID_INPUT', 'ไม่พบรหัสใบส่งมอบ (transferId)');
    if (!reqLines.length) fail_('INVALID_INPUT', 'กรุณาระบุจำนวนตรวจรับอย่างน้อย 1 รายการ');
    if (reqId && checkIdempotency_(reqId, 'confirmProductionReceipt')) {
      return okResponse_('รายการตรวจรับนี้ถูกบันทึกไปแล้ว (Idempotent)', { duplicate: true, transferId: transferId });
    }

    const fgRows = getSheetData_('ProductionFGQueue').filter(r => String(r.TransferId) === transferId);
    if (!fgRows.length) fail_('NOT_FOUND', 'ไม่พบรายการใบส่งมอบรหัส ' + transferId + ' ในคิวรับเข้า WH-03');
    if (fgRows.every(r => String(r.Status || '') === 'Cancelled')) {
      fail_('INVALID_STATUS', 'ใบส่งมอบนี้ถูกยกเลิกแล้ว ไม่สามารถตรวจรับเข้าสต็อกได้');
    }

    const products = getCachedProductCatalog_();
    const now = new Date();
    const nowStr = Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    const todayStr = Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd');
    const txItems = [];
    const callbackLines = [];
    let totalAcceptedNow = 0;
    let totalHeldNow = 0;

    reqLines.forEach(rl => {
      const lineId = String(rl.transferLineId || '').trim();
      const accNow = Number(rl.acceptedQty || 0);
      const holdNow = Number(rl.heldQty || 0);
      if (!Number.isFinite(accNow) || accNow < 0 || !Number.isFinite(holdNow) || holdNow < 0) {
        fail_('INVALID_INPUT', 'จำนวนรับเข้าหรือพักยอดไม่ถูกต้อง');
      }
      if (accNow === 0 && holdNow === 0) return;

      const row = fgRows.find(r => String(r.FGQueueId) === lineId);
      if (!row) fail_('NOT_FOUND', 'ไม่พบรายการบรรทัด ' + lineId);

      const sentQty = Number(row.Qty || 0);
      const prevAcc = Number(row.ReceivedQty || 0);
      const prevHeld = Number(row.HeldQty || 0);
      const remaining = Math.max(0, sentQty - prevAcc - prevHeld);
      if (accNow + holdNow > remaining + 0.0001) {
        fail_('INVALID_INPUT', 'ยอดตรวจรับรวมของ LOT ' + row.LOTNo + ' เกินยอดคงเหลือรอตรวจ (' + remaining + ')');
      }

      if (accNow > 0) {
        const skuNorm = normalizeExpressSku_(row.SKU || row.ItemCode);
        const prod = products.find(p => normalizeExpressSku_(p.SKU) === skuNorm);
        if (!prod) fail_('NOT_FOUND', 'ไม่พบรหัสสินค้า FG ' + (row.SKU || row.ItemCode) + ' ในทะเบียนสินค้า');
        const cleanItemCode = normalizeFGOptionalText_(row.ItemCode);
        const cleanCustId = normalizeFGOptionalText_(row.CustomerId);
        const cleanCustName = normalizeFGOptionalText_(row.CustomerName);
        const cleanSo = normalizeFGOptionalText_(row.SONumber);
        const cleanJob = normalizeFGOptionalText_(row.JobNo);
        const cleanLot = normalizeFGOptionalText_(row.LOTNo);
        const cleanAlloc = normalizeFGOptionalText_(row.AllocationType).toUpperCase() || ((cleanCustId || cleanCustName) ? 'CUSTOMER_ORDER' : 'UNSPECIFIED');
        const ratio = sentQty > 0 ? (accNow / sentQty) : 1;
        const propWeight = Number(row.WeightKG || 0) > 0 ? Number((Number(row.WeightKG) * ratio).toFixed(3)) : '';
        const propNet = row.NetWeightKg !== '' && row.NetWeightKg !== undefined ? Number((Number(row.NetWeightKg) * ratio).toFixed(3)) : '';
        const propCore = row.CoreWeightKg !== '' && row.CoreWeightKg !== undefined ? Number((Number(row.CoreWeightKg) * ratio).toFixed(3)) : '';
        const propGross = row.GrossWeightKg !== '' && row.GrossWeightKg !== undefined ? Number((Number(row.GrossWeightKg) * ratio).toFixed(3)) : '';
        const linkStatus = (cleanItemCode && cleanLot && (cleanCustId || cleanCustName || cleanAlloc === 'CENTRAL_STOCK'))
          ? 'VERIFIED'
          : ((cleanItemCode || cleanLot) ? 'PARTIAL' : 'UNLINKED');

        txItems.push({
          productId: prod.ProductId,
          toWarehouse: 'WH-03',
          qty: accNow,
          unit: row.Unit || prod.Unit || 'ม้วน',
          lotNo: cleanLot,
          stockStatus: 'AVAILABLE',
          itemCode: cleanItemCode,
          specName: normalizeFGOptionalText_(row.ItemName) || prod.Name,
          specDetail: normalizeFGOptionalText_(row.SpecDetail),
          fgType: normalizeFGOptionalText_(row.FgType) || inferFGType_(cleanItemCode, prod.Category, row.ItemName),
          customerId: cleanCustId,
          customerName: cleanCustName,
          allocationType: cleanAlloc,
          soNumber: cleanSo,
          jobNo: cleanJob,
          transferNo: String(row.TransferNo || ''),
          transferLineId: lineId,
          specPackSize: row.SpecPackSize !== undefined ? row.SpecPackSize : '',
          weightKg: propWeight,
          netWeightKg: propNet,
          coreWeightKg: propCore,
          grossWeightKg: propGross,
          linkStatus: linkStatus
        });
      }

      const nextAcc = prevAcc + accNow;
      const nextHeld = prevHeld + holdNow;
      const nextVar = sentQty - nextAcc;
      const nextStatus = (nextAcc + nextHeld >= sentQty)
        ? (nextHeld > 0 ? 'Held for Discrepancy' : 'Received')
        : (nextHeld > 0 ? 'Held for Discrepancy' : 'Partially Received');

      updateSheetData_('ProductionFGQueue', 'FGQueueId', lineId, {
        ReceivedQty: nextAcc,
        HeldQty: nextHeld,
        VarianceQty: nextVar,
        QCStatus: nextHeld > 0 && nextAcc === 0 ? 'HOLD' : 'AVAILABLE',
        Status: nextStatus,
        ConfirmedBy: ctx.user.Name || ctx.user.EmpId,
        ConfirmedAt: nowStr
      });

      totalAcceptedNow += accNow;
      totalHeldNow += holdNow;
      callbackLines.push({
        transferLineId: lineId,
        imsReceiptReference: lineId,
        receivedQuantity: nextAcc,
        heldQuantity: nextHeld,
        receiptStatus: nextHeld > 0 ? 'HOLD' : 'AVAILABLE'
      });
    });

    let docNo = '';
    if (txItems.length > 0) {
      docNo = 'RCV-FG-' + Utilities.formatDate(now, 'Asia/Bangkok', 'yyMMdd-HHmmss') + '-' + Utilities.getUuid().slice(0, 4).toUpperCase();
      const first = fgRows[0];
      processTransactionCore_({
        type: 'Receive',
        docNo: docNo,
        refDoc: `${first.TransferNo} | SO:${first.SONumber || '-'} | JOB:${first.JobNo || '-'}`,
        date: todayStr,
        reason: 'ตรวจรับสินค้าสำเร็จรูปจากการผลิตเข้า WH-03',
        note: `ใบส่งมอบ: ${first.TransferNo} | ลูกค้า: ${first.CustomerName || 'ยังไม่ระบุข้อมูลลูกค้า'} | รับเข้า ${totalAcceptedNow} พักยอด ${totalHeldNow}`,
        stockStatus: 'AVAILABLE',
        requestId: reqId || docNo,
        items: txItems
      }, ctx.user);
    }
    if (reqId) markIdempotency_(reqId, 'confirmProductionReceipt', ctx.user.EmpId);

    const updatedRows = getSheetData_('ProductionFGQueue').filter(r => String(r.TransferId) === transferId);
    const allSent = updatedRows.reduce((s, r) => s + Number(r.Qty || 0), 0);
    const allAcc = updatedRows.reduce((s, r) => s + Number(r.ReceivedQty || 0), 0);
    const allHeld = updatedRows.reduce((s, r) => s + Number(r.HeldQty || 0), 0);
    const overallStatus = (allAcc + allHeld >= allSent)
      ? (allHeld > 0 ? 'Held for Discrepancy' : 'Fully Received')
      : 'Partially Received';

    // Release ScriptLock BEFORE external HTTP callback to Production
    lock.releaseLock();

    try {
      const props = PropertiesService.getScriptProperties();
      const disableBridge = String(props.getProperty('STAGING_DISABLE_BRIDGE') || '').toLowerCase() === 'true';
      const prodUrl = props.getProperty('PROD_WEBAPP_URL') || 'internal://prod';
      const secret = props.getProperty('BRIDGE_SHARED_SECRET') || 'internal-bridge';
      if (!disableBridge && prodUrl && secret) {
        UrlFetchApp.fetch(prodUrl, {
          method: 'post',
          contentType: 'application/json',
          payload: JSON.stringify({
            event: 'IMS_RECEIPT_CALLBACK',
            authToken: secret,
            requestId: 'CB-' + transferId + '-' + Date.now(),
            data: {
              transferId: transferId,
              imsReceiptReference: docNo || transferId,
              overallStatus: overallStatus,
              confirmedBy: ctx.user.Name || ctx.user.EmpId,
              lines: callbackLines
            }
          }),
          muteHttpExceptions: true
        });
      }
    } catch (cbErr) {
      console.error('confirmProductionReceipt callback failed: ' + friendlyError_(cbErr));
    }

    return okResponse_(`ยืนยันตรวจรับเข้า WH-03 สำเร็จ (รับเข้าคลัง ${totalAcceptedNow}, พักยอด ${totalHeldNow})`, {
      transferId: transferId,
      docNo: docNo,
      overallStatus: overallStatus
    });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function confirmWH03FGReceipt_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const fgQueueId = String(payload.fgQueueId || '').trim();
    const receivedQty = Number(payload.receivedQty || 0);
    const qcStatus = String(payload.qcStatus || 'AVAILABLE').trim().toUpperCase();
    if (!fgQueueId) fail_('INVALID_INPUT', 'กรุณาระบุรหัสรายการรับเข้า FG');
    if (!Number.isFinite(receivedQty) || receivedQty < 0) fail_('INVALID_INPUT', 'จำนวนที่ตรวจนับรับจริงไม่ถูกต้อง');

    const row = getSheetData_('ProductionFGQueue').find(r => String(r.FGQueueId) === fgQueueId);
    if (!row) fail_('NOT_FOUND', 'ไม่พบรายการรอรับเข้า WH-03');
    if (String(row.Status) === 'Received') fail_('INVALID_STATUS', 'รายการนี้ถูกยืนยันรับเข้าสต็อกไปแล้ว');

    const producedQty = Number(row.Qty || 0);
    const varianceQty = producedQty - receivedQty;
    const products = getCachedProductCatalog_();
    const skuNorm = normalizeExpressSku_(row.SKU || row.ItemCode);
    const prod = products.find(p => normalizeExpressSku_(p.SKU) === skuNorm);
    if (!prod) fail_('NOT_FOUND', 'ไม่พบรหัสสินค้า FG ' + (row.SKU || row.ItemCode) + ' ในทะเบียนสินค้า');

    if (receivedQty > 0) {
      const docNo = 'RCV-FG-' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyMMdd-HHmmss');
      processTransactionCore_({
        type: 'Receive',
        docNo: docNo,
        refDoc: `${row.TransferNo} | SO:${row.SONumber} | JOB:${row.JobNo}`,
        date: Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd'),
        reason: 'รับสินค้าสำเร็จรูปจากการผลิตเข้า WH-03',
        note: `ลูกค้า: ${row.CustomerName} | SO: ${row.SONumber} | JOB: ${row.JobNo} | LOT: ${row.LOTNo} | สถานะ: ${qcStatus}` + (varianceQty !== 0 ? ` (ผลต่าง: ${varianceQty})` : ''),
        stockStatus: qcStatus,
        requestId: ctx.requestId || docNo,
        items: [{
          productId: prod.ProductId,
          toWarehouse: 'WH-03',
          qty: receivedQty,
          unit: row.Unit || prod.Unit || 'ม้วน',
          lotNo: row.LOTNo,
          stockStatus: qcStatus
        }]
      }, ctx.user);
    }

    const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    updateSheetData_('ProductionFGQueue', 'FGQueueId', fgQueueId, {
      QCStatus: qcStatus,
      ReceivedQty: receivedQty,
      VarianceQty: varianceQty,
      Status: 'Received',
      ConfirmedBy: ctx.user.Name || ctx.user.EmpId,
      ConfirmedAt: nowStr
    });

    notifyProductionFGReceiptCallback_(row, receivedQty, varianceQty, qcStatus, ctx.user.Name || ctx.user.EmpId);

    return okResponse_(`ยืนยันรับเข้า WH-03 จำนวน ${receivedQty} ${row.Unit} (ผลต่าง ${varianceQty}) เรียบร้อยแล้ว`, {
      fgQueueId: fgQueueId,
      receivedQty: receivedQty,
      varianceQty: varianceQty
    });
  } finally {
    lock.releaseLock();
  }
}

// =========================================================================
// FG STRETCH FILM TRACEABILITY, SPEC MASTER, ALLOCATION & LEGACY MIGRATION
// =========================================================================
function searchFGStockBalances_(payload, ctx) {
  const query = String(payload.query || '').trim().toLowerCase();
  const targetWh = String(payload.warehouseId || 'WH-03').trim();
  const allocFilter = String(payload.allocationType || '').trim().toUpperCase();
  const linkFilter = String(payload.linkStatus || '').trim().toUpperCase();
  const ageFilter = String(payload.ageBucket || '').trim();
  const sortBy = String(payload.sortBy || 'newest').trim().toLowerCase();
  const includeZero = payload.includeZero === true || String(payload.includeZero) === 'true';
  const page = Math.max(1, parseInt(payload.page || 1, 10));
  const pageSize = Math.min(200, Math.max(5, parseInt(payload.pageSize || 25, 10)));
  const canVal = hasPermission_(ctx.user, 'VALUATION_VIEW');

  const warehouses = getCachedWarehouses_();
  const allProducts = getCachedProductCatalog_();
  const prodMap = {};
  allProducts.forEach(p => { prodMap[String(p.ProductId || '').trim()] = p; });

  // Build FG ReceivedDate lookup maps (1 pass each, no guessing)
  const rcvByTransferLot = {};
  const fgQueueRows = getSheetData_('ProductionFGQueue');
  fgQueueRows.forEach(q => {
    const dStr = String(q.ConfirmedAt || q.CreatedAt || '').slice(0, 10);
    if (!dStr) return;
    const trNo = String(q.TransferNo || '').trim().toUpperCase();
    const lt = String(q.LOTNo || '').trim().toUpperCase();
    if (trNo && lt) {
      const k = trNo + '|' + lt;
      if (!rcvByTransferLot[k] || dStr < rcvByTransferLot[k]) rcvByTransferLot[k] = dStr;
    }
    if (lt) {
      const lk = 'LOT|' + lt;
      if (!rcvByTransferLot[lk] || dStr < rcvByTransferLot[lk]) rcvByTransferLot[lk] = dStr;
    }
  });
  const rcvByBalId = {};
  const rcvByProdLot = {};
  const allTxs = getSheetData_('Transactions');
  allTxs.forEach(t => {
    if (String(t.TxType || '') !== 'Receive') return;
    const dStr = String(t.Date || t.Timestamp || '').slice(0, 10);
    if (!dStr) return;
    const bid = String(t.BalanceId || '').trim();
    if (bid && (!rcvByBalId[bid] || dStr < rcvByBalId[bid])) rcvByBalId[bid] = dStr;
    const pid = String(t.ProductId || '').trim();
    const lt = String(t.LotNo || '').trim().toUpperCase();
    if (pid && lt) {
      const pk = pid + '|' + lt;
      if (!rcvByProdLot[pk] || dStr < rcvByProdLot[pk]) rcvByProdLot[pk] = dStr;
    }
  });
  const todayStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
  const todayMs = new Date(todayStr + 'T00:00:00Z').getTime();

  const rawBalances = getSheetData_('StockBalances');
  const preAgeItems = [];
  const agingSummary = {
    b0_30: { count: 0, qty: 0, weightKg: 0 },
    b31_60: { count: 0, qty: 0, weightKg: 0 },
    b61_90: { count: 0, qty: 0, weightKg: 0 },
    b90_plus: { count: 0, qty: 0, weightKg: 0 }
  };

  rawBalances.forEach(b => {
    const pid = String(b.ProductId || '').trim();
    const p = prodMap[pid];
    if (!p) return;
    if (targetWh && targetWh !== 'ALL' && !sameWarehouseId_(b.WarehouseId, targetWh, warehouses)) return;
    const qty = Number(b.Qty || 0);
    if (!includeZero && qty <= 0) return;

    const reserved = Number(b.ReservedQty || 0);
    const available = Math.max(0, qty - reserved);
    const itemCode = normalizeFGOptionalText_(b.ItemCode);
    const lotNo = normalizeFGOptionalText_(b.LotNo);
    const custId = normalizeFGOptionalText_(b.CustomerId);
    const custName = normalizeFGOptionalText_(b.CustomerName);
    const allocType = normalizeFGOptionalText_(b.AllocationType).toUpperCase() || (custId || custName ? 'CUSTOMER_ORDER' : 'UNSPECIFIED');
    const linkStatus = normalizeFGOptionalText_(b.LinkStatus).toUpperCase() || (itemCode && lotNo && (custId || custName || allocType === 'CENTRAL_STOCK') ? 'VERIFIED' : (itemCode || lotNo ? 'PARTIAL' : 'UNLINKED'));

    if (allocFilter && allocType !== allocFilter) return;
    if (linkFilter && linkStatus !== linkFilter) return;

    const specName = normalizeFGOptionalText_(b.SpecName) || String(p.Name || '');
    const specDetail = normalizeFGOptionalText_(b.SpecDetail);
    const fgType = normalizeFGOptionalText_(b.FgType) || inferFGType_(itemCode, p.Category, p.Name);
    const soNumber = normalizeFGOptionalText_(b.SONumber);
    const jobNo = normalizeFGOptionalText_(b.JobNo);
    const transferNo = normalizeFGOptionalText_(b.TransferNo);
    const allocCustName = normalizeFGOptionalText_(b.AllocatedCustomerName);
    const allocSO = normalizeFGOptionalText_(b.AllocatedSO);

    if (query) {
      const hay = [
        p.SKU, p.Name, itemCode, specName, specDetail, fgType,
        custId, custName, allocCustName, soNumber, allocSO, jobNo, lotNo, transferNo, b.BalanceId
      ].join(' ').toLowerCase();
      if (hay.indexOf(query) < 0) return;
    }

    const whObj = warehouses.find(w => sameWarehouseId_(w.WarehouseId, b.WarehouseId, warehouses));
    const unitCost = canVal ? Number(p.UnitCost || 0) : 0;
    const totalVal = canVal && qty > 0 ? qty * unitCost : 0;

    // Resolve actual received date & aging bucket
    const balId = String(b.BalanceId || '').trim();
    const trUp = transferNo.toUpperCase();
    const ltUp = lotNo.toUpperCase();
    const receivedDate =
      (trUp && ltUp && rcvByTransferLot[trUp + '|' + ltUp]) ||
      (balId && rcvByBalId[balId]) ||
      (pid && ltUp && rcvByProdLot[pid + '|' + ltUp]) ||
      (ltUp && rcvByTransferLot['LOT|' + ltUp]) ||
      String(b.UpdatedAt || todayStr).slice(0, 10);
    const rcvMs = new Date(receivedDate + 'T00:00:00Z').getTime();
    const ageDays = Number.isFinite(rcvMs) ? Math.max(0, Math.floor((todayMs - rcvMs) / 86400000)) : 0;
    const ageBucket = ageDays <= 30 ? '0-30' : (ageDays <= 60 ? '31-60' : (ageDays <= 90 ? '61-90' : '90+'));
    const bKey = ageBucket === '0-30' ? 'b0_30' : (ageBucket === '31-60' ? 'b31_60' : (ageBucket === '61-90' ? 'b61_90' : 'b90_plus'));
    const rowWeightKg = Number(b.GrossWeightKg || b.WeightKg || b.NetWeightKg || 0);
    agingSummary[bKey].count += 1;
    agingSummary[bKey].qty += qty;
    agingSummary[bKey].weightKg = Number((agingSummary[bKey].weightKg + rowWeightKg).toFixed(2));

    const shortFmt = formatStretchFilmShortName_({
      FgType: fgType,
      ItemCode: itemCode,
      Category: p.Category,
      SpecName: specName,
      MasterName: p.Name,
      SpecDetail: specDetail,
      Qty: qty,
      Unit: p.Unit || 'ม้วน',
      WeightKg: b.WeightKg,
      NetWeightKg: b.NetWeightKg,
      GrossWeightKg: b.GrossWeightKg
    });

    preAgeItems.push({
      BalanceId: balId,
      ProductId: pid,
      SKU: String(p.SKU || ''),
      MasterName: String(p.Name || ''),
      ItemCode: itemCode,
      FgType: fgType,
      SpecName: specName,
      DisplayName: shortFmt.displayName,
      IsShortFormatted: shortFmt.isShortFormatted,
      WeightBreakdown: shortFmt.weightBreakdown || '',
      MissingSpecFields: shortFmt.missingSpecFields,
      SpecDetail: specDetail,
      CustomerId: custId,
      CustomerName: custName,
      CustomerDisplay: custName || (allocType === 'CENTRAL_STOCK' ? 'สต็อกกลาง (Central Stock)' : 'ยังไม่ระบุข้อมูลลูกค้า'),
      AllocationType: allocType,
      AllocatedCustomerId: normalizeFGOptionalText_(b.AllocatedCustomerId),
      AllocatedCustomerName: allocCustName,
      AllocatedSO: allocSO,
      SONumber: soNumber,
      JobNo: jobNo,
      TransferNo: transferNo,
      TransferLineId: normalizeFGOptionalText_(b.TransferLineId),
      LotNo: lotNo,
      WarehouseId: String(b.WarehouseId || ''),
      WarehouseCode: whObj ? String(whObj.Code || whObj.WarehouseId) : String(b.WarehouseId || ''),
      Qty: qty,
      ReservedQty: reserved,
      AvailableQty: available,
      Unit: String(p.Unit || 'ม้วน'),
      SpecPackSize: b.SpecPackSize !== '' && b.SpecPackSize !== undefined ? b.SpecPackSize : '',
      MasterPackSize: p.PackSize || '',
      WeightKg: b.WeightKg !== '' && b.WeightKg !== undefined ? Number(b.WeightKg) : '',
      NetWeightKg: b.NetWeightKg !== '' && b.NetWeightKg !== undefined ? Number(b.NetWeightKg) : '',
      CoreWeightKg: b.CoreWeightKg !== '' && b.CoreWeightKg !== undefined ? Number(b.CoreWeightKg) : '',
      GrossWeightKg: b.GrossWeightKg !== '' && b.GrossWeightKg !== undefined ? Number(b.GrossWeightKg) : '',
      StockStatus: String(b.StockStatus || 'AVAILABLE').trim().toUpperCase(),
      LinkStatus: linkStatus,
      UnitCost: unitCost,
      TotalValue: totalVal,
      ReceivedDate: receivedDate,
      AgeDays: ageDays,
      AgeBucket: ageBucket,
      UpdatedAt: b.UpdatedAt || ''
    });
  });

  const fgItems = ageFilter
    ? preAgeItems.filter(it => it.AgeBucket === ageFilter)
    : preAgeItems;

  let sumQty = 0, sumReserved = 0, sumAvailable = 0, sumVal = 0;
  fgItems.forEach(it => {
    sumQty += it.Qty;
    sumReserved += it.ReservedQty;
    sumAvailable += it.AvailableQty;
    sumVal += it.TotalValue;
  });

  if (sortBy === 'oldest') {
    fgItems.sort((a, b) => (b.AgeDays - a.AgeDays) || String(a.ReceivedDate || '').localeCompare(String(b.ReceivedDate || '')) || String(a.SKU).localeCompare(String(b.SKU)));
  } else {
    fgItems.sort((a, b) => String(b.UpdatedAt || '').localeCompare(String(a.UpdatedAt || '')) || String(a.SKU).localeCompare(String(b.SKU)));
  }
  const totalCount = fgItems.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;

  return okResponse_('โหลดรายการสต็อก FG แยกสเปก/LOT สำเร็จ', {
    items: fgItems.slice(startIdx, startIdx + pageSize),
    totalCount: totalCount,
    page: safePage,
    pageSize: pageSize,
    totalPages: totalPages,
    agingSummary: agingSummary,
    summary: {
      rowCount: totalCount,
      totalQty: sumQty,
      totalReserved: sumReserved,
      totalAvailable: sumAvailable,
      totalVal: canVal ? sumVal : 0
    }
  });
}

function getFGSpecsForProduct_(payload, ctx) {
  const sku = String(payload.sku || '').trim();
  const productId = String(payload.productId || '').trim();
  const products = getCachedProductCatalog_();
  const prod = products.find(p => (productId && String(p.ProductId) === productId) || (sku && normalizeExpressSku_(p.SKU) === normalizeExpressSku_(sku)));
  if (!prod) fail_('NOT_FOUND', 'ไม่พบสินค้าที่ระบุ');

  const allMasterSpecs = getSheetData_('FGSpecMaster');
  const skuNorm = normalizeExpressSku_(prod.SKU);

  // Check duplicate ItemCodes mapped to >1 SKU across entire FGSpecMaster
  const codeToSkus = {};
  allMasterSpecs.forEach(s => {
    const c = String(s.ItemCode || '').trim().toUpperCase();
    const sk = normalizeExpressSku_(s.SKU);
    if (!c) return;
    if (!codeToSkus[c]) codeToSkus[c] = [];
    if (sk && codeToSkus[c].indexOf(sk) < 0) codeToSkus[c].push(sk);
  });
  const duplicateSpecs = Object.keys(codeToSkus).filter(c => codeToSkus[c].length > 1).map(c => ({ itemCode: c, skus: codeToSkus[c] }));

  const mappedSpecs = allMasterSpecs.filter(s =>
    (String(s.ProductId || '').trim() === String(prod.ProductId).trim()) ||
    (skuNorm && normalizeExpressSku_(s.SKU) === skuNorm)
  );

  // Parse legacy description claim ("รองรับ N สเปกผลิต: ...") for transparent audit
  const desc = String(prod.Description || '');
  const mClaim = desc.match(/รองรับ\s*(\d+)\s*สเปกผลิต/);
  const claimedCount = mClaim ? parseInt(mClaim[1], 10) : 0;

  return okResponse_('โหลดรายการสเปกผลิตของสินค้า ' + prod.SKU + ' สำเร็จ', {
    product: {
      ProductId: prod.ProductId,
      SKU: prod.SKU,
      Name: prod.Name,
      Category: prod.Category,
      Unit: prod.Unit,
      PackSize: prod.PackSize,
      Description: desc
    },
    claimedSpecCountInDescription: claimedCount,
    verifiedMappedSpecCount: mappedSpecs.length,
    isDescriptionCountMatched: claimedCount === 0 || claimedCount === mappedSpecs.length,
    duplicateSpecsGlobal: duplicateSpecs,
    specs: mappedSpecs
  });
}

function saveFGSpecMaster_(payload, ctx) {
  requirePermission_(ctx, 'PRODUCT_EDIT');
  const itemCode = String(payload.ItemCode || payload.itemCode || '').trim();
  const sku = String(payload.SKU || payload.sku || '').trim();
  if (!itemCode || !sku) fail_('INVALID_INPUT', 'กรุณาระบุรหัสผลิต (ItemCode) และ SKU หลัก');
  const products = getCachedProductCatalog_();
  const prod = products.find(p => normalizeExpressSku_(p.SKU) === normalizeExpressSku_(sku));
  if (!prod) fail_('NOT_FOUND', 'ไม่พบ SKU หลัก ' + sku + ' ในทะเบียนสินค้า');

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    upsertFGSpecMasterRow_(getActiveSs_(), {
      ItemCode: itemCode,
      SKU: prod.SKU,
      ProductId: prod.ProductId,
      FgType: String(payload.FgType || inferFGType_(itemCode, prod.Category, payload.SpecName || prod.Name)),
      SpecName: String(payload.SpecName || prod.Name).trim(),
      ThicknessMicron: payload.ThicknessMicron !== undefined ? payload.ThicknessMicron : '',
      WidthCm: payload.WidthCm !== undefined ? payload.WidthCm : '',
      LengthM: payload.LengthM !== undefined ? payload.LengthM : '',
      CoreDetail: String(payload.CoreDetail || '').trim(),
      PackSize: payload.PackSize !== undefined ? payload.PackSize : '',
      NetWeightKg: payload.NetWeightKg !== undefined ? payload.NetWeightKg : '',
      CoreWeightKg: payload.CoreWeightKg !== undefined ? payload.CoreWeightKg : '',
      GrossWeightKg: payload.GrossWeightKg !== undefined ? payload.GrossWeightKg : '',
      Status: String(payload.Status || 'Active'),
      Source: 'MANUAL_MASTER',
      overwrite: true
    });
    logAudit_(ctx.user.EmpId, 'Save FG Spec Master', { itemCode: itemCode, sku: prod.SKU });
    return okResponse_('บันทึกข้อมูลสเปกผลิต ' + itemCode + ' เรียบร้อยแล้ว', { itemCode: itemCode, sku: prod.SKU });
  } finally {
    lock.releaseLock();
  }
}

function updateFGAllocation_(payload, ctx) {
  requirePermission_(ctx, 'STOCK_ADJUST');
  const balanceId = String(payload.balanceId || '').trim();
  const newAllocType = String(payload.allocationType || '').trim().toUpperCase();
  const reason = String(payload.reason || '').trim();
  if (!balanceId) fail_('INVALID_INPUT', 'กรุณาระบุรหัสรายการสต็อก (BalanceId)');
  if (['CUSTOMER_ORDER', 'CENTRAL_STOCK', 'UNSPECIFIED'].indexOf(newAllocType) < 0) {
    fail_('INVALID_INPUT', 'ประเภทการจัดสรรไม่ถูกต้อง (ต้องเป็น CUSTOMER_ORDER, CENTRAL_STOCK หรือ UNSPECIFIED)');
  }
  if (!reason) fail_('INVALID_INPUT', 'กรุณาระบุเหตุผลในการเปลี่ยนการจัดสรรสินค้า');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = getActiveSs_();
    const balSheet = ss.getSheetByName('StockBalances');
    addMissingHeaders_(balSheet, BASE_HEADERS.StockBalances);
    const balRows = getSheetData_('StockBalances');
    const bal = balRows.find(b => String(b.BalanceId || '').trim() === balanceId);
    if (!bal) fail_('NOT_FOUND', 'ไม่พบรายการสต็อก ' + balanceId);

    const qty = Number(bal.Qty || 0);
    const newReserved = payload.reservedQty !== undefined && payload.reservedQty !== '' ? Number(payload.reservedQty) : Number(bal.ReservedQty || 0);
    if (!Number.isFinite(newReserved) || newReserved < 0 || newReserved > qty) {
      fail_('INVALID_INPUT', 'จำนวนจองต้องอยู่ระหว่าง 0 ถึงยอดคงเหลือ (' + qty + ')');
    }

    const newCustId = newAllocType === 'CUSTOMER_ORDER' ? normalizeFGOptionalText_(payload.allocatedCustomerId) : '';
    const newCustName = newAllocType === 'CUSTOMER_ORDER' ? normalizeFGOptionalText_(payload.allocatedCustomerName) : '';
    const newSO = newAllocType === 'CUSTOMER_ORDER' ? normalizeFGOptionalText_(payload.allocatedSO) : '';
    if (newAllocType === 'CUSTOMER_ORDER' && !newCustId && !newCustName && !newSO) {
      fail_('INVALID_INPUT', 'กรุณาระบุรหัสลูกค้า ชื่อลูกค้า หรือเลข SO สำหรับการจัดสรรให้ลูกค้า');
    }

    const oldAllocType = normalizeFGOptionalText_(bal.AllocationType) || 'UNSPECIFIED';
    const oldCustId = normalizeFGOptionalText_(bal.AllocatedCustomerId || bal.CustomerId);
    const oldCustName = normalizeFGOptionalText_(bal.AllocatedCustomerName || bal.CustomerName);
    const oldSO = normalizeFGOptionalText_(bal.AllocatedSO || bal.SONumber);

    const upd = {
      AllocationType: newAllocType,
      AllocatedCustomerId: newCustId,
      AllocatedCustomerName: newCustName,
      AllocatedSO: newSO,
      ReservedQty: newReserved,
      UpdatedAt: new Date()
    };
    // Update LinkStatus if previously PARTIAL due to missing allocation and now explicitly assigned Central Stock / Customer
    if (String(bal.LinkStatus || '') === 'PARTIAL' && bal.ItemCode && bal.LotNo && (newAllocType === 'CENTRAL_STOCK' || newCustId || newCustName)) {
      upd.LinkStatus = 'VERIFIED';
    }
    updateSheetData_('StockBalances', 'BalanceId', balanceId, upd);

    ensureSheetWithHeaders_(ss, 'FGAllocationLogs', NEW_SHEET_HEADERS.FGAllocationLogs);
    const prods = getCachedProductCatalog_();
    const p = prods.find(x => String(x.ProductId) === String(bal.ProductId));
    const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    appendSheetData_('FGAllocationLogs', {
      AllocLogId: generateId_('ALG'),
      BalanceId: balanceId,
      SKU: p ? p.SKU : '',
      ItemCode: String(bal.ItemCode || ''),
      LotNo: String(bal.LotNo || ''),
      OldAllocationType: oldAllocType,
      NewAllocationType: newAllocType,
      OldCustomerId: oldCustId,
      OldCustomerName: oldCustName,
      OldSO: oldSO,
      NewCustomerId: newCustId,
      NewCustomerName: newCustName,
      NewSO: newSO,
      ReservedQty: newReserved,
      Reason: reason,
      ChangedBy: ctx.user.EmpId,
      ChangedAt: nowStr
    });
    logAudit_(ctx.user.EmpId, 'FG Allocation Updated', { balanceId: balanceId, from: oldAllocType, to: newAllocType, reason: reason });
    invalidateHotReadCaches_();
    return okResponse_('อัปเดตการจัดสรรสินค้า FG เรียบร้อยแล้ว', { balanceId: balanceId, allocationType: newAllocType, reservedQty: newReserved });
  } finally {
    lock.releaseLock();
  }
}

function getFGAllocationLogs_(payload, ctx) {
  const balanceId = String(payload.balanceId || '').trim();
  let logs = getRecentSheetData_('FGAllocationLogs', 200).reverse();
  if (balanceId) logs = logs.filter(l => String(l.BalanceId || '') === balanceId);
  return okResponse_('โหลดประวัติการจัดสรร FG สำเร็จ', { items: logs });
}

function computeLegacyFGMigrationPlan_(ss) {
  const warehouses = getCachedWarehouses_();
  const products = getCachedProductCatalog_();
  const prodMap = {};
  products.forEach(p => { prodMap[String(p.ProductId || '').trim()] = p; });

  const balances = getSheetData_('StockBalances');
  const prodQueue = getSheetData_('ProductionFGQueue');
  const legacyLines = ss.getSheetByName('ProdTransferLines') ? getSheetData_('ProdTransferLines') : [];
  const legacyHeaders = ss.getSheetByName('ProdTransferHeaders') ? getSheetData_('ProdTransferHeaders') : [];
  const legacyHdrMap = {};
  legacyHeaders.forEach(h => { legacyHdrMap[String(h.TransferId || '')] = h; });

  const items = [];
  const totalsByKey = {};

  balances.forEach(b => {
    if (!sameWarehouseId_(b.WarehouseId, 'WH-03', warehouses)) return;
    const p = prodMap[String(b.ProductId || '').trim()] || {};
    const qty = Number(b.Qty || 0);
    const sku = String(p.SKU || '');
    const lotRaw = String(b.LotNo || '').trim();
    const tKey = sku + '|' + String(b.WarehouseId || '') + '|' + lotRaw + '|' + String(p.Unit || 'ม้วน');
    totalsByKey[tKey] = (totalsByKey[tKey] || 0) + qty;

    // Parse legacy composite LotNo format "FG-261118-001 | SL-1"
    let parsedLot = lotRaw;
    let parsedItemCode = normalizeFGOptionalText_(b.ItemCode);
    if (!parsedItemCode && lotRaw.indexOf('|') >= 0) {
      const parts = lotRaw.split('|').map(s => s.trim());
      parsedLot = parts[0] || lotRaw;
      parsedItemCode = parts[1] || '';
    }

    // Search evidence in ProductionFGQueue and ProdTransferLines (NEVER guess!)
    let evidence = null;
    const qMatch = prodQueue.find(r =>
      normalizeExpressSku_(r.SKU) === normalizeExpressSku_(sku) &&
      (String(r.LOTNo || '').trim().toUpperCase() === parsedLot.toUpperCase() || String(r.LOTNo || '').trim().toUpperCase() === lotRaw.toUpperCase()) &&
      (!parsedItemCode || String(r.ItemCode || '').trim().toUpperCase() === parsedItemCode.toUpperCase())
    );
    if (qMatch) {
      evidence = {
        source: 'ProductionFGQueue',
        itemCode: normalizeFGOptionalText_(qMatch.ItemCode),
        specName: normalizeFGOptionalText_(qMatch.ItemName),
        customerId: normalizeFGOptionalText_(qMatch.CustomerId),
        customerName: normalizeFGOptionalText_(qMatch.CustomerName),
        soNumber: normalizeFGOptionalText_(qMatch.SONumber),
        jobNo: normalizeFGOptionalText_(qMatch.JobNo),
        transferNo: normalizeFGOptionalText_(qMatch.TransferNo),
        transferLineId: normalizeFGOptionalText_(qMatch.FGQueueId),
        weightKg: Number(qMatch.WeightKG || 0) || ''
      };
    } else {
      const lMatch = legacyLines.find(l =>
        normalizeExpressSku_(l.SKU) === normalizeExpressSku_(sku) &&
        (String(l.LotNo || l.LOTNo || '').trim().toUpperCase() === parsedLot.toUpperCase() || String(l.LotNo || l.LOTNo || '').trim().toUpperCase() === lotRaw.toUpperCase()) &&
        (!parsedItemCode || String(l.ItemCode || '').trim().toUpperCase() === parsedItemCode.toUpperCase())
      );
      if (lMatch) {
        const hdr = legacyHdrMap[String(lMatch.TransferId || '')] || {};
        evidence = {
          source: 'ProdTransferLines',
          itemCode: normalizeFGOptionalText_(lMatch.ItemCode),
          specName: '',
          customerId: normalizeFGOptionalText_(lMatch.CustomerId || hdr.CustomerId),
          customerName: normalizeFGOptionalText_(lMatch.CustomerName || hdr.CustomerName),
          soNumber: normalizeFGOptionalText_(lMatch.SONumber || hdr.SONumber),
          jobNo: normalizeFGOptionalText_(lMatch.JobNo || hdr.JobNo),
          transferNo: normalizeFGOptionalText_(hdr.TransferNo),
          transferLineId: normalizeFGOptionalText_(lMatch.TransferLineId),
          weightKg: Number(lMatch.WeightKg || 0) || ''
        };
      }
    }

    const effItemCode = normalizeFGOptionalText_(b.ItemCode) || (evidence ? evidence.itemCode : '') || parsedItemCode;
    const effCustId = normalizeFGOptionalText_(b.CustomerId) || (evidence ? evidence.customerId : '');
    const effCustName = normalizeFGOptionalText_(b.CustomerName) || (evidence ? evidence.customerName : '');
    const effSo = normalizeFGOptionalText_(b.SONumber) || (evidence ? evidence.soNumber : '');
    const effJob = normalizeFGOptionalText_(b.JobNo) || (evidence ? evidence.jobNo : '');
    const effTransferNo = normalizeFGOptionalText_(b.TransferNo) || (evidence ? evidence.transferNo : '');
    const effTransferLineId = normalizeFGOptionalText_(b.TransferLineId) || (evidence ? evidence.transferLineId : '');
    const effWeight = (b.WeightKg !== '' && b.WeightKg !== undefined) ? Number(b.WeightKg) : (evidence ? evidence.weightKg : '');
    const effAlloc = normalizeFGOptionalText_(b.AllocationType).toUpperCase() || ((effCustId || effCustName) ? 'CUSTOMER_ORDER' : 'UNSPECIFIED');

    let status = 'UNLINKED';
    const missingFields = [];
    if (!effItemCode) missingFields.push('ItemCode');
    if (!lotRaw) missingFields.push('LotNo');
    if (!effCustId && !effCustName && effAlloc !== 'CENTRAL_STOCK') missingFields.push('Customer');
    if (!effSo && effAlloc !== 'CENTRAL_STOCK') missingFields.push('SONumber');

    if (effItemCode && lotRaw && (effCustId || effCustName || effAlloc === 'CENTRAL_STOCK')) {
      status = 'VERIFIED';
    } else if (effItemCode || effJob || effTransferNo) {
      status = 'PARTIAL';
    }

    items.push({
      BalanceId: String(b.BalanceId || ''),
      ProductId: String(b.ProductId || ''),
      SKU: sku,
      MasterName: String(p.Name || ''),
      WarehouseId: String(b.WarehouseId || ''),
      LotNo: lotRaw,
      Qty: qty,
      Unit: String(p.Unit || 'ม้วน'),
      ItemCode: effItemCode,
      FgType: normalizeFGOptionalText_(b.FgType) || inferFGType_(effItemCode, p.Category, p.Name),
      SpecName: normalizeFGOptionalText_(b.SpecName) || (evidence && evidence.specName) || String(p.Name || ''),
      CustomerId: effCustId,
      CustomerName: effCustName,
      SONumber: effSo,
      JobNo: effJob,
      TransferNo: effTransferNo,
      TransferLineId: effTransferLineId,
      WeightKg: effWeight,
      AllocationType: effAlloc,
      LinkStatus: status,
      EvidenceSource: evidence ? evidence.source : 'NONE',
      MissingFields: missingFields
    });
  });

  return {
    totalRows: items.length,
    verifiedCount: items.filter(x => x.LinkStatus === 'VERIFIED').length,
    partialCount: items.filter(x => x.LinkStatus === 'PARTIAL').length,
    unlinkedCount: items.filter(x => x.LinkStatus === 'UNLINKED').length,
    totalsByKey: totalsByKey,
    items: items
  };
}

function auditLegacyFGStock_(payload, ctx) {
  requirePermission_(ctx, 'USER_MANAGE');
  const plan = computeLegacyFGMigrationPlan_(getActiveSs_());
  return okResponse_('ตรวจสอบข้อมูลสต็อก FG เดิมเรียบร้อยแล้ว', plan);
}

function migrateLegacyFGStock_(payload, ctx) {
  requirePermission_(ctx, 'USER_MANAGE');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = getActiveSs_();
    const balSheet = ss.getSheetByName('StockBalances');
    if (!balSheet) fail_('SYSTEM_ERROR', 'ไม่พบชีต StockBalances');
    addMissingHeaders_(balSheet, BASE_HEADERS.StockBalances);
    addMissingHeaders_(ss.getSheetByName('Transactions'), BASE_HEADERS.Transactions);
    ensureSheetWithHeaders_(ss, 'FGSpecMaster', NEW_SHEET_HEADERS.FGSpecMaster);

    const beforePlan = computeLegacyFGMigrationPlan_(ss);
    let updatedCount = 0;

    beforePlan.items.forEach(it => {
      if (!it.BalanceId) return;
      const upd = {
        ItemCode: it.ItemCode || '',
        FgType: it.FgType || '',
        SpecName: it.SpecName || '',
        CustomerId: it.CustomerId || '',
        CustomerName: it.CustomerName || '',
        SONumber: it.SONumber || '',
        JobNo: it.JobNo || '',
        TransferNo: it.TransferNo || '',
        TransferLineId: it.TransferLineId || '',
        WeightKg: it.WeightKg !== '' ? it.WeightKg : '',
        AllocationType: it.AllocationType || 'UNSPECIFIED',
        LinkStatus: it.LinkStatus
      };
      if (updateSheetData_('StockBalances', 'BalanceId', it.BalanceId, upd)) updatedCount++;
      if (it.ItemCode && it.SKU) {
        upsertFGSpecMasterRow_(ss, {
          ItemCode: it.ItemCode,
          SKU: it.SKU,
          ProductId: it.ProductId,
          FgType: it.FgType,
          SpecName: it.SpecName,
          Source: 'LEGACY_MIGRATION'
        });
      }
    });

    const afterPlan = computeLegacyFGMigrationPlan_(ss);
    let qtyParityOk = true;
    Object.keys(beforePlan.totalsByKey).forEach(k => {
      if (Math.abs((beforePlan.totalsByKey[k] || 0) - (afterPlan.totalsByKey[k] || 0)) > 0.0001) qtyParityOk = false;
    });
    if (!qtyParityOk) fail_('MIGRATION_PARITY_ERROR', 'ยอดสต็อกก่อนและหลังไม่ตรงกัน กรุณาตรวจสอบ');

    logAudit_(ctx.user.EmpId, 'Migrate Legacy FG Stock', {
      updatedCount: updatedCount,
      verified: afterPlan.verifiedCount,
      partial: afterPlan.partialCount,
      unlinked: afterPlan.unlinkedCount,
      qtyParityOk: qtyParityOk
    });
    invalidateHotReadCaches_();

    return okResponse_('เติมข้อมูลเชื่อมโยง FG เดิมจากหลักฐานจริงสำเร็จ (' + updatedCount + ' รายการ) โดยไม่เปลี่ยนยอดสต็อก', {
      updatedCount: updatedCount,
      qtyParityOk: qtyParityOk,
      before: { totalRows: beforePlan.totalRows, verified: beforePlan.verifiedCount, partial: beforePlan.partialCount, unlinked: beforePlan.unlinkedCount },
      after: { totalRows: afterPlan.totalRows, verified: afterPlan.verifiedCount, partial: afterPlan.partialCount, unlinked: afterPlan.unlinkedCount },
      items: afterPlan.items
    });
  } finally {
    lock.releaseLock();
  }
}

function resolveUnlinkedFGRow_(payload, ctx) {
  requirePermission_(ctx, 'STOCK_ADJUST');
  const balanceId = String(payload.balanceId || '').trim();
  const reason = String(payload.reason || '').trim();
  if (!balanceId) fail_('INVALID_INPUT', 'กรุณาระบุ BalanceId');
  if (!reason) fail_('INVALID_INPUT', 'กรุณาระบุเหตุผล/หลักฐานการตรวจสอบ');

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ss = getActiveSs_();
    addMissingHeaders_(ss.getSheetByName('StockBalances'), BASE_HEADERS.StockBalances);
    const bal = getSheetData_('StockBalances').find(b => String(b.BalanceId || '') === balanceId);
    if (!bal) fail_('NOT_FOUND', 'ไม่พบรายการสต็อก ' + balanceId);

    const itemCode = normalizeFGOptionalText_(payload.itemCode || bal.ItemCode);
    const specName = normalizeFGOptionalText_(payload.specName || bal.SpecName);
    const custId = normalizeFGOptionalText_(payload.customerId || bal.CustomerId);
    const custName = normalizeFGOptionalText_(payload.customerName || bal.CustomerName);
    const soNumber = normalizeFGOptionalText_(payload.soNumber || bal.SONumber);
    const jobNo = normalizeFGOptionalText_(payload.jobNo || bal.JobNo);
    const allocType = normalizeFGOptionalText_(payload.allocationType || bal.AllocationType).toUpperCase() || ((custId || custName) ? 'CUSTOMER_ORDER' : 'UNSPECIFIED');
    if (!itemCode) fail_('INVALID_INPUT', 'กรุณาระบุรหัสผลิต (ItemCode) เพื่อยืนยันสเปก');

    const linkStatus = (itemCode && (custId || custName || allocType === 'CENTRAL_STOCK')) ? 'VERIFIED' : 'PARTIAL';
    updateSheetData_('StockBalances', 'BalanceId', balanceId, {
      ItemCode: itemCode,
      SpecName: specName,
      CustomerId: custId,
      CustomerName: custName,
      SONumber: soNumber,
      JobNo: jobNo,
      AllocationType: allocType,
      LinkStatus: linkStatus,
      UpdatedAt: new Date()
    });
    logAudit_(ctx.user.EmpId, 'Resolve Unlinked FG Row', { balanceId: balanceId, itemCode: itemCode, allocType: allocType, linkStatus: linkStatus, reason: reason });
    invalidateHotReadCaches_();
    return okResponse_('ยืนยันข้อมูลสเปกและลูกค้าของรายการ ' + balanceId + ' เรียบร้อยแล้ว', { balanceId: balanceId, linkStatus: linkStatus });
  } finally {
    lock.releaseLock();
  }
}

function notifyProductionFGReceiptCallback_(fgRow, receivedQty, varianceQty, qcStatus, confirmedBy) {
  try {
    const props = PropertiesService.getScriptProperties();
    const disableBridge = String(props.getProperty('STAGING_DISABLE_BRIDGE') || '').toLowerCase() === 'true';
    const prodUrl = props.getProperty('PROD_WEBAPP_URL') || 'internal://prod';
    const secret = props.getProperty('BRIDGE_SHARED_SECRET') || 'internal-bridge';
    if (disableBridge || !prodUrl || !secret || !fgRow.TransferId) return;

    const heldQty = (qcStatus === 'HOLD' || qcStatus === 'QUARANTINE' || qcStatus === 'REJECTED') ? receivedQty : 0;
    const acceptedQty = heldQty > 0 ? 0 : receivedQty;
    const overallStatus = varianceQty === 0 ? 'Fully Received' : 'Partially Received';

    UrlFetchApp.fetch(prodUrl, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        event: 'IMS_RECEIPT_CALLBACK',
        authToken: secret,
        requestId: 'CB-' + fgRow.FGQueueId,
        data: {
          transferId: fgRow.TransferId,
          imsReceiptReference: fgRow.FGQueueId,
          overallStatus: overallStatus,
          confirmedBy: confirmedBy,
          lines: [{
            transferLineId: fgRow.FGQueueId,
            imsReceiptReference: fgRow.FGQueueId,
            receivedQuantity: acceptedQty,
            heldQuantity: heldQty,
            receiptStatus: qcStatus
          }]
        }
      }),
      muteHttpExceptions: true
    });
  } catch (e) {
    console.error('notifyProductionFGReceiptCallback_ failed: ' + friendlyError_(e));
  }
}

// =========================================================================
// IMS -> COSTING BRIDGE OUTBOUND ENGINE (v2.0)
// =========================================================================
const COSTING_PAYLOAD_VERSION = '2.0';
const COSTING_MAX_AUTO_RETRIES = 5;
const COSTING_CLAIM_TTL_MS = 90000;

function classifyCostingMaterialType_(prod, unit) {
  const name = String((prod && prod.Name) || '').toLowerCase();
  const cat = String((prod && prod.Category) || '').toLowerCase();
  const sku = String((prod && prod.SKU) || '').toLowerCase();
  const u = String(unit || (prod && prod.Unit) || '').toLowerCase();

  // Packaging: cores, boxes, plugs, cartons, pallets, tapes, labels
  const isPackaging = /(แกน|กล่อง|จุก|ลัง|พาเลท|กระดาษ|สติ๊กเกอร์|เทป|core|box|plug|carton|pallet|cap|label|tape)/i.test(name + ' ' + cat)
    || /^(แกน|กล่อง|ใบ|ลัง|อัน|ชิ้น|ชุด)$/i.test(u);
  if (isPackaging) return 'IMS_PACKAGING_ISSUE';

  // Resin / raw material / glue / masterbatch
  const isResin = /(เม็ด|lldpe|ldpe|hdpe|regrind|resin|glue|กาว|7420|3518|3812|masterbatch|วัตถุดิบ)/i.test(name + ' ' + cat + ' ' + sku)
    || /^(กก\.|กก|kg|kgs|ถุง|กระสอบ)$/i.test(u);
  if (isResin) return 'IMS_RESIN_ISSUE';

  return 'IMS_RESIN_ISSUE';
}

function buildCostingBridgeEventsFromSnapshots_(opts) {
  const events = [];
  const snapshots = Array.isArray(opts.snapshots) ? opts.snapshots : [];
  if (!snapshots.length) return events;
  const warehousesList = opts.warehousesList || [];
  const docNo = String(opts.docNo || '').trim();
  const txDate = String(opts.date || Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd')).trim();
  const issuedBy = String(opts.issuedBy || 'Warehouse').trim();
  const refDoc = String(opts.refDoc || '').trim();
  const reason = String(opts.reason || '').trim();

  function toContractLine_(s, idx) {
    const r = s.rowMap || {};
    const p = s.product || {};
    const sn = s.snap || {};
    const qty = Number(r.Qty || 0);
    const unit = String(r.Unit || p.Unit || '').trim();
    const packSize = Number(sn.specPackSize || p.PackSize || 1) || 1;
    const netW = sn.netWeightKg !== '' && sn.netWeightKg !== undefined ? Number(sn.netWeightKg) : null;
    const grossW = sn.grossWeightKg !== '' && sn.grossWeightKg !== undefined ? Number(sn.grossWeightKg) : null;
    const rowW = r.WeightKg !== '' && r.WeightKg !== undefined ? Number(r.WeightKg) : null;

    let weightKg = 0;
    let weightBasis = 'UNKNOWN';
    if (netW !== null && Number.isFinite(netW) && netW > 0) {
      weightKg = Number((netW * qty).toFixed(4));
      weightBasis = 'NET';
    } else if (grossW !== null && Number.isFinite(grossW) && grossW > 0) {
      weightKg = Number((grossW * qty).toFixed(4));
      weightBasis = 'GROSS';
    } else if (rowW !== null && Number.isFinite(rowW) && rowW > 0) {
      weightKg = Number(rowW.toFixed(4));
      weightBasis = 'REPORTED';
    } else if (/^(กก\.|กก|kg|kgs)$/i.test(unit)) {
      weightKg = Number(qty.toFixed(4));
      weightBasis = 'NET';
    }

    const itemCode = String(r.ItemCode || p.SKU || p.ProductId || '').trim();
    const specName = String(r.SpecName || p.Name || '').trim();
    const specDetail = String(r.SpecDetail || p.Description || '').trim();
    const lotNo = String(r.LotNo || '').trim();
    return {
      lineId: String(r.TxId || (docNo + '-L' + (idx + 1))),
      txId: String(r.TxId || ''),
      balanceId: String(r.BalanceId || ''),
      sku: String(p.SKU || p.ProductId || ''),
      productId: String(r.ProductId || p.ProductId || ''),
      itemCode: itemCode,
      itemName: specName,
      specName: specName,
      specDetail: specDetail,
      materialCode: String(p.SKU || p.ProductId || ''),
      materialName: String(p.Name || p.SKU || ''),
      lotNo: lotNo,
      finishedLot: lotNo,
      jobNo: String(r.JobNo || '').trim(),
      soNo: String(r.SONumber || refDoc || '').trim(),
      customerId: String(r.CustomerId || '').trim(),
      customerName: String(r.CustomerName || '').trim(),
      qty: qty,
      qtyRolls: qty,
      qtyKg: weightKg > 0 ? weightKg : (/^(กก\.|กก|kg|kgs)$/i.test(unit) ? qty : 0),
      unit: unit,
      unitConversion: packSize,
      weightKg: weightKg,
      netWeightKg: weightBasis === 'NET' ? weightKg : (rowW !== null ? rowW : 0),
      weightBasis: weightBasis
    };
  }

  // Case 1: Sales Return referencing an original Issue document
  if (opts.isSalesReturn && opts.returnRefDoc) {
    const returnItems = snapshots.map((s, idx) => toContractLine_(s, idx));
    const origWh = String((snapshots[0].rowMap && snapshots[0].rowMap.ToWarehouse) || 'WH-03');
    events.push({
      action: 'receiveImsReversalEvent',
      eventType: 'IMS_SALES_RETURN',
      eventId: 'EVT-RET-' + docNo + '-R1',
      revision: 1,
      docNo: docNo,
      originalDocNo: String(opts.returnRefDoc).trim(),
      originalEventId: '',
      txDate: txDate,
      issuedBy: issuedBy,
      fromWarehouse: origWh,
      toWarehouse: origWh,
      refDoc: String(opts.returnRefDoc).trim(),
      reason: reason || 'รับคืนสินค้าจากลูกค้าอ้างอิง ' + opts.returnRefDoc,
      status: 'Returned',
      items: returnItems
    });
    return events;
  }

  // Case 2: Regular Issue transactions -> route by warehouse & item type
  if (opts.type !== 'Issue') return events;

  const fgWh03Lines = [];
  const resinWh02Lines = [];
  const pkgLines = [];

  snapshots.forEach((s, idx) => {
    const fromWh = String((s.rowMap && s.rowMap.FromWarehouse) || '');
    const line = toContractLine_(s, idx);
    if (sameWarehouseId_(fromWh, 'WH-03', warehousesList)) {
      fgWh03Lines.push(line);
    } else if (sameWarehouseId_(fromWh, 'WH-02', warehousesList)) {
      const mType = classifyCostingMaterialType_(s.product, line.unit);
      if (mType === 'IMS_PACKAGING_ISSUE') pkgLines.push(line);
      else resinWh02Lines.push(line);
    }
  });

  if (fgWh03Lines.length > 0) {
    events.push({
      action: 'receiveImsFgDispatch',
      eventType: 'IMS_FG_DISPATCH',
      eventId: 'EVT-FG-' + docNo + '-R1',
      revision: 1,
      docNo: docNo,
      txDate: txDate,
      issuedBy: issuedBy,
      fromWarehouse: 'WH-03',
      refDoc: refDoc,
      soNo: fgWh03Lines[0].soNo || refDoc,
      customerName: fgWh03Lines[0].customerName || '',
      reason: reason,
      status: 'Completed',
      items: fgWh03Lines
    });
  }
  if (resinWh02Lines.length > 0) {
    events.push({
      action: 'receiveImsMaterialIssue',
      eventType: 'IMS_RESIN_ISSUE',
      eventId: 'EVT-RESIN-' + docNo + '-R1',
      revision: 1,
      docNo: docNo,
      txDate: txDate,
      issuedBy: issuedBy,
      fromWarehouse: 'WH-02',
      refDoc: refDoc,
      reason: reason,
      status: 'Completed',
      items: resinWh02Lines
    });
  }
  if (pkgLines.length > 0) {
    events.push({
      action: 'receiveImsPackagingIssue',
      eventType: 'IMS_PACKAGING_ISSUE',
      eventId: 'EVT-PKG-' + docNo + '-R1',
      revision: 1,
      docNo: docNo,
      txDate: txDate,
      issuedBy: issuedBy,
      fromWarehouse: 'WH-02',
      refDoc: refDoc,
      reason: reason,
      status: 'Completed',
      items: pkgLines
    });
  }
  return events;
}

function enqueueCostingBridgeEvent_(spec) {
  const ss = getActiveSs_();
  ensureSheetWithHeaders_(ss, 'CostingOutboundQueue', NEW_SHEET_HEADERS.CostingOutboundQueue);
  const props = PropertiesService.getScriptProperties();
  const disableBridge = String(props.getProperty('STAGING_DISABLE_BRIDGE') || '').toLowerCase() === 'true';
  const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
  const eventId = String(spec.eventId || ('EVT-' + spec.docNo + '-R' + (spec.revision || 1))).trim();

  // Idempotent enqueue: if EventId already exists in queue, return existing row without duplicating
  const existing = getSheetData_('CostingOutboundQueue').find(r => String(r.EventId || '').trim() === eventId);
  if (existing) {
    return {
      queueId: String(existing.QueueId),
      eventId: eventId,
      status: String(existing.Status || 'QUEUED'),
      existing: true
    };
  }

  const queueId = generateId_('CQUE');
  const items = Array.isArray(spec.items) ? spec.items : [];
  // NEVER store authToken / secret inside PayloadJson
  const envelope = {
    action: String(spec.action || 'receiveImsMaterialIssue'),
    payloadVersion: COSTING_PAYLOAD_VERSION,
    sourceSystem: 'JSV_IMS',
    eventId: eventId,
    requestId: eventId,
    eventType: String(spec.eventType || 'IMS_RESIN_ISSUE'),
    revision: Number(spec.revision || 1),
    sentAt: nowStr,
    payload: {
      docNo: String(spec.docNo || ''),
      doNo: String(spec.docNo || ''),
      issueNo: String(spec.docNo || ''),
      txDate: String(spec.txDate || ''),
      dispatchDate: String(spec.txDate || ''),
      issueDate: String(spec.txDate || ''),
      fromWarehouse: String(spec.fromWarehouse || ''),
      toWarehouse: String(spec.toWarehouse || ''),
      warehouseCode: String(spec.fromWarehouse || ''),
      issuedBy: String(spec.issuedBy || 'Warehouse'),
      dispatchedBy: String(spec.issuedBy || 'Warehouse'),
      refDoc: String(spec.refDoc || ''),
      soNo: String(spec.soNo || ''),
      customerName: String(spec.customerName || ''),
      originalDocNo: String(spec.originalDocNo || ''),
      originalEventId: String(spec.originalEventId || ''),
      reason: String(spec.reason || ''),
      status: String(spec.status || 'Completed'),
      items: items
    }
  };

  appendSheetData_('CostingOutboundQueue', {
    QueueId: queueId,
    IssueNo: String(spec.docNo || ''),
    IssueDate: String(spec.txDate || ''),
    IssuedBy: String(spec.issuedBy || ''),
    PayloadJson: JSON.stringify(envelope),
    Status: disableBridge ? 'STAGING_LOCAL' : 'QUEUED',
    AttemptCount: 0,
    LastError: disableBridge ? 'STAGING_DISABLE_BRIDGE=true (ปิดการส่งออกไปยังระบบภายนอก)' : '',
    CreatedAt: nowStr,
    LastAttemptAt: '',
    EventId: eventId,
    EventType: String(spec.eventType || ''),
    PayloadVersion: COSTING_PAYLOAD_VERSION,
    Revision: Number(spec.revision || 1),
    LineCount: items.length,
    FromWarehouse: String(spec.fromWarehouse || ''),
    RefDoc: String(spec.refDoc || ''),
    OriginalDocNo: String(spec.originalDocNo || ''),
    NextRetryAt: '',
    CostingReceiptId: '',
    CostingReceivedAt: '',
    CostingStatus: disableBridge ? 'STAGING_LOCAL' : 'รอส่ง',
    ProcessingStatus: '',
    ClaimedAt: '',
    ClaimedBy: ''
  });

  return {
    queueId: queueId,
    eventId: eventId,
    status: disableBridge ? 'STAGING_LOCAL' : 'QUEUED',
    existing: false
  };
}

// Backward-compatible wrapper for legacy callers
function pushResinIssueToCostingBridge_(issueNo, issueDate, issuedBy, items, requestId) {
  const enq = enqueueCostingBridgeEvent_({
    action: 'receiveImsMaterialIssue',
    eventType: 'IMS_RESIN_ISSUE',
    eventId: 'IMS-RESIN-' + (requestId || issueNo),
    revision: 1,
    docNo: issueNo,
    txDate: issueDate,
    issuedBy: issuedBy,
    fromWarehouse: 'WH-02',
    status: 'Completed',
    items: items || []
  });
  if (enq.status === 'STAGING_LOCAL') {
    return { status: 'STAGING_SKIPPED', queueId: enq.queueId, eventId: enq.eventId, message: 'STAGING mode: external bridge disabled' };
  }
  return dispatchCostingOutboundQueueItem_(enq.queueId, { actor: issuedBy });
}

function computeCostingNextRetryIso_(attempt) {
  const backoffMinutes = [1, 5, 15, 30, 60];
  const mins = backoffMinutes[Math.min(Math.max(attempt - 1, 0), backoffMinutes.length - 1)];
  const nextDt = new Date(Date.now() + mins * 60000);
  return Utilities.formatDate(nextDt, 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
}

function dispatchCostingOutboundQueueItem_(queueId, optsOrUrl, legacySecret) {
  const opts = (optsOrUrl && typeof optsOrUrl === 'object') ? optsOrUrl : { overrideUrl: optsOrUrl, overrideSecret: legacySecret };
  const actor = String(opts.actor || 'SYSTEM');
  const props = PropertiesService.getScriptProperties();
  const disableBridge = String(props.getProperty('STAGING_DISABLE_BRIDGE') || '').toLowerCase() === 'true';
  if (disableBridge) {
    return { status: 'STAGING_SKIPPED', message: 'STAGING mode: external bridge disabled' };
  }

  // Phase 1: Atomically claim queue row inside short ScriptLock (prevent Trigger vs Retry button race)
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) {
    return { status: 'IN_PROGRESS', message: 'ระบบกำลังประมวลผลคิวส่งอยู่ กรุณาลองใหม่สักครู่' };
  }
  let row = null;
  let attempt = 1;
  let nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
  try {
    const ss = getActiveSs_();
    ensureSheetWithHeaders_(ss, 'CostingOutboundQueue', NEW_SHEET_HEADERS.CostingOutboundQueue);
    row = getSheetData_('CostingOutboundQueue').find(r => String(r.QueueId) === String(queueId));
    if (!row) return { status: 'NOT_FOUND', message: 'ไม่พบรายการคิว ' + queueId };
    if (String(row.Status || '') === 'SENT') {
      return {
        status: 'SENT',
        alreadySent: true,
        eventId: String(row.EventId || ''),
        costingReceiptId: String(row.CostingReceiptId || ''),
        processingStatus: String(row.ProcessingStatus || ''),
        message: 'รายการนี้ถูกปลายทางรับข้อมูลแล้ว'
      };
    }
    if (String(row.Status || '') === 'SENDING' && row.ClaimedAt) {
      const claimedMs = Date.parse(String(row.ClaimedAt).replace(' ', 'T') + '+07:00');
      if (Number.isFinite(claimedMs) && (Date.now() - claimedMs) < COSTING_CLAIM_TTL_MS) {
        return { status: 'IN_PROGRESS', message: 'รายการนี้กำลังถูกส่งโดย ' + (row.ClaimedBy || 'ระบบ') };
      }
    }
    attempt = Number(row.AttemptCount || 0) + 1;
    updateSheetData_('CostingOutboundQueue', 'QueueId', queueId, {
      Status: 'SENDING',
      AttemptCount: attempt,
      LastAttemptAt: nowStr,
      ClaimedAt: nowStr,
      ClaimedBy: actor,
      CostingStatus: 'กำลังส่ง'
    });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }

  // Phase 2: Perform external HTTP call STRICTLY OUTSIDE LockService
  const costingUrl = opts.overrideUrl || props.getProperty('COSTING_WEBAPP_URL') || 'internal://cost';
  const secret = opts.overrideSecret || props.getProperty('BRIDGE_SHARED_SECRET') || 'internal-bridge';
  let outcome = {
    status: 'ERROR',
    httpCode: 0,
    costingReceiptId: '',
    costingReceivedAt: '',
    receiveStatus: '',
    processingStatus: '',
    pendingReason: '',
    message: ''
  };

  const urlLower = String(costingUrl || '').trim().toLowerCase();
  if (!costingUrl || !secret) {
    outcome.message = 'ยังไม่ได้ตั้งค่า COSTING_WEBAPP_URL หรือ BRIDGE_SHARED_SECRET ใน Script Properties';
  } else if (urlLower.indexOf('https://') !== 0 && urlLower.indexOf('internal://') !== 0) {
    outcome.message = 'COSTING_WEBAPP_URL ต้องใช้โปรโตคอล HTTPS หรือ internal:// เท่านั้น';
  } else {
    try {
      const parsedBody = JSON.parse(row.PayloadJson || '{}');
      // Always reuse the EXACT same EventId/RequestId on retry
      if (row.EventId) {
        parsedBody.eventId = String(row.EventId);
        parsedBody.requestId = String(row.EventId);
      }
      parsedBody.sentAt = nowStr;
      // Inject shared secret only into in-memory HTTP request body
      const wireBody = Object.assign({}, parsedBody, { authToken: secret });
      const resp = UrlFetchApp.fetch(costingUrl, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify(wireBody),
        muteHttpExceptions: true
      });
      const code = resp.getResponseCode();
      const txt = resp.getContentText() || '';
      outcome.httpCode = code;
      let resObj = null;
      try { resObj = JSON.parse(txt); } catch (parseErr) { resObj = null; }

      if (code >= 200 && code < 300 && resObj && resObj.success === true) {
        outcome.status = 'SENT';
        outcome.costingReceiptId = String(resObj.costingReceiptId || resObj.receiptId || resObj.batchId || ('ACK-' + (row.EventId || queueId)));
        outcome.costingReceivedAt = String(resObj.receivedAt || nowStr);
        outcome.receiveStatus = String(resObj.receiveStatus || 'รับข้อมูลแล้ว');
        outcome.processingStatus = String(resObj.processingStatus || 'รับข้อมูลแล้ว');
        outcome.pendingReason = String(resObj.pendingReason || '');
        outcome.message = String(resObj.message || 'ปลายทางรับข้อมูลสำเร็จ');
      } else {
        const safeSnippet = (resObj && resObj.message) ? String(resObj.message) : txt.replace(secret, '***').slice(0, 200);
        outcome.status = attempt >= COSTING_MAX_AUTO_RETRIES && !opts.isManual ? 'FAILED_MAX_RETRY' : 'ERROR';
        outcome.message = 'HTTP ' + code + ': ' + (safeSnippet || 'Invalid response from Costing');
      }
    } catch (e) {
      const safeErr = friendlyError_(e).replace(secret || '___NONE___', '***');
      outcome.status = attempt >= COSTING_MAX_AUTO_RETRIES && !opts.isManual ? 'FAILED_MAX_RETRY' : 'ERROR';
      outcome.message = safeErr;
    }
  }

  // Phase 3: Persist final outcome inside short ScriptLock
  const lock2 = LockService.getScriptLock();
  try { lock2.waitLock(5000); } catch (e) {}
  try {
    if (outcome.status === 'SENT') {
      updateSheetData_('CostingOutboundQueue', 'QueueId', queueId, {
        Status: 'SENT',
        LastError: outcome.pendingReason || '',
        NextRetryAt: '',
        CostingReceiptId: outcome.costingReceiptId,
        CostingReceivedAt: outcome.costingReceivedAt,
        CostingStatus: outcome.receiveStatus || 'รับข้อมูลแล้ว',
        ProcessingStatus: outcome.processingStatus || '',
        ClaimedAt: '',
        ClaimedBy: ''
      });
    } else {
      updateSheetData_('CostingOutboundQueue', 'QueueId', queueId, {
        Status: outcome.status,
        LastError: outcome.message,
        NextRetryAt: outcome.status === 'FAILED_MAX_RETRY' ? '' : computeCostingNextRetryIso_(attempt),
        CostingStatus: outcome.status === 'FAILED_MAX_RETRY' ? 'รอตรวจสอบ (เกินจำนวนครั้งลองซ้ำ)' : 'ส่งผิดพลาด',
        ClaimedAt: '',
        ClaimedBy: ''
      });
    }
  } finally {
    try { lock2.releaseLock(); } catch (e) {}
  }
  return outcome;
}

function getCostingOutboundQueue_(payload, ctx) {
  const ss = getActiveSs_();
  ensureSheetWithHeaders_(ss, 'CostingOutboundQueue', NEW_SHEET_HEADERS.CostingOutboundQueue);
  const rows = getSheetData_('CostingOutboundQueue');
  rows.sort((a, b) => String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || '')));
  const statusLabels = {
    QUEUED: 'รอส่ง',
    SENDING: 'กำลังส่ง',
    SENT: 'ปลายทางรับแล้ว',
    ERROR: 'ส่งผิดพลาด',
    FAILED_MAX_RETRY: 'รอตรวจสอบ',
    STAGING_LOCAL: 'โหมด STAGING'
  };
  const eventLabels = {
    IMS_FG_DISPATCH: 'จ่าย FG (WH-03)',
    IMS_RESIN_ISSUE: 'เบิกเม็ด (WH-02)',
    IMS_PACKAGING_ISSUE: 'เบิกบรรจุภัณฑ์',
    IMS_ISSUE_CANCEL: 'ยกเลิกใบเบิก/จ่าย',
    IMS_SALES_RETURN: 'รับคืนสินค้า'
  };
  const summary = { total: rows.length, queued: 0, sending: 0, sent: 0, error: 0, needsReview: 0 };
  const items = rows.slice(0, 300).map(r => {
    const st = String(r.Status || 'QUEUED');
    const procSt = String(r.ProcessingStatus || '');
    if (st === 'QUEUED') summary.queued++;
    else if (st === 'SENDING') summary.sending++;
    else if (st === 'SENT') {
      summary.sent++;
      if (procSt === 'รอตรวจสอบ') summary.needsReview++;
    } else if (st === 'ERROR') summary.error++;
    else if (st === 'FAILED_MAX_RETRY') summary.needsReview++;
    const copy = Object.assign({}, r);
    delete copy.PayloadJson; // Never expose raw PayloadJson to general UI list
    copy.StatusLabel = (st === 'SENT' && procSt === 'รอตรวจสอบ') ? 'ปลายทางรับแล้ว (รอตรวจสอบ)' : (statusLabels[st] || st);
    copy.EventTypeLabel = eventLabels[String(r.EventType || '')] || String(r.EventType || 'เบิกเม็ด (WH-02)');
    return copy;
  });
  return okResponse_('โหลดคิวส่งข้อมูลไปยังระบบต้นทุนสำเร็จ', { items: items, summary: summary });
}

function getCostingOutboundDetail_(payload, ctx) {
  const queueId = String((payload && payload.queueId) || '').trim();
  if (!queueId) fail_('INVALID_INPUT', 'กรุณาระบุ QueueId');
  const ss = getActiveSs_();
  ensureSheetWithHeaders_(ss, 'CostingOutboundQueue', NEW_SHEET_HEADERS.CostingOutboundQueue);
  const row = getSheetData_('CostingOutboundQueue').find(r => String(r.QueueId) === queueId);
  if (!row) fail_('NOT_FOUND', 'ไม่พบรายการคิว ' + queueId);

  let parsed = {};
  try { parsed = JSON.parse(String(row.PayloadJson || '{}')); } catch (e) {}
  if (parsed && parsed.authToken) delete parsed.authToken;
  const pl = parsed.payload || parsed.data || {};
  const rawLines = Array.isArray(pl.items) ? pl.items : (Array.isArray(pl.lines) ? pl.lines : []);
  const lines = rawLines.map(ln => ({
    sku: String(ln.sku || ln.materialCode || ln.itemCode || '-'),
    name: String(ln.specName || ln.materialName || ln.itemName || ln.sku || '-'),
    lotNo: String(ln.lotNo || '-'),
    soNo: String(ln.soNo || pl.soNo || '-'),
    jobNo: String(ln.jobNo || pl.jobNo || '-'),
    qty: Number(ln.qty != null ? ln.qty : (ln.qtyKg != null ? ln.qtyKg : (ln.qtyRolls || 0))),
    unit: String(ln.unit || (ln.qtyKg != null ? 'กก.' : 'ชิ้น')),
    weightKg: Number(ln.weightKg || ln.qtyKg || 0)
  }));

  return okResponse_('โหลดรายละเอียดรายการส่งต้นทุนสำเร็จ', {
    detail: {
      queueId: row.QueueId,
      eventId: row.EventId || '',
      eventType: row.EventType || parsed.action || '',
      docNo: row.IssueNo || pl.docNo || pl.issueNo || '',
      issueDate: row.IssueDate || pl.txDate || pl.issueDate || '',
      issuedBy: row.IssuedBy || pl.issuedBy || '',
      fromWarehouse: row.FromWarehouse || pl.fromWarehouse || '',
      refDoc: row.RefDoc || pl.refDoc || pl.soNo || '',
      note: String(pl.note || pl.reason || ''),
      status: row.Status || '',
      processingStatus: row.ProcessingStatus || '',
      costingReceiptId: row.CostingReceiptId || '',
      costingReceivedAt: row.CostingReceivedAt || '',
      attemptCount: Number(row.AttemptCount || 0),
      lastError: row.LastError || '',
      lines: lines
    }
  });
}

function retryCostingOutbound_(payload, ctx) {
  const queueId = String(payload.queueId || '').trim();
  if (!queueId) fail_('INVALID_INPUT', 'กรุณาระบุ QueueId ที่ต้องการส่งซ้ำ');
  const res = dispatchCostingOutboundQueueItem_(queueId, { actor: ctx.user.EmpId, isManual: true });
  if (res.status === 'SENT') {
    return okResponse_('ส่งข้อมูลไปยังระบบต้นทุนสำเร็จแล้ว (' + (res.costingReceiptId || 'OK') + ')', { queueId: queueId, result: res });
  }
  if (res.status === 'IN_PROGRESS') {
    return okResponse_(res.message || 'กำลังส่งรายการนี้อยู่แล้ว', { queueId: queueId, result: res });
  }
  return errorResponse_('DISPATCH_FAILED', 'ส่งข้อมูลไม่สำเร็จ: ' + (res.message || 'กรุณาตรวจสอบการตั้งค่า'), { queueId: queueId, result: res });
}

function checkCostingEventStatus_(payload, ctx) {
  const queueId = String(payload.queueId || '').trim();
  if (!queueId) fail_('INVALID_INPUT', 'กรุณาระบุ QueueId ที่ต้องการตรวจสอบ');
  const row = getSheetData_('CostingOutboundQueue').find(r => String(r.QueueId) === queueId);
  if (!row) fail_('NOT_FOUND', 'ไม่พบรายการคิว ' + queueId);

  const props = PropertiesService.getScriptProperties();
  const disableBridge = String(props.getProperty('STAGING_DISABLE_BRIDGE') || '').toLowerCase() === 'true';
  if (disableBridge) return okResponse_('โหมด STAGING ไม่เชื่อมต่อปลายทาง', { queueId: queueId, status: 'STAGING_LOCAL' });
  const costingUrl = props.getProperty('COSTING_WEBAPP_URL') || 'internal://cost';
  const secret = props.getProperty('BRIDGE_SHARED_SECRET') || 'internal-bridge';
  if (!costingUrl || !secret) fail_('CONFIG_ERROR', 'ยังไม่ได้ตั้งค่า COSTING_WEBAPP_URL หรือ BRIDGE_SHARED_SECRET');

  const eventId = String(row.EventId || ('IMS-RESIN-' + row.IssueNo));
  const resp = UrlFetchApp.fetch(costingUrl, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      action: 'checkImsEventStatus',
      authToken: secret,
      payload: { eventId: eventId, docNo: String(row.IssueNo || '') }
    }),
    muteHttpExceptions: true
  });
  const code = resp.getResponseCode();
  let resObj = {};
  try { resObj = JSON.parse(resp.getContentText() || '{}'); } catch (e) {}
  if (code >= 200 && code < 300 && resObj.success === true && resObj.found === true) {
    updateSheetData_('CostingOutboundQueue', 'QueueId', queueId, {
      Status: 'SENT',
      CostingReceiptId: String(resObj.costingReceiptId || ''),
      CostingReceivedAt: String(resObj.receivedAt || ''),
      CostingStatus: String(resObj.receiveStatus || 'รับข้อมูลแล้ว'),
      ProcessingStatus: String(resObj.processingStatus || ''),
      LastError: String(resObj.pendingReason || ''),
      NextRetryAt: '',
      ClaimedAt: '',
      ClaimedBy: ''
    });
    return okResponse_('ยืนยันสถานะจาก Costing แล้ว: ปลายทางได้รับข้อมูลเรียบร้อย (' + resObj.costingReceiptId + ')', { queueId: queueId, found: true, remote: resObj });
  }
  return okResponse_('ปลายทาง Costing ยังไม่พบ EventId ' + eventId + ' (สามารถกดส่งซ้ำได้อย่างปลอดภัย)', { queueId: queueId, found: false, remote: resObj });
}

function runScheduledCostingOutboundRetry() {
  const props = PropertiesService.getScriptProperties();
  if (String(props.getProperty('STAGING_DISABLE_BRIDGE') || '').toLowerCase() === 'true') {
    return { processed: 0, skipped: 'STAGING_DISABLE_BRIDGE' };
  }
  const ss = getActiveSs_();
  ensureSheetWithHeaders_(ss, 'CostingOutboundQueue', NEW_SHEET_HEADERS.CostingOutboundQueue);
  const rows = getSheetData_('CostingOutboundQueue');
  const nowMs = Date.now();
  const due = rows.filter(r => {
    const st = String(r.Status || '');
    if (st !== 'QUEUED' && st !== 'ERROR') return false;
    if (Number(r.AttemptCount || 0) >= COSTING_MAX_AUTO_RETRIES) return false;
    if (r.NextRetryAt) {
      const nextMs = Date.parse(String(r.NextRetryAt).replace(' ', 'T') + '+07:00');
      if (Number.isFinite(nextMs) && nextMs > nowMs) return false;
    }
    return true;
  }).slice(0, 15);

  const results = [];
  due.forEach(r => {
    const res = dispatchCostingOutboundQueueItem_(r.QueueId, { actor: 'TRIGGER_AUTO_RETRY', isManual: false });
    results.push({ queueId: r.QueueId, eventId: r.EventId, status: res.status });
  });
  return { processed: results.length, results: results };
}

function runCostingOutboundRetryBatch_(payload, ctx) {
  const res = runScheduledCostingOutboundRetry();
  return okResponse_('ประมวลผลคิวส่งอัตโนมัติแล้ว ' + res.processed + ' รายการ', res);
}

function reconcileCostingOutbound_(payload, ctx) {
  const autoRecover = payload && payload.autoRecover === true;
  const checkRemote = payload && payload.checkRemote === true;
  const ss = getActiveSs_();
  ensureSheetWithHeaders_(ss, 'CostingOutboundQueue', NEW_SHEET_HEADERS.CostingOutboundQueue);
  const warehouses = getCachedWarehouses_();
  const products = getCachedProductCatalog_();
  const prodById = Object.create(null);
  products.forEach(p => { prodById[String(p.ProductId || '').trim()] = p; });

  const txs = getSheetData_('Transactions');
  const queueRows = getSheetData_('CostingOutboundQueue');
  const queuedByDoc = Object.create(null);
  queueRows.forEach(q => {
    const k = String(q.IssueNo || '').trim().toLowerCase();
    if (!k) return;
    if (!queuedByDoc[k]) queuedByDoc[k] = [];
    queuedByDoc[k].push(q);
  });

  // Group eligible Issue transactions (WH-03 FG & WH-02 Resin/Packaging) by DocNo
  const docGroups = Object.create(null);
  txs.forEach(t => {
    const docNo = String(t.DocNo || '').trim();
    if (!docNo || docNo.toUpperCase().indexOf('REV-') === 0) return;
    if (String(t.TxType || '') !== 'Issue') return;
    if (String(t.Status || 'Completed') === 'Cancelled') return;
    const fromWh = String(t.FromWarehouse || '');
    if (!sameWarehouseId_(fromWh, 'WH-03', warehouses) && !sameWarehouseId_(fromWh, 'WH-02', warehouses)) return;
    if (!docGroups[docNo]) docGroups[docNo] = [];
    docGroups[docNo].push(t);
  });

  const missingQueueDocs = [];
  const recoveredQueueIds = [];
  Object.keys(docGroups).forEach(docNo => {
    if (queuedByDoc[docNo.toLowerCase()]) return;
    const lines = docGroups[docNo];
    missingQueueDocs.push({
      docNo: docNo,
      date: String(lines[0].Date || ''),
      fromWarehouse: String(lines[0].FromWarehouse || ''),
      lineCount: lines.length,
      user: String(lines[0].User || '')
    });
    if (autoRecover) {
      const snaps = lines.map(t => ({
        rowMap: t,
        product: prodById[String(t.ProductId || '').trim()] || { ProductId: t.ProductId, SKU: t.ProductId, Name: t.SpecName || t.ProductId, Unit: t.Unit },
        snap: { weightKg: t.WeightKg, netWeightKg: '', grossWeightKg: '' }
      }));
      const evs = buildCostingBridgeEventsFromSnapshots_({
        type: 'Issue',
        docNo: docNo,
        refDoc: String(lines[0].RefDoc || ''),
        date: String(lines[0].Date || ''),
        issuedBy: String(lines[0].User || 'SYSTEM'),
        reason: String(lines[0].Reason || ''),
        snapshots: snaps,
        warehousesList: warehouses
      });
      evs.forEach(ev => {
        const enq = enqueueCostingBridgeEvent_(ev);
        if (enq && enq.queueId) recoveredQueueIds.push(enq.queueId);
      });
    }
  });

  const sentWithoutReceipt = queueRows.filter(q => String(q.Status || '') === 'SENT' && !String(q.CostingReceiptId || '').trim()).map(q => ({
    queueId: q.QueueId, docNo: q.IssueNo, eventId: q.EventId
  }));
  const stuckOrError = queueRows.filter(q => ['ERROR', 'SENDING', 'FAILED_MAX_RETRY', 'QUEUED'].includes(String(q.Status || ''))).map(q => ({
    queueId: q.QueueId, docNo: q.IssueNo, eventId: q.EventId, status: q.Status, lastError: q.LastError || ''
  }));

  const remoteRecovered = [];
  if (checkRemote && stuckOrError.length > 0) {
    stuckOrError.slice(0, 10).forEach(item => {
      try {
        const chk = checkCostingEventStatus_({ queueId: item.queueId }, ctx);
        if (chk && chk.data && chk.data.found) remoteRecovered.push(item.queueId);
      } catch (e) {}
    });
  }

  return okResponse_('ตรวจสอบความสอดคล้องคิวส่งต้นทุนเรียบร้อยแล้ว', {
    missingQueueCount: missingQueueDocs.length,
    missingQueueDocs: missingQueueDocs.slice(0, 50),
    recoveredQueueCount: recoveredQueueIds.length,
    recoveredQueueIds: recoveredQueueIds,
    sentWithoutReceiptCount: sentWithoutReceipt.length,
    sentWithoutReceipt: sentWithoutReceipt.slice(0, 50),
    stuckOrErrorCount: stuckOrError.length,
    stuckOrError: stuckOrError.slice(0, 50),
    remoteRecoveredCount: remoteRecovered.length,
    remoteRecovered: remoteRecovered
  });
}
// Server-side response boundary. Internal data readers are private RPC functions.
function sanitizeClientResponse_(value, ctx) {
  const canValue = hasPermission_(ctx.user, 'VALUATION_VIEW');
  const canAudit = hasPermission_(ctx.user, 'AUDIT_VIEW');
  function clean(item) {
    if (item === null || typeof item !== 'object' || item instanceof Date) return item;
    if (Array.isArray(item)) return item.map(clean);
    const result = {};
    Object.keys(item).forEach(key => {
      if (/password|sharedsecret|authtoken/i.test(key)) return;
      if (!canValue && /cost|price|valuation|profit|margin|value|totalval|amount/i.test(key) && !/^costing(ReceiptId|ReceivedAt|Status|SyncStatus|Events|Queue|Summary|Outbound)/i.test(key)) return;
      if (!canAudit && /^(audit|auditLogs|Details|PayloadJson)$/i.test(key)) return;
      if (/^(PayloadJson|SummaryJson|Details)$/i.test(key) && typeof item[key] === 'string') {
        try { result[key] = JSON.stringify(clean(JSON.parse(item[key]))); return; } catch (e) { /* Plain audit text has no nested fields. */ }
      }
      result[key] = clean(item[key]);
    });
    return result;
  }
  return clean(value);
}

function validateNewPassword_(password) {
  const text = String(password || '');
  if (text.length < 8) fail_('INVALID_INPUT','รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัวอักษร');
  if (Utilities.newBlob(text).getBytes().length > 72) fail_('INVALID_INPUT','รหัสผ่านยาวเกิน 72 ไบต์ กรุณาลดความยาว');
}

function makePasswordHash_(password) {
  // bcrypt's byte limit is enforced for new/reset passwords. Existing long passwords
  // remain in their legacy format until their owner resets them.
  if (Utilities.newBlob(String(password)).getBytes().length > 72) return hashPassword_(password);
  return JsvBcrypt_.hashSync(String(password), JsvBcrypt_.genSaltSync(10));
}

function verifyPassword_(password, storedHash) {
  if (Utilities.newBlob(String(password)).getBytes().length > 72) return false;
  try { return JsvBcrypt_.compareSync(String(password), String(storedHash)); } catch (e) { return false; }
}

function editPendingPR_(payload, ctx, validItems, warehouseId) {
  requirePermission_(ctx, 'PR_CREATE');
  // Caller holds ScriptLock, shared with approval and rejection.
  const id = String(payload.incomingId || '').trim();
  const header = getSheetData_('IncomingHeaders').find(h => String(h.IncomingId) === id);
  if (!header || !isPurchaseRequisitionHeader_(header)) fail_('NOT_FOUND','ไม่พบใบขอซื้อ');
  if (normalizeLoginText_(header.CreatedBy) !== normalizeLoginText_(ctx.user.EmpId)) fail_('PERMISSION_DENIED','แก้ไขได้เฉพาะใบขอซื้อของตนเอง');
  if (normalizePRStatusBackend_(header.BaseStatus) !== 'PR_PENDING') fail_('INVALID_STATUS','ใบขอซื้อได้รับการพิจารณาแล้ว กรุณาโหลดข้อมูลล่าสุด');
  if (Number(payload.revision) !== Number(header.Revision || 0)) fail_('CONFLICT','ใบขอซื้อถูกแก้ไขแล้ว กรุณาโหลดข้อมูลล่าสุด');

  const sheet = getActiveSs_().getSheetByName('IncomingItems');
  const original = sheet.getDataRange().getValues();
  const columns = original[0].map(String);
  const idColumn = columns.indexOf('IncomingId');
  const originalRows = [];
  original.slice(1).forEach((row,index) => {
    if (String(row[idColumn]) === id) originalRows.push({ row: index + 2, values: row });
  });
  if (originalRows.some(r => Number(r.values[columns.indexOf('ReceivedQty')] || 0) > 0)) fail_('INVALID_STATUS','ใบขอซื้อมีรายการรับแล้ว กรุณาตรวจสอบข้อมูล');
  const now = new Date();
  const rows = validItems.map(item => {
    const record = {
      IncomingItemId: Utilities.getUuid(), IncomingId: id, ProductId: item.productId,
      POOrderedQty: item.qty, ScheduledQty: item.qty, ReceivedQty: 0,
      CancelledRemainingQty: 0, RemainingQty: item.qty, Unit: item.unit,
      ExpectedDate: payload.expectedDate, BaseStatus: 'PR_PENDING', DueStatus: 'Normal',
      Note: item.note, CreatedAt: now, UpdatedAt: now
    };
    return columns.map(column => record[column] === undefined ? '' : record[column]);
  });
  let extraStart = 0;
  const extraCount = Math.max(0, rows.length - originalRows.length);
  try {
    originalRows.forEach((old,index) => {
      const next = rows[index] || columns.map(() => '');
      sheet.getRange(old.row,1,1,columns.length).setValues([next]);
    });
    if (extraCount) {
      extraStart = sheet.getLastRow() + 1;
      sheet.getRange(extraStart,1,extraCount,columns.length).setValues(rows.slice(originalRows.length));
    }
    updateSheetRow_('IncomingHeaders','IncomingId',id,{
      WarehouseId: warehouseId, ExpectedDate: payload.expectedDate,
      SupplierId: String(payload.supplierId || ''), Note: String(payload.note || '').trim(),
      Revision: Number(header.Revision || 0) + 1, UpdatedAt: now, UpdatedBy: ctx.user.EmpId
    });
    SpreadsheetApp.flush();
  } catch (error) {
    originalRows.forEach(old => sheet.getRange(old.row,1,1,columns.length).setValues([old.values]));
    if (extraStart) sheet.getRange(extraStart,1,extraCount,columns.length).clearContent();
    updateSheetRow_('IncomingHeaders','IncomingId',id,header);
    throw error;
  }
  markIdempotency_(ctx.requestId || payload.requestId, 'savePurchaseRequisition', ctx.user.EmpId);
  logAudit_(ctx.user.EmpId,'EDIT_PR',{incomingId:id,prNo:header.PONo,revision:Number(header.Revision || 0)+1});
  return okResponse_('แก้ไขใบขอซื้อ '+header.PONo+' สำเร็จ ยังอยู่ในสถานะรออนุมัติ',{incomingId:id,prDocNo:header.PONo});
}

function buildPurchasingDashboard_(products, balances, transactions, headers, items, days) {
  const periodDays = Math.min(365, Math.max(1, Number(days) || 30));
  const today = Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd');
  const cutoff = new Date(today+'T00:00:00Z');
  cutoff.setUTCDate(cutoff.getUTCDate() - periodDays + 1);
  const start = cutoff.toISOString().slice(0,10);
  const map = {}, stock = {}, orders = {}, issues = {}, poMap = {};
  products.forEach(p => { map[String(p.ProductId)] = p; });
  balances.forEach(b => { const id=String(b.ProductId); stock[id]=(stock[id]||0)+Number(b.Qty||0); });
  const plans = {};
  headers.filter(h => !isPurchaseRequisitionHeader_(h)).forEach(h => { plans[String(h.IncomingId)] = h; });
  items.forEach(item => {
    const header = plans[String(item.IncomingId)];
    if (!header || /cancel/i.test(String(header.BaseStatus)) || /cancel/i.test(String(item.BaseStatus))) return;
    const id = String(item.ProductId), poNo = String(header.PONo || header.IncomingId);
    const orderDate = String(header.PODate || '').slice(0,10);
    if (orderDate >= start && orderDate <= today) {
      if (!orders[id]) orders[id] = new Set();
      orders[id].add(poNo);
    }
    if (Number(item.RemainingQty || 0) <= 0) return;
    if (!poMap[poNo]) poMap[poNo] = { poNo:poNo, lineCount:0, overdueLines:0, partial:false, expectedDate:'' };
    const po = poMap[poNo], expected = String(item.ExpectedDate || header.ExpectedDate || '').slice(0,10);
    po.lineCount++;
    if (expected && expected < today) po.overdueLines++;
    if (Number(item.ReceivedQty || 0) > 0) po.partial = true;
    if (expected && (!po.expectedDate || expected < po.expectedDate)) po.expectedDate = expected;
  });
  transactions.forEach(tx => {
    const date = String(tx.Date || tx.Timestamp || '').slice(0,10);
    if (tx.TxType !== 'Issue' || date < start || date > today || /^(ADJ-|REV-)/.test(String(tx.DocNo||'')) || /cancel|void/i.test(String(tx.Status||''))) return;
    const id=String(tx.ProductId), product=map[id];
    if (!product) return;
    // A separate row per transaction unit prevents adding quantities of unlike units.
    const unit=String(tx.Unit||product.Unit||''), key=id+'|'+unit;
    if (!issues[key]) issues[key]={productId:id,unit:unit,qty:0,documents:new Set()};
    issues[key].qty+=Number(tx.Qty||0); issues[key].documents.add(String(tx.DocNo||tx.TxId));
  });
  const lowStock = products.filter(p => String(p.Status||'Active')==='Active' && (stock[String(p.ProductId)]||0)<Number(p.MinStock||0))
    .map(p => ({productId:p.ProductId,sku:p.SKU,name:p.Name,unit:p.Unit,qty:stock[String(p.ProductId)]||0,min:Number(p.MinStock||0)}))
    .sort((a,b)=>(b.min-b.qty)-(a.min-a.qty));
  const frequentOrders = Object.keys(orders).filter(id=>map[id]).map(id=>({productId:id,sku:map[id].SKU,name:map[id].Name,orderCount:orders[id].size}))
    .sort((a,b)=>b.orderCount-a.orderCount||String(a.sku).localeCompare(String(b.sku))).slice(0,10);
  const fastMoving = Object.keys(issues).map(key=>{
    const item=issues[key],p=map[item.productId];
    return {productId:item.productId,sku:p.SKU,name:p.Name,unit:item.unit,qty:item.qty,issueCount:item.documents.size};
  }).sort((a,b)=>b.issueCount-a.issueCount||String(a.sku).localeCompare(String(b.sku))).slice(0,10);
  const outstandingPOs=Object.keys(poMap).map(key=>poMap[key]).sort((a,b)=>b.overdueLines-a.overdueLines||a.expectedDate.localeCompare(b.expectedDate));
  return {periodDays:periodDays,startDate:start,endDate:today,lowStockCount:lowStock.length,lowStock:lowStock.slice(0,10),frequentOrders:frequentOrders,fastMoving:fastMoving,outstandingPOCount:outstandingPOs.length,overduePOCount:outstandingPOs.filter(p=>p.overdueLines>0).length,outstandingPOs:outstandingPOs.slice(0,20)};
}

function getPurchasingDashboard_(payload,ctx) {
  requirePermission_(ctx,'VALUATION_VIEW');
  return okResponse_('โหลดแดชบอร์ดจัดซื้อสำเร็จ', buildPurchasingDashboard_(getCachedProductCatalog_(),getSheetData_('StockBalances'),getSheetData_('Transactions'),getSheetData_('IncomingHeaders'),getSheetData_('IncomingItems'),payload.days));
}

// bcrypt.js 2.4.3, bundled for Google Apps Script V8. License retained below.
var JsvBcrypt_ = (function () {
 var require = function () { throw new Error("Node modules are unavailable in Apps Script"); };
 var module = { exports: {} };
/*
 Copyright (c) 2012 Nevins Bartolomeo <nevins.bartolomeo@gmail.com>
 Copyright (c) 2012 Shane Girish <shaneGirish@gmail.com>
 Copyright (c) 2014 Daniel Wirtz <dcode@dcode.io>

 Redistribution and use in source and binary forms, with or without
 modification, are permitted provided that the following conditions
 are met:
 1. Redistributions of source code must retain the above copyright
 notice, this list of conditions and the following disclaimer.
 2. Redistributions in binary form must reproduce the above copyright
 notice, this list of conditions and the following disclaimer in the
 documentation and/or other materials provided with the distribution.
 3. The name of the author may not be used to endorse or promote products
 derived from this software without specific prior written permission.

 THIS SOFTWARE IS PROVIDED BY THE AUTHOR ``AS IS'' AND ANY EXPRESS OR
 IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES
 OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED.
 IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY DIRECT, INDIRECT,
 INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT
 NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
 DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
 THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
 (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF
 THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */

/**
 * @license bcrypt.js (c) 2013 Daniel Wirtz <dcode@dcode.io>
 * Released under the Apache License, Version 2.0
 * see: https://github.com/dcodeIO/bcrypt.js for details
 */
(function(global, factory) {

    /* AMD */ if (typeof define === 'function' && define["amd"])
        define([], factory);
    /* CommonJS */ else if (typeof require === 'function' && typeof module === "object" && module && module["exports"])
        module["exports"] = factory();
    /* Global */ else
        (global["dcodeIO"] = global["dcodeIO"] || {})["bcrypt"] = factory();

}(this, function() {
    "use strict";

    /**
     * bcrypt namespace.
     * @type {Object.<string,*>}
     */
    var bcrypt = {};

    /**
     * The random implementation to use as a fallback.
     * @type {?function(number):!Array.<number>}
     * @inner
     */
    var randomFallback = null;

    /**
     * Generates cryptographically secure random bytes.
     * @function
     * @param {number} len Bytes length
     * @returns {!Array.<number>} Random bytes
     * @throws {Error} If no random implementation is available
     * @inner
     */
    function random(len) {
        /* node */ if (typeof module !== 'undefined' && module && module['exports'])
            try {
                return require("crypto")['randomBytes'](len);
            } catch (e) {}
        /* WCA */ try {
            var a; (self['crypto']||self['msCrypto'])['getRandomValues'](a = new Uint32Array(len));
            return Array.prototype.slice.call(a);
        } catch (e) {}
        /* fallback */ if (!randomFallback)
            throw Error("Neither WebCryptoAPI nor a crypto module is available. Use bcrypt.setRandomFallback to set an alternative");
        return randomFallback(len);
    }

    // Test if any secure randomness source is available
    var randomAvailable = false;
    try {
        random(1);
        randomAvailable = true;
    } catch (e) {}

    // Default fallback, if any
    randomFallback = null;
    /**
     * Sets the pseudo random number generator to use as a fallback if neither node's `crypto` module nor the Web Crypto
     *  API is available. Please note: It is highly important that the PRNG used is cryptographically secure and that it
     *  is seeded properly!
     * @param {?function(number):!Array.<number>} random Function taking the number of bytes to generate as its
     *  sole argument, returning the corresponding array of cryptographically secure random byte values.
     * @see http://nodejs.org/api/crypto.html
     * @see http://www.w3.org/TR/WebCryptoAPI/
     */
    bcrypt.setRandomFallback = function(random) {
        randomFallback = random;
    };

    /**
     * Synchronously generates a salt.
     * @param {number=} rounds Number of rounds to use, defaults to 10 if omitted
     * @param {number=} seed_length Not supported.
     * @returns {string} Resulting salt
     * @throws {Error} If a random fallback is required but not set
     * @expose
     */
    bcrypt.genSaltSync = function(rounds, seed_length) {
        rounds = rounds || GENSALT_DEFAULT_LOG2_ROUNDS;
        if (typeof rounds !== 'number')
            throw Error("Illegal arguments: "+(typeof rounds)+", "+(typeof seed_length));
        if (rounds < 4)
            rounds = 4;
        else if (rounds > 31)
            rounds = 31;
        var salt = [];
        salt.push("$2a$");
        if (rounds < 10)
            salt.push("0");
        salt.push(rounds.toString());
        salt.push('$');
        salt.push(base64_encode(random(BCRYPT_SALT_LEN), BCRYPT_SALT_LEN)); // May throw
        return salt.join('');
    };

    /**
     * Asynchronously generates a salt.
     * @param {(number|function(Error, string=))=} rounds Number of rounds to use, defaults to 10 if omitted
     * @param {(number|function(Error, string=))=} seed_length Not supported.
     * @param {function(Error, string=)=} callback Callback receiving the error, if any, and the resulting salt
     * @returns {!Promise} If `callback` has been omitted
     * @throws {Error} If `callback` is present but not a function
     * @expose
     */
    bcrypt.genSalt = function(rounds, seed_length, callback) {
        if (typeof seed_length === 'function')
            callback = seed_length,
            seed_length = undefined; // Not supported.
        if (typeof rounds === 'function')
            callback = rounds,
            rounds = undefined;
        if (typeof rounds === 'undefined')
            rounds = GENSALT_DEFAULT_LOG2_ROUNDS;
        else if (typeof rounds !== 'number')
            throw Error("illegal arguments: "+(typeof rounds));

        function _async(callback) {
            nextTick(function() { // Pretty thin, but salting is fast enough
                try {
                    callback(null, bcrypt.genSaltSync(rounds));
                } catch (err) {
                    callback(err);
                }
            });
        }

        if (callback) {
            if (typeof callback !== 'function')
                throw Error("Illegal callback: "+typeof(callback));
            _async(callback);
        } else
            return new Promise(function(resolve, reject) {
                _async(function(err, res) {
                    if (err) {
                        reject(err);
                        return;
                    }
                    resolve(res);
                });
            });
    };

    /**
     * Synchronously generates a hash for the given string.
     * @param {string} s String to hash
     * @param {(number|string)=} salt Salt length to generate or salt to use, default to 10
     * @returns {string} Resulting hash
     * @expose
     */
    bcrypt.hashSync = function(s, salt) {
        if (typeof salt === 'undefined')
            salt = GENSALT_DEFAULT_LOG2_ROUNDS;
        if (typeof salt === 'number')
            salt = bcrypt.genSaltSync(salt);
        if (typeof s !== 'string' || typeof salt !== 'string')
            throw Error("Illegal arguments: "+(typeof s)+', '+(typeof salt));
        return _hash(s, salt);
    };

    /**
     * Asynchronously generates a hash for the given string.
     * @param {string} s String to hash
     * @param {number|string} salt Salt length to generate or salt to use
     * @param {function(Error, string=)=} callback Callback receiving the error, if any, and the resulting hash
     * @param {function(number)=} progressCallback Callback successively called with the percentage of rounds completed
     *  (0.0 - 1.0), maximally once per `MAX_EXECUTION_TIME = 100` ms.
     * @returns {!Promise} If `callback` has been omitted
     * @throws {Error} If `callback` is present but not a function
     * @expose
     */
    bcrypt.hash = function(s, salt, callback, progressCallback) {

        function _async(callback) {
            if (typeof s === 'string' && typeof salt === 'number')
                bcrypt.genSalt(salt, function(err, salt) {
                    _hash(s, salt, callback, progressCallback);
                });
            else if (typeof s === 'string' && typeof salt === 'string')
                _hash(s, salt, callback, progressCallback);
            else
                nextTick(callback.bind(this, Error("Illegal arguments: "+(typeof s)+', '+(typeof salt))));
        }

        if (callback) {
            if (typeof callback !== 'function')
                throw Error("Illegal callback: "+typeof(callback));
            _async(callback);
        } else
            return new Promise(function(resolve, reject) {
                _async(function(err, res) {
                    if (err) {
                        reject(err);
                        return;
                    }
                    resolve(res);
                });
            });
    };

    /**
     * Compares two strings of the same length in constant time.
     * @param {string} known Must be of the correct length
     * @param {string} unknown Must be the same length as `known`
     * @returns {boolean}
     * @inner
     */
    function safeStringCompare(known, unknown) {
        var right = 0,
            wrong = 0;
        for (var i=0, k=known.length; i<k; ++i) {
            if (known.charCodeAt(i) === unknown.charCodeAt(i))
                ++right;
            else
                ++wrong;
        }
        // Prevent removal of unused variables (never true, actually)
        if (right < 0)
            return false;
        return wrong === 0;
    }

    /**
     * Synchronously tests a string against a hash.
     * @param {string} s String to compare
     * @param {string} hash Hash to test against
     * @returns {boolean} true if matching, otherwise false
     * @throws {Error} If an argument is illegal
     * @expose
     */
    bcrypt.compareSync = function(s, hash) {
        if (typeof s !== "string" || typeof hash !== "string")
            throw Error("Illegal arguments: "+(typeof s)+', '+(typeof hash));
        if (hash.length !== 60)
            return false;
        return safeStringCompare(bcrypt.hashSync(s, hash.substr(0, hash.length-31)), hash);
    };

    /**
     * Asynchronously compares the given data against the given hash.
     * @param {string} s Data to compare
     * @param {string} hash Data to be compared to
     * @param {function(Error, boolean)=} callback Callback receiving the error, if any, otherwise the result
     * @param {function(number)=} progressCallback Callback successively called with the percentage of rounds completed
     *  (0.0 - 1.0), maximally once per `MAX_EXECUTION_TIME = 100` ms.
     * @returns {!Promise} If `callback` has been omitted
     * @throws {Error} If `callback` is present but not a function
     * @expose
     */
    bcrypt.compare = function(s, hash, callback, progressCallback) {

        function _async(callback) {
            if (typeof s !== "string" || typeof hash !== "string") {
                nextTick(callback.bind(this, Error("Illegal arguments: "+(typeof s)+', '+(typeof hash))));
                return;
            }
            if (hash.length !== 60) {
                nextTick(callback.bind(this, null, false));
                return;
            }
            bcrypt.hash(s, hash.substr(0, 29), function(err, comp) {
                if (err)
                    callback(err);
                else
                    callback(null, safeStringCompare(comp, hash));
            }, progressCallback);
        }

        if (callback) {
            if (typeof callback !== 'function')
                throw Error("Illegal callback: "+typeof(callback));
            _async(callback);
        } else
            return new Promise(function(resolve, reject) {
                _async(function(err, res) {
                    if (err) {
                        reject(err);
                        return;
                    }
                    resolve(res);
                });
            });
    };

    /**
     * Gets the number of rounds used to encrypt the specified hash.
     * @param {string} hash Hash to extract the used number of rounds from
     * @returns {number} Number of rounds used
     * @throws {Error} If `hash` is not a string
     * @expose
     */
    bcrypt.getRounds = function(hash) {
        if (typeof hash !== "string")
            throw Error("Illegal arguments: "+(typeof hash));
        return parseInt(hash.split("$")[2], 10);
    };

    /**
     * Gets the salt portion from a hash. Does not validate the hash.
     * @param {string} hash Hash to extract the salt from
     * @returns {string} Extracted salt part
     * @throws {Error} If `hash` is not a string or otherwise invalid
     * @expose
     */
    bcrypt.getSalt = function(hash) {
        if (typeof hash !== 'string')
            throw Error("Illegal arguments: "+(typeof hash));
        if (hash.length !== 60)
            throw Error("Illegal hash length: "+hash.length+" != 60");
        return hash.substring(0, 29);
    };

    /**
     * Continues with the callback on the next tick.
     * @function
     * @param {function(...[*])} callback Callback to execute
     * @inner
     */
    // Apps Script has no event-loop timers. This server uses only bcrypt's
    // synchronous APIs. Guard the optional async scheduler during module loading.
    var nextTick = typeof process !== 'undefined' && process && typeof process.nextTick === 'function'
        ? (typeof setImmediate === 'function' ? setImmediate : process.nextTick)
        : (typeof setTimeout === 'function' ? setTimeout : function () {
            throw Error('Async bcrypt is unavailable in Apps Script; use hashSync, compareSync or genSaltSync');
        });

    /**
     * Converts a JavaScript string to UTF8 bytes.
     * @param {string} str String
     * @returns {!Array.<number>} UTF8 bytes
     * @inner
     */
    function stringToBytes(str) {
        var out = [],
            i = 0;
        utfx.encodeUTF16toUTF8(function() {
            if (i >= str.length) return null;
            return str.charCodeAt(i++);
        }, function(b) {
            out.push(b);
        });
        return out;
    }

    // A base64 implementation for the bcrypt algorithm. This is partly non-standard.

    /**
     * bcrypt's own non-standard base64 dictionary.
     * @type {!Array.<string>}
     * @const
     * @inner
     **/
    var BASE64_CODE = "./ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789".split('');

    /**
     * @type {!Array.<number>}
     * @const
     * @inner
     **/
    var BASE64_INDEX = [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1,
        -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1,
        -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 0,
        1, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, -1, -1, -1, -1, -1, -1,
        -1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19,
        20, 21, 22, 23, 24, 25, 26, 27, -1, -1, -1, -1, -1, -1, 28, 29, 30,
        31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47,
        48, 49, 50, 51, 52, 53, -1, -1, -1, -1, -1];

    /**
     * @type {!function(...number):string}
     * @inner
     */
    var stringFromCharCode = String.fromCharCode;

    /**
     * Encodes a byte array to base64 with up to len bytes of input.
     * @param {!Array.<number>} b Byte array
     * @param {number} len Maximum input length
     * @returns {string}
     * @inner
     */
    function base64_encode(b, len) {
        var off = 0,
            rs = [],
            c1, c2;
        if (len <= 0 || len > b.length)
            throw Error("Illegal len: "+len);
        while (off < len) {
            c1 = b[off++] & 0xff;
            rs.push(BASE64_CODE[(c1 >> 2) & 0x3f]);
            c1 = (c1 & 0x03) << 4;
            if (off >= len) {
                rs.push(BASE64_CODE[c1 & 0x3f]);
                break;
            }
            c2 = b[off++] & 0xff;
            c1 |= (c2 >> 4) & 0x0f;
            rs.push(BASE64_CODE[c1 & 0x3f]);
            c1 = (c2 & 0x0f) << 2;
            if (off >= len) {
                rs.push(BASE64_CODE[c1 & 0x3f]);
                break;
            }
            c2 = b[off++] & 0xff;
            c1 |= (c2 >> 6) & 0x03;
            rs.push(BASE64_CODE[c1 & 0x3f]);
            rs.push(BASE64_CODE[c2 & 0x3f]);
        }
        return rs.join('');
    }

    /**
     * Decodes a base64 encoded string to up to len bytes of output.
     * @param {string} s String to decode
     * @param {number} len Maximum output length
     * @returns {!Array.<number>}
     * @inner
     */
    function base64_decode(s, len) {
        var off = 0,
            slen = s.length,
            olen = 0,
            rs = [],
            c1, c2, c3, c4, o, code;
        if (len <= 0)
            throw Error("Illegal len: "+len);
        while (off < slen - 1 && olen < len) {
            code = s.charCodeAt(off++);
            c1 = code < BASE64_INDEX.length ? BASE64_INDEX[code] : -1;
            code = s.charCodeAt(off++);
            c2 = code < BASE64_INDEX.length ? BASE64_INDEX[code] : -1;
            if (c1 == -1 || c2 == -1)
                break;
            o = (c1 << 2) >>> 0;
            o |= (c2 & 0x30) >> 4;
            rs.push(stringFromCharCode(o));
            if (++olen >= len || off >= slen)
                break;
            code = s.charCodeAt(off++);
            c3 = code < BASE64_INDEX.length ? BASE64_INDEX[code] : -1;
            if (c3 == -1)
                break;
            o = ((c2 & 0x0f) << 4) >>> 0;
            o |= (c3 & 0x3c) >> 2;
            rs.push(stringFromCharCode(o));
            if (++olen >= len || off >= slen)
                break;
            code = s.charCodeAt(off++);
            c4 = code < BASE64_INDEX.length ? BASE64_INDEX[code] : -1;
            o = ((c3 & 0x03) << 6) >>> 0;
            o |= c4;
            rs.push(stringFromCharCode(o));
            ++olen;
        }
        var res = [];
        for (off = 0; off<olen; off++)
            res.push(rs[off].charCodeAt(0));
        return res;
    }

    /**
     * utfx-embeddable (c) 2014 Daniel Wirtz <dcode@dcode.io>
     * Released under the Apache License, Version 2.0
     * see: https://github.com/dcodeIO/utfx for details
     */
    var utfx = function() {
        "use strict";

        /**
         * utfx namespace.
         * @inner
         * @type {!Object.<string,*>}
         */
        var utfx = {};

        /**
         * Maximum valid code point.
         * @type {number}
         * @const
         */
        utfx.MAX_CODEPOINT = 0x10FFFF;

        /**
         * Encodes UTF8 code points to UTF8 bytes.
         * @param {(!function():number|null) | number} src Code points source, either as a function returning the next code point
         *  respectively `null` if there are no more code points left or a single numeric code point.
         * @param {!function(number)} dst Bytes destination as a function successively called with the next byte
         */
        utfx.encodeUTF8 = function(src, dst) {
            var cp = null;
            if (typeof src === 'number')
                cp = src,
                src = function() { return null; };
            while (cp !== null || (cp = src()) !== null) {
                if (cp < 0x80)
                    dst(cp&0x7F);
                else if (cp < 0x800)
                    dst(((cp>>6)&0x1F)|0xC0),
                    dst((cp&0x3F)|0x80);
                else if (cp < 0x10000)
                    dst(((cp>>12)&0x0F)|0xE0),
                    dst(((cp>>6)&0x3F)|0x80),
                    dst((cp&0x3F)|0x80);
                else
                    dst(((cp>>18)&0x07)|0xF0),
                    dst(((cp>>12)&0x3F)|0x80),
                    dst(((cp>>6)&0x3F)|0x80),
                    dst((cp&0x3F)|0x80);
                cp = null;
            }
        };

        /**
         * Decodes UTF8 bytes to UTF8 code points.
         * @param {!function():number|null} src Bytes source as a function returning the next byte respectively `null` if there
         *  are no more bytes left.
         * @param {!function(number)} dst Code points destination as a function successively called with each decoded code point.
         * @throws {RangeError} If a starting byte is invalid in UTF8
         * @throws {Error} If the last sequence is truncated. Has an array property `bytes` holding the
         *  remaining bytes.
         */
        utfx.decodeUTF8 = function(src, dst) {
            var a, b, c, d, fail = function(b) {
                b = b.slice(0, b.indexOf(null));
                var err = Error(b.toString());
                err.name = "TruncatedError";
                err['bytes'] = b;
                throw err;
            };
            while ((a = src()) !== null) {
                if ((a&0x80) === 0)
                    dst(a);
                else if ((a&0xE0) === 0xC0)
                    ((b = src()) === null) && fail([a, b]),
                    dst(((a&0x1F)<<6) | (b&0x3F));
                else if ((a&0xF0) === 0xE0)
                    ((b=src()) === null || (c=src()) === null) && fail([a, b, c]),
                    dst(((a&0x0F)<<12) | ((b&0x3F)<<6) | (c&0x3F));
                else if ((a&0xF8) === 0xF0)
                    ((b=src()) === null || (c=src()) === null || (d=src()) === null) && fail([a, b, c ,d]),
                    dst(((a&0x07)<<18) | ((b&0x3F)<<12) | ((c&0x3F)<<6) | (d&0x3F));
                else throw RangeError("Illegal starting byte: "+a);
            }
        };

        /**
         * Converts UTF16 characters to UTF8 code points.
         * @param {!function():number|null} src Characters source as a function returning the next char code respectively
         *  `null` if there are no more characters left.
         * @param {!function(number)} dst Code points destination as a function successively called with each converted code
         *  point.
         */
        utfx.UTF16toUTF8 = function(src, dst) {
            var c1, c2 = null;
            while (true) {
                if ((c1 = c2 !== null ? c2 : src()) === null)
                    break;
                if (c1 >= 0xD800 && c1 <= 0xDFFF) {
                    if ((c2 = src()) !== null) {
                        if (c2 >= 0xDC00 && c2 <= 0xDFFF) {
                            dst((c1-0xD800)*0x400+c2-0xDC00+0x10000);
                            c2 = null; continue;
                        }
                    }
                }
                dst(c1);
            }
            if (c2 !== null) dst(c2);
        };

        /**
         * Converts UTF8 code points to UTF16 characters.
         * @param {(!function():number|null) | number} src Code points source, either as a function returning the next code point
         *  respectively `null` if there are no more code points left or a single numeric code point.
         * @param {!function(number)} dst Characters destination as a function successively called with each converted char code.
         * @throws {RangeError} If a code point is out of range
         */
        utfx.UTF8toUTF16 = function(src, dst) {
            var cp = null;
            if (typeof src === 'number')
                cp = src, src = function() { return null; };
            while (cp !== null || (cp = src()) !== null) {
                if (cp <= 0xFFFF)
                    dst(cp);
                else
                    cp -= 0x10000,
                    dst((cp>>10)+0xD800),
                    dst((cp%0x400)+0xDC00);
                cp = null;
            }
        };

        /**
         * Converts and encodes UTF16 characters to UTF8 bytes.
         * @param {!function():number|null} src Characters source as a function returning the next char code respectively `null`
         *  if there are no more characters left.
         * @param {!function(number)} dst Bytes destination as a function successively called with the next byte.
         */
        utfx.encodeUTF16toUTF8 = function(src, dst) {
            utfx.UTF16toUTF8(src, function(cp) {
                utfx.encodeUTF8(cp, dst);
            });
        };

        /**
         * Decodes and converts UTF8 bytes to UTF16 characters.
         * @param {!function():number|null} src Bytes source as a function returning the next byte respectively `null` if there
         *  are no more bytes left.
         * @param {!function(number)} dst Characters destination as a function successively called with each converted char code.
         * @throws {RangeError} If a starting byte is invalid in UTF8
         * @throws {Error} If the last sequence is truncated. Has an array property `bytes` holding the remaining bytes.
         */
        utfx.decodeUTF8toUTF16 = function(src, dst) {
            utfx.decodeUTF8(src, function(cp) {
                utfx.UTF8toUTF16(cp, dst);
            });
        };

        /**
         * Calculates the byte length of an UTF8 code point.
         * @param {number} cp UTF8 code point
         * @returns {number} Byte length
         */
        utfx.calculateCodePoint = function(cp) {
            return (cp < 0x80) ? 1 : (cp < 0x800) ? 2 : (cp < 0x10000) ? 3 : 4;
        };

        /**
         * Calculates the number of UTF8 bytes required to store UTF8 code points.
         * @param {(!function():number|null)} src Code points source as a function returning the next code point respectively
         *  `null` if there are no more code points left.
         * @returns {number} The number of UTF8 bytes required
         */
        utfx.calculateUTF8 = function(src) {
            var cp, l=0;
            while ((cp = src()) !== null)
                l += utfx.calculateCodePoint(cp);
            return l;
        };

        /**
         * Calculates the number of UTF8 code points respectively UTF8 bytes required to store UTF16 char codes.
         * @param {(!function():number|null)} src Characters source as a function returning the next char code respectively
         *  `null` if there are no more characters left.
         * @returns {!Array.<number>} The number of UTF8 code points at index 0 and the number of UTF8 bytes required at index 1.
         */
        utfx.calculateUTF16asUTF8 = function(src) {
            var n=0, l=0;
            utfx.UTF16toUTF8(src, function(cp) {
                ++n; l += utfx.calculateCodePoint(cp);
            });
            return [n,l];
        };

        return utfx;
    }();

    Date.now = Date.now || function() { return +new Date; };

    /**
     * @type {number}
     * @const
     * @inner
     */
    var BCRYPT_SALT_LEN = 16;

    /**
     * @type {number}
     * @const
     * @inner
     */
    var GENSALT_DEFAULT_LOG2_ROUNDS = 10;

    /**
     * @type {number}
     * @const
     * @inner
     */
    var BLOWFISH_NUM_ROUNDS = 16;

    /**
     * @type {number}
     * @const
     * @inner
     */
    var MAX_EXECUTION_TIME = 100;

    /**
     * @type {Array.<number>}
     * @const
     * @inner
     */
    var P_ORIG = [
        0x243f6a88, 0x85a308d3, 0x13198a2e, 0x03707344, 0xa4093822,
        0x299f31d0, 0x082efa98, 0xec4e6c89, 0x452821e6, 0x38d01377,
        0xbe5466cf, 0x34e90c6c, 0xc0ac29b7, 0xc97c50dd, 0x3f84d5b5,
        0xb5470917, 0x9216d5d9, 0x8979fb1b
    ];

    /**
     * @type {Array.<number>}
     * @const
     * @inner
     */
    var S_ORIG = [
        0xd1310ba6, 0x98dfb5ac, 0x2ffd72db, 0xd01adfb7, 0xb8e1afed,
        0x6a267e96, 0xba7c9045, 0xf12c7f99, 0x24a19947, 0xb3916cf7,
        0x0801f2e2, 0x858efc16, 0x636920d8, 0x71574e69, 0xa458fea3,
        0xf4933d7e, 0x0d95748f, 0x728eb658, 0x718bcd58, 0x82154aee,
        0x7b54a41d, 0xc25a59b5, 0x9c30d539, 0x2af26013, 0xc5d1b023,
        0x286085f0, 0xca417918, 0xb8db38ef, 0x8e79dcb0, 0x603a180e,
        0x6c9e0e8b, 0xb01e8a3e, 0xd71577c1, 0xbd314b27, 0x78af2fda,
        0x55605c60, 0xe65525f3, 0xaa55ab94, 0x57489862, 0x63e81440,
        0x55ca396a, 0x2aab10b6, 0xb4cc5c34, 0x1141e8ce, 0xa15486af,
        0x7c72e993, 0xb3ee1411, 0x636fbc2a, 0x2ba9c55d, 0x741831f6,
        0xce5c3e16, 0x9b87931e, 0xafd6ba33, 0x6c24cf5c, 0x7a325381,
        0x28958677, 0x3b8f4898, 0x6b4bb9af, 0xc4bfe81b, 0x66282193,
        0x61d809cc, 0xfb21a991, 0x487cac60, 0x5dec8032, 0xef845d5d,
        0xe98575b1, 0xdc262302, 0xeb651b88, 0x23893e81, 0xd396acc5,
        0x0f6d6ff3, 0x83f44239, 0x2e0b4482, 0xa4842004, 0x69c8f04a,
        0x9e1f9b5e, 0x21c66842, 0xf6e96c9a, 0x670c9c61, 0xabd388f0,
        0x6a51a0d2, 0xd8542f68, 0x960fa728, 0xab5133a3, 0x6eef0b6c,
        0x137a3be4, 0xba3bf050, 0x7efb2a98, 0xa1f1651d, 0x39af0176,
        0x66ca593e, 0x82430e88, 0x8cee8619, 0x456f9fb4, 0x7d84a5c3,
        0x3b8b5ebe, 0xe06f75d8, 0x85c12073, 0x401a449f, 0x56c16aa6,
        0x4ed3aa62, 0x363f7706, 0x1bfedf72, 0x429b023d, 0x37d0d724,
        0xd00a1248, 0xdb0fead3, 0x49f1c09b, 0x075372c9, 0x80991b7b,
        0x25d479d8, 0xf6e8def7, 0xe3fe501a, 0xb6794c3b, 0x976ce0bd,
        0x04c006ba, 0xc1a94fb6, 0x409f60c4, 0x5e5c9ec2, 0x196a2463,
        0x68fb6faf, 0x3e6c53b5, 0x1339b2eb, 0x3b52ec6f, 0x6dfc511f,
        0x9b30952c, 0xcc814544, 0xaf5ebd09, 0xbee3d004, 0xde334afd,
        0x660f2807, 0x192e4bb3, 0xc0cba857, 0x45c8740f, 0xd20b5f39,
        0xb9d3fbdb, 0x5579c0bd, 0x1a60320a, 0xd6a100c6, 0x402c7279,
        0x679f25fe, 0xfb1fa3cc, 0x8ea5e9f8, 0xdb3222f8, 0x3c7516df,
        0xfd616b15, 0x2f501ec8, 0xad0552ab, 0x323db5fa, 0xfd238760,
        0x53317b48, 0x3e00df82, 0x9e5c57bb, 0xca6f8ca0, 0x1a87562e,
        0xdf1769db, 0xd542a8f6, 0x287effc3, 0xac6732c6, 0x8c4f5573,
        0x695b27b0, 0xbbca58c8, 0xe1ffa35d, 0xb8f011a0, 0x10fa3d98,
        0xfd2183b8, 0x4afcb56c, 0x2dd1d35b, 0x9a53e479, 0xb6f84565,
        0xd28e49bc, 0x4bfb9790, 0xe1ddf2da, 0xa4cb7e33, 0x62fb1341,
        0xcee4c6e8, 0xef20cada, 0x36774c01, 0xd07e9efe, 0x2bf11fb4,
        0x95dbda4d, 0xae909198, 0xeaad8e71, 0x6b93d5a0, 0xd08ed1d0,
        0xafc725e0, 0x8e3c5b2f, 0x8e7594b7, 0x8ff6e2fb, 0xf2122b64,
        0x8888b812, 0x900df01c, 0x4fad5ea0, 0x688fc31c, 0xd1cff191,
        0xb3a8c1ad, 0x2f2f2218, 0xbe0e1777, 0xea752dfe, 0x8b021fa1,
        0xe5a0cc0f, 0xb56f74e8, 0x18acf3d6, 0xce89e299, 0xb4a84fe0,
        0xfd13e0b7, 0x7cc43b81, 0xd2ada8d9, 0x165fa266, 0x80957705,
        0x93cc7314, 0x211a1477, 0xe6ad2065, 0x77b5fa86, 0xc75442f5,
        0xfb9d35cf, 0xebcdaf0c, 0x7b3e89a0, 0xd6411bd3, 0xae1e7e49,
        0x00250e2d, 0x2071b35e, 0x226800bb, 0x57b8e0af, 0x2464369b,
        0xf009b91e, 0x5563911d, 0x59dfa6aa, 0x78c14389, 0xd95a537f,
        0x207d5ba2, 0x02e5b9c5, 0x83260376, 0x6295cfa9, 0x11c81968,
        0x4e734a41, 0xb3472dca, 0x7b14a94a, 0x1b510052, 0x9a532915,
        0xd60f573f, 0xbc9bc6e4, 0x2b60a476, 0x81e67400, 0x08ba6fb5,
        0x571be91f, 0xf296ec6b, 0x2a0dd915, 0xb6636521, 0xe7b9f9b6,
        0xff34052e, 0xc5855664, 0x53b02d5d, 0xa99f8fa1, 0x08ba4799,
        0x6e85076a, 0x4b7a70e9, 0xb5b32944, 0xdb75092e, 0xc4192623,
        0xad6ea6b0, 0x49a7df7d, 0x9cee60b8, 0x8fedb266, 0xecaa8c71,
        0x699a17ff, 0x5664526c, 0xc2b19ee1, 0x193602a5, 0x75094c29,
        0xa0591340, 0xe4183a3e, 0x3f54989a, 0x5b429d65, 0x6b8fe4d6,
        0x99f73fd6, 0xa1d29c07, 0xefe830f5, 0x4d2d38e6, 0xf0255dc1,
        0x4cdd2086, 0x8470eb26, 0x6382e9c6, 0x021ecc5e, 0x09686b3f,
        0x3ebaefc9, 0x3c971814, 0x6b6a70a1, 0x687f3584, 0x52a0e286,
        0xb79c5305, 0xaa500737, 0x3e07841c, 0x7fdeae5c, 0x8e7d44ec,
        0x5716f2b8, 0xb03ada37, 0xf0500c0d, 0xf01c1f04, 0x0200b3ff,
        0xae0cf51a, 0x3cb574b2, 0x25837a58, 0xdc0921bd, 0xd19113f9,
        0x7ca92ff6, 0x94324773, 0x22f54701, 0x3ae5e581, 0x37c2dadc,
        0xc8b57634, 0x9af3dda7, 0xa9446146, 0x0fd0030e, 0xecc8c73e,
        0xa4751e41, 0xe238cd99, 0x3bea0e2f, 0x3280bba1, 0x183eb331,
        0x4e548b38, 0x4f6db908, 0x6f420d03, 0xf60a04bf, 0x2cb81290,
        0x24977c79, 0x5679b072, 0xbcaf89af, 0xde9a771f, 0xd9930810,
        0xb38bae12, 0xdccf3f2e, 0x5512721f, 0x2e6b7124, 0x501adde6,
        0x9f84cd87, 0x7a584718, 0x7408da17, 0xbc9f9abc, 0xe94b7d8c,
        0xec7aec3a, 0xdb851dfa, 0x63094366, 0xc464c3d2, 0xef1c1847,
        0x3215d908, 0xdd433b37, 0x24c2ba16, 0x12a14d43, 0x2a65c451,
        0x50940002, 0x133ae4dd, 0x71dff89e, 0x10314e55, 0x81ac77d6,
        0x5f11199b, 0x043556f1, 0xd7a3c76b, 0x3c11183b, 0x5924a509,
        0xf28fe6ed, 0x97f1fbfa, 0x9ebabf2c, 0x1e153c6e, 0x86e34570,
        0xeae96fb1, 0x860e5e0a, 0x5a3e2ab3, 0x771fe71c, 0x4e3d06fa,
        0x2965dcb9, 0x99e71d0f, 0x803e89d6, 0x5266c825, 0x2e4cc978,
        0x9c10b36a, 0xc6150eba, 0x94e2ea78, 0xa5fc3c53, 0x1e0a2df4,
        0xf2f74ea7, 0x361d2b3d, 0x1939260f, 0x19c27960, 0x5223a708,
        0xf71312b6, 0xebadfe6e, 0xeac31f66, 0xe3bc4595, 0xa67bc883,
        0xb17f37d1, 0x018cff28, 0xc332ddef, 0xbe6c5aa5, 0x65582185,
        0x68ab9802, 0xeecea50f, 0xdb2f953b, 0x2aef7dad, 0x5b6e2f84,
        0x1521b628, 0x29076170, 0xecdd4775, 0x619f1510, 0x13cca830,
        0xeb61bd96, 0x0334fe1e, 0xaa0363cf, 0xb5735c90, 0x4c70a239,
        0xd59e9e0b, 0xcbaade14, 0xeecc86bc, 0x60622ca7, 0x9cab5cab,
        0xb2f3846e, 0x648b1eaf, 0x19bdf0ca, 0xa02369b9, 0x655abb50,
        0x40685a32, 0x3c2ab4b3, 0x319ee9d5, 0xc021b8f7, 0x9b540b19,
        0x875fa099, 0x95f7997e, 0x623d7da8, 0xf837889a, 0x97e32d77,
        0x11ed935f, 0x16681281, 0x0e358829, 0xc7e61fd6, 0x96dedfa1,
        0x7858ba99, 0x57f584a5, 0x1b227263, 0x9b83c3ff, 0x1ac24696,
        0xcdb30aeb, 0x532e3054, 0x8fd948e4, 0x6dbc3128, 0x58ebf2ef,
        0x34c6ffea, 0xfe28ed61, 0xee7c3c73, 0x5d4a14d9, 0xe864b7e3,
        0x42105d14, 0x203e13e0, 0x45eee2b6, 0xa3aaabea, 0xdb6c4f15,
        0xfacb4fd0, 0xc742f442, 0xef6abbb5, 0x654f3b1d, 0x41cd2105,
        0xd81e799e, 0x86854dc7, 0xe44b476a, 0x3d816250, 0xcf62a1f2,
        0x5b8d2646, 0xfc8883a0, 0xc1c7b6a3, 0x7f1524c3, 0x69cb7492,
        0x47848a0b, 0x5692b285, 0x095bbf00, 0xad19489d, 0x1462b174,
        0x23820e00, 0x58428d2a, 0x0c55f5ea, 0x1dadf43e, 0x233f7061,
        0x3372f092, 0x8d937e41, 0xd65fecf1, 0x6c223bdb, 0x7cde3759,
        0xcbee7460, 0x4085f2a7, 0xce77326e, 0xa6078084, 0x19f8509e,
        0xe8efd855, 0x61d99735, 0xa969a7aa, 0xc50c06c2, 0x5a04abfc,
        0x800bcadc, 0x9e447a2e, 0xc3453484, 0xfdd56705, 0x0e1e9ec9,
        0xdb73dbd3, 0x105588cd, 0x675fda79, 0xe3674340, 0xc5c43465,
        0x713e38d8, 0x3d28f89e, 0xf16dff20, 0x153e21e7, 0x8fb03d4a,
        0xe6e39f2b, 0xdb83adf7, 0xe93d5a68, 0x948140f7, 0xf64c261c,
        0x94692934, 0x411520f7, 0x7602d4f7, 0xbcf46b2e, 0xd4a20068,
        0xd4082471, 0x3320f46a, 0x43b7d4b7, 0x500061af, 0x1e39f62e,
        0x97244546, 0x14214f74, 0xbf8b8840, 0x4d95fc1d, 0x96b591af,
        0x70f4ddd3, 0x66a02f45, 0xbfbc09ec, 0x03bd9785, 0x7fac6dd0,
        0x31cb8504, 0x96eb27b3, 0x55fd3941, 0xda2547e6, 0xabca0a9a,
        0x28507825, 0x530429f4, 0x0a2c86da, 0xe9b66dfb, 0x68dc1462,
        0xd7486900, 0x680ec0a4, 0x27a18dee, 0x4f3ffea2, 0xe887ad8c,
        0xb58ce006, 0x7af4d6b6, 0xaace1e7c, 0xd3375fec, 0xce78a399,
        0x406b2a42, 0x20fe9e35, 0xd9f385b9, 0xee39d7ab, 0x3b124e8b,
        0x1dc9faf7, 0x4b6d1856, 0x26a36631, 0xeae397b2, 0x3a6efa74,
        0xdd5b4332, 0x6841e7f7, 0xca7820fb, 0xfb0af54e, 0xd8feb397,
        0x454056ac, 0xba489527, 0x55533a3a, 0x20838d87, 0xfe6ba9b7,
        0xd096954b, 0x55a867bc, 0xa1159a58, 0xcca92963, 0x99e1db33,
        0xa62a4a56, 0x3f3125f9, 0x5ef47e1c, 0x9029317c, 0xfdf8e802,
        0x04272f70, 0x80bb155c, 0x05282ce3, 0x95c11548, 0xe4c66d22,
        0x48c1133f, 0xc70f86dc, 0x07f9c9ee, 0x41041f0f, 0x404779a4,
        0x5d886e17, 0x325f51eb, 0xd59bc0d1, 0xf2bcc18f, 0x41113564,
        0x257b7834, 0x602a9c60, 0xdff8e8a3, 0x1f636c1b, 0x0e12b4c2,
        0x02e1329e, 0xaf664fd1, 0xcad18115, 0x6b2395e0, 0x333e92e1,
        0x3b240b62, 0xeebeb922, 0x85b2a20e, 0xe6ba0d99, 0xde720c8c,
        0x2da2f728, 0xd0127845, 0x95b794fd, 0x647d0862, 0xe7ccf5f0,
        0x5449a36f, 0x877d48fa, 0xc39dfd27, 0xf33e8d1e, 0x0a476341,
        0x992eff74, 0x3a6f6eab, 0xf4f8fd37, 0xa812dc60, 0xa1ebddf8,
        0x991be14c, 0xdb6e6b0d, 0xc67b5510, 0x6d672c37, 0x2765d43b,
        0xdcd0e804, 0xf1290dc7, 0xcc00ffa3, 0xb5390f92, 0x690fed0b,
        0x667b9ffb, 0xcedb7d9c, 0xa091cf0b, 0xd9155ea3, 0xbb132f88,
        0x515bad24, 0x7b9479bf, 0x763bd6eb, 0x37392eb3, 0xcc115979,
        0x8026e297, 0xf42e312d, 0x6842ada7, 0xc66a2b3b, 0x12754ccc,
        0x782ef11c, 0x6a124237, 0xb79251e7, 0x06a1bbe6, 0x4bfb6350,
        0x1a6b1018, 0x11caedfa, 0x3d25bdd8, 0xe2e1c3c9, 0x44421659,
        0x0a121386, 0xd90cec6e, 0xd5abea2a, 0x64af674e, 0xda86a85f,
        0xbebfe988, 0x64e4c3fe, 0x9dbc8057, 0xf0f7c086, 0x60787bf8,
        0x6003604d, 0xd1fd8346, 0xf6381fb0, 0x7745ae04, 0xd736fccc,
        0x83426b33, 0xf01eab71, 0xb0804187, 0x3c005e5f, 0x77a057be,
        0xbde8ae24, 0x55464299, 0xbf582e61, 0x4e58f48f, 0xf2ddfda2,
        0xf474ef38, 0x8789bdc2, 0x5366f9c3, 0xc8b38e74, 0xb475f255,
        0x46fcd9b9, 0x7aeb2661, 0x8b1ddf84, 0x846a0e79, 0x915f95e2,
        0x466e598e, 0x20b45770, 0x8cd55591, 0xc902de4c, 0xb90bace1,
        0xbb8205d0, 0x11a86248, 0x7574a99e, 0xb77f19b6, 0xe0a9dc09,
        0x662d09a1, 0xc4324633, 0xe85a1f02, 0x09f0be8c, 0x4a99a025,
        0x1d6efe10, 0x1ab93d1d, 0x0ba5a4df, 0xa186f20f, 0x2868f169,
        0xdcb7da83, 0x573906fe, 0xa1e2ce9b, 0x4fcd7f52, 0x50115e01,
        0xa70683fa, 0xa002b5c4, 0x0de6d027, 0x9af88c27, 0x773f8641,
        0xc3604c06, 0x61a806b5, 0xf0177a28, 0xc0f586e0, 0x006058aa,
        0x30dc7d62, 0x11e69ed7, 0x2338ea63, 0x53c2dd94, 0xc2c21634,
        0xbbcbee56, 0x90bcb6de, 0xebfc7da1, 0xce591d76, 0x6f05e409,
        0x4b7c0188, 0x39720a3d, 0x7c927c24, 0x86e3725f, 0x724d9db9,
        0x1ac15bb4, 0xd39eb8fc, 0xed545578, 0x08fca5b5, 0xd83d7cd3,
        0x4dad0fc4, 0x1e50ef5e, 0xb161e6f8, 0xa28514d9, 0x6c51133c,
        0x6fd5c7e7, 0x56e14ec4, 0x362abfce, 0xddc6c837, 0xd79a3234,
        0x92638212, 0x670efa8e, 0x406000e0, 0x3a39ce37, 0xd3faf5cf,
        0xabc27737, 0x5ac52d1b, 0x5cb0679e, 0x4fa33742, 0xd3822740,
        0x99bc9bbe, 0xd5118e9d, 0xbf0f7315, 0xd62d1c7e, 0xc700c47b,
        0xb78c1b6b, 0x21a19045, 0xb26eb1be, 0x6a366eb4, 0x5748ab2f,
        0xbc946e79, 0xc6a376d2, 0x6549c2c8, 0x530ff8ee, 0x468dde7d,
        0xd5730a1d, 0x4cd04dc6, 0x2939bbdb, 0xa9ba4650, 0xac9526e8,
        0xbe5ee304, 0xa1fad5f0, 0x6a2d519a, 0x63ef8ce2, 0x9a86ee22,
        0xc089c2b8, 0x43242ef6, 0xa51e03aa, 0x9cf2d0a4, 0x83c061ba,
        0x9be96a4d, 0x8fe51550, 0xba645bd6, 0x2826a2f9, 0xa73a3ae1,
        0x4ba99586, 0xef5562e9, 0xc72fefd3, 0xf752f7da, 0x3f046f69,
        0x77fa0a59, 0x80e4a915, 0x87b08601, 0x9b09e6ad, 0x3b3ee593,
        0xe990fd5a, 0x9e34d797, 0x2cf0b7d9, 0x022b8b51, 0x96d5ac3a,
        0x017da67d, 0xd1cf3ed6, 0x7c7d2d28, 0x1f9f25cf, 0xadf2b89b,
        0x5ad6b472, 0x5a88f54c, 0xe029ac71, 0xe019a5e6, 0x47b0acfd,
        0xed93fa9b, 0xe8d3c48d, 0x283b57cc, 0xf8d56629, 0x79132e28,
        0x785f0191, 0xed756055, 0xf7960e44, 0xe3d35e8c, 0x15056dd4,
        0x88f46dba, 0x03a16125, 0x0564f0bd, 0xc3eb9e15, 0x3c9057a2,
        0x97271aec, 0xa93a072a, 0x1b3f6d9b, 0x1e6321f5, 0xf59c66fb,
        0x26dcf319, 0x7533d928, 0xb155fdf5, 0x03563482, 0x8aba3cbb,
        0x28517711, 0xc20ad9f8, 0xabcc5167, 0xccad925f, 0x4de81751,
        0x3830dc8e, 0x379d5862, 0x9320f991, 0xea7a90c2, 0xfb3e7bce,
        0x5121ce64, 0x774fbe32, 0xa8b6e37e, 0xc3293d46, 0x48de5369,
        0x6413e680, 0xa2ae0810, 0xdd6db224, 0x69852dfd, 0x09072166,
        0xb39a460a, 0x6445c0dd, 0x586cdecf, 0x1c20c8ae, 0x5bbef7dd,
        0x1b588d40, 0xccd2017f, 0x6bb4e3bb, 0xdda26a7e, 0x3a59ff45,
        0x3e350a44, 0xbcb4cdd5, 0x72eacea8, 0xfa6484bb, 0x8d6612ae,
        0xbf3c6f47, 0xd29be463, 0x542f5d9e, 0xaec2771b, 0xf64e6370,
        0x740e0d8d, 0xe75b1357, 0xf8721671, 0xaf537d5d, 0x4040cb08,
        0x4eb4e2cc, 0x34d2466a, 0x0115af84, 0xe1b00428, 0x95983a1d,
        0x06b89fb4, 0xce6ea048, 0x6f3f3b82, 0x3520ab82, 0x011a1d4b,
        0x277227f8, 0x611560b1, 0xe7933fdc, 0xbb3a792b, 0x344525bd,
        0xa08839e1, 0x51ce794b, 0x2f32c9b7, 0xa01fbac9, 0xe01cc87e,
        0xbcc7d1f6, 0xcf0111c3, 0xa1e8aac7, 0x1a908749, 0xd44fbd9a,
        0xd0dadecb, 0xd50ada38, 0x0339c32a, 0xc6913667, 0x8df9317c,
        0xe0b12b4f, 0xf79e59b7, 0x43f5bb3a, 0xf2d519ff, 0x27d9459c,
        0xbf97222c, 0x15e6fc2a, 0x0f91fc71, 0x9b941525, 0xfae59361,
        0xceb69ceb, 0xc2a86459, 0x12baa8d1, 0xb6c1075e, 0xe3056a0c,
        0x10d25065, 0xcb03a442, 0xe0ec6e0e, 0x1698db3b, 0x4c98a0be,
        0x3278e964, 0x9f1f9532, 0xe0d392df, 0xd3a0342b, 0x8971f21e,
        0x1b0a7441, 0x4ba3348c, 0xc5be7120, 0xc37632d8, 0xdf359f8d,
        0x9b992f2e, 0xe60b6f47, 0x0fe3f11d, 0xe54cda54, 0x1edad891,
        0xce6279cf, 0xcd3e7e6f, 0x1618b166, 0xfd2c1d05, 0x848fd2c5,
        0xf6fb2299, 0xf523f357, 0xa6327623, 0x93a83531, 0x56cccd02,
        0xacf08162, 0x5a75ebb5, 0x6e163697, 0x88d273cc, 0xde966292,
        0x81b949d0, 0x4c50901b, 0x71c65614, 0xe6c6c7bd, 0x327a140a,
        0x45e1d006, 0xc3f27b9a, 0xc9aa53fd, 0x62a80f00, 0xbb25bfe2,
        0x35bdd2f6, 0x71126905, 0xb2040222, 0xb6cbcf7c, 0xcd769c2b,
        0x53113ec0, 0x1640e3d3, 0x38abbd60, 0x2547adf0, 0xba38209c,
        0xf746ce76, 0x77afa1c5, 0x20756060, 0x85cbfe4e, 0x8ae88dd8,
        0x7aaaf9b0, 0x4cf9aa7e, 0x1948c25c, 0x02fb8a8c, 0x01c36ae4,
        0xd6ebe1f9, 0x90d4f869, 0xa65cdea0, 0x3f09252d, 0xc208e69f,
        0xb74e6132, 0xce77e25b, 0x578fdfe3, 0x3ac372e6
    ];

    /**
     * @type {Array.<number>}
     * @const
     * @inner
     */
    var C_ORIG = [
        0x4f727068, 0x65616e42, 0x65686f6c, 0x64657253, 0x63727944,
        0x6f756274
    ];

    /**
     * @param {Array.<number>} lr
     * @param {number} off
     * @param {Array.<number>} P
     * @param {Array.<number>} S
     * @returns {Array.<number>}
     * @inner
     */
    function _encipher(lr, off, P, S) { // This is our bottleneck: 1714/1905 ticks / 90% - see profile.txt
        var n,
            l = lr[off],
            r = lr[off + 1];

        l ^= P[0];

        /*
        for (var i=0, k=BLOWFISH_NUM_ROUNDS-2; i<=k;)
            // Feistel substitution on left word
            n  = S[l >>> 24],
            n += S[0x100 | ((l >> 16) & 0xff)],
            n ^= S[0x200 | ((l >> 8) & 0xff)],
            n += S[0x300 | (l & 0xff)],
            r ^= n ^ P[++i],
            // Feistel substitution on right word
            n  = S[r >>> 24],
            n += S[0x100 | ((r >> 16) & 0xff)],
            n ^= S[0x200 | ((r >> 8) & 0xff)],
            n += S[0x300 | (r & 0xff)],
            l ^= n ^ P[++i];
        */

        //The following is an unrolled version of the above loop.
        //Iteration 0
        n  = S[l >>> 24];
        n += S[0x100 | ((l >> 16) & 0xff)];
        n ^= S[0x200 | ((l >> 8) & 0xff)];
        n += S[0x300 | (l & 0xff)];
        r ^= n ^ P[1];
        n  = S[r >>> 24];
        n += S[0x100 | ((r >> 16) & 0xff)];
        n ^= S[0x200 | ((r >> 8) & 0xff)];
        n += S[0x300 | (r & 0xff)];
        l ^= n ^ P[2];
        //Iteration 1
        n  = S[l >>> 24];
        n += S[0x100 | ((l >> 16) & 0xff)];
        n ^= S[0x200 | ((l >> 8) & 0xff)];
        n += S[0x300 | (l & 0xff)];
        r ^= n ^ P[3];
        n  = S[r >>> 24];
        n += S[0x100 | ((r >> 16) & 0xff)];
        n ^= S[0x200 | ((r >> 8) & 0xff)];
        n += S[0x300 | (r & 0xff)];
        l ^= n ^ P[4];
        //Iteration 2
        n  = S[l >>> 24];
        n += S[0x100 | ((l >> 16) & 0xff)];
        n ^= S[0x200 | ((l >> 8) & 0xff)];
        n += S[0x300 | (l & 0xff)];
        r ^= n ^ P[5];
        n  = S[r >>> 24];
        n += S[0x100 | ((r >> 16) & 0xff)];
        n ^= S[0x200 | ((r >> 8) & 0xff)];
        n += S[0x300 | (r & 0xff)];
        l ^= n ^ P[6];
        //Iteration 3
        n  = S[l >>> 24];
        n += S[0x100 | ((l >> 16) & 0xff)];
        n ^= S[0x200 | ((l >> 8) & 0xff)];
        n += S[0x300 | (l & 0xff)];
        r ^= n ^ P[7];
        n  = S[r >>> 24];
        n += S[0x100 | ((r >> 16) & 0xff)];
        n ^= S[0x200 | ((r >> 8) & 0xff)];
        n += S[0x300 | (r & 0xff)];
        l ^= n ^ P[8];
        //Iteration 4
        n  = S[l >>> 24];
        n += S[0x100 | ((l >> 16) & 0xff)];
        n ^= S[0x200 | ((l >> 8) & 0xff)];
        n += S[0x300 | (l & 0xff)];
        r ^= n ^ P[9];
        n  = S[r >>> 24];
        n += S[0x100 | ((r >> 16) & 0xff)];
        n ^= S[0x200 | ((r >> 8) & 0xff)];
        n += S[0x300 | (r & 0xff)];
        l ^= n ^ P[10];
        //Iteration 5
        n  = S[l >>> 24];
        n += S[0x100 | ((l >> 16) & 0xff)];
        n ^= S[0x200 | ((l >> 8) & 0xff)];
        n += S[0x300 | (l & 0xff)];
        r ^= n ^ P[11];
        n  = S[r >>> 24];
        n += S[0x100 | ((r >> 16) & 0xff)];
        n ^= S[0x200 | ((r >> 8) & 0xff)];
        n += S[0x300 | (r & 0xff)];
        l ^= n ^ P[12];
        //Iteration 6
        n  = S[l >>> 24];
        n += S[0x100 | ((l >> 16) & 0xff)];
        n ^= S[0x200 | ((l >> 8) & 0xff)];
        n += S[0x300 | (l & 0xff)];
        r ^= n ^ P[13];
        n  = S[r >>> 24];
        n += S[0x100 | ((r >> 16) & 0xff)];
        n ^= S[0x200 | ((r >> 8) & 0xff)];
        n += S[0x300 | (r & 0xff)];
        l ^= n ^ P[14];
        //Iteration 7
        n  = S[l >>> 24];
        n += S[0x100 | ((l >> 16) & 0xff)];
        n ^= S[0x200 | ((l >> 8) & 0xff)];
        n += S[0x300 | (l & 0xff)];
        r ^= n ^ P[15];
        n  = S[r >>> 24];
        n += S[0x100 | ((r >> 16) & 0xff)];
        n ^= S[0x200 | ((r >> 8) & 0xff)];
        n += S[0x300 | (r & 0xff)];
        l ^= n ^ P[16];

        lr[off] = r ^ P[BLOWFISH_NUM_ROUNDS + 1];
        lr[off + 1] = l;
        return lr;
    }

    /**
     * @param {Array.<number>} data
     * @param {number} offp
     * @returns {{key: number, offp: number}}
     * @inner
     */
    function _streamtoword(data, offp) {
        for (var i = 0, word = 0; i < 4; ++i)
            word = (word << 8) | (data[offp] & 0xff),
            offp = (offp + 1) % data.length;
        return { key: word, offp: offp };
    }

    /**
     * @param {Array.<number>} key
     * @param {Array.<number>} P
     * @param {Array.<number>} S
     * @inner
     */
    function _key(key, P, S) {
        var offset = 0,
            lr = [0, 0],
            plen = P.length,
            slen = S.length,
            sw;
        for (var i = 0; i < plen; i++)
            sw = _streamtoword(key, offset),
            offset = sw.offp,
            P[i] = P[i] ^ sw.key;
        for (i = 0; i < plen; i += 2)
            lr = _encipher(lr, 0, P, S),
            P[i] = lr[0],
            P[i + 1] = lr[1];
        for (i = 0; i < slen; i += 2)
            lr = _encipher(lr, 0, P, S),
            S[i] = lr[0],
            S[i + 1] = lr[1];
    }

    /**
     * Expensive key schedule Blowfish.
     * @param {Array.<number>} data
     * @param {Array.<number>} key
     * @param {Array.<number>} P
     * @param {Array.<number>} S
     * @inner
     */
    function _ekskey(data, key, P, S) {
        var offp = 0,
            lr = [0, 0],
            plen = P.length,
            slen = S.length,
            sw;
        for (var i = 0; i < plen; i++)
            sw = _streamtoword(key, offp),
            offp = sw.offp,
            P[i] = P[i] ^ sw.key;
        offp = 0;
        for (i = 0; i < plen; i += 2)
            sw = _streamtoword(data, offp),
            offp = sw.offp,
            lr[0] ^= sw.key,
            sw = _streamtoword(data, offp),
            offp = sw.offp,
            lr[1] ^= sw.key,
            lr = _encipher(lr, 0, P, S),
            P[i] = lr[0],
            P[i + 1] = lr[1];
        for (i = 0; i < slen; i += 2)
            sw = _streamtoword(data, offp),
            offp = sw.offp,
            lr[0] ^= sw.key,
            sw = _streamtoword(data, offp),
            offp = sw.offp,
            lr[1] ^= sw.key,
            lr = _encipher(lr, 0, P, S),
            S[i] = lr[0],
            S[i + 1] = lr[1];
    }

    /**
     * Internaly crypts a string.
     * @param {Array.<number>} b Bytes to crypt
     * @param {Array.<number>} salt Salt bytes to use
     * @param {number} rounds Number of rounds
     * @param {function(Error, Array.<number>=)=} callback Callback receiving the error, if any, and the resulting bytes. If
     *  omitted, the operation will be performed synchronously.
     *  @param {function(number)=} progressCallback Callback called with the current progress
     * @returns {!Array.<number>|undefined} Resulting bytes if callback has been omitted, otherwise `undefined`
     * @inner
     */
    function _crypt(b, salt, rounds, callback, progressCallback) {
        var cdata = C_ORIG.slice(),
            clen = cdata.length,
            err;

        // Validate
        if (rounds < 4 || rounds > 31) {
            err = Error("Illegal number of rounds (4-31): "+rounds);
            if (callback) {
                nextTick(callback.bind(this, err));
                return;
            } else
                throw err;
        }
        if (salt.length !== BCRYPT_SALT_LEN) {
            err =Error("Illegal salt length: "+salt.length+" != "+BCRYPT_SALT_LEN);
            if (callback) {
                nextTick(callback.bind(this, err));
                return;
            } else
                throw err;
        }
        rounds = (1 << rounds) >>> 0;

        var P, S, i = 0, j;

        //Use typed arrays when available - huge speedup!
        if (Int32Array) {
            P = new Int32Array(P_ORIG);
            S = new Int32Array(S_ORIG);
        } else {
            P = P_ORIG.slice();
            S = S_ORIG.slice();
        }

        _ekskey(salt, b, P, S);

        /**
         * Calcualtes the next round.
         * @returns {Array.<number>|undefined} Resulting array if callback has been omitted, otherwise `undefined`
         * @inner
         */
        function next() {
            if (progressCallback)
                progressCallback(i / rounds);
            if (i < rounds) {
                var start = Date.now();
                for (; i < rounds;) {
                    i = i + 1;
                    _key(b, P, S);
                    _key(salt, P, S);
                    if (Date.now() - start > MAX_EXECUTION_TIME)
                        break;
                }
            } else {
                for (i = 0; i < 64; i++)
                    for (j = 0; j < (clen >> 1); j++)
                        _encipher(cdata, j << 1, P, S);
                var ret = [];
                for (i = 0; i < clen; i++)
                    ret.push(((cdata[i] >> 24) & 0xff) >>> 0),
                    ret.push(((cdata[i] >> 16) & 0xff) >>> 0),
                    ret.push(((cdata[i] >> 8) & 0xff) >>> 0),
                    ret.push((cdata[i] & 0xff) >>> 0);
                if (callback) {
                    callback(null, ret);
                    return;
                } else
                    return ret;
            }
            if (callback)
                nextTick(next);
        }

        // Async
        if (typeof callback !== 'undefined') {
            next();

            // Sync
        } else {
            var res;
            while (true)
                if (typeof(res = next()) !== 'undefined')
                    return res || [];
        }
    }

    /**
     * Internally hashes a string.
     * @param {string} s String to hash
     * @param {?string} salt Salt to use, actually never null
     * @param {function(Error, string=)=} callback Callback receiving the error, if any, and the resulting hash. If omitted,
     *  hashing is perormed synchronously.
     *  @param {function(number)=} progressCallback Callback called with the current progress
     * @returns {string|undefined} Resulting hash if callback has been omitted, otherwise `undefined`
     * @inner
     */
    function _hash(s, salt, callback, progressCallback) {
        var err;
        if (typeof s !== 'string' || typeof salt !== 'string') {
            err = Error("Invalid string / salt: Not a string");
            if (callback) {
                nextTick(callback.bind(this, err));
                return;
            }
            else
                throw err;
        }

        // Validate the salt
        var minor, offset;
        if (salt.charAt(0) !== '$' || salt.charAt(1) !== '2') {
            err = Error("Invalid salt version: "+salt.substring(0,2));
            if (callback) {
                nextTick(callback.bind(this, err));
                return;
            }
            else
                throw err;
        }
        if (salt.charAt(2) === '$')
            minor = String.fromCharCode(0),
            offset = 3;
        else {
            minor = salt.charAt(2);
            if ((minor !== 'a' && minor !== 'b' && minor !== 'y') || salt.charAt(3) !== '$') {
                err = Error("Invalid salt revision: "+salt.substring(2,4));
                if (callback) {
                    nextTick(callback.bind(this, err));
                    return;
                } else
                    throw err;
            }
            offset = 4;
        }

        // Extract number of rounds
        if (salt.charAt(offset + 2) > '$') {
            err = Error("Missing salt rounds");
            if (callback) {
                nextTick(callback.bind(this, err));
                return;
            } else
                throw err;
        }
        var r1 = parseInt(salt.substring(offset, offset + 1), 10) * 10,
            r2 = parseInt(salt.substring(offset + 1, offset + 2), 10),
            rounds = r1 + r2,
            real_salt = salt.substring(offset + 3, offset + 25);
        s += minor >= 'a' ? "\x00" : "";

        var passwordb = stringToBytes(s),
            saltb = base64_decode(real_salt, BCRYPT_SALT_LEN);

        /**
         * Finishes hashing.
         * @param {Array.<number>} bytes Byte array
         * @returns {string}
         * @inner
         */
        function finish(bytes) {
            var res = [];
            res.push("$2");
            if (minor >= 'a')
                res.push(minor);
            res.push("$");
            if (rounds < 10)
                res.push("0");
            res.push(rounds.toString());
            res.push("$");
            res.push(base64_encode(saltb, saltb.length));
            res.push(base64_encode(bytes, C_ORIG.length * 4 - 1));
            return res.join('');
        }

        // Sync
        if (typeof callback == 'undefined')
            return finish(_crypt(passwordb, saltb, rounds));

        // Async
        else {
            _crypt(passwordb, saltb, rounds, function(err, bytes) {
                if (err)
                    callback(err, null);
                else
                    callback(null, finish(bytes));
            }, progressCallback);
        }
    }

    /**
     * Encodes a byte array to base64 with up to len bytes of input, using the custom bcrypt alphabet.
     * @function
     * @param {!Array.<number>} b Byte array
     * @param {number} len Maximum input length
     * @returns {string}
     * @expose
     */
    bcrypt.encodeBase64 = base64_encode;

    /**
     * Decodes a base64 encoded string to up to len bytes of output, using the custom bcrypt alphabet.
     * @function
     * @param {string} s String to decode
     * @param {number} len Maximum output length
     * @returns {!Array.<number>}
     * @expose
     */
    bcrypt.decodeBase64 = base64_decode;

    return bcrypt;
}));

 return module.exports;
})();
JsvBcrypt_.setRandomFallback(function (length) {
 const bytes = [];
 while (bytes.length < length) {
   const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid()+Utilities.getUuid(), Utilities.Charset.UTF_8);
   digest.forEach(function (b) { bytes.push(b & 255); });
 }
 return bytes.slice(0,length);
});

// =========================================================================
// PHASE C (ROUTE 2): EXPRESS POPRN / STMAS / APTRN SYNC + SKU GUARDRAIL + 3-WAY MATCHING
// =========================================================================
function getExpressSyncCtx_() {
  return { user: { EmpId: 'EXPRESS-SYNC', Name: 'Express Auto Sync', Role: 'Admin' } };
}

function enqueuePendingExpressMappings_(poNo, payload, unknownItems, ctx) {
  ensureSheetWithHeaders_(getActiveSs_(), 'PendingExpressMappings', NEW_SHEET_HEADERS.PendingExpressMappings);
  const existingRows = getSheetData_('PendingExpressMappings');
  const cleanPayload = Object.assign({}, payload || {}, { _deferUnknownSku: true });
  delete cleanPayload._lockAlreadyHeld;
  const payloadJson = JSON.stringify(cleanPayload);
  const poKey = String(poNo || '').trim().toLowerCase();
  const queued = [];
  let newInserted = 0;

  (unknownItems || []).forEach(u => {
    const skuNorm = normalizeExpressSku_(u.sku);
    if (!skuNorm) return;
    const matchRow = existingRows.find(r =>
      String(r.Status || '').toUpperCase() === 'PENDING' &&
      String(r.PONo || '').trim().toLowerCase() === poKey &&
      normalizeExpressSku_(r.ExpressSKU).toLowerCase() === skuNorm.toLowerCase()
    );
    if (matchRow) {
      updateSheetData_('PendingExpressMappings', 'MappingId', matchRow.MappingId, {
        ExpressName: String(u.name || matchRow.ExpressName || ''),
        ExpressUnit: String(u.unit || matchRow.ExpressUnit || 'ชิ้น'),
        Qty: Number(u.qty || matchRow.Qty || 0),
        SupplierCode: String(cleanPayload.supplierCode || matchRow.SupplierCode || ''),
        SupplierName: String(cleanPayload.supplierName || matchRow.SupplierName || ''),
        PODate: String(cleanPayload.poDate || matchRow.PODate || ''),
        ExpectedDate: String(cleanPayload.expectedDate || matchRow.ExpectedDate || ''),
        PoPayloadJson: payloadJson
      });
      queued.push({ mappingId: matchRow.MappingId, expressSku: skuNorm, updated: true });
    } else {
      const mappingId = generateId_('MAP');
      appendSheetData_('PendingExpressMappings', {
        MappingId: mappingId,
        PONo: String(poNo || '').trim(),
        ExpressSKU: skuNorm,
        ExpressName: String(u.name || ('Express ' + skuNorm)),
        ExpressUnit: String(u.unit || 'ชิ้น'),
        Qty: Number(u.qty || 0),
        SupplierCode: String(cleanPayload.supplierCode || ''),
        SupplierName: String(cleanPayload.supplierName || ''),
        PODate: String(cleanPayload.poDate || ''),
        ExpectedDate: String(cleanPayload.expectedDate || ''),
        Status: 'PENDING',
        PoPayloadJson: payloadJson,
        Source: String(cleanPayload.source || 'EXPRESS_DBF_POPRN'),
        ResolvedAction: '',
        ResolvedProductId: '',
        ResolvedSKU: '',
        ResolvedBy: '',
        ResolvedAt: '',
        CreatedAt: new Date()
      });
      newInserted++;
      queued.push({ mappingId: mappingId, expressSku: skuNorm, updated: false });
    }
  });

  if (newInserted > 0) {
    const skuPreview = unknownItems.slice(0, 3).map(x => x.sku).join(', ') + (unknownItems.length > 3 ? '...' : '');
    const msg = 'Express PO ' + poNo + ' พบสินค้าใหม่ยังไม่ได้ผูก SKU (' + skuPreview + ') กรุณาผูก SKU ก่อนสร้างแผนรับเข้าคลัง';
    appendNotification_(msg, 'Warning', 'Purchasing', 'รอผูก SKU Express', 'PendingExpressMapping', poNo);
    appendNotification_(msg, 'Warning', 'Warehouse', 'รอผูก SKU Express', 'PendingExpressMapping', poNo);
  }
  return queued;
}

function syncExpressPOsBatch_(rows, sourceTag) {
  const poList = Array.isArray(rows) ? rows : [];
  const ctx = getExpressSyncCtx_();
  ensureSheetWithHeaders_(getActiveSs_(), 'IncomingHeaders', NEW_SHEET_HEADERS.IncomingHeaders);
  ensureSheetWithHeaders_(getActiveSs_(), 'ExpressSkuAliases', NEW_SHEET_HEADERS.ExpressSkuAliases);
  ensureSheetWithHeaders_(getActiveSs_(), 'PendingExpressMappings', NEW_SHEET_HEADERS.PendingExpressMappings);

  const existingHeaders = getSheetData_('IncomingHeaders');
  const existingPoByNo = {};
  existingHeaders.forEach(h => {
    const pNo = String(h.PONo || '').trim().toLowerCase();
    if (pNo && String(h.BaseStatus || '') !== 'Cancelled') existingPoByNo[pNo] = h;
  });
  ensureStandalonePoColumns_();
  const allIncItems = getSheetData_('IncomingItems');
  const prodSkuById = {};
  getCachedProductCatalog_().forEach(p => { prodSkuById[String(p.ProductId)] = normalizeExpressSku_(p.SKU || ''); });

  let imported = 0;
  let deferred = 0;
  let alreadySynced = 0;
  let pricesBackfilled = 0;
  const errors = [];

  poList.forEach(po => {
    const poNo = String((po && po.poNo) || '').trim();
    if (!poNo) return;
    const existHdr = existingPoByNo[poNo.toLowerCase()];
    if (existHdr) {
      alreadySynced++;
      // Backfill real Express PO prices onto existing IncomingItems if still blank/0
      try {
        const expLines = Array.isArray(po.items) ? po.items : [];
        const curItems = allIncItems.filter(r => String(r.IncomingId) === String(existHdr.IncomingId));
        curItems.forEach(r => {
          if (Number(r.UnitPrice || 0) > 0) return;
          const rSku = prodSkuById[String(r.ProductId)] || '';
          const m = expLines.find(x => normalizeExpressSku_(x.sku || '') === rSku && Number(x.unitPrice || 0) > 0);
          if (m) {
            const qty = Number(r.POOrderedQty || m.qty || 0);
            const up = Number(m.unitPrice || 0);
            const dExpr = String(m.discountExpr || '').trim();
            const rawTot = Number(m.lineTotal || 0);
            const tot = rawTot > 0 ? rawTot : parseCascadingDiscount_(qty * up, dExpr).net;
            updateSheetData_('IncomingItems', 'IncomingItemId', r.IncomingItemId, {
              UnitPrice: up,
              DiscountExpr: dExpr,
              LineTotal: tot,
              NetUnitCost: qty > 0 ? Number((tot / qty).toFixed(4)) : up
            });
            pricesBackfilled++;
          }
        });
      } catch (_eBf) {}
      return;
    }
    try {
      const res = importExpressPO_(Object.assign({}, po, {
        _deferUnknownSku: true,
        source: String(sourceTag || po.source || 'EXPRESS_DBF_POPRN')
      }), ctx);
      if (res && res.data && res.data.deferred) {
        deferred++;
      } else {
        imported++;
        existingPoByNo[poNo.toLowerCase()] = { IncomingId: '' };
      }
    } catch (err) {
      errors.push({ poNo: poNo, error: err && err.message ? err.message : String(err) });
    }
  });

  return {
    success: true,
    total: poList.length,
    imported: imported,
    deferred: deferred,
    alreadySynced: alreadySynced,
    pricesBackfilled: pricesBackfilled,
    errors: errors,
    timestamp: new Date().toISOString()
  };
}

function getPendingExpressMappings_(payload, ctx) {
  ensureSheetWithHeaders_(getActiveSs_(), 'PendingExpressMappings', NEW_SHEET_HEADERS.PendingExpressMappings);
  ensureSheetWithHeaders_(getActiveSs_(), 'ExpressSkuAliases', NEW_SHEET_HEADERS.ExpressSkuAliases);
  const targetStatus = String((payload && payload.status) || 'PENDING').toUpperCase();
  const rows = getSheetData_('PendingExpressMappings');
  const products = getSheetData_('Products').filter(p => String(p.Status || 'Active') !== 'Inactive');
  const aliases = getSheetData_('ExpressSkuAliases');

  const pendingCount = rows.filter(r => String(r.Status || '').toUpperCase() === 'PENDING').length;
  const filtered = targetStatus === 'ALL'
    ? rows
    : rows.filter(r => String(r.Status || '').toUpperCase() === targetStatus);

  const mappings = filtered.map(r => {
    const expSku = String(r.ExpressSKU || '').toLowerCase();
    const expName = String(r.ExpressName || '').toLowerCase();
    const suggestions = products
      .map(p => {
        const pSku = String(p.SKU || '').toLowerCase();
        const pName = String(p.Name || '').toLowerCase();
        let score = 0;
        if (expSku && pSku === expSku) score += 100;
        else if (expSku && pSku.indexOf(expSku) !== -1) score += 60;
        else if (expSku && expSku.indexOf(pSku) !== -1 && pSku.length >= 3) score += 50;
        if (expName && pName && expName.split(/\s+/).some(tok => tok.length >= 3 && pName.indexOf(tok) !== -1)) score += 20;
        return { product: p, score: score };
      })
      .filter(s => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map(s => ({ ProductId: s.product.ProductId, SKU: s.product.SKU, Name: s.product.Name, Unit: s.product.Unit }));

    return {
      MappingId: r.MappingId,
      PONo: r.PONo,
      ExpressSKU: r.ExpressSKU,
      ExpressName: r.ExpressName,
      ExpressUnit: r.ExpressUnit,
      Qty: Number(r.Qty || 0),
      SupplierCode: r.SupplierCode,
      SupplierName: r.SupplierName,
      PODate: r.PODate,
      ExpectedDate: r.ExpectedDate,
      Status: r.Status,
      Source: r.Source,
      ResolvedAction: r.ResolvedAction,
      ResolvedProductId: r.ResolvedProductId,
      ResolvedSKU: r.ResolvedSKU,
      ResolvedBy: r.ResolvedBy,
      ResolvedAt: r.ResolvedAt,
      CreatedAt: r.CreatedAt,
      suggestions: suggestions
    };
  });

  return okResponse_('โหลดรายการรอผูก SKU Express สำเร็จ', {
    mappings: mappings,
    pendingCount: pendingCount,
    aliasCount: aliases.length
  });
}

function resolveExpressSkuMapping_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    ensureSheetWithHeaders_(getActiveSs_(), 'PendingExpressMappings', NEW_SHEET_HEADERS.PendingExpressMappings);
    ensureSheetWithHeaders_(getActiveSs_(), 'ExpressSkuAliases', NEW_SHEET_HEADERS.ExpressSkuAliases);

    const mappingId = String(payload.mappingId || '').trim();
    const mode = String(payload.mode || 'LINK').trim().toUpperCase();
    if (!['LINK', 'CREATE_NEW'].includes(mode)) fail_('INVALID_INPUT', 'รูปแบบการแก้ไขต้องเป็น LINK หรือ CREATE_NEW');

    const allMappings = getSheetData_('PendingExpressMappings');
    const targetRow = allMappings.find(r =>
      String(r.Status || '').toUpperCase() === 'PENDING' &&
      ((mappingId && String(r.MappingId) === mappingId) ||
       (payload.poNo && payload.expressSku &&
        String(r.PONo || '').trim().toLowerCase() === String(payload.poNo).trim().toLowerCase() &&
        normalizeExpressSku_(r.ExpressSKU).toLowerCase() === normalizeExpressSku_(payload.expressSku).toLowerCase()))
    );
    if (!targetRow) fail_('DATA_NOT_FOUND', 'ไม่พบรายการรอผูก SKU หรือถูกดำเนินการไปแล้ว');

    const expSkuNorm = normalizeExpressSku_(targetRow.ExpressSKU);
    const existingProducts = getSheetData_('Products');
    let targetProd = null;

    if (mode === 'LINK') {
      const targetProdId = String(payload.targetProductId || '').trim();
      const targetSkuNorm = normalizeExpressSku_(payload.targetSku || '');
      targetProd = existingProducts.find(p =>
        (targetProdId && String(p.ProductId) === targetProdId) ||
        (targetSkuNorm && normalizeExpressSku_(p.SKU).toLowerCase() === targetSkuNorm.toLowerCase())
      );
      if (!targetProd) fail_('DATA_NOT_FOUND', 'กรุณาเลือกสินค้าปลายทางในคลัง IMS เพื่อผูกกับรหัส Express');
    } else {
      const newSpec = payload.newProduct || {};
      const desiredSku = normalizeExpressSku_(newSpec.sku || expSkuNorm);
      if (!desiredSku) fail_('INVALID_INPUT', 'กรุณาระบุ SKU สำหรับสินค้าใหม่');
      const dup = existingProducts.find(p => normalizeExpressSku_(p.SKU).toLowerCase() === desiredSku.toLowerCase());
      if (dup) {
        targetProd = dup;
      } else {
        const newProdId = generateId_('PRD');
        targetProd = {
          ProductId: newProdId,
          SKU: desiredSku,
          Barcode: String(newSpec.barcode || ''),
          Name: String(newSpec.name || targetRow.ExpressName || ('Express ' + desiredSku)).trim(),
          Category: String(newSpec.category || 'อื่นๆ').trim(),
          Unit: String(newSpec.unit || targetRow.ExpressUnit || 'ชิ้น').trim(),
          PackSize: 1,
          UnitCost: Number(newSpec.unitCost || 0),
          MinStock: Number(newSpec.minStock || 0),
          Description: 'สร้างจากคิวยืนยันสินค้าใหม่ Express PO: ' + targetRow.PONo,
          Status: 'Active',
          CreatedAt: new Date(),
          UpdatedAt: new Date(),
          RequireLot: 'Yes'
        };
        appendSheetData_('Products', targetProd);
        invalidateReferenceCache_('products');
      }
    }

    const aliases = getSheetData_('ExpressSkuAliases');
    const existingAlias = aliases.find(a => normalizeExpressSku_(a.ExpressSKU).toLowerCase() === expSkuNorm.toLowerCase());
    if (existingAlias) {
      updateSheetData_('ExpressSkuAliases', 'AliasId', existingAlias.AliasId, {
        ProductId: targetProd.ProductId,
        TargetSKU: targetProd.SKU,
        LinkedBy: ctx.user.EmpId,
        LinkedAt: new Date(),
        Note: mode === 'LINK' ? ('Linked via ' + targetRow.PONo) : ('Created via ' + targetRow.PONo)
      });
    } else {
      appendSheetData_('ExpressSkuAliases', {
        AliasId: generateId_('ALS'),
        ExpressSKU: expSkuNorm,
        ExpressName: String(targetRow.ExpressName || ''),
        ProductId: targetProd.ProductId,
        TargetSKU: targetProd.SKU,
        LinkedBy: ctx.user.EmpId,
        LinkedAt: new Date(),
        Note: mode === 'LINK' ? ('Linked via ' + targetRow.PONo) : ('Created via ' + targetRow.PONo)
      });
    }

    const now = new Date();
    const resolvedRows = allMappings.filter(r =>
      String(r.Status || '').toUpperCase() === 'PENDING' &&
      normalizeExpressSku_(r.ExpressSKU).toLowerCase() === expSkuNorm.toLowerCase()
    );
    const affectedPOs = {};
    resolvedRows.forEach(r => {
      updateSheetData_('PendingExpressMappings', 'MappingId', r.MappingId, {
        Status: 'RESOLVED',
        ResolvedAction: mode,
        ResolvedProductId: targetProd.ProductId,
        ResolvedSKU: targetProd.SKU,
        ResolvedBy: ctx.user.EmpId,
        ResolvedAt: now
      });
      affectedPOs[String(r.PONo || '').trim()] = r;
    });

    const refreshed = getSheetData_('PendingExpressMappings');
    const existingHeaders = getSheetData_('IncomingHeaders');
    const autoImportedPOs = [];

    Object.keys(affectedPOs).forEach(poNo => {
      if (!poNo) return;
      const stillPending = refreshed.some(r =>
        String(r.Status || '').toUpperCase() === 'PENDING' &&
        String(r.PONo || '').trim().toLowerCase() === poNo.toLowerCase()
      );
      if (stillPending) return;
      const alreadyImported = existingHeaders.some(h =>
        String(h.PONo || '').trim().toLowerCase() === poNo.toLowerCase() &&
        String(h.BaseStatus || '') !== 'Cancelled'
      );
      if (alreadyImported) return;

      const sampleRow = affectedPOs[poNo];
      if (!sampleRow || !sampleRow.PoPayloadJson) return;
      try {
        const poPayload = JSON.parse(sampleRow.PoPayloadJson);
        poPayload._deferUnknownSku = true;
        poPayload._lockAlreadyHeld = true;
        const impRes = importExpressPO_(poPayload, ctx);
        if (impRes && impRes.data && !impRes.data.deferred) {
          autoImportedPOs.push(poNo);
        }
      } catch (eImp) {
        logAudit_(ctx.user.EmpId, 'Express PO Auto-Import After Mapping Error', { poNo: poNo, error: String(eImp && eImp.message ? eImp.message : eImp) });
      }
    });

    logAudit_(ctx.user.EmpId, 'Resolve Express SKU Mapping', {
      mappingId: targetRow.MappingId,
      expressSku: expSkuNorm,
      mode: mode,
      targetProductId: targetProd.ProductId,
      targetSku: targetProd.SKU,
      resolvedCount: resolvedRows.length,
      autoImportedPOs: autoImportedPOs
    });

    const msg = autoImportedPOs.length > 0
      ? ('ผูก SKU ' + expSkuNorm + ' -> ' + targetProd.SKU + ' และนำเข้า PO ' + autoImportedPOs.join(', ') + ' เข้าแผนสินค้าเข้าแล้ว')
      : ('ผูก SKU ' + expSkuNorm + ' -> ' + targetProd.SKU + ' เรียบร้อยแล้ว');

    return okResponse_(msg, {
      mappingId: targetRow.MappingId,
      expressSku: expSkuNorm,
      mode: mode,
      targetProduct: targetProd,
      resolvedCount: resolvedRows.length,
      autoImportedPOs: autoImportedPOs
    });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function dismissPendingExpressMapping_(payload, ctx) {
  ensureSheetWithHeaders_(getActiveSs_(), 'PendingExpressMappings', NEW_SHEET_HEADERS.PendingExpressMappings);
  const mappingId = String(payload.mappingId || '').trim();
  const poNo = String(payload.poNo || '').trim();
  if (!mappingId && !poNo) fail_('INVALID_INPUT', 'กรุณาระบุ mappingId หรือ poNo');

  const rows = getSheetData_('PendingExpressMappings');
  const targets = rows.filter(r =>
    String(r.Status || '').toUpperCase() === 'PENDING' &&
    ((mappingId && String(r.MappingId) === mappingId) ||
     (!mappingId && poNo && String(r.PONo || '').trim().toLowerCase() === poNo.toLowerCase()))
  );
  if (!targets.length) fail_('DATA_NOT_FOUND', 'ไม่พบรายการที่ต้องการปิด');

  const now = new Date();
  targets.forEach(r => {
    updateSheetData_('PendingExpressMappings', 'MappingId', r.MappingId, {
      Status: 'DISMISSED',
      ResolvedAction: 'DISMISSED',
      ResolvedBy: ctx.user.EmpId,
      ResolvedAt: now
    });
  });

  logAudit_(ctx.user.EmpId, 'Dismiss Pending Express Mapping', { mappingId: mappingId, poNo: poNo, count: targets.length });
  return okResponse_('ปิดรายการรอผูก SKU แล้ว ' + targets.length + ' รายการ', { dismissedCount: targets.length });
}

function syncExpressStockSnapshotsBatch_(rows, sourceTag) {
  const inputRows = Array.isArray(rows) ? rows : [];
  const headers = NEW_SHEET_HEADERS.ExpressStockSnapshots;
  const sheet = ensureSheetWithHeaders_(getActiveSs_(), 'ExpressStockSnapshots', headers);
  const existing = getSheetData_('ExpressStockSnapshots');
  const mapByKey = {};

  existing.forEach(r => {
    const skuNorm = normalizeExpressSku_(r.ExpressSKU).toUpperCase();
    const wh = String(r.WarehouseCode || 'WH-01').trim().toUpperCase();
    if (skuNorm) mapByKey[skuNorm + '||' + wh] = Object.assign({}, r);
  });

  const now = new Date();
  const todayStr = Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd');
  const src = String(sourceTag || 'EXPRESS_DBF_STMAS');
  let upserted = 0;

  inputRows.forEach(r => {
    const skuNorm = normalizeExpressSku_(r.express_sku || r.expressSku || r.sku || '').toUpperCase();
    if (!skuNorm) return;
    const wh = String(r.warehouse_code || r.warehouseCode || 'WH-01').trim().toUpperCase() || 'WH-01';
    const key = skuNorm + '||' + wh;
    const prev = mapByKey[key] || {};
    mapByKey[key] = {
      SnapshotId: prev.SnapshotId || generateId_('SNP'),
      ExpressSKU: skuNorm,
      ExpressName: String(r.name || r.expressName || prev.ExpressName || '').trim(),
      Unit: String(r.unit || prev.Unit || '').trim(),
      ExpressQty: Number(Number(r.qty || 0).toFixed(4)),
      ExpressUnitCost: Number(Number(r.avg_cost != null ? r.avg_cost : (r.unitCost || prev.ExpressUnitCost || 0)).toFixed(4)),
      WarehouseCode: wh,
      AsOfDate: String(r.asOfDate || todayStr),
      Source: src,
      UpdatedAt: now
    };
    upserted++;
  });

  const allValues = Object.keys(mapByKey).map(k => {
    const obj = mapByKey[k];
    return headers.map(h => obj[h] !== undefined ? obj[h] : '');
  });
  sheet.clearContents();
  sheet.getRange(1, 1, allValues.length + 1, headers.length).setValues([headers].concat(allValues));
  invalidateImsReqSheetCache_('ExpressStockSnapshots');

  // Keep IMS Products.Name in sync with Express STMAS.STKDES (display name only; ProductId & SKU untouched)
  let namesUpdated = 0;
  try {
    const expNameBySku = {};
    inputRows.forEach(r => {
      const skuNorm = normalizeExpressSku_(r.express_sku || r.expressSku || r.sku || '').toUpperCase();
      const expName = String(r.name || r.expressName || '').trim();
      if (skuNorm && expName) expNameBySku[skuNorm] = expName;
    });
    const prodSh = getActiveSs_().getSheetByName('Products');
    if (prodSh && Object.keys(expNameBySku).length > 0) {
      const pVals = prodSh.getDataRange().getValues();
      if (pVals.length > 1) {
        const pHdr = pVals[0];
        const iSku = pHdr.indexOf('SKU');
        const iName = pHdr.indexOf('Name');
        const iUpd = pHdr.indexOf('UpdatedAt');
        if (iSku >= 0 && iName >= 0) {
          for (let r = 1; r < pVals.length; r++) {
            const skuNorm = normalizeExpressSku_(pVals[r][iSku]).toUpperCase();
            const expName = expNameBySku[skuNorm];
            if (expName && String(pVals[r][iName] || '').trim() !== expName) {
              pVals[r][iName] = expName;
              if (iUpd >= 0) pVals[r][iUpd] = now;
              namesUpdated++;
            }
          }
          if (namesUpdated > 0) {
            prodSh.getRange(1, 1, pVals.length, pHdr.length).setValues(pVals);
            invalidateReferenceCache_('products');
            invalidateImsReqSheetCache_('Products');
          }
        }
      }
    }
  } catch (_eNmSync) {}

  return {
    success: true,
    synced: upserted,
    namesUpdated: namesUpdated,
    totalSnapshots: allValues.length,
    timestamp: now.toISOString()
  };
}

function syncExpressAPReceiptsBatch_(rows, sourceTag) {
  const inputRows = Array.isArray(rows) ? rows : [];
  const headers = NEW_SHEET_HEADERS.ExpressAPReceipts;
  const sheet = ensureSheetWithHeaders_(getActiveSs_(), 'ExpressAPReceipts', headers);
  const existing = getSheetData_('ExpressAPReceipts');
  const mapByKey = {};

  existing.forEach(r => {
    const doc = String(r.DocNo || '').trim().toUpperCase();
    const sku = normalizeExpressSku_(r.ExpressSKU).toUpperCase();
    if (doc && sku) mapByKey[doc + '||' + sku] = Object.assign({}, r);
  });

  const now = new Date();
  const src = String(sourceTag || 'EXPRESS_DBF_STCRD');
  let upserted = 0;

  inputRows.forEach(r => {
    const docNo = String(r.receiptNo || r.docNo || r.DocNo || '').trim().toUpperCase();
    const skuNorm = normalizeExpressSku_(r.sku || r.expressSku || r.ExpressSKU || '').toUpperCase();
    if (!docNo || !skuNorm) return;
    const key = docNo + '||' + skuNorm;
    const prev = mapByKey[key] || {};
    const qty = Number(Number(r.qty || 0).toFixed(4));
    const unitCost = Number(Number(r.unitCost || 0).toFixed(4));
    const amount = Number(Number(r.totalAmount != null ? r.totalAmount : (r.amount != null ? r.amount : qty * unitCost)).toFixed(2));
    mapByKey[key] = {
      APReceiptId: prev.APReceiptId || generateId_('APR'),
      DocNo: docNo,
      DocDate: String(r.receiptDate || r.docDate || r.DocDate || ''),
      DocType: String(r.docType || docNo.slice(0, 2) || 'RR').toUpperCase(),
      PONo: String(r.poNo || r.PONo || prev.PONo || '').trim(),
      SupplierCode: String(r.supplierCode || prev.SupplierCode || '').trim(),
      SupplierName: String(r.supplierName || prev.SupplierName || '').trim(),
      ExpressSKU: skuNorm,
      ExpressName: String(r.itemName || r.expressName || prev.ExpressName || '').trim(),
      Qty: qty,
      UnitCost: unitCost,
      Amount: amount,
      WarehouseCode: String(r.warehouseCode || 'WH-01').trim(),
      Status: String(r.status || 'BILLED'),
      Source: src,
      UpdatedAt: now
    };
    upserted++;
  });

  const allValues = Object.keys(mapByKey).map(k => {
    const obj = mapByKey[k];
    return headers.map(h => obj[h] !== undefined ? obj[h] : '');
  });
  sheet.clearContents();
  sheet.getRange(1, 1, allValues.length + 1, headers.length).setValues([headers].concat(allValues));
  invalidateImsReqSheetCache_('ExpressAPReceipts');

  return {
    success: true,
    synced: upserted,
    totalReceipts: allValues.length,
    timestamp: now.toISOString()
  };
}

function getExpress3WayMatching_(payload, ctx) {
  ensureSheetWithHeaders_(getActiveSs_(), 'ExpressSkuAliases', NEW_SHEET_HEADERS.ExpressSkuAliases);
  ensureSheetWithHeaders_(getActiveSs_(), 'PendingExpressMappings', NEW_SHEET_HEADERS.PendingExpressMappings);
  ensureSheetWithHeaders_(getActiveSs_(), 'ExpressStockSnapshots', NEW_SHEET_HEADERS.ExpressStockSnapshots);
  ensureSheetWithHeaders_(getActiveSs_(), 'ExpressAPReceipts', NEW_SHEET_HEADERS.ExpressAPReceipts);

  const products = getSheetData_('Products');
  const aliases = getSheetData_('ExpressSkuAliases');
  const suppliers = getSheetData_('Suppliers');
  const headers = getSheetData_('IncomingHeaders').filter(h => !String(h.IncomingId || '').startsWith('PR-') && String(h.BaseStatus || '') !== 'Cancelled');
  const items = getSheetData_('IncomingItems').filter(it => !String(it.IncomingId || '').startsWith('PR-') && !String(it.BaseStatus || '').startsWith('PR_') && String(it.BaseStatus || '') !== 'Cancelled');
  const snapshots = getSheetData_('ExpressStockSnapshots');
  const apReceipts = getSheetData_('ExpressAPReceipts');
  const stockBalances = getSheetData_('StockBalances');
  const pendingCount = getSheetData_('PendingExpressMappings').filter(r => String(r.Status || '').toUpperCase() === 'PENDING').length;

  const prodById = {};
  const prodBySku = {};
  products.forEach(p => {
    prodById[String(p.ProductId)] = p;
    if (p.SKU) prodBySku[normalizeExpressSku_(p.SKU).toUpperCase()] = p;
  });
  aliases.forEach(a => {
    const expKey = normalizeExpressSku_(a.ExpressSKU).toUpperCase();
    const target = prodById[String(a.ProductId || '')] || prodBySku[normalizeExpressSku_(a.TargetSKU).toUpperCase()];
    if (expKey && target && !prodBySku[expKey]) prodBySku[expKey] = target;
  });

  const supMap = {};
  suppliers.forEach(s => { supMap[String(s.SupplierId)] = s.SupplierName || s.Name || s.SupplierCode || ''; });

  const itemsByIncId = {};
  items.forEach(it => {
    const id = String(it.IncomingId || '');
    if (!itemsByIncId[id]) itemsByIncId[id] = [];
    itemsByIncId[id].push(it);
  });

  const apByPo = {};
  const unlinkedApBills = [];
  let lastApSyncAt = '';
  apReceipts.forEach(r => {
    if (r.UpdatedAt && String(r.UpdatedAt) > lastApSyncAt) lastApSyncAt = String(r.UpdatedAt);
    const poKey = String(r.PONo || '').trim().toUpperCase();
    if (!poKey) {
      unlinkedApBills.push(r);
      return;
    }
    if (!apByPo[poKey]) {
      apByPo[poKey] = { totalQty: 0, totalAmount: 0, docNos: [], lastDocDate: '', bySku: {} };
    }
    const qty = Number(r.Qty || 0);
    apByPo[poKey].totalQty += qty;
    apByPo[poKey].totalAmount += Number(r.Amount || 0);
    if (r.DocNo && apByPo[poKey].docNos.indexOf(r.DocNo) === -1) apByPo[poKey].docNos.push(r.DocNo);
    if (r.DocDate && String(r.DocDate) > apByPo[poKey].lastDocDate) apByPo[poKey].lastDocDate = String(r.DocDate);
    const resolvedProd = prodBySku[normalizeExpressSku_(r.ExpressSKU).toUpperCase()];
    const matchKey = resolvedProd ? normalizeExpressSku_(resolvedProd.SKU).toUpperCase() : normalizeExpressSku_(r.ExpressSKU).toUpperCase();
    apByPo[poKey].bySku[matchKey] = (apByPo[poKey].bySku[matchKey] || 0) + qty;
  });

  const poComparison = headers.map(h => {
    const poNo = String(h.PONo || h.IncomingId || '').trim();
    const poKey = poNo.toUpperCase();
    const poItems = itemsByIncId[String(h.IncomingId)] || [];
    const poQty = poItems.reduce((s, it) => s + Number(it.POOrderedQty || it.ScheduledQty || 0), 0);
    const grQty = poItems.reduce((s, it) => s + Number(it.ReceivedQty || 0), 0);
    const apInfo = apByPo[poKey] || { totalQty: 0, totalAmount: 0, docNos: [], lastDocDate: '', bySku: {} };
    const expBilledQty = Number(apInfo.totalQty.toFixed(4));
    const varGrVsBill = Number((grQty - expBilledQty).toFixed(4));
    const varPoVsGr = Number((poQty - grQty).toFixed(4));

    let matchStatus = 'WAITING_GR';
    let statusLabel = 'เปิด PO แล้ว รอคลังรับเข้า';
    if (grQty > 0 && expBilledQty === 0) {
      matchStatus = 'PENDING_BILLING';
      statusLabel = 'คลังรับของแล้ว รอบัญชี Express คีย์บิล';
    } else if (grQty > expBilledQty + 0.0001) {
      matchStatus = 'PENDING_BILLING';
      statusLabel = 'รับเข้ามากกว่าบิล Express (' + Number((grQty - expBilledQty).toFixed(2)) + ')';
    } else if (grQty === 0 && expBilledQty > 0) {
      matchStatus = 'BILLED_WAITING_GR';
      statusLabel = 'Express คีย์บิลแล้ว รอคลังรับเข้า';
    } else if (poQty > 0 && grQty === 0 && expBilledQty === 0) {
      matchStatus = 'WAITING_GR';
      statusLabel = 'เปิด PO แล้ว รอคลังรับเข้า';
    } else if (Math.abs(grQty - expBilledQty) <= 0.0001 && Math.abs(poQty - grQty) <= 0.0001) {
      matchStatus = 'MATCHED';
      statusLabel = 'ตรงกันครบ 3 ทาง (PO = GR = บิล Express)';
    } else if (Math.abs(grQty - expBilledQty) <= 0.0001) {
      matchStatus = 'MATCHED_PARTIAL';
      statusLabel = 'GR ตรงกับบิล Express (รับบางส่วนของ PO)';
    } else {
      matchStatus = 'QTY_VARIANCE';
      statusLabel = 'ยอดบิล Express สูงกว่ายอดรับคลัง';
    }

    return {
      incomingId: h.IncomingId,
      poNo: poNo,
      poDate: h.PODate || '',
      expectedDate: h.ExpectedDate || '',
      supplierName: supMap[String(h.SupplierId)] || h.SupplierId || '-',
      baseStatus: h.BaseStatus || '',
      poQty: Number(poQty.toFixed(4)),
      grQty: Number(grQty.toFixed(4)),
      expressBilledQty: expBilledQty,
      billedAmount: Number(apInfo.totalAmount.toFixed(2)),
      varianceGrVsBill: varGrVsBill,
      variancePoVsGr: varPoVsGr,
      billedDocNos: apInfo.docNos,
      lastBilledDate: apInfo.lastDocDate,
      matchStatus: matchStatus,
      statusLabel: statusLabel
    };
  });

  const priorityOrder = { PENDING_BILLING: 1, QTY_VARIANCE: 2, BILLED_WAITING_GR: 3, WAITING_GR: 4, MATCHED_PARTIAL: 5, MATCHED: 6 };
  poComparison.sort((a, b) => (priorityOrder[a.matchStatus] || 9) - (priorityOrder[b.matchStatus] || 9) || String(b.poDate).localeCompare(String(a.poDate)));

  const imsQtyByProd = {};
  stockBalances.forEach(b => {
    const pid = String(b.ProductId || '');
    if (pid) imsQtyByProd[pid] = (imsQtyByProd[pid] || 0) + Number(b.Qty || 0);
  });

  const snapAgg = {};
  let lastStockSyncAt = '';
  snapshots.forEach(s => {
    if (s.UpdatedAt && String(s.UpdatedAt) > lastStockSyncAt) lastStockSyncAt = String(s.UpdatedAt);
    const expSku = normalizeExpressSku_(s.ExpressSKU).toUpperCase();
    if (!expSku) return;
    const prod = prodBySku[expSku];
    const groupKey = prod ? String(prod.ProductId) : ('UNMAPPED::' + expSku);
    if (!snapAgg[groupKey]) {
      snapAgg[groupKey] = {
        sku: prod ? prod.SKU : expSku,
        expressSku: expSku,
        expressName: s.ExpressName || (prod ? prod.Name : expSku),
        productId: prod ? prod.ProductId : '',
        productName: prod ? prod.Name : (s.ExpressName || expSku),
        unit: (prod && prod.Unit) || s.Unit || 'ชิ้น',
        unitCost: Number((prod && Number(prod.UnitCost) > 0 ? prod.UnitCost : s.ExpressUnitCost) || 0),
        expressCost: Number(s.ExpressUnitCost || 0),
        expressQty: 0,
        warehouseCodes: [],
        asOfDate: s.AsOfDate || '',
        isMapped: !!prod
      };
    }
    snapAgg[groupKey].expressQty += Number(s.ExpressQty || 0);
    if (s.WarehouseCode && snapAgg[groupKey].warehouseCodes.indexOf(s.WarehouseCode) === -1) {
      snapAgg[groupKey].warehouseCodes.push(s.WarehouseCode);
    }
  });

  const stockVariance = Object.keys(snapAgg).map(k => {
    const row = snapAgg[k];
    const imsQty = row.productId ? Number((imsQtyByProd[row.productId] || 0).toFixed(4)) : 0;
    const expQty = Number(row.expressQty.toFixed(4));
    const diffQty = Number((expQty - imsQty).toFixed(4));
    const diffValue = Number((diffQty * row.unitCost).toFixed(2));
    let status = 'MATCH';
    if (!row.isMapped) status = 'UNMAPPED_SKU';
    else if (diffQty > 0.0001) status = 'SURPLUS';
    else if (diffQty < -0.0001) status = 'SHORTAGE';

    return Object.assign({}, row, {
      expressQty: expQty,
      imsQty: imsQty,
      diffQty: diffQty,
      diffValue: diffValue,
      status: status
    });
  }).sort((a, b) => Math.abs(b.diffQty) - Math.abs(a.diffQty));

  const summary = {
    totalPOs: poComparison.length,
    matchedPOs: poComparison.filter(p => p.matchStatus === 'MATCHED').length,
    pendingBillingPOs: poComparison.filter(p => p.matchStatus === 'PENDING_BILLING').length,
    variancePOs: poComparison.filter(p => p.matchStatus === 'QTY_VARIANCE' || p.matchStatus === 'BILLED_WAITING_GR').length,
    totalSnapshotSkus: stockVariance.length,
    stockVarianceCount: stockVariance.filter(s => Math.abs(s.diffQty) > 0.0001).length,
    unmappedSnapshotCount: stockVariance.filter(s => !s.isMapped).length,
    pendingMappingsCount: pendingCount
  };

  return okResponse_('ประมวลผล 3-Way Matching สำเร็จ', {
    summary: summary,
    poComparison: poComparison,
    stockVariance: stockVariance,
    unlinkedApBills: unlinkedApBills,
    lastStockSyncAt: lastStockSyncAt,
    lastApSyncAt: lastApSyncAt
  });
}

// =========================================================================
// PHASE 4: STOCK ANOMALY / VARIANCE & REORDER SUGGESTION REPORT + DIGEST
// =========================================================================
function buildImsAnomalyAndReorderReport_(params) {
  params = params || {};
  const lookbackDays = Math.max(14, Math.min(180, Number(params.lookbackDays || 60)));
  const coverDays = Math.max(7, Math.min(90, Number(params.coverDays || 30)));
  const leadWarningDays = Math.max(3, Math.min(45, Number(params.leadWarningDays || 14)));

  const products = getCachedProductCatalog_().filter(p => String(p.Status || 'Active').toLowerCase() !== 'inactive');
  const prodById = {};
  const prodBySku = {};
  products.forEach(p => {
    prodById[String(p.ProductId)] = p;
    const skuKey = normalizeExpressSku_(p.SKU || '');
    if (skuKey) prodBySku[skuKey] = p;
    if (p.ExpressSKU) {
      const expKey = normalizeExpressSku_(p.ExpressSKU);
      if (expKey) prodBySku[expKey] = p;
    }
  });

  const whMap = {};
  getCachedWarehouses_().forEach(w => {
    whMap[String(w.WarehouseId)] = w.WarehouseName || w.Name || w.WarehouseId;
  });

  const balances = getSheetData_('StockBalances');
  const onHandByProd = {};
  const negativeStock = [];
  balances.forEach(b => {
    const pid = String(b.ProductId || '').trim();
    const qty = Number(b.Qty || 0);
    if (!pid) return;
    onHandByProd[pid] = Number(((onHandByProd[pid] || 0) + qty).toFixed(3));
    if (qty < -0.0001) {
      const p = prodById[pid] || {};
      negativeStock.push({
        productId: pid,
        sku: p.SKU || pid,
        name: p.Name || '-',
        unit: p.Unit || '',
        warehouseId: b.WarehouseId || '',
        warehouseName: whMap[String(b.WarehouseId || '')] || b.WarehouseId || '-',
        qty: Number(qty.toFixed(3))
      });
    }
  });
  negativeStock.sort((a, b) => a.qty - b.qty);

  // 1. Express vs IMS Stock Variance
  const expressVariances = [];
  try {
    const snaps = getSheetData_('ExpressStockSnapshots');
    snaps.forEach(s => {
      const expSku = String(s.ExpressSKU || '').trim();
      if (!expSku) return;
      const matched = (s.MatchedProductId && prodById[String(s.MatchedProductId)]) || prodBySku[normalizeExpressSku_(expSku)] || null;
      if (!matched) return;
      const imsQty = Number(onHandByProd[String(matched.ProductId)] || 0);
      const expQty = Number(s.ExpressQty || 0);
      const diffQty = Number((imsQty - expQty).toFixed(3));
      if (Math.abs(diffQty) > 0.01) {
        const unitCost = Number(s.ExpressUnitCost || matched.UnitCost || 0);
        expressVariances.push({
          productId: matched.ProductId,
          sku: matched.SKU || expSku,
          expressSku: expSku,
          name: matched.Name || s.ExpressName || '-',
          unit: matched.Unit || s.Unit || '',
          imsQty: imsQty,
          expressQty: expQty,
          diffQty: diffQty,
          unitCost: unitCost,
          diffValue: Number((diffQty * unitCost).toFixed(2))
        });
      }
    });
    expressVariances.sort((a, b) => Math.abs(b.diffValue || b.diffQty) - Math.abs(a.diffValue || a.diffQty));
  } catch (_eExpVar) {}

  // 2. Recent 30-day Cycle Count Variances
  const nowMs = Date.now();
  const cutoff30Ms = nowMs - (30 * 86400000);
  const recentCountVariances = [];
  try {
    getSheetData_('StockCounts').forEach(c => {
      const diff = Number(c.Diff || 0);
      if (Math.abs(diff) <= 0.0001) return;
      const dStr = String(c.CountDate || c.Timestamp || '').slice(0, 10);
      const dMs = dStr ? Date.parse(dStr) : NaN;
      if (!isNaN(dMs) && dMs < cutoff30Ms) return;
      const p = prodById[String(c.ProductId)] || {};
      recentCountVariances.push({
        countId: c.CountId || '',
        countDate: dStr,
        warehouseName: whMap[String(c.WarehouseId || '')] || c.WarehouseId || '-',
        sku: p.SKU || c.ProductId || '-',
        name: p.Name || '-',
        systemQty: Number(c.SystemQty || 0),
        actualQty: Number(c.ActualQty || 0),
        diff: Number(diff.toFixed(3)),
        status: c.Status || 'Pending'
      });
    });
    recentCountVariances.sort((a, b) => String(b.countDate).localeCompare(String(a.countDate)));
  } catch (_eCntVar) {}

  // 3. Reorder Suggestions from 60-day Issue/Sale velocity + Incoming POs + MinStock
  const cutoffOutMs = nowMs - (lookbackDays * 86400000);
  const totalOutByProd = {};
  try {
    getSheetData_('Transactions').forEach(t => {
      const tp = String(t.TxType || t.Type || '').toLowerCase();
      if (tp !== 'issue' && tp !== 'sale' && tp !== 'outbound' && tp !== 'dispatch') return;
      const st = String(t.Status || 'Active').toLowerCase();
      if (st === 'cancelled' || st === 'void') return;
      const dStr = String(t.Date || t.Timestamp || '').slice(0, 10);
      const dMs = dStr ? Date.parse(dStr) : NaN;
      if (isNaN(dMs) || dMs < cutoffOutMs) return;
      const pid = String(t.ProductId || '').trim();
      const q = Math.abs(Number(t.Qty || 0));
      if (pid && q > 0) totalOutByProd[pid] = Number(((totalOutByProd[pid] || 0) + q).toFixed(3));
    });
  } catch (_eTxOut) {}

  const incomingByProd = {};
  try {
    const openIncHeaders = {};
    getSheetData_('IncomingHeaders').forEach(h => {
      const st = String(h.Status || '').toUpperCase();
      if (st !== 'COMPLETED' && st !== 'CLOSED' && st !== 'CANCELLED') {
        openIncHeaders[String(h.IncomingId)] = true;
      }
    });
    getSheetData_('IncomingItems').forEach(it => {
      if (!openIncHeaders[String(it.IncomingId)]) return;
      const rem = Math.max(0, Number(it.ExpectedQty || 0) - Number(it.ReceivedQty || 0));
      const pid = String(it.ProductId || '').trim();
      if (pid && rem > 0) incomingByProd[pid] = Number(((incomingByProd[pid] || 0) + rem).toFixed(3));
    });
  } catch (_eInc) {}

  const reorderSuggestions = [];
  const isStretchFilmRe = /ฟิล์มยืด|ฟิล์มพันมือ|ฟิล์มเครื่อง|Hand\s*Roll|Machine\s*Roll|Slit/i;
  products.forEach(p => {
    // Exclude in-house manufactured stretch film from Reorder (purchasing) suggestions
    if (isStretchFilmRe.test(String(p.Name || '')) || isStretchFilmRe.test(String(p.Category || ''))) return;
    const pid = String(p.ProductId);
    const onHand = Number(onHandByProd[pid] || 0);
    const incoming = Number(incomingByProd[pid] || 0);
    const available = Number((onHand + incoming).toFixed(3));
    const minStock = Math.max(0, Number(p.MinStock || 0));
    const totalOut = Number(totalOutByProd[pid] || 0);
    const avgDailyOut = totalOut > 0 ? Number((totalOut / lookbackDays).toFixed(3)) : 0;
    const daysOfSupply = avgDailyOut > 0 ? Math.floor(Math.max(0, available) / avgDailyOut) : 999;

    const belowMin = minStock > 0 && available <= minStock;
    const lowDays = avgDailyOut > 0 && daysOfSupply <= leadWarningDays;
    if (!belowMin && !lowDays) return;

    const targetQty = Math.max(minStock * 2, Math.ceil(avgDailyOut * coverDays));
    const suggestedOrderQty = Math.max(1, Math.ceil(targetQty - available));
    const urgency = onHand <= 0 ? 'OUT_OF_STOCK' : (daysOfSupply <= 7 ? 'CRITICAL' : 'REORDER');
    reorderSuggestions.push({
      productId: pid,
      sku: p.SKU || pid,
      name: p.Name || '-',
      category: p.Category || '',
      unit: p.Unit || '',
      onHandQty: onHand,
      incomingQty: incoming,
      minStock: minStock,
      totalOut60d: totalOut,
      avgDailyOut: avgDailyOut,
      daysOfSupply: daysOfSupply >= 999 ? null : daysOfSupply,
      suggestedOrderQty: suggestedOrderQty,
      urgency: urgency
    });
  });

  const urgRank = { OUT_OF_STOCK: 0, CRITICAL: 1, REORDER: 2 };
  reorderSuggestions.sort((a, b) => {
    if (urgRank[a.urgency] !== urgRank[b.urgency]) return urgRank[a.urgency] - urgRank[b.urgency];
    return Number(b.avgDailyOut || 0) - Number(a.avgDailyOut || 0);
  });

  return {
    asOfDate: Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd'),
    lookbackDays: lookbackDays,
    coverDays: coverDays,
    kpi: {
      totalSkus: products.length,
      negativeStockCount: negativeStock.length,
      expressVarianceCount: expressVariances.length,
      countVariance30d: recentCountVariances.length,
      reorderCount: reorderSuggestions.length,
      outOfStockReorderCount: reorderSuggestions.filter(r => r.urgency === 'OUT_OF_STOCK').length
    },
    negativeStock: negativeStock,
    expressVariances: expressVariances,
    recentCountVariances: recentCountVariances,
    reorderSuggestions: reorderSuggestions
  };
}

function getImsAnomalyReorderReport_(payload, ctx) {
  const report = buildImsAnomalyAndReorderReport_(payload || {});
  return okResponse_('โหลดรายงานผลต่างสต๊อกและแนะนำสั่งซื้อสำเร็จ', report);
}

function sendImsAnomalyReorderDigest_(payload, ctx) {
  const report = buildImsAnomalyAndReorderReport_(payload || {});
  if (payload && payload.emailTo) report.emailTo = String(payload.emailTo).trim();
  if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendImsAnomalyAndReorderDigest === 'function') {
    JSV_NOTIFY.sendImsAnomalyAndReorderDigest(report);
  }
  logAudit_(ctx && ctx.user ? ctx.user.EmpId : 'SYSTEM', 'Send IMS Anomaly & Reorder Digest', JSON.stringify(report.kpi));
  return okResponse_('ส่งรายงานยอดสต๊อกผิดปกติ & แนะนำสั่งซื้อเข้า Email และ Telegram เรียบร้อยแล้ว', { kpi: report.kpi });
}

// =========================================================================
// STANDALONE IMS PURCHASE ORDER (MULTI-TIER % DISCOUNT + SPLIT DELIVERY)
// =========================================================================
function parseCascadingDiscount_(grossAmount, discountExpr) {
  const gross = Math.max(0, Number(grossAmount || 0));
  const expr = String(discountExpr || '').trim();
  if (!expr || gross <= 0) {
    return { gross: Number(gross.toFixed(2)), net: Number(gross.toFixed(2)), discountAmount: 0, expr: '' };
  }
  let cur = gross;
  const tokens = expr.split(/[,+]+/).map(s => s.trim()).filter(Boolean);
  tokens.forEach(tok => {
    if (tok.endsWith('%')) {
      const pct = Number(tok.slice(0, -1).replace(/[^\d.-]/g, ''));
      if (Number.isFinite(pct) && pct > 0 && pct <= 100) {
        cur = cur * (1 - pct / 100);
      }
    } else {
      const amt = Number(tok.replace(/[^\d.-]/g, ''));
      if (Number.isFinite(amt) && amt > 0) {
        cur = Math.max(0, cur - amt);
      }
    }
  });
  const net = Number(Math.max(0, cur).toFixed(2));
  const discountAmount = Number(Math.max(0, gross - net).toFixed(2));
  return { gross: Number(gross.toFixed(2)), net: net, discountAmount: discountAmount, expr: expr };
}

function ensureStandalonePoColumns_() {
  const ss = getActiveSs_();
  const hSheet = ss.getSheetByName('IncomingHeaders');
  if (hSheet) {
    addMissingHeaders_(hSheet, [
      'Source','Subtotal','HeaderDiscountExpr','HeaderDiscountAmt','BeforeVat','VatRate','VatAmount','GrandTotal',
      'CreditDays','PaymentTerm','SupplierCodeSnap','SupplierNameSnap','SupplierTaxId','SupplierAddress','SupplierPhone',
      'TransportBy','ApproverName'
    ]);
  }
  const iSheet = ss.getSheetByName('IncomingItems');
  if (iSheet) {
    addMissingHeaders_(iSheet, [
      'UnitPrice','DiscountExpr','DiscountAmount','NetUnitCost','LineTotal','Cartons','RemainderQty'
    ]);
  }
  if (!ss.getSheetByName('IncomingSchedules')) {
    const sh = ss.insertSheet('IncomingSchedules');
    sh.getRange(1, 1, 1, NEW_SHEET_HEADERS.IncomingSchedules.length).setValues([NEW_SHEET_HEADERS.IncomingSchedules]);
    sh.setFrozenRows(1);
  }
}

function nextStandalonePoNumber_() {
  const now = new Date();
  const ym = Utilities.formatDate(now, 'Asia/Bangkok', 'yyyyMM');
  const prefix = 'PO-' + ym + '-';
  let maxSeq = 0;
  getSheetData_('IncomingHeaders').forEach(h => {
    const p = String(h.PONo || '').trim().toUpperCase();
    if (p.indexOf(prefix) === 0) {
      const n = Number(p.slice(prefix.length).replace(/\D/g, ''));
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  });
  return prefix + String(maxSeq + 1).padStart(4, '0');
}

function createStandalonePO_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureStandalonePoColumns_();
    const lines = Array.isArray(payload.items) ? payload.items : [];
    if (!lines.length) fail_('INVALID_INPUT', 'กรุณาเพิ่มรายการสินค้าอย่างน้อย 1 รายการ');
    const wh = ensureActiveWarehouse_(payload.warehouseId || payload.WarehouseId);
    const poDate = String(payload.poDate || Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd')).slice(0, 10);
    const schedulesIn = Array.isArray(payload.schedules) ? payload.schedules.filter(s => s && String(s.scheduledDate || '').trim() && Number(s.scheduledQty || 0) > 0) : [];
    const expectedDate = String(payload.expectedDate || (schedulesIn[0] && schedulesIn[0].scheduledDate) || poDate).slice(0, 10);
    const poNo = String(payload.poNo || '').trim() || nextStandalonePoNumber_();
    const incomingId = generateId_('INC');
    const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');

    const suppliers = getSheetData_('Suppliers');
    const supObj = payload.supplierId ? suppliers.find(s => String(s.SupplierId) === String(payload.supplierId)) : null;
    const supName = String(payload.supplierName || (supObj && supObj.SupplierName) || '').trim();
    if (!supName) fail_('INVALID_INPUT', 'กรุณาระบุชื่อผู้จำหน่าย (Supplier)');

    const prodMap = {};
    getCachedProductCatalog_().forEach(p => { prodMap[String(p.ProductId)] = p; });

    let subtotal = 0;
    const preparedItems = [];
    lines.forEach(ln => {
      const prod = prodMap[String(ln.productId || '')];
      if (!prod) fail_('INVALID_PRODUCT', 'ไม่พบสินค้าในฐานข้อมูล (' + String(ln.productId || '-') + ')');
      const qty = Number(ln.qty || 0);
      const unitPrice = Math.max(0, Number(ln.unitPrice || 0));
      if (!Number.isFinite(qty) || qty <= 0) fail_('INVALID_QTY', 'จำนวนสั่งซื้อต้องมากกว่า 0 (' + prod.SKU + ')');
      const gross = qty * unitPrice;
      const discRes = parseCascadingDiscount_(gross, ln.discountExpr || '');
      const netUnitCost = qty > 0 ? Number((discRes.net / qty).toFixed(4)) : 0;
      const packSize = Math.max(0, Number(ln.packSize || prod.PackSize || 0));
      const cartons = ln.cartons !== undefined && ln.cartons !== '' ? Number(ln.cartons) : (packSize > 0 ? Math.floor(qty / packSize) : 0);
      const remQty = ln.remainderQty !== undefined && ln.remainderQty !== '' ? Number(ln.remainderQty) : (packSize > 0 ? Number((qty % packSize).toFixed(3)) : 0);
      subtotal = Number((subtotal + discRes.net).toFixed(2));
      preparedItems.push({
        IncomingItemId: generateId_('INI'),
        IncomingId: incomingId,
        ProductId: prod.ProductId,
        POOrderedQty: qty,
        ScheduledQty: qty,
        ReceivedQty: 0,
        CancelledRemainingQty: 0,
        RemainingQty: qty,
        Unit: String(ln.unit || prod.Unit || 'ชิ้น'),
        ExpectedDate: expectedDate,
        BaseStatus: 'Confirmed',
        DueStatus: 'OnSchedule',
        Note: String(ln.note || ''),
        CreatedAt: nowStr,
        UpdatedAt: nowStr,
        LotNo: '',
        UnitPrice: unitPrice,
        DiscountExpr: discRes.expr,
        DiscountAmount: discRes.discountAmount,
        NetUnitCost: netUnitCost,
        LineTotal: discRes.net,
        Cartons: cartons,
        RemainderQty: remQty
      });
    });

    const hdrDiscRes = parseCascadingDiscount_(subtotal, payload.headerDiscountExpr || '');
    const beforeVat = hdrDiscRes.net;
    const vatRate = payload.vatRate !== undefined && payload.vatRate !== '' ? Math.max(0, Number(payload.vatRate)) : 7;
    const vatAmount = Number((beforeVat * (vatRate / 100)).toFixed(2));
    const grandTotal = Number((beforeVat + vatAmount).toFixed(2));

    const headerRec = {
      IncomingId: incomingId,
      PONo: poNo,
      PODate: poDate,
      SupplierId: supObj ? supObj.SupplierId : '',
      Purchaser: String(payload.purchaser || (ctx && ctx.user && ctx.user.Name) || ''),
      ExpectedDate: expectedDate,
      WarehouseId: wh.WarehouseId,
      BaseStatus: 'Confirmed',
      DueStatus: 'OnSchedule',
      Note: String(payload.note || ''),
      AttachmentUrl: '',
      CreatedBy: ctx && ctx.user ? ctx.user.EmpId : 'SYSTEM',
      CreatedAt: nowStr,
      UpdatedBy: ctx && ctx.user ? ctx.user.EmpId : 'SYSTEM',
      UpdatedAt: nowStr,
      Source: 'IMS_PO',
      Subtotal: subtotal,
      HeaderDiscountExpr: hdrDiscRes.expr,
      HeaderDiscountAmt: hdrDiscRes.discountAmount,
      BeforeVat: beforeVat,
      VatRate: vatRate,
      VatAmount: vatAmount,
      GrandTotal: grandTotal,
      CreditDays: Math.max(0, Number(payload.creditDays || 30)),
      PaymentTerm: String(payload.paymentTerm || 'CREDIT').toUpperCase(),
      SupplierCodeSnap: String(payload.supplierCode || (supObj && supObj.SupplierCode) || ''),
      SupplierNameSnap: supName,
      SupplierTaxId: String(payload.supplierTaxId || (supObj && supObj.TaxId) || ''),
      SupplierAddress: String(payload.supplierAddress || (supObj && supObj.Address) || ''),
      SupplierPhone: String(payload.supplierPhone || (supObj && supObj.Phone) || ''),
      TransportBy: String(payload.transportBy || ''),
      ApproverName: String(payload.approverName || 'Mr.Supan')
    };

    appendSheetData_('IncomingHeaders', headerRec);
    preparedItems.forEach(it => appendSheetData_('IncomingItems', it));

    const savedSchedules = [];
    schedulesIn.forEach((s, idx) => {
      const sRec = {
        ScheduleId: generateId_('SCH'),
        IncomingId: incomingId,
        PONo: poNo,
        RoundNo: idx + 1,
        ScheduledDate: String(s.scheduledDate).slice(0, 10),
        ScheduledQty: Number(s.scheduledQty || 0),
        ReceivedQty: 0,
        Status: 'Scheduled',
        Note: String(s.note || ''),
        CreatedBy: ctx && ctx.user ? ctx.user.EmpId : 'SYSTEM',
        CreatedAt: nowStr,
        UpdatedAt: nowStr
      };
      appendSheetData_('IncomingSchedules', sRec);
      savedSchedules.push(sRec);
    });

    logAudit_(ctx && ctx.user ? ctx.user.EmpId : 'SYSTEM', 'Create Standalone PO', poNo + ' (' + preparedItems.length + ' items, ฿' + grandTotal.toFixed(2) + ', rounds=' + savedSchedules.length + ')');
    try {
      if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendInboundPlanCreated === 'function') {
        JSV_NOTIFY.sendInboundPlanCreated({
          poNo: poNo,
          supplierName: supName,
          expectedDate: expectedDate,
          warehouseName: wh.Name || wh.WarehouseId,
          itemCount: preparedItems.length,
          totalQty: preparedItems.reduce((a, b) => a + Number(b.POOrderedQty || 0), 0),
          source: savedSchedules.length > 1 ? ('IMS PO (ทยอยส่ง ' + savedSchedules.length + ' รอบ)') : 'IMS PO'
        });
      }
    } catch (_eTgPo) {}

    return okResponse_('ออกใบสั่งซื้อ ' + poNo + ' และส่งเข้าแผนรับสินค้าเข้าเรียบร้อย', {
      incomingId: incomingId,
      poNo: poNo,
      header: headerRec,
      items: preparedItems,
      schedules: savedSchedules
    });
  } finally {
    lock.releaseLock();
  }
}

function getIncomingSchedules_(payload, ctx) {
  ensureStandalonePoColumns_();
  const incId = String((payload && payload.incomingId) || '').trim();
  let rows = getSheetData_('IncomingSchedules');
  if (incId) rows = rows.filter(r => String(r.IncomingId) === incId);
  rows.sort((a, b) => Number(a.RoundNo || 0) - Number(b.RoundNo || 0));
  return okResponse_('โหลดตารางรอบทยอยส่งสำเร็จ', { schedules: rows });
}

function saveIncomingSchedules_(payload, ctx) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    ensureStandalonePoColumns_();
    const incId = String((payload && payload.incomingId) || '').trim();
    if (!incId) fail_('INVALID_INPUT', 'ไม่พบรหัสเอกสาร PO (IncomingId)');
    const hdr = getSheetData_('IncomingHeaders').find(h => String(h.IncomingId) === incId);
    if (!hdr) fail_('NOT_FOUND', 'ไม่พบใบสั่งซื้อในระบบ');
    const incomingRows = Array.isArray(payload.schedules) ? payload.schedules : [];
    const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');

    // Replace existing schedules for this PO
    const ss = getActiveSs_();
    const sh = ss.getSheetByName('IncomingSchedules');
    const vals = sh.getDataRange().getValues();
    if (vals.length > 1) {
      const idxInc = vals[0].indexOf('IncomingId');
      for (let r = vals.length - 1; r >= 1; r--) {
        if (idxInc >= 0 && String(vals[r][idxInc]) === incId) {
          sh.deleteRow(r + 1);
        }
      }
    }
    const saved = [];
    incomingRows.filter(s => s && String(s.scheduledDate || '').trim() && Number(s.scheduledQty || 0) > 0).forEach((s, idx) => {
      const rec = {
        ScheduleId: generateId_('SCH'),
        IncomingId: incId,
        PONo: hdr.PONo || '',
        RoundNo: idx + 1,
        ScheduledDate: String(s.scheduledDate).slice(0, 10),
        ScheduledQty: Number(s.scheduledQty || 0),
        ReceivedQty: Number(s.receivedQty || 0),
        Status: String(s.status || (Number(s.receivedQty || 0) >= Number(s.scheduledQty || 0) ? 'Completed' : (Number(s.receivedQty || 0) > 0 ? 'Partial' : 'Scheduled'))),
        Note: String(s.note || ''),
        CreatedBy: ctx && ctx.user ? ctx.user.EmpId : 'SYSTEM',
        CreatedAt: nowStr,
        UpdatedAt: nowStr
      };
      appendSheetData_('IncomingSchedules', rec);
      saved.push(rec);
    });
    if (saved.length > 0) {
      const nextOpen = saved.find(s => s.Status !== 'Completed') || saved[0];
      updateSheetData_('IncomingHeaders', 'IncomingId', incId, { ExpectedDate: nextOpen.ScheduledDate, UpdatedAt: nowStr });
    }
    try { if (typeof bumpHotCacheVersion_ === 'function') bumpHotCacheVersion_(); } catch (_eCache) {}
    logAudit_(ctx && ctx.user ? ctx.user.EmpId : 'SYSTEM', 'Save PO Split Schedules', (hdr.PONo || incId) + ' (' + saved.length + ' rounds)');
    return okResponse_('บันทึกแผนทยอยส่งเป็นรอบเรียบร้อย (' + saved.length + ' รอบ)', { schedules: saved });
  } finally {
    lock.releaseLock();
  }
}

function syncExpressSuppliersBatch_(items, sourceTag) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = getActiveSs_();
    const sh = ss.getSheetByName('Suppliers');
    if (!sh) return { inserted: 0, updated: 0, total: 0 };
    addMissingHeaders_(sh, ['TaxId', 'CreditDays']);
    const existing = getSheetData_('Suppliers');
    const byCode = {};
    const byName = {};
    existing.forEach(s => {
      const c = String(s.SupplierCode || '').trim().toUpperCase();
      const n = String(s.SupplierName || '').trim().toLowerCase();
      if (c) byCode[c] = s;
      if (n) byName[n] = s;
    });
    const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    let inserted = 0, updated = 0;
    (Array.isArray(items) ? items : []).forEach(raw => {
      const code = String(raw.supplierCode || raw.SUPCOD || '').trim();
      const name = String(raw.supplierName || raw.SUPNAM || '').trim();
      if (!code && !name) return;
      const addr = String(raw.address || '').trim();
      const phone = String(raw.phone || raw.TELNUM || '').trim();
      const contact = String(raw.contactName || raw.CONTACT || '').trim();
      const taxId = String(raw.taxId || raw.TAXID || '').trim();
      const creditDays = Number(raw.creditDays || raw.PAYTRM || 0) || 0;
      const match = (code && byCode[code.toUpperCase()]) || (name && byName[name.toLowerCase()]) || null;
      if (match) {
        const patch = { UpdatedBy: sourceTag || 'EXPRESS_APMAS', UpdatedAt: nowStr };
        if (code && !match.SupplierCode) patch.SupplierCode = code;
        if (name && name !== match.SupplierName) patch.SupplierName = name;
        if (addr) patch.Address = addr;
        if (phone) patch.Phone = phone;
        if (contact) patch.ContactName = contact;
        if (taxId) patch.TaxId = taxId;
        if (creditDays > 0) patch.CreditDays = creditDays;
        updateSheetData_('Suppliers', 'SupplierId', match.SupplierId, patch);
        updated++;
      } else {
        const rec = {
          SupplierId: generateId_('SUP'),
          SupplierCode: code,
          SupplierName: name || code,
          ContactName: contact,
          Phone: phone,
          Email: '',
          Address: addr,
          TaxId: taxId,
          CreditDays: creditDays > 0 ? creditDays : 30,
          Status: 'Active',
          Note: '',
          CreatedBy: sourceTag || 'EXPRESS_APMAS',
          CreatedAt: nowStr,
          UpdatedBy: sourceTag || 'EXPRESS_APMAS',
          UpdatedAt: nowStr
        };
        appendSheetData_('Suppliers', rec);
        if (code) byCode[code.toUpperCase()] = rec;
        if (name) byName[name.toLowerCase()] = rec;
        inserted++;
      }
    });
    return { inserted: inserted, updated: updated, total: (items || []).length };
  } finally {
    lock.releaseLock();
  }
}

const EXPRESS_DEADSTOCK_HEADERS_ = [
  'SKU', 'ProductName', 'Category', 'Unit',
  'OnHandQty', 'UnitCost', 'StockValue',
  'LastOutDate', 'LastInDate', 'DaysSinceLastOut',
  'OutQty30d', 'OutQty90d', 'OutQty180d',
  'AvgMonthlyOut', 'MonthsOfSupply', 'MovementClass', 'SyncedAt'
];

function syncExpressDeadStockBatch_(items, sourceTag) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = getActiveSs_();
    let sh = ss.getSheetByName('ExpressDeadStock');
    if (!sh) {
      sh = ss.insertSheet('ExpressDeadStock');
    }
    const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
    const cleanRows = (items || [])
      .filter(r => r && String(r.sku || r.SKU || '').trim() && Number(r.onHandQty || r.OnHandQty || 0) > 0)
      .map(r => [
        String(r.sku || r.SKU || '').trim(),
        String(r.productName || r.ProductName || '').trim(),
        String(r.category || r.Category || 'ทั่วไป').trim(),
        String(r.unit || r.Unit || 'ชิ้น').trim(),
        Number(r.onHandQty || r.OnHandQty || 0),
        Number(r.unitCost || r.UnitCost || 0),
        Number(r.stockValue || r.StockValue || 0),
        String(r.lastOutDate || r.LastOutDate || '').slice(0, 10),
        String(r.lastInDate || r.LastInDate || '').slice(0, 10),
        Number(r.daysSinceLastOut !== undefined ? r.daysSinceLastOut : (r.DaysSinceLastOut !== undefined ? r.DaysSinceLastOut : 999)),
        Number(r.outQty30d || r.OutQty30d || 0),
        Number(r.outQty90d || r.OutQty90d || 0),
        Number(r.outQty180d || r.OutQty180d || 0),
        Number(r.avgMonthlyOut || r.AvgMonthlyOut || 0),
        Number(r.monthsOfSupply !== undefined ? r.monthsOfSupply : (r.MonthsOfSupply !== undefined ? r.MonthsOfSupply : 999)),
        String(r.movementClass || r.MovementClass || 'ACTIVE').trim(),
        nowStr
      ]);

    sh.clearContents();
    const out = [EXPRESS_DEADSTOCK_HEADERS_].concat(cleanRows);
    sh.getRange(1, 1, out.length, EXPRESS_DEADSTOCK_HEADERS_.length).setValues(out);
    logAudit_('EXPRESS-SYNC', 'Sync Express DeadStock', (sourceTag || 'EXPRESS_STCRD_STLOC') + ' (' + cleanRows.length + ' SKUs)');
    return { saved: cleanRows.length, syncedAt: nowStr };
  } finally {
    lock.releaseLock();
  }
}

function getExpressDeadStock_(payload, ctx) {
  const ss = getActiveSs_();
  const sh = ss.getSheetByName('ExpressDeadStock');
  if (!sh) {
    return okResponse_('ยังไม่มีข้อมูล Dead Stock จาก Express', {
      items: [],
      summary: { totalSkus: 0, totalValue: 0, dead180Count: 0, dead180Value: 0, dead90Count: 0, dead90Value: 0, slowCount: 0, slowValue: 0, activeCount: 0, activeValue: 0, syncedAt: '' }
    });
  }
  const rows = getSheetData_('ExpressDeadStock').filter(r => {
    const cat = String(r.Category || '').trim();
    if (cat === 'วด' || cat.indexOf('วัตถุดิบ') !== -1 || cat.toUpperCase() === 'RM') return false;
    return true;
  });
  let totalValue = 0, dead180Count = 0, dead180Value = 0, dead90Count = 0, dead90Value = 0, slowCount = 0, slowValue = 0, activeCount = 0, activeValue = 0;
  let syncedAt = '';
  const items = rows.map(r => {
    const val = Number(r.StockValue || 0);
    const cls = String(r.MovementClass || 'ACTIVE').toUpperCase();
    totalValue += val;
    if (cls === 'DEAD_180') { dead180Count++; dead180Value += val; }
    else if (cls === 'DEAD_90') { dead90Count++; dead90Value += val; }
    else if (cls === 'SLOW') { slowCount++; slowValue += val; }
    else { activeCount++; activeValue += val; }
    if (!syncedAt && r.SyncedAt) syncedAt = String(r.SyncedAt);
    return {
      SKU: String(r.SKU || ''),
      ProductName: String(r.ProductName || ''),
      Category: String(r.Category || ''),
      Unit: String(r.Unit || ''),
      OnHandQty: Number(r.OnHandQty || 0),
      UnitCost: Number(r.UnitCost || 0),
      StockValue: val,
      LastOutDate: String(r.LastOutDate || ''),
      LastInDate: String(r.LastInDate || ''),
      DaysSinceLastOut: Number(r.DaysSinceLastOut || 0),
      OutQty30d: Number(r.OutQty30d || 0),
      OutQty90d: Number(r.OutQty90d || 0),
      OutQty180d: Number(r.OutQty180d || 0),
      AvgMonthlyOut: Number(r.AvgMonthlyOut || 0),
      MonthsOfSupply: Number(r.MonthsOfSupply || 0),
      MovementClass: cls
    };
  }).sort((a, b) => b.StockValue - a.StockValue);

  return okResponse_('โหลดข้อมูล Dead Stock จาก Express สำเร็จ', {
    items: items,
    summary: {
      totalSkus: items.length,
      totalValue: Number(totalValue.toFixed(2)),
      dead180Count: dead180Count,
      dead180Value: Number(dead180Value.toFixed(2)),
      dead90Count: dead90Count,
      dead90Value: Number(dead90Value.toFixed(2)),
      slowCount: slowCount,
      slowValue: Number(slowValue.toFixed(2)),
      activeCount: activeCount,
      activeValue: Number(activeValue.toFixed(2)),
      syncedAt: syncedAt
    }
  });
}


// =========================================================================
// CUSTOMER SUPPLY ORDERS (PO ลูกค้า) + EXPRESS SALES DISPATCH QUEUE + ATP
// =========================================================================

function resolveProductForExpressSale_(rawSku, rawName, products, aliasMap) {
  const norm = normalizeExpressSku_(rawSku || '');
  if (norm && aliasMap[norm]) {
    const pid = aliasMap[norm];
    const hitA = products.find(p => String(p.ProductId) === String(pid));
    if (hitA) return hitA;
  }
  if (norm) {
    const hitSku = products.find(p => normalizeExpressSku_(p.SKU) === norm);
    if (hitSku) return hitSku;
  }
  const cleanName = String(rawName || '').trim().toLowerCase();
  if (cleanName) {
    const hitName = products.find(p => String(p.Name || '').trim().toLowerCase() === cleanName);
    if (hitName) return hitName;
  }
  return null;
}

function findMatchingCustomerSupplyOrder_(openOrders, customerPoNo, customerName, productId, sku) {
  const poKey = String(customerPoNo || '').trim().toUpperCase();
  const cusKey = String(customerName || '').trim().toLowerCase();
  const normSku = normalizeExpressSku_(sku || '');
  const candidates = openOrders.filter(o => {
    const st = String(o.Status || 'OPEN').toUpperCase();
    if (st === 'COMPLETED' || st === 'CANCELLED') return false;
    if (Number(o.RemainingQty || 0) <= 0) return false;
    const sameProd = (productId && String(o.ProductId) === String(productId)) || (normSku && normalizeExpressSku_(o.SKU) === normSku);
    if (!sameProd) return false;
    if (poKey && String(o.CustomerPONo || '').trim().toUpperCase() === poKey) return true;
    if (!poKey && cusKey && String(o.CustomerName || '').trim().toLowerCase().indexOf(cusKey.slice(0, 12)) >= 0) return true;
    return false;
  });
  if (!candidates.length) return null;
  candidates.sort((a, b) => String(a.DeliveryDate || '9999-12-31').localeCompare(String(b.DeliveryDate || '9999-12-31')));
  return candidates[0];
}

function syncExpressSalesDispatchBatch_(rawItems, sourceTag) {
  const ss = getActiveSs_();
  ensureSheetWithHeaders_(ss, 'CustomerSupplyOrders', NEW_SHEET_HEADERS.CustomerSupplyOrders);
  ensureSheetWithHeaders_(ss, 'ExpressSalesDispatchQueue', NEW_SHEET_HEADERS.ExpressSalesDispatchQueue);
  ensureSheetWithHeaders_(ss, 'ExpressSkuAliases', NEW_SHEET_HEADERS.ExpressSkuAliases);

  const items = Array.isArray(rawItems) ? rawItems : [];
  if (!items.length) return { received: 0, inserted: 0, updated: 0, cancelled: 0, voidAlerts: 0 };

  const products = getCachedProductCatalog_();
  const aliasMap = {};
  try {
    getSheetData_('ExpressSkuAliases').forEach(a => {
      const k = normalizeExpressSku_(a.ExpressSKU);
      if (k && a.ProductId) aliasMap[k] = String(a.ProductId);
    });
  } catch (e) {}

  const openOrders = getSheetData_('CustomerSupplyOrders');
  const existingRows = getSheetData_('ExpressSalesDispatchQueue');
  const byKey = {};
  existingRows.forEach(r => {
    const k = String(r.QueueKey || '').trim().toUpperCase();
    if (k) byKey[k] = r;
  });

  const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
  let inserted = 0, updated = 0, cancelled = 0, voidAlerts = 0;

  items.forEach(it => {
    const docNo = String(it.docNo || '').trim();
    const sku = String(it.sku || '').trim();
    const qty = Number(it.qty || 0);
    if (!docNo || !sku || qty <= 0) return;

    const queueKey = String(it.queueKey || (docNo.toUpperCase() + '|' + sku.toUpperCase())).trim().toUpperCase();
    const docStatus = String(it.docStatus || 'ACTIVE').toUpperCase() === 'CANCELLED' ? 'CANCELLED' : 'ACTIVE';
    const prod = resolveProductForExpressSale_(sku, it.productName, products, aliasMap);
    const prodId = prod ? String(prod.ProductId) : '';
    const resolvedSku = prod ? String(prod.SKU) : sku;
    const resolvedName = prod ? String(prod.Name) : String(it.productName || sku);
    const resolvedUnit = prod ? String(prod.Unit || it.unit || '') : String(it.unit || '');
    const whId = String(it.warehouseId || (String(it.itemCategory || '').toUpperCase() === 'FILM' ? 'WH-03' : 'WH-01'));
    const itemCat = String(it.itemCategory || (whId === 'WH-03' ? 'FILM' : 'SUPPLY')).toUpperCase();

    const matchedOrder = findMatchingCustomerSupplyOrder_(openOrders, it.customerPoNo, it.customerName, prodId, resolvedSku);
    const matchStatus = matchedOrder
      ? (qty > Number(matchedOrder.RemainingQty || 0) + 0.0001 ? 'OVER_PO' : 'MATCHED_PO')
      : 'NO_PO';

    const prev = byKey[queueKey];
    if (prev) {
      const prevDisp = String(prev.DispatchStatus || 'PENDING').toUpperCase();
      if (docStatus === 'CANCELLED') {
        if (prevDisp === 'PENDING') {
          updateSheetData_('ExpressSalesDispatchQueue', 'QueueId', prev.QueueId, {
            DocStatus: 'CANCELLED',
            DispatchStatus: 'CANCELLED',
            SyncedAt: nowStr
          });
          cancelled++;
        } else if (prevDisp === 'DISPATCHED') {
          updateSheetData_('ExpressSalesDispatchQueue', 'QueueId', prev.QueueId, {
            DocStatus: 'CANCELLED',
            DispatchStatus: 'VOID_ALERT',
            SyncedAt: nowStr
          });
          voidAlerts++;
        }
      } else if (prevDisp === 'PENDING') {
        const needsPatch = (
          String(prev.ProductId || '') !== prodId ||
          String(prev.MatchedOrderId || '') !== String((matchedOrder && matchedOrder.OrderId) || '') ||
          String(prev.MatchStatus || '') !== matchStatus ||
          Number(prev.Qty || 0) !== qty
        );
        if (needsPatch) {
          updateSheetData_('ExpressSalesDispatchQueue', 'QueueId', prev.QueueId, {
            ProductId: prodId,
            SKU: resolvedSku,
            ProductName: resolvedName,
            Qty: qty,
            Unit: resolvedUnit,
            MatchedOrderId: matchedOrder ? String(matchedOrder.OrderId) : '',
            MatchStatus: matchStatus,
            SyncedAt: nowStr
          });
          updated++;
        }
      }
      return;
    }

    const qId = generateId_('ESQ');
    const newRow = {
      QueueId: qId,
      QueueKey: queueKey,
      DocNo: docNo,
      DocDate: String(it.docDate || nowStr.slice(0, 10)).slice(0, 10),
      DocStatus: docStatus,
      CustomerCode: String(it.customerCode || '').trim(),
      CustomerName: String(it.customerName || '').trim(),
      CustomerPONo: String(it.customerPoNo || '').trim(),
      SONo: String(it.soNo || '').trim(),
      ProductId: prodId,
      SKU: resolvedSku,
      ProductName: resolvedName,
      Qty: qty,
      Unit: resolvedUnit,
      WarehouseId: whId,
      ItemCategory: itemCat,
      MatchedOrderId: matchedOrder ? String(matchedOrder.OrderId) : '',
      MatchStatus: matchStatus,
      DispatchStatus: docStatus === 'CANCELLED' ? 'CANCELLED' : 'PENDING',
      IssueDocNo: '',
      DispatchedBy: '',
      DispatchedAt: '',
      SyncedAt: nowStr
    };
    appendSheetData_('ExpressSalesDispatchQueue', newRow);
    byKey[queueKey] = newRow;
    inserted++;
  });

  if (voidAlerts > 0) {
    appendNotification_(
      `พบบิลขาย Express ที่ถูกยกเลิกหลังคลังจ่ายสินค้าออกแล้ว ${voidAlerts} รายการ กรุณาตรวจสอบและทำรับคืนสต็อก`,
      'Danger', 'ALL', 'เตือนบิลขาย Express ถูกยกเลิกหลังจ่ายของ', 'EXPRESS_VOID', ''
    );
  }
  return { received: items.length, inserted: inserted, updated: updated, cancelled: cancelled, voidAlerts: voidAlerts, source: sourceTag || 'EXPRESS' };
}

function computeSupplyAtpReport_() {
  const ss = getActiveSs_();
  ensureSheetWithHeaders_(ss, 'CustomerSupplyOrders', NEW_SHEET_HEADERS.CustomerSupplyOrders);
  ensureSheetWithHeaders_(ss, 'ExpressSalesDispatchQueue', NEW_SHEET_HEADERS.ExpressSalesDispatchQueue);

  const products = getCachedProductCatalog_();
  const prodById = {};
  const prodBySku = {};
  products.forEach(p => {
    prodById[String(p.ProductId)] = p;
    const ns = normalizeExpressSku_(p.SKU);
    if (ns) prodBySku[ns] = p;
  });

  const onHandByProd = {};
  getSheetData_('StockBalances').forEach(b => {
    const pid = String(b.ProductId || '').trim();
    if (!pid) return;
    onHandByProd[pid] = (onHandByProd[pid] || 0) + Number(b.Qty || 0);
  });

  const incomingHeaders = {};
  getSheetData_('IncomingHeaders').forEach(h => {
    const st = String(h.BaseStatus || h.Status || '').toUpperCase();
    if (/CANCEL|CLOSE|COMPLETE|REJECT/.test(st)) return;
    if (isPurchaseRequisitionHeader_(h)) return;
    incomingHeaders[String(h.IncomingId)] = h;
  });
  const incomingByProd = {};
  getSheetData_('IncomingItems').forEach(it => {
    const hdr = incomingHeaders[String(it.IncomingId)];
    if (!hdr) return;
    if (/CANCEL/i.test(String(it.BaseStatus || ''))) return;
    const rem = Math.max(0, Number(it.RemainingQty !== undefined && it.RemainingQty !== '' ? it.RemainingQty : (Number(it.ScheduledQty || it.POOrderedQty || 0) - Number(it.ReceivedQty || 0))));
    if (rem <= 0) return;
    const pid = String(it.ProductId || '').trim();
    if (!pid) return;
    if (!incomingByProd[pid]) incomingByProd[pid] = [];
    incomingByProd[pid].push({
      poNo: String(hdr.PONo || hdr.IncomingId),
      expectedDate: String(it.ExpectedDate || hdr.ExpectedDate || '9999-12-31').slice(0, 10),
      qty: Number(rem.toFixed(4))
    });
  });

  const allOrders = getSheetData_('CustomerSupplyOrders');
  const openOrdersByProd = {};
  allOrders.forEach(o => {
    const st = String(o.Status || 'OPEN').toUpperCase();
    const rem = Math.max(0, Number(o.RemainingQty || 0));
    if (st === 'COMPLETED' || st === 'CANCELLED' || rem <= 0) return;
    let pid = String(o.ProductId || '').trim();
    if (!pid && o.SKU && prodBySku[normalizeExpressSku_(o.SKU)]) pid = String(prodBySku[normalizeExpressSku_(o.SKU)].ProductId);
    if (!pid) return;
    if (!openOrdersByProd[pid]) openOrdersByProd[pid] = [];
    openOrdersByProd[pid].push({
      orderId: String(o.OrderId),
      customerPoNo: String(o.CustomerPONo || '-'),
      customerName: String(o.CustomerName || '-'),
      deliveryDate: String(o.DeliveryDate || '9999-12-31').slice(0, 10),
      roundLabel: String(o.RoundLabel || ''),
      orderedQty: Number(o.OrderedQty || 0),
      deliveredQty: Number(o.DeliveredQty || 0),
      remainingQty: rem
    });
  });

  const expressQueue = getSheetData_('ExpressSalesDispatchQueue');
  const pendingExpressByProd = {};
  expressQueue.forEach(q => {
    if (String(q.DispatchStatus || '').toUpperCase() !== 'PENDING') return;
    const pid = String(q.ProductId || '').trim();
    if (!pid) return;
    pendingExpressByProd[pid] = (pendingExpressByProd[pid] || 0) + Number(q.Qty || 0);
  });

  const targetProdIds = new Set([...Object.keys(openOrdersByProd), ...Object.keys(pendingExpressByProd)]);
  const atpItems = [];

  targetProdIds.forEach(pid => {
    const p = prodById[pid];
    if (!p) return;
    const onHand = Number((onHandByProd[pid] || 0).toFixed(4));
    const minStock = Number(p.MinStock || 0);
    const orders = (openOrdersByProd[pid] || []).slice().sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate));
    const pos = (incomingByProd[pid] || []).slice().sort((a, b) => a.expectedDate.localeCompare(b.expectedDate));
    const committedQty = Number(orders.reduce((s, o) => s + o.remainingQty, 0).toFixed(4));
    const incomingPoQty = Number(pos.reduce((s, x) => s + x.qty, 0).toFixed(4));
    const pendingExpressQty = Number((pendingExpressByProd[pid] || 0).toFixed(4));
    const netAvailable = Number((onHand + incomingPoQty - committedQty).toFixed(4));

    // Build chronological timeline (In + Out) to detect timing shortages (Late PO)
    const events = [];
    orders.forEach(o => {
      events.push({
        date: o.deliveryDate,
        kind: 'OUT',
        docNo: o.customerPoNo,
        party: o.customerName,
        roundLabel: o.roundLabel,
        delta: -o.remainingQty
      });
    });
    pos.forEach(x => {
      events.push({
        date: x.expectedDate,
        kind: 'IN',
        docNo: x.poNo,
        party: 'PO ซื้อกำลังเข้า',
        roundLabel: '',
        delta: x.qty
      });
    });
    // Sort by date; on same date put IN before OUT
    events.sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'IN' ? -1 : 1));

    let running = onHand;
    let firstShortageDate = '';
    let firstShortageCustomer = '';
    let minRunning = onHand;
    const timeline = events.map(ev => {
      running = Number((running + ev.delta).toFixed(4));
      if (running < minRunning) minRunning = running;
      if (running < 0 && !firstShortageDate) {
        firstShortageDate = ev.date;
        firstShortageCustomer = ev.party;
      }
      return Object.assign({}, ev, { runningBalance: running });
    });

    const uniqueCustomers = [...new Set(orders.map(o => o.customerName))];
    const hasTimingShortage = minRunning < 0;
    const suggestedBuyQty = Number(Math.max(0, (committedQty + minStock) - (onHand + incomingPoQty)).toFixed(2));
    let riskStatus = 'OK';
    if (netAvailable < 0) riskStatus = 'SHORTAGE';
    else if (hasTimingShortage) riskStatus = 'LATE_PO';
    else if (netAvailable < minStock) riskStatus = 'BELOW_MIN';

    atpItems.push({
      productId: pid,
      sku: String(p.SKU || ''),
      name: String(p.Name || ''),
      unit: String(p.Unit || ''),
      minStock: minStock,
      onHandQty: onHand,
      committedQty: committedQty,
      incomingPoQty: incomingPoQty,
      pendingExpressQty: pendingExpressQty,
      netAvailable: netAvailable,
      minRunningBalance: minRunning,
      suggestedBuyQty: suggestedBuyQty,
      customerCount: uniqueCustomers.length,
      openRoundCount: orders.length,
      firstShortageDate: firstShortageDate,
      firstShortageCustomer: firstShortageCustomer,
      riskStatus: riskStatus,
      timeline: timeline
    });
  });

  const riskOrder = { SHORTAGE: 0, LATE_PO: 1, BELOW_MIN: 2, OK: 3 };
  atpItems.sort((a, b) => (riskOrder[a.riskStatus] - riskOrder[b.riskStatus]) || (a.netAvailable - b.netAvailable) || String(a.sku).localeCompare(String(b.sku)));
  return atpItems;
}

function maybeAlertSupplyShortage_(productId, triggerNote) {
  try {
    if (!productId) return;
    const atp = computeSupplyAtpReport_().find(x => String(x.productId) === String(productId));
    if (!atp) return;
    if (atp.riskStatus !== 'SHORTAGE' && atp.riskStatus !== 'LATE_PO') return;
    const msg = `สินค้า ${atp.sku} (${atp.name}) ${atp.riskStatus === 'SHORTAGE' ? ('สต็อกสุทธิติดลบ ' + atp.netAvailable) : 'PO ซื้อเข้าช้ากว่าวันส่งลูกค้า'} (คงเหลือ ${atp.onHandQty}, ค้างส่ง ${atp.committedQty}, PO เข้า ${atp.incomingPoQty}) — แนะนำสั่งซื้อเพิ่ม ${atp.suggestedBuyQty} ${atp.unit}`;
    appendNotification_(msg, 'Danger', 'ALL', 'เตือนสินค้าซัพพลายไม่พอส่งตามรอบ (ATP)', 'SUPPLY_ATP', atp.sku);
    if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendSupplyShortageAlert === 'function') {
      JSV_NOTIFY.sendSupplyShortageAlert({
        sku: atp.sku,
        name: atp.name,
        unit: atp.unit,
        riskStatus: atp.riskStatus,
        onHandQty: atp.onHandQty,
        committedQty: atp.committedQty,
        incomingPoQty: atp.incomingPoQty,
        netAvailable: atp.netAvailable,
        suggestedBuyQty: atp.suggestedBuyQty,
        customerCount: atp.customerCount,
        firstShortageDate: atp.firstShortageDate,
        firstShortageCustomer: atp.firstShortageCustomer,
        triggerNote: triggerNote || ''
      });
    }
  } catch (e) {}
}

function getSupplyAtpDashboard_(payload, ctx) {
  const ss = getActiveSs_();
  ensureSheetWithHeaders_(ss, 'CustomerSupplyOrders', NEW_SHEET_HEADERS.CustomerSupplyOrders);
  ensureSheetWithHeaders_(ss, 'ExpressSalesDispatchQueue', NEW_SHEET_HEADERS.ExpressSalesDispatchQueue);

  const atpItems = computeSupplyAtpReport_();
  const customerOrders = getSheetData_('CustomerSupplyOrders')
    .sort((a, b) => {
      const sA = String(a.Status || 'OPEN').toUpperCase();
      const sB = String(b.Status || 'OPEN').toUpperCase();
      const doneA = (sA === 'COMPLETED' || sA === 'CANCELLED') ? 1 : 0;
      const doneB = (sB === 'COMPLETED' || sB === 'CANCELLED') ? 1 : 0;
      if (doneA !== doneB) return doneA - doneB;
      return String(a.DeliveryDate || '9999-12-31').localeCompare(String(b.DeliveryDate || '9999-12-31'));
    });
  const expressQueue = getSheetData_('ExpressSalesDispatchQueue')
    .sort((a, b) => {
      const rank = { VOID_ALERT: 0, PENDING: 1, DISPATCHED: 2, CANCELLED: 3 };
      const rA = rank[String(a.DispatchStatus || 'PENDING').toUpperCase()] ?? 2;
      const rB = rank[String(b.DispatchStatus || 'PENDING').toUpperCase()] ?? 2;
      if (rA !== rB) return rA - rB;
      return String(b.DocDate || '').localeCompare(String(a.DocDate || '')) || String(b.DocNo || '').localeCompare(String(a.DocNo || ''));
    });

  const pendingExpressCount = expressQueue.filter(q => String(q.DispatchStatus || '').toUpperCase() === 'PENDING').length;
  const voidAlertCount = expressQueue.filter(q => String(q.DispatchStatus || '').toUpperCase() === 'VOID_ALERT').length;
  const shortageCount = atpItems.filter(x => x.riskStatus === 'SHORTAGE' || x.riskStatus === 'LATE_PO').length;
  const openOrdersCount = customerOrders.filter(o => !['COMPLETED', 'CANCELLED'].includes(String(o.Status || '').toUpperCase()) && Number(o.RemainingQty || 0) > 0).length;

  // Build active product list for searchable picker
  const activeProducts = getCachedProductCatalog_()
    .filter(p => String(p.Status || 'Active') === 'Active')
    .map(p => ({
      productId: String(p.ProductId || ''),
      sku: String(p.SKU || ''),
      name: String(p.Name || ''),
      unit: String(p.Unit || '')
    }))
    .sort((a, b) => String(a.sku).localeCompare(String(b.sku)));

  // Build merged customer master list (PROD Customers / ARMAS + IMS history)
  const custMap = {};
  const addCust_ = (name, code) => {
    const n = String(name || '').trim();
    if (!n || n === '-') return;
    const key = n.toLowerCase();
    if (!custMap[key]) custMap[key] = { name: n, code: String(code || '').trim() };
    else if (code && !custMap[key].code) custMap[key].code = String(code).trim();
  };
  try {
    const propsC = PropertiesService.getScriptProperties();
    const prodUrlC = propsC.getProperty('PROD_WEBAPP_URL') || 'internal://prod';
    const secretC = propsC.getProperty('BRIDGE_SHARED_SECRET') || 'internal-bridge';
    const respC = UrlFetchApp.fetch(prodUrlC, {
      method: 'post',
      contentType: 'application/json',
      muteHttpExceptions: true,
      payload: JSON.stringify({ event: 'IMS_GET_CUSTOMERS_LIST', authToken: secretC, requestId: 'IMS-CUST-' + Date.now() })
    });
    if (respC.getResponseCode() >= 200 && respC.getResponseCode() < 300) {
      const parsedC = JSON.parse(respC.getContentText() || '{}');
      const listC = (parsedC && parsedC.data && parsedC.data.customers) || [];
      listC.forEach(c => addCust_(c.name, c.code));
    }
  } catch (eCust) {}
  expressQueue.forEach(q => addCust_(q.CustomerName, q.CustomerCode));
  customerOrders.forEach(o => addCust_(o.CustomerName, ''));
  const customers = Object.values(custMap).sort((a, b) => a.name.localeCompare(b.name, 'th'));

  return okResponse_('โหลดข้อมูลคิวส่งลูกค้า & วิเคราะห์ของขาด (ATP) สำเร็จ', {
    expressQueue: expressQueue.slice(0, 300),
    atpItems: atpItems,
    customerOrders: customerOrders.slice(0, 300),
    products: activeProducts,
    customers: customers,
    summary: {
      pendingExpressCount: pendingExpressCount,
      voidAlertCount: voidAlertCount,
      shortageCount: shortageCount,
      openOrdersCount: openOrdersCount
    }
  });
}

function saveCustomerSupplyOrder_(payload, ctx) {
  const ss = getActiveSs_();
  ensureSheetWithHeaders_(ss, 'CustomerSupplyOrders', NEW_SHEET_HEADERS.CustomerSupplyOrders);

  const customerPoNo = String(payload.customerPoNo || '').trim();
  const customerName = String(payload.customerName || '').trim();
  const note = String(payload.note || '').trim();
  if (!customerPoNo) fail_('INVALID_INPUT', 'กรุณาระบุเลขที่ PO ลูกค้า');
  if (!customerName) fail_('INVALID_INPUT', 'กรุณาระบุชื่อลูกค้า');

  // Support both new multi-item payload (items: [{ productId, mode, rounds }]) and legacy single-item payload
  const rawItems = Array.isArray(payload.items) && payload.items.length > 0
    ? payload.items
    : [{
        productId: payload.productId,
        mode: (Array.isArray(payload.rounds) && payload.rounds.length > 1) ? 'SPLIT' : 'SINGLE',
        rounds: Array.isArray(payload.rounds) && payload.rounds.length > 0
          ? payload.rounds
          : [{ deliveryDate: payload.deliveryDate, qty: payload.orderedQty, roundLabel: payload.roundLabel || 'ส่งครั้งเดียว' }]
      }];

  const catalog = getCachedProductCatalog_();
  const prodById = {};
  catalog.forEach(p => { prodById[String(p.ProductId)] = p; });

  const normalizedLines = [];
  rawItems.forEach((it, itemIdx) => {
    const pid = String(it.productId || '').trim();
    if (!pid) fail_('INVALID_INPUT', 'รายการที่ ' + (itemIdx + 1) + ': กรุณาเลือกสินค้า');
    const prod = prodById[pid];
    if (!prod) fail_('NOT_FOUND', 'รายการที่ ' + (itemIdx + 1) + ': ไม่พบข้อมูลสินค้าในระบบ');
    const mode = String(it.mode || 'SINGLE').toUpperCase();
    const rawRounds = Array.isArray(it.rounds) && it.rounds.length > 0
      ? it.rounds
      : [{ deliveryDate: it.deliveryDate, qty: it.qty || it.orderedQty, roundLabel: 'ส่งครั้งเดียว' }];
    const validRounds = rawRounds.map((r, rIdx) => {
      const lbl = mode === 'SINGLE'
        ? 'ส่งครั้งเดียว'
        : String(r.roundLabel || ('รอบ ' + (rIdx + 1) + '/' + rawRounds.length)).trim();
      return {
        deliveryDate: String(r.deliveryDate || '').slice(0, 10),
        qty: Number(r.qty || 0),
        roundLabel: lbl
      };
    }).filter(r => r.deliveryDate && r.qty > 0);
    if (!validRounds.length) {
      fail_('INVALID_INPUT', 'รายการที่ ' + (itemIdx + 1) + ' (' + prod.SKU + '): กรุณาระบุวันกำหนดส่งและจำนวนมากกว่า 0');
    }
    normalizedLines.push({ prod: prod, rounds: validRounds });
  });

  const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
  const createdIds = [];
  const touchedProdIds = new Set();

  normalizedLines.forEach(line => {
    const prod = line.prod;
    touchedProdIds.add(String(prod.ProductId));
    line.rounds.forEach(rd => {
      const oid = generateId_('CSO');
      appendSheetData_('CustomerSupplyOrders', {
        OrderId: oid,
        CustomerPONo: customerPoNo,
        CustomerName: customerName,
        ProductId: String(prod.ProductId),
        SKU: String(prod.SKU || ''),
        ProductName: String(prod.Name || ''),
        Unit: String(prod.Unit || ''),
        OrderedQty: rd.qty,
        DeliveredQty: 0,
        RemainingQty: rd.qty,
        DeliveryDate: rd.deliveryDate,
        RoundLabel: rd.roundLabel,
        Note: note,
        Status: 'OPEN',
        CreatedBy: ctx.user.Name || ctx.user.EmpId,
        CreatedAt: nowStr,
        UpdatedAt: nowStr
      });
      createdIds.push(oid);
    });
  });

  logAudit_(ctx.user.EmpId, 'SAVE_CUSTOMER_SUPPLY_ORDER', { customerPoNo: customerPoNo, itemCount: normalizedLines.length, totalSchedules: createdIds.length });
  touchedProdIds.forEach(pid => {
    maybeAlertSupplyShortage_(pid, 'บันทึกแผนส่ง PO ลูกค้า ' + customerPoNo + ' (' + customerName + ')');
  });

  return okResponse_(
    'บันทึก PO ลูกค้า ' + customerPoNo + ' (' + normalizedLines.length + ' รายการสินค้า · ' + createdIds.length + ' แผนส่งมอบ) เรียบร้อยแล้ว',
    { orderIds: createdIds, itemCount: normalizedLines.length, scheduleCount: createdIds.length }
  );
}

function updateCustomerSupplyOrderDelivery_(payload, ctx) {
  const ss = getActiveSs_();
  ensureSheetWithHeaders_(ss, 'CustomerSupplyOrders', NEW_SHEET_HEADERS.CustomerSupplyOrders);
  const orderId = String(payload.orderId || '').trim();
  const mode = String(payload.mode || 'DELIVER').toUpperCase();
  if (!orderId) fail_('INVALID_INPUT', 'ไม่พบรหัสรายการแผนส่งลูกค้า');

  const row = getSheetData_('CustomerSupplyOrders').find(r => String(r.OrderId) === orderId);
  if (!row) fail_('NOT_FOUND', 'ไม่พบรายการแผนส่งลูกค้า ' + orderId);

  const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
  if (mode === 'CANCEL') {
    updateSheetData_('CustomerSupplyOrders', 'OrderId', orderId, {
      RemainingQty: 0,
      Status: 'CANCELLED',
      UpdatedAt: nowStr
    });
    return okResponse_('ยกเลิกรอบส่งลูกค้าเรียบร้อยแล้ว', { orderId: orderId });
  }

  const ordered = Number(row.OrderedQty || 0);
  const addQty = Number(payload.deliverQty || 0);
  if (addQty <= 0) fail_('INVALID_INPUT', 'กรุณาระบุจำนวนที่ส่งแล้วมากกว่า 0');
  const newDel = Number(Math.min(ordered, Number(row.DeliveredQty || 0) + addQty).toFixed(4));
  const newRem = Number(Math.max(0, ordered - newDel).toFixed(4));
  const newStatus = newRem <= 0 ? 'COMPLETED' : 'PARTIAL';

  updateSheetData_('CustomerSupplyOrders', 'OrderId', orderId, {
    DeliveredQty: newDel,
    RemainingQty: newRem,
    Status: newStatus,
    UpdatedAt: nowStr
  });
  return okResponse_('อัปเดตยอดส่งลูกค้าเรียบร้อยแล้ว (คงค้าง ' + newRem + ')', { orderId: orderId, deliveredQty: newDel, remainingQty: newRem, status: newStatus });
}

function confirmExpressSalesDispatch_(payload, ctx) {
  const ss = getActiveSs_();
  ensureSheetWithHeaders_(ss, 'ExpressSalesDispatchQueue', NEW_SHEET_HEADERS.ExpressSalesDispatchQueue);
  ensureSheetWithHeaders_(ss, 'CustomerSupplyOrders', NEW_SHEET_HEADERS.CustomerSupplyOrders);

  const queueId = String(payload.queueId || '').trim();
  if (!queueId) fail_('INVALID_INPUT', 'ไม่พบรหัสคิวบิลขาย Express');

  const qRow = getSheetData_('ExpressSalesDispatchQueue').find(r => String(r.QueueId) === queueId);
  if (!qRow) fail_('NOT_FOUND', 'ไม่พบรายการคิว ' + queueId);
  if (String(qRow.DispatchStatus || '').toUpperCase() === 'DISPATCHED') {
    return okResponse_('รายการนี้ยืนยันจ่ายออกไปแล้ว (' + (qRow.IssueDocNo || '-') + ')', { alreadyDispatched: true, issueDocNo: qRow.IssueDocNo });
  }

  const productId = String(payload.productId || qRow.ProductId || '').trim();
  if (!productId) fail_('INVALID_INPUT', 'สินค้า ' + qRow.SKU + ' ยังไม่ได้ผูกกับรหัสสินค้าใน IMS กรุณาเลือกสินค้าก่อนยืนยันจ่าย');
  const whId = String(payload.warehouseId || qRow.WarehouseId || 'WH-01').trim();
  const qty = Number(payload.qty || qRow.Qty || 0);
  if (qty <= 0) fail_('INVALID_INPUT', 'จำนวนจ่ายต้องมากกว่า 0');

  // Auto-FIFO lot picking for WH-03 or lot-tracked balances if lotNo not explicitly supplied
  const explicitLot = String(payload.lotNo || '').trim();
  const issueItems = [];
  if (explicitLot) {
    issueItems.push({ productId: productId, fromWarehouse: whId, qty: qty, lotNo: explicitLot, unit: String(qRow.Unit || '') });
  } else {
    const warehouses = getCachedWarehouses_();
    const lotBalances = getSheetData_('StockBalances').filter(b =>
      String(b.ProductId) === productId &&
      sameWarehouseId_(b.WarehouseId, whId, warehouses) &&
      Number(b.Qty || 0) > 0
    ).sort((a, b) => String(a.UpdatedAt || '').localeCompare(String(b.UpdatedAt || '')) || String(a.BalanceId || '').localeCompare(String(b.BalanceId || '')));

    let remain = qty;
    for (let i = 0; i < lotBalances.length && remain > 0.0001; i++) {
      const b = lotBalances[i];
      const take = Number(Math.min(remain, Number(b.Qty || 0)).toFixed(4));
      if (take > 0) {
        issueItems.push({ productId: productId, fromWarehouse: String(b.WarehouseId || whId), qty: take, lotNo: String(b.LotNo || ''), unit: String(qRow.Unit || '') });
        remain = Number((remain - take).toFixed(4));
      }
    }
    if (remain > 0.0001) {
      fail_('INSUFFICIENT_STOCK', 'สต็อกในคลัง ' + whId + ' ไม่พอจ่าย (ต้องการ ' + qty + ' ขาดอีก ' + remain + ')');
    }
  }

  const txResult = processTransactionCore_({
    type: 'Issue',
    date: String(qRow.DocDate || Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd')).slice(0, 10),
    refDoc: String(qRow.DocNo || '') + (qRow.CustomerPONo ? (' / PO:' + qRow.CustomerPONo) : ''),
    reason: 'จ่ายสินค้าตามบิลขาย Express ' + qRow.DocNo + ' (' + (qRow.CustomerName || '-') + ')',
    note: 'Express Dispatch Queue ' + queueId + (qRow.CustomerPONo ? (' | PO ลูกค้า: ' + qRow.CustomerPONo) : ''),
    requestId: 'ESQ-ISS-' + queueId,
    items: issueItems
  }, ctx.user);

  const issueDocNo = (txResult && txResult.data && txResult.data.docNo) || '';
  if (txResult && Array.isArray(txResult.pendingCostingPush) && txResult.pendingCostingPush.length > 0) {
    txResult.pendingCostingPush.forEach(evInfo => {
      try { dispatchCostingOutboundQueueItem_(evInfo.queueId, { actor: ctx.user.EmpId }); } catch (eC) {}
    });
  }

  // Deduct from matched CustomerSupplyOrders if linked
  const matchedOrderId = String(payload.orderId || qRow.MatchedOrderId || '').trim();
  const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
  if (matchedOrderId) {
    const ord = getSheetData_('CustomerSupplyOrders').find(o => String(o.OrderId) === matchedOrderId);
    if (ord && !['COMPLETED', 'CANCELLED'].includes(String(ord.Status || '').toUpperCase())) {
      const ordered = Number(ord.OrderedQty || 0);
      const newDel = Number(Math.min(ordered, Number(ord.DeliveredQty || 0) + qty).toFixed(4));
      const newRem = Number(Math.max(0, ordered - newDel).toFixed(4));
      updateSheetData_('CustomerSupplyOrders', 'OrderId', matchedOrderId, {
        DeliveredQty: newDel,
        RemainingQty: newRem,
        Status: newRem <= 0 ? 'COMPLETED' : 'PARTIAL',
        UpdatedAt: nowStr
      });
    }
  }

  updateSheetData_('ExpressSalesDispatchQueue', 'QueueId', queueId, {
    ProductId: productId,
    DispatchStatus: 'DISPATCHED',
    IssueDocNo: issueDocNo,
    DispatchedBy: ctx.user.Name || ctx.user.EmpId,
    DispatchedAt: nowStr
  });

  // Check ATP after dispatch -> alert Telegram if stock is now short for upcoming customer orders
  maybeAlertSupplyShortage_(productId, 'หลังจ่ายสินค้าตามบิล ' + qRow.DocNo + ' (' + (qRow.CustomerName || '-') + ')');

  return okResponse_('ยืนยันจ่ายสินค้าตามบิล ' + qRow.DocNo + ' สำเร็จ (เลขใบจ่าย ' + issueDocNo + ')', {
    queueId: queueId,
    issueDocNo: issueDocNo
  });
}

function dismissExpressSalesDispatch_(payload, ctx) {
  const ss = getActiveSs_();
  ensureSheetWithHeaders_(ss, 'ExpressSalesDispatchQueue', NEW_SHEET_HEADERS.ExpressSalesDispatchQueue);
  const queueId = String(payload.queueId || '').trim();
  if (!queueId) fail_('INVALID_INPUT', 'ไม่พบรหัสคิว');
  const nowStr = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
  updateSheetData_('ExpressSalesDispatchQueue', 'QueueId', queueId, {
    DispatchStatus: 'CANCELLED',
    DispatchedBy: (ctx.user.Name || ctx.user.EmpId) + ' (ปิดคิว)',
    DispatchedAt: nowStr
  });
  return okResponse_('ปิดรายการคิวเรียบร้อยแล้ว', { queueId: queueId });
}
