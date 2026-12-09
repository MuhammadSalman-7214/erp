import React, { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import toast from "react-hot-toast";
import { MapPin, Plus, Trash2, Users, Warehouse } from "lucide-react";
import { Button } from "../UI";
import DrawerPanel from "../Components/DrawerPanel";
import WarehouseDetailDrawer from "../Components/WarehouseDetailDrawer";
import AddStaffDrawer from "../Components/AddStaffDrawer";
import { managerUser, staffUser } from "../features/authSlice";
import axiosInstance from "../lib/axios";
import {
  fetchWarehouses,
  fetchLocations,
  createWarehouse,
  createLocation,
  fetchWarehouseAccess,
  grantWarehouseAccess,
  revokeWarehouseAccess,
} from "../features/warehouseSlice";

const LOCATION_TYPES = [
  "zone",
  "aisle",
  "rack",
  "shelf",
  "bin",
  "receiving",
  "qc",
  "staging",
  "quarantine",
  "damaged",
  "returns",
];

const WH_GRID = "grid grid-cols-[minmax(170px,1.4fr)_minmax(150px,1.1fr)_90px_70px_120px_130px_130px] gap-3 px-[22px]";
const emptyWarehouseForm = { name: "", city: "", address: "", managerUserId: "", status: "active", areas: "" };
const emptyLocationForm = { code: "", name: "", location_type: "bin", parent_location_id: "" };

const FORM_LABEL = "mb-1.5 block text-[13px] font-medium text-souq-ink";
const FORM_FIELD =
  "min-h-[48px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]";
const WH_KPI_STYLES = {
  teal: { hex: "#02C7B0", border: "#A9EBE3", wash: "#EAFAF8", glow: "radial-gradient(130% 85% at 0% 100%,rgba(2,199,176,.30),rgba(255,255,255,0) 62%),#FFFFFF" },
  blue: { hex: "#1998FD", border: "#B4DBFE", wash: "#EAF4FF", glow: "radial-gradient(130% 85% at 0% 100%,rgba(25,152,253,.28),rgba(255,255,255,0) 62%),#FFFFFF" },
  violet: { hex: "#7A5AF9", border: "#D0C5FD", wash: "#F2EEFF", glow: "radial-gradient(130% 85% at 0% 100%,rgba(122,90,249,.28),rgba(255,255,255,0) 62%),#FFFFFF" },
};

const LocationNode = ({ location, depth = 0 }) => (
  <div>
    <div
      className="flex items-center justify-between gap-3 rounded-xl border border-souq-line bg-white px-3.5 py-2.5 text-[13.5px]"
      style={{ marginLeft: depth * 16 }}
    >
      <span className="min-w-0 truncate">
        <span className="souq-code mr-2">{location.code}</span>
        <span className="font-semibold text-souq-ink">{location.name}</span>
      </span>
      <span className="souq-pill souq-pill-gray capitalize">{location.location_type}</span>
    </div>
    {location.children?.map((child) => (
      <div key={child.id} className="mt-1.5">
        <LocationNode location={child} depth={depth + 1} />
      </div>
    ))}
  </div>
);

const WarehouseSettingsPage = () => {
  const dispatch = useDispatch();
  const { warehouses, locations, access, isLoadingLocations, isLoadingAccess } = useSelector(
    (state) => state.warehouse,
  );
  const { staffuser, manageruser } = useSelector((state) => state.auth);

  const [selectedWarehouseId, setSelectedWarehouseId] = useState("");
  const [warehouseForm, setWarehouseForm] = useState(emptyWarehouseForm);
  const [locationForm, setLocationForm] = useState(emptyLocationForm);
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [isSubmittingWarehouse, setIsSubmittingWarehouse] = useState(false);
  const [isSubmittingLocation, setIsSubmittingLocation] = useState(false);
  const [isGranting, setIsGranting] = useState(false);
  const [isAddingWarehouse, setIsAddingWarehouse] = useState(false);
  const [editingWarehouseId, setEditingWarehouseId] = useState(null);
  const [detailWarehouseId, setDetailWarehouseId] = useState(null);
  const [isAddingStaff, setIsAddingStaff] = useState(false);
  const [showLocationForm, setShowLocationForm] = useState(false);
  const [summaryById, setSummaryById] = useState({});

  const loadSummary = () =>
    axiosInstance
      .get("warehouse/summary")
      .then(({ data }) => setSummaryById(Object.fromEntries((data.summary || []).map((row) => [row.id, row]))))
      .catch(() => {});

  useEffect(() => {
    dispatch(fetchWarehouses());
    dispatch(staffUser());
    dispatch(managerUser());
  }, [dispatch]);

  useEffect(() => {
    loadSummary();
  }, [warehouses.length]);

  useEffect(() => {
    if (!selectedWarehouseId && warehouses.length) {
      setSelectedWarehouseId(String(warehouses[0].id));
    }
  }, [warehouses, selectedWarehouseId]);

  useEffect(() => {
    if (selectedWarehouseId) {
      dispatch(fetchLocations(selectedWarehouseId));
      dispatch(fetchWarehouseAccess(selectedWarehouseId));
    }
  }, [dispatch, selectedWarehouseId]);

  const flatStaffList = useMemo(
    () => (Array.isArray(staffuser) ? staffuser : []),
    [staffuser],
  );
  // Anyone on the team can run a warehouse, so the manager list has managers and staff.
  const managerChoices = useMemo(
    () => [...(Array.isArray(manageruser) ? manageruser : []), ...flatStaffList],
    [manageruser, flatStaffList],
  );
  const availableStaffToGrant = useMemo(
    () =>
      flatStaffList.filter(
        (s) => !access.some((a) => String(a.staff_user_id) === String(s.id)),
      ),
    [flatStaffList, access],
  );
  const flatLocationsForParent = useMemo(() => {
    const flatten = (nodes, acc = []) => {
      for (const node of nodes) {
        acc.push(node);
        if (node.children?.length) flatten(node.children, acc);
      }
      return acc;
    };
    return flatten(locations);
  }, [locations]);

  const closeWarehouseForm = () => {
    setIsAddingWarehouse(false);
    setEditingWarehouseId(null);
    setWarehouseForm(emptyWarehouseForm);
  };

  const startEditWarehouse = (wh) => {
    setWarehouseForm({
      name: wh.name || "",
      city: wh.city || "",
      address: wh.address || "",
      managerUserId: wh.managerUserId ? String(wh.managerUserId) : "",
      status: wh.isActive === false ? "inactive" : "active",
      areas: "",
    });
    setEditingWarehouseId(wh.id);
    setDetailWarehouseId(null);
    setIsAddingWarehouse(true);
  };

  const handleCreateWarehouse = async (event) => {
    event.preventDefault();
    if (!warehouseForm.name.trim() || !warehouseForm.city.trim()) {
      toast.error("Name and city are required");
      return false;
    }
    if (editingWarehouseId) {
      setIsSubmittingWarehouse(true);
      try {
        await axiosInstance.put(`warehouse/${editingWarehouseId}`, {
          name: warehouseForm.name.trim(),
          city: warehouseForm.city.trim(),
          address: warehouseForm.address.trim(),
          managerUserId: warehouseForm.managerUserId ? Number(warehouseForm.managerUserId) : null,
          is_active: warehouseForm.status !== "inactive",
        });
        toast.success("Warehouse updated");
        setWarehouseForm(emptyWarehouseForm);
        dispatch(fetchWarehouses());
        loadSummary();
        return true;
      } catch (error) {
        toast.error(error?.response?.data?.message || "Could not update warehouse");
        return false;
      } finally {
        setIsSubmittingWarehouse(false);
      }
    }
    // The drawer has no code field: take the next free WH-NN.
    const used = warehouses.map((w) => Number(String(w.code || "").replace(/^\D+/, "")) || 0);
    const nextCode = `WH-${String(Math.max(0, ...used) + 1).padStart(2, "0")}`;
    const areaNames = [...new Set(warehouseForm.areas.split("\n").map((line) => line.trim()).filter(Boolean))];
    setIsSubmittingWarehouse(true);
    const result = await dispatch(
      createWarehouse({
        name: warehouseForm.name.trim(),
        code: nextCode,
        is_active: warehouseForm.status !== "inactive",
        ...(warehouseForm.city.trim() ? { city: warehouseForm.city.trim() } : {}),
        ...(warehouseForm.address.trim() ? { address: warehouseForm.address.trim() } : {}),
        ...(warehouseForm.managerUserId ? { managerUserId: Number(warehouseForm.managerUserId) } : {}),
      }),
    );
    setIsSubmittingWarehouse(false);
    if (createWarehouse.fulfilled.match(result)) {
      toast.success(result.payload?.offlinePending ? "Saved on this device; waiting to sync" : "Warehouse created");
      setWarehouseForm(emptyWarehouseForm);
      const newId = result.payload?.warehouse?.id;
      if (newId) {
        setSelectedWarehouseId(String(newId));
        // Each line of "Areas" becomes a zone in the new warehouse.
        let failed = 0;
        for (let i = 0; i < areaNames.length; i += 1) {
          const area = await dispatch(createLocation({ warehouseId: newId, code: `A${String(i + 1).padStart(2, "0")}`, name: areaNames[i], location_type: "zone" }));
          if (!createLocation.fulfilled.match(area)) failed += 1;
        }
        if (failed) toast.error(`${failed} area(s) could not be created. Add them from the locations panel.`);
        dispatch(fetchWarehouses());
        dispatch(fetchLocations(newId));
        loadSummary();
      } else if (areaNames.length) {
        toast("Areas were not saved: add them once the warehouse has synced.", { icon: "ℹ️" });
      }
    } else {
      toast.error(result.payload || "Could not create warehouse");
      return false;
    }
    return true;
  };

  const handleCreateLocation = async (event) => {
    event.preventDefault();
    if (!locationForm.code.trim() || !locationForm.name.trim()) {
      toast.error("Code and name are required");
      return;
    }
    setIsSubmittingLocation(true);
    const result = await dispatch(
      createLocation({
        warehouseId: selectedWarehouseId,
        ...locationForm,
        parent_location_id: locationForm.parent_location_id || undefined,
      }),
    );
    setIsSubmittingLocation(false);
    if (createLocation.fulfilled.match(result)) {
      toast.success(result.payload?.offlinePending ? "Saved on this device; waiting to sync" : "Location created");
      setLocationForm(emptyLocationForm);
      if (!result.payload?.offlinePending) dispatch(fetchLocations(selectedWarehouseId));
    } else {
      toast.error(result.payload || "Could not create location");
    }
  };

  const handleGrantAccess = async () => {
    if (!selectedStaffId) {
      toast.error("Select a staff member first");
      return;
    }
    setIsGranting(true);
    const result = await dispatch(
      grantWarehouseAccess({ warehouseId: selectedWarehouseId, staffUserId: Number(selectedStaffId) }),
    );
    setIsGranting(false);
    if (grantWarehouseAccess.fulfilled.match(result)) {
      toast.success(result.payload?.offlinePending ? "Saved on this device; waiting to sync" : "Access granted");
      setSelectedStaffId("");
      if (!result.payload?.offlinePending) dispatch(fetchWarehouseAccess(selectedWarehouseId));
    } else {
      toast.error(result.payload || "Could not grant access");
    }
  };

  const handleRevokeAccess = async (staffUserId) => {
    const result = await dispatch(
      revokeWarehouseAccess({ warehouseId: selectedWarehouseId, staffUserId }),
    );
    if (revokeWarehouseAccess.fulfilled.match(result)) {
      toast.success(result.payload?.offlinePending ? "Saved on this device; waiting to sync" : "Access revoked");
    } else {
      toast.error(result.payload || "Could not revoke access");
    }
  };

  const selectedWarehouse = warehouses.find((w) => String(w.id) === selectedWarehouseId);
  const summaries = Object.values(summaryById);
  const totalAreas = summaries.reduce((sum, row) => sum + (row.locationCount || 0), 0);
  const totalTeam = summaries.reduce((sum, row) => sum + (row.staffCount || 0), 0);
  const initialsOf = (name) => String(name || "").split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const kpis = [
    { label: "Warehouses", hint: "All warehouses", value: warehouses.length, accent: "teal", Icon: Warehouse },
    { label: "Total areas", hint: "Floors, racks and rooms", value: totalAreas, accent: "blue", Icon: MapPin },
    { label: "Team members", hint: "With warehouse access", value: totalTeam, accent: "violet", Icon: Users },
  ];

  return (
    <div className="min-h-[92vh] bg-souq-page p-4 sm:p-5">
      <div className="flex flex-col gap-[15px]">
        <section aria-label="Warehouse totals" className="grid grid-cols-1 gap-gutter sm:grid-cols-3">
          {kpis.map(({ label, hint, value, accent, Icon }) => {
            const style = WH_KPI_STYLES[accent];
            return (
              <div key={label} className="flex flex-col gap-3 rounded-card border p-4" style={{ borderColor: style.border, background: style.glow }}>
                <div className="flex items-center gap-2.5 text-sm font-medium text-souq-ink">
                  <span className="flex h-[38px] w-[38px] items-center justify-center rounded-xl" style={{ background: style.wash }}>
                    <Icon size={20} strokeWidth={2.1} color={style.hex} aria-hidden="true" />
                  </span>
                  {label}
                </div>
                <div className="flex items-end justify-between gap-2">
                  <div className="text-[25px] font-semibold leading-none tracking-[-0.02em] text-souq-ink">{Number(value || 0).toLocaleString()}</div>
                  <span className="flex h-11 items-end gap-1.5" aria-hidden="true">
                    {[14, 22, 32].map((h) => (
                      <i key={h} className="block w-3.5 rounded-[5px]" style={{ height: h, background: style.hex + "40" }} />
                    ))}
                    <i className="block h-11 w-3.5 rounded-[5px]" style={{ background: "linear-gradient(180deg, " + style.hex + "99, " + style.hex + ")" }} />
                  </span>
                </div>
                <div className="text-[12.5px] text-souq-muted">{hint}</div>
              </div>
            );
          })}
        </section>

        <section aria-label="Warehouses" className="souq-card !px-0 !pb-0">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 px-[22px]">
            <div>
              <h2 className="text-base font-semibold leading-[22px] text-souq-ink">All warehouses</h2>
              <p className="mt-[3px] text-[12.5px] text-souq-muted">{warehouses.length} warehouses · {totalAreas} areas · pick one to manage its locations and team</p>
            </div>
            <button
              type="button"
              onClick={() => setIsAddingWarehouse(true)}
              className="flex min-h-[46px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink"
            >
              <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
              Add warehouse
            </button>
          </div>
          {warehouses.length === 0 ? (
            <p className="border-t border-souq-divider p-10 text-center text-sm text-souq-muted">Create a warehouse to get started.</p>
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-[860px]">
                <div className={`${WH_GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-souq-muted`}>
                  <span>Warehouse</span>
                  <span>Manager</span>
                  <span>Areas</span>
                  <span>Team</span>
                  <span>Items in stock</span>
                  <span>Stock value</span>
                  <span>Status</span>
                </div>
                {warehouses.map((w) => {
                  const active = String(w.id) === selectedWarehouseId;
                  const row = summaryById[w.id];
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        setSelectedWarehouseId(String(w.id));
                        setDetailWarehouseId(w.id);
                      }}
                      aria-pressed={active}
                      className={`${WH_GRID} w-full items-center border-t border-souq-divider py-3 text-left text-[13.5px] text-souq-ink transition hover:bg-souq-hover focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-souq-blue-ink ${active ? "bg-souq-teal-wash" : ""}`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{w.name}</span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-souq-muted">
                          <span className="souq-code">{w.code}</span>
                          {w.city && <span>· {w.city}</span>}
                        </span>
                      </span>
                      <span className="flex min-w-0 items-center gap-2">
                        {row?.managerName ? (
                          <>
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-souq-teal-wash text-[11px] font-semibold text-souq-teal-label">{initialsOf(row.managerName)}</span>
                            <span className="truncate">{row.managerName}</span>
                          </>
                        ) : (
                          <span className="text-souq-muted">—</span>
                        )}
                      </span>
                      <span>{row?.locationCount ? `${row.locationCount} ${row.locationCount === 1 ? "area" : "areas"}` : "—"}</span>
                      <span className="tabular-nums">{row ? row.staffCount : "—"}</span>
                      <span className="tabular-nums">{row ? row.units.toLocaleString() : "—"}</span>
                      <span className="tabular-nums">{row ? `Rs ${Math.round(row.stockValue || 0).toLocaleString()}` : "—"}</span>
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className={`souq-pill ${w.is_active === 0 || w.is_active === false ? "souq-pill-gray" : "souq-pill-green"}`}>{w.is_active === 0 || w.is_active === false ? "Inactive" : "Active"}</span>
                        {w.is_default ? <span className="souq-pill souq-pill-blue">Default</span> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {selectedWarehouseId && (
          <div className="grid gap-[15px] xl:grid-cols-2">
            <section className="souq-card" aria-label="Locations">
              <div className="-mx-[22px] -mt-0.5 mb-[18px] flex items-start justify-between gap-3 border-b border-souq-divider px-[22px] pb-3.5">
                <div>
                  <h2 className="text-base font-semibold leading-[22px]">Locations / bins</h2>
                  <p className="mt-[3px] text-[12.5px] text-souq-muted">Floors, zones, racks and bins in {selectedWarehouse?.name}</p>
                </div>
                <button type="button" onClick={() => setShowLocationForm((v) => !v)} aria-expanded={showLocationForm} className="flex min-h-[44px] items-center gap-2 rounded-xl border border-souq-line bg-white px-4 text-sm font-semibold text-souq-ink hover:border-souq-blue">
                  <Plus size={16} aria-hidden="true" /> Add location
                </button>
              </div>

              {showLocationForm && (
                <form onSubmit={handleCreateLocation} className="mb-[18px] grid gap-3 rounded-2xl bg-souq-subtle p-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="loc-code" className={FORM_LABEL}>Code</label>
                    <input id="loc-code" className={FORM_FIELD} value={locationForm.code} onChange={(e) => setLocationForm((f) => ({ ...f, code: e.target.value }))} />
                  </div>
                  <div>
                    <label htmlFor="loc-name" className={FORM_LABEL}>Name</label>
                    <input id="loc-name" className={FORM_FIELD} value={locationForm.name} onChange={(e) => setLocationForm((f) => ({ ...f, name: e.target.value }))} />
                  </div>
                  <div>
                    <label htmlFor="loc-type" className={FORM_LABEL}>Type</label>
                    <select id="loc-type" className={FORM_FIELD} value={locationForm.location_type} onChange={(e) => setLocationForm((f) => ({ ...f, location_type: e.target.value }))}>
                      {LOCATION_TYPES.map((t) => (<option key={t} value={t}>{t}</option>))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="loc-parent" className={FORM_LABEL}>Parent <span className="font-normal text-souq-muted">(optional)</span></label>
                    <select id="loc-parent" className={FORM_FIELD} value={locationForm.parent_location_id} onChange={(e) => setLocationForm((f) => ({ ...f, parent_location_id: e.target.value }))}>
                      <option value="">None (top-level)</option>
                      {flatLocationsForParent.map((loc) => (<option key={loc.id} value={loc.id}>{loc.code}</option>))}
                    </select>
                  </div>
                  <div className="flex justify-end sm:col-span-2">
                    <Button type="submit" loading={isSubmittingLocation} variant="primary">Save location</Button>
                  </div>
                </form>
              )}

              {isLoadingLocations ? (
                <p className="text-sm text-souq-muted">Loading…</p>
              ) : locations.length ? (
                <div className="flex flex-col gap-1.5">
                  {locations.map((loc) => (<LocationNode key={loc.id} location={loc} />))}
                </div>
              ) : (
                <p className="rounded-2xl bg-souq-subtle px-4 py-6 text-center text-[13px] text-souq-muted">No locations yet. Locations are optional — skip them if you keep all stock in one place.</p>
              )}
            </section>

            <section id="warehouse-team" className="souq-card" aria-label="Team access">
              <div className="-mx-[22px] -mt-0.5 mb-[18px] border-b border-souq-divider px-[22px] pb-3.5">
                <h2 className="text-base font-semibold leading-[22px]">Team access</h2>
                <p className="mt-[3px] text-[12.5px] text-souq-muted">Admins and managers always have full access. Staff need access before using Receiving here.</p>
              </div>
              {Array.isArray(manageruser) && manageruser.length > 0 && (
                <ul className="mb-1">
                  {manageruser.map((m) => (
                    <li key={`mgr-${m.id}`} className="flex items-center justify-between gap-3 border-b border-souq-divider py-2.5">
                      <span className="min-w-0">
                        <span className="block text-[13.5px] font-semibold text-souq-ink">{m.name}</span>
                        <span className="block truncate text-[12.5px] text-souq-muted">{m.email}</span>
                      </span>
                      <span className="souq-pill souq-pill-blue shrink-0">Manager · full access</span>
                    </li>
                  ))}
                </ul>
              )}
              {isLoadingAccess ? (
                <p className="text-sm text-souq-muted">Loading…</p>
              ) : access.length ? (
                <ul>
                  {access.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-3 border-b border-souq-divider py-2.5 last:border-b-0">
                      <span className="min-w-0">
                        <span className="block text-[13.5px] font-semibold text-souq-ink">{a.name}</span>
                        <span className="block truncate text-[12.5px] text-souq-muted">{a.email}</span>
                      </span>
                      <button type="button" onClick={() => handleRevokeAccess(a.staff_user_id)} aria-label={`Revoke access for ${a.name}`} title="Revoke access" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-souq-line text-[#C0243B] hover:bg-[#FDECEE]">
                        <Trash2 size={18} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-2xl bg-souq-subtle px-4 py-6 text-center text-[13px] text-souq-muted">No staff granted access yet.</p>
              )}

              <div className="mt-4 flex flex-wrap gap-2 border-t border-souq-divider pt-4">
                <select aria-label="Staff member" className={`${FORM_FIELD} min-w-[200px] flex-1`} value={selectedStaffId} onChange={(e) => setSelectedStaffId(e.target.value)}>
                  <option value="">Select a staff member…</option>
                  {availableStaffToGrant.map((s) => (<option key={s.id} value={s.id}>{s.name} ({s.email})</option>))}
                </select>
                {availableStaffToGrant.length === 0 && (
                  <p className="basis-full text-[12px] text-souq-muted">
                    {flatStaffList.length === 0 ? "No staff users yet. Managers above already have full access; add a staff member from Users to grant limited access." : "Every staff member already has access."}
                  </p>
                )}
                <Button onClick={handleGrantAccess} loading={isGranting} variant="primary">Grant access</Button>
                <button type="button" onClick={() => setIsAddingStaff(true)} className="flex min-h-[48px] items-center gap-2 rounded-xl border border-souq-line bg-white px-4 text-sm font-semibold text-souq-ink hover:bg-souq-control">
                  <Plus size={16} aria-hidden="true" />
                  Add staff
                </button>
              </div>
            </section>
          </div>
        )}
      </div>

      <AddStaffDrawer
        open={isAddingStaff}
        onClose={() => setIsAddingStaff(false)}
        warehouses={warehouses}
        defaultWarehouseId={selectedWarehouseId}
        onAdded={() => {
          dispatch(staffUser());
          dispatch(managerUser());
          if (selectedWarehouseId) dispatch(fetchWarehouseAccess(selectedWarehouseId));
          loadSummary();
        }}
      />

      <WarehouseDetailDrawer
        warehouseId={detailWarehouseId}
        open={detailWarehouseId !== null}
        onClose={() => setDetailWarehouseId(null)}
        onEdit={startEditWarehouse}
        onSeeTeam={() => {
          setDetailWarehouseId(null);
          setTimeout(() => document.getElementById("warehouse-team")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
        }}
      />

      <DrawerPanel
        open={isAddingWarehouse}
        title={editingWarehouseId ? "Edit warehouse" : "Add warehouse"}
        onClose={closeWarehouseForm}
        showMinimize={false}
        widthClass="w-full sm:w-[420px]"
        bodyClassName="flex flex-col"
      >
        <form
          onSubmit={async (event) => {
            if (await handleCreateWarehouse(event)) closeWarehouseForm();
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <div>
              <label htmlFor="wh-name" className={FORM_LABEL}>Warehouse name <span className="text-[#EE4445]">*</span></label>
              <input id="wh-name" className={FORM_FIELD} placeholder="e.g. Main Warehouse" maxLength={255} value={warehouseForm.name} onChange={(e) => setWarehouseForm((f) => ({ ...f, name: e.target.value }))} required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="wh-city" className={FORM_LABEL}>City <span className="text-[#EE4445]">*</span></label>
                <input id="wh-city" className={FORM_FIELD} maxLength={100} value={warehouseForm.city} onChange={(e) => setWarehouseForm((f) => ({ ...f, city: e.target.value }))} required />
              </div>
              <div>
                <label htmlFor="wh-status" className={FORM_LABEL}>Status</label>
                <select id="wh-status" className={FORM_FIELD} value={warehouseForm.status} onChange={(e) => setWarehouseForm((f) => ({ ...f, status: e.target.value }))}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="wh-address" className={FORM_LABEL}>Address <span className="font-normal text-souq-muted">(Optional)</span></label>
              <input id="wh-address" className={FORM_FIELD} maxLength={1000} value={warehouseForm.address} onChange={(e) => setWarehouseForm((f) => ({ ...f, address: e.target.value }))} />
            </div>
            <div>
              <label htmlFor="wh-manager" className={FORM_LABEL}>Manager <span className="font-normal text-souq-muted">(Optional)</span></label>
              <select id="wh-manager" className={FORM_FIELD} value={warehouseForm.managerUserId} onChange={(e) => setWarehouseForm((f) => ({ ...f, managerUserId: e.target.value }))}>
                <option value="">Choose later</option>
                {managerChoices.map((member) => (
                  <option key={member.id} value={member.id}>{member.name}</option>
                ))}
              </select>
              <p className="mt-1.5 text-[12px] text-souq-muted">Add managers and staff in Warehouse › Staff</p>
            </div>
            {!editingWarehouseId && (
            <div>
              <label htmlFor="wh-areas" className={FORM_LABEL}>Areas <span className="font-normal text-souq-muted">(Optional)</span></label>
              <textarea id="wh-areas" rows={4} className={`${FORM_FIELD} h-auto py-3`} placeholder="One per line: Floor 1, Rack A, Cold room..." value={warehouseForm.areas} onChange={(e) => setWarehouseForm((f) => ({ ...f, areas: e.target.value }))} />
              <p className="mt-1.5 text-[12px] text-souq-muted">Floors, racks or rooms used to say where stock is kept</p>
            </div>
            )}
          </div>
          <div className="flex gap-3 border-t border-souq-divider px-6 py-4">
            <button type="button" onClick={closeWarehouseForm} className="min-h-[48px] flex-1 rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">Cancel</button>
            <Button type="submit" loading={isSubmittingWarehouse} variant="primary" size="lg" className="flex-1">{editingWarehouseId ? "Save changes" : "Add warehouse"}</Button>
          </div>
        </form>
      </DrawerPanel>
    </div>
  );
};

export default WarehouseSettingsPage;
