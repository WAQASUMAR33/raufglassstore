import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import {
  getStoreStock,
  getStoreStockSummary,
  getLowStockProducts,
  transferStock,
  updateStoreStock,
  ensureStoreStocksTemperedColumn,
  attachTemperedStockFields,
} from '@/lib/storeStock';
import { initBranchScope } from '@/lib/branch-server';

// GET - Get store stock information
export async function GET(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;
  const branchId = __branchScope.branchId;

  try {
    const { searchParams } = new URL(request.url);
    const storeId = searchParams.get('store_id');
    // Support both pro_id and product_id for backward compatibility
    const productId = searchParams.get('product_id') || searchParams.get('pro_id');
    const lowStock = searchParams.get('low_stock');

    // Get specific product stock in a store
    if (storeId && productId) {
      const stock = await getStoreStock(parseInt(storeId), parseInt(productId));
      return NextResponse.json({ 
        store_id: parseInt(storeId), 
        product_id: parseInt(productId), 
        stock_quantity: stock 
      });
    }

    // Get low stock products for a store
    if (storeId && lowStock === 'true') {
      const lowStockProducts = await getLowStockProducts(parseInt(storeId));
      return NextResponse.json(lowStockProducts);
    }

    // Get all stock for a store
    if (storeId) {
      const storeStock = await getStoreStockSummary(parseInt(storeId));
      return NextResponse.json(storeStock);
    }

    // Get all stores and their stock
    // Use raw SQL if storeStock model not available, otherwise use Prisma query
    let stores;
    if (prisma.store && prisma.store.findMany) {
      // Try using Prisma relation
      try {
        stores = await prisma.store.findMany({
          include: {
            storeStocks: {
              include: {
                product: {
                  select: {
                    pro_id: true,
                    pro_title: true,
                    pro_unit: true,
                    pro_description: true
                  }
                }
              }
            }
          }
        });
        const allFlatStocks = stores.flatMap((s) => s.storeStocks || []);
        const enrichedFlat = await attachTemperedStockFields(allFlatStocks, prisma);
        const enrichedMap = new Map(enrichedFlat.map((r) => [`${r.store_id}:${r.pro_id}`, r]));
        stores = stores.map((s) => {
          const enrichedRows = (s.storeStocks || []).map((row) => enrichedMap.get(`${row.store_id}:${row.pro_id}`) || row);
          return {
            ...s,
            storeStocks: enrichedRows,
            store_stocks: enrichedRows,
          };
        });
      } catch (e) {
        // Fallback to raw SQL if relation doesn't work
        await ensureStoreStocksTemperedColumn(prisma);
        const rows = await prisma.$queryRaw`
          SELECT 
            s.*,
            ss.store_stock_id,
            ss.pro_id,
            ss.stock_quantity,
            ss.tempered_stock_quantity,
            p.pro_id as product_pro_id,
            p.pro_title as product_pro_title,
            p.pro_unit as product_pro_unit,
            p.pro_description as product_pro_description
          FROM stores s
          LEFT JOIN store_stocks ss ON s.storeid = ss.store_id
          LEFT JOIN products p ON ss.pro_id = p.pro_id
          WHERE s.branch_id = ${branchId}
          ORDER BY s.storeid, p.pro_title
        `;
        // Group by store
        stores = rows.reduce((acc, row) => {
          const storeId = row.storeid;
          let store = acc.find(s => s.storeid === storeId);
          if (!store) {
            store = {
              storeid: row.storeid,
              store_name: row.store_name,
              store_address: row.store_address,
              created_at: row.created_at,
              updated_at: row.updated_at,
              store_stocks: []
            };
            acc.push(store);
          }
          if (row.store_stock_id) {
            const simple = Number(parseFloat(row.stock_quantity || 0) || 0);
            const tempered = Number(parseFloat(row.tempered_stock_quantity || 0) || 0);
            store.store_stocks.push({
              store_stock_id: row.store_stock_id,
              store_id: row.store_id,
              pro_id: row.pro_id,
              stock_quantity: simple,
              tempered_stock_quantity: tempered,
              total_stock_quantity: Number((simple + tempered).toFixed(2)),
              product: {
                pro_id: row.product_pro_id,
                pro_title: row.product_pro_title,
                pro_unit: row.product_pro_unit,
                pro_description: row.product_pro_description
              }
            });
          }
          return acc;
        }, []);
      }
    } else {
      // Raw SQL fallback
      const rows = await prisma.$queryRaw`
        SELECT 
          s.*,
          ss.store_stock_id,
          ss.pro_id,
          ss.stock_quantity,
          p.pro_id as product_pro_id,
          p.pro_title as product_pro_title,
          p.pro_unit as product_pro_unit
        FROM stores s
        LEFT JOIN store_stocks ss ON s.storeid = ss.store_id
        LEFT JOIN products p ON ss.pro_id = p.pro_id
        WHERE s.branch_id = ${branchId}
        ORDER BY s.storeid, p.pro_title
      `;
      // Group by store
      stores = rows.reduce((acc, row) => {
        const storeId = row.storeid;
        let store = acc.find(s => s.storeid === storeId);
        if (!store) {
          store = {
            storeid: row.storeid,
            store_name: row.store_name,
            store_address: row.store_address,
            created_at: row.created_at,
            updated_at: row.updated_at,
            store_stocks: []
          };
          acc.push(store);
        }
        if (row.store_stock_id) {
          store.store_stocks.push({
            store_stock_id: row.store_stock_id,
            store_id: row.store_id,
            pro_id: row.pro_id,
            stock_quantity: row.stock_quantity,
            product: {
              pro_id: row.product_pro_id,
              pro_title: row.product_pro_title,
              pro_unit: row.product_pro_unit
            }
          });
        }
        return acc;
      }, []);
    }

    return NextResponse.json(stores);
  } catch (error) {
    console.error('Error fetching store stock:', error);
    return NextResponse.json({ error: 'Failed to fetch store stock' }, { status: 500 });
  }
}

// POST - Update store stock
export async function POST(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const body = await request.json();
    const { store_id, product_id, quantity, operation = 'set', updated_by, is_tempered = false } = body;
    const isTemperedFlag = is_tempered === true || Number(is_tempered) === 1;

    if (!store_id || !product_id || quantity === undefined) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    await ensureStoreStocksTemperedColumn(prisma);

    let updatedStock;
    if (operation === 'adjust') {
      const storeIdInt = parseInt(store_id);
      const productIdInt = parseInt(product_id);
      const adjQty = parseFloat(quantity);

      // Perform transaction to ensure atomic update and logging
      updatedStock = await prisma.$transaction(async (tx) => {
        if (isTemperedFlag) {
          const curRows = await tx.$queryRawUnsafe(
            'SELECT tempered_stock_quantity FROM store_stocks WHERE store_id = ? AND pro_id = ? LIMIT 1',
            storeIdInt,
            productIdInt
          );
          const preQty = curRows?.[0] ? parseFloat(curRows[0].tempered_stock_quantity || 0) : 0;
          const postQty = Number((preQty + adjQty).toFixed(2));
          await updateStoreStock(storeIdInt, productIdInt, Math.abs(adjQty), adjQty >= 0 ? 'increment' : 'decrement', updated_by || null, tx, true);
          await tx.stockAdjustment.create({
            data: {
              store_id: storeIdInt,
              pro_id: productIdInt,
              quantity: adjQty,
              pre_quantity: preQty,
              post_quantity: postQty,
              updated_by: updated_by || null,
              reference: 'Manual Adjustment (Tempered)'
            }
          });
          return { store_id: storeIdInt, pro_id: productIdInt, tempered_stock_quantity: postQty };
        }

        // Find existing store stock
        let storeStock = await tx.storeStock.findUnique({
          where: {
            store_id_pro_id: {
              store_id: storeIdInt,
              pro_id: productIdInt
            }
          }
        });

        const preQty = storeStock ? parseFloat(storeStock.stock_quantity) : 0;
        const postQty = preQty + adjQty;

        let res;
        if (storeStock) {
          res = await tx.storeStock.update({
            where: {
              store_id_pro_id: {
                store_id: storeIdInt,
                pro_id: productIdInt
              }
            },
            data: {
              stock_quantity: postQty,
              updated_by: updated_by || null,
              updated_at: new Date()
            }
          });
        } else {
          res = await tx.storeStock.create({
            data: {
              store_id: storeIdInt,
              pro_id: productIdInt,
              stock_quantity: postQty,
              min_stock: 0,
              max_stock: 1000,
              updated_by: updated_by || null
            }
          });
        }

        // Create stock adjustment log
        await tx.stockAdjustment.create({
          data: {
            store_id: storeIdInt,
            pro_id: productIdInt,
            quantity: adjQty,
            pre_quantity: preQty,
            post_quantity: postQty,
            updated_by: updated_by || null,
            reference: 'Manual Adjustment'
          }
        });

        return res;
      });
    } else {
      updatedStock = await updateStoreStock(
        parseInt(store_id), 
        parseInt(product_id), 
        parseFloat(quantity), 
        operation, 
        updated_by,
        null,
        isTemperedFlag
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Store stock updated successfully',
      data: updatedStock
    });
  } catch (error) {
    console.error('Error updating store stock:', error);
    return NextResponse.json({ error: 'Failed to update store stock', details: error.message }, { status: 500 });
  }
}

// PUT - Transfer stock between stores
export async function PUT(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const body = await request.json();
    const { from_store_id, to_store_id, product_id, quantity, updated_by } = body;

    if (!from_store_id || !to_store_id || !product_id || !quantity) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const result = await transferStock(
      parseInt(from_store_id),
      parseInt(to_store_id),
      parseInt(product_id),
      parseInt(quantity),
      updated_by
    );

    return NextResponse.json(result);
  } catch (error) {
    console.error('Error transferring stock:', error);
    return NextResponse.json({ error: 'Failed to transfer stock' }, { status: 500 });
  }
}

