// ============================================================================
// JSV UNIFIED ERP — PHASE 2: SALES & PRODUCTION MES UI MODULE
// Quotations (FM-MK-01), Production Jobs (CODE128 Barcode), Multi-Jumbo Rewind,
// Multi-Pallet Labels, and Supply Products with Dynamic Categories
// ============================================================================

const P2 = {
  customersCache: null,
  productsCache: null,
  quotations: [],
  jobs: [],
  jumbos: [],
  rewinds: [],
  supplies: [],
  supplyCategories: [],
  qtDraftItems: [],
  editingQtId: null,
  rewindTargetJobId: null
};

async function ensureP2Catalogs() {
  const tasks = [];
  if (!P2.customersCache) {
    tasks.push(api('/api/customers?limit=200').then((r) => { P2.customersCache = r.items || []; }));
  }
  if (!P2.productsCache) {
    tasks.push(api('/api/products?limit=200').then((r) => { P2.productsCache = r.items || []; }));
  }
  if (tasks.length) await Promise.all(tasks);
}

function buildBarcodeSvgHtml(text, heightPx = 38) {
  try {
    if (typeof window.JsBarcode !== 'function' || !text) return '';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    window.JsBarcode(svg, String(text), {
      format: 'CODE128',
      width: 1.5,
      height: heightPx,
      displayValue: true,
      fontSize: 11,
      margin: 2,
      background: 'transparent'
    });
    svg.style.maxWidth = '100%';
    svg.style.height = 'auto';
    return svg.outerHTML;
  } catch {
    return `<div style="font-family:monospace;font-weight:700;letter-spacing:2px;">*${esc(text)}*</div>`;
  }
}

function fmtThaiDate(d) {
  if (!d) return '-';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d).slice(0, 10);
  return dt.toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtCoreGrams(kg) {
  const n = Number(kg || 0);
  if (n <= 0) return '-';
  return `${Math.round(n * 1000)} กรัม (${n.toFixed(3)} กก.)`;
}

function bahtText(amount) {
  const n = Number(amount || 0);
  if (!Number.isFinite(n)) return 'ศูนย์บาทถ้วน';
  const digits = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
  const units = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน', 'ล้าน'];
  const convertInt = (numStr) => {
    let out = '';
    const len = numStr.length;
    for (let i = 0; i < len; i++) {
      const d = Number(numStr[i]);
      const pos = len - i - 1;
      const mod = pos % 6;
      if (d !== 0) {
        if (mod === 1 && d === 1) out += '';
        else if (mod === 1 && d === 2) out += 'ยี่';
        else if (mod === 0 && d === 1 && len > 1 && numStr[i - 1] !== '0') out += 'เอ็ด';
        else out += digits[d];
        out += units[mod];
      }
      if (mod === 0 && pos > 0) out += 'ล้าน';
    }
    return out || 'ศูนย์';
  };
  const fixed = Math.abs(n).toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  let text = convertInt(intPart) + 'บาท';
  if (decPart === '00') text += 'ถ้วน';
  else text += convertInt(decPart) + 'สตางค์';
  return n < 0 ? 'ลบ' + text : text;
}

function openPrintOverlay(title, bodyHtml) {
  const overlay = document.getElementById('printOverlay');
  document.getElementById('printOverlayTitle').textContent = title;
  document.getElementById('printArea').innerHTML = bodyHtml;
  overlay.classList.add('show');
}

function closePrintOverlay() {
  document.getElementById('printOverlay').classList.remove('show');
}

// ============================================================================
// 1. QUOTATIONS VIEW + FM-MK-01 PRINT + CONVERT TO SO/JOB
// ============================================================================
let qtSearchTimer = null;
async function renderQuotationsView(q = '', status = 'ALL') {
  const res = await api(`/api/sales/quotations?q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`);
  P2.quotations = res.items || [];

  const statusBadge = (s) => ({
    DRAFT: 'tag-gray',
    SENT: 'tag-blue',
    APPROVED: 'tag-green',
    CONVERTED: 'tag-amber',
    CANCELLED: 'tag-red'
  }[s] || 'tag-gray');

  if (!document.getElementById('qtTableBody')) {
    document.getElementById('viewContainer').innerHTML = `
      <div class="card">
        <div class="card-head">
          <h3>ใบเสนอราคา (Quotations · FM-MK-01)</h3>
          <div class="toolbar">
            <input class="input" id="qtSearch" placeholder="ค้นหาเลข QT, ชื่อลูกค้า..." value="${esc(q)}" oninput="onQtSearch()" style="min-width:220px;" />
            <select class="select" id="qtStatusFilter" onchange="onQtSearch()">
              <option value="ALL">ทุกสถานะ</option>
              <option value="DRAFT">DRAFT (ร่าง)</option>
              <option value="SENT">SENT (ส่งลูกค้าแล้ว)</option>
              <option value="APPROVED">APPROVED (อนุมัติ)</option>
              <option value="CONVERTED">CONVERTED (เปิด JOB แล้ว)</option>
            </select>
            <button class="btn btn-primary" onclick="openQuotationModal()">+ สร้างใบเสนอราคาใหม่</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>เลขที่เอกสาร</th>
                <th>วันที่ / หมดอายุ</th>
                <th>ลูกค้า</th>
                <th>รายการ</th>
                <th>ยอดรวมสุทธิ (รวม VAT)</th>
                <th>สถานะ</th>
                <th>จัดการ</th>
              </tr>
            </thead>
            <tbody id="qtTableBody"></tbody>
          </table>
        </div>
      </div>
    `;
  }

  document.getElementById('qtTableBody').innerHTML = P2.quotations.length
    ? P2.quotations.map((qt) => `
      <tr>
        <td><b>${esc(qt.quote_no)}</b><div style="font-size:11px;color:#64748b;">${esc(qt.sales_name || '')}</div></td>
        <td>${fmtThaiDate(qt.quote_date)}<div style="font-size:11px;color:#64748b;">ถึง ${fmtThaiDate(qt.valid_until)}</div></td>
        <td>${esc(qt.customer_name)}<div style="font-size:11px;color:#64748b;">${esc(qt.payment_term)} ${qt.credit_days ? qt.credit_days + ' วัน' : ''}</div></td>
        <td>${fmtNum(qt.item_count)} รายการ</td>
        <td><b>${fmtNum(qt.grand_total_thb, 2)} ฿</b></td>
        <td><span class="tag ${statusBadge(qt.status)}">${esc(qt.status)}</span></td>
        <td style="white-space:nowrap;">
          <button class="btn btn-sm" onclick="printQuotationFM01('${qt.quote_id}')">🖨️ FM-MK-01</button>
          <button class="btn btn-sm" onclick="openQuotationModal('${qt.quote_id}')">✏️ แก้ไข</button>
          ${qt.status !== 'CONVERTED' && qt.status !== 'CANCELLED'
            ? `<button class="btn btn-sm btn-primary" onclick="openConvertQtModal('${qt.quote_id}', '${esc(qt.quote_no)}')">🚀 เปิด JOB</button>`
            : ''}
        </td>
      </tr>
    `).join('')
    : '<tr><td colspan="7" style="text-align:center;color:#64748b;padding:28px;">ยังไม่มีใบเสนอราคา — กด <b>+ สร้างใบเสนอราคาใหม่</b> เพื่อเริ่มต้น</td></tr>';
}

function onQtSearch() {
  clearTimeout(qtSearchTimer);
  qtSearchTimer = setTimeout(() => {
    renderQuotationsView(
      document.getElementById('qtSearch')?.value || '',
      document.getElementById('qtStatusFilter')?.value || 'ALL'
    );
  }, 200);
}

async function openQuotationModal(quoteId = null) {
  await ensureP2Catalogs();
  P2.editingQtId = quoteId;
  let qt = {
    customer_id: '',
    customer_name: '',
    payment_term: 'CREDIT',
    credit_days: 30,
    discount_thb: 0,
    status: 'DRAFT',
    valid_until: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
    remarks: 'กำหนดส่งสินค้าภายใน 5-7 วันทำการหลังได้รับใบสั่งซื้อ (PO)'
  };
  P2.qtDraftItems = [];

  if (quoteId) {
    const res = await api(`/api/sales/quotations/${quoteId}`);
    qt = res.quotation;
    P2.qtDraftItems = (res.items || []).map((x) => ({
      product_id: x.product_id || null,
      item_code: x.item_code || '',
      item_name: x.item_name || '',
      quantity: Number(x.quantity || 1),
      unit: x.unit || 'ม้วน',
      unit_price_thb: Number(x.unit_price_thb || 0),
      discount_thb: Number(x.discount_thb || 0),
      spec_notes: x.spec_notes || ''
    }));
  }

  const custOpts = P2.customersCache.map((c) =>
    `<option value="${c.customer_id}" data-name="${esc(c.customer_name)}" data-term="${esc(c.payment_term)}" data-days="${c.credit_days}" ${qt.customer_id === c.customer_id ? 'selected' : ''}>${esc(c.express_code ? '[' + c.express_code + '] ' : '')}${esc(c.customer_name)}</option>`
  ).join('');

  const prodOpts = P2.productsCache.map((p) =>
    `<option value="${p.product_id}">${esc(p.item_code)} — ${esc(p.item_name)} ${Number(p.price_std_thb) > 0 ? '(' + fmtNum(p.price_std_thb, 2) + '฿)' : ''}</option>`
  ).join('');

  openModal(`
    <h3>${quoteId ? 'แก้ไขใบเสนอราคา ' + esc(qt.quote_no) : 'สร้างใบเสนอราคาใหม่ (FM-MK-01)'}</h3>
    <form id="qtForm">
      <div class="form-grid" style="margin-bottom:14px;">
        <div class="field form-full">
          <label>เลือกลูกค้า *</label>
          <select class="select" id="qtCustomerSelect" onchange="onQtCustChange()">
            <option value="">-- เลือกจากฐานข้อมูลลูกค้า (${P2.customersCache.length} ราย) --</option>
            ${custOpts}
          </select>
        </div>
        <div class="field form-full">
          <label>ชื่อลูกค้าบนเอกสาร *</label>
          <input class="input" id="qtCustomerName" required value="${esc(qt.customer_name || '')}" placeholder="พิมพ์ชื่อบริษัทหรือเลือกจากด้านบน" />
        </div>
        <div class="field">
          <label>เงื่อนไขชำระเงิน</label>
          <select class="select" id="qtPayTerm">
            <option value="CREDIT" ${qt.payment_term !== 'CASH' ? 'selected' : ''}>CREDIT (เครดิต)</option>
            <option value="CASH" ${qt.payment_term === 'CASH' ? 'selected' : ''}>CASH (เงินสด)</option>
          </select>
        </div>
        <div class="field">
          <label>วันเครดิต / ยืนราคาถึง</label>
          <div style="display:flex;gap:6px;">
            <input class="input" type="number" id="qtCreditDays" value="${esc(qt.credit_days ?? 30)}" style="width:85px;" />
            <input class="input" type="date" id="qtValidUntil" value="${esc(String(qt.valid_until || '').slice(0,10))}" style="flex:1;" />
          </div>
        </div>
      </div>

      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;margin-bottom:12px;">
        <div style="font-weight:600;font-size:13px;margin-bottom:8px;">เพิ่มรายการสินค้า</div>
        <div style="display:grid;grid-template-columns:2fr 80px 95px auto;gap:8px;align-items:end;">
          <div class="field">
            <label>เลือกสินค้า / สเปค</label>
            <select class="select" id="qtPickProd" onchange="onQtPickProd()">
              <option value="">-- เลือกสินค้า --</option>
              ${prodOpts}
            </select>
          </div>
          <div class="field"><label>จำนวน</label><input class="input" type="number" step="0.01" id="qtPickQty" value="60" /></div>
          <div class="field"><label>ราคา/หน่วย</label><input class="input" type="number" step="0.01" id="qtPickPrice" value="0" /></div>
          <button type="button" class="btn btn-primary" onclick="addQtDraftLine()">+ เพิ่ม</button>
        </div>
        <div style="margin-top:10px;" class="table-wrap">
          <table>
            <thead><tr><th>รายการ</th><th>จำนวน</th><th>ราคา/หน่วย</th><th>รวม</th><th></th></tr></thead>
            <tbody id="qtLinesBody"></tbody>
          </table>
        </div>
        <div id="qtSummaryLine" style="text-align:right;margin-top:8px;font-size:13.5px;"></div>
      </div>

      <div class="form-grid">
        <div class="field"><label>ส่วนลดท้ายบิล (บาท)</label><input class="input" type="number" step="0.01" id="qtDiscount" value="${esc(qt.discount_thb || 0)}" oninput="renderQtLines()" /></div>
        <div class="field">
          <label>สถานะเอกสาร</label>
          <select class="select" id="qtStatus">
            <option value="DRAFT" ${qt.status === 'DRAFT' ? 'selected' : ''}>DRAFT (ร่าง)</option>
            <option value="SENT" ${qt.status === 'SENT' ? 'selected' : ''}>SENT (ส่งลูกค้าแล้ว)</option>
            <option value="APPROVED" ${qt.status === 'APPROVED' ? 'selected' : ''}>APPROVED (อนุมัติ)</option>
          </select>
        </div>
        <div class="field form-full"><label>หมายเหตุ (แสดงบนฟอร์ม FM-MK-01)</label><textarea class="input" rows="2" id="qtRemarks">${esc(qt.remarks || '')}</textarea></div>
      </div>

      <div class="modal-actions">
        <button type="button" class="btn" onclick="closeModal()">ยกเลิก</button>
        <button type="submit" class="btn btn-primary">บันทึกใบเสนอราคา</button>
      </div>
    </form>
  `, '760px');

  renderQtLines();

  document.getElementById('qtForm').onsubmit = async (e) => {
    e.preventDefault();
    if (!P2.qtDraftItems.length) {
      alert('กรุณาเพิ่มรายการสินค้าอย่างน้อย 1 รายการ');
      return;
    }
    const payload = {
      customer_id: document.getElementById('qtCustomerSelect').value || null,
      customer_name: document.getElementById('qtCustomerName').value.trim(),
      payment_term: document.getElementById('qtPayTerm').value,
      credit_days: Number(document.getElementById('qtCreditDays').value || 0),
      valid_until: document.getElementById('qtValidUntil').value || null,
      discount_thb: Number(document.getElementById('qtDiscount').value || 0),
      status: document.getElementById('qtStatus').value,
      remarks: document.getElementById('qtRemarks').value.trim(),
      include_vat: true,
      items: P2.qtDraftItems
    };
    try {
      if (P2.editingQtId) {
        await api(`/api/sales/quotations/${P2.editingQtId}`, { method: 'PATCH', body: JSON.stringify(payload) });
        showToast('อัปเดตใบเสนอราคาเรียบร้อย');
      } else {
        await api('/api/sales/quotations', { method: 'POST', body: JSON.stringify(payload) });
        showToast('สร้างใบเสนอราคาใหม่เรียบร้อย');
      }
      closeModal();
      renderQuotationsView();
    } catch (err) {
      alert(err.message);
    }
  };
}

function onQtCustChange() {
  const sel = document.getElementById('qtCustomerSelect');
  const opt = sel.options[sel.selectedIndex];
  if (opt && opt.value) {
    document.getElementById('qtCustomerName').value = opt.dataset.name || '';
    document.getElementById('qtPayTerm').value = opt.dataset.term || 'CREDIT';
    document.getElementById('qtCreditDays').value = opt.dataset.days || 30;
  }
}

function onQtPickProd() {
  const pid = document.getElementById('qtPickProd').value;
  const p = P2.productsCache.find((x) => x.product_id === pid);
  if (p) {
    document.getElementById('qtPickPrice').value = Number(p.price_std_thb || 0);
  }
}

function addQtDraftLine() {
  const pid = document.getElementById('qtPickProd').value;
  const p = P2.productsCache.find((x) => x.product_id === pid);
  if (!p) return alert('กรุณาเลือกสินค้าก่อนกดเพิ่ม');
  const qty = Number(document.getElementById('qtPickQty').value || 1);
  const price = Number(document.getElementById('qtPickPrice').value || 0);
  P2.qtDraftItems.push({
    product_id: p.product_id,
    item_code: p.item_code,
    item_name: p.item_name,
    quantity: qty,
    unit: p.base_unit || 'ม้วน',
    unit_price_thb: price,
    discount_thb: 0,
    spec_notes: p.pack_info || ''
  });
  renderQtLines();
}

function updateQtDraftField(idx, field, val) {
  if (!P2.qtDraftItems[idx]) return;
  P2.qtDraftItems[idx][field] = (field === 'quantity' || field === 'unit_price_thb') ? Number(val || 0) : val;
  renderQtLines();
}

function removeQtDraftLine(idx) {
  P2.qtDraftItems.splice(idx, 1);
  renderQtLines();
}

function renderQtLines() {
  const body = document.getElementById('qtLinesBody');
  const sumEl = document.getElementById('qtSummaryLine');
  if (!body) return;
  let subtotal = 0;
  body.innerHTML = P2.qtDraftItems.length
    ? P2.qtDraftItems.map((it, idx) => {
      const lineTotal = Math.max(0, Number(it.quantity) * Number(it.unit_price_thb) - Number(it.discount_thb || 0));
      subtotal += lineTotal;
      return `
        <tr>
          <td>
            <div style="font-weight:600;">${esc(it.item_name)}</div>
            <div style="font-size:11px;color:#64748b;">${esc(it.item_code || '')}</div>
          </td>
          <td><input class="input" type="number" step="0.01" style="width:78px;padding:4px 6px;" value="${it.quantity}" onchange="updateQtDraftField(${idx},'quantity',this.value)" /></td>
          <td><input class="input" type="number" step="0.01" style="width:90px;padding:4px 6px;" value="${it.unit_price_thb}" onchange="updateQtDraftField(${idx},'unit_price_thb',this.value)" /></td>
          <td><b>${fmtNum(lineTotal, 2)}</b></td>
          <td><button type="button" class="btn btn-sm" onclick="removeQtDraftLine(${idx})">✕</button></td>
        </tr>
      `;
    }).join('')
    : '<tr><td colspan="5" style="text-align:center;color:#94a3b8;padding:12px;">ยังไม่มีรายการสินค้า</td></tr>';

  const disc = Number(document.getElementById('qtDiscount')?.value || 0);
  const taxable = Math.max(0, subtotal - disc);
  const vat = taxable * 0.07;
  const grand = taxable + vat;
  sumEl.innerHTML = `รวมก่อน VAT: <b>${fmtNum(taxable, 2)}</b> · VAT 7%: <b>${fmtNum(vat, 2)}</b> · <span style="color:#1d4ed8;font-size:15px;">ยอดสุทธิ: <b>${fmtNum(grand, 2)} บาท</b></span>`;
}

async function printQuotationFM01(quoteId) {
  const res = await api(`/api/sales/quotations/${quoteId}`);
  const qt = res.quotation;
  const items = res.items || [];
  const html = `
    <div style="max-width:790px;margin:0 auto;background:#fff;color:#0f172a;padding:22px 26px;font-size:13px;line-height:1.45;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2.5px solid #1e3a8a;padding-bottom:12px;margin-bottom:14px;">
        <div>
          <div style="font-size:18px;font-weight:700;color:#1e3a8a;">บริษัท เจเอสวี อินเตอร์โปรดักส์ จำกัด</div>
          <div style="font-size:12px;font-weight:600;color:#334155;">JSV INTERPRODUCTS CO., LTD.</div>
          <div style="font-size:11.5px;color:#475569;margin-top:4px;">ผู้ผลิตและจำหน่ายฟิล์มยืดพันพาเลท (Stretch Film) และอุปกรณ์บรรจุภัณฑ์ครบวงจร</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:19px;font-weight:700;color:#0f172a;">ใบเสนอราคา / QUOTATION</div>
          <div style="font-size:11.5px;color:#64748b;">FM-MK-01</div>
          <div style="margin-top:6px;font-weight:700;color:#1d4ed8;font-size:15px;">${esc(qt.quote_no)}</div>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1.35fr 1fr;gap:14px;margin-bottom:14px;border:1px solid #cbd5e1;border-radius:8px;padding:10px 14px;">
        <div>
          <div><b>เรียน / ลูกค้า:</b> ${esc(qt.customer_name)}</div>
          <div><b>ผู้ติดต่อ:</b> ${esc(qt.contact_name || '-')} · <b>โทร:</b> ${esc(qt.customer_phone || '-')}</div>
          <div><b>ที่อยู่:</b> ${esc(qt.customer_address || '-')}</div>
          ${qt.tax_id ? `<div><b>เลขประจำตัวผู้เสียภาษี:</b> ${esc(qt.tax_id)}</div>` : ''}
        </div>
        <div>
          <div><b>วันที่เอกสาร:</b> ${fmtThaiDate(qt.quote_date)}</div>
          <div><b>ยืนราคาถึงวันที่:</b> ${fmtThaiDate(qt.valid_until)}</div>
          <div><b>เงื่อนไขชำระเงิน:</b> ${esc(qt.payment_term)} ${qt.credit_days ? qt.credit_days + ' วัน' : ''}</div>
          <div><b>ผู้เสนอราคา:</b> ${esc(qt.sales_name || STATE.user?.full_name || '-')}</div>
        </div>
      </div>

      <table style="width:100%;border-collapse:collapse;margin-bottom:14px;font-size:12.5px;">
        <thead>
          <tr style="background:#1e3a8a;color:#fff;">
            <th style="border:1px solid #1e3a8a;padding:7px;text-align:center;width:45px;background:#1e3a8a;color:#fff;">ลำดับ</th>
            <th style="border:1px solid #1e3a8a;padding:7px;background:#1e3a8a;color:#fff;">รายการสินค้า / รายละเอียด</th>
            <th style="border:1px solid #1e3a8a;padding:7px;text-align:right;width:85px;background:#1e3a8a;color:#fff;">จำนวน</th>
            <th style="border:1px solid #1e3a8a;padding:7px;text-align:center;width:65px;background:#1e3a8a;color:#fff;">หน่วย</th>
            <th style="border:1px solid #1e3a8a;padding:7px;text-align:right;width:100px;background:#1e3a8a;color:#fff;">ราคา/หน่วย</th>
            <th style="border:1px solid #1e3a8a;padding:7px;text-align:right;width:110px;background:#1e3a8a;color:#fff;">จำนวนเงิน (บาท)</th>
          </tr>
        </thead>
        <tbody>
          ${items.map((it, idx) => `
            <tr>
              <td style="border:1px solid #cbd5e1;padding:7px;text-align:center;">${idx + 1}</td>
              <td style="border:1px solid #cbd5e1;padding:7px;">
                <div style="font-weight:600;">${esc(it.item_name)}</div>
                ${it.spec_notes ? `<div style="font-size:11.5px;color:#475569;">${esc(it.spec_notes)}</div>` : ''}
              </td>
              <td style="border:1px solid #cbd5e1;padding:7px;text-align:right;">${fmtNum(it.quantity, 0)}</td>
              <td style="border:1px solid #cbd5e1;padding:7px;text-align:center;">${esc(it.unit)}</td>
              <td style="border:1px solid #cbd5e1;padding:7px;text-align:right;">${fmtNum(it.unit_price_thb, 2)}</td>
              <td style="border:1px solid #cbd5e1;padding:7px;text-align:right;font-weight:600;">${fmtNum(it.line_total_thb, 2)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <div style="display:grid;grid-template-columns:1.25fr 1fr;gap:14px;align-items:start;">
        <div style="border:1px solid #cbd5e1;border-radius:8px;padding:10px 12px;">
          <div style="font-weight:700;margin-bottom:4px;">จำนวนเงินตัวอักษร:</div>
          <div style="color:#1e3a8a;font-weight:600;margin-bottom:8px;">(${esc(bahtText(qt.grand_total_thb))})</div>
          <div style="font-weight:700;margin-bottom:3px;">หมายเหตุ / เงื่อนไข:</div>
          <div style="font-size:12px;color:#475569;white-space:pre-line;">${esc(qt.remarks || '-')}</div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:12.5px;">
          <tr><td style="padding:5px 8px;border:1px solid #cbd5e1;">รวมเงิน</td><td style="padding:5px 8px;border:1px solid #cbd5e1;text-align:right;">${fmtNum(qt.subtotal_thb, 2)}</td></tr>
          ${Number(qt.discount_thb) > 0 ? `<tr><td style="padding:5px 8px;border:1px solid #cbd5e1;">ส่วนลด</td><td style="padding:5px 8px;border:1px solid #cbd5e1;text-align:right;">-${fmtNum(qt.discount_thb, 2)}</td></tr>` : ''}
          <tr><td style="padding:5px 8px;border:1px solid #cbd5e1;">ภาษีมูลค่าเพิ่ม 7%</td><td style="padding:5px 8px;border:1px solid #cbd5e1;text-align:right;">${fmtNum(qt.vat_thb, 2)}</td></tr>
          <tr style="background:#eff6ff;"><td style="padding:7px 8px;border:1px solid #1e3a8a;font-weight:700;color:#1e3a8a;">ยอดเงินสุทธิ (บาท)</td><td style="padding:7px 8px;border:1px solid #1e3a8a;text-align:right;font-weight:700;font-size:15px;color:#1e3a8a;">${fmtNum(qt.grand_total_thb, 2)}</td></tr>
        </table>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:28px;text-align:center;font-size:12px;">
        <div style="border-top:1px solid #94a3b8;padding-top:8px;">
          <div>ลงชื่อผู้สั่งซื้อ / อนุมัติสั่งซื้อ</div>
          <div style="color:#64748b;margin-top:4px;">วันที่ ____ / ____ / ________</div>
        </div>
        <div style="border-top:1px solid #94a3b8;padding-top:8px;">
          <div>ในนาม บริษัท เจเอสวี อินเตอร์โปรดักส์ จำกัด</div>
          <div style="color:#64748b;margin-top:4px;">ผู้เสนอราคา: ${esc(qt.sales_name || STATE.user?.full_name || '')}</div>
        </div>
      </div>
    </div>
  `;
  openPrintOverlay(`ใบเสนอราคา ${qt.quote_no} (FM-MK-01)`, html);
}

function openConvertQtModal(quoteId, quoteNo) {
  const defDue = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  openModal(`
    <h3>แปลงใบเสนอราคา ${esc(quoteNo)} เป็น SO + ใบสั่งผลิต (JOB)</h3>
    <form id="convQtForm" class="form-grid">
      <div class="field"><label>เลข PO ลูกค้า (ถ้ามี)</label><input class="input" name="customer_po" placeholder="เช่น PO-2026-089" /></div>
      <div class="field"><label>กำหนดส่ง / Due Date *</label><input class="input" type="date" name="due_date" required value="${defDue}" /></div>
      <div class="modal-actions form-full">
        <button type="button" class="btn" onclick="closeModal()">ยกเลิก</button>
        <button type="submit" class="btn btn-primary">ยืนยันเปิด SO & ใบสั่งผลิต (JOB)</button>
      </div>
    </form>
  `);
  document.getElementById('convQtForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const r = await api(`/api/sales/quotations/${quoteId}/convert-to-jobs`, {
        method: 'POST',
        body: JSON.stringify(Object.fromEntries(fd.entries()))
      });
      closeModal();
      showToast(`เปิด ${r.sales_order.so_no} และสร้าง ${r.jobs.length} ใบ JOB เรียบร้อย!`);
      navigate('jobs');
    } catch (err) {
      alert(err.message);
    }
  };
}

// ============================================================================
// 2. PRODUCTION JOBS VIEW + CODE128 BARCODE JOB ORDER + MULTI-PALLET PRINT
// ============================================================================
let jobSearchTimer = null;
async function renderJobsView(q = '', status = 'ALL') {
  const res = await api(`/api/mes/jobs?q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`);
  P2.jobs = res.items || [];

  const stBadge = (s) => ({
    PLANNED: 'tag-blue',
    IN_PROGRESS: 'tag-amber',
    COMPLETED: 'tag-green',
    CLOSED: 'tag-gray',
    CANCELLED: 'tag-red'
  }[s] || 'tag-gray');

  if (!document.getElementById('jobsTableBody')) {
    document.getElementById('viewContainer').innerHTML = `
      <div class="card">
        <div class="card-head">
          <h3>คิวใบสั่งผลิต (Production Jobs · CODE128)</h3>
          <div class="toolbar">
            <input class="input" id="jobSearch" placeholder="ค้นหาเลข JOB, SO, ลูกค้า, รหัสสินค้า..." value="${esc(q)}" oninput="onJobSearch()" style="min-width:240px;" />
            <select class="select" id="jobStatusFilter" onchange="onJobSearch()">
              <option value="ALL">ทุกสถานะ</option>
              <option value="PLANNED">PLANNED (รอผลิต)</option>
              <option value="IN_PROGRESS">IN_PROGRESS (กำลังผลิต)</option>
              <option value="COMPLETED">COMPLETED (ผลิตครบ)</option>
              <option value="CLOSED">CLOSED (ปิดงาน)</option>
            </select>
            <button class="btn btn-primary" onclick="openNewJobModal()">+ เปิดใบสั่งผลิตใหม่</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>เลข JOB / SO</th>
                <th>ลูกค้า & สเปคสินค้า</th>
                <th>แกน / กล่อง</th>
                <th>ความคืบหน้า (ม้วน)</th>
                <th>กำหนดส่ง</th>
                <th>สถานะ</th>
                <th>จัดการ</th>
              </tr>
            </thead>
            <tbody id="jobsTableBody"></tbody>
          </table>
        </div>
      </div>
    `;
  }

  document.getElementById('jobsTableBody').innerHTML = P2.jobs.length
    ? P2.jobs.map((j) => {
      const pct = Math.min(100, Math.round((Number(j.produced_rolls || 0) / Math.max(1, Number(j.target_rolls || 1))) * 100));
      return `
        <tr>
          <td>
            <b>${esc(j.job_no)}</b>
            <div style="font-size:11px;color:#64748b;">${esc(j.so_no || j.production_route)}</div>
          </td>
          <td>
            <div style="font-weight:600;">${esc(j.customer_name || '-')}</div>
            <div style="font-size:12px;color:#334155;"><b>${esc(j.item_code || '')}</b> ${esc(j.item_name || '')}</div>
          </td>
          <td style="font-size:12px;">
            <div>แกน: <b>${fmtCoreGrams(j.core_weight_kg)}</b></div>
            <div style="color:#64748b;">กล่อง: ${esc(j.box_code || '-')} (${j.rolls_per_carton || 6} ม้วน/ลัง)</div>
          </td>
          <td style="min-width:135px;">
            <div style="font-size:12.5px;"><b>${fmtNum(j.produced_rolls)}</b> / ${fmtNum(j.target_rolls)} ม้วน (${pct}%)</div>
            <div style="height:6px;background:#e2e8f0;border-radius:999px;overflow:hidden;margin-top:4px;">
              <div style="height:100%;width:${pct}%;background:${pct >= 100 ? '#10b981' : '#2563eb'};"></div>
            </div>
          </td>
          <td>${fmtThaiDate(j.due_date)}</td>
          <td><span class="tag ${stBadge(j.job_status)}">${esc(j.job_status)}</span></td>
          <td style="white-space:nowrap;">
            <button class="btn btn-sm" onclick="printJobOrder('${j.job_id}')">🖨️ ใบ JOB</button>
            <button class="btn btn-sm" onclick="openMultiPalletModal('${j.job_id}')">🏷️ พาเลท</button>
            <button class="btn btn-sm btn-primary" onclick="jumpToRewind('${j.job_id}')">🔄 กรอม้วน</button>
          </td>
        </tr>
      `;
    }).join('')
    : '<tr><td colspan="7" style="text-align:center;color:#64748b;padding:28px;">ยังไม่มีใบสั่งผลิต — กด <b>+ เปิดใบสั่งผลิตใหม่</b> หรือแปลงจากใบเสนอราคา</td></tr>';
}

function onJobSearch() {
  clearTimeout(jobSearchTimer);
  jobSearchTimer = setTimeout(() => {
    renderJobsView(
      document.getElementById('jobSearch')?.value || '',
      document.getElementById('jobStatusFilter')?.value || 'ALL'
    );
  }, 200);
}

async function openNewJobModal() {
  await ensureP2Catalogs();
  const defDue = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  openModal(`
    <h3>เปิดใบสั่งผลิตใหม่ (Production Job Order)</h3>
    <form id="newJobForm" class="form-grid">
      <div class="field form-full">
        <label>สินค้า / สเปคที่ต้องผลิต *</label>
        <select class="select" name="product_id" id="jobProdSel" required onchange="onJobProdChange()">
          <option value="">-- เลือกสินค้า (${P2.productsCache.length} รายการ) --</option>
          ${P2.productsCache.filter((p) => p.product_group !== 'SUPPLY').map((p) =>
            `<option value="${p.product_id}">${esc(p.item_code)} — ${esc(p.item_name)}</option>`
          ).join('')}
        </select>
      </div>
      <div class="field form-full">
        <label>ลูกค้า</label>
        <select class="select" name="customer_id" id="jobCustSel">
          <option value="">-- เลือกลูกค้า (หรือผลิตเข้าสต็อก) --</option>
          ${P2.customersCache.map((c) =>
            `<option value="${c.customer_id}">${esc(c.express_code ? '[' + c.express_code + '] ' : '')}${esc(c.customer_name)}</option>`
          ).join('')}
        </select>
      </div>
      <div class="field"><label>จำนวนที่สั่งผลิต (ม้วน) *</label><input class="input" type="number" name="target_rolls" required min="1" value="60" /></div>
      <div class="field"><label>กำหนดส่ง (Due Date) *</label><input class="input" type="date" name="due_date" required value="${defDue}" /></div>
      <div class="field">
        <label>เส้นทางผลิต</label>
        <select class="select" name="production_route">
          <option value="JUMBO_REWIND">เป่าจัมโบ้ → กรอม้วน (JUMBO_REWIND)</option>
          <option value="DIRECT_BLOW">เป่าออกเป็นม้วนสำเร็จ (DIRECT_BLOW)</option>
        </select>
      </div>
      <div class="field"><label>นน.แกน (กก.) / ม้วนต่อลัง</label><input class="input" id="jobSpecHint" disabled value="-" /></div>
      <div class="field form-full"><label>หมายเหตุถึงฝ่ายผลิต</label><textarea class="input" rows="2" name="production_note" placeholder="เช่น ใส่กล่อง A24 พันฟิล์มรัดพาเลท 60 ม้วน/พาเลท"></textarea></div>
      <div class="modal-actions form-full">
        <button type="button" class="btn" onclick="closeModal()">ยกเลิก</button>
        <button type="submit" class="btn btn-primary">สร้างใบสั่งผลิต (JOB)</button>
      </div>
    </form>
  `);
  document.getElementById('newJobForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    payload.target_rolls = Number(payload.target_rolls);
    if (!payload.customer_id) delete payload.customer_id;
    try {
      const r = await api('/api/mes/jobs', { method: 'POST', body: JSON.stringify(payload) });
      closeModal();
      showToast(`สร้างใบสั่งผลิต ${r.job.job_no} เรียบร้อย`);
      renderJobsView();
    } catch (err) {
      alert(err.message);
    }
  };
}

function onJobProdChange() {
  const pid = document.getElementById('jobProdSel').value;
  const p = P2.productsCache.find((x) => x.product_id === pid);
  if (p) {
    document.getElementById('jobSpecHint').value = `แกน ${fmtCoreGrams(p.core_weight_kg)} · กล่อง ${p.box_code || '-'} (${p.rolls_per_carton || 6} ม้วน/ลัง)`;
  }
}

function printJobOrder(jobId) {
  const j = P2.jobs.find((x) => x.job_id === jobId);
  if (!j) return;
  const barcodeSvg = buildBarcodeSvgHtml(j.job_no, 40);
  const cartons = Math.ceil(Number(j.target_rolls || 0) / Math.max(1, Number(j.rolls_per_carton || 6)));
  const html = `
    <div style="max-width:780px;margin:0 auto;border:2px solid #0f172a;border-radius:8px;padding:18px 22px;background:#fff;color:#0f172a;font-size:13px;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:12px;">
        <div>
          <div style="font-weight:800;font-size:16px;">บริษัท เจเอสวี อินเตอร์โปรดักส์ จำกัด (JSV INTERPRODUCTS CO., LTD.)</div>
          <div style="font-weight:700;color:#1d4ed8;font-size:15px;margin-top:2px;">ใบสั่งผลิต (PRODUCTION JOB ORDER)</div>
          <div style="font-size:12px;color:#475569;margin-top:2px;">วันที่เปิดงาน: ${fmtThaiDate(j.job_date)} · กำหนดส่ง: <b>${fmtThaiDate(j.due_date)}</b></div>
        </div>
        <div style="text-align:right;min-width:190px;">
          ${barcodeSvg}
        </div>
      </div>

      <table style="width:100%;border-collapse:collapse;margin-bottom:12px;font-size:13px;">
        <tr>
          <td style="border:1px solid #cbd5e1;padding:7px;width:22%;background:#f8fafc;font-weight:600;">เลขที่ใบสั่งผลิต</td>
          <td style="border:1px solid #cbd5e1;padding:7px;width:28%;font-weight:700;font-size:15px;color:#1d4ed8;">${esc(j.job_no)}</td>
          <td style="border:1px solid #cbd5e1;padding:7px;width:22%;background:#f8fafc;font-weight:600;">อ้างอิง SO / PO</td>
          <td style="border:1px solid #cbd5e1;padding:7px;width:28%;">${esc(j.so_no || '-')} ${j.customer_po ? '/ ' + esc(j.customer_po) : ''}</td>
        </tr>
        <tr>
          <td style="border:1px solid #cbd5e1;padding:7px;background:#f8fafc;font-weight:600;">ลูกค้า</td>
          <td colspan="3" style="border:1px solid #cbd5e1;padding:7px;font-weight:700;">${esc(j.customer_name || 'ผลิตเข้าสต็อกกลาง')}</td>
        </tr>
        <tr>
          <td style="border:1px solid #cbd5e1;padding:7px;background:#f8fafc;font-weight:600;">รหัส / สเปคสินค้า</td>
          <td colspan="3" style="border:1px solid #cbd5e1;padding:7px;font-weight:700;font-size:14px;">${esc(j.item_code || '')} — ${esc(j.item_name || '')}</td>
        </tr>
        <tr>
          <td style="border:1px solid #cbd5e1;padding:7px;background:#f8fafc;font-weight:600;">จำนวนสั่งผลิต</td>
          <td style="border:1px solid #cbd5e1;padding:7px;font-weight:700;font-size:15px;color:#059669;">${fmtNum(j.target_rolls)} ม้วน (${fmtNum(cartons)} ลัง)</td>
          <td style="border:1px solid #cbd5e1;padding:7px;background:#f8fafc;font-weight:600;">นน.ฟิล์มสุทธิ/ม้วน</td>
          <td style="border:1px solid #cbd5e1;padding:7px;">${Number(j.net_film_wt_kg || 0).toFixed(3)} กก.</td>
        </tr>
        <tr>
          <td style="border:1px solid #cbd5e1;padding:7px;background:#f8fafc;font-weight:600;">แกนกระดาษ (Core)</td>
          <td style="border:1px solid #cbd5e1;padding:7px;"><b>${fmtCoreGrams(j.core_weight_kg)}</b><div style="font-size:11.5px;color:#475569;">${esc(j.core_code || '-')} ${j.core_express_sku ? '(SKU: ' + esc(j.core_express_sku) + ')' : ''}</div></td>
          <td style="border:1px solid #cbd5e1;padding:7px;background:#f8fafc;font-weight:600;">กล่องบรรจุ (Box)</td>
          <td style="border:1px solid #cbd5e1;padding:7px;"><b>${esc(j.box_code || '-')}</b> (${j.rolls_per_carton || 6} ม้วน/ลัง)<div style="font-size:11.5px;color:#475569;">${j.box_express_sku ? 'SKU: ' + esc(j.box_express_sku) : ''}</div></td>
        </tr>
        <tr>
          <td style="border:1px solid #cbd5e1;padding:7px;background:#f8fafc;font-weight:600;">หมายเหตุการผลิต</td>
          <td colspan="3" style="border:1px solid #cbd5e1;padding:7px;min-height:42px;">${esc(j.production_note || '-')}</td>
        </tr>
      </table>

      <div style="font-weight:700;margin-bottom:6px;">ตารางบันทึกการกรอม้วน / ตรวจสอบคุณภาพหน้าเครื่อง:</div>
      <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:18px;">
        <thead>
          <tr style="background:#f1f5f9;">
            <th style="border:1px solid #94a3b8;padding:6px;">วันที่/กะ</th>
            <th style="border:1px solid #94a3b8;padding:6px;">เครื่อง</th>
            <th style="border:1px solid #94a3b8;padding:6px;">เลข Jumbo LOT</th>
            <th style="border:1px solid #94a3b8;padding:6px;">จำนวนม้วนดี</th>
            <th style="border:1px solid #94a3b8;padding:6px;">นน.จริง (กก.)</th>
            <th style="border:1px solid #94a3b8;padding:6px;">ผู้กรอ / QC</th>
          </tr>
        </thead>
        <tbody>
          ${[1,2,3,4].map(() => `<tr><td style="border:1px solid #94a3b8;height:26px;"></td><td style="border:1px solid #94a3b8;"></td><td style="border:1px solid #94a3b8;"></td><td style="border:1px solid #94a3b8;"></td><td style="border:1px solid #94a3b8;"></td><td style="border:1px solid #94a3b8;"></td></tr>`).join('')}
        </tbody>
      </table>

      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:18px;text-align:center;font-size:12px;margin-top:20px;">
        <div style="border-top:1px solid #64748b;padding-top:6px;">ผู้สั่งผลิต (${esc(j.created_by || '-')})</div>
        <div style="border-top:1px solid #64748b;padding-top:6px;">หัวหน้าฝ่ายผลิต</div>
        <div style="border-top:1px solid #64748b;padding-top:6px;">ผู้ตรวจรับเข้าคลัง (WH-03)</div>
      </div>
    </div>
  `;
  openPrintOverlay(`ใบสั่งผลิต ${j.job_no}`, html);
}

function openMultiPalletModal(jobId, presetRolls = null, fgLot = '') {
  const j = P2.jobs.find((x) => x.job_id === jobId) || {};
  const total = presetRolls || Number(j.target_rolls || 60);
  openModal(`
    <h3>พิมพ์ป้ายพาเลท (Multi-Pallet Labels · CODE128)</h3>
    <div style="font-size:13px;color:#475569;margin-bottom:12px;">
      <b>${esc(j.job_no || fgLot)}</b> · ${esc(j.customer_name || '')} · ${esc(j.item_code || '')} ${esc(j.item_name || '')}
    </div>
    <form id="palletPrintForm" class="form-grid">
      <div class="field"><label>จำนวนม้วนทั้งหมด *</label><input class="input" type="number" name="total_rolls" required min="1" value="${total}" /></div>
      <div class="field"><label>จำนวนม้วนต่อพาเลท *</label><input class="input" type="number" name="rolls_per_pallet" required min="1" value="60" /></div>
      <div class="field form-full"><label>เลข FG LOT (ถ้ามี)</label><input class="input" name="fg_lot" value="${esc(fgLot || j.job_no || '')}" /></div>
      <div class="modal-actions form-full">
        <button type="button" class="btn" onclick="closeModal()">ยกเลิก</button>
        <button type="submit" class="btn btn-primary">🖨️ สร้างป้ายพาเลททั้งหมด</button>
      </div>
    </form>
  `);
  document.getElementById('palletPrintForm').onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const totalRolls = Math.max(1, Number(fd.get('total_rolls')));
    const perPallet = Math.max(1, Number(fd.get('rolls_per_pallet')));
    const lotBase = String(fd.get('fg_lot') || j.job_no || 'LOT').trim();
    const palletCount = Math.ceil(totalRolls / perPallet);
    let rem = totalRolls;
    const labels = [];
    for (let i = 1; i <= palletCount; i++) {
      const qty = Math.min(perPallet, rem);
      rem -= qty;
      const code = `${lotBase}-P${String(i).padStart(2, '0')}`;
      labels.push(`
        <div style="border:2px solid #0f172a;border-radius:10px;padding:14px 18px;margin-bottom:14px;page-break-inside:avoid;background:#fff;max-width:540px;margin-left:auto;margin-right:auto;">
          <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1.5px solid #0f172a;padding-bottom:6px;margin-bottom:8px;">
            <div>
              <div style="font-size:11px;font-weight:700;color:#475569;">JSV INTERPRODUCTS · PALLET TAG</div>
              <div style="font-size:19px;font-weight:800;color:#0f172a;">PALLET ${i} / ${palletCount}</div>
            </div>
            <div>${buildBarcodeSvgHtml(code, 34)}</div>
          </div>
          <div style="font-size:13.5px;line-height:1.55;">
            <div><b>ลูกค้า:</b> ${esc(j.customer_name || '-')}</div>
            <div><b>สินค้า:</b> ${esc(j.item_code || '')} — ${esc(j.item_name || '')}</div>
            <div><b>JOB No.:</b> ${esc(j.job_no || '-')} · <b>จำนวนบนพาเลทนี้:</b> <span style="font-size:17px;font-weight:800;color:#1d4ed8;">${fmtNum(qty)} ม้วน</span></div>
            <div><b>แกน:</b> ${fmtCoreGrams(j.core_weight_kg)} · <b>กล่อง:</b> ${esc(j.box_code || '-')} · <b>วันที่:</b> ${fmtThaiDate(new Date())}</div>
          </div>
        </div>
      `);
    }
    closeModal();
    openPrintOverlay(`ป้ายพาเลท ${palletCount} ใบ (${lotBase})`, labels.join(''));
  };
}

// ============================================================================
// 3. JUMBO ROLLS & MULTI-JUMBO SPLIT REWINDING VIEW
// ============================================================================
function jumpToRewind(jobId) {
  P2.rewindTargetJobId = jobId;
  navigate('rewind');
}

async function renderRewindView() {
  const [jobsRes, jumbosRes, rwRes] = await Promise.all([
    api('/api/mes/jobs?status=ALL'),
    api('/api/mes/jumbos?status=OPEN'),
    api('/api/mes/rewinds')
  ]);
  P2.jobs = jobsRes.items || [];
  P2.jumbos = jumbosRes.items || [];
  P2.rewinds = rwRes.items || [];

  const activeJobs = P2.jobs.filter((j) => j.job_status !== 'CLOSED' && j.job_status !== 'CANCELLED');

  document.getElementById('viewContainer').innerHTML = `
    <div style="display:grid;grid-template-columns:1.15fr 1fr;gap:16px;align-items:start;" class="p2-two-col">
      <!-- LEFT: MULTI-JUMBO REWIND FORM -->
      <div class="card">
        <div class="card-head">
          <h3>🔄 บันทึกกรอม้วน (Multi-Jumbo Split → เข้าคลัง WH-03 อัตโนมัติ)</h3>
        </div>
        <form id="rewindForm" class="form-grid">
          <div class="field form-full">
            <label>เลือกใบสั่งผลิต (JOB) *</label>
            <select class="select" name="job_id" id="rwJobSel" required>
              <option value="">-- เลือก JOB ที่กำลังผลิต (${activeJobs.length} งาน) --</option>
              ${activeJobs.map((j) =>
                `<option value="${j.job_id}" ${P2.rewindTargetJobId === j.job_id ? 'selected' : ''}>${esc(j.job_no)} · ${esc(j.customer_name || '')} · ${esc(j.item_code)} (${fmtNum(j.produced_rolls)}/${fmtNum(j.target_rolls)} ม้วน)</option>`
              ).join('')}
            </select>
          </div>
          <div class="field">
            <label>วันที่ผลิต</label>
            <input class="input" type="date" name="production_date" value="${new Date().toISOString().slice(0,10)}" />
          </div>
          <div class="field">
            <label>กะ / เครื่องกรอ</label>
            <div style="display:flex;gap:6px;">
              <select class="select" name="shift_code" style="flex:1;">
                <option value="DAY">กะเช้า (DAY)</option>
                <option value="NIGHT">กะดึก (NIGHT)</option>
              </select>
              <input class="input" name="machine_code" value="RW-01" style="width:90px;" />
            </div>
          </div>
          <div class="field"><label>จำนวนม้วนดี (Good Rolls) *</label><input class="input" type="number" name="good_rolls" required min="1" value="60" /></div>
          <div class="field"><label>ม้วนตกเกรด / เศษฟิล์ม (กก.)</label>
            <div style="display:flex;gap:6px;">
              <input class="input" type="number" name="off_grade_rolls" value="0" placeholder="ม้วน B" style="flex:1;" />
              <input class="input" type="number" step="0.01" name="scrap_kg" value="0" placeholder="Scrap กก." style="flex:1;" />
            </div>
          </div>

          <div class="field form-full" style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:12px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <b style="font-size:13px;">ตัดม้วนจัมโบ้ (รองรับหลายม้วนต่อครั้ง / Multi-Jumbo Split)</b>
              <button type="button" class="btn btn-sm" onclick="addJumboSplitRow()">+ เพิ่มจัมโบ้</button>
            </div>
            <div id="jumboSplitsBox"></div>
            <div style="font-size:11.5px;color:#64748b;margin-top:6px;">* ระบบจะตัดน้ำหนักคงเหลือจากม้วนจัมโบ้ + อัปเดตยอด JOB + รับเข้าสต็อก WH-03 ทันทีใน 1 Transaction</div>
          </div>

          <div class="form-full" style="display:flex;justify-content:flex-end;">
            <button type="submit" class="btn btn-primary">💾 บันทึกกรอม้วน & รับเข้าคลัง WH-03</button>
          </div>
        </form>
      </div>

      <!-- RIGHT: OPEN JUMBO STOCK -->
      <div class="card">
        <div class="card-head">
          <h3>🎞️ สต็อกม้วนจัมโบ้พร้อมกรอ (${P2.jumbos.length} ม้วน)</h3>
          <button class="btn btn-sm btn-primary" onclick="openNewJumboModal()">+ เป่าจัมโบ้ใหม่</button>
        </div>
        <div class="table-wrap" style="max-height:420px;overflow-y:auto;">
          <table>
            <thead><tr><th>Jumbo LOT</th><th>สเปค</th><th>คงเหลือ (กก.)</th><th>สถานะ</th></tr></thead>
            <tbody>
              ${P2.jumbos.length
                ? P2.jumbos.map((jb) => `
                  <tr>
                    <td><b>${esc(jb.jumbo_lot_id)}</b><div style="font-size:11px;color:#64748b;">${esc(jb.machine_code)} · ${fmtThaiDate(jb.production_date)}</div></td>
                    <td>${esc(jb.micron)}MC × ${jb.width_mm}mm<div style="font-size:11px;color:#64748b;">${esc(jb.formula_type)}</div></td>
                    <td><b>${fmtNum(jb.remaining_weight_kg, 2)}</b> / ${fmtNum(jb.initial_weight_kg, 1)}</td>
                    <td><span class="tag ${jb.status === 'AVAILABLE' ? 'tag-green' : 'tag-amber'}">${esc(jb.status)}</span></td>
                  </tr>
                `).join('')
                : '<tr><td colspan="4" style="text-align:center;color:#64748b;padding:20px;">ยังไม่มีม้วนจัมโบ้ในสต็อก — กด <b>+ เป่าจัมโบ้ใหม่</b> เพื่อบันทึก</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3>ประวัติการกรอม้วนล่าสุด (${P2.rewinds.length} รายการ)</h3></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>FG LOT</th><th>JOB / ลูกค้า / สินค้า</th><th>จัมโบ้ที่ใช้ (Multi-Jumbo)</th><th>ม้วนดี / B</th><th>นน.ฟิล์ม / Scrap</th><th>พิมพ์ป้าย</th></tr></thead>
          <tbody>
            ${P2.rewinds.length
              ? P2.rewinds.map((rw) => `
                <tr>
                  <td><b>${esc(rw.fg_lot_no)}</b><div style="font-size:11px;color:#64748b;">${fmtThaiDate(rw.production_date)} · ${esc(rw.machine_code)}</div></td>
                  <td><b>${esc(rw.job_no)}</b> · ${esc(rw.customer_name || '-')}<div style="font-size:11.5px;color:#475569;">${esc(rw.item_code || '')} ${esc(rw.item_name || '')}</div></td>
                  <td style="font-size:12px;">${esc(rw.jumbo_lot_summary)}</td>
                  <td><b style="color:#059669;">${fmtNum(rw.good_rolls)}</b> / ${fmtNum(rw.off_grade_rolls)}</td>
                  <td>${fmtNum(rw.actual_film_kg, 2)} / ${fmtNum(rw.scrap_kg, 2)} กก.</td>
                  <td><button class="btn btn-sm" onclick="openMultiPalletModal('${rw.job_id}', ${Number(rw.good_rolls)}, '${esc(rw.fg_lot_no)}')">🏷️ ป้ายพาเลท</button></td>
                </tr>
              `).join('')
              : '<tr><td colspan="6" style="text-align:center;color:#64748b;padding:20px;">ยังไม่มีประวัติการกรอม้วน</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  addJumboSplitRow();
  P2.rewindTargetJobId = null;

  document.getElementById('rewindForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const splitRows = [...document.querySelectorAll('.jsplit-row')];
    const jumbo_splits = splitRows.map((row) => ({
      jumbo_lot_id: row.querySelector('.jsplit-lot').value,
      used_kg: Number(row.querySelector('.jsplit-kg').value || 0)
    })).filter((x) => x.jumbo_lot_id && x.used_kg > 0);

    const payload = {
      job_id: fd.get('job_id'),
      production_date: fd.get('production_date'),
      shift_code: fd.get('shift_code'),
      machine_code: fd.get('machine_code'),
      good_rolls: Number(fd.get('good_rolls')),
      off_grade_rolls: Number(fd.get('off_grade_rolls') || 0),
      scrap_kg: Number(fd.get('scrap_kg') || 0),
      jumbo_splits
    };
    try {
      const r = await api('/api/mes/rewinds', { method: 'POST', body: JSON.stringify(payload) });
      showToast(`บันทึกกรอม้วน ${r.rewind.fg_lot_no} และรับเข้า WH-03 สำเร็จ!`);
      renderRewindView();
    } catch (err) {
      alert(err.message);
    }
  };
}

function addJumboSplitRow() {
  const box = document.getElementById('jumboSplitsBox');
  if (!box) return;
  const opts = P2.jumbos.map((j) =>
    `<option value="${esc(j.jumbo_lot_id)}">${esc(j.jumbo_lot_id)} (${esc(j.micron)}MC · เหลือ ${fmtNum(j.remaining_weight_kg, 2)} กก.)</option>`
  ).join('');
  const div = document.createElement('div');
  div.className = 'jsplit-row';
  div.style.cssText = 'display:grid;grid-template-columns:1fr 110px auto;gap:6px;margin-bottom:6px;';
  div.innerHTML = `
    <select class="select jsplit-lot">
      <option value="">-- ไม่ตัดจัมโบ้ (Direct) / เลือกม้วนจัมโบ้ --</option>
      ${opts}
    </select>
    <input class="input jsplit-kg" type="number" step="0.01" placeholder="ใช้ (กก.)" />
    <button type="button" class="btn btn-sm" onclick="this.parentElement.remove()">✕</button>
  `;
  box.appendChild(div);
}

function openNewJumboModal() {
  openModal(`
    <h3>บันทึกเป่าม้วนจัมโบ้ใหม่ (Blown Jumbo Roll)</h3>
    <form id="jumboForm" class="form-grid">
      <div class="field"><label>วันที่เป่า</label><input class="input" type="date" name="production_date" value="${new Date().toISOString().slice(0,10)}" /></div>
      <div class="field"><label>เครื่องเป่า / กะ</label>
        <div style="display:flex;gap:6px;">
          <input class="input" name="machine_code" value="BLOW-01" style="flex:1;" />
          <select class="select" name="shift_code"><option value="DAY">DAY</option><option value="NIGHT">NIGHT</option></select>
        </div>
      </div>
      <div class="field"><label>สูตรเม็ด</label>
        <select class="select" name="formula_type">
          <option value="HAND">HAND (แฮนด์โรล)</option>
          <option value="MACHINE">MACHINE (แมชชีนโรล)</option>
          <option value="SPECIAL">SPECIAL (สูตรพิเศษ)</option>
        </select>
      </div>
      <div class="field"><label>ความหนา (Micron) / หน้ากว้าง (mm)</label>
        <div style="display:flex;gap:6px;">
          <input class="input" name="micron" value="15" style="width:75px;" />
          <input class="input" type="number" name="width_mm" value="500" style="flex:1;" />
        </div>
      </div>
      <div class="field"><label>น้ำหนักม้วนจัมโบ้ (กก.) *</label><input class="input" type="number" step="0.01" name="initial_weight_kg" required value="50" /></div>
      <div class="field"><label>เศษเป่า (Scrap กก.)</label><input class="input" type="number" step="0.01" name="scrap_weight_kg" value="0" /></div>
      <div class="field form-full"><label>ต้นทุนเม็ดต่อ กก. (บาท/กก. — ใส่ 0 เพื่อไปคำนวณใน Costing ได้)</label><input class="input" type="number" step="0.01" name="unit_cost_per_kg" value="48.50" /></div>
      <div class="modal-actions form-full">
        <button type="button" class="btn" onclick="closeModal()">ยกเลิก</button>
        <button type="submit" class="btn btn-primary">บันทึกม้วนจัมโบ้</button>
      </div>
    </form>
  `);
  document.getElementById('jumboForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    payload.initial_weight_kg = Number(payload.initial_weight_kg);
    payload.scrap_weight_kg = Number(payload.scrap_weight_kg || 0);
    payload.width_mm = Number(payload.width_mm || 500);
    payload.unit_cost_per_kg = Number(payload.unit_cost_per_kg || 0);
    try {
      const r = await api('/api/mes/jumbos', { method: 'POST', body: JSON.stringify(payload) });
      closeModal();
      showToast(`บันทึกจัมโบ้ ${r.jumbo.jumbo_lot_id} เรียบร้อย`);
      renderRewindView();
    } catch (err) {
      alert(err.message);
    }
  };
}

// ============================================================================
// 4. SUPPLY PRODUCTS + CLICKABLE ROW DETAIL + DYNAMIC CATEGORIES
// ============================================================================
let supSearchTimer = null;
async function renderSuppliesView(q = '', category = 'ALL') {
  const res = await api(`/api/sales/supplies?q=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}`);
  P2.supplies = res.items || [];
  P2.supplyCategories = res.categories || [];

  const catOpts = P2.supplyCategories.map((c) =>
    `<option value="${esc(c.category_name)}" ${category === c.category_name ? 'selected' : ''}>${esc(c.category_name)} (${c.count})</option>`
  ).join('');

  if (!document.getElementById('supTableBody')) {
    document.getElementById('viewContainer').innerHTML = `
      <div class="card">
        <div class="card-head">
          <h3>🛒 สินค้าซัพพลาย (Supply Products · คลิกแถวเพื่อดูรายละเอียด)</h3>
          <div class="toolbar">
            <input class="input" id="supSearch" placeholder="ค้นหารหัส SUP, ชื่อสินค้า..." value="${esc(q)}" oninput="onSupSearch()" style="min-width:210px;" />
            <select class="select" id="supCatFilter" onchange="onSupSearch()">
              <option value="ALL">ทุกหมวดหมู่</option>
              ${catOpts}
            </select>
            <button class="btn" onclick="openRenameSupplyCatModal()">🏷️ แก้ชื่อหมวดหมู่</button>
            <button class="btn btn-primary" onclick="openSupplyModal()">+ เพิ่มสินค้าซัพพลาย</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>รหัสสินค้า</th>
                <th>ชื่อสินค้าซัพพลาย</th>
                <th>หมวดหมู่</th>
                <th>บรรจุภัณฑ์ / Pack Info</th>
                <th>ราคาขาย 1 (ขั้นต่ำ)</th>
                <th>ราคาขาย 2 (มาตรฐาน)</th>
              </tr>
            </thead>
            <tbody id="supTableBody"></tbody>
          </table>
        </div>
      </div>
    `;
  } else {
    const sel = document.getElementById('supCatFilter');
    if (sel) sel.innerHTML = `<option value="ALL">ทุกหมวดหมู่</option>${catOpts}`;
  }

  document.getElementById('supTableBody').innerHTML = P2.supplies.length
    ? P2.supplies.map((s) => `
      <tr style="cursor:pointer;" onclick="openSupplyDetailPopup('${s.product_id}')">
        <td><b>${esc(s.item_code)}</b></td>
        <td><b>${esc(s.item_name)}</b></td>
        <td><span class="tag tag-blue">${esc(s.category_name || 'ทั่วไป')}</span></td>
        <td style="font-size:12.5px;color:#475569;">${esc(s.pack_info || '-')}</td>
        <td>${fmtNum(s.price_min_thb, 2)} ฿</td>
        <td><b>${fmtNum(s.price_std_thb, 2)} ฿</b> / ${esc(s.base_unit)}</td>
      </tr>
    `).join('')
    : '<tr><td colspan="6" style="text-align:center;color:#64748b;padding:28px;">ยังไม่มีสินค้าซัพพลาย — กด <b>+ เพิ่มสินค้าซัพพลาย</b> เพื่อเพิ่มรายการ</td></tr>';
}

function onSupSearch() {
  clearTimeout(supSearchTimer);
  supSearchTimer = setTimeout(() => {
    renderSuppliesView(
      document.getElementById('supSearch')?.value || '',
      document.getElementById('supCatFilter')?.value || 'ALL'
    );
  }, 200);
}

function openSupplyDetailPopup(productId) {
  const s = P2.supplies.find((x) => x.product_id === productId);
  if (!s) return;
  openModal(`
    <h3>รายละเอียดสินค้าซัพพลาย · ${esc(s.item_code)}</h3>
    <div style="font-size:14px;line-height:1.7;">
      <div style="font-size:16px;font-weight:700;color:#1e3a8a;margin-bottom:6px;">${esc(s.item_name)}</div>
      <div><b>หมวดหมู่:</b> <span class="tag tag-blue">${esc(s.category_name || 'ทั่วไป')}</span></div>
      <div><b>รหัส Express SKU:</b> ${esc(s.express_sku || '-')}</div>
      <div><b>ข้อมูลบรรจุภัณฑ์:</b> ${esc(s.pack_info || '-')}</div>
      <div><b>ราคาขาย 1 (ขั้นต่ำ):</b> ${fmtNum(s.price_min_thb, 2)} บาท/${esc(s.base_unit)}</div>
      <div><b>ราคาขาย 2 (มาตรฐาน):</b> <b style="color:#059669;">${fmtNum(s.price_std_thb, 2)} บาท/${esc(s.base_unit)}</b></div>
      <div><b>ต้นทุนมาตรฐาน:</b> ${fmtNum(s.std_cost_thb, 2)} บาท</div>
      <div><b>หมายเหตุ:</b> ${esc(s.production_note || '-')}</div>
    </div>
    <div class="modal-actions">
      <button class="btn" onclick="closeModal()">ปิด</button>
      <button class="btn btn-primary" onclick="openSupplyModal('${s.product_id}')">✏️ แก้ไขข้อมูล</button>
    </div>
  `);
}

function openSupplyModal(productId = null) {
  const s = productId ? P2.supplies.find((x) => x.product_id === productId) : {};
  const cats = [...new Set(['เทปกาวและอุปกรณ์แพ็ค', 'สายรัดพลาสติก', 'แอร์บับเบิ้ล / โฟม', ...P2.supplyCategories.map((c) => c.category_name)])];
  openModal(`
    <h3>${productId ? 'แก้ไขสินค้าซัพพลาย ' + esc(s.item_code) : 'เพิ่มสินค้าซัพพลายใหม่'}</h3>
    <form id="supForm" class="form-grid">
      <div class="field"><label>รหัสสินค้า (เว้นว่างให้รัน SUP อัตโนมัติ)</label><input class="input" name="item_code" ${productId ? 'disabled' : ''} value="${esc(s?.item_code || '')}" placeholder="SUP-0001" /></div>
      <div class="field"><label>รหัส Express SKU</label><input class="input" name="express_sku" value="${esc(s?.express_sku || '')}" /></div>
      <div class="field form-full"><label>ชื่อสินค้าซัพพลาย *</label><input class="input" name="item_name" required value="${esc(s?.item_name || '')}" /></div>
      <div class="field">
        <label>หมวดหมู่ (พิมพ์หมวดใหม่ได้อิสระ) *</label>
        <input class="input" name="category_name" list="supCatList" required value="${esc(s?.category_name || 'เทปกาวและอุปกรณ์แพ็ค')}" />
        <datalist id="supCatList">${cats.map((c) => `<option value="${esc(c)}"></option>`).join('')}</datalist>
      </div>
      <div class="field"><label>หน่วยขาย</label><input class="input" name="base_unit" value="${esc(s?.base_unit || 'ม้วน')}" /></div>
      <div class="field form-full"><label>ข้อมูลการบรรจุ (Pack Info)</label><input class="input" name="pack_info" value="${esc(s?.pack_info || '')}" placeholder="เช่น 72 ม้วน/ลัง · จำหน่ายยกลัง" /></div>
      <div class="field"><label>ราคาขาย 1 (ขั้นต่ำ)</label><input class="input" type="number" step="0.01" name="price_min_thb" value="${esc(s?.price_min_thb ?? 0)}" /></div>
      <div class="field"><label>ราคาขาย 2 (มาตรฐาน)</label><input class="input" type="number" step="0.01" name="price_std_thb" value="${esc(s?.price_std_thb ?? 0)}" /></div>
      <div class="field form-full"><label>หมายเหตุเพิ่มเติม</label><textarea class="input" rows="2" name="production_note">${esc(s?.production_note || '')}</textarea></div>
      <div class="modal-actions form-full">
        <button type="button" class="btn" onclick="closeModal()">ยกเลิก</button>
        <button type="submit" class="btn btn-primary">บันทึก</button>
      </div>
    </form>
  `);
  document.getElementById('supForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    payload.price_min_thb = Number(payload.price_min_thb || 0);
    payload.price_std_thb = Number(payload.price_std_thb || 0);
    try {
      if (productId) {
        await api(`/api/sales/supplies/${productId}`, { method: 'PATCH', body: JSON.stringify(payload) });
        showToast('อัปเดตสินค้าซัพพลายเรียบร้อย');
      } else {
        await api('/api/sales/supplies', { method: 'POST', body: JSON.stringify(payload) });
        showToast('เพิ่มสินค้าซัพพลายเรียบร้อย');
      }
      P2.productsCache = null; // refresh quotation product picker
      closeModal();
      renderSuppliesView();
    } catch (err) {
      alert(err.message);
    }
  };
}

function openRenameSupplyCatModal() {
  if (!P2.supplyCategories.length) return alert('ยังไม่มีหมวดหมู่สินค้าซัพพลายให้แก้ไข');
  openModal(`
    <h3>เปลี่ยนชื่อหมวดหมู่สินค้าซัพพลาย</h3>
    <form id="renCatForm" class="form-grid">
      <div class="field form-full">
        <label>เลือกหมวดหมู่เดิม</label>
        <select class="select" name="old_name">
          ${P2.supplyCategories.map((c) => `<option value="${esc(c.category_name)}">${esc(c.category_name)} (${c.count} รายการ)</option>`).join('')}
        </select>
      </div>
      <div class="field form-full"><label>ชื่อหมวดหมู่ใหม่ *</label><input class="input" name="new_name" required /></div>
      <div class="modal-actions form-full">
        <button type="button" class="btn" onclick="closeModal()">ยกเลิก</button>
        <button type="submit" class="btn btn-primary">เปลี่ยนชื่อหมวดหมู่</button>
      </div>
    </form>
  `);
  document.getElementById('renCatForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const r = await api('/api/sales/supply-categories/rename', { method: 'POST', body: JSON.stringify(Object.fromEntries(fd.entries())) });
      closeModal();
      showToast(`เปลี่ยนชื่อหมวดหมู่สำเร็จ (${r.updated} รายการ)`);
      renderSuppliesView();
    } catch (err) {
      alert(err.message);
    }
  };
}
