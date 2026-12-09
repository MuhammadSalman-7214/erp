const offlineSyncLimits = require("../middleware/offlineSyncLimits");

const invoke = (req) => {
  let statusCode = 200;
  let body;
  const headers = {};
  const res = {
    status(code) { statusCode = code; return this; },
    json(value) { body = value; return this; },
    set(name, value) { headers[name] = value; return this; },
  };
  let nextCalled = false;
  offlineSyncLimits(req, res, () => { nextCalled = true; });
  return { statusCode, body, headers, nextCalled };
};

describe("offline sync request limits", () => {
  test("rejects payloads above one megabyte", () => {
    const result = invoke({ user: { accountId: 1, userId: 1 }, body: { text: "x".repeat(1024 * 1024) } });
    expect(result.statusCode).toBe(413);
    expect(result.body.code).toBe("SYNC_PAYLOAD_TOO_LARGE");
    expect(result.nextCalled).toBe(false);
  });

  test("limits each user to sixty requests per minute", () => {
    const userId = `${Date.now()}-${Math.random()}`;
    let lastResult;
    for (let index = 0; index < 61; index += 1) {
      lastResult = invoke({ user: { accountId: userId, userId }, body: {} });
    }
    expect(lastResult.statusCode).toBe(429);
    expect(lastResult.headers["Retry-After"]).toBe("60");
    expect(lastResult.body.retryable).toBe(true);
  });
});
