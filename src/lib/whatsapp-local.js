/**
 * Local WhatsApp Desktop flow (no Twilio):
 * capture document → clipboard → whatsapp:// protocol
 */

const PLACEHOLDER_PHONE = /^(x+|n\/?a|none|null|0+|\-+)$/i;

export function isUsablePhoneValue(phone) {
  const raw = String(phone ?? '').trim();
  if (!raw || PLACEHOLDER_PHONE.test(raw)) return false;
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 10;
}

/** Employee salary receipt — uses emp_phone from employee register. */
export function resolveEmployeeWhatsAppPhone(employee) {
  return resolveCustomerWhatsAppPhone({
    cus_phone_no: employee?.emp_phone,
    cus_phone_no2: employee?.phone,
  });
}

/** Pick first valid mobile from customer primary/secondary fields. */
export function resolveCustomerWhatsAppPhone(customer, extraCandidates = []) {
  const candidates = [
    customer?.cus_phone_no,
    customer?.cus_phone_no2,
    ...extraCandidates,
  ];
  for (const value of candidates) {
    if (!isUsablePhoneValue(value)) continue;
    const formatted = formatWhatsAppPhone(value);
    if (formatted) return formatted;
  }
  return null;
}

/** Display on invoices — skips placeholders like "X". */
export function formatCustomerPhoneDisplay(customer) {
  const candidates = [customer?.cus_phone_no, customer?.cus_phone_no2];
  for (const value of candidates) {
    if (isUsablePhoneValue(value)) return String(value).trim();
  }
  return 'N/A';
}

export function formatWhatsAppPhone(phone) {
  if (!phone) return null;
  let digits = String(phone).replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `92${digits.slice(1)}`;
  else if (digits.length === 10) digits = `92${digits}`;
  else if (digits.length === 11 && digits.startsWith('3')) digits = `92${digits}`;
  if (digits.length < 12) return null;
  return digits;
}

export async function captureElementToCanvas(sourceEl) {
  if (!sourceEl) return null;

  const html2canvas = (await import('html2canvas')).default;

  // Ensure fonts are settled before measuring text metrics
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await Promise.race([
      document.fonts.ready,
      new Promise((r) => setTimeout(r, 300)),
    ]);
  }

  const clone = sourceEl.cloneNode(true);
  clone.removeAttribute('id');

  // Remove screen-only controls (e.g. sticker label print buttons) from captured receipt
  clone.querySelectorAll('.no-print').forEach((el) => el.remove());

  const commercialReceipt = clone.matches?.('[data-commercial-invoice-receipt]')
    ? clone
    : clone.querySelector?.('[data-commercial-invoice-receipt]');

  let captureWidth;
  if (commercialReceipt) {
    const copyType = String(commercialReceipt.getAttribute('data-copy-type') || 'CUSTOMER').toUpperCase();
    captureWidth = copyType === 'OFFICE' ? 760 : 660;
    Object.assign(commercialReceipt.style, {
      width: '100%',
      maxWidth: '100%',
      margin: '0',
      padding: '4px',
      boxSizing: 'border-box',
    });
  } else {
    captureWidth = Math.max(sourceEl.scrollWidth || 0, sourceEl.offsetWidth || 0, 800);
  }

  const minH = Math.max(sourceEl.scrollHeight || 0, sourceEl.offsetHeight || 0, 200);

  Object.assign(clone.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    zIndex: '2147483647',
    width: `${captureWidth}px`,
    minHeight: `${minH}px`,
    height: 'auto',
    backgroundColor: '#ffffff',
    boxSizing: 'border-box',
    padding: commercialReceipt ? '18px 20px' : '24px',
    overflow: 'visible',
  });

  // Guard against Tailwind Preflight img { display: block } breaking html2canvas FontMetrics baseline probe
  const metricsFixStyle = document.createElement('style');
  metricsFixStyle.textContent =
    'img[width="1"][height="1"], img[src^="data:image/gif;base64,R0lGODlhAQAB"] { display: inline !important; }';
  document.head.appendChild(metricsFixStyle);

  document.body.appendChild(clone);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  try {
    await new Promise((r) => setTimeout(r, 80));
    const finalHeight = Math.max(clone.scrollHeight, clone.offsetHeight, 200);
    return await html2canvas(clone, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      width: captureWidth,
      height: finalHeight,
      windowWidth: Math.max(captureWidth + 40, window.innerWidth),
      onclone: (doc) => {
        doc.querySelectorAll('.no-print').forEach((el) => el.remove());
        doc.querySelectorAll('.invoice-store-phone').forEach((el) => {
          el.style.visibility = 'visible';
          el.style.display = 'block';
          el.style.color = '#1e293b';
          el.style.fontSize = '16px';
          el.style.fontWeight = '700';
          el.style.lineHeight = '1.4';
          el.style.marginBottom = '12px';
        });
      },
    });
  } finally {
    if (clone.parentNode) clone.parentNode.removeChild(clone);
    if (metricsFixStyle.parentNode) metricsFixStyle.parentNode.removeChild(metricsFixStyle);
  }
}

export async function copyCanvasToClipboard(canvas) {
  if (!canvas || !navigator.clipboard?.write) {
    throw new Error('Clipboard is not supported in this browser');
  }

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create image'))), 'image/png');
  });

  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}

export async function copyBlobToClipboard(blob, mimeType) {
  if (!blob || !navigator.clipboard?.write) {
    throw new Error('Clipboard is not supported in this browser');
  }
  await navigator.clipboard.write([new ClipboardItem({ [mimeType]: blob })]);
}

export function openWhatsAppDesktop(phone, text = '') {
  const formatted = /^\d{12,15}$/.test(String(phone || ''))
    ? String(phone)
    : formatWhatsAppPhone(phone);
  if (!formatted) return false;

  const textQuery = text?.trim() ? `&text=${encodeURIComponent(text.trim())}` : '';
  const href = `whatsapp://send?phone=${formatted}${textQuery}`;

  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  return true;
}

export function whatsAppSuccessMessage(opened) {
  if (opened) {
    return 'Copied to clipboard! WhatsApp opened.';
  }
  return 'Copied to clipboard! Open WhatsApp to send.';
}

/** Capture DOM element by id/ref, copy PNG to clipboard, open WhatsApp Desktop. */
export async function shareViaWhatsAppDesktop({ elementId, element, phone, text }) {
  const sourceEl = element ?? (elementId ? document.getElementById(elementId) : null);
  if (!sourceEl) throw new Error('Preview not found');

  const canvas = await captureElementToCanvas(sourceEl);
  if (!canvas) throw new Error('Could not capture document');

  await copyCanvasToClipboard(canvas);
  const opened = openWhatsAppDesktop(phone, text);
  return { opened, copied: true };
}

/** Copy an existing canvas PNG to clipboard and open WhatsApp Desktop. */
export async function shareCanvasViaWhatsAppDesktop(canvas, phone) {
  await copyCanvasToClipboard(canvas);
  const opened = openWhatsAppDesktop(phone);
  return { opened, copied: true };
}

/** Copy jsPDF document to clipboard and open WhatsApp Desktop. */
export async function sharePdfViaWhatsAppDesktop(pdfDoc, phone) {
  const blob = pdfDoc.output('blob');
  try {
    await copyBlobToClipboard(blob, 'application/pdf');
  } catch {
    throw new Error('Could not copy PDF to clipboard — use Chrome or Edge');
  }
  const opened = openWhatsAppDesktop(phone);
  return { opened, copied: true };
}
