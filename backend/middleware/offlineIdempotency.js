const crypto = require("crypto");
const query = require("../libs/dbQuery.js");

const KEY_PATTERN = /^[a-zA-Z0-9_-]{16,100}$/;

// Use on supported, authenticated write routes. The same key is retained by
// the browser queue for every retry, so a lost response cannot duplicate a
// successful create/update.
module.exports = async function offlineIdempotency(req, res, next) {
  const requestId = String(req.get("Idempotency-Key") || "").trim();
  if (!requestId) return next();
  if (!KEY_PATTERN.test(requestId)) {
    return res.status(400).json({ success: false, message: "Invalid idempotency key." });
  }
  if (!req.user?.accountId) {
    return res.status(401).json({ success: false, message: "Authentication required." });
  }

  const accountId = req.user.accountId;
  const operationHash = crypto
    .createHash("sha256")
    .update(`${req.method}\n${req.originalUrl}\n${JSON.stringify(req.body || {})}`)
    .digest("hex");
  try {
    try {
      await query(
        "INSERT INTO offline_idempotency_requests (account_id, request_id, operation_hash) VALUES (?, ?, ?)",
        [accountId, requestId, operationHash],
      );
    } catch (error) {
      if (error?.errno !== 1062) throw error;
      const rows = await query(
        "SELECT operation_hash, response_status, response_body FROM offline_idempotency_requests WHERE account_id = ? AND request_id = ? LIMIT 1",
        [accountId, requestId],
      );
      const saved = rows[0];
      if (saved && saved.operation_hash !== operationHash) {
        return res.status(409).json({ success: false, message: "This idempotency key belongs to a different entry." });
      }
      if (!saved || saved.response_status == null) {
        return res.status(409).json({ success: false, message: "This entry is already being synced. Retry shortly." });
      }
      return res.status(saved.response_status).json(saved.response_body);
    }

    const sendJson = res.json.bind(res);
    res.json = async (body) => {
      const status = res.statusCode;
      await query(
        "UPDATE offline_idempotency_requests SET response_status = ?, response_body = ? WHERE account_id = ? AND request_id = ?",
        [status, JSON.stringify(body), accountId, requestId],
      ).catch((error) => {
        console.error("Could not save idempotent response:", error.message);
      });
      return sendJson(body);
    };
    return next();
  } catch (error) {
    return next(error);
  }
};
