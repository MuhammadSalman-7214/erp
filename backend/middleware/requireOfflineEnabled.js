const query = require("../libs/dbQuery.js");

module.exports = async function requireOfflineEnabled(req, res, next) {
  try {
    const rows = await query(
      "SELECT offlineEnabled, offlineStopNew, offlineStopNewAt FROM company_settings WHERE user_id = ? LIMIT 1",
      [req.user.accountId],
    );
    if (Number(rows[0]?.offlineStopNew) === 1) {
      const rawActionTime = req.body?.offlineCreatedAt || req.body?.realSaleAt;
      const actionTime = new Date(rawActionTime || 0);
      const stopTime = rows[0]?.offlineStopNewAt ? new Date(rows[0].offlineStopNewAt) : new Date(0);
      if (!rawActionTime || !Number.isFinite(actionTime.getTime()) || actionTime > stopTime) {
        return res.status(403).json({
          success: false,
          code: "OFFLINE_NEW_ENTRIES_STOPPED",
          message: "This business has stopped new offline entries. Previously saved entries can still sync.",
          retryable: false,
        });
      }
    }
    return next();
  } catch (error) {
    return res.status(500).json({ success: false, message: "Could not read offline settings." });
  }
};
