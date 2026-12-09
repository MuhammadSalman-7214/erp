import { useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import DrawerPanel from "./DrawerPanel";

const LABEL = "mb-1.5 block text-[13px] font-medium text-souq-ink";
const FIELD =
  "min-h-[46px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]";
const money = (n) => `Rs ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const blank = { name: "", quantity: "1", unitPrice: "" };

// Invoice line items: a compact list, with a drawer to add or change one item.
function InvoiceItemsSection({ items, setItems, disabled = false }) {
  const [drawer, setDrawer] = useState(null); // { index: number | null }
  const [form, setForm] = useState(blank);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!drawer) return;
    const current = drawer.index === null ? null : items[drawer.index];
    setForm(current ? { name: current.name || "", quantity: String(current.quantity ?? 1), unitPrice: String(current.unitPrice ?? "") } : blank);
    setError("");
    // Reset the form only when the drawer opens, not on every items change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawer]);

  const quantity = Number(form.quantity);
  const unitPrice = Number(form.unitPrice);
  const lineTotal = (quantity > 0 ? quantity : 0) * (unitPrice > 0 ? unitPrice : 0);

  const save = (event) => {
    event.preventDefault();
    const name = form.name.trim();
    if (!name) return setError("Enter the item name");
    if (!Number.isInteger(quantity) || quantity < 1) return setError("Quantity must be a whole number, 1 or more");
    if (form.unitPrice === "" || !(unitPrice >= 0)) return setError("Enter the unit price");
    const item = { name, quantity, unitPrice, total: quantity * unitPrice };
    setItems(drawer.index === null ? [...items, item] : items.map((existing, i) => (i === drawer.index ? item : existing)));
    setDrawer(null);
  };

  const grand = items.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unitPrice || 0), 0);

  return (
    <div className="mb-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-gray-800">Items</h2>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setDrawer({ index: null })}
          className="flex min-h-[44px] items-center gap-2 rounded-xl bg-souq-primary px-4 text-sm font-semibold text-souq-on-brand transition hover:brightness-95 disabled:opacity-60"
        >
          <Plus size={17} strokeWidth={2.4} aria-hidden="true" /> Add item
        </button>
      </div>

      {items.length === 0 ? (
        <p className="rounded-xl bg-souq-subtle px-4 py-6 text-center text-sm text-souq-muted">No items yet. Use “Add item” to add the first one.</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-souq-line">
          <div className="grid grid-cols-[1fr_64px_96px_104px_84px] gap-3 bg-souq-subtle px-4 py-2.5 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-souq-muted">
            <span>Item</span>
            <span className="text-right">Qty</span>
            <span className="text-right">Price</span>
            <span className="text-right">Total</span>
            <span className="sr-only">Actions</span>
          </div>
          {items.map((item, index) => (
            <div key={index} className="grid grid-cols-[1fr_64px_96px_104px_84px] items-center gap-3 border-t border-souq-divider px-4 py-2.5 text-[13.5px] text-souq-ink">
              <span className="truncate font-semibold">{item.name || "—"}</span>
              <span className="text-right tabular-nums">{Number(item.quantity).toLocaleString()}</span>
              <span className="text-right tabular-nums">{Number(item.unitPrice).toLocaleString()}</span>
              <span className="text-right font-semibold tabular-nums">{money(Number(item.quantity) * Number(item.unitPrice))}</span>
              <span className="flex justify-end gap-1.5">
                <button type="button" disabled={disabled} aria-label={`Edit ${item.name}`} onClick={() => setDrawer({ index })} className="flex h-9 w-9 items-center justify-center rounded-lg border border-souq-line text-souq-ink-soft hover:bg-souq-control">
                  <Pencil size={15} aria-hidden="true" />
                </button>
                <button type="button" disabled={disabled} aria-label={`Remove ${item.name}`} onClick={() => setItems(items.filter((_, i) => i !== index))} className="flex h-9 w-9 items-center justify-center rounded-lg border border-souq-line text-[#C0243B] hover:bg-[#FDECEE]">
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </span>
            </div>
          ))}
          <div className="flex justify-between border-t border-souq-divider bg-souq-subtle px-4 py-2.5 text-[13.5px] font-semibold text-souq-ink">
            <span>Items total</span>
            <span className="tabular-nums">{money(grand)}</span>
          </div>
        </div>
      )}

      <DrawerPanel
        open={Boolean(drawer)}
        title={drawer?.index === null ? "Add item" : "Edit item"}
        subtitle="One line on this invoice"
        onClose={() => setDrawer(null)}
        showMinimize={false}
        widthClass="w-full sm:w-[440px]"
      >
        {drawer && (
          <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              <div>
                <label htmlFor="ii-name" className={LABEL}>Item name <span className="text-[#EE4445]">*</span></label>
                <input id="ii-name" autoFocus maxLength={120} className={FIELD} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Electric phone" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ii-qty" className={LABEL}>Quantity <span className="text-[#EE4445]">*</span></label>
                  <input id="ii-qty" type="number" min="1" step="1" className={FIELD} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
                </div>
                <div>
                  <label htmlFor="ii-price" className={LABEL}>Unit price <span className="text-[#EE4445]">*</span></label>
                  <input id="ii-price" type="number" min="0" step="0.01" className={FIELD} value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: e.target.value })} placeholder="0.00" />
                </div>
              </div>
              <div className="flex items-center justify-between rounded-2xl bg-souq-subtle px-4 py-3.5">
                <span className="text-[13px] text-souq-muted">Line total</span>
                <span className="text-lg font-semibold tabular-nums text-souq-ink">{money(lineTotal)}</span>
              </div>
              {error && <p role="alert" className="souq-field-error">{error}</p>}
            </div>
            <div className="flex gap-3 border-t border-souq-divider p-4">
              <button type="button" onClick={() => setDrawer(null)} className="min-h-[48px] flex-1 rounded-xl border border-souq-line bg-white text-sm font-semibold text-souq-ink hover:bg-souq-control">Cancel</button>
              <button type="submit" className="min-h-[48px] flex-1 rounded-xl bg-souq-primary text-sm font-semibold text-souq-on-brand hover:brightness-95">{drawer.index === null ? "Add item" : "Save item"}</button>
            </div>
          </form>
        )}
      </DrawerPanel>
    </div>
  );
}

export default InvoiceItemsSection;
