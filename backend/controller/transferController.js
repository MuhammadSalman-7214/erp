const query = require("../libs/dbQuery.js");
const logActivity = require("../libs/logger");
const { receiveStock, adjustStock } = require("../services/inventoryEngine");
const { hasWarehouseAccess, getAccessibleWarehouseIds, isWarehouseScoped } = require("../libs/warehouseAccess");

// Warehouse-to-warehouse transfers, in two steps:
//   send     -> stock leaves the source (FEFO) and is held "in transit"
//   receive  -> the same stock (batch no / expiry / cost kept) lands at the
//               destination
// All stock movement goes through the inventory engine, so the ledger, the
// batches and the product_codes rollup stay consistent. While in transit the
// units are not sellable anywhere.

const httpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const nextTransferNo = async (accountId) => {
  const rows = await query(
    "SELECT COUNT(*) AS c FROM stock_transfers WHERE user_id = ?",
    [accountId],
  );
  const base = Number(rows[0]?.c || 0) + 1;
  for (let n = base; n < base + 50; n += 1) {
    const candidate = `TR-${String(n).padStart(4, "0")}`;
    const taken = await query(
      "SELECT id FROM stock_transfers WHERE user_id = ? AND transfer_no = ? LIMIT 1",
      [accountId, candidate],
    );
    if (!taken.length) return candidate;
  }
  return `TR-${Date.now()}`;
};

const loadTransfer = async (accountId, id) => {
  const rows = await query(
    `SELECT t.*, fw.name AS from_name, tw.name AS to_name
     FROM stock_transfers t
     LEFT JOIN warehouses fw ON fw.id = t.from_warehouse_id
     LEFT JOIN warehouses tw ON tw.id = t.to_warehouse_id
     WHERE t.id = ? AND t.user_id = ? LIMIT 1`,
    [id, accountId],
  );
  const transfer = rows[0];
  if (!transfer) return null;
  const lines = await query(
    `SELECT l.id, l.product_code_id AS productCodeId, l.quantity, pc.code, pc.variantName, p.name AS productName
     FROM stock_transfer_lines l
     LEFT JOIN product_codes pc ON pc.id = l.product_code_id
     LEFT JOIN products p ON p.id = pc.product
     WHERE l.transfer_id = ? ORDER BY l.id ASC`,
    [id],
  );
  return { ...transfer, lines };
};

const sendError = (res, error, fallback) =>
  res.status(error.statusCode || 500).json({ success: false, message: error.message || fallback });

module.exports.createTransfer = async (req, res) => {
  try {
    const accountId = req.user.accountId;
    const { fromWarehouseId, toWarehouseId, lines, notes } = req.body;
    if (Number(fromWarehouseId) === Number(toWarehouseId)) {
      throw httpError(400, "Choose two different warehouses");
    }
    for (const id of [fromWarehouseId, toWarehouseId]) {
      const rows = await query(
        "SELECT id FROM warehouses WHERE id = ? AND user_id = ? AND is_active = 1 LIMIT 1",
        [id, accountId],
      );
      if (!rows[0]) throw httpError(404, "Warehouse not found");
    }
    if (!(await hasWarehouseAccess(req.user, fromWarehouseId))) {
      throw httpError(403, "You do not have access to the source warehouse");
    }

    const merged = new Map();
    for (const line of lines) {
      const codeRows = await query(
        "SELECT id FROM product_codes WHERE id = ? AND user_id = ? LIMIT 1",
        [line.productCodeId, accountId],
      );
      if (!codeRows[0]) throw httpError(404, `Product code ${line.productCodeId} not found`);
      merged.set(line.productCodeId, (merged.get(line.productCodeId) || 0) + Number(line.quantity));
    }

    const transferNo = await nextTransferNo(accountId);
    const insert = await query(
      `INSERT INTO stock_transfers (user_id, transfer_no, from_warehouse_id, to_warehouse_id, status, notes, created_by)
       VALUES (?, ?, ?, ?, 'DRAFT', ?, ?)`,
      [accountId, transferNo, fromWarehouseId, toWarehouseId, String(notes || "").trim().slice(0, 1000) || null, req.user.userId],
    );
    for (const [productCodeId, quantity] of merged) {
      await query(
        "INSERT INTO stock_transfer_lines (transfer_id, user_id, product_code_id, quantity) VALUES (?, ?, ?, ?)",
        [insert.insertId, accountId, productCodeId, quantity],
      );
    }
    await logActivity({
      action: "Create Transfer",
      description: `Transfer ${transferNo} was created.`,
      entity: "transfer",
      entityId: insert.insertId,
      userId: req.user.userId,
      ipAddress: req.ip,
    });
    res.status(201).json({ success: true, transfer: await loadTransfer(accountId, insert.insertId) });
  } catch (error) {
    sendError(res, error, "Error creating transfer");
  }
};

module.exports.getTransfers = async (req, res) => {
  try {
    const accountId = req.user.accountId;
    // Scoped users (staff, assigned managers) only see transfers that touch a warehouse they work in.
    let scopeSql = "";
    const scopeParams = [];
    if (await isWarehouseScoped(req.user)) {
      const ids = await getAccessibleWarehouseIds(req.user);
      if (!ids.length) return res.status(200).json({ success: true, transfers: [] });
      const marks = ids.map(() => "?").join(", ");
      scopeSql = ` AND (t.from_warehouse_id IN (${marks}) OR t.to_warehouse_id IN (${marks}))`;
      scopeParams.push(...ids, ...ids);
    }
    const rows = await query(
      `SELECT t.*, fw.name AS from_name, tw.name AS to_name,
              (SELECT COUNT(*) FROM stock_transfer_lines l WHERE l.transfer_id = t.id) AS lineCount,
              (SELECT COALESCE(SUM(l.quantity), 0) FROM stock_transfer_lines l WHERE l.transfer_id = t.id) AS totalQuantity
       FROM stock_transfers t
       LEFT JOIN warehouses fw ON fw.id = t.from_warehouse_id
       LEFT JOIN warehouses tw ON tw.id = t.to_warehouse_id
       WHERE t.user_id = ?${scopeSql} ORDER BY t.id DESC LIMIT 200`,
      [accountId, ...scopeParams],
    );
    res.status(200).json({ success: true, transfers: rows });
  } catch (error) {
    sendError(res, error, "Error loading transfers");
  }
};

module.exports.getTransferById = async (req, res) => {
  try {
    const transfer = await loadTransfer(req.user.accountId, req.params.id);
    if (!transfer) throw httpError(404, "Transfer not found");
    res.status(200).json({ success: true, transfer });
  } catch (error) {
    sendError(res, error, "Error loading transfer");
  }
};

// DRAFT -> IN_TRANSIT. Takes the stock out of the source warehouse.
module.exports.sendTransfer = async (req, res) => {
  try {
    const accountId = req.user.accountId;
    const transfer = await loadTransfer(accountId, req.params.id);
    if (!transfer) throw httpError(404, "Transfer not found");
    if (transfer.status !== "DRAFT") throw httpError(400, "Only a draft transfer can be sent");
    if (!(await hasWarehouseAccess(req.user, transfer.from_warehouse_id))) {
      throw httpError(403, "You do not have access to the source warehouse");
    }

    // Plan every line first so a shortage fails before anything moves.
    const plan = [];
    for (const line of transfer.lines) {
      const batches = await query(
        `SELECT id, quantity, batch_no, expiry_date, cost_price FROM inventory_batches
         WHERE user_id = ? AND product_code_id = ? AND warehouse_id = ? AND status = 'AVAILABLE' AND quantity > 0
         ORDER BY (expiry_date IS NULL), expiry_date ASC, received_at ASC, id ASC`,
        [accountId, line.productCodeId, transfer.from_warehouse_id],
      );
      let remaining = Number(line.quantity);
      const available = batches.reduce((sum, b) => sum + Number(b.quantity), 0);
      if (available < remaining) {
        throw httpError(
          400,
          `Only ${available} of ${line.code || "item"} available in ${transfer.from_name}; transfer needs ${remaining}.`,
        );
      }
      for (const batch of batches) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, Number(batch.quantity));
        plan.push({ line, batch, take });
        remaining -= take;
      }
    }

    // Claim the transfer first so a double click can't send it twice.
    const claim = await query(
      "UPDATE stock_transfers SET status = 'IN_TRANSIT', sent_at = NOW() WHERE id = ? AND user_id = ? AND status = 'DRAFT'",
      [transfer.id, accountId],
    );
    if (!claim.affectedRows) throw httpError(409, "This transfer was already sent");

    try {
      for (const { line, batch, take } of plan) {
        const key = `transfer-${transfer.id}-out-${line.id}-${batch.id}`;
        await adjustStock({
          accountId,
          batchId: batch.id,
          quantityDelta: -take,
          reason: `Transfer ${transfer.transfer_no} to ${transfer.to_name}`,
          performedBy: req.user.userId,
          referenceType: "TRANSFER",
          referenceId: transfer.id,
          idempotencyKey: key,
        });
        await query(
          `INSERT INTO stock_transfer_allocations (transfer_id, line_id, user_id, product_code_id, batch_no, expiry_date, cost_price, quantity)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [transfer.id, line.id, accountId, line.productCodeId, batch.batch_no, batch.expiry_date, batch.cost_price, take],
        );
      }
    } catch (error) {
      // Put back anything already taken and re-open the draft.
      await restoreToSource(accountId, transfer, req.user.userId, "send-failed");
      await query("UPDATE stock_transfers SET status = 'DRAFT', sent_at = NULL WHERE id = ? AND user_id = ?", [
        transfer.id,
        accountId,
      ]);
      throw error;
    }

    await logActivity({
      action: "Send Transfer",
      description: `Transfer ${transfer.transfer_no} left ${transfer.from_name}.`,
      entity: "transfer",
      entityId: transfer.id,
      userId: req.user.userId,
      ipAddress: req.ip,
    });
    res.status(200).json({ success: true, transfer: await loadTransfer(accountId, transfer.id) });
  } catch (error) {
    sendError(res, error, "Error sending transfer");
  }
};

const restoreToSource = async (accountId, transfer, userId, tag) => {
  const allocations = await query(
    "SELECT * FROM stock_transfer_allocations WHERE transfer_id = ? AND user_id = ?",
    [transfer.id, accountId],
  );
  for (const alloc of allocations) {
    await receiveStock({
      accountId,
      productCodeId: alloc.product_code_id,
      warehouseId: transfer.from_warehouse_id,
      quantity: Number(alloc.quantity),
      batchNo: alloc.batch_no,
      expiryDate: alloc.expiry_date,
      costPrice: alloc.cost_price,
      referenceType: "TRANSFER",
      referenceId: transfer.id,
      performedBy: userId,
      reason: `Transfer ${transfer.transfer_no} returned to ${transfer.from_name}`,
      idempotencyKey: `transfer-${transfer.id}-${tag}-${alloc.id}`,
    });
  }
  await query("DELETE FROM stock_transfer_allocations WHERE transfer_id = ? AND user_id = ?", [
    transfer.id,
    accountId,
  ]);
};

// IN_TRANSIT -> RECEIVED. Lands the same stock at the destination.
module.exports.receiveTransfer = async (req, res) => {
  try {
    const accountId = req.user.accountId;
    const transfer = await loadTransfer(accountId, req.params.id);
    if (!transfer) throw httpError(404, "Transfer not found");
    if (transfer.status !== "IN_TRANSIT") throw httpError(400, "Only a transfer in transit can be received");
    if (!(await hasWarehouseAccess(req.user, transfer.to_warehouse_id))) {
      throw httpError(403, "You do not have access to the destination warehouse");
    }

    const claim = await query(
      "UPDATE stock_transfers SET status = 'RECEIVED', received_at = NOW(), received_by = ? WHERE id = ? AND user_id = ? AND status = 'IN_TRANSIT'",
      [req.user.userId, transfer.id, accountId],
    );
    if (!claim.affectedRows) throw httpError(409, "This transfer was already received");

    const allocations = await query(
      "SELECT * FROM stock_transfer_allocations WHERE transfer_id = ? AND user_id = ?",
      [transfer.id, accountId],
    );
    try {
      for (const alloc of allocations) {
        await receiveStock({
          accountId,
          productCodeId: alloc.product_code_id,
          warehouseId: transfer.to_warehouse_id,
          quantity: Number(alloc.quantity),
          batchNo: alloc.batch_no,
          expiryDate: alloc.expiry_date,
          costPrice: alloc.cost_price,
          referenceType: "TRANSFER",
          referenceId: transfer.id,
          performedBy: req.user.userId,
          reason: `Transfer ${transfer.transfer_no} from ${transfer.from_name}`,
          idempotencyKey: `transfer-${transfer.id}-in-${alloc.id}`,
        });
      }
    } catch (error) {
      // Idempotency keys make a retry safe: re-open so it can be received again.
      await query("UPDATE stock_transfers SET status = 'IN_TRANSIT', received_at = NULL, received_by = NULL WHERE id = ? AND user_id = ?", [
        transfer.id,
        accountId,
      ]);
      throw error;
    }

    await logActivity({
      action: "Receive Transfer",
      description: `Transfer ${transfer.transfer_no} arrived at ${transfer.to_name}.`,
      entity: "transfer",
      entityId: transfer.id,
      userId: req.user.userId,
      ipAddress: req.ip,
    });
    res.status(200).json({ success: true, transfer: await loadTransfer(accountId, transfer.id) });
  } catch (error) {
    sendError(res, error, "Error receiving transfer");
  }
};

// DRAFT or IN_TRANSIT -> CANCELLED. In-transit stock goes back to the source.
module.exports.cancelTransfer = async (req, res) => {
  try {
    const accountId = req.user.accountId;
    const transfer = await loadTransfer(accountId, req.params.id);
    if (!transfer) throw httpError(404, "Transfer not found");
    if (!["DRAFT", "IN_TRANSIT"].includes(transfer.status)) {
      throw httpError(400, "This transfer can no longer be cancelled");
    }
    const claim = await query(
      "UPDATE stock_transfers SET status = 'CANCELLED' WHERE id = ? AND user_id = ? AND status IN ('DRAFT', 'IN_TRANSIT')",
      [transfer.id, accountId],
    );
    if (!claim.affectedRows) throw httpError(409, "This transfer changed; refresh and try again");
    if (transfer.status === "IN_TRANSIT") {
      await restoreToSource(accountId, transfer, req.user.userId, "cancel");
    }
    await logActivity({
      action: "Cancel Transfer",
      description: `Transfer ${transfer.transfer_no} was cancelled.`,
      entity: "transfer",
      entityId: transfer.id,
      userId: req.user.userId,
      ipAddress: req.ip,
    });
    res.status(200).json({ success: true, transfer: await loadTransfer(accountId, transfer.id) });
  } catch (error) {
    sendError(res, error, "Error cancelling transfer");
  }
};

