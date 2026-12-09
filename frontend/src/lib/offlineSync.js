import axiosInstance from "./axios";
import {
  getOfflineEntries,
  getOfflineScope,
  updateOfflineEntry,
} from "./offlineOutbox";

const activeSyncs = new Map();

const getErrorMessage = (error) =>
  error?.response?.data?.message ||
  (error?.response?.status === 401
    ? "Sign in again to sync this entry."
    : "The server could not save this entry.");

export function syncOfflineEntriesForUser(user) {
  const scope = getOfflineScope(user);
  if (!scope || typeof navigator === "undefined" || !navigator.onLine) {
    return Promise.resolve();
  }

  const scopeKey = `${scope.accountId}:${scope.userId}`;
  if (activeSyncs.has(scopeKey)) return activeSyncs.get(scopeKey);

  const syncQueue = async () => {
    const entries = await getOfflineEntries(scope);
    const queue = entries.filter((entry) =>
      ["customer.create", "mutation", "sale.create", "payment.create", "audit.discard"].includes(entry.kind) &&
      ["pending", "paused_auth"].includes(entry.status),
    );

    for (const entry of queue) {
      if (!navigator.onLine) break;
      if (entry.retryAt && Date.parse(entry.retryAt) > Date.now()) continue;
      await updateOfflineEntry(entry.id, { status: "syncing", syncStartedAt: new Date().toISOString(), lastError: "" });
      window.dispatchEvent(new Event("offline-outbox-updated"));

      try {
        const response = await axiosInstance.request({
          method: entry.method || "POST",
          url: entry.url || "customer",
          data: entry.payload,
          withCredentials: true,
          skipAuthRedirect: true,
          silent: true,
          headers: { "Idempotency-Key": entry.id },
        });
        await updateOfflineEntry(entry.id, { status: "synced", syncedAt: new Date().toISOString(), serverResult: response.data, lastError: "" });
        if (entry.kind === "customer.create" && response.data?.customer?.id) {
          const dependentEntries = await getOfflineEntries(scope);
          for (const dependent of dependentEntries) {
            if (dependent.payload?.customerRequestId !== entry.id) continue;
            const payload = { ...dependent.payload, customerId: response.data.customer.id };
            delete payload.customerRequestId;
            await updateOfflineEntry(dependent.id, { payload, status: "pending", lastError: "" });
          }
        }
        window.dispatchEvent(new CustomEvent("offline-mutation-synced", {
          detail: { userId: scope.userId, entityType: entry.entityType, kind: entry.kind, url: entry.url, response: response.data },
        }));
      } catch (error) {
        const status = error?.response?.status;
        const retryable = !status || status === 429 || status >= 500;
        const pausedAuth = status === 401;
        await updateOfflineEntry(entry.id, {
          status: retryable ? "pending" : pausedAuth ? "paused_auth" : "needs_attention",
          attemptCount: (entry.attemptCount || 0) + 1,
          retryAt: retryable
            ? new Date(Date.now() + Math.min(5 * 60 * 1000, 5000 * (2 ** Math.min(entry.attemptCount || 0, 6)))).toISOString()
            : null,
          lastError: getErrorMessage(error),
        });
        if (entry.kind === "customer.create" && !retryable && !pausedAuth) {
          const dependentEntries = await getOfflineEntries(scope);
          for (const dependent of dependentEntries) {
            if (dependent.payload?.customerRequestId === entry.id) {
              await updateOfflineEntry(dependent.id, { status: "blocked", lastError: `Blocked because the customer was rejected: ${getErrorMessage(error)}` });
            }
          }
        }
        window.dispatchEvent(new Event("offline-outbox-updated"));
        if (retryable || pausedAuth) break;
      }
    }
  };
  const syncPromise = (async () => {
    if (navigator.locks?.request) {
      return navigator.locks.request(`erp-offline-sync:${scopeKey}`, { mode: "exclusive" }, syncQueue);
    }
    return syncQueue();
  })().finally(() => activeSyncs.delete(scopeKey));

  activeSyncs.set(scopeKey, syncPromise);
  return syncPromise;
}
