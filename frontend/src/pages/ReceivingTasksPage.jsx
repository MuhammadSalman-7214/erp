import React, { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { CheckCircle2, ChevronRight, Clock, PackageCheck, Plus, Search, Truck } from "lucide-react";
import Button from "../UI/Button";
import DrawerPanel from "../Components/DrawerPanel";
import { fetchWarehouses } from "../features/warehouseSlice";
import { fetchReceipts, createReceipt } from "../features/receivingSlice";
import { gettingallOrder } from "../features/orderSlice";
import { formatDateLabel } from "../lib/dateFormat";

const OPEN_ORDER_STATUSES = ["pending", "shipped", "partially_received"];

const RECEIPT_PILLS = {
  IN_PROGRESS: { label: "In progress", cls: "souq-pill-amber", Icon: Clock },
  COMPLETED: { label: "Completed", cls: "souq-pill-green", Icon: CheckCircle2 },
};

const KPI_STYLES = {
  teal: { hex: "#02C7B0", border: "#A9EBE3", wash: "#EAFAF8", glow: "radial-gradient(130% 85% at 0% 100%,rgba(2,199,176,.30),rgba(255,255,255,0) 62%),#FFFFFF" },
  blue: { hex: "#1998FD", border: "#B4DBFE", wash: "#EAF4FF", glow: "radial-gradient(130% 85% at 0% 100%,rgba(25,152,253,.28),rgba(255,255,255,0) 62%),#FFFFFF" },
  violet: { hex: "#7A5AF9", border: "#D0C5FD", wash: "#F2EEFF", glow: "radial-gradient(130% 85% at 0% 100%,rgba(122,90,249,.28),rgba(255,255,255,0) 62%),#FFFFFF" },
  orange: { hex: "#FE5B1E", border: "#FFC7AE", wash: "#FFF0E8", glow: "radial-gradient(130% 85% at 0% 100%,rgba(254,91,30,.26),rgba(255,255,255,0) 62%),#FFFFFF" },
};

const FIELD =
  "min-h-[48px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]";
const GRID = "grid grid-cols-[104px_96px_minmax(140px,1.2fr)_minmax(150px,1.2fr)_minmax(110px,0.9fr)_110px_120px_24px] gap-3 px-[22px]";

const ReceivingTasksPage = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { warehouses } = useSelector((state) => state.warehouse);
  const { user } = useSelector((state) => state.auth);
  const { receipts, isLoadingReceipts } = useSelector((state) => state.receiving);
  const { getorder } = useSelector((state) => state.order);

  const [selectedWarehouseId, setSelectedWarehouseId] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [isStarting, setIsStarting] = useState(false);
  const [startOpen, setStartOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  useEffect(() => {
    dispatch(fetchWarehouses());
    dispatch(fetchReceipts());
    dispatch(gettingallOrder({ pageSize: 100 }));
  }, [dispatch]);

  useEffect(() => {
    if (!selectedWarehouseId && warehouses.length) {
      // The warehouse this person manages comes first, then the default one.
      const managed = warehouses.find((w) => user?.id && Number(w.manager_user_id) === Number(user.id));
      const defaultWarehouse = managed || warehouses.find((w) => w.is_default) || warehouses[0];
      setSelectedWarehouseId(String(defaultWarehouse.id));
    }
  }, [warehouses, selectedWarehouseId, user?.id]);

  const eligibleOrders = useMemo(
    () => (getorder || []).filter((order) => OPEN_ORDER_STATUSES.includes(order.status)),
    [getorder],
  );

  const visibleReceipts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (receipts || []).filter((r) => {
      if (statusFilter && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(r.receipt_no || "").toLowerCase().includes(q) ||
        String(r.warehouseName || "").toLowerCase().includes(q)
      );
    });
  }, [receipts, query, statusFilter]);

  const kpis = [
    { label: "Receivings", hint: `${(receipts || []).filter((r) => r.status === "IN_PROGRESS").length} in progress`, value: receipts?.length || 0, accent: "teal", Icon: PackageCheck },
    { label: "Items accepted", hint: "added to stock", value: (receipts || []).reduce((sum, r) => sum + Number(r.acceptedQty || 0), 0), accent: "blue", Icon: CheckCircle2 },
    { label: "Awaiting delivery", hint: "purchase orders", value: eligibleOrders.length, accent: "violet", Icon: Truck },
  ];

  const handleStartReceipt = async () => {
    if (!selectedOrderId || !selectedWarehouseId) {
      toast.error("Choose a warehouse and a purchase order first");
      return;
    }
    setIsStarting(true);
    const result = await dispatch(
      createReceipt({ orderId: Number(selectedOrderId), warehouseId: Number(selectedWarehouseId) }),
    );
    setIsStarting(false);
    if (createReceipt.fulfilled.match(result)) {
      navigate(`/warehouse/receiving/${result.payload.receipt.id}`);
    } else if (result.payload?.existingReceiptId) {
      // One open receipt per order — resume it rather than failing.
      toast.success("This order already has a receipt in progress — resuming it");
      navigate(`/warehouse/receiving/${result.payload.existingReceiptId}`);
    } else {
      toast.error(result.payload || "Could not start goods receipt");
    }
  };

  return (
    <div className="flex min-h-[92vh] flex-col gap-[15px] bg-souq-page p-4 sm:p-5">
      <section aria-label="Receiving totals" className="grid grid-cols-1 gap-gutter sm:grid-cols-3">
        {kpis.map(({ label, hint, value, accent, Icon }) => {
          const style = KPI_STYLES[accent];
          return (
            <div key={label} className="flex flex-col gap-3 rounded-card border p-4" style={{ borderColor: style.border, background: style.glow }}>
              <div className="flex items-center gap-2.5 text-sm font-medium text-souq-ink">
                <span className="flex h-[38px] w-[38px] items-center justify-center rounded-xl" style={{ background: style.wash }}>
                  <Icon size={20} strokeWidth={2.1} color={style.hex} aria-hidden="true" />
                </span>
                {label}
              </div>
              <div className="flex items-end justify-between gap-2">
                <div className="text-[25px] font-semibold leading-none tracking-[-0.02em] text-souq-ink">{Number(value).toLocaleString()}</div>
                <span className="flex h-11 items-end gap-1.5" aria-hidden="true">
                  {[14, 22, 32].map((h) => (
                    <i key={h} className="block w-3.5 rounded-[5px]" style={{ height: h, background: style.hex + "40" }} />
                  ))}
                  <i className="block h-11 w-3.5 rounded-[5px]" style={{ background: "linear-gradient(180deg, " + style.hex + "99, " + style.hex + ")" }} />
                </span>
              </div>
              {hint && <div className="text-[12.5px] text-souq-muted">{hint}</div>}
            </div>
          );
        })}
      </section>

      <section aria-label="Filters" className="souq-card flex flex-wrap items-center gap-2.5 !px-3.5 !py-2.5">
        <label className="flex min-h-[48px] min-w-[220px] flex-[2_1_320px] items-center gap-2.5 rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9]">
          <Search size={18} className="shrink-0 text-souq-muted" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search receivings"
            placeholder="Search by receiving no. or warehouse"
            className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0"
          />
        </label>
        <select aria-label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="min-h-[48px] min-w-[170px] rounded-xl border border-souq-line bg-white px-3.5 text-sm font-medium text-souq-ink">
          <option value="">All statuses</option>
          <option value="IN_PROGRESS">In progress</option>
          <option value="COMPLETED">Completed</option>
        </select>
      </section>

      <section aria-label="Receiving history" className="souq-card !px-0 !pb-0">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 px-[22px]">
          <div>
            <h2 className="text-base font-semibold leading-[22px] text-souq-ink">Receiving history</h2>
            <p className="mt-[3px] text-[12.5px] text-souq-muted">Goods that arrived against purchase orders · {visibleReceipts.length} receivings</p>
          </div>
          <button
            type="button"
            onClick={() => setStartOpen(true)}
            className="flex min-h-[46px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink"
          >
            <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
            Start receiving
          </button>
        </div>
        {isLoadingReceipts ? (
          <p className="border-t border-souq-divider p-10 text-center text-sm text-souq-muted">Loading…</p>
        ) : visibleReceipts.length ? (
          <div className="overflow-x-auto">
            <div className="min-w-[960px]">
              <div className={`${GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-souq-muted`}>
                <span>Receiving</span>
                <span>Order</span>
                <span>Vendor</span>
                <span>Stored in</span>
                <span>Received by</span>
                <span>Date</span>
                <span>Status</span>
                <span className="sr-only">Open</span>
              </div>
              {visibleReceipts.map((receipt) => {
                const pill = RECEIPT_PILLS[receipt.status] || { label: receipt.status, cls: "souq-pill-gray", Icon: Clock };
                const PillIcon = pill.Icon;
                return (
                  <button
                    key={receipt.id}
                    type="button"
                    onClick={() => navigate(`/warehouse/receiving/${receipt.id}`)}
                    aria-label={`${receipt.receipt_no}. Open receiving`}
                    className={`${GRID} min-h-[60px] w-full items-center border-t border-souq-divider py-3 text-left text-[13.5px] text-souq-ink hover:bg-souq-hover focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-souq-blue-ink`}
                  >
                    <span><span className="souq-code">{receipt.receipt_no}</span></span>
                    <span>{receipt.order_id ? <span className="souq-code">PO-{receipt.order_id}</span> : <span className="text-souq-muted">—</span>}</span>
                    <span className="min-w-0 truncate">{receipt.vendorName || "—"}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{receipt.warehouseName || "—"}</span>
                      <span className="block truncate text-[12.5px] text-souq-muted">{receipt.locationNames || "—"}</span>
                    </span>
                    <span className="min-w-0 truncate">{receipt.receivedByName || "—"}</span>
                    <span className="text-souq-ink-soft">{formatDateLabel(receipt.createdAt)}</span>
                    <span><span className={`souq-pill ${pill.cls}`}><PillIcon aria-hidden="true" />{pill.label}</span></span>
                    <ChevronRight size={18} className="text-souq-muted" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="border-t border-souq-divider p-10 text-center text-sm text-souq-muted">No receiving tasks yet.</p>
        )}
      </section>

      <DrawerPanel
        open={startOpen}
        title="Start receiving"
        subtitle="Choose the purchase order that arrived"
        onClose={() => setStartOpen(false)}
        showMinimize={false}
        bodyClassName="flex flex-col"
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            handleStartReceipt();
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <div>
              <label htmlFor="rcv-order" className="mb-1.5 block text-[13px] font-medium text-souq-ink">Purchase order <span className="text-[#EE4445]">*</span></label>
              <select id="rcv-order" className={FIELD} value={selectedOrderId} onChange={(e) => setSelectedOrderId(e.target.value)}>
                <option value="">Choose order</option>
                {eligibleOrders.map((order) => (
                  <option key={order.id} value={order.id}>
                    PO-{order.id} — {order.status} — Rs {Number(order.totalAmount || 0).toLocaleString()}
                  </option>
                ))}
              </select>
              {!eligibleOrders.length && (
                <p className="mt-2 text-[12.5px] text-souq-muted">No purchase orders are currently open for receiving.</p>
              )}
            </div>
            <div>
              <label htmlFor="rcv-wh" className="mb-1.5 block text-[13px] font-medium text-souq-ink">Store in <span className="text-[#EE4445]">*</span></label>
              <select id="rcv-wh" className={FIELD} value={selectedWarehouseId} onChange={(e) => setSelectedWarehouseId(e.target.value)}>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
              <p className="mt-1.5 text-[12px] text-souq-muted">The warehouse that will hold the goods</p>
            </div>
          </div>
          <div className="flex gap-3 border-t border-souq-divider px-6 py-4">
            <button type="button" onClick={() => setStartOpen(false)} className="min-h-[48px] flex-1 rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">Cancel</button>
            <Button type="submit" size="lg" loading={isStarting} disabled={!eligibleOrders.length} className="flex-1">Continue</Button>
          </div>
        </form>
      </DrawerPanel>
    </div>
  );
};

export default ReceivingTasksPage;
