import { useEffect, useState } from "react";
import { Pencil, Receipt } from "lucide-react";
import axiosInstance from "../lib/axios";
import DrawerPanel from "./DrawerPanel";
import FormattedTime from "../lib/FormattedTime";

const money = (n) => `Rs ${Number(n || 0).toLocaleString()}`;

// One customer's record: contact details, what they still owe, and their sales.
function CustomerRecordDrawer({ customer, summary, open, onClose, onEdit, onOpenFull, onPay }) {
  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(false);
  const id = customer?.id;

  useEffect(() => {
    if (!open || !id || String(id).startsWith("offline:")) {
      setSales([]);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    axiosInstance
      .get(`/sales/customer/${id}`)
      .then((res) => !cancelled && setSales(res.data?.sales || []))
      .catch(() => !cancelled && setSales([]))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, id]);

  const info = customer?.contactInfo || {};
  const remaining = Number(summary?.remainingAmount || 0);
  const rows = [
    ["Phone", info.phone],
    ["City", info.city],
    ["Address", info.address],
    ["Email", info.email || customer?.email],
  ];

  return (
    <DrawerPanel
      open={open}
      title={customer?.name || "Customer"}
      subtitle={["Customer", info.city].filter(Boolean).join(" · ")}
      onClose={onClose}
      showMinimize={false}
      bodyClassName="flex flex-col"
    >
      {customer && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto px-6 py-5 text-[13.5px]">
            <dl className="space-y-3">
              {rows.map(([label, value]) => (
                <div key={label} className="grid grid-cols-[110px_1fr] gap-3">
                  <dt className="text-souq-muted">{label}</dt>
                  <dd className="break-words font-medium text-souq-ink">{value || "—"}</dd>
                </div>
              ))}
              <div className="grid grid-cols-[110px_1fr] gap-3">
                <dt className="text-souq-muted">Outstanding</dt>
                <dd className={`font-semibold tabular-nums ${remaining > 0 ? "text-[#C0243B]" : "text-souq-ink"}`}>{remaining > 0 ? money(remaining) : "No dues"}</dd>
              </div>
            </dl>

            <div className="mb-2 mt-7 flex items-center gap-3">
              <h3 className="souq-overline">Sales</h3>
              <span className="h-px flex-1 bg-souq-divider" />
            </div>
            {loading ? (
              <p className="py-4 text-sm text-souq-muted">Loading…</p>
            ) : sales.length === 0 ? (
              <p className="rounded-xl bg-souq-subtle px-4 py-4 text-center text-[13px] text-souq-muted">No sales yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[320px] text-left">
                  <thead>
                    <tr className="bg-souq-subtle text-[11.5px] font-semibold uppercase tracking-[0.06em] text-souq-muted">
                      <th className="px-4 py-2.5 font-semibold">No.</th>
                      <th className="px-4 py-2.5 font-semibold">Date</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sales.map((sale) => (
                      <tr key={sale.id} className="border-t border-souq-divider">
                        <td className="px-4 py-2.5">
                          <span className="souq-code">{sale.saleNumber || sale.invoiceNumber || `#${sale.id}`}</span>
                        </td>
                        <td className="px-4 py-2.5 text-souq-ink-soft">
                          <FormattedTime timestamp={sale.createdAt} />
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{money(sale.totalAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-5 flex flex-wrap gap-2">
              {onEdit && (
                <button type="button" onClick={onEdit} className="flex min-h-[44px] items-center gap-2 rounded-xl border border-souq-line bg-white px-4 text-[13px] font-semibold text-souq-ink hover:bg-souq-control">
                  <Pencil size={15} aria-hidden="true" />
                  Edit
                </button>
              )}
              <button type="button" onClick={onOpenFull} className="flex min-h-[44px] items-center gap-2 rounded-xl border border-souq-line bg-white px-4 text-[13px] font-semibold text-souq-ink hover:bg-souq-control">
                <Receipt size={15} aria-hidden="true" />
                Open ledger
              </button>
              {onPay && (
                <button type="button" onClick={onPay} className="min-h-[44px] rounded-xl bg-souq-primary px-4 text-[13px] font-semibold text-souq-on-brand hover:brightness-95">
                  Receive payment
                </button>
              )}
            </div>
          </div>
          <div className="border-t border-souq-divider px-6 py-4">
            <button type="button" onClick={onClose} className="min-h-[48px] w-full rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">
              Close
            </button>
          </div>
        </div>
      )}
    </DrawerPanel>
  );
}

export default CustomerRecordDrawer;
