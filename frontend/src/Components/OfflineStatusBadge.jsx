import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useSelector } from "react-redux";
import { getOfflineEntries, getOfflineScope } from "../lib/offlineOutbox";

function OfflineStatusBadge() {
  const user = useSelector((state) => state.auth.user);
  const scope = getOfflineScope(user);
  const scopeUserId = scope?.userId;
  const scopeAccountId = scope?.accountId;
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [apiOnline, setApiOnline] = useState(true);
  const [entries, setEntries] = useState([]);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [storagePressure, setStoragePressure] = useState(0);

  const refresh = useCallback(async () => {
    if (!scopeUserId) return setEntries([]);
    try { setEntries(await getOfflineEntries({ userId: scopeUserId, accountId: scopeAccountId })); } catch { setEntries([]); }
  }, [scopeAccountId, scopeUserId]);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onReachability = (event) => setApiOnline(Boolean(event.detail?.online));
    const onMessage = (event) => {
      if (event.data?.type === "OFFLINE_APP_UPDATE_AVAILABLE") setUpdateAvailable(true);
    };
    const onStoragePressure = (event) => setStoragePressure(Number(event.detail?.pressure) || 0);
    const onControllerChange = () => window.location.reload();
    navigator.serviceWorker?.getRegistration().then((registration) => {
      if (registration?.waiting) setUpdateAvailable(true);
    });
    refresh();
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("offline-api-reachability", onReachability);
    window.addEventListener("offline-outbox-updated", refresh);
    window.addEventListener("offline-storage-pressure", onStoragePressure);
    navigator.serviceWorker?.addEventListener("message", onMessage);
    navigator.serviceWorker?.addEventListener("controllerchange", onControllerChange);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("offline-api-reachability", onReachability);
      window.removeEventListener("offline-outbox-updated", refresh);
      window.removeEventListener("offline-storage-pressure", onStoragePressure);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
      navigator.serviceWorker?.removeEventListener("controllerchange", onControllerChange);
    };
  }, [refresh]);

  if (!scope) return null;
  const waiting = entries.filter((entry) => ["pending", "paused_auth", "blocked"].includes(entry.status)).length;
  const syncing = entries.filter((entry) => entry.status === "syncing").length;
  const attention = entries.filter((entry) => entry.status === "needs_attention").length;
  const paused = entries.some((entry) => entry.status === "paused_auth");
  const connected = online && apiOnline;
  const label = paused ? "Sign in to sync" : syncing ? `Syncing ${syncing}` : connected ? "Online" : "Offline";
  const applyUpdate = async () => {
    if (syncing) return;
    const registration = await navigator.serviceWorker?.getRegistration();
    registration?.waiting?.postMessage({ type: "ACTIVATE_OFFLINE_APP_UPDATE" });
  };

  return (
    <div className="flex items-center gap-2">
      {updateAvailable && <button type="button" onClick={applyUpdate} disabled={Boolean(syncing)} className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-800 disabled:opacity-50">Update available</button>}
      <Link
        to="/offline-sync"
        className="inline-flex max-w-[55vw] items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 sm:max-w-none sm:px-3"
        aria-label="Open offline sync center"
      >
        <span className={`h-2 w-2 rounded-full ${connected ? "bg-emerald-500" : "bg-amber-500"}`} />
        <span>{label}</span>
        {waiting > 0 && <span>{waiting} waiting</span>}
        {attention > 0 && <span className="text-rose-700">{attention} need attention</span>}
        {storagePressure >= 0.85 && <span className="text-rose-700">Low device storage</span>}
      </Link>
    </div>
  );
}

export default OfflineStatusBadge;
