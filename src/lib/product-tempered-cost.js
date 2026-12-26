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
 * Queries the latest confirmed non-return `purchase_details` records to obtain BOTH:
 * - `simpleMap`: latest cost_rate for Simple (non-tempered) purchases (`is_tempered = 0 AND temper_amount <= 0`)
 * - `tempMap`: latest cost_rate for Tempered purchases (`is_tempered = 1 OR temper_amount > 0`)
 *
 * Ordered by `purchases.created_at DESC, purchase_details.pur_detail_id DESC` so the exact latest
 * purchase record always wins for each stock type independently.
 */
export async function getLatestPurchaseCostRatesMap(client = defaultPrisma, proIds = null) {
  const db = client || defaultPrisma;
  await ensureProductTempCostColumn(db);

  const simpleMap = new Map();
  const tempMap = new Map();

  const ids = Array.isArray(proIds)
    ? [...new Set(proIds.map((id) => parseInt(id, 10)).filter((id) => Number.isFinite(id) && id > 0))]
    : null;

  if (Array.isArray(ids) && ids.length === 0) {
    return { simpleMap, tempMap };
  }

  // 1. Primary source of truth: latest confirmed non-return purchase_details records
  try {
    const proFilterSql = ids ? `AND pd.pro_id IN (${ids.join(',')})` : '';
    const rows = await db.$queryRawUnsafe(`
      SELECT
        pd.pro_id,
        pd.cost_rate,
        pd.unit_rate,
        pd.temper_amount,
        pd.is_tempered
      FROM purchase_details pd
      INNER JOIN purchases p ON p.pur_id = pd.pur_id
      WHERE COALESCE(p.purchase_status, 'CONFIRMED') <> 'PENDING'
        ${proFilterSql}
      ORDER BY p.created_at DESC, pd.pur_detail_id DESC
    `);

    for (const r of rows || []) {
      const pid = Number(r.pro_id);
      const isTemp = Number(r.is_tempered) === 1 || parseFloat(r.temper_amount || 0) > 0;
      const explicitCost = parseFloat(r.cost_rate || 0);
      const fallbackCost = (parseFloat(r.unit_rate || 0) || 0) + (parseFloat(r.temper_amount || 0) || 0);
      const effectiveCost = explicitCost > 0 ? explicitCost : fallbackCost;

      if (!Number.isFinite(effectiveCost) || effectiveCost <= 0) continue;

      if (isTemp) {
        if (!tempMap.has(pid)) {
          tempMap.set(pid, Number(effectiveCost.toFixed(2)));
        }
      } else {
        if (!simpleMap.has(pid)) {
          simpleMap.set(pid, Number(effectiveCost.toFixed(2)));
        }
      }
    }
  } catch (err) {
    console.warn('⚠️ Failed reading latest purchase_details cost rates:', err?.message);
  }

  // 2. Fallback for tempered cost rate from products.pro_temp_cost_price if no tempered purchase row was found
  try {
    const missingTempIds = ids ? ids.filter((id) => !tempMap.has(id)) : null;
    if (!missingTempIds || missingTempIds.length > 0) {
      const whereSql = missingTempIds ? `WHERE pro_id IN (${missingTempIds.join(',')})` : '';
      const prodRows = await db.$queryRawUnsafe(
        `SELECT pro_id, pro_temp_cost_price FROM products ${whereSql}`
      );
      for (const r of prodRows || []) {
        const pid = Number(r.pro_id);
        const val = parseFloat(r.pro_temp_cost_price || 0);
        if (!tempMap.has(pid) && Number.isFinite(val) && val > 0) {
          tempMap.set(pid, Number(val.toFixed(2)));
        }
      }
    }
  } catch (_) {
    // Ignore if column unavailable
  }

  return { simpleMap, tempMap };
}

/**
 * Fetch a map of { pro_id -> pro_temp_cost_price } from latest tempered purchase records.
 */
export async function getProductTempCostMap(client = defaultPrisma, proIds = null) {
  const { tempMap } = await getLatestPurchaseCostRatesMap(client, proIds);
  return tempMap;
}

/**
 * Attach exact latest purchase cost rates onto an array (or single) product object:
 * - `pro_simple_cost_price` & `pro_cost_price`: latest confirmed Simple purchase cost_rate (fallback to stored products.pro_cost_price)
 * - `pro_temp_cost_price`: latest confirmed Tempered purchase cost_rate (fallback to stored products.pro_temp_cost_price, or 0)
 */
export async function attachTempCostToProducts(client, products) {
  if (!products) return products;
  const isArray = Array.isArray(products);
  const list = isArray ? products : [products];
  if (list.length === 0) return products;

  const proIds = list.map((p) => p?.pro_id).filter(Boolean);
  const { simpleMap, tempMap } = await getLatestPurchaseCostRatesMap(client, proIds);

  const enriched = list.map((p) => {
    if (!p) return p;
    const pid = Number(p.pro_id);
    const storedSimple = parseFloat(p.pro_cost_price ?? 0) || 0;
    const latestSimple = simpleMap.get(pid);
    const simpleCost = latestSimple != null && latestSimple > 0 ? latestSimple : storedSimple;
    const tempCost = tempMap.get(pid) ?? 0;
    return {
      ...p,
      pro_cost_price: simpleCost,
      pro_simple_cost_price: simpleCost,
      pro_temp_cost_price: tempCost,
    };
  });

  return isArray ? enriched : enriched[0];
}

/**
 * Pure helper (client/server safe) to resolve exact cost price for a product based on isTempered flag.
 * - Tempered (true / 1): pro_temp_cost_price from latest Tempered purchase (fallback to simple cost rate if never purchased as tempered)
 * - Simple (false / 0): pro_simple_cost_price / pro_cost_price from latest Simple purchase
 */
export function resolveProductCostRate(product, isTempered = false) {
  if (!product) return 0;
  const tempFlag = isTempered === true || Number(isTempered) === 1;
  const simpleCost = parseFloat(product.pro_simple_cost_price ?? product.pro_cost_price ?? product.cost_price ?? 0) || 0;
  if (tempFlag) {
    const tempCost = parseFloat(product.pro_temp_cost_price ?? product.temp_cost_price ?? 0) || 0;
    if (tempCost > 0) return tempCost;
  }
  return simpleCost > 0 ? simpleCost : 0;
}
