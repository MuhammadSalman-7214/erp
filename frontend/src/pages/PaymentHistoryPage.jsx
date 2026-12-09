import { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import toast from "react-hot-toast";
import { ArrowDownLeft, ArrowUpRight, Landmark, Search, Wallet } from "lucide-react";
import axiosInstance from "../lib/axios";
import NoData from "../Components/NoData";
import KpiCard from "../Components/KpiCard";
import FormattedTime from "../lib/FormattedTime";
import TablePagination from "../UI/TablePagination";

const PAGE_SIZE = 1000;
const HISTORY_GRID =
  "grid grid-cols-[minmax(110px,0.8fr)_minmax(150px,1.6fr)_100px_110px_120px_120px_130px] gap-3 px-[22px]";
const monthStart = (offset = 0) => new Date(new Date().getFullYear(), new Date().getMonth() + offset, 1).getTime();
const pct = (cur, prev) => (prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null);
const methodLabel = (m) => {
  const v = String(m || "cash").toLowerCase().replace(/[ _-]/g, "");
  return v === "banktransfer" ? "Bank transfer" : v.charAt(0).toUpperCase() + v.slice(1);
};
const money = (n) => `Rs ${Number(n || 0).toLocaleString()}`;
const isCash = (method) => String(method || "cash").trim().toLowerCase() === "cash";
const isMoneyIn = (p) => String(p.type).toLowerCase() === "received";
const whenOf = (p) => new Date(p.paidAt || p.createdAt || 0).getTime() || 0;
const partyOf = (p) => p.vendor?.name || p.customer_name || p.customer?.name || "—";

// Every payment in date order with a running bank balance. The balance starts
// from the opening bank balance set in Settings; cash payments don't move it.
function PaymentHistoryPage() {
  const user = useSelector((state) => state.auth.user);
  const opening = Number(user?.openingBalance || 0);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [flow, setFlow] = useState("all");

  useEffect(() => {
    let cancelled = false;
    axiosInstance
      .get("/payment")
      .then((res) => !cancelled && setPayments(res.data?.payments || []))
      .catch(() => !cancelled && toast.error("Failed to load payments"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const { rows, totals } = useMemo(() => {
    const ordered = [...payments].sort((a, b) => whenOf(a) - whenOf(b) || Number(a.id) - Number(b.id));
    let bank = opening;
    let received = 0;
    let paid = 0;
    let cashNet = 0;
    const withBalance = ordered.map((p) => {
      const amount = Number(p.amount || 0);
      const signed = isMoneyIn(p) ? amount : -amount;
      if (isMoneyIn(p)) received += amount;
      else paid += amount;
      if (isCash(p.method)) cashNet += signed;
      else bank += signed;
      return { ...p, signed, balance: isCash(p.method) ? null : bank };
    });
    return { rows: withBalance.reverse(), totals: { received, paid, cashNet, bank } };
  }, [payments, opening]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (p) =>
        (flow === "all" || (flow === "in") === isMoneyIn(p)) &&
        (!q || `${partyOf(p)} ${p.invoice?.invoiceNumber || ""} ${p.reference || ""}`.toLowerCase().includes(q)),
    );
  }, [rows, query, flow]);
  const totalPages = Math.max(Math.ceil(visible.length / PAGE_SIZE), 1);
  const shown = visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Month-on-month change of money in / out, and of the bank balance itself.
  const deltas = useMemo(() => {
    const t0 = monthStart(0);
    const l0 = monthStart(-1);
    const sum = (pred, from, to) => payments.filter((p) => pred(p) && whenOf(p) >= from && (!to || whenOf(p) < to)).reduce((t, p) => t + Number(p.amount || 0), 0);
    const bankNet = (from, to) => payments.filter((p) => !isCash(p.method) && whenOf(p) >= from && (!to || whenOf(p) < to)).reduce((t, p) => t + (isMoneyIn(p) ? 1 : -1) * Number(p.amount || 0), 0);
    const prevBank = opening + bankNet(0, t0);
    return {
      in: pct(sum(isMoneyIn, t0), sum(isMoneyIn, l0, t0)),
      out: pct(sum((p) => !isMoneyIn(p), t0), sum((p) => !isMoneyIn(p), l0, t0)),
      bank: pct(totals.bank, prevBank),
    };
  }, [payments, opening, totals.bank]);

  const tiles = [
    { label: "Opening balance", value: opening, accent: "teal", Icon: Landmark },
    { label: "Money in", value: totals.received, accent: "blue", Icon: ArrowDownLeft, delta: deltas.in },
    { label: "Money out", value: totals.paid, accent: "violet", Icon: ArrowUpRight, delta: deltas.out, upIsBad: true },
    { label: "Bank balance", value: totals.bank, accent: "orange", Icon: Wallet, delta: deltas.bank },
  ];

  return (
    <div className="min-h-[92vh] bg-souq-page p-4 sm:p-5">
      <section aria-label="Payment totals" className="mb-[15px] grid grid-cols-1 gap-gutter sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map((tile) => (
          <KpiCard key={tile.label} prefix="Rs" {...tile} />
        ))}
      </section>

      <section aria-label="Filters" className="souq-card mb-[15px] flex flex-wrap items-center gap-2.5 !px-3.5 !py-2.5">
        <label className="flex min-h-[48px] min-w-[220px] flex-[2_1_320px] items-center gap-2.5 rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9]">
          <Search size={18} className="shrink-0 text-souq-muted" aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} maxLength={120} aria-label="Search payment history" placeholder="Search party, order or reference" className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0" />
        </label>
        <select aria-label="Money direction" value={flow} onChange={(e) => { setFlow(e.target.value); setPage(1); }} className="min-h-[48px] flex-[0_0_190px] rounded-xl border-0 bg-souq-control px-3.5 text-sm text-souq-ink outline-none focus:shadow-[0_0_0_2px_#7A5AF9]">
          <option value="all">Money in and out</option>
          <option value="in">Money in</option>
          <option value="out">Money out</option>
        </select>
      </section>

      <section aria-label="Payment history" className="souq-card !px-0 !pb-0">
        <div className="mb-3.5 px-[22px]">
          <h2 className="text-base font-semibold leading-[22px] text-souq-ink">Money in and out</h2>
          <p className="mt-[3px] text-[12.5px] text-souq-muted">
            Every payment with the bank balance after it · cash doesn&apos;t move the bank balance
            {totals.cashNet !== 0 && ` (net cash ${money(totals.cashNet)})`}
          </p>
        </div>

        {loading ? (
          <p className="border-t border-souq-divider p-10 text-center text-sm text-souq-muted">Loading…</p>
        ) : shown.length === 0 ? (
          <div className="border-t border-souq-divider p-10">
            <NoData title="No payments yet" description="Payments you receive or make will be listed here." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[860px]">
              <div className={`${HISTORY_GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-souq-muted`}>
                <span>Date</span>
                <span>Party</span>
                <span>Against</span>
                <span>Method</span>
                <span className="text-right">Money in</span>
                <span className="text-right">Money out</span>
                <span className="text-right">Bank balance</span>
              </div>
              {shown.map((p) => (
                <div key={p.id} className={`${HISTORY_GRID} items-center border-t border-souq-divider py-3 text-[13.5px] text-souq-ink hover:bg-souq-hover`}>
                  <span className="text-souq-ink-soft"><FormattedTime timestamp={p.paidAt || p.createdAt} /></span>
                  <span className="min-w-0 truncate font-semibold">{partyOf(p)}</span>
                  <span>{p.invoice?.invoiceNumber ? <span className="souq-code">{p.invoice.invoiceNumber}</span> : <span className="text-souq-muted">—</span>}</span>
                  <span className="text-souq-ink-soft">{methodLabel(p.method)}</span>
                  <span className="text-right font-semibold tabular-nums text-[#167a47]">{isMoneyIn(p) ? `+${money(p.amount)}` : <span className="font-normal text-souq-muted">—</span>}</span>
                  <span className="text-right font-semibold tabular-nums text-[#C0243B]">{!isMoneyIn(p) ? `−${money(p.amount)}` : <span className="font-normal text-souq-muted">—</span>}</span>
                  <span className="text-right tabular-nums">{p.balance === null ? <span className="text-souq-muted">—</span> : money(p.balance)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-souq-divider px-[22px] py-2.5">
          <span className="text-[12.5px] text-souq-muted">
            {visible.length > 0 ? `Showing ${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, visible.length)} of ${visible.length} entries` : ""}
          </span>
          <TablePagination currentPage={page} totalPages={totalPages} totalItems={visible.length} pageSize={PAGE_SIZE} onPageChange={setPage} />
        </div>
      </section>
    </div>
  );
}

export default PaymentHistoryPage;
