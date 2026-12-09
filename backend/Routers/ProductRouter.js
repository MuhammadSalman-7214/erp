// Example: Routers/ProductRouter.js
const express = require("express");
const router = express.Router();
const validateRequest = require("../middleware/validateRequest");
const offlineIdempotency = require("../middleware/offlineIdempotency");
const {
  productBody,
  productUpdateBody,
  productCodeCreateBody,
  productCodeGenerateBody,
  productCodeUpdateBody,
  idParam,
  queryParam,
} = require("../validation/schemas");
const {
  authmiddleware,
  checkPermission,
  checkRole,
} = require("../middleware/Authmiddleware.js");

const {
  Addproduct,
  getProduct,
  RemoveProduct,
  EditProduct,
  getTopProductsByQuantity,
  SearchProduct,
  getProductCodesByProduct,
  getProductSummary,
  addProductCode,
  updateProductCode,
  deleteProductCode,
  lookupProductCodeByCode,
  generateProductCode,
} = require("../controller/productController.js");
// Import your product controllers
// const { getProducts, createProduct, updateProduct, deleteProduct } = require('../controller/productController');

// GET - All roles (Admin, Manager can write; Staff read-only)
router.get(
  "/searchproduct",
  authmiddleware,
  validateRequest({ query: queryParam() }),
  checkPermission("product", "read"),
  SearchProduct,
);
router.get("/", authmiddleware, checkPermission("product", "read"), getProduct);
router.get(
  "/codes/lookup",
  authmiddleware,
  validateRequest({ query: queryParam("code") }),
  checkPermission("product", "read"),
  lookupProductCodeByCode,
);
router.get(
  "/:productId/summary",
  authmiddleware,
  validateRequest({ params: idParam("productId") }),
  checkPermission("product", "read"),
  getProductSummary,
);
router.get(
  "/:productId/codes",
  authmiddleware,
  validateRequest({ params: idParam("productId") }),
  checkPermission("product", "read"),
  getProductCodesByProduct,
);
router.get(
  "/getTopProductsByQuantity",
  authmiddleware,
  getTopProductsByQuantity,
);

// POST - Admin and Manager only
router.post(
  "/",
  authmiddleware,
  validateRequest({ body: productBody }),
  checkPermission("product", "write"),
  offlineIdempotency,
  Addproduct,
);
router.post(
  "/:productId/codes",
  authmiddleware,
  validateRequest({ params: idParam("productId"), body: productCodeCreateBody }),
  checkPermission("product", "write"),
  offlineIdempotency,
  addProductCode,
);
router.post(
  "/:productId/codes/generate",
  authmiddleware,
  validateRequest({
    params: idParam("productId"),
    body: productCodeGenerateBody,
  }),
  checkPermission("product", "write"),
  offlineIdempotency,
  generateProductCode,
);

// PUT - Admin and Manager only
router.put(
  "/:id",
  authmiddleware,
  validateRequest({ params: idParam("id"), body: productUpdateBody }),
  checkPermission("product", "write"),
  offlineIdempotency,
  EditProduct,
);
router.put(
  "/code/:codeId",
  authmiddleware,
  validateRequest({ params: idParam("codeId"), body: productCodeUpdateBody }),
  checkPermission("product", "write"),
  offlineIdempotency,
  updateProductCode,
);

// DELETE - Admin and Manager only
router.delete(
  "/:productId",
  authmiddleware,
  validateRequest({ params: idParam("productId") }),
  checkRole("admin", "manager"),
  RemoveProduct,
);
router.delete(
  "/code/:codeId",
  authmiddleware,
  validateRequest({ params: idParam("codeId") }),
  checkRole("admin", "manager"),
  deleteProductCode,
);

module.exports = router;
