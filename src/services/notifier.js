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

module.exports = {
  postTelegram,
  sendEmail,
  sendJobOpened,
  sendInboundPlanCreated,
  sendApprovalAlert,
  sendApprovalDecision
};
