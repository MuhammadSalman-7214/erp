import { useEffect, useState } from "react";
import ConfirmModal from "./ConfirmModal";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  Bell,
  ChevronDown,
  FileText,
  LayoutGrid,
  LogOut,
  ChevronsLeft,
  ChevronsRight,
  Package,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Users,
  UserCog,
  Warehouse,
  Wallet,
} from "lucide-react";
import toast from "react-hot-toast";
import { logout } from "../features/authSlice";
import { toggleSidebar } from "../features/sidebarSlice";
import logoMark from "../assets/inventorysouq-logo.png";
import { getOfflineEntries, getOfflineScope } from "../lib/offlineOutbox";
import { useRolePermissions } from "../hooks/useRolePermissions";

const ADMIN = "admin";
const MANAGER = "manager";
const STAFF = "staff";

/**
 * Navigation config, matching the design: single links, plus collapsible
 * groups whose children are sub-links.
 *
 * `roles`  - roles that see the item.
 * `label`  - string, or a function of the role for items named differently
 *            per role (e.g. "Purchase orders" vs "Orders").
 * `when`   - optional extra gate given { role, jobFunctions }.
 * `gate`   - Receiving / Fulfillment visibility. Job-function tags only
 *            NARROW a staff/manager's access (see Authmiddleware.js), so
 *            they are handled by `gates` below rather than `roles`.
 * `perm`   - [resource, action] the user must hold (e.g. "Add sale").
 * `search` - query marker. "?new=1" makes the page open its create form.
 */
const NAV = [
  { to: "/", label: "Dashboard", icon: LayoutGrid, roles: [ADMIN, MANAGER, STAFF], end: true },
  {
    key: "product",
    label: "Product",
    icon: Package,
    kids: [
      { to: "/category", label: "Category", roles: [ADMIN, MANAGER] },
      { to: "/product", label: "Products list", roles: [ADMIN, MANAGER, STAFF] },
      { to: "/product", search: "new=1", label: "Add product", roles: [ADMIN, MANAGER, STAFF], perm: ["product", "write"] },
    ],
  },
  {
    key: "sales",
    label: "Sales",
    icon: ShoppingBag,
    kids: [
      { to: "/sales", label: "Sales list", roles: [ADMIN, MANAGER, STAFF] },
      { to: "/sales", search: "new=1", label: "Add sale", roles: [ADMIN, MANAGER, STAFF], perm: ["sales", "write"] },
    ],
  },
  {
    key: "purchase",
    label: "Purchase",
    icon: ShoppingCart,
    kids: [
      {
        to: "/order",
        label: (role) => (role === ADMIN ? "Purchase orders" : "Orders"),
        roles: [ADMIN, MANAGER, STAFF],
      },
      {
        to: "/order",
        search: "new=1",
        label: (role) => (role === ADMIN ? "Add purchase order" : "Add order"),
        roles: [ADMIN, MANAGER, STAFF],
        perm: ["order", "write"],
      },
    ],
  },
  {
    key: "warehouse",
    label: "Warehouse",
    icon: Warehouse,
    kids: [
      { to: "/warehouses", label: "Warehouses", roles: [ADMIN, MANAGER] },
      { to: "/warehouse/transfers", label: "Transfers", roles: [ADMIN, MANAGER] },
      { to: "/warehouse/receiving", label: "Receiving", gate: "receiving" },
      { to: "/warehouse/fulfillment", label: "Fulfillment", gate: "fulfillment" },
      { to: "/warehouse/staff", label: "Staff", roles: [ADMIN, MANAGER] },
      {
        to: "/stock-transaction",
        label: "Stock transactions",
        roles: [ADMIN, MANAGER, STAFF],
        when: ({ role, jobFunctions }) =>
          role !== STAFF || jobFunctions.includes("inventory_control"),
      },
    ],
  },
  { to: "/invoices", label: "Invoices", icon: FileText, roles: [ADMIN, MANAGER] },
  {
    key: "payments",
    label: "Payments",
    icon: Wallet,
    kids: [
      { to: "/payments", exact: true, label: "All payments", roles: [ADMIN, MANAGER, STAFF] },
      { to: "/payments/history", label: "Payment history", roles: [ADMIN, MANAGER], perm: ["payment", "read"] },
    ],
  },
  {
    key: "contacts",
    label: "Contacts",
    icon: Users,
    kids: [
      { to: "/customer", label: "Customers", roles: [ADMIN, MANAGER, STAFF] },
      { to: "/supplier", label: "Vendors", roles: [ADMIN, MANAGER, STAFF] },
    ],
  },
  { to: "/notifications", label: "Notifications", icon: Bell, roles: [MANAGER, STAFF] },
  { to: "/Userstatus", label: "Users", icon: UserCog, roles: [ADMIN, MANAGER] },
  { to: "/setting", label: "Settings", icon: Settings, roles: [ADMIN] },
];

const navItemClass = (isActive) =>
  `erp-nav-item group relative flex items-center gap-3 cursor-pointer rounded-[14px] transition ${isActive ? "active" : "hover:text-souq-teal-label"
  }`;

const Tip = ({ label }) => (
  <span className="pointer-events-none absolute left-full top-1/2 z-[99999] ml-3 -translate-y-1/2 whitespace-nowrap rounded-md bg-souq-ink px-2 py-1 text-xs text-white opacity-0 transition group-hover:opacity-100">
    {label}
  </span>
);

const NavItem = ({ to, icon: Icon, label, sidebarOpen, end }) => (
  <NavLink
    to={to}
    end={end}
    state={{ fresh: Date.now() }}
    title={sidebarOpen ? undefined : label}
    aria-label={label}
    className={({ isActive }) => navItemClass(isActive)}
  >
    <Icon size={20} strokeWidth={1.9} className="shrink-0" aria-hidden="true" />
    {sidebarOpen && <span className="truncate">{label}</span>}
    {!sidebarOpen && <Tip label={label} />}
  </NavLink>
);

const kidTarget = (kid) => ({
  pathname: kid.to,
  search: kid.search ? `?${kid.search}` : "",
});

// A kid is active when the path matches on a segment boundary and its
// "?new=1" style marker agrees with the current query string.
const isKidActive = (kid, location) => {
  const onPath =
    location.pathname === kid.to || (!kid.exact && location.pathname.startsWith(`${kid.to}/`));
  if (!onPath) return false;
  const creating = new URLSearchParams(location.search).get("new") === "1";
  return kid.search ? creating : !creating;
};

const NavGroup = ({ group, sidebarOpen, open, onToggle, location }) => {
  const Icon = group.icon;
  const hasActive = group.kids.some((kid) => isKidActive(kid, location));

  // Collapsed rail: no room for a submenu, so the icon jumps to the first page.
  if (!sidebarOpen) {
    return (
      <Link
        to={kidTarget(group.kids[0])}
        state={{ fresh: Date.now() }}
        title={group.label}
        aria-label={group.label}
        aria-current={hasActive ? "page" : undefined}
        className={navItemClass(hasActive)}
      >
        <Icon size={20} strokeWidth={1.9} className="shrink-0" aria-hidden="true" />
        <Tip label={group.label} />
      </Link>
    );
  }

  const panelId = `nav-group-${group.key}`;
  return (
    <>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        className={`${navItemClass(open && hasActive)} w-full text-left`}
      >
        <Icon size={20} strokeWidth={1.9} className="shrink-0" aria-hidden="true" />
        <span className="flex-1 truncate">{group.label}</span>
        <ChevronDown
          size={18}
          aria-hidden="true"
          className={`ml-auto shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div id={panelId} className="erp-sub">
          {group.kids.map((kid) => (
            <div key={`${kid.to}${kid.search || ""}`} className="erp-sw">
              <Link
                to={kidTarget(kid)}
                state={{ fresh: Date.now() }}
                aria-current={isKidActive(kid, location) ? "page" : undefined}
                className="erp-sub-item"
              >
                {kid.label}
              </Link>
            </div>
          ))}
        </div>
      )}
    </>
  );
};

function Sidebar() {
  const dispatch = useDispatch();
  const navigator = useNavigate();
  const location = useLocation();
  const { hasPermission } = useRolePermissions();
  const { user } = useSelector((state) => state.auth);
  const { sidebarOpen } = useSelector((state) => state.sidebar);
  // Groups the user opened or closed by hand; anything not listed here is
  // open only while it holds the current page.
  const [manualOpen, setManualOpen] = useState({});

  useEffect(() => {
    if (window.matchMedia("(max-width: 767px)").matches && sidebarOpen) {
      dispatch(toggleSidebar());
    }
  }, [dispatch, sidebarOpen]);

  const closeMobileSidebar = (event) => {
    if (event.target.closest("a") && window.matchMedia("(max-width: 767px)").matches) {
      dispatch(toggleSidebar());
    }
  };

  // Job function tags only NARROW a staff/manager's access (see
  // Authmiddleware.js) — an untagged user is unaffected. Hiding a link the
  // backend would 403 on anyway keeps the nav honest about what's usable.
  const role = user?.role;
  const jobFunctions = user?.jobFunctions || [];
  const isNarrowed =
    !["admin", "manager", "super_admin"].includes(role) && jobFunctions.length > 0;
  const gates = {
    receiving: !isNarrowed || jobFunctions.includes("inbound") || jobFunctions.includes("quality"),
    fulfillment: !isNarrowed || jobFunctions.includes("outbound"),
  };

  const isVisible = (item) => {
    if (item.gate && !gates[item.gate]) return false;
    if (!item.gate && !item.roles.includes(role)) return false;
    if (item.perm && !hasPermission(...item.perm)) return false;
    return item.when ? item.when({ role, jobFunctions }) : true;
  };

  const resolveLabel = (label) => (typeof label === "function" ? label(role) : label);

  const entries = NAV.map((entry) => {
    if (!entry.kids) return isVisible(entry) ? { ...entry, label: resolveLabel(entry.label) } : null;
    const kids = entry.kids
      .filter(isVisible)
      .map((kid) => ({ ...kid, label: resolveLabel(kid.label) }));
    return kids.length ? { ...entry, kids } : null;
  }).filter(Boolean);

  const [unsyncedCount, setUnsyncedCount] = useState(0);

  const performLogout = async () => {
    try {
      await dispatch(logout()).unwrap();
      toast.success("Logout successfully");
      navigator("/login");
    } catch (error) {
      toast.error(error?.message || "Error in logout");
    }
  };

  // Unsent work is never wiped. The user either stays to sync, or signs out
  // knowingly: the entries stay on this device for the same user and business.
  const handleLogout = async () => {
    try {
      const entries = await getOfflineEntries(getOfflineScope(user));
      const waiting = entries.filter((entry) => !["synced", "discarded"].includes(entry.status));
      if (waiting.length) {
        setUnsyncedCount(waiting.length);
        return;
      }
    } catch {
      // If browser storage can't be read there is nothing we can warn about.
    }
    performLogout();
  };

  return (
    <>
      {sidebarOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => dispatch(toggleSidebar())}
          className="fixed inset-0 z-40 bg-slate-950/40 md:hidden"
        />
      )}
      <aside
        className={`erp-sidebar fixed inset-y-0 left-0 z-50 flex h-dvh max-h-dvh flex-col border border-souq-line bg-white shadow-xl transition-all duration-300 md:shadow-sm
        ${sidebarOpen ? "w-64 translate-x-0" : "w-14 -translate-x-full md:translate-x-0"}`}
      >
        <div className={`erp-brand flex shrink-0 items-center gap-2 border-b border-souq-line/70 py-2 ${sidebarOpen ? "min-h-[76px] justify-between px-2" : "min-h-[76px] justify-center !px-0"}`}>
          {sidebarOpen && (
            <div className="flex min-w-0 flex-col">
            <Link
              to="/"
              onClick={closeMobileSidebar}
              aria-label="InventorySouq, go to dashboard"
              className="flex min-w-0 items-center gap-0.5 rounded-xl pl-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink"
            >
              <img src={logoMark} alt="" width="38" height="37" className="block h-[37px] w-[38px] shrink-0" />
              <span className="whitespace-nowrap text-[19px] font-bold tracking-[-0.02em] text-souq-ink">
                Inventory<b className="bg-[linear-gradient(90deg,#02C7B0,#1998FD)] bg-clip-text font-bold text-transparent">Souq</b>
              </span>
            </Link>
            <a
              href="https://devsouq.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 block whitespace-nowrap pl-1 text-start text-[11px] font-medium text-souq-muted transition hover:text-souq-ink hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-primary"
            >
              Powered by DevSouq Technologies
            </a>
            </div>
          )}
          <button
            type="button"
            onClick={() => dispatch(toggleSidebar())}
            aria-label="Toggle sidebar"
            title={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
            className="group flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-souq-line bg-souq-subtle text-souq-ink-soft transition hover:border-transparent hover:bg-souq-ai hover:text-white hover:shadow-[0_4px_12px_rgba(25,152,253,0.25)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink active:scale-95"
          >
            {sidebarOpen ? (
              <ChevronsLeft size={16} strokeWidth={2} aria-hidden="true" className="transition-transform group-hover:-translate-x-0.5" />
            ) : (
              <ChevronsRight size={16} strokeWidth={2} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5" />
            )}
          </button>
        </div>

        <nav
          onClick={closeMobileSidebar}
          aria-label="Main navigation"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 pb-2 pt-3"
        >
          {/* AI entry point: 2px gradient ring, per design system. */}
          <NavLink
            to="/ai-insights-history"
            title={sidebarOpen ? undefined : "AI Insights"}
            aria-label="AI Insights"
            className="mb-2 block rounded-2xl bg-souq-ai p-[2px]"
          >
            <span
              className={`flex min-h-tap items-center gap-2.5 rounded-[14px] bg-white text-[14.5px] font-semibold text-souq-ink ${sidebarOpen ? "px-3.5" : "justify-center"
                }`}
            >
              <Sparkles size={20} strokeWidth={2} className="shrink-0 text-souq-violet" aria-hidden="true" />
              {sidebarOpen && "AI Insights"}
            </span>
          </NavLink>

          {entries.map((entry) => {
            if (!entry.kids) {
              return (
                <NavItem
                  key={entry.to}
                  to={entry.to}
                  end={entry.end}
                  icon={entry.icon}
                  label={entry.label}
                  sidebarOpen={sidebarOpen}
                />
              );
            }
            const hasActive = entry.kids.some((kid) => isKidActive(kid, location));
            const open = manualOpen[entry.key] ?? hasActive;
            return (
              <NavGroup
                key={entry.key}
                group={entry}
                sidebarOpen={sidebarOpen}
                open={open}
                location={location}
                onToggle={() => setManualOpen((prev) => ({ ...prev, [entry.key]: !open }))}
              />
            );
          })}
        </nav>
        <div className="w-full shrink-0 px-3.5 pb-4 pt-2">
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Logout"
            title={sidebarOpen ? undefined : "Logout"}
            className={`flex min-h-[48px] w-full items-center gap-3 rounded-2xl border-0 bg-white px-4 text-left text-[14.5px] font-medium text-[#EE4445] transition hover:bg-[#FFF5F5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EE4445] ${sidebarOpen ? "" : "justify-center px-0"}`}
          >
            <LogOut size={20} aria-hidden="true" />
            {sidebarOpen && <span>Logout</span>}
          </button>

        </div>
      </aside>
      <ConfirmModal
        open={unsyncedCount > 0}
        tone="primary"
        title={`You have ${unsyncedCount} unsynced ${unsyncedCount === 1 ? "entry" : "entries"}`}
        description="They are saved only on this device. Stay signed in so they can sync, or sign out and they will stay here until you sign in again."
        confirmText="Sign out, keep data"
        cancelText="Stay signed in"
        onCancel={() => setUnsyncedCount(0)}
        onConfirm={() => {
          setUnsyncedCount(0);
          performLogout();
        }}
      />
    </>
  );
}

export default Sidebar;
