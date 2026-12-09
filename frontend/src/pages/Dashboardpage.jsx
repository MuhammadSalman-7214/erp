import React, { useEffect, useMemo, useState } from "react";
import axiosInstance from "../lib/axios";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import toast from "react-hot-toast";
import { Bar } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Tooltip,
  Legend,
} from "chart.js";
import {
  AlertCircle,
  ChevronRight,
  Clipboard,
  CreditCard,
  Flame,
  Landmark,
  Package,
  PackageX,
  ShoppingBag,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Wallet,
  ArrowDown,
  ArrowUp,
} from "lucide-react";
import { dashboardShowFinancialAmountsStorageKey } from "../features/dashboardSlice";
import BusinessInsightPopup from "../Components/BusinessInsightPopup";
import { useRolePermissions } from "../hooks/useRolePermissions";

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Tooltip,
  Legend,
);

// Brand colours (InventorySouq design system): teal = sales, violet = purchases.
const chartTooltip = (enabled) => ({
  enabled,
  backgroundColor: "#1D1F23",
  padding: 12,
  titleColor: "#fff",
  bodyColor: "#fff",
  cornerRadius: 10,
});

const chartScales = {
  x: {
    grid: { display: false },
    border: { display: false },
    ticks: { color: "#5E636B", font: { size: 12 } },
  },
  y: {
    beginAtZero: true,
    grid: { color: "#EDF0F3" },
    border: { display: false },
    ticks: { color: "#5E636B", font: { size: 12 } },
  },
};

const RANGE_OPTIONS = [
  { value: "today", label: "Today" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
];

const KPI_STYLES = {
  teal: {
    hex: "#02C7B0",
    wash: "#EAFAF8",
    border: "#A9EBE3",
    glow: "radial-gradient(130% 85% at 0% 100%, rgba(2,199,176,.30), rgba(255,255,255,0) 62%), #FFFFFF",
  },
  blue: {
    hex: "#1998FD",
    wash: "#EAF4FF",
    border: "#B4DBFE",
    glow: "radial-gradient(130% 85% at 0% 100%, rgba(25,152,253,.28), rgba(255,255,255,0) 62%), #FFFFFF",
  },
  violet: {
    hex: "#7A5AF9",
    wash: "#F2EEFF",
    border: "#D0C5FD",
    glow: "radial-gradient(130% 85% at 0% 100%, rgba(122,90,249,.28), rgba(255,255,255,0) 62%), #FFFFFF",
  },
  orange: {
    hex: "#FE5B1E",
    wash: "#FFF0E8",
    border: "#FFC7AE",
    glow: "radial-gradient(130% 85% at 0% 100%, rgba(254,91,30,.26), rgba(255,255,255,0) 62%), #FFFFFF",
  },
};

const LOW_STOCK_LIMIT = 50;
const LOW_GRID = "grid grid-cols-[minmax(150px,1.4fr)_minmax(140px,1fr)_110px_20px] gap-3 px-[22px]";

// Semicircle gauge split by product health: well stocked / low / out.
const StockGauge = ({ ok, low, out }) => {
  const total = ok + low + out;
  const radius = 90;
  const length = Math.PI * radius;
  const path = "M 10 100 A 90 90 0 0 1 190 100";
  let offset = 0;
  const segments = [
    [ok, "#22B26B"],
    [low, "#F08A1C"],
    [out, "#EE4445"],
  ].map(([count, color]) => {
    const size = total ? (count / total) * length : 0;
    const segment = { color, size, offset };
    offset += size;
    return segment;
  });
  return (
    <svg viewBox="0 0 200 108" className="w-full" role="img" aria-label={`${ok} well stocked, ${low} low stock, ${out} out of stock`}>
      <path d={path} fill="none" stroke="#EDF0F3" strokeWidth="16" strokeLinecap="round" />
      {segments.map(({ color, size, offset: start }) =>
        size > 0 ? (
          <path
            key={color}
            d={path}
            fill="none"
            stroke={color}
            strokeWidth="16"
            strokeDasharray={`${Math.max(size - 2, 0)} ${length}`}
            strokeDashoffset={-start}
          />
        ) : null,
      )}
    </svg>
  );
};

const daysLate = (dueDate) => {
  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) return null;
  return Math.max(0, Math.floor((Date.now() - due.getTime()) / 86400000));
};

// A whole row links to its module; no buttons inside rows.
const RowLink = ({ onOpen, children }) =>
  onOpen ? (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-[44px] w-full items-center gap-2.5 border-t border-souq-divider px-[22px] py-3 text-left transition hover:bg-souq-subtle focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-souq-blue-ink"
    >
      {children}
      <ChevronRight size={16} strokeWidth={2} className="shrink-0 text-souq-muted" aria-hidden="true" />
    </button>
  ) : (
    <div className="flex min-h-[44px] w-full items-center gap-2.5 border-t border-souq-divider px-[22px] py-3">
      {children}
    </div>
  );

const CardHeader = ({ title, hint, onViewAll, linkLabel = "View all" }) => (
  <div className="mb-3 flex items-start justify-between gap-3 px-[22px]">
    <div className="min-w-0">
      <h2 className="souq-card-title !mb-0">{title}</h2>
      {hint && <p className="mt-0.5 text-[12.5px] text-souq-muted">{hint}</p>}
    </div>
    {onViewAll && (
      <button
        type="button"
        onClick={onViewAll}
        className="shrink-0 rounded-lg px-1 py-0.5 text-[13px] font-semibold text-souq-blue-ink hover:underline"
      >
        {linkLabel} →
      </button>
    )}
  </div>
);

const EmptyState = ({ icon: Icon, text }) => (
  <div className="border-t border-souq-divider px-[22px] py-8 text-center">
    <Icon className="mx-auto mb-2 h-10 w-10 text-souq-line-control" aria-hidden="true" />
    <p className="text-sm text-souq-muted">{text}</p>
  </div>
);

const RowSkeleton = ({ count = 4 }) =>
  Array.from({ length: count }).map((_, index) => (
    <div
      key={index}
      className="flex animate-pulse items-center justify-between border-t border-souq-divider px-[22px] py-3.5"
    >
      <div className="h-4 w-32 rounded-full bg-souq-divider" />
      <div className="h-4 w-20 rounded-full bg-souq-divider" />
    </div>
  ));

function Dashboardpage() {
  const navigate = useNavigate();
  const { user } = useSelector((state) => state.auth);
  const showFinancialAmounts = useSelector(
    (state) => state.dashboard.showFinancialAmounts,
  );
  const [summary, setSummary] = useState(null);
  const [weeklySummary, setWeeklySummary] = useState(null);
  const [chartRange, setChartRange] = useState("week");
  const [chartLoading, setChartLoading] = useState(false);
  const [lastChartRangeLoaded, setLastChartRangeLoaded] = useState("week");
  const [recentInvoices, setRecentInvoices] = useState([]);
  const [overdueInvoices, setOverdueInvoices] = useState([]);
  const [lowStockProducts, setLowStockProducts] = useState([]);
  const [stockSummary, setStockSummary] = useState({ totalUnits: 0, ok: 0, low: 0, out: 0 });
  const [topSelling, setTopSelling] = useState({ units: [], revenue: [] });
  const [topBy, setTopBy] = useState("units");
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null);
  const [bannerLoading, setBannerLoading] = useState(false);
  const [resolvedUser, setResolvedUser] = useState(user);
  const [dashboardReady, setDashboardReady] = useState(false);
  const [businessInsight, setBusinessInsight] = useState(null);
  const [insightLoading, setInsightLoading] = useState(false);
  const [insightAcknowledging, setInsightAcknowledging] = useState(false);

  const latestInvoices = useMemo(
    () =>
      [...recentInvoices]
        .sort(
          (x, y) =>
            new Date(y.createdAt || y.issueDate || 0).getTime() -
            new Date(x.createdAt || x.issueDate || 0).getTime(),
        )
        .slice(0, 4),
    [recentInvoices],
  );

  const canViewInvoices = ["admin", "manager"].includes(user?.role);

  const { hasPermission } = useRolePermissions();
  const canWrite = (resource) => hasPermission(resource, "write");

  useEffect(() => {
    const fetchSummary = async () => {
      try {
        setLoading(true);
        const res = await axiosInstance.get("/dashboard/summary?range=week");
        setSummary(res.data.summary || null);
        setWeeklySummary(res.data.summary?.weeklySummary || null);
        setRecentInvoices(res.data.recentInvoices || []);
        setOverdueInvoices(res.data.overdueInvoices || []);
        setLowStockProducts(res.data.lowStockProducts || []);
        setStockSummary(res.data.stockSummary || { totalUnits: 0, ok: 0, low: 0, out: 0 });
        setTopSelling(res.data.topSelling || { units: [], revenue: [] });
      } catch (error) {
        console.error("Failed to load dashboard summary:", error);
      } finally {
        setLoading(false);
        setDashboardReady(true);
      }
    };

    fetchSummary();
  }, []);

  useEffect(() => {
    if (!dashboardReady) return;
    if (chartRange === lastChartRangeLoaded) return;

    const fetchChartSummary = async () => {
      try {
        setChartLoading(true);
        const res = await axiosInstance.get(
          `/dashboard/summary?range=${chartRange}`,
        );
        setWeeklySummary(res.data.summary?.weeklySummary || null);
        setLastChartRangeLoaded(chartRange);
      } catch (error) {
        console.error("Failed to load dashboard chart summary:", error);
      } finally {
        setChartLoading(false);
      }
    };

    fetchChartSummary();
  }, [chartRange, dashboardReady, lastChartRangeLoaded]);

  useEffect(() => {
    const fetchCurrentUser = async () => {
      try {
        const response = await axiosInstance.get("/auth/me");
        if (response.data?.user) {
          setResolvedUser(response.data.user);
        }
      } catch (error) {
        setResolvedUser(user);
      }
    };

    fetchCurrentUser();
  }, [user]);

  useEffect(() => {
    const fetchBanner = async () => {
      if (!resolvedUser?.id || resolvedUser?.role !== "admin") {
        setBanner(null);
        return;
      }

      try {
        setBannerLoading(true);
        const response = await axiosInstance.get(
          `/users/${resolvedUser.id}/banner`,
        );
        setBanner(response.data?.banner || null);
      } catch (error) {
        setBanner(null);
      } finally {
        setBannerLoading(false);
      }
    };

    fetchBanner();
  }, [resolvedUser?.id, resolvedUser?.role]);

  useEffect(() => {
    const fetchBusinessInsight = async () => {
      try {
        setInsightLoading(true);
        const response = await axiosInstance.get("/dashboard/insights/today");

        if (response.data?.showPopup && response.data?.insight) {
          setBusinessInsight(response.data.insight);
        } else {
          setBusinessInsight(null);
        }
      } catch (error) {
        setBusinessInsight(null);
        if (error?.response?.status !== 401) {
          console.error("Failed to load business insight:", error);
        }
      } finally {
        setInsightLoading(false);
      }
    };

    fetchBusinessInsight();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        dashboardShowFinancialAmountsStorageKey,
        JSON.stringify(showFinancialAmounts),
      );
    } catch {
      // Ignore storage failures and keep the in-memory preference working.
    }
  }, [showFinancialAmounts]);

  const safeNumber = (value) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : 0;
  };

  const handleInsightSeen = async () => {
    if (!businessInsight?.id || insightAcknowledging) {
      setBusinessInsight(null);
      return;
    }

    try {
      setInsightAcknowledging(true);
      await axiosInstance.post("/dashboard/insights/seen", {
        insightId: businessInsight.id,
      });
      setBusinessInsight(null);
      toast.success("Business insight saved for today.");
    } catch (error) {
      console.error("Failed to mark insight as seen:", error);
      toast.error(
        error?.response?.data?.message ||
          "Unable to save insight acknowledgement.",
      );
    } finally {
      setInsightAcknowledging(false);
    }
  };

  const trendData = useMemo(
    () => ({
      labels: weeklySummary?.labels || [],
      datasets: [
        {
          label: "Sales",
          data: weeklySummary?.sales || [],
          backgroundColor: "#02C7B0",
          hoverBackgroundColor: "#00A896",
          borderRadius: { topLeft: 6, topRight: 6, bottomLeft: 0, bottomRight: 0 },
          borderSkipped: false,
          maxBarThickness: 18,
        },
        {
          label: "Purchases",
          data: weeklySummary?.purchases || [],
          backgroundColor: "#9A7CF8",
          hoverBackgroundColor: "#7A5AF9",
          borderRadius: { topLeft: 6, topRight: 6, bottomLeft: 0, bottomRight: 0 },
          borderSkipped: false,
          maxBarThickness: 18,
        },
      ],
    }),
    [weeklySummary?.labels, weeklySummary?.sales, weeklySummary?.purchases],
  );

  const trendOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: chartTooltip(showFinancialAmounts),
      },
      scales: chartScales,
    }),
    [showFinancialAmounts],
  );

  const rangeSales = (weeklySummary?.sales || []).reduce((sum, n) => sum + safeNumber(n), 0);
  const rangePurchases = (weeklySummary?.purchases || []).reduce((sum, n) => sum + safeNumber(n), 0);

  const kpis = [
    { label: "Profit", value: summary?.totalProfit ?? 0, accent: "teal", Icon: TrendingUp, delta: summary?.deltas?.profit },
    { label: "Total Receivable", value: summary?.totalReceivable ?? 0, accent: "blue", Icon: CreditCard, delta: summary?.deltas?.receivable },
    { label: "Total Payable", value: summary?.totalPayable ?? 0, accent: "violet", Icon: TrendingDown, delta: summary?.deltas?.payable, upIsBad: true },
    { label: "Bank Balance", value: summary?.cashBankBalance ?? 0, accent: "orange", Icon: Landmark },
  ];

  const blurClass = showFinancialAmounts ? "" : "select-none blur-sm";
  const chartWrapClass = `h-full transition-all duration-300 ${
    showFinancialAmounts ? "" : "scale-[0.99] opacity-70 blur-md"
  }`;

  const topList = topSelling[topBy] || [];
  const topMax = topList.length ? Math.max(...topList.map((item) => safeNumber(item[topBy === "units" ? "units" : "revenue"])), 1) : 1;
  const overdueTotal = overdueInvoices.reduce((sum, inv) => sum + safeNumber(inv.totalAmount), 0);
  const invoicesPath = canViewInvoices ? "/invoices" : "/payments";

  const attention = [
    stockSummary.out > 0 && {
      key: "out",
      title: "Out of stock",
      detail: `${stockSummary.out} ${stockSummary.out === 1 ? "product needs" : "products need"} restocking`,
      to: "/product",
      Icon: PackageX,
      bg: "#FDECEE",
      color: "#EE4445",
    },
    stockSummary.low > 0 && {
      key: "low",
      title: "Low stock",
      detail: `${stockSummary.low} ${stockSummary.low === 1 ? "product is" : "products are"} running low`,
      to: "/product",
      Icon: Package,
      bg: "#FDF1E4",
      color: "#F08A1C",
    },
    overdueInvoices.length > 0 && {
      key: "overdue",
      title: "Overdue payments",
      detail: `${overdueInvoices.length} ${overdueInvoices.length === 1 ? "invoice" : "invoices"} · Rs ${overdueTotal.toLocaleString()}`,
      to: invoicesPath,
      Icon: AlertCircle,
      bg: "#E6F1FD",
      color: "#1E7CF2",
      money: true,
    },
  ].filter(Boolean);

  const quickActions = [
    { label: "New Sale", hint: "Create a sales invoice", to: "/sales?new=1", icon: ShoppingBag, bg: "#EAFAF8", color: "#087568", show: canWrite("sales") },
    { label: "New Purchase", hint: "Order from a vendor", to: "/order?new=1", icon: ShoppingCart, bg: "#E6F1FD", color: "#1E7CF2", show: canWrite("order") },
    { label: "Make Payment", hint: "Receive or pay money", to: "/payments?new=1", icon: Wallet, bg: "#F0E8FD", color: "#9333EA", show: true },
    { label: "Add Product", hint: "Add to catalogue", to: "/product?new=1", icon: Package, bg: "#FDF1E4", color: "#F08A1C", show: canWrite("product") },
  ].filter((action) => action.show);

  const invoiceStatus = (status) => {
    const key = String(status || "").toLowerCase();
    if (key === "paid") return ["Paid", "souq-pill-green"];
    if (key === "cancelled") return ["Cancelled", "souq-pill-gray"];
    if (key === "partial" || key === "partially_paid") return ["Partial", "souq-pill-amber"];
    if (key === "unpaid" || key === "overdue") return [key === "overdue" ? "Overdue" : "Unpaid", "souq-pill-red"];
    return [status ? String(status) : "—", "souq-pill-gray"];
  };

  return (
    <div className="erp-dashboard flex min-h-[92vh] flex-col gap-gutter bg-souq-page p-4 sm:p-5">
      <BusinessInsightPopup
        open={Boolean(businessInsight) && !insightLoading}
        insight={businessInsight}
        onConfirm={handleInsightSeen}
        loading={insightAcknowledging}
      />

      {bannerLoading ? null : banner ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-card border border-[#FFC7AE] bg-souq-orange-wash px-[22px] py-3.5"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-souq-orange-tint text-souq-orange-ink">
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold text-souq-orange-ink">Subscription Reminder</p>
            <p className="mt-0.5 text-sm text-souq-ink-soft">{banner}</p>
          </div>
        </div>
      ) : null}

      {/* Quick actions: one row of four cards */}
      <section aria-label="Quick actions" className="grid grid-cols-1 gap-gutter sm:grid-cols-2 xl:grid-cols-4">
        {quickActions.map(({ label, hint, to, icon: Icon, bg, color }) => (
          <button
            key={label}
            type="button"
            onClick={() => navigate(to)}
            className="flex min-h-[64px] items-center gap-3 rounded-2xl border border-souq-line bg-white px-3.5 py-3 text-left transition hover:border-souq-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: bg, color }}>
              <Icon size={22} strokeWidth={1.9} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14.5px] font-semibold text-souq-ink">{label}</span>
              <span className="block truncate text-[12.5px] text-souq-muted">{hint}</span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-souq-muted" aria-hidden="true" />
          </button>
        ))}
      </section>

      {/* KPI cards: white, corner glow, brand-coloured icon chip */}
      <div className="grid grid-cols-1 gap-gutter sm:grid-cols-2 xl:grid-cols-4">
        {loading
          ? Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="animate-pulse rounded-card border border-souq-line bg-white p-4">
                <div className="mb-4 flex items-center gap-2.5">
                  <div className="h-[38px] w-[38px] rounded-xl bg-souq-divider" />
                  <div className="h-4 w-24 rounded-full bg-souq-divider" />
                </div>
                <div className="h-7 w-36 rounded-full bg-souq-divider" />
              </div>
            ))
          : kpis.map(({ label, value, accent, Icon, delta, upIsBad }) => {
              const style = KPI_STYLES[accent];
              return (
                <div
                  key={label}
                  className="flex flex-col gap-3 rounded-card border p-4"
                  style={{ borderColor: style.border, background: style.glow }}
                >
                  <div className="flex items-center gap-2.5 text-sm font-medium text-souq-ink">
                    <span className="flex h-[38px] w-[38px] items-center justify-center rounded-xl" style={{ background: style.wash }}>
                      <Icon size={20} strokeWidth={2.1} color={style.hex} aria-hidden="true" />
                    </span>
                    {label}
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <div className={`text-[25px] font-semibold leading-none tracking-[-0.02em] text-souq-ink transition-all duration-300 ${blurClass}`}>
                      <span className="mr-1 text-sm font-medium tracking-normal text-souq-muted">Rs</span>
                      {safeNumber(value).toLocaleString()}
                    </div>
                    <span className="flex h-11 items-end gap-1.5" aria-hidden="true">
                      {[14, 22, 32].map((h) => (
                        <i key={h} className="block w-3.5 rounded-[5px]" style={{ height: h, background: style.hex + "40" }} />
                      ))}
                      <i className="block h-11 w-3.5 rounded-[5px]" style={{ background: "linear-gradient(180deg, " + style.hex + "99, " + style.hex + ")" }} />
                    </span>
                  </div>
                  {typeof delta === "number" && (
                    <div className="flex items-center gap-2 text-[12.5px] text-souq-muted">
                      <span
                        className="inline-flex items-center gap-[3px] rounded-full bg-white py-[3px] pl-1.5 pr-2 font-semibold"
                        style={{ color: delta === 0 ? "#6B7280" : (delta > 0) !== !!upIsBad ? "#22B26B" : "#EE4445" }}
                      >
                        {delta > 0 ? <ArrowUp size={12} strokeWidth={2.6} aria-hidden="true" /> : delta < 0 ? <ArrowDown size={12} strokeWidth={2.6} aria-hidden="true" /> : null}
                        {Math.abs(delta)}%
                      </span>
                      <span>vs last month</span>
                    </div>
                  )}
                </div>
              );
            })}
      </div>

      {/* Sales & Purchases + Inventory Stock */}
      <div className="grid grid-cols-1 gap-gutter xl:grid-cols-[2fr_1fr]">
        <section className="souq-card !px-0 !pb-0" aria-labelledby="trend-title">
          <div className="flex flex-wrap items-center justify-between gap-3 px-[22px] pb-3.5">
            <div>
              <h2 id="trend-title" className="souq-card-title !mb-0">Sales &amp; Purchases</h2>
              <p className="mt-0.5 text-[12.5px] text-souq-muted">Sales and purchases by selected range</p>
            </div>
            <div role="group" aria-label="Chart range" className="inline-flex rounded-xl bg-souq-control p-[3px]">
              {RANGE_OPTIONS.map((option) => {
                const active = chartRange === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setChartRange(option.value)}
                    className={`min-h-[38px] rounded-[9px] px-3.5 text-[13px] transition ${
                      active
                        ? "bg-white font-semibold text-souq-ink shadow-[0_1px_3px_rgba(20,30,40,0.1)]"
                        : "font-medium text-souq-muted hover:text-souq-ink"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 border-t border-souq-divider px-5 pb-1 pt-3.5">
            <div className="min-w-[150px] rounded-[14px] bg-souq-teal-wash px-4 py-2.5">
              <span className="flex items-center gap-1.5 text-xs text-souq-ink-soft">
                <i className="h-2 w-2 rounded-full bg-[#02C7B0]" aria-hidden="true" />
                Sales
              </span>
              <b className={`text-[17px] font-semibold ${blurClass}`}>Rs {rangeSales.toLocaleString()}</b>
            </div>
            <div className="min-w-[150px] rounded-[14px] bg-souq-violet-wash px-4 py-2.5">
              <span className="flex items-center gap-1.5 text-xs text-souq-ink-soft">
                <i className="h-2 w-2 rounded-full bg-[#9A7CF8]" aria-hidden="true" />
                Purchases
              </span>
              <b className={`text-[17px] font-semibold ${blurClass}`}>Rs {rangePurchases.toLocaleString()}</b>
            </div>
          </div>
          <div className="relative h-[240px] px-5 pb-4 pt-2">
            {loading || chartLoading ? (
              <div className="flex h-full items-center justify-center rounded-2xl bg-souq-subtle text-sm text-souq-muted">
                Loading chart...
              </div>
            ) : (
              <div className={chartWrapClass}>
                <Bar data={trendData} options={trendOptions} />
              </div>
            )}
          </div>
        </section>

        <section className="souq-card !px-0" aria-labelledby="stock-title">
          <div className="px-[22px] pb-1">
            <h2 id="stock-title" className="souq-card-title !mb-0">Inventory Stock</h2>
            <p className="mt-0.5 text-[12.5px] text-souq-muted">What you have on hand today</p>
          </div>
          <div className="relative mx-auto mt-3 w-full max-w-[240px] px-4">
            <StockGauge ok={stockSummary.ok} low={stockSummary.low} out={stockSummary.out} />
            <div className="absolute inset-x-0 bottom-1 text-center">
              <b className="block text-[26px] font-semibold leading-none tracking-[-0.02em] text-souq-ink">
                {safeNumber(stockSummary.totalUnits).toLocaleString()}
              </b>
              <small className="text-xs text-souq-muted">units in stock</small>
            </div>
          </div>
          <div className="flex flex-col gap-3 px-5 pb-1 pt-3.5 text-[12.5px]">
            {[
              ["Well stocked", stockSummary.ok, "#22B26B"],
              ["Low stock", stockSummary.low, "#F08A1C"],
              ["Out of stock", stockSummary.out, "#EE4445"],
            ].map(([label, count, color]) => (
              <div key={label} className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-souq-ink-soft">
                  <i className="h-2.5 w-2.5 rounded-full" style={{ background: color }} aria-hidden="true" />
                  {label}
                </span>
                <b className="font-semibold text-souq-ink">
                  {count} {count === 1 ? "product" : "products"}
                </b>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Low stock table + Activity & Alerts */}
      <div className="grid grid-cols-1 gap-gutter xl:grid-cols-[1.75fr_1fr]">
        <section className="souq-card !px-0 !pb-0">
          <CardHeader title="Low Stock Items" hint="Quantity less than 50" linkLabel="View all products" onViewAll={() => navigate("/product")} />
          {loading ? (
            <RowSkeleton />
          ) : lowStockProducts.length === 0 ? (
            <EmptyState icon={Package} text="Everything is well stocked." />
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-[520px]">
                <div className={`${LOW_GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-souq-muted`}>
                  <span className="text-souq-ink">Product</span>
                  <span>Stock level</span>
                  <span>Status</span>
                  <span className="sr-only">Open</span>
                </div>
                {lowStockProducts.map((product) => {
                  const qty = Math.max(parseInt(product.quantity, 10) || 0, 0);
                  const outOfStock = qty <= 0;
                  const pct = Math.min(100, Math.round((qty / LOW_STOCK_LIMIT) * 100));
                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => navigate("/product")}
                      className={`${LOW_GRID} w-full items-center border-t border-souq-divider py-3 text-left text-[13.5px] text-souq-ink transition hover:bg-souq-hover focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-souq-blue-ink`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{product.product?.name || "Product"}</span>
                        <span className="souq-code mt-1">{product.code}</span>
                      </span>
                      <span className="min-w-[130px]">
                        <span className="text-[12.5px] text-souq-ink-soft">
                          {qty} / {LOW_STOCK_LIMIT} {product.unit || "units"}
                        </span>
                        <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-souq-divider">
                          <i
                            className="block h-full rounded-full"
                            style={{ width: `${Math.max(pct, 3)}%`, background: outOfStock ? "#EE4445" : "#F08A1C" }}
                          />
                        </span>
                      </span>
                      <span>
                        <span className={`souq-pill ${outOfStock ? "souq-pill-red" : "souq-pill-amber"}`}>
                          {outOfStock ? "Out of stock" : "Low stock"}
                        </span>
                      </span>
                      <ChevronRight size={16} className="text-souq-muted" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        <section className="souq-card !px-0 !pb-0">
          <CardHeader title="Activity & Alerts" hint="Things that need your attention" />
          {loading ? (
            <RowSkeleton count={3} />
          ) : attention.length === 0 ? (
            <EmptyState icon={Clipboard} text="All clear." />
          ) : (
            attention.map(({ key, title, detail, to, Icon, bg, color, money }) => (
              <RowLink key={key} onOpen={() => navigate(to)}>
                <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl" style={{ background: bg, color }}>
                  <Icon size={19} strokeWidth={1.9} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block text-[13.5px] font-semibold text-souq-ink">{title}</b>
                  <small className={`block text-[12.5px] text-souq-muted ${money ? blurClass : ""}`}>{detail}</small>
                </span>
              </RowLink>
            ))
          )}
        </section>
      </div>

      {/* Top selling, overdue, recent invoices */}
      <div className="grid grid-cols-1 gap-gutter lg:grid-cols-3">
        <section className="souq-card !px-0 !pb-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 px-[22px]">
            <h2 className="souq-card-title !mb-0">Top Selling</h2>
            <div role="group" aria-label="Rank by" className="inline-flex rounded-xl bg-souq-control p-[3px]">
              {[["units", "Units"], ["revenue", "Revenue"]].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={topBy === value}
                  onClick={() => setTopBy(value)}
                  className={`min-h-[34px] rounded-[9px] px-3 text-[12.5px] transition ${
                    topBy === value
                      ? "bg-white font-semibold text-souq-ink shadow-[0_1px_3px_rgba(20,30,40,0.1)]"
                      : "font-medium text-souq-muted hover:text-souq-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {loading ? (
            <RowSkeleton />
          ) : topList.length === 0 ? (
            <EmptyState icon={ShoppingBag} text="No sales yet." />
          ) : (
            topList.map((item) => {
              const units = safeNumber(item.units);
              const revenue = safeNumber(item.revenue);
              const main = topBy === "units" ? `${units.toLocaleString()} units` : `Rs ${revenue.toLocaleString()}`;
              const side = topBy === "units" ? `Rs ${revenue.toLocaleString()}` : `${units.toLocaleString()} units`;
              const share = Math.round((safeNumber(topBy === "units" ? item.units : item.revenue) / topMax) * 100);
              return (
                <div key={`${item.id}-${topBy}`} className="border-t border-souq-divider px-[22px] py-3">
                  <div className="flex items-center justify-between gap-2 text-[13.5px]">
                    <b className="min-w-0 truncate font-semibold text-souq-ink">{item.name || "Product"}</b>
                    <b className={`shrink-0 font-semibold text-souq-ink ${topBy === "revenue" ? blurClass : ""}`}>{main}</b>
                  </div>
                  <div className="mb-2 mt-1 flex items-center justify-between gap-2 text-[12.5px] text-souq-muted">
                    <span className="truncate">{item.company || "—"}</span>
                    <span className={topBy === "units" ? blurClass : ""}>{side}</span>
                  </div>
                  <span className="block h-1.5 overflow-hidden rounded-full bg-souq-divider">
                    <i className="block h-full rounded-full bg-souq-primary" style={{ width: `${Math.max(share, 4)}%` }} />
                  </span>
                </div>
              );
            })
          )}
        </section>

        <section className="souq-card !px-0 !pb-0">
          <CardHeader
            title="Overdue Payments"
            hint="Overdue by more than 6 days"
            linkLabel="Payments"
            onViewAll={() => navigate("/payments")}
          />
          {loading ? (
            <RowSkeleton />
          ) : overdueInvoices.length === 0 ? (
            <EmptyState icon={CreditCard} text="No overdue payments." />
          ) : (
            overdueInvoices.slice(0, 4).map((inv) => {
              const late = daysLate(inv.dueDate);
              return (
                <RowLink key={inv.id} onOpen={canViewInvoices ? () => navigate(`/invoice/${inv.id}`) : undefined}>
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-[13.5px] font-semibold text-souq-ink">
                      {inv.customer_name || inv.invoiceNumber}
                    </b>
                    <span className="souq-code mt-1">{inv.invoiceNumber}</span>
                  </span>
                  <span className="text-right">
                    <b className={`block text-[13.5px] font-semibold text-souq-ink ${blurClass}`}>
                      Rs {safeNumber(inv.totalAmount).toLocaleString()}
                    </b>
                    <span className="souq-pill souq-pill-red mt-1">
                      <Flame aria-hidden="true" color="#E9475D" />
                      {late === null ? "Overdue" : `${late} ${late === 1 ? "day" : "days"} late`}
                    </span>
                  </span>
                </RowLink>
              );
            })
          )}
        </section>

        <section className="souq-card !px-0 !pb-0">
          <CardHeader
            title="Recent Invoices"
            hint="Latest invoices issued"
            linkLabel="Invoices"
            onViewAll={canViewInvoices ? () => navigate("/invoices") : undefined}
          />
          {loading ? (
            <RowSkeleton />
          ) : latestInvoices.length === 0 ? (
            <EmptyState icon={Clipboard} text="No invoices yet." />
          ) : (
            latestInvoices.map((inv) => {
              const [statusLabel, statusClass] = invoiceStatus(inv.status);
              return (
                <RowLink key={inv.id} onOpen={canViewInvoices ? () => navigate(`/invoice/${inv.id}`) : undefined}>
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-[13.5px] font-semibold text-souq-ink">
                      {inv.customer_name || "Purchase bill"}
                    </b>
                    <span className="souq-code mt-1">{inv.invoiceNumber}</span>
                  </span>
                  <span className="text-right">
                    <b className={`block text-[13.5px] font-semibold text-souq-ink ${blurClass}`}>
                      Rs {safeNumber(inv.totalAmount).toLocaleString()}
                    </b>
                    <span className={`souq-pill mt-1 ${statusClass}`}>{statusLabel}</span>
                  </span>
                </RowLink>
              );
            })
          )}
        </section>
      </div>
    </div>
  );
}

export default Dashboardpage;
