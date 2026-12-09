import axios from "axios";
import toast from "react-hot-toast";
import { cacheApiResponse, createApiCacheKey, getCachedApiResponse, getOfflineScope, recordServerContact } from "./offlineOutbox";

const fallbackURL = "http://localhost:8009";
const fallbackTimeout = 30000;
const fallbackWriteTimeout = 10000;
const requestTimeout = Number(
  process.env.REACT_APP_REQUEST_TIMEOUT_MS || fallbackTimeout,
);
const writeTimeout = Number(
  process.env.REACT_APP_WRITE_REQUEST_TIMEOUT_MS || fallbackWriteTimeout,
);

const axiosInstance = axios.create({
  baseURL: `${process.env.REACT_APP_BACKEND_URL || fallbackURL}/api`,
  withCredentials: true,
  timeout: requestTimeout,
});

const getScopedCacheId = (config) => {
  if (typeof window === "undefined" || !config?.url || config.method?.toLowerCase() !== "get") return null;
  if (config.url.includes("auth/")) return null;
  try {
    const user = JSON.parse(localStorage.getItem("user") || "null");
    const scope = getOfflineScope(user);
    return scope ? createApiCacheKey(config.url, config.params, scope) : null;
  } catch {
    return null;
  }
};

axiosInstance.interceptors.request.use((config) => {
  if (config.method && config.method.toLowerCase() !== "get") {
    config.timeout = writeTimeout;
  }
  return config;
});

axiosInstance.interceptors.response.use(
  (response) => {
    let responseUser = null;
    if (response.config?.url?.includes("auth/me")) responseUser = response.data?.user || null;
    if (!responseUser && typeof localStorage !== "undefined") {
      try { responseUser = JSON.parse(localStorage.getItem("user") || "null"); } catch { responseUser = null; }
    }
    recordServerContact(response.data?.serverTime || response.headers?.date, getOfflineScope(responseUser)).catch(() => {});
    const cacheId = getScopedCacheId(response.config);
    if (cacheId) {
      cacheApiResponse(cacheId, response.data).catch(() => {});
      window.dispatchEvent(new Event("offline-api-cache-refreshed"));
    }
    return response;
  },
  async (error) => {
    const cacheId = getScopedCacheId(error?.config);
    const status = error?.response?.status;
    if (cacheId && (!error.response || status >= 500)) {
      try {
        const data = await getCachedApiResponse(cacheId);
        if (data !== null) {
          window.dispatchEvent(new Event("offline-api-cache-used"));
          return {
            data,
            status: 200,
            statusText: "OK",
            headers: {},
            config: error.config,
            request: error.request,
            offlineCache: true,
          };
        }
      } catch {
        // Continue with the original request error if browser storage is unavailable.
      }
    }
    if (error?.config?.silent) {
      return Promise.reject(error);
    }
    if (
      error?.config?.skipAuthRedirect ||
      error?.config?.url?.includes("/auth/me")
    ) {
      return Promise.reject(error);
    }

    if (error?.code === "ECONNABORTED" || error?.message?.includes("timeout")) {
      const message =
        error?.response?.data?.message ||
        "Request timed out. Please try again.";
      toast.error(message);
      return Promise.reject(error);
    }

    if (status === 401 || status === 403) {
      const message =
        error?.response?.data?.message ||
        error?.response?.data?.error ||
        "Unauthorized";
      console.error("Auth error:", message, error?.response?.data);
      toast.error(message);
    }
    return Promise.reject(error);
  },
);

export default axiosInstance;
