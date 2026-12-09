import { useDispatch, useSelector } from "react-redux";
import { useLocation } from "react-router-dom";
import { ArrowLeft, Menu } from "lucide-react";
import { toggleSidebar } from "../features/sidebarSlice";
import OfflineStatusBadge from "./OfflineStatusBadge";
import GlobalSearch from "./GlobalSearch";
import ActivityBell from "./ActivityBell";
import { usePageHeaderValue } from "../lib/pageHeader";

function TopNavbar() {
  const { user } = useSelector((state) => state.auth);
  const location = useLocation();
  const dispatch = useDispatch();
  const formHeader = usePageHeaderValue();

  const pages = {
    "/": {
      title: "Dashboard",
      subtitle:
        "Monitor business performance, inventory insights, and recent activities.",
    },

    "/warehouse/receiving": {
      title: "Receiving",
      subtitle: "Receive purchase orders into a warehouse, scan items and put stock away.",
    },

    "/warehouse/fulfillment": {
      title: "Fulfillment",
      subtitle: "Reserve, pick and dispatch pending sales from a warehouse.",
    },

    "/Userstatus": {
      title: "Users",
      subtitle: "Manage your team, their roles, job functions and reporting lines.",
    },

    "/warehouse/transfers": {
      title: "Transfers",
      subtitle: "Move stock from one warehouse to another.",
    },

    "/warehouse/staff": {
      title: "Staff",
      subtitle: "Managers and staff of your warehouses and where they work.",
    },

    "/warehouses": {
      title: "Warehouses",
      subtitle: "Manage warehouses, their locations and who can work in them.",
    },

    "/product": {
      title: "Products",
      subtitle:
        "Create, organize, and maintain your product catalog and inventory details.",
    },

    "/order": {
      title: "Purchase Orders",
      subtitle: "Track supplier purchases, incoming stock, and order status.",
    },

    "/sales": {
      title: "Sales",
      subtitle:
        "Record sales transactions, monitor revenue, and manage customer orders.",
    },

    "/invoices": {
      title: "Invoices",
      subtitle:
        "Generate, review, and manage customer invoices and billing records.",
    },

    "/payments": {
      title: "Payments",
      subtitle:
        "Track incoming and outgoing payments to maintain accurate financial records.",
    },

    "/stock-transaction": {
      title: "Stock Transactions",
      subtitle:
        "Monitor inventory movements, stock adjustments, and transfer history.",
    },

    "/supplier": {
      title: "Vendors",
      subtitle:
        "Manage supplier information, purchase history, and business relationships.",
    },

    "/customer": {
      title: "Customers",
      subtitle:
        "Maintain customer profiles, purchase history, and account information.",
    },

    "/category": {
      title: "Categories",
      subtitle:
        "Organize products into structured categories for efficient inventory management.",
    },

    "/ai-insights-history": {
      title: "AI Insights History",
      subtitle:
        "Review past AI-generated business insights, sales trends, and strategic recommendations.",
    },

    "/setting": {
      title: "Settings",
      subtitle: "Organize profile and system configurations.",
    },
  };

  const current = pages[location.pathname] || pages[location.pathname.slice(0, location.pathname.lastIndexOf("/")) || "/"] || {
    title: "Dashboard",
    subtitle: "Welcome back",
  };

  const roleLabel = user?.role
    ? String(user.role).charAt(0).toUpperCase() + String(user.role).slice(1)
    : "";
  const title = formHeader?.title || current.title;

  return (
    <nav className="erp-topbar flex h-[76px] min-w-0 items-center justify-between gap-3 border border-slate-200 bg-white px-4 shadow-sm sm:px-6">
      {/* LEFT: back button + title while a create/edit form is open */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          aria-label="Toggle navigation menu"
          onClick={() => dispatch(toggleSidebar())}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 md:hidden"
        >
          <Menu size={21} />
        </button>
        {formHeader && (
          <button
            type="button"
            onClick={formHeader.onBack}
            aria-label="Back"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-souq-line bg-souq-control text-souq-ink-soft hover:border-souq-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink"
          >
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
        )}
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold tracking-tight text-slate-900 sm:text-xl">{title}</h1>
          {formHeader?.subtitle && (
            <p className="hidden max-w-[60vw] truncate text-xs text-slate-500 sm:block">{formHeader.subtitle}</p>
          )}
        </div>
      </div>

      {/* RIGHT: search (lists only), bell, profile */}
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        {!formHeader && <GlobalSearch placeholder={"Search " + title.toLowerCase() + "…"} />}
        <OfflineStatusBadge />
        <ActivityBell />
        <div className="hidden text-right md:block">
          <p className="text-sm font-semibold leading-4 text-slate-800">{user?.name || "Guest"}</p>
          <p className="text-xs text-slate-500">{roleLabel}</p>
        </div>

        {user?.ProfilePic ? (
          <img src={user.ProfilePic} alt="" className="h-11 w-11 rounded-full border border-souq-line object-cover" />
        ) : (
          <div className="flex h-11 w-11 items-center justify-center rounded-full border border-emerald-300 bg-gradient-to-br from-emerald-100 to-cyan-100 text-lg font-semibold text-emerald-800">
            {user?.name?.charAt(0)?.toUpperCase() || "G"}
          </div>
        )}
      </div>
    </nav>
  );
}

export default TopNavbar;
