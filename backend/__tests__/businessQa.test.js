const { answerQuestion } = require("../services/businessQa");

const stats = {
  totalRevenue: 120000,
  totalOrders: 40,
  averageOrderValue: 3000,
  totalCustomers: 12,
  activeCustomers: 9,
  totalProducts: 30,
  totalInventoryValue: 500000,
  overallBestSellingProduct: { name: "Widget", quantitySold: 90, revenueGenerated: 45000 },
  top10SellingProducts: [{ name: "Widget", quantitySold: 90, revenueGenerated: 45000 }],
  lowestSellingProducts: [{ name: "Gadget", quantitySold: 1, revenueGenerated: 100 }],
  productsNeverSold: [{ name: "Dusty", code: "D1", currentStock: 7 }],
  lowStockProducts: [{ name: "Bolt", variantName: "M6", quantity: 2 }],
  highestSpendingCustomer: { name: "Ali Traders", totalSpent: 30000, orderCount: 5 },
  monthlyRevenueTrend: [
    { month: "2026-10", revenue: 10000, orders: 4 },
    { month: "2026-11", revenue: 15000, orders: 6 },
  ],
};

describe("answerQuestion", () => {
  it("answers low stock from the stats", () => {
    const r = answerQuestion("What is running low?", stats);
    expect(r.matched).toBe(true);
    expect(r.intent).toBe("low_stock");
    expect(r.items[0]).toContain("Bolt (M6) — 2 left");
  });

  it("prefers the longer keyword: 'never sold' is not 'best selling'", () => {
    expect(answerQuestion("which products never sold", stats).intent).toBe("never_sold");
  });

  it("reports the month-on-month change", () => {
    const r = answerQuestion("how are sales this month", stats);
    expect(r.intent).toBe("trend");
    expect(r.answer).toContain("up 50%");
  });

  it("names the top customer", () => {
    expect(answerQuestion("who is my top customer", stats).answer).toContain("Ali Traders");
  });

  it("falls back with suggestions when nothing matches", () => {
    const r = answerQuestion("what is the weather", stats);
    expect(r.matched).toBe(false);
    expect(r.suggestions.length).toBeGreaterThan(0);
  });

  it("handles an empty question", () => {
    expect(answerQuestion("   ", stats).matched).toBe(false);
  });
});

describe("suggestions", () => {
  it("every suggested question gets a real answer", () => {
    const { SUGGESTIONS } = require("../services/businessQa");
    SUGGESTIONS.forEach((q) => expect(answerQuestion(q, stats).matched).toBe(true));
  });
});
