const DATABASE_NAME = "inventory-offline-outbox";
const DATABASE_VERSION = 4;
const STORE_NAME = "entries";
const RESPONSE_STORE_NAME = "apiResponses";
const META_STORE_NAME = "metadata";
const SNAPSHOT_STORE_NAME = "snapshots";

const createRequestId = () => {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `offline-${Date.now()}-${Math.random().toString(36).slice(2)}`;
};

export const getOfflineScope = (user) => {
  const userId = user?.id == null ? "" : String(user.id);
  const accountId = String(user?.accountId ?? user?.account_id ?? userId);
  return userId ? { userId, accountId } : null;
};

const openDatabase = () =>
  new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("This browser does not support local offline storage."));
      return;
    }

    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
      if (!database.objectStoreNames.contains(RESPONSE_STORE_NAME)) {
        database.createObjectStore(RESPONSE_STORE_NAME, { keyPath: "id" });
      }
      if (!database.objectStoreNames.contains(META_STORE_NAME)) {
        database.createObjectStore(META_STORE_NAME, { keyPath: "key" });
      }
      if (!database.objectStoreNames.contains(SNAPSHOT_STORE_NAME)) {
        database.createObjectStore(SNAPSHOT_STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open offline storage."));
    request.onblocked = () => reject(new Error("Offline storage is busy in another tab. Close other app tabs and try again."));
  });

const emitOutboxChanged = () => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("offline-outbox-updated"));
  }
};

export const createOfflineRequestId = createRequestId;

export async function recordServerContact(serverTime, scope) {
  if (!scope) return;
  const database = await openDatabase();
  const transaction = database.transaction(META_STORE_NAME, "readwrite");
  const value = Number.isFinite(Date.parse(serverTime || "")) ? Date.parse(serverTime) : Date.now();
  transaction.objectStore(META_STORE_NAME).put({ key: `last-server-contact:${scope.accountId}:${scope.userId}`, value, localValue: Date.now() });
  await new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error("Could not update offline session time."));
    transaction.onabort = () => reject(transaction.error || new Error("Could not update offline session time."));
  });
  database.close();
}

export async function canStartOfflineEntry(user) {
  if (!user?.offlineEnabled) return { allowed: false, message: "Offline work is not enabled for this business." };
  if (user?.offlineStopNew) return { allowed: false, message: "This business has stopped new offline entries. Connect to the server to continue." };
  const scope = getOfflineScope(user);
  if (!scope) return { allowed: false, message: "Sign in online before creating offline entries." };
  const database = await openDatabase();
  const transaction = database.transaction(META_STORE_NAME, "readonly");
  const request = transaction.objectStore(META_STORE_NAME).get(`last-server-contact:${scope.accountId}:${scope.userId}`);
  const metadata = await new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error("Could not read the offline session time."));
  });
  database.close();
  const lastContact = metadata?.value && metadata?.localValue
    ? Number(metadata.value) + Math.max(0, Date.now() - Number(metadata.localValue))
    : Number(metadata?.value || 0);
  const maxHours = Math.max(1, Number(user.offlineMaxHours) || 72);
  if (!lastContact || Date.now() - lastContact > maxHours * 60 * 60 * 1000) {
    return { allowed: false, message: `Connect to the server before saving new offline entries. The ${maxHours}-hour offline limit has expired.` };
  }
  return { allowed: true };
}

const snapshotIdFor = (scope) => `${scope.accountId}:${scope.userId}`;

export async function saveOfflineSnapshot(scope, data) {
  if (!scope) return;
  const database = await openDatabase();
  const transaction = database.transaction(SNAPSHOT_STORE_NAME, "readwrite");
  transaction.objectStore(SNAPSHOT_STORE_NAME).put({
    id: snapshotIdFor(scope),
    accountId: scope.accountId,
    userId: scope.userId,
    data,
    cachedAt: Number.isFinite(Date.parse(data?.serverTime || "")) ? Date.parse(data.serverTime) : Date.now(),
  });
  await new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error("Could not save offline business data."));
    transaction.onabort = () => reject(transaction.error || new Error("Could not save offline business data."));
  });
  database.close();
}

export async function getOfflineSnapshot(scope) {
  if (!scope) return null;
  const database = await openDatabase();
  const transaction = database.transaction(SNAPSHOT_STORE_NAME, "readonly");
  const request = transaction.objectStore(SNAPSHOT_STORE_NAME).get(snapshotIdFor(scope));
  const result = await new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error("Could not read offline business data."));
  });
  database.close();
  return result;
}

export async function nextTemporarySaleNumber() {
  const database = await openDatabase();
  const transaction = database.transaction(META_STORE_NAME, "readwrite");
  const store = transaction.objectStore(META_STORE_NAME);
  const deviceRequest = store.get("device-id");
  let temporaryNumber = "";
  deviceRequest.onsuccess = () => {
    const deviceId = deviceRequest.result?.value || createRequestId().replace(/[^a-zA-Z0-9]/g, "").slice(0, 12);
    store.put({ key: "device-id", value: deviceId });
    const sequenceRequest = store.get("sale-sequence");
    sequenceRequest.onsuccess = () => {
      const sequence = Number(sequenceRequest.result?.value || 0) + 1;
      store.put({ key: "sale-sequence", value: sequence });
      temporaryNumber = `OFF-${deviceId.slice(0, 6).toUpperCase()}-${String(sequence).padStart(4, "0")}`;
    };
  };
  await new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error("Could not create a temporary sale number."));
    transaction.onabort = () => reject(transaction.error || new Error("Could not create a temporary sale number."));
  });
  database.close();
  if (!temporaryNumber) throw new Error("Could not create a temporary sale number.");
  return temporaryNumber;
}

export async function addOfflineCustomer(payload, scope, requestId = createRequestId()) {
  return addOfflineMutation({
    method: "POST",
    url: "customer",
    payload,
    scope,
    requestId,
    entityType: "customer",
    entityLabel: `Customer: ${payload?.name || "New entry"}`,
    kind: "customer.create",
  });
}

export async function addOfflineMutation({
  method,
  url,
  payload,
  scope,
  requestId = createRequestId(),
  entityType,
  entityLabel,
  kind = "mutation",
  status = "pending",
}) {
  if (!scope) throw new Error("Sign in before saving an offline entry.");
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, "readwrite");
  const entry = {
    id: requestId,
    kind,
    entityType,
    entityLabel: entityLabel || `${entityType || "Entry"} update`,
    method: String(method || "POST").toUpperCase(),
    url,
    payload,
    temporaryNumber: payload?.temporaryNumber || null,
    deviceId: payload?.deviceId || null,
    realSaleAt: payload?.realSaleAt || null,
    userId: scope.userId,
    accountId: scope.accountId,
    createdAt: new Date().toISOString(),
    status,
    attemptCount: 0,
    lastError: "",
  };
  transaction.objectStore(STORE_NAME).put(entry);
  await new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error("Could not save the pending entry."));
    transaction.onabort = () => reject(transaction.error || new Error("Could not save the pending entry."));
  });
  database.close();
  emitOutboxChanged();
  return entry;
}

export async function getOfflineEntries(scope) {
  if (!scope) return [];
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, "readonly");
  const request = transaction.objectStore(STORE_NAME).getAll();
  const entries = await new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error || new Error("Could not read pending entries."));
  });
  database.close();
  const scopedEntries = entries
    .filter((entry) => entry.userId === scope.userId && entry.accountId === scope.accountId)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  const now = Date.now();
  const visibleEntries = [];
  for (const entry of scopedEntries) {
    if (entry.status === "synced" && now - Date.parse(entry.syncedAt || entry.createdAt) > 7 * 24 * 60 * 60 * 1000) {
      await removeOfflineEntry(entry.id);
      continue;
    }
    if (entry.status === "syncing" && now - Date.parse(entry.syncStartedAt || entry.createdAt) > 2 * 60 * 1000) {
      await updateOfflineEntry(entry.id, { status: "pending", lastError: "Sync was interrupted. It will be retried." });
      visibleEntries.push({ ...entry, status: "pending" });
      continue;
    }
    visibleEntries.push(entry);
  }
  return visibleEntries;
}

export async function updateOfflineEntry(id, changes) {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, "readwrite");
  const store = transaction.objectStore(STORE_NAME);
  const request = store.get(id);
  request.onsuccess = () => {
    if (request.result) store.put({ ...request.result, ...changes, updatedAt: new Date().toISOString() });
  };
  await new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error("Could not update the pending entry."));
    transaction.onabort = () => reject(transaction.error || new Error("Could not update the pending entry."));
  });
  database.close();
  emitOutboxChanged();
}

export async function removeOfflineEntry(id) {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, "readwrite");
  transaction.objectStore(STORE_NAME).delete(id);
  await new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error("Could not remove the pending entry."));
    transaction.onabort = () => reject(transaction.error || new Error("Could not remove the pending entry."));
  });
  database.close();
  emitOutboxChanged();
}

export function requestOfflineSync() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("offline-sync-requested"));
  }
}

const stableParams = (params = {}) =>
  Object.fromEntries(Object.entries(params).sort(([left], [right]) => left.localeCompare(right)));

export const createApiCacheKey = (url, params, scope) =>
  `${scope.accountId}:${scope.userId}:${url || ""}:${JSON.stringify(stableParams(params))}`;

export async function cacheApiResponse(id, data) {
  const database = await openDatabase();
  const transaction = database.transaction(RESPONSE_STORE_NAME, "readwrite");
  transaction.objectStore(RESPONSE_STORE_NAME).put({ id, data, cachedAt: Date.now() });
  await new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error("Could not cache API response."));
    transaction.onabort = () => reject(transaction.error || new Error("Could not cache API response."));
  });
  database.close();
}

export async function getCachedApiResponse(id) {
  const database = await openDatabase();
  const transaction = database.transaction(RESPONSE_STORE_NAME, "readonly");
  const request = transaction.objectStore(RESPONSE_STORE_NAME).get(id);
  const cached = await new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error("Could not read cached API response."));
  });
  database.close();
  if (!cached) return null;
  if (Date.now() - cached.cachedAt > 30 * 24 * 60 * 60 * 1000) return null;
  return cached.data;
}
