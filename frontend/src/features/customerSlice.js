import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import axiosInstance from "../lib/axios";
import toast from "react-hot-toast";
import { uppercasePayload } from "../lib/uppercasePayload";
import {
  addOfflineCustomer,
  createOfflineRequestId,
  getOfflineScope,
  canStartOfflineEntry,
  getOfflineSnapshot,
  getOfflineEntries,
} from "../lib/offlineOutbox";
import { submitOfflineMutation } from "../lib/offlineMutations";

const initialState = {
  getAllCustomer: null,
  pagination: { page: 1, pageSize: 5, totalItems: 0, totalPages: 1 },
  isAllCustomer: false,
  isCustomerAdd: false,
  isCustomerRemove: false,
  searchData: null,
  editedCustomer: null,
  offlineSnapshotAt: null,
};

const getId = (value) => value?.id ?? value?.id ?? value;

export const createCustomer = createAsyncThunk(
  "customer/create",
  async (customer, { rejectWithValue, getState }) => {
    const scope = getOfflineScope(getState()?.auth?.user);
    if (!scope) {
      return rejectWithValue("Sign in before creating a customer.");
    }

    const payload = uppercasePayload(customer);
    const requestId = createOfflineRequestId();
    const savePendingCustomer = async (offlineOrigin = false) => {
      const queuePayload = offlineOrigin ? { ...payload, offlineCreatedAt: new Date().toISOString() } : payload;
      const entry = await addOfflineCustomer(queuePayload, scope, requestId);
      return {
        success: true,
        offlinePending: true,
        message: "Saved on this device and waiting to sync",
        outboxId: entry.id,
        customer: {
          id: "offline:" + entry.id,
          user_id: scope.accountId,
          name: payload.name,
          contactInfo: payload.contactInfo,
          openingBalance: Number(payload.openingBalance) || 0,
          openingBalanceNote: payload.openingBalanceNote || "",
        },
      };
    };

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      try {
        const permission = await canStartOfflineEntry(getState()?.auth?.user);
        if (!permission.allowed) return rejectWithValue(permission.message);
        return await savePendingCustomer(true);
      } catch (error) {
        return rejectWithValue(error.message || "Could not save this entry offline.");
      }
    }

    try {
      const response = await axiosInstance.post("customer", payload, {
        withCredentials: true,
        silent: true,
        headers: { "Idempotency-Key": requestId },
      });
      return response.data;
    } catch (error) {
      const status = error?.response?.status;
      const mayHaveBeenSaved = !error.response || status >= 500 || status === 429;
      if (mayHaveBeenSaved) {
        try {
          return await savePendingCustomer();
        } catch (storageError) {
          return rejectWithValue(storageError.message || "Could not save this entry offline.");
        }
      }
      return rejectWithValue(error.response?.data?.message || "Customer creation failed");
    }
  },
);

export const getAllCustomers = createAsyncThunk(
  "customer/getAll",
  async (
    { page = 1, pageSize = 1000, sortDir = "asc" } = {},
    { rejectWithValue, getState },
  ) => {
    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const user = getState()?.auth?.user;
        const scope = getOfflineScope(user);
        const cached = await getOfflineSnapshot(scope);
        if (!cached?.data?.customers) return rejectWithValue("No offline customer list is available on this device.");
        const pendingEntries = await getOfflineEntries(scope);
        const queuedCustomers = pendingEntries
          .filter((entry) => entry.kind === "customer.create" && !["synced", "discarded"].includes(entry.status))
          .map((entry) => ({
            id: `offline:${entry.id}`,
            user_id: scope.accountId,
            name: entry.payload?.name || "New customer",
            contactInfo: entry.payload?.contactInfo || { phone: "", address: "" },
            openingBalance: Number(entry.payload?.openingBalance) || 0,
            offlinePending: true,
          }));
        const customers = [...queuedCustomers, ...cached.data.customers];
        return {
          success: true,
          customers,
          pagination: { page: 1, pageSize: customers.length, totalItems: customers.length, totalPages: 1 },
          offlineSnapshotAt: new Date(cached.cachedAt).toISOString(),
        };
      }
      const response = await axiosInstance.get("customer", {
        params: { page, pageSize, sortDir },
        withCredentials: true,
      });
      if (response.offlineCache) {
        const scope = getOfflineScope(getState()?.auth?.user);
        const cached = await getOfflineSnapshot(scope);
        if (cached?.data?.customers) {
          const pendingEntries = await getOfflineEntries(scope);
          const queuedCustomers = pendingEntries
            .filter((entry) => entry.kind === "customer.create" && !["synced", "discarded"].includes(entry.status))
            .map((entry) => ({
              id: `offline:${entry.id}`,
              user_id: scope.accountId,
              name: entry.payload?.name || "New customer",
              contactInfo: entry.payload?.contactInfo || { phone: "", address: "" },
              openingBalance: Number(entry.payload?.openingBalance) || 0,
              offlinePending: true,
            }));
          const customers = [...queuedCustomers, ...cached.data.customers];
          return {
            success: true,
            customers,
            pagination: { page: 1, pageSize: customers.length, totalItems: customers.length, totalPages: 1 },
            offlineSnapshotAt: new Date(cached.cachedAt).toISOString(),
          };
        }
      }
      return response.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Customer retrieval failed",
      );
    }
  },
);

export const removeCustomer = createAsyncThunk(
  "customer/delete",
  async (customerId, { rejectWithValue }) => {
    try {
      const response = await axiosInstance.delete(`customer/${customerId}`, {
        withCredentials: true,
      });
      return response.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Customer remove failed",
      );
    }
  },
);

export const searchCustomer = createAsyncThunk(
  "customer/search",
  async (query, { rejectWithValue }) => {
    try {
      const response = await axiosInstance.get(
        `customer/searchCustomer?query=${query}`,
        { withCredentials: true },
      );
      return response.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Customer search failed",
      );
    }
  },
);

export const editCustomer = createAsyncThunk(
  "customer/update",
  async ({ customerId, updatedData }, { rejectWithValue, getState }) => {
    try {
      const payload = uppercasePayload(updatedData);
      return await submitOfflineMutation({ user: getState()?.auth?.user, method: "PUT", url: `customer/${customerId}`, payload, entityType: "customer", entityLabel: `Customer: ${updatedData?.name || "Update"}` });
    } catch (error) {
      const errorMessage =
        error.response?.data?.message || "Failed to update customer";
      toast.error(errorMessage);
      return rejectWithValue(errorMessage);
    }
  },
);

const customerSlice = createSlice({
  name: "customer",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(createCustomer.pending, (state) => {
        state.isCustomerAdd = true;
      })
      .addCase(createCustomer.fulfilled, (state, action) => {
        state.isCustomerAdd = false;
        if (state.getAllCustomer && !action.payload?.offlinePending) {
          state.getAllCustomer.unshift(action.payload.customer);
        }
      })
      .addCase(createCustomer.rejected, (state, action) => {
        state.isCustomerAdd = false;
        toast.error(action.payload || "Error creating customer");
      })
      .addCase(getAllCustomers.pending, (state) => {
        state.isAllCustomer = true;
      })
      .addCase(getAllCustomers.fulfilled, (state, action) => {
        state.isAllCustomer = false;
        state.getAllCustomer = action.payload.customers || [];
        state.pagination = action.payload.pagination || state.pagination;
        state.offlineSnapshotAt = action.payload.offlineSnapshotAt || null;
      })
      .addCase(getAllCustomers.rejected, (state, action) => {
        state.isAllCustomer = false;
        toast.error(action.payload || "Error retrieving customers");
      })
      .addCase(removeCustomer.pending, (state) => {
        state.isCustomerRemove = true;
      })
      .addCase(removeCustomer.fulfilled, (state, action) => {
        state.isCustomerRemove = false;
        state.getAllCustomer = state.getAllCustomer?.filter(
          (customer) => getId(customer) !== action.meta.arg,
        );
      })
      .addCase(removeCustomer.rejected, (state, action) => {
        state.isCustomerRemove = false;
        toast.error(action.payload || "Error removing customer");
      })
      .addCase(searchCustomer.fulfilled, (state, action) => {
        state.searchData = action.payload.customers || [];
      })
      .addCase(editCustomer.fulfilled, (state, action) => {
        if (action.payload?.offlinePending) return;
        state.editedCustomer = action.payload.customer;
        const index = state.getAllCustomer?.findIndex(
          (customer) => getId(customer) === getId(action.payload.customer),
        );
        if (index !== undefined && index > -1) {
          state.getAllCustomer[index] = action.payload.customer;
        }
      });
  },
});

export default customerSlice.reducer;
