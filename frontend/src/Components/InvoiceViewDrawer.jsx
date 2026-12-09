import { useEffect, useState } from "react";
import axiosInstance from "../lib/axios";
import DrawerPanel from "./DrawerPanel";
import { formatDateLabel, formatDateTimeLabel } from "../lib/dateFormat";

const money = (v) => `Rs ${Number(v || 0).toLocaleString()}`;

const STATUS_PILL = {
  draft: "souq-pill-gray",
  sent: "souq-pill-blue",
  paid: "souq-pill-green",
  partial: "souq-pill-amber",
  overdue: "souq-pill-red",
  cancelled: "souq-pill-gray",
};

const SectionTitle = ({ children }) => (
  <h3 className="souq-overline mb-2 flex items-center gap-3 after:h-px after:flex-1 after:bg-souq-teal/30">{children}</h3>
);

// Invoice detail panel: parties, items, totals, payments against it.
function InvoiceViewDrawer({ invoice, kind, open, onClose, onEdit, onPrint, onDownload, onPay }) {
  const [payments, setPayments] = useState([]);

  useEffect(() => {
    if (!open || !invoice?.id) {
      setPayments([]);
      return undefined;
    }
    let cancelled = false;
    axiosInstance
      .get("payment")
      .then(({ data }) => {
        if (cancelled) return;
        setPayments((data.payments || []).filter((p) => String(p.invoice?.id ?? p.invoice) === String(invoice.id)));
      })
      .catch(() => !cancelled && setPayments([]));
    return () => {
      cancelled = true;
    };
  }, [open, invoice?.id]);

  const isPurchase = kind === "purchase";
  const party = isPurchase ? invoice?.vendor : invoice?.customerId || invoice?.customer;
  const partyName = party?.name || invoice?.customer?.name || "—";
  const phone = party?.contactInfo?.phone || party?.contact_phone || party?.phone || invoice?.customer?.phone;
  const address = party?.contactInfo?.address || party?.contact_address || party?.address || invoice?.customer?.address;
  const items = Array.isArray(invoice?.items) ? invoice.items : [];
  const total = Number(invoice?.totalAmount || 0);
  const paid = Number(invoice?.paidAmount || 0);
  const due = Number(invoice?.dueAmount ?? Math.max(total - paid, 0));
  const status = String(invoice?.status || "").toLowerCase();

  return (
    <DrawerPanel
      open={open}
      title={invoice?.invoiceNumber || "Invoice"}
      subtitle={invoice ? [partyName, formatDateLabel(invoice.issueDate || invoice.createdAt)].filter(Boolean).join(" · ") : undefined}
      onClose={onClose}
      showMinimize={false}
      widthClass="w-full sm:w-[480px]"
      bodyClassName="flex flex-col"
    >
      <div className="flex-1 overflow-y-auto p-6">
        {!invoice ? (
          <p className="py-10 text-center text-sm text-souq-muted">No details available.</p>
        ) : (
          <div className="space-y-6">
            <dl className="grid grid-cols-[110px_1fr] items-center gap-y-3 text-[13.5px]">
              <dt className="text-souq-muted">Status</dt>
              <dd><span className={`souq-pill ${STATUS_PILL[status] || "souq-pill-gray"} capitalize`}>{invoice.status || "—"}</span></dd>
              <dt className="text-souq-muted">Type</dt>
              <dd><span className={`souq-pill ${isPurchase ? "souq-pill-purple" : "souq-pill-blue"}`}>{isPurchase ? "Purchase" : "Sale"}</span></dd>
              <dt className="text-souq-muted">{isPurchase ? "Vendor" : "Customer"}</dt>
              <dd className="font-medium">{partyName}</dd>
              {phone && (
                <>
                  <dt className="text-souq-muted">Phone</dt>
                  <dd className="font-medium">{phone}</dd>
                </>
              )}
              {address && (
                <>
                  <dt className="text-souq-muted">Address</dt>
                  <dd className="font-medium">{address}</dd>
                </>
              )}
              <dt className="text-souq-muted">Issued</dt>
              <dd className="font-medium">{formatDateLabel(invoice.issueDate || invoice.createdAt)}</dd>
              <dt className="text-souq-muted">Due date</dt>
              <dd className="font-medium">{invoice.dueDate ? formatDateLabel(invoice.dueDate) : "—"}</dd>
              {invoice.paymentMethod && (
                <>
                  <dt className="text-souq-muted">Payment method</dt>
                  <dd className="font-medium capitalize">{invoice.paymentMethod}</dd>
                </>
              )}
              {invoice.notes && (
                <>
                  <dt className="text-souq-muted">Note</dt>
                  <dd className="font-medium">{invoice.notes}</dd>
                </>
              )}
            </dl>

            <section>
              <SectionTitle>Items</SectionTitle>
              {items.length === 0 ? (
                <p className="text-[13.5px] text-souq-muted">No items on this invoice.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13.5px]">
                    <thead>
                      <tr className="bg-souq-subtle text-left text-[11.5px] font-semibold uppercase tracking-[0.06em] text-souq-muted">
                        <th className="px-3 py-2">Product</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-right">Price</th>
                        <th className="px-3 py-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item, index) => (
                        <tr key={index} className="border-b border-souq-divider">
                          <td className="px-3 py-3 font-medium">{item.name || "Item"}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{Number(item.quantity || 0)}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{money(item.unitPrice)}</td>
                          <td className="px-3 py-3 text-right font-semibold tabular-nums">{money(item.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <dl className="mt-3 ml-auto grid max-w-[300px] gap-1.5 text-sm">
                {Number(invoice.carage) > 0 && (
                  <div className="flex justify-between gap-6"><dt className="text-souq-muted">Carriage</dt><dd className="tabular-nums">{money(invoice.carage)}</dd></div>
                )}
                {Number(invoice.taxAmount) > 0 && (
                  <div className="flex justify-between gap-6"><dt className="text-souq-muted">Tax</dt><dd className="tabular-nums">{money(invoice.taxAmount)}</dd></div>
                )}
                {Number(invoice.discount) > 0 && (
                  <div className="flex justify-between gap-6"><dt className="text-souq-muted">Discount</dt><dd className="tabular-nums">−{money(invoice.discount)}</dd></div>
                )}
                <div className="flex justify-between gap-6"><dt>Total</dt><dd className="font-semibold tabular-nums">{money(total)}</dd></div>
                <div className="flex justify-between gap-6"><dt>Paid</dt><dd className="tabular-nums">{money(paid)}</dd></div>
                <div className="flex justify-between gap-6 border-t border-souq-line pt-2"><dt className="font-bold">Due</dt><dd className="font-bold tabular-nums">{money(due)}</dd></div>
              </dl>
            </section>

            <section>
              <SectionTitle>{isPurchase ? "Payments made" : "Payments received"}</SectionTitle>
              {payments.length === 0 ? (
                <p className="text-[13.5px] text-souq-muted">No payment yet.</p>
              ) : (
                <ul className="divide-y divide-souq-divider">
                  {payments.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
                      <span className="min-w-0">
                        <span className="block font-medium capitalize">{p.method || "cash"}</span>
                        <span className="block truncate text-xs text-souq-muted">{[formatDateTimeLabel(p.paidAt || p.createdAt), p.reference].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span className="font-semibold tabular-nums text-[#167a47]">{money(p.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="flex flex-wrap gap-2.5">
              {onPay && due > 0 && status !== "cancelled" && (
                <button type="button" onClick={() => onPay(invoice)} className="min-h-[46px] rounded-xl bg-souq-primary px-[18px] text-sm font-semibold text-souq-on-brand hover:brightness-95">
                  {isPurchase ? "Make payment" : "Receive payment"}
                </button>
              )}
              {onPrint && (
                <button type="button" onClick={() => onPrint(invoice)} className="min-h-[46px] rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">Print</button>
              )}
              {onDownload && (
                <button type="button" onClick={() => onDownload(invoice)} className="min-h-[46px] rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">Download</button>
              )}
              {onEdit && (
                <button type="button" onClick={() => onEdit(invoice)} className="min-h-[46px] rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">Edit</button>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="border-t border-souq-divider px-6 py-4">
        <button type="button" onClick={onClose} className="min-h-[48px] w-full rounded-xl border border-souq-line bg-white text-sm font-semibold text-souq-ink hover:bg-souq-control">
          Close
        </button>
      </div>
    </DrawerPanel>
  );
}

export default InvoiceViewDrawer;
