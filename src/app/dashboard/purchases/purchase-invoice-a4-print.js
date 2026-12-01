'use client';

import React, { useMemo } from 'react';
import { COMPANY } from '@/lib/brand-theme';

/** A5 sheet (148 × 210 mm) — fewer rows than A4 so each page fits when printed. */
export const PURCHASE_INVOICE_PAGE_FORMAT = 'a5';
export const PURCHASE_INVOICE_PAGE_WIDTH_MM = 148;
export const PURCHASE_INVOICE_PAGE_HEIGHT_MM = 210;
export const PURCHASE_INVOICE_PAGE_AT_PAGE = 'A5';
export const PURCHASE_PRINT_MOUNT_ID = 'purchase-invoice-print-mount';

/** Hides the app shell in print so only the invoice mount is emitted (no trailing blank sheets). */
export const PURCHASE_SHEET_PRINT_HIDE_CSS = `
  @media print {
    html, body {
      height: auto !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: visible !important;
      background: #fff !important;
    }
    body.purchase-sheet-print > *:not(#${PURCHASE_PRINT_MOUNT_ID}) {
      display: none !important;
    }
    body.purchase-sheet-print #${PURCHASE_PRINT_MOUNT_ID} {
      display: block !important;
      position: static !important;
      width: 100% !important;
      margin: 0 !important;
      padding: 0 !important;
      background: #fff !important;
    }
  }
`;

/**
 * A5 pagination: page 1 = full header + supplier block (24 lines); continuation = mini header only.
 */
export const PURCHASE_FIRST_PAGE_MAX_ITEMS = 24;
export const PURCHASE_NEXT_PAGE_MAX_ITEMS = 28;

export function purchaseDetailStartIndexForPage(pageIdx, pages) {
  if (Array.isArray(pages) && pages.length > 0) {
    let start = 0;
    for (let i = 0; i < pageIdx; i += 1) {
      start += pages[i]?.length || 0;
    }
    return start;
  }
  if (pageIdx <= 0) return 0;
  return PURCHASE_FIRST_PAGE_MAX_ITEMS + (pageIdx - 1) * PURCHASE_NEXT_PAGE_MAX_ITEMS;
}

export function chunkPurchaseDetails(details) {
  const list = Array.isArray(details) ? details : [];
  if (list.length === 0) return [[]];
  const pages = [list.slice(0, PURCHASE_FIRST_PAGE_MAX_ITEMS)];
  let offset = PURCHASE_FIRST_PAGE_MAX_ITEMS;
  while (offset < list.length) {
    pages.push(list.slice(offset, offset + PURCHASE_NEXT_PAGE_MAX_ITEMS));
    offset += PURCHASE_NEXT_PAGE_MAX_ITEMS;
  }
  return pages.filter((page) => page.length > 0);
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cleanDisplayText(val) {
  const s = String(val ?? '').trim();
  if (!s || /^0+$/.test(s) || /^n\/?a$/i.test(s) || s === '-') return '-';
  return s;
}

function formatShortDate(dateVal, fallbackFn) {
  if (!dateVal) return '—';
  try {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return typeof fallbackFn === 'function' ? (fallbackFn(dateVal) || '—') : String(dateVal);
    const day = String(d.getDate()).padStart(2, '0');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const month = months[d.getMonth()];
    const year = String(d.getFullYear()).slice(-2);
    return `${day}-${month}-${year}`;
  } catch {
    return typeof fallbackFn === 'function' ? (fallbackFn(dateVal) || '—') : String(dateVal);
  }
}

function formatQty(val) {
  const n = parseFloat(val || 0);
  if (isNaN(n)) return '0';
  if (n % 1 === 0) return n.toString();
  return Number(n.toFixed(2)).toString();
}

function lineTitle(detail) {
  return detail?.product?.pro_title || detail?.pro_title || 'N/A';
}

function formatDim(val) {
  if (val === undefined || val === null || val === '') return '';
  const n = parseFloat(val);
  if (isNaN(n)) return String(val).trim();
  if (n % 1 === 0) return n.toString();
  return parseFloat(n.toFixed(2)).toString();
}

function lineSize(detail) {
  const dw = formatDim(detail?.width);
  const dh = formatDim(detail?.height);
  if (!dw && !dh) return '—';
  if (dw && dh) return `${dw}" × ${dh}"`;
  return `${dw || dh}"`;
}

function linePcs(detail) {
  const p = parseInt(detail?.pcs, 10);
  return Number.isFinite(p) && p > 0 ? String(p) : '—';
}

function lineComments(detail) {
  return detail?.comments && String(detail.comments).trim() ? String(detail.comments).trim() : '';
}

/**
 * Base rate for row display so Qty × Base Rate = Amount always reconciles cleanly.
 */
function lineBaseRate(detail) {
  const explicitBase = parseFloat(detail?.base_rate ?? detail?.original_crate ?? 0);
  if (explicitBase > 0) return explicitBase;
  const qty = parseFloat(detail?.qnty || 0);
  const amt = parseFloat(detail?.total_amount ?? detail?.amount ?? 0);
  if (qty > 0 && amt > 0) return Number((amt / qty).toFixed(2));
  const prodBase = parseFloat(detail?.product?.pro_baser_price ?? 0);
  if (prodBase > 0) return prodBase;
  return parseFloat(detail?.crate ?? detail?.unit_rate ?? detail?.rate ?? 0);
}

/** Discounted purchase rate per SqFt. */
function linePurchaseRate(detail) {
  const crate = parseFloat(detail?.crate ?? 0);
  if (crate > 0) return crate;
  const unitRate = parseFloat(detail?.unit_rate ?? detail?.rate ?? 0);
  if (unitRate > 0) return unitRate;
  const prodCrate = parseFloat(detail?.product?.pro_crate ?? 0);
  if (prodCrate > 0) return prodCrate;
  return lineBaseRate(detail);
}

/** Final landed cost rate per SqFt (purchase rate + temper + distributed expenses). */
function lineCostRate(detail) {
  const explicitCost = parseFloat(detail?.cost_rate ?? detail?.original_cost_rate ?? 0);
  if (explicitCost > 0) return explicitCost;
  const prodCost = parseFloat(detail?.product?.pro_cost_price ?? 0);
  if (prodCost > 0) return prodCost;
  return linePurchaseRate(detail);
}

function lineAmount(detail) {
  return parseFloat(detail?.total_amount ?? detail?.amount ?? 0);
}

function sumDetails(details, pick) {
  return Number((details || []).reduce((s, d) => s + parseFloat(pick(d) || 0), 0).toFixed(2));
}

function isPurchaseReturnBill(bill) {
  return String(bill?.bill_type || '').toUpperCase().includes('RETURN');
}

/** Clean Zain Traders Commercial Invoice aesthetic — matches Sales & Quotations receipts. */
export const PURCHASE_A4_PRINT_CSS = `
  .purchase-a4-root {
    font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
    color: #000000;
    font-size: 11px;
    line-height: 1.3;
    width: 100%;
    max-width: 170mm;
    margin: 0 auto;
    box-sizing: border-box;
    background: #ffffff;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .purchase-a4-page {
    box-sizing: border-box;
    width: 100%;
    padding: 0;
  }
  .purchase-a4-page--continued {
    page-break-before: always;
    break-before: page;
  }
  @media screen {
    .purchase-a4-page:not(:last-child) {
      margin-bottom: 20px;
      border-bottom: 2px dashed #cbd5e1;
      padding-bottom: 12px;
    }
  }
  @media print {
    .purchase-a4-root {
      max-width: 100% !important;
      width: 100% !important;
    }
    .purchase-a4-page {
      margin: 0 !important;
      border: none !important;
      padding: 0 !important;
    }
    .purchase-a4-page--continued {
      page-break-before: always !important;
      break-before: page !important;
    }
    .pi-table tr { page-break-inside: avoid; break-inside: avoid; }
    .pi-footer { page-break-inside: avoid; break-inside: avoid; }
  }

  /* Header */
  .pi-header-table {
    width: 100%;
    border-collapse: collapse;
    border: none;
    margin-bottom: 5px;
  }
  .pi-header-table td {
    border: none;
    padding: 0;
    vertical-align: top;
  }
  .pi-brand-table {
    border-collapse: collapse;
    border: none;
  }
  .pi-brand-table td {
    border: none;
    padding: 0;
  }
  .pi-logo {
    width: 44px;
    height: 44px;
    object-fit: contain;
    display: block;
    margin-right: 8px;
  }
  .pi-company-name {
    font-size: 16.5px;
    font-weight: 900;
    letter-spacing: 0.03em;
    line-height: 1.12;
    color: #000000;
  }
  .pi-company-city {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.05em;
    line-height: 1.18;
    color: #1e293b;
    text-transform: uppercase;
    margin-top: 1px;
  }
  .pi-company-addr {
    font-size: 10.5px;
    font-weight: 600;
    color: #333333;
    line-height: 1.2;
    margin-top: 2px;
  }
  .pi-company-phone {
    font-size: 10.5px;
    font-weight: 700;
    color: #000000;
    line-height: 1.2;
    margin-top: 2px;
  }
  .pi-doc-title {
    font-size: 18px;
    font-weight: 700;
    font-family: Georgia, 'Times New Roman', serif;
    font-style: italic;
    letter-spacing: 0.02em;
    color: #000000;
    text-decoration: underline;
    text-underline-offset: 3px;
    line-height: 1.12;
  }
  .pi-copy-badge {
    display: inline-block;
    margin-top: 5px;
    padding: 3px 9px;
    border-radius: 3px;
    font-size: 9.5px;
    font-weight: 800;
    line-height: 1.25;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    background-color: #1e40af;
    color: #ffffff;
    vertical-align: middle;
  }
  .pi-copy-badge--return {
    background-color: #b91c1c;
  }
  .pi-divider {
    border-bottom: 1.5px solid #000000;
    margin-bottom: 7px;
    width: 100%;
  }
  .pi-header-mini {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 1.5px solid #000000;
    padding-bottom: 4px;
    margin-bottom: 6px;
    font-size: 10.5px;
    font-weight: 700;
    color: #000000;
  }
  .pi-page-no {
    font-size: 10px;
    color: #475569;
    font-weight: 600;
  }

  /* Info Boxes */
  .pi-meta-table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    margin-bottom: 7px;
  }
  .pi-meta-card {
    vertical-align: top;
    border: 1px solid #000000;
    border-radius: 4px;
    padding: 5px 7px;
  }
  .pi-meta-spacer {
    width: 8px;
    border: none;
    padding: 0;
  }
  .pi-meta-inner {
    width: 100%;
    border-collapse: collapse;
    font-size: 10.5px;
    line-height: 1.3;
  }
  .pi-meta-inner td {
    border: none;
    padding: 1.5px 0;
    vertical-align: top;
  }
  .pi-meta-lbl {
    font-weight: 700;
    color: #222222;
    white-space: nowrap;
    padding-right: 6px !important;
  }
  .pi-meta-val {
    font-weight: 600;
    color: #000000;
    word-break: break-word;
  }
  .pi-meta-val-normal {
    font-weight: 500;
    color: #111111;
    word-break: break-word;
  }

  /* Items Table */
  .pi-table {
    width: 100%;
    border-collapse: collapse;
    border: 1px solid #000000;
    font-size: 10.5px;
    line-height: 1.3;
    margin: 0 0 8px;
  }
  .pi-table th,
  .pi-table td {
    border: 1px solid #000000;
    padding: 4px 4.5px;
    vertical-align: middle;
    word-wrap: break-word;
  }
  .pi-table th {
    background-color: #f1f5f9;
    color: #000000;
    font-weight: 700;
    font-size: 9.8px;
    text-align: left;
  }
  .pi-table th .pi-th-sub {
    display: block;
    font-size: 8.5px;
    font-weight: 500;
    color: #475569;
    line-height: 1.15;
  }
  .pi-table th.center,
  .pi-table td.center {
    text-align: center;
  }
  .pi-table th.num,
  .pi-table td.num {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .pi-table tbody tr:nth-child(even) {
    background-color: #fafbfc;
  }
  .pi-table td.pi-product {
    font-weight: 600;
    color: #000000;
  }
  .pi-item-sub {
    font-size: 9.5px;
    color: #475569;
    font-weight: 500;
    margin-top: 1px;
    line-height: 1.2;
  }
  .pi-table tr.pi-total td {
    background-color: #f1f5f9;
    font-weight: 800;
    color: #000000;
    border-top: 1.5px solid #000000;
  }

  /* Bottom Section */
  .pi-footer-table {
    width: 100%;
    border-collapse: collapse;
    border: none;
    margin-top: 4px;
  }
  .pi-footer-table > tbody > tr > td {
    border: none;
    padding: 0;
  }
  .pi-footer-left {
    vertical-align: bottom;
    padding-right: 10px !important;
  }
  .pi-footer-right {
    vertical-align: top;
    width: 235px;
  }
  .pi-box {
    border: 1px solid #000000;
    border-radius: 4px;
    overflow: hidden;
    margin-bottom: 6px;
  }
  .pi-sum-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 10.5px;
    line-height: 1.3;
  }
  .pi-sum-table td {
    border: none;
    border-bottom: 1px solid #cbd5e1;
    padding: 3.5px 7px;
    vertical-align: middle;
  }
  .pi-sum-table tr:last-child td {
    border-bottom: none;
  }
  .pi-sum-table td:first-child {
    font-weight: 600;
    color: #1e293b;
  }
  .pi-sum-table td:last-child {
    text-align: right;
    font-variant-numeric: tabular-nums;
    font-weight: 500;
    color: #000000;
    white-space: nowrap;
  }
  .pi-sum-table tr.pi-subtotal-row td {
    background-color: #f8fafc;
    border-bottom: 1px solid #000000;
    font-weight: 800;
    font-size: 11px;
    color: #000000;
    padding: 4px 7px;
  }
  .pi-sum-table tr.pi-highlight td {
    background-color: #f1f5f9;
    font-weight: 800;
    font-size: 11px;
    color: #000000;
    padding: 4px 7px;
  }
  .pi-sum-table tr.pi-due-row td:last-child {
    color: #b91c1c;
    font-weight: 800;
  }
  .pi-sum-table tr.pi-paid-row td:last-child {
    color: #15803d;
    font-weight: 800;
  }
  .pi-sum-table tr.pi-muted td {
    color: #64748b;
  }
  .pi-sum-table tr.pi-section-title td {
    text-align: center;
    font-weight: 800;
    font-size: 10px;
    background: #eff6ff;
    color: #1e40af;
    border-bottom: 1px solid #bfdbfe;
  }
  .pi-sig-block {
    margin-top: 14px;
  }
  .pi-sig-line {
    font-size: 11px;
    font-weight: 700;
    color: #000000;
    margin-bottom: 6px;
  }
  .pi-dev-credit {
    font-size: 9.5px;
    color: #64748b;
    font-style: italic;
  }
`;

function renderFullHeaderHtml(bill, ctx) {
  const isReturn = isPurchaseReturnBill(bill);
  const phone = (ctx.phoneLine || `Ph: ${(COMPANY.phones || ['0302-2133218', '0347-7743218']).join(', ')}`).replace('Ph:- ', 'Ph: ');
  const docTitle = isReturn ? 'Purchase Return' : 'Purchase Invoice';
  const badgeText = isReturn ? 'RETURN COPY' : 'PURCHASE COPY';
  const badgeCls = isReturn ? 'pi-copy-badge pi-copy-badge--return' : 'pi-copy-badge';

  return `<table class="pi-header-table">
    <tbody>
      <tr>
        <td>
          <table class="pi-brand-table">
            <tbody>
              <tr>
                <td style="vertical-align:middle;">
                  <img src="/zain-logo.png" alt="Zain Traders" class="pi-logo" />
                </td>
                <td style="vertical-align:top;">
                  <div class="pi-company-name">ZAIN TRADERS</div>
                  <div class="pi-company-city">Mandi Bahauddin</div>
                  <div class="pi-company-addr">Phalia Road , Near Aljannat Petrol pump M.B.Din.</div>
                  <div class="pi-company-phone">${esc(phone)}</div>
                </td>
              </tr>
            </tbody>
          </table>
        </td>
        <td style="text-align:right;">
          <div class="pi-doc-title">${esc(docTitle)}</div>
          <div><span class="${badgeCls}">${esc(badgeText)}</span></div>
        </td>
      </tr>
    </tbody>
  </table>
  <div class="pi-divider"></div>`;
}

function renderMiniHeaderHtml(bill, pageNo, totalPages) {
  const label = isPurchaseReturnBill(bill) ? 'PURCHASE RETURN' : 'PURCHASE INVOICE';
  return `<div class="pi-header-mini">
    <span>ZAIN TRADERS — ${label} #${esc(bill.pur_id)}</span>
    <span class="pi-page-no">Page ${pageNo} of ${totalPages}</span>
  </div>`;
}

function renderMetaHtml(bill, ctx) {
  const { formatDatePK, formatTimePK, createdByFor } = ctx;
  const createdBy = typeof createdByFor === 'function' ? createdByFor(bill) : (createdByFor || '-');
  const supplierName = bill.customer?.cus_name || 'N/A';
  const supplierUrdu = bill.customer?.name_urdu ? ` (${bill.customer.name_urdu})` : '';
  const phone = cleanDisplayText(bill.customer?.cus_phone_no || bill.customer?.phone);
  const address = cleanDisplayText(
    [bill.customer?.cus_address, bill.customer?.city?.city_name].filter((v) => cleanDisplayText(v) !== '-').join(', ')
  );
  const vehicle = cleanDisplayText(bill.vehicle_no);
  const dcNo = cleanDisplayText(bill.dc_no);
  const supplierInv = cleanDisplayText(bill.invoice_number);
  const dateStr = formatShortDate(bill?.created_at, formatDatePK);
  const timeStr = typeof formatTimePK === 'function' ? (formatTimePK(bill?.created_at) || '') : '';
  const billType = isPurchaseReturnBill(bill) ? 'PURCHASE RETURN' : 'PURCHASE';

  return `<table class="pi-meta-table">
    <tbody>
      <tr>
        <td class="pi-meta-card" style="width:58%;">
          <table class="pi-meta-inner">
            <tbody>
              <tr>
                <td class="pi-meta-lbl" style="width:74px;">SUPPLIER:</td>
                <td class="pi-meta-val">${esc(supplierName + supplierUrdu)}</td>
              </tr>
              <tr>
                <td class="pi-meta-lbl">PHONE:</td>
                <td class="pi-meta-val-normal">${esc(phone)}</td>
              </tr>
              <tr>
                <td class="pi-meta-lbl">ADDRESS:</td>
                <td class="pi-meta-val-normal">${esc(address)}</td>
              </tr>
              <tr>
                <td class="pi-meta-lbl">VEHICLE:</td>
                <td class="pi-meta-val-normal">${esc(vehicle)}</td>
              </tr>
              <tr>
                <td class="pi-meta-lbl">CREATED BY:</td>
                <td class="pi-meta-val-normal">${esc(createdBy)}</td>
              </tr>
            </tbody>
          </table>
        </td>
        <td class="pi-meta-spacer"></td>
        <td class="pi-meta-card" style="width:42%;">
          <table class="pi-meta-inner">
            <tbody>
              <tr>
                <td class="pi-meta-lbl" style="width:62px;">PUR. NO.:</td>
                <td class="pi-meta-val">#${esc(bill.pur_id ?? '—')}</td>
              </tr>
              <tr>
                <td class="pi-meta-lbl">DATE:</td>
                <td class="pi-meta-val-normal">${esc(dateStr)}${timeStr ? ` · ${esc(timeStr)}` : ''}</td>
              </tr>
              <tr>
                <td class="pi-meta-lbl">INV. NO.:</td>
                <td class="pi-meta-val-normal">${esc(supplierInv)}</td>
              </tr>
              <tr>
                <td class="pi-meta-lbl">DC NO.:</td>
                <td class="pi-meta-val-normal">${esc(dcNo)}</td>
              </tr>
              <tr>
                <td class="pi-meta-lbl">TYPE:</td>
                <td class="pi-meta-val-normal">${esc(billType)}</td>
              </tr>
            </tbody>
          </table>
        </td>
      </tr>
    </tbody>
  </table>`;
}

function renderItemsTableHtml(pageDetails, startIndex, ctx, { showGrandTotal, allDetails }) {
  const { fmtAmt } = ctx;
  let body = pageDetails.map((detail, i) => {
    const sn = startIndex + i + 1;
    const comment = lineComments(detail);
    return `<tr>
      <td class="center" style="font-weight:600;">${sn}</td>
      <td class="pi-product">
        <div>${esc(lineTitle(detail))}</div>
        ${comment ? `<div class="pi-item-sub">${esc(comment)}</div>` : ''}
      </td>
      <td class="center" style="white-space:nowrap;">${esc(lineSize(detail))}</td>
      <td class="center" style="font-weight:600;">${esc(linePcs(detail))}</td>
      <td class="num">${esc(formatQty(detail.qnty))}</td>
      <td class="num">${esc(fmtAmt(lineBaseRate(detail)))}</td>
      <td class="num">${esc(fmtAmt(linePurchaseRate(detail)))}</td>
      <td class="num">${esc(fmtAmt(lineCostRate(detail)))}</td>
      <td class="num" style="font-weight:700;">${esc(fmtAmt(lineAmount(detail)))}</td>
    </tr>`;
  }).join('');

  if (showGrandTotal) {
    const totalPcs = sumDetails(allDetails, (d) => (parseInt(d?.pcs, 10) > 0 ? parseInt(d.pcs, 10) : 0));
    const totalQty = sumDetails(allDetails, (d) => d.qnty);
    const totalAmt = sumDetails(allDetails, lineAmount);
    body += `<tr class="pi-total">
      <td class="center"></td>
      <td colspan="2">Total (${allDetails.length} ${allDetails.length === 1 ? 'item' : 'items'})</td>
      <td class="center">${totalPcs > 0 ? esc(totalPcs) : '—'}</td>
      <td class="num">${esc(formatQty(totalQty))}</td>
      <td class="center">—</td>
      <td class="center">—</td>
      <td class="center">—</td>
      <td class="num">${esc(fmtAmt(totalAmt))}</td>
    </tr>`;
  }

  return `<table class="pi-table">
    <thead>
      <tr>
        <th class="center" style="width:4%;">#</th>
        <th style="width:23%;">Item Name</th>
        <th class="center" style="width:13%;">Size<span class="pi-th-sub">(W × H)</span></th>
        <th class="center" style="width:6%;">Pcs</th>
        <th class="num" style="width:10%;">Qty<span class="pi-th-sub">SqFt</span></th>
        <th class="num" style="width:10%;">Base<span class="pi-th-sub">Rate</span></th>
        <th class="num" style="width:11%;">Purchase<span class="pi-th-sub">Rate</span></th>
        <th class="num" style="width:10%;">Cost<span class="pi-th-sub">Rate</span></th>
        <th class="num" style="width:13%;">Amount</th>
      </tr>
    </thead>
    <tbody>${body}</tbody>
  </table>`;
}

function renderFooterHtml(bill, ctx) {
  const { fmtAmt, getInvoiceNet, getInvoiceRemainingDue, getSupplierBalanceAfterBill } = ctx;
  const subtotal = parseFloat(bill.total_amount || 0);
  const discount = parseFloat(bill.discount || 0);
  const carriage = parseFloat(bill.transport_amount || 0);
  const grandTotal = getInvoiceNet(bill);
  const cashPaid = parseFloat(bill.cash_payment || 0);
  const bankPaid = parseFloat(bill.bank_payment || 0);
  const totalPaid = parseFloat(bill.payment || (cashPaid + bankPaid) || 0);
  const remainingDue = getInvoiceRemainingDue(bill);
  const prevBal = parseFloat(bill.previous_customer_balance ?? bill.customer?.cus_balance ?? 0);
  const totalSupplierDue = getSupplierBalanceAfterBill(bill);
  const bankLabel = bill?.bank_title ? `Bank Paid (${bill.bank_title})` : 'Bank Paid';
  const dueRowCls = remainingDue > 0 ? 'pi-highlight pi-due-row' : 'pi-highlight pi-paid-row';
  const totalBalCls = totalSupplierDue > 0 ? 'pi-highlight pi-due-row' : 'pi-highlight pi-paid-row';

  const leftHtml = `
    <div class="pi-box">
      <table class="pi-sum-table">
        <tbody>
          <tr class="pi-muted"><td>Prev. Balance:</td><td>${esc(fmtAmt(prevBal))}</td></tr>
          <tr><td>Current Bill Due:</td><td>${esc(fmtAmt(remainingDue))}</td></tr>
          <tr class="${totalBalCls}"><td>Total Balance:</td><td>${esc(fmtAmt(totalSupplierDue))}</td></tr>
        </tbody>
      </table>
    </div>
    <div class="pi-sig-block">
      <div class="pi-sig-line">Signature &amp; Stamp _____________________</div>
      <div class="pi-dev-credit">Software Developed by RapidTechPro 0300-4657827</div>
    </div>
  `;

  let paymentRows = '';
  if (cashPaid > 0 && bankPaid > 0) {
    paymentRows = `
      <tr><td>Cash Paid:</td><td>${esc(fmtAmt(cashPaid))}</td></tr>
      <tr><td>${esc(bankLabel)}:</td><td>${esc(fmtAmt(bankPaid))}</td></tr>
    `;
  } else if (bankPaid > 0) {
    paymentRows = `<tr><td>${esc(bankLabel)}:</td><td>${esc(fmtAmt(bankPaid))}</td></tr>`;
  } else {
    paymentRows = `<tr><td>Cash Paid:</td><td>${esc(fmtAmt(cashPaid))}</td></tr>`;
  }

  const rightHtml = `
    <div class="pi-box">
      <table class="pi-sum-table">
        <tbody>
          <tr><td>Subtotal:</td><td>${esc(fmtAmt(subtotal))}</td></tr>
          <tr><td>Discount:</td><td>${discount > 0 ? `-${esc(fmtAmt(discount))}` : '0.00'}</td></tr>
          <tr><td>Carriage Charges:</td><td>${carriage > 0 ? `-${esc(fmtAmt(carriage))}` : '0.00'}</td></tr>
          <tr class="pi-subtotal-row"><td>Grand Total:</td><td>${esc(fmtAmt(grandTotal))}</td></tr>
          ${paymentRows}
          <tr><td>Total Paid:</td><td>${esc(fmtAmt(totalPaid))}</td></tr>
          <tr class="${dueRowCls}"><td>Remaining Due:</td><td>${esc(fmtAmt(remainingDue))}</td></tr>
        </tbody>
      </table>
    </div>
  `;

  return `<table class="pi-footer-table pi-footer">
    <tbody>
      <tr>
        <td class="pi-footer-left">${leftHtml}</td>
        <td class="pi-footer-right">${rightHtml}</td>
      </tr>
    </tbody>
  </table>`;
}

export function removePurchasePrintMount() {
  document.getElementById(PURCHASE_PRINT_MOUNT_ID)?.remove();
}

export function mountPurchasePrintHtml(html) {
  removePurchasePrintMount();
  const mount = document.createElement('div');
  mount.id = PURCHASE_PRINT_MOUNT_ID;
  mount.innerHTML = html;
  document.body.appendChild(mount);
  return mount;
}

export function buildPurchaseA4PrintHtml(bill, ctx) {
  if (!bill) return '';
  const allDetails = bill.purchase_details || [];
  const pages = chunkPurchaseDetails(allDetails).filter((p) => p.length > 0);
  const totalPages = pages.length;
  const parts = [`<style>${PURCHASE_A4_PRINT_CSS}</style><div class="purchase-a4-root">`];

  pages.forEach((pageDetails, pageIdx) => {
    const isFirst = pageIdx === 0;
    const isLast = pageIdx === totalPages - 1;
    const startIndex = purchaseDetailStartIndexForPage(pageIdx, pages);
    const pageClass = pageIdx > 0 ? 'purchase-a4-page purchase-a4-page--continued' : 'purchase-a4-page';
    parts.push(`<div class="${pageClass}">`);
    parts.push(isFirst ? renderFullHeaderHtml(bill, ctx) : renderMiniHeaderHtml(bill, pageIdx + 1, totalPages));
    if (isFirst) parts.push(renderMetaHtml(bill, ctx));
    parts.push(renderItemsTableHtml(pageDetails, startIndex, ctx, {
      showGrandTotal: isLast,
      allDetails,
    }));
    if (isLast) {
      parts.push(renderFooterHtml(bill, ctx));
    }
    parts.push('</div>');
  });

  parts.push('</div>');
  return parts.join('');
}

export function purchaseInvoicePdfFileName(bill) {
  const id = bill?.pur_id ?? 'invoice';
  const date = bill?.created_at
    ? String(bill.created_at).slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  return `Purchase-Invoice-${id}-${date}.pdf`;
}

/** Multi-page PDF — one jsPDF page per `.purchase-a4-page` (same HTML as print). */
export async function downloadPurchaseInvoicePdf(bill, ctx) {
  if (!bill) throw new Error('No purchase invoice to download');

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await Promise.race([
      document.fonts.ready,
      new Promise((r) => setTimeout(r, 300)),
    ]);
  }

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = [
    'position:fixed',
    'left:-10000px',
    'top:0',
    `width:${PURCHASE_INVOICE_PAGE_WIDTH_MM}mm`,
    'box-sizing:border-box',
    'padding:0.5cm 0.8cm',
    'background:#fff',
    'z-index:-1',
    'pointer-events:none',
  ].join(';');
  host.innerHTML = buildPurchaseA4PrintHtml(bill, ctx);
  document.body.appendChild(host);

  try {
    await new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
    await new Promise((r) => setTimeout(r, 120));

    const pages = [...host.querySelectorAll('.purchase-a4-page')].filter((el) => {
      if (el.offsetHeight < 48) return false;
      const dataRows = el.querySelectorAll('.pi-table tbody tr:not(.pi-total)');
      return dataRows.length > 0;
    });
    if (!pages.length) throw new Error('Invoice pages not found');

    const html2canvas = (await import('html2canvas')).default;
    const jsPDF = (await import('jspdf')).default;
    const doc = new jsPDF({
      unit: 'mm',
      format: PURCHASE_INVOICE_PAGE_FORMAT,
      orientation: 'portrait',
    });
    const pageW = PURCHASE_INVOICE_PAGE_WIDTH_MM;
    const pageH = PURCHASE_INVOICE_PAGE_HEIGHT_MM;

    let pdfPagesAdded = 0;
    for (let i = 0; i < pages.length; i += 1) {
      const pageEl = pages[i];
      const canvas = await html2canvas(pageEl, {
        scale: 2,
        backgroundColor: '#ffffff',
        logging: false,
        useCORS: true,
        scrollX: 0,
        scrollY: 0,
        width: pageEl.scrollWidth,
        height: pageEl.scrollHeight,
        windowWidth: pageEl.scrollWidth,
        windowHeight: pageEl.scrollHeight,
      });

      if (canvas.height < 20 || canvas.width < 20) continue;

      if (pdfPagesAdded > 0) doc.addPage();

      const imgData = canvas.toDataURL('image/png');
      let renderW = pageW;
      let renderH = (canvas.height * renderW) / canvas.width;
      if (renderH > pageH) {
        renderH = pageH;
        renderW = (canvas.width * renderH) / canvas.height;
      }
      const x = (pageW - renderW) / 2;
      doc.addImage(imgData, 'PNG', x, 0, renderW, renderH);
      pdfPagesAdded += 1;
    }

    if (pdfPagesAdded === 0) throw new Error('PDF had no printable pages');

    doc.save(purchaseInvoicePdfFileName(bill));
  } finally {
    host.remove();
  }
}

function ItemsTable({ pageDetails, startIndex, ctx, showGrandTotal, allDetails }) {
  const { fmtAmt } = ctx;
  const totalPcs = sumDetails(allDetails, (d) => (parseInt(d?.pcs, 10) > 0 ? parseInt(d.pcs, 10) : 0));
  const totalQty = sumDetails(allDetails, (d) => d.qnty);
  const totalAmt = sumDetails(allDetails, lineAmount);

  return (
    <table className="pi-table">
      <thead>
        <tr>
          <th className="center" style={{ width: '4%' }}>#</th>
          <th style={{ width: '23%' }}>Item Name</th>
          <th className="center" style={{ width: '13%' }}>Size<span className="pi-th-sub">(W × H)</span></th>
          <th className="center" style={{ width: '6%' }}>Pcs</th>
          <th className="num" style={{ width: '10%' }}>Qty<span className="pi-th-sub">SqFt</span></th>
          <th className="num" style={{ width: '10%' }}>Base<span className="pi-th-sub">Rate</span></th>
          <th className="num" style={{ width: '11%' }}>Purchase<span className="pi-th-sub">Rate</span></th>
          <th className="num" style={{ width: '10%' }}>Cost<span className="pi-th-sub">Rate</span></th>
          <th className="num" style={{ width: '13%' }}>Amount</th>
        </tr>
      </thead>
      <tbody>
        {pageDetails.map((detail, i) => {
          const comment = lineComments(detail);
          return (
            <tr key={detail.pur_detail_id || `${startIndex}-${i}`}>
              <td className="center" style={{ fontWeight: 600 }}>{startIndex + i + 1}</td>
              <td className="pi-product">
                <div>{lineTitle(detail)}</div>
                {comment ? <div className="pi-item-sub">{comment}</div> : null}
              </td>
              <td className="center" style={{ whiteSpace: 'nowrap' }}>{lineSize(detail)}</td>
              <td className="center" style={{ fontWeight: 600 }}>{linePcs(detail)}</td>
              <td className="num">{formatQty(detail.qnty)}</td>
              <td className="num">{fmtAmt(lineBaseRate(detail))}</td>
              <td className="num">{fmtAmt(linePurchaseRate(detail))}</td>
              <td className="num">{fmtAmt(lineCostRate(detail))}</td>
              <td className="num" style={{ fontWeight: 700 }}>{fmtAmt(lineAmount(detail))}</td>
            </tr>
          );
        })}
        {showGrandTotal && (
          <tr className="pi-total">
            <td className="center" />
            <td colSpan={2}>Total ({allDetails.length} {allDetails.length === 1 ? 'item' : 'items'})</td>
            <td className="center">{totalPcs > 0 ? totalPcs : '—'}</td>
            <td className="num">{formatQty(totalQty)}</td>
            <td className="center">—</td>
            <td className="center">—</td>
            <td className="center">—</td>
            <td className="num">{fmtAmt(totalAmt)}</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

function FooterSection({ bill, ctx }) {
  const { fmtAmt, getInvoiceNet, getInvoiceRemainingDue, getSupplierBalanceAfterBill } = ctx;
  const subtotal = parseFloat(bill.total_amount || 0);
  const discount = parseFloat(bill.discount || 0);
  const carriage = parseFloat(bill.transport_amount || 0);
  const grandTotal = getInvoiceNet(bill);
  const cashPaid = parseFloat(bill.cash_payment || 0);
  const bankPaid = parseFloat(bill.bank_payment || 0);
  const totalPaid = parseFloat(bill.payment || (cashPaid + bankPaid) || 0);
  const remainingDue = getInvoiceRemainingDue(bill);
  const prevBal = parseFloat(bill.previous_customer_balance ?? bill.customer?.cus_balance ?? 0);
  const totalSupplierDue = getSupplierBalanceAfterBill(bill);
  const bankLabel = bill?.bank_title ? `Bank Paid (${bill.bank_title})` : 'Bank Paid';
  const dueRowCls = remainingDue > 0 ? 'pi-highlight pi-due-row' : 'pi-highlight pi-paid-row';
  const totalBalCls = totalSupplierDue > 0 ? 'pi-highlight pi-due-row' : 'pi-highlight pi-paid-row';

  return (
    <table className="pi-footer-table pi-footer">
      <tbody>
        <tr>
          <td className="pi-footer-left">
            <div className="pi-box">
              <table className="pi-sum-table">
                <tbody>
                  <tr className="pi-muted">
                    <td>Prev. Balance:</td>
                    <td>{fmtAmt(prevBal)}</td>
                  </tr>
                  <tr>
                    <td>Current Bill Due:</td>
                    <td>{fmtAmt(remainingDue)}</td>
                  </tr>
                  <tr className={totalBalCls}>
                    <td>Total Balance:</td>
                    <td>{fmtAmt(totalSupplierDue)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="pi-sig-block">
              <div className="pi-sig-line">Signature &amp; Stamp _____________________</div>
              <div className="pi-dev-credit">Software Developed by RapidTechPro 0300-4657827</div>
            </div>
          </td>
          <td className="pi-footer-right">
            <div className="pi-box">
              <table className="pi-sum-table">
                <tbody>
                  <tr>
                    <td>Subtotal:</td>
                    <td>{fmtAmt(subtotal)}</td>
                  </tr>
                  <tr>
                    <td>Discount:</td>
                    <td>{discount > 0 ? `-${fmtAmt(discount)}` : '0.00'}</td>
                  </tr>
                  <tr>
                    <td>Carriage Charges:</td>
                    <td>{carriage > 0 ? `-${fmtAmt(carriage)}` : '0.00'}</td>
                  </tr>
                  <tr className="pi-subtotal-row">
                    <td>Grand Total:</td>
                    <td>{fmtAmt(grandTotal)}</td>
                  </tr>
                  {cashPaid > 0 && bankPaid > 0 ? (
                    <>
                      <tr>
                        <td>Cash Paid:</td>
                        <td>{fmtAmt(cashPaid)}</td>
                      </tr>
                      <tr>
                        <td>{bankLabel}:</td>
                        <td>{fmtAmt(bankPaid)}</td>
                      </tr>
                    </>
                  ) : bankPaid > 0 ? (
                    <tr>
                      <td>{bankLabel}:</td>
                      <td>{fmtAmt(bankPaid)}</td>
                    </tr>
                  ) : (
                    <tr>
                      <td>Cash Paid:</td>
                      <td>{fmtAmt(cashPaid)}</td>
                    </tr>
                  )}
                  <tr>
                    <td>Total Paid:</td>
                    <td>{fmtAmt(totalPaid)}</td>
                  </tr>
                  <tr className={dueRowCls}>
                    <td>Remaining Due:</td>
                    <td>{fmtAmt(remainingDue)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

export function PurchaseInvoiceA4Document({ bill, ctx }) {
  const pages = useMemo(
    () => chunkPurchaseDetails(bill?.purchase_details).filter((p) => p.length > 0),
    [bill?.purchase_details]
  );
  if (!bill) return null;
  const allDetails = bill.purchase_details || [];
  const totalPages = pages.length;
  const createdBy = typeof ctx.createdByFor === 'function' ? ctx.createdByFor(bill) : '-';
  const phoneLine = (ctx.phoneLine || `Ph: ${(COMPANY.phones || ['0302-2133218', '0347-7743218']).join(', ')}`).replace('Ph:- ', 'Ph: ');
  const isReturn = isPurchaseReturnBill(bill);
  const supplierName = bill.customer?.cus_name || 'N/A';
  const supplierUrdu = bill.customer?.name_urdu ? ` (${bill.customer.name_urdu})` : '';
  const supplierPhone = cleanDisplayText(bill.customer?.cus_phone_no || bill.customer?.phone);
  const supplierAddress = cleanDisplayText(
    [bill.customer?.cus_address, bill.customer?.city?.city_name].filter((v) => cleanDisplayText(v) !== '-').join(', ')
  );
  const vehicle = cleanDisplayText(bill.vehicle_no);
  const dcNo = cleanDisplayText(bill.dc_no);
  const supplierInv = cleanDisplayText(bill.invoice_number);
  const dateStr = formatShortDate(bill?.created_at, ctx.formatDatePK);
  const timeStr = typeof ctx.formatTimePK === 'function' ? (ctx.formatTimePK(bill?.created_at) || '') : '';

  return (
    <>
      <style>{PURCHASE_A4_PRINT_CSS}</style>
      <div className="purchase-a4-root" data-commercial-invoice-receipt="true" data-copy-type="OFFICE">
        {pages.map((pageDetails, pageIdx) => {
          if (!pageDetails.length) return null;
          const isFirst = pageIdx === 0;
          const isLast = pageIdx === totalPages - 1;
          const startIndex = purchaseDetailStartIndexForPage(pageIdx, pages);
          return (
            <div
              key={`pi-page-${pageIdx}`}
              className={pageIdx > 0 ? 'purchase-a4-page purchase-a4-page--continued' : 'purchase-a4-page'}
            >
              {isFirst ? (
                <>
                  <table className="pi-header-table">
                    <tbody>
                      <tr>
                        <td>
                          <table className="pi-brand-table">
                            <tbody>
                              <tr>
                                <td style={{ verticalAlign: 'middle' }}>
                                  <img src="/zain-logo.png" alt="Zain Traders" className="pi-logo" />
                                </td>
                                <td style={{ verticalAlign: 'top' }}>
                                  <div className="pi-company-name">ZAIN TRADERS</div>
                                  <div className="pi-company-city">Mandi Bahauddin</div>
                                  <div className="pi-company-addr">Phalia Road , Near Aljannat Petrol pump M.B.Din.</div>
                                  <div className="pi-company-phone">{phoneLine}</div>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div className="pi-doc-title">{isReturn ? 'Purchase Return' : 'Purchase Invoice'}</div>
                          <div>
                            <span className={isReturn ? 'pi-copy-badge pi-copy-badge--return' : 'pi-copy-badge'}>
                              {isReturn ? 'RETURN COPY' : 'PURCHASE COPY'}
                            </span>
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <div className="pi-divider" />
                </>
              ) : (
                <div className="pi-header-mini">
                  <span>ZAIN TRADERS — {isReturn ? 'PURCHASE RETURN' : 'PURCHASE INVOICE'} #{bill.pur_id}</span>
                  <span className="pi-page-no">Page {pageIdx + 1} of {totalPages}</span>
                </div>
              )}

              {isFirst && (
                <table className="pi-meta-table">
                  <tbody>
                    <tr>
                      <td className="pi-meta-card" style={{ width: '58%' }}>
                        <table className="pi-meta-inner">
                          <tbody>
                            <tr>
                              <td className="pi-meta-lbl" style={{ width: '74px' }}>SUPPLIER:</td>
                              <td className="pi-meta-val">{supplierName}{supplierUrdu}</td>
                            </tr>
                            <tr>
                              <td className="pi-meta-lbl">PHONE:</td>
                              <td className="pi-meta-val-normal">{supplierPhone}</td>
                            </tr>
                            <tr>
                              <td className="pi-meta-lbl">ADDRESS:</td>
                              <td className="pi-meta-val-normal">{supplierAddress}</td>
                            </tr>
                            <tr>
                              <td className="pi-meta-lbl">VEHICLE:</td>
                              <td className="pi-meta-val-normal">{vehicle}</td>
                            </tr>
                            <tr>
                              <td className="pi-meta-lbl">CREATED BY:</td>
                              <td className="pi-meta-val-normal">{createdBy}</td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                      <td className="pi-meta-spacer" />
                      <td className="pi-meta-card" style={{ width: '42%' }}>
                        <table className="pi-meta-inner">
                          <tbody>
                            <tr>
                              <td className="pi-meta-lbl" style={{ width: '62px' }}>PUR. NO.:</td>
                              <td className="pi-meta-val">#{bill.pur_id ?? '—'}</td>
                            </tr>
                            <tr>
                              <td className="pi-meta-lbl">DATE:</td>
                              <td className="pi-meta-val-normal">{dateStr}{timeStr ? ` · ${timeStr}` : ''}</td>
                            </tr>
                            <tr>
                              <td className="pi-meta-lbl">INV. NO.:</td>
                              <td className="pi-meta-val-normal">{supplierInv}</td>
                            </tr>
                            <tr>
                              <td className="pi-meta-lbl">DC NO.:</td>
                              <td className="pi-meta-val-normal">{dcNo}</td>
                            </tr>
                            <tr>
                              <td className="pi-meta-lbl">TYPE:</td>
                              <td className="pi-meta-val-normal">{isReturn ? 'PURCHASE RETURN' : 'PURCHASE'}</td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  </tbody>
                </table>
              )}

              <ItemsTable
                pageDetails={pageDetails}
                startIndex={startIndex}
                ctx={ctx}
                showGrandTotal={isLast}
                allDetails={allDetails}
              />
              {isLast ? <FooterSection bill={bill} ctx={ctx} /> : null}
            </div>
          );
        })}
      </div>
    </>
  );
}

const LEDGER_NON_PURCHASE_BILL_PREFIX = /^(PAY|PR|SR|JRN|EXP|REB)-/i;
const PURCHASE_LEDGER_BILL_PREFIX = /^(?:PUR|PURCHASE|INC|incity)-(\d+)$/i;

/** Resolve internal purchase id (pur_id) from a finance/supplier ledger row. */
export function resolvePurchasePurIdFromLedgerEntry(entry) {
  if (!entry) return null;
  const ref = String(entry.bill_no || '').trim();
  const details = String(entry.details || '');

  const fromDetails = details.match(/Purchase\s*#\s*(\d+)/i);
  if (fromDetails) {
    const n = parseInt(fromDetails[1], 10);
    if (Number.isFinite(n) && n > 0) return n;
  }

  if (ref) {
    const prefixed = ref.match(PURCHASE_LEDGER_BILL_PREFIX);
    if (prefixed) {
      const n = parseInt(prefixed[1], 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
    if (/^\d+$/.test(ref)) {
      const n = parseInt(ref, 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }

  return null;
}

/** True when the ledger row should open the purchase invoice viewer (not sale/payment/etc.). */
export function ledgerEntryOpensPurchaseInvoice(entry) {
  if (!entry?.bill_no) return false;
  const ref = String(entry.bill_no).trim();
  if (!ref || LEDGER_NON_PURCHASE_BILL_PREFIX.test(ref)) return false;

  const details = String(entry.details || '').toLowerCase();
  const ledgerType = String(entry.ledger_type || '').toLowerCase();
  const trnxType = String(entry.trnx_type || '').toUpperCase();

  if (ledgerType === 'purchase return' || details.includes('purchase return')) return false;

  if (trnxType === 'PURCHASE') return true;
  if (ledgerType === 'purchase') return true;
  if (PURCHASE_LEDGER_BILL_PREFIX.test(ref)) return true;

  const purchaseHint =
    details.includes('purchase #') ||
    details.includes('purchase invoice') ||
    details.includes('purchase from') ||
    details.includes('purchase update') ||
    details.includes('out delivery - purchase') ||
    details.includes('out labour - purchase') ||
    details.includes('incity charges payment') ||
    details.includes('cargo/out charges') ||
    /cash payment for purchase/i.test(entry.details || '') ||
    /bank payment for purchase/i.test(entry.details || '');

  return purchaseHint && resolvePurchasePurIdFromLedgerEntry(entry) != null;
}
