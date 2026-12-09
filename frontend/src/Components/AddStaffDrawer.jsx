import { useState } from "react";
import { useSelector } from "react-redux";
import toast from "react-hot-toast";
import axiosInstance from "../lib/axios";
import Button from "../UI/Button";
import DrawerPanel from "./DrawerPanel";

const FORM_LABEL = "mb-1.5 block text-[13px] font-medium text-souq-ink";
const FORM_FIELD =
  "min-h-[48px] w-full rounded-xl border-0 bg-souq-control px-3.5 text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:shadow-[0_0_0_2px_#7A5AF9]";
const EMPTY_FORM = { name: "", email: "", password: "", role: "staff", warehouseId: null };

// Creates a manager or staff login (same endpoint as the Users page) and, for
// staff, grants the chosen warehouse in the same step. Online only.
export default function AddStaffDrawer({ open, onClose, warehouses = [], defaultWarehouseId = "", onAdded }) {
  const currentUser = useSelector((state) => state.auth.user);
  const [form, setForm] = useState(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);

  const warehouseValue = form.warehouseId ?? String(defaultWarehouseId || "");

  const close = () => {
    setForm(EMPTY_FORM);
    onClose();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!form.name.trim() || !form.email.trim() || form.password.length < 6) {
      toast.error("Name, email, and a password of at least 6 characters are required");
      return;
    }
    setIsSaving(true);
    try {
      const { data } = await axiosInstance.post("auth/team-members", {
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
      });
      const newId = data?.savedUser?.id;
      if (form.role === "staff" && warehouseValue && newId) {
        try {
          await axiosInstance.post(`warehouse/${warehouseValue}/access`, { staffUserId: Number(newId) });
        } catch {
          toast.error("Staff added, but granting the warehouse failed. Grant it from Warehouses › Team access.");
        }
      }
      toast.success(`${form.role === "manager" ? "Manager" : "Staff"} added successfully`);
      close();
      onAdded?.();
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to add team member");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <DrawerPanel
      open={open}
      title="Add staff"
      subtitle="Create a login for a manager or staff member"
      onClose={close}
      showMinimize={false}
      bodyClassName="flex flex-col"
    >
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <div>
            <label htmlFor="as-name" className={FORM_LABEL}>Name <span className="text-[#EE4445]">*</span></label>
            <input id="as-name" type="text" required maxLength={120} className={FORM_FIELD} placeholder="Full name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          </div>
          <div>
            <label htmlFor="as-email" className={FORM_LABEL}>Email <span className="text-[#EE4445]">*</span></label>
            <input id="as-email" type="email" required className={FORM_FIELD} placeholder="name@company.com" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
          </div>
          <div>
            <label htmlFor="as-password" className={FORM_LABEL}>Password <span className="text-[#EE4445]">*</span></label>
            <input id="as-password" type="password" required minLength={6} autoComplete="new-password" className={FORM_FIELD} placeholder="At least 6 characters" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} />
          </div>
          <div>
            <label htmlFor="as-role" className={FORM_LABEL}>Role <span className="text-[#EE4445]">*</span></label>
            <select id="as-role" className={FORM_FIELD} value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value, warehouseId: null }))}>
              <option value="staff">Staff</option>
              {currentUser?.role !== "manager" && <option value="manager">Manager</option>}
            </select>
          </div>
          {form.role === "staff" ? (
            <div>
              <label htmlFor="as-warehouse" className={FORM_LABEL}>Warehouse <span className="font-normal text-souq-muted">(Optional)</span></label>
              <select id="as-warehouse" className={FORM_FIELD} value={warehouseValue} onChange={(e) => setForm((f) => ({ ...f, warehouseId: e.target.value }))}>
                <option value="">Choose later</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
              <p className="mt-1.5 text-[12px] text-souq-muted">Staff can only work in warehouses they are given access to.</p>
            </div>
          ) : (
            <p className="rounded-xl bg-souq-subtle px-3.5 py-3 text-[12.5px] text-souq-muted">
              Managers have access to every warehouse. Set them as a warehouse&apos;s manager from Warehouses.
            </p>
          )}
        </div>
        <div className="flex gap-3 border-t border-souq-divider px-6 py-4">
          <button type="button" onClick={close} className="min-h-[48px] flex-1 rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">Cancel</button>
          <Button type="submit" loading={isSaving} loadingText="Adding..." variant="primary" size="lg" className="flex-1">
            Add staff
          </Button>
        </div>
      </form>
    </DrawerPanel>
  );
}
