const express = require("express");
const router = express.Router();
const validateRequest = require("../middleware/validateRequest");
const { authmiddleware, checkPermission } = require("../middleware/Authmiddleware");
const { idParam, transferBody } = require("../validation/schemas");
const {
  createTransfer,
  getTransfers,
  getTransferById,
  sendTransfer,
  receiveTransfer,
  cancelTransfer,
} = require("../controller/transferController");

router.use(authmiddleware);

router.get("/", checkPermission("warehouse", "read"), getTransfers);
router.get("/:id", checkPermission("warehouse", "read"), validateRequest({ params: idParam("id") }), getTransferById);
router.post("/", checkPermission("warehouse", "write"), validateRequest({ body: transferBody }), createTransfer);
router.post("/:id/send", checkPermission("warehouse", "write"), validateRequest({ params: idParam("id") }), sendTransfer);
router.post("/:id/receive", checkPermission("receiving", "write"), validateRequest({ params: idParam("id") }), receiveTransfer);
router.post("/:id/cancel", checkPermission("warehouse", "write"), validateRequest({ params: idParam("id") }), cancelTransfer);

module.exports = router;
