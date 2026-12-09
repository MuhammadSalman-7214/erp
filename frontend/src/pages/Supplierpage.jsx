import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Eye, Landmark, Pencil, Plus, Receipt, Search, Trash2, Truck } from "lucide-react";
import RowActionsMenu from "../Components/RowActionsMenu";
import ConfirmModal from "../Components/ConfirmModal";
import ContactQuickViewDrawer from "../Components/ContactQuickViewDrawer";
import { useDispatch, useSelector } from "react-redux";
import {
  SearchSupplier,
  CreateSupplier,
  gettingallSupplier,
  EditSupplier,
  deleteSupplier,
} from "../features/SupplierSlice";
import toast from "react-hot-toast";
import { useRolePermissions } from "../hooks/useRolePermissions";
import { gettingallproducts } from "../features/productSlice";
import NoData from "../Components/NoData";
import axiosInstance from "../lib/axios";
import { sortByDateValue } from "../lib/dateFormat";
import {
  validateNumberInput,
  validatePhoneInput,
  validateTextInput,
} from "../lib/formValidation";
import { Button } from "../UI";
import TablePagination from "../UI/TablePagination";
import DrawerPanel from "../Components/DrawerPanel";
import KpiCard from "../Components/KpiCard";

const FORM_LABEL = "mb-1.5 block text-[13px] font-medium text-souq-ink";
const FORM_FIELD =
  "min-h-[48px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]";
const VENDOR_GRID = "grid grid-cols-[minmax(180px,1.6fr)_minmax(120px,1fr)_minmax(140px,1.2fr)_minmax(130px,1fr)_44px] gap-3 px-[22px]";

function Supplierpage({ readOnly = false }) {
  const { hasPermission, isReadOnly: checkReadOnly } = useRolePermissions();

  // Determine if page is in read-only mode
  const isReadOnlyMode = readOnly || checkReadOnly("supplier");
  const canWrite = hasPermission("supplier", "write");
  const canDelete = hasPermission("supplier", "delete");
  const canPay = hasPermission("payment", "write");

  const { getallSupplier, searchdata, pagination } = useSelector(
    (state) => state.supplier,
  );
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const [query, setQuery] = useState("");
  const [balanceFilter, setBalanceFilter] = useState("all");
  const [vendorCode, setVendorCode] = useState("");
  const [name, setName] = useState("");
  // const [contactInfo, setContactInfo] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [openingBalance, setOpeningBalance] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("");
  const [errors, setErrors] = useState({});
  const [isFormVisible, setIsFormVisible] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [selectedSupplier, setSelectedSupplier] = useState(null);
  const [product, setProduct] = useState("");
  const [vendorBalances, setVendorBalances] = useState({});
  const [createdAtSort, setCreatedAtSort] = useState("asc");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const PAGE_SIZE = 1000;
  const [currentPage, setCurrentPage] = useState(1);

  const getId = (value) => value?.id ?? value?.id ?? value;

  const { getallproduct } = useSelector((state) => state.product);

  const fetchVendorBalances = async () => {
    try {
      const response = await axiosInstance.get("/payment/summary");
      const vendors = response.data?.vendors || [];
      const balancesById = vendors.reduce((acc, vendor) => {
        if (vendor.vendorId) {
          acc[String(vendor.vendorId)] = vendor;
        }
        return acc;
      }, {});
      setVendorBalances(balancesById);
    } catch (error) {
      console.error("Failed to fetch vendor balances:", error);
    }
  };

  useEffect(() => {
    dispatch(gettingallproducts());
    fetchVendorBalances();
  }, [dispatch]);

  useEffect(() => {
    if (query.trim() !== "") {
      const repeatTimeout = setTimeout(() => {
        dispatch(SearchSupplier(query));
      }, 500);
      return () => clearTimeout(repeatTimeout);
    }
  }, [query, dispatch]);

  useEffect(() => {
    dispatch(
      gettingallSupplier({
        page: currentPage,
        pageSize: PAGE_SIZE,
        sortDir: createdAtSort,
      }),
    );
  }, [dispatch, currentPage, createdAtSort]);

  useEffect(() => {
    setCurrentPage(1);
  }, [query]);

  const handleRemove = async (supplierId) => {
    if (!canDelete) {
      toast.error("You do not have permission to delete suppliers");
      return;
    }

    dispatch(deleteSupplier(supplierId))
      .unwrap()
      .then(() => {
        toast.success("Supplier removed successfully");
        fetchVendorBalances();
      })
      .catch((error) => {
        toast.error(error || "Failed to remove supplier");
      });
  };

  const handleEditSubmit = (event) => {
    event.preventDefault();

    if (!canWrite) {
      toast.error("You do not have permission to edit suppliers");
      return;
    }

    if (!selectedSupplier) return;

    const codeCheck = validateField("vendorCode", vendorCode, (value) =>
      validateTextInput(value, "Vendor code", {
        required: false,
        maxLength: 40,
        allowEmpty: true,
      }),
    );
    if (!codeCheck.ok) {
      toast.error(codeCheck.message);
      return;
    }

    const nameCheck = validateField("name", name, (value) =>
      validateTextInput(value, "Vendor name", {
        required: true,
        minLength: 2,
        maxLength: 120,
      }),
    );
    if (!nameCheck.ok) {
      toast.error(nameCheck.message);
      return;
    }

    const phoneCheck = validateField("phone", phone, (value) =>
      validatePhoneInput(value),
    );
    if (!phoneCheck.ok) {
      toast.error(phoneCheck.message);
      return;
    }

    const addressCheck = validateField("address", address, (value) =>
      validateTextInput(value, "Address", {
        required: false,
        maxLength: 200,
        allowEmpty: true,
      }),
    );
    if (!addressCheck.ok) {
      toast.error(addressCheck.message);
      return;
    }

    const openingBalanceValue =
      String(openingBalance).trim() === ""
        ? undefined
        : validateField("openingBalance", openingBalance, (value) =>
            validateNumberInput(value, "Opening balance", {
              min: 0,
              allowZero: true,
            }),
          );
    if (openingBalanceValue && !openingBalanceValue.ok) {
      toast.error(openingBalanceValue.message);
      return;
    }

    const paymentTermsCheck = validateField(
      "paymentTerms",
      paymentTerms,
      (value) =>
        validateTextInput(value, "Payment terms", {
          required: false,
          maxLength: 80,
          allowEmpty: true,
        }),
    );
    if (!paymentTermsCheck.ok) {
      toast.error(paymentTermsCheck.message);
      return;
    }

    const updatedData = {
      vendorCode: codeCheck.value,
      name: nameCheck.value,
      contactInfo: {
        phone: phoneCheck.value,
        address: addressCheck.value,
      },
      ...(openingBalanceValue?.value !== undefined &&
      Number(openingBalanceValue.value) !== Number(selectedSupplier?.openingBalance)
        ? { openingBalance: openingBalanceValue.value }
        : {}),
      paymentTerms: paymentTermsCheck.value,
      // optionally keep productsSupplied if needed
      productsSupplied: product ? [product] : [],
    };

    setIsSubmitting(true);
    dispatch(EditSupplier({ supplierId: getId(selectedSupplier), updatedData }))
      .unwrap()
      .then((result) => {
        toast.success(result?.offlinePending ? "Saved on this device; waiting to sync" : "Vendor updated successfully");
        closeForm();
        if (!result?.offlinePending) fetchVendorBalances();
      })
      .catch(() => {
        toast.error("Failed to update supplier");
      })
      .finally(() => setIsSubmitting(false));
  };

  const submitSupplier = async (event) => {
    event.preventDefault();

    if (!canWrite) {
      toast.error("You do not have permission to add suppliers");
      return;
    }

    const codeCheck = validateField("vendorCode", vendorCode, (value) =>
      validateTextInput(value, "Vendor code", {
        required: false,
        maxLength: 40,
        allowEmpty: true,
      }),
    );
    if (!codeCheck.ok) {
      toast.error(codeCheck.message);
      return;
    }

    const nameCheck = validateField("name", name, (value) =>
      validateTextInput(value, "Vendor name", {
        required: true,
        minLength: 2,
        maxLength: 120,
      }),
    );
    if (!nameCheck.ok) {
      toast.error(nameCheck.message);
      return;
    }

    const phoneCheck = validateField("phone", phone, (value) =>
      validatePhoneInput(value),
    );
    if (!phoneCheck.ok) {
      toast.error(phoneCheck.message);
      return;
    }

    const addressCheck = validateField("address", address, (value) =>
      validateTextInput(value, "Address", {
        required: false,
        maxLength: 200,
        allowEmpty: true,
      }),
    );
    if (!addressCheck.ok) {
      toast.error(addressCheck.message);
      return;
    }

    const openingBalanceValue =
      String(openingBalance).trim() === ""
        ? undefined
        : validateField("openingBalance", openingBalance, (value) =>
            validateNumberInput(value, "Opening balance", {
              min: 0,
              allowZero: true,
            }),
          );
    if (openingBalanceValue && !openingBalanceValue.ok) {
      toast.error(openingBalanceValue.message);
      return;
    }

    const paymentTermsCheck = validateField(
      "paymentTerms",
      paymentTerms,
      (value) =>
        validateTextInput(value, "Payment terms", {
          required: false,
          maxLength: 80,
          allowEmpty: true,
        }),
    );
    if (!paymentTermsCheck.ok) {
      toast.error(paymentTermsCheck.message);
      return;
    }

    const supplierData = {
      vendorCode: codeCheck.value,
      name: nameCheck.value,
      contactInfo: {
        phone: phoneCheck.value,
        address: addressCheck.value,
      },
      ...(openingBalanceValue?.value !== undefined
        ? { openingBalance: openingBalanceValue.value }
        : {}),
      paymentTerms: paymentTermsCheck.value,
      productsSupplied: product ? [product] : [],
    };
    setIsSubmitting(true);
    dispatch(CreateSupplier(supplierData))
      .unwrap()
      .then((result) => {
        toast.success(result?.offlinePending ? "Saved on this device; waiting to sync" : "Vendor added successfully");
        closeForm();
        if (!result?.offlinePending) fetchVendorBalances();
      })
      .catch(() => toast.error("Vendor add unsuccessful"))
      .finally(() => setIsSubmitting(false));
  };

  const resetForm = () => {
    setVendorCode("");
    setName("");
    setPhone("");
    setAddress("");
    setOpeningBalance("");
    setPaymentTerms("");
    setErrors({});
  };

  const closeForm = () => {
    setIsFormVisible(false);
    setSelectedSupplier(null);
    resetForm();
  };

  const openForm = (supplier = null) => {
    if (supplier) {
      setSelectedSupplier(supplier);
      setVendorCode(supplier.vendorCode || "");
      setName(supplier.name || "");
      setPhone(supplier.contactInfo?.phone || "");
      setAddress(supplier.contactInfo?.address || "");
      setOpeningBalance(supplier.openingBalance ?? "");
      setPaymentTerms(supplier.paymentTerms ?? "");
    } else {
      setSelectedSupplier(null);
      resetForm();
    }

    setErrors({});
    setIsFormVisible(true);
  };

  const validateField = (field, value, validator) => {
    const result = validator(value);
    setErrors((prev) => ({
      ...prev,
      [field]: result.ok ? "" : result.message,
    }));
    return result;
  };

  const handleEditClick = (supplier) => {
    if (isReadOnlyMode) {
      toast.error("You can only view suppliers in read-only mode");
      return;
    }

    openForm(supplier);
  };

  const [quickView, setQuickView] = useState(null);

  const handleViewSupplier = (supplierId) => {
    navigate(`/supplier/${supplierId}`);
  };

  const displaySuppliers = query.trim() !== "" ? searchdata : getallSupplier;
  const sortedSuppliers = useMemo(
    () =>
      sortByDateValue(
        displaySuppliers || [],
        (supplier) => supplier.createdAt,
        createdAtSort,
      ),
    [displaySuppliers, createdAtSort],
  );
  const remainingOf = (supplier) => Number(vendorBalances[String(getId(supplier))]?.remainingAmount || 0);
  const visibleSuppliers = sortedSuppliers.filter(
    (supplier) => balanceFilter === "all" || (balanceFilter === "dues") === (remainingOf(supplier) > 0),
  );
  const currency = (value) => `Rs ${Number(value || 0).toLocaleString()}`;
  const summaryTotals = Object.values(vendorBalances).reduce(
    (acc, vendorSummary) => {
      acc.total += Number(vendorSummary.totalAmount || 0);
      acc.paid += Number(vendorSummary.paidAmount || 0);
      acc.remaining += Number(vendorSummary.remainingAmount || 0);
      return acc;
    },
    { total: 0, paid: 0, remaining: 0 },
  );

  const FIELD_RULES = {
    name: (v) => validateTextInput(v, "Vendor name", { required: true, minLength: 2, maxLength: 120 }),
    phone: (v) => validatePhoneInput(v),
    address: (v) => validateTextInput(v, "Address", { required: false, maxLength: 200, allowEmpty: true }),
    openingBalance: (v) =>
      String(v).trim() === ""
        ? { ok: true, value: undefined }
        : validateNumberInput(v, "Opening balance", { min: 0, allowZero: true }),
    paymentTerms: (v) => validateTextInput(v, "Payment terms", { required: false, maxLength: 80, allowEmpty: true }),
  };
  const bind = (field, value, setter) => ({
    value,
    onChange: (e) => {
      setter(e.target.value);
      validateField(field, e.target.value, FIELD_RULES[field]);
    },
    onBlur: (e) => validateField(field, e.target.value, FIELD_RULES[field]),
  });

  const vendorsToPay = Object.values(vendorBalances).filter((v) => Number(v.remainingAmount || 0) > 0).length;
  const kpis = [
    { label: "Total vendors", value: pagination.totalItems || 0, accent: "teal", Icon: Truck, note: "People you buy from" },
    { label: "Amount you owe", prefix: "Rs", value: summaryTotals.remaining, accent: "blue", Icon: Landmark, note: "you still have to pay" },
    { label: "Vendors to pay", value: vendorsToPay, accent: "violet", Icon: Receipt, note: "with a balance due" },
  ];

  return (
    <div className="flex min-h-full w-full min-w-0 flex-col gap-[15px] bg-souq-page p-4 sm:p-5">
      <section aria-label="Vendor totals" className="grid grid-cols-1 gap-gutter sm:grid-cols-2 xl:grid-cols-3">
        {kpis.map((kpi) => (
          <KpiCard key={kpi.label} {...kpi} />
        ))}
      </section>

      <section aria-label="Filters" className="souq-card flex flex-wrap items-center gap-2.5 !px-3.5 !py-2.5">
        <label className="flex min-h-[48px] min-w-[220px] flex-[2_1_320px] items-center gap-2.5 rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9]">
          <Search size={18} className="shrink-0 text-souq-muted" aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={120} aria-label="Search vendors" placeholder="Search by name, phone or city" className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0" />
        </label>
        <select aria-label="Balance filter" value={balanceFilter} onChange={(e) => setBalanceFilter(e.target.value)} className="min-h-[48px] flex-[0_0_180px] rounded-xl border-0 bg-souq-control px-3.5 text-sm text-souq-ink outline-none focus:shadow-[0_0_0_2px_#7A5AF9]">
          <option value="all">All balances</option>
          <option value="dues">With dues</option>
          <option value="clear">No dues</option>
        </select>
        {isReadOnlyMode && <span className="souq-pill souq-pill-amber">Read-only mode</span>}
      </section>

      <section aria-label="Vendors" className="souq-card !px-0 !pb-0">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 px-[22px]">
          <div>
            <h2 className="text-base font-semibold leading-[22px] text-souq-ink">All vendors</h2>
            <p className="mt-[3px] text-[12.5px] text-souq-muted">
              "You owe" is what you still have to pay them ·{" "}
              <button type="button" onClick={() => setCreatedAtSort((prev) => (prev === "asc" ? "desc" : "asc"))} className="font-medium text-souq-blue-ink hover:underline">
                {createdAtSort === "asc" ? "Oldest first" : "Newest first"}
              </button>
            </p>
          </div>
          {canWrite && (
            <button type="button" onClick={() => openForm()} className="flex min-h-[46px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink">
              <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
              Create vendor
            </button>
          )}
        </div>

        {!Array.isArray(displaySuppliers) || displaySuppliers.length === 0 ? (
          <div className="border-t border-souq-divider p-10 text-center">
            <NoData title="No Vendor Found" description="Try adjusting filters or add a new vendor to get started." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[900px]">
              <div className={`${VENDOR_GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-souq-muted`}>
                <span className="text-souq-ink">Vendor</span>
                <span>Phone</span>
                <span>Address</span>
                <span>Amount you owe</span>
                <span className="sr-only">Actions</span>
              </div>
              {visibleSuppliers.length === 0 && (
                <p className="border-t border-souq-divider p-8 text-center text-sm text-souq-muted">No vendors match this balance filter.</p>
              )}
              {visibleSuppliers.map((supplier) => {
                const remaining = remainingOf(supplier);
                const items = [
                  { label: "Quick view", icon: Eye, onClick: () => setQuickView(supplier) },
                  { label: "Open ledger", icon: Receipt, onClick: () => handleViewSupplier(getId(supplier)) },
                  canWrite && !isReadOnlyMode && { label: "Edit vendor", icon: Pencil, onClick: () => handleEditClick(supplier) },
                  canDelete && !isReadOnlyMode && { label: "Delete vendor", icon: Trash2, danger: true, onClick: () => setDeleteTarget(supplier) },
                ].filter(Boolean);
                return (
                  <div
                    key={getId(supplier)}
                    role="button"
                    tabIndex={0}
                    onClick={(event) => {
                      if (event.target.closest("button, a, [role=menu]")) return;
                      setQuickView(supplier);
                    }}
                    onKeyDown={(event) => {
                      if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                        event.preventDefault();
                        setQuickView(supplier);
                      }
                    }}
                    className={`${VENDOR_GRID} cursor-pointer items-center border-t border-souq-divider py-3 text-[13.5px] text-souq-ink hover:bg-souq-hover focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-souq-blue-ink`}
                  >
                    <span className="min-w-0">
                      <button type="button" onClick={() => setQuickView(supplier)} aria-label={`${supplier.name}. Quick view`} className="block max-w-full truncate text-left font-semibold hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink">
                        {supplier.name}
                      </button>
                      {supplier.vendorCode && <span className="souq-code mt-1">{supplier.vendorCode}</span>}
                    </span>
                    <span className="text-souq-ink-soft">{supplier.contactInfo?.phone || "—"}</span>
                    <span className="truncate text-souq-ink-soft">{supplier.contactInfo?.address || "—"}</span>
                    <span className={remaining > 0 ? "font-semibold tabular-nums" : "text-souq-muted"}>{remaining > 0 ? currency(remaining) : "No dues"}</span>
                    <RowActionsMenu label={`Actions for ${supplier.name}`} items={items} />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-souq-divider px-[22px] py-2.5">
          <span className="text-[12.5px] text-souq-muted">
            {pagination.totalItems > 0
              ? `Showing ${(pagination.page - 1) * pagination.pageSize + 1}–${Math.min(pagination.page * pagination.pageSize, pagination.totalItems)} of ${pagination.totalItems} vendors`
              : "No vendors yet"}
          </span>
          <TablePagination currentPage={pagination.page} totalPages={pagination.totalPages} totalItems={pagination.totalItems} pageSize={pagination.pageSize} onPageChange={setCurrentPage} />
        </div>
      </section>

      {canWrite && (
        <DrawerPanel
          open={isFormVisible}
          title={selectedSupplier ? "Edit vendor" : "Create vendor"}
          subtitle="Who you buy from and how to reach them"
          onClose={closeForm}
          showMinimize={false}
          bodyClassName="flex flex-col"
        >
          <form onSubmit={selectedSupplier ? handleEditSubmit : submitSupplier} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto px-6 py-5">
            <div className="grid gap-4">
              <div>
                <label htmlFor="ve-name" className={FORM_LABEL}>Name <span className="text-[#EE4445]">*</span></label>
                <input id="ve-name" type="text" className={FORM_FIELD} maxLength={120} required placeholder="Vendor name" {...bind("name", name, setName)} />
                {errors.name && <p className="souq-field-error">{errors.name}</p>}
              </div>
              <div>
                <label htmlFor="ve-phone" className={FORM_LABEL}>Phone</label>
                <input id="ve-phone" type="text" inputMode="tel" className={FORM_FIELD} maxLength={20} placeholder="Phone" {...bind("phone", phone, setPhone)} />
                {errors.phone && <p className="souq-field-error">{errors.phone}</p>}
              </div>
              <div>
                <label htmlFor="ve-address" className={FORM_LABEL}>Address</label>
                <input id="ve-address" type="text" className={FORM_FIELD} maxLength={200} placeholder="Address" {...bind("address", address, setAddress)} />
                {errors.address && <p className="souq-field-error">{errors.address}</p>}
              </div>
              <div>
                <label htmlFor="ve-product" className={FORM_LABEL}>Product supplied</label>
                <select id="ve-product" className={FORM_FIELD} value={product} onChange={(e) => setProduct(e.target.value)}>
                  <option value="">Select a product</option>
                  {getallproduct?.map((item) => (
                    <option key={getId(item)} value={getId(item)}>
                      {item.name}
                      {item.company || item.brand ? ` • ${item.company || item.brand}` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="flex gap-3 border-t border-souq-divider px-6 py-4">
            <button type="button" onClick={closeForm} className="min-h-[48px] flex-1 rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">Cancel</button>
            <Button type="submit" loading={isSubmitting} loadingText={selectedSupplier ? "Updating..." : "Creating..."} variant="primary" size="lg" className="flex-1">
              {selectedSupplier ? "Update vendor" : "Create vendor"}
            </Button>
          </div>
        </form>
        </DrawerPanel>
      )}

      <ContactQuickViewDrawer
        kind="vendor"
        open={Boolean(quickView)}
        contact={quickView}
        summary={quickView ? vendorBalances[String(getId(quickView))] : null}
        onClose={() => setQuickView(null)}
        onOpenFull={() => {
          const id = getId(quickView);
          setQuickView(null);
          handleViewSupplier(id);
        }}
        onPay={canPay ? () => navigate("/payments?new=1") : undefined}
        payLabel="Make payment"
      />
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete this vendor?"
        description={`This permanently removes “${deleteTarget?.name}” and may affect linked purchase records. This can't be undone.`}
        confirmText="Delete vendor"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const target = deleteTarget;
          setDeleteTarget(null);
          handleRemove(getId(target));
        }}
      />
    </div>
  );
}

export default Supplierpage;
