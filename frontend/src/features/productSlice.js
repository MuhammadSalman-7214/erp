import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import axiosInstance from "../lib/axios";
import toast from "react-hot-toast";
import { uppercasePayload } from "../lib/uppercasePayload";
import { submitOfflineMutation } from "../lib/offlineMutations";
import { getOfflineScope, getOfflineSnapshot } from "../lib/offlineOutbox";

const initialState = {
  getallproduct: [],
  pagination: { page: 1, pageSize: 5, totalItems: 0, totalPages: 1 },
  isallproductget: false,
  isproductadd: false,
  isproductremove: false,
  searchdata: null,
  issearchdata: false,
  editedProduct: null,
  iseditedProduct: false,
  gettopproduct: null,
  isproductcodeadd: false,
  isproductcodegenerate: false,
  isproductcodeupdate: false,
  isproductcodedelete: false,
  offlineSnapshotAt: null,
};

const getId = (value) => value?.id ?? value?.id ?? value;

export const Addproduct = createAsyncThunk(
  "product/addproduct",
  async (product, { rejectWithValue, getState }) => {
    try {
      const normalizedProduct = uppercasePayload(product);

      const result = await submitOfflineMutation({ user: getState()?.auth?.user, method: "POST", url: "product", payload: normalizedProduct, entityType: "product", entityLabel: `Product: ${normalizedProduct.name || "New entry"}` });
      return result?.offlinePending ? result : result.product;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Product adding failed",
      );
    }
  },
);

export const EditProduct = createAsyncThunk(
  "product/editproduct",
  async ({ id, updatedData }, { rejectWithValue, getState }) => {
    if (!updatedData) {
      console.log("No data to update!");
      return rejectWithValue("No updated data provided");
    }

    try {
      const normalizedData = uppercasePayload(updatedData);

      return await submitOfflineMutation({ user: getState()?.auth?.user, method: "PUT", url: `product/${id}`, payload: normalizedData, entityType: "product", entityLabel: `Product: ${updatedData?.name || "Update"}` });
    } catch (error) {
      const errorMessage =
        error.response?.data?.message || "Failed to update product";
      toast.error(errorMessage);
      return rejectWithValue(errorMessage);
    }
  },
);

export const Removeproduct = createAsyncThunk(
  "product/removeproduct",
  async (productId, { rejectWithValue }) => {
    try {
      const response = await axiosInstance.delete(`product/${productId}`, {
        withCredentials: true,
      });
      return response.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Product remove failed",
      );
    }
  },
);

export const gettingallproducts = createAsyncThunk(
  "product/getproduct",
  async (
    { page = 1, pageSize = 1000, sortDir = "desc" } = {},
    { rejectWithValue, getState },
  ) => {
    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const cached = await getOfflineSnapshot(getOfflineScope(getState()?.auth?.user));
        if (!cached?.data?.products) return rejectWithValue("No offline product catalog is available on this device.");
        return {
          Products: cached.data.products,
          pagination: { page: 1, pageSize: cached.data.products.length, totalItems: cached.data.products.length, totalPages: 1 },
          offlineSnapshotAt: new Date(cached.cachedAt).toISOString(),
        };
      }
      const response = await axiosInstance.get("product", {
        params: { page, pageSize, sortDir },
        withCredentials: true,
      });
      if (response.offlineCache) {
        const cached = await getOfflineSnapshot(getOfflineScope(getState()?.auth?.user));
        if (cached?.data?.products) {
          return {
            Products: cached.data.products,
            pagination: { page: 1, pageSize: cached.data.products.length, totalItems: cached.data.products.length, totalPages: 1 },
            offlineSnapshotAt: new Date(cached.cachedAt).toISOString(),
          };
        }
      }
      return response.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data.message || "Product getting failed",
      );
    }
  },
);

export const Searchproduct = createAsyncThunk(
  "product/searchproduct",
  async (query, { rejectWithValue }) => {
    try {
      const response = await axiosInstance.get(
        `product/searchproduct?query=${query}`,
        {
          withCredentials: true,
        },
      );

      return response.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Product adding failed",
      );
    }
  },
);

export const getTopProductsByQuantity = createAsyncThunk(
  "product/getTopProductsByQuantity",
  async (_, { rejectWithValue }) => {
    try {
      const response = await axiosInstance.get(
        `product/getTopProductsByQuantity`,
        {
          withCredentials: true,
        },
      );
      return response.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Product getting failed",
      );
    }
  },
);

export const addProductCode = createAsyncThunk(
  "product/addProductCode",
  async ({ productId, codeData }, { rejectWithValue, getState }) => {
    try {
      const normalizedCodeData = uppercasePayload(codeData);
      const result = await submitOfflineMutation({ user: getState()?.auth?.user, method: "POST", url: `product/${productId}/codes`, payload: normalizedCodeData, entityType: "product", entityLabel: "Product barcode" });
      return result?.offlinePending ? result : { productId, productCode: result.productCode };
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Product code creation failed",
      );
    }
  },
);

export const generateProductCode = createAsyncThunk(
  "product/generateProductCode",
  async ({ productId, codeData = {} }, { rejectWithValue, getState }) => {
    try {
      const result = await submitOfflineMutation({ user: getState()?.auth?.user, method: "POST", url: `product/${productId}/codes/generate`, payload: codeData, entityType: "product", entityLabel: "Generate product barcode" });
      return result?.offlinePending ? result : { productId, productCode: result.productCode };
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Barcode generation failed",
      );
    }
  },
);

export const updateProductCode = createAsyncThunk(
  "product/updateProductCode",
  async ({ codeId, updates }, { rejectWithValue, getState }) => {
    try {
      const normalizedUpdates = uppercasePayload(updates);
      return await submitOfflineMutation({ user: getState()?.auth?.user, method: "PUT", url: `product/code/${codeId}`, payload: normalizedUpdates, entityType: "product", entityLabel: "Product barcode update" });
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Product code update failed",
      );
    }
  },
);

export const deleteProductCode = createAsyncThunk(
  "product/deleteProductCode",
  async ({ codeId, productId }, { rejectWithValue }) => {
    try {
      await axiosInstance.delete(`product/code/${codeId}`, {
        withCredentials: true,
      });
      return { codeId, productId };
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Product code delete failed",
      );
    }
  },
);

const productSlice = createSlice({
  name: "product",
  initialState: initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(gettingallproducts.pending, (state) => {
        state.isallproductget = true;
      })
      .addCase(gettingallproducts.fulfilled, (state, action) => {
        state.isallproductget = false;
        state.getallproduct = action.payload.Products || [];
        state.pagination = action.payload.pagination || state.pagination;
        state.offlineSnapshotAt = action.payload.offlineSnapshotAt || null;
      })

      .addCase(gettingallproducts.rejected, (state) => {
        state.isallproductget = false;
      })

      .addCase(Removeproduct.pending, (state) => {
        state.isproductremove = true;
      })
      .addCase(Removeproduct.fulfilled, (state, action) => {
        state.isproductremove = false;
        state.getallproduct = state.getallproduct.filter(
          (product) => getId(product) !== action.meta.arg,
        );
      })
      .addCase(Removeproduct.rejected, (state) => {
        state.isproductremove = false;
      })

      .addCase(Addproduct.pending, (state) => {
        state.isproductadd = true;
      })
      .addCase(Addproduct.fulfilled, (state, action) => {
        state.isproductadd = false;
        if (action.payload?.offlinePending) return;
        state.getallproduct.push(action.payload);
      })
      .addCase(Addproduct.rejected, (state) => {
        state.isproductadd = false;
      })

      .addCase(Searchproduct.pending, (state) => {
        state.issearchdata = true;
      })
      .addCase(Searchproduct.fulfilled, (state, action) => {
        state.issearchdata = false;
        state.searchdata = action.payload;
      })
      .addCase(Searchproduct.rejected, (state) => {
        state.issearchdata = false;
      })

      .addCase(EditProduct.pending, (state) => {
        state.iseditedProduct = true;
      })
      .addCase(EditProduct.fulfilled, (state, action) => {
        state.iseditedProduct = false;
        if (action.payload?.offlinePending) return;
        state.editedProduct = action.payload;
      })
      .addCase(EditProduct.rejected, (state) => {
        state.iseditedProduct = false;
      })

      .addCase(getTopProductsByQuantity.fulfilled, (state, action) => {
        const products = action.payload.topProducts || [];
        state.gettopproduct = products;
      })
      .addCase(getTopProductsByQuantity.rejected, () => {
        toast.error("Error fetching products");
      })

      .addCase(addProductCode.pending, (state) => {
        state.isproductcodeadd = true;
      })
      .addCase(addProductCode.fulfilled, (state, action) => {
        state.isproductcodeadd = false;
        if (action.payload?.offlinePending) return;
        const { productId, productCode } = action.payload || {};
        if (!productId || !productCode) return;
        const productIndex = state.getallproduct.findIndex(
          (product) => getId(product) === productId,
        );
        if (productIndex !== -1) {
          const existing = state.getallproduct[productIndex].productCodes || [];
          state.getallproduct[productIndex].productCodes = [
            productCode,
            ...existing,
          ];
          state.getallproduct[productIndex].totalQuantity =
            (state.getallproduct[productIndex].totalQuantity || 0) +
            Number(productCode.quantity || 0);
        }
      })
      .addCase(addProductCode.rejected, (state) => {
        state.isproductcodeadd = false;
      });

    builder
      .addCase(generateProductCode.pending, (state) => {
        state.isproductcodegenerate = true;
      })
      .addCase(generateProductCode.fulfilled, (state, action) => {
        state.isproductcodegenerate = false;
        if (action.payload?.offlinePending) return;
        const { productId, productCode } = action.payload || {};
        if (!productId || !productCode) return;
        const productIndex = state.getallproduct.findIndex(
          (product) => getId(product) === productId,
        );
        if (productIndex !== -1) {
          const existing = state.getallproduct[productIndex].productCodes || [];
          state.getallproduct[productIndex].productCodes = [
            productCode,
            ...existing,
          ];
          state.getallproduct[productIndex].totalQuantity =
            (state.getallproduct[productIndex].totalQuantity || 0) +
            Number(productCode.quantity || 0);
        }
      })
      .addCase(generateProductCode.rejected, (state) => {
        state.isproductcodegenerate = false;
      });

    builder
      .addCase(updateProductCode.pending, (state) => {
        state.isproductcodeupdate = true;
      })
      .addCase(updateProductCode.fulfilled, (state, action) => {
        state.isproductcodeupdate = false;
        if (action.payload?.offlinePending) return;
        const productCode = action.payload;
        if (!productCode?.product) return;
        const productIndex = state.getallproduct.findIndex(
          (product) => String(getId(product)) === String(productCode.product),
        );
        if (productIndex === -1) return;
        const codes = state.getallproduct[productIndex].productCodes || [];
        const updatedCodes = codes.map((code) =>
          String(getId(code)) === String(getId(productCode))
            ? productCode
            : code,
        );
        state.getallproduct[productIndex].productCodes = updatedCodes;
        state.getallproduct[productIndex].totalQuantity = updatedCodes.reduce(
          (sum, code) => sum + Number(code.quantity || 0),
          0,
        );
      })
      .addCase(updateProductCode.rejected, (state) => {
        state.isproductcodeupdate = false;
      });

    builder
      .addCase(deleteProductCode.pending, (state) => {
        state.isproductcodedelete = true;
      })
      .addCase(deleteProductCode.fulfilled, (state, action) => {
        state.isproductcodedelete = false;
        const { codeId, productId } = action.payload || {};
        if (!codeId || !productId) return;
        const productIndex = state.getallproduct.findIndex(
          (product) => String(getId(product)) === String(productId),
        );
        if (productIndex === -1) return;
        const codes = state.getallproduct[productIndex].productCodes || [];
        const updatedCodes = codes.filter(
          (code) => String(getId(code)) !== String(codeId),
        );
        state.getallproduct[productIndex].productCodes = updatedCodes;
        state.getallproduct[productIndex].totalQuantity = updatedCodes.reduce(
          (sum, code) => sum + Number(code.quantity || 0),
          0,
        );
      })
      .addCase(deleteProductCode.rejected, (state) => {
        state.isproductcodedelete = false;
      });
  },
});

export default productSlice.reducer;
