import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { AlertTriangle, Check, Eye, Layers, Barcode, Camera, Download, Landmark, Package, PackageX, Palette, Pencil, Plus, Printer, Receipt, Search, Tag, Trash2, X } from "lucide-react";
import RowActionsMenu from "../Components/RowActionsMenu";
import ConfirmModal from "../Components/ConfirmModal";
import ProductDetailDrawer from "../Components/ProductDetailDrawer";
import { useDispatch, useSelector } from "react-redux";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";

import {
  Addproduct,
  gettingallproducts,
  Searchproduct,
  Removeproduct,
  EditProduct,
  addProductCode,
  generateProductCode,
  deleteProductCode,
} from "../features/productSlice";
import { gettingallCategory } from "../features/categorySlice";
import { gettingallSupplier } from "../features/SupplierSlice";
import { fetchWarehouses } from "../features/warehouseSlice";
import toast from "react-hot-toast";
import { useRolePermissions } from "../hooks/useRolePermissions";
import NoData from "../Components/NoData";
import { TableSkeleton } from "../Components/LoadingSkeletons";
import { sortByDateValue } from "../lib/dateFormat";
import { validateNumberInput, validateTextInput } from "../lib/formValidation";
import {
  Button,
} from "../UI";
import CodeBadge from "../Components/CodeBadge";
import TablePagination from "../UI/TablePagination";
import BarcodeScannerModal from "../Components/BarcodeScannerModal";
import { lookupProductCodeByCode } from "../lib/barcodeApi";
import { printBarcodeLabel, downloadLabelSheetPdf } from "../lib/barcodeLabel";
import { usePageHeader } from "../lib/pageHeader";

const FORM_LABEL = "mb-1.5 block text-[13px] font-medium text-souq-ink";
const FORM_FIELD =
  "min-h-[48px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)] disabled:bg-souq-subtle disabled:text-souq-muted";
const PRODUCT_GRID =
  "grid grid-cols-[20px_96px_minmax(180px,1.4fr)_minmax(110px,0.9fr)_150px_110px_110px_110px_44px] gap-3 px-[22px]";
const PRODUCT_KPI_STYLES = {
  teal: { hex: "#02C7B0", border: "#A9EBE3", wash: "#EAFAF8", glow: "radial-gradient(130% 85% at 0% 100%,rgba(2,199,176,.30),rgba(255,255,255,0) 62%),#FFFFFF" },
  blue: { hex: "#1998FD", border: "#B4DBFE", wash: "#EAF4FF", glow: "radial-gradient(130% 85% at 0% 100%,rgba(25,152,253,.28),rgba(255,255,255,0) 62%),#FFFFFF" },
  violet: { hex: "#7A5AF9", border: "#D0C5FD", wash: "#F2EEFF", glow: "radial-gradient(130% 85% at 0% 100%,rgba(122,90,249,.28),rgba(255,255,255,0) 62%),#FFFFFF" },
  orange: { hex: "#FE5B1E", border: "#FFC7AE", wash: "#FFF0E8", glow: "radial-gradient(130% 85% at 0% 100%,rgba(254,91,30,.26),rgba(255,255,255,0) 62%),#FFFFFF" },
};

const UNIT_OPTIONS = ["Piece", "Box", "Carton", "Pack", "Dozen", "Kg", "Litre", "Meter"];
const DEFAULT_LOW_STOCK = 50;

const abbreviate = (value) => {
  const words = String(value).trim().split(/\s+/);
  return (words.length > 1 ? words.map((w) => w[0]).join("") : words[0].slice(0, 3))
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
};

const emptyOption = () => ({ name: "", vals: [], draft: "" });

const emptyCode = {
  code: "",
};

const formatStockFileName = () => "Stock.pdf";

const normalizePdfText = (value) =>
  String(value || "-")
    .replace(/\s+/g, " ")
    .trim();

const getRowQuantity = (row) =>
  Number(row?.code?.quantity ?? row?.product?.totalQuantity ?? 0);

function Productpage({ readOnly = false }) {
  const { hasPermission, isReadOnly: checkReadOnly } = useRolePermissions();

  // Determine if page is in read-only mode (from props OR role)
  const isReadOnlyMode = readOnly || checkReadOnly("product");
  const canWrite = hasPermission("product", "write");
  const canDelete = hasPermission("product", "delete");

  const {
    getallproduct,
    editedProduct,
    isproductadd,
    searchdata,
    isallproductget,
    pagination,
  } = useSelector((state) => state.product);

  const { getallCategory } = useSelector((state) => state.category);
  const { getallSupplier } = useSelector((state) => state.supplier);
  const { warehouses } = useSelector((state) => state.warehouse);

  const dispatch = useDispatch();

  const [productCodeQuery, setProductCodeQuery] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [company, setCompany] = useState("");
  const [Category, setCategory] = useState("");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [tradePrice, setTradePrice] = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [unit, setUnit] = useState("Piece");
  const [vendorId, setVendorId] = useState("");
  const [reorderLevel, setReorderLevel] = useState("");
  const [newProductCode, setNewProductCode] = useState("");
  const [openingWarehouse, setOpeningWarehouse] = useState("");
  const [openingQty, setOpeningQty] = useState("");
  const [variantsOn, setVariantsOn] = useState(false);
  const [variantOpts, setVariantOpts] = useState([emptyOption()]);
  const [variantRows, setVariantRows] = useState([]);
  const [dateAdded] = useState(new Date().toISOString().split("T")[0]);
  const [isFormVisible, setIsFormVisible] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const locationKey = useLocation().key;
  const [categoryFilter, setCategoryFilter] = useState("");
  const [stockFilter, setStockFilter] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [isCodeModalOpen, setIsCodeModalOpen] = useState(false);
  const [codeProductId, setCodeProductId] = useState(null);
  const [codeForm, setCodeForm] = useState({ ...emptyCode });
  const [createdAtSort, setCreatedAtSort] = useState("asc");
  const [errors, setErrors] = useState({});
  const [isFormSubmitting, setIsFormSubmitting] = useState(false);
  const [isCodeSubmitting, setIsCodeSubmitting] = useState(false);
  const [isCodeGenerating, setIsCodeGenerating] = useState(false);
  const [showFindScanner, setShowFindScanner] = useState(false);
  const [showAddCodeScanner, setShowAddCodeScanner] = useState(false);

  const PAGE_SIZE = 1000;
  const [currentPage, setCurrentPage] = useState(1);
  const [detailProductId, setDetailProductId] = useState(null);

  useEffect(() => {
    dispatch(
      gettingallproducts({
        page: currentPage,
        pageSize: PAGE_SIZE,
        sortDir: createdAtSort,
      }),
    );
    dispatch(gettingallCategory());
  }, [dispatch, editedProduct, isproductadd, currentPage, createdAtSort]);

  useEffect(() => {
    setCurrentPage(1);
  }, [productCodeQuery]);

  useEffect(() => {
    if (productCodeQuery.trim() === "") {
      dispatch(
        gettingallproducts({
          page: 1,
          pageSize: PAGE_SIZE,
          sortDir: createdAtSort,
        }),
      );
    }
  }, [dispatch, productCodeQuery, createdAtSort]);
  useEffect(() => {
    if (productCodeQuery.trim() !== "") {
      const debounce = setTimeout(() => {
        dispatch(Searchproduct(productCodeQuery));
      }, 500); // debounce for 0.5s
      return () => clearTimeout(debounce);
    }
    // dispatch(gettingallproducts());
  }, [productCodeQuery, dispatch]);

  const handleremove = async (productId) => {
    if (!canDelete) {
      toast.error("You do not have permission to delete products");
      return;
    }

    dispatch(Removeproduct(productId))
      .unwrap()
      .then(() => toast.success("Product removed successfully"))
      .catch((error) => toast.error(error || "Failed to remove product"));
  };

  const handleRowDelete = ({ productId, codeId, codeCount }) => {
    if (!canDelete) {
      toast.error("You do not have permission to delete products");
      return;
    }

    if (codeId && codeCount > 1) {
      dispatch(deleteProductCode({ codeId, productId }))
        .unwrap()
        .then(() => toast.success("Code deleted successfully"))
        .catch((error) => toast.error(error || "Failed to delete code"));
      return;
    }

    handleremove(productId);
  };

  const getId = (value) => value?.id ?? value?.id ?? value;

  const parseReorderLevel = () => {
    // Optional: left empty, the server uses its default (50) or keeps the saved value.
    if (String(reorderLevel).trim() === "") return undefined;
    const value = Number(reorderLevel);
    if (!Number.isFinite(value) || value < 0) {
      toast.error("Low-stock level must be 0 or more");
      return null;
    }
    return Math.floor(value);
  };

  const handleEditSubmit = (event) => {
    event.preventDefault();

    if (!canWrite) {
      toast.error("You do not have permission to edit products");
      return;
    }

    if (!selectedProduct) return;

    const nameCheck = validateField("name", name, (value) =>
      validateTextInput(value, "Product name", {
        required: true,
        minLength: 2,
        maxLength: 150,
      }),
    );
    if (!nameCheck.ok) {
      toast.error(nameCheck.message);
      return;
    }

    const descriptionCheck = validateField(
      "description",
      description,
      (value) =>
        validateTextInput(value, "Description", {
          required: false,
          maxLength: 500,
          allowEmpty: true,
        }),
    );
    if (!descriptionCheck.ok) {
      toast.error(descriptionCheck.message);
      return;
    }

    const companyCheck = validateField("company", company, (value) =>
      validateTextInput(value, "Company", {
        required: false,
        maxLength: 120,
        allowEmpty: true,
      }),
    );
    if (!companyCheck.ok) {
      toast.error(companyCheck.message);
      return;
    }

    if (!Category) {
      toast.error("Category is required");
      return;
    }

    const purchaseCheck = validateField(
      "purchasePrice",
      purchasePrice,
      (value) =>
        validateNumberInput(value, "Purchase price", {
          min: 0,
          allowZero: true,
        }),
    );
    if (!purchaseCheck.ok) {
      toast.error(purchaseCheck.message);
      return;
    }

    const tradeCheck = validateField("tradePrice", tradePrice, (value) =>
      validateNumberInput(value, "Trade price", {
        min: 0,
        allowZero: true,
      }),
    );
    if (!tradeCheck.ok) {
      toast.error(tradeCheck.message);
      return;
    }

    const saleCheck = validateField("salePrice", salePrice, (value) =>
      validateNumberInput(value, "Sale price", {
        min: 0,
        allowZero: true,
      }),
    );
    if (!saleCheck.ok) {
      toast.error(saleCheck.message);
      return;
    }

    const reorder = parseReorderLevel();
    if (reorder === null) return;

    const updatedData = {
      unit,
      vendor: vendorId || null,
      ...(reorder !== undefined ? { reorderLevel: reorder } : {}),
      name: nameCheck.value,
      description: descriptionCheck.value,
      company: companyCheck.value,
      Category,
      purchasePrice: purchaseCheck.value,
      tradePrice: tradeCheck.value,
      salePrice: saleCheck.value,
      dateAdded: selectedProduct.dateAdded || new Date().toISOString(),
    };
    setIsFormSubmitting(true);
    dispatch(EditProduct({ id: getId(selectedProduct), updatedData }))
      .unwrap()
      .then((result) => {
        toast.success(result?.offlinePending ? "Saved on this device; waiting to sync" : "Product updated successfully");
        closeForm();
      })
      .catch(() => toast.error("Failed to update product"))
      .finally(() => setIsFormSubmitting(false));
  };

  const submitProduct = async (event) => {
    event.preventDefault();

    if (!canWrite) {
      toast.error("You do not have permission to create products");
      return;
    }

    const nameCheck = validateField("name", name, (value) =>
      validateTextInput(value, "Product name", {
        required: true,
        minLength: 2,
        maxLength: 150,
      }),
    );
    if (!nameCheck.ok) {
      toast.error(nameCheck.message);
      return;
    }

    const descriptionCheck = validateField(
      "description",
      description,
      (value) =>
        validateTextInput(value, "Description", {
          required: false,
          maxLength: 500,
          allowEmpty: true,
        }),
    );
    if (!descriptionCheck.ok) {
      toast.error(descriptionCheck.message);
      return;
    }

    const companyCheck = validateField("company", company, (value) =>
      validateTextInput(value, "Company", {
        required: false,
        maxLength: 120,
        allowEmpty: true,
      }),
    );
    if (!companyCheck.ok) {
      toast.error(companyCheck.message);
      return;
    }

    if (!Category) {
      toast.error("Category is required");
      return;
    }

    const purchaseCheck = validateField(
      "purchasePrice",
      purchasePrice,
      (value) =>
        validateNumberInput(value, "Purchase price", {
          min: 0,
          allowZero: true,
        }),
    );
    if (!purchaseCheck.ok) {
      toast.error(purchaseCheck.message);
      return;
    }

    const tradeCheck = validateField("tradePrice", tradePrice, (value) =>
      validateNumberInput(value, "Trade price", {
        min: 0,
        allowZero: true,
      }),
    );
    if (!tradeCheck.ok) {
      toast.error(tradeCheck.message);
      return;
    }

    const saleCheck = validateField("salePrice", salePrice, (value) =>
      validateNumberInput(value, "Sale price", {
        min: 0,
        allowZero: true,
      }),
    );
    if (!saleCheck.ok) {
      toast.error(saleCheck.message);
      return;
    }

    const reorder = parseReorderLevel();
    if (reorder === null) return;

    let variantCodes = null;
    if (variantsOn) {
      if (!variantRows.length) {
        toast.error("Press Save under the options to create the variants first");
        return;
      }
      const codes = variantRows.map((r) => r.code.trim());
      if (codes.some((c) => !c)) {
        toast.error("Every variant needs a code");
        return;
      }
      if (new Set(codes.map((c) => c.toLowerCase())).size !== codes.length) {
        toast.error("Two variants have the same code");
        return;
      }
      if (variantRows.some((r) => Number(r.qty) < 0 || !Number.isFinite(Number(r.qty || 0)))) {
        toast.error("Variant quantities must be 0 or more");
        return;
      }
      if (variantRows.some((r) => Number(r.qty) > 0) && !openingWarehouse) {
        toast.error("Choose the warehouse for the opening stock");
        return;
      }
      variantCodes = variantRows.map((r) => ({
        code: r.code.trim(),
        variantName: r.label,
        quantity: Number(r.qty || 0),
      }));
    }

    const codeValue = variantsOn ? "" : newProductCode.trim();
    const openingQuantity = variantsOn ? 0 : Number(openingQty || 0);
    if (openingQuantity < 0 || !Number.isFinite(openingQuantity)) {
      toast.error("Opening quantity must be 0 or more");
      return;
    }
    if (openingQuantity > 0 && !codeValue) {
      toast.error("Add a product code to book opening stock against");
      return;
    }
    if (openingQuantity > 0 && !openingWarehouse) {
      toast.error("Choose a warehouse for the opening stock");
      return;
    }

    const productData = {
      unit,
      vendor: vendorId || null,
      ...(reorder !== undefined ? { reorderLevel: reorder } : {}),
      ...(variantCodes
        ? {
            productCodes: variantCodes,
            ...(variantCodes.some((c) => c.quantity > 0) ? { openingWarehouseId: openingWarehouse } : {}),
          }
        : {}),
      ...(codeValue ? { productCode: codeValue } : {}),
      ...(openingQuantity > 0
        ? { openingWarehouseId: openingWarehouse, openingQuantity }
        : {}),
      name: nameCheck.value,
      description: descriptionCheck.value,
      company: companyCheck.value,
      Category,
      purchasePrice: purchaseCheck.value,
      tradePrice: tradeCheck.value,
      salePrice: saleCheck.value,
      dateAdded: new Date(dateAdded).toISOString(),
    };

    setIsFormSubmitting(true);
    dispatch(Addproduct(productData))
      .unwrap()
      .then((result) => {
        toast.success(result?.offlinePending ? "Saved on this device; waiting to sync" : "Product added successfully");
        setCurrentPage(1);
        closeForm();
      })
      .catch((error) => toast.error(typeof error === "string" && error ? error : "Product add unsuccessful"))
      .finally(() => setIsFormSubmitting(false));
  };

  const resetForm = () => {
    setName("");
    setDescription("");
    setCompany("");
    setCategory("");
    setPurchasePrice("");
    setTradePrice("");
    setSalePrice("");
    setUnit("Piece");
    setVendorId("");
    setReorderLevel(String(DEFAULT_LOW_STOCK));
    setNewProductCode("");
    setOpeningWarehouse("");
    setOpeningQty("");
    setVariantsOn(false);
    setVariantOpts([emptyOption()]);
    setVariantRows([]);
    setErrors({});
  };

  const updateVariantOpt = (index, patch) =>
    setVariantOpts((prev) => prev.map((o, i) => (i === index ? { ...o, ...patch } : o)));

  const withDraftValues = (option) => {
    const vals = [...option.vals];
    String(option.draft || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean)
      .forEach((x) => {
        if (!vals.some((y) => y.toLowerCase() === x.toLowerCase())) vals.push(x);
      });
    return { ...option, vals, draft: "" };
  };

  const commitVariantDraft = (index) =>
    setVariantOpts((prev) => prev.map((o, i) => (i === index ? withDraftValues(o) : o)));

  const generateVariants = () => {
    const options = variantOpts
      .map(withDraftValues)
      .filter((o) => o.name.trim() || o.vals.length);
    if (!options.length || options.some((o) => !o.name.trim() || !o.vals.length)) {
      toast.error("Give every option a name and at least one value");
      return;
    }
    let combos = [[]];
    options.forEach((o) => {
      combos = combos.flatMap((c) => o.vals.map((x) => c.concat(x)));
    });
    if (combos.length > 100) {
      toast.error("That makes " + combos.length + " variants. Keep it under 100");
      return;
    }
    const base = newProductCode.trim() || abbreviate(name || "SKU") || "SKU";
    setVariantOpts(options);
    setVariantRows(
      combos.map((c) => {
        const key = c.join("/");
        const old = variantRows.find((r) => r.key === key);
        return old || { key, label: c.join(" / "), code: base + "-" + c.map(abbreviate).join("-"), qty: "" };
      }),
    );
  };

  // The top bar shows the back button, title and subtitle while the form is open.
  usePageHeader(
    isFormVisible
      ? { title: selectedProduct ? "Edit product" : "Create product", subtitle: selectedProduct ? "Update details and prices" : "Add a product to your catalog", onBack: () => closeForm() }
      : null,
  );

  const closeForm = () => {
    setIsFormVisible(false);
    setSearchParams({}, { replace: true });
    setSelectedProduct(null);
    resetForm();
  };

  const openForm = (product = null) => {
    if (!product) setSearchParams({ new: "1" }, { replace: true });
    if (product) {
      setSelectedProduct(product);
      setUnit(product.unit || "Piece");
      setVendorId(product.vendor ? String(product.vendor) : "");
      setReorderLevel(product.reorderLevel == null ? "" : String(product.reorderLevel));
      setName(product.name || "");
      setDescription(product.description || "");
      setCompany(product.company || product.brand || "");
      setCategory(getId(product.Category) || "");
      setPurchasePrice(
        product.purchasePrice ?? product.pricing?.currentPurchasePrice ?? "",
      );
      setTradePrice(
        product.tradePrice ?? product.pricing?.currentTradePrice ?? "",
      );
      setSalePrice(
        product.salePrice ??
          product.pricing?.currentSalesPrice ??
          product.Price ??
          "",
      );
    } else {
      setSelectedProduct(null);
      resetForm();
    }

    setErrors({});
    setIsFormVisible(true);
  };

  // Sidebar "Add ..." links arrive as ?new=1: open the create form once.
  // The URL decides whether the create form is open: ?new=1 opens it, and any
  // navigation without it (sidebar "List" link, browser Back) closes it. This
  // keeps the sidebar highlight on "Add ..." while it is open.
  useEffect(() => {
    const wantsNew = searchParams.get("new") === "1";
    if (wantsNew && !isFormVisible) {
      openForm();
    } else if (!wantsNew && isFormVisible) {
      closeForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, locationKey]);

  // Deep link from global search / scan: ?view=<productId> opens its detail panel.
  useEffect(() => {
    const viewId = searchParams.get("view");
    if (!viewId) return;
    setDetailProductId(viewId);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (!isFormVisible) return;
    dispatch(gettingallSupplier({ page: 1, pageSize: 100 }));
    dispatch(fetchWarehouses());
  }, [dispatch, isFormVisible]);

  const validateField = (field, value, validator) => {
    const result = validator(value);
    setErrors((prev) => ({
      ...prev,
      [field]: result.ok ? "" : result.message,
    }));
    return result;
  };

  const FIELD_RULES = {
    name: (v) => validateTextInput(v, "Product name", { required: true, minLength: 2, maxLength: 150 }),
    description: (v) => validateTextInput(v, "Description", { required: false, maxLength: 500, allowEmpty: true }),
    company: (v) => validateTextInput(v, "Company", { required: false, maxLength: 120, allowEmpty: true }),
    Category: (v) => validateTextInput(v, "Category", { required: true, maxLength: 80 }),
    purchasePrice: (v) => validateNumberInput(v, "Purchase price", { min: 0, allowZero: true }),
    tradePrice: (v) => validateNumberInput(v, "Trade price", { min: 0, allowZero: true }),
    salePrice: (v) => validateNumberInput(v, "Sale price", { min: 0, allowZero: true }),
  };
  const bind = (field, value, setter) => ({
    value,
    onChange: (e) => {
      setter(e.target.value);
      validateField(field, e.target.value, FIELD_RULES[field]);
    },
    onBlur: (e) => validateField(field, e.target.value, FIELD_RULES[field]),
  });

  const handleEditClick = (product) => {
    if (isReadOnlyMode) {
      toast.error("You can only view products in read-only mode");
      return;
    }

    openForm(product);
  };

  const openCodeModal = (productId) => {
    setCodeProductId(productId);
    setCodeForm({ ...emptyCode });
    setIsCodeSubmitting(false);
    setIsCodeModalOpen(true);
  };

  const closeCodeModal = () => {
    setIsCodeModalOpen(false);
    setCodeProductId(null);
    setCodeForm({ ...emptyCode });
    setIsCodeSubmitting(false);
  };

  const handleAddCode = async () => {
    if (!codeProductId) return;
    const codeCheck = validateField("code", codeForm.code, (value) =>
      validateTextInput(value, "Shade code", {
        required: true,
        minLength: 1,
        maxLength: 60,
      }),
    );
    if (!codeCheck.ok) {
      toast.error(codeCheck.message);
      return;
    }

    const payload = {
      code: codeCheck.value,
    };

    try {
      const existing = await lookupProductCodeByCode(codeCheck.value);
      const matches =
        existing?.match === "single"
          ? [existing]
          : existing?.match === "multiple"
            ? existing.options
            : [];
      const usedElsewhere = matches.some(
        (entry) => String(entry.product?.id) !== String(codeProductId),
      );
      if (usedElsewhere) {
        toast(
          `Heads up: "${codeCheck.value}" is already used on another product.`,
          { icon: "⚠️" },
        );
      }
    } catch {
      // A 404 just means the code isn't used anywhere yet — nothing to warn about.
    }

    setIsCodeSubmitting(true);
    dispatch(addProductCode({ productId: codeProductId, codeData: payload }))
      .unwrap()
      .then((result) => {
        toast.success(result?.offlinePending ? "Saved on this device; waiting to sync" : "Code added");
        setCodeForm({ ...emptyCode });
      })
      .catch((error) => toast.error(error || "Failed to add code"))
      .finally(() => setIsCodeSubmitting(false));
  };

  const handleScanNewCode = (rawCode) => {
    const scanned = String(rawCode || "").trim();
    if (!scanned) return;

    setCodeForm((prev) => ({ ...prev, code: scanned }));
    validateField("code", scanned, (current) =>
      validateTextInput(current, "Shade code", {
        required: true,
        minLength: 1,
        maxLength: 60,
      }),
    );
    setShowAddCodeScanner(false);
  };

  const handleGenerateCode = () => {
    if (!codeProductId) return;
    setIsCodeGenerating(true);
    dispatch(generateProductCode({ productId: codeProductId, codeData: {} }))
      .unwrap()
      .then((result) => {
        toast.success(result?.offlinePending ? "Request saved on this device; waiting to sync" : `Barcode ${result.productCode?.code} generated`);
      })
      .catch((error) => toast.error(error || "Failed to generate barcode"))
      .finally(() => setIsCodeGenerating(false));
  };

  const handlePrintLabel = (code) => {
    const printed = printBarcodeLabel({
      code: code.code,
      productName: codeProduct?.name,
      variantName: code.variantName,
      price: codeProduct?.salePrice || codeProduct?.Price,
    });
    if (!printed) {
      toast.error("Please allow pop-ups to print the label");
    }
  };

  const handlePrintAllLabels = () => {
    const codes = codeProduct?.productCodes || [];
    if (!codes.length) {
      toast.error("No codes to print for this product");
      return;
    }
    downloadLabelSheetPdf(
      codes.map((code) => ({
        code: code.code,
        productName: codeProduct?.name,
        price: codeProduct?.salePrice || codeProduct?.Price,
      })),
      `${String(codeProduct?.name || "product").replace(/[^a-z0-9-_]+/gi, "_")}_labels.pdf`,
    );
  };

  const resolveFindScannedCode = (rawCode) => {
    const scanned = String(rawCode || "").trim();
    if (!scanned) return;

    setShowFindScanner(false);
    setProductCodeQuery(scanned);
  };

  const handleDeleteCode = (codeId) => {
    if (!codeProductId) return;
    dispatch(deleteProductCode({ codeId, productId: codeProductId }))
      .unwrap()
      .then(() => toast.success("Code deleted"))
      .catch((error) => toast.error(error || "Failed to delete code"));
  };

  const displayProducts = useMemo(
    () => (productCodeQuery.trim() !== "" ? searchdata || [] : getallproduct),
    [productCodeQuery, searchdata, getallproduct],
  );

  const displayRows = useMemo(() => {
    if (!Array.isArray(displayProducts)) return [];
    const rows = [];
    displayProducts.forEach((product) => {
      const codes = Array.isArray(product.productCodes)
        ? product.productCodes
        : [];
      if (!codes.length) {
        rows.push({ product, code: null });
        return;
      }
      codes.forEach((code) => rows.push({ product, code }));
    });
    return rows;
  }, [displayProducts]);

  const filteredRows = useMemo(() => {
    const normalizedQuery = productCodeQuery.trim().toLowerCase();
    const baseRows = displayRows.filter((row) => {
      if (categoryFilter) {
        const catId = getId(row.product?.Category) ?? row.product?.categoryId ?? row.product?.Category;
        if (String(catId) !== String(categoryFilter)) return false;
      }
      if (stockFilter) {
        const qty = getRowQuantity(row);
        if (stockFilter === "out" && qty > 0) return false;
        if (stockFilter === "low" && !(qty > 0 && qty < (row.product?.reorderLevel ?? DEFAULT_LOW_STOCK))) return false;
        if (stockFilter === "in" && qty <= 0) return false;
      }
      return true;
    });
    if (!normalizedQuery) return baseRows;

    const matchesSearch = ({ product, code }) => {
      const productName = String(product?.name || "").toLowerCase();
      const company = String(
        product?.company || product?.brand || "",
      ).toLowerCase();
      const category = String(product?.Category?.name || "").toLowerCase();
      const productDescription = String(
        product?.description || "",
      ).toLowerCase();
      const codeValue = String(code?.code || "").toLowerCase();
      const variantValue = String(code?.variantName || "").toLowerCase();

      return (
        productName.includes(normalizedQuery) ||
        company.includes(normalizedQuery) ||
        category.includes(normalizedQuery) ||
        productDescription.includes(normalizedQuery) ||
        codeValue.includes(normalizedQuery) ||
        variantValue.includes(normalizedQuery)
      );
    };

    const codeRows = baseRows.filter((row) => {
      if (!row?.product) return false;
      return matchesSearch(row);
    });

    return codeRows;
  }, [displayRows, productCodeQuery, categoryFilter, stockFilter]);

  const sortedRows = useMemo(
    () =>
      sortByDateValue(
        filteredRows || [],
        (row) => row.product?.createdAt,
        createdAtSort,
      ),
    [filteredRows, createdAtSort],
  );

  const tableTotals = useMemo(() => {
    return sortedRows.reduce(
      (acc, row) => {
        const product = row.product || {};
        const quantity = getRowQuantity(row);
        const purchasePrice = Number(product.purchasePrice ?? 0);
        const tradePrice = Number(product.tradePrice ?? 0);
        const salePrice = Number(product.salePrice ?? 0);

        acc.rowCount += 1;
        acc.totalQuantity += quantity;
        acc.purchaseValue += quantity * purchasePrice;
        acc.tradeValue += quantity * tradePrice;
        acc.storeValue += quantity * salePrice;

        const productId = getId(product);
        if (productId !== undefined && productId !== null) {
          acc.uniqueProductIds.add(productId);
        }

        return acc;
      },
      {
        rowCount: 0,
        totalQuantity: 0,
        purchaseValue: 0,
        tradeValue: 0,
        storeValue: 0,
        uniqueProductIds: new Set(),
      },
    );
  }, [sortedRows]);

  const stockReportRows = useMemo(() => {
    return sortedRows.map((row, index) => {
      const product = row.product || {};
      const code = row.code || null;

      return {
        no: index + 1,
        productName: normalizePdfText(product.name),
        productCode: normalizePdfText(code?.code || "-"),
        company: normalizePdfText(product.company || product.brand || "-"),
        category: normalizePdfText(product.Category?.name || "-"),
        description: normalizePdfText(product.description || "-"),
        qty: getRowQuantity(row),
      };
    });
  }, [sortedRows]);

  const handleDownloadStock = () => {
    if (!stockReportRows.length) {
      toast.error("No stock data available to download");
      return;
    }

    const toastId = toast.loading("Preparing stock PDF...");

    try {
      const pdf = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
        compress: true,
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const marginX = 10;
      const topBandHeight = 18;
      const generatedAt = new Date().toLocaleString("en-PK", {
        dateStyle: "medium",
        timeStyle: "short",
      });

      pdf.setFillColor(15, 118, 110);
      pdf.rect(0, 0, pageWidth, topBandHeight, "F");

      pdf.setTextColor(255, 255, 255);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(18);
      pdf.text("Stock Report", marginX, 11);

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(10);
      pdf.text(`Generated: ${generatedAt}`, pageWidth - marginX, 11, {
        align: "right",
      });

      autoTable(pdf, {
        startY: topBandHeight + 8,
        head: [
          [
            "#",
            "Product Name",
            "Product Code",
            "Quantity",
            "Company",
            "Category",
            "Description",
          ],
        ],
        body: stockReportRows.map((row) => [
          row.no,
          row.productName,
          row.productCode,
          row.qty,
          row.company,
          row.category,
          row.description,
        ]),
        margin: { left: marginX, right: marginX, top: 10, bottom: 12 },
        theme: "grid",
        pageBreak: "auto",
        styles: {
          font: "helvetica",
          fontSize: 7.5,
          cellPadding: 2.2,
          overflow: "linebreak",
          valign: "middle",
          textColor: [30, 41, 59],
          lineColor: [226, 232, 240],
        },
        headStyles: {
          fillColor: [15, 118, 110],
          textColor: [255, 255, 255],
          fontStyle: "bold",
          fontSize: 8,
          halign: "left",
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252],
        },
        didDrawPage: (data) => {
          const footerY = pageHeight - 7;
          pdf.setDrawColor(203, 213, 225);
          pdf.line(marginX, footerY - 4, pageWidth - marginX, footerY - 4);
          pdf.setFontSize(8);
          pdf.setTextColor(71, 85, 105);
          pdf.setFont("helvetica", "normal");
          pdf.text(`Stock Report`, marginX, footerY);
          pdf.text(`Page ${data.pageNumber}`, pageWidth - marginX, footerY, {
            align: "right",
          });
        },
      });

      pdf.save(formatStockFileName());
      toast.success("Stock PDF downloaded", { id: toastId });
    } catch (error) {
      console.error("Failed to generate stock PDF", error);
      toast.error("Failed to download stock PDF", { id: toastId });
    }
  };

  // Plain CSV of the rows currently listed (respects the filters and search).
  const handleDownloadCsv = () => {
    const escapeCell = (value) => '"' + String(value ?? "").replace(/"/g, '""') + '"';
    const header = ["Code", "Product", "Category", "Stock", "Purchase", "Trade", "Sale"];
    const lines = sortedRows.map((row) => [
      row.code?.code || row.product?.name || "",
      row.product?.name || "",
      row.product?.Category?.name || "",
      getRowQuantity(row),
      row.product?.purchasePrice ?? 0,
      row.product?.tradePrice ?? 0,
      row.product?.salePrice ?? 0,
    ]);
    const csv = [header, ...lines].map((cells) => cells.map(escapeCell).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "stock.csv";
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Stock list downloaded");
  };

  const codeProduct = useMemo(
    () =>
      getallproduct.find((product) => getId(product) === codeProductId) || null,
    [getallproduct, codeProductId],
  );

  return (
    <div className="min-h-[92vh] bg-souq-page p-4 sm:p-5">
      {/* KPI cards: totals follow the visible (filtered) rows */}
      <section aria-label="Product totals" className={`mb-[15px] grid grid-cols-1 gap-gutter sm:grid-cols-2 xl:grid-cols-4 ${isFormVisible ? "hidden" : ""}`}>
        {[
          { label: "Total quantity", value: tableTotals.totalQuantity, money: false, accent: "teal", Icon: Package },
          { label: "Purchase value", value: tableTotals.purchaseValue, money: true, accent: "blue", Icon: Receipt },
          { label: "Trade value", value: tableTotals.tradeValue, money: true, accent: "violet", Icon: Tag },
          { label: "Store value", value: tableTotals.storeValue, money: true, accent: "orange", Icon: Landmark },
        ].map(({ label, value, money, accent, Icon }) => {
          const style = PRODUCT_KPI_STYLES[accent];
          return (
            <div key={label} className="flex flex-col gap-3 rounded-card border p-4" style={{ borderColor: style.border, background: style.glow }}>
              <div className="flex items-center gap-2.5 text-sm font-medium text-souq-ink">
                <span className="flex h-[38px] w-[38px] items-center justify-center rounded-xl" style={{ background: style.wash }}>
                  <Icon size={20} strokeWidth={2.1} color={style.hex} aria-hidden="true" />
                </span>
                {label}
              </div>
              <div className="flex items-end justify-between gap-2">
                <div className="text-[25px] font-semibold leading-none tracking-[-0.02em] text-souq-ink">
                  {money && <span className="mr-1 text-sm font-medium tracking-normal text-souq-muted">Rs</span>}
                  {Number(value || 0).toLocaleString()}
                </div>
                <span className="flex h-11 items-end gap-1.5" aria-hidden="true">
                  {[14, 22, 32].map((h) => (
                    <i key={h} className="block w-3.5 rounded-[5px]" style={{ height: h, background: style.hex + "40" }} />
                  ))}
                  <i className="block h-11 w-3.5 rounded-[5px]" style={{ background: "linear-gradient(180deg, " + style.hex + "99, " + style.hex + ")" }} />
                </span>
              </div>
            </div>
          );
        })}
      </section>

      {/* Filters */}
      <section aria-label="Filters" className={`souq-card mb-[15px] flex flex-wrap items-center gap-2.5 !px-3.5 !py-2.5 ${isFormVisible ? "!hidden" : ""}`}>
        <label className="flex min-h-[48px] min-w-[220px] flex-[2_1_320px] items-center gap-2.5 rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9]">
          <Search size={18} className="shrink-0 text-souq-muted" aria-hidden="true" />
          <input
            type="search"
            value={productCodeQuery}
            onChange={(e) => setProductCodeQuery(e.target.value)}
            maxLength={120}
            aria-label="Search products"
            placeholder="Search by name, code, company or category"
            className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0"
          />
        </label>
        <select aria-label="Category" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="min-h-[48px] min-w-[150px] rounded-xl border border-souq-line bg-white px-3.5 text-sm font-medium text-souq-ink">
          <option value="">All categories</option>
          {(getallCategory || []).map((c) => (
            <option key={getId(c)} value={getId(c)}>{c.name}</option>
          ))}
        </select>
        <select aria-label="Stock level" value={stockFilter} onChange={(e) => setStockFilter(e.target.value)} className="min-h-[48px] min-w-[150px] rounded-xl border border-souq-line bg-white px-3.5 text-sm font-medium text-souq-ink">
          <option value="">All stock levels</option>
          <option value="out">Out of stock</option>
          <option value="low">Low stock</option>
          <option value="in">In stock</option>
        </select>
        <button type="button" onClick={() => setShowFindScanner(true)} className="flex min-h-[48px] items-center gap-2 rounded-xl border border-souq-line bg-white px-4 text-sm font-semibold text-souq-ink hover:border-souq-blue">
          <Camera size={16} aria-hidden="true" /> Scan to find
        </button>
        <button type="button" onClick={handleDownloadStock} className="flex min-h-[48px] items-center gap-2 rounded-xl border border-souq-line bg-white px-4 text-sm font-semibold text-souq-ink hover:border-souq-blue">
          <Download size={16} aria-hidden="true" /> Download stock
        </button>
        <button type="button" onClick={handleDownloadCsv} className="flex min-h-[48px] items-center gap-2 rounded-xl border border-souq-line bg-white px-4 text-sm font-semibold text-souq-ink hover:border-souq-blue">
          <Download size={16} aria-hidden="true" /> CSV
        </button>
        {isReadOnlyMode && <span className="souq-pill souq-pill-amber">Read-only mode</span>}
      </section>

      {/* LIST */}
      <section aria-label="Products" className={`souq-card !px-0 !pb-0 ${isFormVisible ? "!hidden" : ""}`}>
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 px-[22px]">
          <div>
            <h2 className="text-base font-semibold leading-[22px] text-souq-ink">All products</h2>
            <p className="mt-[3px] text-[12.5px] text-souq-muted">
              {sortedRows.length} {sortedRows.length === 1 ? "row" : "rows"} · totals above follow these filters ·{" "}
              <button
                type="button"
                onClick={() => setCreatedAtSort((prev) => (prev === "asc" ? "desc" : "asc"))}
                className="font-semibold text-souq-blue-ink hover:underline"
                aria-label="Toggle date order"
              >
                {createdAtSort === "asc" ? "oldest first" : "newest first"}
              </button>
            </p>
          </div>
          {canWrite && (
            <button
              type="button"
              onClick={() => openForm()}
              className="flex min-h-[46px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink"
            >
              <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
              Create product
            </button>
          )}
        </div>

        {isallproductget ? (
          <div className="border-t border-souq-divider p-4"><TableSkeleton rows={6} showFilters={false} /></div>
        ) : !Array.isArray(displayProducts) || sortedRows.length === 0 ? (
          <div className="border-t border-souq-divider p-10 text-center">
            <NoData title="No Products Found" description="Try adjusting filters or add a new product to get started." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[960px]">
              <div className={`${PRODUCT_GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-souq-muted`}>
                <span className="block h-5 w-5 rounded-md border-[1.5px] border-[#D5DAE0] bg-white" aria-hidden="true" />
                <span>Code</span>
                <span>Product</span>
                <span>Category</span>
                <span>Stock</span>
                <span>Purchase</span>
                <span>Trade</span>
                <span>Sale</span>
                {!isReadOnlyMode && <span className="sr-only">Actions</span>}
              </div>

              {sortedRows.map((row, index) => {
                const product = row.product;
                const code = row.code;
                const codeCount = Array.isArray(product.productCodes) ? product.productCodes.length : 0;
                const isCodeDelete = Boolean(code && codeCount > 1);
                const quantity = getRowQuantity(row);
                const name = product.name;
                const menuItems = [
                  { label: "View details", icon: Eye, onClick: () => setDetailProductId(getId(product)) },
                  canWrite && { label: "Edit product", icon: Pencil, onClick: () => handleEditClick(product) },
                  canWrite && { label: "Manage codes", icon: Palette, onClick: () => openCodeModal(getId(product)) },
                  canDelete && {
                    label: isCodeDelete ? "Delete code" : "Delete product",
                    icon: Trash2,
                    danger: true,
                    onClick: () => setDeleteTarget({ productId: getId(product), codeId: getId(code), codeCount, isCodeDelete, name }),
                  },
                ].filter(Boolean);

                return (
                  <div
                    key={`${getId(product)}-${getId(code) || "no-code"}-${index}`}
                    role="button"
                    tabIndex={0}
                    aria-label={`View details for ${name}`}
                    onClick={() => setDetailProductId(getId(product))}
                    onKeyDown={(event) => {
                      if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                        event.preventDefault();
                        setDetailProductId(getId(product));
                      }
                    }}
                    className={`${PRODUCT_GRID} cursor-pointer items-center border-t border-souq-divider py-3 text-[13.5px] text-souq-ink hover:bg-souq-hover focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-souq-blue-ink`}
                  >
                    <span className="block h-5 w-5 rounded-md border-[1.5px] border-[#D5DAE0] bg-white" aria-hidden="true" />
                    <span className="min-w-0">{code ? <span className="souq-code">{code.code}</span> : <span className="souq-code max-w-full truncate" title="No code assigned - showing the product name">{product.name}</span>}</span>
                    <span className="min-w-0">
                      <span className="block font-semibold leading-[18px]">{name}</span>
                      <span className="block truncate text-[12.5px] text-souq-muted">
                        {code?.variantName || ""}
                      </span>
                    </span>
                    <span className="text-souq-ink-soft">{product.Category?.name || "—"}</span>
                    <span>
                      {quantity <= 0 ? (
                        <span className="souq-pill souq-pill-red"><PackageX aria-hidden="true" />Out of stock</span>
                      ) : quantity < (product.reorderLevel ?? DEFAULT_LOW_STOCK) ? (
                        <span className="flex items-center gap-2">
                          <b className="font-semibold tabular-nums">{quantity}</b>
                          <span className="souq-pill souq-pill-amber"><AlertTriangle aria-hidden="true" />Low stock</span>
                        </span>
                      ) : (
                        <b className="font-semibold tabular-nums">{quantity.toLocaleString()}</b>
                      )}
                    </span>
                    <span className="tabular-nums">Rs {Number(product.purchasePrice ?? 0).toLocaleString()}</span>
                    <span className="tabular-nums">Rs {Number(product.tradePrice ?? 0).toLocaleString()}</span>
                    <span className="font-semibold tabular-nums">Rs {Number(product.salePrice ?? 0).toLocaleString()}</span>
                    {menuItems.length ? (
                      <span onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                        <RowActionsMenu label={`Actions for ${name}`} items={menuItems} />
                      </span>
                    ) : <span />}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-souq-divider px-[22px] py-2.5">
          <span className="text-[12.5px] text-souq-muted">
            {sortedRows.length > 0
              ? `Showing ${sortedRows.length} rows`
              : pagination.totalItems > 0
                ? "Nothing matches these filters"
                : "No products yet"}
          </span>
          <TablePagination
            currentPage={pagination.page}
            totalPages={pagination.totalPages}
            totalItems={pagination.totalItems}
            pageSize={pagination.pageSize}
            onPageChange={setCurrentPage}
          />
        </div>
      </section>

      <ProductDetailDrawer
        productId={detailProductId}
        open={detailProductId !== null}
        onClose={() => setDetailProductId(null)}
        canAdjust={canWrite && !isReadOnlyMode}
        onEdit={
          canWrite && !isReadOnlyMode
            ? () => {
                const target = (Array.isArray(getallproduct) ? getallproduct : []).find((p) => String(getId(p)) === String(detailProductId));
                setDetailProductId(null);
                if (target) handleEditClick(target);
              }
            : undefined
        }
        onAdjusted={() =>
          dispatch(gettingallproducts({ page: currentPage, pageSize: PAGE_SIZE, sortDir: createdAtSort }))
        }
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={deleteTarget?.isCodeDelete ? "Delete this code?" : "Delete this product?"}
        description={
          deleteTarget?.isCodeDelete
            ? `This permanently removes the code from “${deleteTarget?.name}”. This can't be undone.`
            : `This permanently removes “${deleteTarget?.name}” from inventory. This can't be undone.`
        }
        confirmText={deleteTarget?.isCodeDelete ? "Delete code" : "Delete product"}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const target = deleteTarget;
          setDeleteTarget(null);
          handleRowDelete(target);
        }}
      />

      {/* CREATE / EDIT PRODUCT (page mode, replaces the list while open) */}
      {isFormVisible && (
        <form
          onSubmit={selectedProduct ? handleEditSubmit : submitProduct}
          className="flex flex-col gap-[15px]"
          noValidate={false}
        >
          <section className="souq-card">
            <div className="-mx-[22px] -mt-0.5 mb-[18px] border-b border-souq-divider px-[22px] pb-3.5">
              <h2 className="text-base font-semibold leading-[22px]">Product details</h2>
              <p className="mt-[3px] text-[12.5px] text-souq-muted">Name, company and category</p>
            </div>
            <div className="grid gap-4 md:grid-cols-6">
              <div className="md:col-span-3">
                <label htmlFor="p-name" className={FORM_LABEL}>Name <span className="text-[#EE4445]">*</span></label>
                <input id="p-name" type="text" placeholder="e.g. Dining Table" className={FORM_FIELD} maxLength={150} required {...bind("name", name, setName)} />
                {errors.name && <p className="souq-field-error">{errors.name}</p>}
              </div>
              <div className="md:col-span-3">
                <label htmlFor="p-company" className={FORM_LABEL}>Company <span className="text-[#EE4445]">*</span></label>
                <input id="p-company" type="text" placeholder="Brand or manufacturer" className={FORM_FIELD} maxLength={120} required {...bind("company", company, setCompany)} />
                {errors.company && <p className="souq-field-error">{errors.company}</p>}
              </div>
              <div className="md:col-span-2">
                <label htmlFor="p-category" className={FORM_LABEL}>Category <span className="text-[#EE4445]">*</span></label>
                <select id="p-category" className={FORM_FIELD} value={Category} {...bind("Category", Category, setCategory)}>
                  <option value="">Select category</option>
                  {getallCategory?.map((c) => (
                    <option key={getId(c)} value={getId(c)}>{c.name}</option>
                  ))}
                </select>
                {errors.Category && <p className="souq-field-error">{errors.Category}</p>}
              </div>
              <div className="md:col-span-2">
                <label htmlFor="p-unit" className={FORM_LABEL}>Unit</label>
                <select id="p-unit" className={FORM_FIELD} value={unit} onChange={(e) => setUnit(e.target.value)}>
                  {[...new Set([unit, ...UNIT_OPTIONS])].map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label htmlFor="p-vendor" className={FORM_LABEL}>Main vendor <span className="font-normal text-souq-muted">(Optional)</span></label>
                <select id="p-vendor" className={FORM_FIELD} value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
                  <option value="">None</option>
                  {(getallSupplier || []).map((v) => (
                    <option key={getId(v)} value={getId(v)}>{v.name}</option>
                  ))}
                </select>
              </div>
              {!selectedProduct && (
                <div className="md:col-span-3">
                  <label htmlFor="p-code" className={FORM_LABEL}>Product code <span className="font-normal text-souq-muted">(Optional)</span></label>
                  <input id="p-code" type="text" maxLength={60} placeholder="e.g. EL-14 or scan the barcode" className={FORM_FIELD} value={newProductCode} onChange={(e) => setNewProductCode(e.target.value)} />
                  {variantsOn && <p className="mt-1 text-xs text-souq-muted">Used as the start of each variant code</p>}
                </div>
              )}
              <div className={selectedProduct ? "md:col-span-6" : "md:col-span-3"}>
                <label htmlFor="p-reorder" className={FORM_LABEL}>Low-stock level <span className="font-normal text-souq-muted">(Optional)</span></label>
                <input id="p-reorder" type="number" min="0" step="1" placeholder={String(DEFAULT_LOW_STOCK)} className={FORM_FIELD} value={reorderLevel} onChange={(e) => setReorderLevel(e.target.value)} />
                <p className="mt-1 text-xs text-souq-muted">Warn when stock falls below this. Left empty, it uses {DEFAULT_LOW_STOCK}</p>
              </div>
              <div className="md:col-span-6">
                <label htmlFor="p-desc" className={FORM_LABEL}>Description <span className="font-normal text-souq-muted">(Optional)</span></label>
                <input id="p-desc" type="text" placeholder="Short description" className={FORM_FIELD} maxLength={500} {...bind("description", description, setDescription)} />
                {errors.description && <p className="souq-field-error">{errors.description}</p>}
              </div>
            </div>

            <div className="souq-overline my-5">Pricing</div>
            <div className="grid gap-4 md:grid-cols-3">
              {[
                ["purchasePrice", "Purchase price (Rs)", purchasePrice, setPurchasePrice],
                ["tradePrice", "Trade price (Rs)", tradePrice, setTradePrice],
                ["salePrice", "Sale price (Rs)", salePrice, setSalePrice],
              ].map(([field, label, value, setter]) => (
                <div key={field}>
                  <label htmlFor={`p-${field}`} className={FORM_LABEL}>{label}</label>
                  <input id={`p-${field}`} type="number" min="0" step="0.01" className={FORM_FIELD} {...bind(field, value, setter)} />
                  {errors[field] && <p className="souq-field-error">{errors[field]}</p>}
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-souq-muted">Prices for this product.</p>
          </section>

          {!selectedProduct && (
            <section className="souq-card">
              <div className="-mx-[22px] -mt-0.5 mb-[18px] flex items-center justify-between gap-3 border-b border-souq-divider px-[22px] pb-3.5">
                <div>
                  <h2 className="text-base font-semibold leading-[22px]">Variants</h2>
                  <p className="mt-[3px] text-[12.5px] text-souq-muted">
                    {variantsOn && variantOpts.some((o) => o.vals.length)
                      ? variantOpts.filter((o) => o.vals.length).map((o) => (o.name || "Option") + " (" + o.vals.length + ")").join(" × ") + " = " + variantOpts.filter((o) => o.vals.length).reduce((a, o) => a * o.vals.length, 1) + " variants"
                      : "Does this product come in colours, sizes or other options?"}
                  </p>
                </div>
                <label className="flex cursor-pointer items-center gap-2.5 text-[13px] font-semibold text-souq-ink">
                  This product has variants
                  <button
                    type="button"
                    role="switch"
                    aria-checked={variantsOn}
                    onClick={() => setVariantsOn((v) => !v)}
                    className={"relative h-[26px] w-[46px] rounded-full transition " + (variantsOn ? "bg-souq-primary" : "bg-[#D5DAE0]")}
                  >
                    <i className={"absolute top-[3px] h-5 w-5 rounded-full bg-white shadow transition-all " + (variantsOn ? "left-[23px]" : "left-[3px]")} />
                  </button>
                </label>
              </div>

              {!variantsOn ? (
                <p className="text-[13px] text-souq-muted">
                  Turn this on if the product has options such as Color or Size. Each combination becomes its own code with its own stock.
                </p>
              ) : (
                <div className="space-y-4">
                  {variantOpts.map((opt, i) => (
                    <div key={i} className="grid items-start gap-4 md:grid-cols-[minmax(160px,1fr)_minmax(0,2.4fr)_44px]">
                      <div>
                        <label className={FORM_LABEL}>Option <span className="text-[#EE4445]">*</span></label>
                        <input type="text" className={FORM_FIELD} placeholder="e.g. Color" maxLength={40} value={opt.name} onChange={(e) => updateVariantOpt(i, { name: e.target.value })} />
                      </div>
                      <div>
                        <label className={FORM_LABEL}>Value <span className="text-[#EE4445]">*</span></label>
                        <div className="flex min-h-[48px] flex-wrap items-center gap-1.5 rounded-xl border border-souq-line bg-white px-2.5 py-1.5 focus-within:border-souq-teal">
                          {opt.vals.map((v, k) => (
                            <span key={v} className="flex items-center gap-1 rounded-lg bg-souq-control px-2.5 py-1 text-[13px] font-medium text-souq-ink">
                              {v}
                              <button type="button" aria-label={"Remove " + v} onClick={() => updateVariantOpt(i, { vals: opt.vals.filter((_, idx) => idx !== k) })} className="text-souq-muted hover:text-souq-ink">×</button>
                            </span>
                          ))}
                          <input
                            type="text"
                            value={opt.draft}
                            placeholder="Enter values separated by comma"
                            onChange={(e) => updateVariantOpt(i, { draft: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === ",") {
                                e.preventDefault();
                                commitVariantDraft(i);
                              } else if (e.key === "Backspace" && !opt.draft && opt.vals.length) {
                                updateVariantOpt(i, { vals: opt.vals.slice(0, -1) });
                              }
                            }}
                            onBlur={() => opt.draft.trim() && commitVariantDraft(i)}
                            className="min-w-[160px] flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label="Remove option"
                        onClick={() => {
                          setVariantOpts((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== i) : [emptyOption()]));
                          setVariantRows([]);
                        }}
                        className="mt-[26px] flex h-11 w-11 items-center justify-center rounded-xl border border-souq-line bg-white text-souq-ink-soft hover:border-[#EE4445] hover:text-[#EE4445]"
                      >
                        <X size={18} aria-hidden="true" />
                      </button>
                    </div>
                  ))}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button type="button" onClick={() => setVariantOpts((prev) => [...prev, emptyOption()])} className="flex min-h-[44px] items-center gap-2 rounded-xl border border-dashed border-souq-line px-4 text-sm font-semibold text-souq-ink hover:border-souq-blue">
                      <Plus size={16} aria-hidden="true" /> Add more variant
                    </button>
                    <button type="button" onClick={generateVariants} className="flex min-h-[44px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand hover:brightness-95">
                      <Layers size={16} aria-hidden="true" /> Save options
                    </button>
                  </div>

                  {variantRows.length > 0 && (
                    <div>
                      <div className="souq-overline mb-3">Variants · {variantRows.length}</div>
                      <div className="mb-3 max-w-[320px]">
                        <label htmlFor="v-wh" className={FORM_LABEL}>Opening stock warehouse <span className="font-normal text-souq-muted">(Optional)</span></label>
                        <select id="v-wh" className={FORM_FIELD} value={openingWarehouse} onChange={(e) => setOpeningWarehouse(e.target.value)}>
                          <option value="">None</option>
                          {(warehouses || []).map((w) => (
                            <option key={getId(w)} value={getId(w)}>{w.name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="overflow-x-auto rounded-xl border border-souq-line">
                        <div className="min-w-[520px]">
                          <div className="grid grid-cols-[minmax(160px,1.4fr)_minmax(140px,1fr)_100px_44px] gap-3 bg-souq-subtle px-3.5 py-2.5 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-souq-muted">
                            <span>Variant</span><span>Code</span><span>Qty</span><span className="sr-only">Remove</span>
                          </div>
                          {variantRows.map((row, i) => (
                            <div key={row.key} className="grid grid-cols-[minmax(160px,1.4fr)_minmax(140px,1fr)_100px_44px] items-center gap-3 border-t border-souq-divider px-3.5 py-2.5">
                              <span className="min-w-0">
                                <b className="block text-[13.5px] font-semibold text-souq-ink">{row.label}</b>
                                <span className="block truncate text-xs text-souq-muted">{variantOpts.map((o) => o.name).join(" / ")}</span>
                              </span>
                              <input type="text" aria-label={"Code for " + row.label} maxLength={60} className={FORM_FIELD} value={row.code} onChange={(e) => setVariantRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, code: e.target.value } : r)))} />
                              <input type="number" min="0" step="1" aria-label={"Quantity for " + row.label} className={FORM_FIELD} value={row.qty} onChange={(e) => setVariantRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, qty: e.target.value } : r)))} />
                              <button type="button" aria-label={"Remove " + row.label} onClick={() => setVariantRows((prev) => prev.filter((_, idx) => idx !== i))} className="flex h-10 w-10 items-center justify-center rounded-xl text-souq-ink-soft hover:bg-souq-hover hover:text-[#EE4445]">
                                <X size={16} aria-hidden="true" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                      <p className="mt-2 text-xs text-souq-muted">All variants share the prices above. Each one has its own code and stock.</p>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Opening stock section - hidden for now (re-enable by uncommenting)
          {!selectedProduct && !variantsOn && (
            <section className="souq-card">
              <div className="-mx-[22px] -mt-0.5 mb-[18px] border-b border-souq-divider px-[22px] pb-3.5">
                <h2 className="text-base font-semibold leading-[22px]">Opening stock <span className="font-normal text-souq-muted">(Optional)</span></h2>
                <p className="mt-[3px] text-[12.5px] text-souq-muted">Stock you already have on the shelf. Needs a product code above.</p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label htmlFor="p-open-wh" className={FORM_LABEL}>Warehouse</label>
                  <select id="p-open-wh" className={FORM_FIELD} value={openingWarehouse} onChange={(e) => setOpeningWarehouse(e.target.value)}>
                    <option value="">None</option>
                    {(warehouses || []).map((w) => (
                      <option key={getId(w)} value={getId(w)}>{w.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="p-open-qty" className={FORM_LABEL}>Quantity</label>
                  <input id="p-open-qty" type="number" min="0" step="1" className={FORM_FIELD} value={openingQty} onChange={(e) => setOpeningQty(e.target.value)} />
                </div>
              </div>
            </section>
          )}
          */}

          <div className="souq-card flex flex-wrap items-center justify-end gap-3 !px-[22px] !py-3.5">
            <button type="button" onClick={closeForm} className="min-h-[48px] rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">
              Cancel
            </button>
            <Button type="submit" loading={isFormSubmitting} loadingText={selectedProduct ? "Updating..." : "Creating..."} variant="primary" size="lg">
              <Check size={16} aria-hidden="true" />
              {selectedProduct ? "Update product" : "Create product"}
            </Button>
          </div>
        </form>
      )}

      {isCodeModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-souq-ink/40" onClick={closeCodeModal} aria-hidden="true" />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Manage codes"
            className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-card border border-souq-line bg-white shadow-[0_24px_60px_rgba(28,48,62,0.22)]"
          >
            <div className="flex items-center justify-between gap-3 border-b border-souq-divider px-6 py-4">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-souq-ink">Manage codes</h2>
                <p className="truncate text-[12.5px] text-souq-muted">
                  {codeProduct?.name || "Product"}
                  {codeProduct?.company || codeProduct?.brand ? ` · ${codeProduct?.company || codeProduct?.brand}` : ""}
                </p>
              </div>
              <button type="button" onClick={closeCodeModal} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-xl border border-souq-line bg-white text-souq-ink-soft hover:border-souq-blue">
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-[15px] overflow-y-auto p-6">
              <div className="rounded-2xl border border-souq-line p-4">
                <div className="mb-3 flex items-center justify-between">
                  <label htmlFor="shade-code" className="text-sm font-semibold text-souq-ink">Add new code</label>
                  <button type="button" onClick={() => setShowAddCodeScanner(true)} className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-souq-line bg-white px-3.5 text-[13px] font-semibold text-souq-ink hover:border-souq-blue">
                    <Camera size={14} aria-hidden="true" /> Scan
                  </button>
                </div>
                <input
                  id="shade-code"
                  type="text"
                  className={FORM_FIELD}
                  value={codeForm.code}
                  onChange={(e) => {
                    const value = e.target.value;
                    setCodeForm((prev) => ({ ...prev, code: value }));
                    validateField("code", value, (current) => validateTextInput(current, "Shade code", { required: true, minLength: 1, maxLength: 60 }));
                  }}
                  onBlur={(e) => validateField("code", e.target.value, (current) => validateTextInput(current, "Shade code", { required: true, minLength: 1, maxLength: 60 }))}
                  maxLength={60}
                  placeholder="Shade code"
                />
                {errors.code && <p className="souq-field-error">{errors.code}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" onClick={handleAddCode} loading={isCodeSubmitting} loadingText="Adding..." variant="primary" className="flex-1">
                    Add code
                  </Button>
                  <Button type="button" onClick={handleGenerateCode} loading={isCodeGenerating} loadingText="Generating..." variant="outline" className="flex-1">
                    <Barcode size={16} aria-hidden="true" /> Generate barcode
                  </Button>
                </div>
                <p className="mt-2 text-xs text-souq-muted">
                  No barcode on the product yet? Generate one here, then print and stick a label on the item.
                </p>
              </div>

              <div className="rounded-2xl border border-souq-line p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-souq-ink">Shade codes</h3>
                  {codeProduct?.productCodes?.length ? (
                    <button type="button" onClick={handlePrintAllLabels} className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-souq-line bg-white px-3.5 text-[13px] font-semibold text-souq-ink hover:border-souq-blue">
                      <Printer size={14} aria-hidden="true" /> Print all labels
                    </button>
                  ) : null}
                </div>
                {codeProduct?.productCodes?.length ? (
                  <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {codeProduct.productCodes.map((code) => (
                      <li key={getId(code)} className="flex flex-col justify-between rounded-2xl border border-souq-line bg-souq-subtle p-3.5">
                        <div className="flex flex-col items-center text-center">
                          <span className="mb-2 text-xs text-souq-muted">Shade code</span>
                          <CodeBadge>{code.code}</CodeBadge>
                        </div>
                        <div className="mt-4 flex gap-2 border-t border-souq-line pt-3">
                          <button type="button" onClick={() => handlePrintLabel(code)} className="flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border border-souq-line bg-white text-[13px] font-semibold text-souq-ink hover:border-souq-blue">
                            <Printer size={14} aria-hidden="true" /> Print
                          </button>
                          <button type="button" onClick={() => handleDeleteCode(getId(code))} className="flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl bg-[#FDECEE] text-[13px] font-semibold text-[#C0243B] hover:brightness-95">
                            <Trash2 size={14} aria-hidden="true" /> Delete
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="py-6 text-center text-sm text-souq-muted">No codes yet for this product.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      <BarcodeScannerModal
        open={showFindScanner}
        onClose={() => setShowFindScanner(false)}
        onDetected={resolveFindScannedCode}
        title="Scan to find a product"
        helperText="Scan a barcode to jump straight to that product's codes, or type the code below."
        manualPlaceholder="Type product code"
      />
      <BarcodeScannerModal
        open={showAddCodeScanner}
        onClose={() => setShowAddCodeScanner(false)}
        onDetected={handleScanNewCode}
        title="Scan the product's barcode"
        helperText="Scan the barcode printed on the physical item to fill in the code below."
        manualPlaceholder="Type the code"
      />
    </div>
  );
}

export default Productpage;
