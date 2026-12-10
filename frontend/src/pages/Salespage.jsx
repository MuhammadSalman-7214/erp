import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import FormattedTime from "../lib/FormattedTime";
import BarcodeScannerModal from "../Components/BarcodeScannerModal";
import BarcodeAssignModal from "../Components/BarcodeAssignModal";
import { lookupProductCodeByCode } from "../lib/barcodeApi";

import {
  CreateSales,
  gettingallSales,
  EditSales,
  DeleteSales,
} from "../features/salesSlice";
import toast from "react-hot-toast";
import { gettingallproducts } from "../features/productSlice";
import NoData from "../Components/NoData";
import { createCustomer, getAllCustomers } from "../features/customerSlice";
import axiosInstance from "../lib/axios";
import {
  buildInvoicePrintHtml,
  combineInvoicePagesHtml,
} from "../lib/invoicePrintTemplate";
import useKeyboardDropdown from "../hooks/useKeyboardDropdown";
import {
  formatDateLabel,
  formatDateTimeLabel,
  getDateTimestamp,
} from "../lib/dateFormat";
import { getLocalDateInputValue, sortByDateValue } from "../lib/dateFormat";
import { validateNumberInput, validateTextInput } from "../lib/formValidation";
import {
  Button,
} from "../UI";
import { useCompanyBranding } from "../hooks/useCompanyBranding";
import TablePagination from "../UI/TablePagination";
import RowActionsMenu from "../Components/RowActionsMenu";
import ConfirmModal from "../Components/ConfirmModal";
import { useRolePermissions } from "../hooks/useRolePermissions";
import SaleViewDrawer from "../Components/SaleViewDrawer";
import { fetchWarehouses } from "../features/warehouseSlice";
import { Camera, Eye, Trash2, Check, CircleDot, Clock, CreditCard, Download, Landmark, Package, Pencil, Plus, Printer, Receipt, RotateCcw, Search, X } from "lucide-react";
import { usePageHeader } from "../lib/pageHeader";

const sanitizeFileName = (value) =>
  String(value || "invoice")
    .replace(/[^a-z0-9-_]+/gi, "_")
    .replace(/^_+|_+$/g, "") || "invoice";

const normalizePaymentMethod = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");

const splitLongText = (doc, text, width) =>
  doc.splitTextToSize(String(text || "-"), width);

const loadLogoDataUrl = async (url) => {
  try {
    const response = await fetch(url);
    if (!response.ok) return "";

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);

    try {
      const image = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = objectUrl;
      });

      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth || image.width || 120;
      canvas.height = image.naturalHeight || image.height || 120;
      const context = canvas.getContext("2d");
      if (!context) return "";
      context.drawImage(image, 0, 0);
      return canvas.toDataURL("image/png");
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch (error) {
    console.error("Failed to load logo", error);
    return "";
  }
};

const FORM_LABEL = "mb-1.5 block text-[13px] font-medium text-souq-ink";
const FORM_FIELD =
  "min-h-[48px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)] disabled:bg-souq-subtle disabled:text-souq-muted";
const CART_GRID =
  "grid grid-cols-[minmax(160px,1fr)_88px_104px_112px_44px] gap-3 px-[22px]";

const SALE_GRID =
  "grid grid-cols-[20px_112px_minmax(120px,1fr)_minmax(170px,1.3fr)_64px_128px_104px_104px_104px_44px] gap-3 px-[22px]";

const SALE_PAY_PILLS = {
  unpaid: { label: "Unpaid", cls: "souq-pill-red", Icon: Clock },
  partial: { label: "Partly paid", cls: "souq-pill-amber", Icon: CircleDot },
  paid: { label: "Paid", cls: "souq-pill-green", Icon: Check },
  cancelled: { label: "Cancelled", cls: "souq-pill-gray", Icon: X },
};

const SALES_KPI_FRAME = {
  teal: { hex: "#02C7B0", border: "#A9EBE3", wash: "#EAFAF8", glow: "radial-gradient(130% 85% at 0% 100%,rgba(2,199,176,.30),rgba(255,255,255,0) 62%),#FFFFFF" },
  blue: { hex: "#1998FD", border: "#B4DBFE", wash: "#EAF4FF", glow: "radial-gradient(130% 85% at 0% 100%,rgba(25,152,253,.28),rgba(255,255,255,0) 62%),#FFFFFF" },
  violet: { hex: "#7A5AF9", border: "#D0C5FD", wash: "#F2EEFF", glow: "radial-gradient(130% 85% at 0% 100%,rgba(122,90,249,.28),rgba(255,255,255,0) 62%),#FFFFFF" },
  orange: { hex: "#FE5B1E", border: "#FFC7AE", wash: "#FFF0E8", glow: "radial-gradient(130% 85% at 0% 100%,rgba(254,91,30,.26),rgba(255,255,255,0) 62%),#FFFFFF" },
};
const SALES_KPI_STYLES = SALES_KPI_FRAME;

function Salespage() {
  const companyBranding = useCompanyBranding();
  const getId = (value) => value?.id ?? value?.id ?? value;
  const { getallsales, pagination } = useSelector((state) => state.sales);

  const { getallproduct, offlineSnapshotAt } = useSelector((state) => state.product);

  const dispatch = useDispatch();
  const [query, setquery] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [customerId, setCustomerId] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const [showCustomerOptions, setShowCustomerOptions] = useState(false);
  const [isCreatingCustomer, setIsCreatingCustomer] = useState(false);
  const [newCustomerData, setNewCustomerData] = useState({
    phone: "",
    address: "",
  });
  const [Payment, setPayment] = useState("");
  const [receivedAmount, setReceivedAmount] = useState("");
  const [carage, setCarage] = useState("");
  const warehouseOptions = useSelector((state) => state.warehouse.warehouses) || [];
  const [warehouseId, setWarehouseId] = useState("");
  const [saleDate, setSaleDate] = useState(() => getLocalDateInputValue());
  const [saleNote, setSaleNote] = useState("");
  const [paymentDate, setPaymentDate] = useState(() => getLocalDateInputValue());
  const [paymentReference, setPaymentReference] = useState("");
  // const [paymentStatus, setpaymentStatus] = useState("");
  const [Status, setStatus] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [expandedSales, setExpandedSales] = useState({});
  const [deleteTarget, setDeleteTarget] = useState(null);
  const navigate = useNavigate();
  const { hasPermission } = useRolePermissions();
  const canReceivePayment = hasPermission("payment", "write");
  const canDeleteSale = hasPermission("sales", "delete");
  const canEditSale = hasPermission("sales", "write");
  const [viewSaleId, setViewSaleId] = useState(null);
  const [isFormVisible, setIsFormVisible] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const locationKey = useLocation().key;
  const [saleDateSort, setSaleDateSort] = useState("desc");
  const [codeQuery, setCodeQuery] = useState("");
  const [debouncedCodeQuery, setDebouncedCodeQuery] = useState("");
  const [showCodeOptions, setShowCodeOptions] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [unknownScanCode, setUnknownScanCode] = useState("");
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [cartItems, setCartItems] = useState([]);
  const [showBillModal, setShowBillModal] = useState(false);
  const [billSale, setBillSale] = useState(null);
  const [payments, setPayments] = useState([]);
  const [isSubmittingSale, setIsSubmittingSale] = useState(false);
  const [isBrowserOnline, setIsBrowserOnline] = useState(() => navigator.onLine);

  const [selectedSales, setselectedSales] = useState(null);
  const { getAllCustomer } = useSelector((state) => state.customer);
  const PAGE_SIZE = 1000;
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    dispatch(gettingallproducts());
    dispatch(getAllCustomers());
    dispatch(fetchWarehouses());
  }, [dispatch]);

  useEffect(() => {
    const handleOnline = () => setIsBrowserOnline(true);
    const handleOffline = () => setIsBrowserOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    dispatch(
      gettingallSales({
        page: currentPage,
        pageSize: PAGE_SIZE,
        sortDir: saleDateSort,
      }),
    );
  }, [dispatch, currentPage, saleDateSort]);

  useEffect(() => {
    setCurrentPage(1);
  }, [query, dateFrom, dateTo]);

  // Fulfillment dispatch sends the user here with ?bill=<saleId>: open the
  // bill once the refreshed list shows that sale as completed.
  useEffect(() => {
    const billId = searchParams.get("bill");
    if (!billId || !Array.isArray(getallsales)) return;
    const target = getallsales.find((s) => String(s.id) === String(billId));
    if (!target || String(target.status).toLowerCase() !== "completed") return;
    openBillPreview(target);
    const next = new URLSearchParams(searchParams);
    next.delete("bill");
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getallsales, searchParams]);

  useEffect(() => {
    const fetchPayments = async () => {
      try {
        const res = await axiosInstance.get("/payment");
        setPayments(res.data.payments || []);
      } catch (error) {
        console.error(error);
      }
    };
    fetchPayments();
  }, [getallsales]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedCodeQuery(codeQuery.trim());
    }, 300);
    return () => clearTimeout(timeout);
  }, [codeQuery]);

  useEffect(() => {
    const parsedReceived = Number(receivedAmount || 0);
    if (!Number.isFinite(parsedReceived) || parsedReceived <= 0) {
      setPayment("credit");
      return;
    }

    if (
      !normalizePaymentMethod(Payment) ||
      normalizePaymentMethod(Payment) === "credit"
    ) {
      setPayment("");
    }
  }, [receivedAmount, Payment]);

  const codeOptions = useMemo(() => {
    if (!debouncedCodeQuery) return [];
    const q = debouncedCodeQuery.toLowerCase();
    const results = [];
    getallproduct.forEach((product) => {
      (product.productCodes || []).forEach((code) => {
        const codeValue = String(code.code || "").toLowerCase();
        if (!codeValue.includes(q)) return;
        results.push({
          productId: getId(product),
          codeId: getId(code),
          code: code.code,
          description: product.description,
          name: product.name,
          company: product.company || product.brand || "",
          availableQty: Number(code.quantity || 0),
          unitPrice: Number(
            product.salePrice ??
              product.pricing?.currentSalesPrice ??
              product.Price ??
              code.salePrice ??
              0,
          ),
        });
      });
    });
    return results.slice(0, 20);
  }, [debouncedCodeQuery, getallproduct]);

  const availableQtyByCode = useMemo(() => {
    const map = new Map();
    getallproduct.forEach((product) => {
      (product.productCodes || []).forEach((code) => {
        map.set(String(getId(code)), Number(code.quantity || 0));
      });
    });
    return map;
  }, [getallproduct]);

  const formatCurrency = (value) => `Rs ${Number(value || 0).toLocaleString()}`;

  const getSaleTotals = (sale) => {
    const totalAmount = Number(sale?.totalAmount || 0);
    const carageAmount = Number(sale?.carage || 0);
    const subTotal = Math.max(totalAmount - carageAmount, 0);
    const receivedAmountValue = Number.isFinite(Number(sale?.paidAmount))
      ? Number(sale?.paidAmount || 0)
      : Math.max(totalAmount - Number(sale?.remainingAmount || 0), 0);
    const remainingAmountValue = Math.max(totalAmount - receivedAmountValue, 0);

    return {
      totalAmount,
      carageAmount,
      subTotal,
      receivedAmountValue,
      remainingAmountValue,
    };
  };

  const cartSubTotal = useMemo(
    () =>
      cartItems.reduce(
        (sum, item) =>
          sum + Number(item.quantity || 0) * Number(item.unitPrice || 0),
        0,
      ),
    [cartItems],
  );
  const carageAmount = Number(carage || 0);
  const cartGrandTotal = cartSubTotal + carageAmount;
  const parsedReceivedAmount = Number(receivedAmount || 0);
  const remainingAfterReceive = Math.max(
    cartGrandTotal -
      (Number.isFinite(parsedReceivedAmount) ? parsedReceivedAmount : 0),
    0,
  );

  const openBillPreview = (sale) => {
    if (!sale) return;
    setBillSale(sale);
    setShowBillModal(true);
  };

  const closeBillPreview = () => {
    setShowBillModal(false);
    setBillSale(null);
  };

  const buildCartItemsFromSale = (sale) => {
    const products = Array.isArray(sale?.products) ? sale.products : [];
    const saleWasStocked =
      String(sale?.status || "").toLowerCase() === "completed" ||
      Boolean(sale?.stockOutRecorded);
    return products.map((item) => {
      const productId = getId(item.product) || item.product;
      const codeId = getId(item.productCode) || item.productCode;
      const productRecord = getallproduct.find((p) => getId(p) === productId);
      const codeRecord = productRecord?.productCodes?.find(
        (code) => getId(code) === codeId,
      );
      const resolvedUnitPrice = Number(
        item.price ??
          productRecord?.salePrice ??
          productRecord?.pricing?.currentSalesPrice ??
          productRecord?.Price ??
          codeRecord?.salePrice ??
          0,
      );
      const currentStock = Number(
        codeRecord?.quantity ?? availableQtyByCode.get(String(codeId)) ?? 0,
      );
      const originalQuantity = Number(item.quantity || 0);
      return {
        productId,
        codeId,
        name: productRecord?.name || item.product?.name || "Product",
        company:
          productRecord?.company ||
          productRecord?.brand ||
          item.product?.company ||
          item.product?.brand ||
          "",
        code: codeRecord?.code || item.productCode?.code || "code",
        quantity: originalQuantity,
        originalQuantity,
        availableQty: saleWasStocked
          ? currentStock + originalQuantity
          : currentStock,
        unitPrice: resolvedUnitPrice,
      };
    });
  };

  const handleEditSubmit = (event) => {
    event.preventDefault();
    if (!selectedSales) return;
    if (!customerId) {
      toast.error("Customer is required");
      return;
    }
    const selectedCustomerAddress =
      selectedCustomer?.contactInfo?.address?.trim() || "";
    if (!selectedCustomerAddress) {
      toast.error("Customer address is required");
      return;
    }
    if (!cartItems.length) {
      toast.error("Add at least one product");
      return;
    }

    const invalidQty = cartItems.some(
      (item) => !item.quantity || Number(item.quantity) <= 0,
    );
    if (invalidQty) {
      toast.error("Quantity is required for all items");
      return;
    }
    const invalidPrice = cartItems.some(
      (item) =>
        item.unitPrice === "" ||
        !Number.isFinite(Number(item.unitPrice)) ||
        Number(item.unitPrice) < 0,
    );
    if (invalidPrice) {
      toast.error("Valid price is required for all items");
      return;
    }

    if (Number(receivedAmount || 0) > cartGrandTotal) {
      toast.error("Received amount cannot be greater than cart total");
      return;
    }

    const parsedReceivedAmount = Number(receivedAmount || 0);
    const normalizedPayment = normalizePaymentMethod(Payment);
    if (parsedReceivedAmount <= 0) {
      setPayment("credit");
    } else if (!["cash", "banktransfer"].includes(normalizedPayment)) {
      toast.error(
        "Please select Cash or Bank Transfer when received amount is entered",
      );
      return;
    }

    const insufficient = (navigator.onLine ? cartItems : []).find((item) => {
      const available =
        item.availableQty ?? availableQtyByCode.get(String(item.codeId)) ?? 0;
      return Number(item.quantity) > Number(available);
    });
    if (insufficient) {
      const available =
        insufficient.availableQty ??
        availableQtyByCode.get(String(insufficient.codeId)) ??
        0;
      toast.error(
        `Only ${available} available for ${insufficient.code} - ${insufficient.name}`,
      );
      return;
    }

    const updatedData = {
      customerId,
      products: cartItems.map((item) => {
        const resolvedPrice = Number(item.unitPrice);
        return {
          product: item.productId,
          productCode: item.codeId,
          quantity: Number(item.quantity),
          ...(Number.isFinite(resolvedPrice) ? { price: resolvedPrice } : {}),
        };
      }),
      paymentMethod: normalizedPayment,
      receivedAmount: Number(receivedAmount || 0),
      carage: carageAmount,
      status: Status,
      warehouseId: warehouseId ? Number(warehouseId) : null,
      saleDate: saleDate || null,
      notes: saleNote.trim(),
    };

    setIsSubmittingSale(true);
    dispatch(EditSales({ salesId: getId(selectedSales), updatedData }))
      .unwrap()
      .then(() => {
        toast.success("Sale updated successfully");
        closeForm();
      })
      .catch((error) => {
        console.error("Error updating sale:", error);
        if (error?.available !== undefined && error?.requested !== undefined) {
          toast.error(
            `Only ${error.available} items available. You requested ${error.requested}.`,
          );
          return;
        }
        toast.error(error?.message || "Failed to update sale");
      })
      .finally(() => setIsSubmittingSale(false));
  };

  const addToCart = (item) => {
    setCartItems((prev) => {
      const existing = prev.find((p) => p.codeId === item.codeId);
      if (existing) {
        return prev.map((p) =>
          p.codeId === item.codeId
            ? { ...p, quantity: Number(p.quantity || 0) + 1 }
            : p,
        );
      }
      return [
        ...prev,
        {
          ...item,
          quantity: 1,
          availableQty: Number(item.availableQty || 0),
        },
      ];
    });
    setCodeQuery("");
    setShowCodeOptions(false);
  };

  const resolveScannedCode = async (rawCode) => {
    const scanned = String(rawCode || "").trim();
    if (!scanned) return;

    const normalized = scanned.toLowerCase();
    let matchedProduct = null;
    let matchedCode = null;

    getallproduct.forEach((product) => {
      (product.productCodes || []).forEach((code) => {
        if (String(code.code || "").toLowerCase() === normalized) {
          matchedProduct = product;
          matchedCode = code;
        }
      });
    });

    if (matchedProduct && matchedCode) {
      addToCart({
        productId: getId(matchedProduct),
        codeId: getId(matchedCode),
        code: matchedCode.code,
        description: matchedProduct.description,
        name: matchedProduct.name,
        company: matchedProduct.company || matchedProduct.brand || "",
        availableQty: Number(matchedCode.quantity || 0),
        unitPrice: Number(
          matchedProduct.salePrice ??
            matchedProduct.pricing?.currentSalesPrice ??
            matchedProduct.Price ??
            matchedCode.salePrice ??
            0,
        ),
      });
      return;
    }

    try {
      const data = await lookupProductCodeByCode(scanned);
      if (data.match === "single") {
        addToCart({
          productId: data.product.id,
          codeId: data.productCode.id,
          code: data.productCode.code,
          description: data.product.description,
          name: data.product.name,
          company: data.product.company || data.product.brand || "",
          availableQty: Number(data.productCode.quantity || 0),
          unitPrice: Number(data.product.salePrice ?? data.product.Price ?? 0),
        });
      } else if (data.match === "multiple") {
        toast.error(
          `"${scanned}" matches more than one product — search by name instead.`,
        );
      }
    } catch (error) {
      if (error?.response?.status === 404) {
        setShowScanner(false);
        setUnknownScanCode(scanned);
        setShowAssignModal(true);
        return;
      }
      const message =
        error?.response?.data?.message ||
        `No product found for code "${scanned}"`;
      toast.error(message);
    }
  };

  const handleBarcodeAssigned = (product, productCode) => {
    if (!product || !productCode) return;
    addToCart({
      productId: getId(product),
      codeId: getId(productCode),
      code: productCode.code,
      description: product.description,
      name: product.name,
      company: product.company || product.brand || "",
      availableQty: Number(productCode.quantity || 0),
      unitPrice: Number(
        product.salePrice ?? product.pricing?.currentSalesPrice ?? product.Price ?? 0,
      ),
    });
    setShowAssignModal(false);
    setUnknownScanCode("");
    setShowScanner(true);
  };

  const hasStockIssue = cartItems.some(
    (item) =>
      Number(item.quantity) >
      Number(
        item.availableQty ?? availableQtyByCode.get(String(item.codeId)) ?? 0,
      ),
  );

  const updateCartQuantity = (codeId, value) => {
    if (value === "") {
      setCartItems((prev) =>
        prev.map((item) =>
          item.codeId === codeId ? { ...item, quantity: "" } : item,
        ),
      );
      return;
    }

    let safeValue = Number(value);

    if (!Number.isFinite(safeValue) || safeValue < 0) {
      safeValue = 0;
    }

    setCartItems((prev) =>
      prev.map((item) =>
        item.codeId === codeId ? { ...item, quantity: safeValue } : item,
      ),
    );
  };

  const updateCartPrice = (codeId, value) => {
    if (value === "") {
      setCartItems((prev) =>
        prev.map((item) =>
          item.codeId === codeId ? { ...item, unitPrice: "" } : item,
        ),
      );
      return;
    }
    const safeValue = Number(value);
    setCartItems((prev) =>
      prev.map((item) =>
        item.codeId === codeId
          ? { ...item, unitPrice: Number.isFinite(safeValue) ? safeValue : "" }
          : item,
      ),
    );
  };

  const removeFromCart = (codeId) => {
    setCartItems((prev) => prev.filter((item) => item.codeId !== codeId));
  };

  const submitsales = async (event) => {
    event.preventDefault();
    let resolvedCustomerId = customerId;
    if (!resolvedCustomerId) {
      const customerNameCheck = validateTextInput(
        customerSearch,
        "Customer name",
        {
          required: true,
          minLength: 2,
          maxLength: 120,
        },
      );
      if (!customerNameCheck.ok) {
        toast.error(customerNameCheck.message);
        return;
      }

      const phoneCheck = validateTextInput(
        newCustomerData.phone,
        "Customer phone",
        {
          required: true,
          minLength: 7,
          maxLength: 20,
        },
      );
      if (!phoneCheck.ok) {
        toast.error(phoneCheck.message);
        return;
      }

      const addressCheck = validateTextInput(
        newCustomerData.address,
        "Customer address",
        {
          required: true,
          minLength: 2,
          maxLength: 200,
        },
      );
      if (!addressCheck.ok) {
        toast.error(addressCheck.message);
        return;
      }
      setIsCreatingCustomer(true);
      try {
        const payload = {
          name: customerNameCheck.value,
          contactInfo: {
            phone: phoneCheck.value,
            address: addressCheck.value,
          },
        };
        const result = await dispatch(createCustomer(payload)).unwrap();
        const newCustomer = result?.customer;
        if (!getId(newCustomer)) {
          toast.error("Failed to create customer");
          return;
        }
        resolvedCustomerId = getId(newCustomer);
        setCustomerId(getId(newCustomer));
        setCustomerSearch(newCustomer.name);
      } catch (error) {
        toast.error(error || "Failed to create customer");
        return;
      } finally {
        setIsCreatingCustomer(false);
      }
    }

    const resolvedCustomer =
      customers.find((customer) => getId(customer) === resolvedCustomerId) ||
      null;
    const resolvedCustomerAddress =
      resolvedCustomer?.contactInfo?.address?.trim() ||
      newCustomerData.address.trim();
    if (!resolvedCustomerAddress) {
      toast.error("Customer address is required");
      return;
    }

    const receivedAmountCheck = validateNumberInput(
      receivedAmount || 0,
      "Received amount",
      {
        min: 0,
        allowZero: true,
      },
    );
    if (!receivedAmountCheck.ok) {
      toast.error(receivedAmountCheck.message);
      return;
    }

    const carageCheck = validateNumberInput(carage || 0, "Carage", {
      min: 0,
      allowZero: true,
    });
    if (!carageCheck.ok) {
      toast.error(carageCheck.message);
      return;
    }

    const statusCheck = validateTextInput(Status, "Status", {
      required: false,
      maxLength: 40,
      allowEmpty: true,
    });
    if (!statusCheck.ok) {
      toast.error(statusCheck.message);
      return;
    }

    const paymentCheck = validateTextInput(Payment, "Payment method", {
      required: false,
      maxLength: 40,
      allowEmpty: true,
    });
    if (!paymentCheck.ok) {
      toast.error(paymentCheck.message);
      return;
    }

    if (!cartItems.length) {
      toast.error("Add at least one product");
      return;
    }

    const invalidQty = cartItems.some(
      (item) => !item.quantity || Number(item.quantity) <= 0,
    );
    if (invalidQty) {
      toast.error("Quantity is required for all items");
      return;
    }
    const invalidPrice = cartItems.some(
      (item) =>
        item.unitPrice === "" ||
        !Number.isFinite(Number(item.unitPrice)) ||
        Number(item.unitPrice) < 0,
    );
    if (invalidPrice) {
      toast.error("Valid price is required for all items");
      return;
    }

    const insufficient = cartItems.find((item) => {
      const available =
        item.availableQty ?? availableQtyByCode.get(String(item.codeId)) ?? 0;
      return Number(item.quantity) > Number(available);
    });
    if (insufficient) {
      const available =
        insufficient.availableQty ??
        availableQtyByCode.get(String(insufficient.codeId)) ??
        0;
      toast.error(
        `Only ${available} available for ${insufficient.code} - ${insufficient.name}`,
      );
      return;
    }

    const salesData = {
      customerId: resolvedCustomerId,
      products: cartItems.map((item) => {
        const quantityCheck = validateNumberInput(item.quantity, "Quantity", {
          min: 1,
          allowZero: false,
          integer: true,
        });
        if (!quantityCheck.ok) {
          throw new Error(quantityCheck.message);
        }
        const priceCheck = validateNumberInput(item.unitPrice, "Unit price", {
          min: 0,
          allowZero: true,
        });
        if (!priceCheck.ok) {
          throw new Error(priceCheck.message);
        }
        return {
          product: item.productId,
          productCode: item.codeId,
          quantity: quantityCheck.value,
          price: priceCheck.value,
        };
      }),
      paymentMethod:
        receivedAmountCheck.value <= 0 ? "credit" : paymentCheck.value,
      receivedAmount: receivedAmountCheck.value,
      carage: carageCheck.value,
      // paymentStatus,
      status: statusCheck.value,
      ...(warehouseId ? { warehouseId: Number(warehouseId) } : {}),
      ...(saleDate ? { saleDate } : {}),
      ...(saleNote.trim() ? { notes: saleNote.trim() } : {}),
      ...(receivedAmountCheck.value > 0 && paymentDate ? { paymentDate } : {}),
      ...(receivedAmountCheck.value > 0 && paymentReference.trim() ? { paymentReference: paymentReference.trim() } : {}),
    };

    try {
      setIsSubmittingSale(true);
      const result = await dispatch(CreateSales(salesData)).unwrap();
      const createdSale = result?.sale;
      if (result?.offlinePending) {
        toast.success("Saved on this device - not yet on the server.");
      } else {
        toast.success("Sale created successfully");
      }
      closeForm();
      const resolvedStatus =
        createdSale?.status || salesData.status || "pending";
      if (result?.offlinePending) {
        openBillPreview({
          ...createdSale,
          createdAt: createdSale.realSaleAt || new Date().toISOString(),
          products: cartItems.map((item) => ({
            product: { name: item.name },
            productCode: { code: item.code },
            quantity: item.quantity,
            price: item.unitPrice,
          })),
          notes: "PROVISIONAL - official invoice issued after sync",
        });
      } else if (createdSale) {
        // Bill is generated for every new sale, pending or completed.
        openBillPreview(createdSale);
      }
    } catch (error) {
      if (error?.available && error?.requested) {
        toast.error(
          `Only ${error.available} items available. You requested ${error.requested}.`,
        );
        return;
      }

      toast.error(error?.message || "Failed to create sale");
    } finally {
      setIsSubmittingSale(false);
    }
  };
  const resetForm = () => {
    setCustomerId("");
    setCustomerSearch("");
    setShowCustomerOptions(false);
    setNewCustomerData({
      phone: "",
      address: "",
    });
    setPayment("");
    setReceivedAmount("");
    setCarage("");
    setWarehouseId("");
    setSaleDate(getLocalDateInputValue());
    setSaleNote("");
    setPaymentDate(getLocalDateInputValue());
    setPaymentReference("");
    // setpaymentStatus("");
    setStatus("");
    setCartItems([]);
    setCodeQuery("");
    setShowCodeOptions(false);
  };
  // The top bar shows the back button, title and subtitle while the form is open.
  usePageHeader(
    isFormVisible
      ? { title: selectedSales ? "Edit sale" : "Create sale", subtitle: selectedSales ? "Update products, payment and status" : "Sell products to a customer", onBack: () => closeForm() }
      : null,
  );

  const closeForm = () => {
    setIsFormVisible(false);
    setSearchParams({}, { replace: true });
    setselectedSales(null);
    resetForm();
  };

  const openForm = (sale = null) => {
    if (!sale) setSearchParams({ new: "1" }, { replace: true });
    if (sale) {
      setselectedSales(sale);
      setCustomerId(getId(sale.customer) || sale.customer || "");
      setCustomerSearch(sale.customer?.name || sale.customerName || "");
      setNewCustomerData({
        phone: "",
        address: "",
      });
      setCartItems(buildCartItemsFromSale(sale));
      setCodeQuery("");
      setShowCodeOptions(false);
      setPayment(normalizePaymentMethod(sale.paymentMethod));
      setReceivedAmount(String(sale.paidAmount ?? 0));
      setCarage(String(sale.carage ?? 0));
      setWarehouseId(sale.warehouse_id ? String(sale.warehouse_id) : "");
      setSaleDate(sale.saleDate ? String(sale.saleDate).slice(0, 10) : getLocalDateInputValue());
      setSaleNote(sale.notes || "");
      setStatus(sale.status || "");
    } else {
      setselectedSales(null);
      resetForm();
    }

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

  // Deep link from global search: ?view=<saleId> opens the sale panel.
  useEffect(() => {
    const viewId = searchParams.get("view");
    if (!viewId) return;
    setViewSaleId(viewId);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  const handleEditClick = (sales) => {
    openForm(sales);
  };

  const filteredSales = useMemo(() => {
    const sales = Array.isArray(getallsales) ? getallsales : [];
    const normalizedQuery = query.trim().toLowerCase();
    const fromStartTimestamp = dateFrom
      ? new Date(`${dateFrom}T00:00:00`).getTime()
      : 0;
    const fromEndTimestamp = dateFrom
      ? new Date(`${dateFrom}T23:59:59.999`).getTime()
      : 0;
    const toEndTimestamp = dateTo
      ? new Date(`${dateTo}T23:59:59.999`).getTime()
      : 0;

    return sales.filter((sale) => {
      const saleTimestamp = getDateTimestamp(sale.realSaleAt || sale.createdAt);
      if (!saleTimestamp) return false;

      if (dateFrom && dateTo) {
        if (
          saleTimestamp < fromStartTimestamp ||
          saleTimestamp > toEndTimestamp
        ) {
          return false;
        }
      } else if (dateFrom) {
        const sameDay =
          saleTimestamp >= fromStartTimestamp &&
          saleTimestamp <= fromEndTimestamp;
        if (!sameDay) return false;
      } else if (dateTo) {
        if (saleTimestamp > toEndTimestamp) return false;
      }

      if (!normalizedQuery) return true;

      const customerName = String(
        sale.customerName || sale.customer?.name || "",
      ).toLowerCase();
      const customerPhone = String(
        sale.customer?.contactInfo?.phone ||
          sale.customer?.phone ||
          sale.customerPhone ||
          "",
      )
        .toLowerCase()
        .replace(/[^\d+]/g, "");
      const customerCode = String(
        sale.customer?.customerCode || sale.customerCode || "",
      )
        .toLowerCase()
        .trim();
      const invoiceNumber = String(sale.invoiceNumber || "").toLowerCase();
      const statusValue = String(sale.status || "").toLowerCase();
      const paymentValue = normalizePaymentMethod(sale.paymentMethod);

      const normalizedPhoneQuery = normalizedQuery.replace(/[^\d+]/g, "");

      return (
        customerName.includes(normalizedQuery) ||
        invoiceNumber.includes(normalizedQuery) ||
        statusValue.includes(normalizedQuery) ||
        paymentValue.includes(normalizedQuery) ||
        customerCode.includes(normalizedQuery) ||
        (normalizedPhoneQuery && customerPhone.includes(normalizedPhoneQuery))
      );
    });
  }, [getallsales, query, dateFrom, dateTo]);

  const sortedSales = useMemo(
    () =>
      sortByDateValue(
        filteredSales || [],
        (sale) => sale.realSaleAt || sale.createdAt,
        saleDateSort,
      ),
    [filteredSales, saleDateSort],
  );

  const customers = Array.isArray(getAllCustomer) ? getAllCustomer : [];
  const selectedCustomer = customers.find(
    (customer) => getId(customer) === customerId,
  );
  const normalizeText = (value = "") => String(value).trim().toLowerCase();
  const normalizePhone = (value = "") => String(value).replace(/[^\d+]/g, "");
  const normalizedCustomerSearch = normalizeText(customerSearch);
  const normalizedPhoneSearch = normalizePhone(customerSearch);
  const filteredCustomers =
    normalizedCustomerSearch || normalizedPhoneSearch
      ? customers.filter((customer) => {
          const name = normalizeText(customer.name);
          const phone = normalizePhone(
            customer.contactInfo?.phone || customer.phone || "",
          );
          return (
            (normalizedCustomerSearch &&
              name.includes(normalizedCustomerSearch)) ||
            (normalizedPhoneSearch && phone.includes(normalizedPhoneSearch))
          );
        })
      : [];
  const exactMatchCustomer = customers.find((customer) => {
    const name = normalizeText(customer.name);
    const phone = normalizePhone(
      customer.contactInfo?.phone || customer.phone || "",
    );
    return (
      name === normalizedCustomerSearch ||
      (normalizedPhoneSearch && phone === normalizedPhoneSearch)
    );
  });
  const hasExactMatch = Boolean(exactMatchCustomer);

  const paymentInfoBySaleId = useMemo(() => {
    const sales = Array.isArray(getallsales) ? getallsales : [];
    const relevantPayments = Array.isArray(payments)
      ? payments.filter(
          (payment) =>
            payment?.partyType === "customer" &&
            payment?.type === "received" &&
            Number(payment.amount) > 0,
        )
      : [];

    const resolvePaymentCustomerKey = (payment) => {
      const customerId =
        getId(payment?.customerId) ||
        payment?.customerId ||
        getId(payment?.customer) ||
        "";
      if (customerId) return String(customerId);
      const code = normalizeText(payment?.customer?.code);
      const name = normalizeText(payment?.customer?.name);
      return code || name ? `${code}|${name}` : "";
    };

    const resolveSaleCustomerKey = (sale) => {
      const customerId = getId(sale?.customer) || sale?.customer || "";
      if (customerId) return String(customerId);
      const name = normalizeText(sale?.customerName);
      return name ? `|${name}` : "";
    };

    const invoicePaymentMap = new Map();
    const customerPaymentPool = new Map();

    relevantPayments.forEach((payment) => {
      const amount = Number(payment.amount) || 0;
      if (!amount) return;
      const invoiceId = getId(payment?.invoice) || payment?.invoice || "";
      if (invoiceId) {
        const key = String(invoiceId);
        invoicePaymentMap.set(key, (invoicePaymentMap.get(key) || 0) + amount);
        return;
      }
      const customerKey = resolvePaymentCustomerKey(payment);
      if (!customerKey) return;
      customerPaymentPool.set(
        customerKey,
        (customerPaymentPool.get(customerKey) || 0) + amount,
      );
    });

    const salesSorted = [...sales].sort((a, b) => {
      const aTime = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bTime = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
      return aTime - bTime;
    });

    const results = new Map();

    salesSorted.forEach((sale) => {
      const saleId = String(getId(sale) || "");
      const totalAmount = Number(sale?.totalAmount) || 0;
      const invoiceId = getId(sale?.invoice) || sale?.invoice || "";
      const invoicePaid = invoiceId
        ? Number(invoicePaymentMap.get(String(invoiceId)) || 0)
        : 0;

      let paidAmount = Math.min(invoicePaid, totalAmount);
      let remainingAmount = Math.max(totalAmount - paidAmount, 0);

      if (remainingAmount > 0) {
        const customerKey = resolveSaleCustomerKey(sale);
        const poolAmount = Number(customerPaymentPool.get(customerKey) || 0);
        if (poolAmount > 0) {
          const applied = Math.min(poolAmount, remainingAmount);
          paidAmount += applied;
          remainingAmount -= applied;
          customerPaymentPool.set(customerKey, poolAmount - applied);
        }
      }

      const paymentStatus =
        remainingAmount <= 0 ? "paid" : paidAmount > 0 ? "partial" : "unpaid";

      results.set(saleId, { paidAmount, remainingAmount, paymentStatus });
    });

    return results;
  }, [getallsales, payments]);

  const billPreviewHtml = useMemo(() => {
    if (!billSale) return "";

    const items = Array.isArray(billSale.products) ? billSale.products : [];
    const {
      totalAmount,
      carageAmount,
      subTotal,
      receivedAmountValue,
      remainingAmountValue,
    } = getSaleTotals(billSale);

    const invoiceHtml = buildInvoicePrintHtml({
      documentTitle: "Sales Invoice",
      companyName: companyBranding.companyName,
      slogan: companyBranding.companyDescription,
      logoUrl: companyBranding.companyLogo,
      invoiceLabel: "Invoice #",
      invoiceNumber: billSale.temporaryNumber || billSale.invoiceNumber || billSale.id || "-",
      issueLabel: "Date",
      issueDate: billSale.realSaleAt || billSale.createdAt || new Date().toISOString(),
      partyLabel: "Invoice To",
      partyName: billSale.customerName || "Customer",
      partyPhone:
        billSale.customer?.contactInfo?.phone || billSale.customer?.phone || "",
      partyAddress:
        billSale.customer?.contactInfo?.address ||
        billSale.customer?.address ||
        "",
      paymentMethod: billSale.paymentMethod || "-",
      status: billSale.status || "-",
      items: items.map((item) => {
        const qty = Number(item.quantity || 0);
        const unitPrice = Number(item.price || 0);
        return {
          name: item.product?.name || "Product",
          description: "",
          company: "",
          code: item.productCode?.code || "",
          quantity: qty,
          unitPrice,
          total: qty * unitPrice,
        };
      }),
      currency: "Rs",
      subTotal,
      carage: carageAmount,
      totalAmount,
      receivedAmount: receivedAmountValue,
      remainingAmount: remainingAmountValue,
      notes: billSale.notes || "",
    });
    const gatePassHtml = buildInvoicePrintHtml({
      documentTitle: "Gate Pass",
      companyName: companyBranding.companyName,
      slogan: companyBranding.companyDescription,
      logoUrl: companyBranding.companyLogo,
      invoiceLabel: "Gate Pass #",
      invoiceNumber: billSale.invoiceNumber || billSale.id || "-",
      issueLabel: "Date",
      issueDate: billSale.createdAt || new Date().toISOString(),
      partyLabel: "Gate Pass",
      partyName: billSale.customerName || "Customer",
      partyPhone:
        billSale.customer?.contactInfo?.phone || billSale.customer?.phone || "",
      partyAddress:
        billSale.customer?.contactInfo?.address ||
        billSale.customer?.address ||
        "",
      paymentMethod: billSale.paymentMethod || "-",
      status: billSale.status || "-",
      items: items.map((item) => ({
        name: item.product?.name || "Product",
        quantity: Number(item.quantity || 0),
        code: item.productCode?.code || "",
      })),
      showPrices: false,
      currency: "Rs",
      subTotal,
      carage: carageAmount,
      totalAmount,
      receivedAmount: receivedAmountValue,
      remainingAmount: remainingAmountValue,
      notes: billSale.notes || "",
    });

    return combineInvoicePagesHtml(invoiceHtml, gatePassHtml);
  }, [
    billSale,
    companyBranding.companyName,
    companyBranding.companyDescription,
    companyBranding.companyLogo,
  ]);

  const currentBillTotals = billSale ? getSaleTotals(billSale) : null;

  const openPrintWindow = (html) => {
    const printWindow = window.open("", "_blank", "width=900,height=650");
    if (!printWindow) {
      toast.error("Popup blocked. Please allow popups.");
      return;
    }

    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.onload = () => {
      printWindow.focus();
      printWindow.print();
      setTimeout(() => printWindow.close(), 200);
    };
  };

  const buildBillPdfData = (sale = billSale) => {
    if (!sale) return null;

    const items = Array.isArray(sale.products) ? sale.products : [];
    const {
      totalAmount,
      carageAmount,
      subTotal,
      receivedAmountValue,
      remainingAmountValue,
    } = getSaleTotals(sale);

    return {
      invoiceNumber: sale.temporaryNumber || sale.invoiceNumber || sale.id || "-",
      issueDate: sale.realSaleAt || sale.createdAt || new Date().toISOString(),
      customerName: sale.customerName || "Customer",
      customerPhone:
        sale.customer?.contactInfo?.phone || sale.customer?.phone || "-",
      customerAddress:
        sale.customer?.contactInfo?.address || sale.customer?.address || "-",
      paymentMethod: sale.paymentMethod || "-",
      status: sale.status || "-",
      items: items.map((item) => {
        const qty = Number(item.quantity || 0);
        const unitPrice = Number(item.price || 0);
        return {
          name: item.product?.name || "Product",
          code: item.productCode?.code || "-",
          quantity: qty,
          unitPrice,
          total: qty * unitPrice,
        };
      }),
      subTotal,
      carageAmount,
      totalAmount,
      receivedAmountValue,
      remainingAmountValue,
      notes: String(sale.notes || "").trim(),
    };
  };

  const downloadBillPdf = async (sale = billSale) => {
    const data = buildBillPdfData(sale);
    if (!data) return;

    const fileName = `${sanitizeFileName(data.invoiceNumber || "invoice")}.pdf`;

    try {
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a5",
      });

      pdf.setProperties({ title: fileName });

      const marginX = 10;
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const contentWidth = pageWidth - marginX * 2;
      let y = 12;
      const logoDataUrl = await loadLogoDataUrl(companyBranding.companyLogo);

      const addWrappedText = (
        text,
        x,
        currentY,
        width = contentWidth,
        lineHeight = 4.5,
        fontSize = 9,
        style = "normal",
      ) => {
        pdf.setFont("helvetica", style);
        pdf.setFontSize(fontSize);
        const lines = splitLongText(pdf, text, width);
        pdf.text(lines, x, currentY);
        return currentY + lines.length * lineHeight;
      };

      const addLine = (currentY) => {
        pdf.setDrawColor(203, 213, 225);
        pdf.line(marginX, currentY, pageWidth - marginX, currentY);
      };

      const headerTop = 11;
      if (logoDataUrl) {
        pdf.addImage(logoDataUrl, "PNG", marginX, headerTop, 16, 16);
      }

      const headerTextX = logoDataUrl ? marginX + 20 : marginX;
      pdf.setTextColor(15, 23, 42);
      y = addWrappedText(
        companyBranding.companyName,
        headerTextX,
        headerTop + 4,
        contentWidth - (logoDataUrl ? 20 : 0),
        5,
        16,
        "bold",
      );
      y = addWrappedText(
        companyBranding.companyDescription,
        headerTextX,
        y + 1,
        contentWidth - (logoDataUrl ? 20 : 0),
        4,
        9,
      );

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(13);
      pdf.text("Sales Invoice", pageWidth - marginX, 14, { align: "right" });
      y = Math.max(y + 4, 24);
      addLine(y);
      y += 7;

      const detailsLeft = [
        ["Customer", data.customerName],
        ["Phone", data.customerPhone],
        ["Address", data.customerAddress],
        ["Payment", data.paymentMethod],
      ];

      pdf.setFontSize(9);
      let detailsY = y;
      detailsLeft.forEach(([label, value]) => {
        pdf.setFont("helvetica", "bold");
        pdf.text(`${label}:`, marginX, detailsY);
        pdf.setFont("helvetica", "normal");
        const wrapped = splitLongText(pdf, value, 65);
        pdf.text(wrapped, marginX + 18, detailsY);
        detailsY += Math.max(wrapped.length * 4.2, 4.2);
      });

      const detailsRight = [
        ["Invoice #", data.invoiceNumber],
        ["Date", formatDateLabel(data.issueDate)],
      ];

      let detailsRightY = y;
      detailsRight.forEach(([label, value]) => {
        pdf.setFont("helvetica", "bold");
        pdf.text(`${label}:`, pageWidth / 2 + 4, detailsRightY);
        pdf.setFont("helvetica", "normal");
        const wrapped = splitLongText(pdf, value, 40);
        pdf.text(wrapped, pageWidth / 2 + 22, detailsRightY);
        detailsRightY += Math.max(wrapped.length * 4.2, 4.2);
      });

      y = Math.max(detailsY, detailsRightY) + 5;
      addLine(y);
      y += 6;

      autoTable(pdf, {
        startY: y,
        margin: { left: marginX, right: marginX },
        head: [["No", "Item Description", "Qty", "Price", "Total"]],
        body: data.items.length
          ? data.items.map((item, index) => [
              String(index + 1),
              item.code && item.code !== "-"
                ? `${item.code} - ${item.name}`
                : item.name,
              String(item.quantity),
              formatCurrency(item.unitPrice),
              formatCurrency(item.total),
            ])
          : [["-", "No items", "-", "-", "-"]],
        styles: {
          font: "helvetica",
          fontSize: 9,
          cellPadding: 1.5,
          overflow: "linebreak",
          valign: "middle",
        },
        headStyles: {
          fillColor: [15, 118, 110],
          textColor: 255,
          fontStyle: "bold",
        },
        columnStyles: {
          0: { cellWidth: 10, halign: "center" },
          2: { cellWidth: 12, halign: "center" },
          3: { cellWidth: 20, halign: "right" },
          4: { cellWidth: 22, halign: "right" },
        },
        theme: "grid",
      });

      const tableEndY = pdf.lastAutoTable?.finalY || y;
      let summaryY = tableEndY + 6;
      if (summaryY > pageHeight - 35) {
        pdf.addPage();
        summaryY = 14;
      }

      const summaryX = pageWidth - marginX - 42;
      const summary = [
        ["Sub Total", formatCurrency(data.subTotal)],
        ["Carage", formatCurrency(data.carageAmount)],
        ["Received", formatCurrency(data.receivedAmountValue)],
        ["Remaining", formatCurrency(data.remainingAmountValue)],
      ];

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8.5);
      summary.forEach(([label, value]) => {
        pdf.text(label, summaryX, summaryY);
        pdf.text(value, pageWidth - marginX, summaryY, { align: "right" });
        summaryY += 4.8;
      });

      pdf.setFillColor(15, 118, 110);
      pdf.rect(summaryX - 2, summaryY - 1.2, 44, 6, "F");
      pdf.setTextColor(255, 255, 255);
      pdf.setFont("helvetica", "bold");
      pdf.text("Total Bill", summaryX, summaryY + 2.6);
      pdf.text(
        formatCurrency(data.totalAmount),
        pageWidth - marginX,
        summaryY + 2.6,
        {
          align: "right",
        },
      );

      if (data.notes) {
        const notesY = summaryY + 10;
        if (notesY > pageHeight - 15) {
          pdf.addPage();
          y = 14;
        } else {
          y = notesY;
        }
        pdf.setTextColor(15, 23, 42);
        pdf.setFont("helvetica", "bold");
        pdf.text("Notes:", marginX, y);
        pdf.setFont("helvetica", "normal");
        pdf.text(splitLongText(pdf, data.notes, contentWidth), marginX, y + 4);
      }

      const footerPhone = "03113208249 / 03005246494";
      const footerAddress = "Defence Road Opposite DHA RAHBAR";
      let footerY = pageHeight - 12;
      if (y > footerY - 8) {
        pdf.addPage();
        footerY = pageHeight - 12;
      }

      pdf.setDrawColor(203, 213, 225);
      pdf.line(marginX, footerY - 5, pageWidth - marginX, footerY - 5);
      pdf.setTextColor(71, 85, 105);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7.5);
      pdf.text(`Phone: ${footerPhone}`, marginX, footerY, { align: "left" });
      pdf.text(`Address: ${footerAddress}`, pageWidth - marginX, footerY, {
        align: "right",
      });
      pdf.setFontSize(6.5);
      pdf.text("Powered by DevSouq", marginX, footerY + 4, { align: "left" });

      pdf.save(fileName);
    } catch (error) {
      console.error(error);
      toast.error("Failed to download bill");
    }
  };

  // const buildBillInvoiceHtml = () => {
  //   if (!billSale) return "";

  //   const items = Array.isArray(billSale.products) ? billSale.products : [];
  //   const {
  //     totalAmount,
  //     carageAmount,
  //     subTotal,
  //     receivedAmountValue,
  //     remainingAmountValue,
  //   } = getSaleTotals(billSale);

  //   return buildInvoicePrintHtml({
  //     documentTitle: "Sales Invoice",
  //     companyName: "Imran Traders",
  //     slogan: "",
  //     logoUrl: `${window.location.origin}/ITLOGO.svg`,
  //     invoiceLabel: "Invoice #",
  //     invoiceNumber: billSale.invoiceNumber || billSale.id || "-",
  //     issueLabel: "Date",
  //     issueDate: billSale.createdAt || new Date().toISOString(),
  //     partyLabel: "Invoice To",
  //     partyName: billSale.customerName || "Customer",
  //     partyPhone:
  //       billSale.customer?.contactInfo?.phone || billSale.customer?.phone || "",
  //     partyAddress:
  //       billSale.customer?.contactInfo?.address ||
  //       billSale.customer?.address ||
  //       "",
  //     paymentMethod: billSale.paymentMethod || "-",
  //     status: billSale.status || "-",
  //     items: items.map((item) => {
  //       const qty = Number(item.quantity || 0);
  //       const unitPrice = Number(item.price || 0);
  //       return {
  //         name: item.product?.name || "Product",
  //         description: "",
  //         company: "",
  //         code: item.productCode?.code || "",
  //         quantity: qty,
  //         unitPrice,
  //         total: qty * unitPrice,
  //       };
  //     }),
  //     currency: "Rs",
  //     subTotal,
  //     carage: carageAmount,
  //     totalAmount,
  //     receivedAmount: receivedAmountValue,
  //     remainingAmount: remainingAmountValue,
  //     notes: billSale.notes || "",
  //   });
  // };

  const buildBillGatePassHtml = () => {
    if (!billSale) return "";

    const items = Array.isArray(billSale.products) ? billSale.products : [];
    const {
      totalAmount,
      carageAmount,
      subTotal,
      receivedAmountValue,
      remainingAmountValue,
    } = getSaleTotals(billSale);

    return buildInvoicePrintHtml({
      documentTitle: "Gate Pass",
      companyName: companyBranding.companyName,
      slogan: companyBranding.companyDescription,
      logoUrl: companyBranding.companyLogo,
      invoiceLabel: "Gate Pass #",
      invoiceNumber: billSale.invoiceNumber || billSale.id || "-",
      issueLabel: "Date",
      issueDate: billSale.createdAt || new Date().toISOString(),
      partyLabel: "Gate Pass",
      partyName: billSale.customerName || "Customer",
      partyPhone:
        billSale.customer?.contactInfo?.phone || billSale.customer?.phone || "",
      partyAddress:
        billSale.customer?.contactInfo?.address ||
        billSale.customer?.address ||
        "",
      paymentMethod: billSale.paymentMethod || "-",
      status: billSale.status || "-",
      items: items.map((item) => ({
        name: item.product?.name || "Product",
        quantity: Number(item.quantity || 0),
        code: item.productCode?.code || "",
      })),
      showPrices: false,
      showSummaryBox: false,
      currency: "Rs",
      subTotal,
      carage: carageAmount,
      totalAmount,
      receivedAmount: receivedAmountValue,
      remainingAmount: remainingAmountValue,
      notes: billSale.notes || "",
    });
  };

  // const handlePrintBillOnly = () => {
  //   const invoiceHtml = buildBillInvoiceHtml();
  //   if (!invoiceHtml) return;
  //   openPrintWindow(invoiceHtml);
  // };

  const handleDownloadBillOnly = async (sale) => {
    await downloadBillPdf(sale);
  };

  const handlePrintGatePassOnly = () => {
    const gatePassHtml = buildBillGatePassHtml();
    if (!gatePassHtml) return;
    openPrintWindow(gatePassHtml);
  };

  const handlePrintBoth = () => {
    if (!billSale || !billPreviewHtml) return;
    openPrintWindow(billPreviewHtml);
  };

  const handleSelectCustomer = (customer) => {
    setCustomerId(getId(customer));
    setCustomerSearch(customer.name);
    setNewCustomerData({
      phone: "",
      address: "",
    });
    setShowCustomerOptions(false);
  };

  const {
    activeIndex: customerActiveIndex,
    onKeyDown: onCustomerKeyDown,
    setActiveIndex: setCustomerActiveIndex,
  } = useKeyboardDropdown({
    options: filteredCustomers,
    isOpen: showCustomerOptions && customerSearch.trim() !== "",
    onSelect: (customer) => handleSelectCustomer(customer),
    onClose: () => setShowCustomerOptions(false),
  });

  const {
    activeIndex: codeActiveIndex,
    onKeyDown: onCodeKeyDown,
    setActiveIndex: setCodeActiveIndex,
  } = useKeyboardDropdown({
    options: codeOptions,
    isOpen: showCodeOptions && codeOptions.length > 0,
    onSelect: (option) => addToCart(option),
    onClose: () => setShowCodeOptions(false),
  });

  const visibleSales = useMemo(() => {
    if (!statusFilter) return sortedSales;
    return sortedSales.filter((sale) => {
      if (statusFilter === "cancelled") return sale.status === "cancelled";
      if (sale.status === "cancelled") return false;
      const info = paymentInfoBySaleId.get(String(getId(sale)));
      return (info?.paymentStatus || sale.paymentStatus || "unpaid") === statusFilter;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortedSales, statusFilter, paymentInfoBySaleId]);

  // Backend only returns one page of sales with a global count, so money
  // totals are for the rows on this page; the card hints say so.
  const salesKpis = useMemo(() => {
    const live = (Array.isArray(getallsales) ? getallsales : []).filter((s) => s.status !== "cancelled");
    const sum = (pick) => live.reduce((acc, sale) => acc + pick(sale, paymentInfoBySaleId.get(String(getId(sale)))), 0);
    return [
      { label: "Total sales", hint: "All sales", value: pagination.totalItems, accent: "teal", Icon: Package },
      { label: "Sales value", hint: "On this page", value: sum((sale) => Number(sale.totalAmount || 0)), money: true, accent: "blue", Icon: Receipt },
      { label: "Amount received", hint: "On this page", value: sum((sale, info) => Number(info?.paidAmount || 0)), money: true, accent: "violet", Icon: CreditCard },
      { label: "Due from customers", hint: "On this page", value: sum((sale, info) => Number(info?.remainingAmount ?? sale.totalAmount ?? 0)), money: true, accent: "orange", Icon: Landmark },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getallsales, paymentInfoBySaleId, pagination.totalItems]);

  return (
    <div className="min-h-[92vh] bg-souq-page p-4 sm:p-5">
      {!isBrowserOnline && (
        <div className="mb-[15px] rounded-card border border-[#FFC7AE] bg-souq-orange-wash px-5 py-3 text-sm text-souq-orange-ink" role="status">
          Offline mode. Stock and product details are from {offlineSnapshotAt ? formatDateTimeLabel(offlineSnapshotAt) : "the last saved catalog"}; they are not live.
        </div>
      )}

      {/* KPI cards */}
      <section aria-label="Sales totals" className={`mb-[15px] grid grid-cols-1 gap-gutter sm:grid-cols-2 xl:grid-cols-4 ${isFormVisible ? "hidden" : ""}`}>
        {salesKpis.map(({ label, hint, value, money, accent, Icon }) => {
          const style = SALES_KPI_STYLES[accent];
          return (
            <div
              key={label}
              className="flex flex-col gap-3 rounded-card border p-4"
              style={{ borderColor: style.border, background: style.glow }}
            >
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
              <div className="text-[12.5px] text-souq-muted">{hint}</div>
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
            value={query}
            onChange={(e) => setquery(e.target.value)}
            maxLength={120}
            aria-label="Search by invoice, customer, or phone"
            placeholder="Search by invoice, customer, phone"
            className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0"
          />
        </label>
        <select
          aria-label="Payment status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[48px] min-w-[150px] rounded-xl border border-souq-line bg-white px-3.5 text-sm font-medium text-souq-ink"
        >
          <option value="">All status</option>
          <option value="unpaid">Unpaid</option>
          <option value="partial">Partly paid</option>
          <option value="paid">Paid</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <input
          type="date"
          aria-label="From date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="min-h-[48px] rounded-xl border border-souq-line bg-white px-3 text-sm text-souq-ink"
        />
        <input
          type="date"
          aria-label="To date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="min-h-[48px] rounded-xl border border-souq-line bg-white px-3 text-sm text-souq-ink"
        />
        {(query || dateFrom || dateTo || statusFilter) && (
          <button
            type="button"
            onClick={() => {
              setquery("");
              setDateFrom("");
              setDateTo("");
              setStatusFilter("");
            }}
            className="flex min-h-[48px] items-center gap-2 rounded-xl px-3.5 text-sm font-semibold text-souq-ink-soft hover:bg-souq-control"
          >
            <RotateCcw size={16} aria-hidden="true" />
            Reset
          </button>
        )}
      </section>

      {/* CREATE / EDIT SALE (page mode, replaces the list while open) */}
      {isFormVisible && (
        <form
          onSubmit={selectedSales ? handleEditSubmit : submitsales}
          className="flex flex-col gap-[15px]"
        >
          {/* Sale details */}
          <section className="souq-card">
            <div className="-mx-[22px] -mt-0.5 mb-[18px] border-b border-souq-divider px-[22px] pb-3.5">
              <h2 className="text-base font-semibold leading-[22px]">Sale details</h2>
              <p className="mt-[3px] text-[12.5px] text-souq-muted">Who you are selling to, and the sale status</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="relative">
                <label htmlFor="sale-customer" className={FORM_LABEL}>
                  Customer <span className="text-[#EE4445]">*</span>
                </label>
                <input
                  id="sale-customer"
                  className={FORM_FIELD}
                  value={customerSearch}
                  onChange={(e) => {
                    setCustomerSearch(e.target.value);
                    setCustomerId("");
                    setShowCustomerOptions(true);
                  }}
                  onFocus={() => {
                    setShowCustomerOptions(true);
                    setCustomerActiveIndex(0);
                  }}
                  onKeyDownCapture={onCustomerKeyDown}
                  onBlur={() => {
                    setTimeout(() => {
                      if (!customerId && exactMatchCustomer) {
                        handleSelectCustomer(exactMatchCustomer);
                      } else {
                        setShowCustomerOptions(false);
                      }
                      setCustomerActiveIndex(-1);
                    }, 150);
                  }}
                  placeholder="Search or create customer (name or phone)"
                  maxLength={120}
                  autoComplete="off"
                  required
                />
                {showCustomerOptions && customerSearch.trim() !== "" && filteredCustomers.length > 0 && (
                  <div role="listbox" className="absolute left-0 right-0 top-full z-50 mt-1 max-h-56 overflow-y-auto rounded-2xl border border-souq-line bg-white p-1.5 shadow-[0_16px_40px_rgba(28,48,62,0.16)]">
                    {filteredCustomers.map((customer, idx) => (
                      <button
                        key={getId(customer)}
                        type="button"
                        role="option"
                        aria-selected={customerActiveIndex === idx}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleSelectCustomer(customer)}
                        className={`flex min-h-[44px] w-full flex-col items-start justify-center rounded-xl px-3 text-left hover:bg-souq-control ${customerActiveIndex === idx ? "bg-souq-control" : ""}`}
                      >
                        <span className="text-sm font-semibold text-souq-ink">{customer.name}</span>
                        <span className="text-xs text-souq-muted">{customer.contactInfo?.phone || customer.phone || "-"}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="sale-status" className={FORM_LABEL}>
                  Sale status <span className="text-[#EE4445]">*</span>
                </label>
                <select
                  id="sale-status"
                  className={FORM_FIELD}
                  value={Status}
                  onChange={(e) => setStatus(e.target.value)}
                  required
                >
                  <option value="">Select status</option>
                  <option value="pending">Pending</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-3">
              {warehouseOptions.length > 0 && (
                <div>
                  <label htmlFor="sale-warehouse" className={FORM_LABEL}>Warehouse</label>
                  <select id="sale-warehouse" className={FORM_FIELD} value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
                    <option value="">Default (chosen at fulfillment)</option>
                    {warehouseOptions.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label htmlFor="sale-date" className={FORM_LABEL}>Sale date</label>
                <input id="sale-date" type="date" className={FORM_FIELD} value={saleDate} onChange={(e) => setSaleDate(e.target.value)} />
              </div>
              <div className={warehouseOptions.length > 0 ? "" : "md:col-span-2"}>
                <label htmlFor="sale-note" className={FORM_LABEL}>Note</label>
                <input id="sale-note" type="text" maxLength={2000} className={FORM_FIELD} value={saleNote} onChange={(e) => setSaleNote(e.target.value)} placeholder="Optional" />
              </div>
            </div>

            {customerId && selectedCustomer && (
              <div className="mt-4 grid gap-1 rounded-2xl bg-souq-subtle px-4 py-3 text-[13px] text-souq-ink-soft sm:grid-cols-2">
                <span><b className="font-semibold">Phone:</b> {selectedCustomer.contactInfo?.phone || "-"}</span>
                <span><b className="font-semibold">Address:</b> {selectedCustomer.contactInfo?.address || "-"}</span>
              </div>
            )}
            {!customerId && customerSearch.trim() !== "" && !hasExactMatch && (
              <div className="mt-4 rounded-2xl border border-souq-teal-border bg-souq-teal-wash p-4">
                <p className="mb-3 text-[13px] font-semibold text-souq-teal-label">
                  New customer “{customerSearch.trim()}” will be created
                </p>
                <div className="grid gap-3 md:grid-cols-2">
                  <input
                    className={FORM_FIELD}
                    aria-label="New customer phone"
                    value={newCustomerData.phone}
                    onChange={(e) => setNewCustomerData((prev) => ({ ...prev, phone: e.target.value }))}
                    placeholder="Phone"
                    maxLength={20}
                    inputMode="tel"
                    required
                  />
                  <input
                    className={FORM_FIELD}
                    aria-label="New customer address"
                    value={newCustomerData.address}
                    onChange={(e) => setNewCustomerData((prev) => ({ ...prev, address: e.target.value }))}
                    placeholder="Address"
                    maxLength={200}
                    required
                  />
                </div>
              </div>
            )}
          </section>

          {/* Products */}
          <section className="souq-card">
            <div className="-mx-[22px] -mt-0.5 mb-[18px] flex items-start justify-between gap-3 border-b border-souq-divider px-[22px] pb-3.5">
              <div>
                <h2 className="text-base font-semibold leading-[22px]">Products</h2>
                <p className="mt-[3px] text-[12.5px] text-souq-muted">Add the products the customer is buying. Search or scan a code.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowScanner(true)}
                className="flex min-h-[44px] items-center gap-2 rounded-xl border border-souq-line bg-white px-4 text-sm font-semibold text-souq-ink hover:border-souq-blue"
              >
                <Camera size={16} aria-hidden="true" /> Scan
              </button>
            </div>

            <div className="relative">
              <label htmlFor="sale-code" className="sr-only">Product code</label>
              <div className="flex min-h-[48px] items-center gap-2.5 rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9]">
                <Search size={18} className="shrink-0 text-souq-muted" aria-hidden="true" />
                <input
                  id="sale-code"
                  type="text"
                  value={codeQuery}
                  onChange={(e) => {
                    setCodeQuery(e.target.value);
                    setShowCodeOptions(true);
                  }}
                  onFocus={() => {
                    setShowCodeOptions(true);
                    setCodeActiveIndex(0);
                  }}
                  onKeyDownCapture={onCodeKeyDown}
                  maxLength={120}
                  autoComplete="off"
                  placeholder="Type product code"
                  className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0"
                />
              </div>
              {showCodeOptions && codeOptions.length > 0 && (
                <div role="listbox" className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-auto rounded-2xl border border-souq-line bg-white p-1.5 shadow-[0_16px_40px_rgba(28,48,62,0.16)]">
                  {codeOptions.map((option, idx) => (
                    <button
                      key={`${option.codeId}`}
                      type="button"
                      role="option"
                      aria-selected={codeActiveIndex === idx}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => addToCart(option)}
                      className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-3 py-1.5 text-left hover:bg-souq-control ${codeActiveIndex === idx ? "bg-souq-control" : ""}`}
                    >
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="souq-code">{option.code}</span>
                          <span className="truncate text-sm font-semibold text-souq-ink">{option.name}</span>
                          {option.company && <span className="truncate text-xs text-souq-muted">{option.company}</span>}
                        </span>
                        <span className="mt-0.5 block text-xs text-souq-muted">Available: {option.availableQty}</span>
                      </span>
                      <span className="whitespace-nowrap text-[13px] font-semibold text-souq-ink">{formatCurrency(option.unitPrice)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {cartItems.length === 0 ? (
              <p className="mt-4 rounded-2xl bg-souq-subtle px-4 py-6 text-center text-[13px] text-souq-muted">
                No products added yet.
              </p>
            ) : (
              <div className="-mx-[22px] mt-4 overflow-x-auto">
                <div className="min-w-[640px]">
                  <div className={`${CART_GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase tracking-[0.06em] text-souq-muted`}>
                    <span>Product</span><span>Qty</span><span>Price</span><span className="text-right">Amount</span><span className="sr-only">Remove</span>
                  </div>
                  {cartItems.map((item) => {
                    const available = item.availableQty ?? availableQtyByCode.get(String(item.codeId)) ?? 0;
                    const isExceeded = Number(item.quantity || 0) > Number(available);
                    return (
                      <div key={item.codeId} className={`${CART_GRID} items-center border-t border-souq-divider py-3 text-[13.5px]`}>
                        <span className="min-w-0">
                          <span className="flex items-center gap-2">
                            <span className="souq-code">{item.code}</span>
                            <span className="truncate font-semibold">{item.name}</span>
                          </span>
                          <span className={`mt-1 block text-[12.5px] ${isExceeded ? "font-semibold text-[#C0243B]" : "text-souq-muted"}`}>
                            {isExceeded ? `Only ${available} available` : `Available: ${available}`}
                            {item.company ? ` · ${item.company}` : ""}
                          </span>
                        </span>
                        <input
                          type="number"
                          aria-label={`Quantity for ${item.name}`}
                          value={item.quantity}
                          onChange={(e) => updateCartQuantity(item.codeId, e.target.value)}
                          className={`${FORM_FIELD} !min-h-[44px] text-center ${isExceeded ? "!border-[#EE4445]" : ""}`}
                        />
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          aria-label={`Price for ${item.name}`}
                          value={item.unitPrice}
                          onChange={(e) => updateCartPrice(item.codeId, e.target.value)}
                          className={`${FORM_FIELD} !min-h-[44px] text-center`}
                        />
                        <span className="text-right font-semibold tabular-nums">
                          {formatCurrency(Number(item.quantity || 0) * Number(item.unitPrice || 0))}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.codeId)}
                          aria-label={`Remove ${item.name}`}
                          className="flex h-11 w-11 items-center justify-center rounded-xl border border-souq-line text-[#C0243B] hover:bg-[#FDECEE]"
                        >
                          <Trash2 size={18} aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Payment */}
          <section className="souq-card">
            <div className="-mx-[22px] -mt-0.5 mb-[18px] border-b border-souq-divider px-[22px] pb-3.5">
              <h2 className="text-base font-semibold leading-[22px]">
                Payment received <span className="font-normal text-souq-muted">(optional)</span>
              </h2>
              <p className="mt-[3px] text-[12.5px] text-souq-muted">Did the customer pay already? Leave at 0 to collect later.</p>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label htmlFor="sale-carage" className={FORM_LABEL}>Carriage (Rs)</label>
                <input id="sale-carage" type="number" min="0" step="0.01" className={FORM_FIELD} value={carage} onChange={(e) => setCarage(e.target.value)} placeholder="0" />
              </div>
              <div>
                <label htmlFor="sale-received" className={FORM_LABEL}>Received now (Rs)</label>
                <div className="flex min-h-[48px] items-center rounded-xl border border-souq-line bg-white pl-3.5 pr-1.5 focus-within:border-souq-teal focus-within:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]">
                  <span className="mr-2 text-sm font-medium text-souq-muted">Rs</span>
                  <input id="sale-received" type="number" min="0" step="0.01" className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none focus:ring-0" value={receivedAmount} onChange={(e) => setReceivedAmount(e.target.value)} placeholder="0" />
                  <button
                    type="button"
                    onClick={() => setReceivedAmount(String(cartGrandTotal || ""))}
                    disabled={!cartGrandTotal}
                    className="rounded-lg bg-souq-control px-3 py-1.5 text-[12.5px] font-semibold text-souq-ink hover:bg-souq-hover disabled:opacity-50"
                  >
                    Receive full
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="sale-method" className={FORM_LABEL}>
                  Payment method {Number(receivedAmount || 0) > 0 && <span className="text-[#EE4445]">*</span>}
                </label>
                <select
                  id="sale-method"
                  className={FORM_FIELD}
                  value={Payment}
                  onChange={(e) => setPayment(e.target.value)}
                  required={Number(receivedAmount || 0) > 0}
                  disabled={Number(receivedAmount || 0) <= 0}
                >
                  {Number(receivedAmount || 0) <= 0 ? (
                    <option value="credit">Credit</option>
                  ) : (
                    <>
                      <option value="">Select payment method</option>
                      <option value="cash">Cash</option>
                      <option value="banktransfer">Bank Transfer</option>
                    </>
                  )}
                </select>
              </div>
            </div>
            {Number(receivedAmount || 0) > 0 && !selectedSales && (
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div>
                  <label htmlFor="sale-pay-date" className={FORM_LABEL}>Payment date</label>
                  <input id="sale-pay-date" type="date" className={FORM_FIELD} value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="sale-pay-ref" className={FORM_LABEL}>Reference</label>
                  <input id="sale-pay-ref" type="text" maxLength={100} className={FORM_FIELD} value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} placeholder="Cheque / transfer no. (optional)" />
                </div>
              </div>
            )}
            <p className="mt-2.5 text-xs text-souq-muted">
              {Number(receivedAmount || 0) <= 0
                ? "No received amount means the sale will default to credit."
                : "Received amount entered: choose Cash or Bank Transfer."}
            </p>

            <dl className="mt-5 ml-auto grid max-w-[360px] gap-2 text-sm">
              <div className="flex justify-between gap-6"><dt className="text-souq-muted">Cart total</dt><dd className="font-semibold tabular-nums">{formatCurrency(cartSubTotal)}</dd></div>
              <div className="flex justify-between gap-6"><dt className="text-souq-muted">Carriage</dt><dd className="font-semibold tabular-nums">{formatCurrency(carageAmount)}</dd></div>
              <div className="flex justify-between gap-6 border-t border-souq-line pt-2"><dt className="font-semibold">Sale total</dt><dd className="font-bold tabular-nums">{formatCurrency(cartGrandTotal)}</dd></div>
              <div className="flex justify-between gap-6"><dt className="text-souq-muted">Received now</dt><dd className="font-semibold tabular-nums">{formatCurrency(Math.min(Number(receivedAmount || 0), cartGrandTotal))}</dd></div>
              <div className="flex justify-between gap-6 border-t border-souq-line pt-2"><dt className="font-semibold">Due from customer</dt><dd className="font-bold tabular-nums text-souq-orange-ink">{formatCurrency(remainingAfterReceive)}</dd></div>
            </dl>
          </section>

          <div className="souq-card flex flex-wrap items-center justify-end gap-3 !px-[22px] !py-3.5">
            <button
              type="button"
              onClick={closeForm}
              className="min-h-[48px] rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control"
            >
              Cancel
            </button>
            <Button
              type="submit"
              loading={isCreatingCustomer || isSubmittingSale}
              loadingText={isCreatingCustomer ? "Creating customer..." : selectedSales ? "Updating..." : "Creating..."}
              disabled={hasStockIssue}
              variant="primary"
              size="lg"
            >
              <Check size={16} aria-hidden="true" />
              {selectedSales ? "Update sale" : "Create sale"}
            </Button>
          </div>
        </form>
      )}

      {/* BILL PREVIEW MODAL */}
      {showBillModal && billSale && (
        <>
          <div
            className="fixed inset-0 bg-black/50 z-[60]"
            onClick={closeBillPreview}
          />
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
            <div className="relative w-full max-w-4xl bg-white rounded-lg shadow-2xl border overflow-hidden">
              <div className="flex items-center justify-between px-6 py-2 border-b bg-slate-50">
                <div>
                  <h3 className="text-lg font-semibold text-slate-800">
                    Sales Bill Preview
                  </h3>
                  <p className="text-xs text-slate-500">
                    Review the invoice before printing
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2">
                  <Button
                    variant="ghost"
                    className="bg-white border border-slate-300 shadow-sm"
                    onClick={closeBillPreview}
                  >
                    Close
                  </Button>
                </div>
              </div>

              <div className="absolute inset-x-0 top-[57px] bottom-[72px] z-20 bg-slate-100 p-4">
                <div className="mx-auto h-full w-full max-w-[900px] overflow-hidden rounded-lg border bg-white shadow-sm">
                  <iframe
                    title="Sales Bill Preview"
                    srcDoc={billPreviewHtml}
                    className="h-full w-full border-0"
                  />
                </div>
              </div>

              <div className="p-6 max-h-[70vh] overflow-y-auto">
                <div className="rounded-lg border border-slate-200 p-6 bg-white shadow-sm">
                  <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 border-b pb-4 mb-4">
                    <div>
                      <h2 className="text-2xl font-semibold text-teal-700">
                        Sales Invoice
                      </h2>
                      <p className="text-sm text-slate-500">Imran Trader</p>
                    </div>
                    <div className="text-sm text-slate-600 space-y-1">
                      <div>
                        <span className="font-semibold">Date:</span>{" "}
                        {formatDateTimeLabel(billSale.realSaleAt || billSale.createdAt || new Date())}
                      </div>
                      <div>
                        <span className="font-semibold">Status:</span>{" "}
                        {billSale.status}
                      </div>
                      <div>
                        <span className="font-semibold">Payment:</span>{" "}
                        {billSale.paymentStatus || "-"}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                    <div className="rounded-lg border bg-slate-50 p-4">
                      <h4 className="text-xs font-semibold text-teal-700 uppercase tracking-wide mb-2">
                        Customer
                      </h4>
                      <p className="text-sm font-semibold text-slate-800">
                        {billSale.customerName || "Customer"}
                      </p>
                      <p className="text-sm text-slate-600">
                        Phone:{" "}
                        {billSale.customer?.contactInfo?.phone ||
                          billSale.customer?.phone ||
                          "-"}
                      </p>
                      <p className="text-sm text-slate-600">
                        Address:{" "}
                        {billSale.customer?.contactInfo?.address ||
                          billSale.customer?.address ||
                          "-"}
                      </p>
                    </div>
                    <div className="rounded-lg border bg-slate-50 p-4">
                      <h4 className="text-xs font-semibold text-teal-700 uppercase tracking-wide mb-2">
                        Sale Info
                      </h4>
                      <p className="text-sm text-slate-600">
                        Subtotal:{" "}
                        {formatCurrency(
                          Math.max(
                            Number(billSale.totalAmount || 0) -
                              Number(billSale.carage || 0),
                            0,
                          ),
                        )}
                      </p>
                      <p className="text-sm text-slate-600">
                        Carage: {formatCurrency(billSale.carage || 0)}
                      </p>
                      <p className="text-sm text-slate-600">
                        Received Amount:{" "}
                        {formatCurrency(
                          currentBillTotals?.receivedAmountValue || 0,
                        )}
                      </p>
                      <p className="text-sm text-slate-600">
                        Remaining Amount:{" "}
                        {formatCurrency(
                          currentBillTotals?.remainingAmountValue || 0,
                        )}
                      </p>
                      <p className="text-sm text-slate-600">
                        Payment Method: {billSale.paymentMethod || "-"}
                      </p>
                      <p className="text-sm text-slate-600">
                        Items: {(billSale.products || []).length}
                      </p>
                      <p className="text-sm text-slate-600">
                        Total Qty:{" "}
                        {(billSale.products || []).reduce(
                          (sum, item) => sum + Number(item.quantity || 0),
                          0,
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="overflow-hidden rounded-lg border">
                    <table className="w-full text-[15px]">
                      <thead className="bg-teal-700 text-white">
                        <tr>
                          <th className="px-4 py-3 text-left">#</th>
                          <th className="px-4 py-3 text-left">Product</th>
                          <th className="px-4 py-3 text-left">Description</th>
                          <th className="px-4 py-3 text-left">Code</th>
                          <th className="px-4 py-3 text-right">Qty</th>
                          <th className="px-4 py-3 text-right">Unit</th>
                          <th className="px-4 py-3 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(billSale.products || []).map((item, idx) => {
                          const qty = Number(item.quantity || 0);
                          const price = Number(item.price || 0);
                          return (
                            <tr
                              key={getId(item.productCode) || idx}
                              className="border-b last:border-b-0"
                            >
                              <td className="px-4 py-3 text-slate-500">
                                {idx + 1}
                              </td>
                              <td className="px-4 py-3 text-slate-800">
                                {item.product?.name || "Product"}
                                {item.product?.company || item.product?.brand
                                  ? ` • ${item.product?.company || item.product?.brand}`
                                  : ""}
                              </td>

                              <td className="px-4 py-3 text-slate-600">
                                {item.product.description || "-"}
                              </td>
                              <td className="px-4 py-3 text-slate-600">
                                {item.productCode?.code || "-"}
                              </td>
                              <td className="px-4 py-3 text-right">{qty}</td>
                              <td className="px-4 py-3 text-right">
                                {formatCurrency(price)}
                              </td>
                              <td className="px-4 py-3 text-right">
                                {formatCurrency(price * qty)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="mt-6 flex justify-end">
                    <div className="w-64 space-y-2 text-sm text-slate-600">
                      <div className="flex justify-between">
                        <span>Subtotal</span>
                        <span>{formatCurrency(billSale.totalAmount)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Received</span>
                        <span>
                          {formatCurrency(
                            currentBillTotals?.receivedAmountValue || 0,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Remaining</span>
                        <span>
                          {formatCurrency(
                            currentBillTotals?.remainingAmountValue || 0,
                          )}
                        </span>
                      </div>
                      {/* <div className="flex justify-between">
                        <span>Tax</span>
                        <span>Rs 0</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Discount</span>
                        <span>Rs 0</span>
                      </div> */}
                      <div className="flex justify-between text-base font-semibold text-slate-800 border-t pt-2">
                        <span>Total</span>
                        <span>{formatCurrency(billSale.totalAmount)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row justify-end gap-3 px-6 py-4 border-t bg-slate-50">
                <Button
                  type="button"
                  onClick={handlePrintBoth}
                  variant="primary"
                >
                  Print Bill
                </Button>
                <Button
                  type="button"
                  onClick={handlePrintGatePassOnly}
                  variant="primary"
                >
                  Print Gate Pass
                </Button>
                <Button
                  type="button"
                  onClick={() => downloadBillPdf(billSale)}
                  variant="outline"
                >
                  Download Bill
                </Button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* LIST */}
      <section aria-label="Sales" className={`souq-card !px-0 !pb-0 ${isFormVisible ? "!hidden" : ""}`}>
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 px-[22px]">
          <div>
            <h2 className="text-base font-semibold leading-[22px] text-souq-ink">All sales</h2>
            <p className="mt-[3px] text-[12.5px] text-souq-muted">
              {visibleSales.length} shown · {pagination.totalItems} total ·{" "}
              <button
                type="button"
                onClick={() => setSaleDateSort((prev) => (prev === "asc" ? "desc" : "asc"))}
                className="font-semibold text-souq-blue-ink hover:underline"
                aria-label="Toggle sale date order"
              >
                {saleDateSort === "asc" ? "oldest first" : "newest first"}
              </button>
            </p>
          </div>
          <button
            type="button"
            onClick={() => openForm()}
            className="flex min-h-[46px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink"
          >
            <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
            Create sale
          </button>
        </div>

        {visibleSales.length === 0 ? (
          <div className="border-t border-souq-divider p-10 text-center">
            <NoData
              title="No Sales Found"
              description="Try adjusting filters or add a new sale to get started."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[1000px]">
              <div className={`${SALE_GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-souq-muted`}>
                <span className="block h-5 w-5 rounded-md border-[1.5px] border-[#D5DAE0] bg-white" aria-hidden="true" />
                <span>Sale</span>
                <span>Customer</span>
                <span>Product</span>
                <span className="text-right">Qty</span>
                <span>Status</span>
                <span className="text-right">Total</span>
                <span className="text-right">Paid</span>
                <span className="text-right">Due</span>
                <span className="sr-only">Actions</span>
              </div>

              {visibleSales.map((sale) => {
                const saleId = String(getId(sale));
                const info = paymentInfoBySaleId.get(saleId);
                const cancelled = sale.status === "cancelled";
                const total = Number(sale.totalAmount || 0);
                const paid = cancelled ? 0 : Number(info?.paidAmount ?? 0);
                const due = cancelled ? 0 : Number(info?.remainingAmount ?? total);
                const payStatus = cancelled
                  ? "cancelled"
                  : info?.paymentStatus || sale.paymentStatus || "unpaid";
                const pill = SALE_PAY_PILLS[payStatus] || SALE_PAY_PILLS.unpaid;
                const PillIcon = pill.Icon;
                const products = Array.isArray(sale.products) ? sale.products : [];
                const expanded = Boolean(expandedSales[saleId]);
                const shownProducts = expanded ? products : products.slice(0, 1);
                const totalQty = products.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
                const code = sale.temporaryNumber || sale.invoiceNumber || "—";

                return (
                  <div
                    key={saleId}
                    role="button"
                    tabIndex={0}
                    aria-label={`View details for ${code}`}
                    onClick={(event) => {
                      if (event.target.closest("button, a, input, select, [role=menu]")) return;
                      setViewSaleId(saleId);
                    }}
                    onKeyDown={(event) => {
                      if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                        event.preventDefault();
                        setViewSaleId(saleId);
                      }
                    }}
                    className={`${SALE_GRID} cursor-pointer items-center border-t border-souq-divider py-3 text-[13.5px] text-souq-ink hover:bg-souq-hover focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-souq-blue-ink`}
                  >
                    <span className="block h-5 w-5 rounded-md border-[1.5px] border-[#D5DAE0] bg-white" aria-hidden="true" />
                    <span className="min-w-0">
                      <button
                        type="button"
                        aria-label={`${code}. Open bill`}
                        onClick={() => openBillPreview(sale)}
                        className="block rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink"
                      >
                        <span className="souq-code">{code}</span>
                      </button>
                      <span className="mt-1 block text-[12px] text-souq-muted">
                        <FormattedTime timestamp={sale.realSaleAt || sale.createdAt} />
                      </span>
                    </span>
                    <span className="min-w-0 font-semibold">{sale.customerName || "—"}</span>
                    <span className="min-w-0">
                      {shownProducts.map((item) => (
                        <span key={getId(item.productCode) || getId(item)} className="mb-1.5 block last:mb-0">
                          <span className="mb-1 block"><span className="souq-code">{item.productCode?.code || "—"}</span></span>
                          <span className="block leading-[18px]">{item.product?.name || "N/A"}</span>
                        </span>
                      ))}
                      {products.length > 1 && (
                        <button
                          type="button"
                          aria-expanded={expanded}
                          aria-label={expanded ? `Show fewer products in ${code}` : `See all products in ${code}`}
                          onClick={() => setExpandedSales((prev) => ({ ...prev, [saleId]: !prev[saleId] }))}
                          className="mt-[3px] text-[12.5px] font-semibold text-souq-blue-ink hover:underline"
                        >
                          {expanded ? "Show less" : `+${products.length - 1} more`}
                        </button>
                      )}
                    </span>
                    <span className="text-right tabular-nums">{totalQty}</span>
                    <span className="flex flex-col items-start gap-1">
                      <span className={`souq-pill ${pill.cls}`}>
                        <PillIcon aria-hidden="true" />
                        {pill.label}
                      </span>
                      {sale.status === "pending" && !cancelled && (
                        <span className="souq-pill souq-pill-amber !min-h-[22px] !text-[11.5px]">Pending</span>
                      )}
                      {Boolean(sale.needsReview) && (
                        <span title={sale.reviewReason || "Manager review needed"} className="souq-pill souq-pill-red !min-h-[22px] !text-[11.5px]">Needs review</span>
                      )}
                    </span>
                    <span className="text-right font-semibold tabular-nums"><span className="mr-1 font-medium text-souq-muted">Rs</span>{total.toLocaleString()}</span>
                    {paid > 0 ? (
                      <span className="text-right tabular-nums"><span className="mr-1 font-medium text-souq-muted">Rs</span>{paid.toLocaleString()}</span>
                    ) : (
                      <span className="text-right text-souq-muted">—</span>
                    )}
                    {due > 0 ? (
                      <span className="text-right tabular-nums"><span className="mr-1 font-medium text-souq-muted">Rs</span>{due.toLocaleString()}</span>
                    ) : (
                      <span className="text-right text-souq-muted">—</span>
                    )}
                    <RowActionsMenu
                      label={`Actions for ${code}`}
                      items={[
                        { label: "View details", icon: Eye, onClick: () => setViewSaleId(saleId) },
                        {
                          label: "Edit sale",
                          icon: Pencil,
                          onClick: () => handleEditClick(sale),
                          disabled: Boolean(sale.hasActiveFulfillment),
                          hint: "Locked — this sale has a fulfillment in progress or completed. Manage it from Fulfillment instead.",
                        },
                        canReceivePayment && !cancelled && due > 0 && { label: "Receive payment", icon: CreditCard, onClick: () => navigate("/payments?new=1") },
                        { label: "View invoice", icon: Receipt, onClick: () => navigate("/invoices") },
                        { label: "Print bill", icon: Printer, onClick: () => openBillPreview(sale) },
                        { label: "Download bill", icon: Download, onClick: () => handleDownloadBillOnly(sale) },
                        canDeleteSale && {
                          label: "Delete sale",
                          icon: Trash2,
                          danger: true,
                          onClick: () => setDeleteTarget({ id: saleId, code }),
                          disabled: Boolean(sale.hasActiveFulfillment),
                          hint: "Locked — this sale has a fulfillment in progress or completed.",
                        },
                      ].filter(Boolean)}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-souq-divider px-[22px] py-2.5">
          <span className="text-[12.5px] text-souq-muted">
            {visibleSales.length > 0
              ? `Showing ${visibleSales.length} sales`
              : pagination.totalItems > 0
                ? "Nothing matches these filters"
                : "No sales yet"}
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
      <SaleViewDrawer
        saleId={viewSaleId}
        open={viewSaleId !== null}
        onClose={() => setViewSaleId(null)}
        canEdit={canEditSale}
        canReceive={canReceivePayment}
        onEdit={(id) => {
          const target = (Array.isArray(getallsales) ? getallsales : []).find((x) => String(getId(x)) === String(id));
          setViewSaleId(null);
          if (target) handleEditClick(target);
        }}
        onReceivePayment={() => navigate("/payments?new=1")}
        onViewInvoice={(sale) => navigate(sale?.invoice ? `/invoice/${sale.invoice}` : "/invoices")}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete this sale?"
        description={`This permanently deletes ${deleteTarget?.code || "this sale"} and its records. This can't be undone.`}
        confirmText="Delete sale"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const target = deleteTarget;
          setDeleteTarget(null);
          dispatch(DeleteSales(target.id));
        }}
      />
      <BarcodeScannerModal
        open={showScanner}
        onClose={() => setShowScanner(false)}
        onDetected={resolveScannedCode}
        title="Scan product to add to sale"
        helperText="Scan each item's barcode to add it to the cart, or type the code below."
        manualPlaceholder="Type product code"
      />
      <BarcodeAssignModal
        open={showAssignModal}
        onClose={() => setShowAssignModal(false)}
        code={unknownScanCode}
        products={getallproduct}
        onAssigned={handleBarcodeAssigned}
      />
    </div>
  );
}

export default Salespage;
