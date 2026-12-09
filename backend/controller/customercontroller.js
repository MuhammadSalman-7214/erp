const query = require("../libs/dbQuery.js");
const crypto = require("crypto");
const logActivity = require("../libs/logger.js");

const mapCustomer = (customer) => {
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
};

module.exports.createCustomer = async (req, res) => {
  try {
    const { name, contactInfo, openingBalance, openingBalanceNote } = req.body;
    const userId = req.user.accountId;
    const requestId = String(req.get("Idempotency-Key") || "").trim();
    const requestHash = requestId
      ? crypto.createHash("sha256").update(JSON.stringify(req.body || {})).digest("hex")
      : null;
    if (req.body?.offlineCreatedAt) {
      const offlineCreatedAt = new Date(req.body.offlineCreatedAt);
      if (!Number.isFinite(offlineCreatedAt.getTime()) || offlineCreatedAt > new Date(Date.now() + 5 * 60 * 1000) || offlineCreatedAt < new Date(Date.now() - 72 * 60 * 60 * 1000)) {
        return res.status(400).json({ success: false, code: "OFFLINE_LIMIT_EXPIRED", message: "This customer entry is outside the allowed 72-hour offline period." });
      }
    }

    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: "Customer name is required." });
    }
    const addressText = String(contactInfo?.address || "").trim();
    const cityText = String(contactInfo?.city || "").trim();
    const emailText = String(contactInfo?.email || "").trim();
    if (!addressText && !cityText) {
      return res.status(400).json({ success: false, message: "Customer city or address is required." });
    }
    if (requestId && !/^[a-zA-Z0-9_-]{16,100}$/.test(requestId)) {
      return res.status(400).json({ success: false, message: "Invalid idempotency key." });
    }

    if (requestId) {
      const existingRows = await query(
        "SELECT * FROM customers WHERE user_id = ? AND offline_request_id = ? LIMIT 1",
        [userId, requestId],
      );
      if (existingRows[0]) {
        if (existingRows[0].offline_request_hash !== requestHash) {
          return res.status(409).json({ success: false, message: "This idempotency key belongs to a different customer entry." });
        }
        return res.status(200).json({
          success: true,
          message: "Customer was already created",
          customer: mapCustomer(existingRows[0]),
          duplicateRequest: true,
        });
      }
    }

    let insertResult;
    try {
      if (requestId) {
        insertResult = await query(
          "INSERT INTO customers (user_id, name, contact_phone, contact_address, contact_city, contact_email, openingBalance, openingBalanceNote, offline_request_id, offline_request_hash, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          [userId, name.trim(), contactInfo?.phone || "", addressText, cityText, emailText, Number(openingBalance) || 0, openingBalanceNote || "", requestId, requestHash, req.body?.offlineCreatedAt ? "offline" : "online"],
        );
      } else {
        insertResult = await query(
          "INSERT INTO customers (user_id, name, contact_phone, contact_address, contact_city, contact_email, openingBalance, openingBalanceNote) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          [userId, name.trim(), contactInfo?.phone || "", addressText, cityText, emailText, Number(openingBalance) || 0, openingBalanceNote || ""],
        );
      }
    } catch (error) {
      if (requestId && error?.errno === 1062) {
        const existingRows = await query(
          "SELECT * FROM customers WHERE user_id = ? AND offline_request_id = ? LIMIT 1",
          [userId, requestId],
        );
        if (existingRows[0]) {
          if (existingRows[0].offline_request_hash !== requestHash) {
            return res.status(409).json({ success: false, message: "This idempotency key belongs to a different customer entry." });
          }
          return res.status(200).json({
            success: true,
            message: "Customer was already created",
            customer: mapCustomer(existingRows[0]),
            duplicateRequest: true,
          });
        }
      }
      return res.status(500).json({ success: false, message: "Database error" });
    }

    const customer = {
      id: insertResult.insertId,
      user_id: userId,
      name: name.trim(),
      contactInfo: { phone: contactInfo?.phone || "", address: addressText, city: cityText, email: emailText },
      email: emailText,
      openingBalance: Number(openingBalance) || 0,
      openingBalanceNote: openingBalanceNote || "",
    };

    if (req.body?.offlineCreatedAt) {
      await logActivity({ action: "offline customer synced", entity: "customer", entityId: customer.id, userId: req.user.userId, ipAddress: req.ip || "" });
    }

    return res.status(201).json({ success: true, message: "Customer created successfully", customer });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Error creating customer", error: error.message });
  }
};

module.exports.getAllCustomers = async (req, res) => {
  try {
    const userId = req.user.accountId;
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const pageSize = Math.min(
      Math.max(parseInt(req.query.pageSize, 10) || 5, 1),
      1000,
    );
    const offset = (page - 1) * pageSize;
    const sortDir = req.query.sortDir === "desc" ? "DESC" : "ASC";

    let customers;
    let countRows;
    try {
      [customers, countRows] = await Promise.all([
        query(
          `SELECT * FROM customers WHERE user_id = ? ORDER BY createdAt ${sortDir} LIMIT ? OFFSET ?`,
          [userId, pageSize, offset],
        ),
        query("SELECT COUNT(*) as count FROM customers WHERE user_id = ?", [
          userId,
        ]),
      ]);
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }
    const formatted = customers.map(mapCustomer);
    const totalItems = countRows[0]?.count || 0;
    const totalPages = Math.max(Math.ceil(totalItems / pageSize), 1);

    res.status(200).json({
      success: true,
      customers: formatted,
      pagination: { page, pageSize, totalItems, totalPages },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error fetching customers",
      error: error.message,
    });
  }
};

module.exports.getCustomerById = async (req, res) => {
  try {
    const { customerId } = req.params;
    const userId = req.user.accountId;
    let customer;
    try {
      const rows = await query(
        "SELECT * FROM customers WHERE id = ? AND user_id = ? LIMIT 1",
        [customerId, userId],
      );
      customer = rows[0];
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: "Customer not found",
      });
    }

    res.status(200).json({
      success: true,
      customer: mapCustomer(customer),
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error fetching customer",
      error: error.message,
    });
  }
};

module.exports.editCustomer = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, contactInfo, openingBalance, openingBalanceNote } = req.body;
    const userId = req.user.accountId;

    let customer;
    try {
      const rows = await query(
        "SELECT * FROM customers WHERE id = ? AND user_id = ? LIMIT 1",
        [id, userId],
      );
      customer = rows[0];
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }
    if (!customer) {
      return res.status(404).json({
        success: false,
        message: "Customer not found",
      });
    }

    const nextName = name?.trim() || customer.name;
    const nextPhone = contactInfo?.phone ?? customer.contact_phone ?? "";
    const nextAddress = contactInfo?.address ?? customer.contact_address ?? "";
    const nextCity = contactInfo?.city ?? customer.contact_city ?? "";
    const nextEmail = contactInfo?.email ?? customer.contact_email ?? "";
    const nextOpeningBalance =
      openingBalance !== undefined
        ? Number(openingBalance) || 0
        : Number(customer.openingBalance) || 0;
    const nextOpeningBalanceNote =
      openingBalanceNote !== undefined
        ? String(openingBalanceNote || "")
        : customer.openingBalanceNote || "";
    if (!String(nextAddress).trim()) {
      return res.status(400).json({
        success: false,
        message: "Customer address is required.",
      });
    }

    let updateResult;
    try {
      updateResult = await query(
        "UPDATE customers SET name = ?, contact_phone = ?, contact_address = ?, contact_city = ?, contact_email = ?, openingBalance = ?, openingBalanceNote = ? WHERE id = ? AND user_id = ?",
        [
          nextName,
          nextPhone,
          nextAddress,
          nextCity,
          nextEmail,
          nextOpeningBalance,
          nextOpeningBalanceNote,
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
    if (updateResult.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "Customer not found",
      });
    }

    const updatedCustomer = {
      ...mapCustomer(customer),
      name: nextName,
      contact_phone: nextPhone,
      contact_address: nextAddress,
      contact_city: nextCity,
      contact_email: nextEmail,
      openingBalance: nextOpeningBalance,
      openingBalanceNote: nextOpeningBalanceNote,
      email: nextEmail,
      contactInfo: {
        phone: nextPhone,
        address: nextAddress,
        city: nextCity,
        email: nextEmail,
      },
    };

    res.status(200).json({
      success: true,
      message: "Customer updated successfully",
      customer: updatedCustomer,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error updating customer",
      error: error.message,
    });
  }
};

module.exports.addCustomerOpeningBalance = async (req, res) => {
  try {
    const { id } = req.params;
    const { amount, notes } = req.body;
    const userId = req.user.accountId;

    const nextAmount = Number(amount);
    if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: "A valid amount is required.",
      });
    }

    let customer;
    try {
      const rows = await query(
        "SELECT * FROM customers WHERE id = ? AND user_id = ? LIMIT 1",
        [id, userId],
      );
      customer = rows[0];
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: "Customer not found",
      });
    }

    const currentOpeningBalance = Number(customer.openingBalance) || 0;
    const nextOpeningBalance = currentOpeningBalance + nextAmount;
    const nextNote = String(notes || "").trim();
    const mergedNote = nextNote || customer.openingBalanceNote || "";

    try {
      await query(
        "UPDATE customers SET openingBalance = ?, openingBalanceNote = ? WHERE id = ? AND user_id = ?",
        [nextOpeningBalance, mergedNote, id, userId],
      );
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Customer opening balance updated successfully",
      customer: {
        ...mapCustomer(customer),
        openingBalance: nextOpeningBalance,
        openingBalanceNote: mergedNote,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Error updating customer opening balance",
      error: error.message,
    });
  }
};

module.exports.deleteCustomerOpeningBalance = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.accountId;

    let customer;
    try {
      const rows = await query(
        "SELECT * FROM customers WHERE id = ? AND user_id = ? LIMIT 1",
        [id, userId],
      );
      customer = rows[0];
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: "Customer not found",
      });
    }

    try {
      await query(
        "UPDATE customers SET openingBalance = 0, openingBalanceNote = '' WHERE id = ? AND user_id = ?",
        [id, userId],
      );
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Customer legacy amount deleted successfully",
      customer: {
        ...mapCustomer(customer),
        openingBalance: 0,
        openingBalanceNote: "",
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Error deleting customer opening balance",
      error: error.message,
    });
  }
};

module.exports.deleteCustomer = async (req, res) => {
  try {
    const { customerId } = req.params;
    const userId = req.user.accountId;
    let customer;
    try {
      const rows = await query(
        "SELECT * FROM customers WHERE id = ? AND user_id = ? LIMIT 1",
        [customerId, userId],
      );
      customer = rows[0];
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: "Customer not found",
      });
    }

    try {
      await query("DELETE FROM customers WHERE id = ? AND user_id = ?", [
        customerId,
        userId,
      ]);
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    res.status(200).json({
      success: true,
      message: "Customer deleted successfully",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error deleting customer",
      error: error.message,
    });
  }
};

module.exports.searchCustomer = async (req, res) => {
  try {
    const searchText = String(req.query.query || "").trim();
    const userId = req.user.accountId;

    if (!searchText) {
      return res.status(400).json({
        success: false,
        message: "Query parameter is required",
      });
    }

    let customers;
    try {
      customers = await query(
        "SELECT * FROM customers WHERE user_id = ? AND (name LIKE ? OR contact_phone LIKE ?) ORDER BY createdAt ASC",
        [userId, `%${searchText}%`, `%${searchText}%`],
      );
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
        error: err,
      });
    }

    res.status(200).json({
      success: true,
      customers: customers.map(mapCustomer),
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error searching customer",
      error: error.message,
    });
  }
};
