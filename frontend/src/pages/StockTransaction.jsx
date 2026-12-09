import { useEffect, useMemo, useState } from "react";
import { IoMdSearch } from "react-icons/io";
import { FiCamera } from "react-icons/fi";
import { Plus } from "lucide-react";
import { useDispatch, useSelector } from "react-redux";
import BarcodeScannerModal from "../Components/BarcodeScannerModal";
import BarcodeAssignModal from "../Components/BarcodeAssignModal";
import { lookupProductCodeByCode } from "../lib/barcodeApi";
import FormattedTime from "../lib/FormattedTime";
import {
  createStockTransaction,
  getAllStockTransactions,
  searchstockdata,
} from "../features/stocktransactionSlice";
import { gettingallSupplier } from "../features/SupplierSlice";
import { gettingallproducts } from "../features/productSlice";
import toast from "react-hot-toast";
import { useRolePermissions } from "../hooks/useRolePermissions";
import NoData from "../Components/NoData";
import DrawerPanel from "../Components/DrawerPanel";
import { sortByDateValue } from "../lib/dateFormat";
import { validateNumberInput, validateTextInput } from "../lib/formValidation";

import CodeBadge from "../Components/CodeBadge";
import TablePagination from "../UI/TablePagination";
import StockTransactionRecordDrawer from "../Components/StockTransactionRecordDrawer";

const STOCK_GRID =
  "grid grid-cols-[36px_minmax(160px,1.4fr)_minmax(110px,0.8fr)_100px_88px_minmax(130px,1fr)_minmax(130px,1fr)] gap-3 px-[22px]";

function StockTransaction({ readOnly = false }) {
  const { getallStocks, iscreatedStocks, searchdata, pagination } = useSelector(
    (state) => state.stocktransaction,
  );

  const { getallSupplier } = useSelector((state) => state.supplier);
  const { getallproduct } = useSelector((state) => state.product);

  const dispatch = useDispatch();
  const [query, setquery] = useState("");
  const [product, setproduct] = useState("");
  const [productCode, setProductCode] = useState("");
  const [type, settype] = useState("");
  const [quantity, setquantity] = useState("");
  const [supplier, setsupplier] = useState("");
  const [errors, setErrors] = useState({});
  const [isFormVisible, setIsFormVisible] = useState(false);
  const [isDrawerMinimized, setIsDrawerMinimized] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [showScanner, setShowScanner] = useState(false);
  const [unknownScanCode, setUnknownScanCode] = useState("");
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [transactionDateSort, setTransactionDateSort] = useState("asc");
  const [viewing, setViewing] = useState(null);
  const { hasPermission, isReadOnly: checkReadOnly } = useRolePermissions();
  const { sidebarOpen } = useSelector((state) => state.sidebar);
  const PAGE_SIZE = 1000;
  const [currentPage, setCurrentPage] = useState(1);
  // Determine if page is in read-only mode (from props OR role)
  const isReadOnlyMode = readOnly || checkReadOnly("stock");
  const canWrite = hasPermission("stock", "write");

  useEffect(() => {
    if (query.trim() !== "") {
      const repeatTimeout = setTimeout(() => {
        dispatch(searchstockdata(query));
      }, 500);
      return () => clearTimeout(repeatTimeout);
    }
  }, [query, dispatch]);

  useEffect(() => {
    dispatch(gettingallproducts());
    dispatch(gettingallSupplier());
  }, [dispatch]);

  useEffect(() => {
    dispatch(
      getAllStockTransactions({
        page: currentPage,
        pageSize: PAGE_SIZE,
        sortDir: transactionDateSort,
      }),
    );
  }, [dispatch, currentPage, transactionDateSort]);

  useEffect(() => {
    setCurrentPage(1);
  }, [query]);

  const selectedProductRecord = useMemo(
    () => getallproduct.find((p) => String(p.id) === String(product)),
    [getallproduct, product],
  );
  const availableCodes = selectedProductRecord?.productCodes || [];

  const resolveScannedCode = async (rawCode) => {
    const scanned = String(rawCode || "").trim();
    if (!scanned) return;

    const normalized = scanned.toLowerCase();
    let matchedProduct = null;
    let matchedCode = null;

    getallproduct.forEach((productRecord) => {
      (productRecord.productCodes || []).forEach((code) => {
        if (String(code.code || "").toLowerCase() === normalized) {
          matchedProduct = productRecord;
          matchedCode = code;
        }
      });
    });

    if (matchedProduct && matchedCode) {
      setproduct(matchedProduct.id);
      setProductCode(matchedCode.id);
      toast.success(`Selected ${matchedProduct.name} — ${matchedCode.code}`);
      return;
    }

    try {
      const data = await lookupProductCodeByCode(scanned);
      if (data.match === "single") {
        await dispatch(gettingallproducts());
        setproduct(data.product.id);
        setProductCode(data.productCode.id);
        toast.success(
          `Selected ${data.product.name} — ${data.productCode.code}`,
        );
      } else if (data.match === "multiple") {
        toast.error(
          `"${scanned}" matches more than one product — please select manually.`,
        );
      }
    } catch (error) {
      if (error?.response?.status === 404) {
        setShowScanner(false);
        setUnknownScanCode(scanned);
        setShowAssignModal(true);
        return;
      }
      const message =
        error?.response?.data?.message ||
        `No product found for code "${scanned}"`;
      toast.error(message);
    }
  };

  const handleBarcodeAssigned = (matchedProductRecord, productCode) => {
    if (!matchedProductRecord || !productCode) return;
    setproduct(matchedProductRecord.id);
    setProductCode(productCode.id);
    toast.success(`Selected ${matchedProductRecord.name} — ${productCode.code}`);
    setShowAssignModal(false);
    setUnknownScanCode("");
  };

  const resetForm = () => {
    setproduct("");
    setProductCode("");
    settype("");
    setquantity("");
    setsupplier("");
    setErrors({});
  };

  const closeForm = () => {
    setIsFormVisible(false);
    setIsDrawerMinimized(false);
    setSelectedProduct(null);
    resetForm();
  };

  const openForm = () => {
    setIsDrawerMinimized(false);
    setIsFormVisible(true);
    setErrors({});
  };

  const validateField = (field, value, validator) => {
    const result = validator(value);
    setErrors((prev) => ({
      ...prev,
      [field]: result.ok ? "" : result.message,
    }));
    return result;
  };

  const submitstocktranscation = async (event) => {
    event.preventDefault();

    if (!type || !product || !productCode || !quantity) {
      toast.error("Please fill all required fields!");
      return;
    }

    const typeCheck = validateField("type", type, (value) =>
      validateTextInput(value, "Type", {
        required: true,
        maxLength: 40,
      }),
    );
    if (!typeCheck.ok) {
      toast.error(typeCheck.message);
      return;
    }

    const quantityCheck = validateField("quantity", quantity, (value) =>
      validateNumberInput(value, "Quantity", {
        min: 1,
        allowZero: false,
        integer: true,
      }),
    );
    if (!quantityCheck.ok) {
      toast.error(quantityCheck.message);
      return;
    }

    const supplierCheck = validateField("supplier", supplier, (value) =>
      validateTextInput(value, "Vendor", {
        required: false,
        maxLength: 80,
        allowEmpty: true,
      }),
    );
    if (!supplierCheck.ok) {
      toast.error(supplierCheck.message);
      return;
    }

    const StocksData = {
      product,
      productCode,
      type: typeCheck.value,
      quantity: quantityCheck.value,
      supplier: supplierCheck.value || undefined,
    };
    dispatch(createStockTransaction(StocksData))
      .unwrap()
      .then(() => {
        toast.success("Stock added successfully");
        closeForm();
        dispatch(getAllStockTransactions({ page: currentPage, pageSize: PAGE_SIZE, sortDir: transactionDateSort }));
      })
      .catch((err) => {
        toast.error(typeof err === "string" ? err : "Stock add unsuccessful");
      });
  };

  const displaystock = query.trim() !== "" ? searchdata : getallStocks;
  const sortedStock = useMemo(
    () =>
      sortByDateValue(
        displaystock || [],
        (stock) => stock.transactionDate,
        transactionDateSort,
      ),
    [displaystock, transactionDateSort],
  );
  return (
    <div className="min-h-[92vh] bg-souq-page p-4 sm:p-5">
      <section aria-label="Filters" className="souq-card mb-[15px] flex flex-wrap items-center gap-2.5 !px-3.5 !py-2.5">
        <label className="flex min-h-[48px] min-w-[220px] flex-[2_1_320px] items-center gap-2.5 rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9]">
          <IoMdSearch className="shrink-0 text-lg text-souq-muted" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setquery(e.target.value)}
            maxLength={120}
            aria-label="Search stock transactions"
            placeholder="Search by product, code, company or category"
            className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0"
          />
        </label>
      </section>

      <DrawerPanel
        open={isFormVisible}
        title="Add stock"
        subtitle="Record stock coming in or going out"
        onClose={closeForm}
        showMinimize={false}
        widthClass="w-full sm:w-[440px]"
      >
        <form onSubmit={submitstocktranscation} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto p-6">
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-souq-subtle px-4 py-3">
              <p className="text-[12.5px] text-souq-muted">Scan a barcode to pick the product and code for you.</p>
              <button type="button" onClick={() => setShowScanner(true)} className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-souq-line bg-white px-3 text-[13px] font-semibold text-souq-ink hover:bg-souq-control">
                <FiCamera size={14} aria-hidden="true" /> Scan
              </button>
            </div>

            <div>
              <label htmlFor="st-product" className="mb-1.5 block text-[13px] font-medium text-souq-ink">Product <span className="text-[#EE4445]">*</span></label>
              <select id="st-product" className="min-h-[46px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]" value={product} onChange={(e) => { setproduct(e.target.value ? Number(e.target.value) : ""); setProductCode(""); }}>
                <option value="">Select a product</option>
                {getallproduct?.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.company || item.brand ? ` · ${item.company || item.brand}` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="st-code" className="mb-1.5 block text-[13px] font-medium text-souq-ink">Product code <span className="text-[#EE4445]">*</span></label>
              <select id="st-code" className="min-h-[46px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]" value={productCode} disabled={!product} onChange={(e) => setProductCode(e.target.value ? Number(e.target.value) : "")}>
                <option value="">{product ? "Select a product code" : "Choose a product first"}</option>
                {availableCodes.map((code) => (
                  <option key={code.id} value={code.id}>
                    {code.code}
                    {code.variantName ? ` (${code.variantName})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="st-type" className="mb-1.5 block text-[13px] font-medium text-souq-ink">Type <span className="text-[#EE4445]">*</span></label>
                <select id="st-type" className="min-h-[46px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]" value={type} onChange={(e) => settype(e.target.value)}>
                  <option value="">Select type</option>
                  <option value="Stock-in">Stock-in</option>
                  <option value="Stock-out">Stock-out</option>
                </select>
              </div>
              <div>
                <label htmlFor="st-qty" className="mb-1.5 block text-[13px] font-medium text-souq-ink">Quantity <span className="text-[#EE4445]">*</span></label>
                <input id="st-qty" type="number" min="1" step="1" className="min-h-[46px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]" placeholder="0" value={quantity} onChange={(e) => setquantity(e.target.value)} />
              </div>
            </div>

            <div>
              <label htmlFor="st-vendor" className="mb-1.5 block text-[13px] font-medium text-souq-ink">Vendor <span className="font-normal text-souq-muted">(optional)</span></label>
              <select id="st-vendor" className="min-h-[46px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]" value={supplier} onChange={(e) => setsupplier(e.target.value)}>
                <option value="">No vendor</option>
                {getallSupplier?.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </div>

            {Object.values(errors).some(Boolean) && (
              <p role="alert" className="souq-field-error">{Object.values(errors).find(Boolean)}</p>
            )}
          </div>
          <div className="flex gap-3 border-t border-souq-divider p-4">
            <button type="button" onClick={closeForm} className="min-h-[48px] flex-1 rounded-xl border border-souq-line bg-white text-sm font-semibold text-souq-ink hover:bg-souq-control">Cancel</button>
            <button type="submit" disabled={iscreatedStocks} className="min-h-[48px] flex-1 rounded-xl bg-souq-primary text-sm font-semibold text-souq-on-brand hover:brightness-95 disabled:opacity-70">{iscreatedStocks ? "Adding…" : "Add stock"}</button>
          </div>
        </form>
      </DrawerPanel>

      <section aria-label="Stock transactions" className="souq-card !px-0 !pb-0">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 px-[22px]">
          <div>
            <h2 className="text-base font-semibold leading-[22px] text-souq-ink">Stock transactions</h2>
            <p className="mt-[3px] text-[12.5px] text-souq-muted">
              {pagination.totalItems || sortedStock.length} records ·{" "}
              <button
                type="button"
                onClick={() => setTransactionDateSort((prev) => (prev === "asc" ? "desc" : "asc"))}
                className="font-semibold text-souq-blue-ink hover:underline"
                aria-label="Toggle date order"
              >
                {transactionDateSort === "asc" ? "oldest first" : "newest first"}
              </button>
            </p>
          </div>
          {canWrite && !isReadOnlyMode && (
            <button type="button" onClick={openForm} className="flex min-h-[46px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand transition hover:brightness-95">
              <Plus size={18} strokeWidth={2.4} aria-hidden="true" /> Add stock
            </button>
          )}
        </div>

        {Array.isArray(displaystock) && displaystock.length > 0 ? (
          <div className="overflow-x-auto">
            <div className="min-w-[760px]">
              <div className={`${STOCK_GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-souq-muted`}>
                <span>#</span>
                <span>Product</span>
                <span>Product code</span>
                <span>Type</span>
                <span className="text-right">Quantity</span>
                <span>Date</span>
                <span>Vendor / customer</span>
              </div>
              {sortedStock.map((stock, index) => {
                const kind = String(stock.type || "").trim().toLowerCase();
                const pill = kind === "stock-in" ? "souq-pill-green" : kind === "stock-out" ? "souq-pill-amber" : "souq-pill-gray";
                const party =
                  stock.type === "Stock-out"
                    ? stock.customer?.name || stock.customerName || stock.vendor?.name || stock.supplier?.name
                    : stock.vendor?.name || stock.supplier?.name || stock.customer?.name;
                return (
                  <div
                    key={stock.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setViewing(stock)}
                    onKeyDown={(event) => {
                      if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                        event.preventDefault();
                        setViewing(stock);
                      }
                    }}
                    className={`${STOCK_GRID} cursor-pointer items-center border-t border-souq-divider py-3 text-[13.5px] text-souq-ink hover:bg-souq-hover`}
                  >
                    <span className="tabular-nums text-souq-muted">{(currentPage - 1) * PAGE_SIZE + index + 1}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{stock.product?.name || "N/A"}</span>
                      {(stock.product?.company || stock.product?.brand) && (
                        <span className="block truncate text-xs text-souq-muted">{stock.product?.company || stock.product?.brand}</span>
                      )}
                    </span>
                    <span><CodeBadge>{stock.productCode?.code || "-"}</CodeBadge></span>
                    <span><span className={`souq-pill ${pill}`}>{stock.type || "-"}</span></span>
                    <span className="text-right font-semibold tabular-nums">{stock.quantity}</span>
                    <span className="text-souq-ink-soft"><FormattedTime timestamp={stock.transactionDate} /></span>
                    <span className="min-w-0 truncate">{party || "N/A"}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="border-t border-souq-divider p-10">
            <NoData
              title="No Stock Transactions Found"
              description="Try adjusting filters or add stock to get started."
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-souq-divider px-[22px] py-2.5">
          <span className="text-[12.5px] text-souq-muted">
            {pagination.totalItems > 0
              ? `Showing ${(pagination.page - 1) * pagination.pageSize + 1}–${Math.min(pagination.page * pagination.pageSize, pagination.totalItems)} of ${pagination.totalItems} records`
              : "No transactions yet"}
          </span>
          <TablePagination
            currentPage={pagination.page}
            totalPages={pagination.totalPages}
            totalItems={pagination.totalItems}
            pageSize={pagination.pageSize}
            onPageChange={setCurrentPage}
          />
        </div>
      </section>
      <StockTransactionRecordDrawer record={viewing} open={Boolean(viewing)} onClose={() => setViewing(null)} />
      <BarcodeScannerModal
        open={showScanner}
        onClose={() => setShowScanner(false)}
        onDetected={resolveScannedCode}
        title="Scan product barcode"
        helperText="Scan a barcode to select the product and code, or type the code below."
        manualPlaceholder="Type product code"
      />
      <BarcodeAssignModal
        open={showAssignModal}
        onClose={() => setShowAssignModal(false)}
        code={unknownScanCode}
        products={getallproduct}
        onAssigned={handleBarcodeAssigned}
      />
    </div>
  );
}

export default StockTransaction;
