const express = require("express");
const router = express.Router();
const { authmiddleware, checkPermission } = require("../middleware/Authmiddleware");
const validateRequest = require("../middleware/validateRequest");
const { inventoryBody, inventoryAdjustBody, idParam } = require("../validation/schemas");
const {
  addOrUpdateInventory,
  getAllInventory,
  getInventoryByProduct,
  deleteInventory,
  adjustProductStock,
} = require("../controller/inventorycontroller.js");

router.post(
  "/inventory",
  authmiddleware,
  validateRequest({ body: inventoryBody }),
  addOrUpdateInventory,
);
router.post(
  "/adjust",
  authmiddleware,
  checkPermission("product", "write"),
  validateRequest({ body: inventoryAdjustBody }),
  adjustProductStock,
);
router.get("/inventory", authmiddleware, getAllInventory);
router.get(
  "/inventory/:productCodeId",
  authmiddleware,
  validateRequest({ params: idParam("productCodeId") }),
  getInventoryByProduct,
);
router.delete(
  "/inventory/:productCodeId",
  authmiddleware,
  validateRequest({ params: idParam("productCodeId") }),
  deleteInventory,
);

module.exports = router;
