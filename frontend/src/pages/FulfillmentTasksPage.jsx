import React, { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import axiosInstance from "../lib/axios";
import { Ban, CheckCircle2, ClipboardList, Eye, ExternalLink, PackageCheck, Plus, Search, Send, ShoppingCart } from "lucide-react";
import Button from "../UI/Button";
import DrawerPanel from "../Components/DrawerPanel";
import KpiCard from "../Components/KpiCard";
import RowActionsMenu from "../Components/RowActionsMenu";
import { fetchWarehouses } from "../features/warehouseSlice";
import { fetchFulfillments, createFulfillment, fetchSaleSources } from "../features/fulfillmentSlice";
import { gettingallSales } from "../features/salesSlice";
import { formatDateLabel } from "../lib/dateFormat";

const OPEN_SALE_STATUSES = ["pending"];
const UNSENT = ["RESERVED", "PICKING", "PICKED"];

const STATUS_PILLS = {
  RESERVED: { label: "Reserved", cls: "souq-pill-blue", Icon: ClipboardList },
  PICKING: { label: "Picking", cls: "souq-pill-amber", Icon: PackageCheck },
  PICKED: { label: "Ready to dispatch", cls: "souq-pill-purple", Icon: PackageCheck },
  DISPATCHED: { label: "Dispatched", cls: "souq-pill-green", Icon: CheckCircle2 },
  CANCELLED: { label: "Cancelled", cls: "souq-pill-gray", Icon: Ban },
};

const FIELD =
  "min-h-[48px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]";
const GRID =
  "grid grid-cols-[96px_minmax(180px,1.5fr)_110px_80px_120px_150px_44px] gap-3 px-[22px]";
const FILTER_SELECT =
  "min-h-[48px] rounded-xl border-0 bg-souq-control px-3.5 text-sm text-souq-ink outline-none focus:shadow-[0_0_0_2px_#7A5AF9]";

const qtyOf = (f) => Number(f.totalQty || 0);

const FulfillmentTasksPage = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { warehouses } = useSelector((state) => state.warehouse);
  const { fulfillments, isLoadingFulfillments } = useSelector((state) => state.fulfillment);
  const { getallsales } = useSelector((state) => state.sales);

  const [selectedWarehouseId, setSelectedWarehouseId] = useState("");
  const [selectedSaleId, setSelectedSaleId] = useState("");
  const [isStarting, setIsStarting] = useState(false);
  // Warehouses that hold the chosen sale's items (null = not checked yet).
  const [sources, setSources] = useState(null);
  const [sourcesLoading, setSourcesLoading] = useState(false);
  const [sourcesError, setSourcesError] = useState("");
  const [startOpen, setStartOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [detailId, setDetailId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    dispatch(fetchWarehouses());
    dispatch(fetchFulfillments());
    dispatch(gettingallSales({ pageSize: 100 }));
  }, [dispatch]);

  // When a sale is chosen, look up which warehouses actually hold its items
  // and pre-select the best one (the default warehouse wins a tie).
  useEffect(() => {
    setSelectedWarehouseId("");
    setSourcesError("");
    if (!selectedSaleId) {
      setSources(null);
      return undefined;
    }
    let cancelled = false;
    setSourcesLoading(true);
    dispatch(fetchSaleSources(selectedSaleId)).then((result) => {
      if (cancelled) return;
      setSourcesLoading(false);
      if (fetchSaleSources.fulfilled.match(result)) {
        const list = result.payload;
        setSources(list);
        const best = list.find((source) => source.complete);
        if (best) setSelectedWarehouseId(String(best.id));
      } else {
        setSources([]);
        setSourcesError(result.payload || "Could not check stock for this sale");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [dispatch, selectedSaleId]);

  const completeSources = (sources || []).filter((source) => source.complete);

  // Line items for the detail drawer.
  useEffect(() => {
    if (detailId === null) {
      setDetail(null);
      return undefined;
    }
    let cancelled = false;
    setDetailLoading(true);
    axiosInstance
      .get(`fulfillment/${detailId}`)
      .then(({ data }) => !cancelled && setDetail(data))
      .catch((error) => {
        if (cancelled) return;
        toast.error(error?.response?.data?.message || "Could not load the fulfillment");
        setDetail(null);
      })
      .finally(() => !cancelled && setDetailLoading(false));
    return () => {
      cancelled = true;
    };
  }, [detailId]);

  const eligibleSales = useMemo(
    () => (getallsales || []).filter((sale) => OPEN_SALE_STATUSES.includes(sale.status)),
    [getallsales],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (fulfillments || []).filter((f) => {
      if (statusFilter && f.status !== statusFilter) return false;
      if (warehouseFilter && String(f.warehouse_id) !== warehouseFilter) return false;
      if (!q) return true;
      return [f.fulfillment_no, f.saleNumber, f.customerName, f.warehouseName].some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [fulfillments, query, statusFilter, warehouseFilter]);

  // Summary cards, each compared with last month by creation date.
  const kpis = useMemo(() => {
    const list = fulfillments || [];
    const now = new Date();
    const thisStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const lastStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
    const at = (f) => new Date(f.createdAt || 0).getTime();
    const change = (value) => {
      const cur = list.filter((f) => at(f) >= thisStart).reduce((sum, f) => sum + value(f), 0);
      const prev = list.filter((f) => at(f) >= lastStart && at(f) < thisStart).reduce((sum, f) => sum + value(f), 0);
      return prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null;
    };
    const is = (...statuses) => (f) => (statuses.includes(f.status) ? 1 : 0);
    const qtyIf = (statuses) => (f) => (statuses.includes(f.status) ? qtyOf(f) : 0);
    const total = (value) => list.reduce((sum, f) => sum + value(f), 0);
    return [
      { label: "Ready to dispatch", value: total(is("PICKED")), accent: "teal", Icon: ShoppingCart, delta: change(is("PICKED")) },
      { label: "To pick", value: total(is("RESERVED", "PICKING")), accent: "blue", Icon: ClipboardList, delta: change(is("RESERVED", "PICKING")) },
      { label: "Dispatched", value: total(is("DISPATCHED")), accent: "violet", Icon: Send, delta: change(is("DISPATCHED")) },
      { label: "Items waiting to send", value: total(qtyIf(UNSENT)), accent: "orange", Icon: PackageCheck, delta: change(qtyIf(UNSENT)) },
    ];
  }, [fulfillments]);

  const handleStartFulfillment = async () => {
    if (!selectedSaleId || !selectedWarehouseId) {
      toast.error("Choose a warehouse and a sale first");
      return;
    }
    setIsStarting(true);
    const result = await dispatch(
      createFulfillment({ saleId: Number(selectedSaleId), warehouseId: Number(selectedWarehouseId) }),
    );
    setIsStarting(false);
    if (createFulfillment.fulfilled.match(result)) {
      navigate(`/warehouse/fulfillment/${result.payload.fulfillment.id}`);
    } else {
      toast.error(result.payload || "Could not start fulfillment");
    }
  };

  const open = (f) => navigate(`/warehouse/fulfillment/${f.id}`);
  const current = detail?.fulfillment;
  const currentRow = (fulfillments || []).find((f) => f.id === detailId);
  const currentPill = STATUS_PILLS[current?.status] || { label: current?.status, cls: "souq-pill-gray" };

  return (
    <div className="flex min-h-[92vh] flex-col gap-[15px] bg-souq-page p-4 sm:p-5">
      <section aria-label="Fulfillment totals" className="grid grid-cols-1 gap-gutter sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <KpiCard key={kpi.label} {...kpi} />
        ))}
      </section>

      <section aria-label="Filters" className="souq-card flex flex-wrap items-center gap-2.5 !px-3.5 !py-2.5">
        <label className="flex min-h-[48px] min-w-[220px] flex-[2_1_320px] items-center gap-2.5 rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9]">
          <Search size={18} className="shrink-0 text-souq-muted" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search fulfillments"
            placeholder="Search sale, dispatch or customer"
            className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0"
          />
        </label>
        <select aria-label="Warehouse" value={warehouseFilter} onChange={(e) => setWarehouseFilter(e.target.value)} className={`${FILTER_SELECT} flex-[0_0_200px]`}>
          <option value="">All warehouses</option>
          {warehouses.map((w) => (
            <option key={w.id} value={String(w.id)}>{w.name}</option>
          ))}
        </select>
        <select aria-label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${FILTER_SELECT} flex-[0_0_170px]`}>
          <option value="">All statuses</option>
          {Object.entries(STATUS_PILLS).map(([value, { label }]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </section>

      <section aria-label="Fulfillment history" className="souq-card !px-0 !pb-0">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 px-[22px]">
          <div>
            <h2 className="text-base font-semibold leading-[22px] text-souq-ink">Sales to dispatch</h2>
            <p className="mt-[3px] text-[12.5px] text-souq-muted">Reserve, pick and dispatch each pending sale · {visible.length} fulfillments</p>
          </div>
          <button
            type="button"
            onClick={() => setStartOpen(true)}
            className="flex min-h-[46px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink"
          >
            <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
            Start fulfillment
          </button>
        </div>
        {isLoadingFulfillments ? (
          <p className="border-t border-souq-divider p-10 text-center text-sm text-souq-muted">Loading…</p>
        ) : visible.length ? (
          <div className="overflow-x-auto">
            <div className="min-w-[960px]">
              <div className={`${GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-souq-muted`}>
                <span>Sale</span>
                <span>Customer</span>
                <span>Dispatch no.</span>
                <span>Items</span>
                <span>Date</span>
                <span>Status</span>
                <span className="sr-only">Actions</span>
              </div>
              {visible.map((f) => {
                const pill = STATUS_PILLS[f.status] || { label: f.status, cls: "souq-pill-gray", Icon: ClipboardList };
                const PillIcon = pill.Icon;
                return (
                  <div
                    key={f.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`View details for ${f.fulfillment_no}`}
                    onClick={(event) => {
                      if (event.target.closest("button, a, [role=menu]")) return;
                      setDetailId(f.id);
                    }}
                    onKeyDown={(event) => {
                      if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                        event.preventDefault();
                        setDetailId(f.id);
                      }
                    }}
                    className={`${GRID} min-h-[60px] cursor-pointer items-center border-t border-souq-divider py-3 text-[13.5px] text-souq-ink hover:bg-souq-hover focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-souq-blue-ink`}
                  >
                    <span>{f.saleNumber ? <span className="souq-code">{f.saleNumber}</span> : <span className="text-souq-muted">—</span>}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{f.customerName || "—"}</span>
                      <span className="block truncate text-[12.5px] text-souq-muted">{f.customerAddress || f.warehouseName || ""}</span>
                    </span>
                    <span><span className="souq-code">{f.fulfillment_no}</span></span>
                    <span className="tabular-nums">{qtyOf(f).toLocaleString()}</span>
                    <span className="text-souq-ink-soft">{formatDateLabel(f.dispatched_at || f.createdAt)}</span>
                    <span><span className={`souq-pill ${pill.cls}`}><PillIcon aria-hidden="true" />{pill.label}</span></span>
                    <RowActionsMenu
                      label={`Actions for ${f.fulfillment_no}`}
                      items={[
                        { label: "View details", icon: Eye, onClick: () => setDetailId(f.id) },
                        { label: "Open fulfillment", icon: ExternalLink, onClick: () => open(f) },
                      ]}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="border-t border-souq-divider p-10 text-center text-sm text-souq-muted">No fulfillment tasks yet.</p>
        )}
      </section>

      <DrawerPanel
        open={detailId !== null}
        title={current?.fulfillment_no || currentRow?.fulfillment_no || "Fulfillment"}
        subtitle={currentRow ? [currentRow.saleNumber, currentRow.customerName].filter(Boolean).join(" · ") || undefined : undefined}
        onClose={() => setDetailId(null)}
        showMinimize={false}
        widthClass="w-full sm:w-[480px]"
        bodyClassName="flex flex-col"
      >
        <div className="flex-1 overflow-y-auto p-6">
          {detailLoading && !detail ? (
            <p className="py-10 text-center text-sm text-souq-muted">Loading…</p>
          ) : !detail || !currentRow ? (
            <p className="py-10 text-center text-sm text-souq-muted">No details available.</p>
          ) : (
            <div className="space-y-6">
              <dl className="grid grid-cols-[110px_1fr] items-center gap-y-3 text-[13.5px]">
                <dt className="text-souq-muted">Status</dt>
                <dd><span className={`souq-pill ${currentPill.cls}`}>{currentPill.label}</span></dd>
                <dt className="text-souq-muted">Customer</dt>
                <dd className="font-medium">{currentRow.customerName || "—"}</dd>
                {currentRow.customerAddress && (
                  <>
                    <dt className="text-souq-muted">Deliver to</dt>
                    <dd className="font-medium">{currentRow.customerAddress}</dd>
                  </>
                )}
                {currentRow.customerPhone && (
                  <>
                    <dt className="text-souq-muted">Phone</dt>
                    <dd className="font-medium">{currentRow.customerPhone}</dd>
                  </>
                )}
                <dt className="text-souq-muted">Sent from</dt>
                <dd className="font-medium">{currentRow.warehouseName || "—"}</dd>
                <dt className="text-souq-muted">Date</dt>
                <dd className="font-medium">{formatDateLabel(currentRow.dispatched_at || currentRow.createdAt)}</dd>
              </dl>

              <section>
                <h3 className="souq-overline mb-2 flex items-center gap-3 after:h-px after:flex-1 after:bg-souq-teal/30">Items</h3>
                <table className="w-full text-[13.5px]">
                  <thead>
                    <tr className="bg-souq-subtle text-left text-[11.5px] font-semibold uppercase tracking-[0.06em] text-souq-muted">
                      <th className="px-3 py-2">Product</th>
                      <th className="px-3 py-2 text-right">Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.lines.map((line) => (
                      <tr key={line.id} className="border-b border-souq-divider">
                        <td className="px-3 py-3">
                          <span className="block font-medium">{line.productName}</span>
                          {(line.productCodeValue || line.variantName) && (
                            <span className="block text-xs text-souq-muted">{[line.productCodeValue, line.variantName].filter(Boolean).join(" · ")}</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">{Number(line.quantity).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <button type="button" onClick={() => open(currentRow)} className="min-h-[46px] rounded-xl bg-souq-primary px-[18px] text-sm font-semibold text-souq-on-brand hover:brightness-95">
                {["DISPATCHED", "CANCELLED"].includes(currentRow.status) ? "Open fulfillment" : "Continue fulfillment"}
              </button>
            </div>
          )}
        </div>
        <div className="border-t border-souq-divider px-6 py-4">
          <button type="button" onClick={() => setDetailId(null)} className="min-h-[48px] w-full rounded-xl border border-souq-line bg-white text-sm font-semibold text-souq-ink hover:bg-souq-control">
            Close
          </button>
        </div>
      </DrawerPanel>

      <DrawerPanel
        open={startOpen}
        title="Start fulfillment"
        subtitle="Choose the sale to reserve, pick and dispatch"
        onClose={() => setStartOpen(false)}
        showMinimize={false}
        bodyClassName="flex flex-col"
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            handleStartFulfillment();
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <div>
              <label htmlFor="ful-sale" className="mb-1.5 block text-[13px] font-medium text-souq-ink">Sale <span className="text-[#EE4445]">*</span></label>
              <select id="ful-sale" className={FIELD} value={selectedSaleId} onChange={(e) => setSelectedSaleId(e.target.value)}>
                <option value="">Choose sale</option>
                {eligibleSales.map((sale) => (
                  <option key={sale.id} value={sale.id}>
                    {sale.invoiceNumber || sale.temporaryNumber || `Sale #${sale.id}`} — {sale.customerName} — Rs {Number(sale.totalAmount || 0).toLocaleString()}
                  </option>
                ))}
              </select>
              {!eligibleSales.length && (
                <p className="mt-2 text-[12.5px] text-souq-muted">No pending sales are currently open for fulfillment.</p>
              )}
            </div>
            <div>
              <label htmlFor="ful-wh" className="mb-1.5 block text-[13px] font-medium text-souq-ink">Send from <span className="text-[#EE4445]">*</span></label>
              <select
                id="ful-wh"
                className={FIELD}
                value={selectedWarehouseId}
                onChange={(e) => setSelectedWarehouseId(e.target.value)}
                disabled={!selectedSaleId || sourcesLoading || !completeSources.length}
              >
                {!selectedSaleId && <option value="">Choose a sale first</option>}
                {selectedSaleId && sourcesLoading && <option value="">Checking stock…</option>}
                {selectedSaleId && !sourcesLoading && !completeSources.length && <option value="">No warehouse has all items</option>}
                {completeSources.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
              {!selectedSaleId && <p className="mt-1.5 text-[12px] text-souq-muted">Only warehouses that hold this sale's items are offered</p>}
              {selectedSaleId && !sourcesLoading && completeSources.length > 0 && (
                <p className="mt-1.5 text-[12px] text-souq-muted">
                  {completeSources.length === 1 ? "Only this warehouse has all the items in stock" : `${completeSources.length} warehouses have all the items in stock`}
                </p>
              )}
              {selectedSaleId && !sourcesLoading && sources && !completeSources.length && (
                <div className="mt-2 rounded-xl border border-[#F0D58A] bg-[#FBF1D9] p-3 text-[12.5px] text-[#8A5A00]" role="alert">
                  {sourcesError ||
                    (sources.length
                      ? `No single warehouse has enough of every item. Partly in stock: ${sources.map((source) => source.name).join(", ")}. Move stock with a transfer or receive more, then try again.`
                      : "None of the items on this sale are in stock in any warehouse.")}
                </div>
              )}
            </div>
          </div>
          <div className="flex gap-3 border-t border-souq-divider px-6 py-4">
            <button type="button" onClick={() => setStartOpen(false)} className="min-h-[48px] flex-1 rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">Cancel</button>
            <Button type="submit" size="lg" loading={isStarting} disabled={!eligibleSales.length || !selectedWarehouseId} className="flex-1">Continue</Button>
          </div>
        </form>
      </DrawerPanel>
    </div>
  );
};

export default FulfillmentTasksPage;
