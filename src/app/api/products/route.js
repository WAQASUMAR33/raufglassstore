import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getNextId } from '@/lib/id-helper';
import { updateStoreStock } from '@/lib/storeStock';
import { resolveBranchId, mergeBranchWhere, withBranchData } from '@/lib/branch-server';
import { initBranchScope } from '@/lib/branch-server';
import { withCache, invalidateCache, cachedJsonResponse } from '@/lib/server-cache';
import { attachTempCostToProducts } from '@/lib/product-tempered-cost';

// Helper for JSON errors
function errorResponse(message, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

// ========================================
// GET — Get all products with relational data
// ========================================
export async function GET(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const branchId = resolveBranchId(request);
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id') ? parseInt(searchParams.get('id')) : null;
    const categoryId = searchParams.get('categoryId') ? parseInt(searchParams.get('categoryId')) : null;
    const subCategoryId = searchParams.get('subCategoryId') ? parseInt(searchParams.get('subCategoryId')) : null;

    if (id) {
      // Get single product
      const product = await prisma.product.findFirst({
        where: { pro_id: id, branch_id: branchId },
        include: {
          category: {
            select: {
              cat_id: true,
              cat_name: true,
              cat_code: true
            }
          },
          sub_category: {
            select: {
              sub_cat_id: true,
              sub_cat_name: true,
              sub_cat_code: true
            }
          },
          updated_by_user: {
            select: {
              user_id: true,
              full_name: true,
              email: true,
              role: true
            }
          },
          addons: {
            include: {
              addon: true,
            },
          },
          formula: true,
        },
      });

      if (!product) return errorResponse('Product not found', 404);
      const enrichedProduct = await attachTempCostToProducts(prisma, product);
      return NextResponse.json(enrichedProduct);
    }

    // Build where clause for filtering
    let whereClause = mergeBranchWhere(branchId, {});
    if (categoryId) whereClause.cat_id = categoryId;
    if (subCategoryId) whereClause.sub_cat_id = subCategoryId;

    // Get all products with relational data
    const isDropdown = searchParams.get('dropdown') === 'true' || searchParams.get('minimal') === 'true';
    if (isDropdown) {
      const skipStoreStocks = searchParams.get('noStoreStock') === 'true';
      const dropdownSelect = {
        pro_id: true,
        pro_title: true,
        pro_cost_price: true,
        pro_sale_price: true,
        pro_wholesale_price: true,
        pro_baser_price: true,
        pro_crate: true,
        pro_unit: true,
        pro_packing: true,
        pro_stock_qnty: true,
        formula_id: true,
        formula: true,
        addons: {
          include: {
            addon: true
          }
        },
        ...(skipStoreStocks
          ? {}
          : {
              store_stocks: {
                select: {
                  store_id: true,
                  stock_quantity: true
                }
              }
            })
      };

      const cacheKey = `products:dropdown:${branchId}:${skipStoreStocks ? 'noStore' : 'withStore'}:${categoryId || 'all'}:${subCategoryId || 'all'}`;

      try {
        const products = await withCache(cacheKey, 30, async () => {
          const rows = await prisma.product.findMany({
            where: whereClause,
            select: dropdownSelect,
            orderBy: { created_at: 'desc' }
          });
          return attachTempCostToProducts(prisma, rows);
        });
        return cachedJsonResponse(products, 200, 15);
      } catch (dropdownErr) {
        console.error('❌ Error with dropdown select query, falling back to minimal fields:', dropdownErr);
        try {
          const fallbackProducts = await prisma.product.findMany({
            where: whereClause,
            select: {
              pro_id: true,
              pro_title: true,
              pro_cost_price: true,
              pro_sale_price: true,
              pro_wholesale_price: true,
              pro_baser_price: true,
              pro_crate: true,
              pro_unit: true,
              pro_packing: true,
              pro_stock_qnty: true,
              formula_id: true,
            },
            orderBy: { created_at: 'desc' }
          });
          return NextResponse.json(fallbackProducts);
        } catch (fallbackErr) {
          console.error('❌ Error with minimal fallback query:', fallbackErr);
          const simpleProducts = await prisma.product.findMany({
            where: whereClause,
            take: 300,
            orderBy: { created_at: 'desc' }
          });
          return NextResponse.json(simpleProducts);
        }
      }
    }

    try {
      const products = await prisma.product.findMany({
        where: whereClause,
        include: {
          category: {
            select: {
              cat_id: true,
              cat_name: true,
              cat_code: true
            }
          },
          sub_category: {
            select: {
              sub_cat_id: true,
              sub_cat_name: true,
              sub_cat_code: true
            }
          },
          updated_by_user: {
            select: {
              user_id: true,
              full_name: true,
              email: true,
              role: true
            }
          },
          addons: {
            include: {
              addon: true,
            },
          },
          formula: true,
          store_stocks: {
            select: {
              store_id: true,
              stock_quantity: true
            }
          }
        },
        orderBy: { created_at: 'desc' },
      });

      const enrichedProducts = await attachTempCostToProducts(prisma, products);
      return NextResponse.json(enrichedProducts);
    } catch (includeError) {
      console.error('❌ Error with include:', includeError);
      // Fallback to simple query
      const products = await prisma.product.findMany({
        where: whereClause,
        orderBy: { created_at: 'desc' },
      });
      return NextResponse.json(products);
    }
  } catch (err) {
    console.error('❌ Error fetching products:', err);
    return NextResponse.json([]);
  }
}

// ========================================
// POST — Create a new product
// ========================================
export async function POST(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const branchId = resolveBranchId(request);
    console.log('✅ POST method called');
    
    const body = await request.json();
    console.log('✅ Request body received');
    
    // Simple validation
    if (!body.pro_title?.trim()) return errorResponse('Product title is required');
    
    // Get or create user
    let user = await prisma.users.findFirst();
    if (!user) {
      user = await prisma.users.create({
        data: {
          email: 'admin@example.com',
          full_name: 'System Administrator',
          password: 'hashedpassword',
          role: 'ADMIN',
          is_verified: true,
          status: 'ACTIVE'
        }
      });
    }

    // Validation for required fields
    if (!body.cat_id) return errorResponse('Category is required');
    if (!body.sub_cat_id) return errorResponse('Subcategory is required');
    if (!body.pro_title || !body.pro_title.trim()) return errorResponse('Product title is required');

    // Verify category and subcategory exist
    const category = await prisma.categories.findUnique({
      where: { cat_id: parseInt(body.cat_id) }
    });
    if (!category) return errorResponse('Invalid category selected');

    const subcategory = await prisma.subCategory.findUnique({
      where: { sub_cat_id: parseInt(body.sub_cat_id) }
    });
    if (!subcategory) return errorResponse('Invalid subcategory selected');

    // Verify subcategory belongs to the selected category
    if (subcategory.cat_id !== parseInt(body.cat_id)) {
      return errorResponse('Selected subcategory does not belong to the selected category');
    }

    const pro_id = body.pro_id || await getNextId('product', 'pro_id');

    // Create new product with provided data
    const newProduct = await prisma.product.create({
      data: withBranchData(branchId, {
        pro_id,
        cat_id: parseInt(body.cat_id),
        sub_cat_id: parseInt(body.sub_cat_id),
        pro_title: body.pro_title.trim(),
        pro_description: body.pro_description?.trim() || '',
        pro_cost_price: parseFloat(body.pro_cost_price) || 0,
        pro_sale_price: parseFloat(body.pro_sale_price) || 0,
        pro_wholesale_price: parseFloat(body.pro_wholesale_price) || 0,
        pro_baser_price: parseFloat(body.pro_baser_price) || 0,
        pro_crate: parseFloat(body.pro_crate) || 0,
        pro_stock_qnty: parseInt(body.pro_stock_qnty) || 0,
        low_stock_quantity: body.low_stock_quantity !== undefined ? parseInt(body.low_stock_quantity) || 10 : 10,
        pro_unit: body.pro_unit?.trim() || 'pcs',
        pro_packing: body.pro_packing?.trim() || null,
        formula_id: body.formula_id ? parseInt(body.formula_id, 10) : null,
        updated_by: user.user_id,
      })
    });

    if (Array.isArray(body.addon_ids) && body.addon_ids.length > 0) {
      const addonInserts = body.addon_ids
        .map(aid => ({
          product_id: newProduct.pro_id,
          addon_id: parseInt(aid, 10),
        }))
        .filter(a => a.addon_id > 0);
      if (addonInserts.length > 0) {
        await prisma.productAddon.createMany({
          data: addonInserts,
          skipDuplicates: true,
        });
      }
    }

    if (body.store_id) {
      await updateStoreStock(
        parseInt(body.store_id),
        newProduct.pro_id,
        parseFloat(newProduct.pro_stock_qnty) || 0,
        'set',
        user.user_id
      );
    }

    const createdProductWithRelations = await prisma.product.findUnique({
      where: { pro_id: newProduct.pro_id },
      include: {
        category: {
          select: {
            cat_id: true,
            cat_name: true,
            cat_code: true
          }
        },
        sub_category: {
          select: {
            sub_cat_id: true,
            sub_cat_name: true,
            sub_cat_code: true
          }
        },
        updated_by_user: {
          select: {
            user_id: true,
            full_name: true,
            email: true,
            role: true
          }
        },
        store_stocks: {
          select: {
            store_id: true,
            stock_quantity: true
          }
        }
      }
    });

    invalidateCache('products');
    console.log('✅ Product created successfully');
    return NextResponse.json(createdProductWithRelations, { status: 201 });
  } catch (err) {
    console.error('❌ Error creating product:', err);
    return errorResponse('Failed to create product', 500);
  }
}

// ========================================
// PUT — Update a product
// ========================================
export async function PUT(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const body = await request.json();
    
    const targetId = parseInt(body.id ?? body.pro_id, 10);
    if (!targetId || isNaN(targetId)) return errorResponse('Valid product ID is required');

    // Get or create user
    let user = await prisma.users.findFirst();
    if (!user) {
      user = await prisma.users.create({
        data: {
          email: 'admin@example.com',
          full_name: 'System Administrator',
          password: 'hashedpassword',
          role: 'ADMIN',
          is_verified: true,
          status: 'ACTIVE'
        }
      });
    }

    // Prepare update data
    const updateData = {
      pro_title: body.pro_title !== undefined ? body.pro_title?.trim() : undefined,
      pro_description: body.pro_description !== undefined ? body.pro_description?.trim() : undefined,
      pro_cost_price: body.pro_cost_price !== undefined && body.pro_cost_price !== '' ? parseFloat(body.pro_cost_price) || 0 : undefined,
      pro_sale_price: body.pro_sale_price !== undefined && body.pro_sale_price !== '' ? parseFloat(body.pro_sale_price) || 0 : undefined,
      pro_wholesale_price: body.pro_wholesale_price !== undefined && body.pro_wholesale_price !== '' ? parseFloat(body.pro_wholesale_price) || 0 : undefined,
      pro_baser_price: body.pro_baser_price !== undefined && body.pro_baser_price !== '' ? parseFloat(body.pro_baser_price) || 0 : undefined,
      pro_crate: body.pro_crate !== undefined && body.pro_crate !== '' ? parseFloat(body.pro_crate) || 0 : undefined,
      pro_stock_qnty: body.pro_stock_qnty !== undefined && body.pro_stock_qnty !== '' ? parseFloat(body.pro_stock_qnty) || 0 : undefined,
      low_stock_quantity: body.low_stock_quantity !== undefined && body.low_stock_quantity !== '' ? parseInt(body.low_stock_quantity, 10) || 10 : undefined,
      pro_unit: body.pro_unit !== undefined ? body.pro_unit?.trim() : undefined,
      pro_packing: body.pro_packing !== undefined ? (body.pro_packing ? String(body.pro_packing).trim() : null) : undefined,
      formula_id: body.formula_id !== undefined ? (body.formula_id ? parseInt(body.formula_id, 10) : null) : undefined,
      updated_by: user.user_id,
    };

    // Handle category and subcategory updates if provided
    if (body.cat_id) {
      const catId = parseInt(body.cat_id, 10);
      if (!isNaN(catId) && catId > 0) {
        const category = await prisma.categories.findUnique({
          where: { cat_id: catId }
        });
        if (!category) return errorResponse('Invalid category selected');
        updateData.cat_id = catId;
      }
    }

    if (body.sub_cat_id) {
      const subCatId = parseInt(body.sub_cat_id, 10);
      if (!isNaN(subCatId) && subCatId > 0) {
        const subcategory = await prisma.subCategory.findUnique({
          where: { sub_cat_id: subCatId }
        });
        if (!subcategory) return errorResponse('Invalid subcategory selected');

        if (updateData.cat_id && subcategory.cat_id !== updateData.cat_id) {
          return errorResponse('Selected subcategory does not belong to the selected category');
        }
        updateData.sub_cat_id = subCatId;
      }
    }

    const updatedProduct = await prisma.product.update({
      where: { pro_id: targetId },
      data: updateData,
      include: {
        category: {
          select: {
            cat_id: true,
            cat_name: true,
            cat_code: true
          }
        },
        sub_category: {
          select: {
            sub_cat_id: true,
            sub_cat_name: true,
            sub_cat_code: true
          }
        },
        updated_by_user: {
          select: {
            user_id: true,
            full_name: true,
            email: true,
            role: true
          }
        },
        addons: {
          include: {
            addon: true,
          },
        },
        formula: true,
        store_stocks: {
          select: {
            store_id: true,
            stock_quantity: true
          }
        }
      }
    });

    if (Array.isArray(body.addon_ids)) {
      await prisma.productAddon.deleteMany({
        where: { product_id: targetId },
      });
      const addonInserts = body.addon_ids
        .map(aid => ({
          product_id: targetId,
          addon_id: parseInt(aid, 10),
        }))
        .filter(a => a.addon_id > 0);
      if (addonInserts.length > 0) {
        await prisma.productAddon.createMany({
          data: addonInserts,
          skipDuplicates: true,
        });
      }
    }

    if (body.store_id && (body.pro_stock_qnty !== undefined || updateData.pro_stock_qnty !== undefined)) {
      const storeId = parseInt(body.store_id, 10);
      if (!isNaN(storeId) && storeId > 0) {
        await updateStoreStock(
          storeId,
          targetId,
          parseFloat(updatedProduct.pro_stock_qnty) || 0,
          'set',
          user.user_id
        );
      }
    }

    const finalProduct = await prisma.product.findUnique({
      where: { pro_id: targetId },
      include: {
        category: {
          select: {
            cat_id: true,
            cat_name: true,
            cat_code: true
          }
        },
        sub_category: {
          select: {
            sub_cat_id: true,
            sub_cat_name: true,
            sub_cat_code: true
          }
        },
        updated_by_user: {
          select: {
            user_id: true,
            full_name: true,
            email: true,
            role: true
          }
        },
        addons: {
          include: {
            addon: true,
          },
        },
        formula: true,
        store_stocks: {
          select: {
            store_id: true,
            stock_quantity: true
          }
        }
      }
    });

    invalidateCache('products');
    return NextResponse.json(finalProduct || updatedProduct);
  } catch (err) {
    console.error('❌ Error updating product:', err);
    return errorResponse(err.message || 'Failed to update product', 500);
  }
}

// ========================================
// DELETE — Delete a product
// ========================================
export async function DELETE(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id') ? parseInt(searchParams.get('id'), 10) : null;

  if (!id || Number.isNaN(id)) return errorResponse('Product ID is required');

  try {
    // Check if product exists and has transactional history (outside transaction for speed)
    const existing = await prisma.product.findUnique({
      where: { pro_id: id },
      include: {
        _count: {
          select: {
            sale_details: true,
            purchase_details: true,
            sale_return_details: true,
            purchase_return_details: true,
            stock_transfer_details: true,
            hold_bill_details: true,
          }
        }
      }
    });

    if (!existing) return errorResponse('Product not found', 404);

    if (existing._count.sale_details > 0) {
      return errorResponse('Cannot delete product with existing sales. Please archive instead.', 409);
    }
    if (existing._count.purchase_details > 0) {
      return errorResponse('Cannot delete product with existing purchases. Please archive instead.', 409);
    }
    if (existing._count.sale_return_details > 0 || existing._count.purchase_return_details > 0) {
      return errorResponse('Cannot delete product with existing return records.', 409);
    }
    if (existing._count.stock_transfer_details > 0) {
      return errorResponse('Cannot delete product with existing stock transfers.', 409);
    }
    if (existing._count.hold_bill_details > 0) {
      return errorResponse('Cannot delete product referenced in held bills.', 409);
    }

    // Remove non-transactional child rows (store_stocks, stock_adjustments, addons) then delete product
    await prisma.$transaction(
      async (tx) => {
        await Promise.all([
          tx.storeStock.deleteMany({ where: { pro_id: id } }),
          tx.stockAdjustment.deleteMany({ where: { pro_id: id } }),
          tx.productAddon.deleteMany({ where: { product_id: id } }),
        ]);

        await tx.product.delete({
          where: { pro_id: id },
        });
      },
      { maxWait: 20000, timeout: 30000 }
    );

    invalidateCache('products');
    invalidateCache('store-stock');

    return NextResponse.json({ message: 'Product deleted successfully' });
  } catch (err) {
    console.error('❌ Error deleting product:', err);
    if (err?.code === 'P2003') {
      return errorResponse('Cannot delete product because it is still referenced by other records.', 409);
    }
    return errorResponse(err?.message || 'Failed to delete product', 500);
  }
}