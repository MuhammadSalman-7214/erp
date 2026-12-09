const query = require("../libs/dbQuery.js");
const crypto = require("crypto");
const logActivity = require("../libs/logger.js");

module.exports.health = (_req, res) =>
  res.status(200).json({ success: true, serverTime: new Date().toISOString() });

module.exports.getSettings = async (req, res) => {
  try {
    const rows = await query(
      "SELECT offlineEnabled, offlineStopNew, offlineMaxHours, offlineStockPolicy FROM company_settings WHERE user_id = ? LIMIT 1",
      [req.user.accountId],
    );
    const settings = rows[0] || {};
    return res.status(200).json({
      success: true,
      offlineEnabled: true,
      offlineStopNew: Number(settings.offlineStopNew) === 1,
      maxOfflineHours: Number(settings.offlineMaxHours) || 72,
      stockPolicy: settings.offlineStockPolicy || "accept_flag",
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Could not read offline settings." });
  }
};

module.exports.getSnapshot = async (req, res) => {
  try {
    // ?since=<ISO time of the device's last copy> returns only what changed,
    // plus the full id lists so the device can drop deleted rows.
    const sinceMs = req.query.since ? Date.parse(String(req.query.since)) : NaN;
    const incremental = Number.isFinite(sinceMs);
    const changedAfter = (row) => Date.parse(row.updatedAt || row.createdAt || "") > sinceMs;
    const settingsRows = await query(
      "SELECT offlineEnabled, offlineMaxHours, offlineStockPolicy, companyName, companyDescription, companyLogo FROM company_settings WHERE user_id = ? LIMIT 1",
      [req.user.accountId],
    );
    const [productRows, codeRows, customers] = await Promise.all([
      query(
        `SELECT p.*, c.id AS category_id, c.name AS category_name
         FROM products p LEFT JOIN categories c ON c.id = p.Category
         WHERE p.user_id = ? ORDER BY p.name ASC, p.id ASC`,
        [req.user.accountId],
      ),
      query("SELECT * FROM product_codes WHERE user_id = ? ORDER BY id ASC", [req.user.accountId]),
      query("SELECT * FROM customers WHERE user_id = ? ORDER BY name ASC, id ASC", [req.user.accountId]),
    ]);
    const codesByProduct = new Map();
    codeRows.forEach((code) => {
      const key = String(code.product);
      if (!codesByProduct.has(key)) codesByProduct.set(key, []);
      codesByProduct.get(key).push(code);
    });
    const parseJson = (value, fallback) => {
      if (!value) return fallback;
      try { return typeof value === "string" ? JSON.parse(value) : value; } catch { return fallback; }
    };
    const changedProductIds = new Set();
    if (incremental) {
      productRows.forEach((product) => {
        if (changedAfter(product)) changedProductIds.add(String(product.id));
      });
      codeRows.forEach((code) => {
        if (changedAfter(code)) changedProductIds.add(String(code.product));
      });
    }
    const allProductIds = productRows.map((product) => product.id);
    const allCustomerIds = customers.map((customer) => customer.id);
    const sentProductRows = incremental ? productRows.filter((product) => changedProductIds.has(String(product.id))) : productRows;
    const sentCustomers = incremental ? customers.filter(changedAfter) : customers;
    const products = sentProductRows.map((product) => {
      const productCodes = codesByProduct.get(String(product.id)) || [];
      return {
        ...product,
        pricing: parseJson(product.pricing, undefined),
        priceHistory: parseJson(product.priceHistory, []),
        Category: product.category_id ? { id: product.category_id, name: product.category_name } : product.Category || null,
        productCodes,
        totalQuantity: productCodes.reduce((total, code) => total + Number(code.quantity || 0), 0),
      };
    });
    const formattedCustomers = sentCustomers.map((customer) => {
      const publicCustomer = { ...customer };
      delete publicCustomer.offline_request_id;
      delete publicCustomer.offline_request_hash;
      return {
        ...publicCustomer,
        contactInfo: {
          phone: customer.contact_phone || "",
          address: customer.contact_address || "",
          city: customer.contact_city || "",
          email: customer.contact_email || "",
        },
        email: customer.contact_email || "",
      };
    });
    const timestamps = [...products, ...codeRows, ...customers]
      .map((row) => Date.parse(row.updatedAt || row.createdAt || ""))
      .filter(Number.isFinite);
    const lastUpdated = timestamps.reduce((latest, value) => Math.max(latest, value), 0);
    return res.status(200).json({
      success: true,
      serverTime: new Date().toISOString(),
      lastUpdated: lastUpdated ? new Date(lastUpdated).toISOString() : null,
      incremental,
      productIds: incremental ? allProductIds : undefined,
      customerIds: incremental ? allCustomerIds : undefined,
      products,
      customers: formattedCustomers,
      company: {
        companyName: settingsRows[0]?.companyName || "",
        companyDescription: settingsRows[0]?.companyDescription || "",
        companyLogo: settingsRows[0]?.companyLogo || "",
      },
      permissions: { role: req.user.role, jobFunctions: req.user.jobFunctions || [] },
      offline: {
        maxHours: Number(settingsRows[0]?.offlineMaxHours) || 72,
        stockPolicy: settingsRows[0]?.offlineStockPolicy || "accept_flag",
      },
    });
  } catch (error) {
    console.error("Could not create offline snapshot:", error);
    return res.status(500).json({ success: false, message: "Could not prepare offline business data." });
  }
};

module.exports.updateSettings = async (req, res) => {
  try {
    const policy = req.body.offlineStockPolicy;
    const maxHours = req.body.offlineMaxHours;
    if (req.body.offlineEnabled === undefined && req.body.offlineStopNew === undefined) {
      // Only tuning values: the switches stay as they are.
      if (policy) {
        await query(
          "UPDATE company_settings SET offlineStockPolicy = ? WHERE user_id = ?",
          [policy, req.user.accountId],
        );
      }
      if (maxHours) {
        await query(
          "UPDATE company_settings SET offlineMaxHours = ? WHERE user_id = ?",
          [maxHours, req.user.accountId],
        );
      }
      const current = await query(
        "SELECT offlineEnabled, offlineStopNew, offlineMaxHours, offlineStockPolicy FROM company_settings WHERE user_id = ? LIMIT 1",
        [req.user.accountId],
      );
      return res.status(200).json({
        success: true,
        offlineEnabled: true,
        offlineStopNew: Number(current[0]?.offlineStopNew) === 1,
        maxOfflineHours: Number(current[0]?.offlineMaxHours) || 72,
        stockPolicy: current[0]?.offlineStockPolicy || "accept_flag",
      });
    }
    const enabling = req.body.offlineEnabled === true;
    const stopNew = req.body.offlineStopNew === undefined ? !enabling : Boolean(req.body.offlineStopNew);
    await query(
      `INSERT INTO company_settings (user_id, companyName, companyDescription, companyLogo, offlineEnabled, offlineStopNew, offlineStopNewAt, offlineMaxHours, offlineStockPolicy)
       VALUES (?, '', '', '', ?, ?, IF(?, CURRENT_TIMESTAMP, NULL), 72, 'accept_flag')
       ON DUPLICATE KEY UPDATE
         offlineEnabled = GREATEST(offlineEnabled, VALUES(offlineEnabled)),
         offlineStopNew = VALUES(offlineStopNew),
         offlineStopNewAt = IF(VALUES(offlineStopNew) = 1, COALESCE(offlineStopNewAt, CURRENT_TIMESTAMP), NULL),
         updatedAt = CURRENT_TIMESTAMP`,
      [req.user.accountId, enabling ? 1 : 0, stopNew ? 1 : 0, stopNew ? 1 : 0],
    );
    if (policy) {
      await query("UPDATE company_settings SET offlineStockPolicy = ? WHERE user_id = ?", [policy, req.user.accountId]);
    }
    if (maxHours) {
      await query("UPDATE company_settings SET offlineMaxHours = ? WHERE user_id = ?", [maxHours, req.user.accountId]);
    }
    const rows = await query("SELECT offlineEnabled, offlineStopNew, offlineMaxHours, offlineStockPolicy FROM company_settings WHERE user_id = ? LIMIT 1", [req.user.accountId]);
    return res.status(200).json({ success: true, offlineEnabled: true, offlineStopNew: Number(rows[0]?.offlineStopNew) === 1, maxOfflineHours: Number(rows[0]?.offlineMaxHours) || 72, stockPolicy: rows[0]?.offlineStockPolicy || "accept_flag" });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Could not update offline settings." });
  }
};

module.exports.recordDiscard = async (req, res) => {
  const requestId = String(req.get("Idempotency-Key") || "").trim();
  if (!/^[a-zA-Z0-9_-]{16,100}$/.test(requestId)) {
    return res.status(400).json({ success: false, message: "Invalid discard audit key." });
  }
  const { sourceRequestId, entityType, entityLabel, temporaryNumber, reason } = req.body || {};
  const payloadHash = crypto.createHash("sha256").update(JSON.stringify(req.body || {})).digest("hex");
  try {
    const result = await query(
      `INSERT INTO offline_discard_audit (account_id, user_id, request_id, source_request_id, entity_type, entity_label, temporary_number, reason, payload_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [req.user.accountId, req.user.userId, requestId, sourceRequestId, entityType, entityLabel || null, temporaryNumber || null, reason.trim(), payloadHash],
    );
    await logActivity({
      action: `Discarded offline ${entityType}: ${reason.trim()}`,
      entity: "offline queue entry",
      entityId: null,
      userId: req.user.userId,
      ipAddress: req.ip || "",
    });
    return res.status(201).json({ success: true, auditId: result.insertId });
  } catch (error) {
    if (error?.errno === 1062) {
      const rows = await query(
        "SELECT payload_hash, id FROM offline_discard_audit WHERE account_id = ? AND request_id = ? LIMIT 1",
        [req.user.accountId, requestId],
      );
      if (rows[0]?.payload_hash === payloadHash) return res.status(200).json({ success: true, auditId: rows[0].id, duplicateRequest: true });
      return res.status(409).json({ success: false, message: "This discard audit key belongs to different details." });
    }
    return res.status(500).json({ success: false, message: "Could not record the discard reason." });
  }
};
