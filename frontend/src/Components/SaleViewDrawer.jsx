import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import axiosInstance from "../lib/axios";
import DrawerPanel from "./DrawerPanel";
import { formatDateLabel, formatDateTimeLabel } from "../lib/dateFormat";

const money = (v) => `Rs ${Number(v || 0).toLocaleString()}`;

const PAY_PILL = { paid: "souq-pill-green", partial: "souq-pill-amber", unpaid: "souq-pill-red" };
const FULFILL_PILL = { DISPATCHED: "souq-pill-green", CANCELLED: "souq-pill-gray", RESERVED: "souq-pill-amber", PICKED: "souq-pill-blue" };
const FULFILL_LABEL = { DISPATCHED: "Dispatched", CANCELLED: "Cancelled", RESERVED: "Reserved", PICKED: "Picked" };

// Read-only sale detail: items, totals, payments received and fulfillment.
function SaleViewDrawer({ saleId, open, onClose, onEdit, onReceivePayment, onViewInvoice, canEdit, canReceive }) {
  const [sale, setSale] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !saleId) {
      setSale(null);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    axiosInstance
      .get(`sales/${saleId}`)
      .then(({ data }) => !cancelled && setSale(data.sale))
      .catch((error) => {
        if (cancelled) return;
        toast.error(error?.response?.data?.message || "Could not load the sale");
        setSale(null);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, saleId]);

  const items = sale?.products || [];
  const label = sale?.invoiceNumber || sale?.temporaryNumber || (sale ? `Sale #${sale.id}` : "Sale");
  const due = Number(sale?.dueAmount || 0);

  return (
    <DrawerPanel
      open={open}
      title={label}
      subtitle={sale ? [sale.customerName || sale.customer?.name, formatDateLabel(sale.saleDate || sale.realSaleAt || sale.createdAt)].filter(Boolean).join(" · ") : undefined}
      onClose={onClose}
      showMinimize={false}
      widthClass="w-full sm:w-[480px]"
      bodyClassName="flex flex-col"
    >
      <div className="flex-1 overflow-y-auto p-6">
        {loading && !sale ? (
          <p className="py-10 text-center text-sm text-souq-muted">Loading…</p>
        ) : !sale ? (
          <p className="py-10 text-center text-sm text-souq-muted">No details available.</p>
        ) : (
          <div className="space-y-6">
            <dl className="grid grid-cols-[110px_1fr] items-center gap-y-3 text-[13.5px]">
              <dt className="text-souq-muted">Status</dt>
              <dd className="flex flex-wrap gap-2">
                <span className={`souq-pill ${sale.status === "cancelled" ? "souq-pill-gray" : PAY_PILL[sale.paymentStatus] || "souq-pill-gray"}`}>
                  {sale.status === "cancelled" ? "Cancelled" : sale.paymentStatus === "partial" ? "Partly paid" : sale.paymentStatus === "paid" ? "Paid" : "Unpaid"}
                </span>
                {sale.needsReview && <span className="souq-pill souq-pill-amber">Needs review</span>}
              </dd>
              <dt className="text-souq-muted">Customer</dt>
              <dd className="font-medium">{sale.customerName || sale.customer?.name || "—"}</dd>
              {sale.customer?.contactInfo?.phone && (
                <>
                  <dt className="text-souq-muted">Phone</dt>
                  <dd className="font-medium">{sale.customer.contactInfo.phone}</dd>
                </>
              )}
              {sale.customer?.contactInfo?.address && (
                <>
                  <dt className="text-souq-muted">Delivery to</dt>
                  <dd className="font-medium">{sale.customer.contactInfo.address}</dd>
                </>
              )}
              <dt className="text-souq-muted">Warehouse</dt>
              <dd className="font-medium">{sale.warehouse?.name || "Chosen at fulfillment"}</dd>
              <dt className="text-souq-muted">Dispatch</dt>
              <dd className="flex flex-wrap items-center gap-2">
                {sale.fulfillments.length === 0 && <span className="text-souq-muted">Not dispatched yet</span>}
                {sale.fulfillments.map((f) => (
                  <span key={f.id} className="inline-flex items-center gap-1.5">
                    <span className={`souq-pill ${FULFILL_PILL[f.status] || "souq-pill-blue"}`}>{FULFILL_LABEL[f.status] || f.status}</span>
                    <span className="souq-code">{f.fulfillment_no}</span>
                  </span>
                ))}
              </dd>
              <dt className="text-souq-muted">Invoice</dt>
              <dd>{sale.invoiceRef?.invoiceNumber ? <span className="souq-code">{sale.invoiceRef.invoiceNumber}</span> : <span className="text-souq-muted">—</span>}</dd>
              {sale.notes && (
                <>
                  <dt className="text-souq-muted">Note</dt>
                  <dd className="font-medium">{sale.notes}</dd>
                </>
              )}
            </dl>

            <section>
              <h3 className="souq-overline mb-2 flex items-center gap-3 after:h-px after:flex-1 after:bg-souq-teal/30">Items</h3>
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
                        <td className="px-3 py-3">
                          <span className="block font-medium">{item.product?.name || "Item"}</span>
                          {(item.productCode?.code || item.productCode?.variantName) && (
                            <span className="block text-xs text-souq-muted">{[item.productCode?.code, item.productCode?.variantName].filter(Boolean).join(" · ")}</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">{Number(item.quantity)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{money(item.price)}</td>
                        <td className="px-3 py-3 text-right font-semibold tabular-nums">{money(Number(item.price) * Number(item.quantity))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <dl className="mt-3 ml-auto grid max-w-[300px] gap-1.5 text-sm">
                {Number(sale.carage) > 0 && (
                  <div className="flex justify-between gap-6"><dt className="text-souq-muted">Carriage</dt><dd className="tabular-nums">{money(sale.carage)}</dd></div>
                )}
                <div className="flex justify-between gap-6"><dt>Total</dt><dd className="font-semibold tabular-nums">{money(sale.totalAmount)}</dd></div>
                <div className="flex justify-between gap-6"><dt>Paid</dt><dd className="tabular-nums">{money(sale.paidAmount)}</dd></div>
                <div className="flex justify-between gap-6 border-t border-souq-line pt-2"><dt className="font-bold">Due</dt><dd className="font-bold tabular-nums">{money(due)}</dd></div>
              </dl>
            </section>

            <section>
              <h3 className="souq-overline mb-2 flex items-center gap-3 after:h-px after:flex-1 after:bg-souq-teal/30">Payments received</h3>
              {sale.payments.length === 0 ? (
                <p className="text-[13.5px] text-souq-muted">No payment yet.</p>
              ) : (
                <ul className="divide-y divide-souq-divider">
                  {sale.payments.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
                      <span className="min-w-0">
                        <span className="block font-medium capitalize">{p.method || "cash"}</span>
                        <span className="block truncate text-xs text-souq-muted">{[formatDateTimeLabel(p.paidAt), p.reference].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span className="font-semibold tabular-nums text-[#167a47]">{money(p.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="flex flex-wrap gap-2.5">
              {canReceive && due > 0 && sale.status !== "cancelled" && (
                <button type="button" onClick={onReceivePayment} className="min-h-[46px] rounded-xl bg-souq-primary px-[18px] text-sm font-semibold text-souq-on-brand hover:brightness-95">
                  Receive payment
                </button>
              )}
              {onViewInvoice && (
                <button type="button" onClick={() => onViewInvoice(sale)} className="min-h-[46px] rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">
                  View invoice
                </button>
              )}
              {canEdit && !sale.fulfillments.some((f) => f.status !== "CANCELLED") && (
                <button type="button" onClick={() => onEdit(sale.id)} className="min-h-[46px] rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">
                  Edit
                </button>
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

export default SaleViewDrawer;
