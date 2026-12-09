const { buildRequestHash, buildSaleRequestHash } = require("../libs/offlineRequestHash");

describe("offline request fingerprints", () => {
  test("sale sync metadata does not change the fingerprint for an online request retry", () => {
    const sale = {
      customerId: 42,
      products: [{ productCode: 7, quantity: 2, price: 15 }],
      paymentMethod: "cash",
      status: "completed",
      receivedAmount: 30,
    };
    const onlineHash = buildSaleRequestHash("POST", sale);
    const queuedRetryHash = buildSaleRequestHash("POST", {
      ...sale,
      temporaryNumber: "OFF-ABC123-0001",
      deviceId: "ABC123",
      realSaleAt: "2026-12-04T08:00:00.000Z",
    });

    expect(queuedRetryHash).toBe(onlineHash);
  });

  test("a changed sale body produces a different fingerprint", () => {
    const original = { customerId: 42, products: [{ productCode: 7, quantity: 2, price: 15 }] };
    const changed = { ...original, products: [{ productCode: 7, quantity: 3, price: 15 }] };

    expect(buildSaleRequestHash("POST", changed)).not.toBe(buildSaleRequestHash("POST", original));
  });

  test("generic idempotent operations include route and full body", () => {
    expect(buildRequestHash("POST", "/api/payment", { amount: 10 })).not.toBe(
      buildRequestHash("POST", "/api/payment", { amount: 11 }),
    );
    expect(buildRequestHash("POST", "/api/payment", { amount: 10 })).not.toBe(
      buildRequestHash("POST", "/api/supplier", { amount: 10 }),
    );
  });
});
