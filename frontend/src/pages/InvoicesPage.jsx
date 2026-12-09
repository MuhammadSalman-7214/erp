import React, { useEffect, useMemo, useState } from "react";
import { IoMdAdd, IoMdSearch } from "react-icons/io";
import { MdEdit } from "react-icons/md";
import axiosInstance from "../lib/axios";
import { toast } from "react-hot-toast";
import { useNavigate } from "react-router-dom";
import NoData from "../Components/NoData";
import { TableSkeleton } from "../Components/LoadingSkeletons";
import {
  formatDateLabel,
  formatDateTimeLabel,
  sortByDateValue,
} from "../lib/dateFormat";
import { formatCurrency } from "../lib/formatNumber";
import {
  buildInvoicePrintHtml,
  combineInvoicePagesHtml,
} from "../lib/invoicePrintTemplate";
import { Button } from "../UI";
import { CgSoftwareDownload } from "react-icons/cg";
import { PiInvoiceBold } from "react-icons/pi";
import { useCompanyBranding } from "../hooks/useCompanyBranding";
import TablePagination from "../UI/TablePagination";
import RowActionsMenu from "../Components/RowActionsMenu";
import KpiCard from "../Components/KpiCard";
import InvoiceViewDrawer from "../Components/InvoiceViewDrawer";
import { Eye, FileText, Landmark, Users, Wallet } from "lucide-react";

const INVOICE_GRID =
  "grid grid-cols-[minmax(120px,1fr)_96px_minmax(140px,1.3fr)_104px_110px_110px_110px_110px_44px] gap-3 px-[22px]";
const INVOICE_STATUS_PILL = {
  draft: "souq-pill-gray",
  sent: "souq-pill-blue",
  paid: "souq-pill-green",
  partial: "souq-pill-amber",
  overdue: "souq-pill-red",
  cancelled: "souq-pill-gray",
};

function InvoicesPage() {
  const companyBranding = useCompanyBranding();
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: 5,
    totalItems: 0,
    totalPages: 1,
  });
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 1000;
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [summary, setSummary] = useState(null);
  const [dueDateSort, setDueDateSort] = useState("asc");
  const [viewInvoiceId, setViewInvoiceId] = useState(null);
  const [showBillModal, setShowBillModal] = useState(false);
  const [billInvoice, setBillInvoice] = useState(null);
  const [receivedAmount, setReceivedAmount] = useState(0);
  const [remainingAmount, setRemainingAmount] = useState(0);

  const fetchInvoices = async (page = currentPage) => {
    setLoading(true);
    try {
      const res = await axiosInstance.get("/invoice/", {
        params: { page, pageSize: PAGE_SIZE, sortDir: dueDateSort, status: statusFilter },
      });
      setSummary(res.data.summary || null);
      setInvoices(res.data.data || []);
      setPagination(
        res.data.pagination || {
          page,
          pageSize: PAGE_SIZE,
          totalItems: res.data.data?.length || 0,
          totalPages: 1,
        },
      );
    } catch (err) {
      console.error(err);
      toast.error("Failed to fetch invoices");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInvoices(currentPage);
  }, [currentPage, dueDateSort, statusFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [query, typeFilter, statusFilter]);

  useEffect(() => {
    const fetchInvoicePayments = async () => {
      if (!billInvoice?.id) return;

      try {
        const res = await axiosInstance.get("/payment");
        const payments = res.data.payments || [];
        const matchingPayments = payments.filter(
          (payment) => String(payment.invoice) === String(billInvoice.id),
        );
        const paid = matchingPayments.reduce(
          (sum, payment) => sum + Number(payment.amount || 0),
          0,
        );
        const total = Number(billInvoice.totalAmount || 0);
        setReceivedAmount(paid);
        setRemainingAmount(Math.max(total - paid, 0));
      } catch (err) {
        console.error(err);
        setReceivedAmount(0);
        setRemainingAmount(Number(billInvoice?.totalAmount || 0));
      }
    };

    fetchInvoicePayments();
  }, [billInvoice]);

  const openInvoicePreview = (invoice) => {
    if (!invoice?.id) return;
    setBillInvoice(invoice);
    setShowBillModal(true);
  };

  const closeInvoicePreview = () => {
    setShowBillModal(false);
    setBillInvoice(null);
    setReceivedAmount(0);
    setRemainingAmount(0);
  };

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

  const isPurchaseInvoice = billInvoice?.invoiceType === "purchase";
  const showGatePass = !!billInvoice && !isPurchaseInvoice;

  const billPreviewHtml = useMemo(() => {
    if (!billInvoice) return "";

    const items = Array.isArray(billInvoice.items) ? billInvoice.items : [];
    const party = isPurchaseInvoice
      ? billInvoice.vendor
      : billInvoice.customerId || billInvoice.customer;
    const totalAmount = Number(billInvoice.totalAmount || 0);
    const subTotal = Number(
      billInvoice.subTotal ?? totalAmount - Number(billInvoice.carage || 0),
    );
    const carageAmount = Number(billInvoice.carage || 0);

    const invoiceHtml = buildInvoicePrintHtml({
      documentTitle: isPurchaseInvoice ? "Purchase Invoice" : "Sales Invoice",
      companyName: companyBranding.companyName,
      slogan: companyBranding.companyDescription,
      logoUrl: companyBranding.companyLogo,
      invoiceLabel: "Invoice #",
      invoiceNumber: billInvoice.invoiceNumber || billInvoice.id || "-",
      issueLabel: "Date",
      issueDate:
        billInvoice.issueDate ||
        billInvoice.createdAt ||
        new Date().toISOString(),
      dueLabel: "Due Date",
      dueDate: billInvoice.dueDate,
      partyLabel: "Invoice To",
      partyName: party?.name || (isPurchaseInvoice ? "Vendor" : "Customer"),
      partyPhone:
        party?.contactInfo?.phone ||
        party?.phone ||
        billInvoice.customer?.phone ||
        "",
      partyAddress:
        party?.contactInfo?.address ||
        party?.address ||
        billInvoice.customer?.address ||
        "",
      paymentMethod: billInvoice.paymentMethod || "-",
      status: billInvoice.status || "-",
      items: items.map((item) => {
        const qty = Number(item.quantity || 0);
        const unitPrice = Number(item.unitPrice || item.price || 0);
        return {
          name: item.name || item.product?.name || "Product",
          description: "",
          company: "",
          code: item.code || item.productCode?.code || "",
          quantity: qty,
          unitPrice,
          total: Number(item.total || qty * unitPrice || 0),
        };
      }),
      currency: billInvoice.currency || "Rs",
      subTotal,
      carage: carageAmount,
      totalAmount,
      receivedAmount,
      remainingAmount,
      notes: billInvoice.notes || "",
    });

    const gatePassHtml = buildInvoicePrintHtml({
      documentTitle: "Gate Pass",
      companyName: companyBranding.companyName,
      slogan: companyBranding.companyDescription,
      logoUrl: companyBranding.companyLogo,
      invoiceLabel: "Gate Pass #",
      invoiceNumber: billInvoice.invoiceNumber || billInvoice.id || "-",
      issueLabel: "Date",
      issueDate:
        billInvoice.issueDate ||
        billInvoice.createdAt ||
        new Date().toISOString(),
      partyLabel: "Gate Pass",
      partyName: party?.name || (isPurchaseInvoice ? "Vendor" : "Customer"),
      partyPhone:
        party?.contactInfo?.phone ||
        party?.phone ||
        billInvoice.customer?.phone ||
        "",
      partyAddress:
        party?.contactInfo?.address ||
        party?.address ||
        billInvoice.customer?.address ||
        "",
      paymentMethod: billInvoice.paymentMethod || "-",
      status: billInvoice.status || "-",
      items: items.map((item) => ({
        name: item.name || item.product?.name || "Product",
        quantity: Number(item.quantity || 0),
        code: item.code || item.productCode?.code || "",
      })),
      showPrices: false,
      currency: billInvoice.currency || "Rs",
      subTotal,
      carage: carageAmount,
      totalAmount,
      receivedAmount,
      remainingAmount,
      notes: billInvoice.notes || "",
    });

    return showGatePass
      ? combineInvoicePagesHtml(invoiceHtml, gatePassHtml)
      : invoiceHtml;
  }, [
    billInvoice,
    receivedAmount,
    remainingAmount,
    isPurchaseInvoice,
    showGatePass,
    companyBranding.companyName,
    companyBranding.companyDescription,
    companyBranding.companyLogo,
  ]);

  const gatePassPreviewHtml = useMemo(() => {
    if (!billInvoice || isPurchaseInvoice) return "";

    const items = Array.isArray(billInvoice.items) ? billInvoice.items : [];
    const party = billInvoice.customerId || billInvoice.customer;
    const totalAmount = Number(billInvoice.totalAmount || 0);
    const subTotal = Number(
      billInvoice.subTotal ?? totalAmount - Number(billInvoice.carage || 0),
    );
    const carageAmount = Number(billInvoice.carage || 0);

    return buildInvoicePrintHtml({
      documentTitle: "Gate Pass",
      companyName: companyBranding.companyName,
      slogan: companyBranding.companyDescription,
      logoUrl: companyBranding.companyLogo,
      invoiceLabel: "Gate Pass #",
      invoiceNumber: billInvoice.invoiceNumber || billInvoice.id || "-",
      issueLabel: "Date",
      issueDate:
        billInvoice.issueDate ||
        billInvoice.createdAt ||
        new Date().toISOString(),
      partyLabel: "Gate Pass",
      partyName: party?.name || "Customer",
      partyPhone:
        party?.contactInfo?.phone ||
        party?.phone ||
        billInvoice.customer?.phone ||
        "",
      partyAddress:
        party?.contactInfo?.address ||
        party?.address ||
        billInvoice.customer?.address ||
        "",
      paymentMethod: billInvoice.paymentMethod || "-",
      status: billInvoice.status || "-",
      items: items.map((item) => ({
        name: item.name || item.product?.name || "Product",
        quantity: Number(item.quantity || 0),
        code: item.code || item.productCode?.code || "",
      })),
      showPrices: false,
      currency: billInvoice.currency || "Rs",
      subTotal,
      carage: carageAmount,
      totalAmount,
      receivedAmount,
      remainingAmount,
      notes: billInvoice.notes || "",
    });
  }, [
    billInvoice,
    receivedAmount,
    remainingAmount,
    isPurchaseInvoice,
    companyBranding.companyName,
    companyBranding.companyDescription,
    companyBranding.companyLogo,
  ]);

  const handlePrintBillOnly = () => {
    if (!billPreviewHtml) return;
    openPrintWindow(billPreviewHtml);
  };

  const handlePrintGatePassOnly = () => {
    if (!gatePassPreviewHtml) return;
    openPrintWindow(gatePassPreviewHtml);
  };

  const downloadInvoice = (invoice) => {
    if (!invoice?.id) return;
    window.open(
      `/invoice/${invoice.id}?action=download`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  const normalizeInvoiceType = (invoice) => {
    const rawType = String(invoice?.invoiceType || "")
      .trim()
      .toLowerCase();
    if (!rawType && invoice?.vendor) return "purchase";
    if (!rawType && (invoice?.customerId || invoice?.customer)) return "sale";
    if (rawType.includes("purchase")) return "purchase";
    if (rawType.includes("sale")) return "sale";
    if (rawType === "buy") return "purchase";
    if (rawType === "sell") return "sale";
    if (invoice?.vendor) return "purchase";
    if (invoice?.customerId || invoice?.customer) return "sale";
    return rawType;
  };

  // ✅ Filter invoices client-side
  const displayInvoices = invoices.filter((inv) => {
    if (typeFilter !== "all" && normalizeInvoiceType(inv) !== typeFilter) {
      return false;
    }
    if (!query.trim()) return true;
    const lower = query.toLowerCase();
    return (
      (inv.invoiceNumber && inv.invoiceNumber.toLowerCase().includes(lower)) ||
      ((inv.customerId?.name || inv.customer?.name) &&
        (inv.customerId?.name || inv.customer?.name)
          .toLowerCase()
          .includes(lower)) ||
      (inv.vendor?.name && inv.vendor.name.toLowerCase().includes(lower)) ||
      (inv.status && inv.status.toLowerCase().includes(lower))
    );
  });

  const sortedInvoices = useMemo(
    () => sortByDateValue(displayInvoices, (inv) => inv.dueDate, dueDateSort),
    [displayInvoices, dueDateSort],
  );
  return (
    <div className="min-h-[92vh] bg-souq-page p-4 sm:p-5">
      {summary && (
        <div className="mb-[15px] grid grid-cols-1 gap-gutter sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Total invoices" value={summary.totalInvoices} accent="teal" Icon={FileText} delta={summary.deltas?.totalInvoices} />
          <KpiCard label="Invoiced amount" prefix="Rs" value={summary.invoicedAmount} accent="blue" Icon={Landmark} delta={summary.deltas?.invoicedAmount} />
          <KpiCard label="To pay vendors" prefix="Rs" value={summary.toPayVendors} accent="violet" Icon={Wallet} delta={summary.deltas?.toPayVendors} upIsBad />
          <KpiCard label="To receive from customers" prefix="Rs" value={summary.toReceiveCustomers} accent="orange" Icon={Users} delta={summary.deltas?.toReceiveCustomers} />
        </div>
      )}

      <section aria-label="Filters" className="souq-card mb-[15px] flex flex-wrap items-center gap-2.5 !px-3.5 !py-2.5">
        <label className="flex min-h-[48px] min-w-[220px] flex-[2_1_320px] items-center gap-2.5 rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9]">
          <IoMdSearch className="shrink-0 text-lg text-souq-muted" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search invoices"
            placeholder="Search by invoice, party or status"
            className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0"
          />
        </label>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Invoice status"
          className="min-h-[48px] flex-[0_0_150px] rounded-xl border-0 bg-souq-control px-3.5 text-sm text-souq-ink outline-none focus:shadow-[0_0_0_2px_#7A5AF9]"
        >
          <option value="all">All status</option>
          <option value="draft">Draft</option>
          <option value="sent">Sent</option>
          <option value="partial">Partial</option>
          <option value="paid">Paid</option>
          <option value="overdue">Overdue</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          aria-label="Invoice type"
          className="min-h-[48px] flex-[0_0_170px] rounded-xl border-0 bg-souq-control px-3.5 text-sm text-souq-ink outline-none focus:shadow-[0_0_0_2px_#7A5AF9]"
        >
          <option value="all">All types</option>
          <option value="sale">Sale</option>
          <option value="purchase">Purchase</option>
        </select>
      </section>

      <section aria-label="Invoices" className="souq-card !px-0 !pb-0">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 px-[22px]">
          <div>
            <h2 className="text-base font-semibold leading-[22px] text-souq-ink">All invoices</h2>
            <p className="mt-[3px] text-[12.5px] text-souq-muted">
              {pagination.totalItems || sortedInvoices.length} invoices ·{" "}
              <button
                type="button"
                onClick={() => setDueDateSort((prev) => (prev === "asc" ? "desc" : "asc"))}
                className="font-semibold text-souq-blue-ink hover:underline"
                aria-label="Toggle due date order"
              >
                {dueDateSort === "asc" ? "earliest due first" : "latest due first"}
              </button>
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate("/createInvoice")}
            className="flex min-h-[46px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink"
          >
            <IoMdAdd size={18} aria-hidden="true" /> Create invoice
          </button>
        </div>

        {loading ? (
          <div className="border-t border-souq-divider"><TableSkeleton rows={5} showFilters={false} /></div>
        ) : sortedInvoices.length === 0 ? (
          <div className="border-t border-souq-divider p-10">
            <NoData title="No Invoice Found" description="Try adjusting filters or add a new invoice to get started." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[1020px]">
              <div className={`${INVOICE_GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-souq-muted`}>
                <span>Invoice</span>
                <span>Type</span>
                <span>Party</span>
                <span>Issued</span>
                <span>Status</span>
                <span className="text-right">Total</span>
                <span className="text-right">Paid</span>
                <span className="text-right">Due</span>
                <span className="sr-only">Actions</span>
              </div>
              {sortedInvoices.map((inv) => {
                const kind = normalizeInvoiceType(inv) || inv.invoiceType || "-";
                const party =
                  kind === "purchase" ? inv.vendor?.name : inv.customerId?.name || inv.customer?.name;
                return (
                  <div
                    key={inv.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`View details for ${inv.invoiceNumber}`}
                    onClick={(event) => {
                      if (event.target.closest("button, a, [role=menu]")) return;
                      setViewInvoiceId(inv.id);
                    }}
                    onKeyDown={(event) => {
                      if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                        event.preventDefault();
                        setViewInvoiceId(inv.id);
                      }
                    }}
                    className={`${INVOICE_GRID} cursor-pointer items-center border-t border-souq-divider py-3 text-[13.5px] text-souq-ink hover:bg-souq-hover focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-souq-blue-ink`}
                  >
                    <span className="min-w-0"><span className="souq-code">{inv.invoiceNumber}</span></span>
                    <span><span className={`souq-pill ${kind === "purchase" ? "souq-pill-purple" : "souq-pill-blue"} capitalize`}>{kind}</span></span>
                    <span className="min-w-0 truncate font-semibold">{party || "-"}</span>
                    <span className="text-souq-ink-soft">{formatDateLabel(inv.issueDate || inv.createdAt)}</span>
                    <span><span className={`souq-pill ${INVOICE_STATUS_PILL[inv.status] || "souq-pill-gray"} capitalize`}>{inv.status || "-"}</span></span>
                    <span className="text-right font-semibold tabular-nums">Rs {Number(inv.totalAmount || 0).toLocaleString()}</span>
                    <span className="text-right tabular-nums text-souq-ink-soft">{Number(inv.paidAmount) > 0 ? `Rs ${Number(inv.paidAmount).toLocaleString()}` : "—"}</span>
                    <span className="text-right tabular-nums text-souq-ink-soft">{Number(inv.dueAmount) > 0 ? `Rs ${Number(inv.dueAmount).toLocaleString()}` : "—"}</span>
                    <RowActionsMenu
                      label={`Actions for ${inv.invoiceNumber}`}
                      items={[
                        { label: "View details", icon: Eye, onClick: () => setViewInvoiceId(inv.id) },
                        { label: "Edit invoice", icon: MdEdit, onClick: () => navigate(`/editInvoice/${inv.id}`) },
                        { label: "Print invoice", icon: PiInvoiceBold, onClick: () => openInvoicePreview(inv) },
                        { label: "Download invoice", icon: CgSoftwareDownload, onClick: () => downloadInvoice(inv) },
                      ]}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-souq-divider px-[22px] py-2.5">
          <span className="text-[12.5px] text-souq-muted">
            {pagination.totalItems > 0
              ? `Showing ${(pagination.page - 1) * pagination.pageSize + 1}–${Math.min(pagination.page * pagination.pageSize, pagination.totalItems)} of ${pagination.totalItems} invoices`
              : "No invoices yet"}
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
      {(() => {
        const viewed = invoices.find((inv) => inv.id === viewInvoiceId) || null;
        return (
          <InvoiceViewDrawer
            invoice={viewed}
            kind={viewed ? normalizeInvoiceType(viewed) : undefined}
            open={viewInvoiceId !== null}
            onClose={() => setViewInvoiceId(null)}
            onEdit={(inv) => navigate(`/editInvoice/${inv.id}`)}
            onPrint={(inv) => {
              setViewInvoiceId(null);
              openInvoicePreview(inv);
            }}
            onDownload={downloadInvoice}
            onPay={(inv) => {
              const purchase = normalizeInvoiceType(inv) === "purchase";
              const party = purchase ? inv.vendor : inv.customerId;
              const params = new URLSearchParams({ new: "1", invoice: String(inv.id) });
              // Only a saved customer or vendor can be preselected; a walk-in has no record.
              if (party?.id) {
                params.set("party", purchase ? "vendor" : "customer");
                params.set("partyId", String(party.id));
                params.set("partyName", party.name || "");
                const due = Number(inv.dueAmount ?? 0);
                if (due > 0) params.set("amount", String(due));
              }
              navigate(`/payments?${params.toString()}`);
            }}
          />
        );
      })()}
      {showBillModal && billInvoice && (
        <>
          <div
            className="fixed inset-0 bg-black/50 z-[60]"
            onClick={closeInvoicePreview}
          />
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
            <div className="relative w-full max-w-4xl overflow-hidden rounded-2xl border bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b bg-slate-50 px-6 py-2">
                <div>
                  <h3 className="text-lg font-semibold text-slate-800">
                    {isPurchaseInvoice
                      ? "Purchase Invoice Preview"
                      : "Sales Invoice Preview"}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Review the invoice before printing
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2">
                  <Button
                    variant="ghost"
                    className="border border-slate-300 bg-white shadow-sm"
                    onClick={closeInvoicePreview}
                  >
                    Close
                  </Button>
                </div>
              </div>

              <div className="absolute inset-x-0 bottom-[72px] top-[57px] z-20 bg-slate-100 p-4">
                <div className="mx-auto h-full w-full max-w-[900px] overflow-hidden rounded-xl border bg-white shadow-sm">
                  <iframe
                    title="Invoice Bill Preview"
                    srcDoc={billPreviewHtml}
                    className="h-full w-full border-0"
                  />
                </div>
              </div>

              <div className="max-h-[70vh] overflow-y-auto p-6">
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <div className="mb-4 flex flex-col gap-4 border-b pb-4 md:flex-row md:items-start md:justify-between">
                    <div>
                      <h2 className="text-2xl font-semibold text-teal-700">
                        {isPurchaseInvoice
                          ? "Purchase Invoice"
                          : "Sales Invoice"}
                      </h2>
                      <p className="text-sm text-slate-500">
                        {companyBranding.companyName}
                      </p>
                    </div>
                    <div className="space-y-1 text-sm text-slate-600">
                      <div>
                        <span className="font-semibold">Date:</span>{" "}
                        {formatDateTimeLabel(
                          billInvoice.createdAt ||
                            billInvoice.issueDate ||
                            new Date(),
                        )}
                      </div>
                      <div>
                        <span className="font-semibold">Due Date:</span>{" "}
                        {formatDateLabel(billInvoice.dueDate)}
                      </div>
                      <div>
                        <span className="font-semibold">Status:</span>{" "}
                        {billInvoice.status || "-"}
                      </div>
                      <div>
                        <span className="font-semibold">Payment:</span>{" "}
                        {billInvoice.paymentMethod || "-"}
                      </div>
                    </div>
                  </div>

                  <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="rounded-xl border bg-slate-50 p-4">
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-teal-700">
                        {isPurchaseInvoice ? "Vendor" : "Customer"}
                      </h4>
                      <p className="text-sm font-semibold text-slate-800">
                        {isPurchaseInvoice
                          ? billInvoice.vendor?.name || "Vendor"
                          : billInvoice.customerId?.name ||
                            billInvoice.customer?.name ||
                            "Customer"}
                      </p>
                      <p className="text-sm text-slate-600">
                        Phone:{" "}
                        {isPurchaseInvoice
                          ? billInvoice.vendor?.contactInfo?.phone ||
                            billInvoice.vendor?.phone ||
                            "-"
                          : billInvoice.customerId?.contactInfo?.phone ||
                            billInvoice.customerId?.phone ||
                            billInvoice.customer?.phone ||
                            "-"}
                      </p>
                      <p className="text-sm text-slate-600">
                        Address:{" "}
                        {isPurchaseInvoice
                          ? billInvoice.vendor?.contactInfo?.address ||
                            billInvoice.vendor?.address ||
                            "-"
                          : billInvoice.customerId?.contactInfo?.address ||
                            billInvoice.customerId?.address ||
                            billInvoice.customer?.address ||
                            "-"}
                      </p>
                    </div>

                    <div className="rounded-xl border bg-slate-50 p-4">
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-teal-700">
                        Invoice Info
                      </h4>
                      <p className="text-sm text-slate-600">
                        Subtotal:{" "}
                        {formatCurrency(
                          Number(
                            billInvoice.subTotal ??
                              Math.max(
                                Number(billInvoice.totalAmount || 0) -
                                  Number(billInvoice.carage || 0),
                                0,
                              ),
                          ),
                          billInvoice.currency || "Rs",
                        )}
                      </p>
                      <p className="text-sm text-slate-600">
                        Carage:{" "}
                        {formatCurrency(
                          billInvoice.carage || 0,
                          billInvoice.currency || "Rs",
                        )}
                      </p>
                      <p className="text-sm text-slate-600">
                        Received Amount:{" "}
                        {formatCurrency(
                          receivedAmount || 0,
                          billInvoice.currency || "Rs",
                        )}
                      </p>
                      <p className="text-sm text-slate-600">
                        Remaining Amount:{" "}
                        {formatCurrency(
                          remainingAmount || 0,
                          billInvoice.currency || "Rs",
                        )}
                      </p>
                      <p className="text-sm text-slate-600">
                        Items: {(billInvoice.items || []).length}
                      </p>
                      <p className="text-sm text-slate-600">
                        Total Qty:{" "}
                        {(billInvoice.items || []).reduce(
                          (sum, item) => sum + Number(item.quantity || 0),
                          0,
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="overflow-hidden rounded-xl border">
                    <table className="w-full text-[15px]">
                      <thead className="bg-teal-700 text-white">
                        <tr>
                          <th className="px-4 py-3 text-left">#</th>
                          <th className="px-4 py-3 text-left">Product</th>
                          <th className="px-4 py-3 text-left">Code</th>
                          <th className="px-4 py-3 text-right">Qty</th>
                          <th className="px-4 py-3 text-right">Unit</th>
                          <th className="px-4 py-3 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(billInvoice.items || []).map((item, idx) => {
                          const qty = Number(item.quantity || 0);
                          const unitPrice = Number(
                            item.unitPrice || item.price || 0,
                          );
                          const total = Number(
                            item.total || qty * unitPrice || 0,
                          );
                          return (
                            <tr
                              key={`${item.name || item.product?.name || "item"}-${idx}`}
                              className="border-b last:border-b-0"
                            >
                              <td className="px-4 py-3 text-slate-500">
                                {idx + 1}
                              </td>
                              <td className="px-4 py-3 text-slate-800">
                                {item.name || item.product?.name || "Product"}
                              </td>
                              <td className="px-4 py-3 text-slate-600">
                                {item.code || item.productCode?.code || "-"}
                              </td>
                              <td className="px-4 py-3 text-right">{qty}</td>
                              <td className="px-4 py-3 text-right">
                                {formatCurrency(
                                  unitPrice,
                                  billInvoice.currency || "Rs",
                                )}
                              </td>
                              <td className="px-4 py-3 text-right">
                                {formatCurrency(
                                  total,
                                  billInvoice.currency || "Rs",
                                )}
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
                        <span>
                          {formatCurrency(
                            Number(
                              billInvoice.subTotal ??
                                Math.max(
                                  Number(billInvoice.totalAmount || 0) -
                                    Number(billInvoice.carage || 0),
                                  0,
                                ),
                            ),
                            billInvoice.currency || "Rs",
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Received</span>
                        <span>
                          {formatCurrency(
                            receivedAmount || 0,
                            billInvoice.currency || "Rs",
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Remaining</span>
                        <span>
                          {formatCurrency(
                            remainingAmount || 0,
                            billInvoice.currency || "Rs",
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between border-t pt-2 text-base font-semibold text-slate-800">
                        <span>Total</span>
                        <span>
                          {formatCurrency(
                            billInvoice.totalAmount || 0,
                            billInvoice.currency || "Rs",
                          )}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-3 border-t bg-slate-50 px-6 py-4 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  onClick={handlePrintBillOnly}
                  variant="primary"
                >
                  Print Bill
                </Button>
                {showGatePass && (
                  <Button
                    type="button"
                    onClick={handlePrintGatePassOnly}
                    variant="primary"
                  >
                    Print Gate Pass
                  </Button>
                )}
                <Button
                  type="button"
                  onClick={() => downloadInvoice(billInvoice)}
                  variant="outline"
                >
                  Download Bill
                </Button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default InvoicesPage;
