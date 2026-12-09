import { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import toast from "react-hot-toast";
import axiosInstance from "../lib/axios";
import { Pencil } from "lucide-react";
import DrawerPanel from "./DrawerPanel";
import { formatDateTimeLabel } from "../lib/dateFormat";

const LABEL = "mb-1.5 block text-[13px] font-medium text-souq-ink";
const FIELD =
  "min-h-[46px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]";

const num = (v) => Number(v || 0).toLocaleString();

const TYPE_PILL = {
  RECEIPT: "souq-pill-green",
  ADJUSTMENT: "souq-pill-blue",
  RESERVE: "souq-pill-amber",
  DISPATCH: "souq-pill-orange",
};

// Product detail panel: stock by warehouse, variants, recent movements and a
// manual "Adjust stock" form (goes through the inventory engine on the server).
function ProductDetailDrawer({ productId, open, onClose, canAdjust, onAdjusted, onEdit }) {
  const { warehouses } = useSelector((state) => state.warehouse);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ productCodeId: "", warehouseId: "", direction: "add", quantity: "", reason: "" });

  const load = useCallback(async () => {
    if (!productId) return;
    setLoading(true);
    try {
      const { data } = await axiosInstance.get(`product/${productId}/summary`);
      setSummary(data.summary);
    } catch (error) {
      toast.error(error?.response?.data?.message || "Could not load product details");
      setSummary(null);
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    if (open) {
      setAdjusting(false);
      load();
    } else {
      setSummary(null);
    }
  }, [open, load]);

  const startAdjust = () => {
    const firstCode = summary?.codes?.[0];
    const firstWarehouse = (warehouses || [])[0];
    setForm({
      productCodeId: firstCode?.id || "",
      warehouseId: firstWarehouse?.id || "",
      direction: "add",
      quantity: "",
      reason: "",
    });
    setAdjusting(true);
  };

  const submitAdjust = async (event) => {
    event.preventDefault();
    const qty = Number(form.quantity);
    if (!form.productCodeId || !form.warehouseId) return toast.error("Choose a variant and a warehouse");
    if (!Number.isFinite(qty) || qty <= 0) return toast.error("Enter a quantity greater than zero");
    if (!form.reason.trim()) return toast.error("Please give a reason");
    setSaving(true);
    try {
      await axiosInstance.post("inventory/adjust", {
        productCodeId: Number(form.productCodeId),
        warehouseId: Number(form.warehouseId),
        quantityDelta: form.direction === "remove" ? -qty : qty,
        reason: form.reason.trim(),
      });
      toast.success("Stock adjusted");
      setAdjusting(false);
      await load();
      onAdjusted?.();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Could not adjust stock");
    } finally {
      setSaving(false);
    }
  };

  const product = summary?.product;

  // Every warehouse is listed, including ones that hold none of this product.
  const stockByWarehouse = (warehouses || []).map((w) => {
    const row = (summary?.warehouses || []).find((x) => String(x.warehouseId) === String(w.id));
    return { warehouseId: w.id, warehouseName: w.name, available: row?.available || 0, reserved: row?.reserved || 0 };
  });

  return (
    <DrawerPanel
      open={open}
      title={product?.name || "Product details"}
      subtitle={product ? [product.code, product.categoryName].filter(Boolean).join(" · ") || undefined : undefined}
      onClose={onClose}
      showMinimize={false}
      widthClass="w-full sm:w-[480px]"
      bodyClassName="flex flex-col"
    >
      <div className="flex-1 overflow-y-auto p-6">
        {loading && !summary ? (
          <p className="py-10 text-center text-sm text-souq-muted">Loading…</p>
        ) : !summary ? (
          <p className="py-10 text-center text-sm text-souq-muted">No details available.</p>
        ) : adjusting ? (
          <form onSubmit={submitAdjust} className="space-y-4">
            <h3 className="text-base font-semibold text-souq-ink">Adjust stock</h3>
            <div>
              <label htmlFor="adj-code" className={LABEL}>Variant / code</label>
              <select id="adj-code" className={FIELD} value={form.productCodeId} onChange={(e) => setForm({ ...form, productCodeId: e.target.value })}>
                {summary.codes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code}{c.variantName ? ` — ${c.variantName}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="adj-wh" className={LABEL}>Warehouse</label>
              <select id="adj-wh" className={FIELD} value={form.warehouseId} onChange={(e) => setForm({ ...form, warehouseId: e.target.value })}>
                {(warehouses || []).map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="adj-dir" className={LABEL}>Change</label>
                <select id="adj-dir" className={FIELD} value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value })}>
                  <option value="add">Add stock</option>
                  <option value="remove">Remove stock</option>
                </select>
              </div>
              <div>
                <label htmlFor="adj-qty" className={LABEL}>Quantity</label>
                <input id="adj-qty" type="number" min="1" step="1" className={FIELD} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
              </div>
            </div>
            <div>
              <label htmlFor="adj-reason" className={LABEL}>Reason <span className="text-[#EE4445]">*</span></label>
              <textarea id="adj-reason" rows={3} maxLength={500} className={`${FIELD} py-3`} placeholder="e.g. Damaged in storage, count correction" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </div>
            <div className="flex gap-3 pt-2">
              <button type="button" onClick={() => setAdjusting(false)} className="min-h-[48px] flex-1 rounded-xl border border-souq-line bg-white text-sm font-semibold text-souq-ink hover:bg-souq-control">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="min-h-[48px] flex-1 rounded-xl bg-souq-primary text-sm font-semibold text-souq-on-brand hover:brightness-95 disabled:opacity-70">
                {saving ? "Saving…" : "Save adjustment"}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-6">
            <dl className="grid grid-cols-[130px_1fr] gap-y-3 text-[13.5px]">
              <dt className="text-souq-muted">Status</dt>
              <dd>
                {summary.totalQuantity <= 0 ? (
                  <span className="souq-pill souq-pill-red">Out of stock</span>
                ) : summary.totalQuantity < product.reorderLevel ? (
                  <span className="souq-pill souq-pill-amber">Low stock</span>
                ) : (
                  <span className="souq-pill souq-pill-green">In stock</span>
                )}
              </dd>
              <dt className="text-souq-muted">Total stock</dt>
              <dd className="font-medium tabular-nums">{num(summary.totalQuantity)} pcs</dd>
              <dt className="text-souq-muted">Reorder level</dt>
              <dd className="font-medium tabular-nums">{num(product.reorderLevel)}</dd>
              <dt className="text-souq-muted">Purchase price</dt>
              <dd className="font-medium tabular-nums">Rs {num(product.purchasePrice)}</dd>
              <dt className="text-souq-muted">Trade price</dt>
              <dd className="font-medium tabular-nums">Rs {num(product.tradePrice)}</dd>
              <dt className="text-souq-muted">Sale price</dt>
              <dd className="font-medium tabular-nums">Rs {num(product.salePrice)}</dd>
              {product.purchasePrice > 0 && (
                <>
                  <dt className="text-souq-muted">Margin</dt>
                  <dd className="font-medium">{Math.round(((product.salePrice - product.purchasePrice) / product.purchasePrice) * 100)}% over purchase</dd>
                </>
              )}
              <dt className="text-souq-muted">Units sold</dt>
              <dd className="font-medium tabular-nums">{num(summary.soldQuantity)}</dd>
            </dl>

            <section>
              <h3 className="souq-overline mb-2 flex items-center gap-3 after:h-px after:flex-1 after:bg-souq-teal/30">Stock by warehouse</h3>
              <ul>
                {stockByWarehouse.length === 0 && <li className="py-3 text-sm text-souq-muted">No warehouses yet.</li>}
                {stockByWarehouse.map((w) => (
                  <li key={w.warehouseId} className="flex items-center justify-between gap-3 border-b border-souq-divider py-3 text-[13.5px]">
                    <span>{w.warehouseName}</span>
                    <span className="tabular-nums">
                      <b className="font-semibold">{num(w.available)}</b>
                      {w.reserved > 0 && <span className="ml-2 text-xs font-normal text-souq-muted">+{num(w.reserved)} held</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            {(onEdit || canAdjust) && (
              <div className="flex flex-wrap gap-2.5">
                {onEdit && (
                  <button type="button" onClick={onEdit} className="flex min-h-[46px] items-center gap-2 rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">
                    <Pencil size={16} aria-hidden="true" /> Edit
                  </button>
                )}
                {canAdjust && (
                  <button type="button" onClick={startAdjust} className="min-h-[46px] rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">
                    Adjust stock
                  </button>
                )}
              </div>
            )}

            <section>
              <h3 className="souq-overline mb-2">Variants</h3>
              <ul className="divide-y divide-souq-divider rounded-2xl border border-souq-line">
                {summary.codes.length === 0 && <li className="px-4 py-3 text-sm text-souq-muted">No codes yet.</li>}
                {summary.codes.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3 text-[13.5px]">
                    <span className="min-w-0">
                      <span className="souq-code">{c.code}</span>
                      {c.variantName && <span className="ml-2 text-souq-ink-soft">{c.variantName}</span>}
                    </span>
                    <span className="font-semibold tabular-nums">{num(c.quantity)}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section>
              <h3 className="souq-overline mb-2">Recent movements</h3>
              <ul className="divide-y divide-souq-divider rounded-2xl border border-souq-line">
                {summary.transactions.length === 0 && <li className="px-4 py-3 text-sm text-souq-muted">No movements yet.</li>}
                {summary.transactions.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3 text-[13px]">
                    <span className="min-w-0">
                      <span className={`souq-pill ${TYPE_PILL[t.type] || "souq-pill-gray"}`}>{t.type}</span>
                      <span className="mt-1 block truncate text-xs text-souq-muted">
                        {[t.warehouseName, t.code, formatDateTimeLabel(t.createdAt)].filter(Boolean).join(" · ")}
                      </span>
                      {t.reason && <span className="block truncate text-xs text-souq-ink-soft">{t.reason}</span>}
                    </span>
                    <span className={`font-semibold tabular-nums ${Number(t.quantity) < 0 ? "text-[#C0243B]" : "text-[#167a47]"}`}>
                      {Number(t.quantity) > 0 ? "+" : ""}{num(t.quantity)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </div>
      {!adjusting && (
        <div className="border-t border-souq-divider px-6 py-4">
          <button type="button" onClick={onClose} className="min-h-[48px] w-full rounded-xl border border-souq-line bg-white text-sm font-semibold text-souq-ink hover:bg-souq-control">
            Close
          </button>
        </div>
      )}
    </DrawerPanel>
  );
}

export default ProductDetailDrawer;
