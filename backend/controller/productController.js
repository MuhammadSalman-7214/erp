const { v4: uuidv4 } = require("uuid");
const query = require("../libs/dbQuery.js");
const logActivity = require("../libs/logger");
const { nextCounterValue } = require("../libs/invoiceNumber");
const { receiveStock } = require("../services/inventoryEngine");

const toNumberOrUndefined = (value) => {
  if (value === "" || value === null || value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isNaN(parsed) ? undefined : parsed;
};

const safeJsonParse = (value, fallback) => {
  if (!value) return fallback;
  try {
    return typeof value === "string" ? JSON.parse(value) : value;
  } catch {
    return fallback;
  }
};

const attachProductCodes = async (products, userId) => {
  const productList = Array.isArray(products) ? products : [];
  if (!productList.length) return [];

  const productIds = productList.map((product) => product.id);
  const placeholders = productIds.map(() => "?").join(", ");
  const codes = await query(
    `SELECT * FROM product_codes WHERE user_id = ? AND product IN (${placeholders})`,
    [userId, ...productIds],
  );

  const codesByProduct = codes.reduce((acc, code) => {
    const key = String(code.product);
    if (!acc[key]) acc[key] = [];
    acc[key].push(code);
    return acc;
  }, {});

  return productList.map((product) => {
    const productCodes = codesByProduct[String(product.id)] || [];
    const totalQuantity = productCodes.reduce(
      (sum, code) => sum + Number(code.quantity || 0),
      0,
    );

    return {
      ...product,
      pricing: safeJsonParse(product.pricing, undefined),
      priceHistory: safeJsonParse(product.priceHistory, []),
      productCodes,
      totalQuantity,
    };
  });
};

const resolveIncomingCodes = (body) => {
  if (Array.isArray(body.productCodes) && body.productCodes.length) {
    return body.productCodes;
  }

  if (body.productCode) {
    return [
      {
        code: body.productCode,
        variantName: body.variantName || "",
        quantity: body.quantity ?? 0,
      },
    ];
  }

  return [];
};

const ensureCategoryCodes = async ({ userId, categoryId, codes = [] }) => {
  if (!categoryId || !codes.length) return;

  const operations = codes.map((code) => {
    const normalizedCode = String(code.code || "").trim();
    const normalizedVariant = String(code.variantName || "").trim();
    if (!normalizedCode) return null;
    return query(
      "INSERT INTO category_codes (user_id, category, code, variantName) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE code = code",
      [userId, categoryId, normalizedCode, normalizedVariant],
    );
  });

  const filtered = operations.filter(Boolean);
  if (!filtered.length) return;
  await Promise.all(filtered);
};

module.exports.Addproduct = async (req, res) => {
  const userId = req.user.accountId;
  const ipAddress = req.ip;

  try {
    const {
      name,
      description,
      company,
      brand,
      Category,
      purchasePrice,
      tradePrice,
      salePrice,
      salesPrice,
      Price,
      unit,
      vendor,
      reorderLevel,
      openingWarehouseId,
      openingQuantity,
    } = req.body;

    const resolvedUnit = String(unit || "Piece").trim().slice(0, 50) || "Piece";
    const resolvedReorder = Math.max(
      0,
      Math.floor(toNumberOrUndefined(reorderLevel) ?? 50),
    );
    const resolvedVendor = vendor ? Number(vendor) || null : null;
    const openingQty = toNumberOrUndefined(openingQuantity) ?? 0;

    const resolvedCompany = (company || brand || "").trim();

    if (!name || !resolvedCompany) {
      return res
        .status(400)
        .json({ error: "Product name and company are required." });
    }

    const codesPayload = resolveIncomingCodes(req.body);
    const hasCodes = codesPayload.length > 0;

    const normalizedCodes = codesPayload.map((code) => ({
      code: String(code.code || "").trim(),
      variantName: String(code.variantName || "").trim(),
      quantity: Number(code.quantity ?? 0),
    }));

    if (hasCodes && normalizedCodes.some((code) => !code.code)) {
      return res
        .status(400)
        .json({ error: "Each product code requires a code value." });
    }

    const duplicateCodes = new Set();
    const seenCodes = new Set();
    for (const code of normalizedCodes) {
      if (seenCodes.has(code.code.toLowerCase())) {
        duplicateCodes.add(code.code);
      }
      seenCodes.add(code.code.toLowerCase());
    }

    if (hasCodes && duplicateCodes.size) {
      return res.status(400).json({
        error: `Duplicate product codes in request: ${Array.from(duplicateCodes).join(", ")}`,
      });
    }

    if (resolvedVendor) {
      const vendorRows = await query(
        "SELECT id FROM vendors WHERE id = ? AND user_id = ? LIMIT 1",
        [resolvedVendor, userId],
      );
      if (!vendorRows.length) {
        return res.status(404).json({ error: "Vendor not found" });
      }
    }

    // Opening stock is booked through the inventory engine (ledger + batch +
    // rollup), so it needs a code to hang the stock on and a valid warehouse.
    // Variant products carry a quantity per code; a plain product carries a
    // single openingQuantity that goes on its first code.
    const sentCodeList =
      Array.isArray(req.body.productCodes) && req.body.productCodes.length > 0;
    const openingEntries = [];
    if (sentCodeList) {
      normalizedCodes.forEach((code) => {
        if (code.quantity > 0) {
          openingEntries.push({ code: code.code, quantity: code.quantity });
        }
      });
    } else if (openingQty > 0 && normalizedCodes[0]) {
      openingEntries.push({
        code: normalizedCodes[0].code,
        quantity: openingQty,
      });
    }
    const wantsOpeningStock = openingEntries.length > 0 || openingQty > 0;
    if (wantsOpeningStock) {
      if (!hasCodes) {
        return res.status(400).json({
          error: "Add a product code to book opening stock against.",
        });
      }
      const warehouseRows = await query(
        "SELECT id FROM warehouses WHERE id = ? AND user_id = ? LIMIT 1",
        [openingWarehouseId || 0, userId],
      );
      if (!warehouseRows.length) {
        return res.status(400).json({ error: "Choose a warehouse for the opening stock." });
      }
    }

    let resolvedCategoryId = Category || null;
    if (Category) {
      if (typeof Category === "string" && Category.trim() !== "") {
        const numericId = Number(Category);
        if (!Number.isNaN(numericId) && String(numericId) === Category.trim()) {
          resolvedCategoryId = numericId;
        } else {
          try {
            const rows = await query(
              "SELECT id FROM categories WHERE name = ? AND user_id = ? LIMIT 1",
              [Category.trim(), userId],
            );
            resolvedCategoryId = rows[0]?.id || null;
          } catch (err) {
            return res.status(500).json({
              success: false,
              message: "Database error",
              error: err,
            });
          }
        }
      }
      if (!resolvedCategoryId) {
        return res.status(404).json({ error: "Category not found" });
      }
    }

    const resolvedSalePrice = toNumberOrUndefined(
      salePrice ?? salesPrice ?? Price,
    );
    const resolvedPurchasePrice = toNumberOrUndefined(purchasePrice);
    const resolvedTradePrice = toNumberOrUndefined(tradePrice);

    const pricing =
      resolvedSalePrice === undefined &&
      resolvedPurchasePrice === undefined &&
      resolvedTradePrice === undefined
        ? undefined
        : {
            currentPurchasePrice: resolvedPurchasePrice,
            currentSalesPrice: resolvedSalePrice,
            currentTradePrice: resolvedTradePrice,
          };

    const priceHistory =
      resolvedSalePrice === undefined &&
      resolvedPurchasePrice === undefined &&
      resolvedTradePrice === undefined
        ? []
        : [
            ...(resolvedPurchasePrice === undefined
              ? []
              : [{ type: "purchase", price: resolvedPurchasePrice }]),
            ...(resolvedTradePrice === undefined
              ? []
              : [{ type: "trade", price: resolvedTradePrice }]),
            ...(resolvedSalePrice === undefined
              ? []
              : [{ type: "sales", price: resolvedSalePrice }]),
          ];

    let createdProductId;
    try {
      const result = await query(
        "INSERT INTO products (user_id, name, description, company, brand, Category, purchasePrice, tradePrice, salePrice, pricing, priceHistory, Price, sku, vendor, unit, reorderLevel, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          userId,
          name,
          description || "",
          resolvedCompany,
          brand || resolvedCompany,
          resolvedCategoryId || null,
          resolvedPurchasePrice ?? 0,
          resolvedTradePrice ?? 0,
          resolvedSalePrice ?? 0,
          pricing ? JSON.stringify(pricing) : null,
          JSON.stringify(priceHistory || []),
          resolvedSalePrice === undefined ? null : resolvedSalePrice,
          uuidv4(),
          resolvedVendor,
          resolvedUnit,
          resolvedReorder,
          new Date(),
        ],
      );
      createdProductId = result.insertId;
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    let createdCodes = [];
    if (hasCodes) {
      const values = normalizedCodes.map((code, index) => [
        userId,
        createdProductId,
        code.code,
        code.variantName,
        // Opening stock is booked by the inventory engine below, which also
        // rolls it up into this column.
        wantsOpeningStock ? 0 : Number(code.quantity || 0),
      ]);
      try {
        await query(
          "INSERT INTO product_codes (user_id, product, code, variantName, quantity) VALUES ?",
          [values],
        );
        createdCodes = await query(
          "SELECT * FROM product_codes WHERE user_id = ? AND product = ?",
          [userId, createdProductId],
        );
      } catch (err) {
        return res.status(500).json({
          success: false,
          message: "Database error",
          error: err,
        });
      }
    }

    if (wantsOpeningStock && createdCodes.length) {
      try {
        for (const entry of openingEntries) {
          const target = createdCodes.find((row) => row.code === entry.code);
          if (!target) continue;
          await receiveStock({
            accountId: userId,
            productCodeId: target.id,
            warehouseId: Number(openingWarehouseId),
            quantity: entry.quantity,
            costPrice: resolvedPurchasePrice ?? 0,
            referenceType: "OPENING_STOCK",
            referenceId: createdProductId,
            performedBy: req.user.userId,
            reason: "Opening stock",
            idempotencyKey: "opening-" + createdProductId + "-" + target.id,
          });
        }
        createdCodes = await query(
          "SELECT * FROM product_codes WHERE user_id = ? AND product = ?",
          [userId, createdProductId],
        );
      } catch (err) {
        return res.status(500).json({
          success: false,
          message:
            "Product was created, but the opening stock could not be booked: " +
            (err.message || "unknown error"),
        });
      }
    }

    if (resolvedCategoryId && createdCodes.length) {
      await ensureCategoryCodes({
        userId,
        categoryId: resolvedCategoryId,
        codes: createdCodes,
      });
    }

    await logActivity({
      action: "Add Product",
      description: `Product ${name} was added`,
      entity: "product",
      entityId: createdProductId,
      userId: req.user.userId,
      ipAddress: ipAddress,
    });

    res.status(201).json({
      message: "Product created successfully",
      product: {
        id: createdProductId,
        user_id: userId,
        name,
        description: description || "",
        company: resolvedCompany,
        brand: brand || resolvedCompany,
        Category: resolvedCategoryId,
        vendor: resolvedVendor,
        unit: resolvedUnit,
        reorderLevel: resolvedReorder,
        purchasePrice: resolvedPurchasePrice ?? 0,
        tradePrice: resolvedTradePrice ?? 0,
        salePrice: resolvedSalePrice ?? 0,
        pricing,
        priceHistory,
        Price: resolvedSalePrice === undefined ? undefined : resolvedSalePrice,
        productCodes: createdCodes,
        totalQuantity: createdCodes.reduce(
          (sum, code) => sum + Number(code.quantity || 0),
          0,
        ),
      },
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Error in creating product", error: error.message });
  }
};

module.exports.getProduct = async (req, res) => {
  try {
    // Business data (products/categories/codes) is scoped by the tenant's
    // accountId, so every teammate sees the same catalog.
    const userId = req.user.accountId;

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const pageSize = Math.min(
      Math.max(parseInt(req.query.pageSize, 10) || 5, 1),
      1000,
    );
    const offset = (page - 1) * pageSize;
    const sortDir = req.query.sortDir === "asc" ? "ASC" : "DESC";

    const [rows, countRows] = await Promise.all([
      query(
        `
        SELECT
          p.id,
          p.name,
          p.description,
          p.company,
          p.brand,
          p.purchasePrice,
          p.tradePrice,
          p.salePrice,
          p.pricing,
          p.priceHistory,
          p.Price,
          p.sku,
          p.createdAt,
          p.image,
          p.Category,
          p.vendor,
          p.unit,
          p.reorderLevel,
          c.id AS category_id,
          c.name AS category_name
        FROM products p
        LEFT JOIN categories c
          ON c.id = p.Category
        WHERE p.user_id = ?
        ORDER BY p.createdAt ${sortDir}, p.id ${sortDir}
        LIMIT ? OFFSET ?
        `,
        [userId, pageSize, offset],
      ),

      query(
        `
        SELECT COUNT(*) AS count
        FROM products p
        WHERE p.user_id = ?
        `,
        [userId],
      ),
    ]);

    const enrichedProducts = await attachProductCodes(rows, userId);
    const Products = enrichedProducts.map((product) => ({
      ...product,
      Category: product.category_id
        ? {
            id: product.category_id,
            name: product.category_name,
          }
        : product.Category || null,
    }));

    const totalItems = Number(countRows[0]?.count || 0);
    const totalPages = Math.max(Math.ceil(totalItems / pageSize), 1);

    res.status(200).json({
      Products,
      pagination: {
        page,
        pageSize,
        totalItems,
        totalPages,
      },
    });
  } catch (error) {
    res.status(500).json({
      message: "Error getting products",
      error: error.message,
    });
  }
};

module.exports.RemoveProduct = async (req, res) => {
  try {
    const { productId } = req.params;
    // Business data (products/categories/codes) is scoped by the tenant's
    // accountId, so every teammate sees the same catalog.
    const userId = req.user.accountId;
    const ipAddress = req.ip;
    let deletedProduct;
    try {
      const rows = await query(
        "SELECT * FROM products WHERE id = ? AND user_id = ? LIMIT 1",
        [productId, userId],
      );
      deletedProduct = rows[0];
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    if (!deletedProduct) {
      return res.status(404).json({ message: "Product not found!" });
    }

    try {
      await query(
        "DELETE FROM product_codes WHERE product = ? AND user_id = ?",
        [productId, userId],
      );
      await query("DELETE FROM products WHERE id = ? AND user_id = ?", [
        productId,
        userId,
      ]);
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    await logActivity({
      action: "Delete Product",
      description: `Product ${deletedProduct.name}" was deleted.`,
      entity: "product",
      entityId: deletedProduct.id,
      userId: req.user.userId,
      ipAddress: ipAddress,
    });

    res.status(200).json({ message: "Product deleted successfully" });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Error deleting product", error: error.message });
  }
};

module.exports.EditProduct = async (req, res) => {
  try {
    const {
      name,
      description,
      company,
      brand,
      Category,
      purchasePrice,
      tradePrice,
      salePrice,
      salesPrice,
      Price,
      unit,
      vendor,
      reorderLevel,
    } = req.body;
    const { id } = req.params;
    // Business data (products/categories/codes) is scoped by the tenant's
    // accountId, so every teammate sees the same catalog.
    const userId = req.user.accountId;
    const ipAddress = req.ip;
    if (!name) {
      return res.status(400).json({ message: "Required fields missing" });
    }

    let resolvedCategoryId = Category ?? null;
    if (Category) {
      if (typeof Category === "string" && Category.trim() !== "") {
        const numericId = Number(Category);
        if (!Number.isNaN(numericId) && String(numericId) === Category.trim()) {
          resolvedCategoryId = numericId;
        } else {
          try {
            const rows = await query(
              "SELECT id FROM categories WHERE name = ? AND user_id = ? LIMIT 1",
              [Category.trim(), userId],
            );
            resolvedCategoryId = rows[0]?.id || null;
          } catch (err) {
            return res.status(500).json({
              success: false,
              message: "Database error",
              error: err,
            });
          }
        }
      }
      if (!resolvedCategoryId) {
        return res.status(404).json({ message: "Category not found" });
      }
    }

    let existingProduct;
    try {
      const rows = await query(
        "SELECT * FROM products WHERE id = ? AND user_id = ? LIMIT 1",
        [id, userId],
      );
      existingProduct = rows[0];
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }
    if (!existingProduct) {
      return res.status(404).json({ message: "Product not found." });
    }

    const currentPricing = safeJsonParse(existingProduct.pricing, {});
    const currentHistory = safeJsonParse(existingProduct.priceHistory, []);

    const hasSalePrice =
      salePrice !== undefined ||
      salesPrice !== undefined ||
      Price !== undefined;
    const hasPurchasePrice = purchasePrice !== undefined;
    const hasTradePrice = tradePrice !== undefined;

    const resolvedSalePrice = hasSalePrice
      ? toNumberOrUndefined(salePrice ?? salesPrice ?? Price)
      : undefined;
    const resolvedPurchasePrice = hasPurchasePrice
      ? toNumberOrUndefined(purchasePrice)
      : undefined;
    const resolvedTradePrice = hasTradePrice
      ? toNumberOrUndefined(tradePrice)
      : undefined;

    let nextVendor = existingProduct.vendor ?? null;
    if (vendor !== undefined) {
      nextVendor = vendor ? Number(vendor) || null : null;
      if (nextVendor) {
        const vendorRows = await query(
          "SELECT id FROM vendors WHERE id = ? AND user_id = ? LIMIT 1",
          [nextVendor, userId],
        );
        if (!vendorRows.length) {
          return res.status(404).json({ message: "Vendor not found" });
        }
      }
    }
    const reorderInput = toNumberOrUndefined(reorderLevel);

    const updates = {
      name,
      vendor: nextVendor,
      unit:
        unit === undefined
          ? existingProduct.unit || "Piece"
          : String(unit || "Piece").trim().slice(0, 50) || "Piece",
      reorderLevel:
        reorderInput === undefined
          ? existingProduct.reorderLevel ?? 50
          : Math.max(0, Math.floor(reorderInput)),
      description: description ?? existingProduct.description,
      company:
        (company || "").trim() ||
        existingProduct.company ||
        existingProduct.brand,
      brand: brand || existingProduct.brand,
      Category: resolvedCategoryId ?? existingProduct.Category,
      salePrice:
        resolvedSalePrice !== undefined
          ? resolvedSalePrice
          : existingProduct.salePrice,
      purchasePrice:
        resolvedPurchasePrice !== undefined
          ? resolvedPurchasePrice
          : existingProduct.purchasePrice,
      tradePrice:
        resolvedTradePrice !== undefined
          ? resolvedTradePrice
          : existingProduct.tradePrice,
      Price:
        resolvedSalePrice !== undefined
          ? resolvedSalePrice
          : existingProduct.Price,
    };

    let nextPricing = { ...currentPricing };
    if (hasSalePrice && resolvedSalePrice !== undefined) {
      nextPricing = { ...nextPricing, currentSalesPrice: resolvedSalePrice };
    }
    if (hasPurchasePrice && resolvedPurchasePrice !== undefined) {
      nextPricing = {
        ...nextPricing,
        currentPurchasePrice: resolvedPurchasePrice,
      };
    }
    if (hasTradePrice && resolvedTradePrice !== undefined) {
      nextPricing = { ...nextPricing, currentTradePrice: resolvedTradePrice };
    }

    let nextHistory = [...currentHistory];
    if (
      hasSalePrice &&
      resolvedSalePrice !== undefined &&
      resolvedSalePrice !== currentPricing?.currentSalesPrice
    ) {
      nextHistory = [
        ...nextHistory,
        { type: "sales", price: resolvedSalePrice },
      ];
    }
    if (
      hasPurchasePrice &&
      resolvedPurchasePrice !== undefined &&
      resolvedPurchasePrice !== currentPricing?.currentPurchasePrice
    ) {
      nextHistory = [
        ...nextHistory,
        { type: "purchase", price: resolvedPurchasePrice },
      ];
    }
    if (
      hasTradePrice &&
      resolvedTradePrice !== undefined &&
      resolvedTradePrice !== currentPricing?.currentTradePrice
    ) {
      nextHistory = [
        ...nextHistory,
        { type: "trade", price: resolvedTradePrice },
      ];
    }

    try {
      await query(
        "UPDATE products SET name = ?, description = ?, company = ?, brand = ?, Category = ?, purchasePrice = ?, tradePrice = ?, salePrice = ?, pricing = ?, priceHistory = ?, Price = ?, vendor = ?, unit = ?, reorderLevel = ? WHERE id = ? AND user_id = ?",
        [
          updates.name,
          updates.description,
          updates.company,
          updates.brand,
          updates.Category || null,
          updates.purchasePrice,
          updates.tradePrice,
          updates.salePrice,
          JSON.stringify(nextPricing || {}),
          JSON.stringify(nextHistory || []),
          updates.Price,
          updates.vendor,
          updates.unit,
          updates.reorderLevel,
          id,
          userId,
        ],
      );
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    if (updates.Category) {
      const productCodes = await query(
        "SELECT code, variantName FROM product_codes WHERE user_id = ? AND product = ?",
        [userId, id],
      );

      await ensureCategoryCodes({
        userId,
        categoryId: updates.Category,
        codes: productCodes,
      });
    }

    await logActivity({
      action: "Update Product",
      description: `Product "${updates.name}" was updated.`,
      entity: "product",
      entityId: id,
      userId: req.user.userId,
      ipAddress,
    });

    res.status(200).json({
      ...existingProduct,
      ...updates,
      pricing: nextPricing,
      priceHistory: nextHistory,
    });
  } catch (error) {
    console.error("Error updating product:", error);
    res
      .status(500)
      .json({ message: "Error updating product", error: error.message });
  }
};

module.exports.SearchProduct = async (req, res) => {
  try {
    const { query: searchQueryRaw } = req.query;
    // Business data (products/categories/codes) is scoped by the tenant's
    // accountId, so every teammate sees the same catalog.
    const userId = req.user.accountId;
    const searchQuery = String(searchQueryRaw || "").trim();

    if (!searchQuery) {
      return res.status(400).json({ message: "Query parameter is required" });
    }

    let products;
    try {
      products = await query(
        `SELECT DISTINCT p.*, c.id AS category_id, c.name AS category_name
         FROM products p
         LEFT JOIN categories c ON c.id = p.Category
         WHERE p.user_id = ?
           AND (
             p.name LIKE ?
             OR p.company LIKE ?
             OR p.brand LIKE ?
             OR c.name LIKE ?
             OR EXISTS (
               SELECT 1
               FROM product_codes pc
               WHERE pc.user_id = p.user_id
                 AND pc.product = p.id
                 AND (pc.code LIKE ? OR pc.variantName LIKE ?)
             )
           )`,
        [
          userId,
          `%${searchQuery}%`,
          `%${searchQuery}%`,
          `%${searchQuery}%`,
          `%${searchQuery}%`,
          `%${searchQuery}%`,
          `%${searchQuery}%`,
        ],
      );
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    const productsWithCategory = products.map((p) => ({
      ...p,
      Category: p.category_id
        ? { id: p.category_id, name: p.category_name }
        : null,
    }));
    const enrichedProducts = await attachProductCodes(
      productsWithCategory,
      userId,
    );

    res.json(enrichedProducts);
  } catch (error) {
    console.error(error);
    res
      .status(500)
      .json({ message: "Error finding product", error: error.message });
  }
};

module.exports.getTopProductsByQuantity = async (req, res) => {
  try {
    // Business data (products/categories/codes) is scoped by the tenant's
    // accountId, so every teammate sees the same catalog.
    const userId = req.user.accountId;
    let topProducts;
    try {
      topProducts = await query(
        "SELECT product, SUM(quantity) as quantity FROM product_codes WHERE user_id = ? GROUP BY product ORDER BY quantity DESC LIMIT 10",
        [userId],
      );
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    const productIds = topProducts.map((item) => item.product);
    const placeholders = productIds.map(() => "?").join(", ");
    const products = productIds.length
      ? await query(
          `SELECT id, name FROM products WHERE id IN (${placeholders}) AND user_id = ?`,
          [...productIds, userId],
        )
      : [];
    const productById = products.reduce((acc, product) => {
      acc[String(product.id)] = product;
      return acc;
    }, {});

    const resolved = topProducts.map((item) => ({
      _id: item.product,
      name: productById[String(item.product)]?.name || "Product",
      quantity: item.quantity,
    }));

    res.status(200).json({ success: true, topProducts: resolved });
  } catch (error) {
    res.status(500).json({
      message: "Error fetching products for chart",
      error: error.message,
    });
  }
};

module.exports.getProductCodesByProduct = async (req, res) => {
  try {
    // Business data (products/categories/codes) is scoped by the tenant's
    // accountId, so every teammate sees the same catalog.
    const userId = req.user.accountId;
    const { productId } = req.params;

    let product;
    try {
      const rows = await query(
        "SELECT id FROM products WHERE id = ? AND user_id = ? LIMIT 1",
        [productId, userId],
      );
      product = rows[0];
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }
    if (!product) {
      return res.status(404).json({ message: "Product not found" });
    }

    let codes;
    try {
      codes = await query(
        "SELECT * FROM product_codes WHERE product = ? AND user_id = ? ORDER BY createdAt ASC",
        [productId, userId],
      );
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    res.status(200).json({ success: true, productCodes: codes });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Error fetching product codes", error: error.message });
  }
};

module.exports.addProductCode = async (req, res) => {
  try {
    // Business data (products/categories/codes) is scoped by the tenant's
    // accountId, so every teammate sees the same catalog.
    const userId = req.user.accountId;
    const { productId } = req.params;
    const { code, variantName, quantity } = req.body;

    if (!code) {
      return res.status(400).json({ message: "Product code is required" });
    }

    let product;
    try {
      const rows = await query(
        "SELECT * FROM products WHERE id = ? AND user_id = ? LIMIT 1",
        [productId, userId],
      );
      product = rows[0];
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }
    if (!product) {
      return res.status(404).json({ message: "Product not found" });
    }

    let existing;
    try {
      const rows = await query(
        "SELECT id FROM product_codes WHERE user_id = ? AND product = ? AND code = ? LIMIT 1",
        [userId, productId, code],
      );
      existing = rows[0];
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }
    if (existing) {
      return res
        .status(400)
        .json({ message: "Product code already exists for this product" });
    }

    let insertResult;
    try {
      insertResult = await query(
        "INSERT INTO product_codes (user_id, product, code, variantName, quantity) VALUES (?, ?, ?, ?, ?)",
        [userId, productId, code, variantName || "", Number(quantity || 0)],
      );
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    const created = {
      id: insertResult.insertId,
      user_id: userId,
      product: Number(productId),
      code,
      variantName: variantName || "",
      quantity: Number(quantity || 0),
    };

    if (product.Category) {
      await ensureCategoryCodes({
        userId,
        categoryId: product.Category,
        codes: [created],
      });
    }

    res.status(201).json({ success: true, productCode: created });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Error creating product code", error: error.message });
  }
};

module.exports.updateProductCode = async (req, res) => {
  try {
    // Business data (products/categories/codes) is scoped by the tenant's
    // accountId, so every teammate sees the same catalog.
    const userId = req.user.accountId;
    const { codeId } = req.params;
    const { code, variantName, quantity } = req.body || {};

    let currentRecord;
    try {
      const rows = await query(
        "SELECT product, code, variantName FROM product_codes WHERE id = ? AND user_id = ? LIMIT 1",
        [codeId, userId],
      );
      currentRecord = rows[0];
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    if (!currentRecord) {
      return res.status(404).json({ message: "Product code not found" });
    }

    if (code) {
      let existing;
      try {
        const rows = await query(
          "SELECT id FROM product_codes WHERE id <> ? AND user_id = ? AND product = ? AND code = ? LIMIT 1",
          [codeId, userId, currentRecord.product, code],
        );
        existing = rows[0];
      } catch (err) {
        return res.status(500).json({
          success: false,
          message: "Database error",
          error: err,
        });
      }
      if (existing) {
        return res.status(400).json({
          message: "Product code already exists for this product",
        });
      }
    }

    const updates = {
      code: code !== undefined ? code : currentRecord.code,
      variantName:
        variantName !== undefined ? variantName : currentRecord.variantName,
      quantity: quantity !== undefined ? Number(quantity) : undefined,
    };

    try {
      await query(
        "UPDATE product_codes SET code = ?, variantName = ?, quantity = COALESCE(?, quantity) WHERE id = ? AND user_id = ?",
        [updates.code, updates.variantName, updates.quantity, codeId, userId],
      );
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    const updatedRows = await query(
      "SELECT * FROM product_codes WHERE id = ? AND user_id = ? LIMIT 1",
      [codeId, userId],
    );
    const updated = updatedRows[0];

    const productRecordRows = await query(
      "SELECT Category FROM products WHERE id = ? AND user_id = ? LIMIT 1",
      [updated.product, userId],
    );
    const productRecord = productRecordRows[0];

    if (productRecord?.Category) {
      await ensureCategoryCodes({
        userId,
        categoryId: productRecord.Category,
        codes: [updated],
      });
    }

    res.status(200).json({ success: true, productCode: updated });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Error updating product code", error: error.message });
  }
};

module.exports.deleteProductCode = async (req, res) => {
  try {
    // Business data (products/categories/codes) is scoped by the tenant's
    // accountId, so every teammate sees the same catalog.
    const userId = req.user.accountId;
    const { codeId } = req.params;

    let deleted;
    try {
      const rows = await query(
        "SELECT id FROM product_codes WHERE id = ? AND user_id = ? LIMIT 1",
        [codeId, userId],
      );
      deleted = rows[0];
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    if (!deleted) {
      return res.status(404).json({ message: "Product code not found" });
    }

    try {
      await query("DELETE FROM product_codes WHERE id = ? AND user_id = ?", [
        codeId,
        userId,
      ]);
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    res.status(200).json({ success: true, message: "Product code deleted" });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Error deleting product code", error: error.message });
  }
};

const mapCodeLookupRow = (row, userId) => ({
  productCode: {
    id: row.codeId,
    user_id: userId,
    product: row.product,
    code: row.code,
    variantName: row.variantName,
    quantity: row.codeQuantity,
  },
  product: {
    id: row.productId,
    name: row.name,
    description: row.description,
    company: row.company,
    brand: row.brand,
    Category: row.Category,
    purchasePrice: row.purchasePrice,
    tradePrice: row.tradePrice,
    salePrice: row.salePrice,
    Price: row.Price,
    image: row.image,
  },
});

module.exports.lookupProductCodeByCode = async (req, res) => {
  try {
    // Business data (products/categories/codes) is scoped by the tenant's
    // accountId, so every teammate sees the same catalog.
    const userId = req.user.accountId;
    const rawCode = String(req.query.code || "").trim();

    if (!rawCode) {
      return res.status(400).json({ success: false, message: "Code is required" });
    }

    let rows;
    try {
      rows = await query(
        `SELECT
           pc.id AS codeId, pc.product, pc.code, pc.variantName, pc.quantity AS codeQuantity,
           p.id AS productId, p.name, p.description, p.company, p.brand, p.Category,
           p.purchasePrice, p.tradePrice, p.salePrice, p.Price, p.image
         FROM product_codes pc
         INNER JOIN products p ON p.id = pc.product AND p.user_id = pc.user_id
         WHERE pc.user_id = ? AND pc.code = ?`,
        [userId, rawCode],
      );
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    if (!rows.length) {
      return res
        .status(404)
        .json({ success: false, message: "No product found for this code" });
    }

    if (rows.length === 1) {
      return res.status(200).json({
        success: true,
        match: "single",
        ...mapCodeLookupRow(rows[0], userId),
      });
    }

    return res.status(200).json({
      success: true,
      match: "multiple",
      options: rows.map((row) => mapCodeLookupRow(row, userId)),
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Error looking up product code", error: error.message });
  }
};

const generateUniqueCodeValue = async (userId) => {
  // On a tenant's first-ever barcode, the raw upsert's insertId is the new
  // row's auto-increment id rather than the sequence — nextCounterValue
  // handles that distinction so labels never start at a random number.
  const seq = await nextCounterValue("barcode", userId);

  return `LB${String(userId).padStart(4, "0")}${String(seq).padStart(8, "0")}`;
};

module.exports.generateProductCode = async (req, res) => {
  try {
    // Business data (products/categories/codes) is scoped by the tenant's
    // accountId, so every teammate sees the same catalog.
    const userId = req.user.accountId;
    const { productId } = req.params;
    const { variantName, quantity } = req.body || {};

    let product;
    try {
      const rows = await query(
        "SELECT * FROM products WHERE id = ? AND user_id = ? LIMIT 1",
        [productId, userId],
      );
      product = rows[0];
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }
    if (!product) {
      return res.status(404).json({ message: "Product not found" });
    }

    const code = await generateUniqueCodeValue(userId);

    let insertResult;
    try {
      insertResult = await query(
        "INSERT INTO product_codes (user_id, product, code, variantName, quantity) VALUES (?, ?, ?, ?, ?)",
        [userId, productId, code, variantName || "", Number(quantity || 0)],
      );
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    const created = {
      id: insertResult.insertId,
      user_id: userId,
      product: Number(productId),
      code,
      variantName: variantName || "",
      quantity: Number(quantity || 0),
    };

    if (product.Category) {
      await ensureCategoryCodes({
        userId,
        categoryId: product.Category,
        codes: [created],
      });
    }

    res.status(201).json({ success: true, productCode: created });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Error generating product code", error: error.message });
  }
};

// GET /product/:productId/summary — one round trip for the product detail
// panel: codes, stock by warehouse (sellable vs. held), recent ledger entries
// and lifetime sold/purchased quantities.
module.exports.getProductSummary = async (req, res) => {
  try {
    const accountId = req.user.accountId;
    const { productId } = req.params;

    const productRows = await query(
      "SELECT * FROM products WHERE id = ? AND user_id = ? LIMIT 1",
      [productId, accountId],
    );
    const product = productRows[0];
    if (!product) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }

    const codes = await query(
      "SELECT id, code, variantName, quantity FROM product_codes WHERE product = ? AND user_id = ? ORDER BY id ASC",
      [productId, accountId],
    );
    const codeIds = codes.map((c) => c.id);

    let warehouses = [];
    let transactions = [];
    if (codeIds.length) {
      const marks = codeIds.map(() => "?").join(", ");
      warehouses = await query(
        `SELECT b.warehouse_id AS warehouseId, w.name AS warehouseName,
                SUM(CASE WHEN b.status = 'AVAILABLE' THEN b.quantity ELSE 0 END) AS available,
                SUM(CASE WHEN b.status IN ('RESERVED', 'PICKED') THEN b.quantity ELSE 0 END) AS reserved
         FROM inventory_batches b
         LEFT JOIN warehouses w ON w.id = b.warehouse_id
         WHERE b.user_id = ? AND b.product_code_id IN (${marks})
         GROUP BY b.warehouse_id, w.name
         ORDER BY w.name ASC`,
        [accountId, ...codeIds],
      );
      transactions = await query(
        `SELECT t.id, t.type, t.quantity, t.reason, t.reference_type AS referenceType,
                t.createdAt, t.warehouse_id AS warehouseId, w.name AS warehouseName,
                pc.code, pc.variantName
         FROM inventory_transactions t
         LEFT JOIN warehouses w ON w.id = t.warehouse_id
         LEFT JOIN product_codes pc ON pc.id = t.product_code_id
         WHERE t.user_id = ? AND t.product_code_id IN (${marks})
         ORDER BY t.createdAt DESC, t.id DESC
         LIMIT 10`,
        [accountId, ...codeIds],
      );
    }

    const soldRows = await query(
      "SELECT COALESCE(SUM(quantity), 0) AS qty FROM sale_items WHERE product = ? AND user_id = ?",
      [productId, accountId],
    );
    const purchasedRows = await query(
      `SELECT COALESCE(SUM(oi.quantity), 0) AS qty
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
       WHERE oi.product = ? AND oi.user_id = ? AND o.cancelled = 0`,
      [productId, accountId],
    );

    const totalQuantity = codes.reduce((sum, c) => sum + Number(c.quantity || 0), 0);
    let categoryName = null;
    if (product.Category) {
      const categoryRows = await query(
        "SELECT name FROM categories WHERE id = ? AND user_id = ? LIMIT 1",
        [product.Category, accountId],
      );
      categoryName = categoryRows[0]?.name || null;
    }
    return res.status(200).json({
      success: true,
      summary: {
        product: {
          id: product.id,
          name: product.name,
          categoryName,
          code: codes[0]?.code || null,
          purchasePrice: Number(product.purchasePrice) || 0,
          tradePrice: Number(product.tradePrice) || 0,
          salePrice: Number(product.salePrice) || 0,
          unit: product.unit || null,
          vendor: product.vendor || null,
          reorderLevel: Number(product.reorderLevel) || 0,
        },
        codes: codes.map((c) => ({ ...c, quantity: Number(c.quantity || 0) })),
        totalQuantity,
        warehouses: warehouses.map((w) => ({
          ...w,
          available: Number(w.available || 0),
          reserved: Number(w.reserved || 0),
        })),
        transactions,
        soldQuantity: Number(soldRows[0]?.qty || 0),
        purchasedQuantity: Number(purchasedRows[0]?.qty || 0),
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Error loading product summary",
      error: error.message,
    });
  }
};
