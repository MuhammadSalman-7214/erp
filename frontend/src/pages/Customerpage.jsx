import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Eye, Landmark, Pencil, Plus, Receipt, Search, Trash2, Users, AlertTriangle } from "lucide-react";
import RowActionsMenu from "../Components/RowActionsMenu";
import ConfirmModal from "../Components/ConfirmModal";
import CustomerRecordDrawer from "../Components/CustomerRecordDrawer";
import DrawerPanel from "../Components/DrawerPanel";
import KpiCard from "../Components/KpiCard";
import { useDispatch, useSelector } from "react-redux";
import toast from "react-hot-toast";
import NoData from "../Components/NoData";
import axiosInstance from "../lib/axios";
import { validateEmailInput, validatePhoneInput, validateTextInput } from "../lib/formValidation";
import { Button } from "../UI";
import { useRolePermissions } from "../hooks/useRolePermissions";
import {
  createCustomer,
  editCustomer,
  getAllCustomers,
  removeCustomer,
} from "../features/customerSlice";
import TablePagination from "../UI/TablePagination";

const FORM_LABEL = "mb-1.5 block text-[13px] font-medium text-souq-ink";
const FORM_FIELD =
  "min-h-[48px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]";
const CUSTOMER_GRID = "grid grid-cols-[minmax(180px,1.6fr)_minmax(120px,1fr)_minmax(120px,1fr)_minmax(150px,1fr)_44px] gap-3 px-[22px]";

function Customerpage({ readOnly = false }) {
  const dispatch = useDispatch();
  const { getAllCustomer, pagination } = useSelector((state) => state.customer);
  const { hasPermission, isReadOnly: checkReadOnly } = useRolePermissions();
  const navigate = useNavigate();

  const isReadOnlyMode = readOnly || checkReadOnly("customer");
  const canWrite = hasPermission("customer", "write");
  const canDelete = hasPermission("customer", "delete");
  const canPay = hasPermission("payment", "write");

  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState({});
  const [isFormVisible, setIsFormVisible] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerBalances, setCustomerBalances] = useState({});
  const [amountFilter, setAmountFilter] = useState("all");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const PAGE_SIZE = 1000;
  const [currentPage, setCurrentPage] = useState(1);

  const getId = (value) => value?.id ?? value?.id ?? value;

  const fetchCustomerBalances = async () => {
    try {
      const response = await axiosInstance.get("/payment/summary");
      const customers = response.data?.customers || [];
      const balancesById = customers.reduce((acc, customer) => {
        if (customer.customerId) {
          acc[String(customer.customerId)] = customer;
        }
        return acc;
      }, {});
      setCustomerBalances(balancesById);
    } catch (error) {
      console.error("Failed to fetch customer balances:", error);
    }
  };

  useEffect(() => {
    fetchCustomerBalances();
  }, [dispatch]);

  useEffect(() => {
    dispatch(getAllCustomers({ page: currentPage, pageSize: PAGE_SIZE }));
  }, [dispatch, currentPage]);

  const resetForm = () => {
    setName("");
    setPhone("");
    setAddress("");
    setCity("");
    setEmail("");
    setErrors({});
  };

  const closeForm = () => {
    setIsFormVisible(false);
    setSelectedCustomer(null);
    resetForm();
  };

  const openForm = (customer = null) => {
    setSelectedCustomer(customer);
    setName(customer?.name || "");
    setPhone(customer?.contactInfo?.phone || "");
    setAddress(customer?.contactInfo?.address || "");
    setCity(customer?.contactInfo?.city || "");
    setEmail(customer?.contactInfo?.email || customer?.email || "");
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

  const submitCustomer = async (event) => {
    event.preventDefault();

    if (!canWrite) {
      toast.error("Only admin can add customers");
      return;
    }

    const nameCheck = validateField("name", name, (value) =>
      validateTextInput(value, "Customer name", {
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
      validatePhoneInput(value, { required: true }),
    );
    if (!phoneCheck.ok) {
      toast.error(phoneCheck.message);
      return;
    }

    const cityCheck = validateField("city", city, FIELD_RULES.city);
    if (!cityCheck.ok) {
      toast.error(cityCheck.message);
      return;
    }
    const addressCheck = validateField("address", address, FIELD_RULES.address);
    if (!addressCheck.ok) {
      toast.error(addressCheck.message);
      return;
    }
    const emailCheck = validateField("email", email, FIELD_RULES.email);
    if (!emailCheck.ok) {
      toast.error(emailCheck.message);
      return;
    }

    const customerData = {
      name: nameCheck.value,
      contactInfo: {
        phone: phoneCheck.value,
        city: cityCheck.value,
        address: addressCheck.value || "",
        email: emailCheck.value || "",
      },
    };

    setIsSubmitting(true);
    dispatch(createCustomer(customerData))
      .unwrap()
      .then((result) => {
        if (result?.offlinePending) {
          toast.success("Saved on this device; waiting to sync");
        } else {
          toast.success("Customer added successfully");
          fetchCustomerBalances();
        }
        closeForm();
      })
      .catch((error) => toast.error(error || "Customer add unsuccessful"))
      .finally(() => setIsSubmitting(false));
  };

  const handleEditSubmit = (event) => {
    event.preventDefault();

    if (!canWrite) {
      toast.error("Only admin can edit customers");
      return;
    }

    if (!selectedCustomer) return;

    const nameCheck = validateField("name", name, (value) =>
      validateTextInput(value, "Customer name", {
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
      validatePhoneInput(value, { required: false }),
    );
    if (!phoneCheck.ok) {
      toast.error(phoneCheck.message);
      return;
    }

    const cityCheck = validateField("city", city, FIELD_RULES.city);
    if (!cityCheck.ok) {
      toast.error(cityCheck.message);
      return;
    }
    const addressCheck = validateField("address", address, FIELD_RULES.address);
    if (!addressCheck.ok) {
      toast.error(addressCheck.message);
      return;
    }
    const emailCheck = validateField("email", email, FIELD_RULES.email);
    if (!emailCheck.ok) {
      toast.error(emailCheck.message);
      return;
    }

    const updatedData = {
      name: nameCheck.value,
      contactInfo: {
        phone: phoneCheck.value,
        city: cityCheck.value || "",
        address: addressCheck.value || "",
        email: emailCheck.value || "",
      },
    };

    setIsSubmitting(true);
    dispatch(editCustomer({ customerId: getId(selectedCustomer), updatedData }))
      .unwrap()
      .then((result) => {
        toast.success(result?.offlinePending ? "Saved on this device; waiting to sync" : "Customer updated successfully");
        closeForm();
        if (!result?.offlinePending) fetchCustomerBalances();
      })
      .catch(() => toast.error("Failed to update customer"))
      .finally(() => setIsSubmitting(false));
  };

  const handleRemove = (customerId) => {
    if (!canDelete) {
      toast.error("Only admin can delete customers");
      return;
    }

    dispatch(removeCustomer(customerId))
      .unwrap()
      .then(() => {
        toast.success("Customer removed successfully");
        fetchCustomerBalances();
      })
      .catch((error) => toast.error(error || "Failed to remove customer"));
  };

  const FIELD_RULES = {
    name: (v) => validateTextInput(v, "Customer name", { required: true, minLength: 2, maxLength: 120 }),
    phone: (v) => validatePhoneInput(v, { required: !selectedCustomer }),
    city: (v) => validateTextInput(v, "City", { required: !selectedCustomer, maxLength: 80, allowEmpty: !!selectedCustomer }),
    address: (v) => validateTextInput(v, "Address", { required: false, maxLength: 200, allowEmpty: true }),
    email: (v) => (String(v || "").trim() === "" ? { ok: true, value: "" } : validateEmailInput(v)),
  };
  const bind = (field, value, setter) => ({
    value,
    onChange: (e) => {
      setter(e.target.value);
      validateField(field, e.target.value, FIELD_RULES[field]);
    },
    onBlur: (e) => validateField(field, e.target.value, FIELD_RULES[field]),
  });

  const [quickView, setQuickView] = useState(null);

  const handleViewCustomer = (customerId) => {
    navigate(`/customer/${customerId}`);
  };

  const handleEditClick = (customer) => {
    if (isReadOnlyMode) {
      toast.error("You can only view customers in read-only mode");
      return;
    }

    openForm(customer);
  };

  const normalizeText = (value = "") => String(value).trim().toLowerCase();
  const normalizePhone = (value = "") => String(value).replace(/[^\d+]/g, "");

  const displayCustomers = useMemo(() => {
    const customers = Array.isArray(getAllCustomer) ? getAllCustomer : [];
    const normalizedQuery = normalizeText(query);
    const normalizedPhoneQuery = normalizePhone(query);

    if (!normalizedQuery && !normalizedPhoneQuery) {
      return customers;
    }

    return customers.filter((customer) => {
      const name = normalizeText(customer.name);
      const phone = normalizePhone(
        customer.contactInfo?.phone || customer.phone || "",
      );
      const code = normalizeText(customer.customerCode);
      const cityText = normalizeText(customer.contactInfo?.city);

      return (
        name.includes(normalizedQuery) ||
        code.includes(normalizedQuery) ||
        cityText.includes(normalizedQuery) ||
        (normalizedPhoneQuery && phone.includes(normalizedPhoneQuery))
      );
    });
  }, [getAllCustomer, query]);

  const filteredCustomers = Array.isArray(displayCustomers)
    ? displayCustomers.filter((customer) => {
        if (amountFilter === "all") return true;
        const summary = customerBalances[String(getId(customer))] || {};
        const remaining = Number(summary.remainingAmount || 0);
        if (amountFilter === "dues") return remaining > 0;
        if (amountFilter === "clear") return remaining <= 0;
        return true;
      })
    : [];
  const currency = (value) => `Rs ${Number(value || 0).toLocaleString()}`;
  const summaryTotals = Object.values(customerBalances).reduce(
    (acc, customerSummary) => {
      acc.total += Number(customerSummary.totalAmount || 0);
      acc.paid += Number(customerSummary.paidAmount || 0);
      acc.remaining += Number(customerSummary.remainingAmount || 0);
      return acc;
    },
    { total: 0, paid: 0, remaining: 0 },
  );

  const customersWithDues = Object.values(customerBalances).filter((c) => Number(c.remainingAmount || 0) > 0).length;
  const kpis = [
    { label: "Total customers", value: pagination.totalItems || 0, accent: "teal", Icon: Users, note: "People you sell to" },
    { label: "Outstanding balance", prefix: "Rs", value: summaryTotals.remaining, accent: "blue", Icon: Landmark, note: "customers owe you" },
    { label: "Customers with dues", value: customersWithDues, accent: "violet", Icon: AlertTriangle, note: "with a balance due" },
  ];

  return (
    <div className="flex min-h-full w-full min-w-0 flex-col gap-[15px] bg-souq-page p-4 sm:p-5">
      <section aria-label="Customer totals" className="grid grid-cols-1 gap-gutter sm:grid-cols-2 xl:grid-cols-3">
        {kpis.map((kpi) => (
          <KpiCard key={kpi.label} {...kpi} />
        ))}
      </section>

      <section aria-label="Filters" className="souq-card flex flex-wrap items-center gap-2.5 !px-3.5 !py-2.5">
        <label className="flex min-h-[48px] min-w-[220px] flex-[2_1_320px] items-center gap-2.5 rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9]">
          <Search size={18} className="shrink-0 text-souq-muted" aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={120} aria-label="Search customers" placeholder="Search by name, phone or city" className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0" />
        </label>
        <select aria-label="Balance filter" value={amountFilter} onChange={(e) => setAmountFilter(e.target.value)} className="min-h-[48px] flex-[0_0_180px] rounded-xl border-0 bg-souq-control px-3.5 text-sm text-souq-ink outline-none focus:shadow-[0_0_0_2px_#7A5AF9]">
          <option value="all">All balances</option>
          <option value="dues">With dues</option>
          <option value="clear">No dues</option>
        </select>
        {isReadOnlyMode && <span className="souq-pill souq-pill-amber">Read-only mode</span>}
      </section>

      <section aria-label="Customers" className="souq-card !px-0 !pb-0">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 px-[22px]">
          <div>
            <h2 className="text-base font-semibold leading-[22px] text-souq-ink">All customers</h2>
            <p className="mt-[3px] text-[12.5px] text-souq-muted">Outstanding is what they still owe you</p>
          </div>
          {canWrite && (
            <button type="button" onClick={() => openForm()} className="flex min-h-[46px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink">
              <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
              Create customer
            </button>
          )}
        </div>

        {filteredCustomers.length === 0 ? (
          <div className="border-t border-souq-divider p-10 text-center">
            <NoData title="No Customer Found" description="Try adjusting filters or add a new customer to get started." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[860px]">
              <div className={`${CUSTOMER_GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-souq-muted`}>
                <span className="text-souq-ink">Customer</span>
                <span>Phone</span>
                <span>City</span>
                <span>Outstanding balance</span>
                <span className="sr-only">Actions</span>
              </div>
              {filteredCustomers.map((customer) => {
                const summary = customerBalances[String(getId(customer))] || {};
                const remaining = Number(summary.remainingAmount || 0);
                const items = [
                  { label: "Quick view", icon: Eye, onClick: () => setQuickView(customer) },
                  { label: "Open ledger", icon: Receipt, onClick: () => handleViewCustomer(getId(customer)) },
                  canWrite && { label: "Edit customer", icon: Pencil, onClick: () => handleEditClick(customer) },
                  canDelete && { label: "Delete customer", icon: Trash2, danger: true, onClick: () => setDeleteTarget(customer) },
                ].filter(Boolean);
                return (
                  <div
                    key={getId(customer)}
                    role="button"
                    tabIndex={0}
                    onClick={(event) => {
                      if (event.target.closest("button, a, [role=menu]")) return;
                      setQuickView(customer);
                    }}
                    onKeyDown={(event) => {
                      if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                        event.preventDefault();
                        setQuickView(customer);
                      }
                    }}
                    className={`${CUSTOMER_GRID} cursor-pointer items-center border-t border-souq-divider py-3 text-[13.5px] text-souq-ink hover:bg-souq-hover focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-souq-blue-ink`}
                  >
                    <span className="min-w-0">
                      <button type="button" onClick={() => setQuickView(customer)} aria-label={`${customer.name}. Quick view`} className="block max-w-full truncate text-left font-semibold hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink">
                        {customer.name}
                      </button>
                      {customer.customerCode && <span className="souq-code mt-1">{customer.customerCode}</span>}
                    </span>
                    <span className="text-souq-ink-soft">{customer.contactInfo?.phone || "—"}</span>
                    <span className="text-souq-ink-soft">{customer.contactInfo?.city || "—"}</span>
                    <span className={remaining > 0 ? "font-semibold tabular-nums" : "text-souq-muted"}>{remaining > 0 ? currency(remaining) : "No dues"}</span>
                    <RowActionsMenu label={`Actions for ${customer.name}`} items={items} />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-souq-divider px-[22px] py-2.5">
          <span className="text-[12.5px] text-souq-muted">
            {pagination.totalItems > 0
              ? `Showing ${(pagination.page - 1) * pagination.pageSize + 1}–${Math.min(pagination.page * pagination.pageSize, pagination.totalItems)} of ${pagination.totalItems} customers`
              : "No customers yet"}
          </span>
          <TablePagination currentPage={pagination.page} totalPages={pagination.totalPages} totalItems={pagination.totalItems} pageSize={pagination.pageSize} onPageChange={setCurrentPage} />
        </div>
      </section>

      {canWrite && (
        <DrawerPanel
          open={isFormVisible}
          title={selectedCustomer ? "Edit customer" : "Create customer"}
          subtitle="Who you sell to and how to reach them"
          onClose={closeForm}
          showMinimize={false}
          bodyClassName="flex flex-col"
        >
          <form onSubmit={selectedCustomer ? handleEditSubmit : submitCustomer} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              <div>
                <label htmlFor="cu-name" className={FORM_LABEL}>Name <span className="text-[#EE4445]">*</span></label>
                <input id="cu-name" type="text" className={FORM_FIELD} maxLength={120} required {...bind("name", name, setName)} />
                {errors.name && <p className="souq-field-error">{errors.name}</p>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cu-phone" className={FORM_LABEL}>Phone {!selectedCustomer && <span className="text-[#EE4445]">*</span>}</label>
                  <input id="cu-phone" type="text" inputMode="tel" className={FORM_FIELD} maxLength={20} required={!selectedCustomer} placeholder="03xx xxxxxxx" {...bind("phone", phone, setPhone)} />
                  {errors.phone && <p className="souq-field-error">{errors.phone}</p>}
                </div>
                <div>
                  <label htmlFor="cu-city" className={FORM_LABEL}>City {!selectedCustomer && <span className="text-[#EE4445]">*</span>}</label>
                  <input id="cu-city" type="text" className={FORM_FIELD} maxLength={80} required={!selectedCustomer} {...bind("city", city, setCity)} />
                  {errors.city && <p className="souq-field-error">{errors.city}</p>}
                </div>
              </div>
              <div>
                <label htmlFor="cu-address" className={FORM_LABEL}>Address <span className="font-normal text-souq-muted">(Optional)</span></label>
                <textarea id="cu-address" rows={3} className={`${FORM_FIELD} py-3`} maxLength={200} {...bind("address", address, setAddress)} />
                {errors.address && <p className="souq-field-error">{errors.address}</p>}
              </div>
              <div>
                <label htmlFor="cu-email" className={FORM_LABEL}>Email <span className="font-normal text-souq-muted">(Optional)</span></label>
                <input id="cu-email" type="email" className={FORM_FIELD} maxLength={254} {...bind("email", email, setEmail)} />
                {errors.email && <p className="souq-field-error">{errors.email}</p>}
              </div>
            </div>
            <div className="flex gap-3 border-t border-souq-divider px-6 py-4">
              <button type="button" onClick={closeForm} className="min-h-[48px] flex-1 rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">Cancel</button>
              <Button type="submit" loading={isSubmitting} loadingText={selectedCustomer ? "Updating..." : "Creating..."} variant="primary" size="lg" className="flex-1">
                {selectedCustomer ? "Update customer" : "Create customer"}
              </Button>
            </div>
          </form>
        </DrawerPanel>
      )}

      <CustomerRecordDrawer
        open={Boolean(quickView)}
        customer={quickView}
        summary={quickView ? customerBalances[String(getId(quickView))] : null}
        onClose={() => setQuickView(null)}
        onEdit={
          canWrite && !isReadOnlyMode
            ? () => {
                const target = quickView;
                setQuickView(null);
                openForm(target);
              }
            : undefined
        }
        onOpenFull={() => {
          const id = getId(quickView);
          setQuickView(null);
          handleViewCustomer(id);
        }}
        onPay={
          canPay
            ? () => {
                const target = quickView;
                const due = Number(customerBalances[String(getId(target))]?.remainingAmount || 0);
                const params = new URLSearchParams({ new: "1", party: "customer", partyId: String(getId(target)), partyName: target?.name || "" });
                if (due > 0) params.set("amount", String(due));
                navigate(`/payments?${params.toString()}`);
              }
            : undefined
        }
      />
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete this customer?"
        description={`This permanently removes “${deleteTarget?.name}”. This can't be undone.`}
        confirmText="Delete customer"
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

export default Customerpage;
