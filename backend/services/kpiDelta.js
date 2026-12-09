// Month-over-month figures for the dashboard KPI cards.

// Percent change from `previous` to `current`, one decimal. null when there is
// nothing to compare against (previous is zero), so the UI shows no chip
// instead of a made-up number.
const percentChange = (current, previous) => {
  const cur = Number(current);
  const prev = Number(previous);
  if (!Number.isFinite(cur) || !Number.isFinite(prev) || prev === 0) return null;
  return Math.round(((cur - prev) / Math.abs(prev)) * 1000) / 10;
};

// Calendar-month boundaries: start of this month and start of last month.
const monthBounds = (now = new Date()) => ({
  thisMonthStart: new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0),
  lastMonthStart: new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0),
});

const toMs = (value) => {
  const ms = new Date(value || 0).getTime();
  return Number.isFinite(ms) ? ms : 0;
};

// Receivable/payable are balances (invoiced minus paid), so what they were at
// the start of the month is today's balance minus what moved during the month:
//   previous = current - (invoiced this month - settled this month)
const openingBalanceThisMonth = ({ current, invoices, settlements, since }) => {
  const sinceMs = since.getTime();
  const invoiced = invoices
    .filter((row) => toMs(row.createdAt) >= sinceMs)
    .reduce((sum, row) => sum + (Number(row.totalAmount) || 0), 0);
  const settled = settlements
    .filter((row) => toMs(row.paidAt) >= sinceMs)
    .reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  return Number(current) - (invoiced - settled);
};

module.exports = { percentChange, monthBounds, openingBalanceThisMonth };
