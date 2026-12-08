// ============================================================================
// JSV UNIFIED ERP — PHASE 3: WMS / IMS 3-WAREHOUSE UI MODULE
// WH-01 / WH-02 / WH-03 Stock Lots, Receive PO/GR, Issue/Dispatch, Transfer,
// Cycle Count Adjust, Packaging Prep Queue & MRP Alerts, Stock Card Ledger
// ============================================================================

const P3 = {
  whFilter: 'ALL',
  groupFilter: 'ALL',
  lots: [],
  movements: [],
  prepQueue: [],
  mrpAlerts: [],
  allProducts: null
};

async function ensureP3Products() {
  if (!P3.allProducts) {
    const r = await api('/api/products?limit=1200');
    P3.allProducts = r.items || [];
  }
}

function fmtThaiDateTime(d) {
  if (!d) return '-';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleString('th-TH', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

// ============================================================================
// 1. WMS 3-WAREHOUSE STOCK VIEW (WH-01 / WH-02 / WH-03)
// ============================================================================
let wmsSearchTimer = null;
async function renderWmsStockView(q = '', wh = P3.whFilter, group = P3.groupFilter) {
  P3.whFilter = wh;
  P3.groupFilter = group;

  const [sumRes, lotsRes] = await Promise.all([
    api('/api/wms/summary'),
    api(`/api/wms/lots?warehouse=${encodeURIComponent(wh)}&group=${encodeURIComponent(group)}&q=${encodeURIComponent(q)}`)
  ]);
  P3.lots = lotsRes.items || [];

  const isFirst = !document.getElementById('wmsLotsBody');
  if (isFirst) {
    document.getElementById('viewContainer').innerHTML = `
      <div class="kpi-grid" id="wmsWhCards"></div>
      <div class="card">
        <div class="card-head">
          <h3>📦 สต็อกคงเหลือแยกคลัง & Lot (<span id="wmsLotCount">0</span> รายการ)</h3>
          <div class="toolbar">
            <input class="input" id="wmsSearch" placeholder="ค้นหา SKU, ชื่อสินค้า, Lot, JOB..." value="${esc(q)}" oninput="onWmsSearch()" style="min-width:220px;" />
            <select class="select" id="wmsWhSel" onchange="onWmsSearch()">
              <option value="ALL">ทุกคลัง (WH-01/02/03)</option>
              <option value="WH-01">WH-01 (คลังหลัก/เทรดดิ้ง)</option>
              <option value="WH-02">WH-02 (วัตถุดิบ/แกน/กล่อง)</option>
              <option value="WH-03">WH-03 (สินค้าสำเร็จรูป FG)</option>
            </select>
            <select class="select" id="wmsGrpSel" onchange="onWmsSearch()">
              <option value="ALL">ทุกกลุ่มสินค้า</option>
              <option value="RESIN">เม็ดพลาสติก (RESIN)</option>
              <option value="CORE">แกนกระดาษ (CORE)</option>
              <option value="BOX">กล่องบรรจุ (BOX)</option>
              <option value="SUPPLY">ซัพพลาย (SUPPLY)</option>
              <option value="HAND_ROLL">Hand Roll (FG)</option>
              <option value="MACHINE_ROLL">Machine Roll (FG)</option>
              <option value="SLIT_ROLL">Slit Roll (FG)</option>
            </select>
            <button class="btn btn-primary" onclick="openWmsReceiveModal()">+ รับของเข้าคลัง (PO/GR)</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>คลัง</th>
                <th>รหัสสินค้า / Express SKU</th>
                <th>ชื่อสินค้า / ลูกค้า</th>
                <th>Lot / JOB</th>
                <th>คงเหลือ</th>
                <th>ต้นทุน/หน่วย</th>
                <th>จัดการ</th>
              </tr>
            </thead>
            <tbody id="wmsLotsBody"></tbody>
          </table>
        </div>
      </div>
    `;
  }

  const whSel = document.getElementById('wmsWhSel');
  if (whSel) whSel.value = wh;
  const grpSel = document.getElementById('wmsGrpSel');
  if (grpSel) grpSel.value = group;

  document.getElementById('wmsWhCards').innerHTML = (sumRes.warehouses || []).map((w) => {
    const active = wh === w.warehouse_code;
    return `
      <div class="kpi" style="cursor:pointer;${active ? 'border-color:#2563eb;background:#eff6ff;' : ''}" onclick="selectWhCard('${w.warehouse_code}')">
        <div class="kpi-label"><b>${esc(w.warehouse_code)}</b> · ${esc(w.warehouse_name)}</div>
        <div class="kpi-val" style="font-size:22px;">${fmtNum(w.sku_count)} SKU <span style="font-size:13px;font-weight:500;color:#64748b;">(${fmtNum(w.lot_count)} Lots)</span></div>
        <div class="kpi-sub">ยอดรวม ${fmtNum(w.total_qty, 0)} หน่วย · มูลค่า ${fmtNum(w.total_value_thb, 0)} ฿</div>
      </div>
    `;
  }).join('') + `
    <div class="kpi" style="cursor:pointer;${wh === 'ALL' ? 'border-color:#10b981;background:#ecfdf5;' : ''}" onclick="selectWhCard('ALL')">
      <div class="kpi-label">สรุปงานคลังวันนี้</div>
      <div class="kpi-val" style="font-size:22px;">${fmtNum(sumRes.metrics?.today_movements || 0)} รายการ</div>
      <div class="kpi-sub">JOB รอจัดแพ็ค ${fmtNum(sumRes.metrics?.open_jobs_for_pkg || 0)} · เตือนต่ำกว่า Min ${fmtNum(sumRes.metrics?.low_stock_count || 0)}</div>
    </div>
  `;

  document.getElementById('wmsLotCount').textContent = fmtNum(P3.lots.length);
  document.getElementById('wmsLotsBody').innerHTML = P3.lots.length
    ? P3.lots.map((l) => `
      <tr>
        <td><span class="tag ${l.warehouse_code === 'WH-03' ? 'tag-green' : (l.warehouse_code === 'WH-02' ? 'tag-amber' : 'tag-blue')}">${esc(l.warehouse_code)}</span></td>
        <td>
          <b>${esc(l.item_code)}</b>
          ${l.express_sku && l.express_sku !== l.item_code ? `<div style="font-size:11px;color:#64748b;">SKU: ${esc(l.express_sku)}</div>` : ''}
        </td>
        <td>
          <div>${esc(l.item_name)}</div>
          <div style="font-size:11px;color:#64748b;">${esc(l.product_group)} ${l.customer_name ? '· ' + esc(l.customer_name) : ''}</div>
        </td>
        <td style="font-size:12px;">
          <div>${esc(l.lot_no || '-')}</div>
          ${l.job_no ? `<div style="color:#1d4ed8;font-weight:600;">${esc(l.job_no)}</div>` : ''}
        </td>
        <td><b>${fmtNum(l.qty_on_hand, 2)}</b> <span style="font-size:12px;color:#64748b;">${esc(l.base_unit || '')}</span></td>
        <td>${Number(l.unit_cost_thb) > 0 ? fmtNum(l.unit_cost_thb, 2) + ' ฿' : '-'}</td>
        <td style="white-space:nowrap;">
          <button class="btn btn-sm" onclick="openWmsIssueModal('${l.lot_id}')">📤 เบิก/จ่าย</button>
          <button class="btn btn-sm" onclick="openWmsTransferModal('${l.lot_id}')">🔀 โอนคลัง</button>
          <button class="btn btn-sm" onclick="openWmsAdjustModal('${l.lot_id}')">⚖️ นับยอด</button>
        </td>
      </tr>
    `).join('')
    : '<tr><td colspan="7" style="text-align:center;color:#64748b;padding:26px;">ไม่พบยอดสต็อกคงเหลือตามเงื่อนไข — กด <b>+ รับของเข้าคลัง (PO/GR)</b> เพื่อรับเข้า</td></tr>';
}

function selectWhCard(whCode) {
  const q = document.getElementById('wmsSearch')?.value || '';
  const grp = document.getElementById('wmsGrpSel')?.value || 'ALL';
  renderWmsStockView(q, whCode, grp);
}

function onWmsSearch() {
  clearTimeout(wmsSearchTimer);
  wmsSearchTimer = setTimeout(() => {
    renderWmsStockView(
      document.getElementById('wmsSearch')?.value || '',
      document.getElementById('wmsWhSel')?.value || 'ALL',
      document.getElementById('wmsGrpSel')?.value || 'ALL'
    );
  }, 200);
}

async function openWmsReceiveModal(presetProductId = null, presetWh = 'WH-02') {
  await ensureP3Products();
  const prodOpts = P3.allProducts.map((p) =>
    `<option value="${p.product_id}" data-wh="${esc(p.default_wh_code || 'WH-02')}" data-cost="${Number(p.std_cost_thb || 0)}" ${presetProductId === p.product_id ? 'selected' : ''}>${esc(p.item_code)} ${p.express_sku && p.express_sku !== p.item_code ? '[' + esc(p.express_sku) + '] ' : ''}— ${esc(p.item_name)}</option>`
  ).join('');

  openModal(`
    <h3>📥 รับของเข้าคลัง (Goods Receipt / PO / Opening)</h3>
    <form id="wmsRecForm" class="form-grid">
      <div class="field form-full">
        <label>เลือกสินค้า / วัตถุดิบ / บรรจุภัณฑ์ *</label>
        <select class="select" name="product_id" id="recProdSel" required onchange="onRecProdChange()">
          <option value="">-- เลือกสินค้า (${P3.allProducts.length} รายการ) --</option>
          ${prodOpts}
        </select>
      </div>
      <div class="field">
        <label>เข้าคลังสินค้า *</label>
        <select class="select" name="warehouse_code" id="recWhSel">
          <option value="WH-01" ${presetWh === 'WH-01' ? 'selected' : ''}>WH-01 (คลังหลัก/เทรดดิ้ง)</option>
          <option value="WH-02" ${presetWh === 'WH-02' ? 'selected' : ''}>WH-02 (วัตถุดิบ/แกน/กล่อง)</option>
          <option value="WH-03" ${presetWh === 'WH-03' ? 'selected' : ''}>WH-03 (สินค้าสำเร็จรูป FG)</option>
        </select>
      </div>
      <div class="field">
        <label>ประเภทรายการ</label>
        <select class="select" name="tx_type">
          <option value="RECEIVE_PO">รับเข้าจาก PO / ซัพพลายเออร์</option>
          <option value="OPENING">ยอดยกมา (Opening Balance)</option>
          <option value="RECEIVE_FG">รับเข้าสินค้าสำเร็จรูป (FG)</option>
          <option value="RETURN">รับคืนเข้าคลัง</option>
        </select>
      </div>
      <div class="field"><label>จำนวนรับเข้า *</label><input class="input" type="number" step="0.01" name="qty" required min="0.01" value="100" /></div>
      <div class="field"><label>ราคาทุน/หน่วย (บาท)</label><input class="input" type="number" step="0.0001" name="unit_cost_thb" id="recCostInp" value="0" /></div>
      <div class="field"><label>เลข PO / ใบส่งของ (Ref Doc)</label><input class="input" name="ref_doc" placeholder="เช่น PO-2026-015" /></div>
      <div class="field"><label>เลข Lot (เว้นว่างให้รัน GR อัตโนมัติ)</label><input class="input" name="lot_no" placeholder="เช่น LOT-261208" /></div>
      <div class="field form-full"><label>หมายเหตุ</label><input class="input" name="notes" placeholder="ชื่อผู้จำหน่าย หรือหมายเหตุการรับเข้า" /></div>
      <div class="modal-actions form-full">
        <button type="button" class="btn" onclick="closeModal()">ยกเลิก</button>
        <button type="submit" class="btn btn-primary">บันทึกรับเข้าคลัง</button>
      </div>
    </form>
  `, '600px');

  document.getElementById('wmsRecForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    payload.qty = Number(payload.qty);
    payload.unit_cost_thb = Number(payload.unit_cost_thb || 0);
    try {
      const r = await api('/api/wms/receive', { method: 'POST', body: JSON.stringify(payload) });
      closeModal();
      showToast(`รับของเข้าคลังสำเร็จ (${r.doc_no})`);
      if (STATE.activeView === 'wms') renderWmsStockView();
      else if (STATE.activeView === 'pkg_mrp') renderPackagingMrpView();
    } catch (err) {
      alert(err.message);
    }
  };
}

function onRecProdChange() {
  const sel = document.getElementById('recProdSel');
  const opt = sel.options[sel.selectedIndex];
  if (opt && opt.value) {
    if (opt.dataset.wh) document.getElementById('recWhSel').value = opt.dataset.wh;
    if (Number(opt.dataset.cost) > 0) document.getElementById('recCostInp').value = opt.dataset.cost;
  }
}

function openWmsIssueModal(lotId) {
  const l = P3.lots.find((x) => x.lot_id === lotId);
  if (!l) return;
  openModal(`
    <h3>📤 เบิกจ่าย / ตัดสต็อกส่งลูกค้า</h3>
    <div style="font-size:13px;color:#475569;margin-bottom:12px;">
      <b>[${esc(l.warehouse_code)}] ${esc(l.item_code)}</b> — ${esc(l.item_name)}<br/>
      Lot: <b>${esc(l.lot_no || '-')}</b> · คงเหลือ: <b style="color:#059669;">${fmtNum(l.qty_on_hand, 2)} ${esc(l.base_unit || '')}</b>
    </div>
    <form id="wmsIssueForm" class="form-grid">
      <div class="field">
        <label>ประเภทการจ่ายออก *</label>
        <select class="select" name="tx_type">
          <option value="ISSUE_PROD">เบิกเข้าฝ่ายผลิต (ISSUE_PROD)</option>
          <option value="ISSUE_PKG">เบิกบรรจุภัณฑ์แกน/กล่อง (ISSUE_PKG)</option>
          <option value="DISPATCH_SALE" ${l.warehouse_code === 'WH-03' ? 'selected' : ''}>จ่ายขายขึ้นรถส่งลูกค้า (DISPATCH_SALE)</option>
        </select>
      </div>
      <div class="field"><label>จำนวนที่จ่ายออก *</label><input class="input" type="number" step="0.01" name="qty" required min="0.01" max="${Number(l.qty_on_hand)}" value="${Number(l.qty_on_hand)}" /></div>
      <div class="field"><label>อ้างอิง JOB / SO / Invoice</label><input class="input" name="ref_doc" value="${esc(l.job_no || '')}" placeholder="เช่น JOB-202612-0001" /></div>
      <div class="field"><label>หมายเหตุ</label><input class="input" name="notes" placeholder="ผู้เบิก / ทะเบียนรถ" /></div>
      <div class="modal-actions form-full">
        <button type="button" class="btn" onclick="closeModal()">ยกเลิก</button>
        <button type="submit" class="btn btn-primary">ยืนยันตัดสต็อก</button>
      </div>
    </form>
  `);
  document.getElementById('wmsIssueForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = { ...Object.fromEntries(fd.entries()), lot_id: lotId };
    payload.qty = Number(payload.qty);
    try {
      const r = await api('/api/wms/issue', { method: 'POST', body: JSON.stringify(payload) });
      closeModal();
      showToast(`ตัดจ่ายสต็อกเรียบร้อย (${r.doc_no})`);
      renderWmsStockView();
    } catch (err) {
      alert(err.message);
    }
  };
}

function openWmsTransferModal(lotId) {
  const l = P3.lots.find((x) => x.lot_id === lotId);
  if (!l) return;
  const targets = ['WH-01', 'WH-02', 'WH-03'].filter((w) => w !== l.warehouse_code);
  openModal(`
    <h3>🔀 โอนย้ายสินค้าระหว่างคลัง</h3>
    <div style="font-size:13px;color:#475569;margin-bottom:12px;">
      ต้นทาง: <b>${esc(l.warehouse_code)}</b> · <b>${esc(l.item_code)}</b> (${esc(l.item_name)}) · คงเหลือ ${fmtNum(l.qty_on_hand, 2)}
    </div>
    <form id="wmsTrForm" class="form-grid">
      <div class="field">
        <label>โอนไปคลังปลายทาง *</label>
        <select class="select" name="to_warehouse">
          ${targets.map((w) => `<option value="${w}">${w}</option>`).join('')}
        </select>
      </div>
      <div class="field"><label>จำนวนที่โอน *</label><input class="input" type="number" step="0.01" name="qty" required min="0.01" max="${Number(l.qty_on_hand)}" value="${Number(l.qty_on_hand)}" /></div>
      <div class="field form-full"><label>หมายเหตุการโอน</label><input class="input" name="notes" placeholder="เช่น โอนเตรียมส่งมอบ" /></div>
      <div class="modal-actions form-full">
        <button type="button" class="btn" onclick="closeModal()">ยกเลิก</button>
        <button type="submit" class="btn btn-primary">ยืนยันโอนย้ายคลัง</button>
      </div>
    </form>
  `);
  document.getElementById('wmsTrForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = { ...Object.fromEntries(fd.entries()), lot_id: lotId };
    payload.qty = Number(payload.qty);
    try {
      const r = await api('/api/wms/transfer', { method: 'POST', body: JSON.stringify(payload) });
      closeModal();
      showToast(`โอนย้าย ${r.from} → ${r.to} สำเร็จ (${r.doc_no})`);
      renderWmsStockView();
    } catch (err) {
      alert(err.message);
    }
  };
}

function openWmsAdjustModal(lotId) {
  const l = P3.lots.find((x) => x.lot_id === lotId);
  if (!l) return;
  openModal(`
    <h3>⚖️ ปรับยอดตรวจนับสต็อกจริง (Cycle Count)</h3>
    <div style="font-size:13px;color:#475569;margin-bottom:12px;">
      <b>[${esc(l.warehouse_code)}] ${esc(l.item_code)}</b> · ยอดในระบบปัจจุบัน: <b>${fmtNum(l.qty_on_hand, 2)}</b>
    </div>
    <form id="wmsAdjForm" class="form-grid">
      <div class="field"><label>ยอดที่นับได้จริง *</label><input class="input" type="number" step="0.01" name="actual_qty" required min="0" value="${Number(l.qty_on_hand)}" /></div>
      <div class="field"><label>เหตุผลการปรับยอด *</label><input class="input" name="reason" required value="ตรวจนับสต็อกประจำเดือน" /></div>
      <div class="modal-actions form-full">
        <button type="button" class="btn" onclick="closeModal()">ยกเลิก</button>
        <button type="submit" class="btn btn-primary">บันทึกปรับยอด</button>
      </div>
    </form>
  `);
  document.getElementById('wmsAdjForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const r = await api('/api/wms/adjust', {
        method: 'POST',
        body: JSON.stringify({ lot_id: lotId, actual_qty: Number(fd.get('actual_qty')), reason: fd.get('reason') })
      });
      closeModal();
      showToast(`ปรับยอดสต็อกสำเร็จ (${r.doc_no} · ผลต่าง ${r.delta >= 0 ? '+' : ''}${r.delta})`);
      renderWmsStockView();
    } catch (err) {
      alert(err.message);
    }
  };
}

// ============================================================================
// 2. PACKAGING PREP QUEUE & MRP SHORTAGE ALERTS
// ============================================================================
async function renderPackagingMrpView() {
  const res = await api('/api/wms/packaging-mrp');
  P3.prepQueue = res.prep_queue || [];
  P3.mrpAlerts = res.mrp_alerts || [];

  const statusTag = (st) => ({
    READY: '<span class="tag tag-green">✅ พร้อมจ่าย</span>',
    SHORTAGE: '<span class="tag tag-red">⚠️ สต็อกไม่พอ</span>',
    ISSUED: '<span class="tag tag-gray">✔️ จ่ายครบแล้ว</span>'
  }[st] || st);

  document.getElementById('viewContainer').innerHTML = `
    <div class="card">
      <div class="card-head">
        <h3>📋 คิวจัดเตรียมแกน & กล่องสำหรับใบสั่งผลิต (Packaging Prep · ${P3.prepQueue.length} JOB)</h3>
        <button class="btn" onclick="renderPackagingMrpView()">🔄 รีเฟรช</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>JOB / กำหนดส่ง</th>
              <th>ลูกค้า / สินค้า</th>
              <th>แกนกระดาษ (ใช้ / สต็อก)</th>
              <th>กล่องบรรจุ (ใช้ / สต็อก)</th>
              <th>สถานะ</th>
              <th>เบิกจ่าย</th>
            </tr>
          </thead>
          <tbody>
            ${P3.prepQueue.length
              ? P3.prepQueue.map((r, idx) => `
                <tr>
                  <td><b>${esc(r.job_no)}</b><div style="font-size:11.5px;color:#64748b;">ส่ง ${fmtThaiDate(r.due_date)}</div></td>
                  <td>
                    <div style="font-weight:600;">${esc(r.customer_name || '-')}</div>
                    <div style="font-size:11.5px;color:#475569;">${esc(r.item_code || '')} · เป้า ${fmtNum(r.target_rolls)} ม้วน</div>
                  </td>
                  <td style="font-size:12.5px;">
                    <div><b>${esc(r.core_code || '-')}</b> ${r.core_sku ? `(${esc(r.core_sku)})` : ''}</div>
                    <div>ต้องใช้ <b>${fmtNum(r.rem_cores)}</b> · มี <b style="color:${r.core_shortage > 0 ? '#dc2626' : '#059669'};">${fmtNum(r.core_stock_qty)}</b></div>
                  </td>
                  <td style="font-size:12.5px;">
                    <div><b>${esc(r.box_code || '-')}</b> ${r.box_sku ? `(${esc(r.box_sku)})` : ''}</div>
                    <div>ต้องใช้ <b>${fmtNum(r.rem_boxes)}</b> · มี <b style="color:${r.box_shortage > 0 ? '#dc2626' : '#059669'};">${fmtNum(r.box_stock_qty)}</b></div>
                  </td>
                  <td>${statusTag(r.prep_status)}</td>
                  <td style="white-space:nowrap;">
                    ${r.core_product_id && r.rem_cores > 0 ? `<button class="btn btn-sm" onclick="quickIssuePkg(${idx}, 'CORE')">จ่ายแกน</button>` : ''}
                    ${r.box_product_id && r.rem_boxes > 0 ? `<button class="btn btn-sm" onclick="quickIssuePkg(${idx}, 'BOX')">จ่ายกล่อง</button>` : ''}
                  </td>
                </tr>
              `).join('')
              : '<tr><td colspan="6" style="text-align:center;color:#64748b;padding:24px;">ยังไม่มีใบสั่งผลิต (JOB) ที่รอจัดเตรียมแกน/กล่อง</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <h3>🚨 แจ้งเตือนสต็อกต่ำกว่าจุดสั่งซื้อ (MRP Low-Stock Alerts · ${P3.mrpAlerts.length} รายการ)</h3>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>รหัส / Express SKU</th><th>ชื่อสินค้า</th><th>คลังหลัก</th><th>คงเหลือ</th><th>จุดสั่งซื้อ (Min)</th><th>ขาดอยู่</th><th>จัดการ</th></tr>
          </thead>
          <tbody>
            ${P3.mrpAlerts.length
              ? P3.mrpAlerts.map((m) => {
                const short = Math.max(0, Number(m.min_stock_qty) - Number(m.on_hand_qty));
                return `
                  <tr>
                    <td><b>${esc(m.item_code)}</b></td>
                    <td>${esc(m.item_name)}<div style="font-size:11px;color:#64748b;">${esc(m.category_name || m.product_group)}</div></td>
                    <td><span class="tag tag-blue">${esc(m.default_wh_code || 'WH-02')}</span></td>
                    <td style="color:#dc2626;font-weight:700;">${fmtNum(m.on_hand_qty, 0)}</td>
                    <td>${fmtNum(m.min_stock_qty, 0)} ${esc(m.base_unit || '')}</td>
                    <td><span class="tag tag-red">ขาด ${fmtNum(short, 0)}</span></td>
                    <td><button class="btn btn-sm btn-primary" onclick="openWmsReceiveModal('${m.product_id}', '${esc(m.default_wh_code || 'WH-02')}')">+ รับเข้า</button></td>
                  </tr>
                `;
              }).join('')
              : '<tr><td colspan="7" style="text-align:center;color:#059669;padding:22px;">✅ ไม่มีรายการสต็อกต่ำกว่าจุดสั่งซื้อ (Min Stock)</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

async function quickIssuePkg(idx, kind) {
  const row = P3.prepQueue[idx];
  if (!row) return;
  const isCore = kind === 'CORE';
  const prodId = isCore ? row.core_product_id : row.box_product_id;
  const qty = isCore ? row.rem_cores : row.rem_boxes;
  const label = isCore ? `แกน ${row.core_code}` : `กล่อง ${row.box_code}`;
  if (!confirm(`ยืนยันตัดจ่าย ${label} จำนวน ${qty} สำหรับ ${row.job_no} ?`)) return;
  try {
    await api('/api/wms/issue', {
      method: 'POST',
      body: JSON.stringify({
        warehouse_code: 'WH-02',
        product_id: prodId,
        qty,
        tx_type: 'ISSUE_PKG',
        ref_doc: row.job_no,
        notes: `เบิก${isCore ? 'แกน' : 'กล่อง'}ให้ ${row.job_no} (${row.customer_name || ''})`
      })
    });
    showToast(`ตัดจ่าย ${label} จำนวน ${qty} เรียบร้อย`);
    renderPackagingMrpView();
  } catch (err) {
    alert(err.message);
  }
}

// ============================================================================
// 3. STOCK CARD / MOVEMENT LEDGER
// ============================================================================
let mvSearchTimer = null;
async function renderStockCardView(q = '', wh = 'ALL', tx = 'ALL') {
  const res = await api(`/api/wms/movements?warehouse=${encodeURIComponent(wh)}&tx_type=${encodeURIComponent(tx)}&q=${encodeURIComponent(q)}`);
  P3.movements = res.items || [];

  if (!document.getElementById('mvTableBody')) {
    document.getElementById('viewContainer').innerHTML = `
      <div class="card">
        <div class="card-head">
          <h3>📜 บัตรคุมสต็อก & ประวัติเคลื่อนไหว (Stock Card Ledger)</h3>
          <div class="toolbar">
            <input class="input" id="mvSearch" placeholder="ค้นหาเลขเอกสาร, JOB, SKU, Lot..." value="${esc(q)}" oninput="onMvSearch()" style="min-width:220px;" />
            <select class="select" id="mvWhSel" onchange="onMvSearch()">
              <option value="ALL">ทุกคลัง</option>
              <option value="WH-01">WH-01</option>
              <option value="WH-02">WH-02</option>
              <option value="WH-03">WH-03</option>
            </select>
            <select class="select" id="mvTxSel" onchange="onMvSearch()">
              <option value="ALL">ทุกประเภท</option>
              <option value="RECEIVE_PO">รับเข้า PO/GR</option>
              <option value="RECEIVE_FG">รับเข้า FG (จากกรอม้วน)</option>
              <option value="ISSUE_PROD">เบิกผลิต</option>
              <option value="ISSUE_PKG">เบิกบรรจุภัณฑ์</option>
              <option value="DISPATCH_SALE">จ่ายขายส่งลูกค้า</option>
              <option value="TRANSFER">โอนย้ายคลัง</option>
              <option value="ADJUST_COUNT">ปรับยอดนับสต็อก</option>
            </select>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>วัน-เวลา</th><th>เลขเอกสาร / อ้างอิง</th><th>ประเภท</th><th>คลัง</th><th>สินค้า / Lot</th><th>จำนวน (+/-)</th><th>ผู้บันทึก</th></tr>
            </thead>
            <tbody id="mvTableBody"></tbody>
          </table>
        </div>
      </div>
    `;
  }

  document.getElementById('mvTableBody').innerHTML = P3.movements.length
    ? P3.movements.map((m) => {
      const d = Number(m.qty_delta || 0);
      return `
        <tr>
          <td style="font-size:12px;white-space:nowrap;">${fmtThaiDateTime(m.movement_at)}</td>
          <td><b>${esc(m.doc_no)}</b>${m.ref_doc ? `<div style="font-size:11px;color:#1d4ed8;">Ref: ${esc(m.ref_doc)}</div>` : ''}</td>
          <td><span class="tag ${d >= 0 ? 'tag-green' : 'tag-amber'}">${esc(m.tx_type)}</span></td>
          <td><span class="tag tag-blue">${esc(m.warehouse_code)}</span></td>
          <td>
            <b>${esc(m.item_code)}</b> — ${esc(m.item_name)}
            <div style="font-size:11px;color:#64748b;">Lot: ${esc(m.lot_no || '-')} ${m.notes ? '· ' + esc(m.notes) : ''}</div>
          </td>
          <td style="font-weight:700;color:${d >= 0 ? '#059669' : '#dc2626'};white-space:nowrap;">${d >= 0 ? '+' : ''}${fmtNum(d, 2)} ${esc(m.base_unit || '')}</td>
          <td style="font-size:12px;">${esc(m.created_by || '-')}</td>
        </tr>
      `;
    }).join('')
    : '<tr><td colspan="7" style="text-align:center;color:#64748b;padding:24px;">ยังไม่มีประวัติเคลื่อนไหวสต็อก</td></tr>';
}

function onMvSearch() {
  clearTimeout(mvSearchTimer);
  mvSearchTimer = setTimeout(() => {
    renderStockCardView(
      document.getElementById('mvSearch')?.value || '',
      document.getElementById('mvWhSel')?.value || 'ALL',
      document.getElementById('mvTxSel')?.value || 'ALL'
    );
  }, 200);
}
