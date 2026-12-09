const crypto = require("crypto");

const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");

// Offline transport metadata may be added when a request with a lost reply is
// moved into the local queue. Business fields remain identical, so retries
// must resolve to the original server result instead of creating a second sale.
const buildSaleRequestHash = (method, body = {}) => {
  const transportFields = new Set([
    "temporaryNumber",
    "deviceId",
    "realSaleAt",
    "offlineCreatedAt",
  ]);
  const saleBody = Object.fromEntries(
    Object.entries(body).filter(([key]) => !transportFields.has(key)),
  );
  return hash(`${method}\n/api/sales\n${JSON.stringify(saleBody)}`);
};

const buildRequestHash = (method, url, body = {}) =>
  hash(`${method}\n${url}\n${JSON.stringify(body)}`);

module.exports = { buildSaleRequestHash, buildRequestHash };
