// Rule-based "Ask about your business". Matches a question to one of a few
// intents by keyword and answers from the stats the daily insight already
// uses. No model call: every answer is a plain fact from the account's data.

const money = (n) => `Rs ${Number(n || 0).toLocaleString()}`;
const list = (rows, fmt, max = 5) => rows.slice(0, max).map(fmt);

const INTENTS = [
  {
    id: "low_stock",
    keywords: ["low stock", "running low", "low on", "almost out", "running out", "run out", "reorder", "restock", "out of stock", "shortage", "kam stock"],
    answer: (s) => {
      const rows = s.lowStockProducts || [];
      if (!rows.length) return { answer: "Nothing is running low right now.", items: [] };
      return {
        answer: `${rows.length} item${rows.length === 1 ? " is" : "s are"} running low. The lowest first:`,
        items: list(rows, (r) => `${r.name}${r.variantName ? ` (${r.variantName})` : ""} — ${r.quantity} left`),
      };
    },
  },
  {
    id: "never_sold",
    keywords: ["never sold", "not sold", "dead stock", "no sales", "unsold", "slow moving"],
    answer: (s) => {
      const rows = s.productsNeverSold || [];
      if (!rows.length) return { answer: "Every product has sold at least once.", items: [] };
      return {
        answer: `${rows.length} product${rows.length === 1 ? " has" : "s have"} never sold:`,
        items: list(rows, (r) => `${r.name}${r.code ? ` (${r.code})` : ""} — ${r.currentStock} in stock`),
      };
    },
  },
  {
    id: "lowest_selling",
    keywords: ["worst selling", "lowest selling", "least selling", "slowest", "weakest"],
    answer: (s) => {
      const rows = s.lowestSellingProducts || [];
      if (!rows.length) return { answer: "No sales recorded yet.", items: [] };
      return {
        answer: "These products sell the least:",
        items: list(rows, (r) => `${r.name} — ${r.quantitySold} sold, ${money(r.revenueGenerated)}`),
      };
    },
  },
  {
    id: "best_selling",
    keywords: ["best selling", "top selling", "best seller", "top product", "most sold", "popular", "sells the most", "sells most"],
    answer: (s) => {
      const rows = s.top10SellingProducts || [];
      if (!rows.length) return { answer: "No sales recorded yet.", items: [] };
      const best = s.overallBestSellingProduct || rows[0];
      return {
        answer: `${best.name} is your best seller: ${best.quantitySold} sold, ${money(best.revenueGenerated)} in sales.`,
        items: list(rows, (r, i) => `${r.name} — ${r.quantitySold} sold`),
      };
    },
  },
  {
    id: "top_customer",
    keywords: ["top customer", "best customer", "biggest customer", "highest spending", "who buys the most", "most valuable customer"],
    answer: (s) => {
      const c = s.highestSpendingCustomer;
      if (!c || !c.totalSpent) return { answer: "No customer activity yet.", items: [] };
      return { answer: `${c.name} spends the most: ${money(c.totalSpent)} across ${c.orderCount} order${c.orderCount === 1 ? "" : "s"}.`, items: [] };
    },
  },
  {
    id: "average_order",
    keywords: ["average order", "average sale", "avg order", "average basket", "order value"],
    answer: (s) => ({
      answer: `Your average order is ${money(s.averageOrderValue)} across ${Number(s.totalOrders || 0).toLocaleString()} orders.`,
      items: [],
    }),
  },
  {
    id: "inventory_value",
    keywords: ["inventory value", "stock value", "value of stock", "worth of stock", "how much stock"],
    answer: (s) => ({ answer: `Stock on hand is worth ${money(s.totalInventoryValue)} at your trade prices.`, items: [] }),
  },
  {
    id: "trend",
    keywords: ["trend", "month", "growth", "growing", "last month", "this month", "monthly"],
    answer: (s) => {
      const rows = s.monthlyRevenueTrend || [];
      if (!rows.length) return { answer: "There isn't enough sales history for a trend yet.", items: [] };
      const recent = rows.slice(-6);
      const last = recent[recent.length - 1];
      const prev = recent[recent.length - 2];
      let note = `Latest month (${last.month}): ${money(last.revenue)} from ${last.orders} orders.`;
      if (prev && prev.revenue > 0) {
        const change = ((last.revenue - prev.revenue) / prev.revenue) * 100;
        note += ` That is ${change >= 0 ? "up" : "down"} ${Math.abs(change).toFixed(0)}% on ${prev.month}.`;
      }
      return { answer: note, items: recent.map((r) => `${r.month} — ${money(r.revenue)} (${r.orders} orders)`) };
    },
  },
  {
    id: "revenue",
    keywords: ["revenue", "total sales", "how much did i sell", "sales total", "turnover", "income", "earned"],
    answer: (s) => ({
      answer: `Total sales so far: ${money(s.totalRevenue)} from ${Number(s.totalOrders || 0).toLocaleString()} orders.`,
      items: [],
    }),
  },
  {
    id: "counts",
    keywords: ["how many customers", "how many products", "customers do i have", "products do i have", "active customers"],
    answer: (s) => ({
      answer: `You have ${Number(s.totalCustomers || 0).toLocaleString()} customers (${Number(s.activeCustomers || 0).toLocaleString()} active) and ${Number(s.totalProducts || 0).toLocaleString()} products.`,
      items: [],
    }),
  },
];

const SUGGESTIONS = [
  "What is running low?",
  "What is my best selling product?",
  "Who is my top customer?",
  "How are sales this month?",
  "Which products never sold?",
];

const answerQuestion = (question, stats) => {
  const text = String(question || "").toLowerCase().replace(/\s+/g, " ").trim();
  if (!text) return { matched: false, answer: "Ask a question about your sales, stock or customers.", items: [], suggestions: SUGGESTIONS };
  // Longest keyword wins, so "never sold" beats a bare "sold".
  let best = null;
  for (const intent of INTENTS) {
    for (const keyword of intent.keywords) {
      if (text.includes(keyword) && (!best || keyword.length > best.keyword.length)) {
        best = { intent, keyword };
      }
    }
  }
  if (!best) {
    return {
      matched: false,
      answer: "I can answer questions about stock, best and slow sellers, customers, revenue and monthly trends. Try one of these:",
      items: [],
      suggestions: SUGGESTIONS,
    };
  }
  return { matched: true, intent: best.intent.id, ...best.intent.answer(stats), suggestions: [] };
};

module.exports = { answerQuestion, SUGGESTIONS };
