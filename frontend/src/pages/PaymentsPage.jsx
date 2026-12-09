import { useEffect, useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Banknote, Plus, Search, Wallet } from "lucide-react";
import axiosInstance from "../lib/axios";
import toast from "react-hot-toast";
import NoData from "../Components/NoData";
import DrawerPanel from "../Components/DrawerPanel";
import KpiCard from "../Components/KpiCard";
import useKeyboardDropdown from "../hooks/useKeyboardDropdown";
import { formatDateLabel, sortByDateValue } from "../lib/dateFormat";
import { uppercasePayload } from "../lib/uppercasePayload";
import {
  validateDateInput,
  validateNumberInput,
  validateTextInput,
} from "../lib/formValidation";
import { Button } from "../UI";
import { useSelector } from "react-redux";
import { useLocation, useSearchParams } from "react-router-dom";
import TablePagination from "../UI/TablePagination";
import { addOfflineMutation, canStartOfflineEntry, createOfflineRequestId, getOfflineScope, nextTemporarySaleNumber } from "../lib/offlineOutbox";

const FORM_LABEL = "mb-1.5 block text-[13px] font-medium text-souq-ink";
const FORM_FIELD =
  "min-h-[48px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]";
const PAYMENT_GRID = "grid grid-cols-[110px_110px_minmax(150px,1.3fr)_110px_110px_minmax(120px,1fr)_130px] gap-3 px-[22px]";
const OPEN_GRID = "grid grid-cols-[100px_minmax(150px,1.4fr)_130px_120px_130px_120px] gap-3 px-[22px]";
const FILTER_SELECT = "min-h-[48px] rounded-xl border-0 bg-souq-control px-3.5 text-sm text-souq-ink outline-none focus:shadow-[0_0_0_2px_#7A5AF9]";
const METHOD_LABELS = { cash: "Cash", bank_transfer: "Bank transfer", banktransfer: "Bank transfer", card: "Card", upi: "UPI", paypal: "PayPal", cheque: "Cheque", other: "Other" };
const methodLabel = (value) => METHOD_LABELS[String(value || "").toLowerCase()] || String(value || "—").replace(/_/g, " ");
const isPurchaseInvoice = (inv) => String(inv?.invoiceType || "").toLowerCase().includes("purchase");
const invoiceParty = (inv) => (isPurchaseInvoice(inv) ? inv?.vendor?.name : inv?.customerId?.name || inv?.customer?.name) || "—";
const monthStart = (offset = 0) => new Date(new Date().getFullYear(), new Date().getMonth() + offset, 1).getTime();

const getLocalDateInputValue = (date = new Date()) => {
  const offsetMinutes = date.getTimezoneOffset();
  const localDate = new Date(date.getTime() - offsetMinutes * 60 * 1000);
  return localDate.toISOString().slice(0, 10);
};

const normalizeString = (value) =>
  String(value || "")
    .toLowerCase()
    .trim();

const getPartyOptionKey = (item, kind) => {
  const name = normalizeString(item?.name);
  const code = normalizeString(
    kind === "customer" ? item?.customerCode : item?.vendorCode,
  );
  const phone = normalizeString(item?.contactInfo?.phone);

  if (name || code || phone) {
    return `${kind}:${name}|${code}|${phone}`;
  }

  const id = String(item?.id || "").trim();
  return id ? `${kind}:${id}` : `${kind}:unknown`;
};

const dedupeOptions = (items = [], kind) => {
  const seen = new Set();
  return items.filter((item) => {
    const key = getPartyOptionKey(item, kind);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

function PaymentsPage() {
  const [payments, setPayments] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: 5,
    totalItems: 0,
    totalPages: 1,
  });
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 1000;
  const [vendors, setVendors] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [type, setType] = useState("received");
  const [partyType, setPartyType] = useState("customer");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [paidAt, setPaidAt] = useState(() => getLocalDateInputValue());
  const [description, setDescription] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [vendorId, setVendorId] = useState("");
  const [errors, setErrors] = useState({});
  const [customerQuery, setCustomerQuery] = useState("");
  const [vendorQuery, setVendorQuery] = useState("");
  const [showCustomerOptions, setShowCustomerOptions] = useState(false);
  const [showVendorOptions, setShowVendorOptions] = useState(false);
  const [paymentDateSort, setPaymentDateSort] = useState("asc");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isFormVisible, setIsFormVisible] = useState(false);
  const [allPayments, setAllPayments] = useState([]);
  const [openInvoices, setOpenInvoices] = useState([]);
  const [invoiceId, setInvoiceId] = useState("");
  const [methodFilter, setMethodFilter] = useState("all");
  const [tab, setTab] = useState("all");
  const [searchParams, setSearchParams] = useSearchParams();
  const locationKey = useLocation().key;
  const [typeFilter, setTypeFilter] = useState("all");
  const [summary, setSummary] = useState({ customers: [], vendors: [] });
  const [query, setquery] = useState("");
  const user = useSelector((state) => state.auth.user);

  const getId = (value) => value?.id ?? value?.id ?? value;

  const fetchPayments = async (page = currentPage) => {
    try {
      const res = await axiosInstance.get("/payment", {
        params: { page, pageSize: PAGE_SIZE, sortDir: paymentDateSort },
      });
      setPayments(res.data.payments || []);
      if (res.data.pagination) {
        setPagination(res.data.pagination);
      }
    } catch (error) {
      console.error(error);
      toast.error("Failed to load payments");
    }
  };

  const fetchSummary = async () => {
    try {
      const res = await axiosInstance.get("/payment/summary");
      setSummary({ customers: res.data?.customers || [], vendors: res.data?.vendors || [] });
    } catch (error) {
      console.error(error);
    }
  };

  const fetchDropdownData = async () => {
    try {
      const [vendorsRes, customersRes] = await Promise.all([
        axiosInstance.get("/supplier"),
        axiosInstance.get("/customer"),
      ]);
      setVendors(vendorsRes.data.suppliers || []);
      setCustomers(customersRes.data.customers || []);
    } catch (error) {
      console.error(error);
    }
  };

  // Every payment (for the totals and month-on-month change) and every
  // invoice that still has something due (for the "against" picker).
  const fetchAllPayments = async () => {
    try {
      const res = await axiosInstance.get("/payment");
      setAllPayments(res.data.payments || []);
    } catch (error) {
      console.error(error);
    }
  };

  const fetchOpenInvoices = async () => {
    try {
      const res = await axiosInstance.get("/invoice/", { params: { page: 1, pageSize: 100, sortDir: "desc" } });
      setOpenInvoices(
        (res.data.data || []).filter(
          (inv) => Number(inv.dueAmount || 0) > 0 && !["cancelled", "draft"].includes(String(inv.status || "").toLowerCase()),
        ),
      );
    } catch (error) {
      console.error(error);
    }
  };

  useEffect(() => {
    fetchPayments(currentPage);
    fetchDropdownData();
    fetchSummary();
    fetchAllPayments();
    fetchOpenInvoices();
  }, [currentPage, paymentDateSort]);

  useEffect(() => {
    setCurrentPage(1);
  }, [query]);

  const validateField = (field, value, validator) => {
    const result = validator(value);
    setErrors((prev) => ({
      ...prev,
      [field]: result.ok ? "" : result.message,
    }));
    return result;
  };

  useEffect(() => {
    if (type === "received") {
      setPartyType("customer");
      setVendorId("");
      setVendorQuery("");
      setShowVendorOptions(false);
    } else {
      setPartyType("vendor");
      setCustomerId("");
      setCustomerQuery("");
      setShowCustomerOptions(false);
    }
  }, [type]);

  const filteredCustomers = useMemo(() => {
    const uniqueCustomers = dedupeOptions(customers, "customer");
    const query = normalizeString(customerQuery);
    if (!query) return uniqueCustomers;

    return uniqueCustomers.filter((customer) => {
      const name = normalizeString(customer.name);
      const code = normalizeString(customer.customerCode);
      const phone = normalizeString(customer.contactInfo?.phone);
      return (
        name.includes(query) || code.includes(query) || phone.includes(query)
      );
    });
  }, [customers, customerQuery]);

  const filteredVendors = useMemo(() => {
    const uniqueVendors = dedupeOptions(vendors, "vendor");
    const query = normalizeString(vendorQuery);
    if (!query) return uniqueVendors;

    return uniqueVendors.filter((vendor) => {
      const name = normalizeString(vendor.name);
      const code = normalizeString(vendor.vendorCode);
      const phone = normalizeString(vendor.contactInfo?.phone);
      return (
        name.includes(query) || code.includes(query) || phone.includes(query)
      );
    });
  }, [vendors, vendorQuery]);

  const selectCustomer = (customer) => {
    const id = getId(customer);
    setCustomerId(id);
    setCustomerQuery(
      `${customer.name}${customer.customerCode ? ` (${customer.customerCode})` : ""}`,
    );
    setShowCustomerOptions(false);
  };

  const selectVendor = (vendor) => {
    const id = getId(vendor);
    setVendorId(id);
    setVendorQuery(
      `${vendor.name}${vendor.vendorCode ? ` (${vendor.vendorCode})` : ""}`,
    );
    setShowVendorOptions(false);
  };

  const {
    activeIndex: customerActiveIndex,
    onKeyDown: onCustomerKeyDown,
    setActiveIndex: setCustomerActiveIndex,
  } = useKeyboardDropdown({
    options: filteredCustomers,
    isOpen: showCustomerOptions && customerQuery.trim() !== "",
    onSelect: (customer) => selectCustomer(customer),
    onClose: () => setShowCustomerOptions(false),
  });

  const {
    activeIndex: vendorActiveIndex,
    onKeyDown: onVendorKeyDown,
    setActiveIndex: setVendorActiveIndex,
  } = useKeyboardDropdown({
    options: filteredVendors,
    isOpen: showVendorOptions && vendorQuery.trim() !== "",
    onSelect: (vendor) => selectVendor(vendor),
    onClose: () => setShowVendorOptions(false),
  });

  const handleSubmit = async (event) => {
    event.preventDefault();

    const amountCheck = validateField("amount", amount, (value) =>
      validateNumberInput(value, "Amount", {
        min: 0.01,
        allowZero: false,
      }),
    );
    if (!amountCheck.ok) {
      toast.error(amountCheck.message);
      return;
    }

    if (!invoiceId && partyType === "customer" && !customerId) {
      toast.error("Customer is required");
      return;
    }

    if (!invoiceId && partyType === "vendor" && !vendorId) {
      toast.error("Vendor is required");
      return;
    }

    const dateCheck = validateField("paidAt", paidAt, (value) =>
      validateDateInput(value, "Payment date"),
    );
    if (!dateCheck.ok) {
      toast.error(dateCheck.message);
      return;
    }

    const descriptionCheck = validateField(
      "description",
      description,
      (value) =>
        validateTextInput(value, "Description", {
          required: false,
          maxLength: 200,
          allowEmpty: true,
        }),
    );
    if (!descriptionCheck.ok) {
      toast.error(descriptionCheck.message);
      return;
    }

    const payload = {
      type,
      amount: amountCheck.value,
      method,
      partyType,
      paidAt: dateCheck.value,
      description: uppercasePayload(descriptionCheck.value),
      ...(method === "banktransfer" && descriptionCheck.value.trim() ? { reference: descriptionCheck.value.trim() } : {}),
    };

    if (invoiceId) {
      // Against an invoice: the server takes the party from the invoice itself.
      payload.invoice = Number(invoiceId);
    } else {
      if (partyType === "customer") payload.customerId = customerId;

      if (partyType === "vendor") {
        payload.vendor = vendorId || undefined;
      }
    }
    if (descriptionCheck.value.trim() && !payload.reference) {
      payload.reference = descriptionCheck.value.trim().slice(0, 100);
    }

    const offlineAtSave = typeof navigator !== "undefined" && !navigator.onLine;
    const paymentMethod = String(method || "").toLowerCase().replace(/[ _-]/g, "");
    const offlineAllowed = Boolean(user?.offlineEnabled) && partyType === "customer" && type === "received" && !invoiceId && ["cash", "banktransfer"].includes(paymentMethod);
    if (offlineAtSave && !offlineAllowed) {
      toast.error(user?.offlineEnabled ? "Only customer cash or bank-transfer receipts can be saved offline." : "Offline work is not enabled for this business.");
      return;
    }
    if (offlineAtSave) {
      const permission = await canStartOfflineEntry(user);
      if (!permission.allowed) {
        toast.error(permission.message);
        return;
      }
    }
    if (offlineAtSave && paymentMethod === "banktransfer" && !descriptionCheck.value.trim()) {
      toast.error("Enter the bank transfer reference before saving offline.");
      return;
    }

    const scope = getOfflineScope(user);
    const requestId = createOfflineRequestId();
    try {
      setIsSubmitting(true);
      if (offlineAtSave) {
        const temporaryNumber = await nextTemporarySaleNumber();
        await addOfflineMutation({
          method: "POST",
          url: "payment/offline-sync",
          payload: {
            ...payload,
            temporaryNumber,
            deviceId: temporaryNumber.split("-")[1],
            offlineCreatedAt: new Date().toISOString(),
            referenceNumber: paymentMethod === "banktransfer" ? descriptionCheck.value.trim() : undefined,
          },
          scope,
          requestId,
          entityType: "payment",
          entityLabel: `Payment ${temporaryNumber}`,
          kind: "payment.create",
        });
        toast.success(`Saved on this device - not yet on the server. ${temporaryNumber}`);
      } else {
        await axiosInstance.post("/payment", payload, {
          silent: true,
          headers: { "Idempotency-Key": requestId },
        });
        toast.success("Payment recorded");
      }
      setAmount("");
      setCustomerId("");
      setVendorId("");
      setCustomerQuery("");
      setVendorQuery("");
      setShowCustomerOptions(false);
      setShowVendorOptions(false);
      setDescription("");
      setPaidAt(getLocalDateInputValue());
      fetchPayments(currentPage);
      fetchSummary();
      fetchAllPayments();
      fetchOpenInvoices();
      closeForm();
    } catch (error) {
      console.error(error);
      const status = error?.response?.status;
      if (!offlineAtSave && (!error.response || status === 401 || status === 429 || status >= 500)) {
        try {
          const temporaryNumber = await nextTemporarySaleNumber();
          await addOfflineMutation({
            method: "POST",
            url: "payment",
            payload,
            scope,
            requestId,
            entityType: "payment",
            entityLabel: `Payment ${temporaryNumber}`,
            kind: "payment.create",
          });
          toast.success(`Saved on this device - not yet on the server. ${temporaryNumber}`);
          closeForm();
        } catch (storageError) {
          toast.error(storageError.message || "Could not save the payment on this device.");
        }
      } else {
        toast.error(error?.response?.data?.message || "Failed to record payment");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const sortedPayments = useMemo(() => {
    return sortByDateValue(
      payments || [],
      (payment) => payment.paidAt || payment.createdAt,
      paymentDateSort,
    );
  }, [payments, paymentDateSort]);

  const filteredPayments = useMemo(() => {
    const normalizedQuery = normalizeString(query);
    if (!normalizedQuery) return sortedPayments;

    return sortedPayments.filter((payment) => {
      const amountValue = normalizeString(payment.amount);
      const typeValue = normalizeString(payment.type);
      const partyValue = normalizeString(
        payment.partyType === "vendor"
          ? payment.vendor?.name || payment.vendor?.vendorCode
          : payment.customerId?.name ||
              payment.customer?.name ||
              payment.customerId?.customerCode ||
              payment.customer?.customerCode,
      );
      const descriptionValue = normalizeString(
        payment.description || payment.notes,
      );
      const methodValue = normalizeString(payment.method);
      const referenceValue = normalizeString(`${payment.invoice?.invoiceNumber || ""} ${payment.reference || ""}`);
      const dateValue = normalizeString(payment.paidAt || payment.createdAt);

      return (
        amountValue.includes(normalizedQuery) ||
        typeValue.includes(normalizedQuery) ||
        partyValue.includes(normalizedQuery) ||
        descriptionValue.includes(normalizedQuery) ||
        methodValue.includes(normalizedQuery) ||
        referenceValue.includes(normalizedQuery) ||
        dateValue.includes(normalizedQuery)
      );
    });
  }, [query, sortedPayments]);
  const resetForm = () => {
    setType("received");
    setPartyType("customer");
    setAmount("");
    setMethod("cash");
    setPaidAt(getLocalDateInputValue());
    setDescription("");
    setCustomerId("");
    setVendorId("");
    setInvoiceId("");
    setCustomerQuery("");
    setVendorQuery("");
    setErrors({});
    setShowCustomerOptions(false);
    setShowVendorOptions(false);
  };
  const openForm = () => {
    setSearchParams({ new: "1" }, { replace: true });
    setErrors({});
    setIsFormVisible(true);
  };

  const closeForm = () => {
    setIsFormVisible(false);
    setSearchParams({}, { replace: true });
    resetForm();
  };

  // Dashboard / sidebar links arrive as ?new=1: open the form once.
  // The URL decides whether the create form is open: ?new=1 opens it, and any
  // navigation without it (sidebar "List" link, browser Back) closes it. This
  // keeps the sidebar highlight on "Add ..." while it is open.
  useEffect(() => {
    const wantsNew = searchParams.get("new") === "1";
    if (wantsNew && !isFormVisible) {
      // Links from an invoice carry the party and the amount still due, so the
      // form opens ready to save. Read them before openForm trims the URL.
      const prefill = {
        party: searchParams.get("party"),
        partyId: searchParams.get("partyId"),
        partyName: searchParams.get("partyName"),
        amount: searchParams.get("amount"),
        invoice: searchParams.get("invoice"),
      };
      openForm();
      if (prefill.party === "customer" || prefill.party === "vendor") {
        setPartyType(prefill.party);
        setType(prefill.party === "vendor" ? "paid" : "received");
        if (prefill.party === "customer") {
          setCustomerId(prefill.partyId || "");
          setCustomerQuery(prefill.partyName || "");
        } else {
          setVendorId(prefill.partyId || "");
          setVendorQuery(prefill.partyName || "");
        }
        if (Number(prefill.amount) > 0) setAmount(String(prefill.amount));
        if (prefill.invoice) setInvoiceId(String(prefill.invoice));
      }
    } else if (!wantsNew && isFormVisible) {
      closeForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, locationKey]);
  // Totals and month-on-month change come from every payment, not just this page.
  const kpis = useMemo(() => {
    const list = allPayments;
    const at = (p) => new Date(p.paidAt || p.createdAt || 0).getTime();
    const isIn = (p) => normalizeString(p.type) === "received";
    const isOut = (p) => normalizeString(p.type) === "paid";
    const amountOf = (p) => Number(p.amount || 0);
    const sum = (pred, from, to) => list.filter((p) => pred(p) && at(p) >= from && (!to || at(p) < to)).reduce((t, p) => t + amountOf(p), 0);
    const delta = (cur, prev) => (prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null);
    const t0 = monthStart(0);
    const l0 = monthStart(-1);
    const net = (from, to) => sum(isIn, from, to) - sum(isOut, from, to);
    return [
      { label: "Payments recorded", value: list.length, accent: "teal", Icon: Banknote, delta: delta(list.filter((p) => at(p) >= t0).length, list.filter((p) => at(p) >= l0 && at(p) < t0).length) },
      { label: "Money received", prefix: "Rs", value: sum(isIn, 0), accent: "blue", Icon: ArrowDownLeft, delta: delta(sum(isIn, t0), sum(isIn, l0, t0)) },
      { label: "Money paid out", prefix: "Rs", value: sum(isOut, 0), accent: "violet", Icon: ArrowUpRight, delta: delta(sum(isOut, t0), sum(isOut, l0, t0)), upIsBad: true },
      { label: "Net cash flow", prefix: "Rs", value: net(0), accent: "orange", Icon: Wallet, delta: delta(net(t0), net(l0, t0)) },
    ];
  }, [allPayments]);

  const typedPayments = filteredPayments.filter(
    (p) =>
      (typeFilter === "all" || normalizeString(p.type) === typeFilter) &&
      (methodFilter === "all" || String(p.method || "").toLowerCase().replace(/[ _-]/g, "") === methodFilter),
  );
  const againstOf = (payment) => payment.invoice?.invoiceNumber || "";
  const refOf = (payment) => payment.reference || payment.description || payment.notes || "";
  const partyName = (payment) =>
    payment.partyType === "vendor"
      ? payment.vendor?.name || "Vendor"
      : payment.customerId?.name || payment.customer?.name || "Customer";

  const optionList = (list, getLabel, onPick, activeIndex) => (
    <ul role="listbox" className="absolute z-50 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-souq-line bg-white p-1 shadow-[0_16px_40px_rgba(28,48,62,0.16)]">
      {list.map((item, index) => (
        <li key={getId(item)} role="option" aria-selected={activeIndex === index}>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPick(item)}
            className={`flex min-h-[44px] w-full items-center rounded-lg px-3 text-left text-sm text-souq-ink hover:bg-souq-control ${activeIndex === index ? "bg-souq-control" : ""}`}
          >
            {getLabel(item)}
          </button>
        </li>
      ))}
    </ul>
  );

  const isBank = String(method).toLowerCase().includes("bank");
  const isReceive = type === "received";
  const invoicesForType = openInvoices.filter((inv) => isPurchaseInvoice(inv) === !isReceive);
  const chosenInvoice = openInvoices.find((inv) => String(inv.id) === String(invoiceId));
  const onAccount = !invoiceId;

  const pickInvoice = (value) => {
    setInvoiceId(value);
    const inv = openInvoices.find((x) => String(x.id) === String(value));
    if (inv) setAmount(String(Number(inv.dueAmount || 0)));
  };

  const startPaymentFor = (inv) => {
    const purchase = isPurchaseInvoice(inv);
    setTab("all");
    setType(purchase ? "paid" : "received");
    setInvoiceId(String(inv.id));
    setAmount(String(Number(inv.dueAmount || 0)));
    openForm();
  };

  const openCount = openInvoices.length;
  const toReceive = openInvoices.filter((inv) => !isPurchaseInvoice(inv)).reduce((t, inv) => t + Number(inv.dueAmount || 0), 0);
  const toPay = openInvoices.filter(isPurchaseInvoice).reduce((t, inv) => t + Number(inv.dueAmount || 0), 0);

  return (
    <div className="flex min-h-full w-full min-w-0 flex-col gap-[15px] bg-souq-page p-4 sm:p-5">
      <div role="tablist" aria-label="Payments views" className="inline-flex w-fit rounded-xl bg-souq-control p-[3px]">
        {[["all", "All payments"], ["open", "Pay & receive"]].map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`rounded-[10px] px-3.5 py-2 text-[13px] font-semibold transition ${tab === value ? "bg-white text-souq-ink shadow-sm" : "text-souq-muted hover:text-souq-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <section aria-label="Payment totals" className="grid grid-cols-1 gap-gutter sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <KpiCard key={kpi.label} {...kpi} />
        ))}
      </section>

      {tab === "all" ? (
        <>
          <section aria-label="Filters" className="souq-card flex flex-wrap items-center gap-2.5 !px-3.5 !py-2.5">
            <label className="flex min-h-[48px] min-w-[220px] flex-[2_1_320px] items-center gap-2.5 rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9]">
              <Search size={18} className="shrink-0 text-souq-muted" aria-hidden="true" />
              <input type="search" value={query} onChange={(e) => setquery(e.target.value)} maxLength={120} aria-label="Search payments" placeholder="Search party, order or reference" className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0" />
            </label>
            <select aria-label="Type filter" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={`${FILTER_SELECT} flex-[0_0_170px]`}>
              <option value="all">All types</option>
              <option value="received">Received</option>
              <option value="paid">Paid out</option>
            </select>
            <select aria-label="Method filter" value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)} className={`${FILTER_SELECT} flex-[0_0_170px]`}>
              <option value="all">All methods</option>
              <option value="cash">Cash</option>
              <option value="banktransfer">Bank transfer</option>
              <option value="cheque">Cheque</option>
              <option value="card">Card</option>
              <option value="other">Other</option>
            </select>
          </section>

          <section aria-label="Payments" className="souq-card !px-0 !pb-0">
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 px-[22px]">
              <div>
                <h2 className="text-base font-semibold leading-[22px] text-souq-ink">All payments</h2>
                <p className="mt-[3px] text-[12.5px] text-souq-muted">
                  {pagination.totalItems || 0} payments ·{" "}
                  <button type="button" onClick={() => setPaymentDateSort((prev) => (prev === "asc" ? "desc" : "asc"))} className="font-medium text-souq-blue-ink hover:underline">
                    {paymentDateSort === "asc" ? "oldest first" : "newest first"}
                  </button>
                </p>
              </div>
              <button type="button" onClick={openForm} className="flex min-h-[46px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink">
                <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
                Add payment
              </button>
            </div>

            {payments.length === 0 ? (
              <div className="border-t border-souq-divider p-10 text-center">
                <NoData title="No Payments" description="Add a payment to see it listed here." />
              </div>
            ) : typedPayments.length === 0 ? (
              <div className="border-t border-souq-divider p-10 text-center">
                <NoData title="No Matching Payments" description="Try searching by party, invoice, reference or amount." />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <div className="min-w-[900px]">
                  <div className={`${PAYMENT_GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-souq-muted`}>
                    <span>Date</span>
                    <span>Type</span>
                    <span>Party</span>
                    <span>Against</span>
                    <span>Method</span>
                    <span>Reference</span>
                    <span>Amount</span>
                  </div>
                  {typedPayments.map((payment) => {
                    const isReceived = normalizeString(payment.type) === "received";
                    return (
                      <div key={getId(payment)} className={`${PAYMENT_GRID} items-center border-t border-souq-divider py-3 text-[13.5px] text-souq-ink hover:bg-souq-hover`}>
                        <span className="text-souq-ink-soft">{formatDateLabel(payment.paidAt || payment.createdAt)}</span>
                        <span>
                          <span className={`souq-pill ${isReceived ? "souq-pill-green" : "souq-pill-orange"}`}>{isReceived ? "Received" : "Paid out"}</span>
                        </span>
                        <span className="truncate font-semibold">{partyName(payment)}</span>
                        <span>{againstOf(payment) ? <span className="souq-code">{againstOf(payment)}</span> : <span className="text-souq-muted">—</span>}</span>
                        <span className="text-souq-ink-soft">{methodLabel(payment.method)}</span>
                        <span className="truncate text-souq-ink-soft">{refOf(payment) || "—"}</span>
                        <span className="font-semibold tabular-nums">Rs {Number(payment.amount || 0).toLocaleString()}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-souq-divider px-[22px] py-2.5">
              <span className="text-[12.5px] text-souq-muted">
                {pagination.totalItems > 0
                  ? `Showing ${(pagination.page - 1) * pagination.pageSize + 1}–${Math.min(pagination.page * pagination.pageSize, pagination.totalItems)} of ${pagination.totalItems} payments`
                  : "No payments yet"}
              </span>
              <TablePagination currentPage={pagination.page} totalPages={pagination.totalPages} totalItems={pagination.totalItems} pageSize={pagination.pageSize} onPageChange={setCurrentPage} />
            </div>
          </section>
        </>
      ) : (
        <section aria-label="Pay and receive" className="souq-card !px-0 !pb-0">
          <div className="mb-3.5 px-[22px]">
            <h2 className="text-base font-semibold leading-[22px] text-souq-ink">Pay &amp; receive</h2>
            <p className="mt-[3px] text-[12.5px] text-souq-muted">
              {openCount} invoices with money still due · Rs {toReceive.toLocaleString()} to receive · Rs {toPay.toLocaleString()} to pay
            </p>
          </div>
          {openInvoices.length === 0 ? (
            <div className="border-t border-souq-divider p-10 text-center">
              <NoData title="All settled" description="No invoice has an amount waiting to be paid or received." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-[820px]">
                <div className={`${OPEN_GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-souq-muted`}>
                  <span>Invoice</span>
                  <span>Party</span>
                  <span>Type</span>
                  <span>Due date</span>
                  <span>Due</span>
                  <span className="sr-only">Action</span>
                </div>
                {openInvoices.map((inv) => {
                  const purchase = isPurchaseInvoice(inv);
                  return (
                    <div key={inv.id} className={`${OPEN_GRID} items-center border-t border-souq-divider py-3 text-[13.5px] text-souq-ink hover:bg-souq-hover`}>
                      <span><span className="souq-code">{inv.invoiceNumber}</span></span>
                      <span className="truncate font-semibold">{invoiceParty(inv)}</span>
                      <span><span className={`souq-pill ${purchase ? "souq-pill-orange" : "souq-pill-green"}`}>{purchase ? "To pay" : "To receive"}</span></span>
                      <span className="text-souq-ink-soft">{inv.dueDate ? formatDateLabel(inv.dueDate) : "—"}</span>
                      <span className="font-semibold tabular-nums">Rs {Number(inv.dueAmount || 0).toLocaleString()}</span>
                      <span>
                        <button type="button" onClick={() => startPaymentFor(inv)} className="min-h-[40px] rounded-xl border border-souq-line bg-white px-4 text-[13px] font-semibold text-souq-ink hover:bg-souq-control">
                          {purchase ? "Pay" : "Receive"}
                        </button>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      <DrawerPanel
        open={isFormVisible}
        title={isReceive ? "Receive payment" : "Pay vendor"}
        subtitle={isReceive ? "Record money received from a customer" : "Record money paid to a vendor"}
        onClose={closeForm}
        showMinimize={false}
        bodyClassName="flex flex-col"
      >
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <div>
              <label htmlFor="pay-type" className={FORM_LABEL}>Payment type <span className="text-[#EE4445]">*</span></label>
              <select
                id="pay-type"
                className={FORM_FIELD}
                value={type}
                onChange={(e) => {
                  setType(e.target.value);
                  setInvoiceId("");
                }}
              >
                <option value="received">Received from a customer</option>
                <option value="paid">Paid to a vendor</option>
              </select>
            </div>

            <div>
              <label htmlFor="pay-invoice" className={FORM_LABEL}>{isReceive ? "Sale invoice" : "Purchase invoice"} <span className="text-[#EE4445]">*</span></label>
              <select id="pay-invoice" className={FORM_FIELD} value={invoiceId} onChange={(e) => pickInvoice(e.target.value)}>
                <option value="">On account (no invoice)</option>
                {invoicesForType.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceNumber} — {invoiceParty(inv)} — due Rs {Number(inv.dueAmount || 0).toLocaleString()}
                  </option>
                ))}
              </select>
              {chosenInvoice && (
                <p className="mt-1.5 text-[12px] text-souq-muted">
                  {invoiceParty(chosenInvoice)} · Rs {Number(chosenInvoice.dueAmount || 0).toLocaleString()} still due
                </p>
              )}
            </div>

            {onAccount && partyType === "customer" && (
              <div className="relative">
                <label htmlFor="pay-customer" className={FORM_LABEL}>Customer <span className="text-[#EE4445]">*</span></label>
                <input
                  id="pay-customer"
                  type="text"
                  autoComplete="off"
                  className={FORM_FIELD}
                  maxLength={120}
                  placeholder="Search customer..."
                  value={customerQuery}
                  onChange={(e) => {
                    setCustomerQuery(e.target.value);
                    setCustomerId("");
                    setShowCustomerOptions(true);
                  }}
                  onBlur={() =>
                    setTimeout(() => {
                      setShowCustomerOptions(false);
                      setCustomerActiveIndex(-1);
                    }, 150)
                  }
                  onFocus={() => {
                    setShowCustomerOptions(true);
                    setCustomerActiveIndex(0);
                  }}
                  onKeyDownCapture={onCustomerKeyDown}
                />
                {showCustomerOptions && filteredCustomers.length > 0 &&
                  optionList(filteredCustomers, (c) => `${c.name}${c.customerCode ? ` (${c.customerCode})` : ""}`, selectCustomer, customerActiveIndex)}
              </div>
            )}
            {onAccount && partyType === "vendor" && (
              <div className="relative">
                <label htmlFor="pay-vendor" className={FORM_LABEL}>Vendor <span className="text-[#EE4445]">*</span></label>
                <input
                  id="pay-vendor"
                  type="text"
                  autoComplete="off"
                  className={FORM_FIELD}
                  maxLength={120}
                  placeholder="Search vendor..."
                  value={vendorQuery}
                  onChange={(e) => {
                    setVendorQuery(e.target.value);
                    setVendorId("");
                    setShowVendorOptions(true);
                  }}
                  onBlur={() =>
                    setTimeout(() => {
                      setShowVendorOptions(false);
                      setVendorActiveIndex(-1);
                    }, 150)
                  }
                  onFocus={() => {
                    setShowVendorOptions(true);
                    setVendorActiveIndex(0);
                  }}
                  onKeyDownCapture={onVendorKeyDown}
                />
                {showVendorOptions && filteredVendors.length > 0 &&
                  optionList(filteredVendors, (v) => `${v.name}${v.vendorCode ? ` (${v.vendorCode})` : ""}`, selectVendor, vendorActiveIndex)}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pay-amount" className={FORM_LABEL}>Amount (Rs) <span className="text-[#EE4445]">*</span></label>
                <input
                  id="pay-amount"
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  className={FORM_FIELD}
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    validateField("amount", e.target.value, (v) => validateNumberInput(v, "Amount", { min: 0.01, allowZero: false }));
                  }}
                />
                {errors.amount && <p className="souq-field-error">{errors.amount}</p>}
              </div>
              <div>
                <label htmlFor="pay-date" className={FORM_LABEL}>Date <span className="text-[#EE4445]">*</span></label>
                <input
                  id="pay-date"
                  type="date"
                  className={FORM_FIELD}
                  value={paidAt}
                  onChange={(e) => {
                    setPaidAt(e.target.value);
                    validateField("paidAt", e.target.value, (v) => validateDateInput(v, "Payment date"));
                  }}
                />
                {errors.paidAt && <p className="souq-field-error">{errors.paidAt}</p>}
              </div>
              <div>
                <label htmlFor="pay-method" className={FORM_LABEL}>Method <span className="text-[#EE4445]">*</span></label>
                <select id="pay-method" className={FORM_FIELD} value={method} onChange={(e) => setMethod(e.target.value)}>
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="card">Card</option>
                  <option value="upi">UPI</option>
                  <option value="paypal">PayPal</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label htmlFor="pay-desc" className={FORM_LABEL}>Reference <span className="font-normal text-souq-muted">(Optional)</span></label>
                <input
                  id="pay-desc"
                  type="text"
                  className={FORM_FIELD}
                  maxLength={100}
                  placeholder={isBank ? "Transfer reference" : "Receipt / transfer no."}
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    validateField("description", e.target.value, (v) => validateTextInput(v, "Description", { required: false, maxLength: 200, allowEmpty: true }));
                  }}
                />
                {errors.description && <p className="souq-field-error">{errors.description}</p>}
              </div>
            </div>
          </div>
          <div className="flex gap-3 border-t border-souq-divider px-6 py-4">
            <button type="button" onClick={closeForm} className="min-h-[48px] flex-1 rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">Cancel</button>
            <Button type="submit" loading={isSubmitting} loadingText="Saving..." variant="primary" size="lg" className="flex-1">
              Save payment
            </Button>
          </div>
        </form>
      </DrawerPanel>
    </div>
  );
}

export default PaymentsPage;
