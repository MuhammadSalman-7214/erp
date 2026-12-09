const { percentChange, monthBounds, openingBalanceThisMonth } = require("../services/kpiDelta");

describe("percentChange", () => {
  it("rounds to one decimal", () => {
    expect(percentChange(1024, 1000)).toBe(2.4);
    expect(percentChange(900, 1000)).toBe(-10);
  });
  it("is null when there is no previous value", () => {
    expect(percentChange(500, 0)).toBeNull();
    expect(percentChange("x", 10)).toBeNull();
  });
  it("uses the magnitude of a negative previous value", () => {
    expect(percentChange(-50, -100)).toBe(50);
  });
});

describe("monthBounds", () => {
  it("returns the first of this and last month, across a year boundary too", () => {
    const { thisMonthStart, lastMonthStart } = monthBounds(new Date(2027, 0, 15));
    expect(thisMonthStart).toEqual(new Date(2027, 0, 1));
    expect(lastMonthStart).toEqual(new Date(2026, 11, 1));
  });
});

describe("openingBalanceThisMonth", () => {
  const since = new Date(2026, 11, 1);
  it("backs this month's movements out of the current balance", () => {
    const previous = openingBalanceThisMonth({
      current: 1000,
      invoices: [
        { createdAt: new Date(2026, 11, 3), totalAmount: 400 },
        { createdAt: new Date(2026, 10, 20), totalAmount: 999 },
      ],
      settlements: [{ paidAt: new Date(2026, 11, 5), amount: 100 }],
      since,
    });
    // balance rose by 400 - 100 = 300 this month, so it was 700 before
    expect(previous).toBe(700);
  });
  it("ignores rows with no usable date", () => {
    expect(openingBalanceThisMonth({ current: 50, invoices: [{ createdAt: null, totalAmount: 10 }], settlements: [], since })).toBe(50);
  });
});
