const query = require("../libs/dbQuery.js");
const { withTransaction } = require("../libs/transaction.js");
const logActivity = require("../libs/logger");
const { getNextInvoiceNumber } = require("../libs/invoiceNumber");
const { receiveStock } = require("../services/inventoryEngine");
const {
  hasWarehouseAccess,
  getAccessibleWarehouseIds,
  isWarehouseScoped,
} = require("../libs/warehouseAccess");
const { canDecideReceivingCondition } = require("../middleware/Authmiddleware");
const { verifyScannedProductCode } = require("../libs/scanVerification");

const CONDITION_STATUSES = ["ACCEPTED", "DAMAGED", "REJECTED", "QUARANTINE"];
// Set on lines left unprocessed when a receipt is closed as a short shipment.
// Deliberately NOT ACCEPTED, so it never counts toward received quantity.
const NOT_RECEIVED_STATUS = "NOT_RECEIVED";
const BATCH_STATUS_BY_CONDITION = {
  ACCEPTED: "AVAILABLE",
  DAMAGED: "DAMAGED",
  REJECTED: "REJECTED",
  QUARANTINE: "QUARANTINE",
};

// Best-effort: a discrepancy notification must never block or fail the
// actual receiving transaction it's reporting on.
const notifyDiscrepancy = async (req, { receipt, line, condition, overReceived }) => {
  try {
    const recipients = await query(
      "SELECT id FROM users WHERE account_id = ? AND role IN ('admin', 'manager')",
      [req.user.accountId],
    );
    if (!recipients.length) return;

    const label = overReceived ? "Over-received" : condition;
    const name = `${label} on ${receipt.receipt_no}: ${line.productName} (qty ${line.received_qty})`;
    const io = req.app.get("io");

    for (const recipient of recipients) {
      const result = await query(
        "INSERT INTO notifications (name, type, user_id, `read`) VALUES (?, 'receiving_discrepancy', ?, 0)",
        [name, recipient.id],
      );
      io?.emit("newNotification", {
        id: result.insertId,
        name,
        type: "receiving_discrepancy",
        user_id: recipient.id,
        read: false,
      });
    }
  } catch (error) {
    console.error("Failed to create receiving discrepancy notification:", error.message);
  }
};

const getHydratedLines = async (accountId, receiptId) =>
  query(
    `SELECT gl.*, pc.code AS productCodeValue, pc.variantName, p.name AS productName,
            oi.quantity AS orderItemQuantity, wl.name AS locationName, wl.code AS locationCode
     FROM goods_receipt_lines gl
     INNER JOIN product_codes pc ON pc.id = gl.product_code_id AND pc.user_id = gl.user_id
     INNER JOIN products p ON p.id = pc.product AND p.user_id = gl.user_id
     LEFT JOIN order_items oi ON oi.id = gl.order_item_id
     LEFT JOIN warehouse_locations wl ON wl.id = gl.location_id AND wl.user_id = gl.user_id
     WHERE gl.receipt_id = ? AND gl.user_id = ?
     ORDER BY gl.id ASC`,
    [receiptId, accountId],
  );

module.exports.createReceipt = async (req, res) => {
  try {
    const accountId = req.user.accountId;
    const { orderId, warehouseId } = req.body;

    const orderRows = await query(
      "SELECT * FROM orders WHERE id = ? AND user_id = ? LIMIT 1",
      [orderId, accountId],
    );
    const order = orderRows[0];
    if (!order) {
      return res.status(404).json({ message: "Purchase order not found" });
    }
    if (order.status === "cancelled") {
      return res.status(400).json({ message: "Cannot receive a cancelled order" });
    }
    if (order.status === "delivered") {
      return res.status(400).json({ message: "This order has already been fully delivered" });
    }

    const warehouseRows = await query(
      "SELECT id FROM warehouses WHERE id = ? AND user_id = ? LIMIT 1",
      [warehouseId, accountId],
    );
    if (!warehouseRows.length) {
      return res.status(404).json({ message: "Warehouse not found" });
    }

    const allowed = await hasWarehouseAccess(req.user, warehouseId);
    if (!allowed) {
      return res.status(403).json({ message: "You do not have access to this warehouse" });
    }

    // Two open receipts for the same order could each accept the full ordered
    // quantity (the accepted-so-far total only counts processed lines), so
    // stock would double with no over-receipt warning. One open receipt per
    // order; the existing one is returned so the UI can resume it.
    const openRows = await query(
      "SELECT id, receipt_no FROM goods_receipts WHERE order_id = ? AND user_id = ? AND status <> 'COMPLETED' LIMIT 1",
      [orderId, accountId],
    );
    if (openRows.length) {
      return res.status(409).json({
        message: `Receipt ${openRows[0].receipt_no} is already in progress for this order. Finish or complete it first.`,
        existingReceiptId: openRows[0].id,
      });
    }

    const orderItems = await query(
      "SELECT * FROM order_items WHERE order_id = ? AND user_id = ?",
      [orderId, accountId],
    );
    if (!orderItems.length) {
      return res.status(400).json({ message: "This order has no line items to receive" });
    }

    // Sum already-accepted quantities per order item across ALL receipts for
    // this order (not just a new one), so re-receiving a partially-received
    // order can never let the total accepted exceed what was ordered.
    const acceptedRows = await query(
      `SELECT gl.order_item_id, SUM(gl.received_qty) AS acceptedQty
       FROM goods_receipt_lines gl
       INNER JOIN goods_receipts gr ON gr.id = gl.receipt_id
       WHERE gr.order_id = ? AND gl.user_id = ? AND gl.condition_status = 'ACCEPTED'
       GROUP BY gl.order_item_id`,
      [orderId, accountId],
    );
    const acceptedByItem = new Map(
      acceptedRows.map((row) => [row.order_item_id, Number(row.acceptedQty) || 0]),
    );

    const pendingItems = orderItems.filter(
      (item) => Number(item.quantity) - (acceptedByItem.get(item.id) || 0) > 0,
    );
    if (!pendingItems.length) {
      return res.status(400).json({
        message: "All items on this order have already been received",
      });
    }

    const receiptNo = await getNextInvoiceNumber("GR", accountId);

    const receiptResult = await query(
      "INSERT INTO goods_receipts (user_id, warehouse_id, order_id, receipt_no, status, received_by) VALUES (?, ?, ?, ?, 'IN_PROGRESS', ?)",
      [accountId, warehouseId, orderId, receiptNo, req.user.userId],
    );
    const receiptId = receiptResult.insertId;

    for (const item of pendingItems) {
      const outstandingQty = Number(item.quantity) - (acceptedByItem.get(item.id) || 0);
      await query(
        "INSERT INTO goods_receipt_lines (user_id, receipt_id, order_item_id, product_code_id, expected_qty, received_qty, condition_status) VALUES (?, ?, ?, ?, ?, 0, 'PENDING')",
        [accountId, receiptId, item.id, item.productCode, outstandingQty],
      );
    }

    await logActivity({
      action: "Create Goods Receipt",
      description: `Goods receipt ${receiptNo} started for order #${orderId}.`,
      entity: "goods_receipt",
      entityId: receiptId,
      userId: req.user.userId,
      ipAddress: req.ip,
    });

    const receiptRows = await query("SELECT * FROM goods_receipts WHERE id = ? LIMIT 1", [
      receiptId,
    ]);
    const lines = await getHydratedLines(accountId, receiptId);

    res.status(201).json({ success: true, receipt: receiptRows[0], lines });
  } catch (error) {
    res.status(500).json({ message: "Error creating goods receipt", error: error.message });
  }
};

module.exports.getReceipts = async (req, res) => {
  try {
    const accountId = req.user.accountId;
    const { status, warehouseId } = req.query;

    const conditions = ["gr.user_id = ?"];
    const params = [accountId];
    if (status) {
      conditions.push("gr.status = ?");
      params.push(status);
    }
    if (warehouseId) {
      conditions.push("gr.warehouse_id = ?");
      params.push(warehouseId);
    }

    if (await isWarehouseScoped(req.user)) {
      const accessibleIds = await getAccessibleWarehouseIds(req.user);
      if (!accessibleIds.length) {
        return res.status(200).json({ success: true, receipts: [] });
      }
      conditions.push(`gr.warehouse_id IN (${accessibleIds.map(() => "?").join(", ")})`);
      params.push(...accessibleIds);
    }

    const receipts = await query(
      `SELECT gr.*, w.name AS warehouseName,
              v.name AS vendorName,
              ru.name AS receivedByName,
              (SELECT COALESCE(SUM(gl.received_qty), 0) FROM goods_receipt_lines gl
                WHERE gl.receipt_id = gr.id AND gl.condition_status = 'ACCEPTED') AS acceptedQty,
              (SELECT GROUP_CONCAT(DISTINCT wl.name ORDER BY wl.name SEPARATOR ', ')
                FROM goods_receipt_lines gl2
                INNER JOIN warehouse_locations wl ON wl.id = gl2.location_id
                WHERE gl2.receipt_id = gr.id) AS locationNames
       FROM goods_receipts gr
       INNER JOIN warehouses w ON w.id = gr.warehouse_id
       LEFT JOIN orders o ON o.id = gr.order_id AND o.user_id = gr.user_id
       LEFT JOIN vendors v ON v.id = o.vendor AND v.user_id = gr.user_id
       LEFT JOIN users ru ON ru.id = gr.received_by
       WHERE ${conditions.join(" AND ")}
       ORDER BY gr.createdAt DESC`,
      params,
    );

    res.status(200).json({ success: true, receipts });
  } catch (error) {
    res.status(500).json({ message: "Error fetching goods receipts", error: error.message });
  }
};

module.exports.getReceiptById = async (req, res) => {
  try {
    const accountId = req.user.accountId;
    const { id } = req.params;

    const rows = await query(
      "SELECT * FROM goods_receipts WHERE id = ? AND user_id = ? LIMIT 1",
      [id, accountId],
    );
    const receipt = rows[0];
    if (!receipt) {
      return res.status(404).json({ message: "Goods receipt not found" });
    }

    const allowed = await hasWarehouseAccess(req.user, receipt.warehouse_id);
    if (!allowed) {
      return res.status(403).json({ message: "You do not have access to this warehouse" });
    }

    const lines = await getHydratedLines(accountId, id);
    res.status(200).json({ success: true, receipt, lines });
  } catch (error) {
    res.status(500).json({ message: "Error fetching goods receipt", error: error.message });
  }
};

module.exports.updateReceiptLine = async (req, res) => {
  try {
    const accountId = req.user.accountId;
    const { receiptId, lineId } = req.params;
    const {
      receivedQty,
      batchNo,
      expiryDate,
      condition,
      locationId,
      confirmOverReceipt,
    } = req.body;

    const receiptRows = await query(
      "SELECT * FROM goods_receipts WHERE id = ? AND user_id = ? LIMIT 1",
      [receiptId, accountId],
    );
    const receipt = receiptRows[0];
    if (!receipt) {
      return res.status(404).json({ message: "Goods receipt not found" });
    }
    if (receipt.status === "COMPLETED") {
      return res.status(400).json({ message: "This goods receipt is already completed" });
    }

    const allowed = await hasWarehouseAccess(req.user, receipt.warehouse_id);
    if (!allowed) {
      return res.status(403).json({ message: "You do not have access to this warehouse" });
    }

    const lineRows = await query(
      "SELECT * FROM goods_receipt_lines WHERE id = ? AND receipt_id = ? AND user_id = ? LIMIT 1",
      [lineId, receiptId, accountId],
    );
    const line = lineRows[0];
    if (!line) {
      return res.status(404).json({ message: "Goods receipt line not found" });
    }
    if (line.condition_status !== "PENDING") {
      return res.status(400).json({
        message: "This line has already been processed and cannot be changed",
      });
    }

    if (!CONDITION_STATUSES.includes(condition)) {
      return res.status(400).json({
        message: `condition must be one of: ${CONDITION_STATUSES.join(", ")}`,
      });
    }

    if (condition !== "ACCEPTED" && !canDecideReceivingCondition(req.user)) {
      return res.status(403).json({
        message:
          "Only a quality-tagged team member can mark items damaged, rejected, or quarantined.",
      });
    }

    const qty = Number(receivedQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({ message: "receivedQty must be a positive number" });
    }

    const scanFailure = await verifyScannedProductCode({
      accountId,
      productCodeId: line.product_code_id,
      scannedCode: req.body.scannedCode,
    });
    if (scanFailure) {
      return res.status(scanFailure.status).json(scanFailure.body);
    }

    // Bins are optional in the warehouse setup ("skip them if you keep all
    // stock in one place"), so a putaway location is only demanded once the
    // warehouse actually has locations to choose from.
    if (condition === "ACCEPTED" && !locationId) {
      const binRows = await query(
        "SELECT COUNT(*) AS count FROM warehouse_locations WHERE warehouse_id = ? AND user_id = ?",
        [receipt.warehouse_id, accountId],
      );
      if (Number(binRows[0]?.count || 0) > 0) {
        return res.status(400).json({
          message: "A putaway location is required to accept stock into inventory",
        });
      }
    }

    if (locationId) {
      const locRows = await query(
        "SELECT id FROM warehouse_locations WHERE id = ? AND warehouse_id = ? AND user_id = ? LIMIT 1",
        [locationId, receipt.warehouse_id, accountId],
      );
      if (!locRows.length) {
        return res.status(400).json({ message: "Location not found in this warehouse" });
      }
    }

    // You cannot record more than is still expected on this line (a line that
    // was partly processed only has its remainder left).
    const overReceived = qty > Number(line.expected_qty);
    if (overReceived) {
      return res.status(400).json({
        message: `Only ${Number(line.expected_qty)} left to receive on this item. You entered ${qty}.`,
        overReceived: true,
        expectedQty: Number(line.expected_qty),
      });
    }

    const batchStatus = BATCH_STATUS_BY_CONDITION[condition];

    let engineResult = null;
    if (condition === "ACCEPTED") {
      engineResult = await receiveStock({
        accountId,
        productCodeId: line.product_code_id,
        warehouseId: receipt.warehouse_id,
        locationId: locationId || null,
        quantity: qty,
        batchNo: batchNo || null,
        expiryDate: expiryDate || null,
        referenceType: "goods_receipt_line",
        referenceId: line.id,
        performedBy: req.user.userId,
        reason: `Goods receipt ${receipt.receipt_no}`,
        idempotencyKey: `grl-${line.id}`,
        status: batchStatus,
      });
    } else {
      // Damaged/rejected/quarantined stock is still recorded in the
      // inventory ledger for traceability, just never rolled into sellable
      // product_codes.quantity (inventoryEngine handles that distinction).
      engineResult = await receiveStock({
        accountId,
        productCodeId: line.product_code_id,
        warehouseId: receipt.warehouse_id,
        locationId: locationId || null,
        quantity: qty,
        batchNo: batchNo || null,
        expiryDate: expiryDate || null,
        referenceType: "goods_receipt_line",
        referenceId: line.id,
        performedBy: req.user.userId,
        reason: `Goods receipt ${receipt.receipt_no} — ${condition.toLowerCase()}`,
        idempotencyKey: `grl-${line.id}`,
        status: batchStatus,
      });
    }

    // A line can be split across conditions (e.g. 100 expected = 90 accepted
    // + 10 damaged). Recording only part of the quantity closes just that part
    // and leaves the remainder as a new PENDING line; nothing is final until
    // the receipt itself is completed.
    const remainingQty = Math.round((Number(line.expected_qty) - qty) * 100) / 100;
    const isSplit = remainingQty > 0;
    await withTransaction(async (txQuery) => {
      await txQuery(
        "UPDATE goods_receipt_lines SET expected_qty = ?, received_qty = ?, batch_no = ?, expiry_date = ?, condition_status = ?, location_id = ? WHERE id = ? AND user_id = ?",
        [
          isSplit ? qty : line.expected_qty,
          qty,
          batchNo || null,
          expiryDate || null,
          condition,
          locationId || null,
          lineId,
          accountId,
        ],
      );
      if (isSplit) {
        await txQuery(
          "INSERT INTO goods_receipt_lines (user_id, receipt_id, order_item_id, product_code_id, expected_qty, received_qty, condition_status) VALUES (?, ?, ?, ?, ?, 0, 'PENDING')",
          [accountId, receiptId, line.order_item_id, line.product_code_id, remainingQty],
        );
      }
    });

    await logActivity({
      action: "Update Goods Receipt Line",
      description: `Line on receipt ${receipt.receipt_no} marked ${condition} (qty ${qty}).`,
      entity: "goods_receipt_line",
      entityId: Number(lineId),
      userId: req.user.userId,
      ipAddress: req.ip,
    });

    const updatedLines = await getHydratedLines(accountId, receiptId);
    const updatedLine = updatedLines.find((l) => l.id === Number(lineId));

    if (condition !== "ACCEPTED" || overReceived) {
      notifyDiscrepancy(req, { receipt, line: updatedLine, condition, overReceived });
    }

    res.status(200).json({
      success: true,
      line: updatedLine,
      lines: updatedLines,
      overReceived,
      alreadyProcessed: engineResult.alreadyProcessed,
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({
      message: error.message || "Error updating receipt line",
    });
  }
};

module.exports.completeReceipt = async (req, res) => {
  try {
    const accountId = req.user.accountId;
    const { id } = req.params;

    const receiptRows = await query(
      "SELECT * FROM goods_receipts WHERE id = ? AND user_id = ? LIMIT 1",
      [id, accountId],
    );
    const receipt = receiptRows[0];
    if (!receipt) {
      return res.status(404).json({ message: "Goods receipt not found" });
    }
    if (receipt.status === "COMPLETED") {
      return res.status(400).json({ message: "This goods receipt is already completed" });
    }

    const allowed = await hasWarehouseAccess(req.user, receipt.warehouse_id);
    if (!allowed) {
      return res.status(403).json({ message: "You do not have access to this warehouse" });
    }

    const lineStatusRows = await query(
      "SELECT condition_status, COUNT(*) AS count FROM goods_receipt_lines WHERE receipt_id = ? AND user_id = ? GROUP BY condition_status",
      [id, accountId],
    );
    const pendingCount = Number(
      lineStatusRows.find((row) => row.condition_status === "PENDING")?.count || 0,
    );
    const processedCount = lineStatusRows
      .filter((row) => row.condition_status !== "PENDING")
      .reduce((sum, row) => sum + Number(row.count), 0);

    if (processedCount === 0) {
      return res.status(400).json({
        message: "Process at least one line before completing this receipt",
      });
    }

    const allowPartial = (req.body || {}).allowPartial === true;
    if (pendingCount > 0 && !allowPartial) {
      return res.status(409).json({
        message: `${pendingCount} line(s) have not been processed. Process them, or complete anyway to record them as not received.`,
        pendingLines: pendingCount,
      });
    }

    if (pendingCount > 0) {
      await query(
        "UPDATE goods_receipt_lines SET condition_status = ? WHERE receipt_id = ? AND user_id = ? AND condition_status = 'PENDING'",
        [NOT_RECEIVED_STATUS, id, accountId],
      );
    }

    await query("UPDATE goods_receipts SET status = 'COMPLETED' WHERE id = ? AND user_id = ?", [
      id,
      accountId,
    ]);

    if (receipt.order_id) {
      const orderItems = await query(
        "SELECT id, quantity FROM order_items WHERE order_id = ? AND user_id = ?",
        [receipt.order_id, accountId],
      );
      const acceptedRows = await query(
        `SELECT gl.order_item_id, SUM(gl.received_qty) AS acceptedQty
         FROM goods_receipt_lines gl
         INNER JOIN goods_receipts gr ON gr.id = gl.receipt_id
         WHERE gr.order_id = ? AND gl.user_id = ? AND gl.condition_status = 'ACCEPTED'
         GROUP BY gl.order_item_id`,
        [receipt.order_id, accountId],
      );
      const acceptedByItem = new Map(
        acceptedRows.map((row) => [row.order_item_id, Number(row.acceptedQty) || 0]),
      );
      const fullyReceived = orderItems.every(
        (item) => (acceptedByItem.get(item.id) || 0) >= Number(item.quantity),
      );
      const anyReceived = orderItems.some((item) => (acceptedByItem.get(item.id) || 0) > 0);

      const orderRows = await query(
        "SELECT status FROM orders WHERE id = ? AND user_id = ? LIMIT 1",
        [receipt.order_id, accountId],
      );
      const currentOrderStatus = orderRows[0]?.status;

      if (fullyReceived && currentOrderStatus !== "delivered") {
        await query(
          "UPDATE orders SET status = 'delivered', stockInRecorded = 1 WHERE id = ? AND user_id = ?",
          [receipt.order_id, accountId],
        );
      } else if (!fullyReceived && anyReceived && currentOrderStatus !== "delivered") {
        await query("UPDATE orders SET status = 'partially_received' WHERE id = ? AND user_id = ?", [
          receipt.order_id,
          accountId,
        ]);
      }
    }

    await logActivity({
      action: "Complete Goods Receipt",
      description: `Goods receipt ${receipt.receipt_no} was completed.`,
      entity: "goods_receipt",
      entityId: Number(id),
      userId: req.user.userId,
      ipAddress: req.ip,
    });

    const updatedRows = await query("SELECT * FROM goods_receipts WHERE id = ? LIMIT 1", [id]);
    const lines = await getHydratedLines(accountId, id);
    res.status(200).json({ success: true, receipt: updatedRows[0], lines });
  } catch (error) {
    res.status(500).json({ message: "Error completing goods receipt", error: error.message });
  }
};
