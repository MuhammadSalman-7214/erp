import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { Building2, CheckCircle2, Pencil, Plus, Search, UserRound, XCircle } from "lucide-react";
import axiosInstance from "../lib/axios";
import NoData from "../Components/NoData";
import KpiCard from "../Components/KpiCard";
import FormattedTime from "../lib/FormattedTime";
import TablePagination from "../UI/TablePagination";
import AddStaffDrawer from "../Components/AddStaffDrawer";
import DrawerPanel from "../Components/DrawerPanel";
import avatar from "../images/user.png";

const PAGE_SIZE = 1000;
const STAFF_GRID = "grid grid-cols-[minmax(200px,1.6fr)_110px_minmax(180px,1.4fr)_130px_110px] gap-3 px-[22px]";
const FILTER_SELECT =
  "min-h-[48px] rounded-xl border-0 bg-souq-control px-3.5 text-sm text-souq-ink outline-none focus:shadow-[0_0_0_2px_#7A5AF9]";

// Managers and staff with the warehouses they work in. "Add staff" creates the
// login (same endpoint as the Users page) and, for staff, grants the chosen
// warehouse in the same step.
function WarehouseStaffPage() {
  const navigate = useNavigate();
  const [selected, setSelected] = useState(null);
  const [isAdding, setIsAdding] = useState(false);
  const [staff, setStaff] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [warehouseFilter, setWarehouseFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);

  const load = () =>
    axiosInstance
      .get("warehouse/staff")
      .then(({ data }) => {
        setStaff(data.staff || []);
        setWarehouses(data.warehouses || []);
      })
      .catch(() => toast.error("Failed to load staff"))
      .finally(() => setLoading(false));

  useEffect(() => {
    load();
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return staff.filter(
      (m) =>
        (!q || `${m.name} ${m.email}`.toLowerCase().includes(q)) &&
        (roleFilter === "all" || m.role === roleFilter) &&
        (statusFilter === "all" || (statusFilter === "active") === m.isActive) &&
        (warehouseFilter === "all" || m.allWarehouses || m.warehouses.some((w) => String(w.id) === warehouseFilter)),
    );
  }, [staff, query, roleFilter, statusFilter, warehouseFilter]);

  const totalPages = Math.max(Math.ceil(visible.length / PAGE_SIZE), 1);
  const shown = visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const resetPage = (setter) => (e) => {
    setter(e.target.value);
    setPage(1);
  };

  const active = staff.filter((m) => m.isActive).length;
  const tiles = [
    { label: "Total staff", value: staff.length, accent: "teal", Icon: UserRound },
    { label: "Warehouses", value: warehouses.length, accent: "blue", Icon: Building2 },
    { label: "Active", value: active, accent: "violet", Icon: CheckCircle2 },
    { label: "Inactive", value: staff.length - active, accent: "orange", Icon: XCircle },
  ];

  return (
    <div className="flex min-h-full w-full min-w-0 flex-col gap-[15px] bg-souq-page p-4 sm:p-5">
      <section aria-label="Staff totals" className="grid grid-cols-1 gap-gutter sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map((tile) => (
          <KpiCard key={tile.label} {...tile} />
        ))}
      </section>

      <section aria-label="Filters" className="souq-card flex flex-wrap items-center gap-2.5 !px-3.5 !py-2.5">
        <label className="flex min-h-[48px] min-w-[220px] flex-[2_1_320px] items-center gap-2.5 rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9]">
          <Search size={18} className="shrink-0 text-souq-muted" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={resetPage(setQuery)}
            maxLength={120}
            aria-label="Search staff"
            placeholder="Search by name or email"
            className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0"
          />
        </label>
        <select aria-label="Warehouse filter" value={warehouseFilter} onChange={resetPage(setWarehouseFilter)} className={`${FILTER_SELECT} flex-[0_0_190px]`}>
          <option value="all">All warehouses</option>
          {warehouses.map((w) => (
            <option key={w.id} value={String(w.id)}>{w.name}</option>
          ))}
        </select>
        <select aria-label="Role filter" value={roleFilter} onChange={resetPage(setRoleFilter)} className={`${FILTER_SELECT} flex-[0_0_150px]`}>
          <option value="all">All roles</option>
          <option value="manager">Manager</option>
          <option value="staff">Staff</option>
        </select>
        <select aria-label="Status filter" value={statusFilter} onChange={resetPage(setStatusFilter)} className={`${FILTER_SELECT} flex-[0_0_150px]`}>
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </section>

      <section aria-label="All staff" className="souq-card !px-0 !pb-0">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 px-[22px]">
          <div>
            <h2 className="text-base font-semibold leading-[22px] text-souq-ink">All staff</h2>
            <p className="mt-[3px] text-[12.5px] text-souq-muted">Managers and staff of all warehouses · pick a warehouse above to see only its people</p>
          </div>
          <button
            type="button"
            onClick={() => setIsAdding(true)}
            className="flex min-h-[46px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink"
          >
            <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
            Add staff
          </button>
        </div>

        {loading ? (
          <p className="border-t border-souq-divider p-10 text-center text-sm text-souq-muted">Loading…</p>
        ) : shown.length === 0 ? (
          <div className="border-t border-souq-divider p-10">
            <NoData
              title={staff.length === 0 ? "No staff yet" : "No matching staff"}
              description={staff.length === 0 ? "Add a manager or staff member from the Users page." : "Try a different search or filter."}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[820px]">
              <div className={`${STAFF_GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-souq-muted`}>
                <span>Name</span>
                <span>Role</span>
                <span>Warehouse</span>
                <span>Joined</span>
                <span>Status</span>
              </div>
              {shown.map((m) => (
                <div
                  key={m.id}
                  role="button"
                  tabIndex={0}
                  onClick={(event) => {
                    if (event.target.closest("button, a, [role=menu]")) return;
                    setSelected(m);
                  }}
                  onKeyDown={(event) => {
                    if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      setSelected(m);
                    }
                  }}
                  className={`${STAFF_GRID} cursor-pointer items-center border-t border-souq-divider py-3 text-[13.5px] text-souq-ink hover:bg-souq-hover focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-souq-blue-ink`}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <img src={m.profilePic || avatar} alt="" className="h-9 w-9 shrink-0 rounded-full bg-souq-control object-cover" />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{m.name}</span>
                      <span className="block truncate text-[12.5px] text-souq-muted">{m.email}</span>
                    </span>
                  </span>
                  <span>
                    <span className={`souq-pill ${m.role === "manager" ? "souq-pill-blue" : "souq-pill-gray"}`}>{m.role === "manager" ? "Manager" : "Staff"}</span>
                  </span>
                  <span className="min-w-0 truncate">
                    {m.allWarehouses ? (
                      <span className="text-souq-ink-soft">All warehouses</span>
                    ) : m.warehouses.length ? (
                      m.warehouses.map((w) => w.name).join(", ")
                    ) : (
                      <span className="text-souq-muted">Not assigned</span>
                    )}
                  </span>
                  <span className="text-souq-ink-soft">{m.joinedAt ? <FormattedTime timestamp={m.joinedAt} /> : "—"}</span>
                  <span>
                    <span className={`souq-pill ${m.isActive ? "souq-pill-green" : "souq-pill-gray"}`}>{m.isActive ? "Active" : "Inactive"}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-souq-divider px-[22px] py-2.5">
          <span className="text-[12.5px] text-souq-muted">
            {visible.length > 0 ? `Showing ${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, visible.length)} of ${visible.length} staff` : ""}
          </span>
          <TablePagination currentPage={page} totalPages={totalPages} totalItems={visible.length} pageSize={PAGE_SIZE} onPageChange={setPage} />
        </div>
      </section>

      <DrawerPanel
        open={selected !== null}
        title={selected?.name || ""}
        subtitle={selected ? `${selected.role === "manager" ? "Manager" : "Staff"} · ${selected.email}` : ""}
        onClose={() => setSelected(null)}
        showMinimize={false}
        bodyClassName="flex flex-col"
      >
        {selected && (
          <div className="flex min-h-0 flex-1 flex-col">
            <dl className="flex-1 space-y-3.5 overflow-y-auto px-6 py-5 text-[13.5px]">
              {[
                ["Role", <span key="r" className={`souq-pill ${selected.role === "manager" ? "souq-pill-blue" : "souq-pill-gray"}`}>{selected.role === "manager" ? "Manager" : "Staff"}</span>],
                ["Status", <span key="s" className={`souq-pill ${selected.isActive ? "souq-pill-green" : "souq-pill-gray"}`}>{selected.isActive ? "Active" : "Inactive"}</span>],
                [
                  "Warehouse",
                  <span key="w" className="font-medium text-souq-ink">
                    {selected.allWarehouses ? "All warehouses" : selected.warehouses.length ? selected.warehouses.map((w) => w.name).join(", ") : "Not assigned"}
                  </span>,
                ],
                ["Email", <span key="e" className="break-all font-medium text-souq-ink">{selected.email}</span>],
                ["Joined", <span key="j" className="font-medium text-souq-ink">{selected.joinedAt ? <FormattedTime timestamp={selected.joinedAt} /> : "—"}</span>],
              ].map(([label, value]) => (
                <div key={label} className="grid grid-cols-[110px_1fr] items-center gap-3">
                  <dt className="text-souq-muted">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
              <button
                type="button"
                onClick={() => navigate("/Userstatus")}
                className="mt-2 flex min-h-[44px] items-center gap-2 rounded-xl border border-souq-line bg-white px-4 text-[13px] font-semibold text-souq-ink hover:bg-souq-control"
              >
                <Pencil size={15} aria-hidden="true" />
                Manage in Users
              </button>
            </dl>
            <div className="border-t border-souq-divider px-6 py-4">
              <button type="button" onClick={() => setSelected(null)} className="min-h-[48px] w-full rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">
                Close
              </button>
            </div>
          </div>
        )}
      </DrawerPanel>

      <AddStaffDrawer open={isAdding} onClose={() => setIsAdding(false)} warehouses={warehouses} onAdded={load} />
    </div>
  );
}

export default WarehouseStaffPage;
