const https = require('https');

let nodemailer = null;
try {
  nodemailer = require('nodemailer');
} catch (_) {
  nodemailer = null;
}

function escHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function fmtMoney(v) {
  const n = Number(v || 0);
  return Number.isFinite(n) ? n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00';
}

function fmtNum(v) {
  const n = Number(v || 0);
  return Number.isFinite(n) ? n.toLocaleString('th-TH') : '0';
}

function nowBangkokStr() {
  try {
    return new Date().toLocaleString('th-TH', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false
    });
  } catch (_) {
    return new Date().toISOString();
  }
}

function postTelegram(token, chatId, htmlText) {
  const t = String(token || '').trim();
  const c = String(chatId || '').trim();
  if (!t || !c) {
    return Promise.resolve({ ok: false, skipped: true, reason: 'missing_token_or_chat_id' });
  }
  const payload = JSON.stringify({
    chat_id: c,
    text: String(htmlText || '').slice(0, 4000),
    parse_mode: 'HTML',
    disable_web_page_preview: true
  });

  return new Promise((resolve) => {
    const req = https.request({
      hostname: 'api.telegram.org',
      port: 443,
      path: `/bot${encodeURIComponent(t)}/sendMessage`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(payload, 'utf8')
      },
      timeout: 10000
    }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          if (!parsed.ok) console.warn('[JSV-NOTIFY][TG] error:', parsed.description || res.statusCode);
          resolve({ ok: Boolean(parsed.ok), status: res.statusCode, description: parsed.description || '' });
        } catch (err) {
          resolve({ ok: false, status: res.statusCode, error: err.message });
        }
      });
    });
    req.on('timeout', () => { req.destroy(); resolve({ ok: false, error: 'timeout' }); });
    req.on('error', (err) => {
      console.warn('[JSV-NOTIFY][TG] network error:', err.message);
      resolve({ ok: false, error: err.message });
    });
    req.write(payload);
    req.end();
  });
}

let cachedTransporter = null;
let cachedTransporterKey = '';

function getMailTransporter() {
  if (!nodemailer) return null;
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '').trim();
  if (!user || !pass) return null;
  const host = String(process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = process.env.SMTP_SECURE != null ? String(process.env.SMTP_SECURE) === 'true' : (port === 465);
  const key = `${host}|${port}|${secure}|${user}|${pass.length}`;
  if (!cachedTransporter || cachedTransporterKey !== key) {
    cachedTransporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass }
    });
    cachedTransporterKey = key;
  }
  return cachedTransporter;
}

async function sendEmail({ to, subject, html, text }) {
  const recipient = String(to || process.env.APPROVAL_EMAIL_TO || process.env.SMTP_USER || '').trim();
  const transporter = getMailTransporter();
  if (!transporter || !recipient) {
    return { ok: false, skipped: true, reason: !nodemailer ? 'nodemailer_missing' : (!transporter ? 'smtp_not_configured' : 'missing_recipient') };
  }
  try {
    const fromName = process.env.SMTP_FROM_NAME || 'JSV ERP Alert';
    const fromAddr = process.env.SMTP_FROM || process.env.SMTP_USER;
    const info = await transporter.sendMail({
      from: `"${fromName}" <${fromAddr}>`,
      to: recipient,
      subject,
      text: text || undefined,
      html
    });
    return { ok: true, messageId: info.messageId };
  } catch (err) {
    console.warn('[JSV-NOTIFY][EMAIL] error:', err.message);
    return { ok: false, error: err.message };
  }
}

function getAppUrl() {
  return String(process.env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
}

function fireAndForget(promise, label) {
  Promise.resolve(promise).catch((err) => {
    console.warn(`[JSV-NOTIFY][${label}] failed:`, err && err.message ? err.message : err);
  });
}

function sendJobOpened(info = {}) {
  const token = process.env.TG_PROD_TOKEN;
  const chatId = process.env.TG_PROD_CHAT_ID;
  const routeLabel = String(info.productionRoute || '').toUpperCase() === 'DIRECT_BLOW' ? 'เป่าจบหน้าเครื่อง (Direct Blow)' : 'เป่าจัมโบ้ → กรอ/สลิต';
  const lines = [
    `🏭 <b>เปิดใบสั่งผลิตใหม่ (JOB)</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `📋 <b>เลขที่ JOB:</b> <code>${escHtml(info.jobNumber || '-')}</code>`,
    `🧾 <b>อ้างอิง SO:</b> <code>${escHtml(info.soNumber || '-')}</code>`,
    `🏢 <b>ลูกค้า:</b> ${escHtml(info.customerName || '-')}`,
    `📦 <b>สินค้า/สเปก:</b> ${escHtml(info.itemCode || '')}${info.itemName ? ' · ' + escHtml(info.itemName) : ''}`,
    `🔢 <b>จำนวนผลิต:</b> <b>${fmtNum(info.targetQuantity)} ${escHtml(info.unit || 'ม้วน')}</b>` +
      (info.targetCartons ? ` (${fmtNum(info.targetCartons)} ลัง)` : '') +
      (info.targetWeightKg ? ` · ${fmtNum(info.targetWeightKg)} กก.` : ''),
    `⚙️ <b>เส้นทางผลิต:</b> ${escHtml(routeLabel)}`,
    info.machineCode || info.shiftCode ? `🛠 <b>เครื่อง/กะ:</b> ${escHtml(info.machineCode || '-')} / ${escHtml(info.shiftCode || '-')}` : '',
    `📅 <b>กำหนดส่ง:</b> ${escHtml(info.dueDate || '-')}`,
    info.productionNote ? `📝 <b>หมายเหตุผลิต:</b> ${escHtml(info.productionNote)}` : '',
    `👤 <b>ผู้เปิด JOB:</b> ${escHtml(info.createdBy || '-')} · <i>${nowBangkokStr()}</i>`
  ].filter(Boolean);

  const p = postTelegram(token, chatId, lines.join('\n'));
  fireAndForget(p, 'JOB_OPENED');
  return p;
}

function sendInboundPlanCreated(info = {}) {
  const token = process.env.TG_IMS_TOKEN;
  const chatId = process.env.TG_IMS_CHAT_ID;
  const items = Array.isArray(info.items) ? info.items : [];
  const preview = items.slice(0, 6).map((it, idx) =>
    `  ${idx + 1}. <code>${escHtml(it.sku || it.productId || '-')}</code> ${escHtml(it.name || '')} — <b>${fmtNum(it.qty)} ${escHtml(it.unit || 'ชิ้น')}</b>`
  );
  if (items.length > 6) preview.push(`  <i>...และอีก ${items.length - 6} รายการ</i>`);

  const srcLabel = String(info.source || '').toUpperCase().includes('EXPRESS')
    ? 'Express PO (อัตโนมัติ)'
    : 'สร้างแผนใน IMS';

  const lines = [
    `📥 <b>ตรวจพบแผนสินค้าเข้าคลังใหม่ (Inbound Plan)</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `🧾 <b>เลขที่ PO:</b> <code>${escHtml(info.poNo || '-')}</code>`,
    `🏭 <b>ผู้ขาย (Supplier):</b> ${escHtml(info.supplierName || info.supplierId || '-')}`,
    `📅 <b>วันที่ PO / กำหนดรับเข้า:</b> ${escHtml(info.poDate || '-')} → <b>${escHtml(info.expectedDate || '-')}</b>`,
    `📦 <b>รายการสินค้า (${items.length} รายการ):</b>`,
    ...preview,
    `🔗 <b>แหล่งที่มา:</b> ${escHtml(srcLabel)} · <i>${nowBangkokStr()}</i>`
  ].filter(Boolean);

  const p = postTelegram(token, chatId, lines.join('\n'));
  fireAndForget(p, 'INBOUND_PLAN');
  return p;
}

function sendApprovalAlert(info = {}) {
  const token = process.env.TG_APPROVAL_TOKEN;
  const chatId = process.env.TG_APPROVAL_CHAT_ID;
  const appUrl = getAppUrl();

  const categoryMap = {
    QUOTATION: 'ใบเสนอราคา (FM-MK-01)',
    SALES_ORDER_PRICE: 'ใบสั่งขาย (SO) — ราคาต่ำกว่าเกณฑ์',
    SALES_ORDER_CREDIT: 'ใบสั่งขาย (SO) — ปลดล็อกวงเงิน/ค้างชำระ',
    SALES_ORDER_BOTH: 'ใบสั่งขาย (SO) — ราคาต่ำกว่าเกณฑ์ + ปลดล็อกวงเงิน',
    SAMPLE: 'คำขอผลิตตัวอย่าง (Sample Request)',
    REOPEN_JOB: 'ขอเปิดใบสั่งผลิตซ้ำ (Reopen JOB)'
  };
  const typeLabel = info.categoryLabel || categoryMap[String(info.category || '').toUpperCase()] || String(info.category || 'รายการรออนุมัติ');
  const docNo = String(info.docNumber || info.resourceId || '-');
  const amtText = info.amount != null && Number(info.amount) > 0 ? `฿${fmtMoney(info.amount)}` : '';

  const tgLines = [
    `🔔 <b>แจ้งเตือนศูนย์อนุมัติกลาง (รออนุมัติ)</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `📌 <b>ประเภท:</b> ${escHtml(typeLabel)}`,
    `📄 <b>เลขที่เอกสาร:</b> <code>${escHtml(docNo)}</code>`,
    info.customerName ? `🏢 <b>ลูกค้า:</b> ${escHtml(info.customerName)}` : '',
    amtText ? `💰 <b>มูลค่า:</b> <b>${amtText}</b>` : '',
    info.summary ? `📦 <b>รายละเอียด:</b> ${escHtml(info.summary)}` : '',
    info.reason ? `⚠️ <b>เหตุผล:</b> ${escHtml(info.reason)}` : '',
    `👤 <b>ผู้ส่งคำขอ:</b> ${escHtml(info.requestedBy || '-')} · <i>${nowBangkokStr()}</i>`,
    appUrl ? `🔗 <a href="${escHtml(appUrl)}">เปิดระบบ JSV ERP → ศูนย์อนุมัติกลาง</a>` : ''
  ].filter(Boolean);

  const emailSubject = `[JSV ERP รออนุมัติ] ${typeLabel} · ${docNo}${info.customerName ? ' — ' + info.customerName : ''}`;
  const emailHtml = `
    <div style="font-family:'Segoe UI',Tahoma,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;background:#ffffff;">
      <div style="background:linear-gradient(135deg,#0f172a,#1d4ed8);color:#ffffff;padding:18px 22px;">
        <div style="font-size:12px;letter-spacing:0.6px;opacity:0.85;">JSV INTERPRODUCTS · APPROVAL CENTER</div>
        <h2 style="margin:6px 0 0;font-size:18px;">🔔 แจ้งเตือนรายการรออนุมัติใหม่</h2>
      </div>
      <div style="padding:20px 22px;color:#1e293b;font-size:14px;line-height:1.6;">
        <table style="width:100%;border-collapse:collapse;">
          <tr><td style="padding:7px 0;color:#64748b;width:140px;">ประเภทคำขอ</td><td style="padding:7px 0;font-weight:700;color:#1d4ed8;">${escHtml(typeLabel)}</td></tr>
          <tr><td style="padding:7px 0;color:#64748b;">เลขที่เอกสาร</td><td style="padding:7px 0;font-weight:700;">${escHtml(docNo)}</td></tr>
          ${info.customerName ? `<tr><td style="padding:7px 0;color:#64748b;">ลูกค้า</td><td style="padding:7px 0;">${escHtml(info.customerName)}</td></tr>` : ''}
          ${amtText ? `<tr><td style="padding:7px 0;color:#64748b;">มูลค่า</td><td style="padding:7px 0;font-weight:700;color:#0f766e;">${amtText}</td></tr>` : ''}
          ${info.summary ? `<tr><td style="padding:7px 0;color:#64748b;">รายละเอียด</td><td style="padding:7px 0;">${escHtml(info.summary)}</td></tr>` : ''}
          ${info.reason ? `<tr><td style="padding:7px 0;color:#64748b;">เหตุผล / หมายเหตุ</td><td style="padding:7px 0;color:#b91c1c;font-weight:600;">${escHtml(info.reason)}</td></tr>` : ''}
          <tr><td style="padding:7px 0;color:#64748b;">ผู้ส่งคำขอ</td><td style="padding:7px 0;">${escHtml(info.requestedBy || '-')} (${nowBangkokStr()})</td></tr>
        </table>
        ${appUrl ? `<div style="margin-top:20px;text-align:center;"><a href="${escHtml(appUrl)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:700;padding:11px 22px;border-radius:8px;">เปิดศูนย์อนุมัติกลางในระบบ JSV ERP</a></div>` : ''}
      </div>
      <div style="background:#f8fafc;padding:12px 22px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">
        ข้อความอัตโนมัติจากระบบ JSV Interproducts ERP
      </div>
    </div>
  `;

  const p = Promise.all([
    postTelegram(token, chatId, tgLines.join('\n')),
    sendEmail({ to: info.emailTo, subject: emailSubject, html: emailHtml })
  ]).then(([tg, email]) => ({ tg, email }));

  fireAndForget(p, 'APPROVAL_ALERT');
  return p;
}

function sendApprovalDecision(info = {}) {
  const token = process.env.TG_APPROVAL_TOKEN;
  const chatId = process.env.TG_APPROVAL_CHAT_ID;
  const salesEmailTo = String(info.emailTo || process.env.SALES_EMAIL_TO || 'jsvsale@gmail.com').trim();
  const appUrl = getAppUrl();

  const decUpper = String(info.decision || 'APPROVED').toUpperCase();
  const isApproved = decUpper === 'APPROVED' || decUpper === 'APPROVE';
  const statusIcon = isApproved ? '✅' : '❌';
  const statusText = isApproved ? 'อนุมัติแล้ว' : 'ไม่อนุมัติ';
  const headerBg = isApproved ? 'linear-gradient(135deg,#065f46,#10b981)' : 'linear-gradient(135deg,#991b1b,#ef4444)';
  const statusColor = isApproved ? '#059669' : '#dc2626';

  const categoryMap = {
    QUOTATION: 'ใบเสนอราคา (FM-MK-01)',
    SALES_ORDER: 'ใบสั่งขาย (SO)',
    SAMPLE: 'คำขอผลิตตัวอย่าง (Sample Request)',
    REOPEN_JOB: 'ขอเปิดใบสั่งผลิตซ้ำ (Reopen JOB)'
  };
  const typeLabel = info.categoryLabel || categoryMap[String(info.category || '').toUpperCase()] || String(info.category || 'รายการอนุมัติ');
  const docNo = String(info.docNumber || info.resourceId || '-');
  const amtText = info.amount != null && Number(info.amount) > 0 ? `฿${fmtMoney(info.amount)}` : '';

  const tgLines = [
    `${statusIcon} <b>ผลการอนุมัติ: ${statusText}</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `📌 <b>ประเภท:</b> ${escHtml(typeLabel)}`,
    `📄 <b>เลขที่เอกสาร:</b> <code>${escHtml(docNo)}</code>`,
    info.customerName ? `🏢 <b>ลูกค้า:</b> ${escHtml(info.customerName)}` : '',
    amtText ? `💰 <b>มูลค่า:</b> <b>${amtText}</b>` : '',
    info.remark ? `💬 <b>หมายเหตุผู้อนุมัติ:</b> ${escHtml(info.remark)}` : '',
    `👤 <b>ผู้อนุมัติ:</b> ${escHtml(info.decidedBy || '-')} · <i>${nowBangkokStr()}</i>`
  ].filter(Boolean);

  const emailSubject = `[JSV ERP ${statusText}] ${typeLabel} · ${docNo}${info.customerName ? ' — ' + info.customerName : ''}`;
  const emailHtml = `
    <div style="font-family:'Segoe UI',Tahoma,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;background:#ffffff;">
      <div style="background:${headerBg};color:#ffffff;padding:18px 22px;">
        <div style="font-size:12px;letter-spacing:0.6px;opacity:0.9;">JSV INTERPRODUCTS · APPROVAL RESULT</div>
        <h2 style="margin:6px 0 0;font-size:18px;">${statusIcon} แจ้งผลการอนุมัติ: ${statusText}</h2>
      </div>
      <div style="padding:20px 22px;color:#1e293b;font-size:14px;line-height:1.6;">
        <table style="width:100%;border-collapse:collapse;">
          <tr><td style="padding:7px 0;color:#64748b;width:140px;">สถานะ</td><td style="padding:7px 0;font-weight:700;color:${statusColor};">${statusIcon} ${statusText}</td></tr>
          <tr><td style="padding:7px 0;color:#64748b;">ประเภทเอกสาร</td><td style="padding:7px 0;font-weight:700;">${escHtml(typeLabel)}</td></tr>
          <tr><td style="padding:7px 0;color:#64748b;">เลขที่เอกสาร</td><td style="padding:7px 0;font-weight:700;">${escHtml(docNo)}</td></tr>
          ${info.customerName ? `<tr><td style="padding:7px 0;color:#64748b;">ลูกค้า</td><td style="padding:7px 0;">${escHtml(info.customerName)}</td></tr>` : ''}
          ${amtText ? `<tr><td style="padding:7px 0;color:#64748b;">มูลค่า</td><td style="padding:7px 0;font-weight:700;color:#0f766e;">${amtText}</td></tr>` : ''}
          ${info.remark ? `<tr><td style="padding:7px 0;color:#64748b;">หมายเหตุผู้อนุมัติ</td><td style="padding:7px 0;">${escHtml(info.remark)}</td></tr>` : ''}
          <tr><td style="padding:7px 0;color:#64748b;">ดำเนินการโดย</td><td style="padding:7px 0;">${escHtml(info.decidedBy || '-')} (${nowBangkokStr()})</td></tr>
        </table>
        ${appUrl ? `<div style="margin-top:20px;text-align:center;"><a href="${escHtml(appUrl)}" style="display:inline-block;background:${statusColor};color:#ffffff;text-decoration:none;font-weight:700;padding:11px 22px;border-radius:8px;">เปิดดูเอกสารในระบบ JSV ERP</a></div>` : ''}
      </div>
      <div style="background:#f8fafc;padding:12px 22px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">
        ข้อความอัตโนมัติจากระบบ JSV Interproducts ERP
      </div>
    </div>
  `;

  const p = Promise.all([
    postTelegram(token, chatId, tgLines.join('\n')),
    sendEmail({ to: salesEmailTo, subject: emailSubject, html: emailHtml })
  ]).then(([tg, email]) => ({ tg, email }));

  fireAndForget(p, 'APPROVAL_DECISION');
  return p;
}

function sendArCashflowDigest(report = {}) {
  const to = String(report.emailTo || process.env.AR_DIGEST_EMAIL_TO || process.env.APPROVAL_EMAIL_TO || process.env.SMTP_USER || '').trim();
  const appUrl = getAppUrl();
  const kpi = report.kpi || {};
  const overdueTop = Array.isArray(report.overdueCustomers) ? report.overdueCustomers.slice(0, 15) : [];
  const billingSoon = Array.isArray(report.billingSoonCustomers) ? report.billingSoonCustomers.slice(0, 12) : [];
  const weekly = Array.isArray(report.weeklyForecast) ? report.weeklyForecast.slice(0, 6) : [];

  const overdueRows = overdueTop.map((c, idx) => `
    <tr style="border-bottom:1px solid #f1f5f9;">
      <td style="padding:7px 8px;color:#64748b;">${idx + 1}</td>
      <td style="padding:7px 8px;font-family:monospace;">${escHtml(c.expressCode || c.customerCode || '-')}</td>
      <td style="padding:7px 8px;font-weight:600;">${escHtml(c.customerName || '-')}</td>
      <td style="padding:7px 8px;color:#475569;">${escHtml(c.salesOwner || '-')}</td>
      <td style="padding:7px 8px;text-align:right;font-weight:700;color:#dc2626;">฿${fmtMoney(c.overdueAmount)}</td>
      <td style="padding:7px 8px;text-align:center;"><span style="background:#fee2e2;color:#b91c1c;padding:2px 7px;border-radius:10px;font-size:12px;font-weight:700;">${fmtNum(c.maxOverdueDays)} วัน</span></td>
    </tr>
  `).join('') || '<tr><td colspan="6" style="padding:12px;text-align:center;color:#64748b;">ไม่มีลูกค้าค้างชำระเกินกำหนด 🎉</td></tr>';

  const billingRows = billingSoon.map((c) => `
    <tr style="border-bottom:1px solid #f1f5f9;">
      <td style="padding:6px 8px;font-family:monospace;">${escHtml(c.expressCode || c.customerCode || '-')}</td>
      <td style="padding:6px 8px;font-weight:600;">${escHtml(c.customerName || '-')}</td>
      <td style="padding:6px 8px;">${escHtml(c.billingScheduleLabel || '-')}</td>
      <td style="padding:6px 8px;text-align:right;font-weight:700;color:#1d4ed8;">฿${fmtMoney(c.totalBalance)}</td>
      <td style="padding:6px 8px;">${escHtml(c.nextBillingDate || '-')}</td>
    </tr>
  `).join('') || '<tr><td colspan="5" style="padding:10px;text-align:center;color:#64748b;">ไม่มีรายการถึงรอบวางบิลใน 7 วันนี้</td></tr>';

  const weekRows = weekly.map((w) => `
    <tr style="border-bottom:1px solid #f1f5f9;">
      <td style="padding:6px 8px;font-weight:600;">${escHtml(w.label || '-')}</td>
      <td style="padding:6px 8px;text-align:center;">${fmtNum(w.invoiceCount)} บิล</td>
      <td style="padding:6px 8px;text-align:right;font-weight:700;color:#059669;">฿${fmtMoney(w.expectedAmount)}</td>
    </tr>
  `).join('');

  const subject = `[JSV ERP สรุป AR & Cashflow] ค้างเกินกำหนด ฿${fmtMoney(kpi.overdueOver15Amount || kpi.overdueAmount)} · คาดรับ 7 วัน ฿${fmtMoney(kpi.dueNext7DaysAmount)}`;
  const html = `
    <div style="font-family:'Segoe UI',Tahoma,sans-serif;max-width:740px;margin:0 auto;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;background:#ffffff;">
      <div style="background:linear-gradient(135deg,#0f172a,#1e3a8a);color:#ffffff;padding:20px 24px;">
        <div style="font-size:12px;letter-spacing:0.6px;opacity:0.85;">JSV INTERPRODUCTS · AR &amp; CASHFLOW FORECAST</div>
        <h2 style="margin:6px 0 0;font-size:19px;">📊 รายงานสรุปลูกหนี้ค้างชำระ &amp; คาดการณ์เงินเข้า (Cashflow)</h2>
        <div style="font-size:12px;opacity:0.8;margin-top:4px;">ข้อมูล ณ ${nowBangkokStr()}</div>
      </div>
      <div style="padding:20px 24px;color:#1e293b;font-size:13px;line-height:1.5;">
        <table style="width:100%;border-collapse:separate;border-spacing:8px 0;margin:0 -8px 18px;">
          <tr>
            <td style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;width:25%;">
              <div style="font-size:11px;color:#64748b;">ลูกหนี้ค้างรับทั้งหมด</div>
              <div style="font-size:16px;font-weight:800;color:#0f172a;margin-top:2px;">฿${fmtMoney(kpi.totalOutstanding)}</div>
              <div style="font-size:11px;color:#64748b;">${fmtNum(kpi.openInvoiceCount)} บิล</div>
            </td>
            <td style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:12px;width:25%;">
              <div style="font-size:11px;color:#991b1b;">เกินกำหนด &gt;15 วัน (ด่วน)</div>
              <div style="font-size:16px;font-weight:800;color:#dc2626;margin-top:2px;">฿${fmtMoney(kpi.overdueOver15Amount)}</div>
              <div style="font-size:11px;color:#991b1b;">${fmtNum(kpi.overdueOver15Customers)} ราย</div>
            </td>
            <td style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;padding:12px;width:25%;">
              <div style="font-size:11px;color:#065f46;">คาดรับเงิน 7 วันนี้</div>
              <div style="font-size:16px;font-weight:800;color:#059669;margin-top:2px;">฿${fmtMoney(kpi.dueNext7DaysAmount)}</div>
              <div style="font-size:11px;color:#065f46;">ตามรอบจ่ายจริง</div>
            </td>
            <td style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:12px;width:25%;">
              <div style="font-size:11px;color:#1e40af;">คาดรับเงิน 30 วันนี้</div>
              <div style="font-size:16px;font-weight:800;color:#1d4ed8;margin-top:2px;">฿${fmtMoney(kpi.dueNext30DaysAmount)}</div>
              <div style="font-size:11px;color:#1e40af;">วางบิล 7 วัน: ${fmtNum(kpi.billingSoonCount)} ราย</div>
            </td>
          </tr>
        </table>

        <h3 style="margin:14px 0 8px;font-size:15px;color:#b91c1c;">⚠️ ลูกค้าค้างชำระเกินกำหนดที่ต้องติดตาม (Top ${overdueTop.length})</h3>
        <table style="width:100%;border-collapse:collapse;font-size:12.5px;border:1px solid #e2e8f0;">
          <thead><tr style="background:#f8fafc;color:#475569;text-align:left;">
            <th style="padding:7px 8px;">#</th><th style="padding:7px 8px;">รหัส</th><th style="padding:7px 8px;">ชื่อลูกค้า</th><th style="padding:7px 8px;">ผู้ดูแล</th><th style="padding:7px 8px;text-align:right;">ยอดเกินกำหนด</th><th style="padding:7px 8px;text-align:center;">ค้างสูงสุด</th>
          </tr></thead>
          <tbody>${overdueRows}</tbody>
        </table>

        ${billingSoon.length ? `
          <h3 style="margin:18px 0 8px;font-size:15px;color:#1d4ed8;">📅 ลูกค้าถึงรอบวางบิลใน 7 วันข้างหน้า (${billingSoon.length} ราย)</h3>
          <table style="width:100%;border-collapse:collapse;font-size:12.5px;border:1px solid #e2e8f0;">
            <thead><tr style="background:#f8fafc;color:#475569;text-align:left;">
              <th style="padding:6px 8px;">รหัส</th><th style="padding:6px 8px;">ชื่อลูกค้า</th><th style="padding:6px 8px;">รอบวางบิล</th><th style="padding:6px 8px;text-align:right;">ยอดค้างรวม</th><th style="padding:6px 8px;">วันวางบิลถัดไป</th>
            </tr></thead>
            <tbody>${billingRows}</tbody>
          </table>` : ''}

        ${weekly.length ? `
          <h3 style="margin:18px 0 8px;font-size:15px;color:#059669;">💵 คาดการณ์กระแสเงินสดรับ (Cashflow 6 สัปดาห์ข้างหน้า)</h3>
          <table style="width:100%;border-collapse:collapse;font-size:12.5px;border:1px solid #e2e8f0;">
            <thead><tr style="background:#f8fafc;color:#475569;text-align:left;">
              <th style="padding:6px 8px;">ช่วงสัปดาห์</th><th style="padding:6px 8px;text-align:center;">จำนวนบิล</th><th style="padding:6px 8px;text-align:right;">ยอดคาดรับเงิน</th>
            </tr></thead>
            <tbody>${weekRows}</tbody>
          </table>` : ''}

        ${appUrl ? `<div style="margin-top:20px;text-align:center;"><a href="${escHtml(appUrl)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:700;padding:11px 22px;border-radius:8px;">เปิดดูรายละเอียด AR &amp; Cashflow ในระบบ JSV ERP</a></div>` : ''}
      </div>
      <div style="background:#f8fafc;padding:12px 24px;font-size:11.5px;color:#64748b;border-top:1px solid #e2e8f0;">
        รายงานอัตโนมัติจากระบบ JSV Interproducts ERP (ข้อมูลบิลลูกหนี้ซิงก์จาก Express ARTRN)
      </div>
    </div>
  `;

  return sendEmail({ to, subject, html });
}

function sendArPaymentClaimAlert(info = {}) {
  const token = process.env.TG_APPROVAL_TOKEN;
  const chatId = process.env.TG_APPROVAL_CHAT_ID;
  const invList = Array.isArray(info.invoiceNumbers) ? info.invoiceNumbers : [];
  const lines = [
    `💳 <b>ฝ่ายขายแจ้งลูกค้าโอนชำระแล้ว (รอบัญชีตัด Express)</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `🏢 <b>ลูกค้า:</b> ${escHtml(info.customerName || '-')} (${escHtml(info.expressCode || '-')})`,
    `📄 <b>เลขบิล (${invList.length} ใบ):</b> <code>${escHtml(invList.join(', ') || '-')}</code>`,
    `💰 <b>ยอดแจ้งโอน:</b> <b>฿${fmtMoney(info.totalAmount)}</b>`,
    `📅 <b>วันที่โอน:</b> ${escHtml(info.transferDate || '-')}`,
    info.transferRef ? `🔖 <b>อ้างอิง/สลิป:</b> ${escHtml(info.transferRef)}` : '',
    info.note ? `📝 <b>หมายเหตุ:</b> ${escHtml(info.note)}` : '',
    `👤 <b>ผู้แจ้ง:</b> ${escHtml(info.claimedBy || '-')} · <i>${nowBangkokStr()}</i>`,
    `<i>* ระบบปลดล็อกวงเงินเปิด SO ให้ชั่วคราว และจะตัดจบอัตโนมัติเมื่อบัญชีคีย์ตัดบิลใน Express</i>`
  ].filter(Boolean);
  const p = postTelegram(token, chatId, lines.join('\n'));
  fireAndForget(p, 'AR_PAYMENT_CLAIM');
  return p;
}

function sendStockCountSubmitted(info = {}) {
  const imsToken = process.env.TG_IMS_TOKEN;
  const imsChat = process.env.TG_IMS_CHAT_ID;
  const mgrToken = process.env.TG_APPROVAL_TOKEN;
  const mgrChat = process.env.TG_APPROVAL_CHAT_ID;
  const isApproved = String(info.eventType || 'SUBMIT').toUpperCase() === 'APPROVE';
  const sysQty = Number(info.systemQty || 0);
  const actQty = Number(info.actualQty || 0);
  const diff = Number(info.diff !== undefined ? info.diff : (actQty - sysQty));
  const diffSign = diff > 0 ? `+${fmtNum(diff)}` : fmtNum(diff);
  const diffBadge = diff === 0 ? '✅ ตรงยอดระบบ (0)' : (diff > 0 ? `📈 เกินระบบ (${diffSign})` : `⚠️ ขาดจากระบบ (${diffSign})`);
  const expLine = (info.expressQty !== '' && info.expressQty !== undefined && info.expressQty !== null)
    ? `🧾 <b>ยอด Express:</b> ${fmtNum(info.expressQty)} ${escHtml(info.unit || '')}`
    : '';
  const title = isApproved
    ? `✅ <b>อนุมัติปรับยอดตรวจนับสต็อกแล้ว</b>`
    : `📋 <b>บันทึกผลตรวจนับสต็อก (Cycle Count)</b>`;
  const lines = [
    title,
    `━━━━━━━━━━━━━━━━━━`,
    `🆔 <b>ใบตรวจนับ:</b> <code>${escHtml(info.countId || '-')}</code> (${escHtml(info.cycleType || 'Cycle Count')})`,
    `🏭 <b>คลัง:</b> ${escHtml(info.warehouseName || info.warehouseId || '-')}`,
    `📦 <b>สินค้า:</b> <code>${escHtml(info.sku || '-')}</code> · ${escHtml(info.productName || '-')}`,
    `📊 <b>ยอดระบบ (IMS):</b> ${fmtNum(sysQty)} ${escHtml(info.unit || '')}`,
    `🔎 <b>ยอดนับจริง:</b> <b>${fmtNum(actQty)} ${escHtml(info.unit || '')}</b>`,
    `⚖️ <b>ผลต่าง:</b> <b>${diffBadge}</b>`,
    expLine,
    info.note ? `📝 <b>หมายเหตุ:</b> ${escHtml(info.note)}` : '',
    `👤 <b>${isApproved ? 'ผู้อนุมัติ' : 'ผู้ตรวจนับ'}:</b> ${escHtml(info.actor || '-')} · <i>${nowBangkokStr()}</i>`
  ].filter(Boolean);
  const text = lines.join('\n');
  const jobs = [postTelegram(imsToken, imsChat, text)];
  if (Math.abs(diff) > 0 && mgrToken && mgrChat && mgrChat !== imsChat) {
    jobs.push(postTelegram(mgrToken, mgrChat, text));
  }
  const p = Promise.all(jobs).then((arr) => ({ ims: arr[0], mgr: arr[1] || null }));
  fireAndForget(p, 'STOCK_COUNT_ALERT');
  return p;
}

function sendImsAnomalyAndReorderDigest(report = {}) {
  const to = String(report.emailTo || process.env.IMS_DIGEST_EMAIL_TO || process.env.APPROVAL_EMAIL_TO || process.env.SMTP_USER || '').trim();
  const appUrl = getAppUrl();
  const kpi = report.kpi || {};
  const negItems = Array.isArray(report.negativeStock) ? report.negativeStock.slice(0, 15) : [];
  const expVar = Array.isArray(report.expressVariances) ? report.expressVariances.slice(0, 15) : [];
  const cntVar = Array.isArray(report.recentCountVariances) ? report.recentCountVariances.slice(0, 10) : [];
  const reorder = Array.isArray(report.reorderSuggestions) ? report.reorderSuggestions.slice(0, 20) : [];

  const varRows = expVar.map((x, idx) => `
    <tr style="border-bottom:1px solid #f1f5f9;">
      <td style="padding:6px 8px;color:#64748b;">${idx + 1}</td>
      <td style="padding:6px 8px;font-family:monospace;font-weight:700;">${escHtml(x.sku)}</td>
      <td style="padding:6px 8px;">${escHtml(x.name)}</td>
      <td style="padding:6px 8px;text-align:right;">${fmtNum(x.imsQty)}</td>
      <td style="padding:6px 8px;text-align:right;">${fmtNum(x.expressQty)}</td>
      <td style="padding:6px 8px;text-align:right;font-weight:700;color:${Number(x.diffQty) < 0 ? '#dc2626' : '#d97706'};">${Number(x.diffQty) > 0 ? '+' : ''}${fmtNum(x.diffQty)} ${escHtml(x.unit || '')}</td>
    </tr>
  `).join('') || '<tr><td colspan="6" style="padding:10px;text-align:center;color:#059669;">ไม่พบผลต่าง IMS vs Express ผิดปกติ 🎉</td></tr>';

  const reorderRows = reorder.map((r, idx) => {
    const urgColor = r.urgency === 'OUT_OF_STOCK' ? '#dc2626' : (r.urgency === 'CRITICAL' ? '#ea580c' : '#2563eb');
    const urgLabel = r.urgency === 'OUT_OF_STOCK' ? 'หมดสต็อก' : (r.urgency === 'CRITICAL' ? `พอใช้ ${r.daysOfSupply} วัน` : 'ต่ำกว่าจุดสั่งซื้อ');
    return `
      <tr style="border-bottom:1px solid #f1f5f9;">
        <td style="padding:6px 8px;color:#64748b;">${idx + 1}</td>
        <td style="padding:6px 8px;font-family:monospace;font-weight:700;">${escHtml(r.sku)}</td>
        <td style="padding:6px 8px;">${escHtml(r.name)}</td>
        <td style="padding:6px 8px;text-align:right;">${fmtNum(r.onHandQty)}</td>
        <td style="padding:6px 8px;text-align:right;color:#0284c7;">${fmtNum(r.incomingQty)}</td>
        <td style="padding:6px 8px;text-align:right;">${Number(r.avgDailyOut || 0).toFixed(1)}/วัน</td>
        <td style="padding:6px 8px;text-align:center;"><span style="background:${urgColor}18;color:${urgColor};padding:2px 7px;border-radius:10px;font-size:11px;font-weight:700;">${urgLabel}</span></td>
        <td style="padding:6px 8px;text-align:right;font-weight:800;color:#059669;">${fmtNum(r.suggestedOrderQty)} ${escHtml(r.unit || '')}</td>
      </tr>
    `;
  }).join('') || '<tr><td colspan="8" style="padding:10px;text-align:center;color:#059669;">สต็อกเพียงพอทุกรายการ ยังไม่มีรายการต้องสั่งซื้อด่วน 🎉</td></tr>';

  const subject = `[JSV ERP คลังสินค้า] ผลต่างผิดปกติ ${fmtNum(kpi.expressVarianceCount || 0)} รายการ · แนะนำสั่งซื้อ ${fmtNum(kpi.reorderCount || 0)} รายการ`;
  const html = `
    <div style="font-family:'Segoe UI',Tahoma,sans-serif;max-width:780px;margin:0 auto;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;background:#ffffff;">
      <div style="background:linear-gradient(135deg,#0f172a,#0369a1);color:#ffffff;padding:20px 24px;">
        <div style="font-size:12px;letter-spacing:0.6px;opacity:0.85;">JSV INTERPRODUCTS · IMS ANOMALY &amp; REORDER REPORT</div>
        <h2 style="margin:6px 0 0;font-size:19px;">📦 รายงานยอดสต๊อกผิดปกติ &amp; สินค้าต้องสั่งซื้อ (Reorder)</h2>
        <div style="font-size:12px;opacity:0.8;margin-top:4px;">ข้อมูล ณ ${nowBangkokStr()}</div>
      </div>
      <div style="padding:20px 24px;color:#1e293b;font-size:13px;line-height:1.5;">
        <table style="width:100%;border-collapse:separate;border-spacing:8px 0;margin:0 -8px 18px;">
          <tr>
            <td style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:12px;width:25%;">
              <div style="font-size:11px;color:#991b1b;">สต๊อกติดลบ (ผิดปกติ)</div>
              <div style="font-size:18px;font-weight:800;color:#dc2626;margin-top:2px;">${fmtNum(kpi.negativeStockCount)} รายการ</div>
            </td>
            <td style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:12px;width:25%;">
              <div style="font-size:11px;color:#92400e;">ผลต่าง IMS vs Express</div>
              <div style="font-size:18px;font-weight:800;color:#d97706;margin-top:2px;">${fmtNum(kpi.expressVarianceCount)} รายการ</div>
            </td>
            <td style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:12px;width:25%;">
              <div style="font-size:11px;color:#1e40af;">ผลต่างตรวจนับ (30 วัน)</div>
              <div style="font-size:18px;font-weight:800;color:#1d4ed8;margin-top:2px;">${fmtNum(kpi.countVariance30d)} รายการ</div>
            </td>
            <td style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;padding:12px;width:25%;">
              <div style="font-size:11px;color:#065f46;">แนะนำสั่งซื้อ (Reorder)</div>
              <div style="font-size:18px;font-weight:800;color:#059669;margin-top:2px;">${fmtNum(kpi.reorderCount)} รายการ</div>
            </td>
          </tr>
        </table>

        ${negItems.length ? `
          <h3 style="margin:12px 0 6px;font-size:15px;color:#dc2626;">🚨 สินค้าสต๊อกติดลบ (${negItems.length} รายการ)</h3>
          <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:10px 12px;margin-bottom:14px;font-size:12.5px;">
            ${negItems.map(n => `<div>• <code>${escHtml(n.sku)}</code> ${escHtml(n.name)} (${escHtml(n.warehouseName || '-')}) — <strong style="color:#dc2626;">${fmtNum(n.qty)} ${escHtml(n.unit || '')}</strong></div>`).join('')}
          </div>` : ''}

        <h3 style="margin:14px 0 8px;font-size:15px;color:#b45309;">⚖️ ยอดผลต่างสต๊อก IMS vs Express (Top ${expVar.length})</h3>
        <table style="width:100%;border-collapse:collapse;font-size:12px;border:1px solid #e2e8f0;">
          <thead><tr style="background:#f8fafc;color:#475569;text-align:left;">
            <th style="padding:6px 8px;">#</th><th style="padding:6px 8px;">SKU</th><th style="padding:6px 8px;">ชื่อสินค้า</th><th style="padding:6px 8px;text-align:right;">IMS</th><th style="padding:6px 8px;text-align:right;">Express</th><th style="padding:6px 8px;text-align:right;">ผลต่าง</th>
          </tr></thead>
          <tbody>${varRows}</tbody>
        </table>

        <h3 style="margin:18px 0 8px;font-size:15px;color:#059669;">🛒 รายการสินค้าแนะนำสั่งซื้อ (Reorder จากประวัติเบิก/ขาย 60 วัน · Top ${reorder.length})</h3>
        <table style="width:100%;border-collapse:collapse;font-size:12px;border:1px solid #e2e8f0;">
          <thead><tr style="background:#f8fafc;color:#475569;text-align:left;">
            <th style="padding:6px 8px;">#</th><th style="padding:6px 8px;">SKU</th><th style="padding:6px 8px;">ชื่อสินค้า</th><th style="padding:6px 8px;text-align:right;">คงเหลือ</th><th style="padding:6px 8px;text-align:right;">PO ค้างเข้า</th><th style="padding:6px 8px;text-align:right;">ใช้เฉลี่ย</th><th style="padding:6px 8px;text-align:center;">ระดับด่วน</th><th style="padding:6px 8px;text-align:right;">แนะนำสั่ง</th>
          </tr></thead>
          <tbody>${reorderRows}</tbody>
        </table>

        ${cntVar.length ? `
          <h3 style="margin:16px 0 6px;font-size:14px;color:#1d4ed8;">📋 ผลต่างจากการตรวจนับสต็อกล่าสุด (${cntVar.length} รายการ)</h3>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:8px 12px;font-size:12px;">
            ${cntVar.map(c => `<div>• <code>${escHtml(c.countId)}</code> (${escHtml(c.countDate)}) <strong>${escHtml(c.sku)}</strong> ระบบ ${fmtNum(c.systemQty)} → นับจริง ${fmtNum(c.actualQty)} (<strong>${Number(c.diff) > 0 ? '+' : ''}${fmtNum(c.diff)}</strong> · ${escHtml(c.status)})</div>`).join('')}
          </div>` : ''}

        ${appUrl ? `<div style="margin-top:20px;text-align:center;"><a href="${escHtml(appUrl)}" style="display:inline-block;background:#0369a1;color:#ffffff;text-decoration:none;font-weight:700;padding:11px 22px;border-radius:8px;">เปิดระบบคลังสินค้า JSV ERP</a></div>` : ''}
      </div>
      <div style="background:#f8fafc;padding:12px 24px;font-size:11.5px;color:#64748b;border-top:1px solid #e2e8f0;">
        รายงานอัตโนมัติจากระบบคลังสินค้า JSV Interproducts ERP (เปรียบเทียบ IMS + Express + ประวัติเบิกจ่าย 60 วัน)
      </div>
    </div>
  `;

  const topReorderTg = reorder.slice(0, 6).map(r => `  • <code>${escHtml(r.sku)}</code> คงเหลือ ${fmtNum(r.onHandQty)} → สั่งเพิ่ม <b>${fmtNum(r.suggestedOrderQty)} ${escHtml(r.unit || '')}</b>`).join('\n');
  const topVarTg = expVar.slice(0, 5).map(v => `  • <code>${escHtml(v.sku)}</code> IMS ${fmtNum(v.imsQty)} / EXP ${fmtNum(v.expressQty)} (<b>${Number(v.diffQty) > 0 ? '+' : ''}${fmtNum(v.diffQty)}</b>)`).join('\n');
  const warehouseOnly = !!report.warehouseOnly;
  const skipEmail = !!report.skipEmail;
  const onlyWhenAnomaly = !!report.onlyWhenAnomaly;
  const totalAnomalies = Number(kpi.negativeStockCount || 0) + Number(kpi.expressVarianceCount || 0) + Number(kpi.reorderCount || 0);
  if (onlyWhenAnomaly && totalAnomalies === 0) {
    return Promise.resolve({ skipped: true, reason: 'NO_ANOMALIES' });
  }

  const footerLine = warehouseOnly
    ? `\n<i>แจ้งเตือนอัตโนมัติกลุ่มคลัง (หลังซิงก์ Express) · ${nowBangkokStr()}</i>`
    : `\n<i>ส่งรายละเอียดเต็มเข้าอีเมลแล้ว · ${nowBangkokStr()}</i>`;

  const tgText = [
    `📦 <b>สรุปสต๊อกผิดปกติ &amp; แนะนำสั่งซื้อ (IMS Report)</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `🚨 <b>สต๊อกติดลบ:</b> ${fmtNum(kpi.negativeStockCount)} รายการ`,
    `⚖️ <b>ผลต่าง IMS vs Express:</b> ${fmtNum(kpi.expressVarianceCount)} รายการ`,
    `📋 <b>ผลต่างตรวจนับ (30 วัน):</b> ${fmtNum(kpi.countVariance30d)} รายการ`,
    `🛒 <b>สินค้าต้องสั่งซื้อ (Reorder):</b> ${fmtNum(kpi.reorderCount)} รายการ`,
    topVarTg ? `\n<b>ผลต่างสูงสุด:</b>\n${topVarTg}` : '',
    topReorderTg ? `\n<b>แนะนำสั่งซื้อด่วน:</b>\n${topReorderTg}` : '',
    footerLine
  ].filter(Boolean).join('\n');

  const jobs = [
    skipEmail ? Promise.resolve({ skipped: true }) : sendEmail({ to, subject, html }),
    postTelegram(process.env.TG_IMS_TOKEN, process.env.TG_IMS_CHAT_ID, tgText)
  ];
  if (!warehouseOnly && process.env.TG_APPROVAL_TOKEN && process.env.TG_APPROVAL_CHAT_ID && process.env.TG_APPROVAL_CHAT_ID !== process.env.TG_IMS_CHAT_ID) {
    jobs.push(postTelegram(process.env.TG_APPROVAL_TOKEN, process.env.TG_APPROVAL_CHAT_ID, tgText));
  }
  return Promise.all(jobs).then(([email, tgIms, tgMgr]) => ({ email, tgIms, tgMgr: tgMgr || null, warehouseOnly }));
}

function sendPurchaseRequisitionAlert(info = {}) {
  const ev = String(info.event || 'CREATED').toUpperCase();
  const prNo = escHtml(info.prNo || '-');
  const whName = escHtml(info.warehouseName || '-');
  const actor = escHtml(info.actor || '-');
  const expDate = escHtml(info.expectedDate || '-');
  const items = Array.isArray(info.items) ? info.items : [];
  const itemLines = items.slice(0, 6).map(it =>
    `  • <code>${escHtml(it.sku || '-')}</code> ${escHtml(it.name || '')} × <b>${fmtNum(it.qty)} ${escHtml(it.unit || '')}</b>`
  ).join('\n');
  const extraLine = items.length > 6 ? `\n  <i>...และอีก ${items.length - 6} รายการ</i>` : '';

  const headerMap = {
    CREATED: '📝 <b>ใบขอซื้อใหม่ (PR) รออนุมัติ</b>',
    APPROVED: '✅ <b>อนุมัติใบขอซื้อ (PR) เรียบร้อย</b>',
    REJECTED: '❌ <b>ไม่อนุมัติใบขอซื้อ (PR)</b>'
  };
  const tgText = [
    headerMap[ev] || headerMap.CREATED,
    `━━━━━━━━━━━━━━━━━━`,
    `📄 <b>เลขที่ PR:</b> <code>${prNo}</code>`,
    whName && whName !== '-' ? `🏭 <b>คลัง/หน่วยงาน:</b> ${whName}` : '',
    expDate && expDate !== '-' ? `📅 <b>วันที่ต้องการ:</b> ${expDate}` : '',
    `👤 <b>${ev === 'CREATED' ? 'ผู้ขอซื้อ' : 'ผู้พิจารณา'}:</b> ${actor}`,
    info.note ? `💬 <b>หมายเหตุ/เหตุผล:</b> ${escHtml(info.note)}` : '',
    itemLines ? `\n<b>รายการ (${items.length} รายการ):</b>\n${itemLines}${extraLine}` : '',
    `\n<i>${nowBangkokStr()}</i>`
  ].filter(Boolean).join('\n');

  const jobs = [postTelegram(process.env.TG_IMS_TOKEN, process.env.TG_IMS_CHAT_ID, tgText)];
  if (ev === 'CREATED' && process.env.TG_APPROVAL_TOKEN && process.env.TG_APPROVAL_CHAT_ID && process.env.TG_APPROVAL_CHAT_ID !== process.env.TG_IMS_CHAT_ID) {
    jobs.push(postTelegram(process.env.TG_APPROVAL_TOKEN, process.env.TG_APPROVAL_CHAT_ID, tgText));
  }
  return Promise.all(jobs).then(([tgIms, tgMgr]) => ({ tgIms, tgMgr: tgMgr || null }));
}

function sendIncomingReceiptAlert(info = {}) {
  const poNo = escHtml(info.poNo || '-');
  const docNo = escHtml(info.docNo || '-');
  const sku = escHtml(info.sku || '-');
  const name = escHtml(info.name || '');
  const qty = fmtNum(info.receivedQty);
  const unit = escHtml(info.unit || '');
  const cumQty = fmtNum(info.cumulativeReceived);
  const ordQty = fmtNum(info.orderedQty);
  const remQty = fmtNum(info.remainingQty);
  const wh = escHtml(info.warehouseId || '-');
  const lot = escHtml(info.lotNo || '');
  const actor = escHtml(info.receivedBy || '-');
  const doneBadge = Number(info.remainingQty || 0) <= 0 ? '✅ รับครบแล้ว' : `⏳ ค้างรับ ${remQty} ${unit}`;

  const tgText = [
    `📥 <b>ตรวจรับสินค้าเข้าคลังตาม PO</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `🧾 <b>เลขที่ PO:</b> <code>${poNo}</code> · ใบรับ <code>${docNo}</code>`,
    `📦 <b>สินค้า:</b> <code>${sku}</code> ${name}`,
    `➕ <b>รับเข้าครั้งนี้:</b> <b>${qty} ${unit}</b> (สะสม ${cumQty}/${ordQty})`,
    `📊 <b>สถานะ:</b> ${doneBadge}`,
    `🏭 <b>คลัง:</b> ${wh}${lot ? ` · <b>LOT:</b> <code>${lot}</code>` : ''}`,
    `👤 <b>ผู้รับเข้า:</b> ${actor}`,
    info.note ? `💬 <b>หมายเหตุ:</b> ${escHtml(info.note)}` : '',
    `\n<i>${nowBangkokStr()}</i>`
  ].filter(Boolean).join('\n');

  return postTelegram(process.env.TG_IMS_TOKEN, process.env.TG_IMS_CHAT_ID, tgText);
}

async function sendShiftClosingAlert(info) {
  if (!info) return { ok: false, skipped: true };
  const shiftLbl = String(info.shiftCode || '') === 'SHIFT-B' ? 'กะดึก (SHIFT-B)' : 'กะเช้า (SHIFT-A)';
  const dispMap = { REGRIND: 'รอส่งบดเป็นเม็ดบด (Regrind)', SELL_SCRAP: 'แยกขายเศษ Scrap', DOWNGRADE_SALE: 'ขายม้วนตกเกรดราคาพิเศษ' };
  const dispTxt = dispMap[String(info.disposition || 'REGRIND')] || String(info.disposition || 'REGRIND');
  const pendJobs = Array.isArray(info.pendingJobs) ? info.pendingJobs : [];
  const pendJobsBlock = pendJobs.length > 0
    ? `\n📌 <b>งานค้างส่งต่อกะถัดไป (${pendJobs.length} JOB):</b>\n` + pendJobs.slice(0, 8).map(j =>
        `  • <code>${escHtml(j.jobNo)}</code> ${escHtml(j.customerName || '')} — ${fmtNum(j.producedQty)}/${fmtNum(j.targetQty)} ม้วน (<b>เหลือ ${fmtNum(j.remainingQty)}</b>)`
      ).join('\n')
    : `\n📌 <b>งานค้างส่งต่อกะถัดไป:</b> ไม่มี JOB ค้าง`;

  const tgText = [
    `🌙 <b>ปิดกะ &amp; สรุปผลผลิตประจำกะ</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `📅 <b>วันที่:</b> ${escHtml(info.recordDate || '-')} · <b>${escHtml(shiftLbl)}</b>`,
    `🌀 <b>เป่าจัมโบ้:</b> ${fmtNum(info.jumboRolls)} ม้วน (${fmtNum(info.jumboKg)} กก.)`,
    `🎞️ <b>กรอ/เป่าจบ FG:</b> ${fmtNum(info.fgGoodRolls)} ม้วน (${fmtNum(info.fgWeightKg)} กก.)`,
    `♻️ <b>Scrap ปิดกะ:</b> ${fmtNum(info.scrapKg)} กก. · <b>ตกเกรด:</b> ${fmtNum(info.offSpecRolls)} ม้วน (${fmtNum(info.offSpecKg)} กก.)`,
    `🔄 <b>การจัดการเศษ:</b> ${escHtml(dispTxt)}`,
    Number(info.pendingTransferLotsCount || 0) > 0
      ? `🚚 <b>ค้างรอส่งคลัง WH-03:</b> ${fmtNum(info.pendingTransferLotsCount)} LOT (${fmtNum(info.pendingTransferRolls)} ม้วน) <i>(ส่งเฉพาะพาเลทที่เต็มเลทแล้วได้)</i>`
      : `✅ <b>ส่งคลัง WH-03:</b> ไม่มี LOT ค้าง`,
    pendJobsBlock,
    info.remark ? `\n💬 <b>หมายเหตุส่งมอบ:</b> ${escHtml(info.remark)}` : '',
    `👤 <b>ปิดกะโดย:</b> ${escHtml(info.closedBy || '-')}`,
    `\n<i>${nowBangkokStr()}</i>`
  ].filter(Boolean).join('\n');

  const token = String(process.env.TG_SHIFT_TOKEN || '').trim();
  const chatId = String(process.env.TG_SHIFT_CHAT_ID || '').trim();
  if (!token || !chatId) return { ok: false, skipped: true, reason: 'TG_SHIFT_NOT_CONFIGURED' };
  return postTelegram(token, chatId, tgText);
}

async function sendJobPackagingCheckAlert(info) {
  if (!info) return { ok: false, skipped: true };
  const items = Array.isArray(info.items) ? info.items : [];
  const hasShortage = items.some(it => Number(it.shortageQty || 0) > 0);
  const titleLine = hasShortage
    ? `🚨 <b>แจ้งเตือนสต็อกแกน/กล่องไม่พอ! (JOB ใหม่)</b>`
    : `📦 <b>ตรวจเช็คสต็อกแกน/กล่องตาม JOB ใหม่</b>`;
  const linesTxt = items.map(it => {
    const label = escHtml(it.label || it.kind || '-');
    if (it.status === 'NO_BOX' || it.status === 'NONE') {
      return `• <b>${label}:</b> ${escHtml(it.note || 'ไม่ใช้')}`;
    }
    if (it.status === 'NOT_FOUND') {
      return `• <b>${label} (${escHtml(it.code || '-')}):</b> ต้องใช้ ${fmtNum(it.reqQty)} · ⚠️ <i>ยังไม่ผุกรหัสในคลัง IMS</i>`;
    }
    const skuTxt = it.sku ? ` <code>${escHtml(it.sku)}</code>` : '';
    const poTxt = Number(it.incomingPoQty || 0) > 0 ? ` · PO ค้างเข้า +${fmtNum(it.incomingPoQty)}` : '';
    const stTxt = Number(it.shortageQty || 0) > 0
      ? `→ 🚨 <b>ขาด ${fmtNum(it.shortageQty)}</b> (รีบเปิด PR/PO)`
      : `→ ✅ <b>พอผลิต</b>`;
    return `• <b>${label}</b>${skuTxt} (${escHtml(it.code || it.name || '-')}): ใช้ ${fmtNum(it.reqQty)} | คงเหลือ ${fmtNum(it.onHandQty)}${poTxt} ${stTxt}`;
  }).join('\n');

  const tgText = [
    titleLine,
    `━━━━━━━━━━━━━━━━━━`,
    `🧾 <b>JOB:</b> <code>${escHtml(info.jobNumber || '-')}</code>${info.soNumber ? ` · <b>SO:</b> <code>${escHtml(info.soNumber)}</code>` : ''}`,
    `🏢 <b>ลูกค้า:</b> ${escHtml(info.customerName || '-')}`,
    `🎞️ <b>สินค้า:</b> ${escHtml(info.itemCode || '')} ${escHtml(info.itemName || '')} · <b>${fmtNum(info.targetQty)} ม้วน</b>${info.dueDate ? ` (ส่ง ${escHtml(info.dueDate)})` : ''}`,
    linesTxt || '• ไม่มีรายการแกน/กล่องที่ต้องเตรียม',
    `\n<i>ตรวจเช็คอัตโนมัติจากสต็อกคลัง IMS · ${nowBangkokStr()}</i>`
  ].filter(Boolean).join('\n');

  return postTelegram(process.env.TG_IMS_TOKEN, process.env.TG_IMS_CHAT_ID, tgText);
}

/**
 * 13) แจ้งเตือนฝ่ายคลัง (IMS) เมื่อฝ่ายผลิตส่งคำขอเบิกเม็ดพลาสติกเข้าผลิต (WH-02)
 */
async function sendResinRequestAlert(info) {
  if (!info) return { ok: false, skipped: true };
  const items = Array.isArray(info.items) ? info.items : [];
  const isRev = Boolean(info.isRevision);
  const titleLine = isRev
    ? `✏️ <b>ฝ่ายผลิตแก้ไขใบขอเบิกเม็ดพลาสติก (Rev.${fmtNum(info.revisionNo || 1)})</b>`
    : `🧪 <b>ฝ่ายผลิตแจ้งขอเบิกเม็ดพลาสติก (WH-02)</b>`;
  const linesTxt = items.map(it => {
    const skuTxt = it.sku ? `<code>${escHtml(it.sku)}</code> ` : '';
    const lotTxt = it.lotNo ? ` · LOT: ${escHtml(it.lotNo)}` : '';
    return `• ${skuTxt}${escHtml(it.name || it.materialName || '-')} : <b>${fmtNum(it.qtyKg)} กก.</b>${lotTxt}`;
  }).join('\n');

  const tgText = [
    titleLine,
    `━━━━━━━━━━━━━━━━━━`,
    `🧾 <b>เลขที่ใบขอเบิก:</b> <code>${escHtml(info.requestNo || '-')}</code>`,
    `📅 <b>วันที่/กะ:</b> ${escHtml(info.requestDate || '-')} · ${escHtml(info.shiftCode || '-')}`,
    `👤 <b>ผู้ขอเบิก:</b> ${escHtml(info.requestedBy || 'ฝ่ายผลิต')}`,
    `⚖️ <b>น้ำหนักรวม:</b> <b>${fmtNum(info.totalQty)} กก.</b> (${items.length} รายการ)`,
    linesTxt,
    info.note ? `📝 <b>หมายเหตุ:</b> ${escHtml(info.note)}` : '',
    `\n<i>กรุณาเข้าเมนู “เบิกเม็ดเข้าผลิต (WH-02)” เพื่อตรวจสอบและอนุมัติจ่ายเม็ด · ${nowBangkokStr()}</i>`
  ].filter(Boolean).join('\n');

  return postTelegram(process.env.TG_IMS_TOKEN, process.env.TG_IMS_CHAT_ID, tgText);
}

/**
 * 14) แจ้งเตือนฝ่ายคลัง/จัดซื้อ เมื่อสินค้าซัพพลายมียอดสุทธิ (ATP) ไม่พอส่งตามรอบลูกค้า หรือ PO เข้าช้ากว่าวันส่ง
 */
async function sendSupplyShortageAlert(info) {
  if (!info) return { ok: false, skipped: true };
  const isLateOnly = info.riskStatus === 'LATE_PO';
  const titleLine = isLateOnly
    ? `⚠️ <b>เตือน PO ซื้อเข้าช้ากว่าวันส่งลูกค้า! (ATP)</b>`
    : `🚨 <b>เตือนสินค้าไม่พอส่งตามรอบลูกค้า! (Supply ATP)</b>`;
  const unit = escHtml(info.unit || '');
  const tgText = [
    titleLine,
    `━━━━━━━━━━━━━━━━━━`,
    `📦 <b>สินค้า:</b> <code>${escHtml(info.sku || '-')}</code> ${escHtml(info.name || '')}`,
    `• <b>คงเหลือจริงในคลัง:</b> ${fmtNum(info.onHandQty)} ${unit}`,
    `• <b>ยอดค้างส่งลูกค้า (${fmtNum(info.customerCount || 1)} เจ้า):</b> ${fmtNum(info.committedQty)} ${unit}`,
    `• <b>PO ซื้อกำลังเข้า:</b> +${fmtNum(info.incomingPoQty)} ${unit}`,
    `• <b>คงเหลือสุทธิ (Net):</b> <b>${fmtNum(info.netAvailable)} ${unit}</b>`,
    info.firstShortageDate ? `📅 <b>เริ่มขาดวันส่ง:</b> <b>${escHtml(info.firstShortageDate)}</b> (${escHtml(info.firstShortageCustomer || '-')})` : '',
    Number(info.suggestedBuyQty || 0) > 0 ? `🛒 <b>แนะนำเปิด PR สั่งซื้อเพิ่ม:</b> <b>${fmtNum(info.suggestedBuyQty)} ${unit}</b>` : '',
    info.triggerNote ? `📝 <i>สาเหตุ: ${escHtml(info.triggerNote)}</i>` : '',
    `\n<i>ระบบวิเคราะห์ Supply ATP อัตโนมัติ · ${nowBangkokStr()}</i>`
  ].filter(Boolean).join('\n');

  return postTelegram(process.env.TG_IMS_TOKEN, process.env.TG_IMS_CHAT_ID, tgText);
}

module.exports = {
  postTelegram,
  sendEmail,
  sendJobOpened,
  sendInboundPlanCreated,
  sendApprovalAlert,
  sendApprovalDecision,
  sendArCashflowDigest,
  sendArPaymentClaimAlert,
  sendStockCountSubmitted,
  sendImsAnomalyAndReorderDigest,
  sendPurchaseRequisitionAlert,
  sendIncomingReceiptAlert,
  sendShiftClosingAlert,
  sendJobPackagingCheckAlert,
  sendResinRequestAlert,
  sendSupplyShortageAlert
};
