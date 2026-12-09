const windows = new Map();
const WINDOW_MS = 60 * 1000;
const MAX_REQUESTS = 60;
const MAX_BODY_BYTES = 1024 * 1024;

module.exports = function offlineSyncLimits(req, res, next) {
  const bodyBytes = Buffer.byteLength(JSON.stringify(req.body || {}), "utf8");
  if (bodyBytes > MAX_BODY_BYTES) {
    return res.status(413).json({ success: false, code: "SYNC_PAYLOAD_TOO_LARGE", retryable: false, message: "This offline entry is too large to sync." });
  }

  const key = `${req.user?.accountId || "anonymous"}:${req.user?.userId || "unknown"}`;
  const now = Date.now();
  let bucket = windows.get(key);
  if (!bucket || now - bucket.startedAt >= WINDOW_MS) {
    bucket = { startedAt: now, count: 0 };
    windows.set(key, bucket);
  }
  bucket.count += 1;
  if (bucket.count > MAX_REQUESTS) {
    res.set("Retry-After", "60");
    return res.status(429).json({ success: false, code: "SYNC_RATE_LIMITED", retryable: true, message: "Too many sync attempts. Try again shortly." });
  }
  if (windows.size > 10000) {
    for (const [bucketKey, value] of windows) {
      if (now - value.startedAt >= WINDOW_MS) windows.delete(bucketKey);
    }
  }
  return next();
};
