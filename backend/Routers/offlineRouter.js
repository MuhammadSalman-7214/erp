const express = require("express");
const Joi = require("joi");
const validateRequest = require("../middleware/validateRequest");
const offlineSyncLimits = require("../middleware/offlineSyncLimits");
const { authmiddleware, adminmiddleware, checkPermission } = require("../middleware/Authmiddleware");
const { health, getSettings, getSnapshot, updateSettings, recordDiscard } = require("../controller/offlineController");

const router = express.Router();
router.get("/health", health);
router.get("/settings", authmiddleware, getSettings);
router.get("/snapshot", authmiddleware, checkPermission("product", "read"), checkPermission("customer", "read"), getSnapshot);
router.post(
  "/discards",
  authmiddleware,
  offlineSyncLimits,
  validateRequest({ body: Joi.object({
    sourceRequestId: Joi.string().min(16).max(100).required(),
    entityType: Joi.string().max(50).required(),
    entityLabel: Joi.string().max(255).allow("").optional(),
    temporaryNumber: Joi.string().max(100).allow("").optional(),
    reason: Joi.string().trim().min(2).max(1000).required(),
  }) }),
  recordDiscard,
);
router.put(
  "/settings",
  authmiddleware,
  adminmiddleware,
  validateRequest({
    body: Joi.object({
      offlineEnabled: Joi.boolean(),
      offlineStopNew: Joi.boolean(),
      offlineStockPolicy: Joi.string().valid("accept_flag", "reject_if_short"),
      offlineMaxHours: Joi.number().integer().min(1).max(336),
    }).or("offlineEnabled", "offlineStopNew", "offlineStockPolicy", "offlineMaxHours"),
  }),
  updateSettings,
);

module.exports = router;
