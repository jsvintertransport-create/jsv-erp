/**
 * ============================================================================
 * JSV PRODUCTION MANAGEMENT SYSTEM — Version 1.0 (Phase 1 Core Production)
 * File: Code.gs (Hardened & Pre-Deployment Audit Fixes Applied)
 * Target DB: ระบบผลิต2026 (1-TuvbbwwFeu5R1adopfZ19TtTnrCS3IPqQNpjXbxMEY)
 * ============================================================================
 */

const APP_CONFIG = {
  APP_NAME: 'JSV PRODUCTION MANAGEMENT SYSTEM',
  VERSION: '2.0.0',
  TIMEZONE: 'Asia/Bangkok',
  SPREADSHEET_ID: '1-TuvbbwwFeu5R1adopfZ19TtTnrCS3IPqQNpjXbxMEY',
  BACKUP_FOLDER_ID: '1KpEhAS2lfKq31CFk24pbq8hpq2AZ9L6f',
  SESSION_TTL_HOURS: 12,
  DEFAULT_PAGE_SIZE: 10,
  DEFAULT_IMS_URL: 'https://script.google.com/macros/s/AKfycbzRI1alPt7nB1GN_84ssROqppY6F3hg2S1gpQcXcBQpRV6I1FfieWk-Vdut0cnugYh9/exec',
  DEFAULT_COSTING_URL: 'https://script.google.com/macros/s/AKfycbw7Pq5thIMzwrL4upSAmofkGF3chlPpAvUli_2-nmnKj27CxsRJ2oSk50DkXYfgxo1x/exec'
};

// Deny-by-default RBAC Matrix for Phase 1 Modules
const ROLE_MODULE_MATRIX = {
  ADMIN:      { SALES_ORDER: ['VIEW','CREATE','EDIT','APPROVE'], PRODUCTION_JOB: ['VIEW','CREATE','EDIT','APPROVE'], JUMBO: ['VIEW','CREATE','EDIT','APPROVE'], RESIN_MIXING: ['VIEW','CREATE','EDIT','APPROVE'], REWIND: ['VIEW','CREATE','EDIT','APPROVE'], TRANSFER: ['VIEW','CREATE','EDIT','APPROVE'], AUDIT: ['VIEW'], APPROVAL_CENTER: ['VIEW','APPROVE'], SAMPLE: ['VIEW','CREATE','EDIT','APPROVE'], OT: ['VIEW','CREATE','EDIT','APPROVE'], QUALITY: ['VIEW','CREATE','EDIT','APPROVE'], REPORTS: ['VIEW'], RELIABILITY: ['VIEW','CREATE','EDIT'], COSTING_SYNC: ['VIEW','CREATE'] },
  EXECUTIVE:  { SALES_ORDER: ['VIEW','CREATE','EDIT','APPROVE'], PRODUCTION_JOB: ['VIEW','CREATE','EDIT','APPROVE'], JUMBO: ['VIEW','CREATE','EDIT','APPROVE'], RESIN_MIXING: ['VIEW','CREATE','EDIT','APPROVE'], REWIND: ['VIEW','CREATE','EDIT','APPROVE'], TRANSFER: ['VIEW','CREATE','EDIT','APPROVE'], AUDIT: ['VIEW'], APPROVAL_CENTER: ['VIEW','APPROVE'], SAMPLE: ['VIEW','CREATE','EDIT','APPROVE'], OT: ['VIEW','CREATE','EDIT','APPROVE'], QUALITY: ['VIEW','CREATE','EDIT','APPROVE'], REPORTS: ['VIEW'], RELIABILITY: ['VIEW','CREATE','EDIT'], COSTING_SYNC: ['VIEW','CREATE'] },
  SALES_MGR:  { SALES_ORDER: ['VIEW','CREATE','EDIT','APPROVE'], PRODUCTION_JOB: ['VIEW'], AUDIT: ['VIEW'], APPROVAL_CENTER: ['VIEW','APPROVE'], SAMPLE: ['VIEW','CREATE','EDIT','APPROVE'], REPORTS: ['VIEW'] },
  SALES:      { SALES_ORDER: ['VIEW','CREATE','EDIT'], SAMPLE: ['VIEW','CREATE','EDIT'] },
  PLANNER:    { SALES_ORDER: ['VIEW'], PRODUCTION_JOB: ['VIEW','CREATE','EDIT'], JUMBO: ['VIEW'], RESIN_MIXING: ['VIEW','CREATE','EDIT'], REWIND: ['VIEW'], TRANSFER: ['VIEW'], OT: ['VIEW','CREATE','EDIT'], REPORTS: ['VIEW'] },
  PROD_MGR:   { SALES_ORDER: ['VIEW'], PRODUCTION_JOB: ['VIEW','CREATE','EDIT','APPROVE'], JUMBO: ['VIEW','CREATE','EDIT'], RESIN_MIXING: ['VIEW','CREATE','EDIT'], REWIND: ['VIEW','CREATE','EDIT','APPROVE'], TRANSFER: ['VIEW','CREATE','APPROVE'], APPROVAL_CENTER: ['VIEW','APPROVE'], SAMPLE: ['VIEW','APPROVE'], AUDIT: ['VIEW'], OT: ['VIEW','CREATE','EDIT','APPROVE'], QUALITY: ['VIEW','CREATE','EDIT'], REPORTS: ['VIEW'], COSTING_SYNC: ['VIEW','CREATE'] },
  PROD_SUP:   { PRODUCTION_JOB: ['VIEW','CREATE','EDIT'], JUMBO: ['VIEW','CREATE','EDIT'], RESIN_MIXING: ['VIEW','CREATE','EDIT'], REWIND: ['VIEW','CREATE','EDIT','APPROVE'], TRANSFER: ['VIEW','CREATE','APPROVE'], APPROVAL_CENTER: ['VIEW','APPROVE'], SAMPLE: ['VIEW','EDIT'], OT: ['VIEW','CREATE','EDIT'], QUALITY: ['VIEW','CREATE','EDIT'], REPORTS: ['VIEW'], COSTING_SYNC: ['VIEW','CREATE'] },
  OPERATOR:   { PRODUCTION_JOB: ['VIEW','CREATE','EDIT'], JUMBO: ['VIEW','CREATE','EDIT'], RESIN_MIXING: ['VIEW','CREATE','EDIT'], REWIND: ['VIEW','CREATE','EDIT'], TRANSFER: ['VIEW','CREATE'], SAMPLE: ['VIEW'], QUALITY: ['VIEW','CREATE','EDIT'], REPORTS: ['VIEW'] },
  PURCHASING: { SALES_ORDER: ['VIEW'], PRODUCTION_JOB: ['VIEW'], RESIN_MIXING: ['VIEW'], REPORTS: ['VIEW'] }
};

// ============================================================================
// [ZONE: ENTRYPOINTS & HTTP HANDLERS]
// ============================================================================

function doGet(e) {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('JSV Production Management System')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function doPost(e) {
  const reqId = generateUuid_('REQ');
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    const props = PropertiesService.getScriptProperties();
    const expectedSecret = props.getProperty('BRIDGE_SHARED_SECRET') || '';
    let isTrustedInternalBridge = false;
    try {
      isTrustedInternalBridge = (typeof Session !== 'undefined' && Session.getActiveUser && String(Session.getActiveUser().getEmail() || '') === 'bridge@jsv.local');
    } catch (eBridge) {}
    if (!isTrustedInternalBridge && (!expectedSecret || body.authToken !== expectedSecret)) {
      return jsonResponse_(false, 'UNAUTHORIZED', 'Invalid bridge auth token', null, reqId);
    }

    const event = String(body.event || '').trim();
    if (event === 'IMS_MATERIAL_ISSUE_TO_PROD') {
      const res = handleImsMaterialIssue_(body.data || {}, body.requestId || reqId);
      return jsonResponse_(true, 'OK', 'Material issue received', res, reqId);
    }
    if (event === 'IMS_RECEIPT_CALLBACK') {
      const res = handleImsReceiptCallback_(body.data || {}, body.requestId || reqId);
      return jsonResponse_(true, 'OK', 'IMS receipt status updated', res, reqId);
    }
    if (event === 'IMS_RESIN_REQUEST_STATUS') {
      const res = handleImsResinRequestStatus_(body.data || {}, body.requestId || reqId);
      return jsonResponse_(true, 'OK', 'Resin request status updated', res, reqId);
    }
    if (event === 'IMS_GET_CUSTOMERS_LIST') {
      const custs = readSheetObjects_('Customers').map(c => ({
        code: String(c.CustomerCode || c.CustomerID || '').trim(),
        name: String(c.CustomerName || c.CompanyName || '').trim()
      })).filter(c => c.name);
      return jsonResponse_(true, 'OK', 'Customers fetched', { customers: custs }, reqId);
    }
    return jsonResponse_(false, 'UNSUPPORTED_EVENT', 'Unsupported bridge event: ' + event, null, reqId);
  } catch (err) {
    logError_('SYSTEM', 'doPost', err, { rawLength: e && e.postData ? String(e.postData.contents || '').length : 0 });
    return jsonResponse_(false, 'INTERNAL_ERROR', err.message || 'Server error', null, reqId);
  }
}

function jsonResponse_(success, code, message, data, requestId) {
  const payload = {
    success: Boolean(success),
    code: code,
    message: message,
    data: data || {},
    requestId: requestId || generateUuid_('REQ'),
    serverTime: nowIso_()
  };
  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Main RPC Entrypoint called from index.html via google.script.run
 */
const IDEMPOTENT_WRITE_ACTIONS_ = new Set([
  'createSO', 'createJobFromSO', 'createDailyResinRequest', 'updateDailyResinRequest', 'createTransfer',
  'createSampleRequest', 'recordRewind', 'recordRewindEntry', 'createDailyJumboLot',
  'approveTransfer', 'cancelTransfer', 'decideApprovalCenterItem', 'submitPriceApproval',
  'createQuotation', 'updateQuotation', 'markQuotationSentToCustomer', 'recordQuotationCustomerAcceptance',
  'submitQuotationForApproval', 'approveQuotation', 'syncQuotationToMaster'
]);

function apiCall(action, payload, sessionToken) {
  const _apiStartMs = Date.now();
  const clientReqId = (payload && typeof payload === 'object' && payload._requestId)
    ? String(payload._requestId).trim().slice(0, 80) : '';
  const requestId = clientReqId || generateUuid_('REQ');
  try {
    if (action === 'login') {
      const res = handleLogin_(payload || {});
      return wrapOk_(res, 'เข้าสู่ระบบสำเร็จ', requestId);
    }
    if (action === 'logout') {
      handleLogout_(sessionToken);
      return wrapOk_({ loggedOut: true }, 'ออกจากระบบแล้ว', requestId);
    }

    resetRequestSheetCache_();
    const user = requireSession_(sessionToken);
    let data = {};

    // Backend idempotency guard when client retries with the same _requestId after timeout/network drop
    const idemCacheKey = (clientReqId && IDEMPOTENT_WRITE_ACTIONS_.has(action))
      ? ('PROD_IDEM_' + action + '_' + clientReqId) : '';
    if (idemCacheKey) {
      try {
        const cached = CacheService.getScriptCache().get(idemCacheKey);
        if (cached) {
          const parsedCached = JSON.parse(cached);
          return wrapOk_(Object.assign({}, parsedCached, { _idempotentReplay: true }), 'ดำเนินการสำเร็จ (อ้างอิงคำขอเดิม)', requestId);
        }
      } catch (ignoreIdem) {}
    }

    switch (action) {
      case 'getCurrentUser':
        data = { user: sanitizeUser_(user), permissions: getRolePermissions_(user.RoleCode) };
        break;
      case 'getBootstrapData':
        data = getBootstrapData_(user);
        break;
      case 'getProdSidebarBadges':
        data = getProdSidebarBadges_(user);
        break;
      case 'changePassword':
        data = changePassword_(user, payload || {});
        break;
      case 'getCustomers':
        data = getCustomers_(user, payload || {});
        break;
      case 'createSalesCustomer':
        requirePermission_(user, 'SALES_ORDER', 'CREATE');
        data = createSalesCustomer_(user, payload || {});
        break;
      case 'updateSalesCustomer':
        requirePermission_(user, 'SALES_ORDER', 'EDIT');
        data = updateSalesCustomer_(user, payload || {});
        break;
      case 'deleteSalesCustomer':
        requirePermission_(user, 'SALES_ORDER', 'EDIT');
        data = deleteSalesCustomer_(user, payload || {});
        break;
      case 'restoreSalesCustomer':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
        data = restoreSalesCustomer_(user, payload || {});
        break;
      case 'createMyItemDetail':
        requirePermission_(user, 'SALES_ORDER', 'CREATE');
        data = createMyItemDetail_(user, payload || {});
        break;
      case 'deleteMyItemDetail':
        requirePermission_(user, 'SALES_ORDER', 'EDIT');
        data = deleteMyItemDetail_(user, payload || {});
        break;
      case 'getItemDetails':
        data = getItemDetails_(user, payload || {});
        break;
      case 'getMachines':
        data = { items: readCachedMasterSheet_('MachineMaster', 300).filter(m => String(m.Status).toUpperCase() === 'ACTIVE') };
        break;
      case 'getEmployees':
        data = { items: readCachedMasterSheet_('EmployeeMaster', 300).filter(e => String(e.EmploymentStatus || 'ACTIVE').toUpperCase() !== 'INACTIVE') };
        break;
      case 'saveProductionEmployee':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'PROD_MGR', 'PROD_SUP']);
        data = saveProductionEmployee_(user, payload || {});
        break;
      case 'deleteProductionEmployee':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'PROD_MGR', 'PROD_SUP']);
        data = deleteProductionEmployee_(user, payload || {});
        break;

      // Sales Orders
      case 'getSalesPricePolicies':
        requirePermission_(user, 'SALES_ORDER', 'VIEW');
        data = readOrComputeViewCache_('PRICE_POL', user, payload || {}, 180, function() {
          return getSalesPricePolicies_();
        });
        break;
      case 'getSupplyProducts':
        requirePermission_(user, 'SALES_ORDER', 'VIEW');
        data = readOrComputeViewCache_('SUP_PROD', user, payload || {}, 180, function() {
          return getSupplyProducts_(user, payload || {});
        });
        break;
      case 'saveSupplyProduct':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
        data = saveSupplyProduct_(user, payload || {});
        break;
      case 'saveSupplyPriceVisibility':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
        data = saveSupplyPriceVisibility_(user, payload || {});
        break;
      case 'resyncSupplyCategoriesAndUnits':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
        data = resyncSupplyCategoriesAndUnits_(user);
        break;
      case 'addSupplyCategory':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
        data = addSupplyCategory_(user, payload || {});
        break;
      case 'renameSupplyCategory':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
        data = renameSupplyCategory_(user, payload || {});
        break;
      case 'importExpressCustomers':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
        data = importExpressCustomers_(user, payload || {});
        break;
      case 'getPrintTemplateSettings':
        data = getPrintTemplateSettings_();
        break;
      case 'savePrintTemplateSettings':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'PROD_MGR', 'PLANNER']);
        data = savePrintTemplateSettings_(user, payload || {});
        break;
      case 'saveBoxMaster':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'PROD_MGR', 'PLANNER', 'SALES']);
        data = saveBoxMaster_(user, payload || {});
        break;
      case 'deleteBoxMaster':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'PROD_MGR']);
        data = deleteBoxMaster_(user, payload || {});
        break;
      case 'repairBoxMasterAndData':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'PROD_MGR', 'PLANNER']);
        data = repairBoxMasterAndData_(user, payload || {});
        break;
      case 'saveCoreMaster':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'PROD_MGR', 'PLANNER', 'SALES']);
        data = saveCoreMaster_(user, payload || {});
        break;
      case 'deleteCoreMaster':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'PROD_MGR']);
        data = deleteCoreMaster_(user, payload || {});
        break;
      case 'repairCoreMasterAndData':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'PROD_MGR', 'PLANNER']);
        data = repairCoreMasterAndData_(user, payload || {});
        break;
      case 'resetTransactionsForGoLive':
        requireRole_(user, ['ADMIN']);
        data = resetTransactionsForGoLive_(user, payload || {});
        break;
      case 'getSalesDashboard':
        requirePermission_(user, 'SALES_ORDER', 'VIEW');
        data = readOrComputeViewCache_('SALES_DASH', user, payload || {}, 150, function() {
          return getSalesDashboard_(user, payload || {});
        });
        break;
      case 'getMyCustomers':
        requirePermission_(user, 'SALES_ORDER', 'VIEW');
        data = readOrComputeViewCache_('MY_CUST', user, payload || {}, 150, function() {
          return getMyCustomers_(user, payload || {});
        });
        break;
      case 'getCustomer360Tab':
        if (String((user && user.RoleCode) || '').toUpperCase() !== 'ACCOUNTING') {
          requirePermission_(user, 'SALES_ORDER', 'VIEW');
        }
        data = getCustomer360Tab_(user, payload || {});
        break;
      case 'addCustomerNote':
        requirePermission_(user, 'SALES_ORDER', 'CREATE');
        data = addCustomerNote_(user, payload || {});
        break;
      case 'deleteCustomerNote':
        requirePermission_(user, 'SALES_ORDER', 'EDIT');
        data = deleteCustomerNote_(user, payload || {});
        break;
      case 'auditUnmatchedSalesOwners':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
        data = auditUnmatchedSalesOwners_(user);
        break;
      case 'previewSOPricing':
        requirePermission_(user, 'SALES_ORDER', 'CREATE');
        data = previewSOPricing_(user, payload || {});
        break;
      case 'getMyItemDetails':
        requirePermission_(user, 'SALES_ORDER', 'VIEW');
        data = readOrComputeViewCache_('MY_ITEMS', user, payload || {}, 150, function() {
          return getMyItemDetails_(user, payload || {});
        });
        break;
      case 'updateMyItemDetail':
        requirePermission_(user, 'SALES_ORDER', 'CREATE');
        data = updateMyItemDetail_(user, payload || {});
        break;
      case 'getApprovedQuotesForSample':
        requirePermission_(user, 'SALES_ORDER', 'VIEW');
        data = readOrComputeViewCache_('SMP_QT', user, payload || {}, 150, function() {
          return getApprovedQuotesForSample_(user, payload || {});
        });
        break;
      case 'getSampleViewBundle':
        requirePermission_(user, 'SAMPLE', 'VIEW');
        data = readOrComputeViewCache_('SMP_BND', user, payload || {}, 150, function() {
          return {
            approvedQuotes: getApprovedQuotesForSample_(user, payload || {}),
            samples: getSampleRequests_(user, payload || {})
          };
        });
        break;
      case 'getPrintableSampleRequest':
        requirePermission_(user, 'SALES_ORDER', 'VIEW');
        data = getPrintableSampleRequest_(user, payload || {});
        break;
      case 'saveSalesPricePolicy':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
        data = saveSalesPricePolicy_(user, payload || {});
        break;
      case 'saveItemPricePolicy':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
        data = saveItemPricePolicy_(user, payload || {});
        break;
      case 'getSalesSignatureProfile':
        data = getSalesSignatureProfile_(user);
        break;
      case 'saveSalesSignatureProfile':
        data = saveSalesSignatureProfile_(user, payload || {});
        break;
      case 'saveDocumentPdfToDrive':
        data = saveDocumentPdfToDrive_(user, payload || {});
        break;
      case 'getQuotations':
        requirePermission_(user, 'SALES_ORDER', 'VIEW');
        data = readOrComputeViewCache_('QT', user, payload || {}, 150, function() {
          return getQuotations_(user, payload || {});
        });
        break;
      case 'createQuotation':
        requirePermission_(user, 'SALES_ORDER', 'CREATE');
        data = createQuotation_(user, payload || {}, requestId);
        break;
      case 'updateQuotation':
        requirePermission_(user, 'SALES_ORDER', 'CREATE');
        data = updateQuotation_(user, payload || {});
        break;
      case 'markQuotationSentToCustomer':
        requirePermission_(user, 'SALES_ORDER', 'CREATE');
        data = markQuotationSentToCustomer_(user, payload || {});
        break;
      case 'recordQuotationCustomerAcceptance':
        requirePermission_(user, 'SALES_ORDER', 'CREATE');
        data = recordQuotationCustomerAcceptance_(user, payload || {});
        break;
      case 'submitQuotationForApproval':
        requirePermission_(user, 'SALES_ORDER', 'CREATE');
        data = submitQuotationForApproval_(user, payload || {});
        break;
      case 'approveQuotation':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
        data = approveQuotation_(user, payload || {});
        break;
      case 'syncQuotationToMaster':
        requirePermission_(user, 'SALES_ORDER', 'CREATE');
        data = syncQuotationToMaster_(user, payload || {});
        break;
      case 'convertQuotationToSO':
        requirePermission_(user, 'SALES_ORDER', 'CREATE');
        data = convertQuotationToSO_(user, payload || {}, requestId);
        break;
      case 'cancelQuotation':
        requirePermission_(user, 'SALES_ORDER', 'EDIT');
        data = cancelQuotation_(user, payload || {});
        break;
      case 'deleteQuotation':
        requirePermission_(user, 'SALES_ORDER', 'EDIT');
        data = deleteQuotation_(user, payload || {});
        break;
      case 'getSalesTargetDashboard':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'SALES']);
        data = getSalesTargetDashboard_(user, payload || {});
        break;
      case 'saveSalesTarget':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
        data = saveSalesTarget_(user, payload || {});
        break;
      case 'deleteSalesTarget':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
        data = deleteSalesTarget_(user, payload || {});
        break;
      case 'copySalesTargetsFromPrevMonth':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
        data = copySalesTargetsFromPrevMonth_(user, payload || {});
        break;
      case 'saveCustomerBillingSchedule':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'SALES', 'ACCOUNTING']);
        data = saveCustomerBillingSchedule_(user, payload || {});
        break;
      case 'getArCashflowDashboard':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'ACCOUNTING']);
        data = getArCashflowDashboard_(user, payload || {});
        break;
      case 'sendArCashflowDigestNow':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
        data = sendArCashflowDigestNow_(user, payload || {});
        break;
      case 'submitArPaymentClaim':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'SALES', 'ACCOUNTING']);
        data = submitArPaymentClaim_(user, payload || {});
        break;
      case 'cancelArPaymentClaim':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'SALES', 'ACCOUNTING']);
        data = cancelArPaymentClaim_(user, payload || {});
        break;
      case 'saveCustomerAnnualSchedule':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'SALES', 'ACCOUNTING']);
        data = saveCustomerAnnualSchedule_(user, payload || {});
        break;
      case 'saveInvoiceConfirmedPayDates':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'ACCOUNTING']);
        data = saveInvoiceConfirmedPayDates_(user, payload || {});
        break;
      case 'getSalesOrders':
        requirePermission_(user, 'SALES_ORDER', 'VIEW');
        data = readOrComputeViewCache_('SO', user, payload || {}, 120, function() {
          return getSalesOrders_(user, payload || {});
        });
        break;
      case 'createSO':
        requirePermission_(user, 'SALES_ORDER', 'CREATE');
        data = createSO_(user, payload || {}, requestId);
        break;
      case 'submitPriceApproval':
        requirePermission_(user, 'SALES_ORDER', 'APPROVE');
        data = decidePriceApproval_(user, payload || {}, requestId);
        break;

      // Production Planning / JOB
      case 'getProductionQueue':
        requirePermission_(user, 'PRODUCTION_JOB', 'VIEW');
        data = readOrComputeViewCache_('PROD_Q', user, payload || {}, 150, function() {
          return getProductionQueue_(user, payload || {});
        });
        break;
      case 'getPlanningViewBundle':
        requirePermission_(user, 'PRODUCTION_JOB', 'VIEW');
        data = readOrComputeViewCache_('PLAN_BND', user, payload || {}, 120, function() {
          return {
            readySo: getSalesOrders_(user, { readyForPlanning: true, pageSize: 100 }),
            jobs: getProductionQueue_(user, payload || { page: 1, status: 'ALL', search: '' })
          };
        });
        break;
      case 'getRewindViewBundle':
        requirePermission_(user, 'REWIND', 'VIEW');
        data = readOrComputeViewCache_('RW_BND', user, payload || {}, 120, function() {
          let mixRuns = [];
          try {
            ensureCostingSyncModulesSchema_();
            mixRuns = readSheetObjects_('prod_mixing_runs').slice(-40).reverse().map(m => ({
              MixRunID: m.MixRunID,
              MixingDate: m.MixingDate,
              Shift: m.Shift,
              FormulaCode: m.FormulaCode,
              TotalBatchKg: m.TotalBatchKg
            }));
          } catch (eMix) {}
          return {
            jobs: getProductionQueue_(user, { pageSize: 100 }),
            jumbos: getJumboRuns_({ pageSize: 100 }),
            rewind: getRewindAndLots_(payload || { page: 1, pageSize: 60 }),
            mixings: mixRuns,
            todayShiftStatuses: getTodayShiftClosingStatuses_()
          };
        });
        break;
      case 'getTransferViewBundle':
        requirePermission_(user, 'TRANSFER', 'VIEW');
        data = readOrComputeViewCache_('TRF_BND', user, payload || {}, 120, function() {
          return {
            availableLots: getAvailableFinishedLots_(),
            transfers: getTransfers_(payload || { page: 1 }),
            todayShiftStatuses: getTodayShiftClosingStatuses_()
          };
        });
        break;
      case 'createJobFromSO':
        requirePermission_(user, 'PRODUCTION_JOB', 'CREATE');
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'PLANNER', 'PROD_MGR']);
        data = createJobFromSO_(user, payload || {}, requestId);
        break;
      case 'updateJobPlan':
        requirePermission_(user, 'PRODUCTION_JOB', 'EDIT');
        data = updateJobPlan_(user, payload || {}, requestId);
        break;
      case 'closeJob':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'PROD_SUP', 'PROD_MGR']);
        data = closeJob_(user, payload || {}, requestId);
        break;
      case 'requestJobReopen':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'PROD_SUP', 'PROD_MGR']);
        data = requestOrApproveJobReopen_(user, payload || {}, requestId);
        break;
      case 'getJobByBarcode':
        requirePermission_(user, 'REWIND', 'VIEW');
        data = getJobByBarcode_(user, payload || {});
        break;
      case 'validateJumboLotForJob':
        requirePermission_(user, 'REWIND', 'VIEW');
        data = validateJumboLotForJob_(user, payload || {});
        break;
      case 'getPrintableJob':
        requirePermission_(user, 'PRODUCTION_JOB', 'VIEW');
        data = getPrintableJob_(payload || {});
        break;

      // Jumbo & Rewind / Finished Goods
      case 'getJumboRuns':
        requirePermission_(user, 'JUMBO', 'VIEW');
        data = getJumboRuns_(payload || {});
        break;
      case 'createJumboRun':
        requirePermission_(user, 'JUMBO', 'CREATE');
        data = createJumboRun_(user, payload || {}, requestId);
        break;
      case 'getRewindAndLots':
        requirePermission_(user, 'REWIND', 'VIEW');
        data = getRewindAndLots_(payload || {});
        break;
      case 'recordRewind':
        requirePermission_(user, 'REWIND', 'CREATE');
        data = recordRewind_(user, payload || {}, requestId);
        break;
      case 'approveBackdatedRewind':
        requireRole_(user, ['PROD_SUP', 'PROD_MGR']);
        data = approveBackdatedRewind_(user, payload || {}, requestId);
        break;
      case 'updateFinishedLot':
        requirePermission_(user, 'REWIND', 'EDIT');
        data = updateFinishedLot_(user, payload || {}, requestId);
        break;
      case 'cancelFinishedLot':
        requireRole_(user, ['ADMIN', 'PROD_SUP', 'PROD_MGR']);
        data = cancelFinishedLot_(user, payload || {}, requestId);
        break;
      case 'updateCollaboratingWorkers':
        requirePermission_(user, 'REWIND', 'EDIT');
        data = updateCollaboratingWorkers_(user, payload || {}, requestId);
        break;

      // Warehouse Transfer & IMS Integration
      case 'getAvailableFinishedLots':
        requirePermission_(user, 'TRANSFER', 'VIEW');
        data = getAvailableFinishedLots_(payload || {});
        break;
      case 'getTransfers':
        requirePermission_(user, 'TRANSFER', 'VIEW');
        data = getTransfers_(payload || {});
        break;
      case 'createTransfer':
        requirePermission_(user, 'TRANSFER', 'CREATE');
        data = createTransfer_(user, payload || {}, requestId);
        if (payload && payload.autoConfirm === true && data && data.transferId) {
          const canAutoSend = ['ADMIN', 'EXECUTIVE', 'PROD_SUP', 'PROD_MGR', 'OPERATOR'].includes(String((user && user.RoleCode) || '').toUpperCase());
          if (canAutoSend) {
            try {
              const ap = approveAndQueueTransfer_(user, { transferId: data.transferId }, requestId);
              data.autoConfirmed = true;
              data.dispatchResult = ap && ap.dispatchResult;
              data.status = (ap && ap.dispatchResult && ap.dispatchResult.status === 'SENT') ? 'Pending Receipt' : 'Queued';
            } catch (autoErr) {
              data.autoConfirmed = false;
              data.autoConfirmError = autoErr && autoErr.message ? autoErr.message : String(autoErr);
            }
          }
        }
        break;
      case 'approveTransfer':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'PROD_SUP', 'PROD_MGR']);
        data = approveAndQueueTransfer_(user, payload || {}, requestId);
        break;
      case 'cancelTransfer':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'PROD_SUP', 'PROD_MGR']);
        data = cancelTransfer_(user, payload || {}, requestId);
        break;
      case 'retryTransfer':
        requireRole_(user, ['PROD_SUP', 'PROD_MGR', 'ADMIN']);
        data = retryOutboundQueue_(user, payload || {}, requestId);
        break;
      case 'getPrintableTransfer':
        requirePermission_(user, 'TRANSFER', 'VIEW');
        data = getPrintableTransfer_(payload || {});
        break;

      // Admin, Setup, Backup, Audit
      case 'setupSchema':
        requireRole_(user, ['ADMIN']);
        data = setupProductionSchema_();
        break;
      case 'installQueueTrigger':
        requireRole_(user, ['ADMIN']);
        data = installQueueTrigger_();
        break;
      case 'getIntegrationSettings':
        requireRole_(user, ['ADMIN']);
        data = getIntegrationSettings_();
        break;
      case 'saveIntegrationSettings':
        requireRole_(user, ['ADMIN']);
        data = saveIntegrationSettings_(user, payload || {}, requestId);
        break;
      case 'getUsersAndEmployees':
        requireRole_(user, ['ADMIN']);
        data = readOrComputeViewCache_('USERS_EMP', user, payload || {}, 180, function() {
          return getUsersAndEmployees_();
        });
        break;
      case 'getUsersViewBundle':
        requireRole_(user, ['ADMIN']);
        data = readOrComputeViewCache_('USR_BND', user, payload || {}, 180, function() {
          return {
            usersData: getUsersAndEmployees_(),
            territoryData: getTerritoryData_()
          };
        });
        break;
      case 'getMasterViewBundle':
        data = readOrComputeViewCache_('MST_BND', user, payload || {}, 90, function() {
          const canAudit = hasRoleOrPermForAudit_(user);
          return {
            items: getItemDetails_(user, { search: (payload && payload.search) || '', pageSize: Number((payload && payload.pageSize) || 50) }),
            audit: canAudit ? getAuditHistory_({}) : { items: [] }
          };
        });
        break;
      case 'seedOrgRoles':
        requireRole_(user, ['ADMIN', 'EXECUTIVE']);
        data = seedJsvOrgRoles_(user);
        break;
      case 'getTerritoryData':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
        data = readOrComputeViewCache_('TERR', user, payload || {}, 180, function() {
          return getTerritoryData_();
        });
        break;
      case 'assignCustomerTerritory':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
        data = assignCustomerTerritory_(user, payload || {});
        break;
      case 'saveUserAccount':
        requireRole_(user, ['ADMIN']);
        data = saveUserAccount_(user, payload || {}, requestId);
        break;
      case 'deleteUserAccount':
        requireRole_(user, ['ADMIN']);
        data = deleteUserAccount_(user, payload || {});
        break;
      case 'runBackup':
        requireRole_(user, ['ADMIN']);
        data = runBackup_(user, requestId);
        break;
      case 'getAuditHistory':
        requirePermission_(user, 'AUDIT', 'VIEW');
        data = readOrComputeViewCache_('AUDIT', user, payload || {}, 30, function() {
          return getAuditHistory_(payload || {});
        });
        break;
      case 'getNotifications':
        data = getNotifications_(user);
        break;
      case 'markNotificationRead':
        data = markNotificationRead_(user, payload || {});
        break;

      // Phase 2: Executive Dashboard, Approval Center, Sample, OT, Quality, Reports, Costing, Reliability
      case 'getDashboardAnalytics':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'PLANNER', 'PROD_MGR', 'PROD_SUP', 'OPERATOR']);
        data = readOrComputeViewCache_('DASH', user, payload || {}, 120, function() {
          return getDashboardAnalytics_(user, payload || {});
        });
        break;
      case 'getApprovalCenter':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'PROD_MGR', 'PROD_SUP']);
        requirePermission_(user, 'APPROVAL_CENTER', 'VIEW');
        data = readOrComputeViewCache_('APR', user, payload || {}, 120, function() {
          return getApprovalCenter_(user);
        });
        break;
      case 'decideApprovalCenterItem':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'PROD_MGR', 'PROD_SUP']);
        requirePermission_(user, 'APPROVAL_CENTER', 'APPROVE');
        data = decideApprovalCenterItem_(user, payload || {}, requestId);
        break;
      case 'getSampleRequests':
        requirePermission_(user, 'SAMPLE', 'VIEW');
        data = readOrComputeViewCache_('SAMPLE', user, payload || {}, 150, function() {
          return getSampleRequests_(user, payload || {});
        });
        break;
      case 'createSampleRequest':
        requirePermission_(user, 'SAMPLE', 'CREATE');
        data = createSampleRequest_(user, payload || {}, requestId);
        break;
      case 'decideSampleRequest':
        requirePermission_(user, 'SAMPLE', 'APPROVE');
        data = decideSampleRequest_(user, payload || {}, requestId);
        break;
      case 'updateSampleLogistics':
        requirePermission_(user, 'SAMPLE', 'EDIT');
        data = updateSampleLogistics_(user, payload || {}, requestId);
        break;
      case 'getOTRequests':
        requirePermission_(user, 'OT', 'VIEW');
        data = getOTRequests_(payload || {});
        break;
      case 'createOTRequest':
        requirePermission_(user, 'OT', 'CREATE');
        data = createOTRequest_(user, payload || {}, requestId);
        break;
      case 'decideOTRequest':
        requirePermission_(user, 'OT', 'APPROVE');
        data = decideOTRequest_(user, payload || {}, requestId);
        break;
      case 'confirmOTActual':
        requirePermission_(user, 'OT', 'EDIT');
        data = confirmOTActual_(user, payload || {}, requestId);
        break;
      case 'getPrintableOT':
        requirePermission_(user, 'OT', 'VIEW');
        data = getPrintableOT_(payload || {});
        break;
      case 'getQualityAndExceptions':
        requirePermission_(user, 'QUALITY', 'VIEW');
        data = getQualityAndExceptions_(payload || {});
        break;
      case 'recordQualityRecord':
        requirePermission_(user, 'QUALITY', 'CREATE');
        data = recordQualityRecord_(user, payload || {}, requestId);
        break;
      case 'recordProductionException':
        requirePermission_(user, 'QUALITY', 'CREATE');
        data = recordProductionException_(user, payload || {}, requestId);
        break;
      case 'resolveProductionException':
        requirePermission_(user, 'QUALITY', 'EDIT');
        data = resolveProductionException_(user, payload || {}, requestId);
        break;
      case 'getProductionReports':
        requirePermission_(user, 'REPORTS', 'VIEW');
        data = readOrComputeViewCache_('REPS', user, payload || {}, 120, function() {
          return getProductionReports_(payload || {});
        });
        break;
      case 'getReportsViewBundle':
        requirePermission_(user, 'REPORTS', 'VIEW');
        data = readOrComputeViewCache_('REP_BND', user, payload || {}, 120, function() {
          return {
            costing: getCostingSyncOverview_({
              periodDate: (payload && payload.periodDate) || todayStr_(),
              shiftCode: (payload && payload.shiftCode) || 'ALL'
            }),
            reports: getProductionReports_({
              startDate: (payload && payload.startDate) || '',
              endDate: (payload && payload.endDate) || '',
              machineCode: (payload && payload.machineCode) || '',
              jobNo: (payload && payload.jobNo) || ''
            })
          };
        });
        break;
      case 'getProdResinState':
        requirePermission_(user, 'RESIN_MIXING', 'VIEW');
        data = getProdResinState_();
        break;
      case 'getResinMixingHub':
        requirePermission_(user, 'RESIN_MIXING', 'VIEW');
        data = readOrComputeViewCache_('MIX_HUB', user, payload || {}, 120, function() {
          return getResinMixingHub_();
        });
        break;
      case 'getRegrindReceipts':
        requirePermission_(user, 'RESIN_MIXING', 'VIEW');
        data = getRegrindReceipts_(payload || {});
        break;
      case 'recordRegrindReceipt':
        requirePermission_(user, 'RESIN_MIXING', 'CREATE');
        data = recordRegrindReceipt_(user, payload || {}, requestId);
        break;
      case 'recordShiftScrapSummary':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'PROD_MGR', 'PROD_SUP', 'PLANNER', 'OPERATOR']);
        data = recordShiftScrapSummary_(user, payload || {}, requestId);
        break;
      case 'getJobPalletTags':
        requirePermission_(user, 'PRODUCTION_JOB', 'VIEW');
        data = getJobPalletTags_(payload || {});
        break;
      case 'issueJobPalletTags':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'PLANNER', 'PROD_MGR', 'PROD_SUP', 'OPERATOR']);
        data = issueJobPalletTags_(user, payload || {}, requestId);
        break;
      case 'getShiftClosingSummary':
        requirePermission_(user, 'REWIND', 'VIEW');
        data = getShiftClosingSummary_(payload || {});
        break;
      case 'saveResinOpeningStock':
        requirePermission_(user, 'RESIN_MIXING', 'EDIT');
        data = saveResinOpeningStock_(user, payload || {});
        break;
      case 'saveMixingTankAdjustment':
        requirePermission_(user, 'RESIN_MIXING', 'EDIT');
        data = saveMixingTankAdjustment_(user, payload || {});
        break;
      case 'getDailyResinRequests':
        requirePermission_(user, 'RESIN_MIXING', 'VIEW');
        data = (payload && payload.forceSync === true)
          ? getDailyResinRequests_(payload || {})
          : readOrComputeViewCache_('DRR', user, payload || {}, 120, function() {
              return getDailyResinRequests_(payload || {});
            });
        break;
      case 'createDailyResinRequest':
        requirePermission_(user, 'RESIN_MIXING', 'CREATE');
        data = createDailyResinRequest_(user, payload || {}, requestId);
        break;
      case 'updateDailyResinRequest':
        requirePermission_(user, 'RESIN_MIXING', 'EDIT');
        data = updateDailyResinRequest_(user, payload || {}, requestId);
        break;
      case 'addDailyResinGrade':
        requirePermission_(user, 'RESIN_MIXING', 'CREATE');
        data = saveResinGrade_(user, payload || {}, requestId);
        break;
      case 'getResinGrades':
        requirePermission_(user, 'RESIN_MIXING', 'VIEW');
        data = getResinGrades_(payload || {});
        break;
      case 'updateResinGrade':
        requirePermission_(user, 'RESIN_MIXING', 'EDIT');
        data = updateResinGrade_(user, payload || {}, requestId);
        break;
      case 'deleteOrDeactivateResinGrade':
        requirePermission_(user, 'RESIN_MIXING', 'EDIT');
        data = deleteOrDeactivateResinGrade_(user, payload || {}, requestId);
        break;
      case 'reactivateResinGrade':
        requirePermission_(user, 'RESIN_MIXING', 'EDIT');
        data = reactivateResinGrade_(user, payload || {}, requestId);
        break;
      case 'recordProdResinReceipt':
        requirePermission_(user, 'RESIN_MIXING', 'CREATE');
        data = recordProdResinReceipt_(user, payload || {});
        break;
      case 'cancelProdResinReceipt':
        requirePermission_(user, 'RESIN_MIXING', 'EDIT');
        data = cancelProdResinReceipt_(user, payload || {});
        break;
      case 'recordProdMixingRun':
        requirePermission_(user, 'RESIN_MIXING', 'CREATE');
        data = recordProdMixingRun_(user, payload || {});
        break;
      case 'deleteProdMixingRun':
        requirePermission_(user, 'RESIN_MIXING', 'EDIT');
        data = deleteProdMixingRun_(user, payload || {});
        break;
      case 'getDailyJumboState':
        requirePermission_(user, 'JUMBO', 'VIEW');
        data = readOrComputeViewCache_('JMB_ST', user, payload || {}, 120, function() {
          return getDailyJumboState_();
        });
        break;
      case 'getJumboMrpBundle':
        requirePermission_(user, 'JUMBO', 'VIEW');
        data = readOrComputeViewCache_('JMB_MRP', user, payload || {}, 120, function() {
          return getJumboMrpBundle_(user, payload || {});
        });
        break;
      case 'saveJumboSpec':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'PLANNER', 'PROD_MGR', 'PROD_SUP']);
        data = saveJumboSpec_(user, payload || {});
        break;
      case 'saveJumboOpeningStock':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'PLANNER', 'PROD_MGR', 'PROD_SUP']);
        data = saveJumboOpeningStock_(user, payload || {});
        break;
      case 'createJumboBlowingPlan':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'PLANNER', 'PROD_MGR', 'PROD_SUP']);
        data = createJumboBlowingPlan_(user, payload || {});
        break;
      case 'updateJumboBlowingPlanStatus':
        requireRole_(user, ['ADMIN', 'EXECUTIVE', 'PLANNER', 'PROD_MGR', 'PROD_SUP']);
        data = updateJumboBlowingPlanStatus_(user, payload || {});
        break;
      case 'createDailyJumboLot':
        requirePermission_(user, 'JUMBO', 'CREATE');
        data = createDailyJumboLot_(user, payload || {});
        break;
      case 'getCostingSyncOverview':
        requirePermission_(user, 'REPORTS', 'VIEW');
        data = getCostingSyncOverview_(payload || {});
        break;
      case 'syncUnifiedCostingBatch':
        requirePermission_(user, 'COSTING_SYNC', 'CREATE');
        data = syncUnifiedCostingBatch_(user, payload || {});
        break;
      case 'retryCostingOutboundQueue':
        requirePermission_(user, 'COSTING_SYNC', 'CREATE');
        data = retryCostingOutboundQueue_(user, payload || {});
        break;
      case 'syncToCosting':
        requirePermission_(user, 'COSTING_SYNC', 'CREATE');
        data = syncToCosting_(user, payload || {}, requestId);
        break;
      case 'getResinMixingOverview':
        requirePermission_(user, 'RESIN_MIXING', 'VIEW');
        data = getResinMixingOverview_();
        break;
      case 'saveResinGrade':
        requirePermission_(user, 'RESIN_MIXING', 'CREATE');
        data = saveResinGrade_(user, payload || {}, requestId);
        break;
      case 'saveResinRecipe':
        requirePermission_(user, 'RESIN_MIXING', 'CREATE');
        data = saveResinRecipe_(user, payload || {}, requestId);
        break;
      case 'recordResinMixing':
        requirePermission_(user, 'RESIN_MIXING', 'CREATE');
        data = recordResinMixing_(user, payload || {}, requestId);
        break;
      case 'getReliabilityOverview':
        requireRole_(user, ['ADMIN']);
        data = readOrComputeViewCache_('REL', user, payload || {}, 60, function() {
          return getReliabilityOverview_();
        });
        break;
      case 'getReliabilityViewBundle':
        requireRole_(user, ['ADMIN']);
        data = readOrComputeViewCache_('REL_BND', user, payload || {}, 60, function() {
          return {
            settings: getIntegrationSettings_(),
            overview: getReliabilityOverview_()
          };
        });
        break;
      case 'migrateProductionSchema':
        requireRole_(user, ['ADMIN']);
        data = migrateProductionSchema_();
        break;

      default:
        return wrapErr_('UNKNOWN_ACTION', 'ไม่พบคำสั่ง: ' + action, requestId);
    }

    if (IDEMPOTENT_WRITE_ACTIONS_.has(action)) {
      invalidateProdCacheVersion_();
    }

    if (idemCacheKey) {
      try {
        const s = JSON.stringify(data || {});
        if (s.length < 90000) CacheService.getScriptCache().put(idemCacheKey, s, 600);
      } catch (ignoreIdemPut) {}
    }
    const _perf = {
      serverMs: Math.max(0, Date.now() - _apiStartMs),
      sheetReadMs: _REQ_SHEET_READ_MS_,
      sheetReads: _REQ_SHEET_READ_COUNT_,
      cacheHit: _REQ_VIEW_CACHE_HIT_
    };
    return wrapOk_(data, 'ดำเนินการสำเร็จ', requestId, _perf);
  } catch (err) {
    const code = err.code || 'ERROR';
    const msg = err.message || 'เกิดข้อผิดพลาดในระบบ';
    if (code === 'ERROR') {
      logError_('API:' + action, action, err, { payloadKeys: payload ? Object.keys(payload) : [] });
    }
    return wrapErr_(code, msg, requestId);
  }
}

function wrapOk_(data, message, requestId, perf) {
  const out = {
    success: true,
    code: 'OK',
    message: message || 'Operation completed',
    data: data || {},
    dataVersion: getProdCacheVersion_(),
    requestId: requestId || generateUuid_('REQ'),
    serverTime: nowIso_()
  };
  if (perf) out._perf = perf;
  return out;
}

function wrapErr_(code, message, requestId) {
  return {
    success: false,
    code: code || 'ERROR',
    message: message || 'Operation failed',
    data: {},
    requestId: requestId || generateUuid_('REQ'),
    serverTime: nowIso_()
  };
}

function throwAppError_(code, message) {
  const e = new Error(message);
  e.code = code;
  throw e;
}

// ============================================================================
// [ZONE: DATABASE ACCESS & IDEMPOTENT SCHEMA SETUP]
// ============================================================================

var _REQ_DB_ = null;
var _REQ_SHEET_CACHE_ = {};
var _REQ_SCHEMA_CACHE_ = {};
var _REQ_SHEET_READ_MS_ = 0;
var _REQ_SHEET_READ_COUNT_ = 0;
var _REQ_VIEW_CACHE_HIT_ = false;

function resetRequestSheetCache_() {
  _REQ_DB_ = null;
  _REQ_SHEET_CACHE_ = {};
  _REQ_SCHEMA_CACHE_ = {};
  _REQ_SHEET_READ_MS_ = 0;
  _REQ_SHEET_READ_COUNT_ = 0;
  _REQ_VIEW_CACHE_HIT_ = false;
}

var _REQ_HEADER_CACHE_ = {};
const MASTER_CACHE_SHEETS_ = new Set([
  'Customers', 'CustomerAssignments', 'ItemDetails', 'SalesPricePolicies',
  'Users', 'Roles', 'Permissions', 'UserRoles',
  'MachineMaster', 'ShiftMaster', 'ResinMaster', 'ResinRecipes', 'JumboSpecMaster',
  'CoreMaster', 'PackagingBoxMaster', 'SystemSettings', 'EmployeeMaster'
]);
const NON_DATA_CACHE_SHEETS_ = new Set([
  'UserSessions', 'ErrorLogs', 'SyncHistory', 'AuditLogs'
]);

function getProdCacheVersion_() {
  try {
    return CacheService.getScriptCache().get('PROD_CACHE_VER') || '1';
  } catch (e) { return '1'; }
}

function getSheetCacheVersion_(sheetName) {
  try {
    return CacheService.getScriptCache().get('PROD_SV_' + sheetName) || '1';
  } catch (e) { return '1'; }
}

function invalidateSheetCache_(sheetName) {
  if (!sheetName) return;
  delete _REQ_SHEET_CACHE_[sheetName];
  if (NON_DATA_CACHE_SHEETS_.has(sheetName)) return;
  const ts = String(Date.now());
  try {
    const cache = CacheService.getScriptCache();
    if (MASTER_CACHE_SHEETS_.has(sheetName)) {
      cache.put('PROD_SV_' + sheetName, ts, 21600);
    }
    cache.put('PROD_CACHE_VER', ts, 21600);
  } catch (e) {}
}

// Silent Auto-Sync Trigger: immediately invalidates cache when Google Sheets is edited directly
function onSheetChangeAutoSync(e) {
  try {
    const ts = String(Date.now());
    const cache = CacheService.getScriptCache();
    const sh = e && e.range && e.range.getSheet ? e.range.getSheet() : (e && e.source && e.source.getActiveSheet ? e.source.getActiveSheet() : null);
    if (sh) {
      const name = sh.getName();
      if (MASTER_CACHE_SHEETS_.has(name)) {
        cache.put('PROD_SV_' + name, ts, 21600);
      }
    } else {
      MASTER_CACHE_SHEETS_.forEach(name => cache.put('PROD_SV_' + name, ts, 21600));
    }
    cache.put('PROD_CACHE_VER', ts, 21600);
  } catch (ignore) {}
}
function onEdit(e) { onSheetChangeAutoSync(e); }

function invalidateProdCacheVersion_() {
  _REQ_SHEET_CACHE_ = {};
  try {
    CacheService.getScriptCache().put('PROD_CACHE_VER', String(Date.now()), 21600);
  } catch (e) {}
}

function readOrComputeViewCache_(tag, user, params, ttlSeconds, computeFn) {
  try {
    const cache = CacheService.getScriptCache();
    const ver = cache.get('PROD_CACHE_VER') || '0';
    const scopeKey = String((user && user.RoleCode) || '') + '_' + String((user && user.Username) || '');
    const pRaw = JSON.stringify(params || {});
    const pHash = sha256Hex_(scopeKey + '|' + pRaw).slice(0, 16);
    const baseKey = 'PROD_VC_' + tag + '_' + ver + '_' + pHash;
    const metaRaw = cache.get(baseKey + '_m');
    if (metaRaw) {
      const cnt = Number(metaRaw);
      if (cnt > 0 && cnt <= 12) {
        const keys = [];
        for (let i = 0; i < cnt; i++) keys.push(baseKey + '_' + i);
        const map = typeof cache.getAll === 'function' ? cache.getAll(keys) : null;
        let full = '', ok = true;
        for (let i = 0; i < cnt; i++) {
          const part = map ? map[keys[i]] : cache.get(keys[i]);
          if (part === undefined || part === null) { ok = false; break; }
          full += part;
        }
        if (ok && full) {
          _REQ_VIEW_CACHE_HIT_ = true;
          return JSON.parse(full);
        }
      }
    }
    const val = computeFn();
    try {
      const latestVer = cache.get('PROD_CACHE_VER') || ver;
      const writeBaseKey = 'PROD_VC_' + tag + '_' + latestVer + '_' + pHash;
      const raw = JSON.stringify(val);
      const CHUNK = 80000;
      const cnt = Math.ceil(raw.length / CHUNK);
      if (cnt > 0 && cnt <= 12) {
        const putObj = {};
        putObj[writeBaseKey + '_m'] = String(cnt);
        for (let i = 0; i < cnt; i++) putObj[writeBaseKey + '_' + i] = raw.slice(i * CHUNK, (i + 1) * CHUNK);
        if (typeof cache.putAll === 'function') cache.putAll(putObj, ttlSeconds || 120);
        else Object.keys(putObj).forEach(k => cache.put(k, putObj[k], ttlSeconds || 120));
      }
    } catch (ePut) {}
    return val;
  } catch (eCache) {
    return computeFn();
  }
}

function getDb_() {
  if (!_REQ_DB_) {
    _REQ_DB_ = SpreadsheetApp.openById(APP_CONFIG.SPREADSHEET_ID);
  }
  return _REQ_DB_;
}

function readSheetObjects_(sheetName, bypassReqCache) {
  if (!bypassReqCache && Object.prototype.hasOwnProperty.call(_REQ_SHEET_CACHE_, sheetName)) {
    return _REQ_SHEET_CACHE_[sheetName];
  }
  const _srT0 = Date.now();
  const ss = getDb_();
  const ws = ss.getSheetByName(sheetName);
  if (!ws) return [];
  const lastRow = ws.getLastRow();
  const lastCol = ws.getLastColumn();
  if (lastRow < 2 || lastCol < 1) {
    _REQ_SHEET_READ_MS_ += Math.max(0, Date.now() - _srT0);
    _REQ_SHEET_READ_COUNT_++;
    _REQ_SHEET_CACHE_[sheetName] = [];
    return [];
  }
  const values = ws.getRange(1, 1, lastRow, lastCol).getValues();
  _REQ_SHEET_READ_MS_ += Math.max(0, Date.now() - _srT0);
  _REQ_SHEET_READ_COUNT_++;
  const headers = values[0].map(h => String(h || '').trim());
  const out = [];
  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    if (row.every(v => v === '' || v === null)) continue;
    const obj = { _rowIndex: r + 1 };
    for (let c = 0; c < headers.length; c++) {
      if (headers[c]) { const v = row[c]; obj[headers[c]] = (v instanceof Date && !isNaN(v.getTime())) ? formatIso_(v) : v; }
    }
    out.push(obj);
  }
  _REQ_SHEET_CACHE_[sheetName] = out;
  return out;
}

function readCachedMasterSheet_(sheetName, ttlSeconds) {
  // Never cache volatile transactional sheets across requests
  if (!MASTER_CACHE_SHEETS_.has(sheetName)) {
    return readSheetObjects_(sheetName);
  }
  if (Object.prototype.hasOwnProperty.call(_REQ_SHEET_CACHE_, sheetName)) {
    return _REQ_SHEET_CACHE_[sheetName];
  }
  const ver = getSheetCacheVersion_(sheetName);
  const baseKey = 'PROD_MC_' + sheetName + '_' + ver;
  const cache = CacheService.getScriptCache();
  try {
    const metaRaw = cache.get(baseKey + '_m');
    if (metaRaw) {
      const count = Number(metaRaw);
      if (count > 0 && count <= 25) {
        const chunkKeys = [];
        for (let i = 0; i < count; i++) chunkKeys.push(baseKey + '_' + i);
        const chunkMap = typeof cache.getAll === 'function' ? cache.getAll(chunkKeys) : null;
        let full = '';
        let ok = true;
        for (let i = 0; i < count; i++) {
          const part = chunkMap ? chunkMap[chunkKeys[i]] : cache.get(chunkKeys[i]);
          if (part === undefined || part === null) { ok = false; break; }
          full += part;
        }
        if (ok && full) {
          const parsed = JSON.parse(full);
          _REQ_SHEET_CACHE_[sheetName] = parsed;
          return parsed;
        }
      }
    }
  } catch (e) {}
  const rows = readSheetObjects_(sheetName);
  try {
    const raw = JSON.stringify(rows);
    const CHUNK_SIZE = 80000;
    const count = Math.ceil(raw.length / CHUNK_SIZE);
    if (count > 0 && count <= 25) {
      const payload = {};
      payload[baseKey + '_m'] = String(count);
      for (let i = 0; i < count; i++) {
        payload[baseKey + '_' + i] = raw.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      }
      if (typeof cache.putAll === 'function') cache.putAll(payload, ttlSeconds || 300);
      else Object.keys(payload).forEach(k => cache.put(k, payload[k], ttlSeconds || 300));
    }
  } catch (e) {}
  return rows;
}

function getSheetHeadersCached_(ws, sheetName) {
  if (_REQ_HEADER_CACHE_[sheetName]) return _REQ_HEADER_CACHE_[sheetName];
  const lastCol = ws.getLastColumn();
  if (lastCol < 1) return [];
  const headers = ws.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h || '').trim());
  _REQ_HEADER_CACHE_[sheetName] = headers;
  return headers;
}

function appendRowObject_(sheetName, obj) {
  const ss = getDb_();
  let ws = ss.getSheetByName(sheetName);
  if (!ws) {
    if (typeof SHEET_SCHEMAS !== "undefined" && SHEET_SCHEMAS[sheetName]) {
      ws = ss.insertSheet(sheetName);
      ws.appendRow(SHEET_SCHEMAS[sheetName]);
      ws.setFrozenRows(1);
    } else {
      throwAppError_("MISSING_SHEET", "ไม่พบชีต " + sheetName + " กรุณารันติดตั้งโครงสร้างชีตก่อน");
    }
  }
  const headers = getSheetHeadersCached_(ws, sheetName);
  const row = headers.map(h => (obj[h] !== undefined && obj[h] !== null) ? obj[h] : '');
  ws.appendRow(row);
  invalidateSheetCache_(sheetName);
  return true;
}

function appendRowObjects_(sheetName, objs) {
  if (!Array.isArray(objs) || objs.length === 0) return 0;
  if (objs.length === 1) {
    appendRowObject_(sheetName, objs[0]);
    return 1;
  }
  const ss = getDb_();
  let ws = ss.getSheetByName(sheetName);
  if (!ws) {
    if (typeof SHEET_SCHEMAS !== "undefined" && SHEET_SCHEMAS[sheetName]) {
      ws = ss.insertSheet(sheetName);
      ws.appendRow(SHEET_SCHEMAS[sheetName]);
      ws.setFrozenRows(1);
    } else {
      throwAppError_("MISSING_SHEET", "ไม่พบชีต " + sheetName + " กรุณารันติดตั้งโครงสร้างชีตก่อน");
    }
  }
  const headers = getSheetHeadersCached_(ws, sheetName);
  const rows = objs.map(obj => headers.map(h => (obj[h] !== undefined && obj[h] !== null) ? obj[h] : ''));
  const startRow = ws.getLastRow() + 1;
  ws.getRange(startRow, 1, rows.length, headers.length).setValues(rows);
  invalidateSheetCache_(sheetName);
  return rows.length;
}

function updateRowObjectByKey_(sheetName, keyCol, keyVal, updates) {
  const ss = getDb_();
  const ws = ss.getSheetByName(sheetName);
  if (!ws) throwAppError_('MISSING_SHEET', 'ไม่พบชีต ' + sheetName);
  const lastRow = ws.getLastRow();
  const lastCol = ws.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return false;
  const headers = ws.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h || '').trim());
  const keyIdx = headers.indexOf(keyCol);
  if (keyIdx === -1) throwAppError_('MISSING_COLUMN', 'ไม่พบคอลัมน์ ' + keyCol + ' ในชีต ' + sheetName);

  const keyVals = ws.getRange(2, keyIdx + 1, lastRow - 1, 1).getValues();
  const targetStr = String(keyVal);
  let matchedRow = -1;
  for (let r = 0; r < keyVals.length; r++) {
    if (String(keyVals[r][0]) === targetStr) {
      matchedRow = r + 2;
      break;
    }
  }
  if (matchedRow === -1) return false;

  // Write ONLY the specific columns being updated so unrelated columns with legacy
  // Google Sheets Data Validation rules (e.g. AN/SourceSalesOwner) are never re-validated.
  Object.keys(updates).forEach(k => {
    const idx = headers.indexOf(k);
    if (idx === -1) return;
    const cell = ws.getRange(matchedRow, idx + 1);
    try {
      cell.setValue(updates[k]);
    } catch (dvErr) {
      try { cell.clearDataValidations(); } catch (ignore) {}
      cell.setValue(updates[k]);
    }
  });
  invalidateSheetCache_(sheetName);
  return true;
}

// Backward-compatible alias so legacy callers never throw ReferenceError
function updateRowByKey_(sheetName, keyCol, keyVal, updates) {
  return updateRowObjectByKey_(sheetName, keyCol, keyVal, updates);
}

function ensureSheetColumns_(sheetName, requiredCols) {
  if (!sheetName || !requiredCols || !requiredCols.length) return;
  const sig = 'COL_' + sheetName + '_' + sha256Hex_(requiredCols.join('|')).slice(0, 12);
  if (_REQ_SCHEMA_CACHE_[sig]) return;
  try {
    if (CacheService.getScriptCache().get('PROD_SCH_' + sig) === '1') {
      _REQ_SCHEMA_CACHE_[sig] = true;
      return;
    }
  } catch (e) {}
  const ss = getDb_();
  const ws = ss.getSheetByName(sheetName);
  if (!ws || ws.getLastColumn() < 1) return;
  const existing = ws.getRange(1, 1, 1, ws.getLastColumn()).getValues()[0].map(h => String(h || '').trim());
  const missing = (requiredCols || []).filter(col => existing.indexOf(col) < 0);
  if (missing.length > 0) {
    ws.getRange(1, existing.length + 1, 1, missing.length).setValues([missing]);
    delete _REQ_HEADER_CACHE_[sheetName];
  }
  _REQ_SCHEMA_CACHE_[sig] = true;
  try { CacheService.getScriptCache().put('PROD_SCH_' + sig, '1', 1800); } catch (e) {}
}

function setupProductionSchema_() {
  const ss = getDb_();
  const requiredSheets = {
    FinishedLots: ['FinishedLotID', 'JobID', 'JobNo', 'SOID', 'SONo', 'ItemCode', 'SKU', 'LOTNo', 'GoodRolls', 'OffGradeRolls', 'Cartons', 'PartialCartonRolls', 'WeightKG', 'AvailableForTransferQty', 'Status', 'CreatedAt', 'CreatedBy'],
    ProductionEntries: ['EntryID', 'JobID', 'JobNo', 'MachineID', 'MachineCode', 'ProductionDate', 'Shift', 'EntryType', 'GoodQty', 'OffGradeQty', 'ActualWeightKG', 'LOTNo', 'Status', 'EnteredBy', 'EnteredAt', 'UpdatedAt', 'CorrectionReason'],
    ProductionWorkers: ['WorkerLinkID', 'EntryID', 'EmployeeID', 'EmployeeName'],
    Transfers: ['TransferID', 'TransferNo', 'CurrentVersion', 'Status', 'ConfirmedBy', 'ConfirmedAt', 'CreatedBy', 'CreatedAt', 'UpdatedAt'],
    TransferLines: ['TransferLineID', 'TransferID', 'JobID', 'JobNo', 'FinishedLotID', 'SKU', 'ItemCode', 'LOTNo', 'Qty', 'Unit', 'WeightKG', 'Status'],
    TransferVersions: ['TransferVersionID', 'TransferID', 'VersionNo', 'SnapshotJson', 'ChangeReason', 'ChangedBy', 'ApprovedBy', 'ChangedAt'],
    TransferReceiptsMirror: ['ReceiptMirrorID', 'TransferID', 'TransferLineID', 'IMSReceiptReference', 'AcceptedQty', 'RejectedQty', 'ReceiptStatus', 'LastSyncedAt'],
    ApprovalRequests: ['ApprovalID', 'ResourceType', 'ResourceID', 'Action', 'RequestedBy', 'ApproverRole', 'Status', 'Reason', 'CreatedAt', 'DecidedBy', 'DecidedAt'],
    OutboundQueue: ['QueueID', 'ResourceType', 'ResourceID', 'VersionNo', 'IdempotencyKey', 'TargetSystem', 'EndpointUrl', 'PayloadJson', 'Status', 'AttemptCount', 'NextRetryAt', 'LastError', 'CreatedAt'],
    SyncHistory: ['SyncID', 'QueueID', 'RequestReference', 'ResponseStatus', 'AttemptAt', 'Result'],
    Notifications: ['NotificationID', 'RecipientID', 'EventType', 'ResourceID', 'Title', 'Message', 'ReadAt', 'ResolvedAt', 'CreatedAt'],
    BackupHistory: ['BackupID', 'BackupType', 'FileID', 'StartedAt', 'CompletedAt', 'VerificationStatus', 'Error']
  };

  const created = [];
  Object.keys(requiredSheets).forEach(name => {
    let ws = ss.getSheetByName(name);
    if (!ws) {
      ws = ss.insertSheet(name);
      ws.getRange(1, 1, 1, requiredSheets[name].length).setValues([requiredSheets[name]]);
      ws.setFrozenRows(1);
      created.push(name);
    }
  });

  const seqs = readSheetObjects_('DocumentSequences');
  const seqKeys = new Set(seqs.map(s => String(s.SequenceKey)));
  if (!seqKeys.has('TRF')) {
    appendRowObject_('DocumentSequences', {
      SequenceKey: 'TRF', Prefix: 'TRF-', PeriodFormat: 'yyyyMM',
      CurrentPeriod: Number(Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyyMM')),
      LastNumber: 0, PaddingLength: 4, UpdatedAt: nowIso_()
    });
  }
  if (!seqKeys.has('FLOT')) {
    appendRowObject_('DocumentSequences', {
      SequenceKey: 'FLOT', Prefix: 'FG-', PeriodFormat: 'yyMMdd',
      CurrentPeriod: Number(Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyMMdd')),
      LastNumber: 0, PaddingLength: 3, UpdatedAt: nowIso_()
    });
  }

  return { createdSheets: created, message: 'ตรวจสอบและติดตั้งชีตโครงสร้างใหม่เรียบร้อย' };
}

function scanMaxExistingDocSeq_(sequenceKey, prefix, curPeriod) {
  const map = {
    SO: { sheet: 'SalesOrders', col: 'SONumber' },
    JOB: { sheet: 'ProductionJobs', col: 'JOBNumber' },
    SMP: { sheet: 'SampleRequests', col: 'SampleNo' },
    TRF: { sheet: 'Transfers', col: 'TransferNo' },
    QT: { sheet: 'Quotations', col: 'QuoteNumber' }
  };
  const cfg = map[String(sequenceKey || '').toUpperCase()];
  if (!cfg) return 0;
  const expectedPrefix = String(prefix || '') + String(curPeriod || '') + '-';
  let maxNum = 0;
  try {
    const rows = readSheetObjects_(cfg.sheet, true);
    for (let i = 0; i < rows.length; i++) {
      const docNo = String(rows[i][cfg.col] || '').trim();
      if (docNo.indexOf(expectedPrefix) === 0) {
        const tail = Number(docNo.slice(expectedPrefix.length));
        if (!isNaN(tail) && tail > maxNum) maxNum = tail;
      }
    }
  } catch (e) {}
  return maxNum;
}

function nextSequence_(sequenceKey) {
  const lock = LockService.getScriptLock();
  const alreadyLocked = (typeof lock.hasLock === 'function') ? lock.hasLock() : false;
  if (!alreadyLocked) lock.waitLock(20000);
  try {
    const props = PropertiesService.getScriptProperties();
    const metaKey = 'SEQ_META_' + sequenceKey;
    let meta = null;
    try {
      const mRaw = props.getProperty(metaKey);
      if (mRaw) meta = JSON.parse(mRaw);
    } catch (e) {}

    let seqRow = null;
    if (!meta) {
      const seqs = readSheetObjects_('DocumentSequences', true);
      seqRow = seqs.find(s => String(s.SequenceKey) === String(sequenceKey));
      if (!seqRow) {
        seqRow = {
          SequenceKey: sequenceKey, Prefix: sequenceKey + '-', PeriodFormat: 'yyyyMM',
          CurrentPeriod: '', LastNumber: 0, PaddingLength: 4, UpdatedAt: nowIso_()
        };
        appendRowObject_('DocumentSequences', seqRow);
      }
      meta = {
        prefix: String(seqRow.Prefix || (sequenceKey + '-')),
        periodFmt: String(seqRow.PeriodFormat || 'yyyyMM'),
        pad: Number(seqRow.PaddingLength || 4)
      };
      props.setProperty(metaKey, JSON.stringify(meta));
    }

    const curPeriod = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, meta.periodFmt);
    const counterKey = 'SEQ_CTR_' + sequenceKey + '_' + curPeriod;
    let curVal = Number(props.getProperty(counterKey));

    // Seed once per period from real DocumentSequences + actual transaction sheet max to guarantee zero collision
    if (isNaN(curVal) || curVal <= 0) {
      if (!seqRow) {
        const seqs = readSheetObjects_('DocumentSequences', true);
        seqRow = seqs.find(s => String(s.SequenceKey) === String(sequenceKey));
      }
      const sheetNum = (seqRow && String(seqRow.CurrentPeriod) === String(curPeriod)) ? Number(seqRow.LastNumber || 0) : 0;
      const realMax = scanMaxExistingDocSeq_(sequenceKey, meta.prefix, curPeriod);
      curVal = Math.max(sheetNum, realMax);
    }

    const nextNum = curVal + 1;
    // Commit atomic counter to PropertiesService FIRST (even if downstream sheet write fails, number is never reused)
    props.setProperty(counterKey, String(nextNum));

    // Mirror back to DocumentSequences sheet so existing admin views & audits remain in sync
    try {
      updateRowObjectByKey_('DocumentSequences', 'SequenceKey', sequenceKey, {
        CurrentPeriod: curPeriod,
        LastNumber: nextNum,
        UpdatedAt: nowIso_()
      });
    } catch (syncErr) {}

    const numStr = String(nextNum).padStart(meta.pad, '0');
    return meta.prefix + curPeriod + '-' + numStr;
  } finally {
    if (!alreadyLocked) lock.releaseLock();
  }
}

// ============================================================================
// [ZONE: AUTHENTICATION & AUTHORIZATION (RBAC - DENY BY DEFAULT)]
// ============================================================================

function sha256Hex_(text) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return digest.map(b => ('0' + ((b < 0 ? b + 256 : b).toString(16))).slice(-2)).join('');
}

function handleLogin_(payload) {
  const username = String(payload.username || '').trim();
  const password = String(payload.password || '');
  if (!username || !password) throwAppError_('INVALID_INPUT', 'กรุณากรอกรหัสผู้ใช้และรหัสผ่าน');

  const normU = username.toLowerCase();
  const normNum = /^\d+$/.test(normU) ? (normU.replace(/^0+/, '') || '0') : '';
  const findUserIn = (arr) => arr.find(u => {
    const uName = String(u.Username || '').trim().toLowerCase();
    const uMail = String(u.Email || '').trim().toLowerCase();
    if (uName === normU || (uMail && uMail === normU)) return true;
    if (normNum && /^\d+$/.test(uName) && (uName.replace(/^0+/, '') || '0') === normNum) return true;
    return false;
  });
  const checkPw = (u) => {
    const salt = String(u.PasswordSalt || '').trim();
    const expectedHash = String(u.PasswordHash || '').trim().toLowerCase();
    if (!expectedHash) return false;
    return sha256Hex_(password + salt).toLowerCase() === expectedHash ||
      sha256Hex_(salt + password).toLowerCase() === expectedHash ||
      sha256Hex_(password).toLowerCase() === expectedHash;
  };

  let users = readCachedMasterSheet_('Users', 300);
  let user = findUserIn(users);
  // If user not found or password mismatch in cache (e.g., edited directly in Google Sheets), re-read live Users sheet immediately
  if (!user || !checkPw(user)) {
    invalidateSheetCache_('Users');
    users = readSheetObjects_('Users', true);
    user = findUserIn(users);
  }
  if (!user) throwAppError_('AUTH_FAILED', 'ไม่พบบัญชีผู้ใช้งาน หรือรหัสผ่านไม่ถูกต้อง');
  const statusUpper = String(user.Status || 'ACTIVE').trim().toUpperCase();
  if (statusUpper && statusUpper !== 'ACTIVE') {
    throwAppError_('ACCOUNT_DISABLED', 'บัญชีผู้ใช้งานถูกระงับ กรุณาติดต่อผู้ดูแลระบบ');
  }
  if (!checkPw(user)) {
    throwAppError_('AUTH_FAILED', 'ไม่พบบัญชีผู้ใช้งาน หรือรหัสผ่านไม่ถูกต้อง');
  }

  const token = generateUuid_('SES') + '-' + sha256Hex_(Math.random().toString()).slice(0, 16);
  const tokenHash = sha256Hex_(token);
  const now = new Date();
  const expires = new Date(now.getTime() + APP_CONFIG.SESSION_TTL_HOURS * 3600 * 1000);
  const safeUser = sanitizeUser_(user);

  // Cache active session immediately so subsequent API calls avoid reading Sessions & Users sheets
  try {
    CacheService.getScriptCache().put('PROD_SES_' + tokenHash, JSON.stringify({
      user: safeUser,
      expiresAtMs: expires.getTime()
    }), 21600);
  } catch (e) {}

  // Ensure Sessions sheet exists before persisting session record
  const ssDb = getDb_();
  if (!ssDb.getSheetByName('Sessions')) {
    const shSes = ssDb.insertSheet('Sessions');
    shSes.getRange(1, 1, 1, 9).setValues([['SessionID', 'SessionTokenHash', 'UserID', 'Username', 'RoleCode', 'CreatedAt', 'ExpiresAt', 'Status', 'RevokedAt']]);
  }
  appendRowObject_('Sessions', {
    SessionID: generateUuid_('SID'),
    SessionTokenHash: tokenHash,
    UserID: user.UserID,
    Username: user.Username,
    RoleCode: user.RoleCode,
    CreatedAt: formatIso_(now),
    ExpiresAt: formatIso_(expires),
    Status: 'ACTIVE'
  });

  return {
    token: token,
    expiresAt: formatIso_(expires),
    user: safeUser,
    permissions: getRolePermissions_(user.RoleCode)
  };
}

function handleLogout_(sessionToken) {
  if (!sessionToken) return;
  const tokenHash = sha256Hex_(sessionToken);
  try { CacheService.getScriptCache().remove('PROD_SES_' + tokenHash); } catch (e) {}
  updateRowObjectByKey_('Sessions', 'SessionTokenHash', tokenHash, {
    Status: 'REVOKED',
    RevokedAt: nowIso_()
  });
}

function requireSession_(sessionToken) {
  if (!sessionToken) throwAppError_('UNAUTHORIZED', 'กรุณาเข้าสู่ระบบใหม่');
  const tokenHash = sha256Hex_(sessionToken);
  try {
    const cachedSes = CacheService.getScriptCache().get('PROD_SES_' + tokenHash);
    if (cachedSes) {
      const parsed = JSON.parse(cachedSes);
      if (parsed && parsed.user && parsed.expiresAtMs > Date.now()) {
        return parsed.user;
      }
    }
  } catch (e) {}

  const sessions = readSheetObjects_('Sessions');
  const ses = sessions.find(s => String(s.SessionTokenHash) === tokenHash && String(s.Status) === 'ACTIVE');
  if (!ses) throwAppError_('SESSION_INVALID', 'Session หมดอายุหรือไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่');
  if (new Date(ses.ExpiresAt).getTime() < Date.now()) {
    updateRowObjectByKey_('Sessions', 'SessionID', ses.SessionID, { Status: 'EXPIRED' });
    throwAppError_('SESSION_EXPIRED', 'Session หมดอายุแล้ว กรุณาเข้าสู่ระบบใหม่');
  }
  const users = readCachedMasterSheet_('Users', 300);
  const user = users.find(u => String(u.UserID) === String(ses.UserID) && String(u.Status) === 'ACTIVE');
  if (!user) throwAppError_('UNAUTHORIZED', 'ไม่พบสิทธิ์ผู้ใช้งาน');
  const safeUser = sanitizeUser_(user);
  try {
    CacheService.getScriptCache().put('PROD_SES_' + tokenHash, JSON.stringify({
      user: safeUser,
      expiresAtMs: new Date(ses.ExpiresAt).getTime()
    }), 21600);
  } catch (e) {}
  return safeUser;
}

function sanitizeUser_(u) {
  return {
    UserID: u.UserID,
    Username: u.Username,
    FullName: u.FullName,
    Department: u.Department,
    RoleCode: u.RoleCode
  };
}

function getRolePermissions_(roleCode) {
  const target = String(roleCode || '').trim().toUpperCase();
  const perms = readCachedMasterSheet_('Permissions', 300);
  return perms.filter(p => String(p.RoleCode || '').trim().toUpperCase() === target);
}

function requireRole_(user, allowedRoles) {
  const role = String((user && user.RoleCode) || '').trim().toUpperCase();
  const normAllowed = (allowedRoles || []).map(r => String(r || '').trim().toUpperCase());
  if (!normAllowed.includes(role)) {
    throwAppError_('FORBIDDEN', 'คุณไม่มีสิทธิ์ดำเนินการในขั้นตอนนี้ (' + role + ')');
  }
}

function requirePermission_(user, moduleCode, actionType) {
  const role = String((user && user.RoleCode) || '').trim().toUpperCase();
  const perms = getRolePermissions_(role);
  const p = perms.find(x => String(x.ModuleCode || '').trim().toUpperCase() === String(moduleCode || '').trim().toUpperCase());
  const map = { VIEW: 'CanView', CREATE: 'CanCreate', EDIT: 'CanEdit', APPROVE: 'CanApprove', DELETE: 'CanDelete' };
  const col = map[actionType];

  if (p && col) {
    const rawVal = p[col];
    const allowedFlag = rawVal === true || rawVal === 1 || String(rawVal).trim().toUpperCase() === 'TRUE' || String(rawVal).trim() === '1';
    if (!allowedFlag) {
      throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์ ' + actionType + ' ในโมดูล ' + moduleCode);
    }
    return;
  }

  // Fallback strictly against ROLE_MODULE_MATRIX (Deny-by-default)
  const roleMods = ROLE_MODULE_MATRIX[role] || {};
  const allowedActions = roleMods[moduleCode] || [];
  if (!allowedActions.includes(actionType)) {
    throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์ ' + actionType + ' ในโมดูล ' + moduleCode + ' (' + role + ')');
  }
}

// ============================================================================
// [ZONE: MASTER DATA & BOOTSTRAP]
// ============================================================================

function computeProdSidebarBadges_(user) {
  const role = String((user && user.RoleCode) || '').toUpperCase();
  const canSales = ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'SALES'].indexOf(role) >= 0;
  const canPlan = ['ADMIN', 'EXECUTIVE', 'PLANNER', 'PROD_MGR', 'PROD_SUP', 'OPERATOR'].indexOf(role) >= 0;
  const canResin = ['ADMIN', 'EXECUTIVE', 'PLANNER', 'PROD_MGR', 'PROD_SUP', 'OPERATOR'].indexOf(role) >= 0;
  const canTransfer = ['ADMIN', 'EXECUTIVE', 'PLANNER', 'PROD_MGR', 'PROD_SUP'].indexOf(role) >= 0;
  const canApprove = ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'PROD_SUP'].indexOf(role) >= 0;

  let salesPending = 0, companySalesPending = 0, openJobs = 0, resinReqPending = 0, transferPending = 0, approvalsPending = 0;

  const allSOs = (canSales || canApprove) ? readSheetObjects_('SalesOrders') : [];
  if (canSales || canApprove) {
    const isPendingSO = s => ['PENDING_APPROVAL', 'Pending Price Approval'].indexOf(String(s.ApprovalStatus || '')) >= 0;
    companySalesPending = allSOs.filter(isPendingSO).length;
    const scopedSOs = (role === 'SALES') ? ((filterOrdersBySalesScope_(allSOs, user, 'MINE') || {}).orders || []) : allSOs;
    salesPending = scopedSOs.filter(isPendingSO).length;
  }
  if (canPlan) {
    openJobs = readSheetObjects_('ProductionJobs').filter(j => ['CLOSED', 'COMPLETED', 'CANCELLED'].indexOf(String(j.JobStatus || j.Status || '').toUpperCase()) < 0).length;
  }
  if (canResin) {
    ensureDailyResinRequestsSchema_();
    resinReqPending = readSheetObjects_('DailyResinRequests').filter(r => {
      const rawSt = String(r.Status || '').trim();
      const upSt = rawSt.toUpperCase();
      return rawSt === 'รอคลังตรวจสอบ' || ['PENDING_APPROVAL', 'SUBMITTED', 'PENDING'].indexOf(upSt) >= 0;
    }).length;
  }
  if (canTransfer) {
    transferPending = readSheetObjects_('Transfers').filter(t => ['Pending Receipt', 'Transmission Error', 'Queued'].indexOf(String(t.Status || '')) >= 0).length;
  }
  if (canApprove) {
    const pendingSamples = readSheetObjects_('SampleRequests').filter(s => String(s.ApprovalStatus || '') === 'Pending Approval').length;
    const rawPendingReqs = readSheetObjects_('ApprovalRequests').filter(a => String(a.Status || '').toUpperCase() === 'PENDING' && String(a.ResourceType || '').toUpperCase() !== 'OT' && String(a.ResourceType || '').toUpperCase() !== 'SALES_ORDER');
    const seenFlIds = {};
    rawPendingReqs.forEach(a => {
      if (['FINISHED_LOT', 'REWIND'].indexOf(String(a.ResourceType || '').toUpperCase()) >= 0 || String(a.Action || '').toUpperCase().indexOf('BACKDATE') >= 0) {
        seenFlIds[String(a.ResourceID || '')] = true;
      }
    });
    const extraBackdatedLots = readSheetObjects_('FinishedLots').filter(l => String(l.Status || '') === 'PENDING_APPROVAL' && !seenFlIds[String(l.FinishedLotID || '')]).length;
    approvalsPending = companySalesPending + pendingSamples + rawPendingReqs.length + extraBackdatedLots;
  }

  return {
    salesPending: canSales ? salesPending : 0,
    openJobs: openJobs,
    resinReqPending: resinReqPending,
    transferPending: transferPending,
    approvalsPending: canApprove ? approvalsPending : 0,
    dataVersion: getProdCacheVersion_()
  };
}

function changePassword_(user, params) {
  const oldPw = String(params.oldPassword || '');
  const newPw = String(params.newPassword || '');
  if (!oldPw || newPw.length < 6) throwAppError_('INVALID_PASSWORD', 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร');
  const users = readSheetObjects_('Users', true);
  const rec = users.find(u => String(u.UserID) === String(user.UserID) || String(u.Username) === String(user.Username));
  if (!rec) throwAppError_('USER_NOT_FOUND', 'ไม่พบข้อมูลผู้ใช้');
  const expectedHash = sha256Hex_(oldPw + String(rec.PasswordSalt || ''));
  if (expectedHash !== String(rec.PasswordHash || '')) {
    throwAppError_('INVALID_OLD_PASSWORD', 'รหัสผ่านเดิมไม่ถูกต้อง');
  }
  const newSalt = Utilities.getUuid().replace(/-/g, '');
  const now = nowIso_();
  updateRowObjectByKey_('Users', 'UserID', rec.UserID, {
    PasswordSalt: newSalt,
    PasswordHash: sha256Hex_(newPw + newSalt),
    MustChangePassword: false,
    FailedAttempts: 0,
    UpdatedAt: now,
    UpdatedBy: user.Username
  });
  writeAudit_(user.Username, user.RoleCode, 'AUTH', 'CHANGE_PASSWORD', 'Users', rec.UserID, '', 'เปลี่ยนรหัสผ่านด้วยตนเอง');
  return { changed: true };
}

function hasRoleOrPermForAudit_(user) {
  const role = String((user && user.RoleCode) || '').toUpperCase();
  if (role === 'ADMIN' || role === 'EXECUTIVE' || role === 'PROD_MGR') return true;
  const roleMods = ROLE_MODULE_MATRIX[role] || {};
  return Array.isArray(roleMods.AUDIT) && roleMods.AUDIT.indexOf('VIEW') >= 0;
}

function getProdSidebarBadges_(user) {
  const t0 = Date.now();
  const ver = getProdCacheVersion_();
  const key = 'PROD_BADGE_' + ver + '_' + String((user && user.RoleCode) || '') + '_' + String((user && user.Username) || '');
  try {
    const cached = CacheService.getScriptCache().get(key);
    if (cached) {
      const parsed = JSON.parse(cached);
      parsed.cacheHit = true;
      parsed.elapsedMs = Date.now() - t0;
      return parsed;
    }
  } catch (e) {}
  const res = computeProdSidebarBadges_(user);
  res.dataVersion = ver;
  res.cacheHit = false;
  res.elapsedMs = Date.now() - t0;
  try {
    CacheService.getScriptCache().put(key, JSON.stringify(res), 120);
  } catch (e) {}
  return res;
}

function computeNextItemCodes_(itemsList) {
  const items = itemsList || readCachedMasterSheet_('ItemDetails', 300);
  const maxByPrefix = { HR: 0, MR: 0, SL: 0 };
  const usedByPrefix = { HR: {}, MR: {}, SL: {} };
  for (let i = 0; i < items.length; i++) {
    const code = String(items[i].ItemCode || '').trim().toUpperCase();
    const m = code.match(/^(HR|MR|SL)-?(\d+)$/);
    if (m) {
      const n = Number(m[2]);
      if (!isNaN(n) && n > 0) {
        usedByPrefix[m[1]][n] = true;
        if (n > maxByPrefix[m[1]]) maxByPrefix[m[1]] = n;
      }
    }
  }
  function findVacants_(pfx) {
    const out = [];
    const maxN = maxByPrefix[pfx] || 0;
    for (let n = 1; n < maxN && out.length < 80; n++) {
      if (!usedByPrefix[pfx][n]) out.push(pfx + '-' + n);
    }
    return out;
  }
  return {
    HAND_ROLL: 'HR-' + (maxByPrefix.HR + 1),
    MACHINE_ROLL: 'MR-' + (maxByPrefix.MR + 1),
    SLIT_ROLL: 'SL-' + (maxByPrefix.SL + 1),
    vacantCodes: {
      HAND_ROLL: findVacants_('HR'),
      MACHINE_ROLL: findVacants_('MR'),
      SLIT_ROLL: findVacants_('SL')
    }
  };
}

function getNextItemCodeByType_(productType, itemsList) {
  const codes = computeNextItemCodes_(itemsList);
  const pt = String(productType || 'HAND_ROLL').trim().toUpperCase();
  if (pt === 'SLIT_ROLL' || pt.indexOf('SLIT') >= 0 || pt.indexOf('SL') === 0) return codes.SLIT_ROLL;
  if (pt === 'MACHINE_ROLL' || pt.indexOf('MACHINE') >= 0 || pt.indexOf('MR') === 0) return codes.MACHINE_ROLL;
  return codes.HAND_ROLL;
}

function getBootstrapData_(user) {
  const t0 = Date.now();
  const bootMaster = readOrComputeViewCache_('BOOT_M', { RoleCode: 'SHARED', Username: 'ALL' }, {}, 300, function() {
    const machines = readCachedMasterSheet_('MachineMaster', 300).filter(m => String(m.Status).toUpperCase() === 'ACTIVE');
    const shifts = readCachedMasterSheet_('ShiftMaster', 300).filter(s => String(s.Status).toUpperCase() === 'ACTIVE');
    const employees = readCachedMasterSheet_('EmployeeMaster', 300)
      .filter(e => String(e.EmploymentStatus || 'ACTIVE').toUpperCase() !== 'INACTIVE')
      .map(e => ({
        EmployeeID: e.EmployeeID, EmployeeName: e.EmployeeName, Department: e.Department, Position: e.Position
      }));
    const boxMasters = readCachedMasterSheet_('PackagingBoxMaster', 300)
      .filter(b => b.BoxCode && String(b.Status || 'ACTIVE').toUpperCase() === 'ACTIVE' && String(b.IsActive) !== 'false')
      .map(b => ({ BoxCode: b.BoxCode, BoxName: b.BoxName, ProductType: b.ProductType, RollsPerCarton: Number(b.RollsPerCarton || 6), WeightKg: Number(b.WeightKg || 0), BoxSKU: String(b.BoxSKU || '').trim() }));
    const coreMasters = readCachedMasterSheet_('CoreMaster', 300)
      .filter(c => c.CoreCode && String(c.Status || 'ACTIVE').toUpperCase() === 'ACTIVE' && String(c.IsActive) !== 'false')
      .map(c => ({ CoreCode: c.CoreCode, CoreName: c.CoreName, DiameterInch: Number(c.DiameterInch || 0), WeightKg: Number(c.WeightKg || 0), LengthMm: Number(c.LengthMm || 0), CoreSKU: String(c.CoreSKU || '').trim() }));
    const nextItemCodes = computeNextItemCodes_();
    let externalScannerUrl = '';
    try { externalScannerUrl = String(PropertiesService.getScriptProperties().getProperty('EXTERNAL_SCANNER_URL') || '').trim(); } catch (eSc) {}
    const printTemplates = getPrintTemplateSettings_();
    return {
      machines: machines,
      shifts: shifts,
      employees: employees,
      boxMasters: boxMasters,
      coreMasters: coreMasters,
      nextItemCodes: nextItemCodes,
      externalScannerUrl: externalScannerUrl,
      printTemplates: printTemplates
    };
  });
  const notifs = getNotifications_(user);
  const sidebarBadges = getProdSidebarBadges_(user);
  return {
    user: sanitizeUser_(user),
    machines: bootMaster.machines,
    shifts: bootMaster.shifts,
    employees: bootMaster.employees,
    boxMasters: bootMaster.boxMasters,
    coreMasters: bootMaster.coreMasters,
    nextItemCodes: bootMaster.nextItemCodes,
    externalScannerUrl: bootMaster.externalScannerUrl || '',
    printTemplates: bootMaster.printTemplates || null,
    unreadNotifications: notifs.unreadCount,
    sidebarBadges: sidebarBadges,
    perfMetrics: { elapsedMs: Date.now() - t0 }
  };
}

function getCustomers_(user, params) {
  let list = readCachedMasterSheet_('Customers', 180).filter(c => c.IsActive !== false && String(c.Status || 'ACTIVE').toUpperCase() !== 'INACTIVE');
  if (String(user.RoleCode || '').toUpperCase() === 'SALES') {
    const assigns = readCachedMasterSheet_('CustomerAssignments', 180)
      .filter(a => a.IsActive !== false && (
        matchesSalesOwner_(a.SalesUsername, user) ||
        matchesSalesOwner_(a.SalesCode, user) ||
        matchesSalesOwner_(a.SalesOwner, user) ||
        matchesSalesOwner_(a.SalesName, user)
      ))
      .map(a => String(a.CustomerID));
    const itemCustIds = {};
    const itemCustNames = {};
    readCachedMasterSheet_('ItemDetails', 180).forEach(i => {
      if (i.IsActive !== false && matchesSalesOwner_(i.SourceSalesOwner, user)) {
        if (i.CustomerID) itemCustIds[String(i.CustomerID)] = true;
        if (i.CustomerName) itemCustNames[String(i.CustomerName).trim().toLowerCase()] = true;
      }
    });
    list = list.filter(c => {
      const cid = String(c.CustomerID || '');
      const cname = String(c.CustomerName || '').trim().toLowerCase();
      return assigns.includes(cid) ||
        itemCustIds[cid] === true ||
        (cname && itemCustNames[cname] === true) ||
        matchesSalesOwner_(c.AssignedSalesUsername, user) ||
        matchesSalesOwner_(c.SalesCode, user) ||
        matchesSalesOwner_(c.SalesOwner, user) ||
        matchesSalesOwner_(c.SourceSalesOwner, user) ||
        matchesSalesOwner_(c.OwnerCode, user) ||
        matchesSalesOwner_(c.SalesName, user) ||
        matchesSalesOwner_(c.CreatedBy, user);
    });
  }
  const q = String(params.search || '').trim().toLowerCase();
  if (q) {
    list = list.filter(c =>
      String(c.CustomerName || '').toLowerCase().includes(q) ||
      String(c.CustomerCode || '').toLowerCase().includes(q)
    );
  }
  return { items: list.slice(0, 100), total: list.length };
}

function getItemDetails_(userOrParams, maybeParams) {
  const hasUser = userOrParams && userOrParams.RoleCode !== undefined;
  const user = hasUser ? userOrParams : null;
  const params = hasUser ? (maybeParams || {}) : (userOrParams || {});
  let list = readCachedMasterSheet_('ItemDetails', 180).filter(i => i.IsActive !== false);
  if (user && String(user.RoleCode || '').toUpperCase() === 'SALES') {
    const allowUnassigned = params.includeUnassigned === true || String(params.includeUnassigned || '').toLowerCase() === 'true';
    const ownedCustIds = {};
    readCachedMasterSheet_('CustomerAssignments', 180).forEach(a => {
      if (a.IsActive !== false && (
        matchesSalesOwner_(a.SalesUsername, user) ||
        matchesSalesOwner_(a.SalesCode, user) ||
        matchesSalesOwner_(a.SalesOwner, user) ||
        matchesSalesOwner_(a.SalesName, user)
      ) && a.CustomerID) {
        ownedCustIds[String(a.CustomerID)] = true;
      }
    });
    readCachedMasterSheet_('Customers', 180).forEach(c => {
      if (c.IsActive !== false && String(c.Status || 'ACTIVE').toUpperCase() !== 'INACTIVE' && (
        matchesSalesOwner_(c.AssignedSalesUsername, user) ||
        matchesSalesOwner_(c.SalesCode, user) ||
        matchesSalesOwner_(c.SalesOwner, user) ||
        matchesSalesOwner_(c.SourceSalesOwner, user)
      ) && c.CustomerID) {
        ownedCustIds[String(c.CustomerID)] = true;
      }
    });
    list = list.filter(i =>
      matchesSalesOwner_(i.SourceSalesOwner, user) ||
      (i.CustomerID && ownedCustIds[String(i.CustomerID)] === true) ||
      (allowUnassigned && String(i.CustomerLinkType || '').toUpperCase() === 'UNASSIGNED')
    );
  }
  if (params.customerId) {
    const includeUnassigned = params.includeUnassigned === true || String(params.includeUnassigned || '').toLowerCase() === 'true';
    list = list.filter(i =>
      String(i.CustomerID || '').trim() === String(params.customerId).trim() ||
      (includeUnassigned && String(i.CustomerLinkType || '').toUpperCase() === 'UNASSIGNED')
    );
  }
  if (params.productType) {
    list = list.filter(i => String(i.ProductType) === String(params.productType));
  }
  const q = String(params.search || '').trim().toLowerCase();
  if (q) {
    list = list.filter(i =>
      String(i.ItemCode || '').toLowerCase().includes(q) ||
      String(i.ItemName || '').toLowerCase().includes(q) ||
      String(i.Barcode || '').toLowerCase().includes(q)
    );
  }
  const page = Math.max(1, Number(params.page || 1));
  const pageSize = Math.max(1, Math.min(1000, Number(params.pageSize || 50)));
  const start = (page - 1) * pageSize;
  const pagedItems = list.slice(start, start + pageSize).map(i => {
    const remark = String(i.ProductionRemark || i.ProductionNote || '').trim();
    return Object.assign({}, i, { ProductionRemark: remark, ProductionNote: remark });
  });
  return {
    items: pagedItems,
    total: list.length,
    page: page,
    pageSize: pageSize
  };
}

// ============================================================================
// [ZONE: SALES ORDERS (SO) & PRICE APPROVALS]
// ============================================================================

function computePlannedQtyBySoItem_(allJobs) {
  const bySoItemId = {};
  (allJobs || []).forEach(j => {
    const st = String(j.JobStatus || '').toUpperCase();
    if (st === 'CANCELLED' || st === 'CANCELED') return;
    const qty = Number(j.TargetQuantity || 0);
    if (qty <= 0) return;
    const sid = String(j.SOItemID || '').trim();
    if (sid) {
      bySoItemId[sid] = (bySoItemId[sid] || 0) + qty;
    }
  });
  return bySoItemId;
}

function classifySOStatus_(so, soLines, jobsBySoId, confirmedQtyByJobId) {
  const appr = String(so.ApprovalStatus || '').toUpperCase();
  const prodSt = String(so.ProductionStatus || '').toUpperCase();
  if (appr === 'CANCELLED' || appr === 'CANCELED' || prodSt === 'CANCELLED' || prodSt === 'CANCELED') return 'CANCELLED';
  if (appr === 'REJECTED') return 'REJECTED';
  if (appr === 'PENDING_APPROVAL' || appr === 'PENDING PRICE APPROVAL') return 'PENDING_APPROVAL';

  // Approved SOs -> classify production lifecycle strictly (closing a JOB alone != COMPLETED)
  const activeLines = (soLines || []).filter(l => String(l.LineStatus || '').toUpperCase() !== 'CANCELLED');
  const linkedJobs = (jobsBySoId[String(so.SOID)] || []).filter(j => {
    const jst = String(j.JobStatus || '').toUpperCase();
    return jst !== 'CANCELLED' && jst !== 'CANCELED';
  });

  if (prodSt === 'COMPLETED') return 'COMPLETED';

  // Check if confirmed production output covers every active line's NetOrderQty
  if (activeLines.length > 0 && linkedJobs.length > 0) {
    const confirmedBySoItem = {};
    let totalConfirmed = 0;
    linkedJobs.forEach(j => {
      const cQty = confirmedQtyByJobId[String(j.JobID)] || 0;
      totalConfirmed += cQty;
      const sid = String(j.SOItemID || '').trim();
      if (sid) confirmedBySoItem[sid] = (confirmedBySoItem[sid] || 0) + cQty;
    });
    const allLinesConfirmedComplete = activeLines.every(l => {
      const netQty = Math.max(0, Number(l.Quantity || 0) - Math.max(0, Number(l.CancelledQuantity || 0)));
      if (netQty <= 0) return true;
      return (confirmedBySoItem[String(l.SOItemID || '').trim()] || 0) >= netQty;
    });
    if (allLinesConfirmedComplete) return 'COMPLETED';
    if (totalConfirmed > 0 || prodSt === 'IN_PROGRESS' || linkedJobs.some(j => String(j.JobStatus || '').toUpperCase() === 'IN PROGRESS')) {
      return 'IN_PROGRESS';
    }
    return 'PLANNED';
  }

  if (prodSt === 'IN_PROGRESS') return 'IN_PROGRESS';
  if (prodSt === 'PLANNED' || prodSt === 'PARTIAL_PLANNED') return 'PLANNED';
  return 'APPROVED_WAIT_PLAN';
}

function computeProducedRollsByJobFromLots_(finishedLots) {
  const byJobId = {};
  (finishedLots || []).forEach(l => {
    if (!isFinishedLotActiveStatus_(l.Status)) return;
    const jid = String(l.JobID || '').trim();
    if (!jid) return;
    const good = Math.max(0, Number(l.GoodRolls || l.ProducedRolls || 0));
    byJobId[jid] = (byJobId[jid] || 0) + good;
  });
  return byJobId;
}

function compareJobNewestFirst_(a, b) {
  const parseTs = (j) => {
    const raw = String(j.CreatedAt || j.JobDate || '').trim();
    if (!raw) return 0;
    const t = new Date(raw).getTime();
    return Number.isFinite(t) ? t : 0;
  };
  const ta = parseTs(a);
  const tb = parseTs(b);
  if (tb !== ta) return tb - ta;
  const rawA = String(a.CreatedAt || a.JobDate || '');
  const rawB = String(b.CreatedAt || b.JobDate || '');
  if (rawB !== rawA) return rawB.localeCompare(rawA);
  // Tie-breaker: latest JOBNumber first (natural numeric compare)
  const ja = String(a.JOBNumber || '').trim();
  const jb = String(b.JOBNumber || '').trim();
  return jb.localeCompare(ja, undefined, { numeric: true, sensitivity: 'base' });
}

function buildSOStatusContext_() {
  const allJobs = readSheetObjects_('ProductionJobs');
  const jobsBySoId = {};
  allJobs.forEach(j => {
    const k = String(j.SOID || '');
    if (!jobsBySoId[k]) jobsBySoId[k] = [];
    jobsBySoId[k].push(j);
  });
  // Source of truth: active FinishedLots only (prevents double counting with ProductionEntries and excludes cancelled/rejected/pending)
  const allLots = readSheetObjects_('FinishedLots');
  const confirmedQtyByJobId = computeProducedRollsByJobFromLots_(allLots);
  return { allJobs: allJobs, jobsBySoId: jobsBySoId, confirmedQtyByJobId: confirmedQtyByJobId };
}

function filterOrdersBySalesScope_(orders, user, requestedScope) {
  const role = String((user && user.RoleCode) || '').toUpperCase();
  const canViewAll = ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'PLANNER', 'PROD_MGR', 'PROD_SUP'].indexOf(role) >= 0;
  const effectiveScope = (role === 'SALES' || String(requestedScope || '').toUpperCase() === 'MINE') ? 'MINE' : (canViewAll ? 'ALL' : 'MINE');
  if (effectiveScope !== 'MINE') return { orders: orders, scope: 'ALL', canToggleAll: canViewAll };

  const accessibleCustIds = getAccessibleCustomerIdSet_(user, true);
  const filtered = orders.filter(o =>
    matchesSalesOwner_(o.SalesUsername, user) ||
    matchesSalesOwner_(o.CreatedBy, user) ||
    matchesSalesOwner_(o.SalesCode, user) ||
    Boolean(o.CustomerID && accessibleCustIds[String(o.CustomerID)])
  );
  return { orders: filtered, scope: 'MINE', canToggleAll: canViewAll };
}

function getSalesDashboard_(user, params) {
  const allOrders = readSheetObjects_('SalesOrders');
  const scoped = filterOrdersBySalesScope_(allOrders, user, params && params.scope);
  const lines = readSheetObjects_('SalesOrderItems');
  const linesBySo = {};
  lines.forEach(l => {
    const k = String(l.SOID || '');
    if (!linesBySo[k]) linesBySo[k] = [];
    linesBySo[k].push(l);
  });
  const ctx = buildSOStatusContext_();

  const counts = {
    ALL: 0, PENDING_APPROVAL: 0, APPROVED_WAIT_PLAN: 0,
    PLANNED: 0, IN_PROGRESS: 0, COMPLETED: 0, REJECTED: 0, CANCELLED: 0
  };
  let approvedCount = 0;
  let approvedTotalAmount = 0;
  const custMap = {};

  scoped.orders.forEach(o => {
    const bucket = classifySOStatus_(o, linesBySo[String(o.SOID)] || [], ctx.jobsBySoId, ctx.confirmedQtyByJobId);
    counts.ALL++;
    if (counts[bucket] !== undefined) counts[bucket]++;
    if (String(o.ApprovalStatus || '').toUpperCase() === 'APPROVED') {
      const amt = Number(o.TotalAmount || 0);
      approvedCount++;
      approvedTotalAmount += amt;
      const cid = String(o.CustomerID || o.CustomerCode || o.CustomerName || 'UNKNOWN');
      if (!custMap[cid]) {
        custMap[cid] = {
          customerId: String(o.CustomerID || ''),
          customerCode: String(o.CustomerCode || ''),
          customerName: String(o.CustomerName || '-'),
          orderCount: 0,
          totalAmount: 0
        };
      }
      custMap[cid].orderCount++;
      custMap[cid].totalAmount = Number((custMap[cid].totalAmount + amt).toFixed(2));
    }
  });

  const topCustomers = Object.keys(custMap)
    .map(k => custMap[k])
    .sort((a, b) => (b.totalAmount - a.totalAmount) || (b.orderCount - a.orderCount))
    .slice(0, 10);

  return {
    scope: scoped.scope,
    canToggleAll: scoped.canToggleAll,
    counts: counts,
    approvedSummary: {
      count: approvedCount,
      totalAmount: Number(approvedTotalAmount.toFixed(2))
    },
    topCustomers: topCustomers
  };
}

function getMyCustomers_(user, params) {
  params = params || {};
  const role = String(user.RoleCode || '').toUpperCase();
  const isFullCustomerViewer = ['ADMIN', 'EXECUTIVE', 'SALES_MGR'].indexOf(role) >= 0;
  const scope = isFullCustomerViewer
    ? (String(params.scope || '').toUpperCase() === 'MINE_ONLY' ? 'MINE' : 'ALL')
    : ((role === 'SALES' || String(params.scope || '').toUpperCase() === 'MINE') ? 'MINE' : 'ALL');
  const includeInactive = params.includeInactive === true || String(params.includeInactive) === 'true';
  const q = String(params.search || '').trim().toLowerCase();
  const page = Math.max(1, Number(params.page || 1));
  const pageSize = Math.max(1, Math.min(1000, Number(params.pageSize || 25)));

  const ver = getProdCacheVersion_();
  const cKey = 'PROD_MYC_' + ver + '_' + role + '_' + String(user.Username || '').slice(0, 16) + '_' + scope + '_' + (includeInactive ? '1' : '0') + '_' + page + '_' + pageSize + '_' + q.slice(0, 24);
  if (!params.force) {
    try {
      const cached = CacheService.getScriptCache().get(cKey);
      if (cached) return JSON.parse(cached);
    } catch (e) {}
  }

  let list = readCachedMasterSheet_('Customers', 180);
  if (!includeInactive) {
    list = list.filter(c => c.IsActive !== false && String(c.Status || 'ACTIVE').toUpperCase() !== 'INACTIVE');
  }
  if (scope === 'MINE') {
    const accessibleIds = getAccessibleCustomerIdSet_(user, includeInactive);
    list = list.filter(c => accessibleIds[String(c.CustomerID || '')] === true);
  }
  const creditCtx = buildCustomerCreditContext_();
  list = list.map(c => {
    const clean = Object.assign({}, c);
    delete clean._rowIndex;
    return enrichCustomerWithCredit_(clean, creditCtx);
  });
  if (q) {
    list = list.filter(c =>
      String(c.CustomerName || '').toLowerCase().includes(q) ||
      String(c.CustomerCode || '').toLowerCase().includes(q) ||
      String(c.ExpressCode || '').toLowerCase().includes(q) ||
      String(c.ContactPerson || c.ContactName || '').toLowerCase().includes(q) ||
      String(c.Phone || '').toLowerCase().includes(q)
    );
  }
  const creditFilter = String(params.creditFilter || '').trim().toUpperCase();
  if (creditFilter === 'WARN_OR_OVER') {
    list = list.filter(c => !c.IsInactive && (c.CreditStatus === 'ORANGE' || c.CreditStatus === 'RED'));
  } else if (creditFilter === 'RED') {
    list = list.filter(c => !c.IsInactive && c.CreditStatus === 'RED');
  } else if (creditFilter === 'CASH') {
    list = list.filter(c => !c.IsInactive && c.CreditMode === 'CASH');
  } else if (creditFilter === 'NO_ORDER') {
    list = list.filter(c => !c.IsInactive && (c.ActivityStatus === 'NO_ORDER' || c.ActivityStatus === 'DORMANT_90'));
  } else if (creditFilter === 'CANCELLED_TRADING') {
    list = list.filter(c => c.ActivityStatus === 'CANCELLED_TRADING');
  }
  list.sort((a, b) => String(a.CustomerName || '').localeCompare(String(b.CustomerName || '')));
  const start = (page - 1) * pageSize;
  const items = list.slice(start, start + pageSize);
  const result = {
    items: items,
    total: list.length,
    page: page,
    pageSize: pageSize,
    scope: scope
  };
  try {
    const raw = JSON.stringify(result);
    if (raw.length < 85000) CacheService.getScriptCache().put(cKey, raw, 60);
  } catch (e) {}
  return result;
}

function extractRealName_(fullName) {
  const s = String(fullName || '').trim();
  if (!s) return '';
  const cleaned = s.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || s;
}

function resolveCanonicalSalesOwnerName_(user) {
  if (!user) return '';
  const real = extractRealName_(user.FullName);
  return real || String(user.Username || user.SalesCode || '').trim();
}

function auditUnmatchedSalesOwners_(user) {
  const activeUsers = readSheetObjects_('Users').filter(u => String(u.Status || 'ACTIVE').toUpperCase() === 'ACTIVE');
  const isMatchedAnyUser = function(rawOwner) {
    return activeUsers.some(u => matchesSalesOwner_(rawOwner, u));
  };
  const unmatched = [];
  const summaryMap = {};
  const addUnmatched = function(entry) {
    unmatched.push(entry);
    const key = entry.rawOwner || '(ว่าง)';
    summaryMap[key] = (summaryMap[key] || 0) + 1;
  };
  readSheetObjects_('Customers').forEach(c => {
    if (c.IsActive === false || String(c.Status || 'ACTIVE').toUpperCase() === 'INACTIVE') return;
    const rawOwner = String(c.AssignedSalesUsername || c.SalesCode || '').trim();
    if (!rawOwner) {
      addUnmatched({ source: 'Customers', id: c.CustomerID, name: c.CustomerName, rawOwner: '(ว่าง)', reason: 'ยังไม่ระบุผู้ดูแล' });
    } else if (!isMatchedAnyUser(rawOwner)) {
      addUnmatched({ source: 'Customers', id: c.CustomerID, name: c.CustomerName, rawOwner: rawOwner, reason: 'ไม่พบบัญชีผู้ใช้ที่ตรงกัน' });
    }
  });
  readSheetObjects_('ItemDetails').forEach(i => {
    if (i.IsActive === false || String(i.Status || 'ACTIVE').toUpperCase() === 'INACTIVE') return;
    const rawOwner = String(i.SourceSalesOwner || '').trim();
    if (rawOwner && !isMatchedAnyUser(rawOwner)) {
      addUnmatched({ source: 'ItemDetails', id: i.ItemID || i.ItemCode, name: i.ItemName, rawOwner: rawOwner, reason: 'SourceSalesOwner ไม่ตรงกับบัญชีใดใน Users' });
    }
  });
  const groupedSummary = Object.keys(summaryMap)
    .map(k => ({ rawOwner: k, count: summaryMap[k] }))
    .sort((a, b) => b.count - a.count);
  return { totalUnmatched: unmatched.length, groupedSummary: groupedSummary, items: unmatched.slice(0, 200) };
}

function getMyItemDetails_(user, params) {
  params = params || {};
  const role = String((user && user.RoleCode) || '').toUpperCase();
  const ver = getProdCacheVersion_();
  const cid = String(params.customerId || '').trim();
  const q = String(params.search || '').trim().toLowerCase();
  const page = Math.max(1, Number(params.page || 1));
  const pageSize = Math.max(1, Math.min(1000, Number(params.pageSize || 50)));
  const iKey = 'PROD_MYI_' + ver + '_' + role + '_' + String((user && user.Username) || '').slice(0, 16) + '_' + cid.slice(0, 16) + '_' + page + '_' + pageSize + '_' + q.slice(0, 24);
  if (!params.force) {
    try {
      const cached = CacheService.getScriptCache().get(iKey);
      if (cached) return JSON.parse(cached);
    } catch (e) {}
  }
  const res = getItemDetails_(user, Object.assign({}, params, { includeUnassigned: false }));
  if (res && Array.isArray(res.items)) {
    res.items = res.items.map(it => {
      const clean = Object.assign({}, it);
      delete clean._rowIndex;
      return clean;
    });
  }
  try {
    const raw = JSON.stringify(res);
    if (raw.length < 85000) CacheService.getScriptCache().put(iKey, raw, 60);
  } catch (e) {}
  return res;
}

function updateMyItemDetail_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const itemId = String(payload.itemId || '').trim();
    const itemCode = String(payload.itemCode || '').trim();
    if (!itemId && !itemCode) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัสสินค้าที่ต้องการแก้ไข');
    const items = readSheetObjects_('ItemDetails', true);
    const item = items.find(i => (itemId && String(i.ItemID) === itemId) || (!itemId && itemCode && String(i.ItemCode) === itemCode));
    if (!item) throwAppError_('NOT_FOUND', 'ไม่พบข้อมูลสินค้าใน ItemDetails');

    const role = String(user.RoleCode || '').toUpperCase();
    const isMgrOrAdmin = ['ADMIN', 'EXECUTIVE', 'SALES_MGR'].indexOf(role) >= 0;
    if (!isMgrOrAdmin) {
      if (role !== 'SALES') throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์แก้ไขข้อมูลสินค้า');
      const allowedCusts = getMyCustomers_(user, { pageSize: 1000, scope: 'MINE' }).items.map(c => String(c.CustomerID));
      const ownsItem = matchesSalesOwner_(item.SourceSalesOwner, user) || (item.CustomerID && allowedCusts.includes(String(item.CustomerID)));
      if (!ownsItem) throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์แก้ไขสินค้าของลูกค้านอกเขตขายของคุณ');
    }

    ensureSheetColumns_('ItemDetails', ['ProductionNote', 'PricePerKg', 'NetFilmWeightKg', 'CoreWeightKg', 'GrossWeightKg', 'RollsPerCarton', 'BoxCode', 'BoxSKU', 'CoreCode', 'CoreSKU', 'Barcode', 'ProductType', 'UpdatedAt', 'UpdatedBy']);
    const updates = {};
    if (payload.itemCode !== undefined && String(payload.itemCode).trim()) updates.ItemCode = String(payload.itemCode).trim();
    if (payload.itemName !== undefined && String(payload.itemName).trim()) updates.ItemName = String(payload.itemName).trim();
    if (payload.customerId !== undefined) {
      const cId = String(payload.customerId || '').trim();
      updates.CustomerID = cId;
      if (cId) {
        const cust = readCachedMasterSheet_('Customers', 180).find(c => String(c.CustomerID) === cId);
        if (cust) updates.CustomerName = cust.CustomerName || '';
      } else {
        updates.CustomerName = '';
      }
    }
    if (payload.productType !== undefined) updates.ProductType = String(payload.productType || '').trim();
    if (payload.rollsPerCarton !== undefined && payload.rollsPerCarton !== '') updates.RollsPerCarton = Number(payload.rollsPerCarton || 1);
    if (payload.netFilmWeightKg !== undefined && payload.netFilmWeightKg !== '') updates.NetFilmWeightKg = Number(Number(payload.netFilmWeightKg || 0).toFixed(3));
    if (payload.coreWeightKg !== undefined && payload.coreWeightKg !== '') updates.CoreWeightKg = Number(Number(payload.coreWeightKg || 0).toFixed(3));
    if (payload.grossWeightKg !== undefined && payload.grossWeightKg !== '') {
      updates.GrossWeightKg = Number(Number(payload.grossWeightKg || 0).toFixed(3));
    } else if (updates.NetFilmWeightKg !== undefined || updates.CoreWeightKg !== undefined) {
      const nf = updates.NetFilmWeightKg !== undefined ? updates.NetFilmWeightKg : Number(item.NetFilmWeightKg || 0);
      const cf = updates.CoreWeightKg !== undefined ? updates.CoreWeightKg : Number(item.CoreWeightKg || 0);
      updates.GrossWeightKg = Number((nf + cf).toFixed(3));
    }
    if (payload.pricePerKg !== undefined && payload.pricePerKg !== '') updates.PricePerKg = Number(payload.pricePerKg || 0);
    if (payload.boxCode !== undefined) {
      const bCode = String(payload.boxCode || '').replace(/^ิ/, '').trim();
      clearColumnDataValidation_('ItemDetails', 'BoxCode');
      updates.BoxCode = bCode;
      let bSku = String(payload.boxSku || '').trim();
      if (bCode && !bSku) {
        try {
          const bm = readCachedMasterSheet_('PackagingBoxMaster', 300).find(b => String(b.BoxCode || '').trim().toUpperCase() === bCode.toUpperCase());
          if (bm && bm.BoxSKU) bSku = String(bm.BoxSKU).trim();
        } catch (e) {}
      }
      if (bSku || payload.boxSku !== undefined) updates.BoxSKU = bSku;
    }
    if (payload.coreCode !== undefined || payload.coreSku !== undefined || payload.coreWeightKg !== undefined) {
      const rawCoreCode = payload.coreCode !== undefined ? String(payload.coreCode || '').trim() : String(item.CoreCode || '').trim();
      const effCoreKg = updates.CoreWeightKg !== undefined ? updates.CoreWeightKg : Number(item.CoreWeightKg || 0);
      const effProdType = updates.ProductType !== undefined ? updates.ProductType : String(item.ProductType || '');
      const effItemCode = updates.ItemCode !== undefined ? updates.ItemCode : String(item.ItemCode || '');
      let rawCoreSku = payload.coreSku !== undefined ? String(payload.coreSku || '').trim() : String(item.CoreSKU || '').trim();
      if (rawCoreCode && !rawCoreSku) {
        try {
          const cm = readCachedMasterSheet_('CoreMaster', 300).find(c => String(c.CoreCode || '').trim().toUpperCase() === rawCoreCode.toUpperCase());
          if (cm && cm.CoreSKU) rawCoreSku = String(cm.CoreSKU).trim();
        } catch (e) {}
      }
      const normCore = resolveCanonicalCoreSpec_(rawCoreCode, effCoreKg, effProdType, effItemCode, rawCoreSku);
      if (payload.coreCode !== undefined || normCore.corrected) {
        clearColumnDataValidation_('ItemDetails', 'CoreCode');
        updates.CoreCode = normCore.coreCode;
      }
      if (normCore.coreSku || payload.coreSku !== undefined) updates.CoreSKU = normCore.coreSku;
    }
    if (payload.barcode !== undefined) updates.Barcode = String(payload.barcode || '').trim();
    if (payload.productionNote !== undefined) {
      const remVal = String(payload.productionNote || '').trim();
      updates.ProductionRemark = remVal;
      updates.ProductionNote = remVal;
    }
    updates.UpdatedAt = nowIso_();
    updates.UpdatedBy = user.Username;

    const keyCol = item.ItemID ? 'ItemID' : 'ItemCode';
    const keyVal = item.ItemID || item.ItemCode;
    updateRowObjectByKey_('ItemDetails', keyCol, keyVal, updates);
    invalidateSheetCache_('ItemDetails');
    try { CacheService.getScriptCache().remove('MASTER_ItemDetails'); } catch (e) {}
    writeAudit_(user.Username, user.RoleCode, 'ITEM_DETAILS', 'UPDATE_ITEM', 'ItemDetails', keyVal, '', 'แก้ไขข้อมูลสินค้า ' + (updates.ItemCode || item.ItemCode));
    return { itemId: item.ItemID || '', itemCode: updates.ItemCode || item.ItemCode, updates: updates };
  } finally {
    lock.releaseLock();
  }
}

function createMyItemDetail_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const itemName = String(payload.itemName || '').trim();
    if (!itemName) throwAppError_('INVALID_INPUT', 'กรุณาระบุชื่อสินค้า / สเปก');
    const productType = String(payload.productType || 'HAND_ROLL').trim() || 'HAND_ROLL';
    const allExisting = readSheetObjects_('ItemDetails', true);
    let itemCode = String(payload.itemCode || '').trim().toUpperCase();
    if (!itemCode || itemCode === 'AUTO') {
      itemCode = getNextItemCodeByType_(productType, allExisting);
    } else {
      const codeExists = allExisting.some(i => String(i.ItemCode || '').trim().toUpperCase() === itemCode);
      if (codeExists) {
        throwAppError_('DUPLICATE', 'รหัสสินค้า ' + itemCode + ' ถูกใช้งานแล้ว กรุณาเลือกรหัสที่ว่างหรือปล่อยอัตโนมัติ');
      }
    }
    ensureSheetColumns_('ItemDetails', ['ItemID', 'ItemCode', 'ItemName', 'CustomerID', 'CustomerName', 'ProductType', 'RollsPerCarton', 'NetFilmWeightKg', 'CoreWeightKg', 'GrossWeightKg', 'PricePerKg', 'BoxCode', 'BoxSKU', 'CoreCode', 'CoreSKU', 'Barcode', 'ProductionRemark', 'ProductionNote', 'SourceSalesOwner', 'IsActive', 'CreatedAt', 'CreatedBy']);
    const cId = String(payload.customerId || '').trim();
    let cName = '';
    if (cId) {
      const cust = readCachedMasterSheet_('Customers', 300).find(c => String(c.CustomerID) === cId);
      if (cust) cName = cust.CustomerName || '';
    }
    const boxCodeVal = String(payload.boxCode || '').trim();
    const coreCodeVal = String(payload.coreCode || '').trim();
    let boxSkuVal = String(payload.boxSku || '').trim();
    let coreSkuVal = String(payload.coreSku || '').trim();
    if (boxCodeVal && !boxSkuVal) {
      try {
        const bm = readCachedMasterSheet_('PackagingBoxMaster', 300).find(b => String(b.BoxCode || '').trim().toUpperCase() === boxCodeVal.toUpperCase());
        if (bm && bm.BoxSKU) boxSkuVal = String(bm.BoxSKU).trim();
      } catch (e) {}
    }
    if (coreCodeVal && !coreSkuVal) {
      try {
        const cm = readCachedMasterSheet_('CoreMaster', 300).find(c => String(c.CoreCode || '').trim().toUpperCase() === coreCodeVal.toUpperCase());
        if (cm && cm.CoreSKU) coreSkuVal = String(cm.CoreSKU).trim();
      } catch (e) {}
    }
    const netKg = Number(Number(payload.netFilmWeightKg || 0).toFixed(3));
    const coreKg = Number(Number(payload.coreWeightKg || 0).toFixed(3));
    const normCoreCreate = resolveCanonicalCoreSpec_(coreCodeVal, coreKg, productType, itemCode, coreSkuVal);
    const finalCoreCode = normCoreCreate.coreCode;
    const finalCoreSku = normCoreCreate.coreSku;
    const grossKg = payload.grossWeightKg !== undefined && payload.grossWeightKg !== '' ? Number(Number(payload.grossWeightKg).toFixed(3)) : Number((netKg + coreKg).toFixed(3));
    const ownerTag = resolveCanonicalSalesOwnerName_(user);
    const remarkVal = String(payload.productionNote || payload.productionRemark || '').trim();
    const rec = {
      ItemID: generateUuid_('ITM'),
      ItemCode: itemCode,
      ItemName: itemName,
      CustomerID: cId,
      CustomerName: cName,
      ProductType: productType,
      RollsPerCarton: Number(payload.rollsPerCarton || 6),
      NetFilmWeightKg: netKg,
      CoreWeightKg: coreKg,
      GrossWeightKg: grossKg,
      PricePerKg: Number(payload.pricePerKg || 0),
      BoxCode: boxCodeVal,
      BoxSKU: boxSkuVal,
      CoreCode: finalCoreCode,
      CoreSKU: finalCoreSku,
      Barcode: String(payload.barcode || '').trim(),
      ProductionRemark: remarkVal,
      ProductionNote: remarkVal,
      SourceSalesOwner: ownerTag,
      IsActive: true,
      CreatedAt: nowIso_(),
      CreatedBy: user.Username
    };
    clearColumnDataValidation_('ItemDetails', 'BoxCode');
    clearColumnDataValidation_('ItemDetails', 'CoreCode');
    appendRowObject_('ItemDetails', rec);
    allExisting.push(rec);
    const nextItemCodes = computeNextItemCodes_(allExisting);
    writeAudit_(user.Username, user.RoleCode, 'ITEM_DETAILS', 'CREATE_ITEM', 'ItemDetails', rec.ItemID, '', 'เพิ่มสินค้าใหม่ ' + itemCode);
    return { item: rec, nextItemCodes: nextItemCodes };
  } finally {
    lock.releaseLock();
  }
}

function deleteMyItemDetail_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const itemId = String(payload.itemId || '').trim();
    const itemCode = String(payload.itemCode || '').trim();
    if (!itemId && !itemCode) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัสสินค้าที่ต้องการลบ');
    const items = readSheetObjects_('ItemDetails', true);
    const item = items.find(i => (itemId && String(i.ItemID) === itemId) || (!itemId && itemCode && String(i.ItemCode) === itemCode));
    if (!item) throwAppError_('NOT_FOUND', 'ไม่พบข้อมูลสินค้า');
    const role = String(user.RoleCode || '').toUpperCase();
    const isMgrOrAdmin = ['ADMIN', 'EXECUTIVE', 'SALES_MGR'].indexOf(role) >= 0;
    if (!isMgrOrAdmin) {
      if (role !== 'SALES') throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์ลบข้อมูลสินค้า');
      const allowedCusts = getMyCustomers_(user, { pageSize: 1000, scope: 'MINE' }).items.map(c => String(c.CustomerID));
      const ownsItem = matchesSalesOwner_(item.SourceSalesOwner, user) || (item.CustomerID && allowedCusts.includes(String(item.CustomerID)));
      if (!ownsItem) throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์ลบสินค้าของลูกค้านอกเขตขายของคุณ');
    }
    const keyCol = item.ItemID ? 'ItemID' : 'ItemCode';
    const keyVal = item.ItemID || item.ItemCode;
    updateRowObjectByKey_('ItemDetails', keyCol, keyVal, { IsActive: false, UpdatedAt: nowIso_(), UpdatedBy: user.Username });
    try { CacheService.getScriptCache().remove('MASTER_ItemDetails'); } catch (e) {}
    writeAudit_(user.Username, user.RoleCode, 'ITEM_DETAILS', 'DELETE_ITEM', 'ItemDetails', keyVal, '', 'ลบ (ปิดใช้งาน) สินค้า ' + item.ItemCode);
    return { deleted: true, itemCode: item.ItemCode };
  } finally {
    lock.releaseLock();
  }
}

function updateSalesCustomer_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const custId = String(payload.customerId || '').trim();
    const custName = String(payload.customerName || '').trim();
    if (!custId || !custName) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัสลูกค้าและชื่อบริษัท');
    const custs = readSheetObjects_('Customers', true);
    const cust = custs.find(c => String(c.CustomerID) === custId);
    if (!cust) throwAppError_('NOT_FOUND', 'ไม่พบข้อมูลลูกค้า');
    const role = String(user.RoleCode || '').toUpperCase();
    const isMgrOrAdmin = ['ADMIN', 'EXECUTIVE', 'SALES_MGR'].indexOf(role) >= 0;
    if (!isMgrOrAdmin) {
      const allowed = getMyCustomers_(user, { pageSize: 1000, scope: 'MINE' }).items.map(c => String(c.CustomerID));
      if (!allowed.includes(custId)) throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์แก้ไขลูกค้าของพนักงานขายท่านอื่น');
    }
    const rawUpdCode = String(payload.customerCode !== undefined ? payload.customerCode : (cust.CustomerCode || '')).trim();
    const normUpdCode = /^\d{1,4}$/.test(rawUpdCode) ? rawUpdCode.padStart(4, '0') : rawUpdCode;
    const updExpressCode = /^\d{3,6}$/.test(normUpdCode) ? normUpdCode : String(payload.expressCode !== undefined ? payload.expressCode : (cust.ExpressCode || '')).trim();
    const shipAddr = payload.shippingAddress !== undefined ? String(payload.shippingAddress || '').trim() : (payload.address !== undefined ? String(payload.address || '').trim() : String(cust.ShippingAddress || cust.Address || '').trim());
    const billAddr = payload.billingAddress !== undefined ? String(payload.billingAddress || '').trim() : (payload.address !== undefined ? String(payload.address || '').trim() : String(cust.BillingAddress || cust.Address || '').trim());
    const upd = {
      CustomerCode: normUpdCode,
      ExpressCode: updExpressCode,
      CustomerName: custName,
      ContactPerson: payload.contactName !== undefined ? String(payload.contactName || '').trim() : String(cust.ContactPerson || cust.ContactName || '').trim(),
      ContactName: payload.contactName !== undefined ? String(payload.contactName || '').trim() : String(cust.ContactName || cust.ContactPerson || '').trim(),
      Phone: payload.phone !== undefined ? String(payload.phone || '').trim() : String(cust.Phone || '').trim(),
      Email: payload.email !== undefined ? String(payload.email || '').trim() : String(cust.Email || '').trim(),
      BillingAddress: billAddr,
      ShippingAddress: shipAddr,
      Address: shipAddr || billAddr,
      TaxID: payload.taxId !== undefined ? String(payload.taxId || '').trim() : String(cust.TaxID || '').trim(),
      UpdatedAt: nowIso_(),
      UpdatedBy: user.Username
    };
    if (payload.creditTermDays !== undefined && payload.creditTermDays !== '') {
      upd.CreditTermDays = Math.max(0, Math.round(Number(payload.creditTermDays || 0)));
    }
    const canEditCreditLimit = ['ADMIN', 'EXECUTIVE', 'ACCOUNTING', 'FINANCE'].indexOf(String(user.RoleCode || '').toUpperCase()) >= 0;
    if (canEditCreditLimit && payload.creditLimit !== undefined && payload.creditLimit !== '') {
      upd.CreditLimit = Math.max(0, Number(payload.creditLimit || 0));
    }
    if (payload.paymentCondition !== undefined) {
      upd.PaymentCondition = String(payload.paymentCondition || '').trim();
    }
    if (payload.billingNote !== undefined) {
      upd.BillingNote = String(payload.billingNote || '').trim();
    }
    ensureSheetColumns_('Customers', ['ExpressCode', 'Email', 'BillingAddress', 'ShippingAddress', 'CreditTermDays', 'CreditLimit', 'PaymentCondition', 'BillingNote']);
    updateRowObjectByKey_('Customers', 'CustomerID', custId, upd);
    try { CacheService.getScriptCache().remove('MASTER_Customers'); } catch (e) {}
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'CUSTOMERS', 'UPDATE_CUSTOMER', 'Customers', custId, '', 'แก้ไขข้อมูลลูกค้า ' + custName);
    return { customer: enrichCustomerWithCredit_(Object.assign({}, cust, upd), buildCustomerCreditContext_()) };
  } finally {
    lock.releaseLock();
  }
}

function deleteSalesCustomer_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const custId = String(payload.customerId || '').trim();
    if (!custId) throwAppError_('INVALID_INPUT', 'กรุณาระบุลูกค้าที่ต้องการลบ');
    const custs = readSheetObjects_('Customers', true);
    const cust = custs.find(c => String(c.CustomerID) === custId);
    if (!cust) throwAppError_('NOT_FOUND', 'ไม่พบข้อมูลลูกค้า');
    const role = String(user.RoleCode || '').toUpperCase();
    const isMgrOrAdmin = ['ADMIN', 'EXECUTIVE', 'SALES_MGR'].indexOf(role) >= 0;
    if (!isMgrOrAdmin) {
      const allowed = getMyCustomers_(user, { pageSize: 1000, scope: 'MINE' }).items.map(c => String(c.CustomerID));
      if (!allowed.includes(custId)) throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์ลบลูกค้าของพนักงานขายท่านอื่น');
    }
    updateRowObjectByKey_('Customers', 'CustomerID', custId, { IsActive: false, Status: 'INACTIVE', UpdatedAt: nowIso_(), UpdatedBy: user.Username });
    try { CacheService.getScriptCache().remove('MASTER_Customers'); } catch (e) {}
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'CUSTOMERS', 'DELETE_CUSTOMER', 'Customers', custId, '', 'ลบ (ปิดใช้งาน) ลูกค้า ' + cust.CustomerName);
    return { deleted: true, customerId: custId, customerName: cust.CustomerName };
  } finally {
    lock.releaseLock();
  }
}
function restoreSalesCustomer_(user, payload) {
  requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const custId = String(payload.customerId || '').trim();
    if (!custId) throwAppError_('INVALID_INPUT', 'กรุณาระบุลูกค้าที่ต้องการคืนสถานะ');
    const custs = readSheetObjects_('Customers', true);
    const cust = custs.find(c => String(c.CustomerID) === custId);
    if (!cust) throwAppError_('NOT_FOUND', 'ไม่พบข้อมูลลูกค้า');
    updateRowObjectByKey_('Customers', 'CustomerID', custId, { IsActive: true, Status: 'ACTIVE', UpdatedAt: nowIso_(), UpdatedBy: user.Username });
    try { CacheService.getScriptCache().remove('MASTER_Customers'); } catch (e) {}
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'CUSTOMERS', 'RESTORE_CUSTOMER', 'Customers', custId, 'INACTIVE', 'คืนสถานะลูกค้ากลับมาขาย: ' + cust.CustomerName);
    return { restored: true, customerId: custId, customerName: cust.CustomerName };
  } finally {
    lock.releaseLock();
  }
}
function evaluateSOPricing_(payload, allItems, policies, tiers, existingSOs) {
  const reqLines = Array.isArray(payload.lines) ? payload.lines : [];
  if (reqLines.length === 0) throwAppError_('INVALID_INPUT', 'กรุณาเลือกรายการสินค้าอย่างน้อย 1 รายการ');

  let duplicatePO = null;
  if (payload.customerPO && payload.customerId) {
    const poTrim = String(payload.customerPO).trim();
    const dup = (existingSOs || []).find(s =>
      String(s.CustomerID) === String(payload.customerId) &&
      String(s.CustomerPO || '').trim() === poTrim &&
      String(s.ApprovalStatus || '').toUpperCase() !== 'CANCELLED'
    );
    if (dup) duplicatePO = { soId: dup.SOID, soNumber: dup.SONumber };
  }

  let totalQty = 0, totalCartons = 0, totalAmount = 0, totalGrossWeightKg = 0;
  let needsPriceApproval = false;
  const priceWarnParts = [];
  const evaluatedLines = reqLines.map((ln, idx) => {
    let item = allItems.find(i => (ln.itemId && String(i.ItemID) === String(ln.itemId)) || (ln.itemCode && String(i.ItemCode) === String(ln.itemCode)));
    let isSupplyLine = String(ln.productType || (item && item.ProductType) || '').trim().toUpperCase() === 'SUPPLY' || /^SUP-/i.test(String(ln.itemCode || ''));
    if (!item && isSupplyLine) {
      const supMatch = getSupplyProductsList_().find(s => String(s.SupplyCode || '').trim().toUpperCase() === String(ln.itemCode || '').trim().toUpperCase());
      if (supMatch) {
        item = {
          ItemID: supMatch.SupplyCode,
          ItemCode: supMatch.SupplyCode,
          ItemName: supMatch.ItemName,
          ProductType: 'SUPPLY',
          StandardUnit: supMatch.Unit || 'ม้วน',
          RollsPerCarton: 1,
          NetFilmWeightKg: 0,
          CoreWeightKg: 0,
          GrossWeightKg: 0,
          Price1: Number(supMatch.Price1 || 0)
        };
      }
    }
    if (!item) throwAppError_('ITEM_NOT_FOUND', 'ไม่พบรหัสสินค้า: ' + (ln.itemCode || ln.itemId));
    isSupplyLine = isSupplyLine || String(item.ProductType || '').trim().toUpperCase() === 'SUPPLY';

    const qty = Number(ln.quantity || 0);
    const unitPrice = Number(ln.unitPrice || 0);
    const unit = String(ln.unit || item.StandardUnit || 'ม้วน').trim();
    if (!Number.isFinite(qty) || qty <= 0) throwAppError_('INVALID_QTY', 'จำนวนสั่งซื้อต้องมากกว่า 0');
    if (!Number.isFinite(unitPrice) || unitPrice < 0) throwAppError_('INVALID_PRICE', 'ราคาต่อหน่วยต้องไม่ติดลบ');

    const rollsPerCarton = isSupplyLine ? 1 : Math.max(1, Number(item.RollsPerCarton || item.RollsPerPackage || 1));
    const netKg = isSupplyLine ? 0 : Number(item.NetFilmWeightKg || 0);
    const coreKg = isSupplyLine ? 0 : Number(item.CoreWeightKg || 0);
    const grossKg = isSupplyLine ? 0 : Number(item.GrossWeightKg || (netKg + coreKg));

    let cartons = 1;
    let remainderRolls = 0;
    if (isSupplyLine) {
      cartons = Math.max(1, Math.ceil(qty));
      remainderRolls = 0;
    } else if (unit === 'ลัง') {
      cartons = Math.max(1, Math.ceil(qty));
      remainderRolls = 0;
    } else if (unit === 'กก.') {
      cartons = netKg > 0 ? Math.max(1, Math.ceil((qty / netKg) / rollsPerCarton)) : 1;
      remainderRolls = 0;
    } else {
      cartons = Math.floor(qty / rollsPerCarton);
      remainderRolls = qty % rollsPerCarton;
      if (cartons === 0 && remainderRolls > 0) cartons = 1;
    }

    const priceEval = isSupplyLine
      ? { minPricePerUnit: Number(item.Price1 || 0), source: 'SUPPLY_PRICE1' }
      : computeFilmMinPrice_(item, Math.max(1, cartons), policies, tiers, unit, payload.paymentTerm || 'CREDIT');
    const minPolicyPrice = Number(priceEval.minPricePerUnit || 0);
    const policyPass = minPolicyPrice <= 0 || unitPrice >= minPolicyPrice;
    if (!policyPass) {
      needsPriceApproval = true;
      priceWarnParts.push(item.ItemCode + ': เสนอ ฿' + unitPrice.toFixed(2) + '/' + unit + ' (ขั้นต่ำ ฿' + minPolicyPrice.toFixed(2) + ')');
    }
    const lineAmt = Number((qty * unitPrice).toFixed(2));
    const lineWeightKg = Number((unit === 'กก.' ? qty : (unit === 'ลัง' ? qty * rollsPerCarton * grossKg : qty * grossKg)).toFixed(2));

    totalQty += qty;
    totalCartons += cartons;
    totalAmount += lineAmt;
    totalGrossWeightKg += lineWeightKg;

    return {
      lineNo: idx + 1,
      item: item,
      itemCode: item.ItemCode,
      itemName: item.ItemName,
      quantity: qty,
      unit: unit,
      rollsPerCarton: rollsPerCarton,
      cartons: cartons,
      remainderRolls: remainderRolls,
      netFilmWeightKg: netKg,
      coreWeightKg: coreKg,
      grossWeightKg: grossKg,
      lineWeightKg: lineWeightKg,
      unitPrice: unitPrice,
      minPolicyPrice: minPolicyPrice,
      policyPass: policyPass,
      policySource: priceEval.source || 'TIER',
      lineAmount: lineAmt,
      priceUnit: ln.priceUnit || ('บาท/' + unit)
    };
  });

  const minOrderAmt = Number((tiers && tiers.minOrderAmount) || 3000);
  if (totalAmount < minOrderAmt) {
    needsPriceApproval = true;
    priceWarnParts.push('ยอดรวมบิล ฿' + totalAmount.toFixed(2) + ' ต่ำกว่าขั้นต่ำ ฿' + minOrderAmt.toLocaleString('th-TH'));
  }

  return {
    lines: evaluatedLines,
    totalQty: totalQty,
    totalCartons: totalCartons,
    totalGrossWeightKg: Number(totalGrossWeightKg.toFixed(2)),
    totalAmount: Number(totalAmount.toFixed(2)),
    minOrderAmount: minOrderAmt,
    needsPriceApproval: needsPriceApproval,
    priceWarnParts: priceWarnParts,
    duplicatePO: duplicatePO
  };
}

function previewSOPricing_(user, payload) {
  const allItems = readCachedMasterSheet_('ItemDetails', 180);
  const policies = readSheetObjects_('SalesPricePolicies');
  const tiers = getFilmPriceTiers_();
  const existingSOs = readSheetObjects_('SalesOrders');
  const ev = evaluateSOPricing_(payload || {}, allItems, policies, tiers, existingSOs);
  return {
    lines: ev.lines.map(l => ({
      lineNo: l.lineNo, itemCode: l.itemCode, itemName: l.itemName,
      quantity: l.quantity, unit: l.unit, cartons: l.cartons, remainderRolls: l.remainderRolls,
      rollsPerCarton: l.rollsPerCarton, grossWeightKg: l.grossWeightKg, lineWeightKg: l.lineWeightKg,
      unitPrice: l.unitPrice, minPolicyPrice: l.minPolicyPrice, policyPass: l.policyPass,
      policySource: l.policySource, lineAmount: l.lineAmount, priceUnit: l.priceUnit
    })),
    totalQty: ev.totalQty,
    totalCartons: ev.totalCartons,
    totalGrossWeightKg: ev.totalGrossWeightKg,
    totalAmount: ev.totalAmount,
    minOrderAmount: ev.minOrderAmount,
    needsPriceApproval: ev.needsPriceApproval,
    priceWarnParts: ev.priceWarnParts,
    duplicatePO: ev.duplicatePO
  };
}

function getSalesOrders_(user, params) {
  params = params || {};
  const page = Math.max(1, Number(params.page || 1));
  const pageSize = Number(params.pageSize || APP_CONFIG.DEFAULT_PAGE_SIZE);
  const q = String(params.search || '').trim().toLowerCase();
  const ver = getProdCacheVersion_();
  const roleKey = String((user && user.RoleCode) || '') + ':' + String((user && user.Username) || '');
  const soCacheKey = 'PROD_SO_' + ver + '_' + roleKey.slice(0, 24) + '_' + [
    params.scope || '',
    params.customerId || '',
    params.approvedOnly ? '1' : '0',
    params.status || '',
    params.readyForPlanning ? '1' : '0',
    params.statusBucket || '',
    q.slice(0, 32),
    page,
    pageSize
  ].join('|');
  // Volatile transactional list: always read live SalesOrders (no cross-request stale cache)

  let allOrders = readSheetObjects_('SalesOrders');
  const scoped = filterOrdersBySalesScope_(allOrders, user, params && params.scope);
  let orders = scoped.orders;

  if (params.customerId) {
    orders = orders.filter(o => String(o.CustomerID || '') === String(params.customerId));
  }
  if (params.approvedOnly === true || String(params.approvedOnly) === 'true') {
    orders = orders.filter(o => String(o.ApprovalStatus || '').toUpperCase() === 'APPROVED');
  }
  if (params.status) {
    orders = orders.filter(o => String(o.ApprovalStatus) === String(params.status));
  }
  if (params.readyForPlanning) {
    orders = orders.filter(o => String(o.ApprovalStatus) === 'APPROVED' && String(o.ProductionStatus) !== 'COMPLETED' && String(o.ProductionStatus) !== 'CANCELLED');
  }
  if (q) {
    orders = orders.filter(o =>
      String(o.SONumber || '').toLowerCase().includes(q) ||
      String(o.CustomerName || '').toLowerCase().includes(q) ||
      String(o.CustomerPO || '').toLowerCase().includes(q)
    );
  }
  orders.sort((a, b) => String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || '')));
  const wantedSoIds = {};
  orders.forEach(o => { wantedSoIds[String(o.SOID || '')] = true; });

  const lines = readSheetObjects_('SalesOrderItems');
  const itemById = {};
  const itemByCode = {};
  try {
    readCachedMasterSheet_('ItemDetails', 180).forEach(it => {
      if (it.ItemID) itemById[String(it.ItemID).trim()] = it;
      if (it.ItemCode && !itemByCode[String(it.ItemCode).trim()]) itemByCode[String(it.ItemCode).trim()] = it;
    });
  } catch (eIgnoreItem) {}
  const statusCtx = buildSOStatusContext_();
  const plannedMap = computePlannedQtyBySoItem_(statusCtx.allJobs);
  const producedBySoItem = {};
  (statusCtx.allJobs || []).forEach(j => {
    const sid = String(j.SOItemID || '').trim();
    if (!sid) return;
    const produced = Number((statusCtx.confirmedQtyByJobId && statusCtx.confirmedQtyByJobId[String(j.JobID || '').trim()]) || 0);
    if (produced > 0) producedBySoItem[sid] = (producedBySoItem[sid] || 0) + produced;
  });
  const linesBySo = {};
  lines.forEach(l => {
    const soId = String(l.SOID || '');
    if (!wantedSoIds[soId]) return;
    const orderQty = Number(l.Quantity || 0);
    const cancelledQty = Math.max(0, Number(l.CancelledQuantity || 0));
    const netQty = Math.max(0, orderQty - cancelledQty);
    const soItemKey = String(l.SOItemID || '').trim();
    const plannedQty = plannedMap[soItemKey] || 0;
    const producedQty = producedBySoItem[soItemKey] || 0;
    const remainingQty = Math.max(0, netQty - plannedQty);
    const remainingProduceQty = Math.max(0, netQty - producedQty);
    const it = itemById[String(l.ItemID || '').trim()] || itemByCode[String(l.ItemCode || '').trim()] || {};
    const netFilmPerRoll = Number(l.NetFilmWeightKg || it.NetFilmWeightKg || 0);
    const corePerRoll = Number(l.CoreWeightKg || it.CoreWeightKg || 0);
    const grossPerRoll = Number(l.GrossWeightKg || it.GrossWeightKg || (netFilmPerRoll + corePerRoll));
    const enrichedRaw = Object.assign({}, l, {
      Specification: String(l.Specification || it.Specification || '').trim(),
      ProductType: String(l.ProductType || it.ProductType || '').trim(),
      Micron: l.Micron || it.Micron || '',
      WidthMm: l.WidthMm || it.WidthMm || '',
      LengthM: l.LengthM || it.LengthM || '',
      BoxCode: l.BoxCode || it.BoxCode || '',
      CoreCode: l.CoreCode || it.CoreCode || '',
      Barcode: l.Barcode || it.Barcode || '',
      NetFilmWeightKg: Number(netFilmPerRoll.toFixed(4)),
      CoreWeightKg: Number(corePerRoll.toFixed(4)),
      GrossWeightKg: Number(grossPerRoll.toFixed(4)),
      TotalFilmWeightKg: Number((netFilmPerRoll * orderQty).toFixed(2)),
      TotalCoreWeightKg: Number((corePerRoll * orderQty).toFixed(2)),
      TotalGrossWeightKg: Number((grossPerRoll * orderQty).toFixed(2)),
      ProductionNote: String(l.ProductionNote || l.LineNote || it.ProductionNote || '').trim(),
      CancelledQty: cancelledQty,
      NetOrderQty: netQty,
      PlannedJobQty: plannedQty,
      ProducedQty: producedQty,
      RemainingToPlanQty: remainingQty,
      RemainingProduceQty: remainingProduceQty,
      OverPlannedQty: Math.max(0, plannedQty - netQty)
    });
    const isProductionPricingHidden = Boolean(params.readyForPlanning) || ['PLANNER', 'PROD_MGR', 'PROD_SUP', 'OPERATOR'].includes(String((user && user.RoleCode) || '').toUpperCase());
    const enriched = isProductionPricingHidden ? stripPricingFields_(enrichedRaw) : enrichedRaw;
    delete enriched._rowIndex;
    if (!linesBySo[soId]) linesBySo[soId] = [];
    linesBySo[soId].push(enriched);
  });

  const hideSoPricing = Boolean(params.readyForPlanning) || ['PLANNER', 'PROD_MGR', 'PROD_SUP', 'OPERATOR'].includes(String((user && user.RoleCode) || '').toUpperCase());
  orders = orders.map(o => {
    const base = hideSoPricing ? stripPricingFields_(o) : o;
    const clean = Object.assign({}, base, {
      StatusBucket: classifySOStatus_(o, linesBySo[String(o.SOID)] || [], statusCtx.jobsBySoId, statusCtx.confirmedQtyByJobId)
    });
    delete clean._rowIndex;
    return clean;
  });

  if (params.statusBucket && String(params.statusBucket).toUpperCase() !== 'ALL') {
    const wantBucket = String(params.statusBucket).toUpperCase();
    orders = orders.filter(o => o.StatusBucket === wantBucket);
  }

  if (params.readyForPlanning) {
    orders = orders.filter(o => {
      const oLines = (linesBySo[String(o.SOID)] || []).filter(l =>
        l.RemainingToPlanQty > 0 &&
        String(l.LineStatus || '').toUpperCase() !== 'CANCELLED' &&
        String(l.ProductType || '').toUpperCase() !== 'SUPPLY' &&
        !/^SUP-/i.test(String(l.ItemCode || ''))
      );
      return oLines.length > 0;
    });
  }

  const start = (page - 1) * pageSize;
  const paged = orders.slice(start, start + pageSize).map(o => {
    const oLines = linesBySo[String(o.SOID)] || [];
    const totalOrigLines = oLines.length;
    const targetLines = (params.readyForPlanning
      ? oLines.filter(l =>
          l.RemainingToPlanQty > 0 &&
          String(l.LineStatus || '').toUpperCase() !== 'CANCELLED' &&
          String(l.ProductType || '').toUpperCase() !== 'SUPPLY' &&
          !/^SUP-/i.test(String(l.ItemCode || ''))
        )
      : oLines).map(l => Object.assign({}, l, { TotalOriginalLines: totalOrigLines }));
    return Object.assign({}, o, {
      TotalOriginalLines: totalOrigLines,
      lines: targetLines
    });
  });
  const result = { items: paged, total: orders.length, page: page, pageSize: pageSize, scope: scoped.scope };
  try {
    const raw = JSON.stringify(result);
    if (raw.length < 90000) CacheService.getScriptCache().put(soCacheKey, raw, 45);
  } catch (e) {}
  return result;
}

function createSO_(user, payload, requestId) {
  // Phase 1 (OUTSIDE LOCK): Input validation, cached master lookups & pricing evaluation
  if (!payload || !payload.customerId || !Array.isArray(payload.lines) || payload.lines.length === 0) {
    throwAppError_('INVALID_INPUT', 'กรุณาเลือกลูกค้าและรายการสินค้าอย่างน้อย 1 รายการ');
  }
  const effectiveReqId = String((payload && payload._requestId) || requestId || '').trim();
  const customers = readCachedMasterSheet_('Customers', 300);
  const cust = customers.find(c => String(c.CustomerID) === String(payload.customerId));
  if (!cust) throwAppError_('NOT_FOUND', 'ไม่พบข้อมูลลูกค้า');

  const allItems = readCachedMasterSheet_('ItemDetails', 300);
  const policies = readCachedMasterSheet_('SalesPricePolicies', 300);
  const _tiers = getFilmPriceTiers_();
  const preEv = evaluateSOPricing_(payload, allItems, policies, _tiers, []);
  const now = nowIso_();

  // Phase 2 (SHORT CRITICAL SECTION): ScriptLock for idempotency check, PO check, atomic SO number & batch write
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let lockReleased = false;
  let notifyArgs = null;
  let auditSummary = null;
  let result = null;
  try {
    const existingSOs = readSheetObjects_('SalesOrders', true);

    // Persistent Idempotency & Mid-way Recovery: if header exists for this RequestID, recover any missing lines via batch write
    const existingByReq = effectiveReqId ? existingSOs.find(s => String(s.RequestID || '').trim() === effectiveReqId) : null;
    if (existingByReq) {
      const existingLines = readSheetObjects_('SalesOrderItems', true).filter(l => String(l.SOID) === String(existingByReq.SOID));
      let recovered = false;
      if (existingLines.length < preEv.lines.length) {
        const existingLineNos = {};
        existingLines.forEach(l => { existingLineNos[Number(l.LineNo)] = true; });
        const missingLineObjs = [];
        preEv.lines.forEach(l => {
          if (existingLineNos[l.lineNo]) return;
          missingLineObjs.push({
            SOItemID: generateUuid_('SOI'),
            SOID: existingByReq.SOID,
            SONumber: existingByReq.SONumber,
            LineNo: l.lineNo,
            ItemCode: l.itemCode,
            ItemName: l.itemName,
            Specification: l.itemName,
            Quantity: l.quantity,
            CartonQuantity: l.cartons,
            PackagesCount: l.cartons,
            RemainderRolls: l.remainderRolls,
            UnitPrice: l.unitPrice,
            MinPolicyPrice: l.minPolicyPrice,
            PolicyPass: l.policyPass,
            TotalAmount: l.lineAmount,
            DeliveryDate: payload.deliveryDate || '',
            LineProductionStatus: 'PENDING',
            CreatedAt: now,
            CreatedBy: user.Username,
            UpdatedAt: now,
            UpdatedBy: user.Username,
            CustomerID: cust.CustomerID,
            CustomerCode: cust.CustomerCode,
            PackagingUnit: l.unit,
            RollsPerPackage: l.rollsPerCarton,
            NetFilmWeightKg: l.netFilmWeightKg,
            CoreWeightKg: l.coreWeightKg,
            GrossWeightKg: l.grossWeightKg,
            Barcode: l.item.Barcode || '',
            BoxCode: String(l.item.BoxCode || '').replace(/^ิ/, '').trim(),
            CoreCode: resolveCanonicalCoreSpec_(l.item.CoreCode || '', l.coreWeightKg, l.item.ProductType, l.item.ItemCode, l.item.CoreSKU).coreCode,
            BoxSKU: String(l.item.BoxSKU || '').trim(),
            CoreSKU: resolveCanonicalCoreSpec_(l.item.CoreCode || '', l.coreWeightKg, l.item.ProductType, l.item.ItemCode, l.item.CoreSKU).coreSku,
            PriceUnit: l.priceUnit,
            ProductType: String(l.item.ProductType || ''),
            LineStatus: 'ACTIVE'
          });
        });
        if (missingLineObjs.length > 0) {
          appendRowObjects_('SalesOrderItems', missingLineObjs);
          recovered = true;
        }
      }
      return {
        soId: existingByReq.SOID,
        soNumber: existingByReq.SONumber,
        approvalStatus: existingByReq.ApprovalStatus,
        totalAmount: Number(existingByReq.TotalAmount || 0),
        _idempotentReplay: true,
        _recoveredLines: recovered
      };
    }

    // Check duplicate customer PO against fresh SalesOrders inside lock
    const poTrim = String(payload.customerPO || '').trim().toLowerCase();
    if (poTrim) {
      const dupPo = existingSOs.find(s =>
        String(s.CustomerID) === String(cust.CustomerID) &&
        String(s.CustomerPO || '').trim().toLowerCase() === poTrim &&
        String(s.ApprovalStatus || '').toUpperCase() !== 'REJECTED' &&
        String(s.ProductionStatus || '').toUpperCase() !== 'CANCELLED'
      );
      if (dupPo) {
        throwAppError_('DUPLICATE_SO', 'พบเลขที่ PO ลูกค้าซ้ำในระบบแล้ว (' + dupPo.SONumber + ')');
      }
    }
    const ev = preEv;

    const soId = generateUuid_('SO');
    const soNumber = nextSequence_('SO');
    const totalQty = ev.totalQty;
    const totalCartons = ev.totalCartons;
    const totalAmount = ev.totalAmount;
    let needsPriceApproval = ev.needsPriceApproval;
    const priceWarnParts = ev.priceWarnParts;
    // 1:1 Approved Quotation Price Binding: if converted from an APPROVED QT, skip redundant 2nd price approval
    const srcQuoteId = String(payload.sourceQuoteId || '').trim();
    if (needsPriceApproval && srcQuoteId && payload.approvedQuotePriceBypass === true) {
      try {
        const srcQt = readSheetObjects_('Quotations', true).find(q => String(q.QuoteID) === srcQuoteId);
        if (srcQt && String(srcQt.ApprovalStatus || '').toUpperCase() === 'APPROVED') {
          needsPriceApproval = false;
        }
      } catch (_eQtBypass) {}
    }
    const payTermUpper = String(payload.paymentTerm || 'CREDIT').toUpperCase() === 'CASH' ? 'CASH' : 'CREDIT';

    // Route 1 Guardrail: Live Credit & Express AR Check with Manager Override support
    let creditProf = null;
    try {
      creditProf = computeCustomerCreditProfile_(cust, buildCustomerCreditContext_());
    } catch (eCr) { creditProf = null; }
    let needsCreditOverride = false;
    let creditCheckStatus = 'PASS';
    const creditWarnParts = [];
    let creditPctAfter = creditProf ? Number(creditProf.CreditPct || 0) : 0;
    if (creditProf) {
      const projectedExposure = Number((Number(creditProf.CreditUsedAmount || 0) + Number(totalAmount || 0)).toFixed(2));
      if (creditProf.CreditLimit > 0) {
        creditPctAfter = Number(((projectedExposure / creditProf.CreditLimit) * 100).toFixed(1));
      }
      const isBadDebt = /ประวัติเสีย|ไม่ชำระ/.test(String(cust.CustomerType || ''));
      if (Number(creditProf.OverdueOver15Amount || 0) > 0) {
        needsCreditOverride = true;
        creditCheckStatus = 'OVERDUE';
        creditWarnParts.push('มียอดเกินกำหนด > 15 วันใน Express ฿' + Number(creditProf.OverdueOver15Amount).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
      }
      if (payTermUpper === 'CREDIT' && creditProf.CreditLimit > 0 && creditPctAfter > 95) {
        needsCreditOverride = true;
        if (creditCheckStatus === 'PASS') creditCheckStatus = 'OVER_LIMIT';
        creditWarnParts.push('ภาระรวมหลังเปิด SO (' + creditPctAfter.toFixed(1) + '%) เกิน 95% ของวงเงิน ฿' + Number(creditProf.CreditLimit).toLocaleString('th-TH'));
      }
      if (payTermUpper === 'CREDIT' && isBadDebt) {
        needsCreditOverride = true;
        creditCheckStatus = 'BAD_DEBT';
        creditWarnParts.push('ลูกค้าสถานะประวัติเสีย (ขอเปิดเครดิต)');
      }
    }

    const needsAnyApproval = needsPriceApproval || needsCreditOverride;
    const approvalType = (needsPriceApproval && needsCreditOverride)
      ? 'BOTH'
      : (needsCreditOverride ? 'CREDIT_OVERRIDE' : (needsPriceApproval ? 'PRICE_BELOW_POLICY' : 'NONE'));

    const lineObjects = ev.lines.map(l => ({
      SOItemID: generateUuid_('SOI'),
      SOID: soId,
      SONumber: soNumber,
      LineNo: l.lineNo,
      ItemCode: l.itemCode,
      ItemName: l.itemName,
      Specification: l.itemName,
      Quantity: l.quantity,
      CartonQuantity: l.cartons,
      PackagesCount: l.cartons,
      RemainderRolls: l.remainderRolls,
      UnitPrice: l.unitPrice,
      MinPolicyPrice: l.minPolicyPrice,
      PolicyPass: l.policyPass,
      TotalAmount: l.lineAmount,
      DeliveryDate: payload.deliveryDate || '',
      LineProductionStatus: 'PENDING',
      CreatedAt: now,
      CreatedBy: user.Username,
      UpdatedAt: now,
      UpdatedBy: user.Username,
      CustomerID: cust.CustomerID,
      CustomerCode: cust.CustomerCode,
      PackagingUnit: l.unit,
      RollsPerPackage: l.rollsPerCarton,
      NetFilmWeightKg: l.netFilmWeightKg,
      CoreWeightKg: l.coreWeightKg,
      GrossWeightKg: l.grossWeightKg,
      Barcode: l.item.Barcode || '',
      BoxCode: String(l.item.BoxCode || '').replace(/^ิ/, '').trim(),
      CoreCode: resolveCanonicalCoreSpec_(l.item.CoreCode || '', l.coreWeightKg, l.item.ProductType, l.item.ItemCode, l.item.CoreSKU).coreCode,
      BoxSKU: String(l.item.BoxSKU || '').trim(),
      CoreSKU: resolveCanonicalCoreSpec_(l.item.CoreCode || '', l.coreWeightKg, l.item.ProductType, l.item.ItemCode, l.item.CoreSKU).coreSku,
      PriceUnit: l.priceUnit,
      ProductType: String(l.item.ProductType || ''),
      LineStatus: 'ACTIVE'
    }));

    const approvalStatus = needsAnyApproval ? 'PENDING_APPROVAL' : 'APPROVED';
    const overrideReason = String(payload.priceReason || '').trim() || (priceWarnParts.length ? priceWarnParts.join(' | ') : '');
    const creditOverrideReason = String(payload.creditOverrideReason || '').trim() || (creditWarnParts.length ? creditWarnParts.join(' | ') : '');
    const combinedApprovalReason = [creditOverrideReason, overrideReason].filter(Boolean).join(' | ');
    ensureSheetColumns_('SalesOrders', ['SalesCode', 'SourceQuoteID', 'SourceQuoteNumber', 'ApprovalType', 'CreditCheckStatus', 'CreditOverrideReason']);
    const actorRoleUpper = String((user && user.RoleCode) || '').toUpperCase();
    const custOwnerUser = String(cust.AssignedSalesUsername || cust.SalesUsername || '').trim();
    const custOwnerCode = String(cust.SalesCode || '').trim();
    const effectiveSalesUsername = String(payload.salesUsername || '').trim() ||
      (actorRoleUpper !== 'SALES' && custOwnerUser ? custOwnerUser : user.Username);
    const effectiveSalesCode = String(payload.salesCode || '').trim() ||
      (actorRoleUpper !== 'SALES' && custOwnerCode ? custOwnerCode : String(user.SalesCode || custOwnerCode || ''));
    appendRowObject_('SalesOrders', {
      SOID: soId,
      SONumber: soNumber,
      SODate: payload.soDate || todayStr_(),
      CustomerID: cust.CustomerID,
      CustomerCode: cust.CustomerCode,
      CustomerName: cust.CustomerName,
      CustomerPO: payload.customerPO || '',
      SourceQuoteID: String(payload.sourceQuoteId || '').trim(),
      SourceQuoteNumber: String(payload.sourceQuoteNumber || '').trim(),
      PaymentTerm: payTermUpper,
      SalesUsername: effectiveSalesUsername,
      SalesCode: effectiveSalesCode,
      DeliveryDate: payload.deliveryDate || '',
      TotalQuantity: totalQty,
      TotalCartonQuantity: totalCartons,
      TotalAmount: Number(totalAmount.toFixed(2)),
      PricePolicyCheckStatus: needsPriceApproval ? 'FAIL_BELOW_MIN' : 'PASS',
      PriceOverrideReason: combinedApprovalReason,
      CreditCheckStatus: creditCheckStatus,
      CreditOverrideReason: creditOverrideReason,
      ApprovalType: approvalType,
      ApprovalStatus: approvalStatus,
      ApprovedBy: needsAnyApproval ? '' : 'AUTO_POLICY',
      ApprovedAt: needsAnyApproval ? '' : now,
      ProductionStatus: 'PENDING',
      DeliveryStatus: 'PENDING',
      RequestID: effectiveReqId || requestId,
      CreatedAt: now,
      CreatedBy: user.Username,
      UpdatedAt: now,
      UpdatedBy: user.Username,
      RevisionNo: 1
    });

    appendRowObjects_('SalesOrderItems', lineObjects);

    if (needsPriceApproval) {
      appendRowObject_('ApprovalRequests', {
        ApprovalID: generateUuid_('APR'),
        ResourceType: 'SALES_ORDER',
        ResourceID: soId,
        Action: 'PRICE_BELOW_POLICY',
        RequestedBy: user.Username,
        ApproverRole: 'SALES_MGR',
        Status: 'PENDING',
        Reason: overrideReason || 'ราคาขายต่ำกว่านโยบายขั้นต่ำ',
        CreatedAt: now
      });
    }
    if (needsCreditOverride) {
      appendRowObject_('ApprovalRequests', {
        ApprovalID: generateUuid_('APR'),
        ResourceType: 'SALES_ORDER',
        ResourceID: soId,
        Action: 'CREDIT_LIMIT_OVERRIDE',
        RequestedBy: user.Username,
        ApproverRole: 'SALES_MGR',
        Status: 'PENDING',
        Reason: creditOverrideReason || 'เกินวงเงินเครดิต / มียอดเกินกำหนดใน Express',
        CreatedAt: now
      });
    }

    if (needsPriceApproval || needsCreditOverride) {
      try {
        if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendApprovalAlert === 'function') {
          const cat = (needsPriceApproval && needsCreditOverride) ? 'SALES_ORDER_BOTH' : (needsCreditOverride ? 'SALES_ORDER_CREDIT' : 'SALES_ORDER_PRICE');
          JSV_NOTIFY.sendApprovalAlert({
            category: cat,
            docNumber: soNumber,
            resourceId: soId,
            customerName: cust.CustomerName,
            amount: Number(totalAmount.toFixed(2)),
            summary: lineObjects.length + ' รายการ · ' + totalQty + ' ม้วน',
            reason: combinedApprovalReason || (needsCreditOverride ? 'เกินวงเงินเครดิต / ค้างชำระ' : 'ราคาขายต่ำกว่าเกณฑ์มาตรฐาน'),
            requestedBy: user.Username
          });
        }
      } catch (_) {}
    }

    auditSummary = [user.Username, user.RoleCode, 'SALES', 'CREATE_SO', 'SalesOrders', soId, '', 'สร้าง ' + soNumber + ' (' + approvalStatus + (approvalType !== 'NONE' ? ' · ' + approvalType : '') + ')'];
    if (approvalStatus === 'APPROVED') {
      notifyArgs = [soNumber, payload.soDate || todayStr_(), payload.deliveryDate || '', cust.CustomerName, lineObjects];
    }
    result = {
      soId: soId,
      soNumber: soNumber,
      approvalStatus: approvalStatus,
      approvalType: approvalType,
      creditCheckStatus: creditCheckStatus,
      needsCreditOverride: needsCreditOverride,
      creditPctAfter: creditPctAfter,
      totalAmount: Number(totalAmount.toFixed(2)),
      totalCartons: totalCartons
    };
  } finally {
    if (!lockReleased) {
      lock.releaseLock();
      lockReleased = true;
    }
  }
  // Phase 3 (OUTSIDE LOCK): Audit logging & external IMS webhook notification never block concurrent SO writers
  if (auditSummary) {
    try { writeAudit_.apply(null, auditSummary); } catch (eAud) {}
  }
  if (notifyArgs) {
    try { notifyImsPackagingForSO_(notifyArgs[0], notifyArgs[1], notifyArgs[2], notifyArgs[3], notifyArgs[4]); } catch (eIms) {}
  }
  return result;
}

function decidePriceApproval_(user, payload, requestId) {
  requireRole_(user, ['ADMIN', 'SALES_MGR', 'EXECUTIVE']);
  const soId = String(payload.soId || '');
  const decision = String(payload.decision || '').toUpperCase();
  if (!['APPROVED', 'REJECTED'].includes(decision)) throwAppError_('INVALID_DECISION', 'สถานะอนุมัติไม่ถูกต้อง');
  const reason = String(payload.reason || '').trim();
  if (!reason) throwAppError_('REASON_REQUIRED', 'กรุณาระบุเหตุผลการอนุมัติ/ไม่อนุมัติ');

  const now = nowIso_();
  updateRowObjectByKey_('SalesOrders', 'SOID', soId, {
    ApprovalStatus: decision,
    ApprovedBy: user.Username,
    ApprovedAt: now,
    ApprovalRemark: reason,
    UpdatedAt: now,
    UpdatedBy: user.Username
  });
  // Sync matching ApprovalRequests rows so they do not stay PENDING (real columns: DecidedBy, DecidedAt)
  readSheetObjects_('ApprovalRequests')
    .filter(a => String(a.ResourceType || '') === 'SALES_ORDER' && String(a.ResourceID || '') === soId && String(a.Status || '').toUpperCase() === 'PENDING')
    .forEach(a => {
      updateRowObjectByKey_('ApprovalRequests', 'ApprovalID', a.ApprovalID, {
        Status: decision,
        DecidedBy: user.Username,
        DecidedAt: now
      });
    });
  appendRowObject_('SalesApprovals', {
    ApprovalID: generateUuid_('SAP'),
    SOID: soId,
    SONumber: payload.soNumber || '',
    ActionType: 'PRICE_APPROVAL',
    ApproverUsername: user.Username,
    ApproverRole: user.RoleCode,
    ApprovalDecision: decision,
    Remark: reason,
    ActionAt: now,
    RequestID: requestId
  });
  writeAudit_(user.Username, user.RoleCode, 'SALES', 'PRICE_APPROVAL_' + decision, 'SalesOrders', soId, reason, 'อนุมัติคำขอ SO (' + decision + ')');
  invalidateProdCacheVersion_();
  const soForNotify = readSheetObjects_('SalesOrders').find(s => String(s.SOID) === soId) || {};
  if (decision === 'APPROVED') {
    const soLines = readSheetObjects_('SalesOrderItems').filter(l => String(l.SOID) === soId);
    notifyImsPackagingForSO_(soForNotify.SONumber || payload.soNumber || soId, soForNotify.SODate || todayStr_(), soForNotify.DeliveryDate || '', soForNotify.CustomerName || '', soLines);
  }
  try {
    if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendApprovalDecision === 'function') {
      JSV_NOTIFY.sendApprovalDecision({
        category: 'SALES_ORDER',
        decision: decision,
        docNumber: soForNotify.SONumber || payload.soNumber || soId,
        resourceId: soId,
        customerName: soForNotify.CustomerName || '',
        amount: Number(soForNotify.TotalAmount || 0),
        remark: reason,
        decidedBy: user.FullName || user.Username
      });
    }
  } catch (_) {}
  return { soId: soId, approvalStatus: decision };
}

// ============================================================================
// [ZONE: PRODUCTION PLANNING (JOB)]
// ============================================================================

function stripPricingFields_(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const blocked = [
    'UnitPrice', 'PricePerKg', 'BasePrice', 'OfferedPrice', 'OfferedPricePerKg',
    'RecommendedPrice', 'PolicyMinPrice', 'MinPricePerKg',
    'Discount', 'DiscountPercent', 'DiscountAmount', 'TotalDiscount',
    'LineTotal', 'Subtotal', 'AfterDiscount', 'VatAmount', 'TotalAmount', 'GrandTotal',
    'PriceOverrideReason', 'PaymentTerms', 'CreditDays', 'CostPerKg', 'TotalCost'
  ];
  const out = Object.assign({}, obj);
  blocked.forEach(k => { delete out[k]; });
  return out;
}

function getProductionQueue_(user, params) {
  params = params || {};
  const page = Math.max(1, Number(params.page || 1));
  const pageSize = Number(params.pageSize || APP_CONFIG.DEFAULT_PAGE_SIZE);
  const statusParam = String(params.status || '').trim();
  const q = String(params.search || '').trim().toLowerCase();
  const ver = getProdCacheVersion_();
  const pqCacheKey = 'PROD_PQ_' + ver + '_' + [statusParam, q.slice(0, 32), page, pageSize].join('|');
  if (!params.force) {
    try {
      const cached = CacheService.getScriptCache().get(pqCacheKey);
      if (cached) return Object.assign(JSON.parse(cached), { cached: true });
    } catch (e) {}
  }

  const allJobs = readSheetObjects_('ProductionJobs');
  const closedTotal = allJobs.filter(j => String(j.JobStatus || '') === 'Closed').length;
  const openTotal = allJobs.filter(j => {
    const st = String(j.JobStatus || '');
    return st !== 'Closed' && st !== 'Cancelled' && st !== 'Canceled';
  }).length;
  const summaryCounts = {
    all: allJobs.length,
    open: openTotal,
    closed: closedTotal
  };

  // 1. Filter by status FIRST
  let jobs = allJobs.slice();
  if (statusParam && statusParam.toUpperCase() !== 'ALL') {
    const up = statusParam.toUpperCase();
    if (up === 'CLOSED') {
      jobs = jobs.filter(j => String(j.JobStatus || '') === 'Closed');
    } else if (up === 'OPEN') {
      jobs = jobs.filter(j => {
        const st = String(j.JobStatus || '');
        return st !== 'Closed' && st !== 'Cancelled' && st !== 'Canceled';
      });
    } else {
      jobs = jobs.filter(j => String(j.JobStatus || '') === statusParam);
    }
  }

  // 2. Filter by search query
  if (q) {
    jobs = jobs.filter(j =>
      String(j.JOBNumber || '').toLowerCase().includes(q) ||
      String(j.SONumber || '').toLowerCase().includes(q) ||
      String(j.CustomerName || '').toLowerCase().includes(q) ||
      String(j.ItemCode || '').toLowerCase().includes(q) ||
      String(j.ItemName || '').toLowerCase().includes(q) ||
      String(j.Specification || '').toLowerCase().includes(q)
    );
  }

  // 3. Sort ALL filtered results BEFORE pagination (CreatedAt desc, tie-break JOBNumber desc)
  jobs.sort(compareJobNewestFirst_);

  const start = (page - 1) * pageSize;
  const pageSlice = jobs.slice(start, start + pageSize);

  // 4. Compute ProducedQty strictly from active FinishedLots grouped by JobID (never double-counted)
  const producedByJobId = computeProducedRollsByJobFromLots_(readSheetObjects_('FinishedLots'));
  const actualByJobId = {};
  try {
    readSheetObjects_('ProductionEntries').forEach(e => {
      const st = String(e.Status || '').toUpperCase();
      if (st === 'CANCELLED' || st === 'CANCELED' || st === 'REJECTED') return;
      const jid = String(e.JobID || '').trim();
      if (!jid) return;
      if (!actualByJobId[jid]) actualByJobId[jid] = { machines: [], shifts: [] };
      const mc = String(e.MachineCode || '').trim();
      const sh = String(e.Shift || e.ShiftCode || '').trim();
      if (mc && actualByJobId[jid].machines.indexOf(mc) < 0) actualByJobId[jid].machines.push(mc);
      if (sh && actualByJobId[jid].shifts.indexOf(sh) < 0) actualByJobId[jid].shifts.push(sh);
    });
  } catch (eIgnoreAct) {}

  const itemById = {}, itemByCode = {};
  try {
    readCachedMasterSheet_('ItemDetails', 180).forEach(it => {
      if (it.ItemID) itemById[String(it.ItemID).trim()] = it;
      if (it.ItemCode && !itemByCode[String(it.ItemCode).trim()]) itemByCode[String(it.ItemCode).trim()] = it;
    });
  } catch (eIgnoreItemPq) {}

  const soItemById = {};
  const soLineCountBySoId = {};
  try {
    readSheetObjects_('SalesOrderItems').forEach(li => {
      if (li.SOItemID) soItemById[String(li.SOItemID).trim()] = li;
      const sid = String(li.SOID || '').trim();
      if (sid) soLineCountBySoId[sid] = (soLineCountBySoId[sid] || 0) + 1;
    });
  } catch (eIgnoreSoi) {}

  const items = pageSlice.map(j => {
    const clean = stripPricingFields_(j);
    delete clean._rowIndex;
    const targetQty = Number(clean.TargetQuantity || 0);
    const producedQty = producedByJobId[String(clean.JobID || '').trim()] || 0;
    const soLine = soItemById[String(clean.SOItemID || '').trim()] || {};
    const it = itemById[String(clean.ItemID || soLine.ItemID || '').trim()] || itemByCode[String(clean.ItemCode || '').trim()] || {};
    const netFilmKg = Number(clean.NetFilmWeightKg || soLine.NetFilmWeightKg || it.NetFilmWeightKg || 0);
    const coreKg = Number(clean.CoreWeightKg || soLine.CoreWeightKg || it.CoreWeightKg || 0);
    const grossKg = Number(clean.GrossWeightKg || soLine.GrossWeightKg || it.GrossWeightKg || (netFilmKg + coreKg));
    clean.SOLineNo = clean.SOLineNo || soLine.LineNo || '';
    clean.SOTotalLines = soLineCountBySoId[String(clean.SOID || soLine.SOID || '').trim()] || 1;
    clean.Specification = clean.Specification || soLine.Specification || it.Specification || '';
    clean.ProductionNote = clean.ProductionNote || soLine.ProductionNote || soLine.LineNote || it.ProductionNote || '';
    clean.Micron = clean.Micron || soLine.Micron || it.Micron || '';
    clean.WidthMm = clean.WidthMm || soLine.WidthMm || it.WidthMm || '';
    clean.LengthM = clean.LengthM || soLine.LengthM || it.LengthM || '';
    clean.ProducedQty = producedQty;
    clean.RemainingQty = Math.max(0, targetQty - producedQty);
    clean.OverProducedQty = Math.max(0, producedQty - targetQty);
    clean.NetFilmWeightKg = Number(netFilmKg.toFixed(3));
    clean.CoreWeightKg = Number(coreKg.toFixed(3));
    clean.GrossWeightKg = Number(grossKg.toFixed(3));
    const actLive = actualByJobId[String(clean.JobID || '').trim()];
    clean.ActualMachineCode = String(clean.ActualMachineCode || (actLive ? actLive.machines.join(', ') : '') || '').trim();
    clean.ActualShiftCode = String(clean.ActualShiftCode || (actLive ? actLive.shifts.join(', ') : '') || '').trim();
    return clean;
  });

  const result = {
    items: items,
    total: jobs.length,
    page: page,
    pageSize: pageSize,
    summaryCounts: summaryCounts
  };
  try {
    const raw = JSON.stringify(result);
    if (raw.length < 90000) CacheService.getScriptCache().put(pqCacheKey, raw, 45);
  } catch (e) {}
  return result;
}

function createJobFromSO_(user, payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const effectiveReqId = String((payload && payload._requestId) || requestId || '').trim();
    const allJobs = readSheetObjects_('ProductionJobs', true);
    if (effectiveReqId) {
      const dup = allJobs.find(j => String(j.RequestID || '').trim() === effectiveReqId);
      if (dup) {
        return { jobId: dup.JobID, jobNumber: dup.JOBNumber, _idempotentReplay: true };
      }
    }

    const soItems = readSheetObjects_('SalesOrderItems', true);
    const line = soItems.find(l => String(l.SOItemID) === String(payload.soItemId));
    if (!line) throwAppError_('NOT_FOUND', 'ไม่พบรายการสินค้าใน SO');
    if (String(line.LineStatus || '').toUpperCase() === 'CANCELLED') {
      throwAppError_('LINE_CANCELLED', 'รายการสินค้านี้ถูกยกเลิกแล้ว ไม่สามารถเปิด JOB ได้');
    }

    const orders = readSheetObjects_('SalesOrders', true);
    const so = orders.find(s => String(s.SOID) === String(line.SOID));
    if (!so || String(so.ApprovalStatus) !== 'APPROVED') {
      throwAppError_('SO_NOT_APPROVED', 'SO นี้ยังไม่ได้รับการอนุมัติ ไม่สามารถเปิด JOB ได้');
    }

    const orderQty = Number(line.Quantity || 0);
    const cancelledQty = Math.max(0, Number(line.CancelledQuantity || 0));
    const netOrderQty = Math.max(0, orderQty - cancelledQty);
    const plannedMap = computePlannedQtyBySoItem_(allJobs);
    const alreadyPlanned = plannedMap[String(line.SOItemID).trim()] || 0;
    const remainingQty = Math.max(0, netOrderQty - alreadyPlanned);

    if (String(so.ProductionStatus || '').toUpperCase() === 'CANCELLED' || String(so.ProductionStatus || '').toUpperCase() === 'CANCELED') {
      throwAppError_('SO_CANCELLED', 'SO นี้ถูกยกเลิกแล้ว ไม่สามารถเปิด JOB ได้');
    }

    const plannedQty = Number(payload.plannedQty !== undefined && payload.plannedQty !== '' ? payload.plannedQty : remainingQty);
    if (!Number.isFinite(plannedQty) || !Number.isInteger(plannedQty) || plannedQty <= 0) {
      throwAppError_('INVALID_QTY', 'จำนวนสั่งผลิตต้องเป็นจำนวนเต็มที่มากกว่า 0');
    }
    if (plannedQty > remainingQty) {
      throwAppError_('EXCEEDS_REMAINING_QTY', `จำนวนสั่งผลิต (${plannedQty}) เกินยอดคงเหลือของรายการนี้ (สั่งสุทธิ ${netOrderQty}, เปิด JOB ไปแล้ว ${alreadyPlanned}, คงเหลือ ${remainingQty})`);
    }

    let itemMaster = {};
    try {
      const itemsM = readCachedMasterSheet_('ItemDetails', 180);
      itemMaster = itemsM.find(it => (line.ItemID && String(it.ItemID) === String(line.ItemID)) || (line.ItemCode && String(it.ItemCode) === String(line.ItemCode))) || {};
    } catch (eIgnoreIm) {}

    const jobNumber = nextSequence_('JOB');
    const jobId = generateUuid_('JOB');
    const now = nowIso_();
    const netPerRoll = Number(line.NetFilmWeightKg || itemMaster.NetFilmWeightKg || 0);
    const corePerRoll = Number(line.CoreWeightKg || itemMaster.CoreWeightKg || 0);
    const grossPerRoll = Number(line.GrossWeightKg || itemMaster.GrossWeightKg || (netPerRoll + corePerRoll));
    const targetWeight = Number((plannedQty * grossPerRoll).toFixed(2));
    const rollsPerCarton = Math.max(1, Number(line.RollsPerPackage || itemMaster.RollsPerCarton || 1));
    const targetCartons = Math.ceil(plannedQty / rollsPerCarton);
    const prodRoute = String(payload.productionRoute || 'BLOW_AND_REWIND').trim().toUpperCase() === 'DIRECT_BLOW' ? 'DIRECT_BLOW' : 'BLOW_AND_REWIND';
    const directBlowFormula = prodRoute === 'DIRECT_BLOW' ? String(payload.directBlowFormula || 'STANDARD').trim().toUpperCase() : '';
    const directBlowCoreInch = prodRoute === 'DIRECT_BLOW' ? String(payload.directBlowCoreInch || '3').trim() : '';
    const prodNote = (payload.productionNote !== undefined)
      ? String(payload.productionNote || '').trim()
      : String(line.ProductionNote || line.LineNote || itemMaster.ProductionNote || itemMaster.ProductionRemark || so.Notes || so.Note || '').trim();

    ensureSheetColumns_('ProductionJobs', ['SOLineNo', 'ProductionNote', 'CustomerID', 'ItemID', 'CoreCode', 'Micron', 'WidthMm', 'LengthM', 'ActualMachineCode', 'ActualShiftCode', 'ProductionRoute', 'DirectBlowFormula', 'DirectBlowCoreInch']);
    const canonicalCoreSpec = resolveCanonicalCoreSpec_(
      line.CoreCode || itemMaster.CoreCode || '',
      corePerRoll,
      line.ProductType || itemMaster.ProductType,
      line.ItemCode || itemMaster.ItemCode,
      line.CoreSKU || itemMaster.CoreSKU
    );
    const jobBoxCode = line.BoxCode || itemMaster.BoxCode || '';
    const jobCoreCode = canonicalCoreSpec.coreCode;
    const jobCapCode = line.CapCode || itemMaster.CapCode || '';

    appendRowObject_('ProductionJobs', {
      JobID: jobId,
      JOBNumber: jobNumber,
      JobDate: todayStr_(),
      SOID: so.SOID,
      SONumber: so.SONumber,
      SOLineNo: line.LineNo || '',
      CustomerID: so.CustomerID || '',
      CustomerCode: so.CustomerCode,
      CustomerName: so.CustomerName,
      ItemID: line.ItemID || itemMaster.ItemID || '',
      ItemCode: line.ItemCode,
      ItemName: line.ItemName,
      Specification: line.Specification || itemMaster.Specification || '',
      ProductionNote: prodNote,
      Micron: line.Micron || itemMaster.Micron || '',
      WidthMm: line.WidthMm || itemMaster.WidthMm || '',
      LengthM: line.LengthM || itemMaster.LengthM || '',
      TargetQuantity: plannedQty,
      TargetWeightKg: targetWeight,
      TargetCartons: targetCartons,
      PlannedMachineCode: String(payload.machineCode || '').trim(),
      PlannedShiftCode: String(payload.shiftCode || '').trim(),
      ActualMachineCode: '',
      ActualShiftCode: '',
      PlannedStartDate: payload.plannedDate || todayStr_(),
      DueDate: line.DeliveryDate || so.DeliveryDate || '',
      MaterialReadinessStatus: 'READY',
      JobStatus: 'Planned',
      BarcodeText: jobNumber,
      RequestID: effectiveReqId || requestId,
      CreatedAt: now,
      CreatedBy: user.Username,
      UpdatedAt: now,
      UpdatedBy: user.Username,
      SOItemID: line.SOItemID,
      ProductionRoute: prodRoute,
      DirectBlowFormula: directBlowFormula,
      DirectBlowCoreInch: directBlowCoreInch,
      NetFilmWeightKg: Number(netPerRoll.toFixed(4)),
      CoreWeightKg: Number(corePerRoll.toFixed(4)),
      GrossWeightKg: Number(grossPerRoll.toFixed(4)),
      RollsPerCarton: rollsPerCarton,
      PackagingUnit: line.PackagingUnit || itemMaster.PackagingUnit || 'ม้วน',
      BoxCode: jobBoxCode,
      CoreCode: jobCoreCode,
      Barcode: line.Barcode || itemMaster.Barcode || ''
    });

    try {
      if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendJobOpened === 'function') {
        JSV_NOTIFY.sendJobOpened({
          jobNumber: jobNumber,
          soNumber: so.SONumber,
          customerName: so.CustomerName,
          itemCode: line.ItemCode,
          itemName: line.ItemName,
          targetQuantity: plannedQty,
          unit: line.PackagingUnit || itemMaster.PackagingUnit || 'ม้วน',
          targetCartons: targetCartons,
          targetWeightKg: targetWeight,
          productionRoute: prodRoute,
          machineCode: String(payload.machineCode || '').trim(),
          shiftCode: String(payload.shiftCode || '').trim(),
          dueDate: line.DeliveryDate || so.DeliveryDate || '',
          productionNote: prodNote,
          createdBy: user.Username
        });
      }
    } catch (_) {}

    // Trigger Warehouse (IMS) live packaging stock check (BOX / CORE / CAP) + Telegram Warehouse alert
    try {
      const propsJ = PropertiesService.getScriptProperties();
      const imsUrlJ = propsJ.getProperty('IMS_WEBAPP_URL') || APP_CONFIG.DEFAULT_IMS_URL || 'internal://ims';
      const secretJ = propsJ.getProperty('BRIDGE_SHARED_SECRET') || propsJ.getProperty('IMS_SHARED_SECRET') || APP_CONFIG.DEFAULT_SHARED_SECRET || 'internal-bridge';
      if (imsUrlJ && secretJ) {
        UrlFetchApp.fetch(imsUrlJ, {
          method: 'post',
          contentType: 'application/json',
          muteHttpExceptions: true,
          payload: JSON.stringify({
            action: 'checkJobPackagingAndAlert',
            secret: secretJ,
            requestId: 'PKGCHK-' + jobNumber + '-' + Date.now(),
            jobNumber: jobNumber,
            soNumber: so.SONumber,
            customerName: so.CustomerName,
            itemCode: line.ItemCode,
            itemName: line.ItemName,
            targetQty: plannedQty,
            cartonsQty: targetCartons,
            boxCode: jobBoxCode,
            coreCode: jobCoreCode,
            capCode: jobCapCode,
            boxSku: line.BoxSKU || itemMaster.BoxSKU || '',
            coreSku: line.CoreSKU || itemMaster.CoreSKU || '',
            coreWeightKg: Number(corePerRoll.toFixed(4)),
            dueDate: line.DeliveryDate || so.DeliveryDate || ''
          })
        });
      }
    } catch (_) {}

    const newRemForLine = Math.max(0, remainingQty - plannedQty);
    updateRowObjectByKey_('SalesOrderItems', 'SOItemID', line.SOItemID, {
      LineProductionStatus: newRemForLine === 0 ? 'PLANNED' : 'PARTIAL_PLANNED',
      UpdatedAt: now,
      UpdatedBy: user.Username
    });

    const soSiblingLines = soItems.filter(l => String(l.SOID) === String(so.SOID) && String(l.LineStatus || '').toUpperCase() !== 'CANCELLED');
    const allLinesFullyPlanned = soSiblingLines.every(l => {
      const lNet = Math.max(0, Number(l.Quantity || 0) - Math.max(0, Number(l.CancelledQuantity || 0)));
      const lPl = (plannedMap[String(l.SOItemID).trim()] || 0) + (String(l.SOItemID) === String(line.SOItemID) ? plannedQty : 0);
      return lPl >= lNet;
    });
    updateRowObjectByKey_('SalesOrders', 'SOID', so.SOID, {
      ProductionStatus: allLinesFullyPlanned ? 'PLANNED' : 'PARTIAL_PLANNED',
      UpdatedAt: now,
      UpdatedBy: user.Username
    });
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'PLANNING', 'CREATE_JOB', 'ProductionJobs', jobId, '', 'เปิด ' + jobNumber + ' (' + plannedQty + ') จาก ' + so.SONumber + ' บรรทัด ' + (line.LineNo || '-') + ' [' + line.SOItemID + ']');
    return { jobId: jobId, jobNumber: jobNumber, remainingQty: newRemForLine };
  } finally {
    lock.releaseLock();
  }
}

function updateJobPlan_(user, payload, requestId) {
  const jobId = String(payload.jobId || '');
  const reason = String(payload.reason || '').trim();
  if (!reason) throwAppError_('REASON_REQUIRED', 'กรุณาระบุเหตุผลการเปลี่ยนเครื่องจักรหรือเลื่อนแผน');
  const jobs = readSheetObjects_('ProductionJobs');
  const job = jobs.find(j => String(j.JobID) === jobId);
  if (!job) throwAppError_('NOT_FOUND', 'ไม่พบใบสั่งผลิต');
  if (String(job.JobStatus) === 'Closed') throwAppError_('JOB_CLOSED', 'JOB ปิดแล้ว ต้องให้ผู้จัดการฝ่ายผลิตเปิดชั่วคราวก่อน');

  const now = nowIso_();
  const patch = {
    PlannedMachineCode: payload.machineCode || job.PlannedMachineCode,
    PlannedShiftCode: payload.shiftCode || job.PlannedShiftCode,
    PlannedStartDate: payload.plannedDate || job.PlannedStartDate,
    UpdatedAt: now,
    UpdatedBy: user.Username
  };
  if (payload.productionNote !== undefined) patch.ProductionNote = String(payload.productionNote || '').trim();
  updateRowObjectByKey_('ProductionJobs', 'JobID', jobId, patch);
  writeAudit_(user.Username, user.RoleCode, 'PLANNING', 'UPDATE_JOB_PLAN', 'ProductionJobs', jobId, reason, 'ปรับแผน JOB ' + job.JOBNumber);
  invalidateProdCacheVersion_();
  return { jobId: jobId };
}

function closeJob_(user, payload, requestId) {
  const jobId = String(payload.jobId || '');
  const reason = String(payload.reason || '').trim();
  const jobs = readSheetObjects_('ProductionJobs');
  const job = jobs.find(j => String(j.JobID) === jobId);
  if (!job) throwAppError_('NOT_FOUND', 'ไม่พบ JOB');
  const now = nowIso_();
  updateRowObjectByKey_('ProductionJobs', 'JobID', jobId, {
    JobStatus: 'Closed',
    UpdatedAt: now,
    UpdatedBy: user.Username
  });
  writeAudit_(user.Username, user.RoleCode, 'PRODUCTION', 'CLOSE_JOB', 'ProductionJobs', jobId, reason || 'ปิดงานตามขั้นตอน', 'ปิด JOB ' + job.JOBNumber);
  invalidateProdCacheVersion_();
  return { jobId: jobId, status: 'Closed' };
}

function requestOrApproveJobReopen_(user, payload, requestId) {
  const jobId = String(payload.jobId || '').trim();
  const reason = String(payload.reason || '').trim();
  const mode = String(payload.mode || '').toUpperCase();
  const rawDec = String(payload.decision || 'APPROVED').toUpperCase();
  const decision = (rawDec === 'REJECT' || rawDec === 'REJECTED') ? 'REJECTED' : 'APPROVED';
  if (!jobId) throwAppError_('INVALID_JOB', 'กรุณาระบุ JobID');
  const job = readSheetObjects_('ProductionJobs', true).find(j => String(j.JobID) === jobId);
  if (!job) throwAppError_('NOT_FOUND', 'ไม่พบใบสั่งผลิต');
  const now = nowIso_();
  const isApprover = ['ADMIN', 'PROD_MGR', 'EXECUTIVE'].indexOf(String(user.RoleCode || '').toUpperCase()) >= 0;

  if (mode === 'APPROVE' || isApprover) {
    if (!isApprover) throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์อนุมัติหรือไม่อนุมัติการเปิด JOB ซ้ำ');
    if (decision === 'REJECTED') {
      if (!reason) throwAppError_('REASON_REQUIRED', 'กรุณาระบุเหตุผลที่ไม่อนุมัติการเปิด JOB ซ้ำ');
      writeAudit_(user.Username, user.RoleCode, 'PRODUCTION', 'REJECT_REOPEN_JOB', 'ProductionJobs', jobId, reason, 'ไม่อนุมัติเปิด JOB ซ้ำ ' + job.JOBNumber);
      return { jobId: jobId, status: 'Rejected', jobStatus: job.JobStatus };
    }
    if (String(job.JobStatus) === 'Reopened') {
      throwAppError_('ALREADY_DECIDED', 'JOB นี้ถูกเปิดชั่วคราวไปแล้ว');
    }
    updateRowObjectByKey_('ProductionJobs', 'JobID', jobId, {
      JobStatus: 'Reopened',
      UpdatedAt: now,
      UpdatedBy: user.Username
    });
    writeAudit_(user.Username, user.RoleCode, 'PRODUCTION', 'REOPEN_JOB', 'ProductionJobs', jobId, reason || 'อนุมัติเปิด JOB ชั่วคราว', 'อนุมัติเปิด JOB ชั่วคราว ' + job.JOBNumber);
    invalidateProdCacheVersion_();
    return { jobId: jobId, status: 'Reopened' };
  }

  if (!reason) throwAppError_('REASON_REQUIRED', 'กรุณาระบุเหตุผลในการขอเปิด JOB ที่ปิดแล้ว');
  const dupPending = readSheetObjects_('ApprovalRequests', true).find(a =>
    String(a.ResourceID) === jobId && String(a.Action || '').toUpperCase() === 'REOPEN_JOB' && String(a.Status || '').toUpperCase() === 'PENDING'
  );
  if (dupPending) throwAppError_('DUPLICATE_REQUEST', 'มีคำขอเปิด JOB ซ้ำที่รออนุมัติอยู่แล้ว');
  appendRowObject_('ApprovalRequests', {
    ApprovalID: generateUuid_('APR'),
    ResourceType: 'PRODUCTION_JOB',
    ResourceID: jobId,
    Action: 'REOPEN_JOB',
    RequestedBy: user.Username,
    ApproverRole: 'PROD_MGR',
    Status: 'PENDING',
    Reason: reason,
    CreatedAt: now
  });
  try {
    if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendApprovalAlert === 'function') {
      JSV_NOTIFY.sendApprovalAlert({
        category: 'REOPEN_JOB',
        docNumber: job.JOBNumber || jobId,
        resourceId: jobId,
        customerName: job.CustomerName || '',
        summary: (job.ItemCode || '') + ' ' + (job.ItemName || ''),
        reason: reason,
        requestedBy: user.Username
      });
    }
  } catch (_) {}
  return { jobId: jobId, status: 'Reopen Pending' };
}

function getPrintableJob_(params) {
  const rawJob = readSheetObjects_('ProductionJobs').find(j => String(j.JobID) === String(params.jobId) || String(j.JOBNumber) === String(params.jobNumber));
  if (!rawJob) throwAppError_('NOT_FOUND', 'ไม่พบข้อมูล JOB สำหรับพิมพ์');
  const job = stripPricingFields_(rawJob);
  delete job._rowIndex;
  const soLine = job.SOItemID
    ? (readSheetObjects_('SalesOrderItems').find(l => String(l.SOItemID) === String(job.SOItemID)) || {})
    : {};
  const it = readCachedMasterSheet_('ItemDetails', 180).find(i =>
    (job.ItemID && String(i.ItemID) === String(job.ItemID)) ||
    (soLine.ItemID && String(i.ItemID) === String(soLine.ItemID)) ||
    (job.ItemCode && String(i.ItemCode) === String(job.ItemCode))
  ) || {};
  const allSoLines = job.SOID
    ? readSheetObjects_('SalesOrderItems').filter(l => String(l.SOID) === String(job.SOID))
    : [];
  job.SOLineNo = job.SOLineNo || soLine.LineNo || '';
  job.SOTotalLines = allSoLines.length || 1;
  job.Specification = job.Specification || soLine.Specification || it.Specification || '';
  job.ProductionNote = job.ProductionNote || soLine.ProductionNote || soLine.LineNote || it.ProductionNote || '';
  job.Micron = job.Micron || soLine.Micron || it.Micron || '';
  job.WidthMm = job.WidthMm || soLine.WidthMm || it.WidthMm || '';
  job.LengthM = job.LengthM || soLine.LengthM || it.LengthM || '';
  job.BoxCode = job.BoxCode || soLine.BoxCode || it.BoxCode || '';
  job.RollsPerCarton = Number(job.RollsPerCarton || soLine.RollsPerPackage || it.RollsPerCarton || 6);
  job.NetFilmWeightKg = Number(job.NetFilmWeightKg || soLine.NetFilmWeightKg || it.NetFilmWeightKg || 0);
  job.CoreWeightKg = Number(job.CoreWeightKg || soLine.CoreWeightKg || it.CoreWeightKg || 0);
  job.GrossWeightKg = Number(job.GrossWeightKg || soLine.GrossWeightKg || it.GrossWeightKg || (job.NetFilmWeightKg + job.CoreWeightKg) || 0);
  const normJobCore = resolveCanonicalCoreSpec_(job.CoreCode || soLine.CoreCode || it.CoreCode || '', job.CoreWeightKg, job.ProductType || soLine.ProductType || it.ProductType, job.ItemCode || soLine.ItemCode || it.ItemCode, job.CoreSKU || soLine.CoreSKU || it.CoreSKU);
  job.CoreCode = normJobCore.coreCode;
  if (normJobCore.coreSku) job.CoreSKU = normJobCore.coreSku;
  const lots = readSheetObjects_('FinishedLots').filter(l => String(l.JobID) === String(job.JobID) && isFinishedLotActiveStatus_(l.Status));
  const activeLotSet = {};
  lots.forEach(l => { activeLotSet[String(l.LOTNo || '').trim()] = l; });
  const entries = readSheetObjects_('ProductionEntries').filter(e =>
    String(e.JobID) === String(job.JobID) &&
    Number(e.GoodQty || e.GoodRolls || 0) > 0 &&
    (!e.LOTNo || activeLotSet[String(e.LOTNo).trim()] !== undefined || isFinishedLotActiveStatus_(e.Status || 'READY_FOR_TRANSFER'))
  );
  const shifts = readCachedMasterSheet_('ShiftMaster', 300);
  const shiftMap = {};
  shifts.forEach(s => { shiftMap[String(s.ShiftCode || '').toUpperCase()] = s.ShiftName || s.ShiftCode; });

  const liveMachines = [], liveShifts = [];
  entries.forEach(e => {
    const mc = String(e.MachineCode || '').trim();
    const sh = String(e.Shift || e.ShiftCode || '').trim();
    if (mc && liveMachines.indexOf(mc) < 0) liveMachines.push(mc);
    if (sh && liveShifts.indexOf(sh) < 0) liveShifts.push(sh);
  });
  job.ActualMachineCode = String(job.ActualMachineCode || liveMachines.join(', ') || '').trim();
  job.ActualShiftCode = String(job.ActualShiftCode || liveShifts.join(', ') || '').trim();

  // Build production runs (shift + LOT) for A5 Pallet Tag allocation
  let productionRuns = [];
  if (entries.length > 0) {
    productionRuns = entries.map((e, idx) => {
      const lotObj = activeLotSet[String(e.LOTNo || '').trim()] || {};
      const shCode = String(e.Shift || e.ShiftCode || job.ActualShiftCode || job.PlannedShiftCode || '-').trim();
      const goodR = Number(e.GoodQty || e.GoodRolls || 0);
      return {
        runKey: String(e.EntryID || ('ENT-' + (idx + 1))),
        entryId: String(e.EntryID || ''),
        lotNo: String(e.LOTNo || lotObj.LOTNo || '-').trim(),
        productionDate: String(e.ProductionDate || e.EnteredAt || job.JobDate || '').slice(0, 10),
        shiftCode: shCode,
        shiftName: shiftMap[shCode.toUpperCase()] || shCode,
        machineCode: String(e.MachineCode || job.ActualMachineCode || job.PlannedMachineCode || '-'),
        goodRolls: goodR,
        weightKg: Number(e.ActualWeightKG || e.GoodWeightKg || lotObj.WeightKG || (goodR * job.GrossWeightKg) || 0)
      };
    });
  } else if (lots.length > 0) {
    productionRuns = lots.map((l, idx) => {
      const shCode = String(job.ActualShiftCode || job.PlannedShiftCode || '-').trim();
      return {
        runKey: String(l.FinishedLotID || ('LOT-' + (idx + 1))),
        entryId: '',
        lotNo: String(l.LOTNo || '-').trim(),
        productionDate: String(l.CreatedAt || job.JobDate || '').slice(0, 10),
        shiftCode: shCode,
        shiftName: shiftMap[shCode.toUpperCase()] || shCode,
        machineCode: String(job.ActualMachineCode || job.PlannedMachineCode || '-'),
        goodRolls: Number(l.GoodRolls || 0),
        weightKg: Number(l.WeightKG || 0)
      };
    });
  }
  return { job: job, finishedLots: lots, productionRuns: productionRuns };
}

function syncJobActualMachineShift_(jobIdOrNo, opts) {
  opts = opts || {};
  const key = String(jobIdOrNo || '').trim();
  if (!key) return null;
  const jobs = readSheetObjects_('ProductionJobs', true);
  const job = jobs.find(j => String(j.JobID || '').trim() === key || String(j.JOBNumber || '').trim().toUpperCase() === key.toUpperCase());
  if (!job) return null;
  ensureSheetColumns_('ProductionJobs', ['ActualMachineCode', 'ActualShiftCode']);

  const machines = [];
  const shifts = [];
  readSheetObjects_('ProductionEntries', true).forEach(e => {
    const st = String(e.Status || '').toUpperCase();
    if (st === 'CANCELLED' || st === 'CANCELED' || st === 'REJECTED') return;
    if (String(e.JobID || '').trim() !== String(job.JobID || '').trim()) return;
    const mc = String(e.MachineCode || '').trim();
    const sh = String(e.Shift || e.ShiftCode || '').trim();
    if (mc && machines.indexOf(mc) < 0) machines.push(mc);
    if (sh && shifts.indexOf(sh) < 0) shifts.push(sh);
  });

  // Fallback to JumboProduction linked to this JOBNumber when rewind has not run yet
  if (!machines.length && !shifts.length && job.JOBNumber) {
    const jNoUp = String(job.JOBNumber).trim().toUpperCase();
    readSheetObjects_('JumboProduction', true).forEach(jp => {
      if (String(jp.JOBNumber || '').trim().toUpperCase() !== jNoUp) return;
      const mc = String(jp.MachineCode || '').trim();
      const sh = String(jp.ShiftCode || jp.Shift || '').trim();
      if (mc && machines.indexOf(mc) < 0) machines.push(mc);
      if (sh && shifts.indexOf(sh) < 0) shifts.push(sh);
    });
  }

  const patch = {
    ActualMachineCode: machines.join(', '),
    ActualShiftCode: shifts.join(', '),
    UpdatedAt: opts.now || nowIso_()
  };
  if (opts.markInProgress && (String(job.JobStatus) === 'Planned' || String(job.JobStatus) === 'Draft')) {
    patch.JobStatus = 'In Progress';
  }
  updateRowObjectByKey_('ProductionJobs', 'JobID', job.JobID, patch);
  return patch;
}

// ============================================================================
// [ZONE: JUMBO & REWIND / FINISHED GOODS]
// ============================================================================

function getJumboRuns_(params) {
  let runs = readSheetObjects_('JumboProduction');
  runs.sort((a, b) => String(b.ProductionDate || '').localeCompare(String(a.ProductionDate || '')));
  const page = Math.max(1, Number(params.page || 1));
  const pageSize = Number(params.pageSize || APP_CONFIG.DEFAULT_PAGE_SIZE);
  const start = (page - 1) * pageSize;
  return { items: runs.slice(start, start + pageSize), total: runs.length, page: page, pageSize: pageSize };
}

function createJumboRun_(user, payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const actualWeight = Number(payload.actualWeightKg || 0);
    if (actualWeight <= 0) throwAppError_('INVALID_WEIGHT', 'น้ำหนักม้วน Jumbo ต้องมากกว่า 0');
    const jumboLot = String(payload.jumboLot || '').trim() || nextSequence_('JMB');
    const jumboId = generateUuid_('JMB');
    const now = nowIso_();

    appendRowObject_('JumboProduction', {
      JumboID: jumboId,
      JumboLOT: jumboLot,
      JOBNumber: payload.jobNumber || '',
      SONumber: payload.soNumber || '',
      Specification: payload.specification || '',
      MachineCode: payload.machineCode || 'XHD-1',
      ShiftCode: payload.shiftCode || 'SHIFT-A',
      OperatorName: payload.operatorName || user.FullName,
      ActualWeightKg: actualWeight,
      ScrapWeightKg: Number(payload.scrapWeightKg || 0),
      RewindUsedWeightKg: 0,
      RemainingWeightKg: actualWeight,
      RewindStatus: payload.disposition === 'TO_REGRIND' ? 'TO_REGRIND' : 'AVAILABLE',
      ProductionDate: payload.productionDate || todayStr_(),
      QualityStatus: payload.disposition || 'GOOD',
      RequestID: requestId,
      CreatedAt: now,
      CreatedBy: user.Username,
      UpdatedAt: now,
      UpdatedBy: user.Username,
      ThicknessMicron: Number(payload.micron || 0)
    });

    if (payload.jobNumber) {
      try { syncJobActualMachineShift_(payload.jobNumber, { now: now }); } catch (eSyncJmb) {}
    }
    writeAudit_(user.Username, user.RoleCode, 'JUMBO', 'CREATE_JUMBO', 'JumboProduction', jumboId, '', 'บันทึก Jumbo LOT ' + jumboLot + ' (' + actualWeight + ' กก.)');
    return { jumboId: jumboId, jumboLot: jumboLot };
  } finally {
    lock.releaseLock();
  }
}

function getRewindAndLots_(params) {
  params = params || {};
  const entries = readSheetObjects_('ProductionEntries');
  const lots = readSheetObjects_('FinishedLots');
  const workers = readSheetObjects_('ProductionWorkers');
  const jobsById = {};
  readSheetObjects_('ProductionJobs').forEach(j => {
    if (j.JobID) jobsById[String(j.JobID).trim()] = j;
  });
  const trfState = computeFinishedLotTransferState_(
    lots,
    readSheetObjects_('Transfers'),
    readSheetObjects_('TransferLines'),
    readSheetObjects_('TransferReceiptsMirror')
  );
  entries.sort((a, b) => String(b.EnteredAt || '').localeCompare(String(a.EnteredAt || '')));
  lots.sort((a, b) => String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || '')));

  const page = Math.max(1, Number(params.page || 1));
  const pageSize = Number(params.pageSize || APP_CONFIG.DEFAULT_PAGE_SIZE);
  const start = (page - 1) * pageSize;

  const entryMap = {};
  entries.forEach(e => {
    const k = String(e.JobID || '') + '|' + String(e.LOTNo || '');
    if (!entryMap[k]) entryMap[k] = e;
  });

  const pagedLots = lots.slice(start, start + pageSize).map(l => {
    const ent = entryMap[String(l.JobID || '') + '|' + String(l.LOTNo || '')] || {};
    const jb = jobsById[String(l.JobID || '').trim()] || {};
    const wrks = ent.EntryID ? workers.filter(w => String(w.EntryID) === String(ent.EntryID)).map(w => w.EmployeeName || w.EmployeeID) : [];
    const tInfo = trfState.byLotId[String(l.FinishedLotID || '').trim()] || {};
    const avail = tInfo.availableQty !== undefined ? tInfo.availableQty : Number(l.AvailableForTransferQty || 0);
    const entryType = String(l.EntryType || ent.EntryType || (String(jb.ProductionRoute || '').toUpperCase() === 'DIRECT_BLOW' ? 'DIRECT_BLOW' : 'REWIND_SLIT')).toUpperCase();
    return Object.assign({}, l, {
      EntryID: ent.EntryID || '',
      EntryType: entryType,
      ProductionDate: String(ent.ProductionDate || l.CreatedAt || '').slice(0, 10),
      MachineCode: String(l.MachineCode || ent.MachineCode || jb.ActualMachineCode || jb.PlannedMachineCode || ''),
      Shift: String(l.Shift || ent.Shift || jb.ActualShiftCode || jb.PlannedShiftCode || ''),
      JumboLOT: String(l.JumboLOT || ent.JumboLOT || ''),
      DirectBlowFormula: String(l.DirectBlowFormula || ent.DirectBlowFormula || jb.DirectBlowFormula || ''),
      DirectBlowCoreInch: String(l.DirectBlowCoreInch || ent.DirectBlowCoreInch || jb.DirectBlowCoreInch || ''),
      MixRunRef: String(l.MixRunRef || ent.MixRunRef || ''),
      ScrapWeightKg: Number(l.ScrapWeightKg || ent.ScrapWeightKg || 0),
      CustomerName: String(jb.CustomerName || '-'),
      ItemName: String(jb.ItemName || ''),
      Specification: String(jb.Specification || ''),
      TargetQuantity: Number(jb.TargetQuantity || 0),
      Workers: wrks,
      SkuItemDisplay: formatSkuItemDisplay_(l.SKU, l.ItemCode),
      CommittedTransferQty: Number(tInfo.committedQty || 0),
      ReceivedTransferQty: Number(tInfo.receivedQty || 0),
      AvailableForTransferQty: avail
    });
  });

  return { entries: entries.slice(0, 20), lots: pagedLots, total: lots.length, page: page, pageSize: pageSize };
}

function recordRewind_(user, payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const job = readSheetObjects_('ProductionJobs', true).find(j => String(j.JobID) === String(payload.jobId));
    if (!job) throwAppError_('NOT_FOUND', 'ไม่พบ JOB ที่เลือก');
    if (String(job.JobStatus) === 'Closed') throwAppError_('JOB_CLOSED', 'JOB ปิดแล้ว ไม่สามารถบันทึกผลผลิตเพิ่มได้');

    const explicitLot = String(payload.lotNo || '').trim();
    if (explicitLot) {
      const dupLot = readSheetObjects_('FinishedLots', true).find(l =>
        String(l.JobID) === String(job.JobID) && String(l.LOTNo || '').toUpperCase() === explicitLot.toUpperCase()
      );
      if (dupLot) {
        throwAppError_('DUPLICATE_ENTRY', 'พบ Finished LOT ซ้ำใน JOB นี้: ' + explicitLot + ' กรุณาตรวจสอบหรือใช้เลข LOT ใหม่');
      }
    }

    const rawMode = String(payload.entryMode || '').trim().toUpperCase();
    const isDirectBlow = rawMode === 'DIRECT_BLOW' || (!rawMode && String(job.ProductionRoute || '').toUpperCase() === 'DIRECT_BLOW');
    const entryType = isDirectBlow ? 'DIRECT_BLOW' : 'REWIND_SLIT';
    const directFormula = isDirectBlow ? String(payload.directBlowFormula || job.DirectBlowFormula || 'STANDARD').trim().toUpperCase() : '';
    const directCoreInch = isDirectBlow ? String(payload.directBlowCoreInch || job.DirectBlowCoreInch || '3').trim() : '';
    const mixRunRef = isDirectBlow ? String(payload.mixRunRef || '').trim() : '';

    let jumbo = null;
    const allJumbos = isDirectBlow ? [] : readSheetObjects_('JumboProduction', true);
    let rawSplits = Array.isArray(payload.jumboSplits) ? payload.jumboSplits.filter(s => s && String(s.jumboLot || '').trim() && String(s.jumboLot || '').trim().toUpperCase() !== 'AUTO_FIFO') : [];
    const singleLotRaw = String(payload.jumboLot || '').trim();
    const isAutoFifo = !isDirectBlow && rawSplits.length === 0 && (payload.autoFifo === true || !singleLotRaw || singleLotRaw.toUpperCase() === 'AUTO_FIFO');
    if (!isDirectBlow && !isAutoFifo && rawSplits.length === 0) {
      rawSplits = [{ jumboLot: singleLotRaw, usedKg: 0 }];
    }
    if (!isDirectBlow && !isAutoFifo) {
      jumbo = allJumbos.find(j => String(j.JumboLOT) === String(rawSplits[0].jumboLot));
      if (!jumbo) throwAppError_('JUMBO_NOT_FOUND', 'ไม่พบ Jumbo LOT: ' + rawSplits[0].jumboLot);
    }

    const rawGood = Number(payload.goodRolls || 0);
    const rawOff = Number(payload.offGradeRolls || 0);
    if (!Number.isFinite(rawGood) || rawGood < 0 || !Number.isInteger(rawGood)) {
      throwAppError_('INVALID_QTY', 'จำนวนม้วนดีต้องเป็นจำนวนเต็มที่ไม่ติดลบ');
    }
    if (!Number.isFinite(rawOff) || rawOff < 0 || !Number.isInteger(rawOff)) {
      throwAppError_('INVALID_QTY', 'จำนวนม้วนเสีย/Off-grade ต้องเป็นจำนวนเต็มที่ไม่ติดลบ');
    }
    const goodRolls = rawGood;
    const offGradeRolls = rawOff;
    const goodAvgKg = Number(payload.goodAvgWeightKg || job.GrossWeightKg || 0);
    const offAvgKg = Number(payload.offGradeAvgWeightKg || goodAvgKg);
    const totalFilmKg = payload.filmWeightKg !== undefined && payload.filmWeightKg !== ''
      ? Number(payload.filmWeightKg)
      : (goodRolls * goodAvgKg + offGradeRolls * offAvgKg);
    const scrapKg = Number(payload.scrapWeightKg || 0);
    if (!Number.isFinite(totalFilmKg) || totalFilmKg < 0) {
      throwAppError_('INVALID_WEIGHT', 'น้ำหนักฟิล์มต้องเป็นตัวเลขที่ไม่ติดลบ');
    }
    if (!Number.isFinite(scrapKg) || scrapKg < 0) {
      throwAppError_('INVALID_WEIGHT', 'น้ำหนักเศษ (Scrap) ต้องเป็นตัวเลขที่ไม่ติดลบ');
    }
    const totalUsedJumbo = totalFilmKg + scrapKg;
    if (goodRolls + offGradeRolls <= 0 && totalUsedJumbo <= 0) {
      throwAppError_('INVALID_QTY', 'กรุณาระบุจำนวนม้วนหรือน้ำหนักผลิตจริง');
    }
    if (!isDirectBlow && totalUsedJumbo <= 0) throwAppError_('INVALID_QTY', 'น้ำหนักรวมที่ใช้จาก Jumbo ต้องมากกว่า 0 กก.');

    const prodDate = String(payload.productionDate || todayStr_()).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(prodDate) || isNaN(new Date(prodDate + 'T00:00:00Z').getTime())) {
      throwAppError_('INVALID_DATE', 'รูปแบบวันที่ผลิตไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)');
    }

    let remJumbo = 0;
    const resolvedSplits = [];
    const parseMicronVal_ = (val, text) => {
      const n = Number(val || 0);
      if (Number.isFinite(n) && n > 0) return n;
      const m = String(text || '').match(/(\d+(?:\.\d+)?)\s*(?:MC|ไมครอน|MICRONS?|MIC|µM|UM)/i);
      return m ? Number(m[1]) : 0;
    };
    const jobMc = parseMicronVal_(job.Micron || job.ThicknessMicron, (job.ItemName || '') + ' ' + (job.Specification || '') + ' ' + (job.ItemCode || ''));
    let micronOverrideNote = '';

    if (!isDirectBlow && isAutoFifo) {
      // Auto-FIFO: strictly match job micron (MC) and deduct oldest available Jumbo LOTs continuously
      const candidates = allJumbos.filter(j => {
        const rem = Number(j.RemainingWeightKg || 0);
        if (rem <= 0.01) return false;
        if (String(j.RewindStatus || '').toUpperCase() === 'TO_REGRIND') return false;
        if (String(j.Status || '').toUpperCase() === 'CANCELLED') return false;
        if (jobMc > 0) {
          const jMc = parseMicronVal_(j.ThicknessMicron || j.Micron, (j.SpecName || '') + ' ' + (j.FilmSpec || '') + ' ' + (j.JumboSpecCode || ''));
          if (jMc <= 0 || Math.abs(jMc - jobMc) > 0.5) return false;
        }
        return true;
      }).sort((a, b) => {
        const da = String(a.ProductionDate || a.CreatedAt || '').slice(0, 10);
        const db = String(b.ProductionDate || b.CreatedAt || '').slice(0, 10);
        if (da !== db) return da.localeCompare(db);
        return String(a.JumboLOT || '').localeCompare(String(b.JumboLOT || ''));
      });

      const availSum = candidates.reduce((s, j) => s + Number(j.RemainingWeightKg || 0), 0);
      if (candidates.length === 0 || availSum + 0.01 < totalUsedJumbo) {
        const mcText = jobMc > 0 ? ('ขนาด ' + jobMc + 'MC ') : '';
        throwAppError_('JUMBO_OVERUSE', 'สต็อกจัมโบ้ (FIFO) ' + mcText + 'คงเหลือไม่เพียงพอ: มี ' + availSum.toFixed(2) + ' กก. แต่ต้องการ ' + totalUsedJumbo.toFixed(2) + ' กก. (หากต้องการใช้ไมครอนอื่นทดแทน กรุณาให้หัวหน้ากะ/ผจก.ผลิตเลือก Jumbo LOT เองพร้อมระบุเหตุผล)');
      }

      let left = totalUsedJumbo;
      for (let ci = 0; ci < candidates.length && left > 0.005; ci++) {
        const jRec = candidates[ci];
        const rem = Number(jRec.RemainingWeightKg || 0);
        const take = Math.min(rem, left);
        resolvedSplits.push({ jumbo: jRec, jumboLot: String(jRec.JumboLOT), usedKg: Number(take.toFixed(2)), remKg: rem });
        left = Number((left - take).toFixed(4));
      }
      jumbo = resolvedSplits[0].jumbo;
      remJumbo = resolvedSplits[0].remKg;
    } else if (!isDirectBlow) {
      const seenLots = {};
      const mapped = rawSplits.map(s => {
        const lotKey = String(s.jumboLot || '').trim();
        if (seenLots[lotKey.toUpperCase()]) throwAppError_('DUPLICATE_JUMBO', 'เลือก Jumbo LOT ซ้ำกัน: ' + lotKey);
        seenLots[lotKey.toUpperCase()] = true;
        const jRec = allJumbos.find(j => String(j.JumboLOT) === lotKey);
        if (!jRec) throwAppError_('JUMBO_NOT_FOUND', 'ไม่พบ Jumbo LOT: ' + lotKey);
        const jMc = parseMicronVal_(jRec.ThicknessMicron || jRec.Micron, (jRec.SpecName || '') + ' ' + (jRec.FilmSpec || '') + ' ' + (jRec.JumboSpecCode || ''));
        return { jumbo: jRec, jumboLot: lotKey, remKg: Number(jRec.RemainingWeightKg || 0), reqKg: Number(s.usedKg || 0), jMc: jMc };
      });

      if (jobMc > 0) {
        const mismatches = mapped.filter(m => m.jMc <= 0 || Math.abs(m.jMc - jobMc) > 0.5);
        if (mismatches.length > 0) {
          const mismatchDesc = mismatches.map(m => m.jumboLot + ' (' + (m.jMc > 0 ? (m.jMc + 'MC') : 'ไม่ระบุ MC') + ')').join(', ');
          const userRole = String((user && user.RoleCode) || '').toUpperCase();
          const canOverrideMc = ['ADMIN', 'EXECUTIVE', 'PROD_MGR', 'PROD_SUP'].includes(userRole);
          if (!canOverrideMc) {
            throwAppError_('MICRON_OVERRIDE_FORBIDDEN', 'ไมครอนจัมโบ้ไม่ตรงกับ JOB (JOB ' + jobMc + 'MC ≠ ' + mismatchDesc + ') — เฉพาะหัวหน้ากะ (PROD_SUP) หรือผู้จัดการผลิต (PROD_MGR) เท่านั้นที่สามารถอนุมัติใช้ไมครอนทดแทนได้');
          }
          const overrideReason = String(payload.micronOverrideReason || '').trim();
          if (payload.allowMicronOverride !== true || !overrideReason) {
            throwAppError_('MICRON_MISMATCH', 'ไมครอนจัมโบ้ไม่ตรงกับ JOB (JOB ' + jobMc + 'MC ≠ ' + mismatchDesc + ') — กรุณายืนยันและระบุเหตุผลการใช้ไมครอนทดแทนก่อนบันทึก');
          }
          micronOverrideNote = '[ทดแทน MC: JOB ' + jobMc + 'MC ← ' + mismatchDesc + ' | เหตุผล: ' + overrideReason + ' | โดย: ' + user.Username + ']';
        }
      }

      const hasExplicitWeights = mapped.length > 1 && mapped.every(m => m.reqKg > 0);
      if (mapped.length === 1) {
        const m = mapped[0];
        remJumbo = m.remKg;
        if (totalUsedJumbo > m.remKg + 0.01) {
          throwAppError_('JUMBO_OVERUSE', 'ยอดใช้เกินคงเหลือของ Jumbo LOT ' + m.jumboLot + ' (' + m.remKg + ' กก.) — หากใช้หลายม้วน กรุณากด "+ เพิ่มจัมโบ้ (ใช้หลาย LOT)"');
        }
        resolvedSplits.push({ jumbo: m.jumbo, jumboLot: m.jumboLot, usedKg: Number(totalUsedJumbo.toFixed(2)), remKg: m.remKg });
      } else if (hasExplicitWeights) {
        let sumSplit = 0;
        mapped.forEach(m => {
          if (m.reqKg > m.remKg + 0.01) {
            throwAppError_('JUMBO_OVERUSE', 'ยอดใช้ของ ' + m.jumboLot + ' (' + m.reqKg + ' กก.) เกินคงเหลือ (' + m.remKg + ' กก.)');
          }
          sumSplit += m.reqKg;
          resolvedSplits.push({ jumbo: m.jumbo, jumboLot: m.jumboLot, usedKg: Number(m.reqKg.toFixed(2)), remKg: m.remKg });
        });
        if (Math.abs(sumSplit - totalUsedJumbo) > 0.05) {
          throwAppError_('SPLIT_MISMATCH', 'ผลรวมน้ำหนักแบ่งใช้จากจัมโบ้ (' + sumSplit.toFixed(2) + ' กก.) ไม่ตรงกับยอดผลิต+Scrap รวม (' + totalUsedJumbo.toFixed(2) + ' กก.)');
        }
      } else {
        // Sequential auto-split: consume earlier Jumbo LOTs first, carry remainder to next LOT
        let leftToAllocate = totalUsedJumbo;
        for (let si = 0; si < mapped.length; si++) {
          const m = mapped[si];
          const take = Number(Math.min(m.remKg, leftToAllocate).toFixed(2));
          if (take > 0) {
            resolvedSplits.push({ jumbo: m.jumbo, jumboLot: m.jumboLot, usedKg: take, remKg: m.remKg });
            leftToAllocate = Number((leftToAllocate - take).toFixed(2));
          }
        }
        if (leftToAllocate > 0.05) {
          const totRem = mapped.reduce((a, m) => a + m.remKg, 0);
          throwAppError_('JUMBO_OVERUSE', 'ยอดใช้รวม (' + totalUsedJumbo.toFixed(2) + ' กก.) เกินคงเหลือรวมของจัมโบ้ที่เลือก (' + totRem.toFixed(2) + ' กก.)');
        }
      }
    }
    const jumboLotSummaryStr = isDirectBlow ? '' : resolvedSplits.map(s => s.jumboLot).join(', ');
    const jumboSplitsJsonStr = isDirectBlow ? '' : JSON.stringify(resolvedSplits.map(s => ({ jumboLot: s.jumboLot, usedKg: s.usedKg })));

    const now = nowIso_();
    const fgLot = explicitLot || nextSequence_('FLOT');
    const entryId = generateUuid_('ENT');
    const flId = generateUuid_('LOT');
    const cartons = Math.floor(goodRolls / Math.max(1, Number(job.RollsPerCarton || 1)));
    const partialRolls = goodRolls % Math.max(1, Number(job.RollsPerCarton || 1));

    const isBackdated = prodDate < todayStr_();
    const entryStatus = isBackdated ? 'PENDING_SUPERVISOR' : 'CONFIRMED';

    const actualMachineCode = String(payload.machineCode || job.PlannedMachineCode || '').trim();
    const actualShiftCode = String(payload.shiftCode || job.PlannedShiftCode || '').trim();
    if (!actualMachineCode) throwAppError_('MACHINE_REQUIRED', isDirectBlow ? 'กรุณาเลือกเครื่องเป่าที่ผลิตจริง' : 'กรุณาเลือกเครื่องกรอ/สลิตที่ผลิตจริง');
    if (!actualShiftCode) throwAppError_('SHIFT_REQUIRED', 'กรุณาเลือกกะที่ผลิตจริง');

    ensureSheetColumns_('ProductionEntries', ['JumboLOT', 'JumboSplitsJson', 'ScrapWeightKg', 'DirectBlowFormula', 'DirectBlowCoreInch', 'MixRunRef', 'MicronOverrideNote']);
    appendRowObject_('ProductionEntries', {
      EntryID: entryId,
      JobID: job.JobID,
      JobNo: job.JOBNumber,
      MachineCode: actualMachineCode,
      ProductionDate: prodDate,
      Shift: actualShiftCode,
      EntryType: entryType,
      JumboLOT: jumboLotSummaryStr,
      JumboSplitsJson: jumboSplitsJsonStr,
      DirectBlowFormula: directFormula,
      DirectBlowCoreInch: directCoreInch,
      MixRunRef: mixRunRef,
      MicronOverrideNote: micronOverrideNote,
      GoodQty: goodRolls,
      OffGradeQty: offGradeRolls,
      ActualWeightKG: Number(totalFilmKg.toFixed(2)),
      ScrapWeightKg: Number(scrapKg.toFixed(2)),
      LOTNo: fgLot,
      Status: entryStatus,
      EnteredBy: user.Username,
      EnteredAt: now,
      UpdatedAt: now
    });

    const workers = Array.isArray(payload.collaborators) ? payload.collaborators : [];
    workers.forEach(w => {
      appendRowObject_('ProductionWorkers', {
        WorkerLinkID: generateUuid_('WRK'),
        EntryID: entryId,
        EmployeeID: w.employeeId || w,
        EmployeeName: w.employeeName || ''
      });
    });

    ensureSheetColumns_('FinishedLots', ['SOItemID', 'EntryType', 'JumboLOT', 'JumboSplitsJson', 'MachineCode', 'Shift', 'DirectBlowFormula', 'DirectBlowCoreInch', 'MixRunRef', 'ScrapWeightKg', 'MicronOverrideNote', 'UpdatedAt', 'UpdatedBy', 'CancelReason']);
    appendRowObject_('FinishedLots', {
      FinishedLotID: flId,
      JobID: job.JobID,
      JobNo: job.JOBNumber,
      SOID: job.SOID,
      SONo: job.SONumber,
      SOItemID: job.SOItemID || '',
      ItemCode: job.ItemCode,
      SKU: job.Barcode || job.ItemCode,
      LOTNo: fgLot,
      EntryType: entryType,
      JumboLOT: jumboLotSummaryStr,
      JumboSplitsJson: jumboSplitsJsonStr,
      MachineCode: actualMachineCode,
      Shift: actualShiftCode,
      DirectBlowFormula: directFormula,
      DirectBlowCoreInch: directCoreInch,
      MixRunRef: mixRunRef,
      MicronOverrideNote: micronOverrideNote,
      GoodRolls: goodRolls,
      OffGradeRolls: offGradeRolls,
      Cartons: cartons,
      PartialCartonRolls: partialRolls,
      WeightKG: Number(totalFilmKg.toFixed(2)),
      ScrapWeightKg: Number(scrapKg.toFixed(2)),
      AvailableForTransferQty: entryStatus === 'CONFIRMED' ? goodRolls : 0,
      Status: entryStatus === 'CONFIRMED' ? 'READY_FOR_TRANSFER' : 'PENDING_APPROVAL',
      CreatedAt: now,
      CreatedBy: user.Username,
      UpdatedAt: now,
      UpdatedBy: user.Username
    });

    if (!isDirectBlow && resolvedSplits.length > 0) {
      resolvedSplits.forEach(sp => {
        const newRem = Math.max(0, Number((sp.remKg - sp.usedKg).toFixed(2)));
        const newUsed = Number((Number(sp.jumbo.RewindUsedWeightKg || 0) + sp.usedKg).toFixed(2));
        updateRowObjectByKey_('JumboProduction', 'JumboID', sp.jumbo.JumboID, {
          RewindUsedWeightKg: newUsed,
          RemainingWeightKg: newRem,
          RewindStatus: newRem <= 0.1 ? 'CONSUMED' : 'PARTIAL',
          UpdatedAt: now,
          UpdatedBy: user.Username
        });
      });
    }

    syncJobActualMachineShift_(job.JobID, { markInProgress: true, now: now });

    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, isDirectBlow ? 'DIRECT_BLOW' : 'REWIND', isDirectBlow ? 'RECORD_DIRECT_BLOW' : 'RECORD_REWIND', 'FinishedLots', flId, '', (isDirectBlow ? 'บันทึกเป่าจบหน้าเครื่อง ' : 'บันทึกผลกรอ ') + fgLot + ' (' + goodRolls + ' ม้วน)' + (micronOverrideNote ? (' ' + micronOverrideNote) : ''));
    return { entryId: entryId, finishedLotId: flId, fgLot: fgLot, status: entryStatus, entryType: entryType, micronOverrideNote: micronOverrideNote };
  } finally {
    lock.releaseLock();
  }
}

function approveBackdatedRewind_(user, payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const flId = String(payload.finishedLotId || '').trim();
    const rawDec = String(payload.decision || 'APPROVED').toUpperCase();
    const decision = (rawDec === 'REJECT' || rawDec === 'REJECTED') ? 'REJECTED' : 'APPROVED';
    const reason = String(payload.reason || '').trim();
    const lot = readSheetObjects_('FinishedLots', true).find(l => String(l.FinishedLotID) === flId);
    if (!lot) throwAppError_('NOT_FOUND', 'ไม่พบ Finished LOT');
    if (String(lot.Status) !== 'PENDING_APPROVAL') {
      throwAppError_('INVALID_STATE', 'รายการนี้ถูกตัดสินไปแล้วหรือไม่ได้อยู่ในสถานะรออนุมัติ (' + lot.Status + ')');
    }
    const now = nowIso_();

    // Match ProductionEntries precisely by EntryID (if provided) or JobID + LOTNo so other JOBs with same LOTNo are never touched
    const entries = readSheetObjects_('ProductionEntries', true);
    const matchingEntries = entries.filter(e => {
      if (payload.entryId && String(e.EntryID) === String(payload.entryId)) return true;
      return String(e.JobID || '') === String(lot.JobID || '') && String(e.LOTNo || '') === String(lot.LOTNo || '');
    });

    if (decision === 'REJECTED') {
      updateRowObjectByKey_('FinishedLots', 'FinishedLotID', flId, {
        AvailableForTransferQty: 0,
        Status: 'REJECTED'
      });
      matchingEntries.forEach(e => {
        updateRowObjectByKey_('ProductionEntries', 'EntryID', e.EntryID, {
          Status: 'REJECTED',
          CorrectionReason: reason || 'หัวหน้างานไม่อนุมัติยอดกรอย้อนหลัง',
          UpdatedAt: now
        });
      });
      invalidateProdCacheVersion_();
      writeAudit_(user.Username, user.RoleCode, 'REWIND', 'REJECT_BACKDATED', 'FinishedLots', flId, reason || 'ไม่อนุมัติยอดย้อนหลัง', 'ไม่อนุมัติยอดย้อนหลัง ' + lot.LOTNo + ' (ตั้งพร้อมโอน=0, ไม่ส่ง Costing, คงยอด Jumbo ตามการใช้จริง)');
      return { finishedLotId: flId, status: 'REJECTED', availableForTransferQty: 0 };
    }

    updateRowObjectByKey_('FinishedLots', 'FinishedLotID', flId, {
      AvailableForTransferQty: Number(lot.GoodRolls || 0),
      Status: 'READY_FOR_TRANSFER'
    });
    matchingEntries.forEach(e => {
      updateRowObjectByKey_('ProductionEntries', 'EntryID', e.EntryID, {
        Status: 'CONFIRMED',
        UpdatedAt: now
      });
    });
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'REWIND', 'APPROVE_BACKDATED', 'FinishedLots', flId, reason || 'หัวหน้างานอนุมัติยอดย้อนหลัง', 'อนุมัติยอดย้อนหลัง ' + lot.LOTNo);
    return { finishedLotId: flId, status: 'READY_FOR_TRANSFER', availableForTransferQty: Number(lot.GoodRolls || 0) };
  } finally {
    lock.releaseLock();
  }
}

function updateFinishedLot_(user, payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const flId = String(payload.finishedLotId || '').trim();
    const reason = String(payload.reason || '').trim();
    if (!flId) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัส Finished LOT');
    if (!reason) throwAppError_('REASON_REQUIRED', 'กรุณาระบุเหตุผลการแก้ไขยอดผลผลิต');

    const lots = readSheetObjects_('FinishedLots', true);
    const lot = lots.find(l => String(l.FinishedLotID) === flId);
    if (!lot) throwAppError_('NOT_FOUND', 'ไม่พบ Finished LOT ที่ต้องการแก้ไข');
    if (['CANCELLED', 'CANCELED', 'REJECTED', 'VOID'].includes(String(lot.Status || '').toUpperCase())) {
      throwAppError_('INVALID_STATE', 'ไม่สามารถแก้ไข LOT ที่ยกเลิกหรือไม่อนุมัติแล้ว');
    }

    const newGood = Number(payload.goodRolls);
    const newOff = payload.offGradeRolls !== undefined && payload.offGradeRolls !== '' ? Number(payload.offGradeRolls) : Number(lot.OffGradeRolls || 0);
    if (!Number.isFinite(newGood) || !Number.isInteger(newGood) || newGood < 0) {
      throwAppError_('INVALID_QTY', 'จำนวนม้วนดีต้องเป็นจำนวนเต็มที่ไม่ติดลบ');
    }
    if (!Number.isFinite(newOff) || !Number.isInteger(newOff) || newOff < 0) {
      throwAppError_('INVALID_QTY', 'จำนวนม้วนตกเกรดต้องเป็นจำนวนเต็มที่ไม่ติดลบ');
    }

    const trfState = computeFinishedLotTransferState_(
      lots,
      readSheetObjects_('Transfers', true),
      readSheetObjects_('TransferLines', true),
      readSheetObjects_('TransferReceiptsMirror', true)
    );
    const info = trfState.byLotId[flId] || { committedQty: 0 };
    if (newGood < info.committedQty) {
      throwAppError_('BELOW_TRANSFERRED_QTY', 'ไม่สามารถลดยอดม้วนดี (' + newGood + ') ต่ำกว่ายอดที่ส่งมอบเข้าคลัง WH-03 ไปแล้ว (' + info.committedQty + ' ม้วน)');
    }

    const job = readSheetObjects_('ProductionJobs', true).find(j => String(j.JobID) === String(lot.JobID)) || {};
    const rpc = Math.max(1, Number(job.RollsPerCarton || 1));
    const oldGood = Math.max(1, Number(lot.GoodRolls || 1));
    const newWeight = (payload.weightKg !== undefined && payload.weightKg !== '')
      ? Number(payload.weightKg)
      : Number((((Number(lot.WeightKG || 0) / oldGood) * newGood) || (newGood * Number(job.GrossWeightKg || 0))).toFixed(2));
    const newAvail = String(lot.Status || '').toUpperCase() === 'PENDING_APPROVAL' ? 0 : Math.max(0, newGood - info.committedQty);
    const newStatus = String(lot.Status || '').toUpperCase() === 'PENDING_APPROVAL'
      ? 'PENDING_APPROVAL'
      : (newAvail > 0 ? 'READY_FOR_TRANSFER' : (info.committedQty > 0 ? 'TRANSFERRED' : 'READY_FOR_TRANSFER'));
    const now = nowIso_();

    ensureSheetColumns_('FinishedLots', ['SOItemID', 'UpdatedAt', 'UpdatedBy', 'CancelReason']);
    updateRowObjectByKey_('FinishedLots', 'FinishedLotID', flId, {
      GoodRolls: newGood,
      OffGradeRolls: newOff,
      Cartons: Math.floor(newGood / rpc),
      PartialCartonRolls: newGood % rpc,
      WeightKG: Number(newWeight.toFixed(2)),
      AvailableForTransferQty: newAvail,
      Status: newStatus,
      UpdatedAt: now,
      UpdatedBy: user.Username
    });

    readSheetObjects_('ProductionEntries', true)
      .filter(e => String(e.JobID || '') === String(lot.JobID || '') && String(e.LOTNo || '').toUpperCase() === String(lot.LOTNo || '').toUpperCase())
      .forEach(e => {
        updateRowObjectByKey_('ProductionEntries', 'EntryID', e.EntryID, {
          GoodQty: newGood,
          OffGradeQty: newOff,
          ActualWeightKG: Number(newWeight.toFixed(2)),
          CorrectionReason: reason,
          UpdatedAt: now
        });
      });

    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'REWIND', 'EDIT_REWIND_LOT', 'FinishedLots', flId, reason, 'แก้ไข ' + lot.LOTNo + ' จาก ' + lot.GoodRolls + ' เป็น ' + newGood + ' ม้วน');
    return { finishedLotId: flId, lotNo: lot.LOTNo, goodRolls: newGood, availableForTransferQty: newAvail, status: newStatus };
  } finally {
    lock.releaseLock();
  }
}

function cancelFinishedLot_(user, payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const flId = String(payload.finishedLotId || '').trim();
    const reason = String(payload.reason || '').trim();
    if (!flId) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัส Finished LOT');
    if (!reason) throwAppError_('REASON_REQUIRED', 'กรุณาระบุเหตุผลการยกเลิก Finished LOT');

    const lots = readSheetObjects_('FinishedLots', true);
    const lot = lots.find(l => String(l.FinishedLotID) === flId);
    if (!lot) throwAppError_('NOT_FOUND', 'ไม่พบ Finished LOT ที่ต้องการยกเลิก');
    if (['CANCELLED', 'CANCELED'].includes(String(lot.Status || '').toUpperCase())) {
      throwAppError_('ALREADY_CANCELLED', 'Finished LOT นี้ถูกยกเลิกไปแล้ว');
    }

    const trfState = computeFinishedLotTransferState_(
      lots,
      readSheetObjects_('Transfers', true),
      readSheetObjects_('TransferLines', true),
      readSheetObjects_('TransferReceiptsMirror', true)
    );
    const info = trfState.byLotId[flId] || { committedQty: 0 };
    if (info.committedQty > 0) {
      throwAppError_('HAS_ACTIVE_TRANSFER', 'LOT ' + lot.LOTNo + ' มีใบส่งมอบเข้าคลัง WH-03 ที่ยังมีผล (' + info.committedQty + ' ม้วน) กรุณายกเลิกใบส่งมอบก่อน');
    }

    const now = nowIso_();
    ensureSheetColumns_('FinishedLots', ['SOItemID', 'UpdatedAt', 'UpdatedBy', 'CancelReason']);
    updateRowObjectByKey_('FinishedLots', 'FinishedLotID', flId, {
      AvailableForTransferQty: 0,
      Status: 'CANCELLED',
      CancelReason: reason,
      UpdatedAt: now,
      UpdatedBy: user.Username
    });

    readSheetObjects_('ProductionEntries', true)
      .filter(e => String(e.JobID || '') === String(lot.JobID || '') && String(e.LOTNo || '').toUpperCase() === String(lot.LOTNo || '').toUpperCase())
      .forEach(e => {
        updateRowObjectByKey_('ProductionEntries', 'EntryID', e.EntryID, {
          Status: 'CANCELLED',
          CorrectionReason: reason,
          UpdatedAt: now
        });
      });

    if (lot.JobID) {
      try { syncJobActualMachineShift_(lot.JobID, { now: now }); } catch (eSyncCancel) {}
    }

    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'REWIND', 'CANCEL_REWIND_LOT', 'FinishedLots', flId, reason, 'ยกเลิก ' + lot.LOTNo + ' (ตัด ' + lot.GoodRolls + ' ม้วนออกจากยอดผลิต)');
    return { finishedLotId: flId, lotNo: lot.LOTNo, status: 'CANCELLED' };
  } finally {
    lock.releaseLock();
  }
}

function updateCollaboratingWorkers_(user, payload, requestId) {
  const entryId = String(payload.entryId || '');
  const reason = String(payload.reason || '').trim();
  if (!entryId) throwAppError_('INVALID_INPUT', 'ไม่พบรหัสรายการผลิต');
  if (!reason) throwAppError_('REASON_REQUIRED', 'กรุณาระบุเหตุผลการแก้ไขรายชื่อผู้ร่วมงาน');
  const now = nowIso_();
  const workers = Array.isArray(payload.collaborators) ? payload.collaborators : [];
  workers.forEach(w => {
    appendRowObject_('ProductionWorkers', {
      WorkerLinkID: generateUuid_('WRK'),
      EntryID: entryId,
      EmployeeID: w.employeeId || w,
      EmployeeName: w.employeeName || ''
    });
  });
  writeAudit_(user.Username, user.RoleCode, 'REWIND', 'UPDATE_WORKERS', 'ProductionEntries', entryId, reason, 'เพิ่ม/แก้ไขรายชื่อผู้ร่วมงาน');
  return { entryId: entryId, updatedAt: now };
}

// ============================================================================
// [ZONE: WAREHOUSE TRANSFER & IMS INTEGRATION]
// ============================================================================

function formatSkuItemDisplay_(sku, itemCode) {
  const s = String(sku || '').trim();
  const c = String(itemCode || '').trim();
  if (s && c && s.toUpperCase() !== c.toUpperCase()) return s + ' (' + c + ')';
  return s || c || '-';
}

function isFinishedLotActiveStatus_(status) {
  const st = String(status || '').trim().toUpperCase();
  if (!st) return true;
  return !['PENDING_APPROVAL', 'REJECTED', 'CANCELLED', 'CANCELED', 'VOID'].includes(st);
}

function computeFinishedLotTransferState_(lots, transfers, transferLines, receiptsMirror) {
  const activeTrfMap = {};
  (transfers || []).forEach(t => {
    const st = String(t.Status || '').trim().toLowerCase();
    if (st && st.indexOf('cancel') < 0 && st.indexOf('reject') < 0) {
      activeTrfMap[String(t.TransferID || '').trim()] = t;
    }
  });

  // Index receipts mirror per TransferLineID (deduped by TransferLineID so accepted qty is never summed twice across duplicate callbacks)
  const mirrorByLineId = {};
  (receiptsMirror || []).forEach(m => {
    const lid = String(m.TransferLineID || '').trim();
    if (!lid) return;
    const prev = mirrorByLineId[lid];
    const acc = Number(m.AcceptedQty || 0);
    const rej = Number(m.RejectedQty || 0);
    const ref = String(m.IMSReceiptReference || '').trim();
    const st = String(m.ReceiptStatus || '').trim();
    if (!prev) {
      mirrorByLineId[lid] = { acceptedQty: acc, rejectedQty: rej, refs: ref ? [ref] : [], status: st, lastSyncedAt: String(m.LastSyncedAt || '') };
    } else {
      // Keep max accepted/rejected for the same TransferLineID (each IMS callback sends cumulative/final receipt for that line)
      prev.acceptedQty = Math.max(prev.acceptedQty, acc);
      prev.rejectedQty = Math.max(prev.rejectedQty, rej);
      if (ref && prev.refs.indexOf(ref) < 0) prev.refs.push(ref);
      if (String(m.LastSyncedAt || '') >= prev.lastSyncedAt) {
        prev.status = st || prev.status;
        prev.lastSyncedAt = String(m.LastSyncedAt || '');
      }
    }
  });

  const committedById = {};
  const committedByLotNo = {};
  const receivedById = {};
  const receivedByLotNo = {};
  const seenLineIds = {};

  (transferLines || []).forEach(ln => {
    const lid = String(ln.TransferLineID || '').trim();
    if (lid && seenLineIds[lid]) return;
    if (lid) seenLineIds[lid] = true;
    const lnSt = String(ln.Status || '').trim().toLowerCase();
    if (lnSt.indexOf('cancel') >= 0 || lnSt.indexOf('reject') >= 0) return;
    const tid = String(ln.TransferID || '').trim();
    if (!activeTrfMap[tid]) return;
    const q = Number(ln.Qty || 0);
    if (q <= 0) return;
    const fid = String(ln.FinishedLotID || '').trim();
    const lno = String(ln.LOTNo || '').trim().toUpperCase();
    const mir = lid ? mirrorByLineId[lid] : null;
    const recQ = mir ? Number(mir.acceptedQty || 0) : (String(activeTrfMap[tid].Status || '') === 'Fully Received' ? q : 0);
    // Deduct committed transfer line quantity ONCE (even if IMS has already received part or all of that same line)
    if (fid) {
      committedById[fid] = (committedById[fid] || 0) + q;
      receivedById[fid] = (receivedById[fid] || 0) + recQ;
    } else if (lno) {
      committedByLotNo[lno] = (committedByLotNo[lno] || 0) + q;
      receivedByLotNo[lno] = (receivedByLotNo[lno] || 0) + recQ;
    }
  });

  const byLotId = {};
  (lots || []).forEach(l => {
    const fid = String(l.FinishedLotID || '').trim();
    const lno = String(l.LOTNo || '').trim().toUpperCase();
    const st = String(l.Status || '').trim().toUpperCase();
    const producedRolls = Math.max(0, Number(l.GoodRolls || l.ProducedRolls || 0));
    const committedQty = (fid && committedById[fid] !== undefined ? committedById[fid] : 0) +
      (lno && committedByLotNo[lno] !== undefined ? committedByLotNo[lno] : 0);
    const receivedQty = (fid && receivedById[fid] !== undefined ? receivedById[fid] : 0) +
      (lno && receivedByLotNo[lno] !== undefined ? receivedByLotNo[lno] : 0);
    const isEligible = isFinishedLotActiveStatus_(st) && st !== 'PENDING_APPROVAL';
    const availableQty = isEligible ? Math.max(0, producedRolls - committedQty) : 0;
    byLotId[fid] = {
      producedRolls: producedRolls,
      committedQty: committedQty,
      receivedQty: receivedQty,
      availableQty: availableQty
    };
  });

  return { byLotId: byLotId, mirrorByLineId: mirrorByLineId, activeTrfMap: activeTrfMap };
}

function getAvailableFinishedLots_(params) {
  const transfers = readSheetObjects_('Transfers');
  const transferLines = readSheetObjects_('TransferLines');
  const mirrors = readSheetObjects_('TransferReceiptsMirror');
  const allLots = readSheetObjects_('FinishedLots');
  const state = computeFinishedLotTransferState_(allLots, transfers, transferLines, mirrors);

  const jobsById = {};
  const jobsByNo = {};
  readSheetObjects_('ProductionJobs').forEach(j => {
    if (j.JobID) jobsById[String(j.JobID).trim()] = j;
    if (j.JOBNumber) jobsByNo[String(j.JOBNumber).trim()] = j;
  });
  const entryByJobLot = {};
  readSheetObjects_('ProductionEntries').forEach(e => {
    const est = String(e.Status || '').trim().toUpperCase();
    if (['REJECTED', 'CANCELLED', 'CANCELED', 'VOID'].includes(est)) return;
    const key = String(e.JobID || '').trim() + '|' + String(e.LOTNo || '').trim().toUpperCase();
    entryByJobLot[key] = e;
  });

  const lots = [];
  allLots.forEach(l => {
    const fid = String(l.FinishedLotID || '').trim();
    const st = String(l.Status || '').trim().toUpperCase();
    if (!isFinishedLotActiveStatus_(st)) return;
    const info = state.byLotId[fid] || { producedRolls: Number(l.GoodRolls || 0), committedQty: 0, receivedQty: 0, availableQty: 0 };
    if (info.availableQty <= 0) return;

    const jb = jobsById[String(l.JobID || '').trim()] || jobsByNo[String(l.JobNo || '').trim()] || {};
    const ent = entryByJobLot[String(l.JobID || '').trim() + '|' + String(l.LOTNo || '').trim().toUpperCase()] || {};
    const prodDate = String(ent.ProductionDate || l.CreatedAt || '').slice(0, 10);
    const sku = String(l.SKU || jb.Barcode || '').trim();
    const itemCode = String(l.ItemCode || jb.ItemCode || '').trim();
    const clean = Object.assign({}, l, {
      ProductionDate: prodDate,
      CustomerName: jb.CustomerName || '-',
      SKU: sku,
      ItemCode: itemCode,
      SkuItemDisplay: formatSkuItemDisplay_(sku, itemCode),
      GoodRolls: info.producedRolls,
      WeightKG: Number(l.WeightKG || ent.ActualWeightKG || 0),
      CommittedQty: info.committedQty,
      ReceivedQty: info.receivedQty,
      AvailableForTransferQty: info.availableQty
    });
    delete clean._rowIndex;
    lots.push(clean);
  });

  lots.sort((a, b) => String(b.ProductionDate || b.CreatedAt || '').localeCompare(String(a.ProductionDate || a.CreatedAt || '')) || String(b.LOTNo || '').localeCompare(String(a.LOTNo || '')));
  return { items: lots };
}

function getTransfers_(params) {
  params = params || {};
  const allTransfers = readSheetObjects_('Transfers');
  const lines = readSheetObjects_('TransferLines');
  const mirrors = readSheetObjects_('TransferReceiptsMirror');
  const jobsById = {};
  const jobsByNo = {};
  readSheetObjects_('ProductionJobs').forEach(j => {
    if (j.JobID) jobsById[String(j.JobID).trim()] = j;
    if (j.JOBNumber) jobsByNo[String(j.JOBNumber).trim()] = j;
  });
  const lotById = {};
  readSheetObjects_('FinishedLots').forEach(l => {
    if (l.FinishedLotID) lotById[String(l.FinishedLotID).trim()] = l;
  });

  // Summary counts across ALL transfers (card scope)
  const pendingImsStatuses = ['Queued', 'Pending Receipt', 'Partially Received', 'Sent'];
  const summaryCounts = {
    total: allTransfers.length,
    pendingSup: allTransfers.filter(t => String(t.Status || '') === 'Pending Supervisor Approval').length,
    pendingIms: allTransfers.filter(t => pendingImsStatuses.includes(String(t.Status || ''))).length,
    fullyReceived: allTransfers.filter(t => String(t.Status || '') === 'Fully Received').length,
    transmissionError: allTransfers.filter(t => String(t.Status || '') === 'Transmission Error').length
  };

  const linesByTrf = {};
  lines.forEach(ln => {
    const tid = String(ln.TransferID || '');
    if (!linesByTrf[tid]) linesByTrf[tid] = [];
    const lid = String(ln.TransferLineID || '');
    const matchingMirrors = mirrors.filter(m => String(m.TransferLineID || '') === lid);
    const latestMirror = matchingMirrors.length ? matchingMirrors[matchingMirrors.length - 1] : null;
    const acceptedQty = matchingMirrors.reduce((mx, m) => Math.max(mx, Number(m.AcceptedQty || 0)), 0);
    const rejectedQty = matchingMirrors.reduce((mx, m) => Math.max(mx, Number(m.RejectedQty || 0)), 0);
    const imsRefs = [];
    matchingMirrors.forEach(m => {
      const r = String(m.IMSReceiptReference || '').trim();
      if (r && imsRefs.indexOf(r) < 0) imsRefs.push(r);
    });
    const jb = jobsById[String(ln.JobID || '').trim()] || jobsByNo[String(ln.JobNo || '').trim()] || {};
    const fl = lotById[String(ln.FinishedLotID || '').trim()] || {};
    const sku = String(ln.SKU || fl.SKU || jb.Barcode || '').trim();
    const itemCode = String(ln.ItemCode || fl.ItemCode || jb.ItemCode || '').trim();
    linesByTrf[tid].push(Object.assign({}, ln, {
      CustomerName: jb.CustomerName || '-',
      SKU: sku,
      ItemCode: itemCode,
      SkuItemDisplay: formatSkuItemDisplay_(sku, itemCode),
      GoodRolls: Number(fl.GoodRolls || ln.Qty || 0),
      ReceivedQty: acceptedQty,
      RejectedQty: rejectedQty,
      IMSReceiptReference: imsRefs.join(', '),
      mirror: latestMirror
    }));
  });

  let enriched = allTransfers.map(t => {
    const tLines = linesByTrf[String(t.TransferID || '')] || [];
    const totalSentQty = tLines.reduce((s, l) => s + Number(l.Qty || 0), 0);
    const totalReceivedQty = tLines.reduce((s, l) => {
      if (Number(l.ReceivedQty || 0) > 0) return s + Number(l.ReceivedQty || 0);
      return s + (String(t.Status || '') === 'Fully Received' ? Number(l.Qty || 0) : 0);
    }, 0);
    const refs = [];
    tLines.forEach(l => {
      if (l.IMSReceiptReference) {
        String(l.IMSReceiptReference).split(',').map(x => x.trim()).filter(Boolean).forEach(r => {
          if (refs.indexOf(r) < 0) refs.push(r);
        });
      }
    });
    const clean = Object.assign({}, t, {
      lines: tLines,
      TotalSentQty: totalSentQty,
      TotalReceivedQty: totalReceivedQty,
      IMSReceiptReferences: refs.join(', ')
    });
    delete clean._rowIndex;
    return clean;
  });

  const statusFilter = String(params.status || '').trim();
  if (statusFilter && statusFilter !== 'ALL') {
    if (statusFilter === 'PENDING_IMS') {
      enriched = enriched.filter(t => pendingImsStatuses.includes(String(t.Status || '')));
    } else {
      enriched = enriched.filter(t => String(t.Status || '') === statusFilter);
    }
  }

  const q = String(params.search || '').trim().toLowerCase();
  if (q) {
    enriched = enriched.filter(t =>
      String(t.TransferNo || '').toLowerCase().includes(q) ||
      String(t.Status || '').toLowerCase().includes(q) ||
      String(t.IMSReceiptReferences || '').toLowerCase().includes(q) ||
      (t.lines || []).some(l =>
        String(l.LOTNo || '').toLowerCase().includes(q) ||
        String(l.JobNo || '').toLowerCase().includes(q) ||
        String(l.CustomerName || '').toLowerCase().includes(q) ||
        String(l.SKU || '').toLowerCase().includes(q) ||
        String(l.ItemCode || '').toLowerCase().includes(q)
      )
    );
  }

  enriched.sort((a, b) => String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || '')) || String(b.TransferNo || '').localeCompare(String(a.TransferNo || '')));
  const page = Math.max(1, Number(params.page || 1));
  const pageSize = Number(params.pageSize || APP_CONFIG.DEFAULT_PAGE_SIZE);
  const start = (page - 1) * pageSize;
  return {
    items: enriched.slice(start, start + pageSize),
    total: enriched.length,
    page: page,
    pageSize: pageSize,
    summaryCounts: summaryCounts
  };
}

function createTransfer_(user, payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const reqLines = Array.isArray(payload.lines) ? payload.lines : [];
    if (reqLines.length === 0) throwAppError_('INVALID_INPUT', 'กรุณาเลือกรายการ Finished LOT อย่างน้อย 1 รายการ');

    const lots = readSheetObjects_('FinishedLots', true);
    const transfers = readSheetObjects_('Transfers', true);
    const existingLines = readSheetObjects_('TransferLines', true);
    const mirrors = readSheetObjects_('TransferReceiptsMirror', true);
    const liveState = computeFinishedLotTransferState_(lots, transfers, existingLines, mirrors);

    const lotMap = {};
    const remainingByLot = {};
    lots.forEach(l => {
      const k = String(l.FinishedLotID || '').trim();
      lotMap[k] = l;
      remainingByLot[k] = liveState.byLotId[k] ? liveState.byLotId[k].availableQty : 0;
    });

    const transferId = generateUuid_('TRFID');
    const now = nowIso_();

    // Validate ALL lines upfront against live committed quantities under ScriptLock
    const builtLines = reqLines.map(rl => {
      const lotId = String(rl.finishedLotId || '').trim();
      const lot = lotMap[lotId];
      if (!lot) throwAppError_('LOT_NOT_FOUND', 'ไม่พบ Finished LOT: ' + lotId);
      const lotSt = String(lot.Status || '').trim().toUpperCase();
      if (!isFinishedLotActiveStatus_(lotSt)) {
        throwAppError_('LOT_NOT_READY', 'LOT ' + lot.LOTNo + ' ไม่อยู่ในสถานะพร้อมโอน (' + lot.Status + ')');
      }
      const rawQty = Number(rl.qty);
      if (!Number.isFinite(rawQty) || !Number.isInteger(rawQty) || rawQty <= 0) {
        throwAppError_('INVALID_TRANSFER_QTY', 'จำนวนส่งมอบของ LOT ' + lot.LOTNo + ' ต้องเป็นจำนวนเต็มบวก');
      }
      const availNow = Number(remainingByLot[lotId] || 0);
      if (availNow <= 0) {
        throwAppError_('LOT_ALREADY_TRANSFERRED', 'LOT ' + lot.LOTNo + ' ไม่มียอดพร้อมส่งคงเหลือแล้ว (อาจถูกสร้างใบส่งมอบไปแล้วโดยผู้ใช้อื่น)');
      }
      if (rawQty > availNow) {
        throwAppError_('INVALID_TRANSFER_QTY', 'จำนวนส่งมอบรวมของ LOT ' + lot.LOTNo + ' (' + rawQty + ') เกินยอดพร้อมโอนคงเหลือ (' + availNow + ')');
      }
      remainingByLot[lotId] = availNow - rawQty;
      return {
        TransferLineID: generateUuid_('TRFL'),
        TransferID: transferId,
        JobID: lot.JobID,
        JobNo: lot.JobNo,
        FinishedLotID: lot.FinishedLotID,
        SKU: lot.SKU,
        ItemCode: lot.ItemCode,
        LOTNo: lot.LOTNo,
        Qty: rawQty,
        Unit: 'ม้วน',
        WeightKG: Number(((rawQty / Math.max(1, Number(lot.GoodRolls || 1))) * Number(lot.WeightKG || 0)).toFixed(2)),
        Status: 'DRAFT',
        UpdatedAt: now
      };
    });

    const transferNo = nextSequence_('TRF');
    appendRowObject_('Transfers', {
      TransferID: transferId,
      TransferNo: transferNo,
      CurrentVersion: 1,
      Status: 'Pending Supervisor Approval',
      CreatedBy: user.Username,
      CreatedAt: now,
      UpdatedAt: now
    });

    const touchedLots = {};
    builtLines.forEach(bl => {
      touchedLots[String(bl.FinishedLotID)] = true;
      appendRowObject_('TransferLines', bl);
    });
    Object.keys(touchedLots).forEach(lotId => {
      const rem = remainingByLot[lotId];
      const patch = {
        AvailableForTransferQty: rem,
        Status: rem <= 0 ? 'TRANSFERRED' : 'READY_FOR_TRANSFER'
      };
      updateRowObjectByKey_('FinishedLots', 'FinishedLotID', lotId, patch);
    });
    invalidateProdCacheVersion_();

    appendRowObject_('TransferVersions', {
      TransferVersionID: generateUuid_('TRFV'),
      TransferID: transferId,
      VersionNo: 1,
      SnapshotJson: JSON.stringify(builtLines),
      ChangeReason: 'สร้างใบส่งมอบเข้าคลัง',
      ChangedBy: user.Username,
      ChangedAt: now
    });

    writeAudit_(user.Username, user.RoleCode, 'TRANSFER', 'CREATE_TRANSFER', 'Transfers', transferId, '', 'สร้างใบส่งมอบ ' + transferNo);
    return { transferId: transferId, transferNo: transferNo, remainingByLot: remainingByLot };
  } finally {
    lock.releaseLock();
  }
}

function approveAndQueueTransfer_(user, payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const transferId = String(payload.transferId || '');
    const transfers = readSheetObjects_('Transfers');
    const trf = transfers.find(t => String(t.TransferID) === transferId);
    if (!trf) throwAppError_('NOT_FOUND', 'ไม่พบใบส่งมอบ');
    if (String(trf.Status) !== 'Pending Supervisor Approval') {
      throwAppError_('INVALID_STATE', 'ใบส่งมอบไม่อยู่ในสถานะรออนุมัติ (' + trf.Status + ')');
    }

    const lines = readSheetObjects_('TransferLines').filter(l => String(l.TransferID) === transferId);
    const jobsMap = {}; readSheetObjects_('ProductionJobs').forEach(j => { jobsMap[String(j.JobID)] = j; });
    const itemByCode = {};
    readSheetObjects_('ItemDetails').forEach(it => {
      if (it.ItemCode) itemByCode[String(it.ItemCode).trim()] = it;
    });
    const now = nowIso_();
    const idempotencyKey = 'TRF-' + trf.TransferNo + '-V' + trf.CurrentVersion;

    const props = PropertiesService.getScriptProperties();
    const imsUrl = props.getProperty('IMS_WEBAPP_URL') || APP_CONFIG.DEFAULT_IMS_URL;

    // Aligned with JSV IMS doPost({ action, authToken, requestId, payload })
    // NOTE: authToken is NEVER persisted to OutboundQueue.PayloadJson; injected in memory at dispatch time.
    const bridgePayloadSanitized = {
      action: 'receiveProductionTransfer',
      requestId: idempotencyKey,
      sourceSystem: 'JSV_PRODUCTION',
      timestamp: now,
      payload: {
        transferId: trf.TransferID,
        transferNo: trf.TransferNo,
        versionNo: Number(trf.CurrentVersion || 1),
        confirmedBy: user.Username,
        confirmedAt: now,
        warehouseCode: 'WH-03',
        lines: lines.map(l => {
          const jb = jobsMap[String(l.JobID)] || {};
          const it = itemByCode[String(l.ItemCode || jb.ItemCode || '').trim()] || {};
          const itemCode = String(l.ItemCode || jb.ItemCode || '').trim();
          const fgType = itemCode.indexOf('MR-') === 0 ? 'MR' : (itemCode.indexOf('SL-') === 0 ? 'SL' : 'HR');
          return {
            transferLineId: l.TransferLineID,
            jobId: l.JobID,
            jobNo: l.JobNo || jb.JOBNumber || '',
            soNumber: jb.SONumber || '',
            customerId: jb.CustomerID || '',
            customerName: jb.CustomerName || '',
            sku: l.SKU || it.Barcode || '',
            itemCode: itemCode,
            specName: it.ItemName || jb.ItemName || '',
            specDetail: it.Specification || it.ItemName || jb.ItemName || '',
            fgType: fgType,
            netWeightKg: Number(it.NetFilmWeightKg || 0),
            coreWeightKg: Number(it.CoreWeightKg || 0),
            grossWeightKg: Number(it.GrossWeightKg || 0),
            packSize: Number(it.RollsPerCarton || 1),
            boxCode: it.BoxCode || '',
            coreCode: it.CoreCode || '',
            lotNo: l.LOTNo,
            qty: Number(l.Qty),
            unit: l.Unit || 'ม้วน',
            weightKg: Number(l.WeightKG || 0)
          };
        })
      }
    };

    const existingQueue = readSheetObjects_('OutboundQueue', true).find(q =>
      String(q.ResourceType || '').toUpperCase() === 'TRANSFER' &&
      String(q.ResourceID || '') === transferId &&
      String(q.IdempotencyKey || '') === idempotencyKey
    );
    let queueId = existingQueue ? String(existingQueue.QueueID) : generateUuid_('QUE');
    if (!existingQueue) {
      appendRowObject_('OutboundQueue', {
        QueueID: queueId,
        ResourceType: 'TRANSFER',
        ResourceID: trf.TransferID,
        VersionNo: trf.CurrentVersion,
        IdempotencyKey: idempotencyKey,
        TargetSystem: 'JSV_IMS',
        EndpointUrl: imsUrl,
        PayloadJson: JSON.stringify(bridgePayloadSanitized),
        Status: 'QUEUED',
        AttemptCount: 0,
        CreatedAt: now
      });
    }

    updateRowObjectByKey_('Transfers', 'TransferID', transferId, {
      Status: 'Queued',
      ConfirmedBy: user.Username,
      ConfirmedAt: now,
      UpdatedAt: now
    });
    lines.forEach(l => {
      updateRowObjectByKey_('TransferLines', 'TransferLineID', l.TransferLineID, { Status: 'Queued', UpdatedAt: now });
    });

    writeAudit_(user.Username, user.RoleCode, 'TRANSFER', 'APPROVE_TRANSFER', 'Transfers', transferId, '', 'อนุมัติและส่งเข้า Outbound Queue (' + idempotencyKey + ')');

    const dispatchRes = dispatchSingleQueueItem_(queueId);
    invalidateProdCacheVersion_();
    return { transferId: transferId, queueId: queueId, idempotencyKey: idempotencyKey, dispatchResult: dispatchRes };
  } finally {
    lock.releaseLock();
  }
}

function dispatchSingleQueueItem_(queueId) {
  const qItem = readSheetObjects_('OutboundQueue').find(q => String(q.QueueID) === String(queueId));
  if (!qItem) return { status: 'NOT_FOUND' };
  const now = nowIso_();
  const attempt = Number(qItem.AttemptCount || 0) + 1;

  try {
    const secret = PropertiesService.getScriptProperties().getProperty('BRIDGE_SHARED_SECRET') || '';
    const wireObj = JSON.parse(qItem.PayloadJson || '{}');
    wireObj.authToken = secret;
    const resp = UrlFetchApp.fetch(qItem.EndpointUrl, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(wireObj),
      muteHttpExceptions: true
    });
    const code = resp.getResponseCode();
    const text = resp.getContentText();
    let parsed = {};
    try { parsed = JSON.parse(text); } catch (e) {}

    appendRowObject_('SyncHistory', {
      SyncID: generateUuid_('SYNC'),
      QueueID: queueId,
      RequestReference: qItem.IdempotencyKey,
      ResponseStatus: String(code),
      AttemptAt: now,
      Result: text.slice(0, 500)
    });

    const isTransferQueue = String(qItem.ResourceType || '').toUpperCase() === 'TRANSFER';
    const isConfirmedOk = code >= 200 && code < 300 && parsed && (parsed.success === true || parsed.status === 'success' || parsed.ok === true);
    const terminalTrfStatuses = ['Partially Received', 'Fully Received', 'Cancelled Before Receipt'];
    const terminalLineStatuses = ['RECEIVED', 'PARTIAL', 'HELD', 'Cancelled'];

    if (isConfirmedOk) {
      updateRowObjectByKey_('OutboundQueue', 'QueueID', queueId, { Status: 'SENT', AttemptCount: attempt, LastError: '' });
      const wasDuplicateOnIms = Boolean(parsed && parsed.data && parsed.data.duplicate);
      if (isTransferQueue) {
        const curTrf = readSheetObjects_('Transfers', true).find(t => String(t.TransferID) === String(qItem.ResourceID));
        if (curTrf && !terminalTrfStatuses.includes(String(curTrf.Status || ''))) {
          updateRowObjectByKey_('Transfers', 'TransferID', qItem.ResourceID, { Status: 'Pending Receipt', UpdatedAt: now });
        }
        readSheetObjects_('TransferLines', true)
          .filter(l => String(l.TransferID) === String(qItem.ResourceID) && !terminalLineStatuses.includes(String(l.Status || '')))
          .forEach(l => {
            updateRowObjectByKey_('TransferLines', 'TransferLineID', l.TransferLineID, { Status: 'Pending Receipt', UpdatedAt: now });
          });
      }
      invalidateProdCacheVersion_();
      return { status: 'SENT', httpCode: code, idempotencyKey: qItem.IdempotencyKey, duplicateConfirmed: wasDuplicateOnIms };
    }
    const nextRetry = new Date(Date.now() + 5 * 60 * 1000);
    updateRowObjectByKey_('OutboundQueue', 'QueueID', queueId, {
      Status: 'ERROR', AttemptCount: attempt, NextRetryAt: formatIso_(nextRetry),
      LastError: 'HTTP ' + code + ': ' + ((parsed && parsed.message) || text.slice(0, 200) || 'Empty/Invalid response')
    });
    if (isTransferQueue) {
      const curTrf = readSheetObjects_('Transfers', true).find(t => String(t.TransferID) === String(qItem.ResourceID));
      if (curTrf && !terminalTrfStatuses.includes(String(curTrf.Status || ''))) {
        updateRowObjectByKey_('Transfers', 'TransferID', qItem.ResourceID, { Status: 'Transmission Error', UpdatedAt: now });
      }
    }
    return { status: 'ERROR', httpCode: code, message: (parsed && parsed.message) || '' };
  } catch (err) {
    const nextRetry = new Date(Date.now() + 5 * 60 * 1000);
    updateRowObjectByKey_('OutboundQueue', 'QueueID', queueId, {
      Status: 'ERROR', AttemptCount: attempt, NextRetryAt: formatIso_(nextRetry), LastError: err.message
    });
    if (String(qItem.ResourceType || '').toUpperCase() === 'TRANSFER') {
      const curTrf = readSheetObjects_('Transfers', true).find(t => String(t.TransferID) === String(qItem.ResourceID));
      if (curTrf && !['Partially Received', 'Fully Received', 'Cancelled Before Receipt'].includes(String(curTrf.Status || ''))) {
        updateRowObjectByKey_('Transfers', 'TransferID', qItem.ResourceID, { Status: 'Transmission Error', UpdatedAt: now });
      }
    }
    return { status: 'ERROR', error: err.message };
  }
}

function processOutboundQueueTrigger_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    const nowMs = Date.now();
    const queue = readSheetObjects_('OutboundQueue', true).filter(q => {
      if (!['QUEUED', 'ERROR'].includes(String(q.Status)) || Number(q.AttemptCount || 0) >= 10) return false;
      if (q.NextRetryAt) {
        const retryMs = new Date(q.NextRetryAt).getTime();
        if (Number.isFinite(retryMs) && retryMs > nowMs) return false;
      }
      return true;
    });
    queue.slice(0, 10).forEach(q => dispatchSingleQueueItem_(q.QueueID));
  } finally {
    lock.releaseLock();
  }
}

function installQueueTrigger_() {
  try {
    const existing = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'processOutboundQueueTrigger_');
    if (existing.length === 0) {
      ScriptApp.newTrigger('processOutboundQueueTrigger_').timeBased().everyMinutes(5).create();
      return { installed: true, message: 'ติดตั้ง Trigger ส่งคิวอัตโนมัติทุก 5 นาทีแล้ว' };
    }
    return { installed: true, message: 'Trigger ส่งคิวอัตโนมัติติดตั้งอยู่แล้ว' };
  } catch (err) {
    throwAppError_('TRIGGER_AUTH_REQUIRED', 'ไม่สามารถติดตั้ง Trigger ผ่านหน้าเว็บได้ เนื่องจากต้องอนุญาตสิทธิ์ ScriptApp (script.scriptapp) กรุณารันฟังก์ชัน installQueueTrigger_ 1 ครั้งใน Apps Script Editor');
  }
}

function retryOutboundQueue_(user, payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const queueItems = readSheetObjects_('OutboundQueue', true);
    const queueItem = queueItems.find(q =>
      (payload.queueId && String(q.QueueID) === String(payload.queueId)) ||
      (payload.transferId && String(q.ResourceID) === String(payload.transferId))
    );
    if (!queueItem) throwAppError_('NOT_FOUND', 'ไม่พบคิวส่งข้อมูลของใบส่งมอบนี้');

    // Guard: if transfer is already confirmed/received at IMS, do not re-dispatch duplicate
    if (String(queueItem.ResourceType || '').toUpperCase() === 'TRANSFER') {
      const curTrf = readSheetObjects_('Transfers', true).find(t => String(t.TransferID) === String(queueItem.ResourceID));
      if (curTrf) {
        const st = String(curTrf.Status || '');
        if (['Pending Receipt', 'Partially Received', 'Fully Received'].includes(st)) {
          return { status: 'ALREADY_CONFIRMED', transferStatus: st, idempotencyKey: queueItem.IdempotencyKey };
        }
        if (st === 'Cancelled Before Receipt') {
          throwAppError_('INVALID_STATE', 'ใบส่งมอบนี้ถูกยกเลิกแล้ว ไม่สามารถส่งซ้ำได้');
        }
      }
    }
    const res = dispatchSingleQueueItem_(queueItem.QueueID);
    invalidateProdCacheVersion_();
    return res;
  } finally {
    lock.releaseLock();
  }
}

function cancelTransfer_(user, payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const transferId = String(payload.transferId || '');
    const trf = readSheetObjects_('Transfers', true).find(t => String(t.TransferID) === transferId);
    if (!trf) throwAppError_('NOT_FOUND', 'ไม่พบใบส่งมอบ');
    if (['Partially Received', 'Fully Received', 'Cancelled Before Receipt'].includes(String(trf.Status))) {
      throwAppError_('ALREADY_RECEIVED', 'ไม่สามารถยกเลิกใบส่งมอบในสถานะ ' + trf.Status);
    }
    if (String(trf.Status) === 'Pending Receipt') {
      throwAppError_('SENT_TO_IMS_LOCKED', 'ใบส่งมอบนี้ถูกส่งถึงคิวคลัง IMS แล้ว (Pending Receipt) และยังไม่มีช่องทางยืนยันยกเลิกกับ IMS จึงไม่สามารถคืนยอดฝั่งผลิตได้เพื่อป้องกันสต็อกซ้ำ กรุณาจัดการผ่านคลัง IMS');
    }
    const now = nowIso_();
    const lines = readSheetObjects_('TransferLines', true).filter(l => String(l.TransferID) === transferId);
    const lots = readSheetObjects_('FinishedLots', true);
    lines.forEach(ln => {
      if (String(ln.Status || '') === 'Cancelled') return;
      const lot = lots.find(l => String(l.FinishedLotID) === String(ln.FinishedLotID));
      if (lot) {
        const goodCap = Number(lot.GoodRolls || lot.ProducedRolls || 0);
        const restored = Number(lot.AvailableForTransferQty || 0) + Number(ln.Qty || 0);
        const capped = goodCap > 0 ? Math.min(goodCap, restored) : restored;
        lot.AvailableForTransferQty = capped;
        updateRowObjectByKey_('FinishedLots', 'FinishedLotID', lot.FinishedLotID, {
          AvailableForTransferQty: capped,
          Status: capped > 0 ? 'READY_FOR_TRANSFER' : (lot.Status || 'TRANSFERRED')
        });
      }
      updateRowObjectByKey_('TransferLines', 'TransferLineID', ln.TransferLineID, { Status: 'Cancelled', UpdatedAt: now });
    });
    updateRowObjectByKey_('Transfers', 'TransferID', transferId, { Status: 'Cancelled Before Receipt', UpdatedAt: now });
    readSheetObjects_('OutboundQueue', true)
      .filter(q => String(q.ResourceID) === transferId && ['QUEUED', 'ERROR'].includes(String(q.Status)))
      .forEach(q => updateRowObjectByKey_('OutboundQueue', 'QueueID', q.QueueID, { Status: 'CANCELLED', LastError: 'Cancelled by ' + user.Username }));
    writeAudit_(user.Username, user.RoleCode, 'TRANSFER', 'CANCEL_TRANSFER', 'Transfers', transferId, payload.reason || 'ยกเลิกก่อนคลังรับ', 'ยกเลิกใบส่งมอบ ' + trf.TransferNo);
    invalidateProdCacheVersion_();
    return { transferId: transferId, status: 'Cancelled Before Receipt' };
  } finally {
    lock.releaseLock();
  }
}

function handleImsReceiptCallback_(data, reqId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const transferId = String(data.transferId || '').trim();
    const trf = readSheetObjects_('Transfers', true).find(t => String(t.TransferID) === transferId);
    if (!trf) throwAppError_('NOT_FOUND', 'ไม่พบใบโอน ' + transferId);

    const validLineIds = {};
    readSheetObjects_('TransferLines', true)
      .filter(l => String(l.TransferID) === transferId)
      .forEach(l => { validLineIds[String(l.TransferLineID)] = true; });

    const existingMirrors = readSheetObjects_('TransferReceiptsMirror', true);
    const lines = Array.isArray(data.lines) ? data.lines : [];
    const now = nowIso_();
    let updatedCount = 0;

    lines.forEach(ln => {
      const lineId = String(ln.transferLineId || '').trim();
      if (lineId && !validLineIds[lineId]) {
        throwAppError_('LINE_MISMATCH', 'TransferLineID ' + lineId + ' ไม่ได้อยู่ในใบโอน ' + transferId);
      }
      const recStatus = String(ln.receiptStatus || 'RECEIVED');
      const imsRef = String(ln.imsReceiptReference || data.imsReceiptReference || '');
      const dupMirror = existingMirrors.find(m =>
        String(m.TransferID) === transferId &&
        String(m.TransferLineID) === lineId &&
        String(m.IMSReceiptReference || '') === imsRef &&
        String(m.ReceiptStatus || '') === recStatus
      );
      if (!dupMirror) {
        appendRowObject_('TransferReceiptsMirror', {
          ReceiptMirrorID: generateUuid_('MRR'),
          TransferID: transferId,
          TransferLineID: lineId,
          IMSReceiptReference: imsRef,
          AcceptedQty: Number(ln.receivedQuantity || 0),
          RejectedQty: Number(ln.heldQuantity || 0),
          ReceiptStatus: recStatus,
          LastSyncedAt: now
        });
      }
      if (lineId) {
        updateRowObjectByKey_('TransferLines', 'TransferLineID', lineId, {
          Status: recStatus,
          UpdatedAt: now
        });
        updatedCount++;
      }
    });
    if (data.overallStatus) {
      updateRowObjectByKey_('Transfers', 'TransferID', transferId, { Status: data.overallStatus, UpdatedAt: now });
    }
    invalidateProdCacheVersion_();
    return { transferId: transferId, updatedLines: updatedCount, syncedAt: now };
  } finally {
    lock.releaseLock();
  }
}

function getPrintableTransfer_(params) {
  const trf = readSheetObjects_('Transfers').find(t => String(t.TransferID) === String(params.transferId) || String(t.TransferNo) === String(params.transferNo));
  if (!trf) throwAppError_('NOT_FOUND', 'ไม่พบใบส่งมอบสำหรับพิมพ์');
  const lines = readSheetObjects_('TransferLines').filter(l => String(l.TransferID) === String(trf.TransferID));
  return { transfer: trf, lines: lines };
}

// ============================================================================
// [ZONE: ADMIN, SETTINGS, BACKUP, AUDIT & NOTIFICATIONS]

function getUsersAndEmployees_() {
  const users = readSheetObjects_('Users').map(u => ({
    UserID: u.UserID,
    Username: u.Username,
    FullName: u.FullName,
    Email: u.Email || '',
    Department: u.Department || '',
    RoleCode: u.RoleCode,
    Status: u.Status,
    LastLoginAt: u.LastLoginAt || ''
  }));
  const roles = readSheetObjects_('Roles').map(r => ({ RoleCode: r.RoleCode, RoleName: r.RoleName }));
  const employees = readSheetObjects_('EmployeeMaster');
  return { users: users, roles: roles, employees: employees };
}

function saveUserAccount_(actor, payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const username = String(payload.username || '').trim();
    const fullName = String(payload.fullName || '').trim();
    const roleCode = String(payload.roleCode || '').trim().toUpperCase();
    const dept = String(payload.department || '').trim();
    const email = String(payload.email || '').trim();
    const status = String(payload.status || 'ACTIVE').trim().toUpperCase();
    const password = String(payload.password || '');
    const empId = String(payload.employeeId || '').trim();
    const salesCode = String(payload.salesCode || '').trim();

    if (!username || !fullName || !roleCode) {
      throwAppError_('INVALID_INPUT', 'กรุณากรอก Username, ชื่อ-นามสกุล และ Role');
    }
    if (!ROLE_MODULE_MATRIX[roleCode]) {
      throwAppError_('INVALID_ROLE', 'RoleCode ไม่ถูกต้อง: ' + roleCode);
    }

    const users = readSheetObjects_('Users');
    const existing = users.find(u =>
      (payload.userId && String(u.UserID) === String(payload.userId)) ||
      String(u.Username || '').toLowerCase() === username.toLowerCase()
    );
    const now = nowIso_();

    if (existing) {
      if (String(existing.UserID) === String(actor.UserID) && status !== 'ACTIVE') {
        throwAppError_('INVALID_ACTION', 'ไม่สามารถระงับบัญชีของตนเองได้');
      }
      const dupOther = users.find(u =>
        String(u.UserID) !== String(existing.UserID) &&
        String(u.Username || '').toLowerCase() === username.toLowerCase()
      );
      if (dupOther) {
        throwAppError_('DUPLICATE_USERNAME', 'Username "' + username + '" ถูกใช้งานโดยบัญชีอื่นแล้ว');
      }
      const upd = {
        Username: username,
        FullName: fullName,
        Email: email,
        Department: dept,
        SalesCode: payload.salesCode !== undefined ? salesCode : String(existing.SalesCode || ''),
        RoleCode: roleCode,
        Status: status,
        UpdatedAt: now,
        UpdatedBy: actor.Username
      };
      if (password) {
        const salt = Utilities.getUuid().replace(/-/g, '');
        upd.PasswordSalt = salt;
        upd.PasswordHash = sha256Hex_(password + salt);
        upd.MustChangePassword = false;
        upd.FailedAttempts = 0;
      }
      updateRowObjectByKey_('Users', 'UserID', existing.UserID, upd);
      if (status !== 'ACTIVE' || String(existing.RoleCode) !== roleCode) {
        readSheetObjects_('Sessions').filter(s => String(s.UserID) === String(existing.UserID) && String(s.Status) === 'ACTIVE')
          .forEach(s => updateRowObjectByKey_('Sessions', 'SessionID', s.SessionID, { Status: 'REVOKED', RevokedAt: now }));
      }
      writeAudit_(actor.Username, actor.RoleCode, 'ADMIN', 'UPDATE_USER', 'Users', existing.UserID, '', 'อัปเดตผู้ใช้ ' + username + ' (' + roleCode + ')');
    } else {
      if (!password) throwAppError_('PASSWORD_REQUIRED', 'กรุณากำหนดรหัสผ่านสำหรับผู้ใช้ใหม่');
      const newUserId = generateUuid_('USR');
      const salt = Utilities.getUuid().replace(/-/g, '');
      appendRowObject_('Users', {
        UserID: newUserId,
        Username: username,
        FullName: fullName,
        Email: email,
        Department: dept || 'Production',
        RoleCode: roleCode,
        PasswordHash: sha256Hex_(password + salt),
        PasswordSalt: salt,
        MustChangePassword: false,
        FailedAttempts: 0,
        Status: status,
        CreatedAt: now,
        CreatedBy: actor.Username,
        UpdatedAt: now,
        UpdatedBy: actor.Username
      });
      writeAudit_(actor.Username, actor.RoleCode, 'ADMIN', 'CREATE_USER', 'Users', newUserId, '', 'สร้างผู้ใช้ ' + username + ' (' + roleCode + ')');
    }

    const emps = readSheetObjects_('EmployeeMaster');
    const empMatch = emps.find(e => (empId && String(e.EmployeeID) === empId) || String(e.SystemUsername || '').toLowerCase() === username.toLowerCase());
    if (!empMatch && (empId || payload.addToEmployeeMaster)) {
      const finalEmpId = empId || ('EMP-' + String(emps.length + 1).padStart(3, '0'));
      appendRowObject_('EmployeeMaster', {
        EmpRecordID: generateUuid_('EMPR'),
        EmployeeID: finalEmpId,
        EmployeeName: fullName,
        Department: dept || 'ฝ่ายผลิต',
        Position: roleCode,
        EmploymentStatus: status,
        SystemUsername: username,
        CreatedAt: now,
        CreatedBy: actor.Username,
        UpdatedAt: now,
        UpdatedBy: actor.Username
      });
    }

    return getUsersAndEmployees_();
  } finally {
    lock.releaseLock();
  }
}
// ============================================================================

function getIntegrationSettings_() {
  const props = PropertiesService.getScriptProperties();
  return {
    imsUrl: props.getProperty('IMS_WEBAPP_URL') || APP_CONFIG.DEFAULT_IMS_URL,
    costingUrl: props.getProperty('COSTING_WEBAPP_URL') || APP_CONFIG.DEFAULT_COSTING_URL,
    externalScannerUrl: props.getProperty('EXTERNAL_SCANNER_URL') || '',
    hasBridgeSecret: Boolean(props.getProperty('BRIDGE_SHARED_SECRET'))
  };
}

function saveIntegrationSettings_(user, payload, requestId) {
  const props = PropertiesService.getScriptProperties();
  if (payload.imsUrl !== undefined && String(payload.imsUrl).trim()) props.setProperty('IMS_WEBAPP_URL', String(payload.imsUrl).trim());
  if (payload.costingUrl !== undefined && String(payload.costingUrl).trim()) props.setProperty('COSTING_WEBAPP_URL', String(payload.costingUrl).trim());
  if (payload.externalScannerUrl !== undefined) props.setProperty('EXTERNAL_SCANNER_URL', String(payload.externalScannerUrl || '').trim());
  if (payload.bridgeSecret) props.setProperty('BRIDGE_SHARED_SECRET', String(payload.bridgeSecret).trim());
  invalidateProdCacheVersion_();
  writeAudit_(user.Username, user.RoleCode, 'ADMIN', 'SAVE_INTEGRATION_SETTINGS', 'ScriptProperties', 'BRIDGE', '', 'อัปเดตค่าการเชื่อมต่อระบบ');
  return getIntegrationSettings_();
}

function runBackup_(user, requestId) {
  const startedAt = nowIso_();
  const stamp = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyyMMdd_HHmmss');
  const file = DriveApp.getFileById(APP_CONFIG.SPREADSHEET_ID);
  const folder = DriveApp.getFolderById(APP_CONFIG.BACKUP_FOLDER_ID);
  const copy = file.makeCopy('BACKUP_JSV_PROD_' + stamp, folder);
  const completedAt = nowIso_();
  appendRowObject_('BackupHistory', {
    BackupID: generateUuid_('BKP'),
    BackupType: 'MANUAL_DAILY',
    FileID: copy.getId(),
    StartedAt: startedAt,
    CompletedAt: completedAt,
    VerificationStatus: 'VERIFIED',
    Error: ''
  });
  writeAudit_(user.Username, user.RoleCode, 'ADMIN', 'BACKUP', 'BackupHistory', copy.getId(), '', 'สำรองฐานข้อมูล: ' + copy.getName());
  return { fileId: copy.getId(), fileName: copy.getName(), fileUrl: copy.getUrl() };
}

function getAuditHistory_(params) {
  const logs = readSheetObjects_('AuditLogs');
  logs.sort((a, b) => String(b.ActionTimestamp || '').localeCompare(String(a.ActionTimestamp || '')));
  return { items: logs.slice(0, 100) };
}

function getNotifications_(user) {
  const all = readSheetObjects_('Notifications').filter(n => !n.RecipientID || String(n.RecipientID) === String(user.UserID) || String(n.RecipientID) === String(user.RoleCode));
  all.sort((a, b) => String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || '')));
  return { items: all.slice(0, 30), unreadCount: all.filter(n => !n.ReadAt).length };
}

function markNotificationRead_(user, payload) {
  updateRowObjectByKey_('Notifications', 'NotificationID', payload.notificationId, { ReadAt: nowIso_() });
  return { ok: true };
}

function writeAudit_(actor, role, moduleName, actionType, targetTable, targetPk, reason, details) {
  try {
    appendRowObject_('AuditLogs', {
      AuditID: generateUuid_('AUD'),
      ActionTimestamp: nowIso_(),
      ActorUsername: actor,
      ActorRole: role,
      Module: moduleName,
      ActionType: actionType,
      TargetTable: targetTable,
      TargetPrimaryKey: targetPk,
      DetailsJson: JSON.stringify({ reason: reason, details: details })
    });
  } catch (e) {}
}

function logError_(actor, fnName, err, ctx) {
  try {
    appendRowObject_('ErrorLogs', {
      ErrorID: generateUuid_('ERR'),
      ErrorTimestamp: nowIso_(),
      ActorUsername: actor,
      FunctionName: fnName,
      ErrorMessage: err.message || String(err),
      StackTrace: (err.stack || '').slice(0, 1000),
      ContextJson: JSON.stringify(ctx || {})
    });
  } catch (e) {}
}

function generateUuid_(prefix) {
  const uid = Utilities.getUuid().replace(/-/g, '').slice(0, 12).toUpperCase();
  return (prefix ? prefix + '-' : '') + uid;
}

function nowIso_() {
  return formatIso_(new Date());
}

function formatIso_(dt) {
  return Utilities.formatDate(dt, APP_CONFIG.TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function todayStr_() {
  return Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd');
}


// ============================================================================
// [ZONE: PHASE 2 — ANALYTICS, APPROVAL CENTER, SAMPLE, OT, QUALITY, REPORTS, COSTING, RELIABILITY]
// ============================================================================

function authorizeAndRunQueue() {
  installQueueTrigger_();
  return processOutboundQueueTrigger_();
}

function getDashboardAnalytics_(user, params) {
  const t0 = Date.now();
  const startDate = String(params.startDate || '').slice(0, 10);
  const endDate = String(params.endDate || '').slice(0, 10);
  const shiftFilter = String(params.shiftCode || '').trim();
  const machineFilter = String(params.machineCode || '').trim();

  const ver = getProdCacheVersion_();
  const dashKey = 'PROD_DASH_' + ver + '_' + String((user && user.RoleCode) || '') + '_' + startDate + '_' + endDate + '_' + shiftFilter + '_' + machineFilter;
  if (!(params && params.forceRefresh === true)) {
    try {
      const cached = CacheService.getScriptCache().get(dashKey);
      if (cached) {
        _REQ_VIEW_CACHE_HIT_ = true;
        const parsed = JSON.parse(cached);
        parsed.perfMetrics = { elapsedMs: Date.now() - t0, cacheHit: true };
        return parsed;
      }
    } catch (e) {}
  }

  const inRange = (dStr) => {
    const d = String(dStr || '').slice(0, 10);
    if (!d) return true;
    if (startDate && d < startDate) return false;
    if (endDate && d > endDate) return false;
    return true;
  };

  const allSOs = readSheetObjects_('SalesOrders');
  const sos = allSOs.filter(s => inRange(s.OrderDate || s.CreatedAt));
  const jobs = readSheetObjects_('ProductionJobs').filter(j => {
    if (!inRange(j.PlannedStartDate || j.JobDate || j.CreatedAt)) return false;
    if (!machineFilter) return true;
    const rawM = String(j.ActualMachineCode || j.PlannedMachineCode || '');
    return rawM.split(',').map(s => s.trim()).indexOf(machineFilter) >= 0;
  });
  const jumbos = readSheetObjects_('JumboProduction').filter(j => inRange(j.ProductionDate || j.CreatedAt) && (!shiftFilter || String(j.ShiftCode || '') === shiftFilter) && (!machineFilter || String(j.MachineCode || '') === machineFilter));
  const entries = readSheetObjects_('ProductionEntries').filter(e => inRange(e.ProductionDate || e.EnteredAt) && (!shiftFilter || String(e.Shift || e.ShiftCode || '') === shiftFilter) && (!machineFilter || String(e.MachineCode || '') === machineFilter));
  const lots = readSheetObjects_('FinishedLots');
  const transfers = readSheetObjects_('Transfers').filter(t => inRange(t.CreatedAt));
  const quality = readSheetObjects_('ProductionQualityRecords').filter(q => inRange(q.RecordDate || q.CreatedAt));
  const exceptions = readSheetObjects_('ProductionExceptions').filter(x => inRange(x.ExceptionDate || x.CreatedAt));

  const jumboKg = jumbos.reduce((s, j) => s + Number(j.ActualWeightKg || j.NetWeightKg || 0), 0);
  const rewindRolls = entries.reduce((s, e) => s + Number(e.GoodQty || e.OutputRolls || 0), 0);
  const rewindKg = entries.reduce((s, e) => s + Number(e.ActualWeightKG || e.OutputWeightKg || 0), 0);
  const scrapKg = entries.reduce((s, e) => s + Number(e.OffGradeQty || e.ScrapWeightKg || 0), 0) + jumbos.reduce((s, j) => s + Number(j.ScrapWeightKg || 0), 0) + quality.reduce((s, q) => s + Number(q.WeightKg || 0), 0);
  const yieldPct = (rewindKg + scrapKg) > 0 ? Number(((rewindKg / (rewindKg + scrapKg)) * 100).toFixed(1)) : null;

  const dailyMap = {};
  jumbos.forEach(j => {
    const d = String(j.ProductionDate || j.CreatedAt || '').slice(0, 10);
    if (!d) return;
    if (!dailyMap[d]) dailyMap[d] = { date: d, jumboKg: 0, rewindKg: 0, rolls: 0 };
    dailyMap[d].jumboKg += Number(j.ActualWeightKg || j.NetWeightKg || 0);
  });
  entries.forEach(e => {
    const d = String(e.ProductionDate || e.EnteredAt || '').slice(0, 10);
    if (!d) return;
    if (!dailyMap[d]) dailyMap[d] = { date: d, jumboKg: 0, rewindKg: 0, rolls: 0 };
    dailyMap[d].rewindKg += Number(e.ActualWeightKG || e.OutputWeightKg || 0);
    dailyMap[d].rolls += Number(e.GoodQty || e.OutputRolls || 0);
  });
  const dailySeries = Object.keys(dailyMap).sort().map(k => dailyMap[k]);

  const machineMap = {};
  entries.forEach(e => {
    const m = String(e.MachineCode || 'N/A');
    if (!machineMap[m]) machineMap[m] = { machine: m, rolls: 0, kg: 0 };
    machineMap[m].rolls += Number(e.GoodQty || e.OutputRolls || 0);
    machineMap[m].kg += Number(e.ActualWeightKG || e.OutputWeightKg || 0);
  });
  const machineSeries = Object.keys(machineMap).sort().map(k => machineMap[k]);

  // Reuse already-loaded allSOs & exclude removed OT module
  const pendingSoPrice = allSOs.filter(s => ['PENDING_APPROVAL', 'Pending Price Approval'].includes(String(s.ApprovalStatus))).length;
  const pendingSamples = readSheetObjects_('SampleRequests').filter(s => String(s.ApprovalStatus) === 'Pending Approval').length;
  const pendingReqs = readSheetObjects_('ApprovalRequests').filter(a => String(a.Status) === 'PENDING' && String(a.RequestType || '').toUpperCase() !== 'OT').length;

  // Admin Ops Monitoring metrics (real row counts from OutboundQueue, CostingOutboundQueue, DailyResinRequests, Transfers)
  const roleUpper = String((user && user.RoleCode) || '').toUpperCase();
  const isAdminOps = roleUpper === 'ADMIN';
  let adminOps = null;
  if (isAdminOps) {
    const allTransfers = readSheetObjects_('Transfers');
    const outQueue = readSheetObjects_('OutboundQueue');
    const costQueue = readSheetObjects_('CostingOutboundQueue');
    const resinReqs = readSheetObjects_('DailyResinRequests');

    const imsPendingTransfers = allTransfers.filter(t => ['Pending Receipt', 'Transmission Error', 'Queued'].includes(String(t.Status))).length;
    const imsQueuePending = outQueue.filter(q => ['QUEUED', 'ERROR', 'RETRY', 'FAILED'].includes(String(q.Status || '').toUpperCase())).length;
    const failedOutbound = outQueue.filter(q => ['ERROR', 'FAILED'].includes(String(q.Status || '').toUpperCase())).length;
    const failedCosting = costQueue.filter(q => ['ERROR', 'FAILED'].includes(String(q.Status || '').toUpperCase())).length;
    const failedResinSync = resinReqs.filter(r => ['IMS_ERROR', 'UPDATE_FAILED'].includes(String(r.ImsSyncStatus || '').toUpperCase())).length;
    const cancelledResinCount = resinReqs.filter(r => {
      const st = String(r.Status || '').trim();
      return st === 'คลังยกเลิกแล้ว' || st === 'ไม่อนุมัติ';
    }).length;
    const pendingResinCount = resinReqs.filter(r => {
      const st = String(r.Status || '').trim();
      const up = st.toUpperCase();
      return st === 'รอคลังตรวจสอบ' || ['PENDING_APPROVAL', 'SUBMITTED', 'PENDING'].includes(up);
    }).length;

    adminOps = {
      imsPendingTransfers: imsPendingTransfers,
      imsQueuePending: imsQueuePending,
      failedOutbound: failedOutbound,
      failedCosting: failedCosting,
      failedResinSync: failedResinSync,
      totalFailedSync: failedOutbound + failedCosting + failedResinSync,
      cancelledResinCount: cancelledResinCount,
      pendingResinCount: pendingResinCount
    };
  }

  const result = {
    kpi: {
      totalSO: sos.length,
      pendingSoPrice: pendingSoPrice,
      openJobs: jobs.filter(j => !['CLOSED', 'COMPLETED'].includes(String(j.JobStatus || j.Status || '').toUpperCase())).length,
      closedJobs: jobs.filter(j => ['CLOSED', 'COMPLETED'].includes(String(j.JobStatus || j.Status || '').toUpperCase())).length,
      jumboRolls: jumbos.length,
      jumboKg: Number(jumboKg.toFixed(2)),
      rewindRolls: rewindRolls,
      rewindKg: Number(rewindKg.toFixed(2)),
      scrapKg: Number(scrapKg.toFixed(2)),
      yieldPct: yieldPct,
      readyLots: lots.filter(l => Number(l.AvailableForTransferQty || l.AvailableRolls || 0) > 0 && String(l.LotStatus) !== 'Pending Backdate Approval').length,
      transferPending: transfers.filter(t => ['Pending Receipt', 'Transmission Error', 'Queued'].includes(String(t.Status))).length,
      transferError: transfers.filter(t => String(t.Status) === 'Transmission Error').length,
      openExceptions: exceptions.filter(x => String(x.ResolvedStatus) !== 'RESOLVED').length,
      totalPendingApprovals: pendingSoPrice + pendingSamples + pendingReqs
    },
    adminOps: adminOps,
    dailySeries: dailySeries,
    machineSeries: machineSeries,
    sidebarBadges: computeProdSidebarBadges_(user),
    perfMetrics: { elapsedMs: Date.now() - t0, cacheHit: false }
  };
  try {
    const latestVer = getProdCacheVersion_();
    const writeDashKey = 'PROD_DASH_' + latestVer + '_' + String((user && user.RoleCode) || '') + '_' + startDate + '_' + endDate + '_' + shiftFilter + '_' + machineFilter;
    const raw = JSON.stringify(result);
    if (raw.length <= 90000) {
      CacheService.getScriptCache().put(writeDashKey, raw, 90);
    }
  } catch (e) {}
  return result;
}

function canSeePricingRole_(user) {
  const role = String((user && user.RoleCode) || '').trim().toUpperCase();
  return ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'SALES'].includes(role);
}

function resolveQuotationWorkflowStage_(q) {
  const explicit = String((q && q.WorkflowStage) || '').trim().toUpperCase();
  if (explicit) return explicit;
  const ap = String((q && q.ApprovalStatus) || '').trim().toUpperCase();
  if (ap === 'APPROVED') return 'APPROVED';
  if (ap === 'PENDING_APPROVAL') return 'PENDING_APPROVAL';
  if (ap === 'REJECTED') return 'REJECTED';
  if (ap === 'CANCELLED') return 'CANCELLED';
  return 'DRAFT';
}

function getApprovalCenter_(user) {
  const items = [];
  const showPrice = canSeePricingRole_(user);
  const pendingReqs = readSheetObjects_('ApprovalRequests').filter(a => String(a.Status || '').toUpperCase() === 'PENDING');
  const soReqReasonMap = {};
  pendingReqs.forEach(a => {
    if (String(a.ResourceType || '').toUpperCase() === 'SALES_ORDER') {
      soReqReasonMap[String(a.ResourceID)] = a.Reason || '';
    }
  });
  const soItemsBySoId = {};
  readSheetObjects_('SalesOrderItems').forEach(l => {
    const k = String(l.SOID || '');
    if (!soItemsBySoId[k]) soItemsBySoId[k] = [];
    soItemsBySoId[k].push(l);
  });

  // 1. SO_PRICE (Source of truth: SalesOrders — NEVER duplicated from ApprovalRequests)
  readSheetObjects_('SalesOrders').filter(s => ['PENDING_APPROVAL', 'Pending Price Approval'].includes(String(s.ApprovalStatus))).forEach(s => {
    const lines = soItemsBySoId[String(s.SOID)] || [];
    const mappedLines = lines.map(l => ({
      itemCode: l.ItemCode || '',
      itemName: l.ItemName || '',
      spec: l.Specification || l.ItemName || '',
      qty: Number(l.Quantity || 0),
      unit: l.PackagingUnit || 'ม้วน',
      unitPrice: showPrice ? Number(l.UnitPrice || 0) : null,
      minPolicyPrice: showPrice ? Number(l.MinPolicyPrice || 0) : null,
      belowMin: Number(l.MinPolicyPrice || 0) > 0 && Number(l.UnitPrice || 0) < Number(l.MinPolicyPrice || 0)
    }));
    const lineSummary = lines.slice(0, 2).map(l =>
      (l.ItemCode || '') + ' ' + Number(l.Quantity || 0) + ' ' + (l.PackagingUnit || 'ม้วน') +
      (showPrice ? (' @฿' + Number(l.UnitPrice || 0).toFixed(2) + (Number(l.MinPolicyPrice || 0) > 0 ? ' (เกณฑ์ ฿' + Number(l.MinPolicyPrice).toFixed(2) + ')' : '')) : '')
    ).join(', ');
    const appType = String(s.ApprovalType || '').toUpperCase();
    const isCreditOnly = appType === 'CREDIT_OVERRIDE';
    const isBoth = appType === 'BOTH';
    const aprItemType = (isCreditOnly || isBoth) ? 'SO_CREDIT' : 'SO_PRICE';
    const reasonText = [s.CreditOverrideReason, s.PriceOverrideReason, soReqReasonMap[String(s.SOID)]].filter(Boolean)[0] || (isCreditOnly ? 'เกินวงเงิน / มียอดเกินกำหนดใน Express' : 'ราคาขายต่ำกว่านโยบายขั้นต่ำ');
    const titlePrefix = isBoth ? 'อนุมัติปลดล็อกวงเงิน + ราคาพิเศษ: ' : (isCreditOnly ? 'ปลดล็อกวงเงินเครดิต (Override): ' : 'อนุมัติราคาขายต่ำกว่านโยบาย: ');
    items.push({
      itemType: aprItemType, id: s.SOID, docNo: s.SONumber,
      customerName: s.CustomerName || '-',
      approvalType: appType || 'PRICE_BELOW_POLICY',
      creditCheckStatus: s.CreditCheckStatus || '',
      shortTitle: (s.CustomerName || '-') + (lines.length ? (' (' + lines.length + ' รายการ)') : ''),
      title: titlePrefix + (s.CustomerName || '-'),
      requestedBy: s.SalesUsername || s.Salesperson || s.CreatedBy, createdAt: s.CreatedAt,
      totalAmount: showPrice ? Number(s.TotalAmount || 0) : null,
      reason: reasonText,
      lines: mappedLines,
      canSeePrice: showPrice,
      detail: (showPrice ? ('ยอดรวม ฿' + Number(s.TotalAmount || 0).toLocaleString('th-TH')) : 'รายการขออนุมัติ SO') +
        (lineSummary ? ' | ' + lineSummary : '') +
        ' | เหตุผล: ' + reasonText
    });
  });

  // 1b. QUOTATION (Only quotations explicitly submitted for manager approval after customer acceptance, or legacy PENDING_APPROVAL)
  try {
    ensureQuotationSheets_();
    const allQtItems = readSheetObjects_('QuotationItems');
    const qtLinesMap = {};
    allQtItems.forEach(l => {
      const k = String(l.QuoteID || '');
      if (!qtLinesMap[k]) qtLinesMap[k] = [];
      qtLinesMap[k].push(l);
    });
    readSheetObjects_('Quotations').filter(q => {
      if (String(q.Status || 'ACTIVE').toUpperCase() === 'DELETED') return false;
      const wf = resolveQuotationWorkflowStage_(q);
      return wf === 'PENDING_APPROVAL';
    }).forEach(q => {
      const qLines = (qtLinesMap[String(q.QuoteID)] || []).sort((a, b) => Number(a.LineNo || 0) - Number(b.LineNo || 0));
      const mappedLines = qLines.map(l => {
        const qty = Number(l.Quantity || 0);
        const up = Number(l.UnitPrice || 0);
        const disc = Number(l.Discount || 0);
        const eff = qty > 0 ? ((qty * up - disc) / qty) : up;
        const minP = Number(l.MinPolicyPrice || 0);
        const pass = l.PolicyPass === true || String(l.PolicyPass).toUpperCase() === 'TRUE' || (minP <= 0 || eff >= minP);
        return {
          itemCode: l.ItemCode || '',
          itemName: l.ItemName || '',
          spec: l.SpecNotes || l.ItemName || '',
          qty: qty,
          unit: l.Unit || 'ม้วน',
          unitPrice: showPrice ? up : null,
          effectivePrice: showPrice ? Number(eff.toFixed(2)) : null,
          minPolicyPrice: showPrice ? minP : null,
          policyPass: pass
        };
      });
      const belowCnt = mappedLines.filter(x => !x.policyPass).length;
      const revNo = Number(q.CurrentRevNo || 1);
      items.push({
        itemType: 'QUOTATION', id: q.QuoteID, docNo: q.QuoteNumber,
        customerName: q.CustomerName || '-',
        shortTitle: (q.CustomerName || '-') + ' (Rev.' + revNo + (belowCnt > 0 ? ' · ต่ำกว่าเกณฑ์ ' + belowCnt + ' รายการ' : ' · ผ่านเกณฑ์') + ')',
        title: 'อนุมัติใบเสนอราคา: ' + (q.CustomerName || '-'),
        requestedBy: q.SubmittedForApprovalBy || q.SalesUsername || q.CreatedBy || '-',
        createdAt: q.SubmittedForApprovalAt || q.UpdatedAt || q.CreatedAt,
        totalAmount: showPrice ? Number(q.GrandTotal || 0) : null,
        afterDiscount: showPrice ? Number(q.AfterDiscount || 0) : null,
        paymentTerm: q.PaymentTerm || 'CREDIT',
        creditDays: Number(q.CreditDays || 0),
        currentRevNo: revNo,
        customerAcceptedAt: q.CustomerAcceptedAt || '',
        customerAcceptanceNote: q.CustomerAcceptanceNote || '',
        pricePolicyStatus: String(q.PricePolicyCheckStatus || (belowCnt > 0 ? 'FAIL_BELOW_MIN' : 'PASS')),
        reason: q.PriceOverrideReason || q.RemarksText || '',
        lines: mappedLines,
        canSeePrice: showPrice,
        detail: 'ลูกค้าตกลงฉบับที่ ' + revNo + (belowCnt > 0 ? (' | ต่ำกว่าเกณฑ์ ' + belowCnt + ' รายการ') : ' | ผ่านเกณฑ์ราคาทั้งหมด')
      });
    });
  } catch (eQtApr) {}

  // 2. JOB_REOPEN & 3. BACKDATED_REWIND (Strict ResourceType classification — skip SALES_ORDER, QUOTATION & OT)
  const seenBackdatedLots = {};
  const jobsById = {};
  readSheetObjects_('ProductionJobs').forEach(j => { jobsById[String(j.JobID || '')] = j; });
  pendingReqs.forEach(a => {
    const rType = String(a.ResourceType || '').toUpperCase();
    const act = String(a.Action || '').toUpperCase();
    if (rType === 'SALES_ORDER' || rType === 'QUOTATION' || rType === 'OT') return;
    if (rType === 'JOB' || rType === 'PRODUCTION_JOB' || act === 'REOPEN_JOB') {
      const jb = jobsById[String(a.ResourceID || '')] || {};
      items.push({
        itemType: 'JOB_REOPEN',
        id: a.ResourceID, approvalId: a.ApprovalID, docNo: jb.JOBNumber || a.ResourceID,
        customerName: jb.CustomerName || '-',
        shortTitle: (jb.CustomerName ? (jb.CustomerName + ' · ') : '') + (jb.ItemCode || 'ขอเปิด JOB ซ้ำ'),
        title: 'ขอเปิด JOB ที่ปิดแล้วซ้ำ',
        requestedBy: a.RequestedBy, createdAt: a.CreatedAt,
        reason: a.Reason || '-',
        jobInfo: { jobNo: jb.JOBNumber || a.ResourceID, soNo: jb.SONumber || '-', customerName: jb.CustomerName || '-', itemCode: jb.ItemCode || '-', itemName: jb.ItemName || '-', targetQty: Number(jb.TargetQuantity || 0) },
        detail: a.Reason || '-'
      });
    } else if (rType === 'FINISHED_LOT' || rType === 'REWIND' || act.indexOf('BACKDATE') >= 0) {
      seenBackdatedLots[String(a.ResourceID)] = true;
      items.push({
        itemType: 'BACKDATED_REWIND',
        id: a.ResourceID, approvalId: a.ApprovalID, docNo: a.ResourceID,
        customerName: '-',
        shortTitle: 'บันทึกกรอม้วนย้อนหลัง',
        title: 'ขออนุมัติบันทึกกรอม้วนย้อนหลัง',
        requestedBy: a.RequestedBy, createdAt: a.CreatedAt,
        reason: a.Reason || '-',
        detail: a.Reason || '-'
      });
    }
  });

  // 3b. Include FinishedLots in PENDING_APPROVAL even if no ApprovalRequests row exists (deduped)
  readSheetObjects_('FinishedLots').filter(l => String(l.Status || '') === 'PENDING_APPROVAL').forEach(l => {
    const flId = String(l.FinishedLotID || '');
    if (!flId || seenBackdatedLots[flId]) return;
    seenBackdatedLots[flId] = true;
    items.push({
      itemType: 'BACKDATED_REWIND',
      id: flId, approvalId: '', docNo: l.LOTNo || flId,
      customerName: l.JobNo || l.JobID || '-',
      shortTitle: (l.JobNo || '-') + ' · ' + (l.ItemCode || '-') + ' (' + Number(l.GoodRolls || 0) + ' ม้วน)',
      title: 'ขออนุมัติบันทึกกรอม้วนย้อนหลัง: ' + (l.JobNo || l.JobID || '-'),
      requestedBy: l.CreatedBy || '-', createdAt: l.CreatedAt || '',
      reason: 'บันทึกกรอม้วนย้อนหลัง',
      lotInfo: { lotNo: l.LOTNo || flId, jobNo: l.JobNo || '-', itemCode: l.ItemCode || '-', goodRolls: Number(l.GoodRolls || 0), weightKg: Number(l.WeightKG || 0) },
      detail: 'LOT ' + (l.LOTNo || '-') + ' | ' + (l.ItemCode || '-') + ' | ม้วนดี ' + Number(l.GoodRolls || 0) + ' ม้วน (' + Number(l.WeightKG || 0) + ' กก.)'
    });
  });

  // 4. SAMPLE (shows exact submitted approval snapshot)
  readSheetObjects_('SampleRequests').filter(s => {
    const st = String(s.ApprovalStatus || '').trim().toUpperCase();
    return st === 'PENDING APPROVAL' || st === 'PENDING_APPROVAL' || st === 'PENDING';
  }).forEach(s => {
    let snap = null;
    try { snap = s.SnapshotJson ? JSON.parse(String(s.SnapshotJson)) : null; } catch (e) {}
    const qNo = (snap && snap.quoteNumber) || s.QuoteNumber || '-';
    const priceKg = (snap && snap.offeredPricePerKg) || s.OfferedPricePerKg || 0;
    const filmW = (snap && snap.filmWeightPerRollKg) || s.FilmWeightPerRollKg || 0;
    const coreW = (snap && snap.coreWeightPerRollKg) || s.CoreWeightPerRollKg || 0;
    const grossW = (snap && snap.grossWeightPerRollKg) || s.GrossWeightPerRollKg || 0;
    const expQty = (snap && snap.expectedOrderQty) || s.ExpectedOrderQty || 0;
    const expUnit = (snap && snap.expectedOrderUnit) || s.ExpectedOrderUnit || 'ม้วน';
    const formula = (snap && snap.formulaCode) || s.FormulaCode || '-';
    items.push({
      itemType: 'SAMPLE', id: s.SampleReqID, docNo: s.SampleRequestNumber,
      customerName: s.CustomerName || '-',
      shortTitle: (s.CustomerName || '-') + ' · ' + (s.ItemCode && s.ItemCode !== 'NEW-SPEC' ? (s.ItemCode + ' ') : '') + (s.ItemName || ''),
      title: 'ขออนุมัติผลิตตัวอย่าง: ' + s.CustomerName + ' (อ้างอิง ' + qNo + ')',
      requestedBy: s.Salesperson || s.CreatedBy, createdAt: s.CreatedAt,
      snapshot: snap,
      canSeePrice: showPrice,
      sampleInfo: {
        quoteNumber: qNo,
        customerName: s.CustomerName || '-',
        itemCode: s.ItemCode || '',
        itemName: s.ItemName || '-',
        sampleQty: Number(s.SampleQuantity || 0),
        unit: s.Unit || 'ม้วน',
        expectedOrderQty: Number(expQty || 0),
        expectedOrderUnit: expUnit,
        formulaCode: formula,
        filmWeightKg: Number(filmW || 0),
        coreWeightKg: Number(coreW || 0),
        grossWeightKg: Number(grossW || 0),
        offeredPricePerKg: showPrice ? Number(priceKg || 0) : null,
        requiredDate: s.RequiredDate || '',
        purpose: s.Purpose || '-'
      },
      detail: `${s.ItemCode || ''} ${s.ItemName} | ขอตัวอย่าง ${s.SampleQuantity} ${s.Unit || 'ม้วน'} (คาดว่าจะสั่ง ${expQty} ${expUnit})` +
        (showPrice ? ` | เสนอ ฿${Number(priceKg).toFixed(2)}/กก.` : '') +
        ` | นน./ม้วน: ฟิล์ม ${filmW} + แกน ${coreW} = รวม ${grossW} กก. | สูตร ${formula} | วัตถุประสงค์: ${s.Purpose || '-'}`
    });
  });

  // Strict role-based filtering so each approver only sees items they are authorized to decide
  const roleUpper = String((user && user.RoleCode) || '').toUpperCase();
  const allowedApprovalTypesByRole = {
    ADMIN: ['SO_PRICE', 'SO_CREDIT', 'QUOTATION', 'JOB_REOPEN', 'BACKDATED_REWIND', 'SAMPLE'],
    EXECUTIVE: ['SO_PRICE', 'SO_CREDIT', 'QUOTATION', 'JOB_REOPEN', 'BACKDATED_REWIND', 'SAMPLE'],
    SALES_MGR: ['SO_PRICE', 'SO_CREDIT', 'QUOTATION', 'SAMPLE'],
    PROD_MGR: ['JOB_REOPEN', 'BACKDATED_REWIND', 'SAMPLE'],
    PROD_SUP: ['JOB_REOPEN', 'BACKDATED_REWIND']
  };
  const allowedTypes = allowedApprovalTypesByRole[roleUpper] || [];
  const visibleItems = items.filter(it => allowedTypes.indexOf(it.itemType) >= 0);

  // (OT removed from Approval Center per approved scope)
  visibleItems.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const counts = { ALL: visibleItems.length, SO_PRICE: 0, SO_CREDIT: 0, QUOTATION: 0, JOB_REOPEN: 0, BACKDATED_REWIND: 0, SAMPLE: 0 };
  visibleItems.forEach(it => { if (counts[it.itemType] !== undefined) counts[it.itemType]++; });
  return { items: visibleItems, counts: counts };
}

function decideApprovalCenterItem_(user, payload, requestId) {
  const itemType = String(payload.itemType || '');
  const rawDecision = String(payload.decision || 'APPROVED').toUpperCase();
  const decision = (rawDecision === 'APPROVE' || rawDecision === 'APPROVED') ? 'APPROVED' : 'REJECTED';
  const reason = String(payload.reason || '').trim();
  const now = nowIso_();

  const closeApprovalRequest_ = (resourceId, approvalId) => {
    if (approvalId) {
      updateRowObjectByKey_('ApprovalRequests', 'ApprovalID', approvalId, { Status: decision, DecidedBy: user.Username, DecidedAt: now });
      return;
    }
    readSheetObjects_('ApprovalRequests')
      .filter(a => String(a.ResourceID) === String(resourceId) && String(a.Status || '').toUpperCase() === 'PENDING')
      .forEach(a => updateRowObjectByKey_('ApprovalRequests', 'ApprovalID', a.ApprovalID, { Status: decision, DecidedBy: user.Username, DecidedAt: now }));
  };

  if (itemType === 'SO_PRICE' || itemType === 'SO_CREDIT') {
    requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
    return decidePriceApproval_(user, { soId: payload.id, decision: decision, reason: reason }, requestId);
  }
  if (itemType === 'QUOTATION') {
    requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
    return approveQuotation_(user, { quoteId: payload.id, decision: decision, remark: reason });
  }
  if (itemType === 'JOB_REOPEN') {
    requireRole_(user, ['ADMIN', 'PROD_MGR', 'EXECUTIVE']);
    const res = requestOrApproveJobReopen_(user, { jobId: payload.id, mode: 'APPROVE', decision: decision, reason: reason }, requestId);
    closeApprovalRequest_(payload.id, payload.approvalId);
    return res;
  }
  if (itemType === 'BACKDATED_REWIND') {
    requireRole_(user, ['ADMIN', 'PROD_SUP', 'PROD_MGR', 'EXECUTIVE']);
    const res = approveBackdatedRewind_(user, { finishedLotId: payload.id, decision: decision }, requestId);
    closeApprovalRequest_(payload.id, payload.approvalId);
    return res;
  }
  if (itemType === 'SAMPLE') {
    requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'PROD_MGR']);
    return decideSampleRequest_(user, { sampleReqId: payload.id, decision: decision, remark: reason }, requestId);
  }
  throwAppError_('INVALID_TYPE', 'ไม่รองรับประเภทการอนุมัติ: ' + itemType);
}

const SAMPLE_SNAPSHOT_COLUMNS_ = [
  'QuoteID', 'QuoteNumber', 'QuoteItemID', 'OfferedPricePerKg',
  'FilmWeightPerRollKg', 'CoreWeightPerRollKg', 'GrossWeightPerRollKg', 'TotalSampleWeightKg',
  'FormulaCode', 'ExpectedOrderQty', 'ExpectedOrderUnit', 'SnapshotJson', 'ApproverRole'
];

function getApprovedQuotesForSample_(user, params) {
  const scoped = filterOrdersBySalesScope_(readSheetObjects_('SalesOrders'), user, (params && params.scope) || '');
  const approvedOrders = scoped.orders.filter(o => String(o.ApprovalStatus || '').toUpperCase() === 'APPROVED');
  const allLines = readSheetObjects_('SalesOrderItems');
  const itemMap = {};
  readCachedMasterSheet_('ItemDetails', 180).forEach(it => {
    if (it.ItemCode) itemMap[String(it.ItemCode).trim().toUpperCase()] = it;
  });
  const linesBySo = {};
  allLines.forEach(l => {
    if (String(l.LineStatus || '').toUpperCase() === 'CANCELLED') return;
    const k = String(l.SOID || '');
    if (!linesBySo[k]) linesBySo[k] = [];
    const it = itemMap[String(l.ItemCode || '').trim().toUpperCase()] || {};
    const netKg = Number(l.NetFilmWeightKg || it.NetFilmWeightKg || 0);
    const coreKg = Number(l.CoreWeightKg || it.CoreWeightKg || 0);
    const grossKg = Number(l.GrossWeightKg || it.GrossWeightKg || (netKg + coreKg));
    linesBySo[k].push({
      quoteItemId: l.SOItemID,
      lineNo: l.LineNo || 1,
      itemCode: l.ItemCode,
      itemName: l.ItemName,
      specification: l.Specification || l.ItemName || '',
      unitPrice: Number(l.UnitPrice || 0),
      priceUnit: l.PriceUnit || ('บาท/' + (l.PackagingUnit || 'ม้วน')),
      offeredPricePerKg: Number(it.PricePerKg || (netKg > 0 ? (Number(l.UnitPrice || 0) / netKg) : Number(l.UnitPrice || 0))).toFixed(2),
      filmWeightPerRollKg: Number(netKg.toFixed(4)),
      coreWeightPerRollKg: Number(coreKg.toFixed(4)),
      grossWeightPerRollKg: Number(grossKg.toFixed(4)),
      formulaCode: String(it.ProductType || it.FormulaCode || 'STANDARD'),
      expectedOrderQty: Number(l.Quantity || 0),
      expectedOrderUnit: String(l.PackagingUnit || 'ม้วน')
    });
  });

  const quotes = approvedOrders
    .map(o => ({
      quoteId: o.SOID,
      quoteNumber: o.SONumber,
      quoteDate: o.SODate || String(o.CreatedAt || '').slice(0, 10),
      customerId: o.CustomerID,
      customerCode: o.CustomerCode || '',
      customerName: o.CustomerName || '',
      approvalStatus: o.ApprovalStatus,
      lines: linesBySo[String(o.SOID)] || []
    }))
    .filter(q => q.lines.length > 0);
  // Prepend approved Quotations (FM-MK-01) so Sales can request samples directly from approved QT-...
  let qtQuotes = [];
  try {
    const qtList = getQuotations_(user, { scope: (params && params.scope) || '' }).items || [];
    qtQuotes = qtList
      .filter(q => String(q.ApprovalStatus || '').toUpperCase() === 'APPROVED' && Array.isArray(q.lines) && q.lines.length > 0)
      .map(q => ({
        quoteId: q.QuoteID,
        quoteNumber: q.QuoteNumber,
        quoteDate: q.QuoteDate || String(q.CreatedAt || '').slice(0, 10),
        customerId: q.CustomerID || '',
        customerCode: q.CustomerCode || '',
        customerName: q.CustomerName || '',
        approvalStatus: q.ApprovalStatus,
        sourceType: 'QUOTATION',
        lines: (q.lines || []).map(l => {
          const netKg = Number(l.NetFilmWeightKg || 0);
          const coreKg = Number(l.CoreWeightKg || 0);
          const grossKg = Number(l.GrossWeightKg || (netKg + coreKg));
          const uPrice = Number(l.UnitPrice || 0);
          return {
            quoteItemId: l.QuoteItemID,
            lineNo: l.LineNo || 1,
            itemCode: l.ItemCode || 'NEW-SPEC',
            itemName: l.ItemName || '',
            specification: l.ItemName || '',
            unitPrice: uPrice,
            priceUnit: 'บาท/' + (l.Unit || 'ม้วน'),
            offeredPricePerKg: Number(netKg > 0 ? (uPrice / netKg) : uPrice).toFixed(2),
            filmWeightPerRollKg: Number(netKg.toFixed(4)),
            coreWeightPerRollKg: Number(coreKg.toFixed(4)),
            grossWeightPerRollKg: Number(grossKg.toFixed(4)),
            formulaCode: String(l.ProductType || 'HAND_ROLL'),
            expectedOrderQty: Number(l.Quantity || 0),
            expectedOrderUnit: String(l.Unit || 'ม้วน')
          };
        })
      }));
  } catch (eQt) {}

  return { items: qtQuotes.concat(quotes) };
}

function getSampleRequests_(userOrParams, maybeParams) {
  const hasUser = userOrParams && userOrParams.RoleCode !== undefined;
  const user = hasUser ? userOrParams : null;
  const params = hasUser ? (maybeParams || {}) : (userOrParams || {});
  ensureSheetColumns_('SampleRequests', SAMPLE_SNAPSHOT_COLUMNS_);
  let list = readSheetObjects_('SampleRequests');
  if (user && String(user.RoleCode || '').toUpperCase() === 'SALES') {
    const uName = String(user.Username || '').trim().toLowerCase();
    const uFull = String(user.FullName || '').trim().toLowerCase();
    const myCustIds = {};
    try {
      getMyCustomers_(user, { pageSize: 1000, scope: 'MINE' }).items.forEach(c => {
        if (c.CustomerID) myCustIds[String(c.CustomerID)] = true;
      });
    } catch (e) {}
    list = list.filter(s => {
      const sp = String(s.Salesperson || '').trim().toLowerCase();
      const cb = String(s.CreatedBy || s.RequestedBy || '').trim().toLowerCase();
      const ownByUser = (uName && (sp === uName || cb === uName)) ||
                        (uFull && (sp === uFull || cb === uFull)) ||
                        matchesSalesOwner_(s.Salesperson, user);
      const ownByCust = s.CustomerID && myCustIds[String(s.CustomerID)] === true;
      return ownByUser || ownByCust;
    });
  }
  if (params && params.status) list = list.filter(s => String(s.ApprovalStatus) === String(params.status));
  list.sort((a, b) => String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || '')));
  const allowPrice = !user || canSeePricingRole_(user);
  const itemsOut = allowPrice ? list : list.map(s => {
    const copy = Object.assign({}, s);
    delete copy.OfferedPricePerKg;
    if (copy.SnapshotJson) {
      try {
        const sn = JSON.parse(String(copy.SnapshotJson));
        delete sn.offeredPricePerKg;
        delete sn.unitPrice;
        copy.SnapshotJson = JSON.stringify(sn);
      } catch (e) {}
    }
    return copy;
  });
  return { items: itemsOut, canSeePrice: allowPrice };
}

function createSampleRequest_(user, payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureSheetColumns_('SampleRequests', SAMPLE_SNAPSHOT_COLUMNS_);
    const effectiveReqId = String((payload && payload._requestId) || requestId || '').trim();
    const existing = readSheetObjects_('SampleRequests', true);
    if (effectiveReqId) {
      const dup = existing.find(s => String(s.RequestID || '').trim() === effectiveReqId);
      if (dup) {
        return { sampleReqId: dup.SampleReqID, sampleRequestNumber: dup.SampleRequestNumber, _idempotentReplay: true };
      }
    }

    // 1. Approved Quote Gate OR No-Quote Sample Mode (goes to Approval Center for Manager review)
    const noQuoteMode = Boolean(payload.noQuoteMode);
    const quoteId = String(payload.quoteId || '').trim();
    const quoteItemId = String(payload.quoteItemId || '').trim();
    let quote = null;
    let qLine = null;
    if (noQuoteMode || (!quoteId && String(payload.customerName || '').trim() && String(payload.itemName || '').trim())) {
      const manualCustName = String(payload.customerName || '').trim();
      const manualItemName = String(payload.itemName || '').trim();
      if (!manualCustName) throwAppError_('INVALID_INPUT', 'กรุณาระบุชื่อลูกค้าสำหรับคำขอตัวอย่าง');
      if (!manualItemName) throwAppError_('INVALID_INPUT', 'กรุณาระบุชื่อสินค้า / สเปกตัวอย่าง');
      const allCusts = readSheetObjects_('Customers', true);
      const matchedCust = allCusts.find(c =>
        (payload.customerId && String(c.CustomerID) === String(payload.customerId)) ||
        String(c.CustomerName || '').trim().toLowerCase() === manualCustName.toLowerCase()
      );
      quote = {
        SOID: 'NO-QUOTE',
        SONumber: 'NO-QUOTE (ยังไม่มีใบเสนอราคา)',
        CustomerID: matchedCust ? String(matchedCust.CustomerID) : 'CUST-PROSPECT',
        CustomerCode: matchedCust ? String(matchedCust.ExpressCode || matchedCust.CustomerCode || '') : '',
        CustomerName: matchedCust ? String(matchedCust.CustomerName) : manualCustName
      };
      qLine = {
        SOItemID: 'MANUAL-SAMPLE',
        ItemCode: String(payload.itemCode || 'SAMPLE-NEW').trim() || 'SAMPLE-NEW',
        ItemName: manualItemName,
        Specification: String(payload.specification || manualItemName).trim(),
        Quantity: Number(payload.expectedOrderQty || 1) || 1,
        NetFilmWeightKg: Number(payload.filmWeightPerRollKg || 0) || 0,
        CoreWeightKg: Number(payload.coreWeightPerRollKg || 0) || 0,
        PackagingUnit: String(payload.expectedOrderUnit || 'ม้วน').trim()
      };
    } else {
      if (!quoteId || !quoteItemId) {
        throwAppError_('QUOTE_REQUIRED', 'ต้องอ้างอิงใบเสนอราคา (SO) หรือเลือกโหมดสร้างตัวอย่างแบบยังไม่มีใบเสนอราคา');
      }
      const qtRow = readSheetObjects_('Quotations', true).find(q => String(q.QuoteID) === quoteId || String(q.QuoteNumber) === quoteId);
      if (qtRow) {
        quote = Object.assign({}, qtRow, { SOID: qtRow.QuoteID, SONumber: qtRow.QuoteNumber });
        if (String(user.RoleCode || '').toUpperCase() === 'SALES') {
          const ownsQt = matchesSalesOwner_(qtRow.SalesUsername, user) || matchesSalesOwner_(qtRow.CreatedBy, user) || matchesSalesOwner_(qtRow.SalesFullName, user);
          if (!ownsQt) throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์ขอตัวอย่างจากใบเสนอราคาของพนักงานขายท่านอื่น');
        }
        if (String(qtRow.ApprovalStatus || '').toUpperCase() !== 'APPROVED') {
          throwAppError_('QUOTE_NOT_APPROVED', 'ใบเสนอราคา ' + qtRow.QuoteNumber + ' ยังไม่ผ่านการอนุมัติ (สถานะปัจจุบัน: ' + qtRow.ApprovalStatus + ') กรุณารอ ผจก.ฝ่ายขายอนุมัติก่อน');
        }
        const qtItem = readSheetObjects_('QuotationItems', true).find(l => String(l.QuoteItemID) === quoteItemId && String(l.QuoteID) === String(qtRow.QuoteID));
        if (!qtItem) throwAppError_('QUOTE_ITEM_NOT_FOUND', 'ไม่พบรายการสินค้าในใบเสนอราคาที่อ้างอิง');
        qLine = Object.assign({}, qtItem, {
          SOItemID: qtItem.QuoteItemID,
          SOID: qtItem.QuoteID,
          Specification: qtItem.ItemName,
          PackagingUnit: qtItem.Unit || 'ม้วน'
        });
      } else {
        quote = readSheetObjects_('SalesOrders', true).find(o => String(o.SOID) === quoteId || String(o.SONumber) === quoteId);
        if (!quote) throwAppError_('QUOTE_NOT_FOUND', 'ไม่พบใบเสนอราคา / SO ที่อ้างอิง: ' + quoteId);
        if (String(user.RoleCode || '').toUpperCase() === 'SALES') {
          const ownsQuote = matchesSalesOwner_(quote.SalesUsername, user) || matchesSalesOwner_(quote.CreatedBy, user) || matchesSalesOwner_(quote.SalesCode, user);
          if (!ownsQuote) throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์ขอตัวอย่างจากใบเสนอราคาของพนักงานขายท่านอื่น');
        }
        if (String(quote.ApprovalStatus || '').toUpperCase() !== 'APPROVED') {
          throwAppError_('QUOTE_NOT_APPROVED', 'ใบเสนอราคา ' + quote.SONumber + ' ยังไม่ผ่านการอนุมัติ (สถานะปัจจุบัน: ' + quote.ApprovalStatus + ') กรุณาไปที่ใบเสนอราคาเพื่อดำเนินการอนุมัติก่อน', { quoteId: quote.SOID, quoteNumber: quote.SONumber, approvalStatus: quote.ApprovalStatus });
        }
        qLine = readSheetObjects_('SalesOrderItems', true).find(l => String(l.SOItemID) === quoteItemId && String(l.SOID) === String(quote.SOID));
        if (!qLine) throwAppError_('QUOTE_ITEM_NOT_FOUND', 'ไม่พบรายการสินค้าในใบเสนอราคาที่อ้างอิง');
      }
    }

    // 2. Validate sample qty, expected order qty, offered price/kg, and per-roll weights (single shared formula)
    const sampleQty = Number(payload.sampleQuantity);
    if (!Number.isFinite(sampleQty) || !Number.isInteger(sampleQty) || sampleQty <= 0) {
      throwAppError_('INVALID_SAMPLE_QTY', 'จำนวนตัวอย่างที่ขอต้องเป็นจำนวนเต็มบวกมากกว่า 0');
    }
    const expectedOrderQty = Number(payload.expectedOrderQty !== undefined && payload.expectedOrderQty !== '' ? payload.expectedOrderQty : qLine.Quantity);
    if (!Number.isFinite(expectedOrderQty) || expectedOrderQty <= 0) {
      throwAppError_('INVALID_EXPECTED_QTY', 'จำนวนที่ลูกค้าคาดว่าจะสั่งซื้อต้องมากกว่า 0');
    }
    const offeredPricePerKg = Number(payload.offeredPricePerKg);
    if (!Number.isFinite(offeredPricePerKg) || offeredPricePerKg <= 0) {
      throwAppError_('INVALID_PRICE', 'กรุณาระบุราคาที่เสนอลูกค้า (บาท/กก.) มากกว่า 0');
    }
    const filmKg = Number(payload.filmWeightPerRollKg !== undefined && payload.filmWeightPerRollKg !== '' ? payload.filmWeightPerRollKg : (qLine.NetFilmWeightKg || 0));
    const coreKg = Number(payload.coreWeightPerRollKg !== undefined && payload.coreWeightPerRollKg !== '' ? payload.coreWeightPerRollKg : (qLine.CoreWeightKg || 0));
    if (!Number.isFinite(filmKg) || filmKg <= 0) throwAppError_('INVALID_WEIGHT', 'น้ำหนักฟิล์มต่อม้วน (กก.) ต้องมากกว่า 0');
    if (!Number.isFinite(coreKg) || coreKg < 0) throwAppError_('INVALID_WEIGHT', 'น้ำหนักแกนต่อม้วน (กก.) ต้องไม่ติดลบ');
    const grossKg = Number((filmKg + coreKg).toFixed(4));
    const totalSampleWeightKg = Number((grossKg * sampleQty).toFixed(2));
    const formulaCode = String(payload.formulaCode || 'STANDARD').trim();
    const expectedOrderUnit = String(payload.expectedOrderUnit || qLine.PackagingUnit || 'ม้วน').trim();
    const sampleUnit = String(payload.unit || 'ม้วน').trim();
    const purpose = String(payload.purpose || '').trim();
    if (!purpose) throwAppError_('INVALID_INPUT', 'กรุณาระบุวัตถุประสงค์ / รายละเอียดการทดสอบตัวอย่าง');

    const sampleId = generateUuid_('SMPID');
    const smpNo = nextSequence_('SMP');
    const now = nowIso_();

    // Immutable approval snapshot so manager & planner always see exact submitted data even if master changes later
    const snapshotObj = {
      quoteId: quote.SOID,
      quoteNumber: quote.SONumber,
      quoteItemId: qLine.SOItemID,
      customerId: quote.CustomerID,
      customerCode: quote.CustomerCode || '',
      customerName: quote.CustomerName || '',
      itemCode: qLine.ItemCode,
      itemName: qLine.ItemName,
      specification: String(payload.specification || qLine.Specification || qLine.ItemName || ''),
      offeredPricePerKg: Number(offeredPricePerKg.toFixed(2)),
      filmWeightPerRollKg: Number(filmKg.toFixed(4)),
      coreWeightPerRollKg: Number(coreKg.toFixed(4)),
      grossWeightPerRollKg: grossKg,
      totalSampleWeightKg: totalSampleWeightKg,
      formulaCode: formulaCode,
      sampleQuantity: sampleQty,
      sampleUnit: sampleUnit,
      expectedOrderQty: expectedOrderQty,
      expectedOrderUnit: expectedOrderUnit,
      purpose: purpose,
      requiredDate: payload.requiredDate || todayStr_(),
      salesperson: user.FullName || user.Username,
      submittedAt: now
    };

    appendRowObject_('SampleRequests', {
      SampleReqID: sampleId,
      SampleRequestNumber: smpNo,
      RequestDate: payload.requestDate || todayStr_(),
      CustomerID: quote.CustomerID,
      CustomerCode: quote.CustomerCode || '',
      CustomerName: quote.CustomerName || '',
      Salesperson: user.FullName || user.Username,
      ItemCode: qLine.ItemCode,
      ItemName: qLine.ItemName,
      Specification: snapshotObj.specification,
      SampleQuantity: sampleQty,
      Unit: sampleUnit,
      Purpose: purpose,
      RequiredDate: snapshotObj.requiredDate,
      ApprovalStatus: 'Pending Approval',
      ExecutiveApprover: '',
      ApproverRole: '',
      ApprovedAt: '',
      ApprovalRemark: '',
      PrepStatus: 'Not Started',
      ShipmentStatus: 'Pending',
      LatestTestResult: '',
      QuoteID: quote.SOID,
      QuoteNumber: quote.SONumber,
      QuoteItemID: qLine.SOItemID,
      OfferedPricePerKg: snapshotObj.offeredPricePerKg,
      FilmWeightPerRollKg: snapshotObj.filmWeightPerRollKg,
      CoreWeightPerRollKg: snapshotObj.coreWeightPerRollKg,
      GrossWeightPerRollKg: grossKg,
      TotalSampleWeightKg: totalSampleWeightKg,
      FormulaCode: formulaCode,
      ExpectedOrderQty: expectedOrderQty,
      ExpectedOrderUnit: expectedOrderUnit,
      SnapshotJson: JSON.stringify(snapshotObj),
      RequestID: effectiveReqId || requestId,
      CreatedAt: now,
      CreatedBy: user.Username,
      UpdatedAt: now,
      UpdatedBy: user.Username
    });
    writeAudit_(user.Username, user.RoleCode, 'SAMPLE', 'CREATE_SAMPLE', 'SampleRequests', sampleId, purpose, 'สร้างคำขอตัวอย่าง ' + smpNo + ' อ้างอิง ' + quote.SONumber);
    try {
      if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendApprovalAlert === 'function') {
        JSV_NOTIFY.sendApprovalAlert({
          category: 'SAMPLE',
          docNumber: smpNo,
          resourceId: sampleId,
          customerName: quote.CustomerName || '',
          summary: (qLine.ItemCode || '') + ' · ' + sampleQty + ' ม้วน (' + totalSampleWeightKg + ' กก.) · คาดสั่ง ' + expectedOrderQty + ' ' + expectedOrderUnit,
          reason: purpose || 'คำขอผลิตตัวอย่างรออนุมัติ',
          requestedBy: user.Username
        });
      }
    } catch (_) {}
    return { sampleReqId: sampleId, sampleRequestNumber: smpNo, snapshot: snapshotObj };
  } finally {
    lock.releaseLock();
  }
}

function decideSampleRequest_(user, payload, requestId) {
  requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'PROD_MGR']);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureSheetColumns_('SampleRequests', SAMPLE_SNAPSHOT_COLUMNS_);
    const id = String(payload.sampleReqId || '').trim();
    const smp = readSheetObjects_('SampleRequests', true).find(s => String(s.SampleReqID) === id);
    if (!smp) throwAppError_('NOT_FOUND', 'ไม่พบคำขอตัวอย่าง');
    const curSmpSt = String(smp.ApprovalStatus || '').trim().toUpperCase();
    if (curSmpSt !== 'PENDING APPROVAL' && curSmpSt !== 'PENDING_APPROVAL' && curSmpSt !== 'PENDING') {
      throwAppError_('ALREADY_DECIDED', 'คำขอตัวอย่างนี้ถูกตัดสินไปแล้ว (' + smp.ApprovalStatus + ')');
    }
    const rawDec = String(payload.decision || 'APPROVE').toUpperCase();
    const decision = (rawDec === 'APPROVE' || rawDec === 'APPROVED') ? 'Approved' : 'Rejected';
    const remark = String(payload.remark || payload.reason || '').trim();
    if (decision === 'Rejected' && !remark) {
      throwAppError_('REASON_REQUIRED', 'กรุณาระบุเหตุผลที่ไม่อนุมัติคำขอตัวอย่าง');
    }
    const now = nowIso_();
    updateRowObjectByKey_('SampleRequests', 'SampleReqID', id, {
      ApprovalStatus: decision,
      ExecutiveApprover: user.FullName || user.Username,
      ApproverRole: user.RoleCode,
      ApprovedAt: now,
      ApprovalRemark: remark,
      PrepStatus: decision === 'Approved' ? 'Queued for Prep' : 'Cancelled',
      UpdatedAt: now,
      UpdatedBy: user.Username
    });
    appendRowObject_('SampleApprovals', {
      SampleApprovalID: generateUuid_('SMPA'),
      SampleReqID: id,
      SampleRequestNumber: smp.SampleRequestNumber,
      ExecutiveUsername: user.Username,
      Decision: decision,
      Remark: remark,
      ApprovedAt: now,
      RequestID: requestId
    });
    writeAudit_(user.Username, user.RoleCode, 'SAMPLE', 'DECIDE_SAMPLE', 'SampleRequests', id, remark, decision + ' ' + smp.SampleRequestNumber);
    try {
      if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendApprovalDecision === 'function') {
        JSV_NOTIFY.sendApprovalDecision({
          category: 'SAMPLE',
          decision: decision.toUpperCase(),
          docNumber: smp.SampleRequestNumber || id,
          resourceId: id,
          customerName: smp.CustomerName || '',
          remark: remark,
          decidedBy: user.FullName || user.Username
        });
      }
    } catch (_) {}
    return { sampleReqId: id, sampleRequestNumber: smp.SampleRequestNumber, approvalStatus: decision, decidedBy: user.FullName || user.Username, decidedAt: now };
  } finally {
    lock.releaseLock();
  }
}

function getPrintableSampleRequest_(user, params) {
  const id = String((params && params.sampleReqId) || '').trim();
  const smp = readSheetObjects_('SampleRequests', true).find(s => String(s.SampleReqID) === id);
  if (!smp) throwAppError_('NOT_FOUND', 'ไม่พบคำขอตัวอย่าง');

  // Strict RBAC check
  const role = String(user.RoleCode || '').toUpperCase();
  const isPrivileged = ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'PROD_MGR', 'PLANNER', 'PROD_SUP'].indexOf(role) >= 0;
  if (!isPrivileged) {
    if (role !== 'SALES' || String(smp.CreatedBy || '').toLowerCase() !== String(user.Username || '').toLowerCase()) {
      throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์พิมพ์ใบขอตัวอย่างของพนักงานขายท่านอื่น');
    }
  }

  // Strict Approved Status Gate — Pending or Rejected CANNOT be printed for planning handoff!
  if (String(smp.ApprovalStatus || '') !== 'Approved') {
    throwAppError_('SAMPLE_NOT_APPROVED', 'ไม่สามารถพิมพ์ใบขอตัวอย่างส่งต่อฝ่ายวางแผนได้ เนื่องจากสถานะปัจจุบันคือ ' + smp.ApprovalStatus + ' (ต้องได้รับอนุมัติแล้วเท่านั้น)');
  }

  let snapshot = null;
  try { snapshot = smp.SnapshotJson ? JSON.parse(String(smp.SnapshotJson)) : null; } catch (e) {}
  return {
    sample: smp,
    snapshot: snapshot || {
      quoteNumber: smp.QuoteNumber || '-',
      customerName: smp.CustomerName || '-',
      itemCode: smp.ItemCode || '-',
      itemName: smp.ItemName || '-',
      specification: smp.Specification || '-',
      offeredPricePerKg: Number(smp.OfferedPricePerKg || 0),
      filmWeightPerRollKg: Number(smp.FilmWeightPerRollKg || 0),
      coreWeightPerRollKg: Number(smp.CoreWeightPerRollKg || 0),
      grossWeightPerRollKg: Number(smp.GrossWeightPerRollKg || 0),
      totalSampleWeightKg: Number(smp.TotalSampleWeightKg || 0),
      formulaCode: smp.FormulaCode || '-',
      sampleQuantity: Number(smp.SampleQuantity || 0),
      sampleUnit: smp.Unit || 'ม้วน',
      expectedOrderQty: Number(smp.ExpectedOrderQty || 0),
      expectedOrderUnit: smp.ExpectedOrderUnit || 'ม้วน',
      purpose: smp.Purpose || '-',
      requiredDate: smp.RequiredDate || '-'
    }
  };
}

function updateSampleLogistics_(user, payload, requestId) {
  const id = String(payload.sampleReqId || '');
  const now = nowIso_();
  updateRowObjectByKey_('SampleRequests', 'SampleReqID', id, {
    PrepStatus: payload.prepStatus || 'Ready',
    ShipmentStatus: payload.shipmentStatus || 'Shipped',
    LatestTestResult: payload.latestTestResult || '',
    UpdatedAt: now,
    UpdatedBy: user.Username
  });
  writeAudit_(user.Username, user.RoleCode, 'SAMPLE', 'UPDATE_LOGISTICS', 'SampleRequests', id, '', 'อัปเดตสถานะจัดส่งตัวอย่าง');
  return { sampleReqId: id };
}

function getOTRequests_(params) {
  const headers = readSheetObjects_('OTRequests');
  const emps = readSheetObjects_('OTRequestEmployees');
  const items = headers.map(h => Object.assign({}, h, {
    employees: emps.filter(e => String(e.OTReqID) === String(h.OTReqID))
  }));
  items.sort((a, b) => String(b.OTDate || b.CreatedAt || '').localeCompare(String(a.OTDate || a.CreatedAt || '')));
  return { items: items };
}

function createOTRequest_(user, payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const empIds = Array.isArray(payload.employeeIds) ? payload.employeeIds : [];
    if (empIds.length === 0) throwAppError_('INVALID_INPUT', 'กรุณาเลือกพนักงานทำ OT อย่างน้อย 1 คน');
    const otId = generateUuid_('OTID');
    const otNo = nextSequence_('OT');
    const now = nowIso_();
    const allEmps = readSheetObjects_('EmployeeMaster');

    appendRowObject_('OTRequests', {
      OTReqID: otId,
      OTRequestNumber: otNo,
      OTDate: payload.otDate || todayStr_(),
      Department: payload.department || 'ฝ่ายผลิต',
      ShiftCode: payload.shiftCode || 'DAY',
      PlannedStartTime: payload.startTime || '17:30',
      PlannedEndTime: payload.endTime || '20:30',
      PlannedHours: Number(payload.plannedHours || 3),
      Reason: payload.reason || '',
      SubmittedBy: user.FullName,
      SubmittedAt: now,
      ApprovalStatus: 'Pending Approval',
      ApprovedBy: '',
      ApprovedAt: '',
      ApprovalRemark: '',
      ActualConfirmStatus: 'Pending',
      ConfirmedBy: '',
      ConfirmedAt: '',
      ManagerVerifyStatus: 'Pending',
      RequestID: requestId,
      CreatedAt: now,
      CreatedBy: user.Username,
      UpdatedAt: now,
      UpdatedBy: user.Username
    });

    empIds.forEach(eid => {
      const emp = allEmps.find(e => String(e.EmployeeID) === String(eid)) || { EmployeeID: eid, EmployeeName: eid };
      appendRowObject_('OTRequestEmployees', {
        OTReqEmpID: generateUuid_('OTE'),
        OTReqID: otId,
        OTRequestNumber: otNo,
        EmployeeID: emp.EmployeeID,
        EmployeeName: emp.EmployeeName || eid,
        Department: emp.Department || payload.department || 'ฝ่ายผลิต',
        Position: emp.Position || '',
        ShiftCode: payload.shiftCode || 'DAY',
        PlannedOTTime: (payload.startTime || '17:30') + '-' + (payload.endTime || '20:30'),
        AssignmentNote: payload.reason || '',
        CreatedAt: now,
        CreatedBy: user.Username
      });
    });

    writeAudit_(user.Username, user.RoleCode, 'OT', 'CREATE_OT', 'OTRequests', otId, payload.reason || '', 'สร้างคำขอ OT ' + otNo + ' (' + empIds.length + ' คน)');
    return { otReqId: otId, otRequestNumber: otNo };
  } finally {
    lock.releaseLock();
  }
}

function decideOTRequest_(user, payload, requestId) {
  requireRole_(user, ['PROD_MGR', 'EXECUTIVE']);
  const id = String(payload.otReqId || '');
  const ot = readSheetObjects_('OTRequests').find(o => String(o.OTReqID) === id);
  if (!ot) throwAppError_('NOT_FOUND', 'ไม่พบใบขออนุมัติ OT');
  const decision = String(payload.decision || 'APPROVE').toUpperCase() === 'APPROVE' ? 'Approved' : 'Rejected';
  const now = nowIso_();
  updateRowObjectByKey_('OTRequests', 'OTReqID', id, {
    ApprovalStatus: decision,
    ApprovedBy: user.FullName,
    ApprovedAt: now,
    ApprovalRemark: payload.remark || '',
    UpdatedAt: now,
    UpdatedBy: user.Username
  });
  appendRowObject_('OTApprovals', {
    OTApprovalID: generateUuid_('OTA'),
    OTReqID: id,
    OTRequestNumber: ot.OTRequestNumber,
    ApproverUsername: user.Username,
    ApproverRole: user.RoleCode,
    Decision: decision,
    Remark: payload.remark || '',
    ActionAt: now,
    RequestID: requestId
  });
  writeAudit_(user.Username, user.RoleCode, 'OT', 'DECIDE_OT', 'OTRequests', id, payload.remark || '', decision + ' ' + ot.OTRequestNumber);
  return { otReqId: id, approvalStatus: decision };
}

function confirmOTActual_(user, payload, requestId) {
  const id = String(payload.otReqId || '');
  const now = nowIso_();
  updateRowObjectByKey_('OTRequests', 'OTReqID', id, {
    ActualConfirmStatus: 'Confirmed',
    ConfirmedBy: user.FullName,
    ConfirmedAt: now,
    UpdatedAt: now,
    UpdatedBy: user.Username
  });
  writeAudit_(user.Username, user.RoleCode, 'OT', 'CONFIRM_OT_ACTUAL', 'OTRequests', id, '', 'ยืนยันเวลาทำ OT จริง');
  return { otReqId: id, status: 'Confirmed' };
}

function getPrintableOT_(params) {
  const ot = readSheetObjects_('OTRequests').find(o => String(o.OTReqID) === String(params.otReqId));
  if (!ot) throwAppError_('NOT_FOUND', 'ไม่พบใบขอทำ OT');
  const employees = readSheetObjects_('OTRequestEmployees').filter(e => String(e.OTReqID) === String(ot.OTReqID));
  return { ot: ot, employees: employees };
}

function getQualityAndExceptions_(params) {
  const quality = readSheetObjects_('ProductionQualityRecords').sort((a, b) => String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || '')));
  const exceptions = readSheetObjects_('ProductionExceptions').sort((a, b) => String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || '')));
  return { quality: quality.slice(0, 100), exceptions: exceptions.slice(0, 100) };
}

function recordQualityRecord_(user, payload, requestId) {
  const qid = generateUuid_('QLT');
  const now = nowIso_();
  appendRowObject_('ProductionQualityRecords', {
    QualityID: qid,
    RecordDate: payload.recordDate || todayStr_(),
    ReferenceType: payload.referenceType || 'REWIND',
    ReferenceLOT: payload.referenceLot || '',
    JOBNumber: payload.jobNumber || '',
    ItemCode: payload.itemCode || '',
    DispositionType: payload.dispositionType || 'OFFSPEC_REGRIND',
    RollsQty: Number(payload.rollsQty || 0),
    WeightKg: Number(payload.weightKg || 0),
    DefectReason: payload.defectReason || '',
    InspectorName: user.FullName,
    Remark: payload.remark || '',
    CreatedAt: now,
    CreatedBy: user.Username,
    UpdatedAt: now,
    UpdatedBy: user.Username
  });
  writeAudit_(user.Username, user.RoleCode, 'QUALITY', 'RECORD_QUALITY', 'ProductionQualityRecords', qid, payload.defectReason || '', payload.dispositionType + ' ' + payload.weightKg + ' kg');
  return { qualityId: qid };
}

function recordProductionException_(user, payload, requestId) {
  const eid = generateUuid_('EXC');
  const now = nowIso_();
  appendRowObject_('ProductionExceptions', {
    ExceptionID: eid,
    ExceptionDate: payload.exceptionDate || todayStr_(),
    Stage: payload.stage || 'REWIND',
    JOBNumber: payload.jobNumber || '',
    LOTNumber: payload.lotNumber || '',
    MachineCode: payload.machineCode || '',
    ShiftCode: payload.shiftCode || 'DAY',
    ExceptionType: payload.exceptionType || 'MACHINE_DOWN',
    WeightKg: Number(payload.weightKg || 0),
    Description: payload.description || '',
    ResolvedStatus: 'OPEN',
    CreatedAt: now,
    CreatedBy: user.Username,
    UpdatedAt: now,
    UpdatedBy: user.Username
  });
  writeAudit_(user.Username, user.RoleCode, 'QUALITY', 'RECORD_EXCEPTION', 'ProductionExceptions', eid, payload.description || '', payload.exceptionType);
  return { exceptionId: eid };
}

function resolveProductionException_(user, payload, requestId) {
  const eid = String(payload.exceptionId || '');
  const now = nowIso_();
  updateRowObjectByKey_('ProductionExceptions', 'ExceptionID', eid, {
    ResolvedStatus: 'RESOLVED',
    UpdatedAt: now,
    UpdatedBy: user.Username
  });
  writeAudit_(user.Username, user.RoleCode, 'QUALITY', 'RESOLVE_EXCEPTION', 'ProductionExceptions', eid, payload.note || '', 'ปิดแจ้งเหตุผลิต');
  return { exceptionId: eid, resolvedStatus: 'RESOLVED' };
}

function getProductionReports_(params) {
  params = params || {};
  const startDate = String(params.startDate || '').slice(0, 10);
  const endDate = String(params.endDate || '').slice(0, 10);
  const machineCode = String(params.machineCode || '').trim();
  const jobNo = String(params.jobNo || '').trim().toLowerCase();

  const jobs = readSheetObjects_('ProductionJobs');
  const jobsById = {};
  const jobsByNo = {};
  jobs.forEach(j => {
    if (j.JobID) jobsById[String(j.JobID).trim()] = j;
    if (j.JOBNumber) jobsByNo[String(j.JOBNumber).trim()] = j;
  });

  const machineMap = {};
  try {
    readCachedMasterSheet_('MachineMaster', 300).forEach(m => {
      if (m.MachineCode) machineMap[String(m.MachineCode).trim().toUpperCase()] = m;
    });
  } catch (eIgnoreMc) {}

  // Index active ProductionEntries per (JobID|LOTNo) so each Finished LOT appears ONCE (never duplicated by multiple transfers or retries)
  const entryByJobLot = {};
  const validEntries = readSheetObjects_('ProductionEntries').filter(e => {
    const st = String(e.Status || 'CONFIRMED').trim().toUpperCase();
    return !['PENDING_SUPERVISOR', 'PENDING_APPROVAL', 'REJECTED', 'CANCELLED', 'CANCELED', 'VOID'].includes(st);
  });
  validEntries.forEach(e => {
    const key = String(e.JobID || '').trim() + '|' + String(e.LOTNo || e.LotNumber || '').trim().toUpperCase();
    entryByJobLot[key] = e;
  });

  // Anchor on active FinishedLots so produced totals remain intact after WH-03 transfer / receipt and never double-count across multiple transfer docs
  const allLots = readSheetObjects_('FinishedLots').filter(l => isFinishedLotActiveStatus_(l.Status));
  const seenLotKeys = {};
  const rows = [];

  allLots.forEach(l => {
    const jid = String(l.JobID || '').trim();
    const lno = String(l.LOTNo || '').trim();
    const key = jid + '|' + lno.toUpperCase();
    if (seenLotKeys[key]) return;
    seenLotKeys[key] = true;

    const ent = entryByJobLot[key] || {};
    const j = jobsById[jid] || jobsByNo[String(l.JobNo || ent.JobNo || '').trim()] || {};
    const prodDate = String(ent.ProductionDate || l.CreatedAt || ent.EnteredAt || '').slice(0, 10);
    const eJobNo = String(l.JobNo || j.JOBNumber || ent.JobNo || '').trim();
    const rawMachine = String(ent.MachineCode || j.PlannedMachineCode || '-').trim();
    const mcMeta = machineMap[rawMachine.toUpperCase()] || {};
    const isMixingMachine = /^MIX/i.test(rawMachine) || String(mcMeta.MachineType || mcMeta.ProcessType || '').toUpperCase().indexOf('MIX') >= 0;

    if (startDate && prodDate && prodDate < startDate) return;
    if (endDate && prodDate && prodDate > endDate) return;
    if (machineCode && rawMachine !== machineCode) return;
    if (jobNo && !eJobNo.toLowerCase().includes(jobNo)) return;

    const sku = String(l.SKU || j.Barcode || '').trim();
    const itemCode = String(l.ItemCode || j.ItemCode || '').trim();
    const outputRolls = Number(l.GoodRolls || ent.GoodQty || ent.OutputRolls || 0);
    const outputKg = Number(l.WeightKG || ent.ActualWeightKG || ent.OutputWeightKg || 0);
    const scrapKg = Number(ent.ScrapWeightKg || ent.OffGradeQty || l.OffGradeRolls || 0);

    rows.push({
      FinishedLotID: l.FinishedLotID || '',
      ProductionDate: prodDate || '-',
      ShiftCode: ent.Shift || ent.ShiftCode || j.PlannedShiftCode || '-',
      MachineCode: rawMachine || '-',
      MachineSourceWarning: isMixingMachine ? 'ข้อมูลเดิมบันทึกเครื่องผสม (ควรเลือกเครื่องกรอ/สลิต)' : '',
      JOBNumber: eJobNo || '-',
      CustomerName: j.CustomerName || '-',
      SKU: sku,
      ItemCode: itemCode || '-',
      SkuItemDisplay: formatSkuItemDisplay_(sku, itemCode),
      LotNumber: lno || '-',
      OutputRolls: outputRolls,
      OutputWeightKg: Number(outputKg.toFixed(2)),
      ScrapWeightKg: Number(scrapKg.toFixed(2)),
      TransferStatus: l.Status || '-',
      OperatorName: ent.EnteredBy || l.CreatedBy || '-'
    });
  });

  // Fallback: include any legacy confirmed ProductionEntries that have no FinishedLots row
  validEntries.forEach(e => {
    const jid = String(e.JobID || '').trim();
    const lno = String(e.LOTNo || e.LotNumber || '').trim();
    const key = jid + '|' + lno.toUpperCase();
    if (seenLotKeys[key]) return;
    seenLotKeys[key] = true;

    const prodDate = String(e.ProductionDate || e.EnteredAt || '').slice(0, 10);
    const eJobNo = String(e.JobNo || e.JOBNumber || '').trim();
    const rawMachine = String(e.MachineCode || '-').trim();
    if (startDate && prodDate && prodDate < startDate) return;
    if (endDate && prodDate && prodDate > endDate) return;
    if (machineCode && rawMachine !== machineCode) return;
    if (jobNo && !eJobNo.toLowerCase().includes(jobNo)) return;

    const j = jobsById[jid] || jobsByNo[eJobNo] || {};
    const sku = String(j.Barcode || '').trim();
    const itemCode = String(j.ItemCode || '').trim();
    rows.push({
      FinishedLotID: '',
      ProductionDate: prodDate || '-',
      ShiftCode: e.Shift || e.ShiftCode || '-',
      MachineCode: rawMachine,
      MachineSourceWarning: /^MIX/i.test(rawMachine) ? 'ข้อมูลเดิมบันทึกเครื่องผสม (ควรเลือกเครื่องกรอ/สลิต)' : '',
      JOBNumber: eJobNo || '-',
      CustomerName: j.CustomerName || '-',
      SKU: sku,
      ItemCode: itemCode || '-',
      SkuItemDisplay: formatSkuItemDisplay_(sku, itemCode),
      LotNumber: lno || '-',
      OutputRolls: Number(e.GoodQty || e.OutputRolls || 0),
      OutputWeightKg: Number(Number(e.ActualWeightKG || e.OutputWeightKg || 0).toFixed(2)),
      ScrapWeightKg: Number(Number(e.ScrapWeightKg || e.OffGradeQty || 0).toFixed(2)),
      TransferStatus: '-',
      OperatorName: e.EnteredBy || e.OperatorName || e.CreatedBy || '-'
    });
  });

  rows.sort((a, b) => String(b.ProductionDate || '').localeCompare(String(a.ProductionDate || '')) || String(b.LotNumber || '').localeCompare(String(a.LotNumber || '')));

  return {
    rows: rows,
    dateScope: { startDate: startDate || 'ทั้งหมด', endDate: endDate || 'ทั้งหมด' },
    totals: {
      totalEntries: rows.length,
      totalRolls: rows.reduce((s, r) => s + Number(r.OutputRolls || 0), 0),
      totalKg: Number(rows.reduce((s, r) => s + Number(r.OutputWeightKg || 0), 0).toFixed(2)),
      totalScrapKg: Number(rows.reduce((s, r) => s + Number(r.ScrapWeightKg || 0), 0).toFixed(2))
    }
  };
}

function syncToCosting_(user, payload, requestId) {
  const props = PropertiesService.getScriptProperties();
  const costingUrl = props.getProperty('COSTING_WEBAPP_URL') || APP_CONFIG.DEFAULT_COSTING_URL || 'internal://cost';
  const secret = props.getProperty('BRIDGE_SHARED_SECRET') || 'internal-bridge';
  if (!costingUrl || !secret) throwAppError_('CONFIG_MISSING', 'กรุณาตั้งค่า Costing URL และ Bridge Shared Secret ก่อน');

  const dateFilter = String(payload.periodDate || todayStr_()).slice(0, 10);
  const allJobsMap = {};
  readSheetObjects_('ProductionJobs').forEach(jb => {
    allJobsMap[String(jb.JobID)] = jb;
    if (jb.JOBNumber) allJobsMap[String(jb.JOBNumber)] = jb;
  });
  const jumbos = readSheetObjects_('JumboProduction').filter(j => String(j.ProductionDate || '').slice(0, 10) === dateFilter).map(j => {
    const jb = allJobsMap[String(j.JobID || j.JobNo || '')] || {};
    return Object.assign({}, j, {
      ItemType: 'JUMBO',
      SONumber: j.SONumber || jb.SONumber || '-',
      JobNo: j.JobNo || jb.JOBNumber || '-',
      LotNo: j.JumboLOT || j.LotNo || '-',
      CustomerName: j.CustomerName || jb.CustomerName || '-',
      ItemCode: j.ItemCode || jb.ItemCode || '-',
      ItemName: j.Specification || jb.ItemName || '-'
    });
  });
  const rewinds = readSheetObjects_('ProductionEntries').filter(e => String(e.ProductionDate || e.EnteredAt || '').slice(0, 10) === dateFilter).map(e => {
    const jb = allJobsMap[String(e.JobID || e.JobNo || '')] || {};
    return Object.assign({}, e, {
      ItemType: 'FG',
      SONumber: e.SONumber || jb.SONumber || '-',
      JobNo: e.JobNo || jb.JOBNumber || '-',
      LotNo: e.LOTNo || e.FG_LOT || e.LotNo || '-',
      CustomerName: e.CustomerName || jb.CustomerName || '-',
      ItemCode: e.ProductCode || jb.ItemCode || '-',
      ItemName: e.ProductName || jb.ItemName || '-'
    });
  });
  const quality = readSheetObjects_('ProductionQualityRecords').filter(q => String(q.RecordDate || '').slice(0, 10) === dateFilter);
  ensureResinMixingSchema_();
  const mixings = readSheetObjects_('ResinMixingRuns').filter(m => String(m.MixingDate || '').slice(0, 10) === dateFilter);
  const materialReceipts = readSheetObjects_('ResinFloorStock').filter(r => String(r.IssueDate || '').slice(0, 10) === dateFilter);

  const queueId = generateUuid_('QUE');
  const idempKey = 'COST-' + dateFilter + '-' + Date.now();
  const now = nowIso_();
  const bodyPayload = {
    action: 'receiveProductionCostingBatch',
    authToken: secret,
    requestId: idempKey,
    sourceSystem: 'JSV_PRODUCTION',
    timestamp: now,
    payload: {
      periodDate: dateFilter,
      sentBy: user.Username,
      jumboCount: jumbos.length,
      jumboWeightKg: jumbos.reduce((s, j) => s + Number(j.ActualWeightKg || j.NetWeightKg || 0), 0),
      rewindCount: rewinds.length,
      rewindRolls: rewinds.reduce((s, r) => s + Number(r.GoodQty || r.OutputRolls || 0), 0),
      rewindWeightKg: rewinds.reduce((s, r) => s + Number(r.ActualWeightKG || r.OutputWeightKg || 0), 0),
      offSpecKg: quality.reduce((s, q) => s + Number(q.WeightKg || 0), 0),
      jumbos: jumbos,
      rewinds: rewinds,
      quality: quality,
      mixings: mixings,
      materialReceipts: materialReceipts
    }
  };

  appendRowObject_('OutboundQueue', {
    QueueID: queueId,
    ResourceType: 'COSTING_SYNC',
    ResourceID: dateFilter,
    VersionNo: 1,
    IdempotencyKey: idempKey,
    TargetSystem: 'JSV_COSTING',
    EndpointUrl: costingUrl,
    PayloadJson: JSON.stringify(bodyPayload),
    Status: 'QUEUED',
    AttemptCount: 0,
    NextRetryAt: now,
    LastError: '',
    CreatedAt: now
  });

  const dispatchRes = dispatchSingleQueueItem_(queueId);
  writeAudit_(user.Username, user.RoleCode, 'COSTING_SYNC', 'SYNC_COSTING', 'OutboundQueue', queueId, '', 'ส่งข้อมูลต้นทุนประจำวันที่ ' + dateFilter + ' -> ' + dispatchRes.status);
  return { queueId: queueId, dispatchResult: dispatchRes };
}

function getReliabilityOverview_() {
  return {
    backups: readSheetObjects_('BackupHistory').slice(-20).reverse(),
    errors: readSheetObjects_('ErrorLogs').slice(-30).reverse(),
    audits: readSheetObjects_('AuditLogs').slice(-40).reverse(),
    queue: readSheetObjects_('OutboundQueue').slice(-30).reverse(),
    settings: getIntegrationSettings_()
  };
}


// ============================================================================
// [ZONE: RESIN FLOOR STOCK & DYNAMIC MIXING]
// ============================================================================

function ensureResinMixingSchema_(forceCheck) {
  if (!forceCheck) {
    if (_REQ_SCHEMA_CACHE_['RESIN_MIX']) return;
    try {
      if (CacheService.getScriptCache().get('PROD_SCH_RESIN_MIX') === '1') {
        _REQ_SCHEMA_CACHE_['RESIN_MIX'] = true;
        return;
      }
    } catch (e) {}
  }
  const ss = getDb_();
  const schemas = {
    ResinMaster: ['ResinCode', 'ResinName', 'Category', 'DefaultUnit', 'Status', 'CreatedAt'],
    ResinRecipes: ['RecipeID', 'RecipeName', 'FormulaType', 'Micron', 'ComponentsJson', 'Status', 'CreatedAt'],
    ResinFloorStock: ['ResinStockID', 'IssueNo', 'IssueDate', 'MaterialCode', 'MaterialName', 'LotNo', 'ReceivedKg', 'UsedKg', 'RemainingKg', 'Status', 'CreatedAt'],
    ResinMixingRuns: ['MixingID', 'MixingNo', 'MixingDate', 'ShiftCode', 'FormulaType', 'Micron', 'MachineCode', 'TotalKg', 'RegrindKg', 'ComponentsJson', 'FifoDeductionJson', 'RecordedBy', 'Status', 'CreatedAt']
  };
  Object.keys(schemas).forEach(name => {
    let ws = ss.getSheetByName(name);
    if (!ws) {
      ws = ss.insertSheet(name);
      ws.getRange(1, 1, 1, schemas[name].length).setValues([schemas[name]]);
      ws.setFrozenRows(1);
    }
  });
  if (readCachedMasterSheet_('ResinMaster', 300).length === 0) {
    const now = nowIso_();
    [
      { ResinCode: '7420A', ResinName: 'LLDPE 7420A', Category: 'Virgin', DefaultUnit: 'กก.', Status: 'ACTIVE', CreatedAt: now },
      { ResinCode: '3518', ResinName: 'mLLDPE 3518', Category: 'Virgin', DefaultUnit: 'กก.', Status: 'ACTIVE', CreatedAt: now },
      { ResinCode: '3812', ResinName: 'LDPE/HDPE 3812', Category: 'Virgin', DefaultUnit: 'กก.', Status: 'ACTIVE', CreatedAt: now },
      { ResinCode: 'GLUE', ResinName: 'กาว / Tackifier (Glue)', Category: 'Additive', DefaultUnit: 'กก.', Status: 'ACTIVE', CreatedAt: now },
      { ResinCode: 'REGRIND', ResinName: 'เม็ดบด Regrind', Category: 'Regrind', DefaultUnit: 'กก.', Status: 'ACTIVE', CreatedAt: now }
    ].forEach(r => appendRowObject_('ResinMaster', r));
  }
  if (readCachedMasterSheet_('ResinRecipes', 300).length === 0) {
    appendRowObject_('ResinRecipes', {
      RecipeID: 'RCP-DEFAULT-15',
      RecipeName: 'สูตรมาตรฐาน 15MC (60/30/10)',
      FormulaType: 'STD-15MC',
      Micron: 15,
      ComponentsJson: JSON.stringify([{ resinCode: '7420A', pct: 60 }, { resinCode: '3518', pct: 30 }, { resinCode: '3812', pct: 10 }]),
      Status: 'ACTIVE',
      CreatedAt: nowIso_()
    });
  }
  _REQ_SCHEMA_CACHE_['RESIN_MIX'] = true;
  try { CacheService.getScriptCache().put('PROD_SCH_RESIN_MIX', '1', 1800); } catch (e) {}
}

function handleImsMaterialIssue_(data, reqId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureResinMixingSchema_();
    ensureCostingSyncModulesSchema_();
    const issueNo = String(data.issueNo || reqId || generateUuid_('ISS')).trim();
    const issueDate = String(data.issueDate || todayStr_()).slice(0, 10);
    const items = Array.isArray(data.items) ? data.items : [];
    const existingResins = readSheetObjects_('ResinMaster');
    const existingCodes = new Set(existingResins.map(r => String(r.ResinCode).toUpperCase()));
    const existingReceipts = readSheetObjects_('prod_resin_receipts');
    const existingReceiptKeys = new Set(
      existingReceipts.map(r => String(r.ims_issue_no || '').trim().toUpperCase() + '::' + String(r.material_code || '').trim().toUpperCase())
    );
    const now = nowIso_();
    let unifiedCount = 0;

    items.forEach((it, idx) => {
      const rawCode = String(it.materialCode || '').trim();
      const name = String(it.materialName || rawCode).trim();
      const qtyKg = Number(it.qtyKg || 0);
      if (!rawCode || qtyKg <= 0) return;

      // Normalize canonical resin code for Production grade stock
      const nmLow = (rawCode + ' ' + name).toLowerCase();
      let canonicalCode = rawCode;
      if (rawCode === '00-0160' || nmLow.indexOf('7420') >= 0) canonicalCode = '00-0160';
      else if (rawCode === '00-0161' || nmLow.indexOf('3518') >= 0) canonicalCode = '00-0161';
      else if (rawCode === '00-0162' || nmLow.indexOf('3812') >= 0) canonicalCode = '00-0162';

      if (!existingCodes.has(canonicalCode.toUpperCase())) {
        appendRowObject_('ResinMaster', {
          ResinCode: canonicalCode, ResinName: name, Category: 'Virgin', DefaultUnit: 'กก.', Status: 'ACTIVE', CreatedAt: now
        });
        existingCodes.add(canonicalCode.toUpperCase());
      }

      const idempKey = issueNo.toUpperCase() + '::' + canonicalCode.toUpperCase();
      if (existingReceiptKeys.has(idempKey)) return;
      existingReceiptKeys.add(idempKey);

      appendRowObject_('ResinFloorStock', {
        ResinStockID: generateUuid_('RST'),
        IssueNo: issueNo,
        IssueDate: issueDate,
        MaterialCode: canonicalCode,
        MaterialName: name,
        LotNo: String(it.lotNo || issueNo),
        ReceivedKg: qtyKg,
        UsedKg: 0,
        RemainingKg: qtyKg,
        Status: 'AVAILABLE',
        CreatedAt: now
      });

      // Mirror into prod_resin_receipts so Module 1 ("รับเม็ดจากคลัง WH-02") reflects IMS dispatches immediately
      const ymd = issueDate.replace(/-/g, '');
      const bagsQty = (canonicalCode === '00-0160' || canonicalCode === '00-0161' || canonicalCode === '00-0162')
        ? Number((qtyKg / 25).toFixed(2))
        : Number(it.bagsQty || 0);
      const receiptId = 'RRC-' + ymd + '-IMS' + String(existingReceipts.length + unifiedCount + 1).padStart(3, '0');
      appendRowObject_('prod_resin_receipts', {
        receipt_id: receiptId,
        ims_issue_no: issueNo,
        receipt_date: issueDate,
        shift_code: String(data.shiftCode || 'SHIFT-A'),
        material_code: canonicalCode,
        material_name: name,
        bags_qty: bagsQty,
        qty_kg: Number(qtyKg.toFixed(2)),
        received_by: String(data.issuedBy || 'IMS_WH02_BRIDGE'),
        status: 'Active',
        created_at: now
      });
      unifiedCount++;
    });
    return { issueNo: issueNo, receivedItems: items.length, unifiedReceipts: unifiedCount };
  } finally {
    lock.releaseLock();
  }
}

function getResinMixingOverview_() {
  ensureResinMixingSchema_();
  return {
    resins: readSheetObjects_('ResinMaster').filter(r => String(r.Status).toUpperCase() === 'ACTIVE'),
    recipes: readSheetObjects_('ResinRecipes').filter(r => String(r.Status).toUpperCase() === 'ACTIVE'),
    floorStock: readSheetObjects_('ResinFloorStock').filter(s => Number(s.RemainingKg || 0) > 0),
    mixingRuns: readSheetObjects_('ResinMixingRuns').slice(-30).reverse()
  };
}

function ensureSeededResinMaster_() {
  ensureResinMixingSchema_();
  const existing = readSheetObjects_('ResinMaster');
  if (existing.length > 0) return existing;
  const now = nowIso_();
  const defaults = [
    { ResinCode: '00-0160', ResinName: 'เม็ดพลาสติก LLDPE 7420A (25 กก./ถุง)', Category: 'Virgin', DefaultUnit: 'กก.', Status: 'ACTIVE', CreatedAt: now },
    { ResinCode: '00-0161', ResinName: 'เม็ดพลาสติก EXCEED 3518 (25 กก./ถุง)', Category: 'Virgin', DefaultUnit: 'กก.', Status: 'ACTIVE', CreatedAt: now },
    { ResinCode: '00-0162', ResinName: 'เม็ดพลาสติก LDPE 3812 (25 กก./ถุง)', Category: 'Virgin', DefaultUnit: 'กก.', Status: 'ACTIVE', CreatedAt: now }
  ];
  appendRowObjects_('ResinMaster', defaults);
  return readSheetObjects_('ResinMaster', true);
}

function computeResinUsageMap_() {
  const usage = {};
  const bump = (code) => {
    const k = String(code || '').trim().toUpperCase();
    if (!k) return;
    usage[k] = (usage[k] || 0) + 1;
  };
  try {
    ensureDailyResinRequestsSchema_();
    readSheetObjects_('DailyResinRequests').forEach(r => {
      let arr = [];
      try { arr = JSON.parse(String(r.ItemsJson || '[]')); } catch (e) {}
      const seen = {};
      arr.forEach(it => {
        const k = String(it.materialCode || it.sku || '').trim().toUpperCase();
        if (k && !seen[k]) { seen[k] = true; bump(k); }
      });
    });
  } catch (e1) {}
  try {
    readSheetObjects_('ResinRecipes').forEach(rc => {
      let arr = [];
      try { arr = JSON.parse(String(rc.ComponentsJson || '[]')); } catch (e) {}
      arr.forEach(c => bump(c.resinCode || c.materialCode));
    });
  } catch (e2) {}
  try {
    readSheetObjects_('ResinFloorStock').forEach(s => bump(s.ResinCode));
  } catch (e3) {}
  return usage;
}

function getResinGrades_(params) {
  const all = ensureSeededResinMaster_();
  const usage = computeResinUsageMap_();
  const includeInactive = !params || params.includeInactive !== false;
  const items = all.map(r => {
    const code = String(r.ResinCode || '').trim();
    const st = String(r.Status || 'ACTIVE').trim().toUpperCase();
    const cnt = Number(usage[code.toUpperCase()] || 0);
    return {
      ResinCode: code,
      ResinName: String(r.ResinName || code).trim(),
      Category: String(r.Category || 'Virgin').trim(),
      DefaultUnit: String(r.DefaultUnit || 'กก.').trim(),
      Status: st === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
      UsageCount: cnt,
      CanDelete: cnt === 0,
      CreatedAt: r.CreatedAt || ''
    };
  }).filter(r => includeInactive || r.Status === 'ACTIVE');
  return { items: items, activeCount: items.filter(x => x.Status === 'ACTIVE').length, totalCount: items.length };
}

function saveResinGrade_(user, payload, requestId) {
  ensureSeededResinMaster_();
  const code = String(payload.resinCode || '').trim();
  const name = String(payload.resinName || '').trim();
  const category = String(payload.category || 'Virgin').trim() || 'Virgin';
  if (!code) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัสวัตถุดิบ WH-02 ของชนิดเม็ดพลาสติก');
  if (!name) throwAppError_('INVALID_INPUT', 'กรุณาระบุชื่อชนิดเม็ดพลาสติก');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const existing = readSheetObjects_('ResinMaster', true).find(r => String(r.ResinCode || '').trim().toUpperCase() === code.toUpperCase());
    if (existing) {
      const st = String(existing.Status || 'ACTIVE').toUpperCase();
      throwAppError_('DUPLICATE', st === 'INACTIVE'
        ? ('รหัสชนิดเม็ด ' + code + ' เคยมีในระบบและถูกปิดใช้งานอยู่ กรุณาเปิดใช้งานกลับหรือใช้รหัสอื่น')
        : ('มีรหัสชนิดเม็ด ' + code + ' อยู่ในระบบแล้ว'));
    }
    appendRowObject_('ResinMaster', {
      ResinCode: code,
      ResinName: name,
      Category: category,
      DefaultUnit: 'กก.',
      Status: 'ACTIVE',
      CreatedAt: nowIso_()
    });
    invalidateSheetCache_('ResinMaster');
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'RESIN_MIXING', 'ADD_RESIN_GRADE', 'ResinMaster', code, '', 'เพิ่มชนิดเม็ด ' + code + ' — ' + name);
    return { resinCode: code, resinName: name, category: category, status: 'ACTIVE' };
  } finally {
    lock.releaseLock();
  }
}

function updateResinGrade_(user, payload, requestId) {
  ensureSeededResinMaster_();
  const origCode = String(payload.originalCode || payload.resinCode || '').trim();
  const newCode = String(payload.resinCode || origCode).trim();
  const newName = String(payload.resinName || '').trim();
  const category = String(payload.category || 'Virgin').trim() || 'Virgin';
  if (!origCode || !newCode) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัสชนิดเม็ดพลาสติก');
  if (!newName) throwAppError_('INVALID_INPUT', 'กรุณาระบุชื่อชนิดเม็ดพลาสติก');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const all = readSheetObjects_('ResinMaster', true);
    const target = all.find(r => String(r.ResinCode || '').trim().toUpperCase() === origCode.toUpperCase());
    if (!target) throwAppError_('NOT_FOUND', 'ไม่พบชนิดเม็ดพลาสติก ' + origCode);
    const usage = computeResinUsageMap_();
    const usedCnt = Number(usage[origCode.toUpperCase()] || 0);
    const isCodeChanged = newCode.toUpperCase() !== origCode.toUpperCase();
    if (isCodeChanged) {
      const dup = all.find(r => String(r.ResinCode || '').trim().toUpperCase() === newCode.toUpperCase());
      if (dup) throwAppError_('DUPLICATE', 'มีรหัสชนิดเม็ด ' + newCode + ' ซ้ำอยู่ในระบบแล้ว');
    }
    const patch = { ResinCode: newCode, ResinName: newName, Category: category };
    if (payload.status) patch.Status = String(payload.status).toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
    updateRowObjectByKey_('ResinMaster', 'ResinCode', target.ResinCode, patch);
    if (isCodeChanged) {
      // Cascade code rename across ResinTankBalances, DailyResinRequestItems, and prod_resin_receipts
      try {
        const oldBalKey = 'RAW_' + target.ResinCode;
        const newBalKey = 'RAW_' + newCode;
        const balRows = readSheetObjects_('ResinTankBalances', true);
        balRows.forEach(b => {
          if (String(b.BalanceKey || '').toUpperCase() === oldBalKey.toUpperCase() || (String(b.BalanceType || '').toUpperCase() === 'RAW_GRADE' && String(b.Code || '').toUpperCase() === origCode.toUpperCase())) {
            updateRowObjectByKey_('ResinTankBalances', 'BalanceKey', b.BalanceKey, { BalanceKey: newBalKey, Code: newCode, Label: newName });
          }
        });
      } catch (e) {}
      try {
        const drrItems = readSheetObjects_('DailyResinRequestItems', true);
        drrItems.forEach(it => {
          if (String(it.ResinCode || '').trim().toUpperCase() === origCode.toUpperCase() && it.RequestItemID) {
            updateRowObjectByKey_('DailyResinRequestItems', 'RequestItemID', it.RequestItemID, { ResinCode: newCode, ResinName: newName });
          }
        });
      } catch (e) {}
      try {
        const rcpts = readSheetObjects_('prod_resin_receipts', true);
        rcpts.forEach(rc => {
          if (String(rc.material_code || '').trim().toUpperCase() === origCode.toUpperCase() && rc.ReceiptID) {
            updateRowObjectByKey_('prod_resin_receipts', 'ReceiptID', rc.ReceiptID, { material_code: newCode, material_name: newName });
          }
        });
      } catch (e) {}
      invalidateSheetCache_('ResinTankBalances');
      invalidateSheetCache_('DailyResinRequestItems');
      invalidateSheetCache_('prod_resin_receipts');
    }
    invalidateSheetCache_('ResinMaster');
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'RESIN_MIXING', 'UPDATE_RESIN_GRADE', 'ResinMaster', newCode, target.ResinName || '', 'แก้ไขชนิดเม็ด ' + origCode + ' -> ' + newCode + ' (' + newName + ')');
    return { resinCode: newCode, resinName: newName, category: category, status: patch.Status || target.Status || 'ACTIVE', usageCount: usedCnt, codeChanged: isCodeChanged };
  } finally {
    lock.releaseLock();
  }
}

function deleteOrDeactivateResinGrade_(user, payload, requestId) {
  ensureSeededResinMaster_();
  const code = String(payload.resinCode || '').trim();
  if (!code) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัสชนิดเม็ดพลาสติก');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const all = readSheetObjects_('ResinMaster', true);
    const target = all.find(r => String(r.ResinCode || '').trim().toUpperCase() === code.toUpperCase());
    if (!target) throwAppError_('NOT_FOUND', 'ไม่พบชนิดเม็ดพลาสติก ' + code);
    const usage = computeResinUsageMap_();
    const usedCnt = Number(usage[code.toUpperCase()] || 0);
    if (usedCnt > 0) {
      updateRowObjectByKey_('ResinMaster', 'ResinCode', target.ResinCode, { Status: 'INACTIVE' });
      invalidateSheetCache_('ResinMaster');
      invalidateProdCacheVersion_();
      writeAudit_(user.Username, user.RoleCode, 'RESIN_MIXING', 'DEACTIVATE_RESIN_GRADE', 'ResinMaster', target.ResinCode, '', 'ปิดใช้งานชนิดเม็ด (มีเอกสารอ้างอิง ' + usedCnt + ' รายการ)');
      return { resinCode: target.ResinCode, actionTaken: 'DEACTIVATED', usageCount: usedCnt, message: 'ปิดใช้งานชนิดเม็ด ' + target.ResinCode + ' แล้ว (ถูกอ้างอิงในเอกสารเดิม ' + usedCnt + ' รายการ จึงคงประวัติไว้และนำออกจากช่องเลือกใบใหม่)' };
    }
    const ss = getDb_();
    const ws = ss.getSheetByName('ResinMaster');
    if (ws && target._rowIndex && target._rowIndex >= 2 && typeof ws.deleteRow === 'function') {
      ws.deleteRow(target._rowIndex);
    } else {
      updateRowObjectByKey_('ResinMaster', 'ResinCode', target.ResinCode, { Status: 'INACTIVE' });
    }
    invalidateSheetCache_('ResinMaster');
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'RESIN_MIXING', 'DELETE_RESIN_GRADE', 'ResinMaster', target.ResinCode, '', 'ลบชนิดเม็ด ' + target.ResinCode + ' (' + target.ResinName + ')');
    return { resinCode: target.ResinCode, actionTaken: 'DELETED', usageCount: 0, message: 'ลบชนิดเม็ด ' + target.ResinCode + ' ออกจากระบบเรียบร้อยแล้ว' };
  } finally {
    lock.releaseLock();
  }
}

function reactivateResinGrade_(user, payload, requestId) {
  ensureSeededResinMaster_();
  const code = String(payload.resinCode || '').trim();
  if (!code) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัสชนิดเม็ดพลาสติก');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const target = readSheetObjects_('ResinMaster', true).find(r => String(r.ResinCode || '').trim().toUpperCase() === code.toUpperCase());
    if (!target) throwAppError_('NOT_FOUND', 'ไม่พบชนิดเม็ดพลาสติก ' + code);
    updateRowObjectByKey_('ResinMaster', 'ResinCode', target.ResinCode, { Status: 'ACTIVE' });
    invalidateSheetCache_('ResinMaster');
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'RESIN_MIXING', 'REACTIVATE_RESIN_GRADE', 'ResinMaster', target.ResinCode, '', 'เปิดใช้งานชนิดเม็ด ' + target.ResinCode + ' อีกครั้ง');
    return { resinCode: target.ResinCode, status: 'ACTIVE' };
  } finally {
    lock.releaseLock();
  }
}

function saveResinRecipe_(user, payload, requestId) {
  ensureResinMixingSchema_();
  const name = String(payload.recipeName || '').trim();
  const comps = Array.isArray(payload.components) ? payload.components : [];
  if (!name || comps.length === 0) throwAppError_('INVALID_INPUT', 'กรุณาระบุชื่อสูตรและส่วนผสม');
  const id = generateUuid_('RCP');
  appendRowObject_('ResinRecipes', {
    RecipeID: id,
    RecipeName: name,
    FormulaType: String(payload.formulaType || name),
    Micron: Number(payload.micron || 15),
    ComponentsJson: JSON.stringify(comps),
    Status: 'ACTIVE',
    CreatedAt: nowIso_()
  });
  return { recipeId: id };
}

function recordResinMixing_(user, payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureResinMixingSchema_();
    const comps = Array.isArray(payload.components) ? payload.components.filter(c => Number(c.kg || 0) > 0) : [];
    const regrindKg = Number(payload.regrindKg || 0);
    const totalKg = comps.reduce((s, c) => s + Number(c.kg || 0), 0) + regrindKg;
    if (totalKg <= 0) throwAppError_('INVALID_QTY', 'กรุณาระบุน้ำหนักเม็ดผสมอย่างน้อย 1 รายการ');

    // FIFO deduction from ResinFloorStock per materialCode
    const allStock = readSheetObjects_('ResinFloorStock')
      .filter(s => Number(s.RemainingKg || 0) > 0)
      .sort((a, b) => String(a.IssueDate || a.CreatedAt).localeCompare(String(b.IssueDate || b.CreatedAt)));
    const fifoLog = [];

    comps.forEach(c => {
      let need = Number(c.kg || 0);
      const codeUp = String(c.resinCode || '').toUpperCase();
      for (let i = 0; i < allStock.length && need > 0.001; i++) {
        const st = allStock[i];
        if (String(st.MaterialCode || '').toUpperCase() !== codeUp) continue;
        const avail = Number(st.RemainingKg || 0);
        if (avail <= 0) continue;
        const take = Math.min(avail, need);
        const newRem = Number((avail - take).toFixed(2));
        const newUsed = Number((Number(st.UsedKg || 0) + take).toFixed(2));
        st.RemainingKg = newRem;
        updateRowObjectByKey_('ResinFloorStock', 'ResinStockID', st.ResinStockID, {
          UsedKg: newUsed,
          RemainingKg: newRem,
          Status: newRem <= 0.01 ? 'USED_UP' : 'PARTIAL'
        });
        fifoLog.push({ resinCode: c.resinCode, issueNo: st.IssueNo, lotNo: st.LotNo, deductedKg: take });
        need = Number((need - take).toFixed(2));
      }
      if (need > 0.01) {
        fifoLog.push({ resinCode: c.resinCode, issueNo: 'UNLINKED_FLOOR', lotNo: '-', deductedKg: need });
      }
    });

    const mixId = generateUuid_('MIX');
    const mixNo = nextSequence_('MIX');
    const now = nowIso_();
    appendRowObject_('ResinMixingRuns', {
      MixingID: mixId,
      MixingNo: mixNo,
      MixingDate: payload.mixingDate || todayStr_(),
      ShiftCode: payload.shiftCode || 'DAY',
      FormulaType: payload.formulaType || 'CUSTOM',
      Micron: Number(payload.micron || 15),
      MachineCode: payload.machineCode || '',
      TotalKg: Number(totalKg.toFixed(2)),
      RegrindKg: regrindKg,
      ComponentsJson: JSON.stringify(comps),
      FifoDeductionJson: JSON.stringify(fifoLog),
      RecordedBy: user.FullName || user.Username,
      Status: 'CONFIRMED',
      CreatedAt: now
    });

    writeAudit_(user.Username, user.RoleCode, 'RESIN_MIXING', 'RECORD_MIXING', 'ResinMixingRuns', mixId, '', 'บันทึกผสมเม็ด ' + mixNo + ' (' + totalKg + ' กก.)');
    return { mixingId: mixId, mixingNo: mixNo, totalKg: totalKg, fifoLog: fifoLog };
  } finally {
    lock.releaseLock();
  }
}


function notifyImsPackagingForSO_(soNumber, soDate, deliveryDate, customerName, lines) {
  try {
    const props = PropertiesService.getScriptProperties();
    const imsUrl = props.getProperty('IMS_WEBAPP_URL') || APP_CONFIG.DEFAULT_IMS_URL || 'internal://ims';
    const secret = props.getProperty('BRIDGE_SHARED_SECRET') || 'internal-bridge';
    if (!imsUrl || !secret) return;
    const itemById = {};
    const itemByCode = {};
    try {
      readSheetObjects_('ItemDetails').forEach(it => {
        if (it.ItemID) itemById[String(it.ItemID).trim()] = it;
        if (it.ItemCode) {
          const codeKey = String(it.ItemCode).trim();
          // Prefer row that has CoreSKU or BoxSKU populated when duplicate ItemCodes exist
          if (!itemByCode[codeKey] || (!itemByCode[codeKey].CoreSKU && it.CoreSKU) || (!itemByCode[codeKey].BoxSKU && it.BoxSKU)) {
            itemByCode[codeKey] = it;
          }
        }
      });
    } catch (eIgnore) {}
    UrlFetchApp.fetch(imsUrl, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        action: 'notifyPackagingForSO',
        authToken: secret,
        requestId: 'PKG-' + soNumber,
        sourceSystem: 'JSV_PRODUCTION',
        payload: {
          soNumber: soNumber,
          soDate: soDate,
          deliveryDate: deliveryDate,
          customerName: customerName,
          lines: (lines || []).map(l => {
            const it = itemById[String(l.ItemID || '').trim()] || itemByCode[String(l.ItemCode || '').trim()] || {};
            const cWt = Number(l.CoreWeightKg || it.CoreWeightKg || 0);
            const normImsCore = resolveCanonicalCoreSpec_(String(l.CoreCode || it.CoreCode || '').trim(), cWt, l.ProductType || it.ProductType, l.ItemCode || it.ItemCode, String(l.CoreSKU || it.CoreSKU || '').trim());
            return {
              itemCode: l.ItemCode || '',
              itemName: l.ItemName || '',
              rollsQty: Number(l.Quantity || 0),
              cartonsQty: Number(l.CartonQuantity || 0),
              boxCode: String(l.BoxCode || it.BoxCode || '').replace(/^ิ/, '').trim(),
              coreCode: normImsCore.coreCode,
              boxSku: String(l.BoxSKU || it.BoxSKU || '').trim(),
              coreSku: normImsCore.coreSku,
              coreWeightKg: cWt
            };
          })
        }
      }),
      muteHttpExceptions: true
    });
  } catch (e) {
    logError_('SYSTEM', 'notifyImsPackagingForSO_', e, { soNumber: soNumber });
  }
}


// ============================================================================
// [ZONE: JSV ORG ROLES & SALES TERRITORY MANAGEMENT]
// ============================================================================
function seedJsvOrgRoles_(actor) {
  const presets = [
    { username: '001', fullName: 'ผู้จัดการฝ่ายขาย (001 บริษัท)', roleCode: 'SALES_MGR', dept: 'ฝ่ายขาย', salesCode: '001' },
    { username: '002', fullName: 'อณัศยา (มายด์)', roleCode: 'SALES', dept: 'ฝ่ายขาย', salesCode: '002' },
    { username: '003', fullName: 'นุชาดา (ตา)', roleCode: 'SALES', dept: 'ฝ่ายขาย', salesCode: '003' },
    { username: '004', fullName: 'คุณปุ๊กกี้', roleCode: 'SALES', dept: 'ฝ่ายขาย', salesCode: '004' },
    { username: '005', fullName: 'นพรัตน์ (เต้ย)', roleCode: 'SALES', dept: 'ฝ่ายขาย', salesCode: '005' },
    { username: '006', fullName: 'คุณกวาง', roleCode: 'SALES', dept: 'ฝ่ายขาย', salesCode: '006' },
    { username: 'Leader01', fullName: 'หัวหน้ากะผลิต 1 (Leader)', roleCode: 'PROD_SUP', dept: 'ฝ่ายวางแผนและผลิต', salesCode: '' },
    { username: 'Leader02', fullName: 'หัวหน้ากะผลิต 2 (Leader)', roleCode: 'PROD_SUP', dept: 'ฝ่ายวางแผนและผลิต', salesCode: '' },
    { username: 'PlanAdmin01', fullName: 'ผู้จัดการฝ่ายวางแผนและแอดมิน', roleCode: 'PROD_MGR', dept: 'ฝ่ายวางแผนและผลิต', salesCode: '' },
    { username: 'Op01', fullName: 'พนักงานประจำเครื่อง 1', roleCode: 'OPERATOR', dept: 'ฝ่ายผลิต', salesCode: '' }
  ];
  const users = readSheetObjects_('Users');
  const existingSet = {};
  users.forEach(u => { existingSet[String(u.Username || '').toLowerCase()] = true; });
  let created = 0;
  const now = nowIso_();
  presets.forEach(p => {
    if (existingSet[p.username.toLowerCase()]) return;
    const salt = Utilities.getUuid().replace(/-/g, '');
    appendRowObject_('Users', {
      UserID: generateUuid_('USR'),
      Username: p.username,
      FullName: p.fullName,
      Department: p.dept,
      RoleCode: p.roleCode,
      SalesCode: p.salesCode,
      PasswordHash: sha256Hex_('JSV@2026' + salt),
      PasswordSalt: salt,
      MustChangePassword: false,
      FailedAttempts: 0,
      Status: 'ACTIVE',
      IsActive: true,
      CreatedAt: now,
      UpdatedAt: now
    });
    created++;
  });
  writeAudit_(actor.Username, actor.RoleCode, 'USERS', 'SEED_ORG_ROLES', 'Users', 'ORG_PRESETS', '', 'สร้างบัญชีมาตรฐาน JSV เพิ่ม ' + created + ' บัญชี');
  return { created: created, defaultPassword: 'JSV@2026' };
}

function getTerritoryData_() {
  const customers = readSheetObjects_('Customers').filter(c => c.IsActive !== false && String(c.Status || 'ACTIVE').toUpperCase() !== 'INACTIVE');
  const users = readSheetObjects_('Users').filter(u => ['SALES', 'SALES_MGR'].includes(String(u.RoleCode || '').toUpperCase()) && String(u.Status || 'ACTIVE').toUpperCase() === 'ACTIVE');
  return { customers: customers, salesUsers: users };
}

function assignCustomerTerritory_(actor, payload) {
  const customerId = String(payload.customerId || '').trim();
  const salesUsername = String(payload.salesUsername || '').trim();
  if (!customerId || !salesUsername) throwAppError_('INVALID_INPUT', 'กรุณาเลือกลูกค้าและพนักงานขาย');
  const users = readSheetObjects_('Users');
  const targetUser = users.find(u => String(u.Username || '').toLowerCase() === salesUsername.toLowerCase() || extractRealName_(u.FullName).toLowerCase() === salesUsername.toLowerCase());
  const canonicalOwner = targetUser ? resolveCanonicalSalesOwnerName_(targetUser) : salesUsername;
  const salesCode = targetUser ? String(targetUser.SalesCode || targetUser.Username || '') : salesUsername;

  updateRowObjectByKey_('Customers', 'CustomerID', customerId, {
    AssignedSalesUsername: canonicalOwner,
    SalesCode: salesCode,
    UpdatedAt: nowIso_()
  });

  const assigns = readSheetObjects_('CustomerAssignments');
  const exist = assigns.find(a => String(a.CustomerID) === customerId && a.IsActive !== false);
  if (exist) {
    updateRowObjectByKey_('CustomerAssignments', 'AssignmentID', exist.AssignmentID, {
      SalesUsername: canonicalOwner,
      SalesCode: salesCode,
      UpdatedAt: nowIso_()
    });
  } else {
    appendRowObject_('CustomerAssignments', {
      AssignmentID: generateUuid_('ASG'),
      CustomerID: customerId,
      SalesUsername: canonicalOwner,
      SalesCode: salesCode,
      IsActive: true,
      CreatedAt: nowIso_()
    });
  }
  writeAudit_(actor.Username, actor.RoleCode, 'TERRITORY', 'ASSIGN_CUSTOMER', 'Customers', customerId, '', 'ผูกเขตลูกค้าให้ ' + salesUsername + ' (' + salesCode + ')');
  return { customerId: customerId, salesUsername: salesUsername, salesCode: salesCode };
}


function matchesSalesOwner_(sourceOwnerVal, user) {
  const raw = String(sourceOwnerVal || '').trim().toLowerCase();
  if (!raw || !user) return false;
  const uName = String(user.Username || '').trim().toLowerCase();
  const uCode = String(user.SalesCode || '').trim().toLowerCase();
  const uFull = String(user.FullName || '').trim().toLowerCase();
  const uReal = extractRealName_(uFull).toLowerCase();
  const uRole = String(user.RoleCode || '').trim().toUpperCase();
  if (uName && raw === uName) return true;
  if (uCode && (raw === uCode || raw === uCode.replace(/^0+/, ''))) return true;
  if (uFull && raw === uFull) return true;
  if (uReal && raw === uReal) return true;
  const m = uFull.match(/\(([^)]+)\)/);
  if (m && m[1]) {
    const inside = m[1].trim().toLowerCase();
    if (raw === inside) return true;
    const tokens = inside.split(/\s+/).filter(Boolean);
    for (let i = 0; i < tokens.length; i++) {
      const tk = tokens[i];
      if (raw === tk || (/^0+\d+$/.test(tk) && raw === tk.replace(/^0+/, ''))) return true;
    }
  }
  // Manager scope: ผู้จัดการฝ่ายขาย (001 บริษัท) / Sales01 ดูแลขอบเขต "บริษัท"
  if (uRole === 'SALES_MGR' && (uName === 'sales01' || uName === '1' || uFull.indexOf('บริษัท') >= 0 || uFull.indexOf('ผู้จัดการฝ่ายขาย') >= 0)) {
    if (raw === 'บริษัท' || raw === '001' || raw === '1' || raw === 'sales01' || raw === 'ผู้จัดการฝ่ายขาย') return true;
  }
  return false;
}


// ============================================================================
// [ZONE: JOB BARCODE SCANNING FOR REWIND]
// ============================================================================
function getJobByBarcode_(user, payload) {
  let raw = String(payload.barcode || payload.jobNo || payload.jobId || '').trim();
  // Support QR JSON payloads gracefully
  if (raw.charAt(0) === '{') {
    try {
      const parsedQr = JSON.parse(raw);
      raw = String(parsedQr.jobNo || parsedQr.JOBNumber || parsedQr.jobId || parsedQr.JobID || parsedQr.soNo || parsedQr.SONumber || raw).trim();
    } catch (eQr) {}
  }
  if (!raw || !/^[A-Za-z0-9\-_\/\.]{3,64}$/.test(raw)) {
    throwAppError_('INVALID_BARCODE', 'รูปแบบรหัส/บาร์โค้ด JOB ไม่ถูกต้อง (ต้องเป็นตัวอักษร ตัวเลข หรือ - _ / ความยาว 3-64 ตัวอักษร)');
  }
  const q = raw.toUpperCase();
  const jobs = readSheetObjects_('ProductionJobs');
  let matches = jobs.filter(j =>
    String(j.JOBNumber || '').trim().toUpperCase() === q ||
    String(j.JobID || '').trim().toUpperCase() === q ||
    String(j.BarcodeText || '').trim().toUpperCase() === q
  );
  if (matches.length === 0) {
    matches = jobs.filter(j => String(j.SONumber || '').trim().toUpperCase() === q);
  }
  if (matches.length === 0) {
    throwAppError_('JOB_NOT_FOUND', 'ไม่พบใบสั่งผลิต (JOB) สำหรับรหัส: ' + raw);
  }
  const activeMatches = matches.filter(j => {
    const st = String(j.JobStatus || '').trim().toUpperCase();
    return st !== 'CLOSED' && st !== 'CANCELLED';
  });
  if (activeMatches.length === 0) {
    const first = matches[0];
    throwAppError_('JOB_STATUS_NOT_ALLOWED', 'JOB ' + first.JOBNumber + ' มีสถานะ "' + first.JobStatus + '" ไม่สามารถบันทึกงานกรอเพิ่มได้');
  }
  if (activeMatches.length > 1) {
    return {
      multiple: true,
      query: raw,
      candidates: activeMatches.map(j => ({
        JobID: j.JobID,
        JOBNumber: j.JOBNumber,
        SONumber: j.SONumber || '-',
        SOLineNo: j.SOLineNo || '',
        CustomerName: j.CustomerName || '-',
        ItemCode: j.ItemCode || '-',
        ItemName: j.ItemName || '-',
        TargetQuantity: Number(j.TargetQuantity || 0),
        JobStatus: j.JobStatus || 'Planned'
      }))
    };
  }
  const job = activeMatches[0];

  const so = readSheetObjects_('SalesOrders').find(s =>
    (job.SOID && String(s.SOID) === String(job.SOID)) ||
    (job.SONumber && String(s.SONumber) === String(job.SONumber))
  ) || {};
  const allSoItems = readSheetObjects_('SalesOrderItems');
  const soLine = job.SOItemID
    ? (allSoItems.find(l => String(l.SOItemID) === String(job.SOItemID)) || {})
    : {};
  const soTotalLines = job.SOID
    ? allSoItems.filter(l => String(l.SOID) === String(job.SOID)).length
    : 1;
  const cust = readCachedMasterSheet_('Customers', 180).find(c =>
    (job.CustomerID && String(c.CustomerID) === String(job.CustomerID)) ||
    (so.CustomerID && String(c.CustomerID) === String(so.CustomerID))
  ) || {};
  const item = readCachedMasterSheet_('ItemDetails', 180).find(i =>
    (job.ItemID && String(i.ItemID) === String(job.ItemID)) ||
    (soLine.ItemID && String(i.ItemID) === String(soLine.ItemID)) ||
    (job.ItemCode && String(i.ItemCode) === String(job.ItemCode))
  ) || {};

  const existingLots = readSheetObjects_('FinishedLots').filter(l => String(l.JobID) === String(job.JobID) && isFinishedLotActiveStatus_(l.Status));
  const producedGoodRolls = existingLots.reduce((s, l) => s + Number(l.GoodRolls || 0), 0);
  const targetQty = Number(job.TargetQuantity || 0);
  const cleanJob = stripPricingFields_(job);
  delete cleanJob._rowIndex;
  cleanJob.SOLineNo = cleanJob.SOLineNo || soLine.LineNo || '';
  cleanJob.SOTotalLines = soTotalLines || 1;
  cleanJob.ProductionNote = cleanJob.ProductionNote || soLine.ProductionNote || soLine.LineNote || item.ProductionNote || '';

  return {
    multiple: false,
    job: cleanJob,
    so: {
      SONumber: so.SONumber || job.SONumber || '-',
      SOLineNo: cleanJob.SOLineNo || '-',
      SOTotalLines: cleanJob.SOTotalLines,
      SOItemID: job.SOItemID || soLine.SOItemID || '',
      OrderDate: so.OrderDate || so.SODate || '-',
      DueDate: soLine.DeliveryDate || so.DeliveryDate || so.DueDate || job.DueDate || '-',
      CustomerPO: so.CustomerPO || '-',
      ApprovalStatus: so.ApprovalStatus || '-',
      ProductionNote: cleanJob.ProductionNote || ''
    },
    customer: {
      CustomerID: cust.CustomerID || job.CustomerID || '',
      CustomerCode: cust.CustomerCode || job.CustomerCode || '-',
      CustomerName: cust.CustomerName || job.CustomerName || so.CustomerName || '-'
    },
    item: {
      ItemID: item.ItemID || job.ItemID || '',
      ItemCode: item.ItemCode || job.ItemCode || '-',
      ItemName: soLine.ItemName || item.ItemName || job.ItemName || '-',
      Specification: cleanJob.Specification || soLine.Specification || item.Specification || '-',
      Barcode: soLine.Barcode || item.Barcode || job.Barcode || '-',
      ProductType: soLine.ProductType || item.ProductType || '-',
      Micron: cleanJob.Micron || soLine.Micron || item.Micron || '-',
      WidthMm: cleanJob.WidthMm || soLine.WidthMm || item.WidthMm || '-',
      LengthM: cleanJob.LengthM || soLine.LengthM || item.LengthM || '-',
      PackagingUnit: soLine.PackagingUnit || item.PackagingUnit || job.PackagingUnit || 'ม้วน',
      RollsPerCarton: Number(soLine.RollsPerPackage || item.RollsPerCarton || job.RollsPerCarton || 0),
      NetWeightKg: Number(cleanJob.NetFilmWeightKg || soLine.NetFilmWeightKg || item.NetFilmWeightKg || item.NetWeightKg || 0),
      CoreWeightKg: Number(cleanJob.CoreWeightKg || soLine.CoreWeightKg || item.CoreWeightKg || 0),
      GrossWeightKg: Number(cleanJob.GrossWeightKg || soLine.GrossWeightKg || item.GrossWeightKg || 0),
      BoxCode: cleanJob.BoxCode || soLine.BoxCode || item.BoxCode || '-',
      CoreCode: resolveCanonicalCoreSpec_(cleanJob.CoreCode || soLine.CoreCode || item.CoreCode || '', Number(cleanJob.CoreWeightKg || soLine.CoreWeightKg || item.CoreWeightKg || 0), soLine.ProductType || item.ProductType, item.ItemCode || job.ItemCode, cleanJob.CoreSKU || soLine.CoreSKU || item.CoreSKU).coreCode || '-',
      CapCode: item.CapCode || '-'
    },
    progress: {
      producedGoodRolls: producedGoodRolls,
      targetQuantity: targetQty,
      remainingRolls: Math.max(0, targetQty - producedGoodRolls),
      overProducedRolls: Math.max(0, producedGoodRolls - targetQty)
    }
  };
}

function validateJumboLotForJob_(user, payload) {
  let raw = String(payload.jumboLot || payload.barcode || '').trim();
  if (raw.charAt(0) === '{') {
    try {
      const p = JSON.parse(raw);
      raw = String(p.jumboLot || p.JumboLOT || p.lotNo || raw).trim();
    } catch (e) {}
  }
  if (!raw) throwAppError_('INVALID_BARCODE', 'กรุณาสแกนหรือพิมพ์เลข Jumbo LOT');
  const q = raw.toUpperCase();
  const jumbos = readSheetObjects_('JumboProduction');
  const jumbo = jumbos.find(j =>
    String(j.JumboLOT || '').trim().toUpperCase() === q ||
    String(j.JumboID || '').trim().toUpperCase() === q
  );
  if (!jumbo) {
    throwAppError_('JUMBO_NOT_FOUND', 'ไม่พบม้วน Jumbo LOT: ' + raw + ' ในระบบ');
  }
  const rwSt = String(jumbo.RewindStatus || '').trim().toUpperCase();
  const qSt = String(jumbo.QualityStatus || '').trim().toUpperCase();
  if (rwSt === 'TO_REGRIND' || qSt === 'TO_REGRIND' || qSt === 'REJECT') {
    throwAppError_('JUMBO_NOT_USABLE', 'Jumbo LOT ' + jumbo.JumboLOT + ' อยู่ในสถานะ ' + (jumbo.RewindStatus || jumbo.QualityStatus) + ' ไม่สามารถนำมากรอได้');
  }
  const remKg = Number(jumbo.RemainingWeightKg || 0);
  if (remKg <= 0.001) {
    throwAppError_('JUMBO_DEPLETED', 'Jumbo LOT ' + jumbo.JumboLOT + ' ถูกใช้หมดแล้ว (คงเหลือ 0 กก.)');
  }

  const jobId = String(payload.jobId || '').trim();
  let jobInfo = null;
  if (jobId) {
    const job = readSheetObjects_('ProductionJobs').find(j => String(j.JobID) === jobId || String(j.JOBNumber) === jobId);
    if (job) {
      jobInfo = job;
      const boundJobNo = String(jumbo.JOBNumber || '').trim().toUpperCase();
      if (boundJobNo && boundJobNo !== '-' && boundJobNo !== String(job.JOBNumber || '').trim().toUpperCase()) {
        throwAppError_('JUMBO_JOB_MISMATCH', 'Jumbo LOT ' + jumbo.JumboLOT + ' ผูกไว้เฉพาะใบสั่งผลิต ' + jumbo.JOBNumber + ' ไม่ตรงกับ JOB ที่เลือก (' + job.JOBNumber + ')');
      }
      const jMic = Number(jumbo.ThicknessMicron || 0);
      const jobMic = Number(job.Micron || 0);
      if (jMic > 0 && jobMic > 0 && Math.abs(jMic - jobMic) > 0.5) {
        throwAppError_('JUMBO_SPEC_MISMATCH', 'ความหนา Jumbo LOT ' + jumbo.JumboLOT + ' (' + jMic + ' µm) ไม่ตรงกับสเปกของ JOB ' + job.JOBNumber + ' (' + jobMic + ' µm)');
      }
    }
  }
  return {
    valid: true,
    jumboLot: jumbo.JumboLOT,
    jumboId: jumbo.JumboID || '',
    remainingWeightKg: Number(remKg.toFixed(2)),
    actualWeightKg: Number(jumbo.ActualWeightKg || 0),
    thicknessMicron: Number(jumbo.ThicknessMicron || 0),
    specification: jumbo.Specification || '',
    machineCode: jumbo.MachineCode || '',
    shiftCode: jumbo.ShiftCode || '',
    boundJobNo: jumbo.JOBNumber || '',
    matchedJobNo: jobInfo ? jobInfo.JOBNumber : ''
  };
}


// ============================================================================
// [ZONE: SALES PRICE POLICY & PRICE FILM 2569 ENGINE]
// ============================================================================
const DEFAULT_FILM_PRICE_TIERS = {
  effectiveDate: '2026-10-01',
  t1_9: 69,
  t10_29: 68,
  t30_49: 67,
  t50_99: 65,
  t100_plus: 63,
  machineAddon: 2,
  cutCore12: 75,
  cutCore3: 78,
  cutScrap: 82,
  cashDiscountPerKg: 1,
  minOrderAmount: 3000,
  maxDiscountPct: 5
};

function getFilmPriceTiers_() {
  const rows = readCachedMasterSheet_('SystemSettings', 300);
  const found = rows.find(r => String(r.SettingKey || r.Key || '') === 'FILM_PRICE_TIERS');
  if (found && (found.SettingValue || found.Value)) {
    try {
      return Object.assign({}, DEFAULT_FILM_PRICE_TIERS, JSON.parse(found.SettingValue || found.Value));
    } catch (e) {}
  }
  return Object.assign({}, DEFAULT_FILM_PRICE_TIERS);
}

function computeFilmMinPrice_(item, cartons, policies, tiers, unit, paymentTerm) {
  const t = tiers || getFilmPriceTiers_();
  const selUnit = String(unit || item.StandardUnit || 'ม้วน').trim();
  const rollsPerCarton = Math.max(1, Number(item.RollsPerCarton || 1));
  const netKg = Number(item.NetFilmWeightKg || 0);
  const payTerm = String(paymentTerm || 'CREDIT').toUpperCase() === 'CASH' ? 'CASH' : 'CREDIT';
  const cashDisc = Math.max(0, Number(t.cashDiscountPerKg != null ? t.cashDiscountPerKg : 1));

  // Always evaluate directly against Manager's Price Film tiers (no legacy SalesPricePolicies override)
  const name = String(item.ItemName || '') + ' ' + String(item.ProductType || '') + ' ' + String(item.CoreCode || '');
  const c = Math.max(1, Number(cartons || 1));
  let ratePerKg = Number(t.t1_9 || 69);
  let ruleLabel = '1-9 ลัง';

  if (name.indexOf('เศษ') >= 0) {
    ratePerKg = Number(t.cutScrap || 82);
    ruleLabel = 'ไซส์ตัดมีเศษทิ้ง';
  } else if (name.indexOf('ไซส์ตัด') >= 0 || name.indexOf('ตัด') >= 0) {
    if (name.indexOf('3') >= 0) {
      ratePerKg = Number(t.cutCore3 || 78);
      ruleLabel = 'ไซส์ตัด แกน 3 นิ้ว';
    } else {
      ratePerKg = Number(t.cutCore12 || 75);
      ruleLabel = 'ไซส์ตัด แกน 1,2 นิ้ว';
    }
  } else {
    if (c >= 100) { ratePerKg = Number(t.t100_plus || 63); ruleLabel = '100+ ลัง'; }
    else if (c >= 50) { ratePerKg = Number(t.t50_99 || 65); ruleLabel = '50-99 ลัง'; }
    else if (c >= 30) { ratePerKg = Number(t.t30_49 || 67); ruleLabel = '30-49 ลัง'; }
    else if (c >= 10) { ratePerKg = Number(t.t10_29 || 68); ruleLabel = '10-29 ลัง'; }
    if (name.indexOf('พันเครื่อง') >= 0 || name.toUpperCase().indexOf('MACHINE') >= 0 || String(item.ItemCode || '').indexOf('MR-') === 0) {
      ratePerKg += Number(t.machineAddon || 2);
      ruleLabel += ' + พันเครื่อง';
    }
  }
  if (payTerm === 'CASH' && cashDisc > 0) {
    ratePerKg = Math.max(0, Number((ratePerKg - cashDisc).toFixed(2)));
    ruleLabel += ' (เงินสด -' + cashDisc + ' บ./กก.)';
  } else {
    ruleLabel += ' (เครดิต)';
  }
  const minPerRoll = netKg > 0 ? Number((ratePerKg * netKg).toFixed(2)) : ratePerKg;
  const minPerCarton = Number((minPerRoll * rollsPerCarton).toFixed(2));
  const minPerKg = Number(ratePerKg.toFixed(2));
  const minPriceForUnit = selUnit === 'ลัง' ? minPerCarton : (selUnit === 'กก.' ? minPerKg : minPerRoll);
  return {
    source: 'PRICE_FILM_TIER',
    ratePerKg: ratePerKg,
    netFilmWeightKg: netKg,
    rollsPerCarton: rollsPerCarton,
    minPricePerRoll: minPerRoll,
    minPricePerCarton: minPerCarton,
    minPricePerKg: minPerKg,
    minPricePerUnit: minPriceForUnit,
    unit: selUnit,
    ruleLabel: ruleLabel + ' (' + ratePerKg + ' บ./กก.)'
  };
}

function getSalesPricePolicies_() {
  const tiers = getFilmPriceTiers_();
  const policies = readCachedMasterSheet_('SalesPricePolicies', 180).filter(p => String(p.Status || 'ACTIVE').toUpperCase() === 'ACTIVE');
  return { tiers: tiers, items: policies.slice(0, 200), totalPolicies: policies.length };
}

function saveSalesPricePolicy_(user, payload) {
  const tiers = Object.assign({}, DEFAULT_FILM_PRICE_TIERS, {
    effectiveDate: String(payload.effectiveDate || todayStr_()).slice(0, 10),
    t1_9: Number(payload.t1_9 || 69),
    t10_29: Number(payload.t10_29 || 68),
    t30_49: Number(payload.t30_49 || 67),
    t50_99: Number(payload.t50_99 || 65),
    t100_plus: Number(payload.t100_plus || 63),
    machineAddon: Number(payload.machineAddon != null ? payload.machineAddon : 2),
    cutCore12: Number(payload.cutCore12 || 75),
    cutCore3: Number(payload.cutCore3 || 78),
    cutScrap: Number(payload.cutScrap || 82),
    cashDiscountPerKg: Number(payload.cashDiscountPerKg != null ? payload.cashDiscountPerKg : 1),
    minOrderAmount: Number(payload.minOrderAmount || 3000),
    maxDiscountPct: Number(payload.maxDiscountPct != null ? payload.maxDiscountPct : 5)
  });

  const ss = getDb_();
  const ws = ss.getSheetByName('SystemSettings');
  if (ws) {
    const vals = ws.getDataRange().getValues();
    const hdr = vals[0] || [];
    const kIdx = hdr.indexOf('SettingKey') >= 0 ? hdr.indexOf('SettingKey') : 0;
    const vIdx = hdr.indexOf('SettingValue') >= 0 ? hdr.indexOf('SettingValue') : 1;
    let updated = false;
    for (let r = 1; r < vals.length; r++) {
      if (String(vals[r][kIdx]) === 'FILM_PRICE_TIERS') {
        ws.getRange(r + 1, vIdx + 1).setValue(JSON.stringify(tiers));
        updated = true;
        break;
      }
    }
    if (!updated) {
      const row = new Array(Math.max(hdr.length, 2)).fill('');
      row[kIdx] = 'FILM_PRICE_TIERS';
      row[vIdx] = JSON.stringify(tiers);
      ws.appendRow(row);
    }
  }
  writeAudit_(user.Username, user.RoleCode, 'SALES_POLICY', 'SAVE_PRICE_TIERS', 'SystemSettings', 'FILM_PRICE_TIERS', '', 'อัปเดตตารางราคา Price ฟิล์ม (1-9:' + tiers.t1_9 + ', 100+:' + tiers.t100_plus + ')');
  invalidateSheetCache_('SystemSettings');
  return { tiers: tiers };
}

function saveItemPricePolicy_(user, payload) {
  const itemCode = String(payload.itemCode || '').trim();
  const minPrice = Number(payload.minPricePerUnit || 0);
  const stdPrice = Number(payload.standardPricePerUnit || minPrice || 0);
  if (!itemCode || minPrice <= 0) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัสสินค้าและราคาขั้นต่ำมากกว่า 0');
  const now = nowIso_();
  const policies = readSheetObjects_('SalesPricePolicies');
  const existing = policies.find(p => String(p.ItemCode || '').trim() === itemCode && String(p.Status || 'ACTIVE').toUpperCase() === 'ACTIVE');
  if (existing && existing.PolicyID) {
    updateRowObjectByKey_('SalesPricePolicies', 'PolicyID', existing.PolicyID, {
      MinPricePerUnit: minPrice,
      StandardPricePerUnit: stdPrice,
      EffectiveFrom: String(payload.effectiveFrom || todayStr_()).slice(0, 10),
      UpdatedAt: now,
      UpdatedBy: user.Username
    });
    writeAudit_(user.Username, user.RoleCode, 'SALES_POLICY', 'UPDATE_ITEM_POLICY', 'SalesPricePolicies', existing.PolicyID, '', 'อัปเดตราคาขั้นต่ำ ' + itemCode + ' = ' + minPrice);
    return { policyId: existing.PolicyID, itemCode: itemCode, minPricePerUnit: minPrice, standardPricePerUnit: stdPrice };
  }
  const policyId = generateUuid_('POL');
  appendRowObject_('SalesPricePolicies', {
    PolicyID: policyId,
    ItemCode: itemCode,
    StandardPricePerUnit: stdPrice,
    MinPricePerUnit: minPrice,
    EffectiveFrom: String(payload.effectiveFrom || todayStr_()).slice(0, 10),
    Status: 'ACTIVE',
    CreatedAt: now,
    CreatedBy: user.Username,
    UpdatedAt: now,
    UpdatedBy: user.Username
  });
  writeAudit_(user.Username, user.RoleCode, 'SALES_POLICY', 'CREATE_ITEM_POLICY', 'SalesPricePolicies', policyId, '', 'ตั้งราคาขั้นต่ำเฉพาะสินค้า ' + itemCode + ' = ' + minPrice);
  return { policyId: policyId, itemCode: itemCode, minPricePerUnit: minPrice, standardPricePerUnit: stdPrice };
}


function createSalesCustomer_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const custName = String(payload.customerName || '').trim();
    if (!custName) throwAppError_('INVALID_INPUT', 'กรุณาระบุชื่อบริษัท / ลูกค้า');
    const rawCode = String(payload.customerCode || payload.expressCode || '').trim();
    const normCode = /^\d{1,4}$/.test(rawCode) ? rawCode.padStart(4, '0') : rawCode;
    const custCode = normCode || ('CUS-' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyMMddHHmmss'));
    const expressCode = /^\d{3,6}$/.test(custCode) ? custCode : String(payload.expressCode || '').trim();
    const custId = generateUuid_('CUS');
    const salesCode = String(user.SalesCode || user.Username || '').trim();
    const now = nowIso_();
    const creditTermDays = Math.max(0, Math.round(Number(payload.creditTermDays || 0)));
    const creditLimit = Math.max(0, Number(payload.creditLimit || 0));
    const billAddr = String(payload.billingAddress || payload.address || '').trim();
    const shipAddr = String(payload.shippingAddress || payload.address || billAddr).trim();
    const payCond = String(payload.paymentCondition || (creditTermDays > 0 ? ('เครดิต ' + creditTermDays + ' วัน') : 'เงินสด')).trim();
    const custType = String(payload.customerType || (creditTermDays > 0 ? 'ลูกค้าประจำ' : 'ลูกค้าขายเงินสดเท่านั้น')).trim();

    ensureSheetColumns_('Customers', [
      'ExpressCode', 'TaxID', 'Email', 'BillingAddress', 'ShippingAddress',
      'CreditTermDays', 'CreditLimit', 'PaymentCondition', 'CustomerType', 'BillingNote'
    ]);

    const rec = {
      CustomerID: custId,
      CustomerCode: custCode,
      ExpressCode: expressCode,
      CustomerName: custName,
      TaxID: String(payload.taxId || '').trim(),
      ContactPerson: String(payload.contactName || '').trim(),
      ContactName: String(payload.contactName || '').trim(),
      Phone: String(payload.phone || '').trim(),
      Email: String(payload.email || '').trim(),
      BillingAddress: billAddr,
      ShippingAddress: shipAddr,
      Address: shipAddr || billAddr,
      CreditTermDays: creditTermDays,
      CreditLimit: creditLimit,
      PaymentCondition: payCond,
      CustomerType: custType,
      AssignedSalesUsername: resolveCanonicalSalesOwnerName_(user),
      SalesCode: salesCode,
      SourceSalesOwner: resolveCanonicalSalesOwnerName_(user),
      CreatedBy: user.Username,
      CreatedAt: now,
      UpdatedAt: now,
      Status: 'ACTIVE',
      IsActive: true
    };
    appendRowObject_('Customers', rec);
    try {
      appendRowObject_('CustomerAssignments', {
        AssignmentID: generateUuid_('ASG'),
        CustomerID: custId,
        SalesUsername: resolveCanonicalSalesOwnerName_(user),
        SalesCode: salesCode,
        IsActive: true,
        CreatedAt: now
      });
    } catch (ignoreAsg) {}
    invalidateSheetCache_('Customers');
    try { CacheService.getScriptCache().remove('MASTER_Customers'); } catch (e) {}
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'CUSTOMERS', 'CREATE_SALES_CUSTOMER', 'Customers', custId, '', 'เพิ่มลูกค้าใหม่และผูกสิทธิ์ให้ ' + user.Username + ' (' + salesCode + ')');
    return { customer: rec };
  } finally {
    lock.releaseLock();
  }
}


// ============================================================================
// [ZONE: UNIFIED 3-MODULE PRODUCTION -> PENDING COSTING SYNC ENGINE]
// ============================================================================
const COSTING_SYNC_SCHEMAS = {
  prod_resin_receipts: [
    'receipt_id', 'ims_issue_no', 'receipt_date', 'shift_code',
    'material_code', 'material_name', 'bags_qty', 'qty_kg',
    'received_by', 'status', 'created_at'
  ],
  prod_mixing_runs: [
    'MixRunID', 'MixingDate', 'Shift', 'TankCode', 'FormulaCode', 'Micron',
    'bags_7420A', 'bags_3518', 'bags_3812', 'kg_glue', 'kg_regrind',
    'ComponentsJson', 'TotalBatchKg', 'Note', 'RecordedBy',
    'CostingSyncStatus', 'CostingBatchID', 'created_at'
  ],
  ResinTankBalances: [
    'BalanceKey', 'BalanceType', 'Code', 'Label', 'OpeningKg', 'AdjustKg',
    'CountDate', 'CountBy', 'Note', 'UpdatedAt'
  ],
  prod_jumbo_rolls: [
    'JumboLOT', 'ProductionDate', 'Shift', 'MachineCode', 'MixRunRef',
    'JumboSpecCode', 'RollCount', 'Formula', 'Micron', 'WidthMm', 'SONo', 'JobNo', 'CustomerName',
    'ItemCode', 'ItemName', 'Specification', 'InputResinKg',
    'ActualWeightKg', 'ScrapKg', 'YieldPct', 'RecordedBy',
    'CostingSyncStatus', 'CostingBatchID', 'created_at'
  ],
  CostingOutboundQueue: [
    'QueueID', 'RequestId', 'PeriodDate', 'ShiftCode', 'PayloadJson',
    'Status', 'BatchId', 'LastError', 'AttemptCount', 'CreatedAt', 'UpdatedAt'
  ]
};

function ensureCostingSyncModulesSchema_(forceCheck) {
  if (!forceCheck) {
    if (_REQ_SCHEMA_CACHE_['COSTING_SYNC']) return;
    try {
      if (CacheService.getScriptCache().get('PROD_SCH_COSTING_SYNC') === '1') {
        _REQ_SCHEMA_CACHE_['COSTING_SYNC'] = true;
        return;
      }
    } catch (e) {}
  }
  const ss = getDb_();
  const missingSheets = Object.keys(COSTING_SYNC_SCHEMAS).filter(name => !ss.getSheetByName(name));
  if (missingSheets.length > 0) {
    const lock = LockService.getScriptLock();
    const alreadyLocked = (typeof lock.hasLock === 'function') ? lock.hasLock() : false;
    if (!alreadyLocked) lock.waitLock(15000);
    try {
      missingSheets.forEach(name => {
        if (!ss.getSheetByName(name)) {
          try {
            const sh = ss.insertSheet(name);
            sh.appendRow(COSTING_SYNC_SCHEMAS[name]);
            sh.setFrozenRows(1);
          } catch (raceErr) {
            if (!ss.getSheetByName(name)) throw raceErr;
          }
        }
      });
    } finally {
      if (!alreadyLocked) lock.releaseLock();
    }
  }
  Object.keys(COSTING_SYNC_SCHEMAS).forEach(name => {
    const sh = ss.getSheetByName(name);
    const reqHdrs = COSTING_SYNC_SCHEMAS[name];
    if (sh && sh.getLastColumn() > 0) {
      const existing = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(h => String(h || '').trim());
      const missingCols = reqHdrs.filter(h => existing.indexOf(h) < 0);
      if (missingCols.length > 0) {
        sh.getRange(1, existing.length + 1, 1, missingCols.length).setValues([missingCols]);
      }
    }
  });
  _REQ_SCHEMA_CACHE_['COSTING_SYNC'] = true;
  try { CacheService.getScriptCache().put('PROD_SCH_COSTING_SYNC', '1', 1800); } catch (e) {}
}

function normalizeMixTankCode_(rawTank, rawFormula) {
  const s = (String(rawTank || '') + ' ' + String(rawFormula || '')).trim().toUpperCase();
  if (s.indexOf('MACHINE') >= 0 || s.indexOf('พันเครื่อง') >= 0 || s.indexOf('MCH') >= 0) return 'MACHINE';
  return 'HAND';
}

function calcGradeFloorStock_(receipts, mixings, balanceRows) {
  const grades = {};
  let masterRows = [];
  try {
    if (typeof readSheetObjects_ === 'function') {
      masterRows = (readSheetObjects_('ResinMaster') || []).filter(r => String(r.Status || 'ACTIVE').toUpperCase() !== 'INACTIVE' && String(r.ResinCode || '').trim());
    }
  } catch (e) { masterRows = []; }

  if (masterRows.length > 0) {
    masterRows.forEach(r => {
      const code = String(r.ResinCode || '').trim();
      grades[code] = {
        code: code,
        label: String(r.ResinName || code),
        category: String(r.Category || 'Virgin'),
        openingKg: 0, inKg: 0, outKg: 0, adjustKg: 0, remainKg: 0, remainBags: 0, countDate: '', countBy: ''
      };
    });
  } else {
    // Fallback when ResinMaster sheet has not been seeded yet
    [
      { code: '00-0160', label: 'LLDPE 7420A', category: 'Virgin' },
      { code: '00-0161', label: 'EXCEED 3518', category: 'Virgin' },
      { code: '00-0162', label: 'LDPE / 3812', category: 'Virgin' },
      { code: 'GLUE', label: 'กาว / สารเติมแต่ง', category: 'Additive' }
    ].forEach(d => {
      grades[d.code] = { code: d.code, label: d.label, category: d.category, openingKg: 0, inKg: 0, outKg: 0, adjustKg: 0, remainKg: 0, remainBags: 0, countDate: '', countBy: '' };
    });
  }
  if (!Object.keys(grades).some(k => k.toUpperCase() === 'REGRIND')) {
    grades['REGRIND'] = { code: 'REGRIND', label: 'เม็ดบด Regrind', category: 'Regrind', openingKg: 0, inKg: 0, outKg: 0, adjustKg: 0, remainKg: 0, remainBags: 0, countDate: '', countBy: '' };
  }

  function resolveGradeKey_(rawCode, rawName, autoCreate) {
    const c = String(rawCode || '').trim();
    const cUp = c.toUpperCase();
    const nm = String(rawName || '').toLowerCase();
    const keys = Object.keys(grades);
    const exact = keys.find(k => k.toUpperCase() === cUp);
    if (exact) return exact;
    // Match legacy Express codes <-> ResinMaster codes
    const aliasChecks = [
      { match: cUp === '00-0160' || cUp.indexOf('7420') >= 0 || nm.indexOf('7420') >= 0, needle: '7420' },
      { match: cUp === '00-0161' || cUp.indexOf('3518') >= 0 || nm.indexOf('3518') >= 0, needle: '3518' },
      { match: cUp === '00-0162' || cUp.indexOf('3812') >= 0 || nm.indexOf('3812') >= 0, needle: '3812' },
      { match: cUp === 'GLUE' || nm.indexOf('กาว') >= 0 || nm.indexOf('glue') >= 0 || nm.indexOf('pib') >= 0, needle: 'glue' },
      { match: cUp === 'REGRIND' || nm.indexOf('regrind') >= 0 || nm.indexOf('เม็ดบด') >= 0, needle: 'regrind' }
    ];
    for (let i = 0; i < aliasChecks.length; i++) {
      if (!aliasChecks[i].match) continue;
      const hit = keys.find(k => k.toLowerCase().indexOf(aliasChecks[i].needle) >= 0 || String(grades[k].label || '').toLowerCase().indexOf(aliasChecks[i].needle) >= 0);
      if (hit) return hit;
    }
    if (autoCreate && c) {
      grades[c] = { code: c, label: String(rawName || c), category: 'Virgin', openingKg: 0, inKg: 0, outKg: 0, adjustKg: 0, remainKg: 0, remainBags: 0, countDate: '', countBy: '' };
      return c;
    }
    return '';
  }

  (balanceRows || []).forEach(b => {
    if (String(b.BalanceType || '').toUpperCase() !== 'RAW_GRADE') return;
    const code = String(b.Code || '').trim();
    if (!code) return;
    const key = resolveGradeKey_(code, b.Label, true);
    if (!key) return;
    grades[key].openingKg += Number(b.OpeningKg || 0);
    grades[key].adjustKg += Number(b.AdjustKg || 0);
    if (b.CountDate) grades[key].countDate = String(b.CountDate).slice(0, 10);
    if (b.CountBy) grades[key].countBy = String(b.CountBy);
  });

  (receipts || []).forEach(r => {
    if (String(r.status || 'Active') !== 'Active') return;
    const code = String(r.material_code || '').trim();
    const kg = Number(r.qty_kg || 0);
    const key = resolveGradeKey_(code, r.material_name, true);
    if (key) grades[key].inKg += kg;
  });

  // Include daily Regrind Receipts (เม็ดบดรายวัน หน่วย กก.) into REGRIND floor stock
  try {
    const regrindList = readSheetObjects_('RegrindReceipts');
    const kRegIn = resolveGradeKey_('REGRIND', 'เม็ดบด', true);
    if (kRegIn && Array.isArray(regrindList)) {
      regrindList.forEach(rr => {
        if (String(rr.Status || 'ACTIVE').toUpperCase() !== 'ACTIVE') return;
        const outKg = Number(rr.OutputRegrindKg || 0);
        if (outKg > 0) grades[kRegIn].inKg += outKg;
      });
    }
  } catch (eRegIn) {}

  (mixings || []).forEach(m => {
    let parsedComps = null;
    try {
      const rawJson = m.GradeDetailsJson || m.ComponentsJson || '';
      if (rawJson) {
        const arr = JSON.parse(rawJson);
        if (Array.isArray(arr) && arr.length > 0) parsedComps = arr;
      }
    } catch (e) { parsedComps = null; }

    if (parsedComps) {
      parsedComps.forEach(c => {
        const kg = Number(c.kg || (Number(c.bags || 0) * 25) || 0);
        if (kg <= 0) return;
        const key = resolveGradeKey_(c.materialCode || c.code, c.materialName || c.name, true);
        if (key) grades[key].outKg += kg;
      });
    } else {
      const k7420 = resolveGradeKey_('7420A', 'LLDPE 7420A', false);
      const k3518 = resolveGradeKey_('3518', 'EXCEED 3518', false);
      const k3812 = resolveGradeKey_('3812', 'LDPE 3812', false);
      const kGlue = resolveGradeKey_('GLUE', 'กาว', false);
      const kReg = resolveGradeKey_('REGRIND', 'เม็ดบด', false);
      if (k7420) grades[k7420].outKg += Number(m.bags_7420A || 0) * 25;
      if (k3518) grades[k3518].outKg += Number(m.bags_3518 || 0) * 25;
      if (k3812) grades[k3812].outKg += Number(m.bags_3812 || 0) * 25;
      if (kGlue) grades[kGlue].outKg += Number(m.kg_glue || 0);
      if (kReg) grades[kReg].outKg += Number(m.kg_regrind || 0);
    }
  });

  Object.keys(grades).forEach(k => {
    const g = grades[k];
    g.openingKg = Number(g.openingKg.toFixed(2));
    g.inKg = Number(g.inKg.toFixed(2));
    g.outKg = Number(g.outKg.toFixed(2));
    g.adjustKg = Number(g.adjustKg.toFixed(2));
    g.remainKg = Number((g.openingKg + g.inKg - g.outKg + g.adjustKg).toFixed(2));
    const isBagged = String(g.category || 'Virgin').toLowerCase() === 'virgin' && k.toUpperCase() !== 'GLUE' && k.toUpperCase() !== 'REGRIND';
    g.isBagged = isBagged;
    g.remainBags = isBagged ? Number((g.remainKg / 25).toFixed(2)) : 0;
  });
  return Object.keys(grades).map(k => grades[k]);
}

function getResinMixingHub_() {
  ensureCostingSyncModulesSchema_();
  const receipts = readSheetObjects_('prod_resin_receipts');
  const mixings = readSheetObjects_('prod_mixing_runs');
  const jumbos = readSheetObjects_('prod_jumbo_rolls');
  const fgLots = readSheetObjects_('FinishedLots');
  const balances = readSheetObjects_('ResinTankBalances');
  const gradeStock = calcGradeFloorStock_(receipts, mixings, balances);

  const tanks = {
    HAND: {
      code: 'HAND', label: 'ถังผสมพันมือ', subLabel: 'Hand-Roll Mixing Tank',
      openingKg: 0, mixedInKg: 0, blownOutKg: 0, adjustKg: 0, remainKg: 0,
      batchCount: 0, lastMixAt: '', countDate: '', countBy: ''
    },
    MACHINE: {
      code: 'MACHINE', label: 'ถังผสมพันเครื่อง', subLabel: 'Machine-Roll Mixing Tank',
      openingKg: 0, mixedInKg: 0, blownOutKg: 0, adjustKg: 0, remainKg: 0,
      batchCount: 0, lastMixAt: '', countDate: '', countBy: ''
    }
  };

  balances.forEach(b => {
    if (String(b.BalanceType || '').toUpperCase() !== 'TANK') return;
    const tk = normalizeMixTankCode_(b.Code, '');
    if (!tanks[tk]) return;
    tanks[tk].openingKg = Number(b.OpeningKg || 0);
    tanks[tk].adjustKg = Number(b.AdjustKg || 0);
    tanks[tk].countDate = String(b.CountDate || '').slice(0, 10);
    tanks[tk].countBy = String(b.CountBy || '');
  });

  const today = todayStr_();
  let todayMixCount = 0, todayMixKg = 0;
  const enrichedMixings = mixings.map(m => {
    const tk = normalizeMixTankCode_(m.TankCode, m.FormulaCode);
    const batchKg = Number(m.TotalBatchKg || 0);
    tanks[tk].mixedInKg += batchKg;
    tanks[tk].batchCount += 1;
    const mDate = String(m.MixingDate || '').slice(0, 10);
    if (mDate === today) { todayMixCount++; todayMixKg += batchKg; }
    if (!tanks[tk].lastMixAt || String(m.created_at || mDate) > tanks[tk].lastMixAt) {
      tanks[tk].lastMixAt = String(m.created_at || mDate);
    }
    return Object.assign({}, m, {
      TankCode: tk,
      TankLabel: tk === 'MACHINE' ? 'ถังผสมพันเครื่อง' : 'ถังผสมพันมือ'
    });
  });

  jumbos.forEach(j => {
    const tk = normalizeMixTankCode_('', j.Formula || j.Specification);
    const usedKg = Number(j.ActualWeightKg || 0) + Number(j.ScrapKg || 0);
    tanks[tk].blownOutKg += usedKg;
  });

  fgLots.forEach(l => {
    if (String(l.EntryType || '').toUpperCase() !== 'DIRECT_BLOW') return;
    if (!isFinishedLotActiveStatus_(l.Status)) return;
    const tk = normalizeMixTankCode_('', l.DirectBlowFormula || 'HAND');
    const usedKg = Number(l.WeightKG || 0) + Number(l.ScrapWeightKg || 0);
    tanks[tk].blownOutKg += usedKg;
  });

  ['HAND', 'MACHINE'].forEach(k => {
    const t = tanks[k];
    t.openingKg = Number(t.openingKg.toFixed(2));
    t.mixedInKg = Number(t.mixedInKg.toFixed(2));
    t.blownOutKg = Number(t.blownOutKg.toFixed(2));
    t.adjustKg = Number(t.adjustKg.toFixed(2));
    t.remainKg = Number((t.openingKg + t.mixedInKg - t.blownOutKg + t.adjustKg).toFixed(2));
  });

  const rawTotalKg = Number(gradeStock.reduce((s, g) => s + Number(g.remainKg || 0), 0).toFixed(2));
  const rawTotalBags = Number(gradeStock.reduce((s, g) => s + Number(g.remainBags || 0), 0).toFixed(1));

  return {
    gradeStock: gradeStock,
    tanks: [tanks.HAND, tanks.MACHINE],
    mixings: enrichedMixings.slice(-150).reverse(),
    receipts: receipts.slice(-100).reverse(),
    summary: {
      rawTotalKg: rawTotalKg,
      rawTotalBags: rawTotalBags,
      handRemainKg: tanks.HAND.remainKg,
      machineRemainKg: tanks.MACHINE.remainKg,
      todayMixCount: todayMixCount,
      todayMixKg: Number(todayMixKg.toFixed(2)),
      pendingCostingMix: mixings.filter(m => String(m.CostingSyncStatus || '') === 'Pending Sync').length
    }
  };
}

function saveResinOpeningStock_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureCostingSyncModulesSchema_();
    const items = Array.isArray(payload.items) ? payload.items : [];
    const countDate = String(payload.countDate || todayStr_()).slice(0, 10);
    const countBy = String(payload.countBy || user.FullName || user.Username).trim();
    const now = nowIso_();
    const existing = readSheetObjects_('ResinTankBalances', true);
    let updated = 0;
    items.forEach(it => {
      const code = String(it.code || '').trim();
      if (!code) return;
      const key = 'RAW_' + code;
      const openKg = Number(Number(it.openingKg || 0).toFixed(2));
      const rec = {
        BalanceKey: key,
        BalanceType: 'RAW_GRADE',
        Code: code,
        Label: String(it.label || code),
        OpeningKg: openKg,
        AdjustKg: 0,
        CountDate: countDate,
        CountBy: countBy,
        Note: String(it.note || ''),
        UpdatedAt: now
      };
      if (existing.some(r => String(r.BalanceKey) === key)) {
        updateRowObjectByKey_('ResinTankBalances', 'BalanceKey', key, rec);
      } else {
        appendRowObject_('ResinTankBalances', rec);
      }
      updated++;
    });
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'RESIN_MIXING', 'OPENING_STOCK', 'ResinTankBalances', 'RAW_ALL', '', 'บันทึกยอดตรวจนับตั้งต้นเม็ดดิบ ' + updated + ' เกรด');
    return { updatedCount: updated, updated: updated };
  } finally {
    lock.releaseLock();
  }
}

function saveMixingTankAdjustment_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureCostingSyncModulesSchema_();
    const tankCode = normalizeMixTankCode_(payload.tankCode, '');
    const key = 'TANK_' + tankCode;
    const label = tankCode === 'MACHINE' ? 'ถังผสมพันเครื่อง' : 'ถังผสมพันมือ';
    const countDate = String(payload.countDate || todayStr_()).slice(0, 10);
    const countBy = String(payload.countBy || user.FullName || user.Username).trim();
    const note = String(payload.note || '').trim();
    const now = nowIso_();

    // Support either direct openingKg or setting actualRemainKg (calculates adjustKg delta automatically)
    const curHub = getResinMixingHub_();
    const curTank = (curHub.tanks || []).find(t => t.code === tankCode) || { openingKg: 0, mixedInKg: 0, blownOutKg: 0, adjustKg: 0 };
    let openingKg = curTank.openingKg;
    let adjustKg = curTank.adjustKg;
    if (payload.actualRemainKg !== undefined && payload.actualRemainKg !== '') {
      const targetActual = Number(payload.actualRemainKg || 0);
      const baseWithoutAdj = Number(curTank.openingKg || 0) + Number(curTank.mixedInKg || 0) - Number(curTank.blownOutKg || 0);
      adjustKg = Number((targetActual - baseWithoutAdj).toFixed(2));
    } else {
      openingKg = Number(Number(payload.openingKg || 0).toFixed(2));
      adjustKg = Number(Number(payload.adjustKg || 0).toFixed(2));
    }

    const existing = readSheetObjects_('ResinTankBalances', true);
    const rec = {
      BalanceKey: key,
      BalanceType: 'TANK',
      Code: tankCode,
      Label: label,
      OpeningKg: openingKg,
      AdjustKg: adjustKg,
      CountDate: countDate,
      CountBy: countBy,
      Note: note,
      UpdatedAt: now
    };
    if (existing.some(r => String(r.BalanceKey) === key)) {
      updateRowObjectByKey_('ResinTankBalances', 'BalanceKey', key, rec);
    } else {
      appendRowObject_('ResinTankBalances', rec);
    }
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'RESIN_MIXING', 'TANK_ADJUST', 'ResinTankBalances', key, note, 'ปรับยอดคงเหลือ ' + label + ' (Opening=' + openingKg + ', Adj=' + adjustKg + ')');
    return { tankCode: tankCode, openingKg: openingKg, adjustKg: adjustKg };
  } finally {
    lock.releaseLock();
  }
}

function getProdResinState_() {
  ensureCostingSyncModulesSchema_();
  const receipts = readSheetObjects_('prod_resin_receipts');
  const mixings = readSheetObjects_('prod_mixing_runs');
  const jumbos = readSheetObjects_('prod_jumbo_rolls');
  const queue = readSheetObjects_('CostingOutboundQueue');
  const gradeStock = calcGradeFloorStock_(receipts, mixings);
  return {
    receipts: receipts.slice(-150).reverse(),
    mixings: mixings.slice(-150).reverse(),
    gradeStock: gradeStock,
    pendingCounts: {
      mixings: mixings.filter(m => String(m.CostingSyncStatus || '') === 'Pending Sync').length,
      jumbos: jumbos.filter(j => String(j.CostingSyncStatus || '') === 'Pending Sync').length
    },
    outboundQueue: queue.slice(-30).reverse()
  };
}

function recordProdResinReceipt_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureCostingSyncModulesSchema_();
    const matCode = String(payload.material_code || '').trim();
    const matName = String(payload.material_name || '').trim() || matCode;
    const bagsQty = Number(payload.bags_qty || 0);
    const qtyKg = Number(payload.qty_kg || (bagsQty * 25));
    if (!matCode || qtyKg <= 0) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัสวัตถุดิบและน้ำหนักรับเข้า (กก.) มากกว่า 0');
    const rDate = String(payload.receipt_date || todayStr_()).slice(0, 10);
    const ymd = rDate.replace(/-/g, '');
    const existing = readSheetObjects_('prod_resin_receipts').filter(r => String(r.receipt_id || '').indexOf('RRC-' + ymd) === 0);
    const seq = String(existing.length + 1).padStart(3, '0');
    const receiptId = 'RRC-' + ymd + '-' + seq;
    const rec = {
      receipt_id: receiptId,
      ims_issue_no: String(payload.ims_issue_no || '').trim(),
      receipt_date: rDate,
      shift_code: String(payload.shift_code || 'SHIFT-A'),
      material_code: matCode,
      material_name: matName,
      bags_qty: bagsQty,
      qty_kg: Number(qtyKg.toFixed(2)),
      received_by: String(payload.received_by || user.FullName || user.Username),
      status: 'Active',
      created_at: nowIso_()
    };
    appendRowObject_('prod_resin_receipts', rec);
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'RESIN_RECEIPT', 'CREATE', 'prod_resin_receipts', receiptId, '', 'รับเม็ด ' + matCode + ' ' + qtyKg + ' กก.');
    return { receipt: rec };
  } finally {
    lock.releaseLock();
  }
}

function cancelProdResinReceipt_(user, payload) {
  ensureCostingSyncModulesSchema_();
  const id = String(payload.receipt_id || '').trim();
  if (!id) throwAppError_('INVALID_INPUT', 'กรุณาระบุ receipt_id');
  updateRowObjectByKey_('prod_resin_receipts', 'receipt_id', id, { status: 'Cancelled' });
  writeAudit_(user.Username, user.RoleCode, 'RESIN_RECEIPT', 'CANCEL', 'prod_resin_receipts', id, '', 'ยกเลิกใบรับเม็ด ' + id);
  return { receipt_id: id, status: 'Cancelled' };
}

function recordProdMixingRun_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureCostingSyncModulesSchema_();
    const mDate = String(payload.MixingDate || todayStr_()).slice(0, 10);
    const shift = String(payload.Shift || 'SHIFT-A');

    // Support both dynamic components[] (V8.33.2) and legacy bags_7420A/3518/3812/kg_glue/kg_regrind
    let components = [];
    let b7420 = 0, b3518 = 0, b3812 = 0, kgGlue = 0, kgRegrind = 0;

    if (Array.isArray(payload.components) && payload.components.length > 0) {
      payload.components.forEach(c => {
        const code = String(c.materialCode || c.code || '').trim();
        const name = String(c.materialName || c.name || code).trim();
        const bags = Number(c.bags || 0);
        const kg = Number((c.kg != null && c.kg !== '' ? Number(c.kg) : (bags * 25)).toFixed(2));
        if (!code || kg <= 0) return;
        components.push({ materialCode: code, materialName: name, bags: bags, kg: kg });
        const cu = code.toUpperCase();
        if (cu.indexOf('7420') >= 0 || cu === '00-0160') b7420 += bags || Number((kg / 25).toFixed(2));
        else if (cu.indexOf('3518') >= 0 || cu === '00-0161') b3518 += bags || Number((kg / 25).toFixed(2));
        else if (cu.indexOf('3812') >= 0 || cu === '00-0162') b3812 += bags || Number((kg / 25).toFixed(2));
        else if (cu === 'GLUE' || name.toLowerCase().indexOf('กาว') >= 0) kgGlue += kg;
        else if (cu === 'REGRIND' || name.toLowerCase().indexOf('เม็ดบด') >= 0) kgRegrind += kg;
      });
    } else {
      b7420 = Number(payload.bags_7420A || 0);
      b3518 = Number(payload.bags_3518 || 0);
      b3812 = Number(payload.bags_3812 || 0);
      kgGlue = Number(payload.kg_glue || 0);
      kgRegrind = Number(payload.kg_regrind || 0);
      const extraComps = Array.isArray(payload.extraComponents) ? payload.extraComponents : [];
      if (b7420 > 0) components.push({ materialCode: '7420A', materialName: 'LLDPE 7420A', bags: b7420, kg: Number((b7420 * 25).toFixed(2)) });
      if (b3518 > 0) components.push({ materialCode: '3518', materialName: 'mLLDPE 3518', bags: b3518, kg: Number((b3518 * 25).toFixed(2)) });
      if (b3812 > 0) components.push({ materialCode: '3812', materialName: 'mLLDPE 3812', bags: b3812, kg: Number((b3812 * 25).toFixed(2)) });
      if (kgGlue > 0) components.push({ materialCode: 'GLUE', materialName: 'กาว/สารเติมแต่ง', bags: 0, kg: Number(kgGlue.toFixed(2)) });
      if (kgRegrind > 0) components.push({ materialCode: 'REGRIND', materialName: 'เม็ดบด Regrind', bags: 0, kg: Number(kgRegrind.toFixed(2)) });
      extraComps.forEach(c => {
        const k = Number(c.kg || 0);
        if (k > 0 && c.materialCode) {
          components.push({ materialCode: String(c.materialCode), materialName: String(c.materialName || c.materialCode), bags: Number(c.bags || 0), kg: Number(k.toFixed(2)) });
        }
      });
    }

    const totalBatchKg = Number(components.reduce((s, c) => s + Number(c.kg || 0), 0).toFixed(2));
    if (totalBatchKg <= 0) throwAppError_('INVALID_INPUT', 'น้ำหนักผสมรวม (TotalBatchKg) ต้องมากกว่า 0 กก.');

    // Non-blocking soft warnings (V8.33.2 Item 4): production can ALWAYS mix immediately even before WH-02 approves DRR
    const receipts = readSheetObjects_('prod_resin_receipts');
    const mixings = readSheetObjects_('prod_mixing_runs');
    const balances = readSheetObjects_('ResinTankBalances');
    const gradeStock = calcGradeFloorStock_(receipts, mixings, balances);
    const stockMap = {};
    gradeStock.forEach(g => { stockMap[String(g.code).toUpperCase()] = g.remainKg; });
    const warnings = [];
    components.forEach(c => {
      const avail = stockMap[String(c.materialCode).toUpperCase()];
      if (avail !== undefined && c.kg > avail) {
        warnings.push(c.materialCode + ' ใช้ ' + c.kg + ' กก. (สต็อกพักคงเหลือ ' + avail + ' กก. — ระบบหักกลบอัตโนมัติเมื่อคลัง WH-02 อนุมัติ)');
      }
    });

    const tankCode = normalizeMixTankCode_(payload.TankCode, payload.FormulaCode);
    const ymd = mDate.replace(/-/g, '');
    const shiftChar = shift === 'SHIFT-B' ? 'B' : 'A';
    const prefix = 'MIX-' + ymd + '-' + shiftChar;
    const sameShiftCount = mixings.filter(m => String(m.MixRunID || '').indexOf(prefix) === 0).length;
    const mixRunId = prefix + String(sameShiftCount + 1).padStart(2, '0');

    ensureSheetColumns_('prod_mixing_runs', ['TankCode', 'Note', 'GradeDetailsJson']);
    const compJson = JSON.stringify(components);
    const rec = {
      MixRunID: mixRunId,
      MixingDate: mDate,
      Shift: shift,
      TankCode: tankCode,
      FormulaCode: tankCode,
      Micron: '',
      bags_7420A: Number(b7420.toFixed(2)),
      bags_3518: Number(b3518.toFixed(2)),
      bags_3812: Number(b3812.toFixed(2)),
      kg_glue: Number(kgGlue.toFixed(2)),
      kg_regrind: Number(kgRegrind.toFixed(2)),
      ComponentsJson: compJson,
      GradeDetailsJson: compJson,
      TotalBatchKg: totalBatchKg,
      Note: String(payload.Note || '').trim(),
      RecordedBy: String(payload.RecordedBy || user.FullName || user.Username),
      CostingSyncStatus: 'Pending Sync',
      CostingBatchID: '',
      created_at: nowIso_()
    };
    appendRowObject_('prod_mixing_runs', rec);
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'MIXING_RUN', 'CREATE', 'prod_mixing_runs', mixRunId, '', 'ผสมเม็ดลง' + (tankCode === 'MACHINE' ? 'ถังพันเครื่อง' : 'ถังพันมือ') + ' รวม ' + totalBatchKg + ' กก.');
    return { mixing: rec, warnings: warnings };
  } finally {
    lock.releaseLock();
  }
}

function deleteProdMixingRun_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureCostingSyncModulesSchema_();
    const mixId = String(payload.MixRunID || payload.mixRunId || '').trim();
    if (!mixId) throwAppError_('INVALID_INPUT', 'กรุณาระบุเลขที่ Batch (MixRunID)');
    const rows = readSheetObjects_('prod_mixing_runs', true);
    const target = rows.find(r => String(r.MixRunID || '').trim() === mixId);
    if (!target) throwAppError_('NOT_FOUND', 'ไม่พบรายการผสมเม็ด ' + mixId);
    if (String(target.CostingSyncStatus || '') === 'Synced') {
      throwAppError_('ALREADY_SYNCED', 'รายการ ' + mixId + ' ส่งเข้า Costing แล้ว ไม่สามารถลบได้');
    }
    const ss = getDb_();
    const ws = ss.getSheetByName('prod_mixing_runs');
    if (ws && target._rowIndex && target._rowIndex >= 2 && typeof ws.deleteRow === 'function') {
      ws.deleteRow(target._rowIndex);
    } else {
      throwAppError_('DELETE_FAILED', 'ไม่สามารถลบแถวข้อมูลได้');
    }
    invalidateSheetCache_('prod_mixing_runs');
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'MIXING_RUN', 'DELETE', 'prod_mixing_runs', mixId, '', 'ลบรายการผสมเม็ด ' + mixId + ' (' + Number(target.TotalBatchKg || 0) + ' กก.)');
    return { mixRunId: mixId, deleted: true };
  } finally {
    lock.releaseLock();
  }
}

function getDailyJumboState_() {
  ensureCostingSyncModulesSchema_();
  const jumbos = readSheetObjects_('prod_jumbo_rolls');
  const legacyJumbos = readSheetObjects_('JumboProduction');
  const legacyMap = {};
  legacyJumbos.forEach(lj => {
    if (lj.JumboLOT) legacyMap[String(lj.JumboLOT).trim()] = lj;
  });

  const enrichedJumbos = jumbos.map(j => {
    const lj = legacyMap[String(j.JumboLOT || '').trim()] || {};
    const actualKg = Number(j.ActualWeightKg || 0);
    const usedKg = Number(lj.RewindUsedWeightKg || 0);
    const remainKg = lj.RemainingWeightKg !== undefined && lj.RemainingWeightKg !== ''
      ? Number(lj.RemainingWeightKg)
      : Math.max(0, Number((actualKg - usedKg).toFixed(2)));
    const st = remainKg <= 0.01 ? 'USED_UP' : (usedKg > 0 ? 'PARTIAL' : 'AVAILABLE');
    return Object.assign({}, j, {
      RewindUsedWeightKg: Number(usedKg.toFixed(2)),
      RemainingWeightKg: Number(remainKg.toFixed(2)),
      StockStatus: st
    });
  });

  // Also include legacy JumboProduction lots that still have remaining stock and aren't in prod_jumbo_rolls
  const seenLots = {};
  enrichedJumbos.forEach(j => { seenLots[String(j.JumboLOT || '').trim()] = true; });
  legacyJumbos.forEach(lj => {
    const lot = String(lj.JumboLOT || '').trim();
    const rem = Number(lj.RemainingWeightKg || 0);
    if (lot && !seenLots[lot] && rem > 0) {
      enrichedJumbos.push({
        JumboLOT: lot,
        ProductionDate: String(lj.ProductionDate || '').slice(0, 10),
        Shift: lj.ShiftCode || '-',
        MachineCode: lj.MachineCode || '-',
        MixRunRef: '-',
        Formula: '-',
        Micron: '-',
        WidthMm: '-',
        SONo: lj.SONumber || '-',
        JobNo: lj.JobNo || '-',
        CustomerName: lj.CustomerName || '-',
        ItemCode: '-',
        ItemName: '',
        Specification: lj.Specification || '-',
        ActualWeightKg: Number(lj.ActualWeightKg || 0),
        ScrapKg: 0,
        YieldPct: 100,
        RewindUsedWeightKg: Number(lj.RewindUsedWeightKg || 0),
        RemainingWeightKg: rem,
        StockStatus: Number(lj.RewindUsedWeightKg || 0) > 0 ? 'PARTIAL' : 'AVAILABLE',
        CostingSyncStatus: 'Legacy'
      });
    }
  });

  const availList = enrichedJumbos.filter(j => Number(j.RemainingWeightKg || 0) > 0.01);
  const availKg = Number(availList.reduce((s, j) => s + Number(j.RemainingWeightKg || 0), 0).toFixed(2));
  const mixings = readSheetObjects_('prod_mixing_runs');
  const jobs = readSheetObjects_('ProductionJobs').filter(j => String(j.JobStatus || '') !== 'Closed');

  return {
    jumbos: enrichedJumbos.slice(-200).reverse(),
    stockSummary: {
      availableRolls: availList.length,
      availableKg: availKg,
      totalRolls: enrichedJumbos.length
    },
    specs: getJumboSpecsList_(),
    mixings: mixings.slice(-50).reverse(),
    jobs: jobs.slice(-100).reverse()
  };
}

function getCostingSyncOverview_(payload) {
  ensureCostingSyncModulesSchema_();
  const periodDate = String(payload.periodDate || todayStr_()).slice(0, 10);
  const shiftFilter = String(payload.shiftCode || 'ALL').trim();

  const allMix = readSheetObjects_('prod_mixing_runs');
  const allJmb = readSheetObjects_('prod_jumbo_rolls');
  const allRew = readSheetObjects_('ProductionEntries');
  const queue = readSheetObjects_('CostingOutboundQueue');

  const pendingMix = allMix.filter(m =>
    String(m.CostingSyncStatus || '') === 'Pending Sync' &&
    String(m.MixingDate || '').slice(0, 10) === periodDate &&
    (shiftFilter === 'ALL' || String(m.Shift || '') === shiftFilter)
  );
  const pendingJmb = allJmb.filter(j =>
    String(j.CostingSyncStatus || '') === 'Pending Sync' &&
    String(j.ProductionDate || '').slice(0, 10) === periodDate &&
    (shiftFilter === 'ALL' || String(j.Shift || '') === shiftFilter)
  );
  const dayRew = allRew.filter(e =>
    String(e.CostingSyncStatus || '') !== 'Synced' &&
    String(e.Status || 'CONFIRMED').toUpperCase() === 'CONFIRMED' &&
    String(e.ProductionDate || e.EnteredAt || '').slice(0, 10) === periodDate &&
    (shiftFilter === 'ALL' || String(e.Shift || e.ShiftCode || '') === shiftFilter)
  );
  const scrapCnt = pendingJmb.filter(j => Number(j.ScrapKg || 0) > 0).length;

  return {
    periodDate: periodDate,
    shiftCode: shiftFilter,
    pendingCounts: {
      mixings: pendingMix.length,
      jumbos: pendingJmb.length,
      rewinds: dayRew.length,
      scrap: scrapCnt,
      total: pendingMix.length + pendingJmb.length + dayRew.length
    },
    outboundQueue: queue.slice(-50).reverse()
  };
}

function createDailyJumboLot_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureCostingSyncModulesSchema_();
    const pDate = String(payload.ProductionDate || todayStr_()).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(pDate) || isNaN(new Date(pDate + 'T00:00:00Z').getTime())) {
      throwAppError_('INVALID_DATE', 'รูปแบบวันที่ผลิตไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)');
    }
    const inputKg = Number(payload.InputResinKg || 0);
    const actualKg = Number(payload.ActualWeightKg || 0);
    const scrapKg = Number(payload.ScrapKg || 0);
    if (!Number.isFinite(actualKg) || actualKg <= 0) throwAppError_('INVALID_WEIGHT', 'น้ำหนักม้วนจัมโบ้ดี (ActualWeightKg) ต้องมากกว่า 0 กก.');
    if (!Number.isFinite(inputKg) || inputKg < 0) throwAppError_('INVALID_WEIGHT', 'น้ำหนักเม็ดป้อน (InputResinKg) ต้องไม่ติดลบ');
    if (!Number.isFinite(scrapKg) || scrapKg < 0) throwAppError_('INVALID_WEIGHT', 'น้ำหนักเศษเสีย (ScrapKg) ต้องไม่ติดลบ');
    if (inputKg > 0 && (actualKg + scrapKg) > inputKg * 1.15 && !payload.confirmMassBalance) {
      return {
        needsConfirm: true,
        message: 'ผลรวมน้ำหนักดี + เศษเสีย (' + (actualKg + scrapKg).toFixed(2) + ' กก.) เกินน้ำหนักเม็ดป้อน (' + inputKg.toFixed(2) + ' กก.) มากกว่า 15% ต้องการยืนยันบันทึกหรือไม่?'
      };
    }

    const existingDaily = readSheetObjects_('prod_jumbo_rolls', true);
    const existingProd = readSheetObjects_('JumboProduction', true);
    const usedLotSet = {};
    existingDaily.forEach(j => { if (j.JumboLOT) usedLotSet[String(j.JumboLOT).trim().toUpperCase()] = true; });
    existingProd.forEach(j => { if (j.JumboLOT) usedLotSet[String(j.JumboLOT).trim().toUpperCase()] = true; });

    // Recovery path: if caller retries with retryJumboLot that already exists in prod_jumbo_rolls but is missing from JumboProduction
    const retryLot = String(payload.retryJumboLot || '').trim();
    let rec = null;
    if (retryLot) {
      rec = existingDaily.find(j => String(j.JumboLOT).trim().toUpperCase() === retryLot.toUpperCase());
    }

    const now = nowIso_();
    let jumboLot = '';
    if (rec) {
      jumboLot = String(rec.JumboLOT);
    } else {
      const ym = pDate.slice(0, 7).replace('-', '');
      const prefix = 'JMB-' + ym + '-';
      let seq = 1;
      Object.keys(usedLotSet).forEach(lot => {
        if (lot.indexOf(prefix) === 0) {
          const n = parseInt(lot.slice(prefix.length), 10);
          if (Number.isFinite(n) && n >= seq) seq = n + 1;
        }
      });
      jumboLot = prefix + String(seq).padStart(4, '0');
      while (usedLotSet[jumboLot.toUpperCase()]) {
        seq++;
        jumboLot = prefix + String(seq).padStart(4, '0');
      }

      const denomKg = inputKg > 0 ? inputKg : (actualKg + scrapKg);
      const yieldPct = denomKg > 0 ? Number(((actualKg / denomKg) * 100).toFixed(2)) : 100;
      const rollCount = Math.max(1, Math.round(Number(payload.RollCount || 1)));
      const explicitSpecCode = String(payload.JumboSpecCode || '').trim();
      let resolvedSpecCode = explicitSpecCode;
      if (!resolvedSpecCode) {
        try {
          const matchedSpec = matchJumboSpecForRoll_({
            Formula: payload.Formula || 'HAND',
            Micron: payload.Micron || '15',
            WidthMm: payload.WidthMm || '500',
            Specification: payload.Specification || '',
            CustomerName: payload.CustomerName || ''
          }, getJumboSpecsList_());
          if (matchedSpec) resolvedSpecCode = matchedSpec.SpecCode;
        } catch (eSpecAuto) {}
      }
      const spec = String(payload.Specification || '').trim() ||
        (String(payload.Micron || '15') + ' mic x ' + String(payload.WidthMm || '500') + ' mm (' + String(payload.Formula || 'HAND') + ')');

      ensureSheetColumns_('prod_jumbo_rolls', ['JumboSpecCode', 'RollCount']);
      rec = {
        JumboLOT: jumboLot,
        ProductionDate: pDate,
        Shift: String(payload.Shift || 'SHIFT-A'),
        MachineCode: String(payload.MachineCode || 'EXT-01'),
        MixRunRef: String(payload.MixRunRef || ''),
        JumboSpecCode: resolvedSpecCode,
        RollCount: rollCount,
        Formula: String(payload.Formula || 'HAND'),
        Micron: String(payload.Micron || '15'),
        WidthMm: String(payload.WidthMm || '500'),
        SONo: String(payload.SONo || ''),
        JobNo: String(payload.JobNo || ''),
        CustomerName: String(payload.CustomerName || ''),
        ItemCode: String(payload.ItemCode || ''),
        ItemName: String(payload.ItemName || ''),
        Specification: spec,
        InputResinKg: inputKg,
        ActualWeightKg: actualKg,
        ScrapKg: scrapKg,
        YieldPct: yieldPct,
        RecordedBy: String(payload.RecordedBy || user.Username),
        CostingSyncStatus: 'Pending Sync',
        CostingBatchID: '',
        created_at: now
      };
      appendRowObject_('prod_jumbo_rolls', rec);
    }

    // Mirror into JumboProduction using real header columns (JOBNumber, SONumber, ItemCode, MixingBatch, ScrapWeightKg, ThicknessMicron)
    let mirrorStatus = 'SYNCED';
    let mirrorError = '';
    const alreadyInProd = existingProd.some(j => String(j.JumboLOT || '').trim().toUpperCase() === jumboLot.toUpperCase());
    if (!alreadyInProd) {
      try {
        appendRowObject_('JumboProduction', {
          JumboID: generateUuid_('JMB'),
          JumboLOT: jumboLot,
          JOBNumber: rec.JobNo || '',
          SONumber: rec.SONo || '',
          ItemCode: rec.ItemCode || '',
          Specification: rec.Specification || '',
          PlannedMachineCode: rec.MachineCode || '',
          MachineCode: rec.MachineCode || '',
          ShiftCode: rec.Shift || '',
          OperatorName: rec.RecordedBy || user.Username,
          MixingBatch: rec.MixRunRef || '',
          ActualWeightKg: Number(rec.ActualWeightKg || 0),
          ScrapWeightKg: Number(rec.ScrapKg || 0),
          RewindUsedWeightKg: 0,
          RemainingWeightKg: Number(rec.ActualWeightKg || 0),
          RewindStatus: 'AVAILABLE',
          ProductionDate: rec.ProductionDate || pDate,
          QualityStatus: 'PASS',
          RequestID: String((payload && payload._requestId) || ''),
          ThicknessMicron: rec.Micron || '',
          CreatedBy: user.Username,
          CreatedAt: now,
          UpdatedBy: user.Username,
          UpdatedAt: now
        });
        if (rec.JobNo) {
          try { syncJobActualMachineShift_(rec.JobNo, { now: now }); } catch (eSyncDj) {}
        }
      } catch (mirrorErr) {
        mirrorStatus = 'MIRROR_FAILED';
        mirrorError = String((mirrorErr && mirrorErr.message) || mirrorErr || 'ไม่สามารถคัดลอกเข้า JumboProduction ได้');
        logError_('createDailyJumboLot_:mirror', mirrorErr, { jumboLot: jumboLot });
      }
    }

    if (rec && rec.JumboSpecCode) {
      try { syncBlowingPlansAutoStatus_(rec.JumboSpecCode, now, user.Username); } catch (eAutoBp) {}
    }

    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'DAILY_JUMBO', 'CREATE', 'prod_jumbo_rolls', jumboLot, '', 'สร้าง Jumbo LOT ' + jumboLot + ' (' + rec.ActualWeightKg + ' กก., mirror=' + mirrorStatus + ')');
    return { jumbo: rec, mirrorStatus: mirrorStatus, mirrorError: mirrorError, retryJumboLot: mirrorStatus === 'MIRROR_FAILED' ? jumboLot : '' };
  } finally {
    lock.releaseLock();
  }
}

function syncBlowingPlansAutoStatus_(specCode, now, username) {
  const scUp = String(specCode || '').trim().toUpperCase();
  if (!scUp) return 0;
  ensureJumboMrpSchemas_();
  const plans = readSheetObjects_('JumboBlowingPlans', true);
  const matchingPlans = plans.filter(p => {
    const st = String(p.Status || 'PLANNED').trim().toUpperCase();
    return (st === 'PLANNED' || st === 'IN_PROGRESS') && String(p.SpecCode || '').trim().toUpperCase() === scUp;
  });
  if (!matchingPlans.length) return 0;
  const specs = getJumboSpecsList_();
  const spObj = specs.find(s => String(s.SpecCode || '').trim().toUpperCase() === scUp);
  const stdWt = spObj ? Number(spObj.WeightPerRollKg || 0) : 0;
  const allRolls = readSheetObjects_('prod_jumbo_rolls', true);
  let changed = 0;
  matchingPlans.forEach(p => {
    const pDate = String(p.PlanDate || '').slice(0, 10);
    const targetRolls = Math.max(1, Number(p.TargetRolls || 1));
    let prodRolls = 0;
    let prodKg = 0;
    allRolls.forEach(r => {
      const rCode = String(r.JumboSpecCode || '').trim().toUpperCase();
      if (rCode !== scUp) return;
      const rDate = String(r.ProductionDate || '').slice(0, 10);
      if (pDate && rDate && rDate < pDate) return;
      const actKg = Number(r.ActualWeightKg || 0);
      const rc = Number(r.RollCount || 0) > 0
        ? Math.round(Number(r.RollCount))
        : (stdWt > 0 && actKg > stdWt * 1.5 ? Math.round(actKg / stdWt) : 1);
      prodRolls += rc;
      prodKg += actKg;
    });
    const curSt = String(p.Status || 'PLANNED').trim().toUpperCase();
    let nextSt = curSt;
    if (prodRolls >= targetRolls) nextSt = 'COMPLETED';
    else if (prodRolls > 0 && curSt === 'PLANNED') nextSt = 'IN_PROGRESS';
    if (nextSt !== curSt || Number(p.ProducedRolls || 0) !== prodRolls) {
      updateRowObjectByKey_('JumboBlowingPlans', 'PlanID', p.PlanID, {
        Status: nextSt,
        ProducedRolls: prodRolls,
        ProducedKg: Number(prodKg.toFixed(2)),
        UpdatedAt: now || nowIso_(),
        UpdatedBy: username || 'SYSTEM'
      });
      changed++;
    }
  });
  return changed;
}

// ============================================================================
// [ZONE: JUMBO SPEC MASTER, MRP ENGINE & BLOWING PLAN (FM-PD-06)]
// ============================================================================

const JUMBO_SPEC_HEADERS_ = [
  'SpecCode', 'Micron', 'FormulaCode', 'FormulaLabel', 'WidthCm', 'LengthM',
  'WeightPerRollKg', 'MinStockRolls', 'TargetStockRolls',
  'OpeningStockRolls', 'OpeningStockKg', 'OpeningCountDate', 'OpeningCountBy',
  'MatchKeywords', 'Status', 'Notes', 'UpdatedAt', 'UpdatedBy'
];

const JUMBO_BLOW_PLAN_HEADERS_ = [
  'PlanID', 'PlanNo', 'PlanBucket', 'PlanDate', 'ShiftCode', 'MachineCode',
  'SpecCode', 'Micron', 'FormulaLabel', 'WidthCm', 'WeightPerRollKg',
  'TargetRolls', 'TargetKg', 'ProducedRolls', 'ProducedKg', 'Status',
  'RefJobNos', 'Note', 'CreatedAt', 'CreatedBy', 'UpdatedAt', 'UpdatedBy'
];

const DEFAULT_JUMBO_SPECS_ = [
  { SpecCode: 'JMB-H10-50',  Micron: 10, FormulaCode: 'HAND',       FormulaLabel: 'สูตรพันมือ',       WidthCm: 50, LengthM: 4500, WeightPerRollKg: 20.70, MinStockRolls: 0, TargetStockRolls: 0, MatchKeywords: 'HR,HAND,พันมือ' },
  { SpecCode: 'JMB-H11-50',  Micron: 11, FormulaCode: 'HAND',       FormulaLabel: 'สูตรพันมือ',       WidthCm: 50, LengthM: 4000, WeightPerRollKg: 20.24, MinStockRolls: 0, TargetStockRolls: 0, MatchKeywords: 'HR,HAND,พันมือ' },
  { SpecCode: 'JMB-H12-50',  Micron: 12, FormulaCode: 'HAND',       FormulaLabel: 'สูตรพันมือ',       WidthCm: 50, LengthM: 4000, WeightPerRollKg: 22.08, MinStockRolls: 0, TargetStockRolls: 0, MatchKeywords: 'HR,HAND,พันมือ' },
  { SpecCode: 'JMB-H15-50',  Micron: 15, FormulaCode: 'HAND',       FormulaLabel: 'สูตรพันมือ',       WidthCm: 50, LengthM: 3500, WeightPerRollKg: 24.15, MinStockRolls: 0, TargetStockRolls: 0, MatchKeywords: 'HR,HAND,พันมือ' },
  { SpecCode: 'JMB-H17-50',  Micron: 17, FormulaCode: 'HAND',       FormulaLabel: 'สูตรพันมือ',       WidthCm: 50, LengthM: 3500, WeightPerRollKg: 27.37, MinStockRolls: 0, TargetStockRolls: 0, MatchKeywords: 'HR,HAND,พันมือ' },
  { SpecCode: 'JMB-H20-50',  Micron: 20, FormulaCode: 'HAND',       FormulaLabel: 'สูตรพันมือ',       WidthCm: 50, LengthM: 2800, WeightPerRollKg: 25.76, MinStockRolls: 0, TargetStockRolls: 0, MatchKeywords: 'HR,HAND,พันมือ' },
  { SpecCode: 'JMB-H25-50',  Micron: 25, FormulaCode: 'HAND',       FormulaLabel: 'สูตรพันมือ',       WidthCm: 50, LengthM: 2500, WeightPerRollKg: 28.75, MinStockRolls: 0, TargetStockRolls: 0, MatchKeywords: 'HR,HAND,พันมือ' },
  { SpecCode: 'JMB-H30-50',  Micron: 30, FormulaCode: 'HAND',       FormulaLabel: 'สูตรพันมือ',       WidthCm: 50, LengthM: 2000, WeightPerRollKg: 27.60, MinStockRolls: 0, TargetStockRolls: 0, MatchKeywords: 'HR,HAND,พันมือ' },
  { SpecCode: 'JMB-H35-50',  Micron: 35, FormulaCode: 'HAND',       FormulaLabel: 'สูตรพันมือ',       WidthCm: 50, LengthM: 1650, WeightPerRollKg: 26.57, MinStockRolls: 0, TargetStockRolls: 0, MatchKeywords: 'HR,HAND,พันมือ' },
  { SpecCode: 'JMB-SW40-50', Micron: 40, FormulaCode: 'SLIT_WIRE',  FormulaLabel: 'ไซส์ตัด ลวดเหล็ก', WidthCm: 50, LengthM: 1500, WeightPerRollKg: 27.60, MinStockRolls: 0, TargetStockRolls: 0, MatchKeywords: 'SL,ลวด,WIRE' },
  { SpecCode: 'JMB-M10-50',  Micron: 10, FormulaCode: 'MACHINE',    FormulaLabel: 'สูตรพันเครื่อง',   WidthCm: 50, LengthM: 4500, WeightPerRollKg: 20.70, MinStockRolls: 0, TargetStockRolls: 0, MatchKeywords: 'MR,MACHINE,พันเครื่อง' },
  { SpecCode: 'JMB-M15-50',  Micron: 15, FormulaCode: 'MACHINE',    FormulaLabel: 'สูตรพันเครื่อง',   WidthCm: 50, LengthM: 3500, WeightPerRollKg: 24.15, MinStockRolls: 0, TargetStockRolls: 0, MatchKeywords: 'MR,MACHINE,พันเครื่อง' },
  { SpecCode: 'JMB-M17-50',  Micron: 17, FormulaCode: 'MACHINE',    FormulaLabel: 'สูตรพันเครื่อง',   WidthCm: 50, LengthM: 3500, WeightPerRollKg: 27.37, MinStockRolls: 0, TargetStockRolls: 0, MatchKeywords: 'MR,MACHINE,พันเครื่อง' },
  { SpecCode: 'JMB-SW20-50', Micron: 20, FormulaCode: 'SLIT_WIRE',  FormulaLabel: 'ไซส์ตัด ลวดเหล็ก', WidthCm: 50, LengthM: 2800, WeightPerRollKg: 25.76, MinStockRolls: 0, TargetStockRolls: 0, MatchKeywords: 'SL,ลวด,WIRE' },
  { SpecCode: 'JMB-ST15-45', Micron: 15, FormulaCode: 'SLIT_TAMAC', FormulaLabel: 'ไซส์ตัด เทย์แม็ก', WidthCm: 45, LengthM: 3500, WeightPerRollKg: 21.74, MinStockRolls: 0, TargetStockRolls: 0, MatchKeywords: 'SL,เทย์แม็ก,เทย์เเม็ก,TAMAC' }
];

function calcStandardJumboWeightKg_(micron, widthCm, lengthM) {
  const mc = Number(micron || 0);
  const w = Number(widthCm || 0);
  const l = Number(lengthM || 0);
  if (mc <= 0 || w <= 0 || l <= 0) return 0;
  return Number((Math.round(((mc * w * l * 0.92) / 1000) + 1e-9) / 100).toFixed(2));
}

function dedupeJumboSpecMasterSheet_(wsSpec) {
  if (!wsSpec || wsSpec.getLastRow() < 3 || wsSpec.getLastColumn() < 1) return 0;
  const lastRow = wsSpec.getLastRow();
  const lastCol = wsSpec.getLastColumn();
  const vals = wsSpec.getRange(1, 1, lastRow, lastCol).getValues();
  const hdrs = vals[0].map(h => String(h || '').trim());
  const codeIdx = hdrs.indexOf('SpecCode');
  if (codeIdx < 0) return 0;
  const openIdx = hdrs.indexOf('OpeningStockRolls');
  const minIdx = hdrs.indexOf('MinStockRolls');
  const updIdx = hdrs.indexOf('UpdatedBy');

  const bestRowByCode = {};
  const keepIndices = [];
  const scoreRow = row => {
    let sc = 0;
    if (openIdx >= 0 && Number(row[openIdx] || 0) > 0) sc += 10;
    if (minIdx >= 0 && Number(row[minIdx] || 0) > 0) sc += 5;
    if (updIdx >= 0 && String(row[updIdx] || '').trim() && String(row[updIdx] || '').trim() !== 'SYSTEM') sc += 3;
    return sc;
  };
  for (let i = 1; i < vals.length; i++) {
    const code = String(vals[i][codeIdx] || '').trim().toUpperCase();
    if (!code) continue;
    if (!bestRowByCode[code]) {
      bestRowByCode[code] = { idx: i, score: scoreRow(vals[i]) };
    } else {
      const sc = scoreRow(vals[i]);
      if (sc > bestRowByCode[code].score) {
        bestRowByCode[code] = { idx: i, score: sc };
      }
    }
  }
  const keepSet = new Set(Object.keys(bestRowByCode).map(k => bestRowByCode[k].idx));
  if (keepSet.size === vals.length - 1) return 0;

  const cleaned = [vals[0]];
  for (let i = 1; i < vals.length; i++) {
    if (keepSet.has(i)) cleaned.push(vals[i]);
  }
  const removed = (vals.length - 1) - (cleaned.length - 1);
  if (removed > 0) {
    wsSpec.clearContents();
    wsSpec.getRange(1, 1, cleaned.length, lastCol).setValues(cleaned);
    invalidateSheetCache_('JumboSpecMaster');
  }
  return removed;
}

function ensureJumboMrpSchemas_(forceCheck) {
  if (!forceCheck) {
    if (_REQ_SCHEMA_CACHE_['JUMBO_MRP_V2']) return;
    try {
      if (CacheService.getScriptCache().get('PROD_SCH_JUMBO_MRP_V2') === '1') {
        _REQ_SCHEMA_CACHE_['JUMBO_MRP_V2'] = true;
        return;
      }
    } catch (e) {}
  }
  const lock = LockService.getScriptLock();
  const alreadyLocked = (typeof lock.hasLock === 'function') ? lock.hasLock() : false;
  if (!alreadyLocked) lock.waitLock(15000);
  try {
    if (!forceCheck) {
      try {
        if (CacheService.getScriptCache().get('PROD_SCH_JUMBO_MRP_V2') === '1') {
          _REQ_SCHEMA_CACHE_['JUMBO_MRP_V2'] = true;
          return;
        }
      } catch (e) {}
    }
    const ss = getDb_();
    let wsSpec = ss.getSheetByName('JumboSpecMaster');
    if (!wsSpec) {
      wsSpec = ss.insertSheet('JumboSpecMaster');
      wsSpec.appendRow(JUMBO_SPEC_HEADERS_);
      wsSpec.setFrozenRows(1);
    } else {
      ensureSheetColumns_('JumboSpecMaster', JUMBO_SPEC_HEADERS_);
    }
    let wsPlan = ss.getSheetByName('JumboBlowingPlans');
    if (!wsPlan) {
      wsPlan = ss.insertSheet('JumboBlowingPlans');
      wsPlan.appendRow(JUMBO_BLOW_PLAN_HEADERS_);
      wsPlan.setFrozenRows(1);
    } else {
      ensureSheetColumns_('JumboBlowingPlans', JUMBO_BLOW_PLAN_HEADERS_);
    }
    const existingSpecs = readSheetObjects_('JumboSpecMaster', true);
    if (existingSpecs.length === 0) {
      const now = nowIso_();
      const seedRows = DEFAULT_JUMBO_SPECS_.map(s => ({
        SpecCode: s.SpecCode,
        Micron: s.Micron,
        FormulaCode: s.FormulaCode,
        FormulaLabel: s.FormulaLabel,
        WidthCm: s.WidthCm,
        LengthM: s.LengthM,
        WeightPerRollKg: s.WeightPerRollKg,
        MinStockRolls: s.MinStockRolls || 0,
        TargetStockRolls: s.TargetStockRolls || 0,
        OpeningStockRolls: 0,
        OpeningStockKg: 0,
        OpeningCountDate: '',
        OpeningCountBy: '',
        MatchKeywords: s.MatchKeywords || '',
        Status: 'ACTIVE',
        Notes: '',
        UpdatedAt: now,
        UpdatedBy: 'SYSTEM'
      }));
      appendRowObjects_('JumboSpecMaster', seedRows);
    } else {
      try { dedupeJumboSpecMasterSheet_(wsSpec); } catch (eDedupe) {}
    }
    _REQ_SCHEMA_CACHE_['JUMBO_MRP_V2'] = true;
    try { CacheService.getScriptCache().put('PROD_SCH_JUMBO_MRP_V2', '1', 1800); } catch (e) {}
  } finally {
    if (!alreadyLocked) lock.releaseLock();
  }
}

function getJumboSpecsList_() {
  ensureJumboMrpSchemas_();
  const rows = readCachedMasterSheet_('JumboSpecMaster', 300);
  const seen = {};
  const out = [];
  rows.forEach(r => {
    const code = String(r.SpecCode || '').trim();
    if (!code) return;
    const key = code.toUpperCase();
    if (seen[key]) return;
    seen[key] = true;
    const mc = Number(r.Micron || 0);
    const w = Number(r.WidthCm || 50);
    const l = Number(r.LengthM || 0);
    const wt = Number(r.WeightPerRollKg || 0) || calcStandardJumboWeightKg_(mc, w, l);
    const openRolls = Number(r.OpeningStockRolls || 0);
    const openKg = Number(r.OpeningStockKg || 0) || Number((openRolls * wt).toFixed(2));
    out.push({
      SpecCode: code,
      Micron: mc,
      FormulaCode: String(r.FormulaCode || 'HAND').trim().toUpperCase(),
      FormulaLabel: String(r.FormulaLabel || r.FormulaCode || 'สูตรพันมือ').trim(),
      WidthCm: w,
      LengthM: l,
      WeightPerRollKg: Number(wt.toFixed(2)),
      MinStockRolls: Number(r.MinStockRolls || 0),
      TargetStockRolls: Number(r.TargetStockRolls || 0),
      OpeningStockRolls: openRolls,
      OpeningStockKg: Number(openKg.toFixed(2)),
      OpeningCountDate: String(r.OpeningCountDate || '').slice(0, 10),
      OpeningCountBy: String(r.OpeningCountBy || '').trim(),
      MatchKeywords: String(r.MatchKeywords || '').trim(),
      Status: String(r.Status || 'ACTIVE').trim().toUpperCase(),
      Notes: String(r.Notes || '').trim(),
      UpdatedAt: String(r.UpdatedAt || ''),
      UpdatedBy: String(r.UpdatedBy || '')
    });
  });
  return out;
}

function parseMicronNumber_(rawMic, text) {
  let n = Number(String(rawMic || '').replace(/[^\d.]/g, ''));
  if (!Number.isFinite(n) || n <= 0) {
    const m = String(text || '').match(/(\d+(?:\.\d+)?)\s*(?:MC|MIC|ไมครอน)/i);
    if (m) n = Number(m[1]);
  }
  if (Number.isFinite(n) && n > 0 && n < 1) n = Math.round(n * 100);
  return Number.isFinite(n) && n > 0 ? Number(n.toFixed(1)) : 0;
}

function parseWidthCmNumber_(rawWidthMm, text) {
  let wMm = Number(String(rawWidthMm || '').replace(/[^\d.]/g, ''));
  if (Number.isFinite(wMm) && wMm > 0) {
    return wMm > 100 ? Number((wMm / 10).toFixed(1)) : Number(wMm.toFixed(1));
  }
  const mCm = String(text || '').match(/(\d+(?:\.\d+)?)\s*(?:CM|ซม)/i);
  if (mCm) return Number(mCm[1]);
  const mMm = String(text || '').match(/(\d+(?:\.\d+)?)\s*(?:MM|มม)/i);
  if (mMm) return Number((Number(mMm[1]) / 10).toFixed(1));
  return 0;
}

function matchJumboSpecForItem_(itemInfo, activeSpecs) {
  const specs = (activeSpecs || []).filter(s => s.Status === 'ACTIVE');
  if (!specs.length) return { spec: null, matchType: 'UNMATCHED', micron: 0, formulaHint: '' };
  const combined = [itemInfo.ItemCode, itemInfo.ItemName, itemInfo.Specification, itemInfo.CustomerName, itemInfo.ProductType].filter(Boolean).join(' ');
  const combinedUp = combined.toUpperCase();
  const micron = parseMicronNumber_(itemInfo.Micron, combined);
  const widthCm = parseWidthCmNumber_(itemInfo.WidthMm, combined);
  const codeUp = String(itemInfo.ItemCode || '').trim().toUpperCase();
  const prodTypeUp = String(itemInfo.ProductType || '').trim().toUpperCase();

  let formulaHint = 'HAND';
  if (/เทย์แม็ก|เทย์เเม็ก|TAMAC/i.test(combined) || (codeUp.indexOf('SL') === 0 && (widthCm === 15 || widthCm === 45) && micron === 15)) {
    formulaHint = 'SLIT_TAMAC';
  } else if (/ลวด|WIRE/i.test(combined) || (codeUp.indexOf('SL') === 0 && (micron === 40 || micron === 20))) {
    formulaHint = 'SLIT_WIRE';
  } else if (codeUp.indexOf('MR') === 0 || prodTypeUp.indexOf('MACHINE') >= 0 || combinedUp.indexOf('พันเครื่อง') >= 0) {
    formulaHint = 'MACHINE';
  } else if (codeUp.indexOf('SL') === 0 || prodTypeUp.indexOf('SLIT') >= 0) {
    formulaHint = 'HAND';
  }

  if (micron > 0) {
    // 1. Exact Formula + Micron (+ width for 45cm)
    let exact = specs.find(s => s.FormulaCode === formulaHint && Math.abs(s.Micron - micron) < 0.05 && (formulaHint !== 'SLIT_TAMAC' || s.WidthCm === 45));
    if (exact) return { spec: exact, matchType: 'EXACT', micron: micron, formulaHint: formulaHint };
    // 2. Same Formula + Micron (any width)
    exact = specs.find(s => s.FormulaCode === formulaHint && Math.abs(s.Micron - micron) < 0.05);
    if (exact) return { spec: exact, matchType: 'EXACT', micron: micron, formulaHint: formulaHint };
    // 3. Fallback by Micron (prefer HAND 50cm)
    const byMicHand = specs.find(s => s.FormulaCode === 'HAND' && Math.abs(s.Micron - micron) < 0.05);
    if (byMicHand) return { spec: byMicHand, matchType: 'MICRON_FALLBACK', micron: micron, formulaHint: formulaHint };
    const byMicAny = specs.find(s => Math.abs(s.Micron - micron) < 0.05);
    if (byMicAny) return { spec: byMicAny, matchType: 'MICRON_FALLBACK', micron: micron, formulaHint: formulaHint };
  }
  return { spec: null, matchType: 'UNMATCHED', micron: micron, formulaHint: formulaHint };
}

function matchJumboSpecForRoll_(roll, activeSpecs) {
  const specs = (activeSpecs || []).filter(s => s.Status === 'ACTIVE');
  if (!specs.length) return null;
  const explicit = String(roll.JumboSpecCode || '').trim().toUpperCase();
  if (explicit) {
    const found = specs.find(s => s.SpecCode.toUpperCase() === explicit);
    if (found) return found;
  }
  const fRaw = String(roll.Formula || '').trim().toUpperCase();
  const text = [roll.Formula, roll.Specification, roll.CustomerName, roll.ItemName].filter(Boolean).join(' ');
  const mc = parseMicronNumber_(roll.Micron || roll.ThicknessMicron, text);
  const wCm = parseWidthCmNumber_(roll.WidthMm, text);
  let fCode = 'HAND';
  if (fRaw === 'SLIT_TAMAC' || /เทย์แม็ก|เทย์เเม็ก|TAMAC/i.test(text) || (wCm > 0 && Math.abs(wCm - 45) < 1)) fCode = 'SLIT_TAMAC';
  else if (fRaw === 'SLIT_WIRE' || /ลวด|WIRE/i.test(text) || mc === 40) fCode = 'SLIT_WIRE';
  else if (fRaw === 'MACHINE' || fRaw.indexOf('MACHINE') >= 0 || /พันเครื่อง/i.test(text)) fCode = 'MACHINE';

  if (mc > 0) {
    const exact = specs.find(s => s.FormulaCode === fCode && Math.abs(s.Micron - mc) < 0.05);
    if (exact) return exact;
    const byMic = specs.find(s => s.FormulaCode === 'HAND' && Math.abs(s.Micron - mc) < 0.05) || specs.find(s => Math.abs(s.Micron - mc) < 0.05);
    if (byMic) return byMic;
  }
  return null;
}

function diffDaysYmd_(fromYmd, toYmd) {
  if (!fromYmd || !toYmd) return null;
  const a = new Date(String(fromYmd).slice(0, 10) + 'T00:00:00Z');
  const b = new Date(String(toYmd).slice(0, 10) + 'T00:00:00Z');
  if (isNaN(a.getTime()) || isNaN(b.getTime())) return null;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

function getJumboMrpBundle_(user, params) {
  params = params || {};
  ensureJumboMrpSchemas_();
  ensureCostingSyncModulesSchema_();

  const includeOpenJobs = params.includeOpenJobs !== false && String(params.includeOpenJobs) !== 'false';
  const includeReadySO = params.includeReadySO !== false && String(params.includeReadySO) !== 'false';
  const scrapBufferPct = Math.max(0, Math.min(25, Number(params.scrapBufferPct != null && params.scrapBufferPct !== '' ? params.scrapBufferPct : 3)));
  const scrapMult = 1 + (scrapBufferPct / 100);
  const today = todayStr_();

  const allSpecs = getJumboSpecsList_();
  const activeSpecs = allSpecs.filter(s => s.Status === 'ACTIVE');
  const specMap = {};
  activeSpecs.forEach(s => { specMap[s.SpecCode] = s; });

  // 1. Live Jumbo Stock per Spec (Opening Verified Stock + Live prod_jumbo_rolls / JumboProduction)
  const stockBySpecMap = {};
  activeSpecs.forEach(s => {
    stockBySpecMap[s.SpecCode] = {
      SpecCode: s.SpecCode,
      Micron: s.Micron,
      FormulaCode: s.FormulaCode,
      FormulaLabel: s.FormulaLabel,
      WidthCm: s.WidthCm,
      LengthM: s.LengthM,
      WeightPerRollKg: s.WeightPerRollKg,
      MinStockRolls: s.MinStockRolls,
      TargetStockRolls: s.TargetStockRolls,
      OpeningStockRolls: s.OpeningStockRolls,
      OpeningStockKg: s.OpeningStockKg,
      OpeningCountDate: s.OpeningCountDate,
      OpeningCountBy: s.OpeningCountBy,
      LiveRolls: 0,
      LiveKg: 0,
      TotalAvailRolls: s.OpeningStockRolls,
      TotalAvailKg: s.OpeningStockKg,
      RequiredRolls: 0,
      RequiredKg: 0,
      ReservedRolls: 0,
      ReservedKg: 0,
      ShortageRolls: 0,
      ShortageKg: 0,
      NetFreeRolls: s.OpeningStockRolls,
      NetFreeKg: s.OpeningStockKg,
      ReplenishRolls: 0,
      ReplenishKg: 0,
      MatchedJobCount: 0
    };
  });

  const dailyState = getDailyJumboState_();
  const availRolls = (dailyState.jumbos || []).filter(j => Number(j.RemainingWeightKg || 0) > 0.01);
  let unmatchedLiveRolls = 0, unmatchedLiveKg = 0;
  const estimateRollCount_ = function(r, wtPerRoll) {
    const explicit = Number(r.RollCount || 0);
    if (explicit > 0) return Math.round(explicit);
    const remKg = Number(r.RemainingWeightKg || r.ActualWeightKg || 0);
    if (wtPerRoll > 0 && remKg > wtPerRoll * 1.5) return Math.max(1, Math.round(remKg / wtPerRoll));
    return 1;
  };
  availRolls.forEach(r => {
    const remKg = Number(r.RemainingWeightKg || 0);
    const sp = matchJumboSpecForRoll_(r, activeSpecs);
    if (sp && stockBySpecMap[sp.SpecCode]) {
      const bucket = stockBySpecMap[sp.SpecCode];
      const rCnt = estimateRollCount_(r, sp.WeightPerRollKg);
      bucket.LiveRolls += rCnt;
      bucket.LiveKg = Number((bucket.LiveKg + remKg).toFixed(2));
      bucket.TotalAvailRolls += rCnt;
      bucket.TotalAvailKg = Number((bucket.TotalAvailKg + remKg).toFixed(2));
    } else {
      unmatchedLiveRolls += Math.max(1, Math.round(Number(r.RollCount || 1)));
      unmatchedLiveKg = Number((unmatchedLiveKg + remKg).toFixed(2));
    }
  });

  // 2. Collect Demand from Open JOBs + Ready Approved SOs
  const itemById = {}, itemByCode = {};
  readCachedMasterSheet_('ItemDetails', 180).forEach(it => {
    if (it.ItemID) itemById[String(it.ItemID).trim()] = it;
    if (it.ItemCode && !itemByCode[String(it.ItemCode).trim()]) itemByCode[String(it.ItemCode).trim()] = it;
  });

  const allJobs = readSheetObjects_('ProductionJobs');
  const producedByJobId = computeProducedRollsByJobFromLots_(readSheetObjects_('FinishedLots'));
  const demandRaw = [];
  const directBlowQueue = [];

  if (includeOpenJobs) {
    allJobs.forEach(j => {
      const st = String(j.JobStatus || '').trim();
      const stUp = st.toUpperCase();
      if (stUp === 'CLOSED' || stUp === 'COMPLETED' || stUp === 'CANCELLED' || stUp === 'CANCELED') return;
      const targetQty = Number(j.TargetQuantity || 0);
      const prodQty = Number(producedByJobId[String(j.JobID || '').trim()] || 0);
      const remQty = Math.max(0, targetQty - prodQty);
      if (remQty <= 0) return;
      const it = itemById[String(j.ItemID || '').trim()] || itemByCode[String(j.ItemCode || '').trim()] || {};
      const dueDate = String(j.DueDate || '').slice(0, 10);
      if (String(j.ProductionRoute || '').trim().toUpperCase() === 'DIRECT_BLOW') {
        directBlowQueue.push({
          JobID: String(j.JobID || ''),
          JOBNumber: String(j.JOBNumber || ''),
          SONumber: String(j.SONumber || ''),
          CustomerName: String(j.CustomerName || '-'),
          ItemCode: String(j.ItemCode || ''),
          ItemName: String(j.ItemName || ''),
          Specification: String(j.Specification || it.Specification || ''),
          Micron: j.Micron || it.Micron || '',
          DirectBlowFormula: String(j.DirectBlowFormula || 'STANDARD').trim().toUpperCase(),
          DirectBlowCoreInch: String(j.DirectBlowCoreInch || '3').trim(),
          PlannedMachineCode: String(j.ActualMachineCode || j.PlannedMachineCode || ''),
          PlannedShiftCode: String(j.ActualShiftCode || j.PlannedShiftCode || ''),
          TargetQuantity: targetQty,
          ProducedQty: prodQty,
          RemainingQty: remQty,
          DueDate: dueDate,
          DaysUntilDue: diffDaysYmd_(today, dueDate),
          JobStatus: st || 'Planned'
        });
        return;
      }
      const netFilmKg = Number(j.NetFilmWeightKg || it.NetFilmWeightKg || 0);
      const matched = matchJumboSpecForItem_({
        ItemCode: j.ItemCode,
        ItemName: j.ItemName,
        Specification: j.Specification || it.Specification,
        CustomerName: j.CustomerName,
        Micron: j.Micron || it.Micron,
        WidthMm: j.WidthMm || it.WidthMm,
        ProductType: it.ProductType
      }, activeSpecs);
      const reqFilmKg = Number((remQty * netFilmKg * scrapMult).toFixed(2));
      const wtPerJumbo = matched.spec ? Number(matched.spec.WeightPerRollKg || 24.15) : 24.15;
      const reqRolls = reqFilmKg > 0 && wtPerJumbo > 0 ? Math.ceil(reqFilmKg / wtPerJumbo) : 0;
      demandRaw.push({
        sourceType: 'JOB',
        docId: String(j.JobID || ''),
        docNo: String(j.JOBNumber || ''),
        refSoNo: String(j.SONumber || ''),
        customerName: String(j.CustomerName || '-'),
        itemCode: String(j.ItemCode || ''),
        itemName: String(j.ItemName || ''),
        specification: String(j.Specification || it.Specification || ''),
        dueDate: dueDate,
        daysUntilDue: diffDaysYmd_(today, dueDate),
        remainingQty: remQty,
        netFilmPerRollKg: Number(netFilmKg.toFixed(3)),
        reqFilmKg: reqFilmKg,
        specCode: matched.spec ? matched.spec.SpecCode : '',
        specLabel: matched.spec ? (matched.spec.Micron + 'MC ' + matched.spec.FormulaLabel + ' (' + matched.spec.WidthCm + ' ซม.)') : ('ไม่พบสเปกมาตรฐาน (' + (matched.micron || '?') + 'MC)'),
        specMicron: matched.spec ? matched.spec.Micron : matched.micron,
        specFormulaLabel: matched.spec ? matched.spec.FormulaLabel : '-',
        specWeightKg: wtPerJumbo,
        matchType: matched.matchType,
        reqJumboRolls: reqRolls,
        statusLabel: st || 'Planned'
      });
    });
  }

  if (includeReadySO) {
    const plannedMap = computePlannedQtyBySoItem_(allJobs);
    const soMap = {};
    readSheetObjects_('SalesOrders').forEach(s => {
      if (String(s.ApprovalStatus || '').toUpperCase() === 'APPROVED' &&
          String(s.ProductionStatus || '').toUpperCase() !== 'CANCELLED' &&
          String(s.ProductionStatus || '').toUpperCase() !== 'CANCELED') {
        soMap[String(s.SOID || '')] = s;
      }
    });
    readSheetObjects_('SalesOrderItems').forEach(li => {
      const so = soMap[String(li.SOID || '')];
      if (!so) return;
      if (String(li.LineStatus || '').toUpperCase() === 'CANCELLED') return;
      const netOrder = Math.max(0, Number(li.Quantity || 0) - Math.max(0, Number(li.CancelledQuantity || 0)));
      const alreadyPl = Number(plannedMap[String(li.SOItemID || '').trim()] || 0);
      const remToPlan = Math.max(0, netOrder - alreadyPl);
      if (remToPlan <= 0) return;
      const it = itemById[String(li.ItemID || '').trim()] || itemByCode[String(li.ItemCode || '').trim()] || {};
      const netFilmKg = Number(li.NetFilmWeightKg || it.NetFilmWeightKg || 0);
      const matched = matchJumboSpecForItem_({
        ItemCode: li.ItemCode,
        ItemName: li.ItemName,
        Specification: li.Specification || it.Specification,
        CustomerName: so.CustomerName,
        Micron: li.Micron || it.Micron,
        WidthMm: li.WidthMm || it.WidthMm,
        ProductType: it.ProductType
      }, activeSpecs);
      const reqFilmKg = Number((remToPlan * netFilmKg * scrapMult).toFixed(2));
      const wtPerJumbo = matched.spec ? Number(matched.spec.WeightPerRollKg || 24.15) : 24.15;
      const reqRolls = reqFilmKg > 0 && wtPerJumbo > 0 ? Math.ceil(reqFilmKg / wtPerJumbo) : 0;
      const dueDate = String(li.DeliveryDate || so.DeliveryDate || so.DueDate || '').slice(0, 10);
      demandRaw.push({
        sourceType: 'SO',
        docId: String(li.SOItemID || ''),
        docNo: String(so.SONumber || ''),
        refSoNo: String(so.SONumber || ''),
        customerName: String(so.CustomerName || '-'),
        itemCode: String(li.ItemCode || ''),
        itemName: String(li.ItemName || ''),
        specification: String(li.Specification || it.Specification || ''),
        dueDate: dueDate,
        daysUntilDue: diffDaysYmd_(today, dueDate),
        remainingQty: remToPlan,
        netFilmPerRollKg: Number(netFilmKg.toFixed(3)),
        reqFilmKg: reqFilmKg,
        specCode: matched.spec ? matched.spec.SpecCode : '',
        specLabel: matched.spec ? (matched.spec.Micron + 'MC ' + matched.spec.FormulaLabel + ' (' + matched.spec.WidthCm + ' ซม.)') : ('ไม่พบสเปกมาตรฐาน (' + (matched.micron || '?') + 'MC)'),
        specMicron: matched.spec ? matched.spec.Micron : matched.micron,
        specFormulaLabel: matched.spec ? matched.spec.FormulaLabel : '-',
        specWeightKg: wtPerJumbo,
        matchType: matched.matchType,
        reqJumboRolls: reqRolls,
        statusLabel: 'SO รอเปิด JOB'
      });
    });
  }

  // Sort by earliest DueDate first (FEFO priority allocation), open JOBs ahead of SOs on tie
  demandRaw.sort((a, b) => {
    const da = a.dueDate || '9999-12-31';
    const db = b.dueDate || '9999-12-31';
    if (da !== db) return da.localeCompare(db);
    if (a.sourceType !== b.sourceType) return a.sourceType === 'JOB' ? -1 : 1;
    return String(a.docNo).localeCompare(String(b.docNo));
  });

  // 3. Allocate Available Stock by Priority & Build Auto Blowing Plan Buckets
  const remSpecKg = {};
  Object.keys(stockBySpecMap).forEach(sc => { remSpecKg[sc] = stockBySpecMap[sc].TotalAvailKg; });

  const planAgg = { TODAY: {}, TOMORROW: {}, THIS_WEEK: {}, STOCK: {} };
  const addPlanAgg = function(bucketKey, specCode, specObj, rolls, kg, docNo, dueDate, reason) {
    if (rolls <= 0) return;
    if (!planAgg[bucketKey][specCode]) {
      planAgg[bucketKey][specCode] = {
        PlanBucket: bucketKey,
        SpecCode: specCode,
        Micron: specObj ? specObj.Micron : 0,
        FormulaCode: specObj ? specObj.FormulaCode : '',
        FormulaLabel: specObj ? specObj.FormulaLabel : 'ไม่พบสเปกมาตรฐาน',
        WidthCm: specObj ? specObj.WidthCm : 50,
        LengthM: specObj ? specObj.LengthM : 0,
        WeightPerRollKg: specObj ? specObj.WeightPerRollKg : 24.15,
        SuggestedRolls: 0,
        SuggestedKg: 0,
        RefDocs: [],
        EarliestDueDate: dueDate || '',
        Reason: reason || ''
      };
    }
    const ag = planAgg[bucketKey][specCode];
    ag.SuggestedRolls += rolls;
    ag.SuggestedKg = Number((ag.SuggestedKg + kg).toFixed(2));
    if (docNo && ag.RefDocs.indexOf(docNo) < 0) ag.RefDocs.push(docNo);
    if (dueDate && (!ag.EarliestDueDate || dueDate < ag.EarliestDueDate)) ag.EarliestDueDate = dueDate;
  };

  const demandRows = demandRaw.map(d => {
    const sc = d.specCode;
    const sb = sc ? stockBySpecMap[sc] : null;
    const wtPerRoll = d.specWeightKg > 0 ? d.specWeightKg : 24.15;
    let allocKg = 0, allocRolls = 0, shortKg = d.reqFilmKg, shortRolls = d.reqJumboRolls;

    if (sb && d.reqFilmKg > 0) {
      const availNowKg = Math.max(0, Number(remSpecKg[sc] || 0));
      allocKg = Math.min(availNowKg, d.reqFilmKg);
      remSpecKg[sc] = Math.max(0, Number((availNowKg - allocKg).toFixed(2)));
      shortKg = Math.max(0, Number((d.reqFilmKg - allocKg).toFixed(2)));
      shortRolls = shortKg > 0.05 ? Math.ceil(shortKg / wtPerRoll) : 0;
      allocRolls = Math.max(0, d.reqJumboRolls - shortRolls);

      sb.RequiredKg = Number((sb.RequiredKg + d.reqFilmKg).toFixed(2));
      sb.RequiredRolls += d.reqJumboRolls;
      sb.ReservedKg = Number((sb.ReservedKg + allocKg).toFixed(2));
      sb.ReservedRolls += allocRolls;
      sb.ShortageKg = Number((sb.ShortageKg + shortKg).toFixed(2));
      sb.ShortageRolls += shortRolls;
      sb.MatchedJobCount += 1;
    }

    let readiness = 'NO_WEIGHT';
    if (d.reqFilmKg > 0) {
      readiness = shortRolls <= 0 ? 'READY' : (allocKg > 0.05 ? 'PARTIAL' : 'SHORTAGE');
    }

    let planBucket = '';
    if (shortRolls > 0) {
      const days = d.daysUntilDue;
      if (days === null) planBucket = d.sourceType === 'JOB' ? 'TODAY' : 'THIS_WEEK';
      else if (days <= 2) planBucket = 'TODAY';
      else if (days <= 4) planBucket = 'TOMORROW';
      else planBucket = 'THIS_WEEK';
      const bucketSpecKey = sc || ('UNMATCHED-' + (d.specMicron || 'X'));
      addPlanAgg(planBucket, bucketSpecKey, specMap[sc] || null, shortRolls, shortKg, d.docNo, d.dueDate, 'รองรับ ' + d.sourceType);
    }

    return Object.assign({}, d, {
      allocatedKg: Number(allocKg.toFixed(2)),
      allocatedRolls: allocRolls,
      shortageKg: Number(shortKg.toFixed(2)),
      shortageRolls: shortRolls,
      readiness: readiness,
      planBucket: planBucket
    });
  });

  // 4. Stock Replenishment Plan (for specs below MinStockRolls after demand allocation)
  const stockBySpec = activeSpecs.map(s => {
    const sb = stockBySpecMap[s.SpecCode];
    const freeKg = Math.max(0, Number(remSpecKg[s.SpecCode] || 0));
    const freeRolls = sb.WeightPerRollKg > 0 ? Math.floor((freeKg + 0.01) / sb.WeightPerRollKg) : 0;
    sb.NetFreeKg = Number(freeKg.toFixed(2));
    sb.NetFreeRolls = freeRolls;
    if (sb.MinStockRolls > 0 && freeRolls < sb.MinStockRolls) {
      const targetR = Math.max(sb.TargetStockRolls || sb.MinStockRolls, sb.MinStockRolls);
      const repRolls = Math.max(1, targetR - freeRolls);
      const repKg = Number((repRolls * sb.WeightPerRollKg).toFixed(2));
      sb.ReplenishRolls = repRolls;
      sb.ReplenishKg = repKg;
      addPlanAgg('STOCK', s.SpecCode, s, repRolls, repKg, '', '', 'ต่ำกว่า Min Stock (' + freeRolls + ' / ' + sb.MinStockRolls + ' ม้วน)');
    }
    let stockHealth = 'OK';
    if (sb.ShortageRolls > 0) stockHealth = 'SHORTAGE';
    else if (sb.MinStockRolls > 0 && freeRolls < sb.MinStockRolls) stockHealth = 'LOW_STOCK';
    else if (sb.TotalAvailRolls === 0) stockHealth = 'ZERO';
    sb.StockHealth = stockHealth;
    return sb;
  });

  // 5. Saved Blowing Plans (FM-PD-06) with Live Progress from prod_jumbo_rolls (using RollCount or Weight-equivalent)
  const allProdJumbos = readSheetObjects_('prod_jumbo_rolls');
  const savedPlans = readSheetObjects_('JumboBlowingPlans')
    .sort((a, b) => String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || '')))
    .slice(0, 100)
    .map(p => {
      const pDate = String(p.PlanDate || '').slice(0, 10);
      const sc = String(p.SpecCode || '').trim().toUpperCase();
      const spRef = specMap[sc] || null;
      const wtPerR = Number(p.WeightPerRollKg || (spRef && spRef.WeightPerRollKg) || 24.15);
      const matchedBlown = allProdJumbos.filter(jr => {
        const jDate = String(jr.ProductionDate || '').slice(0, 10);
        if (pDate && jDate && jDate < pDate) return false;
        const jrSpec = String(jr.JumboSpecCode || '').trim().toUpperCase();
        if (jrSpec && sc) return jrSpec === sc;
        const autoSp = matchJumboSpecForRoll_(jr, activeSpecs);
        return autoSp && autoSp.SpecCode.toUpperCase() === sc;
      });
      const liveKg = Number(matchedBlown.reduce((s, r) => s + Number(r.ActualWeightKg || 0), 0).toFixed(2));
      const liveRolls = matchedBlown.reduce((s, r) => {
        const rc = Number(r.RollCount || 0);
        if (rc > 0) return s + Math.round(rc);
        const w = Number(r.ActualWeightKg || 0);
        if (wtPerR > 0 && w > wtPerR * 1.5) return s + Math.max(1, Math.round(w / wtPerR));
        return s + 1;
      }, 0);
      const targetR = Number(p.TargetRolls || 0);
      const targetK = Number(p.TargetKg || 0) || Number((targetR * wtPerR).toFixed(2));
      const prodR = Math.max(Number(p.ProducedRolls || 0), liveRolls);
      const prodK = Math.max(Number(p.ProducedKg || 0), liveKg);
      const pctByRolls = targetR > 0 ? Math.round((prodR / targetR) * 100) : 0;
      const pctByKg = targetK > 0 ? Math.round((prodK / targetK) * 100) : 0;
      const pct = Math.min(100, Math.max(pctByRolls, pctByKg));
      return Object.assign({}, p, {
        TargetRolls: targetR,
        TargetKg: Number(targetK.toFixed(2)),
        ProducedRolls: prodR,
        ProducedKg: Number(prodK.toFixed(2)),
        ProgressPct: pct
      });
    });

  // Annotate suggestedPlans with active saved blowing plans (prevent duplicate plan creation!)
  const activePlanBySpec = {};
  savedPlans.forEach(p => {
    const st = String(p.Status || '').toUpperCase();
    if (st === 'CANCELLED' || st === 'COMPLETED') return;
    const sc = String(p.SpecCode || '').trim().toUpperCase();
    if (!sc) return;
    if (!activePlanBySpec[sc]) activePlanBySpec[sc] = { rolls: 0, planNos: [] };
    activePlanBySpec[sc].rolls += Math.max(0, Number(p.TargetRolls || 0) - Number(p.ProducedRolls || 0));
    if (p.PlanNo && activePlanBySpec[sc].planNos.indexOf(p.PlanNo) < 0) activePlanBySpec[sc].planNos.push(p.PlanNo);
  });
  const sortPlanArr = arr => arr.sort((a, b) => (a.Micron - b.Micron) || String(a.SpecCode).localeCompare(String(b.SpecCode)));
  const annotateSuggested = arr => sortPlanArr(arr).map(item => {
    const sc = String(item.SpecCode || '').trim().toUpperCase();
    const ap = activePlanBySpec[sc] || { rolls: 0, planNos: [] };
    const remUnplanned = Math.max(0, Number(item.SuggestedRolls || 0) - ap.rolls);
    return Object.assign({}, item, {
      ActivePlanRolls: ap.rolls,
      ActivePlanNos: ap.planNos,
      RemainingUnplannedRolls: remUnplanned,
      AlreadyPlanned: ap.rolls > 0 && remUnplanned === 0
    });
  });

  const suggestedPlans = {
    TODAY: annotateSuggested(Object.keys(planAgg.TODAY).map(k => planAgg.TODAY[k])),
    TOMORROW: annotateSuggested(Object.keys(planAgg.TOMORROW).map(k => planAgg.TOMORROW[k])),
    THIS_WEEK: annotateSuggested(Object.keys(planAgg.THIS_WEEK).map(k => planAgg.THIS_WEEK[k])),
    STOCK: annotateSuggested(Object.keys(planAgg.STOCK).map(k => planAgg.STOCK[k]))
  };

  const sumReqRolls = demandRows.reduce((s, d) => s + d.reqJumboRolls, 0);
  const sumReqKg = Number(demandRows.reduce((s, d) => s + d.reqFilmKg, 0).toFixed(2));
  const sumAvailRolls = stockBySpec.reduce((s, b) => s + b.TotalAvailRolls, 0);
  const sumAvailKg = Number(stockBySpec.reduce((s, b) => s + b.TotalAvailKg, 0).toFixed(2));
  const sumShortRolls = demandRows.reduce((s, d) => s + d.shortageRolls, 0);
  const sumShortKg = Number(demandRows.reduce((s, d) => s + d.shortageKg, 0).toFixed(2));
  const sumReplenishRolls = stockBySpec.reduce((s, b) => s + b.ReplenishRolls, 0);

  directBlowQueue.sort((a, b) => String(a.DueDate || '9999-99-99').localeCompare(String(b.DueDate || '9999-99-99')) || String(a.JOBNumber).localeCompare(String(b.JOBNumber)));

  return {
    dailyState: dailyState,
    specs: allSpecs,
    stockBySpec: stockBySpec,
    demandRows: demandRows,
    directBlowQueue: directBlowQueue,
    suggestedPlans: suggestedPlans,
    savedPlans: savedPlans,
    summary: {
      demandCount: demandRows.length,
      directBlowCount: directBlowQueue.length,
      openJobCount: demandRows.filter(d => d.sourceType === 'JOB').length,
      readySoCount: demandRows.filter(d => d.sourceType === 'SO').length,
      totalReqRolls: sumReqRolls,
      totalReqKg: sumReqKg,
      totalAvailRolls: sumAvailRolls,
      totalAvailKg: sumAvailKg,
      totalShortRolls: sumShortRolls,
      totalShortKg: sumShortKg,
      totalReplenishRolls: sumReplenishRolls,
      unmatchedLiveRolls: unmatchedLiveRolls,
      unmatchedLiveKg: unmatchedLiveKg,
      bucketCounts: {
        TODAY: suggestedPlans.TODAY.reduce((s, x) => s + Number(x.RemainingUnplannedRolls || 0), 0),
        TOMORROW: suggestedPlans.TOMORROW.reduce((s, x) => s + Number(x.RemainingUnplannedRolls || 0), 0),
        THIS_WEEK: suggestedPlans.THIS_WEEK.reduce((s, x) => s + Number(x.RemainingUnplannedRolls || 0), 0),
        STOCK: suggestedPlans.STOCK.reduce((s, x) => s + Number(x.RemainingUnplannedRolls || 0), 0)
      },
      totalUnplannedRolls:
        suggestedPlans.TODAY.reduce((s, x) => s + Number(x.RemainingUnplannedRolls || 0), 0) +
        suggestedPlans.TOMORROW.reduce((s, x) => s + Number(x.RemainingUnplannedRolls || 0), 0) +
        suggestedPlans.THIS_WEEK.reduce((s, x) => s + Number(x.RemainingUnplannedRolls || 0), 0) +
        suggestedPlans.STOCK.reduce((s, x) => s + Number(x.RemainingUnplannedRolls || 0), 0)
    },
    params: {
      includeOpenJobs: includeOpenJobs,
      includeReadySO: includeReadySO,
      scrapBufferPct: scrapBufferPct,
      today: today
    }
  };
}

function saveJumboSpec_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureJumboMrpSchemas_();
    const specCode = String(payload.SpecCode || '').trim().toUpperCase();
    const micron = Number(payload.Micron || 0);
    const widthCm = Number(payload.WidthCm || 50);
    const lengthM = Number(payload.LengthM || 0);
    const formulaCode = String(payload.FormulaCode || 'HAND').trim().toUpperCase();
    const formulaLabel = String(payload.FormulaLabel || '').trim() ||
      (formulaCode === 'MACHINE' ? 'สูตรพันเครื่อง' : (formulaCode === 'SLIT_TAMAC' ? 'ไซส์ตัด เทย์แม็ก' : (formulaCode === 'SLIT_WIRE' ? 'ไซส์ตัด ลวดเหล็ก' : 'สูตรพันมือ')));
    if (!specCode) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัสสเปกม้วนจัมโบ้ (เช่น JMB-H15-50)');
    if (micron <= 0) throwAppError_('INVALID_INPUT', 'ความหนา (ไมครอน) ต้องมากกว่า 0');
    if (widthCm <= 0) throwAppError_('INVALID_INPUT', 'หน้ากว้าง (ซม.) ต้องมากกว่า 0');
    let weightKg = Number(payload.WeightPerRollKg || 0);
    if (weightKg <= 0 && lengthM > 0) weightKg = calcStandardJumboWeightKg_(micron, widthCm, lengthM);
    if (weightKg <= 0) throwAppError_('INVALID_INPUT', 'กรุณาระบุน้ำหนักต่อม้วน (กก.) หรือความยาว (ม.)');

    const minRolls = Math.max(0, Math.round(Number(payload.MinStockRolls || 0)));
    const targetRolls = Math.max(minRolls, Math.round(Number(payload.TargetStockRolls || minRolls)));
    const status = String(payload.Status || 'ACTIVE').trim().toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const now = nowIso_();
    const existing = readSheetObjects_('JumboSpecMaster', true).find(r => String(r.SpecCode || '').trim().toUpperCase() === specCode);
    const rec = {
      SpecCode: specCode,
      Micron: micron,
      FormulaCode: formulaCode,
      FormulaLabel: formulaLabel,
      WidthCm: widthCm,
      LengthM: lengthM,
      WeightPerRollKg: Number(weightKg.toFixed(2)),
      MinStockRolls: minRolls,
      TargetStockRolls: targetRolls,
      MatchKeywords: String(payload.MatchKeywords || '').trim(),
      Status: status,
      Notes: String(payload.Notes || '').trim(),
      UpdatedAt: now,
      UpdatedBy: user.Username
    };
    if (existing) {
      updateRowObjectByKey_('JumboSpecMaster', 'SpecCode', existing.SpecCode, rec);
    } else {
      appendRowObject_('JumboSpecMaster', Object.assign({
        OpeningStockRolls: 0,
        OpeningStockKg: 0,
        OpeningCountDate: '',
        OpeningCountBy: ''
      }, rec));
    }
    invalidateSheetCache_('JumboSpecMaster');
    writeAudit_(user.Username, user.RoleCode, 'JUMBO_MRP', existing ? 'UPDATE_SPEC' : 'CREATE_SPEC', 'JumboSpecMaster', specCode, '', specCode + ' (' + micron + 'MC ' + formulaLabel + ' ' + widthCm + 'ซม. ' + rec.WeightPerRollKg + 'กก., Min=' + minRolls + ')');
    return { spec: rec, isNew: !existing };
  } finally {
    lock.releaseLock();
  }
}

function saveJumboOpeningStock_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureJumboMrpSchemas_();
    const entries = Array.isArray(payload.items) ? payload.items : [payload];
    const countDate = String(payload.countDate || todayStr_()).slice(0, 10);
    const countBy = cleanUserDisplayName_(payload.countBy || user.FullName || user.Username);
    const allSpecs = readSheetObjects_('JumboSpecMaster', true);
    const specByCode = {};
    allSpecs.forEach(s => { specByCode[String(s.SpecCode || '').trim().toUpperCase()] = s; });

    const now = nowIso_();
    let updatedCount = 0;
    entries.forEach(it => {
      const code = String(it.SpecCode || '').trim().toUpperCase();
      const row = specByCode[code];
      if (!row) return;
      const rolls = Math.max(0, Number(it.OpeningStockRolls || 0));
      const wtPerRoll = Number(row.WeightPerRollKg || 0) || calcStandardJumboWeightKg_(row.Micron, row.WidthCm, row.LengthM);
      const kg = it.OpeningStockKg !== undefined && it.OpeningStockKg !== '' && Number(it.OpeningStockKg) >= 0
        ? Number(Number(it.OpeningStockKg).toFixed(2))
        : Number((rolls * wtPerRoll).toFixed(2));
      updateRowObjectByKey_('JumboSpecMaster', 'SpecCode', row.SpecCode, {
        OpeningStockRolls: rolls,
        OpeningStockKg: kg,
        OpeningCountDate: countDate,
        OpeningCountBy: countBy,
        UpdatedAt: now,
        UpdatedBy: user.Username
      });
      updatedCount++;
    });
    if (updatedCount === 0) throwAppError_('INVALID_INPUT', 'ไม่พบรายการสเปกที่ต้องการอัปเดตยอดตรวจนับ');
    invalidateSheetCache_('JumboSpecMaster');
    writeAudit_(user.Username, user.RoleCode, 'JUMBO_MRP', 'UPDATE_OPENING_STOCK', 'JumboSpecMaster', countDate, '', 'อัปเดตยอดตรวจนับสต็อกตั้งต้น ' + updatedCount + ' สเปก โดย ' + countBy);
    return { updatedCount: updatedCount, countDate: countDate, countBy: countBy };
  } finally {
    lock.releaseLock();
  }
}

function createJumboBlowingPlan_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureJumboMrpSchemas_();
    const items = Array.isArray(payload.items) ? payload.items : [payload];
    const valid = items.filter(it => String(it.SpecCode || '').trim() && Number(it.TargetRolls || 0) > 0);
    if (!valid.length) throwAppError_('INVALID_INPUT', 'กรุณาเลือกสเปกและระบุจำนวนม้วนที่ต้องเป่ามากกว่า 0');

    const specs = getJumboSpecsList_();
    const specMap = {};
    specs.forEach(s => { specMap[s.SpecCode.toUpperCase()] = s; });

    const existingPlans = readSheetObjects_('JumboBlowingPlans', true);
    const planDate = String(payload.planDate || todayStr_()).slice(0, 10);
    const ym = planDate.slice(0, 7).replace('-', '');
    const prefix = 'BP-' + ym + '-';
    let seq = 1;
    existingPlans.forEach(p => {
      const pno = String(p.PlanNo || '').trim().toUpperCase();
      if (pno.indexOf(prefix) === 0) {
        const n = parseInt(pno.slice(prefix.length), 10);
        if (Number.isFinite(n) && n >= seq) seq = n + 1;
      }
    });

    const now = nowIso_();
    const created = [];
    valid.forEach(it => {
      const code = String(it.SpecCode || '').trim().toUpperCase();
      const sp = specMap[code];
      const targetRolls = Math.max(1, Math.ceil(Number(it.TargetRolls || 0)));
      const wt = sp ? Number(sp.WeightPerRollKg || 0) : Number(it.WeightPerRollKg || 24.15);
      const targetKg = Number((targetRolls * wt).toFixed(2));
      const planNo = prefix + String(seq++).padStart(4, '0');
      const planId = generateUuid_('BPL');
      const rec = {
        PlanID: planId,
        PlanNo: planNo,
        PlanBucket: String(it.PlanBucket || payload.planBucket || 'TODAY').trim().toUpperCase(),
        PlanDate: String(it.PlanDate || planDate).slice(0, 10),
        ShiftCode: String(it.ShiftCode || payload.shiftCode || 'SHIFT-A').trim(),
        MachineCode: String(it.MachineCode || payload.machineCode || 'EXT-01').trim(),
        SpecCode: sp ? sp.SpecCode : code,
        Micron: sp ? sp.Micron : Number(it.Micron || 0),
        FormulaLabel: sp ? sp.FormulaLabel : String(it.FormulaLabel || '-'),
        WidthCm: sp ? sp.WidthCm : Number(it.WidthCm || 50),
        WeightPerRollKg: wt,
        TargetRolls: targetRolls,
        TargetKg: targetKg,
        ProducedRolls: 0,
        ProducedKg: 0,
        Status: 'PLANNED',
        RefJobNos: String(it.RefJobNos || (Array.isArray(it.RefDocs) ? it.RefDocs.join(', ') : '') || '').trim(),
        Note: String(it.Note || payload.note || '').trim(),
        CreatedAt: now,
        CreatedBy: user.Username,
        UpdatedAt: now,
        UpdatedBy: user.Username
      };
      appendRowObject_('JumboBlowingPlans', rec);
      created.push(rec);
    });
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'JUMBO_MRP', 'CREATE_BLOW_PLAN', 'JumboBlowingPlans', created[0].PlanNo, '', 'สร้างแผนการเป่า ' + created.length + ' รายการ (' + created.map(x => x.SpecCode + ':' + x.TargetRolls + 'ม้วน').join(', ') + ')');
    return { created: created, count: created.length };
  } finally {
    lock.releaseLock();
  }
}

function updateJumboBlowingPlanStatus_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureJumboMrpSchemas_();
    const planId = String(payload.planId || '').trim();
    if (!planId) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัสแผนเป่า');
    const row = readSheetObjects_('JumboBlowingPlans', true).find(p => String(p.PlanID) === planId);
    if (!row) throwAppError_('NOT_FOUND', 'ไม่พบรายการแผนการเป่า');
    const now = nowIso_();
    const patch = { UpdatedAt: now, UpdatedBy: user.Username };
    if (payload.status) patch.Status = String(payload.status).trim().toUpperCase();
    if (payload.machineCode !== undefined) patch.MachineCode = String(payload.machineCode).trim();
    if (payload.shiftCode !== undefined) patch.ShiftCode = String(payload.shiftCode).trim();
    if (payload.targetRolls !== undefined && Number(payload.targetRolls) > 0) {
      patch.TargetRolls = Math.ceil(Number(payload.targetRolls));
      patch.TargetKg = Number((patch.TargetRolls * Number(row.WeightPerRollKg || 24.15)).toFixed(2));
    }
    if (payload.note !== undefined) patch.Note = String(payload.note).trim();
    updateRowObjectByKey_('JumboBlowingPlans', 'PlanID', planId, patch);
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'JUMBO_MRP', 'UPDATE_BLOW_PLAN', 'JumboBlowingPlans', row.PlanNo, '', 'อัปเดตแผนเป่า ' + row.PlanNo + ' -> ' + (patch.Status || row.Status));
    return { planId: planId, planNo: row.PlanNo, patch: patch };
  } finally {
    lock.releaseLock();
  }
}

function syncUnifiedCostingBatch_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    ensureCostingSyncModulesSchema_();
    ensureSheetColumns_('ProductionEntries', ['CostingSyncStatus', 'CostingBatchID']);
    const props = PropertiesService.getScriptProperties();
    const costingUrl = props.getProperty('COSTING_WEBAPP_URL') || APP_CONFIG.DEFAULT_COSTING_URL || 'internal://cost';
    const secret = props.getProperty('BRIDGE_SHARED_SECRET') || 'internal-bridge';
    if (!costingUrl || !secret) throwAppError_('CONFIG_MISSING', 'กรุณาตั้งค่า COSTING_WEBAPP_URL และ BRIDGE_SHARED_SECRET ในหน้าตั้งค่าระบบก่อน');

    const periodDate = String(payload.periodDate || todayStr_()).slice(0, 10);
    const shiftFilter = String(payload.shiftCode || 'ALL').trim();

    const allMix = readSheetObjects_('prod_mixing_runs', true);
    const allJmb = readSheetObjects_('prod_jumbo_rolls', true);
    const allRew = readSheetObjects_('ProductionEntries', true);
    const existingQueues = readSheetObjects_('CostingOutboundQueue', true);
    const pendingOverlap = existingQueues.find(q =>
      ['QUEUED', 'FAILED'].includes(String(q.Status || '').toUpperCase()) &&
      String(q.PeriodDate || '').slice(0, 10) === periodDate &&
      (shiftFilter === 'ALL' || String(q.ShiftCode || '') === shiftFilter || String(q.ShiftCode || '') === 'ALL')
    );
    if (pendingOverlap) {
      throwAppError_('PENDING_BATCH_EXISTS', 'มีชุดคิวส่ง Costing ค้างส่งอยู่แล้ว (' + pendingOverlap.QueueID + ' / สถานะ ' + pendingOverlap.Status + ') กรุณากดส่งซ้ำจากคิวเดิมแทนการสร้างชุดใหม่');
    }

    const allJobsMap = {};
    readSheetObjects_('ProductionJobs').forEach(jb => {
      allJobsMap[String(jb.JobID)] = jb;
      if (jb.JOBNumber) allJobsMap[String(jb.JOBNumber)] = jb;
    });

    const pendingMix = allMix.filter(m =>
      String(m.CostingSyncStatus || '') === 'Pending Sync' &&
      String(m.MixingDate || '').slice(0, 10) === periodDate &&
      (shiftFilter === 'ALL' || String(m.Shift || '') === shiftFilter)
    );
    const pendingJmb = allJmb.filter(j =>
      String(j.CostingSyncStatus || '') === 'Pending Sync' &&
      String(j.ProductionDate || '').slice(0, 10) === periodDate &&
      (shiftFilter === 'ALL' || String(j.Shift || '') === shiftFilter)
    );
    const dayRewinds = allRew.filter(e =>
      String(e.CostingSyncStatus || '') !== 'Synced' &&
      String(e.Status || 'CONFIRMED').toUpperCase() === 'CONFIRMED' &&
      String(e.ProductionDate || e.EnteredAt || '').slice(0, 10) === periodDate &&
      (shiftFilter === 'ALL' || String(e.Shift || e.ShiftCode || '') === shiftFilter)
    ).map(e => {
      const jb = allJobsMap[String(e.JobID || e.JobNo || '')] || {};
      return Object.assign({}, e, {
        SONo: e.SONumber || jb.SONumber || '',
        SONumber: e.SONumber || jb.SONumber || '',
        JobNo: e.JobNo || jb.JOBNumber || '',
        CustomerName: e.CustomerName || jb.CustomerName || '',
        ItemCode: e.ProductCode || jb.ItemCode || '',
        ItemName: e.ProductName || jb.ItemName || ''
      });
    });

    const qualityList = [];
    pendingJmb.forEach(j => {
      if (Number(j.ScrapKg || 0) > 0) {
        qualityList.push({
          JumboLOT: j.JumboLOT,
          Type: 'REGRIND',
          WeightKg: Number(j.ScrapKg || 0),
          Reason: 'เศษหัวม้วน/ซอยขอบ'
        });
      }
    });

    // Empty Batch Guard
    if (pendingMix.length === 0 && pendingJmb.length === 0 && dayRewinds.length === 0 && qualityList.length === 0) {
      throwAppError_('EMPTY_BATCH', 'ไม่พบรายการที่รอส่ง (Pending Sync) ในวันที่ ' + periodDate + ' (' + shiftFilter + ') กรุณาตรวจสอบวันที่หรือบันทึกข้อมูลก่อนส่ง');
    }

    const rand4 = Math.floor(1000 + Math.random() * 9000);
    const stamp = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd-HHmmss');
    const requestId = 'PROD-SYNC-' + stamp + '-' + rand4;

    // Sanitized payload stored in queue (NO authToken persisted)
    const reqBodyStored = {
      action: 'receiveProductionCostingBatch',
      requestId: requestId,
      payload: {
        periodDate: periodDate,
        sentBy: user.FullName || user.Username,
        jumboCount: pendingJmb.length,
        jumboWeightKg: Number(pendingJmb.reduce((s, j) => s + Number(j.ActualWeightKg || 0), 0).toFixed(2)),
        rewindCount: dayRewinds.length,
        rewindRolls: dayRewinds.reduce((s, r) => s + Number(r.GoodQty || r.OutputRolls || 0), 0),
        rewindWeightKg: Number(dayRewinds.reduce((s, r) => s + Number(r.ActualWeightKG || r.OutputWeightKg || 0), 0).toFixed(2)),
        offSpecKg: Number(qualityList.reduce((s, q) => s + Number(q.WeightKg || 0), 0).toFixed(2)),
        mixings: pendingMix.map(m => ({
          MixRunID: m.MixRunID,
          MixingDate: m.MixingDate,
          Shift: m.Shift,
          FormulaCode: m.FormulaCode,
          Micron: m.Micron,
          bags_7420A: Number(m.bags_7420A || 0),
          bags_3518: Number(m.bags_3518 || 0),
          bags_3812: Number(m.bags_3812 || 0),
          kg_glue: Number(m.kg_glue || 0),
          kg_regrind: Number(m.kg_regrind || 0),
          TotalBatchKg: Number(m.TotalBatchKg || 0),
          RecordedBy: m.RecordedBy,
          ComponentsJson: String(m.ComponentsJson || '[]')
        })),
        jumbos: pendingJmb.map(j => ({
          JumboLOT: j.JumboLOT,
          ProdRunID: j.MixRunRef || j.JumboLOT,
          ProductionDate: j.ProductionDate,
          Shift: j.Shift,
          Formula: j.Formula,
          Micron: j.Micron,
          WidthMm: j.WidthMm,
          SONo: j.SONo,
          SONumber: j.SONo,
          JobNo: j.JobNo,
          CustomerName: j.CustomerName,
          ItemCode: j.ItemCode,
          ItemName: j.ItemName,
          Specification: j.Specification,
          ActualWeightKg: Number(j.ActualWeightKg || 0)
        })),
        rewinds: dayRewinds,
        quality: qualityList
      }
    };
    const reqBodyWire = Object.assign({ authToken: secret }, reqBodyStored);

    const queueId = generateUuid_('CQ');
    const now = nowIso_();

    // Persist queue & sanitized payload BEFORE calling Costing so retries always use the exact same RequestId
    appendRowObject_('CostingOutboundQueue', {
      QueueID: queueId,
      RequestId: requestId,
      PeriodDate: periodDate,
      ShiftCode: shiftFilter,
      PayloadJson: JSON.stringify(reqBodyStored),
      Status: 'QUEUED',
      BatchId: '',
      LastError: '',
      AttemptCount: 1,
      CreatedAt: now,
      UpdatedAt: now
    });

    let syncStatus = 'FAILED';
    let batchId = '';
    let lastErr = '';

    try {
      const resp = UrlFetchApp.fetch(costingUrl, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify(reqBodyWire),
        muteHttpExceptions: true
      });
      const code = resp.getResponseCode();
      let parsed = {};
      try { parsed = JSON.parse(resp.getContentText() || '{}'); } catch (e) {}
      if (code >= 200 && code < 300 && parsed && (parsed.status === 'success' || parsed.success === true || parsed.duplicate === true)) {
        syncStatus = 'SYNCED';
        batchId = String(parsed.batchId || requestId);
      } else {
        lastErr = 'HTTP ' + code + ': ' + ((parsed && parsed.message) || resp.getContentText().slice(0, 200) || 'Empty/Invalid response');
      }
    } catch (e) {
      lastErr = e && e.message ? e.message : String(e);
    }

    updateRowObjectByKey_('CostingOutboundQueue', 'QueueID', queueId, {
      Status: syncStatus,
      BatchId: batchId,
      LastError: lastErr,
      UpdatedAt: nowIso_()
    });

    if (syncStatus === 'SYNCED') {
      pendingMix.forEach(m => updateRowObjectByKey_('prod_mixing_runs', 'MixRunID', m.MixRunID, { CostingSyncStatus: 'Synced', CostingBatchID: batchId }));
      pendingJmb.forEach(j => updateRowObjectByKey_('prod_jumbo_rolls', 'JumboLOT', j.JumboLOT, { CostingSyncStatus: 'Synced', CostingBatchID: batchId }));
      dayRewinds.forEach(rw => {
        if (rw.EntryID) updateRowObjectByKey_('ProductionEntries', 'EntryID', rw.EntryID, { CostingSyncStatus: 'Synced', CostingBatchID: batchId });
      });
      writeAudit_(user.Username, user.RoleCode, 'COSTING_SYNC', 'UNIFIED_SYNC', 'CostingOutboundQueue', queueId, '', 'ส่งชุดผลิตเข้า Costing สำเร็จ Batch: ' + batchId);
      return {
        status: 'SYNCED',
        batchId: batchId,
        requestId: requestId,
        counts: { mixings: pendingMix.length, jumbos: pendingJmb.length, rewinds: dayRewinds.length, quality: qualityList.length },
        message: 'ส่งชุดข้อมูลผลิตเข้าคิว Pending Costing สำเร็จ (Batch: ' + batchId + ')'
      };
    }

    throwAppError_('COSTING_SYNC_FAILED', 'ส่งข้อมูลเข้า Costing ไม่สำเร็จ (บันทึกคิวส่งซ้ำ ' + queueId + ' แล้ว): ' + lastErr);
  } finally {
    lock.releaseLock();
  }
}

function retryCostingOutboundQueue_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    ensureCostingSyncModulesSchema_();
    ensureSheetColumns_('ProductionEntries', ['CostingSyncStatus', 'CostingBatchID']);
    const queueId = String(payload.queueId || '').trim();
    const qRow = readSheetObjects_('CostingOutboundQueue').find(q => String(q.QueueID) === queueId);
    if (!qRow) throwAppError_('NOT_FOUND', 'ไม่พบรายการคิวส่งซ้ำ: ' + queueId);
    if (String(qRow.Status) === 'SYNCED') return { status: 'SYNCED', batchId: qRow.BatchId, message: 'รายการนี้ส่งสำเร็จไปแล้ว' };

    const props = PropertiesService.getScriptProperties();
    const costingUrl = props.getProperty('COSTING_WEBAPP_URL') || APP_CONFIG.DEFAULT_COSTING_URL || 'internal://cost';
    const secret = props.getProperty('BRIDGE_SHARED_SECRET') || 'internal-bridge';
    const reqBody = JSON.parse(qRow.PayloadJson || '{}');
    reqBody.authToken = secret;
    const resp = UrlFetchApp.fetch(costingUrl, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(reqBody),
      muteHttpExceptions: true
    });
    const code = resp.getResponseCode();
    const parsed = JSON.parse(resp.getContentText() || '{}');
    const attempts = Number(qRow.AttemptCount || 1) + 1;
    if (code >= 200 && code < 300 && (parsed.status === 'success' || parsed.success === true || parsed.duplicate === true)) {
      const batchId = String(parsed.batchId || qRow.RequestId);
      updateRowObjectByKey_('CostingOutboundQueue', 'QueueID', queueId, { Status: 'SYNCED', BatchId: batchId, LastError: '', AttemptCount: attempts, UpdatedAt: nowIso_() });
      const pl = reqBody.payload || {};
      (pl.mixings || []).forEach(m => { try { updateRowObjectByKey_('prod_mixing_runs', 'MixRunID', m.MixRunID, { CostingSyncStatus: 'Synced', CostingBatchID: batchId }); } catch (e) {} });
      (pl.jumbos || []).forEach(j => { try { updateRowObjectByKey_('prod_jumbo_rolls', 'JumboLOT', j.JumboLOT, { CostingSyncStatus: 'Synced', CostingBatchID: batchId }); } catch (e) {} });
      (pl.rewinds || []).forEach(rw => { try { if (rw.EntryID) updateRowObjectByKey_('ProductionEntries', 'EntryID', rw.EntryID, { CostingSyncStatus: 'Synced', CostingBatchID: batchId }); } catch (e) {} });
      return { status: 'SYNCED', batchId: batchId, message: 'ส่งซ้ำสำเร็จ (Batch: ' + batchId + ')' };
    }
    const errText = 'HTTP ' + code + ': ' + (parsed.message || resp.getContentText().slice(0, 200));
    updateRowObjectByKey_('CostingOutboundQueue', 'QueueID', queueId, { LastError: errText, AttemptCount: attempts, UpdatedAt: nowIso_() });
    throwAppError_('RETRY_FAILED', 'ส่งซ้ำยังไม่สำเร็จ: ' + errText);
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// [ZONE: DAILY RESIN REQUISITION (PRODUCTION -> IMS WH-02 APPROVAL)]
// ============================================================================
const DAILY_RESIN_REQ_HEADERS = [
  'RequestId', 'RequestNo', 'RequestDate', 'ShiftCode', 'ItemsJson', 'TotalKg',
  'Note', 'Status', 'RevisionNo', 'ImsSyncStatus', 'ImsRequestId', 'ImsIssueDocNo',
  'RequestedBy', 'RequestedAt', 'ApprovedBy', 'ApprovedAt',
  'CancelledBy', 'CancelledAt', 'RejectReason', 'RevisedFromRequestNo', 'UpdatedBy', 'UpdatedAt'
];

function ensureDailyResinRequestsSchema_(forceCheck) {
  if (!forceCheck) {
    try {
      if (CacheService.getScriptCache().get('PROD_DRR_SCHEMA_OK') === '1') return;
    } catch (e) {}
  }
  const ss = getDb_();
  let sh = ss.getSheetByName('DailyResinRequests');
  if (!sh) {
    sh = ss.insertSheet('DailyResinRequests');
    sh.appendRow(DAILY_RESIN_REQ_HEADERS);
    sh.setFrozenRows(1);
  } else {
    ensureSheetColumns_('DailyResinRequests', DAILY_RESIN_REQ_HEADERS);
  }
  ensureResinMixingSchema_();
  try { CacheService.getScriptCache().put('PROD_DRR_SCHEMA_OK', '1', 600); } catch (e) {}
}

function syncPendingResinRequestsFromIms_(forceSync) {
  try {
    const cache = CacheService.getScriptCache();
    if (!forceSync && cache.get('PROD_DRR_IMS_SYNC_THROTTLE')) return 0;
    const allRows = readSheetObjects_('DailyResinRequests', true);
    const pending = allRows.filter(r => {
      const st = String(r.Status || '').trim();
      const up = st.toUpperCase();
      return st === 'รอคลังตรวจสอบ' || ['PENDING_APPROVAL', 'SUBMITTED', 'PENDING'].indexOf(up) >= 0;
    });
    if (!pending.length) return 0;

    const props = PropertiesService.getScriptProperties();
    const imsUrl = props.getProperty('IMS_WEBAPP_URL') || APP_CONFIG.DEFAULT_IMS_URL || 'internal://ims';
    const secret = props.getProperty('BRIDGE_SHARED_SECRET') || 'internal-bridge';
    if (!imsUrl || !secret) return 0;

    try { cache.put('PROD_DRR_IMS_SYNC_THROTTLE', '1', 15); } catch (eThrottle) {}
    const resp = UrlFetchApp.fetch(imsUrl, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        action: 'getProdResinRequestStatuses',
        authToken: secret,
        requestId: 'SYNC-DRR-' + Date.now(),
        payload: {
          externalRequestIds: pending.map(r => String(r.RequestId || '')).filter(Boolean),
          requestNos: pending.map(r => String(r.RequestNo || '')).filter(Boolean)
        }
      }),
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() < 200 || resp.getResponseCode() >= 300) return 0;
    const parsed = JSON.parse(resp.getContentText() || '{}');
    const imsItems = (parsed && parsed.data && Array.isArray(parsed.data.items)) ? parsed.data.items : [];
    let syncedCount = 0;
    imsItems.forEach(it => {
      const st = String(it.status || '').trim().toUpperCase();
      if (st === 'APPROVED' || st === 'REJECTED' || st === 'CANCELLED' || st === 'CANCELED') {
        const res = handleImsResinRequestStatus_(it, 'PULL-SYNC');
        if (res && res.updated) syncedCount++;
      }
    });
    return syncedCount;
  } catch (e) {
    return 0;
  }
}

function getDailyResinRequests_(params) {
  ensureDailyResinRequestsSchema_();
  // Only block for external IMS pull-sync when explicitly requested (forceSync === true) — Item 7 speed optimization
  if (params && params.forceSync === true) {
    syncPendingResinRequestsFromIms_(true);
  }
  const resinBundle = getResinGrades_({ includeInactive: true });
  const resinList = resinBundle.items.filter(r => r.Status === 'ACTIVE');

  let rows = readSheetObjects_('DailyResinRequests');
  const startDate = String((params && params.startDate) || '').trim();
  const endDate = String((params && params.endDate) || '').trim();
  const status = String((params && params.status) || '').trim();
  if (startDate) rows = rows.filter(r => String(r.RequestDate || '').slice(0, 10) >= startDate);
  if (endDate) rows = rows.filter(r => String(r.RequestDate || '').slice(0, 10) <= endDate);
  if (status) {
    if (status === 'คลังยกเลิกแล้ว') {
      rows = rows.filter(r => String(r.Status || '') === 'คลังยกเลิกแล้ว' || String(r.Status || '') === 'ไม่อนุมัติ');
    } else {
      rows = rows.filter(r => String(r.Status || '') === status);
    }
  }
  rows.sort((a, b) => String(b.RequestedAt || '').localeCompare(String(a.RequestedAt || '')));

  const reissuedFromSet = {};
  readSheetObjects_('DailyResinRequests').forEach(r => {
    const rf = String(r.RevisedFromRequestNo || '').trim();
    const st = String(r.Status || '').trim();
    if (rf && st !== 'คลังยกเลิกแล้ว' && st !== 'ไม่อนุมัติ') {
      reissuedFromSet[rf] = r.RequestNo;
    }
  });

  const items = rows.slice(0, 200).map(r => {
    let parsed = [];
    try { parsed = JSON.parse(String(r.ItemsJson || '[]')); } catch (e) {}
    return Object.assign({}, r, {
      RevisionNo: Number(r.RevisionNo || 1),
      ReissuedToRequestNo: reissuedFromSet[String(r.RequestNo || '').trim()] || '',
      items: parsed
    });
  });
  return { items: items, resins: resinList, allResins: resinBundle.items };
}

function cleanUserDisplayName_(name) {
  const raw = String(name || '').trim();
  if (!raw) return '';
  const cleaned = raw.replace(/\s*\([A-Za-z][A-Za-z0-9\s\-_./]*\)\s*$/g, '').trim();
  return cleaned || raw;
}

function createDailyResinRequest_(user, payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  let lockReleased = false;
  let rec, reqId, reqNo, reqDate, shiftCode, note, revisedFrom, totalKg, valid, requestedByName;
  try {
    ensureDailyResinRequestsSchema_();
    const rawItems = Array.isArray(payload.items) ? payload.items : [];
    valid = rawItems
      .map(it => ({
        materialCode: String(it.materialCode || it.sku || '').trim(),
        materialName: String(it.materialName || it.name || it.materialCode || '').trim(),
        bagsQty: Number(it.bagsQty || 0),
        qtyKg: Number(it.qtyKg || (Number(it.bagsQty || 0) * 25))
      }))
      .filter(it => it.materialCode && it.qtyKg > 0);
    if (!valid.length) throwAppError_('INVALID_INPUT', 'กรุณาเลือกชนิดเม็ดพลาสติกและระบุจำนวน (กก.) มากกว่า 0 อย่างน้อย 1 รายการ');

    reqDate = String(payload.requestDate || todayStr_()).slice(0, 10);
    shiftCode = String(payload.shiftCode || 'SHIFT-A').trim();
    note = String(payload.note || '').trim();
    revisedFrom = String(payload.revisedFromRequestNo || '').trim();
    requestedByName = cleanUserDisplayName_(payload.requestedBy || user.FullName || user.Username);
    const now = nowIso_();
    reqId = generateUuid_('DRR');
    const ymd = reqDate.replace(/-/g, '').slice(2);
    const sameDay = readSheetObjects_('DailyResinRequests', true).filter(r => String(r.RequestNo || '').indexOf('DRR-' + ymd) === 0);
    reqNo = 'DRR-' + ymd + '-' + String(sameDay.length + 1).padStart(3, '0');
    totalKg = Number(valid.reduce((s, x) => s + Number(x.qtyKg || 0), 0).toFixed(2));

    // Persist local record BEFORE calling IMS so callbacks can always locate RequestId
    rec = {
      RequestId: reqId,
      RequestNo: reqNo,
      RequestDate: reqDate,
      ShiftCode: shiftCode,
      ItemsJson: JSON.stringify(valid),
      TotalKg: totalKg,
      Note: note,
      Status: 'รอคลังตรวจสอบ',
      RevisionNo: 1,
      ImsSyncStatus: 'PENDING_SEND',
      ImsRequestId: '',
      ImsIssueDocNo: '',
      RequestedBy: requestedByName,
      RequestedAt: now,
      ApprovedBy: '',
      ApprovedAt: '',
      CancelledBy: '',
      CancelledAt: '',
      RejectReason: '',
      RevisedFromRequestNo: revisedFrom,
      UpdatedBy: user.Username,
      UpdatedAt: now
    };
    appendRowObject_('DailyResinRequests', rec);
    invalidateProdCacheVersion_();
  } finally {
    if (!lockReleased) {
      lock.releaseLock();
      lockReleased = true;
    }
  }

  let imsSyncStatus = 'LOCAL_ONLY';
  let imsReqId = '';
  let imsSyncMessage = 'บันทึกในระบบผลิตแล้ว (ยังไม่ได้ตั้งค่าเชื่อมต่อ IMS)';
  const props = PropertiesService.getScriptProperties();
  const imsUrl = props.getProperty('IMS_WEBAPP_URL') || APP_CONFIG.DEFAULT_IMS_URL || 'internal://ims';
  const secret = props.getProperty('BRIDGE_SHARED_SECRET') || 'internal-bridge';
  if (imsUrl && secret) {
    try {
      const resp = UrlFetchApp.fetch(imsUrl, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({
          action: 'receiveProdResinRequest',
          authToken: secret,
          requestId: reqNo,
          sourceSystem: 'JSV_PRODUCTION',
          payload: {
            externalRequestId: reqId,
            requestNo: reqNo,
            revisionNo: 1,
            revisedFromRequestNo: revisedFrom,
            requestDate: reqDate,
            shiftCode: shiftCode,
            note: note,
            requestedBy: requestedByName,
            items: valid
          }
        }),
        muteHttpExceptions: true
      });
      const code = resp.getResponseCode();
      let parsed = {};
      try { parsed = JSON.parse(resp.getContentText() || '{}'); } catch (e) {}
      if (code >= 200 && code < 300 && parsed && (parsed.success === true || parsed.status === 'success' || parsed.ok === true)) {
        imsSyncStatus = 'SENT_TO_IMS';
        imsReqId = String((parsed.data && parsed.data.requestId) || '');
        imsSyncMessage = 'บันทึกในระบบผลิตและส่งเข้าคิวคลัง IMS สำเร็จ';
      } else {
        imsSyncStatus = 'IMS_ERROR';
        imsSyncMessage = 'บันทึกในระบบผลิตแล้ว แต่ส่งไปคลัง IMS ไม่สำเร็จ (HTTP ' + code + ': ' + ((parsed && parsed.message) || 'คำตอบไม่ถูกต้อง') + ')';
      }
    } catch (e) {
      imsSyncStatus = 'IMS_ERROR';
      imsSyncMessage = 'บันทึกในระบบผลิตแล้ว แต่เชื่อมต่อคลัง IMS ไม่ได้: ' + ((e && e.message) || e);
      logError_(user.Username, 'createDailyResinRequest_', e, { reqNo: reqNo });
    }
  }

  rec.ImsSyncStatus = imsSyncStatus;
  rec.ImsRequestId = imsReqId;
  rec.UpdatedAt = nowIso_();
  updateRowObjectByKey_('DailyResinRequests', 'RequestId', reqId, {
    ImsSyncStatus: imsSyncStatus,
    ImsRequestId: imsReqId,
    UpdatedAt: rec.UpdatedAt
  });
  invalidateProdCacheVersion_();
  writeAudit_(user.Username, user.RoleCode, 'RESIN_REQUEST', 'CREATE', 'DailyResinRequests', reqId, '', 'แจ้งเบิกเม็ดประจำวัน ' + reqNo + (revisedFrom ? (' (ออกใหม่จาก ' + revisedFrom + ')') : '') + ' (' + totalKg + ' กก.) -> ' + imsSyncStatus);
  return { request: Object.assign({}, rec, { items: valid }), localSaved: true, imsSyncStatus: imsSyncStatus, imsSyncMessage: imsSyncMessage };
}

function updateDailyResinRequest_(user, payload, requestId) {
  const reqId = String(payload.requestId || '').trim();
  const reqNoIn = String(payload.requestNo || '').trim();
  if (!reqId && !reqNoIn) throwAppError_('INVALID_INPUT', 'กรุณาระบุเลขที่ใบเบิกเม็ดที่ต้องการแก้ไข');

  // If caller explicitly asks to issue a new revised document from a cancelled one, verify under lock & prevent duplicate reissue
  if (payload.createRevisedNew === true) {
    const reissueLock = LockService.getScriptLock();
    reissueLock.waitLock(15000);
    let orig;
    try {
      ensureDailyResinRequestsSchema_();
      const rowsCheck = readSheetObjects_('DailyResinRequests', true);
      orig = rowsCheck.find(r => (reqId && String(r.RequestId) === reqId) || (reqNoIn && String(r.RequestNo) === reqNoIn));
      if (!orig) throwAppError_('NOT_FOUND', 'ไม่พบใบเบิกเม็ดต้นฉบับ');
      const origStatus = String(orig.Status || '').trim();
      if (origStatus !== 'คลังยกเลิกแล้ว' && origStatus !== 'ไม่อนุมัติ') {
        throwAppError_('INVALID_STATE', 'สามารถออกใบใหม่จากใบเดิมได้เฉพาะใบที่คลังยกเลิกแล้วเท่านั้น (สถานะปัจจุบัน: ' + origStatus + ')');
      }
      const existingActiveReissue = rowsCheck.find(r =>
        String(r.RevisedFromRequestNo || '').trim() === String(orig.RequestNo || '').trim() &&
        String(r.Status || '').trim() !== 'คลังยกเลิกแล้ว' &&
        String(r.Status || '').trim() !== 'ไม่อนุมัติ'
      );
      if (existingActiveReissue) {
        throwAppError_('DUPLICATE_REISSUE', 'ใบเดิม ' + orig.RequestNo + ' ได้ออกใบใหม่เป็น ' + existingActiveReissue.RequestNo + ' แล้ว (สถานะ: ' + existingActiveReissue.Status + ') ไม่สามารถออกซ้ำได้');
      }
    } finally {
      reissueLock.releaseLock();
    }
    return createDailyResinRequest_(user, Object.assign({}, payload, { revisedFromRequestNo: orig.RequestNo }), requestId);
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  let lockReleased = false;
  let target, valid, nextRev, reqDate, shiftCode, note, localPatch;
  try {
    ensureDailyResinRequestsSchema_();
    const rows = readSheetObjects_('DailyResinRequests', true);
    target = rows.find(r => (reqId && String(r.RequestId) === reqId) || (reqNoIn && String(r.RequestNo) === reqNoIn));
    if (!target) throwAppError_('NOT_FOUND', 'ไม่พบใบเบิกเม็ดที่ต้องการแก้ไข');

    const latestStatus = String(target.Status || '').trim();
    if (latestStatus === 'อนุมัติแล้ว') {
      throwAppError_('ALREADY_APPROVED', 'คลังอนุมัติใบเบิก ' + target.RequestNo + ' แล้วระหว่างเปิดฟอร์ม ไม่สามารถแก้ไขได้ กรุณารีเฟรชเพื่อดูสถานะล่าสุด');
    }
    if (latestStatus === 'คลังยกเลิกแล้ว' || latestStatus === 'ไม่อนุมัติ') {
      throwAppError_('CANCELLED_NEEDS_NEW_DOC', 'ใบเบิก ' + target.RequestNo + ' ถูกคลังยกเลิกแล้ว ไม่สามารถแก้ไขใบเดิมได้ กรุณาใช้ปุ่ม "ออกใบใหม่" เพื่อส่งคำขอใหม่');
    }

    const curRev = Number(target.RevisionNo || 1);
    if (payload.expectedRevisionNo !== undefined && payload.expectedRevisionNo !== null && payload.expectedRevisionNo !== '' && Number(payload.expectedRevisionNo) !== curRev) {
      throwAppError_('REVISION_CONFLICT', 'ใบเบิก ' + target.RequestNo + ' ถูกแก้ไขเป็น Rev.' + curRev + ' แล้ว กรุณารีเฟรชก่อนบันทึก');
    }

    const rawItems = Array.isArray(payload.items) ? payload.items : [];
    valid = rawItems
      .map(it => ({
        materialCode: String(it.materialCode || it.sku || '').trim(),
        materialName: String(it.materialName || it.name || it.materialCode || '').trim(),
        bagsQty: Number(it.bagsQty || 0),
        qtyKg: Number(it.qtyKg || (Number(it.bagsQty || 0) * 25))
      }))
      .filter(it => it.materialCode && it.qtyKg > 0);
    if (!valid.length) throwAppError_('INVALID_INPUT', 'กรุณาระบุชนิดเม็ดพลาสติกและจำนวน (กก.) มากกว่า 0 อย่างน้อย 1 รายการ');

    nextRev = curRev + 1;
    reqDate = String(payload.requestDate || target.RequestDate || todayStr_()).slice(0, 10);
    shiftCode = String(payload.shiftCode || target.ShiftCode || 'SHIFT-A').trim();
    note = payload.note !== undefined ? String(payload.note || '').trim() : String(target.Note || '');
    const totalKg = Number(valid.reduce((s, x) => s + Number(x.qtyKg || 0), 0).toFixed(2));
    const now = nowIso_();

    const oldSummary = JSON.stringify({
      revisionNo: curRev,
      requestDate: String(target.RequestDate || '').slice(0, 10),
      shiftCode: target.ShiftCode || '',
      totalKg: Number(target.TotalKg || 0),
      note: target.Note || '',
      itemsJson: target.ItemsJson || '[]'
    });
    const newSummary = JSON.stringify({
      revisionNo: nextRev,
      requestDate: reqDate,
      shiftCode: shiftCode,
      totalKg: totalKg,
      note: note,
      itemsJson: JSON.stringify(valid)
    });

    // Persist edited version BEFORE sending to IMS so data is never lost even if IMS call fails
    localPatch = {
      RequestDate: reqDate,
      ShiftCode: shiftCode,
      ItemsJson: JSON.stringify(valid),
      TotalKg: totalKg,
      Note: note,
      Status: 'รอคลังตรวจสอบ',
      RevisionNo: nextRev,
      ImsSyncStatus: 'PENDING_UPDATE',
      UpdatedBy: user.Username,
      UpdatedAt: now
    };
    updateRowObjectByKey_('DailyResinRequests', 'RequestId', target.RequestId, localPatch);
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'RESIN_REQUEST', 'UPDATE', 'DailyResinRequests', target.RequestId, oldSummary, newSummary);
  } finally {
    if (!lockReleased) {
      lock.releaseLock();
      lockReleased = true;
    }
  }

  let imsSyncStatus = 'LOCAL_ONLY';
  let imsSyncMessage = 'บันทึกการแก้ไข Rev.' + nextRev + ' ในระบบผลิตแล้ว (ยังไม่ได้ตั้งค่าเชื่อมต่อ IMS)';
  const props = PropertiesService.getScriptProperties();
  const imsUrl = props.getProperty('IMS_WEBAPP_URL') || APP_CONFIG.DEFAULT_IMS_URL || 'internal://ims';
  const secret = props.getProperty('BRIDGE_SHARED_SECRET') || 'internal-bridge';
  if (imsUrl && secret) {
    try {
      const resp = UrlFetchApp.fetch(imsUrl, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({
          action: 'receiveProdResinRequest',
          authToken: secret,
          requestId: target.RequestNo + '-R' + nextRev,
          sourceSystem: 'JSV_PRODUCTION',
          payload: {
            externalRequestId: target.RequestId,
            requestNo: target.RequestNo,
            isRevision: true,
            revisionNo: nextRev,
            requestDate: reqDate,
            shiftCode: shiftCode,
            note: note,
            requestedBy: cleanUserDisplayName_(target.RequestedBy || user.FullName || user.Username),
            updatedBy: cleanUserDisplayName_(user.FullName || user.Username),
            items: valid
          }
        }),
        muteHttpExceptions: true
      });
      const code = resp.getResponseCode();
      let parsed = {};
      try { parsed = JSON.parse(resp.getContentText() || '{}'); } catch (e) {}
      if (code >= 200 && code < 300 && parsed && (parsed.success === true || parsed.status === 'success' || parsed.ok === true)) {
        imsSyncStatus = 'SENT_TO_IMS';
        imsSyncMessage = 'บันทึกการแก้ไข Rev.' + nextRev + ' และส่งอัปเดตไปคลัง IMS สำเร็จ';
      } else {
        imsSyncStatus = 'UPDATE_FAILED';
        imsSyncMessage = 'บันทึกการแก้ไข Rev.' + nextRev + ' ในระบบผลิตแล้ว แต่ส่งอัปเดตไปคลัง IMS ไม่สำเร็จ (HTTP ' + code + ': ' + ((parsed && parsed.message) || 'คำตอบไม่ถูกต้อง') + ')';
      }
    } catch (e) {
      imsSyncStatus = 'UPDATE_FAILED';
      imsSyncMessage = 'บันทึกการแก้ไข Rev.' + nextRev + ' ในระบบผลิตแล้ว แต่เชื่อมต่อคลัง IMS ไม่ได้: ' + ((e && e.message) || e);
      logError_(user.Username, 'updateDailyResinRequest_', e, { reqNo: target.RequestNo, revisionNo: nextRev });
    }
  }

  const doneAt = nowIso_();
  updateRowObjectByKey_('DailyResinRequests', 'RequestId', target.RequestId, {
    ImsSyncStatus: imsSyncStatus,
    UpdatedBy: user.Username,
    UpdatedAt: doneAt
  });
  invalidateProdCacheVersion_();

  const updatedRec = Object.assign({}, target, localPatch, {
    ImsSyncStatus: imsSyncStatus,
    UpdatedAt: doneAt,
    items: valid
  });
  return {
    request: updatedRec,
    revisionNo: nextRev,
    localSaved: true,
    imsSyncStatus: imsSyncStatus,
    imsSyncMessage: imsSyncMessage
  };
}

function migrateProductionSchema() {
  return migrateProductionSchema_();
}

function migrateProductionSchema_() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    ensureSheetColumns_('SalesOrders', ['PriceOverrideReason', 'SalesCode']);
    ensureSheetColumns_('Users', ['SalesCode']);
    ensureSheetColumns_('Customers', ['SalesCode']);
    ensureSheetColumns_('CustomerAssignments', ['SalesCode']);
    ensureSheetColumns_('TransferLines', ['UpdatedAt']);
    ensureSheetColumns_('ItemDetails', ['ProductionNote', 'PricePerKg', 'UpdatedAt', 'UpdatedBy']);
    ensureSheetColumns_('SampleRequests', SAMPLE_SNAPSHOT_COLUMNS_);
    ensureDailyResinRequestsSchema_();
    invalidateProdCacheVersion_();
    return {
      migrated: true,
      columnsEnsured: {
        SalesOrders: ['PriceOverrideReason'],
        Users: ['SalesCode'],
        Customers: ['SalesCode'],
        CustomerAssignments: ['SalesCode'],
        TransferLines: ['UpdatedAt'],
        DailyResinRequests: DAILY_RESIN_REQ_HEADERS
      }
    };
  } finally {
    lock.releaseLock();
  }
}

function handleImsResinRequestStatus_(data, reqId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureDailyResinRequestsSchema_();
    const extId = String(data.externalRequestId || '').trim();
    const reqNo = String(data.requestNo || '').trim();
    const rows = readSheetObjects_('DailyResinRequests', true);
    const target = rows.find(r => (extId && String(r.RequestId) === extId) || (reqNo && String(r.RequestNo) === reqNo));
    if (!target) return { updated: false, reason: 'NOT_FOUND' };

    const curRev = Number(target.RevisionNo || 1);
    if (data.revisionNo !== undefined && data.revisionNo !== null && data.revisionNo !== '' && Number(data.revisionNo) < curRev) {
      return { updated: false, staleIgnored: true, reason: 'STALE_REVISION', currentRevisionNo: curRev, incomingRevisionNo: Number(data.revisionNo) };
    }

    const st = String(data.status || '').trim().toUpperCase();
    const isApproved = st === 'APPROVED';
    const isCancelled = st === 'CANCELLED' || st === 'CANCELED' || st === 'REJECTED' || st === 'VOID';
    const statusThai = isApproved ? 'อนุมัติแล้ว' : (isCancelled ? 'คลังยกเลิกแล้ว' : 'รอคลังตรวจสอบ');

    // Non-regression guard: once APPROVED in Production, do not regress to pending from a delayed callback
    const curStatus = String(target.Status || '').trim();
    if (curStatus === 'อนุมัติแล้ว' && !isApproved) {
      return { updated: false, alreadyTerminal: true, reason: 'ALREADY_APPROVED', status: curStatus };
    }

    const now = nowIso_();
    const actor = String(data.cancelledBy || data.approvedBy || 'IMS');
    const eventTime = String(data.cancelledAt || data.approvedAt || now);
    const patch = {
      Status: statusThai,
      ImsIssueDocNo: String(data.issueDocNo || target.ImsIssueDocNo || ''),
      ApprovedBy: isApproved ? String(data.approvedBy || actor) : String(target.ApprovedBy || ''),
      ApprovedAt: isApproved ? String(data.approvedAt || eventTime) : String(target.ApprovedAt || ''),
      CancelledBy: isCancelled ? actor : String(target.CancelledBy || ''),
      CancelledAt: isCancelled ? eventTime : String(target.CancelledAt || ''),
      RejectReason: String(data.rejectReason || data.cancelReason || (isCancelled ? 'คลังยกเลิกรายการ' : '')),
      UpdatedBy: 'IMS_CALLBACK',
      UpdatedAt: now
    };
    updateRowObjectByKey_('DailyResinRequests', 'RequestId', target.RequestId, patch);
    writeAudit_('IMS_CALLBACK', 'SYSTEM', 'RESIN_REQUEST', 'IMS_STATUS_SYNC', 'DailyResinRequests', target.RequestId, curStatus, statusThai + (patch.RejectReason ? (' | ' + patch.RejectReason) : ''));
    invalidateProdCacheVersion_();
    return { updated: true, requestId: target.RequestId, requestNo: target.RequestNo, status: statusThai, revisionNo: curRev };
  } finally {
    lock.releaseLock();
  }
}


function deleteUserAccount_(actor, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const userId = String(payload.userId || '').trim();
    if (!userId) throwAppError_('INVALID_INPUT', 'กรุณาระบุ UserID ที่ต้องการลบ');
    const ss = getDb_();
    const ws = ss.getSheetByName('Users');
    if (!ws) throwAppError_('MISSING_SHEET', 'ไม่พบชีต Users');
    const vals = ws.getDataRange().getValues();
    if (vals.length <= 1) throwAppError_('NOT_FOUND', 'ไม่พบบัญชีผู้ใช้');
    const hdr = vals[0].map(h => String(h || '').trim());
    const idIdx = hdr.indexOf('UserID');
    const unameIdx = hdr.indexOf('Username');
    let delRow = -1;
    let delUsername = '';
    for (let r = 1; r < vals.length; r++) {
      if (String(vals[r][idIdx]) === userId) {
        delRow = r + 1;
        delUsername = String(vals[r][unameIdx] || '');
        break;
      }
    }
    if (delRow < 0) throwAppError_('NOT_FOUND', 'ไม่พบบัญชีผู้ใช้ที่ต้องการลบ');
    if (String(userId) === String(actor.UserID) || delUsername.toLowerCase() === 'admin') {
      throwAppError_('FORBIDDEN_DELETE', 'ไม่สามารถลบบัญชีผู้ดูแลหลัก (Admin) หรือบัญชีของตนเองได้');
    }
    ws.deleteRow(delRow);
    // Revoke any active sessions of the deleted user
    try {
      const sWs = ss.getSheetByName('Sessions');
      if (sWs && sWs.getLastRow() > 1) {
        const sVals = sWs.getDataRange().getValues();
        const sHdr = sVals[0].map(h => String(h || '').trim());
        const sUid = sHdr.indexOf('UserID');
        const sSt = sHdr.indexOf('Status');
        if (sUid >= 0 && sSt >= 0) {
          for (let r = 1; r < sVals.length; r++) {
            if (String(sVals[r][sUid]) === userId && String(sVals[r][sSt]) === 'ACTIVE') {
              sWs.getRange(r + 1, sSt + 1).setValue('REVOKED');
            }
          }
        }
      }
    } catch (ignoreSess) {}
    writeAudit_(actor.Username, actor.RoleCode, 'USERS', 'DELETE_USER', 'Users', userId, '', 'ลบบัญชีผู้ใช้ ' + delUsername);
    return { deleted: true, userId: userId, username: delUsername };
  } finally {
    lock.releaseLock();
  }
}


// ============================================================================
// [ZONE: QUOTATION MODULE — FM-MK-01 (QUICK QUOTE, APPROVAL, SAMPLE & MASTER SYNC)]
// ============================================================================

const QUOTATION_HEADERS_ = [
  'QuoteID', 'QuoteNumber', 'QuoteDate', 'ValidUntil',
  'CustomerID', 'CustomerCode', 'CustomerName', 'CustomerAddress', 'CustomerPhone', 'ContactPerson', 'CustomerEmail', 'IsNewCustomer',
  'PaymentTerm', 'CreditDays', 'Subtotal', 'TotalDiscount', 'AfterDiscount', 'VatAmount', 'GrandTotal',
  'PricePolicyCheckStatus', 'PriceOverrideReason', 'ApprovalStatus', 'ApprovedBy', 'ApprovedAt', 'ApprovalRemark',
  'WorkflowStage', 'CurrentRevNo', 'SentToCustomerAt', 'SentToCustomerBy',
  'CustomerAcceptedRev', 'CustomerAcceptedAt', 'CustomerAcceptedBy', 'CustomerAcceptanceNote',
  'SubmittedForApprovalAt', 'SubmittedForApprovalBy', 'RevisionHistoryJson',
  'RemarksText', 'SalesUsername', 'SalesFullName', 'SalesPhone', 'SalesEmail', 'SalesPosition',
  'SyncedToMaster', 'ConvertedSOID', 'ConvertedSONumber', 'ConvertedAt', 'RequestID', 'CreatedAt', 'CreatedBy', 'UpdatedAt', 'UpdatedBy', 'Status'
];

const QUOTATION_WORKFLOW_EXTRA_COLS_ = [
  'WorkflowStage', 'CurrentRevNo', 'SentToCustomerAt', 'SentToCustomerBy',
  'CustomerAcceptedRev', 'CustomerAcceptedAt', 'CustomerAcceptedBy', 'CustomerAcceptanceNote',
  'SubmittedForApprovalAt', 'SubmittedForApprovalBy', 'RevisionHistoryJson'
];

const QUOTATION_ITEM_HEADERS_ = [
  'QuoteItemID', 'QuoteID', 'QuoteNumber', 'LineNo',
  'ItemID', 'ItemCode', 'ItemName', 'ProductType', 'IsNewItem',
  'Quantity', 'Unit', 'RollsPerCarton', 'NetFilmWeightKg', 'CoreWeightKg', 'BoxWeightKg', 'GrossWeightKg',
  'BoxCode', 'CoreCode', 'UnitPrice', 'Discount', 'LineTotal', 'MinPolicyPrice', 'PolicyPass', 'SpecNotes', 'CreatedAt'
];

function ensureQuotationSheets_(forceCheck) {
  if (!forceCheck) {
    if (_REQ_SCHEMA_CACHE_['QUOTATIONS']) return;
    try {
      if (CacheService.getScriptCache().get('PROD_SCH_QUOTATIONS') === '1') {
        _REQ_SCHEMA_CACHE_['QUOTATIONS'] = true;
        return;
      }
    } catch (e) {}
  }
  const ss = getDb_();
  let wsQ = ss.getSheetByName('Quotations');
  if (!wsQ) {
    wsQ = ss.insertSheet('Quotations');
    wsQ.appendRow(QUOTATION_HEADERS_);
    wsQ.setFrozenRows(1);
  } else {
    ensureSheetColumns_('Quotations', QUOTATION_HEADERS_);
  }
  let wsQI = ss.getSheetByName('QuotationItems');
  if (!wsQI) {
    wsQI = ss.insertSheet('QuotationItems');
    wsQI.appendRow(QUOTATION_ITEM_HEADERS_);
    wsQI.setFrozenRows(1);
  } else {
    ensureSheetColumns_('QuotationItems', QUOTATION_ITEM_HEADERS_);
  }
  _REQ_SCHEMA_CACHE_['QUOTATIONS'] = true;
  try { CacheService.getScriptCache().put('PROD_SCH_QUOTATIONS', '1', 1800); } catch (e) {}
}

function getQuotations_(user, params) {
  params = params || {};
  ensureQuotationSheets_();
  const role = String((user && user.RoleCode) || '').toUpperCase();
  const allQuotes = readSheetObjects_('Quotations');
  const allItems = readSheetObjects_('QuotationItems');
  const linesByQt = {};
  allItems.forEach(l => {
    const k = String(l.QuoteID || '');
    if (!linesByQt[k]) linesByQt[k] = [];
    linesByQt[k].push(l);
  });

  let list = allQuotes.filter(q => String(q.Status || 'ACTIVE').toUpperCase() !== 'DELETED');
  if (role === 'SALES' || String(params.scope || '').toUpperCase() === 'MINE') {
    list = list.filter(q =>
      matchesSalesOwner_(q.SalesUsername, user) ||
      matchesSalesOwner_(q.CreatedBy, user) ||
      matchesSalesOwner_(q.SalesFullName, user)
    );
  }
  list.sort((a, b) => String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || '')));
  const allUsers = readCachedMasterSheet_('Users', 300);
  const salesProfiles = {};
  const findOwnerProfileKey = function(q) {
    const u = allUsers.find(x =>
      String(x.Username || '').toLowerCase() === String(q.CreatedBy || '').toLowerCase() ||
      matchesSalesOwner_(q.SalesUsername, x) ||
      matchesSalesOwner_(q.SalesFullName, x)
    );
    if (!u) return { key: '', email: String(q.SalesEmail || 'jsvinterproducts@gmail.com').trim() };
    const key = String(u.Username || u.UserID || '').trim().toLowerCase();
    if (key && !salesProfiles[key]) {
      salesProfiles[key] = {
        SalesLineId: String(u.LineIdText || ''),
        SalesLineQr: String(u.LineQrDataUrl || ''),
        SalesEmail: String(u.SalesEmailDefault || u.Email || 'jsvinterproducts@gmail.com').trim(),
        SalesSignature: String(u.SignatureDataUrl || '')
      };
    }
    return {
      key: key,
      email: String(q.SalesEmail || (salesProfiles[key] && salesProfiles[key].SalesEmail) || 'jsvinterproducts@gmail.com').trim()
    };
  };
  const enriched = list.map(q => {
    const qLines = (linesByQt[String(q.QuoteID)] || []).sort((a, b) => Number(a.LineNo || 0) - Number(b.LineNo || 0));
    const hasUnsyncedNew = (String(q.IsNewCustomer) === 'true' || q.IsNewCustomer === true || !String(q.CustomerID || '').trim())
      || qLines.some(l => String(l.IsNewItem) === 'true' || l.IsNewItem === true || !String(l.ItemID || '').trim());
    const profRef = findOwnerProfileKey(q);
    let revHistory = [];
    try { if (q.RevisionHistoryJson) revHistory = JSON.parse(String(q.RevisionHistoryJson)); } catch (eHist) { revHistory = []; }
    if (!Array.isArray(revHistory)) revHistory = [];
    const wfStage = resolveQuotationWorkflowStage_(q);
    const curRev = Math.max(1, Number(q.CurrentRevNo || 1));
    const accRev = Number(q.CustomerAcceptedRev || 0);
    return Object.assign({}, q, {
      SalesProfileKey: profRef.key,
      SalesEmail: profRef.email,
      WorkflowStage: wfStage,
      CurrentRevNo: curRev,
      CustomerAcceptedRev: accRev,
      revisionHistory: revHistory,
      lines: qLines,
      hasUnsyncedNew: hasUnsyncedNew
    });
  });
  let currentUserProfile = null;
  if (user && user.Username) {
    const cu = allUsers.find(x => String(x.Username || '').toLowerCase() === String(user.Username || '').toLowerCase());
    if (cu) {
      currentUserProfile = {
        lineIdText: String(cu.LineIdText || ''),
        lineQrDataUrl: String(cu.LineQrDataUrl || ''),
        signatureDataUrl: String(cu.SignatureDataUrl || ''),
        salesPhoneDefault: String(cu.SalesPhoneDefault || cu.Phone || ''),
        salesEmailDefault: String(cu.SalesEmailDefault || cu.Email || 'jsvinterproducts@gmail.com')
      };
    }
  }
  return { items: enriched, total: enriched.length, salesProfiles: salesProfiles, currentUserProfile: currentUserProfile };
}

function createQuotation_(user, payload, requestId) {
  if (!payload || !String(payload.customerName || '').trim() || !Array.isArray(payload.lines) || payload.lines.length === 0) {
    throwAppError_('INVALID_INPUT', 'กรุณาระบุชื่อลูกค้าและรายการสินค้าอย่างน้อย 1 รายการ');
  }
  const effectiveReqId = String((payload && payload._requestId) || requestId || '').trim();
  const tiers = getFilmPriceTiers_();
  const payTerm = String(payload.paymentTerm || 'CREDIT').toUpperCase() === 'CASH' ? 'CASH' : 'CREDIT';
  const creditDays = payTerm === 'CASH' ? 0 : Math.max(0, Number(payload.creditDays != null ? payload.creditDays : 30));
  const now = nowIso_();
  const qDate = String(payload.quoteDate || todayStr_()).slice(0, 10);
  const validUntil = String(payload.validUntil || '').slice(0, 10);

  let subtotal = 0, totalDiscount = 0, needsApproval = false;
  const warnParts = [];
  const preparedLines = payload.lines.map((ln, idx) => {
    const qty = Number(ln.quantity || 0);
    const unitPrice = Number(ln.unitPrice || 0);
    const discount = Math.max(0, Number(ln.discount || 0));
    if (!Number.isFinite(qty) || qty <= 0) throwAppError_('INVALID_QTY', 'จำนวนสินค้าต้องมากกว่า 0');
    if (!Number.isFinite(unitPrice) || unitPrice < 0) throwAppError_('INVALID_PRICE', 'ราคาต่อหน่วยต้องไม่ติดลบ');
    const unit = String(ln.unit || 'ม้วน').trim();
    const rpc = Math.max(1, Number(ln.rollsPerCarton || 6));
    const netKg = Number(Number(ln.netFilmWeightKg || 0).toFixed(3));
    const coreKg = Number(Number(ln.coreWeightKg || 0).toFixed(3));
    const boxKg = Number(Number(ln.boxWeightKg || 0).toFixed(3));
    const grossKg = Number((netKg + coreKg).toFixed(3));
    const itemProxy = {
      ItemCode: String(ln.itemCode || ''),
      ItemName: String(ln.itemName || ''),
      ProductType: String(ln.productType || 'HAND_ROLL'),
      CoreCode: String(ln.coreCode || ''),
      RollsPerCarton: rpc,
      NetFilmWeightKg: netKg,
      StandardUnit: unit
    };
    let cartons = 1;
    if (unit === 'ลัง') cartons = Math.max(1, Math.ceil(qty));
    else if (unit === 'กก.') cartons = netKg > 0 ? Math.max(1, Math.ceil((qty / netKg) / rpc)) : 1;
    else cartons = Math.max(1, Math.ceil(qty / rpc));

    const isSupplyLine = String(ln.productType || '').trim().toUpperCase() === 'SUPPLY';
    let minPrice = 0;
    let isCustomNewSupply = false;
    if (isSupplyLine) {
      let spMatch = null;
      if (ln.itemCode) {
        try {
          spMatch = getSupplyProductsList_().find(s => String(s.SupplyCode).toUpperCase() === String(ln.itemCode).trim().toUpperCase()) || null;
        } catch (eSup) {}
      }
      if (spMatch) {
        minPrice = Number(spMatch.Price1 || 0);
      } else {
        isCustomNewSupply = true;
      }
    } else {
      const pEval = computeFilmMinPrice_(itemProxy, cartons, [], tiers, unit, payTerm);
      minPrice = Number(pEval.minPricePerUnit || 0);
    }
    const effectiveUnitPrice = qty > 0 ? ((qty * unitPrice - discount) / qty) : unitPrice;
    let pass = minPrice <= 0 || effectiveUnitPrice >= minPrice;
    if (isSupplyLine && !isCustomNewSupply && minPrice > 0 && effectiveUnitPrice < minPrice) {
      const dropPct = ((minPrice - effectiveUnitPrice) / minPrice) * 100;
      if (dropPct <= 5) {
        // Hybrid Rule (<=5% below Price1): allow pass + alert Executive via Telegram
        pass = true;
        if (!Array.isArray(payload._hybridAlerts)) payload._hybridAlerts = [];
        payload._hybridAlerts.push((ln.itemCode || ln.itemName || ('รายการที่ ' + (idx + 1))) + ': เสนอ ฿' + effectiveUnitPrice.toFixed(2) + '/' + unit + ' (ต่ำกว่า Price1 ฿' + minPrice.toFixed(2) + ' อยู่ -' + dropPct.toFixed(1) + '% · ปล่อยผ่านเกณฑ์ Hybrid ≤5%)');
      } else {
        pass = false;
        needsApproval = true;
        warnParts.push((ln.itemCode || ('รายการที่ ' + (idx + 1))) + ': เสนอ ฿' + effectiveUnitPrice.toFixed(2) + '/' + unit + ' (ต่ำกว่า Price1 ฿' + minPrice.toFixed(2) + ' อยู่ -' + dropPct.toFixed(1) + '% เกิน 5% — ต้องขออนุมัติ)');
      }
    } else if (isCustomNewSupply) {
      pass = true;
      if (!Array.isArray(payload._hybridAlerts)) payload._hybridAlerts = [];
      payload._hybridAlerts.push('🆕 ซัพพลายใหม่นอกระบบ: ' + String(ln.itemName || '-') + ' · ' + qty + ' ' + unit + ' × ฿' + effectiveUnitPrice.toFixed(2));
    } else if (!pass) {
      needsApproval = true;
      warnParts.push((ln.itemCode || ('รายการที่ ' + (idx + 1))) + ': เสนอ ฿' + effectiveUnitPrice.toFixed(2) + '/' + unit + ' (ขั้นต่ำ ฿' + minPrice.toFixed(2) + ')');
    }
    const lineTotal = Number((qty * unitPrice).toFixed(2));
    subtotal += lineTotal;
    totalDiscount += discount;
    return {
      LineNo: idx + 1,
      ItemID: String(ln.itemId || '').trim(),
      ItemCode: String(ln.itemCode || '').trim(),
      ItemName: String(ln.itemName || '').trim(),
      ProductType: isSupplyLine ? 'SUPPLY' : String(ln.productType || 'HAND_ROLL').trim(),
      IsNewItem: isSupplyLine ? isCustomNewSupply : !String(ln.itemId || '').trim(),
      Quantity: qty,
      Unit: unit,
      RollsPerCarton: rpc,
      NetFilmWeightKg: netKg,
      CoreWeightKg: coreKg,
      BoxWeightKg: boxKg,
      GrossWeightKg: grossKg,
      BoxCode: String(ln.boxCode || '').trim(),
      CoreCode: String(ln.coreCode || '').trim(),
      UnitPrice: unitPrice,
      Discount: discount,
      LineTotal: lineTotal,
      MinPolicyPrice: minPrice,
      PolicyPass: pass,
      SpecNotes: String(ln.specNotes || '').trim(),
      CreatedAt: now
    };
  });

  const afterDiscount = Number(Math.max(0, subtotal - totalDiscount).toFixed(2));
  const minOrderAmt = Number(tiers.minOrderAmount || 3000);
  if (afterDiscount < minOrderAmt) {
    needsApproval = true;
    warnParts.push('ยอดหลังหักส่วนลด ฿' + afterDiscount.toFixed(2) + ' ต่ำกว่าเกณฑ์เปิดบิล ฿' + minOrderAmt.toFixed(2));
  }
  const vatAmount = Number((afterDiscount * 0.07).toFixed(2));
  const grandTotal = Number((afterDiscount + vatAmount).toFixed(2));
  // Item 5: Customer-first workflow — BOTH policy-pass and below-policy quotations start as DRAFT (can print & send to customer first, then customer acceptance -> submit to manager approval)
  const workflowStage = 'DRAFT';
  const approvalStatus = 'DRAFT';

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    ensureQuotationSheets_();
    ensureSheetColumns_('QuotationItems', ['SpecNotes']);
    const existingQts = readSheetObjects_('Quotations', true);
    if (effectiveReqId) {
      const dup = existingQts.find(q => String(q.RequestID || '').trim() === effectiveReqId);
      if (dup) {
        return { quoteId: dup.QuoteID, quoteNumber: dup.QuoteNumber, workflowStage: resolveQuotationWorkflowStage_(dup), approvalStatus: dup.ApprovalStatus, pricePolicyStatus: dup.PricePolicyCheckStatus, grandTotal: Number(dup.GrandTotal || 0), _idempotentReplay: true };
      }
    }

    const quoteId = generateUuid_('QT');
    const quoteNumber = nextSequence_('QT');
    const custId = String(payload.customerId || '').trim();
    const isNewCust = !custId;
    const ownerRealName = resolveCanonicalSalesOwnerName_(user);

    const headerObj = {
      QuoteID: quoteId,
      QuoteNumber: quoteNumber,
      QuoteDate: qDate,
      ValidUntil: validUntil,
      CustomerID: custId,
      CustomerCode: String(payload.customerCode || '').trim(),
      CustomerName: String(payload.customerName || '').trim(),
      CustomerAddress: String(payload.customerAddress || '').trim(),
      CustomerPhone: String(payload.customerPhone || '').trim(),
      ContactPerson: String(payload.contactPerson || '').trim(),
      CustomerEmail: String(payload.customerEmail || '').trim(),
      IsNewCustomer: isNewCust,
      PaymentTerm: payTerm,
      CreditDays: creditDays,
      Subtotal: Number(subtotal.toFixed(2)),
      TotalDiscount: Number(totalDiscount.toFixed(2)),
      AfterDiscount: afterDiscount,
      VatAmount: vatAmount,
      GrandTotal: grandTotal,
      PricePolicyCheckStatus: needsApproval ? 'FAIL_BELOW_MIN' : 'PASS',
      PriceOverrideReason: String(payload.priceReason || '').trim() || warnParts.join(' | '),
      ApprovalStatus: approvalStatus,
      ApprovedBy: '',
      ApprovedAt: '',
      ApprovalRemark: '',
      WorkflowStage: workflowStage,
      CurrentRevNo: 1,
      SentToCustomerAt: '',
      SentToCustomerBy: '',
      CustomerAcceptedRev: 0,
      CustomerAcceptedAt: '',
      CustomerAcceptedBy: '',
      CustomerAcceptanceNote: '',
      SubmittedForApprovalAt: '',
      SubmittedForApprovalBy: '',
      RevisionHistoryJson: '[]',
      RemarksText: String(payload.remarksText || '').trim(),
      SalesUsername: ownerRealName || user.Username,
      SalesFullName: String(payload.salesFullName || user.FullName || user.Username).trim(),
      SalesPhone: String(payload.salesPhone || '').trim(),
      SalesEmail: String(payload.salesEmail || '').trim(),
      SalesPosition: String(payload.salesPosition || (String(user.RoleCode || '').toUpperCase() === 'SALES_MGR' ? 'Sales Manager' : 'Sales Executive')).trim(),
      SyncedToMaster: !isNewCust && preparedLines.every(l => !l.IsNewItem),
      RequestID: effectiveReqId || requestId,
      CreatedAt: now,
      CreatedBy: user.Username,
      UpdatedAt: now,
      UpdatedBy: user.Username,
      Status: 'ACTIVE'
    };

    const itemRows = preparedLines.map(l => Object.assign({
      QuoteItemID: generateUuid_('QTI'),
      QuoteID: quoteId,
      QuoteNumber: quoteNumber
    }, l));

    appendRowObject_('Quotations', headerObj);
    appendRowObjects_('QuotationItems', itemRows);

    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'QUOTATION', 'CREATE_QUOTATION', 'Quotations', quoteId, '', 'จัดทำใบเสนอราคา ' + quoteNumber + ' (Rev.1, ' + headerObj.PricePolicyCheckStatus + ')');
    if (Array.isArray(payload._hybridAlerts) && payload._hybridAlerts.length > 0) {
      try {
        if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendApprovalAlert === 'function') {
          JSV_NOTIFY.sendApprovalAlert({
            category: 'PRICE_DROP_WATCH',
            docNumber: quoteNumber,
            resourceId: quoteId,
            customerName: headerObj.CustomerName || '',
            amount: grandTotal,
            summary: '📌 แจ้งเตือนใบเสนอราคา (เกณฑ์ Hybrid ซัพพลาย ≤5% / รายการใหม่นอกระบบ)',
            reason: payload._hybridAlerts.join(' | '),
            requestedBy: ownerRealName || user.Username
          });
        }
      } catch (_eHyb) {}
    }
    return { quoteId: quoteId, quoteNumber: quoteNumber, workflowStage: workflowStage, approvalStatus: approvalStatus, pricePolicyStatus: headerObj.PricePolicyCheckStatus, currentRevNo: 1, grandTotal: grandTotal };
  } finally {
    lock.releaseLock();
  }
}

function assertQuotationOwnerOrMgr_(user, qt) {
  const role = String((user && user.RoleCode) || '').trim().toUpperCase();
  if (role === 'SALES' && !matchesSalesOwner_(qt.SalesUsername, user) && !matchesSalesOwner_(qt.CreatedBy, user)) {
    throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์ดำเนินการกับใบเสนอราคาของพนักงานขายท่านอื่น');
  }
}

function markQuotationSentToCustomer_(user, payload) {
  const quoteId = String((payload && payload.quoteId) || '').trim();
  if (!quoteId) throwAppError_('INVALID_INPUT', 'ไม่พบรหัสใบเสนอราคา');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureQuotationSheets_();
    const qt = readSheetObjects_('Quotations', true).find(q => String(q.QuoteID) === quoteId);
    if (!qt) throwAppError_('NOT_FOUND', 'ไม่พบใบเสนอราคา');
    assertQuotationOwnerOrMgr_(user, qt);
    const curStage = resolveQuotationWorkflowStage_(qt);
    if (curStage === 'CANCELLED') throwAppError_('INVALID_STAGE', 'ใบเสนอราคาที่ยกเลิกแล้วไม่สามารถส่งให้ลูกค้าได้');
    if (['CUSTOMER_ACCEPTED', 'PENDING_APPROVAL', 'APPROVED'].includes(curStage)) {
      return { quoteId: quoteId, quoteNumber: qt.QuoteNumber, workflowStage: curStage, currentRevNo: Math.max(1, Number(qt.CurrentRevNo || 1)) };
    }
    const now = nowIso_();
    const revNo = Math.max(1, Number(qt.CurrentRevNo || 1));
    updateRowObjectByKey_('Quotations', 'QuoteID', quoteId, {
      WorkflowStage: 'SENT_TO_CUSTOMER',
      ApprovalStatus: 'SENT_TO_CUSTOMER',
      CurrentRevNo: revNo,
      SentToCustomerAt: now,
      SentToCustomerBy: user.Username,
      UpdatedAt: now,
      UpdatedBy: user.Username
    });
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'QUOTATION', 'SENT_TO_CUSTOMER', 'Quotations', quoteId, curStage, 'เสนอให้ลูกค้าแล้ว (Rev.' + revNo + ')');
    return { quoteId: quoteId, quoteNumber: qt.QuoteNumber, workflowStage: 'SENT_TO_CUSTOMER', currentRevNo: revNo };
  } finally {
    lock.releaseLock();
  }
}

function parseFilmSpecFromText_(text) {
  const s = String(text || '');
  let micron = '';
  let widthMm = '';
  let lengthM = '';
  const mMic = s.match(/(\d+(?:\.\d+)?)\s*(?:mc|mic|micron|ไมครอน)/i);
  if (mMic) micron = Number(mMic[1]);
  const mWcm = s.match(/(\d+(?:\.\d+)?)\s*(?:cm|ซม\.?)/i);
  const mWmm = s.match(/(\d+(?:\.\d+)?)\s*(?:mm|มม\.?)/i);
  if (mWmm) widthMm = Number(mWmm[1]);
  else if (mWcm) widthMm = Math.round(Number(mWcm[1]) * 10);
  const mLen = s.match(/(?:x|\*|×|\s)\s*(\d+(?:\.\d+)?)\s*(?:m|ม\.?)(?!\w)/i);
  if (mLen) lengthM = Number(mLen[1]);
  return { micron: micron, widthMm: widthMm, lengthM: lengthM };
}

function recordQuotationCustomerAcceptance_(user, payload) {
  const quoteId = String((payload && payload.quoteId) || '').trim();
  const note = String((payload && payload.note) || '').trim();
  if (!quoteId) throwAppError_('INVALID_INPUT', 'ไม่พบรหัสใบเสนอราคา');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureQuotationSheets_();
    const qt = readSheetObjects_('Quotations', true).find(q => String(q.QuoteID) === quoteId);
    if (!qt) throwAppError_('NOT_FOUND', 'ไม่พบใบเสนอราคา');
    assertQuotationOwnerOrMgr_(user, qt);
    const curStage = resolveQuotationWorkflowStage_(qt);
    if (curStage === 'CANCELLED' || curStage === 'APPROVED') {
      throwAppError_('INVALID_STAGE', 'ไม่สามารถบันทึกลูกค้าตกลงในสถานะปัจจุบัน (' + curStage + ')');
    }
    const now = nowIso_();
    const revNo = Math.max(1, Number(qt.CurrentRevNo || 1));
    const qLines = readSheetObjects_('QuotationItems', true).filter(l => String(l.QuoteID) === quoteId);
    const hasBelowPolicyLine = qLines.some(l => {
      const minP = Number(l.MinPolicyPrice || 0);
      const qty = Number(l.Quantity || 0);
      const eff = qty > 0 ? ((qty * Number(l.UnitPrice || 0) - Number(l.Discount || 0)) / qty) : Number(l.UnitPrice || 0);
      return l.PolicyPass === false || String(l.PolicyPass).toUpperCase() === 'FALSE' || (minP > 0 && eff < minP - 0.001);
    });
    const isBelowMin = String(qt.PricePolicyCheckStatus || 'PASS').toUpperCase() === 'FAIL_BELOW_MIN' || hasBelowPolicyLine;

    // Anti-Bypass Guardrail #4: Silent Price Drop Alert if quoted price/kg is >5% below customer's previous price
    const priceDropWarnings = [];
    try {
      const itemMap = {};
      readCachedMasterSheet_('ItemDetails', 180).forEach(it => {
        if (it.ItemID) itemMap[String(it.ItemID)] = it;
      });
      qLines.forEach(l => {
        const it = l.ItemID ? itemMap[String(l.ItemID)] : null;
        const prevPkg = it ? Number(it.PricePerKg || 0) : 0;
        if (prevPkg <= 0) return;
        const qty = Number(l.Quantity || 0);
        const effUnit = qty > 0 ? ((qty * Number(l.UnitPrice || 0) - Number(l.Discount || 0)) / qty) : Number(l.UnitPrice || 0);
        const netKg = Number(l.NetFilmWeightKg || it.NetFilmWeightKg || 0);
        const curPkg = String(l.Unit || '').trim() === 'กก.' ? effUnit : (netKg > 0 ? (effUnit / netKg) : 0);
        if (curPkg > 0 && curPkg < prevPkg * 0.95) {
          const dropPct = (((prevPkg - curPkg) / prevPkg) * 100).toFixed(1);
          priceDropWarnings.push((l.ItemCode || l.ItemName) + ': ' + prevPkg.toFixed(2) + ' → ' + curPkg.toFixed(2) + ' ฿/กก. (-' + dropPct + '%)');
        }
      });
    } catch (_eDrop) {}

    if (!isBelowMin) {
      // Exception-Only Fast-Track: PASS price floor -> Auto-Approve immediately!
      updateRowObjectByKey_('Quotations', 'QuoteID', quoteId, {
        WorkflowStage: 'APPROVED',
        ApprovalStatus: 'APPROVED',
        ApprovedBy: 'AUTO_PRICE_POLICY',
        ApprovedAt: now,
        ApprovalNote: 'ผ่านเกณฑ์ราคาขั้นต่ำ — อนุมัติอัตโนมัติเมื่อลูกค้าตกลง (Rev.' + revNo + ')',
        CurrentRevNo: revNo,
        SentToCustomerAt: qt.SentToCustomerAt || now,
        SentToCustomerBy: qt.SentToCustomerBy || user.Username,
        CustomerAcceptedRev: revNo,
        CustomerAcceptedAt: now,
        CustomerAcceptedBy: user.Username,
        CustomerAcceptanceNote: note || ('ลูกค้าตกลงฉบับที่ ' + revNo),
        UpdatedAt: now,
        UpdatedBy: user.Username
      });
      invalidateProdCacheVersion_();
      writeAudit_(user.Username, user.RoleCode, 'QUOTATION', 'AUTO_APPROVED_ON_ACCEPT', 'Quotations', quoteId, curStage, 'ลูกค้าตกลงฉบับที่ ' + revNo + ' → ผ่านเกณฑ์ราคา อนุมัติอัตโนมัติ' + (priceDropWarnings.length ? ' [แจ้งเตือนลดราคา: ' + priceDropWarnings.join('; ') + ']' : ''));
      if (priceDropWarnings.length > 0) {
        try {
          if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendApprovalAlert === 'function') {
            JSV_NOTIFY.sendApprovalAlert({
              category: 'PRICE_DROP_WATCH',
              docNumber: qt.QuoteNumber || quoteId,
              resourceId: quoteId,
              customerName: qt.CustomerName || '',
              amount: Number(qt.GrandTotal || qt.Subtotal || 0),
              summary: '⚠️ เสนอราคาผ่านเกณฑ์ขั้นต่ำ แต่ต่ำกว่าราคาเดิมของลูกค้า >5%',
              reason: priceDropWarnings.join(' | '),
              requestedBy: user.Username
            });
          }
        } catch (_eNotifyDrop) {}
      }
      return {
        quoteId: quoteId,
        quoteNumber: qt.QuoteNumber,
        workflowStage: 'APPROVED',
        approvalStatus: 'APPROVED',
        autoApproved: true,
        priceDropAlertCount: priceDropWarnings.length,
        customerAcceptedRev: revNo
      };
    }

    // Below Price Floor -> Auto-submit straight to Manager Approval (1-click, no separate submit step)
    const reasonText = note || qt.PriceOverrideReason || 'ราคาบางรายการต่ำกว่าเกณฑ์ขั้นต่ำ — ลูกค้าตกลงแล้ว ส่งผู้จัดการอนุมัติ';
    updateRowObjectByKey_('Quotations', 'QuoteID', quoteId, {
      WorkflowStage: 'PENDING_APPROVAL',
      ApprovalStatus: 'PENDING_APPROVAL',
      PriceOverrideReason: reasonText,
      CurrentRevNo: revNo,
      SentToCustomerAt: qt.SentToCustomerAt || now,
      SentToCustomerBy: qt.SentToCustomerBy || user.Username,
      CustomerAcceptedRev: revNo,
      CustomerAcceptedAt: now,
      CustomerAcceptedBy: user.Username,
      CustomerAcceptanceNote: note || ('ลูกค้าตกลงฉบับที่ ' + revNo),
      SubmittedForApprovalAt: now,
      SubmittedForApprovalBy: user.Username,
      UpdatedAt: now,
      UpdatedBy: user.Username
    });
    const aprs = readSheetObjects_('ApprovalRequests', true);
    const pendingApr = aprs.find(a => String(a.ResourceID) === quoteId && String(a.Status || '').toUpperCase() === 'PENDING');
    if (pendingApr) {
      updateRowObjectByKey_('ApprovalRequests', 'ApprovalID', pendingApr.ApprovalID, { Reason: reasonText });
    } else {
      appendRowObject_('ApprovalRequests', {
        ApprovalID: generateUuid_('APR'),
        ResourceType: 'QUOTATION',
        ResourceID: quoteId,
        Action: 'QUOTE_MANAGER_APPROVAL',
        RequestedBy: user.Username,
        ApproverRole: 'SALES_MGR',
        Status: 'PENDING',
        Reason: reasonText,
        CreatedAt: now
      });
    }
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'QUOTATION', 'CUSTOMER_ACCEPTED_PENDING_MGR', 'Quotations', quoteId, curStage, 'ลูกค้าตกลงฉบับที่ ' + revNo + ' → ต่ำกว่าเกณฑ์ราคา ส่งผู้จัดการอนุมัติทันที');
    try {
      if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendApprovalAlert === 'function') {
        JSV_NOTIFY.sendApprovalAlert({
          category: 'QUOTATION',
          docNumber: qt.QuoteNumber || quoteId,
          resourceId: quoteId,
          customerName: qt.CustomerName || '',
          amount: Number(qt.GrandTotal || qt.Subtotal || 0),
          summary: 'Rev.' + revNo + ' · ต่ำกว่าเกณฑ์ราคาขั้นต่ำ (ต้องอนุมัติ)',
          reason: reasonText,
          requestedBy: user.Username
        });
      }
    } catch (_eNotifyMgr) {}
    return {
      quoteId: quoteId,
      quoteNumber: qt.QuoteNumber,
      workflowStage: 'PENDING_APPROVAL',
      approvalStatus: 'PENDING_APPROVAL',
      autoSubmittedApproval: true,
      customerAcceptedRev: revNo
    };
  } finally {
    lock.releaseLock();
  }
}

function submitQuotationForApproval_(user, payload) {
  const quoteId = String((payload && payload.quoteId) || '').trim();
  const note = String((payload && payload.note) || '').trim();
  if (!quoteId) throwAppError_('INVALID_INPUT', 'ไม่พบรหัสใบเสนอราคา');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureQuotationSheets_();
    const qt = readSheetObjects_('Quotations', true).find(q => String(q.QuoteID) === quoteId);
    if (!qt) throwAppError_('NOT_FOUND', 'ไม่พบใบเสนอราคา');
    assertQuotationOwnerOrMgr_(user, qt);
    const curStage = resolveQuotationWorkflowStage_(qt);
    const curRev = Math.max(1, Number(qt.CurrentRevNo || 1));
    const accRev = Number(qt.CustomerAcceptedRev || 0);
    // Strict server-side enforcement: customer must accept the CURRENT revision before entering manager approval queue
    if (curStage !== 'CUSTOMER_ACCEPTED' || accRev !== curRev) {
      throwAppError_('CUSTOMER_ACCEPTANCE_REQUIRED', 'ต้องบันทึกว่าลูกค้าตกลงใบเสนอราคาฉบับปัจจุบัน (Rev.' + curRev + ') ก่อน จึงจะส่งผู้จัดการอนุมัติได้');
    }
    const now = nowIso_();
    const reasonText = note || qt.PriceOverrideReason || (String(qt.PricePolicyCheckStatus || '') === 'FAIL_BELOW_MIN' ? 'ราคาบางรายการต่ำกว่าเกณฑ์มาตรฐาน' : 'ผ่านเกณฑ์ราคามาตรฐาน — ลูกค้าตกลงแล้ว ส่งผู้จัดการอนุมัติ');
    updateRowObjectByKey_('Quotations', 'QuoteID', quoteId, {
      WorkflowStage: 'PENDING_APPROVAL',
      ApprovalStatus: 'PENDING_APPROVAL',
      PriceOverrideReason: reasonText,
      SubmittedForApprovalAt: now,
      SubmittedForApprovalBy: user.Username,
      UpdatedAt: now,
      UpdatedBy: user.Username
    });
    const aprs = readSheetObjects_('ApprovalRequests', true);
    const pendingApr = aprs.find(a => String(a.ResourceID) === quoteId && String(a.Status || '').toUpperCase() === 'PENDING');
    if (pendingApr) {
      updateRowObjectByKey_('ApprovalRequests', 'ApprovalID', pendingApr.ApprovalID, { Reason: reasonText });
    } else {
      appendRowObject_('ApprovalRequests', {
        ApprovalID: generateUuid_('APR'),
        ResourceType: 'QUOTATION',
        ResourceID: quoteId,
        Action: 'QUOTE_MANAGER_APPROVAL',
        RequestedBy: user.Username,
        ApproverRole: 'SALES_MGR',
        Status: 'PENDING',
        Reason: reasonText,
        CreatedAt: now
      });
    }
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'QUOTATION', 'SUBMIT_FOR_APPROVAL', 'Quotations', quoteId, curStage, 'ส่งผู้จัดการอนุมัติ (Rev.' + curRev + ', ' + (qt.PricePolicyCheckStatus || 'PASS') + ')');
    try {
      if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendApprovalAlert === 'function') {
        JSV_NOTIFY.sendApprovalAlert({
          category: 'QUOTATION',
          docNumber: qt.QuoteNumber || quoteId,
          resourceId: quoteId,
          customerName: qt.CustomerName || '',
          amount: Number(qt.GrandTotal || qt.Subtotal || 0),
          summary: 'Rev.' + curRev + ' · เกณฑ์ราคา: ' + (qt.PricePolicyCheckStatus || 'PASS'),
          reason: reasonText,
          requestedBy: user.Username
        });
      }
    } catch (_) {}
    return { quoteId: quoteId, quoteNumber: qt.QuoteNumber, workflowStage: 'PENDING_APPROVAL', approvalStatus: 'PENDING_APPROVAL', currentRevNo: curRev };
  } finally {
    lock.releaseLock();
  }
}

function approveQuotation_(user, payload) {
  const quoteId = String((payload && payload.quoteId) || '').trim();
  const decision = String((payload && payload.decision) || 'APPROVED').toUpperCase();
  const remark = String((payload && payload.remark) || '').trim();
  if (!quoteId) throwAppError_('INVALID_INPUT', 'ไม่พบรหัสใบเสนอราคา');
  if (decision !== 'APPROVED' && decision !== 'REJECTED') throwAppError_('INVALID_INPUT', 'สถานะการอนุมัติไม่ถูกต้อง');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureQuotationSheets_();
    const quotes = readSheetObjects_('Quotations', true);
    const qt = quotes.find(q => String(q.QuoteID) === quoteId);
    if (!qt) throwAppError_('NOT_FOUND', 'ไม่พบใบเสนอราคา');
    const curStage = resolveQuotationWorkflowStage_(qt);
    if (curStage !== 'PENDING_APPROVAL') {
      throwAppError_('NOT_SUBMITTED_FOR_APPROVAL', 'ใบเสนอราคานี้ยังไม่ได้ส่งเข้าคิวรอผู้จัดการอนุมัติ (สถานะปัจจุบัน: ' + curStage + ')');
    }
    const now = nowIso_();
    updateRowObjectByKey_('Quotations', 'QuoteID', quoteId, {
      WorkflowStage: decision,
      ApprovalStatus: decision,
      ApprovedBy: user.Username,
      ApprovedAt: now,
      ApprovalRemark: remark,
      UpdatedAt: now,
      UpdatedBy: user.Username
    });
    const aprs = readSheetObjects_('ApprovalRequests', true);
    aprs.filter(a => String(a.ResourceID) === quoteId && String(a.Status) === 'PENDING').forEach(a => {
      updateRowObjectByKey_('ApprovalRequests', 'ApprovalID', a.ApprovalID, {
        Status: decision, DecidedBy: user.Username, DecidedAt: now, Reason: remark || a.Reason
      });
    });
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'QUOTATION', 'APPROVE_QUOTATION', 'Quotations', quoteId, curStage, decision + (remark ? ': ' + remark : ''));
    try {
      if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendApprovalDecision === 'function') {
        JSV_NOTIFY.sendApprovalDecision({
          category: 'QUOTATION',
          decision: decision,
          docNumber: qt.QuoteNumber || quoteId,
          resourceId: quoteId,
          customerName: qt.CustomerName || '',
          amount: Number(qt.GrandTotal || qt.Subtotal || 0),
          remark: remark,
          decidedBy: user.FullName || user.Username
        });
      }
    } catch (_) {}
    return { quoteId: quoteId, quoteNumber: qt.QuoteNumber, workflowStage: decision, approvalStatus: decision };
  } finally {
    lock.releaseLock();
  }
}

function syncQuotationToMaster_(user, payload) {
  const quoteId = String((payload && payload.quoteId) || '').trim();
  if (!quoteId) throwAppError_('INVALID_INPUT', 'ไม่พบรหัสใบเสนอราคา');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    ensureQuotationSheets_();
    const qt = readSheetObjects_('Quotations', true).find(q => String(q.QuoteID) === quoteId);
    if (!qt) throwAppError_('NOT_FOUND', 'ไม่พบใบเสนอราคา');
    if (String(qt.ApprovalStatus || '').toUpperCase() !== 'APPROVED') {
      throwAppError_('QUOTE_NOT_APPROVED', 'ใบเสนอราคาต้องผ่านการอนุมัติก่อนจึงจะบันทึกเข้าฐานข้อมูลลูกค้าและสินค้าได้');
    }
    const role = String(user.RoleCode || '').toUpperCase();
    if (role === 'SALES' && !matchesSalesOwner_(qt.SalesUsername, user) && !matchesSalesOwner_(qt.CreatedBy, user)) {
      throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์ดำเนินการกับใบเสนอราคาของพนักงานขายท่านอื่น');
    }

    const now = nowIso_();
    const ownerName = String(qt.SalesUsername || resolveCanonicalSalesOwnerName_(user) || user.Username).trim();
    let custId = String(qt.CustomerID || '').trim();
    let custCode = String(qt.CustomerCode || '').trim();
    let createdCustomer = null;

    if (!custId) {
      const existingCusts = readSheetObjects_('Customers', true);
      const dupCust = existingCusts.find(c => String(c.CustomerName || '').trim().toLowerCase() === String(qt.CustomerName || '').trim().toLowerCase() && c.IsActive !== false);
      if (dupCust) {
        custId = String(dupCust.CustomerID);
        custCode = String(dupCust.CustomerCode || '');
      } else {
        custId = generateUuid_('CUS');
        let maxC = 0;
        existingCusts.forEach(c => {
          const m = String(c.CustomerCode || '').match(/C-?(\d+)/i);
          if (m && Number(m[1]) > maxC) maxC = Number(m[1]);
        });
        custCode = 'C-' + String(maxC + 1).padStart(4, '0');
        appendRowObject_('Customers', {
          CustomerID: custId,
          CustomerCode: custCode,
          CustomerName: qt.CustomerName,
          ContactPerson: qt.ContactPerson || '',
          Phone: qt.CustomerPhone || '',
          Email: qt.CustomerEmail || '',
          BillingAddress: qt.CustomerAddress || '',
          ShippingAddress: qt.CustomerAddress || '',
          CreditTermDays: Number(qt.CreditDays || 0),
          AssignedSalesUsername: ownerName,
          Status: 'ACTIVE',
          IsActive: true,
          CreatedAt: now,
          CreatedBy: user.Username,
          UpdatedAt: now,
          UpdatedBy: user.Username
        });
        appendRowObject_('CustomerAssignments', {
          AssignmentID: generateUuid_('ASG'),
          CustomerID: custId,
          CustomerCode: custCode,
          SalesUsername: ownerName,
          AssignedDate: todayStr_(),
          IsActive: true,
          CreatedAt: now,
          CreatedBy: user.Username,
          UpdatedAt: now,
          UpdatedBy: user.Username
        });
        createdCustomer = { customerId: custId, customerCode: custCode, customerName: qt.CustomerName };
      }
    }

    const qLines = readSheetObjects_('QuotationItems', true).filter(l => String(l.QuoteID) === quoteId);
    const allItems = readSheetObjects_('ItemDetails', true);
    const itemBindings = (payload && payload.itemBindings && typeof payload.itemBindings === 'object') ? payload.itemBindings : {};
    const createdItems = [];
    const boundItems = [];

    qLines.forEach(l => {
      const isSup = String(l.ProductType || '').trim().toUpperCase() === 'SUPPLY' || /^SUP-/i.test(String(l.ItemCode || ''));
      if (!isSup && (!String(l.ItemID || '').trim() || String(l.IsNewItem) === 'true' || l.IsNewItem === true)) {
        const bindId = String(itemBindings[String(l.QuoteItemID || '')] || '').trim();
        if (bindId) {
          const existingIt = allItems.find(x => String(x.ItemID) === bindId);
          if (existingIt) {
            updateRowObjectByKey_('QuotationItems', 'QuoteItemID', l.QuoteItemID, {
              ItemID: existingIt.ItemID,
              ItemCode: existingIt.ItemCode,
              IsNewItem: false
            });
            boundItems.push({ itemId: existingIt.ItemID, itemCode: existingIt.ItemCode, itemName: existingIt.ItemName });
            return;
          }
        }
        const pt = String(l.ProductType || 'HAND_ROLL').trim() || 'HAND_ROLL';
        const newCode = getNextItemCodeByType_(pt, allItems);
        const newItemId = generateUuid_('ITM');
        const netKg = Number(Number(l.NetFilmWeightKg || 0).toFixed(3));
        const coreKg = Number(Number(l.CoreWeightKg || 0).toFixed(3));
        const grossKg = Number((netKg + coreKg).toFixed(3));
        const uPrice = Number(l.UnitPrice || 0);
        const pricePerKg = l.Unit === 'กก.' ? uPrice : (netKg > 0 ? Number((uPrice / netKg).toFixed(2)) : uPrice);
        const parsedSpec = parseFilmSpecFromText_((l.ItemName || '') + ' ' + (l.SpecNotes || ''));
        const coreResolved = resolveCanonicalCoreSpec_(l.CoreCode || '', coreKg, pt, newCode, '');
        const itemRec = {
          ItemID: newItemId,
          ItemCode: newCode,
          ItemName: l.ItemName,
          Specification: l.ItemName,
          WidthMm: parsedSpec.widthMm || '',
          Micron: parsedSpec.micron || '',
          LengthM: parsedSpec.lengthM || '',
          CustomerID: custId,
          CustomerCode: custCode,
          CustomerName: qt.CustomerName,
          CustomerLinkType: 'LINKED',
          ProductType: pt,
          RollsPerCarton: Number(l.RollsPerCarton || 6),
          NetFilmWeightKg: netKg,
          CoreWeightKg: coreKg,
          GrossWeightKg: grossKg,
          PricePerKg: pricePerKg,
          BoxCode: l.BoxCode || '',
          CoreCode: coreResolved.coreCode || l.CoreCode || '',
          CoreSKU: coreResolved.coreSku || '',
          ProductionNote: 'สินค้าใหม่จากใบเสนอราคา ' + (qt.QuoteNumber || quoteId) + ' · รอผลิตตรวจสเปกก่อนเปิด JOB',
          SourceSalesOwner: ownerName,
          Status: 'ACTIVE',
          IsActive: true,
          CreatedAt: now,
          CreatedBy: user.Username,
          UpdatedAt: now,
          UpdatedBy: user.Username
        };
        appendRowObject_('ItemDetails', itemRec);
        allItems.push(itemRec);
        updateRowObjectByKey_('QuotationItems', 'QuoteItemID', l.QuoteItemID, {
          ItemID: newItemId,
          ItemCode: newCode,
          IsNewItem: false
        });
        createdItems.push({ itemId: newItemId, itemCode: newCode, itemName: l.ItemName });
      }
    });

    updateRowObjectByKey_('Quotations', 'QuoteID', quoteId, {
      CustomerID: custId,
      CustomerCode: custCode,
      IsNewCustomer: false,
      SyncedToMaster: true,
      UpdatedAt: now,
      UpdatedBy: user.Username
    });

    const nextItemCodes = computeNextItemCodes_(allItems);
    writeAudit_(user.Username, user.RoleCode, 'QUOTATION', 'SYNC_TO_MASTER', 'Quotations', quoteId, '', 'สร้างลูกค้าใหม่=' + (createdCustomer ? createdCustomer.customerCode : 'ไม่มี') + ', สินค้าใหม่=' + createdItems.length + ' รายการ');
    return { quoteId: quoteId, createdCustomer: createdCustomer, createdItems: createdItems, nextItemCodes: nextItemCodes };
  } finally {
    lock.releaseLock();
  }
}

function convertQuotationToSO_(user, payload, requestId) {
  const quoteId = String((payload && payload.quoteId) || '').trim();
  if (!quoteId) throwAppError_('INVALID_INPUT', 'ไม่พบรหัสใบเสนอราคา');

  ensureQuotationSheets_(true);
  let qt = readSheetObjects_('Quotations', true).find(q => String(q.QuoteID) === quoteId);
  if (!qt) throwAppError_('NOT_FOUND', 'ไม่พบใบเสนอราคา');
  if (String(qt.ApprovalStatus || '').toUpperCase() !== 'APPROVED') {
    throwAppError_('QUOTE_NOT_APPROVED', 'ใบเสนอราคาต้องได้รับการอนุมัติก่อนจึงจะแปลงเป็นใบสั่งขาย (SO) ได้');
  }
  const role = String((user && user.RoleCode) || '').toUpperCase();
  if (role === 'SALES' && !matchesSalesOwner_(qt.SalesUsername, user) && !matchesSalesOwner_(qt.CreatedBy, user)) {
    throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์ดำเนินการกับใบเสนอราคาของพนักงานขายท่านอื่น');
  }

  // Prevent accidental duplicate conversion if an active SO already exists
  if (qt.ConvertedSOID && qt.ConvertedSONumber && !payload.forceReconvert) {
    const existingSo = readSheetObjects_('SalesOrders', true).find(s => String(s.SOID) === String(qt.ConvertedSOID));
    if (existingSo && String(existingSo.ProductionStatus || '').toUpperCase() !== 'CANCELLED' && String(existingSo.ApprovalStatus || '').toUpperCase() !== 'REJECTED') {
      return {
        soId: existingSo.SOID,
        soNumber: existingSo.SONumber,
        approvalStatus: existingSo.ApprovalStatus,
        totalAmount: Number(existingSo.TotalAmount || 0),
        alreadyConverted: true
      };
    }
  }

  // Auto-sync any new prospect customer or new film item to Master Data first
  let qLines = readSheetObjects_('QuotationItems', true).filter(l => String(l.QuoteID) === quoteId);
  if (qLines.length === 0) throwAppError_('INVALID_INPUT', 'ใบเสนอราคานี้ไม่มีรายการสินค้า');
  const needsMasterSync = !String(qt.CustomerID || '').trim() || qLines.some(l =>
    String(l.ProductType || '').toUpperCase() !== 'SUPPLY' &&
    (!String(l.ItemID || '').trim() || String(l.IsNewItem) === 'true' || l.IsNewItem === true)
  );
  let syncRes = null;
  if (needsMasterSync) {
    syncRes = syncQuotationToMaster_(user, { quoteId: quoteId, itemBindings: (payload && payload.itemBindings) || {} });
    qt = readSheetObjects_('Quotations', true).find(q => String(q.QuoteID) === quoteId) || qt;
    qLines = readSheetObjects_('QuotationItems', true).filter(l => String(l.QuoteID) === quoteId);
  }

  const custId = String(qt.CustomerID || '').trim();
  if (!custId) throwAppError_('SYNC_FAILED', 'ไม่สามารถระบุ CustomerID จากใบเสนอราคาได้');

  const deliveryDate = String(payload.deliveryDate || '').trim() || (function() {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return Utilities.formatDate(d, 'Asia/Bangkok', 'yyyy-MM-dd');
  })();

  const soLines = qLines.map(l => {
    const qty = Number(l.Quantity || 0);
    const unitPrice = Number(l.UnitPrice || 0);
    const disc = Math.max(0, Number(l.Discount || 0));
    const effectiveUnitPrice = (qty > 0 && disc > 0) ? Math.max(0, Number(((qty * unitPrice - disc) / qty).toFixed(4))) : unitPrice;
    return {
      itemId: String(l.ItemID || '').trim(),
      itemCode: String(l.ItemCode || '').trim(),
      productType: String(l.ProductType || '').trim(),
      quantity: qty,
      unit: String(l.Unit || 'ม้วน').trim(),
      unitPrice: effectiveUnitPrice,
      priceUnit: 'บาท/' + String(l.Unit || 'ม้วน').trim()
    };
  });

  const custRow = readSheetObjects_('Customers', true).find(c => String(c.CustomerID) === custId) || {};
  const qtCreator = String(qt.CreatedBy || '').trim();
  const resolvedSalesUsername = String(custRow.AssignedSalesUsername || '').trim() ||
    (qtCreator && !/^admin$/i.test(qtCreator) ? qtCreator : '') ||
    String(qt.SalesUsername || '').trim() ||
    user.Username;
  const resolvedSalesCode = String(custRow.SalesCode || user.SalesCode || '').trim();

  const soRes = createSO_(user, {
    customerId: custId,
    customerPO: String(payload.customerPO || '').trim(),
    paymentTerm: String(qt.PaymentTerm || 'CREDIT').toUpperCase() === 'CASH' ? 'CASH' : 'CREDIT',
    deliveryDate: deliveryDate,
    priceReason: String(qt.PriceOverrideReason || '').trim() || ('แปลงจากใบเสนอราคา ' + qt.QuoteNumber),
    sourceQuoteId: quoteId,
    sourceQuoteNumber: String(qt.QuoteNumber || ''),
    approvedQuotePriceBypass: true,
    salesUsername: resolvedSalesUsername,
    salesCode: resolvedSalesCode,
    lines: soLines
  }, requestId);

  const now = nowIso_();
  updateRowObjectByKey_('Quotations', 'QuoteID', quoteId, {
    ConvertedSOID: soRes.soId,
    ConvertedSONumber: soRes.soNumber,
    ConvertedAt: now,
    UpdatedAt: now,
    UpdatedBy: user.Username
  });
  invalidateSheetCache_('Quotations');
  invalidateProdCacheVersion_();
  writeAudit_(user.Username, user.RoleCode, 'QUOTATION', 'CONVERT_TO_SO', 'Quotations', quoteId, '', 'แปลง ' + qt.QuoteNumber + ' → ' + soRes.soNumber);

  return Object.assign({}, soRes, {
    quoteId: quoteId,
    quoteNumber: qt.QuoteNumber,
    syncedCustomer: syncRes && syncRes.createdCustomer ? syncRes.createdCustomer : null,
    syncedItemsCount: syncRes && Array.isArray(syncRes.createdItems) ? syncRes.createdItems.length : 0
  });
}

function updateQuotation_(user, payload) {
  const quoteId = String((payload && payload.quoteId) || '').trim();
  if (!quoteId) throwAppError_('INVALID_INPUT', 'ไม่พบรหัสใบเสนอราคาที่ต้องการแก้ไข');
  if (!String(payload.customerName || '').trim() || !Array.isArray(payload.lines) || payload.lines.length === 0) {
    throwAppError_('INVALID_INPUT', 'กรุณาระบุชื่อลูกค้าและรายการสินค้าอย่างน้อย 1 รายการ');
  }

  const tiers = getFilmPriceTiers_();
  const payTerm = String(payload.paymentTerm || 'CREDIT').toUpperCase() === 'CASH' ? 'CASH' : 'CREDIT';
  const creditDays = payTerm === 'CASH' ? 0 : Math.max(0, Number(payload.creditDays != null ? payload.creditDays : 30));
  const now = nowIso_();
  const qDate = String(payload.quoteDate || todayStr_()).slice(0, 10);
  const validUntil = String(payload.validUntil || '').slice(0, 10);

  let subtotal = 0, totalDiscount = 0, needsApproval = false;
  const warnParts = [];
  const preparedLines = payload.lines.map((ln, idx) => {
    const qty = Number(ln.quantity || 0);
    const unitPrice = Number(ln.unitPrice || 0);
    const discount = Math.max(0, Number(ln.discount || 0));
    if (!Number.isFinite(qty) || qty <= 0) throwAppError_('INVALID_QTY', 'จำนวนสินค้าต้องมากกว่า 0');
    if (!Number.isFinite(unitPrice) || unitPrice < 0) throwAppError_('INVALID_PRICE', 'ราคาต่อหน่วยต้องไม่ติดลบ');
    const unit = String(ln.unit || 'ม้วน').trim();
    const rpc = Math.max(1, Number(ln.rollsPerCarton || 6));
    const netKg = Number(Number(ln.netFilmWeightKg || 0).toFixed(3));
    const coreKg = Number(Number(ln.coreWeightKg || 0).toFixed(3));
    const boxKg = Number(Number(ln.boxWeightKg || 0).toFixed(3));
    const grossKg = Number((netKg + coreKg).toFixed(3));
    const itemProxy = {
      ItemCode: String(ln.itemCode || ''),
      ItemName: String(ln.itemName || ''),
      ProductType: String(ln.productType || 'HAND_ROLL'),
      CoreCode: String(ln.coreCode || ''),
      RollsPerCarton: rpc,
      NetFilmWeightKg: netKg,
      StandardUnit: unit
    };
    let cartons = 1;
    if (unit === 'ลัง') cartons = Math.max(1, Math.ceil(qty));
    else if (unit === 'กก.') cartons = netKg > 0 ? Math.max(1, Math.ceil((qty / netKg) / rpc)) : 1;
    else cartons = Math.max(1, Math.ceil(qty / rpc));

    const isSupplyLine = String(ln.productType || '').trim().toUpperCase() === 'SUPPLY';
    let minPrice = 0;
    let isCustomNewSupply = false;
    if (isSupplyLine) {
      let spMatch = null;
      if (ln.itemCode) {
        try {
          spMatch = getSupplyProductsList_().find(s => String(s.SupplyCode).toUpperCase() === String(ln.itemCode).trim().toUpperCase()) || null;
        } catch (eSup) {}
      }
      if (spMatch) {
        minPrice = Number(spMatch.Price1 || 0);
      } else {
        isCustomNewSupply = true;
      }
    } else {
      const pEval = computeFilmMinPrice_(itemProxy, cartons, [], tiers, unit, payTerm);
      minPrice = Number(pEval.minPricePerUnit || 0);
    }
    const effectiveUnitPrice = qty > 0 ? ((qty * unitPrice - discount) / qty) : unitPrice;
    let pass = minPrice <= 0 || effectiveUnitPrice >= minPrice;
    if (isSupplyLine && !isCustomNewSupply && minPrice > 0 && effectiveUnitPrice < minPrice) {
      const dropPct = ((minPrice - effectiveUnitPrice) / minPrice) * 100;
      if (dropPct <= 5) {
        // Hybrid Rule (<=5% below Price1): allow pass + alert Executive via Telegram
        pass = true;
        if (!Array.isArray(payload._hybridAlerts)) payload._hybridAlerts = [];
        payload._hybridAlerts.push((ln.itemCode || ln.itemName || ('รายการที่ ' + (idx + 1))) + ': เสนอ ฿' + effectiveUnitPrice.toFixed(2) + '/' + unit + ' (ต่ำกว่า Price1 ฿' + minPrice.toFixed(2) + ' อยู่ -' + dropPct.toFixed(1) + '% · ปล่อยผ่านเกณฑ์ Hybrid ≤5%)');
      } else {
        pass = false;
        needsApproval = true;
        warnParts.push((ln.itemCode || ('รายการที่ ' + (idx + 1))) + ': เสนอ ฿' + effectiveUnitPrice.toFixed(2) + '/' + unit + ' (ต่ำกว่า Price1 ฿' + minPrice.toFixed(2) + ' อยู่ -' + dropPct.toFixed(1) + '% เกิน 5% — ต้องขออนุมัติ)');
      }
    } else if (isCustomNewSupply) {
      pass = true;
      if (!Array.isArray(payload._hybridAlerts)) payload._hybridAlerts = [];
      payload._hybridAlerts.push('🆕 ซัพพลายใหม่นอกระบบ: ' + String(ln.itemName || '-') + ' · ' + qty + ' ' + unit + ' × ฿' + effectiveUnitPrice.toFixed(2));
    } else if (!pass) {
      needsApproval = true;
      warnParts.push((ln.itemCode || ('รายการที่ ' + (idx + 1))) + ': เสนอ ฿' + effectiveUnitPrice.toFixed(2) + '/' + unit + ' (ขั้นต่ำ ฿' + minPrice.toFixed(2) + ')');
    }
    const lineTotal = Number((qty * unitPrice).toFixed(2));
    subtotal += lineTotal;
    totalDiscount += discount;
    return {
      LineNo: idx + 1,
      ItemID: String(ln.itemId || '').trim(),
      ItemCode: String(ln.itemCode || '').trim(),
      ItemName: String(ln.itemName || '').trim(),
      ProductType: isSupplyLine ? 'SUPPLY' : String(ln.productType || 'HAND_ROLL').trim(),
      IsNewItem: isSupplyLine ? isCustomNewSupply : !String(ln.itemId || '').trim(),
      Quantity: qty,
      Unit: unit,
      RollsPerCarton: rpc,
      NetFilmWeightKg: netKg,
      CoreWeightKg: coreKg,
      BoxWeightKg: boxKg,
      GrossWeightKg: grossKg,
      BoxCode: String(ln.boxCode || '').trim(),
      CoreCode: String(ln.coreCode || '').trim(),
      UnitPrice: unitPrice,
      Discount: discount,
      LineTotal: lineTotal,
      MinPolicyPrice: minPrice,
      PolicyPass: pass,
      SpecNotes: String(ln.specNotes || '').trim(),
      CreatedAt: now
    };
  });

  const afterDiscount = Number(Math.max(0, subtotal - totalDiscount).toFixed(2));
  const minOrderAmt = Number(tiers.minOrderAmount || 3000);
  if (afterDiscount < minOrderAmt) {
    needsApproval = true;
    warnParts.push('ยอดหลังหักส่วนลด ฿' + afterDiscount.toFixed(2) + ' ต่ำกว่าเกณฑ์เปิดบิล ฿' + minOrderAmt.toFixed(2));
  }
  const vatAmount = Number((afterDiscount * 0.07).toFixed(2));
  const grandTotal = Number((afterDiscount + vatAmount).toFixed(2));

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    ensureQuotationSheets_();
    ensureSheetColumns_('QuotationItems', ['SpecNotes']);
    const existingQts = readSheetObjects_('Quotations', true);
    const qt = existingQts.find(q => String(q.QuoteID) === quoteId);
    if (!qt) throwAppError_('NOT_FOUND', 'ไม่พบใบเสนอราคาที่ต้องการแก้ไข');
    const prevStage = resolveQuotationWorkflowStage_(qt);
    if (prevStage === 'CANCELLED' || prevStage === 'APPROVED') {
      throwAppError_('FORBIDDEN', 'ใบเสนอราคาที่อนุมัติหรือยกเลิกแล้วไม่สามารถแก้ไขได้');
    }
    assertQuotationOwnerOrMgr_(user, qt);

    const oldLines = readSheetObjects_('QuotationItems', true)
      .filter(l => String(l.QuoteID) === quoteId)
      .sort((a, b) => Number(a.LineNo || 0) - Number(b.LineNo || 0));

    // Detect whether commercial terms (price, qty, discount, items, paymentTerm, creditDays, validUntil, remarks) changed
    const normLinesSig = (arr) => JSON.stringify(arr.map(l => ({
      code: String(l.ItemCode || ''),
      name: String(l.ItemName || ''),
      qty: Number(l.Quantity || 0),
      unit: String(l.Unit || 'ม้วน'),
      price: Number(l.UnitPrice || 0),
      disc: Number(l.Discount || 0),
      spec: String(l.SpecNotes || '')
    })));
    const commercialChanged =
      String(qt.PaymentTerm || 'CREDIT').toUpperCase() !== payTerm ||
      Number(qt.CreditDays || 0) !== creditDays ||
      String(qt.ValidUntil || '').slice(0, 10) !== validUntil ||
      String(qt.RemarksText || '').trim() !== String(payload.remarksText || '').trim() ||
      normLinesSig(oldLines) !== normLinesSig(preparedLines);

    let revHistory = [];
    try { if (qt.RevisionHistoryJson) revHistory = JSON.parse(String(qt.RevisionHistoryJson)); } catch (eH) { revHistory = []; }
    if (!Array.isArray(revHistory)) revHistory = [];

    let nextRevNo = Math.max(1, Number(qt.CurrentRevNo || 1));
    let nextStage = prevStage;
    let nextAccRev = Number(qt.CustomerAcceptedRev || 0);
    let nextAccAt = qt.CustomerAcceptedAt || '';
    let nextAccBy = qt.CustomerAcceptedBy || '';
    let nextAccNote = qt.CustomerAcceptanceNote || '';
    let nextSubAt = qt.SubmittedForApprovalAt || '';
    let nextSubBy = qt.SubmittedForApprovalBy || '';
    let requiredReconfirm = false;

    // Item 5: If price/qty/terms edited after customer acceptance (or after submission/rejection), archive previous revision and require customer re-acceptance before submitting to manager
    if (commercialChanged && ['CUSTOMER_ACCEPTED', 'PENDING_APPROVAL', 'REJECTED'].includes(prevStage)) {
      revHistory.push({
        revNo: nextRevNo,
        archivedAt: now,
        archivedBy: user.Username,
        previousStage: prevStage,
        customerAcceptedAt: qt.CustomerAcceptedAt || '',
        customerAcceptanceNote: qt.CustomerAcceptanceNote || '',
        paymentTerm: qt.PaymentTerm || 'CREDIT',
        creditDays: Number(qt.CreditDays || 0),
        subtotal: Number(qt.Subtotal || 0),
        totalDiscount: Number(qt.TotalDiscount || 0),
        afterDiscount: Number(qt.AfterDiscount || 0),
        grandTotal: Number(qt.GrandTotal || 0),
        pricePolicyStatus: qt.PricePolicyCheckStatus || 'PASS',
        remarksText: qt.RemarksText || '',
        lines: oldLines.map(l => ({
          itemCode: l.ItemCode || '',
          itemName: l.ItemName || '',
          qty: Number(l.Quantity || 0),
          unit: l.Unit || 'ม้วน',
          unitPrice: Number(l.UnitPrice || 0),
          discount: Number(l.Discount || 0),
          lineTotal: Number(l.LineTotal || 0)
        }))
      });
      nextRevNo = nextRevNo + 1;
      nextStage = 'DRAFT';
      nextAccRev = 0;
      nextAccAt = '';
      nextAccBy = '';
      nextAccNote = '';
      nextSubAt = '';
      nextSubBy = '';
      requiredReconfirm = true;
    } else if (prevStage === 'REJECTED') {
      nextStage = 'DRAFT';
    }

    const custId = String(payload.customerId || '').trim();
    const isNewCust = !custId;
    const overrideReason = String(payload.priceReason || '').trim() || warnParts.join(' | ');

    updateRowObjectByKey_('Quotations', 'QuoteID', quoteId, {
      QuoteDate: qDate,
      ValidUntil: validUntil,
      CustomerID: custId,
      CustomerCode: String(payload.customerCode || '').trim(),
      CustomerName: String(payload.customerName || '').trim(),
      CustomerAddress: String(payload.customerAddress || '').trim(),
      CustomerPhone: String(payload.customerPhone || '').trim(),
      ContactPerson: String(payload.contactPerson || '').trim(),
      CustomerEmail: String(payload.customerEmail || '').trim(),
      IsNewCustomer: isNewCust,
      PaymentTerm: payTerm,
      CreditDays: creditDays,
      Subtotal: Number(subtotal.toFixed(2)),
      TotalDiscount: Number(totalDiscount.toFixed(2)),
      AfterDiscount: afterDiscount,
      VatAmount: vatAmount,
      GrandTotal: grandTotal,
      PricePolicyCheckStatus: needsApproval ? 'FAIL_BELOW_MIN' : 'PASS',
      PriceOverrideReason: overrideReason,
      WorkflowStage: nextStage,
      ApprovalStatus: nextStage,
      CurrentRevNo: nextRevNo,
      CustomerAcceptedRev: nextAccRev,
      CustomerAcceptedAt: nextAccAt,
      CustomerAcceptedBy: nextAccBy,
      CustomerAcceptanceNote: nextAccNote,
      SubmittedForApprovalAt: nextSubAt,
      SubmittedForApprovalBy: nextSubBy,
      RevisionHistoryJson: JSON.stringify(revHistory),
      ApprovedBy: '',
      ApprovedAt: '',
      RemarksText: String(payload.remarksText || '').trim(),
      SalesFullName: String(payload.salesFullName || qt.SalesFullName || '').trim(),
      SalesPhone: String(payload.salesPhone || '').trim(),
      SalesEmail: String(payload.salesEmail || '').trim(),
      SalesPosition: String(payload.salesPosition || qt.SalesPosition || 'Sales Executive').trim(),
      SyncedToMaster: !isNewCust && preparedLines.every(l => !l.IsNewItem),
      UpdatedAt: now,
      UpdatedBy: user.Username
    });

    // Replace QuotationItems rows for this QuoteID cleanly (1-column key scan, delete bottom-up, batch-append)
    const wsQI = getDb_().getSheetByName('QuotationItems');
    if (wsQI && wsQI.getLastRow() >= 2 && wsQI.getLastColumn() >= 1) {
      const qiHeaders = wsQI.getRange(1, 1, 1, wsQI.getLastColumn()).getValues()[0].map(h => String(h || '').trim());
      const qidCol = qiHeaders.indexOf('QuoteID');
      if (qidCol >= 0) {
        const qidVals = wsQI.getRange(2, qidCol + 1, wsQI.getLastRow() - 1, 1).getValues();
        for (let r = qidVals.length - 1; r >= 0; r--) {
          if (String(qidVals[r][0]) === quoteId) wsQI.deleteRow(r + 2);
        }
      }
      delete _REQ_SHEET_CACHE_['QuotationItems'];
    }
    const itemRows = preparedLines.map(l => Object.assign({
      QuoteItemID: generateUuid_('QTI'),
      QuoteID: quoteId,
      QuoteNumber: qt.QuoteNumber
    }, l));
    appendRowObjects_('QuotationItems', itemRows);

    // If revision reset to DRAFT, supersede any previously open manager approval request
    if (requiredReconfirm) {
      readSheetObjects_('ApprovalRequests', true)
        .filter(a => String(a.ResourceID) === quoteId && String(a.Status || '').toUpperCase() === 'PENDING')
        .forEach(a => updateRowObjectByKey_('ApprovalRequests', 'ApprovalID', a.ApprovalID, {
          Status: 'SUPERSEDED', DecidedBy: user.Username, DecidedAt: now, Reason: 'แก้ไขใบเสนอราคาเป็นฉบับที่ ' + nextRevNo + ' — รอลูกค้ายืนยันใหม่'
        }));
    }

    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'QUOTATION', 'UPDATE_QUOTATION', 'Quotations', quoteId, prevStage, 'แก้ไขใบเสนอราคา ' + qt.QuoteNumber + ' (Rev.' + nextRevNo + ', ' + nextStage + ')');
    return { quoteId: quoteId, quoteNumber: qt.QuoteNumber, workflowStage: nextStage, approvalStatus: nextStage, currentRevNo: nextRevNo, requiredCustomerReconfirm: requiredReconfirm, grandTotal: grandTotal };
  } finally {
    lock.releaseLock();
  }
}

function cancelQuotation_(user, payload) {
  const quoteId = String((payload && payload.quoteId) || '').trim();
  const reason = String((payload && payload.reason) || '').trim();
  if (!quoteId) throwAppError_('INVALID_INPUT', 'ไม่พบรหัสใบเสนอราคาที่ต้องการยกเลิก');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureQuotationSheets_();
    const existingQts = readSheetObjects_('Quotations', true);
    const qt = existingQts.find(q => String(q.QuoteID) === quoteId);
    if (!qt) throwAppError_('NOT_FOUND', 'ไม่พบใบเสนอราคาที่ต้องการยกเลิก');
    const role = String(user.RoleCode || '').toUpperCase();
    if (role === 'SALES' && !matchesSalesOwner_(qt.SalesUsername, user) && !matchesSalesOwner_(qt.CreatedBy, user)) {
      throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์ยกเลิกใบเสนอราคาของพนักงานขายท่านอื่น');
    }
    if (String(qt.ApprovalStatus || '').toUpperCase() === 'CANCELLED') {
      return { quoteId: quoteId, quoteNumber: qt.QuoteNumber, approvalStatus: 'CANCELLED', alreadyCancelled: true };
    }
    const now = nowIso_();
    updateRowObjectByKey_('Quotations', 'QuoteID', quoteId, {
      WorkflowStage: 'CANCELLED',
      ApprovalStatus: 'CANCELLED',
      ApprovalRemark: reason || 'ยกเลิกโดย ' + (user.FullName || user.Username),
      UpdatedAt: now,
      UpdatedBy: user.Username
    });
    // Cancel any pending ApprovalRequest for this quotation
    readSheetObjects_('ApprovalRequests', true)
      .filter(a => String(a.ResourceID) === quoteId && String(a.Status) === 'PENDING')
      .forEach(a => {
        updateRowObjectByKey_('ApprovalRequests', 'ApprovalID', a.ApprovalID, {
          Status: 'CANCELLED',
          DecidedBy: user.Username,
          DecidedAt: now,
          Reason: reason || 'ยกเลิกใบเสนอราคา'
        });
      });
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'QUOTATION', 'CANCEL_QUOTATION', 'Quotations', quoteId, qt.ApprovalStatus, 'ยกเลิกใบเสนอราคา ' + qt.QuoteNumber + (reason ? ' — ' + reason : ''));
    return { quoteId: quoteId, quoteNumber: qt.QuoteNumber, approvalStatus: 'CANCELLED' };
  } finally {
    lock.releaseLock();
  }
}

function deleteQuotation_(user, payload) {
  const quoteId = String((payload && payload.quoteId) || '').trim();
  if (!quoteId) throwAppError_('INVALID_INPUT', 'ไม่พบรหัสใบเสนอราคาที่ต้องการลบ');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureQuotationSheets_();
    const existingQts = readSheetObjects_('Quotations', true);
    const qt = existingQts.find(q => String(q.QuoteID) === quoteId);
    if (!qt) throwAppError_('NOT_FOUND', 'ไม่พบใบเสนอราคาที่ต้องการลบ');
    const role = String(user.RoleCode || '').toUpperCase();
    if (role === 'SALES' && !matchesSalesOwner_(qt.SalesUsername, user) && !matchesSalesOwner_(qt.CreatedBy, user)) {
      throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์ลบใบเสนอราคาของพนักงานขายท่านอื่น');
    }

    const ss = getDb_();
    // Delete QuotationItems rows (1-column key scan, bottom-up)
    const wsQI = ss.getSheetByName('QuotationItems');
    if (wsQI && wsQI.getLastRow() >= 2 && wsQI.getLastColumn() >= 1) {
      const qiHdr = wsQI.getRange(1, 1, 1, wsQI.getLastColumn()).getValues()[0].map(h => String(h || '').trim());
      const qiCol = qiHdr.indexOf('QuoteID');
      if (qiCol >= 0) {
        const vals = wsQI.getRange(2, qiCol + 1, wsQI.getLastRow() - 1, 1).getValues();
        for (let r = vals.length - 1; r >= 0; r--) {
          if (String(vals[r][0]) === quoteId) wsQI.deleteRow(r + 2);
        }
      }
      delete _REQ_SHEET_CACHE_['QuotationItems'];
    }
    // Delete Quotations row (1-column key scan, bottom-up)
    const wsQ = ss.getSheetByName('Quotations');
    if (wsQ && wsQ.getLastRow() >= 2 && wsQ.getLastColumn() >= 1) {
      const qHdr = wsQ.getRange(1, 1, 1, wsQ.getLastColumn()).getValues()[0].map(h => String(h || '').trim());
      const qCol = qHdr.indexOf('QuoteID');
      if (qCol >= 0) {
        const vals = wsQ.getRange(2, qCol + 1, wsQ.getLastRow() - 1, 1).getValues();
        for (let r = vals.length - 1; r >= 0; r--) {
          if (String(vals[r][0]) === quoteId) wsQ.deleteRow(r + 2);
        }
      }
      delete _REQ_SHEET_CACHE_['Quotations'];
    }
    // Cancel any pending ApprovalRequest for this quotation
    readSheetObjects_('ApprovalRequests', true)
      .filter(a => String(a.ResourceID) === quoteId && String(a.Status) === 'PENDING')
      .forEach(a => {
        updateRowObjectByKey_('ApprovalRequests', 'ApprovalID', a.ApprovalID, {
          Status: 'CANCELLED',
          DecidedBy: user.Username,
          DecidedAt: nowIso_(),
          Reason: 'ลบใบเสนอราคา'
        });
      });

    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'QUOTATION', 'DELETE_QUOTATION', 'Quotations', quoteId, qt.ApprovalStatus, 'ลบใบเสนอราคา ' + qt.QuoteNumber);
    return { quoteId: quoteId, quoteNumber: qt.QuoteNumber, deleted: true };
  } finally {
    lock.releaseLock();
  }
}

function getSalesSignatureProfile_(user) {
  const users = readCachedMasterSheet_('Users', 300);
  const u = users.find(x => String(x.UserID) === String(user.UserID) || String(x.Username || '').toLowerCase() === String(user.Username || '').toLowerCase()) || user;
  return {
    lineIdText: String(u.LineIdText || ''),
    lineQrDataUrl: String(u.LineQrDataUrl || ''),
    signatureDataUrl: String(u.SignatureDataUrl || ''),
    salesPhoneDefault: String(u.SalesPhoneDefault || ''),
    salesEmailDefault: String(u.SalesEmailDefault || u.Email || '').trim(),
    companyLogoDataUri: getCompanyLogoDataUri_()
  };
}

function saveSalesSignatureProfile_(user, payload) {
  const lineIdText = String((payload && payload.lineIdText) || '').trim().slice(0, 100);
  const lineQrDataUrl = String((payload && payload.lineQrDataUrl) || '').trim();
  const signatureDataUrl = String((payload && payload.signatureDataUrl) || '').trim();
  const salesPhoneDefault = String((payload && payload.salesPhoneDefault) || '').trim().slice(0, 50);
  const salesEmailDefault = String((payload && payload.salesEmailDefault) || '').trim().slice(0, 120);

  if (lineQrDataUrl.length > 48000) throwAppError_('IMAGE_TOO_LARGE', 'ขนาดรูป Line QR ใหญ่เกินกำหนด กรุณาเลือกไฟล์รูปที่เล็กลง');
  if (signatureDataUrl.length > 48000) throwAppError_('IMAGE_TOO_LARGE', 'ขนาดรูปลายเซ็นใหญ่เกินกำหนด กรุณาเลือกไฟล์รูปที่เล็กลง');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureSheetColumns_('Users', ['LineIdText', 'LineQrDataUrl', 'SignatureDataUrl', 'SalesPhoneDefault', 'SalesEmailDefault']);
    const patch = {
      LineIdText: lineIdText,
      LineQrDataUrl: lineQrDataUrl,
      SignatureDataUrl: signatureDataUrl,
      SalesPhoneDefault: salesPhoneDefault,
      SalesEmailDefault: salesEmailDefault
    };
    const updated = updateRowObjectByKey_('Users', 'UserID', user.UserID, patch);
    if (!updated) {
      updateRowObjectByKey_('Users', 'Username', user.Username, patch);
    }
    invalidateSheetCache_('Users');
    return {
      lineIdText: lineIdText,
      lineQrDataUrl: lineQrDataUrl,
      signatureDataUrl: signatureDataUrl,
      salesPhoneDefault: salesPhoneDefault,
      salesEmailDefault: salesEmailDefault
    };
  } finally {
    lock.releaseLock();
  }
}

function getOrCreateDriveSubfolder_(parentFolder, name) {
  const it = parentFolder.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return parentFolder.createFolder(name);
}

function getOrCreateJsvPdfRootFolder_() {
  const props = PropertiesService.getScriptProperties();
  const savedId = String(props.getProperty('JSV_PDF_ROOT_FOLDER_ID') || '').trim();
  if (savedId) {
    try {
      const f = DriveApp.getFolderById(savedId);
      if (f && !f.isTrashed()) return f;
    } catch (e) {}
  }
  const it = DriveApp.getFoldersByName('JSV_System_PDFs');
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder('JSV_System_PDFs');
  try { props.setProperty('JSV_PDF_ROOT_FOLDER_ID', folder.getId()); } catch (e) {}
  return folder;
}

function saveDocumentPdfToDrive_(user, payload) {
  const docTypeRaw = String((payload && payload.docType) || 'General').trim();
  const docNoRaw = String((payload && payload.docNo) || ('DOC-' + Date.now())).trim();
  const htmlRaw = String((payload && payload.htmlContent) || '').trim();
  if (!htmlRaw) throwAppError_('INVALID_INPUT', 'ไม่พบเนื้อหาเอกสารสำหรับสร้าง PDF');

  const folderMap = {
    Quotations: 'Quotations',
    PriceSheets: 'PriceSheets',
    SampleRequests: 'SampleRequests',
    ProductionJobs: 'ProductionJobs',
    DailyResinRequests: 'DailyResinRequests',
    WarehouseTransfers: 'WarehouseTransfers'
  };
  const categoryFolder = folderMap[docTypeRaw] || 'General';
  const safeDocNo = docNoRaw.replace(/[^a-zA-Z0-9ก-๙_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'Document';
  const tz = APP_CONFIG.TIMEZONE || 'Asia/Bangkok';
  const ym = Utilities.formatDate(new Date(), tz, 'yyyy-MM');
  const ts = Utilities.formatDate(new Date(), tz, 'yyyyMMdd_HHmmss');
  const pdfFileName = safeDocNo + '_' + ts + '.pdf';

  // Strip interactive buttons/scripts before PDF conversion
  let cleanHtml = htmlRaw
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<div class="no-print"[\s\S]*?<\/div>/gi, '');

  const pdfBlob = Utilities.newBlob(cleanHtml, 'text/html', safeDocNo + '.html')
    .getAs('application/pdf')
    .setName(pdfFileName);

  const rootFolder = getOrCreateJsvPdfRootFolder_();
  const ymFolder = getOrCreateDriveSubfolder_(rootFolder, ym);
  const catFolder = getOrCreateDriveSubfolder_(ymFolder, categoryFolder);
  const createdFile = catFolder.createFile(pdfBlob);

  try {
    writeAuditLog_(user, 'ARCHIVE_PDF', categoryFolder, safeDocNo, {
      fileId: createdFile.getId(),
      fileName: pdfFileName,
      folderPath: 'JSV_System_PDFs/' + ym + '/' + categoryFolder
    });
  } catch (ignoreAudit) {}

  return {
    fileId: createdFile.getId(),
    fileName: pdfFileName,
    fileUrl: createdFile.getUrl(),
    folderUrl: catFolder.getUrl(),
    folderPath: 'JSV_System_PDFs/' + ym + '/' + categoryFolder
  };
}

function getCompanyLogoDataUri_() {
  return 'https://i.ibb.co/zhCpP59z/JSV.jpg';
}


// ============================================================================
// [ZONE V8.33: FLEXIBLE PRINT TEMPLATES (4 DOCS) & SUPPLY PRODUCTS (JSV 2569)]
// ============================================================================

const DEFAULT_PRINT_TEMPLATES_ = {
  JOB: {
    paperSize: 'A5',
    docCode: 'FM-PROD-JOB-01',
    headerTitle: 'ใบสั่งผลิต (PRODUCTION JOB ORDER)',
    fontSizePx: 10.5,
    showQr: true,
    showBarcode: true,
    showRouteBanner: true,
    showNote: true,
    showSignatures: true,
    footerNote: ''
  },
  LABEL: {
    paperSize: '100x75mm',
    docCode: 'JSV-LABEL',
    headerTitle: 'JSV INTERPRODUCTS • JUMBO / PRODUCT LABEL',
    fontSizePx: 12.5,
    showQr: true,
    showBarcode: true,
    showCustomer: true,
    showSpec: true,
    showDateBE: true,
    footerNote: ''
  },
  PALLET: {
    paperSize: 'A5',
    docCode: 'FM-PROD-PLT-01',
    headerTitle: 'ใบชี้บ่งพาเลทสินค้าสำเร็จรูป (PALLET TAG)',
    fontSizePx: 12.5,
    showQr: true,
    showCustomer: true,
    showJobSo: true,
    showRollBreakdown: true,
    showSignatures: true,
    footerNote: ''
  },
  TRANSFER: {
    paperSize: 'A4',
    docCode: 'FM-PROD-TRF-01',
    headerTitle: 'ใบส่งมอบสินค้าสำเร็จรูปเข้าคลัง WH-03 (WAREHOUSE TRANSFER)',
    fontSizePx: 12.5,
    showSkuCol: true,
    showLotCol: true,
    showSignatures: true,
    footerNote: ''
  }
};

function mergePrintTemplates_(saved) {
  const out = {};
  Object.keys(DEFAULT_PRINT_TEMPLATES_).forEach(k => {
    out[k] = Object.assign({}, DEFAULT_PRINT_TEMPLATES_[k], (saved && saved[k] && typeof saved[k] === 'object') ? saved[k] : {});
  });
  return out;
}

function getPrintTemplateSettings_() {
  try {
    const raw = PropertiesService.getScriptProperties().getProperty('PRINT_TEMPLATE_CONFIG_JSON');
    if (raw) return mergePrintTemplates_(JSON.parse(raw));
  } catch (e) {}
  return mergePrintTemplates_(null);
}

function savePrintTemplateSettings_(user, payload) {
  const merged = mergePrintTemplates_(payload && payload.templates ? payload.templates : payload);
  PropertiesService.getScriptProperties().setProperty('PRINT_TEMPLATE_CONFIG_JSON', JSON.stringify(merged));
  invalidateProdCacheVersion_();
  try { writeAudit_(user.Username, user.RoleCode, 'PRINT_TEMPLATE', 'UPDATE', 'ScriptProperties', 'PRINT_TEMPLATE_CONFIG_JSON', '', 'อัปเดตรูปแบบเอกสารพิมพ์ยืดหยุ่น 4 เอกสาร'); } catch (e) {}
  return { templates: merged };
}

const SUPPLY_PRODUCTS_HEADERS_ = [
  'SupplyCode', 'Category', 'ItemName', 'Unit', 'Price1', 'Price2', 'Status', 'Notes', 'UpdatedAt', 'UpdatedBy', 'PackInfo'
];

const DEFAULT_SUPPLY_PRODUCTS_2569_ = [["SUP-001", "สายรัด / PET / คอมโพสิต", "สายรัดสีดำ 12 ,15 มม. x 7 กก. เกรด A", "ม้วน", 269.0, 325.0, ""], ["SUP-002", "สายรัด / PET / คอมโพสิต", "สายรัดสีแดง 12 ,15 มม. x 7 กก. เกรด A", "ม้วน", 319.0, 386.0, ""], ["SUP-003", "สายรัด / PET / คอมโพสิต", "สายรัดสีเขียว 12 ,15 มม. x 7 กก. เกรด A", "ม้วน", 319.0, 386.0, ""], ["SUP-004", "สายรัด / PET / คอมโพสิต", "สายรัดสีน้ำเงิน 12 ,15 มม. x 7 กก. เกรด A", "ม้วน", 319.0, 386.0, ""], ["SUP-005", "สายรัด / PET / คอมโพสิต", "สายรัดสีเหลือง 12 ,15 มม. x 7 กก. เกรด A", "ม้วน", 353.0, 426.0, ""], ["SUP-006", "สายรัด / PET / คอมโพสิต", "สายรัดสีขาว 12 ,15 มม. x 7 กก. เกรด A", "ม้วน", 370.0, 447.0, ""], ["SUP-007", "สายรัด / PET / คอมโพสิต", "สายรัดสีดำ 12 ,15 มม. x 8 กก. เกรด AB", "ม้วน", 278.0, 336.0, ""], ["SUP-008", "สายรัด / PET / คอมโพสิต", "สายรัดสีแดง 12 ,15 มม. x 8 กก. เกรด AB", "ม้วน", 326.0, 394.0, ""], ["SUP-009", "สายรัด / PET / คอมโพสิต", "สายรัดสีเขียว 12 ,15 มม. x 8 กก. เกรด AB", "ม้วน", 326.0, 394.0, ""], ["SUP-010", "สายรัด / PET / คอมโพสิต", "สายรัดสีน้ำเงิน 12 ,15 มม. x 8 กก. เกรด AB", "ม้วน", 326.0, 394.0, ""], ["SUP-011", "สายรัด / PET / คอมโพสิต", "สายรัดสีเหลือง 12 ,15 มม. x 8 กก. เกรด AB", "ม้วน", 346.0, 418.0, ""], ["SUP-012", "สายรัด / PET / คอมโพสิต", "สายรัดสีขาว 12 ,15 มม. x 8 กก. เกรด AB", "ม้วน", 403.0, 487.0, ""], ["SUP-013", "สายรัด / PET / คอมโพสิต", "สายยรัดพลาสติกใส 12MM x 1800M x 0.60-0.65MM.", "ม้วน", 764.0, 1132.0, ""], ["SUP-014", "สายรัด / PET / คอมโพสิต", "สายรัด PET 16MM. x 1.0MM. x 20KG. สีเขียวใส - ลาย", "ม้วน", 870.0, 1200.0, ""], ["SUP-015", "สายรัด / PET / คอมโพสิต", "สายรัด PET 19MM. x 1.0MM. x 20KG. สีเขียวใส - ลาย", "ม้วน", 870.0, 1200.0, ""], ["SUP-016", "สายรัด / PET / คอมโพสิต", "สายรัด PET 25MM. x 1.0MM. x 20KG. สีเขียวใส - ลาย", "ม้วน", 870.0, 1200.0, ""], ["SUP-017", "สายรัด / PET / คอมโพสิต", "สายรัด PET 16MM. x 1.0MM. x 20KG. สีเขียว - เรียบ", "ม้วน", 870.0, 1200.0, ""], ["SUP-018", "สายรัด / PET / คอมโพสิต", "สายรัด PET 19MM. x 1.0MM. x 20KG. สีเขียว - เรียบ", "ม้วน", 870.0, 1200.0, ""], ["SUP-019", "สายรัด / PET / คอมโพสิต", "สายรัด PET 25MM. x 1.0MM. x 20KG. สีเขียว - เรียบ", "ม้วน", 870.0, 1200.0, ""], ["SUP-020", "สายรัด / PET / คอมโพสิต", "สายรัด PET 16MM. x 1.0MM. x 20KG. สีดำ - ลาย", "ม้วน", 812.0, 1120.0, ""], ["SUP-021", "สายรัด / PET / คอมโพสิต", "สายรัด PET 19MM. x 1.0MM. x 20KG. สีดำ - ลาย", "ม้วน", 812.0, 1120.0, ""], ["SUP-022", "สายรัด / PET / คอมโพสิต", "สายรัด PET 25MM. x 1.0MM. x 20KG. สีดำ - ลาย", "ม้วน", 812.0, 1120.0, ""], ["SUP-023", "สายรัด / PET / คอมโพสิต", "สายรัด PET 16MM. x 1.0MM. x 20KG. สีดำ - เรียบ", "ม้วน", 812.0, 1120.0, ""], ["SUP-024", "สายรัด / PET / คอมโพสิต", "สายรัด PET 19MM. x 1.0MM. x 20KG. สีดำ - เรียบ", "ม้วน", 812.0, 1120.0, ""], ["SUP-025", "สายรัด / PET / คอมโพสิต", "สายรัด PET 25MM. x 1.0MM. x 20KG. สีดำ - เรียบ", "ม้วน", 812.0, 1120.0, ""], ["SUP-026", "สายรัด / PET / คอมโพสิต", "สายรัด PET 16MM. x 1.0MM. x 20KG. สีเทา - ลาย", "ม้วน", 812.0, 1120.0, ""], ["SUP-027", "สายรัด / PET / คอมโพสิต", "สายรัด PET 16MM. x 1.0MM. x 20KG. สีเทา - เรียบ", "ม้วน", 812.0, 1120.0, ""], ["SUP-028", "สายรัด / PET / คอมโพสิต", "สายรัดคอมโพสิต 16MM. x 850M (2 ม้วน/ลัง)", "ม้วน", 1813.0, 2175.0, "2 ม้วน/ลัง"], ["SUP-029", "สายรัด / PET / คอมโพสิต", "สายรัดคอมโพสิต 19MM. x 500M (2 ม้วน/ลัง)", "ม้วน", 1625.0, 1950.0, "2 ม้วน/ลัง"], ["SUP-030", "สายรัด / PET / คอมโพสิต", "สายรัดคอมโพสิต 25MM. x 500M (2 ม้วน/ลัง)", "ม้วน", 1813.0, 2175.0, "2 ม้วน/ลัง"], ["SUP-031", "สายรัด / PET / คอมโพสิต", "สายรัดคอมโพสิต 32MM. x 210M (2 ม้วน/ลัง)", "ม้วน", 1688.0, 2025.0, "2 ม้วน/ลัง"], ["SUP-032", "สายรัด / PET / คอมโพสิต", "ห่วงเหล็กล็อคสายรัดคอมโพสิต 16MM. (1000 ชิ้น/ลัง)", "ม้วน", 1500.0, 1800.0, "1000 ชิ้น/ลัง"], ["SUP-033", "สายรัด / PET / คอมโพสิต", "ห่วงเหล็กล็อคสายรัดคอมโพสิต 19MM. (1000 ชิ้น/ลัง)", "ม้วน", 1500.0, 1800.0, "1000 ชิ้น/ลัง"], ["SUP-034", "สายรัด / PET / คอมโพสิต", "ห่วงเหล็กล็อคสายรัดคอมโพสิต 25MM. (500 ชิ้น/ลัง)", "ม้วน", 1625.0, 1950.0, "500 ชิ้น/ลัง"], ["SUP-035", "สายรัด / PET / คอมโพสิต", "ห่วงเหล็กล็อคสายรัดคอมโพสิต 32MM. (250 ชิ้น/ลัง)", "ม้วน", 1750.0, 2100.0, "250 ชิ้น/ลัง"], ["SUP-036", "สายรัด / PET / คอมโพสิต", "กิ๊บเหล็กแบบสวม 1 กก. /แพ็ค (กระสอบละ 25 กก.)", "แพ็ค", 60.0, 72.0, ""], ["SUP-037", "สายรัด / PET / คอมโพสิต", "กิ๊บพลาสติก M5 บรรจุ 5 กก./ลัง (จำหน่ายยกลัง 5 กก./ลัง)", "ลัง", 1156.0, 1388.0, "จำหน่ายยกลัง 5 กก./ลัง"], ["SUP-038", "สายรัด / PET / คอมโพสิต", "สายรัดสีดำไฮเดน 15มม. x 4.5 กก. /มัด", "มัด", 203.0, 243.0, ""], ["SUP-039", "ถุงขยะ & พลาสติก PVC", "ถุงขยะสีดำ ทุกไซส์", "กก.", 36.0, 41.0, ""], ["SUP-040", "ถุงขยะ & พลาสติก PVC", "ถุงขยะสีชา ทุกไซส์", "กก.", 48.0, 53.0, ""], ["SUP-041", "ถุงขยะ & พลาสติก PVC", "ถุงขยะสีแดง ทุกไซส์", "กก.", 48.0, 53.0, ""], ["SUP-042", "ถุงขยะ & พลาสติก PVC", "ถุงขยะสีเขียว ทุกไซส์", "กก.", 48.0, 53.0, ""], ["SUP-043", "ถุงขยะ & พลาสติก PVC", "ถุงขยะสีเหลือง ทุกไซส์", "กก.", 48.0, 53.0, ""], ["SUP-044", "ถุงขยะ & พลาสติก PVC", "พลาสติกใส PVC 54\" x 0.020MM. x 40Y TWIN RED", "ม้วน", 184.0, 254.0, "10 ม้วน/มัด"], ["SUP-045", "ถุงขยะ & พลาสติก PVC", "พลาสติกใส PVC 72\" x 0.020MM. x 40Y TWIN RED", "ม้วน", 334.0, 460.0, "10 ม้วน/มัด"], ["SUP-046", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใส , เทปน้ำตาล 48 MM x 45 Y", "ม้วน", 7.67, 9.59, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-047", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใส , เทปน้ำตาล 48 MM x 100 Y", "ม้วน", 13.08, 16.35, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-048", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใส , เทปน้ำตาล 48 MM x 45 Y", "ม้วน", 7.85, 9.81, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-049", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใส , เทปน้ำตาล 48 MM x 100 Y", "ม้วน", 13.44, 16.8, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-050", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใส , เทปน้ำตาล 48 MM x 45 Y", "ม้วน", 8.38, 10.47, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-051", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใส , เทปน้ำตาล 48 MM x 100 Y", "ม้วน", 14.82, 18.53, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-052", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใส , เทปน้ำตาล 48 MM x 45 Y", "ม้วน", 9.05, 11.31, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-053", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใส , เทปน้ำตาล 48 MM x 100 Y", "ม้วน", 16.32, 20.4, "60 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-054", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใส , เทปน้ำตาล 48 MM x 45 Y", "ม้วน", 13.68, 17.1, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-055", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใส , เทปน้ำตาล 48 MM x 100 Y", "ม้วน", 30.0, 37.5, "60 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-056", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใส , เทปน้ำตาล 48 MM x 45 Y", "ม้วน", 16.8, 21.0, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-057", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใส , เทปน้ำตาล 48 MM x 100 Y", "ม้วน", 33.6, 42.0, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-058", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใสแกนเล็ก 1/2\" 12MM x 36Y LOUIS ECO P85", "ม้วน", 3.55, 4.9, "144 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-059", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใสแกนเล็ก 3/4\" 18MM x 36Y LOUIS ECO P85", "ม้วน", 5.0, 6.9, "96 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-060", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใสแกนเล็ก 24MM x 36Y LOUIS ECO P85", "ม้วน", 6.45, 8.9, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-061", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใสแกนใหญ่ 1/2\" 12MM x 45Y LOUIS ECO P85", "ม้วน", 3.77, 5.2, "288 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-062", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใสแกนใหญ่ 3/4\" 18MM x 45Y LOUIS ECO P85", "ม้วน", 5.22, 7.2, "192 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-063", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใสแกนใหญ่ 24MM x 45Y LOUIS ECO P85", "ม้วน", 6.67, 9.2, "144 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-064", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใสแกนเล็ก 1/2\" 12MM x 36Y LOUIS CELLULOSE", "ม้วน", 14.8, 23.68, "288 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-065", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใสแกนเล็ก 3/4\" 18MM x 36Y LOUIS CELLULOSE", "ม้วน", 22.19, 35.5, "192 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-066", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใสแกนเล็ก 24MM x 36Y LOUIS CELLULOSE", "ม้วน", 33.38, 53.4, "144 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-067", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใสแกนใหญ่ 1/2\" 12MM x 45Y LOUIS CELLULOSE", "ม้วน", 14.63, 23.4, "144 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-068", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใสแกนใหญ่ 3/4\" 18MM x 45Y LOUIS CELLULOSE", "ม้วน", 21.88, 35.0, "96 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-069", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปใสแกนใหญ่ 24MM x 45Y LOUIS CELLULOSE", "ม้วน", 29.25, 46.8, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-070", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "กระดาษกาวในตัว 24MM x 25Y LOUIS", "ม้วน", 16.25, 19.5, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-071", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "กระดาษกาวในตัว 48MM x 25Y LOUIS", "ม้วน", 32.5, 39.0, "36 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-072", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "กระดาษกาวในตัว 72MM x 25Y LOUIS", "ม้วน", 48.75, 58.5, "24 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-073", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "กระดาษกาวในตัว 24MM x 30Y KOLA", "ม้วน", 18.5, 22.2, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-074", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "กระดาษกาวในตัว 48MM x 30Y KOLA", "ม้วน", 37.0, 44.4, "36 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-075", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "กระดาษกาวในตัว 72MM x 30Y KOLA", "ม้วน", 55.5, 66.6, "24 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-076", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "กระดาษกาวในตัว 24MM x 40Y INTER", "ม้วน", 23.75, 28.5, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-077", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "กระดาษกาวในตัว 48MM x 40Y INTER", "ม้วน", 47.5, 57.0, "36 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-078", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "กระดาษกาวในตัว 72MM x 40Y INTER", "ม้วน", 71.25, 85.5, "24 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-079", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปกาวสองหน้า  12MM x 20Y  GUMTREE", "ม้วน", 8.25, 9.9, "216 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-080", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปกาวสองหน้า  24MM x 20Y  GUMTREE", "ม้วน", 16.5, 19.8, "108 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-081", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปกาวสองหน้า  48MM x 20Y  GUMTREE", "ม้วน", 33.0, 39.6, "54 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-082", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปกาวสองหน้า  12MM x 20Y  TIGER", "ม้วน", 9.15, 10.98, "216 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-083", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปกาวสองหน้า  24MM x 20Y  TIGER", "ม้วน", 18.3, 21.96, "108 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-084", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปกาวสองหน้า  48MM x 20Y TIGER", "ม้วน", 36.6, 43.92, "54 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-085", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปตีเส้น 48MM x 33M LOUIS", "ม้วน", 82.8, 100.05, "24 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-086", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปตีเส้น 48MM x 33M LOUIS", "ม้วน", 82.8, 100.05, "24 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-087", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปกาวย่น 1/2\" 12MM x 20Y LOUIS M355", "ม้วน", 5.54, 7.38, "144 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-088", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปกาวย่น 3/4\" 18MM x 20Y LOUIS M355", "ม้วน", 8.3, 11.07, "96 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-089", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปกาวย่น 24MM x 20Y LOUIS M355", "ม้วน", 11.07, 14.76, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-090", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปกาวย่น 48MM x 20Y LOUIS M355", "ม้วน", 22.14, 29.52, "36 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-091", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปกาวย่น 24MM x 40Y LOUIS M355", "ม้วน", 22.14, 24.6, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-092", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปกาวย่น 48MM x 40Y LOUIS M355", "ม้วน", 44.28, 49.2, "36 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-093", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปสีต่างๆ 48MM x 45Y LOUIS", "ม้วน", 16.31, 23.49, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-094", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปผ้า 24MM x 8Y LOUIS", "ม้วน", 10.66, 14.76, "72 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-095", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปผ้า 36MM x 8Y LOUIS", "ม้วน", 15.99, 22.14, "48 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-096", "เทป OPP / เทปใส / เทปสี / ตีเส้น", "เทปผ้า 48MM x 8Y LOUIS", "ม้วน", 21.32, 29.52, "36 ม้วน/ลัง · จำหน่ายยกลัง"], ["SUP-097", "ถุงมือ & อุปกรณ์ PPE", "ผ้าปิดจมูกสีขาว MASK 3 PLY(1x50 ชิ้น)", "ชิ้น", 1.17, 1.4, "ชิ้น"], ["SUP-098", "ถุงมือ & อุปกรณ์ PPE", "ผ้าปิดจมูกสีเขียว MASK 3 PLY(1x50 ชิ้น)", "ชิ้น", 1.17, 1.4, "ชิ้น"], ["SUP-099", "ถุงมือ & อุปกรณ์ PPE", "ผ้าปิดจมูกสีฟ้า MASK 3 PLY(1x50 ชิ้น)", "ชิ้น", 1.17, 1.4, "ชิ้น"], ["SUP-100", "ถุงมือ & อุปกรณ์ PPE", "หมวกคลุมผมสีขาว Hairnet (1x50 ชิ้น)", "ชิ้น", 1.11, 1.32, "ชิ้น"], ["SUP-101", "ถุงมือ & อุปกรณ์ PPE", "หมวกคลุมผมสีเขียว Hairnet (1x50 ชิ้น)", "ชิ้น", 1.11, 1.32, "ชิ้น"], ["SUP-102", "ถุงมือ & อุปกรณ์ PPE", "หมวกคลุมผมสีฟ้า Hairnet (1x50 ชิ้น)", "ชิ้น", 1.11, 1.32, "ชิ้น"], ["SUP-103", "ถุงมือ & อุปกรณ์ PPE", "ผ้าปิดจมูก CARBON MASK 4 PLY (1x50 ชิ้น)", "ชิ้น", 3.25, 3.88, "ชิ้น"], ["SUP-104", "ถุงมือ & อุปกรณ์ PPE", "ผ้าปิดจมูกคละสี คอตตอน 2 ชั้น", "โหล", 23.4, 27.9, "โหล"], ["SUP-105", "ถุงมือ & อุปกรณ์ PPE", "ผ้าปิดจมูกสีขาว คอตตอน 2 ชั้น", "โหล", 27.3, 32.55, "โหล"], ["SUP-106", "ถุงมือ & อุปกรณ์ PPE", "ผ้าปิดจมูกสีขาว คอตตอน 3 ชั้น เสริมใยสังเคราะห์", "โหล", 33.8, 40.3, "โหล"], ["SUP-107", "เศษผ้า & สิ้นเปลืองทั่วไป", "เศษผ้าเย็บวนคละสี 8x8 นิ้ว  (25กิโลกรัม/ถุง)", "กก.", 22.5, 26.1, "กิโลกรัม"], ["SUP-108", "เศษผ้า & สิ้นเปลืองทั่วไป", "เศษผ้าเย็บวนสีขาว 8x8 นิ้ว  (25กิโลกรัม/ถุง)", "กก.", 42.5, 49.3, "กิโลกรัม"], ["SUP-109", "เศษผ้า & สิ้นเปลืองทั่วไป", "เศษผ้าเย็บวนคละสี 10x10 นิ้ว  (25กิโลกรัม/ถุง)", "กก.", 16.88, 19.58, "กิโลกรัม"], ["SUP-110", "เศษผ้า & สิ้นเปลืองทั่วไป", "เศษผ้าเย็บวนสีขาว10x10 นิ้ว  (25กิโลกรัม/ถุง)", "กก.", 35.0, 40.6, "กิโลกรัม"], ["SUP-111", "เศษผ้า & สิ้นเปลืองทั่วไป", "เศษผ้าปึกคละสี ขนาดเท่าฝ่ามือ  (25กิโลกรัม/ถุง)", "กก.", 16.25, 18.85, "กิโลกรัม"], ["SUP-112", "เศษผ้า & สิ้นเปลืองทั่วไป", "เศษผ้าปึกสีขาว  ขนาดเท่าฝ่ามือ  (25กิโลกรัม/ถุง)", "กก.", 47.5, 55.1, "กิโลกรัม"], ["SUP-113", "เศษผ้า & สิ้นเปลืองทั่วไป", "เศษผ้าคละสี A3-A4 (25กิโลกรัม/ถุง)", "กก.", 23.75, 27.55, "กิโลกรัม"], ["SUP-114", "เศษผ้า & สิ้นเปลืองทั่วไป", "เศษผ้าสีขาว A3-A4 (25กิโลกรัม/ถุง)", "กก.", 57.5, 66.7, "กิโลกรัม"], ["SUP-115", "เศษผ้า & สิ้นเปลืองทั่วไป", "เศษผ้าคละสี  COTTON A3-A4 (25กิโลกรัม/ถุง)", "กก.", 26.25, 30.45, "กิโลกรัม"], ["SUP-116", "เศษผ้า & สิ้นเปลืองทั่วไป", "เศษผ้าสีขาว COTTON A3-A4 (25กิโลกรัม/ถุง)", "กก.", 68.75, 79.75, "กิโลกรัม"], ["SUP-117", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือผ้าทอขาว 4 ขีด ขอบเขียว", "โหล", 36.0, 43.5, "โหล"], ["SUP-118", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือผ้าทอขาว 5 ขีด ขอบเขียว", "โหล", 38.4, 46.4, "โหล"], ["SUP-119", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือผ้าทอขาว 6 ขีด ขอบเหลือง", "โหล", 44.4, 53.65, "โหล"], ["SUP-120", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือผ้าทอขาว 7 ขีด ขอบส้ม", "โหล", 46.8, 56.55, "โหล"], ["SUP-121", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือผ้าทอเทา 4 ขีด ขอบแดง", "โหล", 36.0, 43.5, "โหล"], ["SUP-122", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือผ้าทอเทา 5 ขีด ขอบเขียว", "โหล", 38.4, 46.4, "โหล"], ["SUP-123", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือผ้าทอเทา 6 ขีด ขอบเขียว", "โหล", 44.4, 53.65, "โหล"], ["SUP-124", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือผ้าทอเทา 7 ขีด ขอบเขียว", "โหล", 46.8, 56.55, "โหล"], ["SUP-125", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือผ้าทอ 8 ขีด ข้อยาว", "โหล", 76.8, 92.8, "โหล"], ["SUP-126", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือผ้าทอ คละสี", "โหล", 76.8, 92.8, "โหล"], ["SUP-127", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือผ้า TC ข้อปล่อย แบบหนา", "โหล", 60.0, 72.5, "โหล"], ["SUP-128", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือผ้า TC ต่อข้อ", "โหล", 96.0, 116.0, "โหล"], ["SUP-129", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนล่อน MICROTEX #10", "ลัง", 57.6, 69.6, "โหล"], ["SUP-130", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนล่อน MICROTEX #13", "ลัง", 60.0, 72.5, "โหล"], ["SUP-131", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือเคลือบดอท PVC", "โหล", 120.0, 145.0, "โหล"], ["SUP-132", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือผ้าทอเคลือบยางธรรมชาติ สีส้ม", "โหล", 162.5, 188.5, "โหล"], ["SUP-133", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือคอตตอนเคลือบยางธรรมชาติ สีเขียว", "ลัง", 30.0, 34.8, "คู่"], ["SUP-134", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือยางธรรมชาติสีฟ้า FOOD PRO ไซส์ S", "ลัง", 25.53, 29.61, "คู่"], ["SUP-135", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือยางธรรมชาติสีฟ้า FOOD PRO ไซส์ M", "ลัง", 25.53, 29.61, "คู่"], ["SUP-136", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือยางธรรมชาติสีฟ้า FOOD PRO ไซส์ L", "ลัง", 25.53, 29.61, "คู่"], ["SUP-137", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือยางธรรมชาติสีน้ำเงิน FOOD PRO ไซส์ S", "ลัง", 31.25, 36.25, "คู่"], ["SUP-138", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือยางธรรมชาติสีน้ำเงิน FOOD PRO ไซส์ M", "ลัง", 31.25, 36.25, "คู่"], ["SUP-139", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือยางธรรมชาติสีน้ำเงิน FOOD PRO ไซส์ L", "ลัง", 31.25, 36.25, "คู่"], ["SUP-140", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือยางไนไตรกันสารเคมี DEXTOR 15Ml. ไซส์ M", "ลัง", 43.75, 50.75, "คู่"], ["SUP-141", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือยางไนไตรกันสารเคมี DEXTOR 15Ml. ไซส์ L", "ลัง", 43.75, 50.75, "คู่"], ["SUP-142", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนล่อนฝ่ามือเคลือบ PU(สีขาว) ไซส์ S", "ลัง", 9.38, 11.25, "คู่"], ["SUP-143", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนล่อนฝ่ามือเคลือบ PU(สีขาว) ไซส์ M", "ลัง", 9.38, 11.25, "คู่"], ["SUP-144", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนล่อนฝ่ามือเคลือบ PU(สีขาว) ไซส์ L", "ลัง", 9.38, 11.25, "คู่"], ["SUP-145", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนล่อนฝ่ามือเคลือบ PU(สีดำ) ไซส์ S", "ลัง", 10.0, 12.0, "คู่"], ["SUP-146", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนล่อนฝ่ามือเคลือบ PU(สีดำ) ไซส์ M", "ลัง", 10.0, 12.0, "คู่"], ["SUP-147", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนล่อนฝ่ามือเคลือบ PU(สีดำ) ไซส์ L", "ลัง", 10.0, 12.0, "คู่"], ["SUP-148", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือกันบาดระดับ 5 SAIKO  ไซส์ S", "ลัง", 93.75, 112.5, "คู่"], ["SUP-149", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือกันบาดระดับ 5 SAIKO  ไซส์ M", "ลัง", 93.75, 112.5, "คู่"], ["SUP-150", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือกันบาดระดับ 5 SAIKO  ไซส์ L", "ลัง", 93.75, 112.5, "คู่"], ["SUP-151", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือกันบาดระดับ 5 YAMADA/9101 ไซส์ L", "ลัง", 83.75, 100.5, "คู่"], ["SUP-152", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือกันบาดระดับ 5 DYNEEMA/PU ไซต์ M", "ลัง", 56.25, 67.5, "คู่"], ["SUP-153", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือกันบาดระดับ 5 DYNEEMA/PU ไซต์ L", "ลัง", 56.25, 67.5, "คู่"], ["SUP-154", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือแพทย์ แบบไม่มีแป้ง (Progen S1 Smooth) ไซส์ S", "กล่อง", 153.6, 185.6, "แพ็ค"], ["SUP-155", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือแพทย์ แบบไม่มีแป้ง (Progen S1 Smooth) ไซส์ M", "กล่อง", 153.6, 185.6, "แพ็ค"], ["SUP-156", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือแพทย์ แบบไม่มีแป้ง (Progen S1 Smooth) ไซส์ L", "กล่อง", 153.6, 185.6, "แพ็ค"], ["SUP-157", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือแพทย์ แบบไม่มีแป้ง (Progen S1 Textured) ไซส์ S", "กล่อง", 153.6, 185.6, "แพ็ค"], ["SUP-158", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือแพทย์ แบบไม่มีแป้ง (Progen S1 Textured) ไซส์ M", "กล่อง", 153.6, 185.6, "แพ็ค"], ["SUP-159", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือแพทย์ แบบไม่มีแป้ง (Progen S1 Textured) ไซส์ L", "กล่อง", 153.6, 185.6, "แพ็ค"], ["SUP-160", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีฟ้า VALENGLOVE 3.5g. ไซส์ S", "กล่อง", 110.4, 133.4, "กล่อง"], ["SUP-161", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีฟ้า VALENGLOVE 3.5g. ไซส์ M", "กล่อง", 110.4, 133.4, "กล่อง"], ["SUP-162", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีฟ้า VALENGLOVE 3.5g. ไซส์ L", "กล่อง", 110.4, 133.4, "กล่อง"], ["SUP-163", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีฟ้า CRYSTAL 4.5g. ไซส์ S", "กล่อง", 138.0, 166.75, "กล่อง"], ["SUP-164", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีฟ้า CRYSTAL 4.5g. ไซส์ M", "กล่อง", 138.0, 166.75, "กล่อง"], ["SUP-165", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีฟ้า CRYSTAL 4.5g. ไซส์ L", "กล่อง", 138.0, 166.75, "กล่อง"], ["SUP-166", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีฟ้า EXTRA GUARD 5g. ไซส์ S", "กล่อง", 129.6, 156.6, "กล่อง"], ["SUP-167", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีฟ้า EXTRA GUARD 5g. ไซส์ M", "กล่อง", 129.6, 156.6, "กล่อง"], ["SUP-168", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีฟ้า EXTRA GUARD 5g. ไซส์ L", "กล่อง", 129.6, 156.6, "กล่อง"], ["SUP-169", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีฟ้า SRI TRANG 4.8g. กล่องสีฟ้า ไซส์ S", "กล่อง", 138.0, 166.75, "กล่อง"], ["SUP-170", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีฟ้า SRI TRANG 4.8g. กล่องสีฟ้า ไซส์ M", "กล่อง", 138.0, 166.75, "กล่อง"], ["SUP-171", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีฟ้า SRI TRANG 4.8g. กล่องสีฟ้า ไซส์ L", "กล่อง", 138.0, 166.75, "กล่อง"], ["SUP-172", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีดำ VALENGLOVE 3.5g. ไซส์ S", "กล่อง", 114.0, 137.75, "กล่อง"], ["SUP-173", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีดำ VALENGLOVE 3.5g. ไซส์ M", "กล่อง", 114.0, 137.75, "กล่อง"], ["SUP-174", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีดำ VALENGLOVE 3.5g. ไซส์ L", "กล่อง", 114.0, 137.75, "กล่อง"], ["SUP-175", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีดำ I’M GLOVE 3.5g. ไซส์ S", "กล่อง", 144.0, 174.0, "กล่อง"], ["SUP-176", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีดำ I’M GLOVE 3.5g. ไซส์ M", "กล่อง", 144.0, 174.0, "กล่อง"], ["SUP-177", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีดำ I’M GLOVE 3.5g. ไซส์ L", "กล่อง", 144.0, 174.0, "กล่อง"], ["SUP-178", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีดำ WARRIOR 4.0g. ไซส์ S", "กล่อง", 138.0, 166.75, "กล่อง"], ["SUP-179", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีดำ WARRIOR 4.0g. ไซส์ M", "กล่อง", 138.0, 166.75, "กล่อง"], ["SUP-180", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีดำ WARRIOR 4.0g. ไซส์ L", "กล่อง", 138.0, 166.75, "กล่อง"], ["SUP-181", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีดำ SUPERBLACK 6 Ml. ไซส์ S", "กล่อง", 330.0, 398.75, "กล่อง"], ["SUP-182", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีดำ SUPERBLACK 6 Ml. ไซส์ M", "กล่อง", 330.0, 398.75, "กล่อง"], ["SUP-183", "ถุงมือ & อุปกรณ์ PPE", "ถุงมือไนไตรสีดำ SUPERBLACK 6 Ml. ไซส์ L", "กล่อง", 330.0, 398.75, "กล่อง"], ["SUP-184", "ถุงมือ & อุปกรณ์ PPE", "กรวยกระดาษดื่มน้ำ FRESH 4000 ชิ้น (ลังฟ้า)", "กล่อง", 600.0, 650.0, "ลัง"], ["SUP-185", "ถุงมือ & อุปกรณ์ PPE", "กรวยกระดาษดื่มน้ำ FRESH 4500 ชิ้น (ลังชมพู)", "กล่อง", 630.0, 680.0, "ลัง"], ["SUP-186", "ถุงมือ & อุปกรณ์ PPE", "กรวยกระดาษดื่มน้ำ FRESH 5000 ชิ้น (ลังเขียว)", "กล่อง", 720.0, 770.0, "ลัง"], ["SUP-187", "กระดาษชำระ / เช็ดมือ / กรวยน้ำ", "กระดาษชำระม้วนใหญ่ 2 ชั้น ACSEPT GREEN", "ลัง", 600.0, 650.0, "ลัง"], ["SUP-188", "กระดาษชำระ / เช็ดมือ / กรวยน้ำ", "กระดาษชำระม้วนใหญ่ 2 ชั้น ACSEPT EMBOSS", "ลัง", 675.0, 725.0, "ลัง"], ["SUP-189", "กระดาษชำระ / เช็ดมือ / กรวยน้ำ", "กระดาษชำระม้วนใหญ่ 2 ชั้น ACSEPT-300", "ลัง", 670.0, 720.0, "ลัง"], ["SUP-190", "กระดาษชำระ / เช็ดมือ / กรวยน้ำ", "กระดาษชำระม้วนใหญ่ 2 ชั้น /ปรุ CARIEPLUZ GREEN", "ลัง", 575.0, 625.0, "ลัง"], ["SUP-191", "กระดาษชำระ / เช็ดมือ / กรวยน้ำ", "กระดาษชำระม้วนใหญ่ 2 ชั้น CARIEPLUZ-300", "ลัง", 630.0, 680.0, "ลัง"], ["SUP-192", "กระดาษชำระ / เช็ดมือ / กรวยน้ำ", "กระดาษชำระม้วนใหญ่ 2 ชั้น CARIEPLUZ-300 (RECY RED)", "ลัง", 575.0, 625.0, "ลัง"], ["SUP-193", "กระดาษชำระ / เช็ดมือ / กรวยน้ำ", "กระดาษชำระม้วนใหญ่ 1 ชั้น CARIEPLUZ PINK", "ลัง", 640.0, 690.0, "ลัง"], ["SUP-194", "กระดาษชำระ / เช็ดมือ / กรวยน้ำ", "กระดาษชำระม้วนใหญ่ 1 ชั้น/ปรุ CARIEPLUZ", "ลัง", 600.0, 650.0, "ลัง"], ["SUP-195", "กระดาษชำระ / เช็ดมือ / กรวยน้ำ", "กระดาษชำระม้วนใหญ่ 1 ชั้น CARIEPLUZ (RECY ORANGE)", "ลัง", 590.0, 640.0, "ลัง"], ["SUP-196", "กระดาษชำระ / เช็ดมือ / กรวยน้ำ", "กระดาษเช็ดมือ 1 ชั้น CARIEPLUZ (300แผ่น x 24ห่อ)", "ลัง", 770.0, 820.0, "ลัง"], ["SUP-197", "กระดาษชำระ / เช็ดมือ / กรวยน้ำ", "กระดาษเช็ดมือ 1 ชั้น ACSEPT (300แผ่น x 24ห่อ)", "ลัง", 895.0, 945.0, "ลัง"], ["SUP-198", "กระดาษชำระ / เช็ดมือ / กรวยน้ำ", "กระดาษเช็ดมือ 2 ชั้น CARIEPLUZ (250แผ่น x 24ห่อ)", "ลัง", 780.0, 830.0, "ลัง"], ["SUP-199", "กระดาษชำระ / เช็ดมือ / กรวยน้ำ", "กระดาษเช็ดมือ 2 ชั้น ACSEPT (250แผ่น x 24ห่อ)", "ลัง", 900.0, 950.0, "ลัง"], ["SUP-200", "กระดาษชำระ / เช็ดมือ / กรวยน้ำ", "กระดาษป็อปอัพ1ชั้น LIVI (200แผ่น x 60ห่อ)", "ลัง", 440.0, 490.0, "ลัง"], ["SUP-201", "กระดาษชำระ / เช็ดมือ / กรวยน้ำ", "แก้วน้ำพลาสติก 3 ออนซ์ 2000 ชิ้น/ลัง สีขาว/สีชมพู", "ลัง", 544.0, 594.0, "ลัง"]];

function ensureSupplyProductsSchema_(forceCheck) {
  if (!forceCheck) {
    if (_REQ_SCHEMA_CACHE_['SUPPLY_PROD_V1']) return;
    try {
      if (CacheService.getScriptCache().get('PROD_SCH_SUPPLY_V1') === '1') {
        _REQ_SCHEMA_CACHE_['SUPPLY_PROD_V1'] = true;
        return;
      }
    } catch (e) {}
  }
  const lock = LockService.getScriptLock();
  const alreadyLocked = (typeof lock.hasLock === 'function') ? lock.hasLock() : false;
  if (!alreadyLocked) lock.waitLock(15000);
  try {
    const ss = getDb_();
    let ws = ss.getSheetByName('SupplyProductsMaster');
    if (!ws) {
      ws = ss.insertSheet('SupplyProductsMaster');
      ws.appendRow(SUPPLY_PRODUCTS_HEADERS_);
      ws.setFrozenRows(1);
    } else {
      ensureSheetColumns_('SupplyProductsMaster', SUPPLY_PRODUCTS_HEADERS_);
    }
    if (ws.getLastRow() <= 1 && DEFAULT_SUPPLY_PRODUCTS_2569_.length > 0) {
      const now = nowIso_();
      const rows = DEFAULT_SUPPLY_PRODUCTS_2569_.map(r => [
        r[0], r[1], r[2], r[3], Number(r[4] || 0), Number(r[5] || 0), 'ACTIVE', '', now, 'SEED_2569', String(r[6] || '')
      ]);
      ws.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
      invalidateSheetCache_('SupplyProductsMaster');
    }
    _REQ_SCHEMA_CACHE_['SUPPLY_PROD_V1'] = true;
    try { CacheService.getScriptCache().put('PROD_SCH_SUPPLY_V1', '1', 1800); } catch (e) {}
  } finally {
    if (!alreadyLocked) lock.releaseLock();
  }
}

function getSupplyProductsList_(includeInactive) {
  ensureSupplyProductsSchema_();
  const rows = readSheetObjects_('SupplyProductsMaster');
  const packMap = {};
  DEFAULT_SUPPLY_PRODUCTS_2569_.forEach(r => { if (r[6]) packMap[String(r[0]).toUpperCase()] = String(r[6]); });
  const seen = {};
  const out = [];
  rows.forEach(r => {
    const code = String(r.SupplyCode || '').trim().toUpperCase();
    if (!code || seen[code]) return;
    seen[code] = true;
    const st = String(r.Status || 'ACTIVE').trim().toUpperCase();
    if (!includeInactive && st !== 'ACTIVE') return;
    out.push({
      SupplyCode: code,
      Category: String(r.Category || 'เศษผ้า & สิ้นเปลืองทั่วไป').trim(),
      ItemName: String(r.ItemName || '').trim(),
      Unit: String(r.Unit || 'ชิ้น').trim(),
      PackInfo: String(r.PackInfo || packMap[code] || '').trim(),
      Price1: Number(r.Price1 || 0),
      Price2: Number(r.Price2 || 0),
      Status: st,
      Notes: String(r.Notes || '').trim(),
      UpdatedAt: String(r.UpdatedAt || ''),
      UpdatedBy: String(r.UpdatedBy || '')
    });
  });
  return out;
}

function getSupplyPriceVisibility_() {
  try {
    const v = String(PropertiesService.getScriptProperties().getProperty('SUPPLY_PRICE_VISIBILITY') || 'BOTH').trim().toUpperCase();
    if (['BOTH', 'PRICE2_ONLY', 'PRICE1_ONLY', 'HIDE_ALL'].includes(v)) return v;
  } catch (e) {}
  return 'BOTH';
}

function saveSupplyPriceVisibility_(user, payload) {
  const raw = String((payload && payload.visibility) || 'BOTH').trim().toUpperCase();
  const vis = ['BOTH', 'PRICE2_ONLY', 'PRICE1_ONLY', 'HIDE_ALL'].includes(raw) ? raw : 'BOTH';
  PropertiesService.getScriptProperties().setProperty('SUPPLY_PRICE_VISIBILITY', vis);
  invalidateProdCacheVersion_();
  try { writeAudit_(user.Username, user.RoleCode, 'SUPPLY_PRODUCTS', 'SET_VISIBILITY', 'ScriptProperties', 'SUPPLY_PRICE_VISIBILITY', '', 'ตั้งค่าสิทธิ์การมองเห็นราคาซัพพลาย: ' + vis); } catch (e) {}
  return { visibility: vis };
}

function resyncSupplyCategoriesAndUnits_(user) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureSupplyProductsSchema_(true);
    const mapV3 = {};
    DEFAULT_SUPPLY_PRODUCTS_2569_.forEach(r => { mapV3[String(r[0]).toUpperCase()] = { Category: r[1], Unit: r[3], PackInfo: String(r[6] || '') }; });
    const rows = readSheetObjects_('SupplyProductsMaster', true);
    let updated = 0;
    const now = nowIso_();
    rows.forEach(r => {
      const code = String(r.SupplyCode || '').trim().toUpperCase();
      const target = mapV3[code];
      if (!target) return;
      if (String(r.Category || '').trim() !== target.Category || String(r.Unit || '').trim() !== target.Unit || String(r.PackInfo || '').trim() !== target.PackInfo) {
        updateRowObjectByKey_('SupplyProductsMaster', 'SupplyCode', code, {
          Category: target.Category,
          Unit: target.Unit,
          PackInfo: target.PackInfo,
          UpdatedAt: now,
          UpdatedBy: user.Username
        });
        updated++;
      }
    });
    invalidateSheetCache_('SupplyProductsMaster');
    invalidateProdCacheVersion_();
    return { updatedCount: updated, updated: updated };
  } finally {
    lock.releaseLock();
  }
}

function getSupplyProducts_(userOrParams, maybeParams) {
  let user = null, params = {};
  if (maybeParams !== undefined) {
    user = userOrParams;
    params = maybeParams || {};
  } else if (userOrParams && (userOrParams.RoleCode || userOrParams.Username)) {
    user = userOrParams;
  } else {
    params = userOrParams || {};
  }
  const includeInactive = params.includeInactive === true;
  const rawList = getSupplyProductsList_(includeInactive);
  const vis = getSupplyPriceVisibility_();
  const role = String((user && user.RoleCode) || '').trim().toUpperCase();
  const isMgr = ['ADMIN', 'EXECUTIVE', 'SALES_MGR'].includes(role);
  const canSeePrice1 = isMgr || vis === 'BOTH' || vis === 'PRICE1_ONLY';
  const canSeePrice2 = isMgr || vis === 'BOTH' || vis === 'PRICE2_ONLY';

  const list = rawList.map(x => Object.assign({}, x, {
    Price1: canSeePrice1 ? x.Price1 : null,
    Price2: canSeePrice2 ? x.Price2 : null
  }));
  const catSet = {};
  list.forEach(x => {
    const cname = String(x.Category || '').trim() || 'อุปกรณ์แพ็ค & สิ้นเปลืองทั่วไป';
    catSet[cname] = (catSet[cname] || 0) + 1;
  });
  getCustomSupplyCategories_().forEach(c => {
    const cname = String(c || '').trim();
    if (cname && catSet[cname] === undefined) catSet[cname] = 0;
  });
  const categories = Object.keys(catSet).map(c => ({ name: c, count: catSet[c] }));
  return {
    items: list,
    categories: categories,
    total: list.length,
    priceVisibility: vis,
    canSeePrice1: canSeePrice1,
    canSeePrice2: canSeePrice2
  };
}

function saveSupplyProduct_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureSupplyProductsSchema_();
    const itemName = String(payload.ItemName || '').trim();
    if (!itemName) throwAppError_('INVALID_INPUT', 'กรุณาระบุชื่อสินค้าซัพพลาย');
    const p1 = Number(payload.Price1 || 0);
    const p2 = Number(payload.Price2 || p1);
    if (p1 < 0 || p2 < 0) throwAppError_('INVALID_INPUT', 'ราคาขายต้องไม่ติดลบ');
    const all = readSheetObjects_('SupplyProductsMaster', true);
    let code = String(payload.SupplyCode || '').trim().toUpperCase();
    if (!code) {
      let maxN = all.length;
      all.forEach(r => {
        const m = String(r.SupplyCode || '').match(/^SUP-(\d+)$/i);
        if (m && Number(m[1]) > maxN) maxN = Number(m[1]);
      });
      code = 'SUP-' + String(maxN + 1).padStart(3, '0');
    }
    const rec = {
      SupplyCode: code,
      Category: String(payload.Category || 'อุปกรณ์แพ็ค & สิ้นเปลืองทั่วไป').trim(),
      ItemName: itemName,
      Unit: String(payload.Unit || 'ชิ้น').trim(),
      PackInfo: String(payload.PackInfo || '').trim(),
      Price1: Number(p1.toFixed(2)),
      Price2: Number(p2.toFixed(2)),
      Status: String(payload.Status || 'ACTIVE').trim().toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
      Notes: String(payload.Notes || '').trim(),
      UpdatedAt: nowIso_(),
      UpdatedBy: user.FullName || user.Username
    };
    const exists = all.some(r => String(r.SupplyCode || '').trim().toUpperCase() === code);
    if (exists) {
      updateRowObjectByKey_('SupplyProductsMaster', 'SupplyCode', code, rec);
    } else {
      appendRowObject_('SupplyProductsMaster', rec);
    }
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'SUPPLY_PRODUCTS', exists ? 'UPDATE' : 'CREATE', 'SupplyProductsMaster', code, '', rec.ItemName + ' (P1=' + rec.Price1 + ', P2=' + rec.Price2 + ')');
    return { item: rec, isNew: !exists };
  } finally {
    lock.releaseLock();
  }
}

function getCustomSupplyCategories_() {
  try {
    const raw = PropertiesService.getScriptProperties().getProperty('SUPPLY_CUSTOM_CATEGORIES');
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.map(x => String(x || '').trim()).filter(Boolean) : [];
  } catch (e) {
    return [];
  }
}

function saveCustomSupplyCategories_(list) {
  const uniq = [];
  const seen = {};
  (list || []).forEach(c => {
    const s = String(c || '').trim();
    if (s && !seen[s]) { seen[s] = true; uniq.push(s); }
  });
  try {
    PropertiesService.getScriptProperties().setProperty('SUPPLY_CUSTOM_CATEGORIES', JSON.stringify(uniq));
  } catch (e) {}
  return uniq;
}

function addSupplyCategory_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const name = String(payload.categoryName || payload.name || '').trim();
    if (!name) throwAppError_('INVALID_INPUT', 'กรุณาระบุชื่อหมวดหมู่ใหม่');
    const custom = getCustomSupplyCategories_();
    if (custom.indexOf(name) === -1) custom.push(name);
    saveCustomSupplyCategories_(custom);
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'SUPPLY_PRODUCTS', 'ADD_CATEGORY', 'SupplyProductsMaster', name, '', 'เพิ่มหมวดหมู่ซัพพลาย: ' + name);
    return { categoryName: name, customCategories: custom };
  } finally {
    lock.releaseLock();
  }
}

function renameSupplyCategory_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    ensureSupplyProductsSchema_();
    const oldName = String(payload.oldName || payload.oldCategory || '').trim();
    const newName = String(payload.newName || payload.newCategory || '').trim();
    if (!oldName || !newName) throwAppError_('INVALID_INPUT', 'กรุณาระบุชื่อหมวดหมู่เดิมและชื่อหมวดหมู่ใหม่');
    if (oldName === newName) return { oldName: oldName, newName: newName, updatedCount: 0 };

    const all = readSheetObjects_('SupplyProductsMaster', true);
    const now = nowIso_();
    let updated = 0;
    all.forEach(r => {
      if (String(r.Category || '').trim() === oldName && r.SupplyCode) {
        updateRowObjectByKey_('SupplyProductsMaster', 'SupplyCode', r.SupplyCode, {
          Category: newName,
          UpdatedAt: now,
          UpdatedBy: user.FullName || user.Username
        });
        updated++;
      }
    });

    const custom = getCustomSupplyCategories_().map(c => (c === oldName ? newName : c));
    if (updated === 0 && custom.indexOf(newName) === -1) custom.push(newName);
    saveCustomSupplyCategories_(custom);

    invalidateSheetCache_('SupplyProductsMaster');
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'SUPPLY_PRODUCTS', 'RENAME_CATEGORY', 'SupplyProductsMaster', oldName, oldName, 'เปลี่ยนชื่อหมวดหมู่เป็น "' + newName + '" (' + updated + ' รายการ)');
    return { oldName: oldName, newName: newName, updatedCount: updated };
  } finally {
    lock.releaseLock();
  }
}

function saveProductionEmployee_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const name = String(payload.EmployeeName || '').trim();
    if (!name) throwAppError_('INVALID_INPUT', 'กรุณาระบุชื่อพนักงานประจำเครื่อง');
    const position = String(payload.Position || 'พนักงานฝ่ายผลิต').trim();
    const dept = String(payload.Department || 'ฝ่ายผลิต').trim() || 'ฝ่ายผลิต';
    const all = readSheetObjects_('EmployeeMaster', true);
    let empId = String(payload.EmployeeID || '').trim();
    const now = nowIso_();
    let isNew = false;
    if (empId) {
      const match = all.find(e => String(e.EmployeeID || '').trim() === empId);
      if (match) {
        updateRowObjectByKey_('EmployeeMaster', 'EmployeeID', empId, {
          EmployeeName: name,
          Department: dept,
          Position: position,
          EmploymentStatus: 'ACTIVE',
          UpdatedAt: now,
          UpdatedBy: user.Username
        });
      } else {
        isNew = true;
      }
    } else {
      isNew = true;
      let maxN = all.length;
      all.forEach(e => {
        const m = String(e.EmployeeID || '').match(/(\d+)$/);
        if (m && Number(m[1]) > maxN) maxN = Number(m[1]);
      });
      empId = 'JSV-' + String(maxN + 1).padStart(3, '0');
    }
    if (isNew) {
      appendRowObject_('EmployeeMaster', {
        EmpRecordID: generateUuid_('EMPR'),
        EmployeeID: empId,
        EmployeeName: name,
        Department: dept,
        Position: position,
        EmploymentStatus: 'ACTIVE',
        SystemUsername: '',
        CreatedAt: now,
        CreatedBy: user.Username,
        UpdatedAt: now,
        UpdatedBy: user.Username
      });
    }
    invalidateSheetCache_('EmployeeMaster');
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'EMPLOYEE', isNew ? 'CREATE' : 'UPDATE', 'EmployeeMaster', empId, '', name + ' (' + dept + ')');
    const employees = readSheetObjects_('EmployeeMaster', true)
      .filter(e => String(e.EmploymentStatus || 'ACTIVE').toUpperCase() !== 'INACTIVE')
      .map(e => ({ EmployeeID: e.EmployeeID, EmployeeName: e.EmployeeName, Department: e.Department, Position: e.Position }));
    return { employeeId: empId, employees: employees };
  } finally {
    lock.releaseLock();
  }
}

function deleteProductionEmployee_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const empId = String(payload.EmployeeID || '').trim();
    const empName = String(payload.EmployeeName || '').trim();
    if (!empId && !empName) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัสหรือชื่อพนักงานที่ต้องการลบ');
    ensureSheetColumns_('EmployeeMaster', ['EmploymentStatus', 'Status', 'IsActive', 'UpdatedAt', 'UpdatedBy']);
    const ss = getDb_();
    const ws = ss.getSheetByName('EmployeeMaster');
    const all = readSheetObjects_('EmployeeMaster', true);
    const now = nowIso_();
    let matchedRows = all.filter(function(e) {
      if (empId && String(e.EmployeeID || '').trim() === empId) return true;
      if (empName && String(e.EmployeeName || '').trim() === empName) return true;
      return false;
    });
    // Sort descending by _rowIndex so deleteRow doesn't shift indices
    matchedRows.sort(function(a, b) { return Number(b._rowIndex || 0) - Number(a._rowIndex || 0); });
    matchedRows.forEach(function(row) {
      if (ws && row._rowIndex && row._rowIndex >= 2 && typeof ws.deleteRow === 'function') {
        ws.deleteRow(row._rowIndex);
      } else if (row.EmployeeID) {
        updateRowObjectByKey_('EmployeeMaster', 'EmployeeID', row.EmployeeID, {
          EmploymentStatus: 'INACTIVE',
          Status: 'INACTIVE',
          IsActive: false,
          UpdatedAt: now,
          UpdatedBy: user.Username
        });
      }
    });
    invalidateSheetCache_('EmployeeMaster');
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'EMPLOYEE', 'DELETE', 'EmployeeMaster', empId || empName, '', 'ลบพนักงานประจำเครื่อง ' + (empName || empId));
    const employees = readSheetObjects_('EmployeeMaster', true)
      .filter(function(e) {
        return e.IsActive !== false
          && String(e.EmploymentStatus || 'ACTIVE').toUpperCase() !== 'INACTIVE'
          && String(e.Status || 'ACTIVE').toUpperCase() !== 'INACTIVE';
      })
      .map(function(e) { return { EmployeeID: e.EmployeeID, EmployeeName: e.EmployeeName, Department: e.Department, Position: e.Position }; });
    return { employeeId: empId, deletedCount: matchedRows.length, employees: employees };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================
// V8.33.3: PACKAGING BOX MASTER & CORE MASTER CRUD (WITH IMS SKU)
// ============================================================
function saveBoxMaster_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    clearColumnDataValidation_('PackagingBoxMaster', 'BoxCode');
    clearColumnDataValidation_('ItemDetails', 'BoxCode');
    clearColumnDataValidation_('SalesOrderItems', 'BoxCode');
    clearColumnDataValidation_('ProductionJobs', 'BoxCode');
    ensureSheetColumns_('PackagingBoxMaster', ['BoxCode', 'BoxName', 'RollsPerCarton', 'WeightKg', 'BoxSKU', 'Status', 'IsActive', 'UpdatedAt', 'UpdatedBy']);
    const origCode = String(payload.originalCode || '').trim();
    const boxCode = String(payload.BoxCode || payload.boxCode || '').replace(/^ิ/, '').trim();
    const boxName = String(payload.BoxName || payload.boxName || boxCode).trim();
    const rpc = Math.max(1, Number(payload.RollsPerCarton || payload.rollsPerCarton || 6));
    const wtKg = Number(Number(payload.WeightKg || payload.weightKg || 0).toFixed(3));
    const boxSku = String(payload.BoxSKU || payload.boxSku || '').trim();
    if (!boxCode) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัสกล่อง (BoxCode)');

    const rows = readSheetObjects_('PackagingBoxMaster', true);
    const now = nowIso_();
    let isNew = true;
    if (origCode) {
      const target = rows.find(r => String(r.BoxCode || '').trim().toUpperCase() === origCode.toUpperCase());
      if (target) {
        if (boxCode.toUpperCase() !== origCode.toUpperCase() && rows.some(r => String(r.BoxCode || '').trim().toUpperCase() === boxCode.toUpperCase())) {
          throwAppError_('DUPLICATE', 'มีรหัสกล่อง ' + boxCode + ' อยู่ในระบบแล้ว');
        }
        updateRowObjectByKey_('PackagingBoxMaster', 'BoxCode', target.BoxCode, {
          BoxCode: boxCode, BoxName: boxName, RollsPerCarton: rpc, WeightKg: wtKg, BoxSKU: boxSku, Status: 'ACTIVE', IsActive: true, UpdatedAt: now, UpdatedBy: user.Username
        });
        isNew = false;
      }
    }
    if (isNew) {
      if (rows.some(r => String(r.BoxCode || '').trim().toUpperCase() === boxCode.toUpperCase())) {
        throwAppError_('DUPLICATE', 'มีรหัสกล่อง ' + boxCode + ' อยู่ในระบบแล้ว');
      }
      appendRowObject_('PackagingBoxMaster', {
        BoxCode: boxCode, BoxName: boxName, RollsPerCarton: rpc, WeightKg: wtKg, BoxSKU: boxSku, Status: 'ACTIVE', IsActive: true, UpdatedAt: now, UpdatedBy: user.Username
      });
    }
    invalidateSheetCache_('PackagingBoxMaster');
    try { CacheService.getScriptCache().remove('MASTER_PackagingBoxMaster'); } catch (e) {}
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'MASTER', isNew ? 'ADD_BOX' : 'UPDATE_BOX', 'PackagingBoxMaster', boxCode, '', (isNew ? 'เพิ่มกล่อง ' : 'แก้ไขกล่อง ') + boxCode + ' (' + boxName + ', SKU:' + boxSku + ')');
    const list = readSheetObjects_('PackagingBoxMaster', true).filter(b => b.BoxCode && String(b.IsActive) !== 'false' && String(b.Status || 'ACTIVE').toUpperCase() === 'ACTIVE');
    return { isNew: isNew, boxCode: boxCode, boxMasters: list };
  } finally {
    lock.releaseLock();
  }
}

function deleteBoxMaster_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const code = String(payload.BoxCode || payload.boxCode || '').trim();
    if (!code) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัสกล่อง');
    updateRowObjectByKey_('PackagingBoxMaster', 'BoxCode', code, { Status: 'INACTIVE', IsActive: false, UpdatedAt: nowIso_(), UpdatedBy: user.Username });
    invalidateSheetCache_('PackagingBoxMaster');
    try { CacheService.getScriptCache().remove('MASTER_PackagingBoxMaster'); } catch (e) {}
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'MASTER', 'DELETE_BOX', 'PackagingBoxMaster', code, '', 'ปิดการใช้งานกล่อง ' + code);
    const list = readSheetObjects_('PackagingBoxMaster', true).filter(b => b.BoxCode && String(b.IsActive) !== 'false' && String(b.Status || 'ACTIVE').toUpperCase() === 'ACTIVE');
    return { boxCode: code, boxMasters: list };
  } finally {
    lock.releaseLock();
  }
}

function repairBoxMasterAndData_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    clearColumnDataValidation_('PackagingBoxMaster', 'BoxCode');
    clearColumnDataValidation_('ItemDetails', 'BoxCode');
    clearColumnDataValidation_('SalesOrderItems', 'BoxCode');
    clearColumnDataValidation_('ProductionJobs', 'BoxCode');
    try { SpreadsheetApp.flush(); } catch (eFl) {}

    ensureSheetColumns_('PackagingBoxMaster', ['BoxCode', 'BoxName', 'RollsPerCarton', 'WeightKg', 'BoxSKU', 'Status', 'IsActive', 'UpdatedAt', 'UpdatedBy']);
    const now = nowIso_();
    const boxRows = readSheetObjects_('PackagingBoxMaster', true);
    const boxSkuByCode = {};
    boxRows.forEach(function(b) {
      const k = String(b.BoxCode || '').replace(/^ิ/, '').trim().toUpperCase();
      if (k && String(b.BoxSKU || '').trim()) boxSkuByCode[k] = String(b.BoxSKU).trim();
    });

    ensureSheetColumns_('ItemDetails', ['BoxCode', 'BoxSKU']);
    const items = readSheetObjects_('ItemDetails', true);
    let itemsFixed = 0;
    items.forEach(function(it) {
      const rawBox = String(it.BoxCode || '');
      const cleanBox = rawBox.replace(/^ิ/, '').trim();
      const mappedSku = cleanBox ? (boxSkuByCode[cleanBox.toUpperCase()] || '') : '';
      const curSku = String(it.BoxSKU || '').trim();
      const needBoxFix = (rawBox !== cleanBox);
      const needSkuFix = (mappedSku && !curSku);
      if (needBoxFix || needSkuFix) {
        const keyCol = it.ItemID ? 'ItemID' : 'ItemCode';
        const keyVal = it.ItemID || it.ItemCode;
        if (keyVal) {
          updateRowObjectByKey_('ItemDetails', keyCol, keyVal, {
            BoxCode: cleanBox,
            BoxSKU: curSku || mappedSku,
            UpdatedAt: now,
            UpdatedBy: user.Username
          });
          itemsFixed++;
        }
      }
    });

    let soLinesFixed = 0;
    try {
      ensureSheetColumns_('SalesOrderItems', ['BoxCode', 'BoxSKU']);
      const soLines = readSheetObjects_('SalesOrderItems', true);
      soLines.forEach(function(ln) {
        const rawBox = String(ln.BoxCode || '');
        const cleanBox = rawBox.replace(/^ิ/, '').trim();
        const mappedSku = cleanBox ? (boxSkuByCode[cleanBox.toUpperCase()] || '') : '';
        const curSku = String(ln.BoxSKU || '').trim();
        if ((rawBox !== cleanBox || (mappedSku && !curSku)) && ln.SOItemID) {
          updateRowObjectByKey_('SalesOrderItems', 'SOItemID', ln.SOItemID, {
            BoxCode: cleanBox,
            BoxSKU: curSku || mappedSku
          });
          soLinesFixed++;
        }
      });
    } catch (eSo) {}

    let jobsFixed = 0;
    try {
      ensureSheetColumns_('ProductionJobs', ['BoxCode']);
      const jobs = readSheetObjects_('ProductionJobs', true);
      jobs.forEach(function(jb) {
        const rawBox = String(jb.BoxCode || '');
        const cleanBox = rawBox.replace(/^ิ/, '').trim();
        if (rawBox !== cleanBox && jb.JobID) {
          updateRowObjectByKey_('ProductionJobs', 'JobID', jb.JobID, { BoxCode: cleanBox });
          jobsFixed++;
        }
      });
    } catch (eJb) {}

    invalidateSheetCache_('PackagingBoxMaster');
    invalidateSheetCache_('ItemDetails');
    invalidateSheetCache_('SalesOrderItems');
    invalidateSheetCache_('ProductionJobs');
    try { CacheService.getScriptCache().remove('MASTER_PackagingBoxMaster'); } catch (e1) {}
    try { CacheService.getScriptCache().remove('MASTER_ItemDetails'); } catch (e2) {}
    invalidateProdCacheVersion_();

    writeAudit_(user.Username, user.RoleCode, 'MASTER', 'REPAIR_BOXES', 'PackagingBoxMaster', 'ALL', '',
      'ปลดล็อค Data Validation กล่อง + ซ่อม ItemDetails ' + itemsFixed + ' | SO ' + soLinesFixed + ' | JOB ' + jobsFixed);

    const list = readSheetObjects_('PackagingBoxMaster', true)
      .filter(b => b.BoxCode && String(b.IsActive) !== 'false' && String(b.Status || 'ACTIVE').toUpperCase() === 'ACTIVE')
      .map(b => ({ BoxCode: b.BoxCode, BoxName: b.BoxName, ProductType: b.ProductType, RollsPerCarton: Number(b.RollsPerCarton || 6), WeightKg: Number(b.WeightKg || 0), BoxSKU: String(b.BoxSKU || '').trim() }));

    return {
      itemsFixed: itemsFixed,
      soLinesFixed: soLinesFixed,
      jobsFixed: jobsFixed,
      boxMasters: list
    };
  } finally {
    lock.releaseLock();
  }
}

function saveCoreMaster_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureSheetColumns_('CoreMaster', ['CoreCode', 'CoreName', 'WeightKg', 'CoreSKU', 'IsActive', 'UpdatedAt', 'UpdatedBy']);
    const origCode = String(payload.originalCode || '').trim();
    const coreCode = String(payload.CoreCode || payload.coreCode || '').trim();
    const coreName = String(payload.CoreName || payload.coreName || coreCode).trim();
    const wtKg = Number(Number(payload.WeightKg || payload.weightKg || 0).toFixed(3));
    const coreSku = String(payload.CoreSKU || payload.coreSku || '').trim();
    if (!coreCode) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัสแกน (CoreCode)');

    const rows = readSheetObjects_('CoreMaster', true);
    const now = nowIso_();
    let isNew = true;
    if (origCode) {
      const target = rows.find(r => String(r.CoreCode || '').trim().toUpperCase() === origCode.toUpperCase());
      if (target) {
        if (coreCode.toUpperCase() !== origCode.toUpperCase() && rows.some(r => String(r.CoreCode || '').trim().toUpperCase() === coreCode.toUpperCase())) {
          throwAppError_('DUPLICATE', 'มีรหัสแกน ' + coreCode + ' อยู่ในระบบแล้ว');
        }
        updateRowObjectByKey_('CoreMaster', 'CoreCode', target.CoreCode, {
          CoreCode: coreCode, CoreName: coreName, WeightKg: wtKg, CoreSKU: coreSku, Status: 'ACTIVE', IsActive: true, UpdatedAt: now, UpdatedBy: user.Username
        });
        isNew = false;
      }
    }
    if (isNew) {
      if (rows.some(r => String(r.CoreCode || '').trim().toUpperCase() === coreCode.toUpperCase())) {
        throwAppError_('DUPLICATE', 'มีรหัสแกน ' + coreCode + ' อยู่ในระบบแล้ว');
      }
      appendRowObject_('CoreMaster', {
        CoreCode: coreCode, CoreName: coreName, WeightKg: wtKg, CoreSKU: coreSku, Status: 'ACTIVE', IsActive: true, UpdatedAt: now, UpdatedBy: user.Username
      });
    }
    invalidateSheetCache_('CoreMaster');
    invalidateProdCacheVersion_();
    clearColumnDataValidation_('CoreMaster', 'CoreCode');
    clearColumnDataValidation_('ItemDetails', 'CoreCode');
    clearColumnDataValidation_('SalesOrderItems', 'CoreCode');
    clearColumnDataValidation_('ProductionJobs', 'CoreCode');
    writeAudit_(user.Username, user.RoleCode, 'MASTER', isNew ? 'ADD_CORE' : 'UPDATE_CORE', 'CoreMaster', coreCode, '', (isNew ? 'เพิ่มแกน ' : 'แก้ไขแกน ') + coreCode + ' (' + wtKg + ' กก., SKU:' + coreSku + ')');
    const list = readSheetObjects_('CoreMaster', true).filter(c => c.CoreCode && String(c.IsActive) !== 'false' && String(c.Status || 'ACTIVE').toUpperCase() === 'ACTIVE');
    return { isNew: isNew, coreCode: coreCode, coreMasters: list };
  } finally {
    lock.releaseLock();
  }
}

function deleteCoreMaster_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const code = String(payload.CoreCode || payload.coreCode || '').trim();
    if (!code) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัสแกน');
    updateRowObjectByKey_('CoreMaster', 'CoreCode', code, { Status: 'INACTIVE', IsActive: false, UpdatedAt: nowIso_(), UpdatedBy: user.Username });
    invalidateSheetCache_('CoreMaster');
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'MASTER', 'DELETE_CORE', 'CoreMaster', code, '', 'ปิดการใช้งานแกน ' + code);
    const list = readSheetObjects_('CoreMaster', true).filter(c => c.CoreCode && String(c.IsActive) !== 'false' && String(c.Status || 'ACTIVE').toUpperCase() === 'ACTIVE');
    return { coreCode: code, coreMasters: list };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================
// V8.34: CANONICAL CORE SPEC RESOLVER & ONE-CLICK REPAIR TOOL
// Prevents 2-inch 50cm hand-roll cores (0.220..0.540 kg) from
// being mislabeled as CORE-3IN-50CM (3-inch 0.850 kg machine core).
// ============================================================
var STANDARD_50CM_CORES_ = [
  { CoreCode: 'CORE-2IN-50CM-220', CoreName: 'แกนกระดาษ 2 นิ้ว หน้ากว้าง 50 ซม. (0.220 กก.)', DiameterInch: 2, LengthMm: 500, WeightKg: 0.220, CoreSKU: '00-0331' },
  { CoreCode: 'CORE-2IN-50CM-270', CoreName: 'แกนกระดาษ 2 นิ้ว หน้ากว้าง 50 ซม. (0.270 กก.)', DiameterInch: 2, LengthMm: 500, WeightKg: 0.270, CoreSKU: '00-0168' },
  { CoreCode: 'CORE-2IN-50CM-310', CoreName: 'แกนกระดาษ 2 นิ้ว หน้ากว้าง 50 ซม. (0.310 กก.)', DiameterInch: 2, LengthMm: 500, WeightKg: 0.310, CoreSKU: '00-0167' },
  { CoreCode: 'CORE-2IN-50CM-400', CoreName: 'แกนกระดาษ 2 นิ้ว หน้ากว้าง 50 ซม. (0.400 กก.)', DiameterInch: 2, LengthMm: 500, WeightKg: 0.400, CoreSKU: '00-0169' },
  { CoreCode: 'CORE-2IN-50CM-540', CoreName: 'แกนกระดาษ 2 นิ้ว หน้ากว้าง 50 ซม. (0.540 กก.)', DiameterInch: 2, LengthMm: 500, WeightKg: 0.540, CoreSKU: '00-0224' },
  { CoreCode: 'CORE-3IN-50CM',     CoreName: 'แกนกระดาษ 3 นิ้ว หน้ากว้าง 50 ซม. (0.850 กก.)', DiameterInch: 3, LengthMm: 500, WeightKg: 0.850, CoreSKU: '00-0338' }
];

function resolveCanonicalCoreSpec_(coreCode, coreWeightKg, productType, itemCode, coreSku) {
  const rawCode = String(coreCode || '').trim();
  const upCode = rawCode.toUpperCase();
  const wt = Number(coreWeightKg || 0);
  const pType = String(productType || '').trim().toUpperCase();
  const iCode = String(itemCode || '').trim().toUpperCase();
  let outCode = rawCode;
  let outSku = String(coreSku || '').trim();
  let corrected = false;

  const isMachineRoll = (pType === 'MACHINE_ROLL' || iCode.indexOf('MR-') === 0);

  // Match exact standard 50cm 2-inch weight
  let std2InMatch = null;
  if (wt > 0 && wt < 0.65) {
    for (let i = 0; i < STANDARD_50CM_CORES_.length; i++) {
      const sc = STANDARD_50CM_CORES_[i];
      if (sc.DiameterInch === 2 && Math.abs(wt - sc.WeightKg) < 0.008) {
        std2InMatch = sc;
        break;
      }
    }
  }

  // Case 1: Mislabeled as CORE-3IN-50CM (or empty) on a non-machine roll with 2-inch weight (< 0.65 kg)
  if (!isMachineRoll && wt > 0 && wt < 0.65 && (upCode === 'CORE-3IN-50CM' || upCode === '' || upCode === '-')) {
    outCode = std2InMatch ? std2InMatch.CoreCode : 'CORE-2IN-50CM';
    if (std2InMatch && (!outSku || outSku === '00-0338')) {
      outSku = std2InMatch.CoreSKU;
    }
    corrected = (outCode !== rawCode) || (outSku !== String(coreSku || '').trim());
  } else if (!isMachineRoll && upCode.indexOf('CORE-3IN-') === 0 && upCode !== 'CORE-3IN-50CM') {
    // Case 1B: Hand Roll with wider width (e.g. 100CM like HR-24) mislabeled as CORE-3IN-100CM -> CORE-2IN-100CM
    outCode = upCode.replace(/^CORE-3IN-/, 'CORE-2IN-');
    if (outSku === '00-0338') outSku = '';
    corrected = true;
  } else if (upCode.indexOf('CORE-2IN-50CM') === 0 && std2InMatch) {
    // Already 2-inch 50cm: enrich missing CoreSKU from standard weight table
    if (!outSku) {
      outSku = std2InMatch.CoreSKU;
      corrected = true;
    }
  } else if (upCode === 'CORE-3IN-50CM' && (isMachineRoll || Math.abs(wt - 0.85) < 0.05)) {
    if (!outSku) {
      outSku = '00-0338';
      corrected = true;
    }
  }

  return { coreCode: outCode, coreSku: outSku, corrected: corrected };
}

function clearColumnDataValidation_(sheetName, colName) {
  try {
    const ss = getDb_();
    const ws = ss && ss.getSheetByName(sheetName);
    if (!ws) return;
    const lastCol = ws.getLastColumn();
    const maxRows = Math.max(ws.getMaxRows(), ws.getLastRow());
    if (lastCol < 1 || maxRows < 2) return;
    const headers = ws.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h || '').trim());
    const idx = headers.indexOf(colName);
    if (idx < 0) return;
    ws.getRange(2, idx + 1, maxRows - 1, 1).clearDataValidations();
  } catch (e) {}
}

function repairCoreMasterAndData_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    // Remove stale hardcoded Google Sheets Data Validation rules on CoreCode columns
    // (which reject newly added CORE-2IN-50CM-* values when writing to ItemDetails/SO/JOB)
    clearColumnDataValidation_('CoreMaster', 'CoreCode');
    clearColumnDataValidation_('ItemDetails', 'CoreCode');
    clearColumnDataValidation_('SalesOrderItems', 'CoreCode');
    clearColumnDataValidation_('ProductionJobs', 'CoreCode');
    try { SpreadsheetApp.flush(); } catch (eFl) {}

    ensureSheetColumns_('CoreMaster', ['CoreCode', 'CoreName', 'DiameterInch', 'LengthMm', 'WeightKg', 'CoreSKU', 'Status', 'IsActive', 'UpdatedAt', 'UpdatedBy']);
    const now = nowIso_();
    const coreRows = readSheetObjects_('CoreMaster', true);
    let coresAdded = 0;
    let coresUpdated = 0;

    STANDARD_50CM_CORES_.forEach(function(sc) {
      const hit = coreRows.find(r => String(r.CoreCode || '').trim().toUpperCase() === sc.CoreCode);
      if (!hit) {
        appendRowObject_('CoreMaster', {
          CoreCode: sc.CoreCode,
          CoreName: sc.CoreName,
          DiameterInch: sc.DiameterInch,
          LengthMm: sc.LengthMm,
          WeightKg: sc.WeightKg,
          CoreSKU: sc.CoreSKU,
          Status: 'ACTIVE',
          IsActive: true,
          UpdatedAt: now,
          UpdatedBy: user.Username
        });
        coresAdded++;
      } else if (!String(hit.CoreSKU || '').trim() || Number(hit.WeightKg || 0) <= 0 || String(hit.IsActive) === 'false') {
        updateRowObjectByKey_('CoreMaster', 'CoreCode', hit.CoreCode, {
          CoreName: hit.CoreName || sc.CoreName,
          DiameterInch: Number(hit.DiameterInch || 0) || sc.DiameterInch,
          LengthMm: Number(hit.LengthMm || 0) || sc.LengthMm,
          WeightKg: Number(hit.WeightKg || 0) > 0 ? Number(hit.WeightKg) : sc.WeightKg,
          CoreSKU: String(hit.CoreSKU || '').trim() || sc.CoreSKU,
          Status: 'ACTIVE',
          IsActive: true,
          UpdatedAt: now,
          UpdatedBy: user.Username
        });
        coresUpdated++;
      }
    });

    // Repair ItemDetails
    ensureSheetColumns_('ItemDetails', ['CoreCode', 'CoreSKU', 'CoreWeightKg']);
    const items = readSheetObjects_('ItemDetails', true);
    let itemsFixed = 0;
    items.forEach(function(it) {
      const res = resolveCanonicalCoreSpec_(it.CoreCode, it.CoreWeightKg, it.ProductType, it.ItemCode, it.CoreSKU);
      if (res.corrected) {
        const keyCol = it.ItemID ? 'ItemID' : 'ItemCode';
        const keyVal = it.ItemID || it.ItemCode;
        if (keyVal) {
          updateRowObjectByKey_('ItemDetails', keyCol, keyVal, {
            CoreCode: res.coreCode,
            CoreSKU: res.coreSku || it.CoreSKU || '',
            UpdatedAt: now,
            UpdatedBy: user.Username
          });
          itemsFixed++;
        }
      }
    });

    // Repair SalesOrderItems
    let soLinesFixed = 0;
    try {
      ensureSheetColumns_('SalesOrderItems', ['CoreCode', 'CoreSKU', 'CoreWeightKg']);
      const soLines = readSheetObjects_('SalesOrderItems', true);
      soLines.forEach(function(ln) {
        const res = resolveCanonicalCoreSpec_(ln.CoreCode, ln.CoreWeightKg, ln.ProductType, ln.ItemCode, ln.CoreSKU);
        if (res.corrected && ln.SOItemID) {
          updateRowObjectByKey_('SalesOrderItems', 'SOItemID', ln.SOItemID, {
            CoreCode: res.coreCode,
            CoreSKU: res.coreSku || ln.CoreSKU || ''
          });
          soLinesFixed++;
        }
      });
    } catch (eSo) {}

    // Repair ProductionJobs
    let jobsFixed = 0;
    try {
      ensureSheetColumns_('ProductionJobs', ['CoreCode', 'CoreWeightKg']);
      const jobs = readSheetObjects_('ProductionJobs', true);
      jobs.forEach(function(jb) {
        const res = resolveCanonicalCoreSpec_(jb.CoreCode, jb.CoreWeightKg, jb.ProductType, jb.ItemCode, jb.CoreSKU);
        if (res.corrected && jb.JobID) {
          updateRowObjectByKey_('ProductionJobs', 'JobID', jb.JobID, {
            CoreCode: res.coreCode
          });
          jobsFixed++;
        }
      });
    } catch (eJb) {}

    invalidateSheetCache_('CoreMaster');
    invalidateSheetCache_('ItemDetails');
    invalidateSheetCache_('SalesOrderItems');
    invalidateSheetCache_('ProductionJobs');
    try { CacheService.getScriptCache().remove('MASTER_CoreMaster'); } catch (e1) {}
    try { CacheService.getScriptCache().remove('MASTER_ItemDetails'); } catch (e2) {}
    invalidateProdCacheVersion_();

    writeAudit_(user.Username, user.RoleCode, 'MASTER', 'REPAIR_CORES', 'CoreMaster', 'ALL', '',
      'เติมแกน 2 นิ้ว 50 ซม. +' + coresAdded + ' อัปเดต ' + coresUpdated + ' | ซ่อม ItemDetails ' + itemsFixed + ' | SO ' + soLinesFixed + ' | JOB ' + jobsFixed);

    const list = readSheetObjects_('CoreMaster', true)
      .filter(c => c.CoreCode && String(c.IsActive) !== 'false' && String(c.Status || 'ACTIVE').toUpperCase() === 'ACTIVE')
      .map(c => ({ CoreCode: c.CoreCode, CoreName: c.CoreName, DiameterInch: Number(c.DiameterInch || 0), WeightKg: Number(c.WeightKg || 0), LengthMm: Number(c.LengthMm || 0), CoreSKU: String(c.CoreSKU || '').trim() }));

    return {
      coresAdded: coresAdded,
      coresUpdated: coresUpdated,
      itemsFixed: itemsFixed,
      soLinesFixed: soLinesFixed,
      jobsFixed: jobsFixed,
      coreMasters: list
    };
  } finally {
    lock.releaseLock();
  }
}

function resetTransactionsForGoLive_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const confirmText = String((payload && payload.confirmText) || '').trim().toUpperCase();
    if (confirmText !== 'RESET-GOLIVE') {
      throwAppError_('CONFIRM_REQUIRED', 'กรุณาพิมพ์คำยืนยัน RESET-GOLIVE ให้ถูกต้อง');
    }
    const ss = getDb_();
    // Transaction sheets ONLY — ALL Master sheets (Customers, ItemDetails, CoreMaster, PackagingBoxMaster,
    // SupplyProductsMaster, MachineMaster, ShiftMaster, EmployeeMaster, Users, SystemSettings) are 100% preserved!
    const txSheets = [
      'Quotations', 'QuotationItems', 'SalesOrders', 'SalesOrderItems', 'SampleRequests',
      'ProductionJobs', 'JumboProduction', 'DailyResinRequests', 'MixingRuns',
      'ProductionEntries', 'ProductionWorkers', 'FinishedLots',
      'Transfers', 'TransferItems', 'OutboundQueue', 'Approvals', 'ApprovalLogs',
      'Notifications', 'Sequences', 'ErrorLogs'
    ];
    let clearedSheets = 0;
    let totalRowsRemoved = 0;
    txSheets.forEach(function(name) {
      const ws = ss.getSheetByName(name);
      if (!ws) return;
      const lastRow = ws.getLastRow();
      if (lastRow > 1) {
        totalRowsRemoved += (lastRow - 1);
        ws.deleteRows(2, lastRow - 1);
        clearedSheets++;
      }
      try { invalidateSheetCache_(name); } catch (e) {}
    });
    try { SpreadsheetApp.flush(); } catch (e) {}
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'SYSTEM', 'GOLIVE_RESET', 'ALL_TX', 'RESET-GOLIVE', '',
      'ล้างข้อมูลทดลองเป็น 0 รอวัน Cut-off (' + clearedSheets + ' ชีต / ' + totalRowsRemoved + ' แถว) — Master Data คงเดิม 100%');
    return {
      clearedSheets: clearedSheets,
      totalRowsRemoved: totalRowsRemoved,
      message: 'ล้างข้อมูลทดลองเป็น 0 เรียบร้อยแล้ว (' + clearedSheets + ' ชีต / ' + totalRowsRemoved + ' แถว) — ข้อมูลมาตรฐาน (Master Data) อยู่ครบ 100%'
    };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================
// V8.33.5: EXPRESS CUSTOMER CSV IMPORTER (1F3.csv — 310 ACTIVE + 124 INACTIVE)
// ============================================================
function parseCsvLineSimple_(line) {
  const out = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === ',' && !inQ) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function normCustNameForMatch_(name) {
  return String(name || '').toLowerCase()
    .replace(/บริษัท|หจก\.?|ห้างหุ้นส่วนจำกัด|จำกัด|\(มหาชน\)|\(ประเทศไทย\)|\(ไทยแลนด์\)|บจก\.?/g, '')
    .replace(/[\s\.\-\(\)]+/g, '');
}

function normalizeTaxIdKey_(val) {
  const digits = String(val || '').replace(/\D+/g, '');
  return digits.length >= 10 ? digits : '';
}

function upsertExpressCustomersIntoSheet_(actorName, actorRole, incomingItems, sourceTag, auditTarget) {
  const list = Array.isArray(incomingItems) ? incomingItems : [];
  if (list.length === 0) {
    return { totalParsed: 0, updatedCount: 0, insertedCount: 0, inactiveCount: 0, syncedCodes: [] };
  }
  ensureSheetColumns_('Customers', [
    'CustomerID', 'CustomerCode', 'ExpressCode', 'CustomerName', 'TaxID', 'SalesCode', 'SalesUsername',
    'SalesOwnerName', 'CustomerType', 'CreditTermDays', 'CreditLimit', 'PaymentCondition',
    'ContactPerson', 'Phone', 'Email', 'BillingAddress', 'ShippingAddress', 'BillingNote', 'AccountNo',
    'Status', 'IsActive', 'UpdatedAt', 'UpdatedBy'
  ]);

  const existing = readSheetObjects_('Customers', true);
  const byExpress = {};
  const byTaxId = {};
  const byNormName = {};
  let maxCustNum = existing.length;
  existing.forEach(c => {
    const rawEc = String(c.ExpressCode || '').trim();
    const ec = /^\d{1,4}$/.test(rawEc) ? rawEc.padStart(4, '0') : rawEc;
    if (ec) byExpress[ec] = c;
    const tx = normalizeTaxIdKey_(c.TaxID);
    if (tx && !byTaxId[tx]) byTaxId[tx] = c;
    const nk = normCustNameForMatch_(c.CustomerName);
    if (nk && !byNormName[nk]) byNormName[nk] = c;
    const cm = String(c.CustomerCode || '').match(/(\d+)$/);
    if (cm && Number(cm[1]) > maxCustNum) maxCustNum = Number(cm[1]);
  });

  const now = nowIso_();
  let updatedCount = 0, insertedCount = 0, inactiveCount = 0;
  const syncedCodes = [];

  list.forEach(r => {
    const rawCode = String(r.ExpressCode || r.express_code || r.CUSCOD || '').trim();
    const expCode = /^\d{1,4}$/.test(rawCode) ? rawCode.padStart(4, '0') : rawCode;
    const name = String(r.CustomerName || r.customer_name || r.CUSNAM || '').trim();
    if (!expCode || !name) return;

    const rawStatus = String(r.Status || r.status || 'ACTIVE').trim().toUpperCase();
    const status = rawStatus === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
    if (status === 'INACTIVE') inactiveCount++;

    const rawTax = String(r.TaxID || r.tax_id || r.TAXID || '').trim();
    const txKey = normalizeTaxIdKey_(rawTax);
    const nk = normCustNameForMatch_(name);
    const hit = byExpress[expCode]
      || (txKey && byTaxId[txKey])
      || (nk && byNormName[nk] && !byNormName[nk].ExpressCode ? byNormName[nk] : null);

    const creditDays = Number(r.CreditTermDays !== undefined ? r.CreditTermDays : (r.credit_days !== undefined ? r.credit_days : (r.PAYTRM !== undefined ? r.PAYTRM : 0)));
    const creditLimit = Number(r.CreditLimit !== undefined ? r.CreditLimit : (r.credit_limit_thb !== undefined ? r.credit_limit_thb : (r.CRLINE !== undefined ? r.CRLINE : 0)));
    const billAddr = String(r.BillingAddress || r.address || r.ADDR01 || '').trim();
    const shipAddr = String(r.ShippingAddress || r.shipping_address || '').trim();
    const salesCode = String(r.SalesCode || r.sales_owner || r.SLMCOD || '').trim();
    const salesUser = String(r.SalesUsername || '').trim();
    const salesOwnerName = String(r.SalesOwnerName || '').trim();
    const custType = String(r.CustomerType || r.customer_type || '').trim();
    const payCond = String(r.PaymentCondition || r.payment_schedule || '').trim();
    const contact = String(r.ContactPerson || r.contact_name || r.CONTACT || '').trim();
    const phone = String(r.Phone || r.phone || r.TELNUM || '').trim();
    const email = String(r.Email || r.email || '').trim();
    const billNote = String(r.BillingNote || r.billing_schedule || '').trim();
    const accNo = String(r.AccountNo || '').trim();

    if (hit && hit.CustomerID) {
      const patch = {
        ExpressCode: expCode,
        CustomerName: name,
        CreditTermDays: isNaN(creditDays) ? Number(hit.CreditTermDays || 0) : Math.max(0, Math.round(creditDays)),
        CreditLimit: isNaN(creditLimit) ? Number(hit.CreditLimit || 0) : Math.max(0, creditLimit),
        Status: status,
        IsActive: status === 'ACTIVE',
        UpdatedAt: now,
        UpdatedBy: sourceTag || actorName
      };
      if (rawTax && rawTax !== '-') patch.TaxID = rawTax;
      if (salesCode) patch.SalesCode = salesCode;
      if (salesUser) patch.SalesUsername = salesUser;
      if (salesOwnerName) patch.SalesOwnerName = salesOwnerName;
      if (custType) patch.CustomerType = custType;
      if (payCond) patch.PaymentCondition = payCond;
      if (contact && contact !== '-') patch.ContactPerson = contact;
      if (phone && phone !== '-') patch.Phone = phone;
      if (email && email !== '-') patch.Email = email;
      if (billAddr && billAddr !== '-') patch.BillingAddress = billAddr;
      if (shipAddr && shipAddr !== '-') patch.ShippingAddress = shipAddr;
      else if (billAddr && billAddr !== '-' && (!hit.ShippingAddress || hit.ShippingAddress === '-')) patch.ShippingAddress = billAddr;
      if (billNote && billNote !== '-') patch.BillingNote = billNote;
      if (accNo) patch.AccountNo = accNo;

      updateRowObjectByKey_('Customers', 'CustomerID', hit.CustomerID, patch);
      const merged = Object.assign({}, hit, patch);
      byExpress[expCode] = merged;
      if (txKey) byTaxId[txKey] = merged;
      updatedCount++;
    } else {
      maxCustNum++;
      const newRec = {
        CustomerID: generateUuid_('CUST'),
        CustomerCode: expCode,
        ExpressCode: expCode,
        CustomerName: name,
        TaxID: rawTax,
        SalesCode: salesCode,
        SalesUsername: salesUser,
        SalesOwnerName: salesOwnerName,
        CustomerType: custType || (creditDays === 0 ? 'ลูกค้าขายเงินสดเท่านั้น' : 'ลูกค้าประจำ'),
        CreditTermDays: isNaN(creditDays) ? 0 : Math.max(0, Math.round(creditDays)),
        CreditLimit: isNaN(creditLimit) ? 0 : Math.max(0, creditLimit),
        PaymentCondition: payCond || (creditDays > 0 ? ('เครดิต ' + Math.round(creditDays) + ' วัน') : 'เงินสด'),
        ContactPerson: contact,
        Phone: phone,
        Email: email,
        BillingAddress: billAddr,
        ShippingAddress: shipAddr || billAddr,
        BillingNote: billNote,
        AccountNo: accNo,
        Status: status,
        IsActive: status === 'ACTIVE',
        CreatedAt: now,
        CreatedBy: sourceTag || actorName,
        UpdatedAt: now,
        UpdatedBy: sourceTag || actorName
      };
      appendRowObject_('Customers', newRec);
      byExpress[expCode] = newRec;
      if (txKey) byTaxId[txKey] = newRec;
      insertedCount++;
    }
    syncedCodes.push(expCode);
  });

  invalidateSheetCache_('Customers');
  try { CacheService.getScriptCache().remove('MASTER_Customers'); } catch (e) {}
  invalidateProdCacheVersion_();
  writeAudit_(
    actorName || 'EXPRESS_SYNC',
    actorRole || 'SYSTEM',
    'CUSTOMERS',
    'IMPORT_EXPRESS',
    'Customers',
    auditTarget || 'EXPRESS_SYNC',
    '',
    'ซิงก์/นำเข้าลูกค้า Express ' + list.length + ' ราย (อัปเดต ' + updatedCount + ', เพิ่มใหม่ ' + insertedCount + ', Inactive ' + inactiveCount + ')'
  );
  return { totalParsed: list.length, updatedCount: updatedCount, insertedCount: insertedCount, inactiveCount: inactiveCount, syncedCodes: syncedCodes };
}

function syncExpressCustomersBatch_(items, sourceTag) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    return upsertExpressCustomersIntoSheet_(sourceTag || 'EXPRESS_SYNC', 'SYSTEM', items, sourceTag || 'EXPRESS_SYNC', 'EXPRESS_DBF_API');
  } finally {
    lock.releaseLock();
  }
}

function importExpressCustomers_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const csvText = String((payload && payload.csvText) || '').trim();
    if (!csvText) throwAppError_('INVALID_INPUT', 'กรุณาวางหรืออัปโหลดข้อมูล CSV ลูกค้าจาก Express (1F3.csv)');
    const lines = csvText.split(/\r?\n/);
    let hdr = null;
    const parsed = [];
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i].trim();
      if (!raw) continue;
      const cols = parseCsvLineSimple_(raw);
      if (cols[0] === 'ExpressCode' && cols[1] === 'CustomerName') {
        hdr = cols;
        continue;
      }
      if (!hdr) continue;
      if (hdr.indexOf('RawEmail_FromExpress') >= 0) continue;
      if (cols.length < 4) continue;
      const rec = {};
      hdr.forEach((h, idx) => { rec[h] = cols[idx] !== undefined ? cols[idx] : ''; });
      const expCode = String(rec.ExpressCode || '').trim();
      const name = String(rec.CustomerName || '').trim();
      if (!expCode || !name || !/^\d{3,6}$/.test(expCode)) continue;
      parsed.push(rec);
    }
    if (parsed.length === 0) throwAppError_('INVALID_INPUT', 'ไม่พบแถวข้อมูลลูกค้าที่ขึ้นต้นด้วย ExpressCode,CustomerName ในไฟล์ที่ส่งมา');
    return upsertExpressCustomersIntoSheet_(user.Username, user.RoleCode, parsed, user.Username, '1F3_CSV');
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// [FIX #5: DAILY REGRIND RECEIPTS & SHIFT SCRAP MASS BALANCE]
// ============================================================================
function ensureRegrindReceiptsSchema_() {
  const ss = getDb_();
  let ws = ss.getSheetByName('RegrindReceipts');
  if (!ws) {
    ws = ss.insertSheet('RegrindReceipts');
    ws.appendRow([
      'RegrindReceiptID', 'ReceiptNo', 'ReceiptDate', 'ShiftCode',
      'InputScrapKg', 'OutputRegrindKg', 'GrindingLossKg', 'GrindingLossPct',
      'MaterialGrade', 'Note', 'RecordedBy', 'Status', 'CreatedAt'
    ]);
  }
  return ws;
}

function getRegrindReceipts_(params) {
  ensureRegrindReceiptsSchema_();
  const list = readSheetObjects_('RegrindReceipts')
    .filter(r => String(r.Status || 'ACTIVE').toUpperCase() !== 'CANCELLED')
    .sort((a, b) => String(b.CreatedAt || b.ReceiptDate || '').localeCompare(String(a.CreatedAt || a.ReceiptDate || '')));
  const limit = Math.min(200, Math.max(10, Number((params && params.limit) || 50)));
  const totalInput = list.reduce((s, r) => s + Number(r.InputScrapKg || 0), 0);
  const totalOutput = list.reduce((s, r) => s + Number(r.OutputRegrindKg || 0), 0);
  const totalLoss = Math.max(0, totalInput - totalOutput);
  return {
    items: list.slice(0, limit),
    summary: {
      count: list.length,
      totalInputKg: Number(totalInput.toFixed(2)),
      totalOutputKg: Number(totalOutput.toFixed(2)),
      totalLossKg: Number(totalLoss.toFixed(2)),
      avgLossPct: totalInput > 0 ? Number(((totalLoss / totalInput) * 100).toFixed(2)) : 0
    }
  };
}

function recordRegrindReceipt_(user, payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureRegrindReceiptsSchema_();
    const outKg = Number(payload.outputRegrindKg || 0);
    const inKg = Number(payload.inputScrapKg || 0) > 0 ? Number(payload.inputScrapKg) : outKg;
    if (!Number.isFinite(outKg) || outKg <= 0) {
      throwAppError_('INVALID_QTY', 'กรุณาระบุน้ำหนักเม็ดบดที่ได้จริง (กก.) มากกว่า 0');
    }
    const lossKg = Math.max(0, Number((inKg - outKg).toFixed(2)));
    const lossPct = inKg > 0 ? Number(((lossKg / inKg) * 100).toFixed(2)) : 0;
    const recId = generateUuid_('RGR');
    const recNo = nextSequence_('RGR');
    const now = nowIso_();
    const row = {
      RegrindReceiptID: recId,
      ReceiptNo: recNo,
      ReceiptDate: String(payload.receiptDate || todayStr_()).slice(0, 10),
      ShiftCode: String(payload.shiftCode || 'SHIFT-A').trim(),
      InputScrapKg: Number(inKg.toFixed(2)),
      OutputRegrindKg: Number(outKg.toFixed(2)),
      GrindingLossKg: lossKg,
      GrindingLossPct: lossPct,
      MaterialGrade: String(payload.materialGrade || 'เม็ดบดใส (LLDPE Regrind)').trim(),
      Note: String(payload.note || '').trim(),
      RecordedBy: user.FullName || user.Username,
      Status: 'ACTIVE',
      CreatedAt: now
    };
    appendRowObject_('RegrindReceipts', row);
    invalidateSheetCache_('RegrindReceipts');
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'RESIN_MIXING', 'RECORD_REGRIND_RECEIPT', 'RegrindReceipts', recId, '', 'รับเข้าเม็ดบด ' + recNo + ' (' + outKg.toFixed(2) + ' กก., สูญเสียบด ' + lossPct + '%)');
    return { receipt: row, receiptNo: recNo };
  } finally {
    lock.releaseLock();
  }
}

function getTodayShiftClosingStatuses_(targetDate) {
  const recDate = String(targetDate || todayStr_()).slice(0, 10);
  const out = {
    date: recDate,
    'SHIFT-A': { closed: false, closedBy: '', closedAt: '', scrapKg: 0, offSpecRolls: 0 },
    'SHIFT-B': { closed: false, closedBy: '', closedAt: '', scrapKg: 0, offSpecRolls: 0 }
  };
  try {
    const rows = readSheetObjects_('QualityRecords');
    rows.forEach(r => {
      const d = String(r.RecordDate || '').slice(0, 10);
      const rt = String(r.RecordType || '').toUpperCase();
      if (d !== recDate) return;
      if (rt !== 'SHIFT_CLOSING' && rt !== 'SHIFT_SCRAP_SUMMARY') return;
      const sh = String(r.ShiftCode || 'SHIFT-A').toUpperCase();
      if (!out[sh]) return;
      out[sh] = {
        closed: true,
        closedBy: String(r.RecordedBy || ''),
        closedAt: String(r.CreatedAt || ''),
        scrapKg: Number((Number(out[sh].scrapKg || 0) + Number(r.ScrapKg || 0)).toFixed(2)),
        offSpecRolls: Number(out[sh].offSpecRolls || 0) + Number(r.RollsQty || 0)
      };
    });
  } catch (e) {}
  return out;
}

function getShiftClosingSummary_(payload) {
  const recDate = String((payload && payload.recordDate) || todayStr_()).slice(0, 10);
  const shiftCode = String((payload && payload.shiftCode) || 'SHIFT-A').trim().toUpperCase();
  const isSameShift_ = (val) => {
    const s = String(val || '').trim().toUpperCase();
    if (!s) return shiftCode === 'SHIFT-A';
    if (s === shiftCode) return true;
    if (shiftCode === 'SHIFT-A' && (s.indexOf('เช้า') >= 0 || s === 'A' || s === 'DAY')) return true;
    if (shiftCode === 'SHIFT-B' && (s.indexOf('ดึก') >= 0 || s === 'B' || s === 'NIGHT')) return true;
    return false;
  };
  let jumboRolls = 0, jumboKg = 0;
  try {
    readSheetObjects_('JumboProduction').forEach(j => {
      if (String(j.Status || '').toUpperCase() === 'CANCELLED') return;
      const d = String(j.ProductionDate || j.CreatedAt || '').slice(0, 10);
      if (d === recDate && isSameShift_(j.Shift || j.ShiftCode)) {
        jumboRolls += Math.max(1, Number(j.RollCount || 1));
        jumboKg += Number(j.ActualWeightKg || j.WeightKG || j.InitialWeightKg || 0);
      }
    });
  } catch (e) {}

  let fgGoodRolls = 0, fgWeightKg = 0, fgInlineScrapKg = 0, fgInlineOffRolls = 0;
  let pendingTransferLotsCount = 0, pendingTransferRolls = 0;
  try {
    readSheetObjects_('FinishedLots').forEach(l => {
      const st = String(l.Status || '').toUpperCase();
      if (['CANCELLED', 'CANCELED', 'REJECTED', 'VOID'].indexOf(st) >= 0) return;
      const avail = Number(l.AvailableForTransferQty || 0);
      if (avail > 0 && st === 'READY_FOR_TRANSFER') {
        pendingTransferLotsCount++;
        pendingTransferRolls += avail;
      }
      const d = String(l.ProductionDate || l.CreatedAt || '').slice(0, 10);
      if (d === recDate && isSameShift_(l.Shift || l.ShiftCode)) {
        fgGoodRolls += Number(l.GoodRolls || 0);
        fgWeightKg += Number(l.WeightKG || 0);
        fgInlineScrapKg += Number(l.ScrapWeightKg || 0);
        fgInlineOffRolls += Number(l.OffGradeRolls || 0);
      }
    });
  } catch (e) {}

  const pendingJobs = [];
  try {
    const prodByJob = {};
    readSheetObjects_('FinishedLots').forEach(l => {
      const st = String(l.Status || '').toUpperCase();
      if (['CANCELLED', 'CANCELED', 'REJECTED', 'VOID'].indexOf(st) >= 0) return;
      const jid = String(l.JobID || '').trim();
      if (jid) prodByJob[jid] = (prodByJob[jid] || 0) + Number(l.GoodRolls || 0);
    });
    readSheetObjects_('ProductionJobs').forEach(j => {
      const st = String(j.JobStatus || '').toUpperCase();
      if (st === 'CLOSED' || st === 'CANCELLED') return;
      const targetQ = Math.max(0, Number(j.TargetQuantity || 0));
      const prodQ = Number(prodByJob[String(j.JobID || '').trim()] || j.ProducedQty || 0);
      const remQ = Math.max(0, targetQ - prodQ);
      if (remQ > 0) {
        pendingJobs.push({
          jobId: j.JobID,
          jobNo: j.JOBNumber || j.JobID,
          customerName: j.CustomerName || '-',
          itemCode: j.ItemCode || '',
          dueDate: String(j.DueDate || '').slice(0, 10),
          producedQty: prodQ,
          targetQty: targetQ,
          remainingQty: remQ
        });
      }
    });
    pendingJobs.sort((a, b) => String(a.dueDate || '9999-12-31').localeCompare(String(b.dueDate || '9999-12-31')) || String(a.jobNo || '').localeCompare(String(b.jobNo || '')));
  } catch (e) {}

  return {
    recordDate: recDate,
    shiftCode: shiftCode,
    jumboRolls: jumboRolls,
    jumboKg: Number(jumboKg.toFixed(2)),
    fgGoodRolls: fgGoodRolls,
    fgWeightKg: Number(fgWeightKg.toFixed(2)),
    fgInlineScrapKg: Number(fgInlineScrapKg.toFixed(2)),
    fgInlineOffRolls: fgInlineOffRolls,
    pendingTransferLotsCount: pendingTransferLotsCount,
    pendingTransferRolls: pendingTransferRolls,
    pendingJobs: pendingJobs.slice(0, 12),
    todayShiftStatuses: getTodayShiftClosingStatuses_(recDate)
  };
}

function recordShiftScrapSummary_(user, payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const isShiftClose = payload.isShiftClose === true;
    const scrapKg = Math.max(0, Number(payload.scrapKg || 0));
    const offSpecRolls = Math.max(0, Math.round(Number(payload.offSpecRolls || 0)));
    const offSpecKg = Math.max(0, Number(payload.offSpecKg || 0));
    const totalWeightKg = Number((scrapKg + offSpecKg).toFixed(2));
    if (!isShiftClose && totalWeightKg <= 0 && offSpecRolls <= 0) {
      throwAppError_('INVALID_INPUT', 'กรุณาระบุน้ำหนักเศษ Scrap หรือจำนวน/น้ำหนักม้วนตกเกรดอย่างน้อย 1 รายการ');
    }
    const ss = getDb_();
    let ws = ss.getSheetByName('QualityRecords');
    if (!ws) {
      ws = ss.insertSheet('QualityRecords');
      ws.appendRow(['QualityID', 'RecordDate', 'ShiftCode', 'MachineCode', 'JobID', 'JobNo', 'LOTNo', 'RecordType', 'DefectCategory', 'RollsQty', 'WeightKg', 'ScrapKg', 'OffSpecKg', 'Disposition', 'Remark', 'RecordedBy', 'CreatedAt']);
    }
    const qId = generateUuid_('QSC');
    const now = nowIso_();
    const recDate = String(payload.recordDate || todayStr_()).slice(0, 10);
    const shiftCode = String(payload.shiftCode || 'SHIFT-A').trim();
    if (isShiftClose) {
      const existingSt = getTodayShiftClosingStatuses_(recDate)[shiftCode.toUpperCase()];
      if (existingSt && existingSt.closed) {
        throwAppError_('SHIFT_ALREADY_CLOSED', 'กะ ' + shiftCode + ' วันที่ ' + recDate + ' ปิดกะเรียบร้อยแล้วโดย ' + (existingSt.closedBy || '-') + ' ไม่สามารถปิดซ้ำได้');
      }
    }
    const machineCode = String(payload.machineCode || 'ALL').trim();
    const jobNo = String(payload.jobNo || '').trim();
    const disp = String(payload.disposition || 'REGRIND').trim();
    const userRemark = String(payload.remark || '').trim();
    const remark = userRemark || ((isShiftClose ? 'ปิดกะ ' : 'สรุปยอดประจำกะ ') + shiftCode + ': เศษ Scrap ' + scrapKg.toFixed(2) + ' กก. / ม้วนตกเกรด ' + offSpecRolls + ' ม้วน (' + offSpecKg.toFixed(2) + ' กก.)');
    const closedByName = user.FullName || user.Username;
    appendRowObject_('QualityRecords', {
      QualityID: qId,
      RecordDate: recDate,
      ShiftCode: shiftCode,
      MachineCode: machineCode,
      JobID: String(payload.jobId || '').trim(),
      JobNo: jobNo,
      LOTNo: '',
      RecordType: isShiftClose ? 'SHIFT_CLOSING' : 'SHIFT_SCRAP_SUMMARY',
      DefectCategory: String(payload.defectCategory || (isShiftClose ? 'ปิดกะ & สรุปเศษ/ตกเกรดประจำกะ' : 'สรุปเศษ/ตกเกรดประจำกะ')).trim(),
      RollsQty: offSpecRolls,
      WeightKg: totalWeightKg,
      ScrapKg: Number(scrapKg.toFixed(2)),
      OffSpecKg: Number(offSpecKg.toFixed(2)),
      Disposition: disp,
      Remark: remark,
      RecordedBy: closedByName,
      CreatedAt: now
    });
    invalidateSheetCache_('QualityRecords');
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'QUALITY', isShiftClose ? 'SHIFT_CLOSING' : 'SHIFT_SCRAP_SUMMARY', 'QualityRecords', qId, '', remark);

    const summary = getShiftClosingSummary_({ recordDate: recDate, shiftCode: shiftCode });
    let telegramSent = false;
    if (isShiftClose && typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendShiftClosingAlert === 'function') {
      try {
        JSV_NOTIFY.sendShiftClosingAlert({
          recordDate: recDate,
          shiftCode: shiftCode,
          jumboRolls: summary.jumboRolls,
          jumboKg: summary.jumboKg,
          fgGoodRolls: summary.fgGoodRolls,
          fgWeightKg: summary.fgWeightKg,
          scrapKg: Number((scrapKg + summary.fgInlineScrapKg).toFixed(2)),
          offSpecRolls: offSpecRolls + summary.fgInlineOffRolls,
          offSpecKg: Number(offSpecKg.toFixed(2)),
          disposition: disp,
          pendingTransferLotsCount: summary.pendingTransferLotsCount,
          pendingTransferRolls: summary.pendingTransferRolls,
          pendingJobs: summary.pendingJobs || [],
          remark: userRemark,
          closedBy: closedByName
        });
        telegramSent = true;
      } catch (tgErr) {}
    }

    return {
      qualityId: qId,
      isShiftClose: isShiftClose,
      recordDate: recDate,
      shiftCode: shiftCode,
      totalWeightKg: totalWeightKg,
      scrapKg: scrapKg,
      offSpecRolls: offSpecRolls,
      offSpecKg: offSpecKg,
      disposition: disp,
      closedBy: closedByName,
      closedAt: now,
      telegramSent: telegramSent,
      shiftSummary: summary
    };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// [FIX #6: SEQUENTIAL PALLET TAGS ACROSS SHIFTS + ONE-CLICK IMS TRANSFER]
// ============================================================================
function ensurePalletTagsSchema_() {
  const ss = getDb_();
  let ws = ss.getSheetByName('PalletTags');
  if (!ws) {
    ws = ss.insertSheet('PalletTags');
    ws.appendRow([
      'PalletTagID', 'JobID', 'JOBNumber', 'SONumber', 'CustomerName', 'ItemCode', 'ItemName',
      'PalletNo', 'PlannedTotalPallets', 'RollsQty', 'CartonsText', 'WeightKg',
      'ShiftCode', 'SpecialNote', 'TransferID', 'TransferNo', 'Status', 'CreatedAt', 'CreatedBy'
    ]);
  }
  return ws;
}

function getJobPalletTags_(params) {
  ensurePalletTagsSchema_();
  const jobId = String((params && params.jobId) || '').trim();
  if (!jobId) throwAppError_('INVALID_INPUT', 'กรุณาระบุ JobID');
  const tags = readSheetObjects_('PalletTags')
    .filter(t => String(t.JobID || '').trim() === jobId && String(t.Status || 'PRINTED').toUpperCase() !== 'CANCELLED')
    .sort((a, b) => Number(a.PalletNo || 0) - Number(b.PalletNo || 0));

  const maxNo = tags.reduce((mx, t) => Math.max(mx, Number(t.PalletNo || 0)), 0);
  const taggedRolls = tags.reduce((s, t) => s + Number(t.RollsQty || 0), 0);

  // Compute ready-to-transfer FinishedLots for this Job
  const lots = readSheetObjects_('FinishedLots', true);
  const transfers = readSheetObjects_('Transfers', true);
  const existingLines = readSheetObjects_('TransferLines', true);
  const mirrors = readSheetObjects_('TransferReceiptsMirror', true);
  const liveState = computeFinishedLotTransferState_(lots, transfers, existingLines, mirrors);
  const readyLots = lots
    .filter(l => String(l.JobID || '').trim() === jobId && isFinishedLotActiveStatus_(String(l.Status || '').trim().toUpperCase()))
    .map(l => {
      const avail = liveState.byLotId[String(l.FinishedLotID)] ? Number(liveState.byLotId[String(l.FinishedLotID)].availableQty || 0) : 0;
      return { finishedLotId: l.FinishedLotID, lotNo: l.LOTNo, availableQty: avail, weightKg: Number(l.WeightKG || 0) };
    })
    .filter(x => x.availableQty > 0);
  const readyRollsTotal = readyLots.reduce((s, x) => s + x.availableQty, 0);

  return {
    jobId: jobId,
    tags: tags,
    issuedCount: tags.length,
    nextPalletNo: maxNo + 1,
    taggedRolls: taggedRolls,
    readyRollsTotal: readyRollsTotal,
    readyLots: readyLots
  };
}

function issueJobPalletTags_(user, payload, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensurePalletTagsSchema_();
    const jobId = String(payload.jobId || '').trim();
    if (!jobId) throwAppError_('INVALID_INPUT', 'กรุณาระบุ JobID');
    const jobs = readSheetObjects_('ProductionJobs');
    const job = jobs.find(j => String(j.JobID || '').trim() === jobId);
    if (!job) throwAppError_('NOT_FOUND', 'ไม่พบใบสั่งผลิต (JOB)');

    const reqPallets = Array.isArray(payload.pallets) ? payload.pallets : [];
    if (reqPallets.length === 0) throwAppError_('INVALID_INPUT', 'กรุณาระบุจำนวนพาเลทที่ต้องการออกอย่างน้อย 1 พาเลท');

    const existing = readSheetObjects_('PalletTags')
      .filter(t => String(t.JobID || '').trim() === jobId && String(t.Status || 'PRINTED').toUpperCase() !== 'CANCELLED');
    const alreadyTaggedRolls = existing.reduce((s, t) => s + Math.max(0, Number(t.RollsQty || 0)), 0);
    let producedRolls = Math.max(0, Number(job.ProducedQty || 0));
    try {
      const lotSum = readSheetObjects_('FinishedLots')
        .filter(l => String(l.JobID || '').trim() === jobId && isFinishedLotActiveStatus_(String(l.Status || '').trim().toUpperCase()))
        .reduce((s, l) => s + Math.max(0, Number(l.GoodRolls || 0)), 0);
      if (lotSum > producedRolls) producedRolls = lotSum;
    } catch (eLot) {}
    const maxAllowedRolls = Math.max(1, Math.max(Number(job.TargetQuantity || 0), producedRolls));
    const reqTotalRolls = reqPallets.reduce((s, p) => s + Math.max(0, Math.round(Number(p.rolls || 0))), 0);
    if (alreadyTaggedRolls + reqTotalRolls > maxAllowedRolls) {
      throwAppError_(
        'PALLET_OVER_JOB_QTY',
        'ไม่สามารถออกใบติดพาเลทเกินจำนวนงานจริงได้ (ออกแล้ว ' + alreadyTaggedRolls + ' + รอบนี้ ' + reqTotalRolls + ' = ' + (alreadyTaggedRolls + reqTotalRolls) + ' ม้วน > สูงสุด ' + maxAllowedRolls + ' ม้วน) — หากต้องการพิมพ์ซ้ำกรุณากดปุ่ม "พิมพ์ซ้ำ" จากประวัติ'
      );
    }
    const maxNo = existing.reduce((mx, t) => Math.max(mx, Number(t.PalletNo || 0)), 0);
    const plannedTotal = Math.max(maxNo + reqPallets.length, Number(payload.plannedTotalPallets || 1));
    const shiftCode = String(payload.shiftCode || job.ShiftCode || 'SHIFT-A').trim();
    const specialNote = String(payload.specialNote || '').trim();
    const sendToIms = Boolean(payload.sendToIms);

    let transferId = '';
    let transferNo = '';
    let transferredRolls = 0;
    let transferWarning = '';

    // Optional One-Click Transfer to IMS using available FinishedLots for this Job
    if (sendToIms) {
      const wantRolls = reqPallets.reduce((s, p) => s + Math.max(0, Math.round(Number(p.rolls || 0))), 0);
      const lots = readSheetObjects_('FinishedLots', true);
      const transfers = readSheetObjects_('Transfers', true);
      const existingLines = readSheetObjects_('TransferLines', true);
      const mirrors = readSheetObjects_('TransferReceiptsMirror', true);
      const liveState = computeFinishedLotTransferState_(lots, transfers, existingLines, mirrors);

      const readyLots = lots
        .filter(l => String(l.JobID || '').trim() === jobId && isFinishedLotActiveStatus_(String(l.Status || '').trim().toUpperCase()))
        .map(l => ({
          finishedLotId: String(l.FinishedLotID || ''),
          lotNo: String(l.LOTNo || ''),
          avail: liveState.byLotId[String(l.FinishedLotID)] ? Number(liveState.byLotId[String(l.FinishedLotID)].availableQty || 0) : 0,
          createdAt: String(l.CreatedAt || '')
        }))
        .filter(x => x.avail > 0)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

      let rem = wantRolls;
      const trfLines = [];
      for (let i = 0; i < readyLots.length && rem > 0; i++) {
        const take = Math.min(readyLots[i].avail, rem);
        if (take > 0) {
          trfLines.push({ finishedLotId: readyLots[i].finishedLotId, qty: take });
          rem -= take;
        }
      }

      if (trfLines.length > 0) {
        const created = createTransfer_(user, { lines: trfLines }, requestId);
        transferId = created.transferId;
        transferNo = created.transferNo;
        transferredRolls = wantRolls - rem;
        try {
          approveAndQueueTransfer_(user, { transferId: transferId }, requestId);
        } catch (eAppr) {
          transferWarning = 'สร้างใบส่งมอบ ' + transferNo + ' แล้ว แต่ส่งเข้าคิว IMS ไม่สมบูรณ์: ' + (eAppr && eAppr.message ? eAppr.message : String(eAppr));
        }
        if (rem > 0) {
          transferWarning = 'ส่งเข้าคลัง IMS แล้ว ' + transferredRolls + ' ม้วนตามยอด FG LOT ที่บันทึกไว้ (ยังขาดอีก ' + rem + ' ม้วนที่ยังไม่บันทึกผลผลิตหน้า 4. กรอ/สลิต)';
        }
      } else {
        transferWarning = 'พิมพ์ใบติดพาเลทแล้ว แต่ยังไม่ได้ส่งคิวเข้าคลัง IMS เนื่องจากยังไม่มี FG LOT ที่บันทึกผลผลิตพร้อมส่งของ JOB นี้';
      }
    }

    const now = nowIso_();
    const createdTags = [];
    reqPallets.forEach((p, idx) => {
      const no = maxNo + idx + 1;
      const rec = {
        PalletTagID: generateUuid_('PLT'),
        JobID: jobId,
        JOBNumber: String(job.JOBNumber || ''),
        SONumber: String(job.SONumber || ''),
        CustomerName: String(job.CustomerName || ''),
        ItemCode: String(job.ItemCode || ''),
        ItemName: String(job.ItemName || job.Specification || ''),
        PalletNo: no,
        PlannedTotalPallets: plannedTotal,
        RollsQty: Math.max(1, Math.round(Number(p.rolls || 1))),
        CartonsText: String(p.cartonText || ''),
        WeightKg: Number(Number(p.weight || 0).toFixed(2)),
        ShiftCode: shiftCode,
        SpecialNote: specialNote,
        TransferID: transferId,
        TransferNo: transferNo,
        Status: transferNo ? 'SENT_TO_IMS' : 'PRINTED',
        CreatedAt: now,
        CreatedBy: user.FullName || user.Username
      };
      appendRowObject_('PalletTags', rec);
      createdTags.push(rec);
    });

    invalidateSheetCache_('PalletTags');
    invalidateProdCacheVersion_();
    writeAudit_(
      user.Username, user.RoleCode, 'PRODUCTION_JOB', 'ISSUE_PALLET_TAGS', 'PalletTags', jobId, '',
      'ออกใบติดพาเลท ' + job.JOBNumber + ' เลขที่ ' + createdTags.map(t => t.PalletNo + '/' + plannedTotal).join(', ') + (transferNo ? (' + ส่งคลัง IMS (' + transferNo + ')') : '')
    );

    return {
      tags: createdTags,
      plannedTotalPallets: plannedTotal,
      transferId: transferId,
      transferNo: transferNo,
      transferredRolls: transferredRolls,
      transferWarning: transferWarning
    };
  } finally {
    lock.releaseLock();
  }
}

// =========================================================================
// CUSTOMER 360° MODULE (Credit Meter + 6 Lazy Tabs + Express AR Hook + Notes)
// =========================================================================

function getAccessibleCustomerIdSet_(user, includeInactive) {
  let custs = readCachedMasterSheet_('Customers', 180);
  if (!includeInactive) {
    custs = custs.filter(c => c.IsActive !== false && String(c.Status || 'ACTIVE').toUpperCase() !== 'INACTIVE');
  }
  const assignMap = {};
  readCachedMasterSheet_('CustomerAssignments', 180).forEach(a => {
    if (a.IsActive !== false && a.CustomerID && (
      matchesSalesOwner_(a.SalesUsername, user) ||
      matchesSalesOwner_(a.SalesCode, user) ||
      matchesSalesOwner_(a.SalesOwner, user) ||
      matchesSalesOwner_(a.SalesName, user)
    )) {
      assignMap[String(a.CustomerID)] = true;
    }
  });
  const itemCustIds = {};
  readCachedMasterSheet_('ItemDetails', 180).forEach(i => {
    if (i.IsActive !== false && matchesSalesOwner_(i.SourceSalesOwner, user) && i.CustomerID) {
      itemCustIds[String(i.CustomerID)] = true;
    }
  });
  const out = {};
  custs.forEach(c => {
    const cid = String(c.CustomerID || '');
    if (!cid) return;
    if (assignMap[cid] === true ||
      itemCustIds[cid] === true ||
      matchesSalesOwner_(c.AssignedSalesUsername, user) ||
      matchesSalesOwner_(c.SalesCode, user) ||
      matchesSalesOwner_(c.SalesOwner, user) ||
      matchesSalesOwner_(c.SourceSalesOwner, user) ||
      matchesSalesOwner_(c.CreatedBy, user)) {
      out[cid] = true;
    }
  });
  return out;
}

function assertCustomerAccess_(user, custId) {
  const id = String(custId || '').trim();
  if (!id) throwAppError_('INVALID_INPUT', 'กรุณาระบุรหัสอ้างอิงลูกค้า (CustomerID)');
  const cust = readCachedMasterSheet_('Customers', 180).find(c => String(c.CustomerID) === id);
  if (!cust) throwAppError_('NOT_FOUND', 'ไม่พบข้อมูลลูกค้า');
  const role = String((user && user.RoleCode) || '').toUpperCase();
  if (role === 'SALES') {
    const allowed = getAccessibleCustomerIdSet_(user, true);
    if (!allowed[id]) throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์ดูข้อมูลลูกค้าของพนักงานขายท่านอื่น');
  }
  return cust;
}

function isOpenCreditSalesOrder_(so) {
  const appr = String(so.ApprovalStatus || '').toUpperCase();
  const prod = String(so.ProductionStatus || '').toUpperCase();
  const delv = String(so.DeliveryStatus || '').toUpperCase();
  if (appr === 'REJECTED' || appr === 'CANCELLED') return false;
  if (prod === 'CANCELLED') return false;
  if (delv === 'DELIVERED' || delv === 'COMPLETED' || delv === 'BILLED') return false;
  return true;
}

function buildCustomerARMap_(soPoByNumOpt) {
  const map = {};
  let hasSheet = false;
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss || !ss.getSheetByName('ExpressARInvoices')) return { hasSheet: false, byCustId: map, byExpressCode: {} };
    hasSheet = true;
    const rows = readSheetObjects_('ExpressARInvoices');
    const claimsByInv = getActiveArPaymentClaimsMap_();
    const invSchedByNo = getArInvoiceSchedulesMap_();
    const custById = {};
    const custByExp = {};
    readCachedMasterSheet_('Customers', 180).forEach(c => {
      const cidKey = String(c.CustomerID || '').trim();
      if (cidKey) custById[cidKey] = c;
      const ecKey = String(c.ExpressCode || c.CustomerCode || '').trim();
      if (ecKey) {
        custByExp[ecKey] = c;
        if (/^\d{1,4}$/.test(ecKey)) custByExp[ecKey.padStart(4, '0')] = c;
      }
    });
    const soPoByNum = soPoByNumOpt || {};
    const byExpressCode = {};
    const todayNow = new Date();
    const todayMid = new Date(todayNow.getFullYear(), todayNow.getMonth(), todayNow.getDate());
    rows.forEach(inv => {
      const bal = Number(inv.BalanceAmount !== undefined ? inv.BalanceAmount : (Number(inv.TotalAmount || 0) - Number(inv.PaidAmount || 0)));
      if (bal <= 0 || String(inv.Status || '').toUpperCase() === 'PAID' || String(inv.Status || '').toUpperCase() === 'VOID') return;
      const cid = String(inv.CustomerID || '').trim();
      const exp = String(inv.ExpressCode || inv.CUSCOD || '').trim();
      const cust = custById[cid] || custByExp[exp] || (/^\d{1,4}$/.test(exp) ? custByExp[exp.padStart(4, '0')] : null) || null;
      const invDateStr = String(inv.InvoiceDate || inv.DOCDAT || '').trim();
      const dueStr = String(inv.DueDate || '').trim();
      const invDateObj = parseIsoDateSafe_(invDateStr) || todayMid;
      const creditDays = Math.max(0, Number((cust && cust.CreditDays) || 30));
      const rawDueObj = parseIsoDateSafe_(dueStr) || new Date(invDateObj.getFullYear(), invDateObj.getMonth(), invDateObj.getDate() + creditDays);
      const rawDaysOver = Math.floor((todayMid.getTime() - rawDueObj.getTime()) / 86400000);
      const invNoStr = String(inv.InvoiceNo || inv.DOCNUM || '').trim();
      const claim = claimsByInv[invNoStr.toUpperCase()] || null;
      const invSched = invSchedByNo[invNoStr.toUpperCase()] || null;
      const resolvedPay = resolveInvoiceExpectedPayDate_(invDateObj, rawDueObj, cust, invSched);
      const effDueObj = resolvedPay.dateObj || rawDueObj;
      const effDueIso = fmtIsoDateLocal_(effDueObj);
      const effSource = resolvedPay.source || 'DUE_DATE';
      const daysOver = Math.floor((todayMid.getTime() - effDueObj.getTime()) / 86400000);
      const confPay = invSched ? String(invSched.confirmedPayDate || '') : '';
      const confObj = confPay ? parseIsoDateSafe_(confPay) : null;
      const missedConfDays = (confObj && !claim) ? Math.max(0, Math.floor((todayMid.getTime() - confObj.getTime()) / 86400000)) : 0;
      const claimedAmt = claim ? Math.min(bal, Number(claim.claimedAmount || 0)) : 0;
      const effBal = Math.max(0, Number((bal - claimedAmt).toFixed(2)));
      const refSoRaw = String(inv.ReferenceSO || inv.SONumber || '').trim();
      const matchedPo = refSoRaw ? (soPoByNum[refSoRaw.toUpperCase()] || '') : '';
      const customerPo = matchedPo || String(inv.CustomerPO || '').trim() || refSoRaw;
      const item = {
        InvoiceNo: invNoStr,
        InvoiceDate: invDateStr,
        DueDate: dueStr,
        EffectivePayDate: effDueIso,
        EffectivePaySource: effSource,
        RawDaysOverdue: Math.max(0, rawDaysOver),
        TotalAmount: Number(inv.TotalAmount || 0),
        PaidAmount: Number(inv.PaidAmount || 0),
        BalanceAmount: Number(bal.toFixed(2)),
        ClaimedAmount: Number(claimedAmt.toFixed(2)),
        EffectiveBalance: effBal,
        PendingClaim: claim,
        ConfirmedPayDate: confPay,
        BillingNo: invSched ? String(invSched.billingNo || '') : '',
        BilledDate: invSched ? String(invSched.billedDate || '') : '',
        ScheduleNote: invSched ? String(invSched.note || '') : '',
        MissedConfirmedDays: missedConfDays,
        DaysOverdue: Math.max(0, daysOver),
        ReferenceSO: refSoRaw,
        CustomerPO: customerPo
      };
      const addBucket = function(bucket) {
        bucket.outstanding = Number((bucket.outstanding + effBal).toFixed(2));
        bucket.pendingClaimTotal = Number(((bucket.pendingClaimTotal || 0) + claimedAmt).toFixed(2));
        if (daysOver <= 0) bucket.notDue = Number((bucket.notDue + effBal).toFixed(2));
        else if (daysOver <= 30) {
          bucket.overdue1_30 = Number((bucket.overdue1_30 + effBal).toFixed(2));
          bucket.overdue = Number((bucket.overdue + effBal).toFixed(2));
          if (daysOver > 15) bucket.overdueOver15 = Number(((bucket.overdueOver15 || 0) + effBal).toFixed(2));
        } else {
          bucket.overdue31Plus = Number((bucket.overdue31Plus + effBal).toFixed(2));
          bucket.overdue = Number((bucket.overdue + effBal).toFixed(2));
          bucket.overdueOver15 = Number(((bucket.overdueOver15 || 0) + effBal).toFixed(2));
        }
        bucket.invoices.push(item);
      };
      if (cid) {
        if (!map[cid]) map[cid] = { outstanding: 0, overdue: 0, overdueOver15: 0, notDue: 0, overdue1_30: 0, overdue31Plus: 0, invoices: [] };
        addBucket(map[cid]);
      }
      if (exp) {
        if (!byExpressCode[exp]) byExpressCode[exp] = { outstanding: 0, overdue: 0, overdueOver15: 0, notDue: 0, overdue1_30: 0, overdue31Plus: 0, invoices: [] };
        addBucket(byExpressCode[exp]);
      }
    });
    return { hasSheet: hasSheet, byCustId: map, byExpressCode: byExpressCode };
  } catch (e) {
    return { hasSheet: false, byCustId: {}, byExpressCode: {} };
  }
}

function buildCustomerCreditContext_() {
  const orders = readSheetObjects_('SalesOrders');
  const openByCust = {};
  const totalCountByCust = {};
  const activeCountByCust = {};
  const cancelledCountByCust = {};
  const lastDateByCust = {};
  const openOrdersByCust = {};
  const soPoByNum = {};
  orders.forEach(so => {
    const soNumKey = String(so.SONumber || '').trim().toUpperCase();
    const cpo = String(so.CustomerPO || '').trim();
    if (soNumKey && cpo) soPoByNum[soNumKey] = cpo;
    const cid = String(so.CustomerID || '').trim();
    if (!cid) return;
    totalCountByCust[cid] = (totalCountByCust[cid] || 0) + 1;
    const appr = String(so.ApprovalStatus || '').toUpperCase();
    const prod = String(so.ProductionStatus || '').toUpperCase();
    const isCancelledSo = appr === 'REJECTED' || appr === 'CANCELLED' || prod === 'CANCELLED';
    const d = String(so.SODate || so.CreatedAt || '').slice(0, 10);
    if (isCancelledSo) {
      cancelledCountByCust[cid] = (cancelledCountByCust[cid] || 0) + 1;
    } else {
      activeCountByCust[cid] = (activeCountByCust[cid] || 0) + 1;
      if (d && (!lastDateByCust[cid] || d > lastDateByCust[cid])) lastDateByCust[cid] = d;
    }
    if (isOpenCreditSalesOrder_(so)) {
      const amt = Number(so.TotalAmount || 0);
      openByCust[cid] = Number(((openByCust[cid] || 0) + amt).toFixed(2));
      if (!openOrdersByCust[cid]) openOrdersByCust[cid] = [];
      openOrdersByCust[cid].push({
        SOID: so.SOID,
        SONumber: so.SONumber,
        SODate: d,
        DeliveryDate: so.DeliveryDate || '',
        TotalAmount: Number(amt.toFixed(2)),
        ApprovalStatus: so.ApprovalStatus || '',
        ProductionStatus: so.ProductionStatus || '',
        DeliveryStatus: so.DeliveryStatus || ''
      });
    }
  });
  const quoteCountByCust = {};
  const lastQuoteDateByCust = {};
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (ss && ss.getSheetByName('Quotations')) {
      readSheetObjects_('Quotations').forEach(qt => {
        if (String(qt.Status || 'ACTIVE').toUpperCase() === 'DELETED') return;
        const cid = String(qt.CustomerID || '').trim();
        if (!cid) return;
        quoteCountByCust[cid] = (quoteCountByCust[cid] || 0) + 1;
        const qd = String(qt.QuoteDate || qt.CreatedAt || '').slice(0, 10);
        if (qd && (!lastQuoteDateByCust[cid] || qd > lastQuoteDateByCust[cid])) lastQuoteDateByCust[cid] = qd;
      });
    }
  } catch (eQt) {}
  const arMap = buildCustomerARMap_(soPoByNum);
  return {
    openByCust: openByCust,
    totalCountByCust: totalCountByCust,
    activeCountByCust: activeCountByCust,
    cancelledCountByCust: cancelledCountByCust,
    lastDateByCust: lastDateByCust,
    quoteCountByCust: quoteCountByCust,
    lastQuoteDateByCust: lastQuoteDateByCust,
    openOrdersByCust: openOrdersByCust,
    arMap: arMap
  };
}

function computeCustomerCreditProfile_(cust, creditCtx) {
  const cid = String(cust.CustomerID || '').trim();
  const expCode = String(cust.ExpressCode || cust.CustomerCode || '').trim();
  const openOrders = (creditCtx && creditCtx.openOrdersByCust && creditCtx.openOrdersByCust[cid]) || [];
  const openSOAmount = Number(((creditCtx && creditCtx.openByCust && creditCtx.openByCust[cid]) || 0).toFixed(2));
  const arFromMap = (creditCtx && creditCtx.arMap && (creditCtx.arMap.byCustId[cid] || (expCode && creditCtx.arMap.byExpressCode[expCode]))) || null;
  const arOutstanding = Number((arFromMap ? arFromMap.outstanding : Number(cust.AROutstanding || 0)).toFixed(2));
  const overdueAmount = Number((arFromMap ? arFromMap.overdue : Number(cust.OverdueAmount || 0)).toFixed(2));
  const overdueOver15 = Number((arFromMap ? (arFromMap.overdueOver15 || 0) : 0).toFixed(2));
  const notDueAmount = Number((arFromMap ? arFromMap.notDue : Math.max(0, arOutstanding - overdueAmount)).toFixed(2));
  const overdue1_30 = Number((arFromMap ? arFromMap.overdue1_30 : overdueAmount).toFixed(2));
  const overdue31Plus = Number((arFromMap ? arFromMap.overdue31Plus : 0).toFixed(2));
  const creditLimit = Math.max(0, Number(cust.CreditLimit || 0));
  const totalExposure = Number((arOutstanding + openSOAmount).toFixed(2));
  const isCashCust = creditLimit <= 0 && (
    String(cust.CustomerType || '').toUpperCase() === 'CASH' ||
    Number(cust.CreditTermDays || 0) === 0 ||
    String(cust.PaymentCondition || '').indexOf('เงินสด') >= 0
  );

  let creditMode = 'CREDIT';
  let creditPct = 0;
  let creditRemaining = 0;
  let creditStatus = 'GREEN';

  if (creditLimit <= 0) {
    creditMode = isCashCust ? 'CASH' : 'NO_LIMIT';
    creditPct = 0;
    creditRemaining = 0;
    creditStatus = overdueOver15 > 0 ? 'RED' : (overdueAmount > 0 ? 'ORANGE' : (isCashCust ? 'CASH' : 'NO_LIMIT'));
  } else {
    creditPct = Number(((totalExposure / creditLimit) * 100).toFixed(1));
    creditRemaining = Number((creditLimit - totalExposure).toFixed(2));
    if (overdueOver15 > 0 || creditPct > 95) creditStatus = 'RED';
    else if (overdueAmount > 0 || creditPct > 70) creditStatus = 'ORANGE';
    else creditStatus = 'GREEN';
  }

  const isInactive = cust.IsActive === false || String(cust.Status || 'ACTIVE').toUpperCase() === 'INACTIVE';
  const cType = String(cust.CustomerType || '').trim();
  const isDiscontinuedType = /เลิกกิจการ|ยกเลิก|ประวัติเสีย|ไม่ชำระ|ปิดกิจการ/.test(cType);
  const totalSOCount = (creditCtx && creditCtx.totalCountByCust && creditCtx.totalCountByCust[cid]) || 0;
  const activeSOCount = (creditCtx && creditCtx.activeCountByCust && creditCtx.activeCountByCust[cid]) || 0;
  const cancelledSOCount = (creditCtx && creditCtx.cancelledCountByCust && creditCtx.cancelledCountByCust[cid]) || 0;
  const lastOrderDate = (creditCtx && creditCtx.lastDateByCust && creditCtx.lastDateByCust[cid]) || '';
  const quoteCount = (creditCtx && creditCtx.quoteCountByCust && creditCtx.quoteCountByCust[cid]) || 0;
  const lastQuoteDate = (creditCtx && creditCtx.lastQuoteDateByCust && creditCtx.lastQuoteDateByCust[cid]) || '';
  const lastMs = lastOrderDate ? Date.parse(lastOrderDate) : NaN;
  const daysSinceLastOrder = !isNaN(lastMs) ? Math.max(0, Math.floor((Date.now() - lastMs) / 86400000)) : null;

  let activityStatus = 'ACTIVE_BUYER';
  let activityReason = '';
  if (isInactive || isDiscontinuedType || (cancelledSOCount > 0 && activeSOCount === 0)) {
    activityStatus = 'CANCELLED_TRADING';
    if (isDiscontinuedType) activityReason = cType;
    else if (isInactive) activityReason = 'ปิดบัญชี / ยกเลิกซื้อขาย (Express)';
    else activityReason = 'เปิด SO แล้วยกเลิกทั้งหมด (' + cancelledSOCount + ' ใบ)';
  } else if (activeSOCount === 0) {
    activityStatus = 'NO_ORDER';
    activityReason = quoteCount > 0 ? ('เคยเสนอราคา ' + quoteCount + ' ใบ · ยังไม่เปิด SO') : 'ยังไม่เคยสั่งซื้อ (0 SO)';
  } else if (daysSinceLastOrder !== null && daysSinceLastOrder > 90) {
    activityStatus = 'DORMANT_90';
    activityReason = 'ขาดสั่งซื้อมาแล้ว ' + daysSinceLastOrder + ' วัน';
  } else {
    activityStatus = 'ACTIVE_BUYER';
    activityReason = daysSinceLastOrder === 0 ? 'สั่งซื้อวันนี้' : ('สั่งซื้อล่าสุด ' + daysSinceLastOrder + ' วันที่แล้ว');
  }

  return {
    IsInactive: isInactive,
    CreditLimit: creditLimit,
    CreditTermDays: Math.max(0, Number(cust.CreditTermDays || 0)),
    OpenSOAmount: openSOAmount,
    OpenSOCount: openOrders.length,
    TotalSOCount: totalSOCount,
    ActiveSOCount: activeSOCount,
    CancelledSOCount: cancelledSOCount,
    QuoteCount: quoteCount,
    LastQuoteDate: lastQuoteDate,
    LastOrderDate: lastOrderDate,
    DaysSinceLastOrder: daysSinceLastOrder,
    ActivityStatus: activityStatus,
    ActivityReason: activityReason,
    AROutstanding: arOutstanding,
    OverdueAmount: overdueAmount,
    OverdueOver15Amount: overdueOver15,
    NotDueAmount: notDueAmount,
    Overdue1_30Amount: overdue1_30,
    Overdue31PlusAmount: overdue31Plus,
    CreditUsedAmount: totalExposure,
    CreditRemaining: creditRemaining,
    CreditPct: creditPct,
    CreditStatus: creditStatus,
    CreditMode: creditMode,
    ARSourcedFromExpress: !!(arFromMap || (creditCtx && creditCtx.arMap && creditCtx.arMap.hasSheet)),
    _arInvoices: arFromMap ? arFromMap.invoices : [],
    _openOrders: openOrders
  };
}

function enrichCustomerWithCredit_(cust, creditCtx) {
  const profile = computeCustomerCreditProfile_(cust, creditCtx);
  const out = Object.assign({}, cust);
  Object.keys(profile).forEach(k => {
    if (k.charAt(0) !== '_') out[k] = profile[k];
  });
  return out;
}

function ensureCustomerNotesSheet_() {
  const cols = ['NoteID', 'CustomerID', 'NoteType', 'Title', 'NoteText', 'CreatedBy', 'CreatedByName', 'CreatedAt', 'IsActive'];
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) return;
  let ws = ss.getSheetByName('CustomerNotes');
  if (!ws) {
    ws = ss.insertSheet('CustomerNotes');
    ws.getRange(1, 1, 1, cols.length).setValues([cols]);
    ws.setFrozenRows(1);
  } else {
    ensureSheetColumns_('CustomerNotes', cols);
  }
}

function getCustomer360Tab_(user, params) {
  params = params || {};
  const custId = String(params.customerId || '').trim();
  const rawCust = assertCustomerAccess_(user, custId);
  const tab = String(params.tab || 'INFO').toUpperCase();
  const includeHeader = params.includeHeader !== false;

  let creditCtx = null;
  let creditProfile = null;
  let headerObj = null;
  if (includeHeader || tab === 'INFO' || tab === 'AR') {
    creditCtx = buildCustomerCreditContext_();
    creditProfile = computeCustomerCreditProfile_(rawCust, creditCtx);
    const cleanHeader = Object.assign({}, rawCust);
    delete cleanHeader._rowIndex;
    Object.keys(creditProfile).forEach(k => {
      if (k.charAt(0) !== '_') cleanHeader[k] = creditProfile[k];
    });
    headerObj = cleanHeader;
  }

  let data = {};
  if (tab === 'INFO') {
    data = { profile: headerObj };
  } else if (tab === 'PRODUCTION') {
    const specs = readCachedMasterSheet_('ItemDetails', 180)
      .filter(i => i.IsActive !== false && String(i.CustomerID || '') === custId)
      .sort((a, b) => String(a.ItemCode || '').localeCompare(String(b.ItemCode || '')))
      .map(i => ({
        ItemID: i.ItemID,
        ItemCode: i.ItemCode,
        ItemName: i.ItemName,
        ProductType: i.ProductType || '',
        Specification: i.Specification || '',
        WidthMm: i.WidthMm || '',
        Micron: i.Micron || '',
        LengthM: i.LengthM || '',
        NetFilmWeightKg: Number(i.NetFilmWeightKg || 0),
        CoreCode: resolveCanonicalCoreSpec_(i.CoreCode || '', i.CoreWeightKg, i.ProductType, i.ItemCode, i.CoreSKU).coreCode || '',
        BoxCode: i.BoxCode || '',
        RollsPerCarton: Number(i.RollsPerCarton || 0),
        PricePerKg: Number(i.PricePerKg || 0),
        Barcode: i.Barcode || '',
        ProductionNote: i.ProductionNote || ''
      }));

    const allJobs = readSheetObjects_('ProductionJobs')
      .filter(j => (String(j.CustomerID || '') === custId || (!j.CustomerID && String(j.CustomerName || '') === String(rawCust.CustomerName || ''))) && String(j.JobStatus || '').toUpperCase() !== 'CANCELLED')
      .sort((a, b) => {
        const aClosed = String(a.JobStatus || '').toUpperCase() === 'CLOSED' ? 1 : 0;
        const bClosed = String(b.JobStatus || '').toUpperCase() === 'CLOSED' ? 1 : 0;
        if (aClosed !== bClosed) return aClosed - bClosed;
        return String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || ''));
      })
      .slice(0, 60)
      .map(j => ({
        JobID: j.JobID,
        JOBNumber: j.JOBNumber,
        SONumber: j.SONumber || '',
        ItemCode: j.ItemCode || '',
        ItemName: j.ItemName || j.Specification || '',
        TargetQuantity: Number(j.TargetQuantity || 0),
        ActualProducedRolls: Number(j.ActualProducedRolls || 0),
        TargetWeightKg: Number(j.TargetWeightKg || 0),
        PlannedMachineCode: j.ActualMachineCode || j.PlannedMachineCode || '',
        PlannedShiftCode: j.ActualShiftCode || j.PlannedShiftCode || '',
        DueDate: j.DueDate || '',
        JobStatus: j.JobStatus || 'Planned',
        CreatedAt: j.CreatedAt || ''
      }));
    data = { specs: specs, jobs: allJobs };
  } else if (tab === 'ORDERS') {
    const page = Math.max(1, Number(params.page || 1));
    const pageSize = Math.max(1, Math.min(50, Number(params.pageSize || 15)));
    const dateFrom = String(params.dateFrom || '').trim();
    const dateTo = String(params.dateTo || '').trim();
    let orders = readSheetObjects_('SalesOrders')
      .filter(o => String(o.CustomerID || '') === custId);
    if (dateFrom) orders = orders.filter(o => String(o.SODate || o.CreatedAt || '').slice(0, 10) >= dateFrom);
    if (dateTo) orders = orders.filter(o => String(o.SODate || o.CreatedAt || '').slice(0, 10) <= dateTo);
    orders.sort((a, b) => String(b.SODate || b.CreatedAt || '').localeCompare(String(a.SODate || a.CreatedAt || '')));

    const totalAmountSum = orders
      .filter(o => String(o.ApprovalStatus || '').toUpperCase() !== 'REJECTED' && String(o.ProductionStatus || '').toUpperCase() !== 'CANCELLED')
      .reduce((s, o) => s + Number(o.TotalAmount || 0), 0);
    const totalOrders = orders.length;
    const start = (page - 1) * pageSize;
    const sliced = orders.slice(start, start + pageSize);
    const slicedIds = {};
    sliced.forEach(o => { slicedIds[String(o.SOID)] = true; });
    const linesBySo = {};
    readSheetObjects_('SalesOrderItems').forEach(l => {
      const sid = String(l.SOID || '');
      if (!slicedIds[sid]) return;
      if (!linesBySo[sid]) linesBySo[sid] = [];
      linesBySo[sid].push({
        SOItemID: l.SOItemID,
        LineNo: l.LineNo,
        ItemID: l.ItemID || '',
        ItemCode: l.ItemCode || '',
        ItemName: l.ItemName || l.Specification || '',
        Quantity: Number(l.Quantity || 0),
        PackagingUnit: l.PackagingUnit || 'ม้วน',
        UnitPrice: Number(l.UnitPrice || 0),
        TotalAmount: Number(l.TotalAmount || 0)
      });
    });
    const orderRows = sliced.map(o => ({
      SOID: o.SOID,
      SONumber: o.SONumber,
      SODate: String(o.SODate || o.CreatedAt || '').slice(0, 10),
      DeliveryDate: o.DeliveryDate || '',
      CustomerPO: o.CustomerPO || '',
      PaymentTerm: o.PaymentTerm || 'CREDIT',
      TotalQuantity: Number(o.TotalQuantity || 0),
      TotalCartonQuantity: Number(o.TotalCartonQuantity || 0),
      TotalAmount: Number(o.TotalAmount || 0),
      ApprovalStatus: o.ApprovalStatus || '',
      ProductionStatus: o.ProductionStatus || '',
      DeliveryStatus: o.DeliveryStatus || '',
      lines: (linesBySo[String(o.SOID)] || []).sort((a, b) => Number(a.LineNo || 0) - Number(b.LineNo || 0))
    }));
    data = {
      orders: orderRows,
      total: totalOrders,
      page: page,
      pageSize: pageSize,
      summary: {
        totalOrders: totalOrders,
        totalAmount: Number(totalAmountSum.toFixed(2))
      }
    };
  } else if (tab === 'AR') {
    data = {
      arSourcedFromExpress: creditProfile.ARSourcedFromExpress,
      hasInvoicesSheet: !!(creditCtx && creditCtx.arMap && creditCtx.arMap.hasSheet),
      summary: {
        totalAR: creditProfile.AROutstanding,
        notDue: creditProfile.NotDueAmount,
        overdue1_30: creditProfile.Overdue1_30Amount,
        overdue31Plus: creditProfile.Overdue31PlusAmount,
        overdueTotal: creditProfile.OverdueAmount,
        openSOAmount: creditProfile.OpenSOAmount,
        totalExposure: creditProfile.CreditUsedAmount,
        creditLimit: creditProfile.CreditLimit,
        creditRemaining: creditProfile.CreditRemaining,
        creditPct: creditProfile.CreditPct,
        creditStatus: creditProfile.CreditStatus,
        creditMode: creditProfile.CreditMode
      },
      invoices: creditProfile._arInvoices || [],
      openOrders: creditProfile._openOrders || []
    };
  } else if (tab === 'DOCUMENTS') {
    const page = Math.max(1, Number(params.page || 1));
    const pageSize = Math.max(1, Math.min(50, Number(params.pageSize || 15)));
    const docTypeFilter = String(params.docType || 'ALL').toUpperCase();
    const docs = [];

    if (docTypeFilter === 'ALL' || docTypeFilter === 'QT') {
      ensureQuotationSheets_();
      readSheetObjects_('Quotations').forEach(q => {
        if (String(q.CustomerID || '') !== custId) return;
        if (String(q.Status || 'ACTIVE').toUpperCase() === 'DELETED') return;
        docs.push({
          docType: 'QT',
          docId: q.QuoteID,
          docNumber: q.QuoteNumber || q.QuoteID,
          docDate: String(q.QuoteDate || q.CreatedAt || '').slice(0, 10),
          title: 'ใบเสนอราคา (FM-MK-01)' + (q.CurrentRevNo && Number(q.CurrentRevNo) > 1 ? (' Rev.' + q.CurrentRevNo) : ''),
          status: resolveQuotationWorkflowStage_(q),
          amount: Number(q.TotalAmount || 0),
          refNumber: q.ConvertedSONumber || '',
          createdAt: String(q.CreatedAt || '')
        });
      });
    }
    if (docTypeFilter === 'ALL' || docTypeFilter === 'SO') {
      readSheetObjects_('SalesOrders').forEach(o => {
        if (String(o.CustomerID || '') !== custId) return;
        docs.push({
          docType: 'SO',
          docId: o.SOID,
          docNumber: o.SONumber,
          docDate: String(o.SODate || o.CreatedAt || '').slice(0, 10),
          title: 'ใบสั่งขาย' + (o.CustomerPO ? (' · PO: ' + o.CustomerPO) : ''),
          status: o.ApprovalStatus === 'REJECTED' ? 'REJECTED' : (o.ProductionStatus || o.ApprovalStatus || ''),
          amount: Number(o.TotalAmount || 0),
          refNumber: o.SourceQuoteNumber || '',
          createdAt: String(o.CreatedAt || '')
        });
      });
    }
    if (docTypeFilter === 'ALL' || docTypeFilter === 'JOB') {
      readSheetObjects_('ProductionJobs').forEach(j => {
        const matchCust = String(j.CustomerID || '') === custId || (!j.CustomerID && String(j.CustomerName || '') === String(rawCust.CustomerName || ''));
        if (!matchCust) return;
        docs.push({
          docType: 'JOB',
          docId: j.JobID,
          docNumber: j.JOBNumber,
          docDate: String(j.JobDate || j.CreatedAt || '').slice(0, 10),
          title: String(j.ItemCode || '') + (j.Specification || j.ItemName ? (' · ' + (j.Specification || j.ItemName)) : ''),
          status: j.JobStatus || 'Planned',
          amount: null,
          refNumber: j.SONumber || '',
          createdAt: String(j.CreatedAt || '')
        });
      });
    }
    docs.sort((a, b) => String(b.createdAt || b.docDate || '').localeCompare(String(a.createdAt || a.docDate || '')));
    const start = (page - 1) * pageSize;
    data = {
      documents: docs.slice(start, start + pageSize),
      total: docs.length,
      page: page,
      pageSize: pageSize
    };
  } else if (tab === 'NOTES') {
    ensureCustomerNotesSheet_();
    const notes = readSheetObjects_('CustomerNotes')
      .filter(n => String(n.CustomerID || '') === custId && n.IsActive !== false && String(n.IsActive || '').toLowerCase() !== 'false')
      .sort((a, b) => String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || '')))
      .slice(0, 100)
      .map(n => {
        const clean = Object.assign({}, n);
        delete clean._rowIndex;
        return clean;
      });
    data = { notes: notes };
  } else {
    throwAppError_('INVALID_INPUT', 'ไม่รู้จักแท็บข้อมูลลูกค้า: ' + tab);
  }

  return Object.assign({ tab: tab, customerId: custId, header: headerObj }, data);
}

function addCustomerNote_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const custId = String(payload.customerId || '').trim();
    const noteText = String(payload.noteText || '').trim();
    if (!custId || !noteText) throwAppError_('INVALID_INPUT', 'กรุณาระบุข้อความโน้ต / บันทึกกิจกรรม');
    const cust = assertCustomerAccess_(user, custId);
    ensureCustomerNotesSheet_();
    const allowedTypes = ['CALL', 'CLAIM', 'DELIVERY', 'GENERAL'];
    const rawType = String(payload.noteType || 'GENERAL').toUpperCase();
    const noteType = allowedTypes.indexOf(rawType) >= 0 ? rawType : 'GENERAL';
    const rec = {
      NoteID: generateUuid_('CNT'),
      CustomerID: custId,
      NoteType: noteType,
      Title: String(payload.title || '').trim(),
      NoteText: noteText,
      CreatedBy: user.Username,
      CreatedByName: user.FullName || user.Username,
      CreatedAt: nowIso_(),
      IsActive: true
    };
    appendRowObject_('CustomerNotes', rec);
    writeAudit_(user.Username, user.RoleCode, 'CUSTOMERS', 'ADD_CUSTOMER_NOTE', 'CustomerNotes', custId, '', 'เพิ่มโน้ตลูกค้า ' + cust.CustomerName + ' (' + noteType + ')');
    return { note: rec };
  } finally {
    lock.releaseLock();
  }
}

function deleteCustomerNote_(user, payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const noteId = String(payload.noteId || '').trim();
    if (!noteId) throwAppError_('INVALID_INPUT', 'กรุณาระบุโน้ตที่ต้องการลบ');
    ensureCustomerNotesSheet_();
    const rows = readSheetObjects_('CustomerNotes', true);
    const note = rows.find(n => String(n.NoteID) === noteId && n.IsActive !== false);
    if (!note) throwAppError_('NOT_FOUND', 'ไม่พบโน้ตที่ระบุ');
    assertCustomerAccess_(user, note.CustomerID);
    const role = String((user && user.RoleCode) || '').toUpperCase();
    const isMgrOrAdmin = ['ADMIN', 'EXECUTIVE', 'SALES_MGR'].indexOf(role) >= 0;
    if (!isMgrOrAdmin && String(note.CreatedBy || '').toLowerCase() !== String(user.Username || '').toLowerCase()) {
      throwAppError_('FORBIDDEN', 'สามารถลบได้เฉพาะโน้ตที่ตนเองบันทึกไว้');
    }
    updateRowObjectByKey_('CustomerNotes', 'NoteID', noteId, { IsActive: false });
    writeAudit_(user.Username, user.RoleCode, 'CUSTOMERS', 'DELETE_CUSTOMER_NOTE', 'CustomerNotes', String(note.CustomerID || ''), '', 'ลบโน้ตลูกค้า ' + noteId);
    return { deleted: true, noteId: noteId };
  } finally {
    lock.releaseLock();
  }
}

function ensureExpressARInvoicesSheet_() {
  const cols = ['InvoiceNo', 'DocType', 'CustomerID', 'ExpressCode', 'InvoiceDate', 'DueDate', 'TotalAmount', 'PaidAmount', 'BalanceAmount', 'ReferenceSO', 'Status', 'SyncedAt', 'SyncedBy'];
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) return;
  let ws = ss.getSheetByName('ExpressARInvoices');
  if (!ws) {
    ws = ss.insertSheet('ExpressARInvoices');
    ws.getRange(1, 1, 1, cols.length).setValues([cols]);
    ws.setFrozenRows(1);
  } else {
    ensureSheetColumns_('ExpressARInvoices', cols);
  }
}

function syncExpressARInvoicesBatch_(items, sourceTag) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const list = Array.isArray(items) ? items : [];
    if (list.length === 0) return { totalParsed: 0, insertedCount: 0, updatedCount: 0 };
    ensureExpressARInvoicesSheet_();

    const custs = readSheetObjects_('Customers', true);
    const byExpress = {};
    custs.forEach(c => {
      const rawEc = String(c.ExpressCode || '').trim();
      const ec = /^\d{1,4}$/.test(rawEc) ? rawEc.padStart(4, '0') : rawEc;
      if (ec && c.CustomerID) byExpress[ec] = String(c.CustomerID);
    });

    const existing = readSheetObjects_('ExpressARInvoices', true);
    const byInvNo = {};
    existing.forEach(r => {
      const no = String(r.InvoiceNo || r.DOCNUM || '').trim();
      if (no) byInvNo[no] = r;
    });

    const now = nowIso_();
    const actor = String(sourceTag || 'EXPRESS_ARTRN_DBF').trim();
    let insertedCount = 0, updatedCount = 0;

    list.forEach(it => {
      const invNo = String(it.docNo || it.express_doc_no || it.InvoiceNo || it.DOCNUM || '').trim();
      const rawCust = String(it.expCustCode || it.express_cust_code || it.ExpressCode || it.CUSCOD || '').trim();
      const expCode = /^\d{1,4}$/.test(rawCust) ? rawCust.padStart(4, '0') : rawCust;
      if (!invNo || !expCode) return;

      const totalAmt = Number(it.totalAmt ?? it.total_amount_thb ?? it.TotalAmount ?? 0) || 0;
      const paidAmt = Number(it.paidAmt ?? it.paid_amount_thb ?? it.PaidAmount ?? 0) || 0;
      const outAmt = Math.max(0, Number(it.outAmt ?? it.outstanding_thb ?? it.BalanceAmount ?? (totalAmt - paidAmt)) || 0);
      const status = String(it.docStatus || it.doc_status || it.Status || (outAmt <= 0 ? 'PAID' : 'OPEN')).toUpperCase();
      const custId = String(it.CustomerID || byExpress[expCode] || '');

      const rec = {
        InvoiceNo: invNo,
        DocType: String(it.docType || it.doc_type || it.DocType || 'IV').toUpperCase(),
        CustomerID: custId,
        ExpressCode: expCode,
        InvoiceDate: String(it.invDate || it.invoice_date || it.InvoiceDate || ''),
        DueDate: String(it.dueDate || it.due_date || it.DueDate || it.invDate || it.invoice_date || ''),
        TotalAmount: Number(totalAmt.toFixed(2)),
        PaidAmount: Number(paidAmt.toFixed(2)),
        BalanceAmount: Number(outAmt.toFixed(2)),
        ReferenceSO: String(it.refSo || it.reference_so || it.ReferenceSO || ''),
        Status: status,
        SyncedAt: now,
        SyncedBy: actor
      };

      if (byInvNo[invNo]) {
        updateRowObjectByKey_('ExpressARInvoices', 'InvoiceNo', invNo, rec);
        byInvNo[invNo] = Object.assign({}, byInvNo[invNo], rec);
        updatedCount++;
      } else {
        appendRowObject_('ExpressARInvoices', rec);
        byInvNo[invNo] = rec;
        insertedCount++;
      }
    });

    invalidateSheetCache_('ExpressARInvoices');
    // Auto-reconcile any PENDING_EXPRESS payment claims whose Express invoice is now PAID (Balance <= 0.01)
    try {
      const ss = getDb_();
      if (ss && ss.getSheetByName('ArPaymentClaims')) {
        const claims = readSheetObjects_('ArPaymentClaims', true);
        let matchedClaims = 0;
        claims.forEach(function(cl) {
          if (String(cl.Status || '').toUpperCase() !== 'PENDING_EXPRESS') return;
          const invRec = byInvNo[String(cl.InvoiceNo || '').trim()];
          if (invRec && (Number(invRec.BalanceAmount || 0) <= 0.01 || String(invRec.Status || '').toUpperCase() === 'PAID')) {
            updateRowObjectByKey_('ArPaymentClaims', 'ClaimID', cl.ClaimID, {
              Status: 'MATCHED_EXPRESS',
              MatchedAt: now
            });
            matchedClaims++;
          }
        });
        if (matchedClaims > 0) invalidateSheetCache_('ArPaymentClaims');
      }
    } catch (_) {}
    invalidateProdCacheVersion_();
    writeAudit_(actor, 'SYSTEM', 'AR_SYNC', 'SYNC_EXPRESS_AR', 'ExpressARInvoices', actor, '', 'ซิงก์บิลลูกหนี้ Express ' + list.length + ' ใบ (อัปเดต ' + updatedCount + ', เพิ่มใหม่ ' + insertedCount + ')');
    return { totalParsed: list.length, insertedCount: insertedCount, updatedCount: updatedCount };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// [ZONE: SALES TARGET & KPI DASHBOARD (MANAGER-SET TARGETS + EXPRESS/COSTING KPI)]
// ============================================================================
const SALES_TARGET_HEADERS_ = [
  'TargetID', 'YearMonth', 'SalesKey', 'SalesUsername', 'SalesCode', 'SalesName',
  'FilmTargetThb', 'TradingTargetThb', 'TotalTargetThb', 'GpTargetPct', 'WinRateTargetPct',
  'Notes', 'CreatedBy', 'CreatedAt', 'UpdatedBy', 'UpdatedAt'
];

function ensureSalesTargetsSheet_() {
  const ss = getDb_();
  let ws = ss.getSheetByName('SalesTargets');
  if (!ws) {
    ws = ss.insertSheet('SalesTargets');
    ws.appendRow(SALES_TARGET_HEADERS_);
    ws.setFrozenRows(1);
  } else {
    ensureSheetColumns_('SalesTargets', SALES_TARGET_HEADERS_);
  }
  return ws;
}

function parseAnyDateToYearMonth_(val) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    let y = val.getFullYear();
    if (y > 2400) y -= 543;
    return y + '-' + String(val.getMonth() + 1).padStart(2, '0');
  }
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

function normalizeTargetCustName_(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/บริษัท|จำกัด|\(มหาชน\)|ห้างหุ้นส่วนจำกัด|หจก\.?|บจก\.?|co\.?,?\s*ltd\.?|ltd\.?/gi, '')
    .replace(/[\s\.\-\(\)\/]+/g, '')
    .trim();
}

function fetchCostingSalesKpiBridge_(yearMonth) {
  try {
    const props = PropertiesService.getScriptProperties();
    const costingUrl = props.getProperty('COSTING_WEBAPP_URL') || APP_CONFIG.DEFAULT_COSTING_URL || 'internal://cost';
    if (!costingUrl) return { ok: false, allocations: [], pendingFilm: [] };
    const secret = props.getProperty('BRIDGE_SHARED_SECRET') || 'internal-bridge';
    const resp = UrlFetchApp.fetch(costingUrl, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        action: 'getSalesKpiBridge',
        authToken: secret,
        sourceSystem: 'JSV_PRODUCTION',
        payload: { yearMonth: yearMonth }
      }),
      muteHttpExceptions: true
    });
    const code = resp.getResponseCode();
    if (code >= 200 && code < 300) {
      const parsed = JSON.parse(resp.getContentText() || '{}');
      if (parsed && parsed.success) {
        return {
          ok: true,
          allocations: Array.isArray(parsed.allocations) ? parsed.allocations : [],
          pendingFilm: Array.isArray(parsed.pendingFilm) ? parsed.pendingFilm : []
        };
      }
    }
  } catch (e) {}
  return { ok: false, allocations: [], pendingFilm: [] };
}

function buildSalesRosterAndCustomerMap_() {
  const users = readSheetObjects_('Users');
  const customers = readSheetObjects_('Customers');
  const assigns = readSheetObjects_('CustomerAssignments');
  const targets = (getDb_().getSheetByName('SalesTargets')) ? readSheetObjects_('SalesTargets') : [];

  const rosterByKey = {};
  const aliasToKey = {};

  function regAlias(alias, key) {
    const a = String(alias || '').trim().toLowerCase();
    if (a && a !== '-' && !aliasToKey[a]) aliasToKey[a] = key;
  }

  function extractNameAliases(name) {
    const s = String(name || '').trim();
    if (!s) return [];
    const out = [s];
    const paren = s.match(/\(([^)]+)\)/);
    if (paren && paren[1]) {
      const nick = paren[1].trim();
      if (nick) {
        out.push(nick);
        if (nick.endsWith('ด์') && nick.length > 2) out.push(nick.slice(0, -2));
      }
      const before = s.replace(/\([^)]*\)/g, '').trim();
      if (before) out.push(before);
    }
    const firstWord = s.split(/\s+/)[0];
    if (firstWord && firstWord.length >= 2) out.push(firstWord);
    return out;
  }

  function upsertRep(info) {
    const uname = String(info.username || '').trim();
    const scode = String(info.salesCode || '').trim();
    const sname = String(info.salesName || '').trim();
    const rawKey = (uname || scode || sname).toLowerCase();
    if (!rawKey || rawKey === '-') return null;

    let existingKey = aliasToKey[uname.toLowerCase()] || aliasToKey[scode.toLowerCase()] || aliasToKey[sname.toLowerCase()] || null;
    if (!existingKey) {
      const nameParts = extractNameAliases(sname).concat(extractNameAliases(uname));
      for (let i = 0; i < nameParts.length; i++) {
        const hit = aliasToKey[String(nameParts[i] || '').trim().toLowerCase()];
        if (hit) { existingKey = hit; break; }
      }
    }
    if (!existingKey) {
      existingKey = rawKey;
      rosterByKey[existingKey] = {
        salesKey: existingKey,
        salesUsername: uname,
        salesCode: scode,
        salesName: sname || uname || scode,
        roleCode: String(info.roleCode || 'SALES').toUpperCase(),
        customerCount: 0
      };
    } else {
      const rep = rosterByKey[existingKey];
      if (!rep.salesUsername && uname) rep.salesUsername = uname;
      if (!rep.salesCode && scode) rep.salesCode = scode;
      if ((!rep.salesName || rep.salesName === rep.salesCode || rep.salesName === rep.salesUsername) && sname) rep.salesName = sname;
    }
    regAlias(uname, existingKey);
    regAlias(scode, existingKey);
    regAlias(sname, existingKey);
    extractNameAliases(sname).forEach(function(a) { regAlias(a, existingKey); });
    if (scode && /^\d{1,4}$/.test(scode)) {
      regAlias(scode.padStart(3, '0'), existingKey);
      regAlias(String(parseInt(scode, 10)), existingKey);
    }
    return existingKey;
  }

  users.forEach(function(u) {
    const role = String(u.RoleCode || '').trim().toUpperCase();
    const active = u.IsActive !== false && String(u.Status || 'ACTIVE').toUpperCase() !== 'INACTIVE';
    if (!active) return;
    if (role === 'SALES' || role === 'SALES_MGR') {
      upsertRep({
        username: u.Username || '',
        salesCode: u.SalesCode || '',
        salesName: u.FullName || u.DisplayName || u.Username || '',
        roleCode: role
      });
    }
  });

  const custIdToKey = {};
  const expCodeToKey = {};
  const custNameToKey = {};

  assigns.forEach(function(a) {
    if (a.IsActive === false) return;
    const key = upsertRep({
      username: a.SalesUsername || '',
      salesCode: a.SalesCode || '',
      salesName: a.SalesName || a.SalesOwner || ''
    });
    if (key && a.CustomerID) custIdToKey[String(a.CustomerID)] = key;
  });

  customers.forEach(function(c) {
    if (c.IsActive === false || String(c.Status || 'ACTIVE').toUpperCase() === 'INACTIVE') return;
    const cid = String(c.CustomerID || '').trim();
    const ownerUname = String(c.AssignedSalesUsername || '').trim();
    const ownerCode = String(c.SalesCode || c.OwnerCode || '').trim();
    const ownerName = String(c.SalesName || c.SalesOwner || c.SourceSalesOwner || '').trim();
    // Always prioritize Customers.AssignedSalesUsername / SalesCode (synced live from Express) over stale CustomerAssignments
    let key = null;
    if (ownerUname || ownerCode || ownerName) {
      key = upsertRep({ username: ownerUname, salesCode: ownerCode, salesName: ownerName });
    }
    if (!key) key = custIdToKey[cid] || null;
    if (key) {
      if (cid) custIdToKey[cid] = key;
      const rawEc = String(c.ExpressCode || '').trim();
      if (rawEc) {
        expCodeToKey[rawEc] = key;
        if (/^\d{1,4}$/.test(rawEc)) expCodeToKey[rawEc.padStart(4, '0')] = key;
      }
      const normName = normalizeTargetCustName_(c.CustomerName);
      if (normName) custNameToKey[normName] = key;
      if (rosterByKey[key]) rosterByKey[key].customerCount++;
    }
  });

  targets.forEach(function(t) {
    upsertRep({
      username: t.SalesUsername || '',
      salesCode: t.SalesCode || '',
      salesName: t.SalesName || t.SalesKey || ''
    });
  });

  return { rosterByKey: rosterByKey, aliasToKey: aliasToKey, custIdToKey: custIdToKey, expCodeToKey: expCodeToKey, custNameToKey: custNameToKey };
}

function resolveUserSalesKey_(user, aliasToKey) {
  const candidates = [user.Username, user.SalesCode, user.FullName, user.DisplayName];
  for (let i = 0; i < candidates.length; i++) {
    const a = String(candidates[i] || '').trim().toLowerCase();
    if (a && aliasToKey[a]) return aliasToKey[a];
  }
  return String(user.Username || user.SalesCode || '').trim().toLowerCase();
}

function getSalesTargetDashboard_(user, params) {
  ensureSalesTargetsSheet_();
  const role = String((user && user.RoleCode) || '').trim().toUpperCase();
  const canManage = ['ADMIN', 'EXECUTIVE', 'SALES_MGR'].indexOf(role) !== -1;

  const now = new Date();
  const defaultYm = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  const yearMonth = /^\d{4}-\d{2}$/.test(String((params && params.yearMonth) || '').trim())
    ? String(params.yearMonth).trim()
    : defaultYm;

  const ctx = buildSalesRosterAndCustomerMap_();
  const rosterByKey = ctx.rosterByKey;
  const aliasToKey = ctx.aliasToKey;

  const targetRows = readSheetObjects_('SalesTargets').filter(function(t) {
    return String(t.YearMonth || '').trim() === yearMonth;
  });
  const targetByKey = {};
  targetRows.forEach(function(t) {
    const k = aliasToKey[String(t.SalesUsername || '').trim().toLowerCase()]
      || aliasToKey[String(t.SalesCode || '').trim().toLowerCase()]
      || aliasToKey[String(t.SalesKey || '').trim().toLowerCase()]
      || String(t.SalesKey || '').trim().toLowerCase();
    if (k) targetByKey[k] = t;
  });

  // Metrics bucket per salesKey
  const metrics = {};
  function getBucket(key) {
    const k = key || '__unassigned__';
    if (!metrics[k]) {
      metrics[k] = {
        expressTotalThb: 0,
        expressInvoiceCount: 0,
        costFilmThb: 0,
        gpMatchedSalesThb: 0,
        gpProfitThb: 0,
        gpMatchedCount: 0,
        soApprovedThb: 0,
        soApprovedCount: 0,
        qtTotalCount: 0,
        qtWonCount: 0,
        qtValueThb: 0,
        activeCustomers: {}
      };
    }
    return metrics[k];
  }

  function resolveCustSalesKey(custId, expCode, custName) {
    if (custId && ctx.custIdToKey[String(custId).trim()]) return ctx.custIdToKey[String(custId).trim()];
    const ec = String(expCode || '').trim();
    if (ec) {
      if (ctx.expCodeToKey[ec]) return ctx.expCodeToKey[ec];
      if (/^\d{1,4}$/.test(ec) && ctx.expCodeToKey[ec.padStart(4, '0')]) return ctx.expCodeToKey[ec.padStart(4, '0')];
    }
    const nn = normalizeTargetCustName_(custName);
    if (nn && ctx.custNameToKey[nn]) return ctx.custNameToKey[nn];
    return '__unassigned__';
  }

  // 1) Express AR Invoices (Total actual billed sales)
  const ss = getDb_();
  let hasExpressAr = false;
  if (ss && ss.getSheetByName('ExpressARInvoices')) {
    const arRows = readSheetObjects_('ExpressARInvoices');
    arRows.forEach(function(inv) {
      const st = String(inv.Status || '').trim().toUpperCase();
      if (st === 'VOID' || st === 'CANCELLED') return;
      const ym = parseAnyDateToYearMonth_(inv.InvoiceDate || inv.DOCDAT);
      if (ym !== yearMonth) return;
      const amt = Number(inv.TotalAmount || 0) || 0;
      if (amt <= 0) return;
      hasExpressAr = true;
      const sk = resolveCustSalesKey(inv.CustomerID, inv.ExpressCode, inv.CustomerName);
      const b = getBucket(sk);
      b.expressTotalThb += amt;
      b.expressInvoiceCount++;
      const cKey = String(inv.ExpressCode || inv.CustomerID || '').trim();
      if (cKey) b.activeCustomers[cKey] = true;
    });
  }

  // 2) Costing Bridge (Film Actual Sales + Real GP%)
  const costBridge = fetchCostingSalesKpiBridge_(yearMonth);
  const seenCostInv = {};
  (costBridge.allocations || []).forEach(function(a) {
    const sk = resolveCustSalesKey('', a.customer_code, a.customer_name);
    const b = getBucket(sk);
    const salesVal = Number(a.net_sales_thb || 0) || 0;
    const gpVal = Number(a.gross_profit_thb || 0) || 0;
    b.costFilmThb += salesVal;
    if (salesVal > 0) {
      b.gpMatchedSalesThb += salesVal;
      b.gpProfitThb += gpVal;
      b.gpMatchedCount++;
    }
    if (a.invoice_no) seenCostInv[String(a.invoice_no).trim().toUpperCase()] = true;
    if (a.customer_code || a.customer_name) b.activeCustomers[String(a.customer_code || normalizeTargetCustName_(a.customer_name))] = true;
  });
  (costBridge.pendingFilm || []).forEach(function(p) {
    const sk = resolveCustSalesKey('', '', p.customer_name);
    const b = getBucket(sk);
    const salesVal = Number(p.net_sales_thb || 0) || 0;
    b.costFilmThb += salesVal;
    if (p.customer_name) b.activeCustomers[normalizeTargetCustName_(p.customer_name)] = true;
  });

  // 3) MES Approved SalesOrders (Film pipeline / fallback when Express AR hasn't billed yet)
  const soRows = readSheetObjects_('SalesOrders');
  soRows.forEach(function(o) {
    if (String(o.ApprovalStatus || '').toUpperCase() !== 'APPROVED') return;
    const st = String(o.Status || '').toUpperCase();
    if (st === 'CANCELLED' || st === 'VOID') return;
    const ym = parseAnyDateToYearMonth_(o.OrderDate || o.CreatedAt);
    if (ym !== yearMonth) return;
    let sk = aliasToKey[String(o.SalesUsername || o.CreatedBy || '').trim().toLowerCase()]
      || aliasToKey[String(o.SalesCode || '').trim().toLowerCase()]
      || resolveCustSalesKey(o.CustomerID, o.ExpressCode || o.CustomerCode, o.CustomerName);
    const b = getBucket(sk);
    const amt = Number(o.TotalAmount || 0) || 0;
    b.soApprovedThb += amt;
    b.soApprovedCount++;
    if (o.CustomerID || o.CustomerName) b.activeCustomers[String(o.CustomerID || normalizeTargetCustName_(o.CustomerName))] = true;
  });

  // 4) Quotations -> Win Rate %
  if (ss && ss.getSheetByName('Quotations')) {
    const qtRows = readSheetObjects_('Quotations');
    qtRows.forEach(function(q) {
      const st = String(q.Status || '').toUpperCase();
      if (st === 'CANCELLED' || st === 'DELETED' || st === 'VOID') return;
      const ym = parseAnyDateToYearMonth_(q.QuoteDate || q.CreatedAt);
      if (ym !== yearMonth) return;
      let sk = aliasToKey[String(q.SalesUsername || q.CreatedBy || '').trim().toLowerCase()]
        || aliasToKey[String(q.SalesFullName || '').trim().toLowerCase()]
        || resolveCustSalesKey(q.CustomerID, q.CustomerCode, q.CustomerName);
      const b = getBucket(sk);
      b.qtTotalCount++;
      b.qtValueThb += Number(q.GrandTotal || q.AfterDiscount || q.Subtotal || 0) || 0;
      const isWon = Boolean(String(q.ConvertedSOID || '').trim())
        || Boolean(String(q.CustomerAcceptedAt || '').trim())
        || String(q.WorkflowStage || '').toUpperCase() === 'CONVERTED'
        || String(q.ApprovalStatus || '').toUpperCase() === 'APPROVED';
      if (isWon) b.qtWonCount++;
    });
  }

  // Remaining days in month for daily pace calculation
  const ymParts = yearMonth.split('-');
  const yr = parseInt(ymParts[0], 10);
  const mo = parseInt(ymParts[1], 10);
  const daysInMonth = new Date(yr, mo, 0).getDate();
  const isCurrentMonth = (yr === now.getFullYear() && mo === (now.getMonth() + 1));
  const remainingDays = isCurrentMonth ? Math.max(1, daysInMonth - now.getDate() + 1) : (new Date(yr, mo - 1, 1) > now ? daysInMonth : 0);

  const myKey = resolveUserSalesKey_(user, aliasToKey);
  const keysToShow = Object.keys(rosterByKey).filter(function(k) {
    if (canManage) return true;
    return k === myKey;
  });
  if (!canManage && keysToShow.length === 0 && myKey) {
    rosterByKey[myKey] = {
      salesKey: myKey,
      salesUsername: user.Username || '',
      salesCode: user.SalesCode || '',
      salesName: user.FullName || user.Username || myKey,
      roleCode: role,
      customerCount: 0
    };
    keysToShow.push(myKey);
  }

  const rows = keysToShow.map(function(k) {
    const rep = rosterByKey[k];
    const t = targetByKey[k] || null;
    const b = metrics[k] || getBucket(k);

    const filmTarget = t ? (Number(t.FilmTargetThb || 0) || 0) : 0;
    const tradingTarget = t ? (Number(t.TradingTargetThb || 0) || 0) : 0;
    const totalTarget = t ? (Number(t.TotalTargetThb || (filmTarget + tradingTarget)) || 0) : 0;
    const gpTargetPct = t ? (Number(t.GpTargetPct || 0) || 0) : 0;
    const winRateTargetPct = t ? (Number(t.WinRateTargetPct || 0) || 0) : 0;

    // Film actual prefers Costing (Express STCRD stretch film); fallback to MES Approved SO when Costing has 0
    const filmActual = b.costFilmThb > 0 ? b.costFilmThb : b.soApprovedThb;
    const totalActual = b.expressTotalThb > 0 ? Math.max(b.expressTotalThb, filmActual) : filmActual;
    const tradingActual = b.expressTotalThb > 0 ? Math.max(0, b.expressTotalThb - b.costFilmThb) : 0;

    const totalPct = totalTarget > 0 ? Number(((totalActual / totalTarget) * 100).toFixed(1)) : 0;
    const filmPct = filmTarget > 0 ? Number(((filmActual / filmTarget) * 100).toFixed(1)) : 0;
    const tradingPct = tradingTarget > 0 ? Number(((tradingActual / tradingTarget) * 100).toFixed(1)) : 0;
    const gpActualPct = b.gpMatchedSalesThb > 0 ? Number(((b.gpProfitThb / b.gpMatchedSalesThb) * 100).toFixed(2)) : null;
    const winRateActualPct = b.qtTotalCount > 0 ? Number(((b.qtWonCount / b.qtTotalCount) * 100).toFixed(1)) : null;
    const remainingGapThb = Math.max(0, Number((totalTarget - totalActual).toFixed(2)));
    const dailyPaceNeededThb = (remainingDays > 0 && remainingGapThb > 0) ? Number((remainingGapThb / remainingDays).toFixed(2)) : 0;

    return {
      targetId: t ? String(t.TargetID || '') : '',
      hasTarget: Boolean(t),
      salesKey: k,
      salesUsername: rep.salesUsername || '',
      salesCode: rep.salesCode || '',
      salesName: rep.salesName || rep.salesUsername || k,
      customerCount: rep.customerCount || 0,
      activeCustomerCount: Object.keys(b.activeCustomers || {}).length,
      filmTargetThb: Number(filmTarget.toFixed(2)),
      tradingTargetThb: Number(tradingTarget.toFixed(2)),
      totalTargetThb: Number(totalTarget.toFixed(2)),
      gpTargetPct: canManage ? gpTargetPct : 0,
      winRateTargetPct: winRateTargetPct,
      notes: t ? String(t.Notes || '') : '',
      updatedBy: t ? String(t.UpdatedBy || '') : '',
      updatedAt: t ? String(t.UpdatedAt || '') : '',
      filmActualThb: Number(filmActual.toFixed(2)),
      tradingActualThb: Number(tradingActual.toFixed(2)),
      totalActualThb: Number(totalActual.toFixed(2)),
      soApprovedThb: Number(b.soApprovedThb.toFixed(2)),
      soApprovedCount: b.soApprovedCount,
      expressInvoiceCount: b.expressInvoiceCount,
      totalPct: totalPct,
      filmPct: filmPct,
      tradingPct: tradingPct,
      gpActualPct: canManage ? gpActualPct : null,
      gpProfitThb: canManage ? Number(b.gpProfitThb.toFixed(2)) : 0,
      gpMatchedCount: canManage ? b.gpMatchedCount : 0,
      qtTotalCount: b.qtTotalCount,
      qtWonCount: b.qtWonCount,
      winRateActualPct: winRateActualPct,
      remainingGapThb: remainingGapThb,
      dailyPaceNeededThb: dailyPaceNeededThb
    };
  });

  rows.sort(function(a, b) {
    if (b.totalTargetThb !== a.totalTargetThb) return b.totalTargetThb - a.totalTargetThb;
    if (b.totalActualThb !== a.totalActualThb) return b.totalActualThb - a.totalActualThb;
    return String(a.salesName || '').localeCompare(String(b.salesName || ''));
  });

  // Team/Scoped Summary
  const sum = {
    filmTargetThb: 0, tradingTargetThb: 0, totalTargetThb: 0,
    filmActualThb: 0, tradingActualThb: 0, totalActualThb: 0,
    gpProfitThb: 0, gpMatchedSalesThb: 0, gpTargetWeightedNum: 0, gpTargetWeightDen: 0,
    qtTotalCount: 0, qtWonCount: 0,
    repsWithTarget: 0, repsTotal: rows.length, remainingDays: remainingDays
  };
  rows.forEach(function(r) {
    sum.filmTargetThb += r.filmTargetThb;
    sum.tradingTargetThb += r.tradingTargetThb;
    sum.totalTargetThb += r.totalTargetThb;
    sum.filmActualThb += r.filmActualThb;
    sum.tradingActualThb += r.tradingActualThb;
    sum.totalActualThb += r.totalActualThb;
    sum.gpProfitThb += r.gpProfitThb;
    if (r.gpActualPct !== null && r.gpActualPct !== 0 && r.gpProfitThb !== 0) {
      sum.gpMatchedSalesThb += (r.gpProfitThb / (r.gpActualPct / 100));
    }
    if (r.gpTargetPct > 0) {
      const w = r.totalTargetThb > 0 ? r.totalTargetThb : 1;
      sum.gpTargetWeightedNum += r.gpTargetPct * w;
      sum.gpTargetWeightDen += w;
    }
    sum.qtTotalCount += r.qtTotalCount;
    sum.qtWonCount += r.qtWonCount;
    if (r.hasTarget) sum.repsWithTarget++;
  });

  const summary = {
    filmTargetThb: Number(sum.filmTargetThb.toFixed(2)),
    tradingTargetThb: Number(sum.tradingTargetThb.toFixed(2)),
    totalTargetThb: Number(sum.totalTargetThb.toFixed(2)),
    filmActualThb: Number(sum.filmActualThb.toFixed(2)),
    tradingActualThb: Number(sum.tradingActualThb.toFixed(2)),
    totalActualThb: Number(sum.totalActualThb.toFixed(2)),
    totalPct: sum.totalTargetThb > 0 ? Number(((sum.totalActualThb / sum.totalTargetThb) * 100).toFixed(1)) : 0,
    filmPct: sum.filmTargetThb > 0 ? Number(((sum.filmActualThb / sum.filmTargetThb) * 100).toFixed(1)) : 0,
    tradingPct: sum.tradingTargetThb > 0 ? Number(((sum.tradingActualThb / sum.tradingTargetThb) * 100).toFixed(1)) : 0,
    gpActualPct: sum.gpMatchedSalesThb > 0 ? Number(((sum.gpProfitThb / sum.gpMatchedSalesThb) * 100).toFixed(2)) : null,
    gpTargetPct: sum.gpTargetWeightDen > 0 ? Number((sum.gpTargetWeightedNum / sum.gpTargetWeightDen).toFixed(1)) : 0,
    gpProfitThb: Number(sum.gpProfitThb.toFixed(2)),
    qtTotalCount: sum.qtTotalCount,
    qtWonCount: sum.qtWonCount,
    winRateActualPct: sum.qtTotalCount > 0 ? Number(((sum.qtWonCount / sum.qtTotalCount) * 100).toFixed(1)) : null,
    repsWithTarget: sum.repsWithTarget,
    repsTotal: sum.repsTotal,
    remainingDays: sum.remainingDays
  };

  const salesRoster = Object.keys(rosterByKey).map(function(k) {
    return rosterByKey[k];
  }).sort(function(a, b) {
    return String(a.salesName || '').localeCompare(String(b.salesName || ''));
  });

  const dataSourceLabel = (hasExpressAr || costBridge.ok)
    ? 'Express AR + ต้นทุนฟิล์ม (Costing) + QT/SO'
    : 'ใบสั่งขาย (SO) + ใบเสนอราคา (QT)';

  return {
    yearMonth: yearMonth,
    canManage: canManage,
    costBridgeConnected: Boolean(costBridge.ok),
    hasExpressAr: hasExpressAr,
    dataSourceLabel: dataSourceLabel,
    summary: summary,
    rows: rows,
    salesRoster: canManage ? salesRoster : []
  };
}

function saveSalesTarget_(user, payload) {
  requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
  ensureSalesTargetsSheet_();
  const ym = String((payload && payload.yearMonth) || '').trim();
  if (!/^\d{4}-\d{2}$/.test(ym)) {
    throwAppError_('INVALID_INPUT', 'กรุณาระบุเดือนเป้าหมายในรูปแบบ YYYY-MM');
  }
  const salesKey = String((payload && (payload.salesKey || payload.salesUsername || payload.salesCode || payload.salesName)) || '').trim().toLowerCase();
  if (!salesKey) {
    throwAppError_('INVALID_INPUT', 'กรุณาเลือกพนักงานขาย');
  }

  const filmTarget = Math.max(0, Number(payload.filmTargetThb || 0) || 0);
  const tradingTarget = Math.max(0, Number(payload.tradingTargetThb || 0) || 0);
  const totalTarget = Number((filmTarget + tradingTarget).toFixed(2));
  const gpTarget = Math.max(0, Math.min(100, Number(payload.gpTargetPct || 0) || 0));
  const winRateTarget = Math.max(0, Math.min(100, Number(payload.winRateTargetPct || 0) || 0));
  const notes = String(payload.notes || '').trim().slice(0, 300);

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const existing = readSheetObjects_('SalesTargets', true);
    const now = nowIso_();
    const actor = String(user.Username || user.FullName || 'MANAGER');
    const found = existing.find(function(r) {
      return String(r.YearMonth || '').trim() === ym && String(r.SalesKey || '').trim().toLowerCase() === salesKey;
    });

    const rec = {
      TargetID: found ? String(found.TargetID) : ('STG-' + ym.replace('-', '') + '-' + generateUuid_('').slice(-6).toUpperCase()),
      YearMonth: ym,
      SalesKey: salesKey,
      SalesUsername: String(payload.salesUsername || (found && found.SalesUsername) || '').trim(),
      SalesCode: String(payload.salesCode || (found && found.SalesCode) || '').trim(),
      SalesName: String(payload.salesName || (found && found.SalesName) || salesKey).trim(),
      FilmTargetThb: Number(filmTarget.toFixed(2)),
      TradingTargetThb: Number(tradingTarget.toFixed(2)),
      TotalTargetThb: totalTarget,
      GpTargetPct: Number(gpTarget.toFixed(2)),
      WinRateTargetPct: Number(winRateTarget.toFixed(1)),
      Notes: notes,
      CreatedBy: found ? String(found.CreatedBy || actor) : actor,
      CreatedAt: found ? String(found.CreatedAt || now) : now,
      UpdatedBy: actor,
      UpdatedAt: now
    };

    if (found) {
      updateRowObjectByKey_('SalesTargets', 'TargetID', found.TargetID, rec);
    } else {
      appendRowObject_('SalesTargets', rec);
    }

    invalidateSheetCache_('SalesTargets');
    invalidateProdCacheVersion_();
    writeAudit_(actor, user.RoleCode, 'SALES_TARGET', found ? 'UPDATE_SALES_TARGET' : 'CREATE_SALES_TARGET', 'SalesTargets', rec.TargetID, '',
      'ตั้งเป้า ' + rec.SalesName + ' (' + ym + ') ฟิล์ม ฿' + filmTarget.toLocaleString() + ' + Trading ฿' + tradingTarget.toLocaleString() + ' | GP ' + gpTarget + '%');
    return { saved: true, target: rec };
  } finally {
    lock.releaseLock();
  }
}

function deleteSalesTarget_(user, payload) {
  requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
  ensureSalesTargetsSheet_();
  const targetId = String((payload && payload.targetId) || '').trim();
  if (!targetId) throwAppError_('INVALID_INPUT', 'ไม่พบรหัสเป้าหมายที่ต้องการลบ');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = getDb_();
    const ws = ss.getSheetByName('SalesTargets');
    const all = readSheetObjects_('SalesTargets', true);
    const found = all.find(function(r) { return String(r.TargetID || '') === targetId; });
    if (!found) throwAppError_('NOT_FOUND', 'ไม่พบเป้าหมาย ' + targetId);
    if (ws && found._rowIndex && found._rowIndex >= 2 && typeof ws.deleteRow === 'function') {
      ws.deleteRow(found._rowIndex);
    }
    invalidateSheetCache_('SalesTargets');
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'SALES_TARGET', 'DELETE_SALES_TARGET', 'SalesTargets', targetId, '',
      'ลบเป้าขาย ' + (found.SalesName || found.SalesKey) + ' เดือน ' + found.YearMonth);
    return { deleted: true, targetId: targetId };
  } finally {
    lock.releaseLock();
  }
}

function copySalesTargetsFromPrevMonth_(user, payload) {
  requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
  ensureSalesTargetsSheet_();
  const ym = String((payload && payload.yearMonth) || '').trim();
  if (!/^\d{4}-\d{2}$/.test(ym)) throwAppError_('INVALID_INPUT', 'รูปแบบเดือนไม่ถูกต้อง');
  const parts = ym.split('-');
  const prevDate = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 2, 1);
  const prevYm = prevDate.getFullYear() + '-' + String(prevDate.getMonth() + 1).padStart(2, '0');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const all = readSheetObjects_('SalesTargets', true);
    const prevRows = all.filter(function(r) { return String(r.YearMonth || '').trim() === prevYm; });
    if (!prevRows.length) {
      return { copiedCount: 0, prevYearMonth: prevYm, message: 'ไม่พบเป้าขายของเดือนก่อนหน้า (' + prevYm + ')' };
    }
    const curKeys = {};
    all.forEach(function(r) {
      if (String(r.YearMonth || '').trim() === ym) curKeys[String(r.SalesKey || '').trim().toLowerCase()] = true;
    });
    const now = nowIso_();
    const actor = String(user.Username || 'MANAGER');
    let copiedCount = 0;
    prevRows.forEach(function(p) {
      const sk = String(p.SalesKey || '').trim().toLowerCase();
      if (!sk || curKeys[sk]) return;
      appendRowObject_('SalesTargets', {
        TargetID: 'STG-' + ym.replace('-', '') + '-' + generateUuid_('').slice(-6).toUpperCase(),
        YearMonth: ym,
        SalesKey: sk,
        SalesUsername: p.SalesUsername || '',
        SalesCode: p.SalesCode || '',
        SalesName: p.SalesName || sk,
        FilmTargetThb: Number(p.FilmTargetThb || 0) || 0,
        TradingTargetThb: Number(p.TradingTargetThb || 0) || 0,
        TotalTargetThb: Number(p.TotalTargetThb || 0) || 0,
        GpTargetPct: Number(p.GpTargetPct || 0) || 0,
        WinRateTargetPct: Number(p.WinRateTargetPct || 0) || 0,
        Notes: p.Notes || ('คัดลอกจาก ' + prevYm),
        CreatedBy: actor,
        CreatedAt: now,
        UpdatedBy: actor,
        UpdatedAt: now
      });
      copiedCount++;
    });
    if (copiedCount > 0) {
      invalidateSheetCache_('SalesTargets');
      invalidateProdCacheVersion_();
      writeAudit_(actor, user.RoleCode, 'SALES_TARGET', 'COPY_PREV_MONTH', 'SalesTargets', ym, '',
        'คัดลอกเป้าขายจาก ' + prevYm + ' มายัง ' + ym + ' จำนวน ' + copiedCount + ' คน');
    }
    return { copiedCount: copiedCount, prevYearMonth: prevYm };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// [ZONE: PHASE 3 — AR CALENDAR, CASHFLOW FORECAST & AUTOMATED OVERDUE DIGEST]
// ============================================================================

const AR_SCHEDULE_COLUMNS_ = ['BillingCycleType', 'BillingCycleDay', 'PaymentCycleType', 'PaymentCycleDay', 'BillingPaymentNote', 'AnnualScheduleJson'];

function formatScheduleLabel_(type, day, isBilling) {
  const t = String(type || '').toUpperCase();
  const d = Number(day || 0);
  const wdNames = { 1: 'จันทร์', 2: 'อังคาร', 3: 'พุธ', 4: 'พฤหัสบดี', 5: 'ศุกร์' };
  if (t === 'MONTHLY_DAY' && d >= 1 && d <= 31) return (isBilling ? 'วางบิลทุกวันที่ ' : 'จ่ายทุกวันที่ ') + d;
  if (t === 'END_OF_MONTH') return isBilling ? 'วางบิลสิ้นเดือน' : 'จ่ายสิ้นเดือน';
  if (t === 'BIWEEKLY') return isBilling ? 'วางบิลวันที่ 15 & สิ้นเดือน' : 'จ่ายวันที่ 15 & สิ้นเดือน';
  if (t === 'WEEKLY_DAY' && wdNames[d]) return (isBilling ? 'วางบิลทุกวัน' : 'จ่ายทุกวัน') + wdNames[d];
  if (isBilling) return 'วางบิลพร้อมส่งของ';
  return 'ตามเครดิตเทอมบิล';
}

function parseIsoDateSafe_(str) {
  const s = String(str || '').replace(/^'+/, '').trim().slice(0, 10);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  let y = Number(m[1]);
  if (y > 2400) y -= 543;
  const dt = new Date(y, Number(m[2]) - 1, Number(m[3]));
  return isNaN(dt.getTime()) ? null : dt;
}

function fmtIsoDateLocal_(dt) {
  if (!dt || isNaN(dt.getTime())) return '';
  return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
}

function nextCycleDateOnOrAfter_(baseDate, cycleType, cycleDay) {
  const base = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  const t = String(cycleType || '').toUpperCase();
  const d = Number(cycleDay || 0);
  if (t === 'MONTHLY_DAY' && d >= 1 && d <= 31) {
    const lastCur = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    const cand1 = new Date(base.getFullYear(), base.getMonth(), Math.min(d, lastCur));
    if (cand1 >= base) return cand1;
    const lastNext = new Date(base.getFullYear(), base.getMonth() + 2, 0).getDate();
    return new Date(base.getFullYear(), base.getMonth() + 1, Math.min(d, lastNext));
  }
  if (t === 'END_OF_MONTH') {
    return new Date(base.getFullYear(), base.getMonth() + 1, 0);
  }
  if (t === 'BIWEEKLY') {
    const mid = new Date(base.getFullYear(), base.getMonth(), 15);
    if (mid >= base) return mid;
    return new Date(base.getFullYear(), base.getMonth() + 1, 0);
  }
  if (t === 'WEEKLY_DAY' && d >= 1 && d <= 5) {
    const curDow = base.getDay(); // 0=Sun..6=Sat
    let diff = (d - curDow + 7) % 7;
    return new Date(base.getFullYear(), base.getMonth(), base.getDate() + diff);
  }
  return base;
}

function saveCustomerBillingSchedule_(user, payload) {
  const custId = String((payload && payload.customerId) || '').trim();
  if (!custId) throwAppError_('INVALID_INPUT', 'ไม่พบรหัสลูกค้า');
  const cust = assertCustomerAccess_(user, custId);

  const bType = String(payload.billingCycleType || 'ON_DELIVERY').trim().toUpperCase();
  const bDay = Math.max(0, Math.min(31, Number(payload.billingCycleDay || 0) || 0));
  const pType = String(payload.paymentCycleType || 'CREDIT_DAYS').trim().toUpperCase();
  const pDay = Math.max(0, Math.min(31, Number(payload.paymentCycleDay || 0) || 0));
  const note = String(payload.billingPaymentNote || '').trim().slice(0, 300);

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureSheetColumns_('Customers', AR_SCHEDULE_COLUMNS_);
    const now = nowIso_();
    updateRowObjectByKey_('Customers', 'CustomerID', custId, {
      BillingCycleType: bType,
      BillingCycleDay: bDay || '',
      PaymentCycleType: pType,
      PaymentCycleDay: pDay || '',
      BillingPaymentNote: note,
      UpdatedAt: now,
      UpdatedBy: user.Username
    });
    invalidateSheetCache_('Customers');
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'CUSTOMER', 'UPDATE_AR_SCHEDULE', 'Customers', custId, '',
      'ตั้งค่าปฏิทินวางบิล/รับเงิน: ' + formatScheduleLabel_(bType, bDay, true) + ' · ' + formatScheduleLabel_(pType, pDay, false));
    return {
      customerId: custId,
      billingCycleType: bType,
      billingCycleDay: bDay,
      paymentCycleType: pType,
      paymentCycleDay: pDay,
      billingPaymentNote: note,
      billingLabel: formatScheduleLabel_(bType, bDay, true),
      paymentLabel: formatScheduleLabel_(pType, pDay, false)
    };
  } finally {
    lock.releaseLock();
  }
}

function computeArCashflowCore_(user, params) {
  params = params || {};
  const role = user ? String(user.RoleCode || '').toUpperCase() : 'ADMIN';
  const restrictToSales = user && role === 'SALES';
  const allowedCustIds = restrictToSales ? getAccessibleCustomerIdSet_(user, true) : null;

  const custs = readCachedMasterSheet_('Customers', 180);
  const custById = {};
  const custByExp = {};
  custs.forEach(function(c) {
    const cid = String(c.CustomerID || '').trim();
    if (cid) custById[cid] = c;
    const ec = String(c.ExpressCode || c.CustomerCode || '').trim();
    if (ec) {
      custByExp[ec] = c;
      if (/^\d{1,4}$/.test(ec)) custByExp[ec.padStart(4, '0')] = c;
    }
  });

  const ss = getDb_();
  const arRows = (ss && ss.getSheetByName('ExpressARInvoices')) ? readSheetObjects_('ExpressARInvoices') : [];
  const soPoByNum = {};
  try {
    if (ss && ss.getSheetByName('SalesOrders')) {
      readSheetObjects_('SalesOrders').forEach(function(so) {
        const sn = String(so.SONumber || '').trim().toUpperCase();
        const cpo = String(so.CustomerPO || '').trim();
        if (sn && cpo) soPoByNum[sn] = cpo;
      });
    }
  } catch (_ePo) {}
  const invSchedByNo = getArInvoiceSchedulesMap_();
  const claimsByInv = getActiveArPaymentClaimsMap_();
  const today = new Date();
  const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const todayIso = fmtIsoDateLocal_(todayMid);

  // Prepare 6 weekly forecast buckets starting today
  const weeks = [];
  for (let w = 0; w < 6; w++) {
    const ws = new Date(todayMid.getFullYear(), todayMid.getMonth(), todayMid.getDate() + w * 7);
    const we = new Date(todayMid.getFullYear(), todayMid.getMonth(), todayMid.getDate() + w * 7 + 6);
    weeks.push({
      index: w,
      startDate: fmtIsoDateLocal_(ws),
      endDate: fmtIsoDateLocal_(we),
      label: (w === 0 ? 'สัปดาห์นี้' : ('สัปดาห์ +' + w)) + ' (' + String(ws.getDate()).padStart(2, '0') + '/' + String(ws.getMonth() + 1).padStart(2, '0') + '–' + String(we.getDate()).padStart(2, '0') + '/' + String(we.getMonth() + 1).padStart(2, '0') + ')',
      invoiceCount: 0,
      expectedAmount: 0,
      invoices: []
    });
  }

  let totalOutstanding = 0;
  let overdueAmount = 0;
  let overdueOver15Amount = 0;
  let dueNext7DaysAmount = 0;
  let dueNext30DaysAmount = 0;
  let openInvoiceCount = 0;
  let excludedBadCreditAmount = 0;
  let excludedBadCreditInvoiceCount = 0;

  const isBadCreditCustomer_ = function(c) {
    if (!c) return false;
    const ct = String(c.CustomerType || '');
    const st = String(c.Status || '');
    const cs = String(c.CreditStatus || '');
    const nt = String(c.Notes || c.BillingPaymentNote || '');
    if (/ประวัติเสีย|ไม่ชำระ|เครดิตเสีย|หนี้สูญ|หนี้เสีย|งดขาย|BAD_DEBT|BLACKLIST|BLOCKED/i.test(ct + ' ' + st + ' ' + cs)) return true;
    if (/เครดิตเสีย|หนี้สูญ|หนี้เสีย|ฟ้องร้อง/i.test(nt)) return true;
    if (c.IsInactive === true || String(c.IsInactive || '').toLowerCase() === 'true') return true;
    return false;
  };

  const custAgg = {};

  arRows.forEach(function(inv) {
    const bal = Number(inv.BalanceAmount || 0);
    if (!Number.isFinite(bal) || bal <= 0.01) return;
    const st = String(inv.Status || '').toUpperCase();
    if (st === 'PAID' || st === 'CANCELLED') return;

    const ec = String(inv.ExpressCode || inv.CustomerCode || '').trim();
    const cust = custById[String(inv.CustomerID || '').trim()]
      || custByExp[ec]
      || (/^\d{1,4}$/.test(ec) ? custByExp[ec.padStart(4, '0')] : null)
      || null;
    const cid = cust ? String(cust.CustomerID) : ('EXP-' + (ec || inv.InvoiceNo));
    if (restrictToSales && (!cust || !allowedCustIds[cid])) return;

    const invDate = parseIsoDateSafe_(inv.InvoiceDate) || todayMid;
    const creditDays = Math.max(0, Number((cust && cust.CreditDays) || 30));
    const rawDue = parseIsoDateSafe_(inv.DueDate) || new Date(invDate.getFullYear(), invDate.getMonth(), invDate.getDate() + creditDays);

    const bType = String((cust && cust.BillingCycleType) || 'ON_DELIVERY').toUpperCase();
    const bDay = Number((cust && cust.BillingCycleDay) || 0) || 0;
    const pType = String((cust && cust.PaymentCycleType) || 'CREDIT_DAYS').toUpperCase();
    const pDay = Number((cust && cust.PaymentCycleDay) || 0) || 0;

    // 3-Layer Expected Payment Date: Layer 3 (INV Confirmed) -> Layer 2 (12-Month Table) -> Layer 1 (Basic Rule)
    const invNoKey = String(inv.InvoiceNo || '').trim().toUpperCase();
    const invSched = invSchedByNo[invNoKey] || null;
    const invClaim = claimsByInv[invNoKey] || null;
    const resolvedPay = resolveInvoiceExpectedPayDate_(invDate, rawDue, cust, invSched);
    const expectedPayDateObj = resolvedPay.dateObj;
    const expectedPayIso = fmtIsoDateLocal_(expectedPayDateObj);
    const missedConfirmed = (resolvedPay.source === 'CONFIRMED' && !invClaim && todayMid > expectedPayDateObj);

    const daysOverdue = Math.floor((todayMid.getTime() - expectedPayDateObj.getTime()) / 86400000);
    const daysUntilExpectedPay = Math.floor((expectedPayDateObj.getTime() - todayMid.getTime()) / 86400000);

    openInvoiceCount++;
    totalOutstanding += bal;
    if (daysOverdue > 0) overdueAmount += bal;
    if (daysOverdue > 15) overdueOver15Amount += bal;

    // Cashflow forecast: exclude bad-credit / severely overdue (>180d unconfirmed) invoices from 6-week expected cashflow
    const isBadCreditInv = (isBadCreditCustomer_(cust) || (daysOverdue > 180 && resolvedPay.source !== 'CONFIRMED'));
    if (isBadCreditInv) {
      excludedBadCreditAmount += bal;
      excludedBadCreditInvoiceCount++;
    } else {
      const effectiveDays = Math.max(0, daysUntilExpectedPay);
      if (effectiveDays <= 6) dueNext7DaysAmount += bal;
      if (effectiveDays <= 29) dueNext30DaysAmount += bal;
      const wkIdx = Math.floor(effectiveDays / 7);
      if (wkIdx >= 0 && wkIdx < 6) {
        const refSoRaw = String(inv.ReferenceSO || inv.SONumber || '').trim();
        const matchedPo = refSoRaw ? (soPoByNum[refSoRaw.toUpperCase()] || '') : '';
        const refPo = matchedPo || String(inv.CustomerPO || '').trim() || refSoRaw;
        weeks[wkIdx].invoiceCount++;
        weeks[wkIdx].expectedAmount += bal;
        weeks[wkIdx].invoices.push({
          invoiceNo: String(inv.InvoiceNo || '').trim(),
          customerId: cust ? cust.CustomerID : '',
          expressCode: (cust && (cust.ExpressCode || cust.CustomerCode)) || ec || '-',
          customerName: (cust && cust.CustomerName) || inv.CustomerName || '-',
          salesOwner: (cust && (cust.AssignedSalesUsername || cust.SalesOwner || cust.SalesCode)) || '-',
          invoiceDate: String(inv.InvoiceDate || '').slice(0, 10),
          dueDate: fmtIsoDateLocal_(rawDue),
          expectedPayDate: expectedPayIso,
          paySource: resolvedPay.source || 'DUE_DATE',
          referencePO: refPo,
          balanceAmount: Number(bal.toFixed(2)),
          daysOverdue: Math.max(0, daysOverdue),
          hasPendingClaim: Boolean(invClaim)
        });
      }
    }

    if (!custAgg[cid]) {
      const nextAnnualBill = findNextAnnualBillingDate_(cust, todayMid);
      const nextBillObj = nextAnnualBill || ((bType !== 'ON_DELIVERY') ? nextCycleDateOnOrAfter_(todayMid, bType, bDay) : null);
      const daysToBill = nextBillObj ? Math.floor((nextBillObj.getTime() - todayMid.getTime()) / 86400000) : 999;
      const hasAnnual = Boolean(cust && cust.AnnualScheduleJson && String(cust.AnnualScheduleJson).length > 4);
      custAgg[cid] = {
        customerId: cust ? cust.CustomerID : '',
        expressCode: (cust && (cust.ExpressCode || cust.CustomerCode)) || ec || '-',
        customerCode: (cust && cust.CustomerCode) || ec || '-',
        customerName: (cust && cust.CustomerName) || inv.CustomerName || '-',
        salesOwner: (cust && (cust.AssignedSalesUsername || cust.SalesOwner || cust.SalesCode)) || '-',
        creditDays: creditDays,
        billingCycleType: bType,
        billingCycleDay: bDay,
        paymentCycleType: pType,
        paymentCycleDay: pDay,
        billingPaymentNote: (cust && cust.BillingPaymentNote) || '',
        hasAnnualSchedule: hasAnnual,
        hasCustomSchedule: hasAnnual || (bType !== 'ON_DELIVERY' || pType !== 'CREDIT_DAYS'),
        billingScheduleLabel: hasAnnual ? 'ตารางรายเดือน (12 เดือน)' : formatScheduleLabel_(bType, bDay, true),
        paymentScheduleLabel: hasAnnual ? 'ตามตารางโอนทั้งปี' : formatScheduleLabel_(pType, pDay, false),
        nextBillingDate: nextBillObj ? fmtIsoDateLocal_(nextBillObj) : '',
        billingSoon: daysToBill >= 0 && daysToBill <= 7,
        confirmedInvCount: 0,
        missedConfirmedCount: 0,
        billedInvCount: 0,
        unbilledInvCount: 0,
        billingNos: [],
        invoiceCount: 0,
        totalBalance: 0,
        overdueAmount: 0,
        overdueOver15Amount: 0,
        maxOverdueDays: 0,
        nextExpectedPayDate: ''
      };
    }
    const ca = custAgg[cid];
    ca.invoiceCount++;
    if (resolvedPay.source === 'CONFIRMED') ca.confirmedInvCount++;
    if (missedConfirmed) ca.missedConfirmedCount++;
    if (invSched && invSched.billingNo) {
      ca.billedInvCount++;
      if (ca.billingNos.indexOf(invSched.billingNo) < 0) ca.billingNos.push(invSched.billingNo);
    } else {
      ca.unbilledInvCount++;
    }
    ca.totalBalance += bal;
    if (daysOverdue > 0) ca.overdueAmount += bal;
    if (daysOverdue > 15) ca.overdueOver15Amount += bal;
    if (daysOverdue > ca.maxOverdueDays) ca.maxOverdueDays = daysOverdue;
    if (!ca.nextExpectedPayDate || (expectedPayIso && expectedPayIso < ca.nextExpectedPayDate)) {
      ca.nextExpectedPayDate = expectedPayIso;
    }
  });

  const customerList = Object.values(custAgg).map(function(c) {
    c.totalBalance = Number(c.totalBalance.toFixed(2));
    c.overdueAmount = Number(c.overdueAmount.toFixed(2));
    c.overdueOver15Amount = Number(c.overdueOver15Amount.toFixed(2));
    return c;
  }).sort(function(a, b) {
    const ca = String(a.expressCode || a.customerCode || '').trim();
    const cb = String(b.expressCode || b.customerCode || '').trim();
    const na = /^\d+$/.test(ca) ? Number(ca) : 99999999;
    const nb = /^\d+$/.test(cb) ? Number(cb) : 99999999;
    if (na !== nb) return na - nb;
    return ca.localeCompare(cb);
  });

  weeks.forEach(function(w) {
    w.expectedAmount = Number(w.expectedAmount.toFixed(2));
    if (Array.isArray(w.invoices)) {
      w.invoices.sort(function(a, b) {
        if (a.expectedPayDate !== b.expectedPayDate) return String(a.expectedPayDate).localeCompare(String(b.expectedPayDate));
        return Number(b.balanceAmount || 0) - Number(a.balanceAmount || 0);
      });
    }
  });

  const overdueCustomers = customerList.filter(c => c.overdueAmount > 0);
  const overdueOver15Customers = customerList.filter(c => c.overdueOver15Amount > 0);
  const billingSoonCustomers = customerList.filter(c => c.billingSoon);
  const totalBilledInvCount = customerList.reduce((acc, c) => acc + Number(c.billedInvCount || 0), 0);
  const totalUnbilledInvCount = customerList.reduce((acc, c) => acc + Number(c.unbilledInvCount || 0), 0);
  const recentBillingNotes = [];
  try {
    if (ss && ss.getSheetByName('ExpressBillingNotes')) {
      const cutoff60Ms = Date.now() - (60 * 86400000);
      readSheetObjects_('ExpressBillingNotes').forEach(function(b) {
        if (String(b.DocStatus || 'N').toUpperCase() === 'C' || String(b.DocStatus || '').toUpperCase() === 'VOID') return;
        const bDt = String(b.BillingDate || '').slice(0, 10);
        const bMs = bDt ? Date.parse(bDt) : NaN;
        if (!isNaN(bMs) && bMs < cutoff60Ms) return;
        let invs = [];
        try { invs = JSON.parse(String(b.InvoiceNumbersJson || '[]')); } catch (_eJ) {}
        recentBillingNotes.push({
          billingNo: String(b.BillingNo || ''),
          billingDate: bDt,
          billedOutDate: String(b.BilledOutDate || '').slice(0, 10),
          expectedPayDate: String(b.ExpectedPayDate || '').slice(0, 10),
          expressCode: String(b.ExpressCode || ''),
          customerId: String(b.CustomerID || ''),
          customerName: String(b.CustomerName || ''),
          payCondition: String(b.PayCondition || ''),
          netAmount: Number(b.NetAmount || 0),
          invoiceCount: Number(b.InvoiceCount || invs.length || 0),
          invoiceNumbers: invs,
          accountingUser: String(b.AccountingUser || '')
        });
      });
      recentBillingNotes.sort(function(a, b) { return String(b.billingDate).localeCompare(String(a.billingDate)) || String(b.billingNo).localeCompare(String(a.billingNo)); });
    }
  } catch (_eBn) {}

  const isAccounting = String((user && user.RoleCode) || '').toUpperCase() === 'ACCOUNTING';
  return {
    asOfDate: todayIso,
    canSendDigest: !restrictToSales && !isAccounting,
    hideExecutiveCards: isAccounting,
    kpi: {
      totalOutstanding: Number(totalOutstanding.toFixed(2)),
      overdueAmount: Number(overdueAmount.toFixed(2)),
      overdueOver15Amount: Number(overdueOver15Amount.toFixed(2)),
      dueNext7DaysAmount: Number(dueNext7DaysAmount.toFixed(2)),
      dueNext30DaysAmount: Number(dueNext30DaysAmount.toFixed(2)),
      openInvoiceCount: openInvoiceCount,
      billedInvCount: totalBilledInvCount,
      unbilledInvCount: totalUnbilledInvCount,
      billingNoteCount: recentBillingNotes.length,
      customerCount: customerList.length,
      overdueCustomers: overdueCustomers.length,
      overdueOver15Customers: overdueOver15Customers.length,
      billingSoonCount: billingSoonCustomers.length
    },
    weeklyForecast: weeks,
    customers: customerList,
    billingNotes: recentBillingNotes,
    overdueCustomers: overdueCustomers.slice(0, 20),
    billingSoonCustomers: billingSoonCustomers.slice(0, 20)
  };
}

function getArCashflowDashboard_(user, params) {
  return computeArCashflowCore_(user, params || {});
}

function buildArCashflowReportForDigest_(params) {
  return computeArCashflowCore_(null, params || {});
}

function sendArCashflowDigestNow_(user, payload) {
  requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR']);
  const report = computeArCashflowCore_(null, payload || {});
  if (payload && payload.emailTo) report.emailTo = String(payload.emailTo).trim();
  if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendArCashflowDigest === 'function') {
    JSV_NOTIFY.sendArCashflowDigest(report);
  }
  writeAudit_(user.Username, user.RoleCode, 'AR_CASHFLOW', 'SEND_DIGEST_EMAIL', 'ExpressARInvoices', report.asOfDate, '',
    'ส่งอีเมลสรุป AR & Cashflow (ค้างรวม ฿' + report.kpi.totalOutstanding + ', เกิน 15 วัน ฿' + report.kpi.overdueOver15Amount + ')');
  return { sent: true, asOfDate: report.asOfDate, kpi: report.kpi };
}

// ============================================================================
// [ZONE: PROVISIONAL AR PAYMENT CLAIMS — แจ้งโอนรอบัญชีตัด Express]
// ============================================================================
const AR_CLAIM_HEADERS_ = [
  'ClaimID', 'CustomerID', 'ExpressCode', 'CustomerName', 'InvoiceNo',
  'ClaimedAmount', 'TransferDate', 'TransferRef', 'Note',
  'Status', 'ClaimedBy', 'ClaimedAt', 'CancelledBy', 'CancelledAt', 'MatchedAt'
];

function ensureArPaymentClaimsSheet_() {
  const ss = getDb_();
  let ws = ss.getSheetByName('ArPaymentClaims');
  if (!ws) {
    ws = ss.insertSheet('ArPaymentClaims');
    ws.getRange(1, 1, 1, AR_CLAIM_HEADERS_.length).setValues([AR_CLAIM_HEADERS_]);
  } else {
    ensureSheetColumns_('ArPaymentClaims', AR_CLAIM_HEADERS_);
  }
  return ws;
}

function getActiveArPaymentClaimsMap_() {
  const out = {};
  try {
    const ss = getDb_();
    if (!ss || !ss.getSheetByName('ArPaymentClaims')) return out;
    const rows = readSheetObjects_('ArPaymentClaims');
    const nowMs = Date.now();
    rows.forEach(function(r) {
      if (String(r.Status || '').toUpperCase() !== 'PENDING_EXPRESS') return;
      const invKey = String(r.InvoiceNo || '').trim().toUpperCase();
      if (!invKey) return;
      const claimedMs = r.ClaimedAt ? Date.parse(String(r.ClaimedAt)) : NaN;
      const daysPending = !isNaN(claimedMs) ? Math.max(0, Math.floor((nowMs - claimedMs) / 86400000)) : 0;
      const amt = Number(r.ClaimedAmount || 0);
      if (!out[invKey]) {
        out[invKey] = {
          claimId: r.ClaimID,
          claimedAmount: Number(amt.toFixed(2)),
          transferDate: String(r.TransferDate || ''),
          transferRef: String(r.TransferRef || ''),
          note: String(r.Note || ''),
          claimedBy: String(r.ClaimedBy || ''),
          claimedAt: String(r.ClaimedAt || ''),
          daysPending: daysPending,
          isStale3d: daysPending >= 3
        };
      } else {
        out[invKey].claimedAmount = Number((out[invKey].claimedAmount + amt).toFixed(2));
        if (daysPending > out[invKey].daysPending) {
          out[invKey].daysPending = daysPending;
          out[invKey].isStale3d = daysPending >= 3;
        }
      }
    });
  } catch (_) {}
  return out;
}

function submitArPaymentClaim_(user, payload) {
  const custId = String((payload && payload.customerId) || '').trim();
  const invList = Array.isArray(payload && payload.invoices) ? payload.invoices : [];
  if (!custId || invList.length === 0) throwAppError_('INVALID_INPUT', 'กรุณาเลือกลูกค้าและบิลที่ต้องการแจ้งโอนอย่างน้อย 1 ใบ');
  const cust = assertCustomerAccess_(user, custId);

  const transferDate = String(payload.transferDate || todayStr_()).trim().slice(0, 10);
  const transferRef = String(payload.transferRef || '').trim().slice(0, 120);
  const note = String(payload.note || '').trim().slice(0, 300);

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureArPaymentClaimsSheet_();
    const existing = readSheetObjects_('ArPaymentClaims', true);
    const pendingInvSet = {};
    existing.forEach(function(r) {
      if (String(r.Status || '').toUpperCase() === 'PENDING_EXPRESS') {
        pendingInvSet[String(r.InvoiceNo || '').trim().toUpperCase()] = true;
      }
    });

    const now = nowIso_();
    const created = [];
    let totalClaimed = 0;

    invList.forEach(function(it) {
      const invNo = String((it && it.invoiceNo) || '').trim();
      const amt = Number((it && it.amount) || 0);
      if (!invNo || !Number.isFinite(amt) || amt <= 0) return;
      if (pendingInvSet[invNo.toUpperCase()]) return;
      const claimId = generateUuid_('ARC');
      appendRowObject_('ArPaymentClaims', {
        ClaimID: claimId,
        CustomerID: cust.CustomerID,
        ExpressCode: cust.ExpressCode || cust.CustomerCode || '',
        CustomerName: cust.CustomerName || '',
        InvoiceNo: invNo,
        ClaimedAmount: Number(amt.toFixed(2)),
        TransferDate: transferDate,
        TransferRef: transferRef,
        Note: note,
        Status: 'PENDING_EXPRESS',
        ClaimedBy: user.Username,
        ClaimedAt: now,
        CancelledBy: '',
        CancelledAt: '',
        MatchedAt: ''
      });
      pendingInvSet[invNo.toUpperCase()] = true;
      totalClaimed += amt;
      created.push({ claimId: claimId, invoiceNo: invNo, amount: Number(amt.toFixed(2)) });
    });

    if (created.length === 0) {
      throwAppError_('ALREADY_CLAIMED', 'บิลที่เลือกมีการแจ้งโอนรอบัญชีตัดอยู่แล้ว');
    }

    invalidateSheetCache_('ArPaymentClaims');
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'AR_CLAIM', 'SUBMIT_PAYMENT_CLAIM', 'ArPaymentClaims', cust.CustomerID, '',
      'แจ้งโอนรอบัญชีตัด Express ' + created.length + ' บิล (' + created.map(c => c.invoiceNo).join(', ') + ') รวม ฿' + totalClaimed.toFixed(2));

    try {
      if (typeof JSV_NOTIFY !== 'undefined' && JSV_NOTIFY && typeof JSV_NOTIFY.sendArPaymentClaimAlert === 'function') {
        JSV_NOTIFY.sendArPaymentClaimAlert({
          customerName: cust.CustomerName || '',
          expressCode: cust.ExpressCode || cust.CustomerCode || '',
          invoiceNumbers: created.map(c => c.invoiceNo),
          totalAmount: Number(totalClaimed.toFixed(2)),
          transferDate: transferDate,
          transferRef: transferRef,
          note: note,
          claimedBy: user.FullName || user.Username
        });
      }
    } catch (_) {}

    return { createdCount: created.length, totalClaimed: Number(totalClaimed.toFixed(2)), claims: created };
  } finally {
    lock.releaseLock();
  }
}

function cancelArPaymentClaim_(user, payload) {
  const claimId = String((payload && payload.claimId) || '').trim();
  if (!claimId) throwAppError_('INVALID_INPUT', 'ไม่พบรหัสการแจ้งโอน');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureArPaymentClaimsSheet_();
    const rec = readSheetObjects_('ArPaymentClaims', true).find(r => String(r.ClaimID) === claimId);
    if (!rec) throwAppError_('NOT_FOUND', 'ไม่พบรายการแจ้งโอน');
    const role = String(user.RoleCode || '').toUpperCase();
    const isMgr = ['ADMIN', 'EXECUTIVE', 'SALES_MGR'].indexOf(role) >= 0;
    if (!isMgr && String(rec.ClaimedBy || '').toLowerCase() !== String(user.Username || '').toLowerCase()) {
      throwAppError_('FORBIDDEN', 'ไม่มีสิทธิ์ยกเลิกรายการแจ้งโอนของผู้อื่น');
    }
    const now = nowIso_();
    updateRowObjectByKey_('ArPaymentClaims', 'ClaimID', claimId, {
      Status: 'CANCELLED',
      CancelledBy: user.Username,
      CancelledAt: now
    });
    invalidateSheetCache_('ArPaymentClaims');
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'AR_CLAIM', 'CANCEL_PAYMENT_CLAIM', 'ArPaymentClaims', claimId, '',
      'ยกเลิกแจ้งโอนบิล ' + rec.InvoiceNo + ' (฿' + rec.ClaimedAmount + ')');
    return { claimId: claimId, invoiceNo: rec.InvoiceNo, status: 'CANCELLED' };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// [ZONE: 3-LAYER AR SCHEDULES — 12-MONTH TABLE & CONFIRMED INV PAY DATES]
// ============================================================================
const AR_INV_SCHED_HEADERS_ = [
  'InvoiceNo', 'CustomerID', 'ExpressCode', 'BillingNo', 'BilledDate', 'ConfirmedPayDate',
  'Note', 'UpdatedBy', 'UpdatedAt'
];

function ensureArInvoiceSchedulesSheet_() {
  const ss = getDb_();
  let ws = ss.getSheetByName('ArInvoiceSchedules');
  if (!ws) {
    ws = ss.insertSheet('ArInvoiceSchedules');
    ws.getRange(1, 1, 1, AR_INV_SCHED_HEADERS_.length).setValues([AR_INV_SCHED_HEADERS_]);
  } else {
    ensureSheetColumns_('ArInvoiceSchedules', AR_INV_SCHED_HEADERS_);
  }
  return ws;
}

function getArInvoiceSchedulesMap_() {
  const out = {};
  try {
    const ss = getDb_();
    if (!ss || !ss.getSheetByName('ArInvoiceSchedules')) return out;
    readSheetObjects_('ArInvoiceSchedules').forEach(function(r) {
      const k = String(r.InvoiceNo || '').trim().toUpperCase();
      if (!k) return;
      const bNo = String(r.BillingNo || '').trim();
      const cPay = String(r.ConfirmedPayDate || '').trim();
      if (!bNo && !cPay) return;
      out[k] = {
        invoiceNo: String(r.InvoiceNo || '').trim(),
        billingNo: bNo,
        billedDate: String(r.BilledDate || '').trim(),
        confirmedPayDate: cPay,
        note: String(r.Note || '').trim(),
        updatedBy: String(r.UpdatedBy || '').trim()
      };
    });
  } catch (_) {}
  return out;
}

function parseCustomerAnnualSchedule_(cust) {
  if (!cust || !cust.AnnualScheduleJson) return null;
  try {
    const parsed = JSON.parse(String(cust.AnnualScheduleJson));
    return (parsed && typeof parsed === 'object') ? parsed : null;
  } catch (_) {
    return null;
  }
}

function findNextAnnualBillingDate_(cust, todayMid) {
  const sched = parseCustomerAnnualSchedule_(cust);
  if (!sched) return null;
  let best = null;
  Object.keys(sched).forEach(function(yr) {
    const months = sched[yr] || {};
    Object.keys(months).forEach(function(m) {
      const row = months[m] || {};
      const bDt = parseIsoDateSafe_(row.bill || row.cutoff);
      if (bDt && bDt >= todayMid && (!best || bDt < best)) best = bDt;
    });
  });
  return best;
}

function resolveInvoiceExpectedPayDate_(invDate, rawDue, cust, invSched) {
  // Layer 3: Explicit confirmed payment date set per INV after billing verification
  if (invSched && invSched.confirmedPayDate) {
    const confDt = parseIsoDateSafe_(invSched.confirmedPayDate);
    if (confDt) return { dateObj: confDt, source: 'CONFIRMED' };
  }
  // Layer 2: Customer 12-month annual billing/payment schedule table
  const annual = parseCustomerAnnualSchedule_(cust);
  if (annual) {
    const entries = [];
    Object.keys(annual).forEach(function(yr) {
      const months = annual[yr] || {};
      Object.keys(months).forEach(function(m) {
        const r = months[m] || {};
        const cutDt = parseIsoDateSafe_(r.cutoff || r.bill);
        const payDt = parseIsoDateSafe_(r.pay);
        if (cutDt && payDt) entries.push({ cutDt: cutDt, payDt: payDt });
      });
    });
    entries.sort(function(a, b) { return a.cutDt.getTime() - b.cutDt.getTime(); });
    for (let i = 0; i < entries.length; i++) {
      if (entries[i].cutDt >= invDate) {
        return { dateObj: entries[i].payDt, source: 'ANNUAL_12M' };
      }
    }
  }
  // Layer 1: Basic customer payment cycle rule or invoice DueDate
  const pType = String((cust && cust.PaymentCycleType) || 'CREDIT_DAYS').toUpperCase();
  const pDay = Number((cust && cust.PaymentCycleDay) || 0) || 0;
  const fallbackDt = (pType && pType !== 'CREDIT_DAYS') ? nextCycleDateOnOrAfter_(rawDue, pType, pDay) : rawDue;
  return { dateObj: fallbackDt, source: 'RULE' };
}

function saveCustomerAnnualSchedule_(user, payload) {
  const custId = String((payload && payload.customerId) || '').trim();
  const yearKey = String((payload && payload.year) || new Date().getFullYear()).trim();
  const monthsObj = (payload && payload.months && typeof payload.months === 'object') ? payload.months : {};
  if (!custId) throwAppError_('INVALID_INPUT', 'ไม่พบรหัสลูกค้า');
  const cust = assertCustomerAccess_(user, custId);

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureSheetColumns_('Customers', AR_SCHEDULE_COLUMNS_);
    const current = parseCustomerAnnualSchedule_(cust) || {};
    const cleanYear = {};
    for (let m = 1; m <= 12; m++) {
      const row = monthsObj[String(m)] || monthsObj[m] || {};
      const cutoff = String(row.cutoff || '').trim().slice(0, 10);
      const bill = String(row.bill || '').trim().slice(0, 10);
      const pay = String(row.pay || '').trim().slice(0, 10);
      if (cutoff || bill || pay) cleanYear[String(m)] = { cutoff: cutoff, bill: bill, pay: pay };
    }
    if (Object.keys(cleanYear).length > 0) current[yearKey] = cleanYear;
    else delete current[yearKey];

    const jsonStr = Object.keys(current).length > 0 ? JSON.stringify(current) : '';
    const now = nowIso_();
    updateRowObjectByKey_('Customers', 'CustomerID', custId, {
      AnnualScheduleJson: jsonStr,
      UpdatedAt: now,
      UpdatedBy: user.Username
    });
    invalidateSheetCache_('Customers');
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'CUSTOMER', 'SAVE_ANNUAL_AR_SCHEDULE', 'Customers', custId, '',
      'บันทึกตารางวางบิล-โอนรายเดือน ปี ' + yearKey + ' (' + Object.keys(cleanYear).length + ' เดือน)');
    return { customerId: custId, year: yearKey, monthCount: Object.keys(cleanYear).length, annualScheduleJson: jsonStr };
  } finally {
    lock.releaseLock();
  }
}

function saveInvoiceConfirmedPayDates_(user, payload) {
  requireRole_(user, ['ADMIN', 'EXECUTIVE', 'SALES_MGR', 'ACCOUNTING']);
  const custId = String((payload && payload.customerId) || '').trim();
  const invNos = Array.isArray(payload && payload.invoiceNumbers) ? payload.invoiceNumbers.map(x => String(x || '').trim()).filter(Boolean) : [];
  const confirmedPayDate = String((payload && payload.confirmedPayDate) || '').trim().slice(0, 10);
  const billedDate = String((payload && payload.billedDate) || '').trim().slice(0, 10);
  const note = String((payload && payload.note) || '').trim().slice(0, 240);
  if (!custId || invNos.length === 0) throwAppError_('INVALID_INPUT', 'กรุณาเลือกบิล INV อย่างน้อย 1 ใบ');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(confirmedPayDate)) throwAppError_('INVALID_DATE', 'กรุณาระบุวันนัดโอนจริง (YYYY-MM-DD)');
  const cust = assertCustomerAccess_(user, custId);

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ensureArInvoiceSchedulesSheet_();
    const existing = readSheetObjects_('ArInvoiceSchedules', true);
    const byInv = {};
    existing.forEach(function(r) {
      if (r.InvoiceNo) byInv[String(r.InvoiceNo).trim().toUpperCase()] = r;
    });
    const now = nowIso_();
    invNos.forEach(function(invNo) {
      const rec = {
        InvoiceNo: invNo,
        CustomerID: cust.CustomerID,
        ExpressCode: cust.ExpressCode || cust.CustomerCode || '',
        BilledDate: billedDate,
        ConfirmedPayDate: confirmedPayDate,
        Note: note,
        UpdatedBy: user.Username,
        UpdatedAt: now
      };
      if (byInv[invNo.toUpperCase()]) {
        updateRowObjectByKey_('ArInvoiceSchedules', 'InvoiceNo', byInv[invNo.toUpperCase()].InvoiceNo, rec);
      } else {
        appendRowObject_('ArInvoiceSchedules', rec);
      }
    });
    invalidateSheetCache_('ArInvoiceSchedules');
    invalidateProdCacheVersion_();
    writeAudit_(user.Username, user.RoleCode, 'AR_SCHEDULE', 'CONFIRM_INV_PAY_DATE', 'ArInvoiceSchedules', cust.CustomerID, '',
      'ปักวันนัดโอนจริง ' + confirmedPayDate + ' จำนวน ' + invNos.length + ' บิล (' + invNos.join(', ') + ')');
    return { updatedCount: invNos.length, confirmedPayDate: confirmedPayDate };
  } finally {
    lock.releaseLock();
  }
}

const EXPRESS_BILLING_HEADERS_ = [
  'BillingNo', 'BillingDate', 'BilledOutDate', 'ExpectedPayDate', 'ExpressCode',
  'CustomerID', 'CustomerName', 'PayCondition', 'Remark', 'NetAmount',
  'InvoiceCount', 'InvoiceNumbersJson', 'DocStatus', 'AccountingUser', 'SyncedAt'
];

function ensureExpressBillingNotesSheet_() {
  const ss = getDb_();
  let ws = ss.getSheetByName('ExpressBillingNotes');
  if (!ws) {
    ws = ss.insertSheet('ExpressBillingNotes');
    ws.getRange(1, 1, 1, EXPRESS_BILLING_HEADERS_.length).setValues([EXPRESS_BILLING_HEADERS_]);
  } else {
    ensureSheetColumns_('ExpressBillingNotes', EXPRESS_BILLING_HEADERS_);
  }
  return ws;
}

function syncExpressBillingNotesBatch_(items, sourceTag) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    ensureExpressBillingNotesSheet_();
    ensureArInvoiceSchedulesSheet_();
    const custs = readCachedMasterSheet_('Customers', 180);
    const custByExp = {};
    custs.forEach(function(c) {
      const ec = String(c.ExpressCode || c.CustomerCode || '').trim();
      if (ec) {
        custByExp[ec] = c;
        if (/^\d{1,4}$/.test(ec)) custByExp[ec.padStart(4, '0')] = c;
      }
    });
    const existingNotes = readSheetObjects_('ExpressBillingNotes', true);
    const noteByNo = {};
    existingNotes.forEach(function(n) {
      if (n.BillingNo) noteByNo[String(n.BillingNo).trim().toUpperCase()] = n;
    });
    const existingScheds = readSheetObjects_('ArInvoiceSchedules', true);
    const schedByInv = {};
    existingScheds.forEach(function(s) {
      if (s.InvoiceNo) schedByInv[String(s.InvoiceNo).trim().toUpperCase()] = s;
    });

    const now = nowIso_();
    let inserted = 0, updated = 0, linkedInvs = 0;
    (Array.isArray(items) ? items : []).forEach(function(raw) {
      const bNo = String(raw.billingNo || raw.BILNUM || '').trim();
      if (!bNo) return;
      const rawCus = String(raw.expressCode || raw.CUSCOD || '').trim();
      const expCode = /^\d{1,4}$/.test(rawCus) ? rawCus.padStart(4, '0') : rawCus;
      const cust = custByExp[expCode] || custByExp[rawCus] || null;
      const bDate = String(raw.billingDate || '').slice(0, 10);
      const bOut = String(raw.billedOutDate || bDate).slice(0, 10);
      const expPay = String(raw.expectedPayDate || '').slice(0, 10);
      const invArr = Array.isArray(raw.invoiceNumbers) ? raw.invoiceNumbers.map(x => String(x || '').trim()).filter(Boolean) : [];
      const docSt = String(raw.docStatus || 'N').trim().toUpperCase();
      const accUser = String(raw.accountingUser || '').trim();

      const rec = {
        BillingNo: bNo,
        BillingDate: bDate,
        BilledOutDate: bOut,
        ExpectedPayDate: expPay,
        ExpressCode: expCode,
        CustomerID: cust ? cust.CustomerID : '',
        CustomerName: cust ? cust.CustomerName : String(raw.customerName || ''),
        PayCondition: String(raw.payCondition || ''),
        Remark: String(raw.remark || ''),
        NetAmount: Number(Number(raw.netAmount || 0).toFixed(2)),
        InvoiceCount: invArr.length,
        InvoiceNumbersJson: JSON.stringify(invArr),
        DocStatus: docSt,
        AccountingUser: accUser,
        SyncedAt: now
      };
      const key = bNo.toUpperCase();
      if (noteByNo[key]) {
        updateRowObjectByKey_('ExpressBillingNotes', 'BillingNo', noteByNo[key].BillingNo, rec);
        updated++;
      } else {
        appendRowObject_('ExpressBillingNotes', rec);
        noteByNo[key] = rec;
        inserted++;
      }

      if (docSt !== 'C' && docSt !== 'VOID') {
        invArr.forEach(function(invNo) {
          const ik = invNo.toUpperCase();
          const cur = schedByInv[ik];
          const isManualOverride = cur && cur.UpdatedBy && cur.UpdatedBy !== 'EXPRESS_BILLING' && String(cur.ConfirmedPayDate || '').trim() !== '';
          const sRec = {
            InvoiceNo: invNo,
            CustomerID: cust ? cust.CustomerID : (cur ? cur.CustomerID : ''),
            ExpressCode: expCode || (cur ? cur.ExpressCode : ''),
            BillingNo: bNo,
            BilledDate: bDate || (cur ? cur.BilledDate : ''),
            ConfirmedPayDate: isManualOverride ? cur.ConfirmedPayDate : (expPay || (cur ? cur.ConfirmedPayDate : '')),
            Note: isManualOverride ? cur.Note : ('วางบิล Express ' + bNo + (accUser ? (' (' + accUser + ')') : '')),
            UpdatedBy: isManualOverride ? cur.UpdatedBy : 'EXPRESS_BILLING',
            UpdatedAt: now
          };
          if (cur) {
            updateRowObjectByKey_('ArInvoiceSchedules', 'InvoiceNo', cur.InvoiceNo, sRec);
          } else {
            appendRowObject_('ArInvoiceSchedules', sRec);
          }
          schedByInv[ik] = sRec;
          linkedInvs++;
        });
      }
    });
    invalidateSheetCache_('ExpressBillingNotes');
    invalidateSheetCache_('ArInvoiceSchedules');
    invalidateProdCacheVersion_();
    return { inserted: inserted, updated: updated, linkedInvs: linkedInvs };
  } finally {
    lock.releaseLock();
  }
}
