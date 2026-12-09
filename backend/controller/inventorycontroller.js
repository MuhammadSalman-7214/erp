const query = require("../libs/dbQuery.js");
const { receiveStock, adjustStock } = require("../services/inventoryEngine");
const { hasWarehouseAccess } = require("../libs/warehouseAccess");

module.exports.addOrUpdateInventory = async (req, res) => {
  try {
    const { productCode, quantity } = req.body;
    const userId = req.user.accountId;

    if (!productCode || quantity === undefined) {
      return res
        .status(400)
        .json({ success: false, message: "Product code and quantity are required" });
    }

    let codeRecord;
    try {
      const rows = await query(
        "SELECT * FROM product_codes WHERE id = ? AND user_id = ? LIMIT 1",
        [productCode, userId],
      );
      codeRecord = rows[0];
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }
    if (!codeRecord) {
      return res
        .status(404)
        .json({ success: false, message: "Product code not found" });
    }

    try {
      await query(
        "UPDATE product_codes SET quantity = ? WHERE id = ? AND user_id = ?",
        [Number(quantity), productCode, userId],
      );
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    let inventory;
    try {
      const rows = await query(
        "SELECT * FROM inventory WHERE productCode = ? AND user_id = ? LIMIT 1",
        [productCode, userId],
      );
      inventory = rows[0];
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    const nextQuantity = Number(quantity);
    const nextStatus =
      nextQuantity === 0
        ? "out-of-stock"
        : nextQuantity < 10
          ? "low-stock"
          : "in-stock";

    if (inventory) {
      try {
        await query(
          "UPDATE inventory SET quantity = ?, status = ?, lastUpdated = ? WHERE id = ? AND user_id = ?",
          [nextQuantity, nextStatus, new Date(), inventory.id, userId],
        );
      } catch (err) {
        return res.status(500).json({
          success: false,
          message: "Database error",
          error: err,
        });
      }
      inventory = {
        ...inventory,
        quantity: nextQuantity,
        status: nextStatus,
        lastUpdated: new Date(),
      };
    } else {
      let insertResult;
      try {
        insertResult = await query(
          "INSERT INTO inventory (user_id, productCode, quantity, status, lastUpdated) VALUES (?, ?, ?, ?, ?)",
          [userId, productCode, nextQuantity, nextStatus, new Date()],
        );
      } catch (err) {
        return res.status(500).json({
          success: false,
          message: "Database error",
          error: err,
        });
      }
      inventory = {
        id: insertResult.insertId,
        user_id: userId,
        productCode,
        quantity: nextQuantity,
        status: nextStatus,
        lastUpdated: new Date(),
      };
    }

    res.status(200).json({
      success: true,
      message: "Inventory updated successfully",
      inventory,
    });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: "Error updating inventory", error });
  }
};

module.exports.getAllInventory = async (req, res) => {
  try {
    const userId = req.user.accountId;
    let inventories;
    try {
      inventories = await query(
        "SELECT i.*, pc.id AS productCode_id, pc.product AS productCode_product, pc.code AS productCode_code, pc.variantName AS productCode_variantName, pc.quantity AS productCode_quantity FROM inventory i LEFT JOIN product_codes pc ON pc.id = i.productCode WHERE i.user_id = ?",
        [userId],
      );
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }
    const formatted = inventories.map((row) => ({
      ...row,
      productCode: row.productCode_id
        ? {
            id: row.productCode_id,
            product: row.productCode_product,
            code: row.productCode_code,
            variantName: row.productCode_variantName,
            quantity: row.productCode_quantity,
          }
        : null,
    }));

    res.status(200).json({ success: true, inventories: formatted });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: "Error fetching inventory", error });
  }
};

module.exports.getInventoryByProduct = async (req, res) => {
  try {
    const { productCodeId } = req.params;
    const userId = req.user.accountId;

    let inventory;
    try {
      const rows = await query(
        "SELECT i.*, pc.id AS productCode_id, pc.product AS productCode_product, pc.code AS productCode_code, pc.variantName AS productCode_variantName, pc.quantity AS productCode_quantity FROM inventory i LEFT JOIN product_codes pc ON pc.id = i.productCode WHERE i.productCode = ? AND i.user_id = ? LIMIT 1",
        [productCodeId, userId],
      );
      inventory = rows[0];
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    if (!inventory) {
      return res.status(404).json({
        success: false,
        message: "Inventory not found for this product code",
      });
    }

    res.status(200).json({
      success: true,
      inventory: {
        ...inventory,
        productCode: inventory.productCode_id
          ? {
              id: inventory.productCode_id,
              product: inventory.productCode_product,
              code: inventory.productCode_code,
              variantName: inventory.productCode_variantName,
              quantity: inventory.productCode_quantity,
            }
          : null,
      },
    });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: "Error fetching inventory", error });
  }
};

module.exports.deleteInventory = async (req, res) => {
  try {
    const { productCodeId } = req.params;
    const userId = req.user.accountId;

    let inventory;
    try {
      const rows = await query(
        "SELECT * FROM inventory WHERE productCode = ? AND user_id = ? LIMIT 1",
        [productCodeId, userId],
      );
      inventory = rows[0];
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    if (!inventory) {
      return res
        .status(404)
        .json({ success: false, message: "Inventory not found" });
    }

    try {
      await query("DELETE FROM inventory WHERE id = ? AND user_id = ?", [
        inventory.id,
        userId,
      ]);
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    res
      .status(200)
      .json({ success: true, message: "Inventory deleted successfully" });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: "Error deleting inventory", error });
  }
};

// POST /inventory/adjust — manual stock correction for one product code in
// one warehouse. Goes through the inventory engine so the ledger, the batch
// balance and the product_codes rollup stay in step.
//   quantityDelta > 0  -> booked as a receipt into a new/matching batch
//   quantityDelta < 0  -> taken from AVAILABLE batches, soonest expiry first
module.exports.adjustProductStock = async (req, res) => {
  try {
    const accountId = req.user.accountId;
    const { productCodeId, warehouseId, quantityDelta, reason } = req.body;
    const delta = Number(quantityDelta);
    if (!Number.isFinite(delta) || delta === 0) {
      return res.status(400).json({ success: false, message: "Adjustment must be a non-zero number" });
    }
    const note = String(reason || "").trim().slice(0, 500);
    if (!note) {
      return res.status(400).json({ success: false, message: "A reason is required" });
    }

    const codeRows = await query(
      "SELECT id FROM product_codes WHERE id = ? AND user_id = ? LIMIT 1",
      [productCodeId, accountId],
    );
    if (!codeRows[0]) {
      return res.status(404).json({ success: false, message: "Product code not found" });
    }
    const warehouseRows = await query(
      "SELECT id FROM warehouses WHERE id = ? AND user_id = ? AND is_active = 1 LIMIT 1",
      [warehouseId, accountId],
    );
    if (!warehouseRows[0]) {
      return res.status(404).json({ success: false, message: "Warehouse not found" });
    }
    if (!(await hasWarehouseAccess(req.user, warehouseId))) {
      return res.status(403).json({ success: false, message: "You do not have access to this warehouse" });
    }

    const common = {
      accountId,
      performedBy: req.user.userId,
      referenceType: "MANUAL_ADJUSTMENT",
      reason: note,
    };

    if (delta > 0) {
      await receiveStock({ ...common, productCodeId, warehouseId, quantity: delta });
    } else {
      let remaining = Math.abs(delta);
      const batches = await query(
        `SELECT id, quantity FROM inventory_batches
         WHERE user_id = ? AND product_code_id = ? AND warehouse_id = ? AND status = 'AVAILABLE' AND quantity > 0
         ORDER BY (expiry_date IS NULL), expiry_date ASC, received_at ASC, id ASC`,
        [accountId, productCodeId, warehouseId],
      );
      const available = batches.reduce((sum, b) => sum + Number(b.quantity), 0);
      if (available < remaining) {
        return res.status(400).json({
          success: false,
          message: `Only ${available} available in this warehouse; can't remove ${remaining}.`,
        });
      }
      for (const batch of batches) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, Number(batch.quantity));
        await adjustStock({ ...common, batchId: batch.id, quantityDelta: -take });
        remaining -= take;
      }
    }

    const updated = await query(
      "SELECT id, quantity FROM product_codes WHERE id = ? AND user_id = ? LIMIT 1",
      [productCodeId, accountId],
    );
    return res.status(200).json({
      success: true,
      message: "Stock adjusted",
      productCode: { id: updated[0].id, quantity: Number(updated[0].quantity) },
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Error adjusting stock",
    });
  }
};
