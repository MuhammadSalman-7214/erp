import React, { useCallback, useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { useLocation } from "react-router-dom";
import { getAllCustomers } from "../features/customerSlice";
import { gettingallproducts } from "../features/productSlice";
import { gettingallSupplier } from "../features/SupplierSlice";
import { gettingallCategory } from "../features/categorySlice";
import { fetchLocations, fetchWarehouseAccess, fetchWarehouses } from "../features/warehouseSlice";
import { fetchCurrentUser } from "../features/authSlice";
import { gettingallSales } from "../features/salesSlice";
import {
  getOfflineEntries,
  getOfflineScope,
  removeOfflineEntry,
  requestOfflineSync,
  updateOfflineEntry,
} from "../lib/offlineOutbox";

function OfflineCustomerQueue({ user }) {
  const dispatch = useDispatch();
  const location = useLocation();
  const scope = getOfflineScope(user);
  const scopeUserId = scope?.userId;
  const scopeAccountId = scope?.accountId;
  const [entries, setEntries] = useState([]);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [isApiUnavailable, setIsApiUnavailable] = useState(false);
  const [visible, setVisible] = useState(true);

  const refresh = useCallback(async () => {
    if (!scopeUserId) {
      setEntries([]);
      return;
    }
    try {
      const allEntries = await getOfflineEntries({ userId: scopeUserId, accountId: scopeAccountId });
      setEntries(allEntries.filter((entry) => ["customer.create", "mutation"].includes(entry.kind)));
    } catch (error) {
      console.error("Could not read offline entries:", error);
    }
  }, [scopeAccountId, scopeUserId]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleCacheUsed = () => setIsApiUnavailable(true);
    const handleCacheRefreshed = () => setIsApiUnavailable(false);
    const handleSynced = (event) => {
      const { entityType } = event.detail || {};
      if (entityType === "customer") dispatch(getAllCustomers({ page: 1, pageSize: 1000 }));
      if (entityType === "product") dispatch(gettingallproducts({ page: 1, pageSize: 1000 }));
      if (entityType === "supplier") dispatch(gettingallSupplier({ page: 1, pageSize: 1000 }));
      if (entityType === "category") dispatch(gettingallCategory({ page: 1, pageSize: 1000 }));
      if (entityType === "warehouse") {
        dispatch(fetchWarehouses());
        const warehouseId = event.detail?.url?.match(/^warehouse\/(\d+)\/locations/)?.[1];
        if (warehouseId && location.pathname === "/warehouses") dispatch(fetchLocations(warehouseId));
        const accessWarehouseId = event.detail?.url?.match(/^warehouse\/(\d+)\/access/)?.[1];
        if (accessWarehouseId && location.pathname === "/warehouses") dispatch(fetchWarehouseAccess(accessWarehouseId));
      }
      if (entityType === "profile") dispatch(fetchCurrentUser());
      if (entityType === "sale") dispatch(gettingallSales({ page: 1, pageSize: 1000, sortDir: "desc" }));
    };
    refresh();
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("offline-outbox-updated", refresh);
    window.addEventListener("offline-mutation-synced", handleSynced);
    window.addEventListener("offline-api-cache-used", handleCacheUsed);
    window.addEventListener("offline-api-cache-refreshed", handleCacheRefreshed);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("offline-outbox-updated", refresh);
      window.removeEventListener("offline-mutation-synced", handleSynced);
      window.removeEventListener("offline-api-cache-used", handleCacheUsed);
      window.removeEventListener("offline-api-cache-refreshed", handleCacheRefreshed);
    };
  }, [dispatch, location.pathname, refresh]);

  const retryEntry = async (entry) => {
    if (!isOnline) return;
    await updateOfflineEntry(entry.id, { status: "pending", lastError: "" });
    requestOfflineSync();
  };

  const pendingCount = entries.filter((entry) => ["pending", "syncing", "paused_auth", "blocked"].includes(entry.status)).length;
  const attentionCount = entries.filter((entry) => entry.status === "needs_attention").length;

  // Show the panel only for a moment whenever something changes (went offline,
  // an entry was saved or synced). The navbar badge stays as the lasting signal.
  const signature = `${isOnline}|${isApiUnavailable}|${entries.map((entry) => entry.id + entry.status).join(",")}`;
  useEffect(() => {
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), 3000);
    return () => window.clearTimeout(timer);
  }, [signature]);

  if (!scope || !visible || (entries.length === 0 && isOnline && !isApiUnavailable)) return null;

  return (
    <section className="fixed bottom-3 right-3 z-[60] max-h-[45vh] w-[min(24rem,calc(100vw-1.5rem))] overflow-y-auto rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-xl" aria-live="polite">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-800">Offline sync</h2>
          <p className="mt-1 text-sm text-slate-600">
            {entries.length === 0
              ? isOnline
                ? "The API is unavailable. Previously loaded information is shown here."
                : "You are offline. Supported form entries will be saved on this device."
              : `${pendingCount} pending${attentionCount ? `, ${attentionCount} need attention` : ""}.${isApiUnavailable ? " Cached information may be out of date." : ""}`}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Connection: {!isOnline ? "offline" : isApiUnavailable ? "API unavailable" : "network detected"}. Entries are confirmed only after the server accepts them.
          </p>
        </div>
        {entries.some((entry) => entry.status !== "needs_attention") && (
          <button
            type="button"
            onClick={requestOfflineSync}
            disabled={!isOnline}
            className="rounded-md border border-teal-200 px-3 py-2 text-sm font-medium text-teal-700 hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Sync pending entries
          </button>
        )}
      </div>

      {entries.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
            {entries.map((entry) => (
            <li key={entry.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-800">{entry.entityLabel || entry.payload?.name || "Pending entry"}</p>
                <p className="text-xs text-slate-500">
                  {entry.status === "syncing"
                    ? "Syncing…"
                    : entry.status === "needs_attention"
                      ? "Needs attention"
                      : entry.status === "paused_auth"
                        ? "Paused - sign in to sync"
                        : entry.status === "blocked"
                          ? "Blocked by a related entry"
                          : entry.status === "synced"
                            ? `Synced${entry.serverResult?.sale?.invoiceNumber ? ` · ${entry.serverResult.sale.invoiceNumber}` : ""}`
                            : "Waiting to sync"}
                  {entry.createdAt ? ` · ${new Date(entry.createdAt).toLocaleString()}` : ""}
                </p>
                {entry.lastError && <p className="mt-1 text-xs text-rose-700">{entry.lastError}</p>}
              </div>
              {entry.status === "needs_attention" && (
                <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => retryEntry(entry)}
                  disabled={!isOnline}
                  className="self-start rounded-md border border-amber-200 px-3 py-1.5 text-sm font-medium text-amber-800 hover:bg-amber-50 disabled:opacity-50 sm:self-center"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => removeOfflineEntry(entry.id)}
                  className="rounded-md px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  Remove
                </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default OfflineCustomerQueue;
