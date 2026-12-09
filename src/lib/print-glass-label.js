'use client';

import QRCode from 'qrcode';
import { COMPANY } from './brand-theme.js';
import { formatCustomerPhoneDisplay, formatWhatsAppPhone } from './whatsapp-local.js';

/**
 * Format a numeric dimension cleanly without trailing zeros (e.g. 12.00 -> "12", 12.50 -> "12.5")
 */
function fmtLabelDim(val) {
  if (val === undefined || val === null || val === '') return '';
  const n = parseFloat(val);
  if (isNaN(n)) return String(val).trim();
  if (n % 1 === 0) return n.toString();
  return parseFloat(n.toFixed(3)).toString();
}

/**
 * Normalize either a parsed CommercialInvoiceReceipt line item OR a raw DB sale_detail
 * into clean sticker fields: serialNo, itemName, actualSize, pcs, jobDesc.
 */
export function normalizeGlassLabelItem(item, index = 0) {
  if (!item) {
    return {
      serialNo: index + 1,
      itemName: 'Glass Item',
      actualSize: 'Standard',
      pcs: 1,
      jobDesc: '',
    };
  }

  const sizeStr = String(item.size || '').trim();

  // 1. Serial Number
  let serialNo = null;
  if (item.serialNo != null && String(item.serialNo).trim() !== '') {
    serialNo = String(item.serialNo).trim();
  } else if (item.serial_no != null && String(item.serial_no).trim() !== '') {
    serialNo = String(item.serial_no).trim();
  } else if (item.srNo != null && String(item.srNo).trim() !== '') {
    serialNo = String(item.srNo).trim();
  } else if (item.vehicle_no != null && String(item.vehicle_no).trim() !== '') {
    serialNo = String(item.vehicle_no).trim();
  } else if (sizeStr) {
    const sMatch = sizeStr.match(/\[(?:S#|Sr#?):\s*([^\]]+)\]/i);
    if (sMatch) serialNo = sMatch[1].trim();
  }
  if (!serialNo) {
    serialNo = (item.index != null && String(item.index).trim() !== '')
      ? String(item.index).trim()
      : String(index + 1);
  }

  // 2. Item / Product Name (including General product handling)
  let itemName = item.itemName || item.item_name || item.product?.pro_title || item.pro_title || item.title || 'Glass Item';
  const genMatch = sizeStr.match(/^(?:General:\s*|\[General:\s*)([^\]\n]+)\]?/i);
  if (genMatch) {
    const rawGen = genMatch[1].trim();
    itemName = rawGen.includes(' - ') ? rawGen.split(' - ')[0].trim() : rawGen;
  } else if ((itemName === 'General Product' || itemName === 'General Item') && item.comments) {
    itemName = item.comments;
  }

  // 3. Actual / Entered Size (W" × H") — NEVER dump raw metadata string
  let actualWidth = item.actualWidth !== undefined && item.actualWidth !== null && item.actualWidth !== ''
    ? item.actualWidth
    : (item.width_in !== undefined && item.width_in !== null && item.width_in !== '' ? item.width_in : '');
  let actualHeight = item.actualHeight !== undefined && item.actualHeight !== null && item.actualHeight !== ''
    ? item.actualHeight
    : (item.height_in !== undefined && item.height_in !== null && item.height_in !== '' ? item.height_in : '');

  if ((!actualWidth || !actualHeight) && sizeStr) {
    const preMatch = sizeStr.split(/\(Avail|\[/i)[0];
    const dimMatch = preMatch.match(/(\d+(?:\.\d+)?)\s*["']?\s*[×x*X]\s*(\d+(?:\.\d+)?)/);
    if (dimMatch) {
      if (!actualWidth) actualWidth = dimMatch[1];
      if (!actualHeight) actualHeight = dimMatch[2];
    }
  }

  // Fallback to (Avail: W × H) if entered size wasn't present
  if ((!actualWidth || !actualHeight) && sizeStr) {
    const availMatch = sizeStr.match(/\(Avail:\s*(\d+(?:\.\d+)?)\s*["']?\s*[×x*X]\s*(\d+(?:\.\d+)?)\s*["']?\)/i);
    if (availMatch) {
      if (!actualWidth) actualWidth = availMatch[1];
      if (!actualHeight) actualHeight = availMatch[2];
    }
  }

  const hasDimensions = Boolean(actualWidth || actualHeight);
  let actualSize = '';
  if (item.actualSize && !String(item.actualSize).includes('(Avail:') && !String(item.actualSize).includes('[S#:')) {
    actualSize = String(item.actualSize).trim();
  } else if (actualWidth && actualHeight) {
    actualSize = `${fmtLabelDim(actualWidth)}" × ${fmtLabelDim(actualHeight)}"`;
  } else if (actualWidth || actualHeight) {
    actualSize = `${fmtLabelDim(actualWidth || actualHeight)}"`;
  } else {
    actualSize = 'Standard';
  }

  // 4. Pieces (Pcs) — parse [N pcs] from size string for raw DB sale_details
  let pcs = null;
  if (item.pcs !== undefined && item.pcs !== null && item.pcs !== '') {
    pcs = parseInt(item.pcs, 10);
  } else if (item.pieces !== undefined && item.pieces !== null && item.pieces !== '') {
    pcs = parseInt(item.pieces, 10);
  } else if (item.qnty_pcs !== undefined && item.qnty_pcs !== null && item.qnty_pcs !== '') {
    pcs = parseInt(item.qnty_pcs, 10);
  } else if (sizeStr) {
    const pcsMatch = sizeStr.match(/\[(\d+)\s*pcs\]/i);
    if (pcsMatch) {
      pcs = parseInt(pcsMatch[1], 10);
    }
  }

  if (!Number.isFinite(pcs) || pcs < 1) {
    // Only use qnty/quantity as piece count when item has NO glass dimensions (e.g. non-glass/hardware item)
    const rawQty = parseFloat(item.qty ?? item.quantity ?? item.qnty ?? 1);
    if (!hasDimensions && Number.isFinite(rawQty) && rawQty >= 1 && Math.abs(rawQty - Math.round(rawQty)) < 0.001) {
      pcs = Math.round(rawQty);
    } else {
      pcs = 1;
    }
  }
  pcs = Math.max(1, pcs);

  const jobDesc = (item.jobDesc && item.jobDesc !== '-')
    ? item.jobDesc
    : (item.job_description || item.job_desc || item.comments || '');

  // 5. Extract Ad-Ons names ONLY (no prices) from parsed arrays or raw size string
  const cleanAddonName = (raw) => {
    if (!raw) return '';
    return String(raw)
      .replace(/\s*[@:]\s*[0-9]+(?:\.[0-9]+)?\s*$/i, '')
      .replace(/\s*\((?:Rs\.?\s*|Rate:\s*)?[0-9]+(?:\.[0-9]+)?\)\s*$/i, '')
      .trim();
  };

  const addonNames = [];
  const pushAddon = (name) => {
    const cleaned = cleanAddonName(name);
    if (cleaned && !addonNames.some((n) => n.toLowerCase() === cleaned.toLowerCase())) {
      addonNames.push(cleaned);
    }
  };

  const rawAddonArr =
    (Array.isArray(item.addons) && item.addons.length > 0 ? item.addons : null) ||
    (Array.isArray(item.selected_addons) && item.selected_addons.length > 0 ? item.selected_addons : null) ||
    [];

  for (const a of rawAddonArr) {
    if (typeof a === 'string') pushAddon(a);
    else if (a && typeof a === 'object') pushAddon(a.name || a.addon?.name || '');
  }

  if (addonNames.length === 0 && sizeStr) {
    const addonMatch = sizeStr.match(/[\[\(](?:Ad-?Ons?|Addons?):\s*([^\]\)]+)[\]\)]/i);
    if (addonMatch) {
      addonMatch[1]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((tok) => pushAddon(tok));
    }
  }

  const addonsText = addonNames.join(', ');

  return {
    serialNo,
    itemName,
    actualSize,
    pcs,
    jobDesc,
    addons: addonNames,
    addonsText,
  };
}

/**
 * Generate a clean WhatsApp chat URL without default message text.
 * Short URL produces a low-density, large-module QR code that cameras scan effortlessly.
 */
export function getWhatsAppTargetUrl() {
  const storePhone = '923022133218';
  return `https://wa.me/${storePhone}`;
}

/**
 * Pre-generate high-contrast, crisp QR code base64 Data URL with proper quiet zone
 */
export async function generateWhatsAppQrCode(url) {
  try {
    return await QRCode.toDataURL(url, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    });
  } catch (err) {
    console.error('Failed to generate WhatsApp QR code:', err);
    return '';
  }
}

/**
 * Build HTML for one 50mm x 50mm (2" x 2") thermal sticker.
 * Uses a plain block outer wrapper (.glass-sticker-page) for reliable Chromium page breaks
 * and an inner flex card strictly smaller than 50mm x 50mm so multi-label batches never
 * overflow horizontally (clipping right logo/Pcs) or vertically (bleeding next QR).
 */
export function buildGlassStickerHtml({
  bill,
  item,
  index = 0,
  pieceLabel = null, // e.g. "Pcs: 1" or "Pcs: 1/5"
  qrCodeDataUrl = '',
}) {
  const companyNameUr = COMPANY.nameUr || 'زین ٹریڈرز منڈی بہاؤالدین';
  const customerName = bill?.customer?.cus_name || bill?.cus_name || bill?.customer_name || 'Customer';
  const billNo = bill?.sale_id || bill?.bill_number || bill?.inv_no || '—';

  const norm = normalizeGlassLabelItem(item, index);
  const srNo = norm.serialNo;
  const itemName = norm.itemName;
  const addonsText = norm.addonsText;
  const actualSize = norm.actualSize;
  const pcsText = pieceLabel || `Pcs: ${norm.pcs}`;
  const logoSrc = typeof window !== 'undefined' && window.location?.origin
    ? `${window.location.origin}/zain-logo.png`
    : '/zain-logo.png';

  return `
    <div class="glass-sticker-page">
      <div class="glass-sticker-card" style="
        width: 45mm;
        height: 45.5mm;
        max-width: 45mm;
        max-height: 45.5mm;
        box-sizing: border-box;
        padding: 1.2mm 1.4mm;
        margin: 0;
        background: #ffffff;
        color: #000000;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        overflow: hidden;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      ">
        <!-- Line 1: Top Header (Crisp QR Left, Urdu Brand Center, Logo Right) -->
        <div style="
          display: flex;
          align-items: center;
          justify-content: space-between;
          border-bottom: 1.5px solid #000000;
          padding-bottom: 2px;
          gap: 3px;
          width: 100%;
          overflow: hidden;
        ">
          <!-- Left: WhatsApp QR Code (clean wa.me/923022133218) -->
          <div style="display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
            ${qrCodeDataUrl ? `<img src="${qrCodeDataUrl}" alt="QR" style="width: 38px; height: 38px; display: block; image-rendering: pixelated; image-rendering: crisp-edges;" />` : '<div style="width: 38px; height: 38px;"></div>'}
          </div>

          <!-- Center: Company Name in Urdu -->
          <div style="
            font-family: 'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', 'Urdu Typesetting', serif;
            font-size: 10px;
            font-weight: 900;
            direction: rtl;
            text-align: center;
            color: #000000;
            line-height: 1.2;
            letter-spacing: -0.2px;
            flex: 1;
            min-width: 0;
            overflow: hidden;
          ">
            ${escapeHtml(companyNameUr)}
          </div>

          <!-- Right: Zain Traders Brand Logo -->
          <img
            src="${logoSrc}"
            alt="Zain Traders"
            style="
              width: 22px;
              height: 22px;
              object-fit: contain;
              flex-shrink: 0;
              display: block;
            "
          />
        </div>

        <!-- Line 2: Serial Number, Product Name, and Ad-Ons (without prices) -->
        <div style="display: flex; flex-direction: column; min-width: 0; padding-top: 1px; overflow: hidden;">
          <span style="
            color: #000000;
            font-weight: 900;
            font-size: 11.5px;
            line-height: 1.1;
          ">
            #${srNo}
          </span>
          <span style="
            font-weight: 800;
            font-size: 11px;
            color: #000000;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            line-height: 1.15;
            letter-spacing: -0.2px;
            margin-top: 1px;
          ">
            ${escapeHtml(itemName)}
          </span>
          ${addonsText ? `
          <span style="
            font-weight: 700;
            font-size: 8.5px;
            color: #1e293b;
            line-height: 1.15;
            margin-top: 1px;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
          ">
            ${escapeHtml(addonsText)}
          </span>
          ` : ''}
        </div>

        <!-- Line 3: Entered Size (Width x Height) & Number of Pcs -->
        <div style="
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 3px;
          background: #f8fafc;
          padding: 2px 4px;
          border-radius: 3px;
          border: 1px solid #cbd5e1;
          width: 100%;
          overflow: hidden;
        ">
          <div style="display: flex; align-items: baseline; gap: 2px; min-width: 0; overflow: hidden;">
            <span style="font-size: 7.5px; font-weight: 800; color: #475569; text-transform: uppercase; flex-shrink: 0;">Size:</span>
            <span style="font-size: 10.5px; font-weight: 900; color: #000000; letter-spacing: -0.3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(actualSize)}</span>
          </div>
          <div style="display: flex; align-items: baseline; flex-shrink: 0;">
            <span style="font-size: 10.5px; font-weight: 900; color: #000000; white-space: nowrap;">${escapeHtml(pcsText)}</span>
          </div>
        </div>

        <!-- Line 4: Customer Name & Inv # -->
        <div style="
          display: flex;
          flex-direction: column;
          justify-content: center;
          border-top: 1.5px solid #000000;
          padding-top: 2px;
          text-align: left;
          min-width: 0;
          overflow: hidden;
        ">
          <div style="
            font-size: 10px;
            font-weight: 700;
            color: #000000;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            line-height: 1.2;
          ">
            ${escapeHtml(customerName)}
          </div>
          <div style="
            font-size: 9px;
            font-weight: 700;
            color: #334155;
            line-height: 1.2;
            margin-top: 1px;
          ">
            Inv #${escapeHtml(String(billNo))}
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * Direct print single line item label (no modal/popup)
 */
export async function printDirectSingleItemLabel({
  bill,
  item,
  index = 0,
  pieceMode = 'per-piece',
}) {
  if (!bill || !item) return false;

  const norm = normalizeGlassLabelItem(item, index);
  const waUrl = getWhatsAppTargetUrl(bill?.customer || bill, bill, item);
  const qrCodeDataUrl = await generateWhatsAppQrCode(waUrl);

  const pcs = norm.pcs;
  let html = '';

  if (pieceMode === 'per-piece' && pcs > 1) {
    for (let p = 1; p <= pcs; p++) {
      html += buildGlassStickerHtml({
        bill,
        item,
        index,
        pieceLabel: `Pcs: ${p}/${pcs}`,
        qrCodeDataUrl,
      });
    }
  } else {
    html += buildGlassStickerHtml({
      bill,
      item,
      index,
      pieceLabel: `Pcs: ${pcs}`,
      qrCodeDataUrl,
    });
  }

  return printGlassStickers({
    stickersHtml: html,
    title: `Label-${bill.sale_id || ''}-${norm.itemName || 'item'}`,
  });
}

/**
 * Direct print all labels for a bill (no modal/popup)
 * Prints total stickers = sum of (each product row's pcs).
 */
export async function printDirectBillLabels({
  bill,
  items = null,
  pieceMode = 'per-piece',
}) {
  if (!bill) return false;

  const rawDetails = Array.isArray(items)
    ? items
    : Array.isArray(bill.sale_details)
      ? bill.sale_details
      : Array.isArray(bill.productTableData)
        ? bill.productTableData
        : [];

  if (rawDetails.length === 0) {
    alert('No items found in this bill to print labels.');
    return false;
  }

  const waUrl = getWhatsAppTargetUrl();
  const qrCodeDataUrl = await generateWhatsAppQrCode(waUrl);
  let combinedHtml = '';

  for (let i = 0; i < rawDetails.length; i++) {
    const item = rawDetails[i];
    const norm = normalizeGlassLabelItem(item, i);
    const pcs = norm.pcs;

    if (pieceMode === 'per-piece' && pcs > 1) {
      for (let p = 1; p <= pcs; p++) {
        combinedHtml += buildGlassStickerHtml({
          bill,
          item,
          index: i,
          pieceLabel: `Pcs: ${p}/${pcs}`,
          qrCodeDataUrl,
        });
      }
    } else {
      combinedHtml += buildGlassStickerHtml({
        bill,
        item,
        index: i,
        pieceLabel: `Pcs: ${pcs}`,
        qrCodeDataUrl,
      });
    }
  }

  return printGlassStickers({
    stickersHtml: combinedHtml,
    title: `Labels-Bill-${bill.sale_id || bill.inv_no || 'all'}`,
  });
}

/**
 * Print stickers via isolated invisible iframe for exact 2in x 2in label printers
 */
export function printGlassStickers({ stickersHtml, title = 'Glass Labels 2x2' }) {
  if (!stickersHtml || !stickersHtml.trim()) {
    console.error('No stickers content to print');
    return false;
  }

  let iframe = document.getElementById('glass-label-print-iframe');
  if (!iframe) {
    iframe = document.createElement('iframe');
    iframe.id = 'glass-label-print-iframe';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.zIndex = '-9999';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);
  }

  const iframeDoc = iframe.contentWindow.document;
  iframeDoc.open();
  iframeDoc.write(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    * {
      box-sizing: border-box !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    @page {
      size: 50mm 50mm;
      margin: 0 !important;
    }
    html, body {
      width: 50mm !important;
      height: auto !important;
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      color: #000000 !important;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif !important;
      overflow: visible !important;
    }
    .no-print {
      display: none !important;
    }
    /* Plain block wrapper (NOT flex) so Chromium strictly honors page-break-after per sticker */
    .glass-sticker-page {
      display: block !important;
      width: 50mm !important;
      height: 48.5mm !important;
      max-width: 50mm !important;
      max-height: 48.5mm !important;
      padding: 1.5mm 3mm 1.5mm 2mm !important;
      margin: 0 !important;
      overflow: hidden !important;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
      page-break-after: always !important;
      break-after: page !important;
    }
    .glass-sticker-page:last-child {
      page-break-after: auto !important;
      break-after: auto !important;
    }
  </style>
</head>
<body>
  ${stickersHtml}
</body>
</html>`);
  iframeDoc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch (err) {
      console.error('Failed to trigger sticker print:', err);
      window.print();
    }
  };

  // Wait for logo & QR code images inside the iframe to finish loading before printing
  const imgs = Array.from(iframeDoc.images || []);
  if (imgs.length === 0) {
    setTimeout(triggerPrint, 200);
  } else {
    let printed = false;
    const printOnce = () => {
      if (printed) return;
      printed = true;
      setTimeout(triggerPrint, 120);
    };
    const imgPromises = imgs.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise((resolve) => {
        img.addEventListener('load', resolve, { once: true });
        img.addEventListener('error', resolve, { once: true });
      });
    });
    Promise.all(imgPromises).then(printOnce);
    setTimeout(printOnce, 1200);
  }

  return true;
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
