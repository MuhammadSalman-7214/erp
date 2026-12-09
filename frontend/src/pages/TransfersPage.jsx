import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector, useDispatch } from "react-redux";
import toast from "react-hot-toast";
import { ArrowLeftRight, ArrowRight, Ban, Check, Eye, Package, PackageCheck, Plus, Search, Send, Trash2 } from "lucide-react";
import axiosInstance from "../lib/axios";
import DrawerPanel from "../Components/DrawerPanel";
import ConfirmModal from "../Components/ConfirmModal";
import RowActionsMenu from "../Components/RowActionsMenu";
import NoData from "../Components/NoData";
import KpiCard from "../Components/KpiCard";
import FormattedTime from "../lib/FormattedTime";
import { formatDateLabel } from "../lib/dateFormat";
import { fetchWarehouses } from "../features/warehouseSlice";
import { useRolePermissions } from "../hooks/useRolePermissions";

const GRID =
  "grid grid-cols-[104px_minmax(160px,1.3fr)_minmax(160px,1.3fr)_80px_120px_120px_44px] gap-3 px-[22px]";
const LABEL = "mb-1.5 block text-[13px] font-medium text-souq-ink";
const FIELD =
  "min-h-[46px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]";
const STATUS = {
  DRAFT: { label: "Draft", cls: "souq-pill-gray" },
  IN_TRANSIT: { label: "In transit", cls: "souq-pill-amber" },
  RECEIVED: { label: "Received", cls: "souq-pill-green" },
  CANCELLED: { label: "Cancelled", cls: "souq-pill-gray" },
};
const emptyForm = { fromWarehouseId: "", toWarehouseId: "", notes: "", lines: [] };

// Warehouse-to-warehouse transfers: draft -> sent (in transit) -> received.
function TransfersPage() {
  const dispatch = useDispatch();
  const { warehouses } = useSelector((state) => state.warehouse);
  const { hasPermission } = useRolePermissions();
  const canWrite = hasPermission("warehouse", "write");
  const canReceive = hasPermission("receiving", "write");

  const [transfers, setTransfers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [query, setQuery] = useState("");
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [codeQuery, setCodeQuery] = useState("");
  const [codeResults, setCodeResults] = useState([]);
  const [viewing, setViewing] = useState(null);
  const [confirm, setConfirm] = useState(null);

  const load = useCallback(async () => {
    try {
      const { data } = await axiosInstance.get("transfer");
      setTransfers(data.transfers || []);
    } catch (error) {
      toast.error(error?.response?.data?.message || "Could not load transfers");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    dispatch(fetchWarehouses());
    load();
  }, [dispatch, load]);

  // Code search for the "add item" box.
  useEffect(() => {
    const q = codeQuery.trim();
    if (!form || q.length < 2) {
      setCodeResults([]);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const { data } = await axiosInstance.get("product/searchproduct", { params: { query: q } });
        if (cancelled) return;
        const rows = [];
        (Array.isArray(data) ? data : []).forEach((product) =>
          (product.productCodes || []).forEach((code) =>
            rows.push({ id: code.id, code: code.code, variantName: code.variantName, name: product.name }),
          ),
        );
        setCodeResults(rows.slice(0, 8));
      } catch {
        if (!cancelled) setCodeResults([]);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [codeQuery, form]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transfers.filter(
      (t) =>
        (!statusFilter || t.status === statusFilter) &&
        (!warehouseFilter || String(t.from_warehouse_id) === warehouseFilter || String(t.to_warehouse_id) === warehouseFilter) &&
        (!q || String(t.transfer_no || "").toLowerCase().includes(q)),
    );
  }, [transfers, statusFilter, warehouseFilter, query]);

  // Summary cards, each with a change against last month (by creation date).
  const kpis = useMemo(() => {
    const now = new Date();
    const thisStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const lastStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
    const at = (t) => new Date(t.createdAt || 0).getTime();
    const change = (pick, value) => {
      const cur = transfers.filter((t) => at(t) >= thisStart).reduce((sum, t) => sum + value(t), 0);
      const prev = transfers.filter((t) => at(t) >= lastStart && at(t) < thisStart).reduce((sum, t) => sum + value(t), 0);
      return prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null;
    };
    const one = () => 1;
    const qty = (t) => Number(t.totalQuantity || 0);
    const transit = (t) => t.status === "IN_TRANSIT";
    const received = (t) => t.status === "RECEIVED";
    const count = (pred) => transfers.filter(pred).length;
    const sumQty = (pred) => transfers.filter(pred).reduce((sum, t) => sum + qty(t), 0);
    const only = (pred, value) => (t) => (pred(t) ? value(t) : 0);
    return [
      { label: "Transfers", value: transfers.length, accent: "teal", Icon: ArrowLeftRight, delta: change(null, one) },
      { label: "On the way", value: count(transit), accent: "blue", Icon: Send, delta: change(null, only(transit, one)) },
      { label: "Received", value: count(received), accent: "violet", Icon: Check, delta: change(null, only(received, one)) },
      { label: "Items on the way", value: sumQty(transit), accent: "orange", Icon: Package, delta: change(null, only(transit, qty)) },
    ];
  }, [transfers]);

  const addLine = (code) => {
    setForm((f) =>
      f.lines.some((l) => l.productCodeId === code.id)
        ? f
        : { ...f, lines: [...f.lines, { productCodeId: code.id, code: code.code, name: code.name, variantName: code.variantName, quantity: "1" }] },
    );
    setCodeQuery("");
    setCodeResults([]);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.fromWarehouseId || !form.toWarehouseId) return toast.error("Choose both warehouses");
    if (form.fromWarehouseId === form.toWarehouseId) return toast.error("Choose two different warehouses");
    if (!form.lines.length) return toast.error("Add at least one item");
    if (form.lines.some((l) => !(Number(l.quantity) > 0))) return toast.error("Every item needs a quantity above zero");
    setSaving(true);
    try {
      await axiosInstance.post("transfer", {
        fromWarehouseId: Number(form.fromWarehouseId),
        toWarehouseId: Number(form.toWarehouseId),
        notes: form.notes.trim(),
        lines: form.lines.map((l) => ({ productCodeId: l.productCodeId, quantity: Number(l.quantity) })),
      });
      toast.success("Transfer created as a draft");
      setForm(null);
      load();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Could not create the transfer");
    } finally {
      setSaving(false);
    }
  };

  const act = async (transfer, action) => {
    try {
      await axiosInstance.post(`transfer/${transfer.id}/${action}`);
      toast.success({ send: "Transfer sent — stock is in transit", receive: "Transfer received into the warehouse", cancel: "Transfer cancelled" }[action]);
      setViewing(null);
      load();
    } catch (error) {
      toast.error(error?.response?.data?.message || "That didn't work");
      load();
    }
  };

  const openView = async (transfer) => {
    try {
      const { data } = await axiosInstance.get(`transfer/${transfer.id}`);
      setViewing(data.transfer);
    } catch (error) {
      toast.error(error?.response?.data?.message || "Could not load the transfer");
    }
  };

  const menuFor = (t) =>
    [
      { label: "View details", icon: Eye, onClick: () => openView(t) },
      canWrite && t.status === "DRAFT" && { label: "Send", icon: Send, onClick: () => setConfirm({ t, action: "send" }) },
      canReceive && t.status === "IN_TRANSIT" && { label: "Receive", icon: PackageCheck, onClick: () => setConfirm({ t, action: "receive" }) },
      canWrite && ["DRAFT", "IN_TRANSIT"].includes(t.status) && { label: "Cancel transfer", icon: Ban, danger: true, onClick: () => setConfirm({ t, action: "cancel" }) },
    ].filter(Boolean);

  const CONFIRM_TEXT = {
    send: (t) => ({ title: "Send this transfer?", description: `${t.transfer_no}: stock leaves ${t.from_name} now and is held in transit until ${t.to_name} receives it.`, confirmText: "Send" }),
    receive: (t) => ({ title: "Receive this transfer?", description: `${t.transfer_no}: the stock is added to ${t.to_name}.`, confirmText: "Receive" }),
    cancel: (t) => ({ title: "Cancel this transfer?", description: t.status === "IN_TRANSIT" ? `${t.transfer_no}: the stock in transit goes back to ${t.from_name}.` : `${t.transfer_no} will be cancelled.`, confirmText: "Cancel transfer" }),
  };
  const confirmText = confirm ? CONFIRM_TEXT[confirm.action](confirm.t) : null;

  return (
    <div className="min-h-[92vh] bg-souq-page p-4 sm:p-5">
      <div className="mb-[15px] grid grid-cols-1 gap-gutter sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <KpiCard key={kpi.label} {...kpi} />
        ))}
      </div>

      <section aria-label="Filters" className="souq-card mb-[15px] flex flex-wrap items-center gap-2.5 !px-3.5 !py-2.5">
        <label className="flex min-h-[48px] min-w-[220px] flex-[2_1_320px] items-center gap-2.5 rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9]">
          <Search size={18} className="shrink-0 text-souq-muted" aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={60} aria-label="Search transfers" placeholder="Search transfer number" className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0" />
        </label>
        <select value={warehouseFilter} onChange={(e) => setWarehouseFilter(e.target.value)} aria-label="Warehouse" className="min-h-[48px] flex-[0_0_200px] rounded-xl border-0 bg-souq-control px-3.5 text-sm text-souq-ink outline-none focus:shadow-[0_0_0_2px_#7A5AF9]">
          <option value="">All warehouses</option>
          {(warehouses || []).map((w) => (
            <option key={w.id} value={String(w.id)}>{w.name}</option>
          ))}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Status" className="min-h-[48px] flex-[0_0_170px] rounded-xl border-0 bg-souq-control px-3.5 text-sm text-souq-ink outline-none focus:shadow-[0_0_0_2px_#7A5AF9]">
          <option value="">All statuses</option>
          {Object.entries(STATUS).map(([value, { label }]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </section>

      <section aria-label="Transfers" className="souq-card !px-0 !pb-0">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 px-[22px]">
          <div>
            <h2 className="text-base font-semibold leading-[22px] text-souq-ink">Transfers</h2>
            <p className="mt-[3px] text-[12.5px] text-souq-muted">Move stock from one warehouse to another</p>
          </div>
          {canWrite && (
            <button type="button" onClick={() => setForm(emptyForm)} className="flex min-h-[46px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand transition hover:brightness-95">
              <Plus size={18} strokeWidth={2.4} aria-hidden="true" /> New transfer
            </button>
          )}
        </div>

        {loading ? (
          <p className="border-t border-souq-divider p-10 text-center text-sm text-souq-muted">Loading…</p>
        ) : shown.length === 0 ? (
          <div className="border-t border-souq-divider p-10">
            <NoData title="No transfers yet" description="Create a transfer to move stock from one warehouse to another." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[860px]">
              <div className={`${GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-souq-muted`}>
                <span>Number</span>
                <span>From</span>
                <span>To</span>
                <span>Items</span>
                <span>Date</span>
                <span>Status</span>
                <span className="sr-only">Actions</span>
              </div>
              {shown.map((t) => {
                const st = STATUS[t.status] || STATUS.DRAFT;
                return (
                  <div
                    key={t.id}
                    role="button"
                    tabIndex={0}
                    onClick={(event) => {
                      if (event.target.closest("button, a, [role=menu]")) return;
                      openView(t);
                    }}
                    onKeyDown={(event) => {
                      if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                        event.preventDefault();
                        openView(t);
                      }
                    }}
                    className={`${GRID} cursor-pointer items-center border-t border-souq-divider py-3 text-[13.5px] text-souq-ink hover:bg-souq-hover`}
                  >
                    <span><span className="souq-code">{t.transfer_no}</span></span>
                    <span className="truncate font-semibold">{t.from_name}</span>
                    <span className="truncate font-semibold">{t.to_name}</span>
                    <span className="tabular-nums">{Number(t.totalQuantity).toLocaleString()}</span>
                    <span className="text-souq-ink-soft">{formatDateLabel(t.createdAt)}</span>
                    <span><span className={`souq-pill ${st.cls}`}>{st.label}</span></span>
                    <RowActionsMenu label={`Actions for ${t.transfer_no}`} items={menuFor(t)} />
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <DrawerPanel open={Boolean(form)} title="New transfer" subtitle="Saved as a draft until you send it" onClose={() => setForm(null)} showMinimize={false} widthClass="w-full sm:w-[520px]">
        {form && (
          <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tr-from" className={LABEL}>From <span className="text-[#EE4445]">*</span></label>
                  <select id="tr-from" className={FIELD} value={form.fromWarehouseId} onChange={(e) => setForm({ ...form, fromWarehouseId: e.target.value })}>
                    <option value="">Select</option>
                    {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="tr-to" className={LABEL}>To <span className="text-[#EE4445]">*</span></label>
                  <select id="tr-to" className={FIELD} value={form.toWarehouseId} onChange={(e) => setForm({ ...form, toWarehouseId: e.target.value })}>
                    <option value="">Select</option>
                    {warehouses.filter((w) => String(w.id) !== form.fromWarehouseId).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                </div>
              </div>

              <div className="relative">
                <label htmlFor="tr-add" className={LABEL}>Add item</label>
                <div className="flex min-h-[46px] items-center gap-2.5 rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9]">
                  <Search size={16} className="text-souq-muted" aria-hidden="true" />
                  <input id="tr-add" value={codeQuery} onChange={(e) => setCodeQuery(e.target.value)} placeholder="Search product name or code" autoComplete="off" className="min-w-0 flex-1 border-0 bg-transparent text-sm outline-none placeholder:text-souq-muted focus:ring-0" />
                </div>
                {codeResults.length > 0 && (
                  <ul className="absolute left-0 right-0 top-full z-10 mt-1 max-h-60 overflow-y-auto rounded-2xl border border-souq-line bg-white p-1.5 shadow-[0_16px_40px_rgba(28,48,62,0.16)]">
                    {codeResults.map((c) => (
                      <li key={c.id}>
                        <button type="button" onClick={() => addLine(c)} className="flex min-h-[44px] w-full flex-col items-start justify-center rounded-xl px-3 text-left hover:bg-souq-control">
                          <span className="text-sm font-semibold text-souq-ink">{c.name}</span>
                          <span className="text-xs text-souq-muted">{[c.code, c.variantName].filter(Boolean).join(" · ")}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <ul className="divide-y divide-souq-divider rounded-2xl border border-souq-line">
                {form.lines.length === 0 && <li className="px-4 py-3 text-sm text-souq-muted">No items added yet.</li>}
                {form.lines.map((l) => (
                  <li key={l.productCodeId} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold">{l.name}</span>
                      <span className="block truncate text-xs text-souq-muted">{[l.code, l.variantName].filter(Boolean).join(" · ")}</span>
                    </span>
                    <input type="number" min="1" step="1" aria-label={`Quantity for ${l.name}`} value={l.quantity} onChange={(e) => setForm({ ...form, lines: form.lines.map((x) => (x.productCodeId === l.productCodeId ? { ...x, quantity: e.target.value } : x)) })} className="min-h-[44px] w-24 rounded-xl border border-souq-line px-3 text-right text-sm outline-none focus:border-souq-teal" />
                    <button type="button" aria-label={`Remove ${l.name}`} onClick={() => setForm({ ...form, lines: form.lines.filter((x) => x.productCodeId !== l.productCodeId) })} className="flex h-11 w-11 items-center justify-center rounded-xl border border-souq-line text-[#C0243B] hover:bg-[#FDECEE]">
                      <Trash2 size={17} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>

              <div>
                <label htmlFor="tr-notes" className={LABEL}>Note</label>
                <textarea id="tr-notes" rows={2} maxLength={1000} className={`${FIELD} py-3`} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional" />
              </div>
            </div>
            <div className="flex gap-3 border-t border-souq-divider p-4">
              <button type="button" onClick={() => setForm(null)} className="min-h-[48px] flex-1 rounded-xl border border-souq-line bg-white text-sm font-semibold text-souq-ink hover:bg-souq-control">Cancel</button>
              <button type="submit" disabled={saving} className="min-h-[48px] flex-1 rounded-xl bg-souq-primary text-sm font-semibold text-souq-on-brand hover:brightness-95 disabled:opacity-70">{saving ? "Saving…" : "Create draft"}</button>
            </div>
          </form>
        )}
      </DrawerPanel>

      <DrawerPanel open={Boolean(viewing)} title={viewing?.transfer_no || "Transfer"} subtitle="Transfer record" onClose={() => setViewing(null)} showMinimize={false} widthClass="w-full sm:w-[520px]" bodyClassName="flex flex-col">
        {viewing && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-[13.5px]">
              <div className="flex items-center justify-between gap-3">
                <span className={`souq-pill ${(STATUS[viewing.status] || STATUS.DRAFT).cls}`}>{(STATUS[viewing.status] || STATUS.DRAFT).label}</span>
                <span className="text-souq-muted">
                  {Number(viewing.lines.length)} item{viewing.lines.length === 1 ? "" : "s"} · {viewing.lines.reduce((sum, l) => sum + Number(l.quantity || 0), 0).toLocaleString()} units
                </span>
              </div>

              <div className="flex items-center gap-3 rounded-2xl bg-souq-subtle p-4">
                <div className="min-w-0 flex-1">
                  <p className="souq-overline">From</p>
                  <p className="mt-1 truncate font-semibold text-souq-ink">{viewing.from_name}</p>
                </div>
                <ArrowRight size={18} className="shrink-0 text-souq-muted" aria-hidden="true" />
                <div className="min-w-0 flex-1 text-right">
                  <p className="souq-overline">To</p>
                  <p className="mt-1 truncate font-semibold text-souq-ink">{viewing.to_name}</p>
                </div>
              </div>

              <ol className="space-y-2.5">
                {[
                  { label: "Created", at: viewing.createdAt, done: true },
                  { label: "Sent", at: viewing.sent_at, done: Boolean(viewing.sent_at) },
                  { label: "Received", at: viewing.received_at, done: Boolean(viewing.received_at) },
                ].map((step) => (
                  <li key={step.label} className="flex items-center gap-3">
                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${step.done ? "bg-souq-teal text-white" : "border border-souq-line bg-white"}`}>
                      {step.done && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                    </span>
                    <span className={step.done ? "font-medium text-souq-ink" : "text-souq-muted"}>{step.label}</span>
                    <span className="ml-auto text-souq-ink-soft">{step.at ? <FormattedTime timestamp={step.at} /> : "—"}</span>
                  </li>
                ))}
                {viewing.status === "CANCELLED" && (
                  <li className="flex items-center gap-3">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#C0243B] text-white"><Ban size={11} aria-hidden="true" /></span>
                    <span className="font-medium text-souq-ink">Cancelled</span>
                  </li>
                )}
              </ol>

              {viewing.notes && (
                <div>
                  <h3 className="souq-overline mb-1.5">Note</h3>
                  <p className="rounded-xl bg-souq-subtle px-4 py-3 text-souq-ink">{viewing.notes}</p>
                </div>
              )}

              <div>
                <div className="mb-2 flex items-center gap-3">
                  <h3 className="souq-overline">Items</h3>
                  <span className="h-px flex-1 bg-souq-divider" />
                </div>
                <div className="overflow-hidden rounded-2xl border border-souq-line">
                  <div className="grid grid-cols-[1fr_80px] gap-3 bg-souq-subtle px-4 py-2.5 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-souq-muted">
                    <span>Product</span>
                    <span className="text-right">Qty</span>
                  </div>
                  {viewing.lines.map((l) => (
                    <div key={l.id} className="grid grid-cols-[1fr_80px] items-center gap-3 border-t border-souq-divider px-4 py-3">
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{l.productName || "Item"}</span>
                        <span className="block truncate text-xs text-souq-muted">{[l.code, l.variantName].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span className="text-right font-semibold tabular-nums">{Number(l.quantity).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 border-t border-souq-divider px-6 py-4">
              {canWrite && ["DRAFT", "IN_TRANSIT"].includes(viewing.status) && (
                <button type="button" onClick={() => setConfirm({ t: viewing, action: "cancel" })} className="min-h-[48px] rounded-xl border border-souq-line bg-white px-4 text-sm font-semibold text-[#C0243B] hover:bg-[#FDECEE]">
                  Cancel transfer
                </button>
              )}
              <button type="button" onClick={() => setViewing(null)} className="min-h-[48px] flex-1 rounded-xl border border-souq-line bg-white px-4 text-sm font-semibold text-souq-ink hover:bg-souq-control">
                Close
              </button>
              {canWrite && viewing.status === "DRAFT" && (
                <button type="button" onClick={() => setConfirm({ t: viewing, action: "send" })} className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-souq-primary px-4 text-sm font-semibold text-souq-on-brand hover:brightness-95">
                  <Send size={16} aria-hidden="true" /> Send
                </button>
              )}
              {canReceive && viewing.status === "IN_TRANSIT" && (
                <button type="button" onClick={() => setConfirm({ t: viewing, action: "receive" })} className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-souq-primary px-4 text-sm font-semibold text-souq-on-brand hover:brightness-95">
                  <PackageCheck size={16} aria-hidden="true" /> Receive
                </button>
              )}
            </div>
          </div>
        )}
      </DrawerPanel>

      <ConfirmModal
        open={Boolean(confirm)}
        title={confirmText?.title}
        description={confirmText?.description}
        confirmText={confirmText?.confirmText}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const { t, action } = confirm;
          setConfirm(null);
          act(t, action);
        }}
      />
    </div>
  );
}

export default TransfersPage;
