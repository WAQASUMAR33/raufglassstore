import prisma from '@/lib/prisma';

let directTemperedColumnsChecked = false;

/**
 * Safely ensures Direct Tempered columns exist on `sales` and `sale_details`.
 * IMPORTANT: Always call BEFORE `prisma.$transaction` (never inside interactive `tx`,
 * as MySQL DDL causes an implicit commit).
 */
export async function ensureDirectTemperedColumns(client = prisma) {
  if (directTemperedColumnsChecked) return true;
  try {
    const [saleCols, detailCols] = await Promise.all([
      client.$queryRawUnsafe('SHOW COLUMNS FROM sales'),
      client.$queryRawUnsafe('SHOW COLUMNS FROM sale_details'),
    ]);
    const existingSaleCols = new Set((saleCols || []).map((c) => String(c.Field || '').toLowerCase()));
    const existingDetailCols = new Set((detailCols || []).map((c) => String(c.Field || '').toLowerCase()));

    if (!existingSaleCols.has('is_direct_tempered')) {
      try {
        await client.$executeRawUnsafe(
          'ALTER TABLE sales ADD COLUMN is_direct_tempered TINYINT(1) NOT NULL DEFAULT 0'
        );
      } catch (_) { /* ignore concurrent DDL */ }
    }
    if (!existingSaleCols.has('company_cus_id')) {
      try {
        await client.$executeRawUnsafe(
          'ALTER TABLE sales ADD COLUMN company_cus_id INT NULL DEFAULT NULL'
        );
      } catch (_) { /* ignore concurrent DDL */ }
    }
    if (!existingDetailCols.has('company_qnty')) {
      try {
        await client.$executeRawUnsafe(
          'ALTER TABLE sale_details ADD COLUMN company_qnty DECIMAL(18, 2) NULL DEFAULT NULL'
        );
      } catch (_) { /* ignore concurrent DDL */ }
    }
    if (!existingDetailCols.has('company_rate')) {
      try {
        await client.$executeRawUnsafe(
          'ALTER TABLE sale_details ADD COLUMN company_rate DECIMAL(18, 2) NULL DEFAULT NULL'
        );
      } catch (_) { /* ignore concurrent DDL */ }
    }

    directTemperedColumnsChecked = true;
    return true;
  } catch (err) {
    console.warn('Could not ensure Direct Tempered columns:', err?.message);
    return false;
  }
}

export function isDirectTemperedValue({ is_direct_tempered, bill_price_type, reference } = {}) {
  if (is_direct_tempered === true || Number(is_direct_tempered) === 1) return true;
  if (String(bill_price_type || '').trim().toLowerCase() === 'direct tempered') return true;
  if (/\[Direct\s+Tempered\]/i.test(String(reference || ''))) return true;
  return false;
}

/**
 * Persist Direct Tempered flags & per-line company qty/rate inside a transaction.
 */
export async function saveDirectTemperedMetadata(tx, saleId, { isDirectTempered = false, companyCusId = null, saleDetails = [] } = {}) {
  const sid = Number(saleId);
  if (!Number.isFinite(sid) || sid <= 0) return;
  try {
    const flag = isDirectTempered ? 1 : 0;
    const compId = isDirectTempered && companyCusId ? parseInt(companyCusId, 10) : null;
    await tx.$executeRawUnsafe(
      'UPDATE sales SET is_direct_tempered = ?, company_cus_id = ? WHERE sale_id = ?',
      flag,
      Number.isFinite(compId) ? compId : null,
      sid
    );

    if (Array.isArray(saleDetails) && saleDetails.length > 0 && isDirectTempered) {
      const rows = await tx.saleDetail.findMany({
        where: { sale_id: sid },
        orderBy: { sale_detail_id: 'asc' },
        select: { sale_detail_id: true },
      });
      for (let i = 0; i < Math.min(rows.length, saleDetails.length); i++) {
        const d = saleDetails[i];
        const compQty = d?.company_qnty != null && d.company_qnty !== '' && !Number.isNaN(parseFloat(d.company_qnty))
          ? Number(parseFloat(d.company_qnty).toFixed(2))
          : Number(parseFloat(d?.qnty || 0).toFixed(2));
        const compRate = d?.company_rate != null && d.company_rate !== '' && !Number.isNaN(parseFloat(d.company_rate))
          ? Number(parseFloat(d.company_rate).toFixed(2))
          : null;
        await tx.$executeRawUnsafe(
          'UPDATE sale_details SET company_qnty = ?, company_rate = ?, is_tempered = 1 WHERE sale_detail_id = ?',
          compQty,
          compRate,
          rows[i].sale_detail_id
        );
      }
    }
  } catch (err) {
    console.warn('Could not persist Direct Tempered metadata:', err?.message);
  }
}

/**
 * Attach `is_direct_tempered`, `company_cus_id`, and `sale_details[].company_qnty` / `company_rate`
 * to a sale or array of sales.
 */
export async function attachDirectTemperedMetadata(client, saleOrList) {
  if (!saleOrList) return saleOrList;
  const isArray = Array.isArray(saleOrList);
  const list = isArray ? saleOrList : [saleOrList];
  const saleIds = list
    .map((s) => Number(s?.sale_id))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (saleIds.length === 0) return saleOrList;

  try {
    const ready = await ensureDirectTemperedColumns(client);
    if (!ready) return saleOrList;

    const db = client || prisma;
    const [saleMetaRows, detailMetaRows] = await Promise.all([
      db.$queryRawUnsafe(
        `SELECT sale_id, is_direct_tempered, company_cus_id FROM sales WHERE sale_id IN (${saleIds.join(',')})`
      ),
      db.$queryRawUnsafe(
        `SELECT sale_detail_id, company_qnty, company_rate FROM sale_details WHERE sale_id IN (${saleIds.join(',')})`
      ),
    ]);

    const saleMetaMap = new Map(
      (saleMetaRows || []).map((r) => [
        Number(r.sale_id),
        {
          is_direct_tempered: Number(r.is_direct_tempered) === 1 ? 1 : 0,
          company_cus_id: r.company_cus_id != null ? Number(r.company_cus_id) : null,
        },
      ])
    );
    const detailMetaMap = new Map(
      (detailMetaRows || []).map((r) => [
        Number(r.sale_detail_id),
        {
          company_qnty: r.company_qnty != null ? parseFloat(r.company_qnty) : null,
          company_rate: r.company_rate != null ? parseFloat(r.company_rate) : null,
        },
      ])
    );

    const updated = list.map((s) => {
      const meta = saleMetaMap.get(Number(s?.sale_id));
      const isDT = meta ? meta.is_direct_tempered === 1 : isDirectTemperedValue(s);
      const compId = meta ? meta.company_cus_id : (s?.company_cus_id ?? null);
      const nextDetails = Array.isArray(s?.sale_details)
        ? s.sale_details.map((d) => {
            const dMeta = detailMetaMap.get(Number(d.sale_detail_id));
            return {
              ...d,
              company_qnty: dMeta ? dMeta.company_qnty : (d.company_qnty ?? null),
              company_rate: dMeta ? dMeta.company_rate : (d.company_rate ?? null),
            };
          })
        : s?.sale_details;

      return {
        ...s,
        is_direct_tempered: isDT ? 1 : 0,
        company_cus_id: compId,
        sale_details: nextDetails,
      };
    });

    return isArray ? updated : updated[0];
  } catch (err) {
    console.warn('Could not attach Direct Tempered metadata:', err?.message);
    return saleOrList;
  }
}

/**
 * Direct Tempered profit calculation for a single line item:
 * Example: Customer billed 100 ft @ Rs 100 (= Rs 10,000),
 *          Company returned 90 ft @ Rs 70 (= Rs 6,300).
 *   - Rate margin on 90 ft: 90 × (100 − 70) = 2,700
 *   - Saved 10 ft billed at Rs 100: 10 × 100 = 1,000
 *   - Total Profit = 2,700 + 1,000 = 3,700 (= 10,000 − 6,300)
 */
export function computeDirectTemperedLineProfit({
  customerQty = 0,
  saleRate = 0,
  customerLineTotal = null,
  companyQty = 0,
  companyRate = 0,
} = {}) {
  const cQty = parseFloat(customerQty || 0) || 0;
  const sRate = parseFloat(saleRate || 0) || 0;
  const compQty = parseFloat(companyQty || 0) || 0;
  const compRate = parseFloat(companyRate || 0) || 0;
  const revenue = customerLineTotal != null && !Number.isNaN(parseFloat(customerLineTotal))
    ? parseFloat(customerLineTotal)
    : Number((cQty * sRate).toFixed(2));
  const companyCost = Number((compQty * compRate).toFixed(2));
  const savedQty = Number((cQty - compQty).toFixed(2));
  const rateMarginProfit = Number((compQty * (sRate - compRate)).toFixed(2));
  const savedQtyProfit = Number((savedQty * sRate).toFixed(2));
  const totalProfit = Number((revenue - companyCost).toFixed(2));

  return {
    customerQty: cQty,
    companyQty: compQty,
    savedQty,
    saleRate: sRate,
    companyRate: compRate,
    revenue,
    companyCost,
    rateMarginProfit,
    savedQtyProfit,
    totalProfit,
  };
}
