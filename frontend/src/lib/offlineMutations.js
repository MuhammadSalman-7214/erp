import axiosInstance from "./axios";
import { addOfflineMutation, createOfflineRequestId, getOfflineScope } from "./offlineOutbox";

export async function submitOfflineMutation({
  user,
  method = "POST",
  url,
  payload,
  entityType,
  entityLabel,
  offlineAllowed = true,
}) {
  const scope = getOfflineScope(user);
  if (!scope) throw new Error("Sign in before saving this entry.");
  const normalizedMethod = String(method || "POST").toUpperCase();
  const normalizedUrl = String(url || "").replace(/^\/+/, "").toLowerCase();
  // Any create, edit or delete can wait on the device; offline work is always on.
  // The only brake is the admin's "stop new offline entries" switch.
  const supportedAction = ["POST", "PUT", "PATCH", "DELETE"].includes(normalizedMethod) && Boolean(normalizedUrl);
  const canQueue = Boolean(offlineAllowed && supportedAction && !user?.offlineStopNew);

  const requestId = createOfflineRequestId();
  const queue = () => addOfflineMutation({
    method,
    url,
    payload,
    scope,
    requestId,
    entityType,
    entityLabel,
  });

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    if (!canQueue) throw new Error("This action must be completed while online.");
    await queue();
    return { success: true, offlinePending: true, message: "Saved on this device and waiting to sync", requestId };
  }

  try {
    const response = await axiosInstance.request({
      method,
      url,
      data: payload,
      withCredentials: true,
      silent: true,
      ...(canQueue ? { headers: { "Idempotency-Key": requestId } } : {}),
    });
    return response.data;
  } catch (error) {
    const status = error?.response?.status;
    if (!error.response || status >= 500 || status === 429) {
      if (!canQueue) throw error;
      await queue();
      return { success: true, offlinePending: true, message: "Saved on this device and waiting to sync", requestId };
    }
    throw error;
  }
}
