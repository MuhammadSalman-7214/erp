import { useEffect } from "react";
import { useSelector } from "react-redux";
import { syncOfflineEntriesForUser } from "./offlineSync";
import axiosInstance from "./axios";
import { getOfflineScope, getOfflineSnapshot, saveOfflineSnapshot } from "./offlineOutbox";

// Merge an incremental answer into the copy already on the device: changed rows
// replace old ones, and anything missing from the server's id list was deleted.
const mergeSnapshot = (previous, incoming) => {
  const keepIds = (ids) => new Set((ids || []).map(String));
  const merge = (oldRows = [], newRows = [], ids) => {
    const alive = keepIds(ids);
    const byId = new Map(oldRows.map((row) => [String(row.id), row]));
    newRows.forEach((row) => byId.set(String(row.id), row));
    return [...byId.values()].filter((row) => alive.has(String(row.id)));
  };
  const lastUpdated = [previous?.lastUpdated, incoming.lastUpdated]
    .filter(Boolean)
    .sort()
    .pop() || null;
  return {
    ...incoming,
    incremental: false,
    lastUpdated,
    products: merge(previous?.products, incoming.products, incoming.productIds),
    customers: merge(previous?.customers, incoming.customers, incoming.customerIds),
    productIds: undefined,
    customerIds: undefined,
  };
};

function OfflineSyncManager() {
  const { user, isAuthChecked } = useSelector((state) => state.auth);

  useEffect(() => {
    if (!isAuthChecked || !user?.id) return undefined;

    const sync = () => {
      syncOfflineEntriesForUser(user).catch((error) => {
        console.error("Offline sync could not read the pending queue:", error);
      });
    };

    const refreshSnapshot = async () => {
      if (!user?.offlineEnabled || !navigator.onLine) return;
      try {
        const scope = getOfflineScope(user);
        const previous = (await getOfflineSnapshot(scope).catch(() => null))?.data;
        // Ask only for changes since the last copy (2 minute margin for clock
        // and second-level timestamp differences). First visit gets everything.
        const since = previous?.lastUpdated ? new Date(Date.parse(previous.lastUpdated) - 2 * 60 * 1000).toISOString() : null;
        const response = await axiosInstance.get("offline/snapshot", {
          params: since ? { since } : undefined,
          silent: true,
          skipAuthRedirect: true,
        });
        const data = response.data?.incremental && previous ? mergeSnapshot(previous, response.data) : response.data;
        await saveOfflineSnapshot(scope, data);
        window.dispatchEvent(new Event("offline-snapshot-refreshed"));
      } catch (error) {
        if (error?.response?.status !== 401) console.error("Offline business data could not be refreshed:", error?.message || error);
      }
    };

    const checkReachability = async () => {
      if (!navigator.onLine) {
        window.dispatchEvent(new CustomEvent("offline-api-reachability", { detail: { online: false } }));
        return;
      }
      try {
        await axiosInstance.get("offline/health", { timeout: 5000, silent: true, skipAuthRedirect: true });
        window.dispatchEvent(new CustomEvent("offline-api-reachability", { detail: { online: true } }));
        sync();
      } catch {
        window.dispatchEvent(new CustomEvent("offline-api-reachability", { detail: { online: false } }));
      }
    };

    const checkDeviceStorage = async () => {
      try {
        if (navigator.storage?.persist) await navigator.storage.persist();
        const estimate = await navigator.storage?.estimate?.();
        if (!estimate?.quota) return;
        const pressure = estimate.usage / estimate.quota;
        window.dispatchEvent(new CustomEvent("offline-storage-pressure", { detail: { pressure } }));
      } catch { /* Storage persistence and estimates are optional browser features. */ }
    };

    sync();
    checkReachability();
    refreshSnapshot();
    checkDeviceStorage();
    const retryTimer = window.setInterval(checkReachability, 30000);
    const snapshotTimer = window.setInterval(refreshSnapshot, 5 * 60 * 1000);
    const storageTimer = window.setInterval(checkDeviceStorage, 10 * 60 * 1000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") sync();
    };
    window.addEventListener("online", sync);
    window.addEventListener("online", checkReachability);
    window.addEventListener("online", refreshSnapshot);
    window.addEventListener("offline-outbox-updated", sync);
    window.addEventListener("offline-sync-requested", sync);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(retryTimer);
      window.clearInterval(snapshotTimer);
      window.clearInterval(storageTimer);
      window.removeEventListener("online", sync);
      window.removeEventListener("online", checkReachability);
      window.removeEventListener("online", refreshSnapshot);
      window.removeEventListener("offline-outbox-updated", sync);
      window.removeEventListener("offline-sync-requested", sync);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [isAuthChecked, user]);

  return null;
}

export default OfflineSyncManager;
