import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { downloadPurchaseOrderPdf } from "../lib/purchaseOrderPdf";
import { Camera, Check, Clock, CreditCard, Download, Eye, Landmark, Pencil, PackageCheck, Plus, Receipt, Search, ShoppingCart, Trash2, Truck, X } from "lucide-react";
import RowActionsMenu from "../Components/RowActionsMenu";
import ConfirmModal from "../Components/ConfirmModal";
import BarcodeScannerModal from "../Components/BarcodeScannerModal";
import BarcodeAssignModal from "../Components/BarcodeAssignModal";
import { lookupProductCodeByCode } from "../lib/barcodeApi";
import FormattedTime from "../lib/FormattedTime";
import {
  createdOrder,
  Removedorder,
  updatestatusOrder,
  gettingallOrder,
} from "../features/orderSlice";
import { gettingallproducts } from "../features/productSlice";
import NoData from "../Components/NoData";
import { gettingallSupplier } from "../features/SupplierSlice";
import useKeyboardDropdown from "../hooks/useKeyboardDropdown";
import { TableSkeleton } from "../Components/LoadingSkeletons";
import { getLocalDateInputValue, sortByDateValue } from "../lib/dateFormat";
import { validateNumberInput, validateTextInput } from "../lib/formValidation";
import {
  Button,
} from "../UI";
import TablePagination from "../UI/TablePagination";
import { usePageHeader } from "../lib/pageHeader";
import axiosInstance from "../lib/axios";
import DrawerPanel from "../Components/DrawerPanel";
import { formatDateLabel } from "../lib/dateFormat";
import { useRolePermissions } from "../hooks/useRolePermissions";

const FORM_LABEL = "mb-1.5 block text-[13px] font-medium text-souq-ink";
const FORM_FIELD =
  "min-h-[48px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]";
const PO_GRID = "grid grid-cols-[20px_132px_minmax(120px,1fr)_minmax(180px,1.3fr)_64px_128px_104px_104px_104px_44px] gap-3 px-[22px]";
const PO_CART_GRID = "grid grid-cols-[minmax(180px,1fr)_96px_120px_120px_44px] gap-3 px-[22px]";
const PO_STATUS_PILLS = {
  pending: { label: "Pending", cls: "souq-pill-amber", Icon: Clock },
  shipped: { label: "Shipped", cls: "souq-pill-blue", Icon: Truck },
  partially_received: { label: "Partly received", cls: "souq-pill-orange", Icon: PackageCheck },
  delivered: { label: "Delivered", cls: "souq-pill-green", Icon: Check },
  cancelled: { label: "Cancelled", cls: "souq-pill-gray", Icon: X },
};
const PO_KPI_STYLES = {
  teal: { hex: "#02C7B0", border: "#A9EBE3", wash: "#EAFAF8", glow: "radial-gradient(130% 85% at 0% 100%,rgba(2,199,176,.30),rgba(255,255,255,0) 62%),#FFFFFF" },
  blue: { hex: "#1998FD", border: "#B4DBFE", wash: "#EAF4FF", glow: "radial-gradient(130% 85% at 0% 100%,rgba(25,152,253,.28),rgba(255,255,255,0) 62%),#FFFFFF" },
  violet: { hex: "#7A5AF9", border: "#D0C5FD", wash: "#F2EEFF", glow: "radial-gradient(130% 85% at 0% 100%,rgba(122,90,249,.28),rgba(255,255,255,0) 62%),#FFFFFF" },
  orange: { hex: "#FE5B1E", border: "#FFC7AE", wash: "#FFF0E8", glow: "radial-gradient(130% 85% at 0% 100%,rgba(254,91,30,.26),rgba(255,255,255,0) 62%),#FFFFFF" },
};

function Orderpage() {
  const getId = (value) => value?.id ?? value?.id ?? value;
  const { getorder, isgetorder, editorder, pagination } = useSelector(
    (state) => state.order,
  );
  const { getallproduct } = useSelector((state) => state.product);
  const { getallSupplier } = useSelector((state) => state.supplier);
  const [supplier, setsupplier] = useState("");

  const { user } = useSelector((state) => state.auth);
  const dispatch = useDispatch();

  const [query, setquery] = useState("");
  const [status, setstatus] = useState("");
  const [isFormVisible, setIsFormVisible] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const locationKey = useLocation().key;
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [shipTarget, setShipTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [orderDate, setOrderDate] = useState(() => getLocalDateInputValue());
  const [orderNote, setOrderNote] = useState("");
  const [viewOrder, setViewOrder] = useState(null);
  const [paidNow, setPaidNow] = useState("");
  const [payMethod, setPayMethod] = useState("cash");
  const [viewReceipts, setViewReceipts] = useState([]);
  const [payments, setPayments] = useState([]);
  const navigate = useNavigate();
  const { hasPermission } = useRolePermissions();
  const canPay = hasPermission("payment", "write");
  const [expandedOrders, setExpandedOrders] = useState({});
  const [selectedOrder, setselectedOrder] = useState(null);
  const [showScanner, setShowScanner] = useState(false);
  const [unknownScanCode, setUnknownScanCode] = useState("");
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [codeQuery, setCodeQuery] = useState("");
  const [debouncedCodeQuery, setDebouncedCodeQuery] = useState("");
  const [showCodeOptions, setShowCodeOptions] = useState(false);
  const [cartItems, setCartItems] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const PAGE_SIZE = 1000;
  const [currentPage, setCurrentPage] = useState(1);
  const [timestampSort, setTimestampSort] = useState("asc");

  const isLockedOrder = (order) => {
    const status = String(order?.status || "")
      .trim()
      .toLowerCase();
    return status === "shipped" || status === "delivered";
  };

  const matchesOrderSearch = (order, searchText) => {
    if (!searchText) return true;

    const normalized = searchText.toLowerCase();
    const haystacks = [
      order?.status,
      order?.id,
      order?.vendor?.name,
      order?.user?.name,
      order?.supplier,
      ...(Array.isArray(order?.products)
        ? order.products.flatMap((item) => [
            item?.product?.name,
            item?.product?.description,
            item?.product?.company,
            item?.product?.brand,
            item?.productCode?.code,
            item?.productCode?.variantName,
          ])
        : []),
    ];

    return haystacks.some((value) =>
      String(value || "")
        .toLowerCase()
        .includes(normalized),
    );
  };

  useEffect(() => {
    // dispatch(gettingallOrder());
    dispatch(gettingallproducts());
    dispatch(gettingallSupplier());
  }, [dispatch, user]);

  useEffect(() => {
    //   dispatch(gettingallOrder());
    // }, [dispatch, editorder]);
    dispatch(
      gettingallOrder({
        page: currentPage,
        pageSize: PAGE_SIZE,
        sortDir: timestampSort,
      }),
    );
  }, [dispatch, editorder, currentPage, timestampSort]);

  // Vendor payments, to work out how much of each order is already paid.
  useEffect(() => {
    let cancelled = false;
    axiosInstance
      .get("/payment")
      .then((res) => {
        if (!cancelled) setPayments(res.data.payments || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [getorder]);

  // Goods receipts booked against the order being viewed.
  useEffect(() => {
    if (!viewOrder) {
      setViewReceipts([]);
      return undefined;
    }
    let cancelled = false;
    axiosInstance
      .get("/receiving")
      .then((res) => {
        if (cancelled) return;
        const all = res.data.receipts || [];
        setViewReceipts(all.filter((r) => String(r.order_id) === String(getId(viewOrder))));
      })
      .catch(() => {
        if (!cancelled) setViewReceipts([]);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewOrder]);

  useEffect(() => {
    setCurrentPage(1);
  }, [query]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedCodeQuery(codeQuery.trim());
    }, 300);
    return () => clearTimeout(timeout);
  }, [codeQuery]);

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
          name: product.name,
          description: product.description,
          company: product.company || product.brand || "",
          unitPrice: Number(
            product.purchasePrice ??
              product.pricing?.currentPurchasePrice ??
              code.purchasePrice ??
              0,
          ),
        });
      });
    });
    return results.slice(0, 20);
  }, [debouncedCodeQuery, getallproduct]);

  const buildCartItemsFromOrder = (order) => {
    const list =
      Array.isArray(order?.products) && order.products.length
        ? order.products
        : order?.Product
          ? [order.Product]
          : [];

    return list.map((item) => {
      const productId = getId(item.product) || item.product;
      const codeId = getId(item.productCode) || item.productCode;
      const productRecord = getallproduct.find((p) => getId(p) === productId);
      const codeRecord = productRecord?.productCodes?.find(
        (code) => getId(code) === codeId,
      );
      const resolvedUnitPrice = Number(
        item.price ??
          productRecord?.purchasePrice ??
          productRecord?.pricing?.currentPurchasePrice ??
          codeRecord?.purchasePrice ??
          0,
      );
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
        quantity: Number(item.quantity || 0),
        unitPrice: resolvedUnitPrice,
      };
    });
  };

  const handleEditSubmit = (event) => {
    event.preventDefault();

    if (!selectedOrder) return;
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

    const statusCheck = validateTextInput(status, "Status", {
      required: true,
      maxLength: 40,
    });
    if (!statusCheck.ok) {
      toast.error(statusCheck.message);
      return;
    }

    const supplierCheck = validateTextInput(supplier, "Vendor", {
      required: false,
      maxLength: 80,
      allowEmpty: true,
    });
    if (!supplierCheck.ok) {
      toast.error(supplierCheck.message);
      return;
    }

    const resolvedProducts = cartItems.map((item) => {
      const productRecord = getallproduct.find(
        (p) => getId(p) === item.productId,
      );
      const codeRecord = productRecord?.productCodes?.find(
        (code) => getId(code) === item.codeId,
      );
      const resolvedUnitPrice = Number(
        item.unitPrice ??
          productRecord?.purchasePrice ??
          productRecord?.pricing?.currentPurchasePrice ??
          codeRecord?.purchasePrice ??
          0,
      );
      return {
        product: item.productId,
        productCode: item.codeId,
        quantity: validateNumberInput(item.quantity, "Quantity", {
          min: 1,
          allowZero: false,
          integer: true,
        }).value,
        price: resolvedUnitPrice,
      };
    });

    const totalAmount = resolvedProducts.reduce(
      (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0),
      0,
    );

    const updatedData = {
      user: user?.id || " ",
      status: statusCheck.value,
      supplier: supplierCheck.value || undefined,
      Product: resolvedProducts[0],
      products: resolvedProducts,
      totalAmount,
    };

    setIsSubmitting(true);
    dispatch(updatestatusOrder({ OrderId: getId(selectedOrder), updatedData }))
      .unwrap()
      .then(() => {
        toast.success("Order updated successfully");
        closeForm();
      })
      .catch((error) => {
        // handleOrderError(error);
      })
      .finally(() => setIsSubmitting(false));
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
      return [...prev, { ...item, quantity: 1 }];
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
        name: matchedProduct.name,
        description: matchedProduct.description,
        company: matchedProduct.company || matchedProduct.brand || "",
        unitPrice: Number(
          matchedProduct.purchasePrice ??
            matchedProduct.pricing?.currentPurchasePrice ??
            matchedCode.purchasePrice ??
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
          name: data.product.name,
          description: data.product.description,
          company: data.product.company || data.product.brand || "",
          unitPrice: Number(data.product.purchasePrice ?? 0),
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
      name: product.name,
      description: product.description,
      company: product.company || product.brand || "",
      unitPrice: Number(
        product.purchasePrice ?? product.pricing?.currentPurchasePrice ?? 0,
      ),
    });
    setShowAssignModal(false);
    setUnknownScanCode("");
    setShowScanner(true);
  };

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

  const updateCartQuantity = (codeId, value) => {
    setCartItems((prev) =>
      prev.map((item) =>
        item.codeId === codeId ? { ...item, quantity: value } : item,
      ),
    );
  };

  const updateCartPrice = (codeId, value) => {
    setCartItems((prev) =>
      prev.map((item) =>
        item.codeId === codeId ? { ...item, unitPrice: value } : item,
      ),
    );
  };

  const cartTotal = cartItems.reduce(
    (sum, item) => sum + Number(item.quantity || 0) * Number(item.unitPrice || 0),
    0,
  );
  const paidNowValue = Math.max(Number(paidNow || 0), 0);
  const dueToVendor = Math.max(cartTotal - paidNowValue, 0);

  const removeFromCart = (codeId) => {
    setCartItems((prev) => prev.filter((item) => item.codeId !== codeId));
  };

  const submitOrder = async (event) => {
    event.preventDefault();
    console.log("🚀 ~ submitOrder ~ called:");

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

    const statusCheck = validateTextInput(status, "Status", {
      required: true,
      maxLength: 40,
    });
    if (!statusCheck.ok) {
      toast.error(statusCheck.message);
      return;
    }

    const supplierCheck = validateTextInput(supplier, "Vendor", {
      required: false,
      maxLength: 80,
      allowEmpty: true,
    });
    if (!supplierCheck.ok) {
      toast.error(supplierCheck.message);
      return;
    }

    if (paidNowValue > 0) {
      if (!supplierCheck.value) {
        toast.error("Choose a vendor to record a payment");
        return;
      }
      if (paidNowValue > cartTotal) {
        toast.error("Paid now is more than the order total");
        return;
      }
    }

    try {
      const orderData = {
        user: user?.id || "",
        status: statusCheck.value,
        supplier: supplierCheck.value || undefined,
        vendor: supplierCheck.value || undefined,
        ...(orderDate ? { orderDate } : {}),
        ...(orderNote.trim() ? { note: orderNote.trim() } : {}),
        products: cartItems.map((item) => ({
          product: item.productId,
          productCode: item.codeId,
          quantity: validateNumberInput(item.quantity, "Quantity", {
            min: 1,
            allowZero: false,
            integer: true,
          }).value,
          price: Number(item.unitPrice || 0),
        })),
      };

      setIsSubmitting(true);
      const created = await dispatch(createdOrder(orderData)).unwrap();

      // Optional payment made together with the order, booked against its bill.
      let paymentNote = "";
      if (paidNowValue > 0) {
        const invoiceId = created?.order?.invoice;
        if (created?.offlinePending || !invoiceId) {
          paymentNote = " The payment was not recorded. Add it from Payments.";
        } else {
          try {
            await axiosInstance.post("/payment", {
              type: "paid",
              partyType: "vendor",
              vendor: Number(supplierCheck.value),
              invoice: invoiceId,
              amount: paidNowValue,
              method: payMethod,
              paidAt: new Date().toISOString(),
            });
          } catch {
            paymentNote = " The payment could not be saved. Add it from Payments.";
          }
        }
      }

      toast.success("Order created successfully." + paymentNote);

      closeForm();

      dispatch(gettingallOrder()); // REFRESH LIST
    } catch (error) {
      // handleOrderError(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForm = () => {
    setPaidNow("");
    setPayMethod("cash");
    setstatus("pending");
    setOrderDate(getLocalDateInputValue());
    setOrderNote("");
    setsupplier("");
    setselectedOrder(null);
    setCartItems([]);
    setCodeQuery("");
    setShowCodeOptions(false);
  };

  // The top bar shows the back button, title and subtitle while the form is open.
  usePageHeader(
    isFormVisible
      ? { title: selectedOrder ? "Update purchase order" : "Create purchase order", subtitle: "Buy stock from a vendor", onBack: () => closeForm() }
      : null,
  );

  const closeForm = () => {
    setIsFormVisible(false);
    setSearchParams({}, { replace: true });
    resetForm();
  };

  const openForm = (order = null) => {
    if (!order) setSearchParams({ new: "1" }, { replace: true });
    if (!order) {
      setselectedOrder(null);
      setstatus("pending");
      setPaidNow("");
      setPayMethod("cash");
      setsupplier("");
      setCartItems([]);
      setCodeQuery("");
      setShowCodeOptions(false);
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

  const handleEditClick = (order) => {
    if (isLockedOrder(order)) {
      toast.error("Shipped or delivered purchase orders cannot be updated");
      return;
    }
    setselectedOrder(order);
    setsupplier(order.supplier || "");
    setCartItems(buildCartItemsFromOrder(order));
    setCodeQuery("");
    setShowCodeOptions(false);
    setstatus(order.status || "");
    openForm(order);
  };

  const handleRemove = async (OrderId) => {
    const targetOrder = (Array.isArray(displayOrder) ? displayOrder : []).find(
      (order) => String(getId(order)) === String(OrderId),
    );
    if (isLockedOrder(targetOrder)) {
      toast.error("Shipped or delivered purchase orders cannot be deleted");
      return;
    }
    dispatch(Removedorder(OrderId))
      .unwrap()
      .then(() => {
        toast.success("Order removed successfully");
      })
      .catch((error) => {
        toast.error(error || "Failed to remove Order");
      });
  };

  const normalizedQuery = query.trim().toLowerCase();
  const displayOrder = useMemo(() => {
    const source = Array.isArray(getorder) ? getorder : [];
    if (!normalizedQuery) return source;
    return source.filter((order) => matchesOrderSearch(order, normalizedQuery));
  }, [getorder, normalizedQuery]);
  const sortedOrder = useMemo(
    () =>
      sortByDateValue(
        displayOrder || [],
        (order) => order.createdAt,
        timestampSort,
      ),
    [displayOrder, timestampSort],
  );
  const isTableLoading = isgetorder;

  // Paid per order: a payment tied to the order's invoice counts for that
  // order; payments to a vendor with no invoice are applied to that vendor's
  // oldest unpaid orders first.
  const paymentInfoByOrderId = useMemo(() => {
    const orders = Array.isArray(getorder) ? getorder : [];
    const invoicePaid = new Map();
    const vendorPool = new Map();
    (Array.isArray(payments) ? payments : []).forEach((payment) => {
      if (payment?.partyType !== "vendor" || String(payment?.type).toLowerCase() !== "paid") return;
      const amount = Number(payment.amount) || 0;
      if (!amount) return;
      const invoiceId = getId(payment.invoice);
      if (invoiceId) {
        invoicePaid.set(String(invoiceId), (invoicePaid.get(String(invoiceId)) || 0) + amount);
        return;
      }
      const vendorId = String(getId(payment.vendor) || "");
      if (vendorId) vendorPool.set(vendorId, (vendorPool.get(vendorId) || 0) + amount);
    });

    const results = new Map();
    [...orders]
      .sort((a, b) => new Date(a?.createdAt || 0) - new Date(b?.createdAt || 0))
      .forEach((order) => {
        const total = Number(order?.totalAmount) || 0;
        const invoiceId = getId(order?.invoice);
        let paid = Math.min(invoiceId ? invoicePaid.get(String(invoiceId)) || 0 : 0, total);
        const vendorId = String(getId(order?.vendor) || order?.supplier || "");
        const pool = vendorPool.get(vendorId) || 0;
        if (total - paid > 0 && pool > 0) {
          const applied = Math.min(pool, total - paid);
          paid += applied;
          vendorPool.set(vendorId, pool - applied);
        }
        results.set(String(getId(order)), { paid, due: Math.max(total - paid, 0) });
      });
    return results;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getorder, payments]);

  const orderKpis = [
    { label: "Total orders", hint: "All orders", value: pagination.totalItems ?? sortedOrder.length, accent: "teal", Icon: ShoppingCart },
    { label: "Order value", hint: "On this page", value: sortedOrder.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0), money: true, accent: "blue", Icon: Receipt },
    { label: "Awaiting delivery", hint: "On this page", value: sortedOrder.filter((o) => o.status !== "delivered" && o.status !== "cancelled").length, accent: "violet", Icon: Truck },
    { label: "Due to vendors", hint: "On this page", value: sortedOrder.filter((o) => o.status !== "cancelled").reduce((sum, o) => sum + (paymentInfoByOrderId.get(String(getId(o)))?.due ?? Number(o.totalAmount || 0)), 0), money: true, accent: "orange", Icon: Landmark },
  ];
  const vendorName = (order) =>
    order.vendor?.name ||
    getallSupplier?.find((s) => String(getId(s)) === String(order.supplier))?.name ||
    "";

  return (
    <div className="min-h-[92vh] bg-souq-page p-4 sm:p-5">
      {isFormVisible ? (
        <form
          onSubmit={selectedOrder ? handleEditSubmit : submitOrder}
          className="flex flex-col gap-[15px]"
        >
          <section className="souq-card">
            <div className="-mx-[22px] -mt-0.5 mb-[18px] border-b border-souq-divider px-[22px] pb-3.5">
              <h2 className="text-base font-semibold leading-[22px]">Order details</h2>
              <p className="mt-[3px] text-[12.5px] text-souq-muted">Who you are buying from and the order status</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="po-vendor" className={FORM_LABEL}>Vendor <span className="font-normal text-souq-muted">(optional)</span></label>
                <select id="po-vendor" className={FORM_FIELD} value={supplier} onChange={(e) => setsupplier(e.target.value)}>
                  <option value="">No vendor, stock only</option>
                  {getallSupplier?.map((s) => (
                    <option key={getId(s)} value={getId(s)}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="po-status" className={FORM_LABEL}>Status</label>
                <select id="po-status" className={FORM_FIELD} value={status} onChange={(e) => setstatus(e.target.value)}>
                  <option value="">Select status</option>
                  <option value="pending">Pending</option>
                  <option value="shipped">Shipped</option>
                  <option value="delivered">Delivered</option>
                </select>
              </div>
              {!selectedOrder && (
                <>
                  <div>
                    <label htmlFor="po-date" className={FORM_LABEL}>Order date</label>
                    <input id="po-date" type="date" className={FORM_FIELD} value={orderDate} onChange={(e) => setOrderDate(e.target.value)} />
                  </div>
                  <div>
                    <label htmlFor="po-note" className={FORM_LABEL}>Note</label>
                    <input id="po-note" type="text" maxLength={2000} className={FORM_FIELD} value={orderNote} onChange={(e) => setOrderNote(e.target.value)} placeholder="Optional" />
                  </div>
                </>
              )}
            </div>
          </section>

          <section className="souq-card">
            <div className="-mx-[22px] -mt-0.5 mb-[18px] flex items-start justify-between gap-3 border-b border-souq-divider px-[22px] pb-3.5">
              <div>
                <h2 className="text-base font-semibold leading-[22px]">Products</h2>
                <p className="mt-[3px] text-[12.5px] text-souq-muted">Add the items you want to buy. Search or scan a code.</p>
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
              <label htmlFor="po-code" className="sr-only">Product code</label>
              <div className="flex min-h-[48px] items-center gap-2.5 rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9]">
                <Search size={18} className="shrink-0 text-souq-muted" aria-hidden="true" />
                <input
                  id="po-code"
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
                      className={`flex min-h-[48px] w-full items-center gap-2 rounded-xl px-3 py-1.5 text-left hover:bg-souq-control ${codeActiveIndex === idx ? "bg-souq-control" : ""}`}
                    >
                      <span className="souq-code">{option.code}</span>
                      <span className="truncate text-sm font-semibold text-souq-ink">{option.name}</span>
                      {option.company && <span className="truncate text-xs text-souq-muted">{option.company}</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {cartItems.length === 0 ? (
              <p className="mt-4 rounded-2xl bg-souq-subtle px-4 py-6 text-center text-[13px] text-souq-muted">No items added yet.</p>
            ) : (
              <div className="-mx-[22px] mt-4 overflow-x-auto">
                <div className="min-w-[700px]">
                  <div className={`${PO_CART_GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase tracking-[0.06em] text-souq-muted`}>
                    <span>Product</span><span>Qty</span><span>Unit price</span><span className="text-right">Line total</span><span className="sr-only">Remove</span>
                  </div>
                  {cartItems.map((item) => (
                    <div key={item.codeId} className={`${PO_CART_GRID} items-center border-t border-souq-divider py-3 text-[13.5px]`}>
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="souq-code">{item.code}</span>
                          <span className="truncate font-semibold">{item.name}</span>
                        </span>
                        {item.company ? <span className="mt-1 block text-[12.5px] text-souq-muted">{item.company}</span> : null}
                      </span>
                      <input
                        type="number"
                        aria-label={`Quantity for ${item.name}`}
                        value={item.quantity}
                        onChange={(e) => updateCartQuantity(item.codeId, e.target.value)}
                        className={`${FORM_FIELD} !min-h-[44px] text-center`}
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        aria-label={`Unit price for ${item.name}`}
                        value={item.unitPrice ?? ""}
                        onChange={(e) => updateCartPrice(item.codeId, e.target.value)}
                        className={`${FORM_FIELD} !min-h-[44px] text-center`}
                      />
                      <span className="text-right font-semibold tabular-nums">
                        Rs {(Number(item.quantity || 0) * Number(item.unitPrice || 0)).toLocaleString()}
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
                  ))}
                </div>
              </div>
            )}
            {cartItems.length > 0 && (
              <div className="ml-auto mt-4 flex max-w-[300px] justify-between gap-6 border-t border-souq-line pt-3 text-sm">
                <span className="font-semibold">Order total</span>
                <b className="tabular-nums">Rs {cartTotal.toLocaleString()}</b>
              </div>
            )}
          </section>

          {!selectedOrder && (
            <section className="souq-card">
              <div className="-mx-[22px] -mt-0.5 mb-[18px] border-b border-souq-divider px-[22px] pb-3.5">
                <h2 className="text-base font-semibold leading-[22px]">
                  Payment <span className="font-normal text-souq-muted">(Optional)</span>
                </h2>
                <p className="mt-[3px] text-[12.5px] text-souq-muted">Did you pay the vendor already? Leave at 0 to pay later.</p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label htmlFor="po-paid" className={FORM_LABEL}>Paid now (Rs)</label>
                  <div className="flex min-h-[48px] items-center rounded-xl border border-souq-line bg-white pl-3.5 pr-1.5 focus-within:border-souq-teal focus-within:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]">
                    <span className="mr-2 text-sm font-medium text-souq-muted">Rs</span>
                    <input id="po-paid" type="number" min="0" step="0.01" placeholder="0" value={paidNow} onChange={(e) => setPaidNow(e.target.value)} className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none focus:ring-0" />
                    <button type="button" onClick={() => setPaidNow(String(cartTotal || ""))} disabled={!cartTotal} className="rounded-lg bg-souq-control px-3 py-1.5 text-[12.5px] font-semibold text-souq-ink hover:bg-souq-hover disabled:opacity-50">
                      Pay full
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="po-method" className={FORM_LABEL}>Payment method</label>
                  <select id="po-method" className={FORM_FIELD} value={payMethod} onChange={(e) => setPayMethod(e.target.value)} disabled={paidNowValue <= 0}>
                    <option value="cash">Cash</option>
                    <option value="banktransfer">Bank transfer</option>
                  </select>
                </div>
              </div>
              {paidNowValue > 0 && !supplier && (
                <p className="mt-2.5 text-xs text-[#C0243B]">Choose a vendor above to record this payment.</p>
              )}
              <dl className="ml-auto mt-5 grid max-w-[360px] gap-2 text-sm">
                <div className="flex justify-between gap-6"><dt className="text-souq-muted">Order total</dt><dd className="font-semibold tabular-nums">Rs {cartTotal.toLocaleString()}</dd></div>
                <div className="flex justify-between gap-6"><dt className="text-souq-muted">Paid now</dt><dd className="font-semibold tabular-nums">Rs {Math.min(paidNowValue, cartTotal).toLocaleString()}</dd></div>
                <div className="flex justify-between gap-6 border-t border-souq-line pt-2"><dt className="font-semibold">Due to vendor</dt><dd className="font-bold tabular-nums text-souq-orange-ink">Rs {dueToVendor.toLocaleString()}</dd></div>
              </dl>
              <p className="mt-2 text-right text-xs text-souq-muted">More payments can be added later from the order's actions menu.</p>
            </section>
          )}

          <div className="souq-card flex flex-wrap items-center justify-end gap-3 !px-[22px] !py-3.5">
            <button type="button" onClick={closeForm} className="min-h-[48px] rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">
              Cancel
            </button>
            <Button type="submit" loading={isSubmitting} loadingText={selectedOrder ? "Updating..." : "Creating..."} variant="primary" size="lg">
              <Check size={16} aria-hidden="true" />
              {selectedOrder ? "Update order" : "Create order"}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <section aria-label="Order totals" className="mb-[15px] grid grid-cols-1 gap-gutter sm:grid-cols-2 xl:grid-cols-4">
            {orderKpis.map(({ label, hint, value, money, accent, Icon }) => {
              const style = PO_KPI_STYLES[accent];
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
                  <div className="text-[12.5px] text-souq-muted">{hint}</div>
                </div>
              );
            })}
          </section>

          <section aria-label="Filters" className="souq-card mb-[15px] flex flex-wrap items-center gap-2.5 !px-3.5 !py-2.5">
            <label className="flex min-h-[48px] min-w-[220px] flex-[2_1_320px] items-center gap-2.5 rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9]">
              <Search size={18} className="shrink-0 text-souq-muted" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setquery(e.target.value)}
                maxLength={120}
                aria-label="Search orders"
                placeholder="Search by product, code or status"
                className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0"
              />
            </label>
          </section>

          <section aria-label="Purchase orders" className="souq-card !px-0 !pb-0">
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 px-[22px]">
              <div>
                <h2 className="text-base font-semibold leading-[22px] text-souq-ink">All orders</h2>
                <p className="mt-[3px] text-[12.5px] text-souq-muted">
                  {sortedOrder.length} shown · {pagination.totalItems ?? sortedOrder.length} total ·{" "}
                  <button
                    type="button"
                    onClick={() => setTimestampSort((prev) => (prev === "asc" ? "desc" : "asc"))}
                    className="font-semibold text-souq-blue-ink hover:underline"
                    aria-label="Toggle date order"
                  >
                    {timestampSort === "asc" ? "oldest first" : "newest first"}
                  </button>
                </p>
              </div>
              <button
                type="button"
                onClick={() => openForm()}
                className="flex min-h-[46px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink"
              >
                <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
                Create order
              </button>
            </div>

            {isTableLoading ? (
              <div className="border-t border-souq-divider p-4"><TableSkeleton rows={6} showFilters={false} /></div>
            ) : sortedOrder.length > 0 ? (
              <div className="overflow-x-auto">
                <div className="min-w-[1060px]">
                  <div className={`${PO_GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-souq-muted`}>
                    <span className="block h-5 w-5 rounded-md border-[1.5px] border-[#D5DAE0] bg-white" aria-hidden="true" />
                    <span>Order</span>
                    <span>Vendor</span>
                    <span>Product</span>
                    <span className="text-right">Qty</span>
                    <span>Status</span>
                    <span className="text-right">Total</span>
                    <span className="text-right">Paid</span>
                    <span className="text-right">Due</span>
                    <span className="sr-only">Actions</span>
                  </div>
                  {sortedOrder.map((order, index) => {
                    const orderId = String(getId(order) || index);
                    const products = Array.isArray(order.products) ? order.products : [];
                    const expanded = Boolean(expandedOrders[orderId]);
                    const shown = expanded ? products : products.slice(0, 1);
                    const qty = products.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
                    const pill = PO_STATUS_PILLS[order.status] || PO_STATUS_PILLS.pending;
                    const PillIcon = pill.Icon;
                    const locked = isLockedOrder(order);
                    const code = `PO-${getId(order)}`;
                    const vendor = vendorName(order);
                    const payInfo = paymentInfoByOrderId.get(String(getId(order)));
                    const paidAmount = payInfo?.paid ?? 0;
                    const dueAmount = order.status === "cancelled" ? 0 : (payInfo?.due ?? Number(order?.totalAmount || 0));
                    return (
                      <div
                        key={orderId}
                        onClick={(e) => {
                          if (e.target.closest("button, a, input, select")) return;
                          setViewOrder(order);
                        }}
                        className={`${PO_GRID} cursor-pointer items-center border-t border-souq-divider py-3 text-[13.5px] text-souq-ink hover:bg-souq-hover`}
                      >
                        <span className="block h-5 w-5 rounded-md border-[1.5px] border-[#D5DAE0] bg-white" aria-hidden="true" />
                        <span className="min-w-0">
                          <span className="souq-code">{code}</span>
                          <span className="mt-1 block text-[12px] text-souq-muted"><FormattedTime timestamp={order.createdAt} /></span>
                        </span>
                        <span className="min-w-0 font-semibold">{vendor || <span className="font-normal text-souq-muted">Stock only</span>}</span>
                        <span className="min-w-0">
                          {shown.map((item) => (
                            <span key={getId(item.productCode) || getId(item)} className="mb-1.5 block last:mb-0">
                              <span className="mb-1 block"><span className="souq-code">{item.productCode?.code || item.product?.name || "—"}</span></span>
                              <span className="block leading-[18px]">{item.product?.name || "N/A"}</span>
                            </span>
                          ))}
                          {products.length > 1 && (
                            <button
                              type="button"
                              aria-expanded={expanded}
                              aria-label={expanded ? `Show fewer products in ${code}` : `See all products in ${code}`}
                              onClick={() => setExpandedOrders((prev) => ({ ...prev, [orderId]: !prev[orderId] }))}
                              className="mt-[3px] text-[12.5px] font-semibold text-souq-blue-ink hover:underline"
                            >
                              {expanded ? "Show less" : `+${products.length - 1} more`}
                            </button>
                          )}
                        </span>
                        <span className="text-right tabular-nums">
                          {qty}
                          {Number(order.receivedQuantity) > 0 && (
                            <span className="block text-[11.5px] text-souq-muted">{Number(order.receivedQuantity)} received</span>
                          )}
                        </span>
                        <span><span className={`souq-pill ${pill.cls}`}><PillIcon aria-hidden="true" />{pill.label}</span></span>
                        <span className="text-right font-semibold tabular-nums"><span className="mr-1 font-medium text-souq-muted">Rs</span>{Number(order?.totalAmount || 0).toLocaleString()}</span>
                        {paidAmount > 0 ? (
                          <span className="text-right tabular-nums"><span className="mr-1 font-medium text-souq-muted">Rs</span>{paidAmount.toLocaleString()}</span>
                        ) : (
                          <span className="text-right text-souq-muted">—</span>
                        )}
                        {dueAmount > 0 ? (
                          <span className="text-right tabular-nums"><span className="mr-1 font-medium text-souq-muted">Rs</span>{dueAmount.toLocaleString()}</span>
                        ) : (
                          <span className="text-right text-souq-muted">—</span>
                        )}
                        <RowActionsMenu
                          label={`Actions for ${code}`}
                          items={[
                            { label: "View details", icon: Eye, onClick: () => setViewOrder(order) },
                            { label: "Edit order", icon: Pencil, onClick: () => handleEditClick(order), disabled: locked || order.status === "cancelled", hint: "Shipped, delivered or cancelled orders can't be edited" },
                            order.status === "pending" && { label: "Mark as shipped", icon: Truck, onClick: () => setShipTarget({ id: getId(order), code }) },
                            order.status === "pending" && { label: "Cancel order", icon: X, danger: true, onClick: () => setCancelTarget({ id: getId(order), code }) },
                            order.status !== "delivered" && order.status !== "cancelled" && { label: "Receive items", icon: PackageCheck, onClick: () => navigate("/warehouse/receiving") },
                            canPay && dueAmount > 0 && { label: "Add payment", icon: CreditCard, onClick: () => navigate("/payments?new=1") },
                            { label: "Delete order", icon: Trash2, danger: true, onClick: () => setDeleteTarget({ id: getId(order), code }), disabled: locked, hint: "Shipped or delivered orders can't be deleted" },
                          ].filter(Boolean)}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="border-t border-souq-divider p-10 text-center">
                <NoData title="No Orders Found" description="Try adjusting filters or add a new order to get started." />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-souq-divider px-[22px] py-2.5">
              <span className="text-[12.5px] text-souq-muted">
                {sortedOrder.length > 0
                  ? `Showing ${sortedOrder.length} orders`
                  : pagination.totalItems > 0
                    ? "Nothing matches these filters"
                    : "No orders yet"}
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
        </>
      )}

      {viewOrder && (() => {
        const order = viewOrder;
        const orderId = String(getId(order));
        const pill = PO_STATUS_PILLS[order.status] || PO_STATUS_PILLS.pending;
        const PillIcon = pill.Icon;
        const total = Number(order.totalAmount || 0);
        const info = paymentInfoByOrderId.get(orderId);
        const paid = info?.paid ?? 0;
        const due = info?.due ?? total;
        const items = Array.isArray(order.products) ? order.products : [];
        const orderPayments = (Array.isArray(payments) ? payments : []).filter(
          (p) => p?.partyType === "vendor" && String(p?.type).toLowerCase() === "paid" && order.invoice && String(getId(p.invoice)) === String(getId(order.invoice)),
        );
        const money = (n) => "Rs " + Number(n || 0).toLocaleString();
        const row = (label, value) => (
          <div className="flex items-center justify-between gap-4 py-1.5 text-[13.5px]">
            <span className="text-souq-muted">{label}</span>
            <span className="text-right font-semibold text-souq-ink">{value}</span>
          </div>
        );
        return (
          <DrawerPanel
            open
            title={"PO-" + orderId}
            subtitle={[vendorName(order), formatDateLabel(order.createdAt)].filter(Boolean).join(" · ")}
            onClose={() => setViewOrder(null)}
            showMinimize={false}
            widthClass="w-full sm:w-[460px]"
            bodyClassName="flex flex-col"
          >
            <div className="flex-1 overflow-y-auto p-6">
              {row("Status", <span className={"souq-pill " + pill.cls}><PillIcon aria-hidden="true" />{pill.label}</span>)}
              {row("Vendor", vendorName(order) || "Stock only")}
              {order.vendor?.phone ? row("Phone", order.vendor.phone) : null}
              {order.orderDate ? row("Order date", formatDateLabel(order.orderDate)) : null}
              {Number(order.receivedQuantity) > 0 ? row("Received", Number(order.receivedQuantity).toLocaleString() + " of " + Number(order.orderedQuantity || 0).toLocaleString()) : null}
              {order.note ? row("Note", order.note) : null}
              {order.invoiceNumber ? row("Bill", <span className="souq-code">{order.invoiceNumber}</span>) : null}

              <div className="souq-overline mb-2 mt-5">Items</div>
              <div className="overflow-x-auto rounded-xl border border-souq-line">
                <div className="min-w-[380px]">
                  <div className="grid grid-cols-[1fr_70px_90px_100px] gap-2 bg-souq-subtle px-3 py-2 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-souq-muted">
                    <span>Product</span><span className="text-right">Ordered</span><span className="text-right">Price</span><span className="text-right">Amount</span>
                  </div>
                  {items.map((item, i) => (
                    <div key={i} className="grid grid-cols-[1fr_70px_90px_100px] gap-2 border-t border-souq-divider px-3 py-2.5 text-[13px]">
                      <span className="min-w-0">
                        <span className="block font-medium">{item.product?.name || "N/A"}</span>
                        {item.productCode?.code && <span className="souq-code mt-0.5 inline-block">{item.productCode.code}</span>}
                      </span>
                      <span className="text-right tabular-nums">{Number(item.quantity || 0).toLocaleString()}</span>
                      <span className="text-right tabular-nums">{money(item.price)}</span>
                      <span className="text-right font-semibold tabular-nums">{money(Number(item.quantity || 0) * Number(item.price || 0))}</span>
                    </div>
                  ))}
                </div>
              </div>

              <dl className="ml-auto mt-4 max-w-[300px] text-sm">
                <div className="flex justify-between py-1"><dt className="text-souq-muted">Total</dt><dd className="font-bold tabular-nums">{money(total)}</dd></div>
                <div className="flex justify-between py-1"><dt className="text-souq-muted">Paid</dt><dd className="tabular-nums">{money(paid)}</dd></div>
                <div className="flex justify-between border-t border-souq-line py-1.5"><dt className="font-semibold">Due</dt><dd className="font-bold tabular-nums text-souq-orange-ink">{money(due)}</dd></div>
              </dl>

              <div className="souq-overline mb-2 mt-5">Payment history</div>
              {orderPayments.length === 0 ? (
                <p className="text-[13px] text-souq-muted">
                  {paid > 0 ? "Paid from the vendor's general payments (not tied to this bill)." : "No payment recorded yet."}
                </p>
              ) : (
                <div className="overflow-hidden rounded-xl border border-souq-line">
                  {orderPayments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-3 border-t border-souq-divider px-3 py-2.5 text-[13px] first:border-t-0">
                      <span>
                        <span className="block font-medium">{formatDateLabel(p.paidAt || p.createdAt)}</span>
                        <span className="block text-xs capitalize text-souq-muted">{String(p.method || "").replace("banktransfer", "bank transfer")}</span>
                      </span>
                      <span className="font-semibold tabular-nums">{money(p.amount)}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="souq-overline mb-2 mt-5">Receivings</div>
              {viewReceipts.length === 0 ? (
                <p className="text-[13px] text-souq-muted">Nothing received yet.</p>
              ) : (
                <ul className="space-y-1.5">
                  {viewReceipts.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-2 text-[13px]">
                      <span className="souq-code">{r.receipt_no}</span>
                      <span className="text-souq-muted">· {formatDateLabel(r.createdAt)} · {r.warehouseName}</span>
                      <span className="souq-pill souq-pill-gray !min-h-[22px] !text-[11.5px] capitalize">{String(r.status || "").toLowerCase()}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-6 flex flex-wrap gap-2">
                {canPay && due > 0 && (
                  <button type="button" onClick={() => navigate("/payments?new=1")} className="flex min-h-[46px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand hover:brightness-95">
                    <CreditCard size={16} aria-hidden="true" /> Add payment
                  </button>
                )}
                {order.status !== "delivered" && order.status !== "cancelled" && (
                  <button type="button" onClick={() => navigate("/warehouse/receiving")} className="flex min-h-[46px] items-center gap-2 rounded-xl border border-souq-line bg-white px-5 text-sm font-semibold text-souq-ink hover:border-souq-blue">
                    <PackageCheck size={16} aria-hidden="true" /> Receive items
                  </button>
                )}
              </div>
            </div>
            <div className="flex gap-3 border-t border-souq-divider p-4">
              <button
                type="button"
                onClick={() =>
                  downloadPurchaseOrderPdf({
                    order,
                    company: user,
                    vendorName: vendorName(order),
                    paymentInfo: order.status === "cancelled" ? undefined : { paid, due },
                  })
                }
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-souq-line bg-white text-sm font-semibold text-souq-ink hover:border-souq-blue"
              >
                <Download size={16} aria-hidden="true" /> Download PDF
              </button>
              <button type="button" onClick={() => setViewOrder(null)} className="min-h-[48px] flex-1 rounded-xl border border-souq-line bg-white text-sm font-semibold text-souq-ink hover:bg-souq-control">
                Close
              </button>
            </div>
          </DrawerPanel>
        );
      })()}

      <ConfirmModal
        open={Boolean(shipTarget)}
        title="Mark as shipped?"
        description={`${shipTarget?.code || "This order"} will be marked as shipped. Shipped orders can no longer be edited or deleted.`}
        confirmText="Mark as shipped"
        onCancel={() => setShipTarget(null)}
        onConfirm={() => {
          const target = shipTarget;
          setShipTarget(null);
          dispatch(updatestatusOrder({ OrderId: target.id, updatedData: { status: "shipped" } }))
            .unwrap()
            .then(() => toast.success("Order marked as shipped"))
            .catch((error) => toast.error(typeof error === "string" ? error : "Could not update the order"));
        }}
      />
      <ConfirmModal
        open={Boolean(cancelTarget)}
        title="Cancel this order?"
        description={`${cancelTarget?.code || "This order"} will be marked as cancelled and can't be received or changed afterwards.`}
        confirmText="Cancel order"
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => {
          const target = cancelTarget;
          setCancelTarget(null);
          dispatch(updatestatusOrder({ OrderId: target.id, updatedData: { status: "cancelled" } }))
            .unwrap()
            .then(() => toast.success("Order cancelled"))
            .catch((error) => toast.error(typeof error === "string" ? error : "Could not cancel the order"));
        }}
      />
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete this order?"
        description={`This permanently deletes ${deleteTarget?.code || "this order"} and all related transaction records. This can't be undone.`}
        confirmText="Delete order"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const target = deleteTarget;
          setDeleteTarget(null);
          handleRemove(target.id);
        }}
      />
      <BarcodeScannerModal
        open={showScanner}
        onClose={() => setShowScanner(false)}
        onDetected={resolveScannedCode}
        continuous
        title="Scan product to add to order"
        helperText="Scan each item's barcode to add it to the purchase order, or type the code below."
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

export default Orderpage;
