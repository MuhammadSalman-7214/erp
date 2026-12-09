import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { addOfflineMutation, getOfflineEntries, getOfflineScope, updateOfflineEntry } from "../lib/offlineOutbox";
import { requestOfflineSync } from "../lib/offlineOutbox";

const getPath = (object, path) => path.split(".").reduce((value, key) => value?.[key], object);
const setPath = (object, path, value) => {
  const copy = Array.isArray(object) ? [...object] : { ...object };
  const [head, ...rest] = path.split(".");
  copy[head] = rest.length ? setPath(copy[head] || {}, rest.join("."), value) : value;
  return copy;
};
const EDIT_FIELDS = {
  "customer.create": [["Name", "name"], ["Phone", "contactInfo.phone"], ["City", "contactInfo.city"], ["Address", "contactInfo.address"], ["Email", "contactInfo.email"]],
  payment: [["Amount", "amount", "number"], ["Method", "method"], ["Description", "description"]],
  "sale.create": [["Payment method", "paymentMethod"], ["Received amount", "receivedAmount", "number"], ["Carriage", "carage", "number"], ["Notes", "notes"]],
};
const editFieldsFor = (entry) =>
  EDIT_FIELDS[entry?.kind] || (String(entry?.url || "").toLowerCase().startsWith("payment") ? EDIT_FIELDS.payment : null);

function OfflineSyncCenterPage() {
  const user = useSelector((state) => state.auth.user);
  const scope = useMemo(() => getOfflineScope(user), [user]);
  const [entries, setEntries] = useState([]);
  const [editing, setEditing] = useState(null);
  const [editedPayload, setEditedPayload] = useState("");
  const [draft, setDraft] = useState(null);
  const [showJson, setShowJson] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);

  const refresh = useCallback(async () => {
    if (!scope) return setEntries([]);
    try { setEntries(await getOfflineEntries(scope)); } catch { setEntries([]); }
  }, [scope]);

  useEffect(() => {
    refresh();
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("offline-outbox-updated", refresh);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("offline-outbox-updated", refresh);
    };
  }, [refresh]);

  const retry = async (entry) => {
    await updateOfflineEntry(entry.id, { status: "pending", retryAt: null, lastError: "" });
    requestOfflineSync();
  };

  const discard = async (entry) => {
    const reason = window.prompt("Why is this waiting entry being discarded?");
    if (!reason?.trim()) return;
    await addOfflineMutation({
      method: "POST",
      url: "offline/discards",
      payload: {
        sourceRequestId: entry.id,
        entityType: entry.entityType || entry.kind,
        entityLabel: entry.entityLabel || "",
        temporaryNumber: entry.temporaryNumber || "",
        reason: reason.trim(),
      },
      scope,
      entityType: "audit",
      entityLabel: `Discard audit: ${entry.entityLabel || entry.kind}`,
      kind: "audit.discard",
    });
    await updateOfflineEntry(entry.id, { status: "discarded", discardReason: reason.trim(), discardedAt: new Date().toISOString() });
  };

  const beginEdit = (entry) => {
    setEditing(entry);
    setDraft(entry.payload);
    setShowJson(!editFieldsFor(entry));
    setEditedPayload(JSON.stringify(entry.payload, null, 2));
  };

  const changeDraft = (path, value, type) => {
    const next = setPath(draft, path, type === "number" ? (value === "" ? "" : Number(value)) : value);
    setDraft(next);
    setEditedPayload(JSON.stringify(next, null, 2));
  };

  const saveEdit = async () => {
    if (!editing || !scope) return;
    let payload;
    try { payload = JSON.parse(editedPayload); }
    catch { window.alert("Enter valid JSON before saving."); return; }
    if (editFieldsFor(editing) && editing.kind === "customer.create" && !String(payload?.name || "").trim()) {
      window.alert("A customer needs a name.");
      return;
    }
    const newEntry = await addOfflineMutation({
      method: editing.method,
      url: editing.url,
      payload,
      scope,
      entityType: editing.entityType,
      entityLabel: editing.entityLabel,
      kind: editing.kind,
      status: editing.kind === "sale.create" && payload.customerRequestId ? "blocked" : "pending",
    });
    if (editing.kind === "customer.create") {
      const dependentEntries = await getOfflineEntries(scope);
      for (const dependent of dependentEntries) {
        if (dependent.payload?.customerRequestId === editing.id) {
          await updateOfflineEntry(dependent.id, {
            payload: { ...dependent.payload, customerRequestId: newEntry.id },
            status: "blocked",
            lastError: "Waiting for the edited customer to sync.",
          });
        }
      }
    }
    await updateOfflineEntry(editing.id, {
      status: "discarded",
      discardReason: `Replaced by edited entry ${newEntry.id}`,
      discardedAt: new Date().toISOString(),
    });
    setEditing(null);
    setEditedPayload("");
    setDraft(null);
  };

  if (!scope) return <main className="p-6">Sign in to view this device’s sync queue.</main>;
  const waiting = entries.filter((entry) => !["synced", "discarded"].includes(entry.status));

  return (
    <main className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Sync Center</h1>
          <p className="mt-1 text-sm text-slate-600">{online ? "Connection available" : "Offline"} · {waiting.length} waiting · {entries.filter((entry) => entry.status === "needs_attention").length} need attention</p>
        </div>
        <button type="button" onClick={requestOfflineSync} disabled={!online || !waiting.length} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Sync now</button>
      </header>

      {editing && (
        <section className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <h2 className="font-semibold text-amber-900">Edit and retry: {editing.entityLabel}</h2>
          {editing.lastError && <p className="rounded-lg bg-white px-3 py-2 text-sm text-amber-900">Why it needs attention: {editing.lastError}</p>}
          {!showJson && editFieldsFor(editing) && (
            <div className="grid gap-3 sm:grid-cols-2">
              {editFieldsFor(editing).map(([label, path, type]) => (
                <label key={path} className="block text-sm text-amber-900">
                  {label}
                  <input
                    type={type === "number" ? "number" : "text"}
                    value={getPath(draft, path) ?? ""}
                    onChange={(event) => changeDraft(path, event.target.value, type)}
                    className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </label>
              ))}
              {Array.isArray(draft?.products) && draft.products.map((item, index) => (
                <div key={index} className="grid grid-cols-2 gap-3 sm:col-span-2">
                  <label className="block text-sm text-amber-900">
                    Line {index + 1} quantity
                    <input type="number" min="1" value={item.quantity ?? ""} onChange={(event) => changeDraft(`products.${index}.quantity`, event.target.value, "number")} className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm text-slate-900" />
                  </label>
                  <label className="block text-sm text-amber-900">
                    Line {index + 1} price
                    <input type="number" min="0" step="0.01" value={item.price ?? ""} onChange={(event) => changeDraft(`products.${index}.price`, event.target.value, "number")} className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm text-slate-900" />
                  </label>
                </div>
              ))}
            </div>
          )}
          {editFieldsFor(editing) && (
            <button type="button" onClick={() => { if (showJson) { try { setDraft(JSON.parse(editedPayload)); } catch { window.alert("Fix the JSON before going back to the form."); return; } } setShowJson((value) => !value); }} className="text-sm font-medium text-amber-900 underline">
              {showJson ? "Back to simple form" : "Advanced (JSON)"}
            </button>
          )}
          {showJson && <textarea value={editedPayload} onChange={(event) => setEditedPayload(event.target.value)} rows={12} className="w-full rounded-lg border border-amber-300 bg-white p-3 font-mono text-xs" aria-label="Edit queued action payload" />}
          <div className="flex gap-2">
            <button type="button" onClick={saveEdit} className="rounded-lg bg-amber-800 px-3 py-2 text-sm font-semibold text-white">Save as new request</button>
            <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">Cancel</button>
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {entries.length === 0 ? <p className="p-6 text-sm text-slate-600">No saved entries on this device.</p> : (
          <ul className="divide-y divide-slate-100">
            {entries.map((entry) => (
              <li key={entry.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <h2 className="font-semibold text-slate-900">{entry.entityLabel || "Saved entry"}</h2>
                  <p className="mt-1 text-xs text-slate-500">{entry.status === "paused_auth" ? "Paused - sign in" : entry.status.replace(/_/g, " ")} · {new Date(entry.createdAt).toLocaleString()} · {entry.attemptCount || 0} attempts</p>
                  {entry.lastError && <p className="mt-1 text-sm text-rose-700">{entry.lastError}</p>}
                  {entry.status === "synced" && entry.serverResult?.sale?.invoiceNumber && <p className="mt-1 text-sm text-emerald-700">Official invoice: {entry.serverResult.sale.invoiceNumber}</p>}
                  {entry.status === "discarded" && entry.discardReason && <p className="mt-1 text-sm text-slate-500">Discard reason: {entry.discardReason}</p>}
                  {entry.temporaryNumber && <p className="mt-1 text-xs text-slate-500">Temporary number: {entry.temporaryNumber}</p>}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {entry.status === "needs_attention" && <button type="button" onClick={() => retry(entry)} disabled={!online} className="rounded-md border border-amber-300 px-3 py-1.5 text-sm text-amber-900 disabled:opacity-50">Retry</button>}
                  {entry.status === "needs_attention" && <button type="button" onClick={() => beginEdit(entry)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">Edit and retry</button>}
                  {!['synced', 'discarded'].includes(entry.status) && <button type="button" onClick={() => discard(entry)} className="rounded-md border border-rose-200 px-3 py-1.5 text-sm text-rose-700">Discard</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

export default OfflineSyncCenterPage;
