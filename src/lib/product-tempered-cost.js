import { prisma as defaultPrisma } from './prisma';

let productTempCostColumnChecked = false;

/**
 * Ensures `products.pro_temp_cost_price` exists in the active branch DB.
 * IMPORTANT: Always call OUTSIDE prisma.$transaction() in MySQL (DDL causes implicit commit).
 */
export async function ensureProductTempCostColumn(client = defaultPrisma) {
  if (productTempCostColumnChecked) return true;
  const db = client || defaultPrisma;
  try {
    const cols = await db.$queryRawUnsafe('SHOW COLUMNS FROM products');
    const existing = new Set((cols || []).map((c) => String(c.Field || '').toLowerCase()));
    if (!existing.has('pro_temp_cost_price')) {
      try {
        await db.$executeRawUnsafe(
          'ALTER TABLE products ADD COLUMN pro_temp_cost_price DECIMAL(18, 2) NULL DEFAULT NULL'
        );
      } catch (_) {
        // Ignore duplicate column race condition
      }
    }
    productTempCostColumnChecked = true;
    return true;
  } catch (err) {
    console.warn('⚠️ Could not ensure products.pro_temp_cost_price column:', err?.message);
    return false;
  }
}

/**
 * Persist a product's tempered cost rate (`pro_temp_cost_price`) without overwriting its simple `pro_cost_price`.
 */
export async function updateProductTempCostPrice(db, proId, tempCostRate) {
  const pid = parseInt(proId, 10);
  const rate = parseFloat(tempCostRate);
  if (!Number.isFinite(pid) || pid <= 0 || !Number.isFinite(rate) || rate <= 0) return;
  try {
    await db.$executeRawUnsafe(
      'UPDATE products SET pro_temp_cost_price = ? WHERE pro_id = ?',
      Number(rate.toFixed(2)),
      pid
    );
  } catch (err) {
    console.warn(`⚠️ Failed to update pro_temp_cost_price for product ${pid}:`, err?.message);
  }
}

/**
 * Fetch a map of { pro_id -> pro_temp_cost_price } for a list of product IDs.
 * Reads `products.pro_temp_cost_price` first, and for any product still NULL/0,
 * falls back to the latest confirmed `purchase_details.cost_rate` where `is_tempered = 1` (or `temper_amount > 0`).
 */
export async function getProductTempCostMap(client = defaultPrisma, proIds = null) {
  const db = client || defaultPrisma;
  await ensureProductTempCostColumn(db);

  const map = new Map();
  const ids = Array.isArray(proIds)
    ? [...new Set(proIds.map((id) => parseInt(id, 10)).filter((id) => Number.isFinite(id) && id > 0))]
    : null;

  if (Array.isArray(ids) && ids.length === 0) return map;

  try {
    const whereSql = ids ? `WHERE pro_id IN (${ids.join(',')})` : '';
    const rows = await db.$queryRawUnsafe(
      `SELECT pro_id, pro_temp_cost_price FROM products ${whereSql}`
    );
    for (const r of rows || []) {
      const pid = Number(r.pro_id);
      const val = parseFloat(r.pro_temp_cost_price || 0);
      if (Number.isFinite(val) && val > 0) {
        map.set(pid, Number(val.toFixed(2)));
      }
    }
  } catch (err) {
    console.warn('⚠️ Failed reading products.pro_temp_cost_price:', err?.message);
  }

  // Fallback for products purchased as tempered before pro_temp_cost_price column existed
  try {
    const missingIds = ids ? ids.filter((id) => !map.has(id)) : null;
    if (!missingIds || missingIds.length > 0) {
      const filterSql = missingIds ? `AND pd.pro_id IN (${missingIds.join(',')})` : '';
      const pdRows = await db.$queryRawUnsafe(`
        SELECT pd.pro_id, pd.cost_rate
        FROM purchase_details pd
        INNER JOIN (
          SELECT pd2.pro_id, MAX(pd2.pur_detail_id) AS max_id
          FROM purchase_details pd2
          INNER JOIN purchases p2 ON p2.pur_id = pd2.pur_id
          WHERE (pd2.is_tempered = 1 OR COALESCE(pd2.temper_amount, 0) > 0)
            AND COALESCE(pd2.cost_rate, 0) > 0
            AND COALESCE(p2.purchase_status, 'CONFIRMED') <> 'PENDING'
          GROUP BY pd2.pro_id
        ) latest ON latest.max_id = pd.pur_detail_id
        WHERE 1=1 ${filterSql}
      `);
      for (const r of pdRows || []) {
        const pid = Number(r.pro_id);
        const val = parseFloat(r.cost_rate || 0);
        if (!map.has(pid) && Number.isFinite(val) && val > 0) {
          map.set(pid, Number(val.toFixed(2)));
        }
      }
    }
  } catch (_) {
    // Ignore if purchase_details doesn't have is_tempered/cost_rate yet on fresh DB
  }

  return map;
}

/**
 * Attach `pro_temp_cost_price` onto an array (or single) product object.
 */
export async function attachTempCostToProducts(client, products) {
  if (!products) return products;
  const isArray = Array.isArray(products);
  const list = isArray ? products : [products];
  if (list.length === 0) return products;

  const proIds = list.map((p) => p?.pro_id).filter(Boolean);
  const tempMap = await getProductTempCostMap(client, proIds);

  const enriched = list.map((p) => {
    if (!p) return p;
    const pid = Number(p.pro_id);
    const tempCost = tempMap.get(pid) ?? 0;
    return {
      ...p,
      pro_temp_cost_price: tempCost,
    };
  });

  return isArray ? enriched : enriched[0];
}

/**
 * Pure helper (client/server safe) to resolve exact cost price for a product based on isTempered flag.
 * - Tempered (true / 1): pro_temp_cost_price (fallback to pro_cost_price if no tempered purchase rate exists yet)
 * - Simple (false / 0): pro_cost_price
 */
export function resolveProductCostRate(product, isTempered = false) {
  if (!product) return 0;
  const tempFlag = isTempered === true || Number(isTempered) === 1;
  const simpleCost = parseFloat(product.pro_cost_price ?? product.cost_price ?? 0) || 0;
  if (tempFlag) {
    const tempCost = parseFloat(product.pro_temp_cost_price ?? product.temp_cost_price ?? 0) || 0;
    if (tempCost > 0) return tempCost;
  }
  return simpleCost > 0 ? simpleCost : 0;
}
