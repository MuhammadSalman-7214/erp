import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Camera, Search } from "lucide-react";
import toast from "react-hot-toast";
import BarcodeScannerModal from "./BarcodeScannerModal";
import { lookupProductCodeByCode } from "../lib/barcodeApi";
import axiosInstance from "../lib/axios";

const MAX_PER_GROUP = 4;

// Each source hits the same search endpoint its own page uses. A source the
// user may not read simply answers 403 and is left out of the results.
const SOURCES = [
  {
    group: "Product",
    to: "/product",
    link: (id) => `/product?view=${id}`,
    request: (q) => axiosInstance.get("product/searchproduct", { params: { query: q } }),
    pick: (data) => (Array.isArray(data) ? data : []),
    map: (p) => ({
      id: p.id,
      title: p.name,
      detail: [p.productCodes?.[0]?.code, p.Category?.name].filter(Boolean).join(" · "),
    }),
  },
  {
    group: "Customer",
    to: "/customer",
    link: (id) => `/customer/${id}`,
    request: (q) => axiosInstance.get("customer/searchCustomer", { params: { query: q } }),
    pick: (data) => data?.customers || [],
    map: (c) => ({ id: c.id, title: c.name, detail: c.contactInfo?.phone || c.phone || "" }),
  },
  {
    group: "Vendor",
    to: "/supplier",
    link: (id) => `/supplier/${id}`,
    request: (q) => axiosInstance.get("supplier/searchSupplier", { params: { query: q } }),
    pick: (data) => data?.suppliers || [],
    map: (v) => ({ id: v.id, title: v.name, detail: v.contactInfo?.phone || v.phone || "" }),
  },
  {
    group: "Sale",
    to: "/sales",
    link: (id) => `/sales?view=${id}`,
    request: (q) => axiosInstance.get("sales/searchdata", { params: { query: q } }),
    pick: (data) => data?.sales || [],
    map: (s) => ({
      id: s.id,
      title: s.temporaryNumber || s.invoiceNumber || "Sale",
      detail: s.customerName || "",
    }),
  },
];

function GlobalSearch({ placeholder = "Search…" }) {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const boxRef = useRef(null);
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [groups, setGroups] = useState([]);
  const [scanning, setScanning] = useState(false);
  // Below the lg breakpoint the box is a button that opens a full-width bar.
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (mobileOpen) inputRef.current?.focus();
  }, [mobileOpen]);

  // Scan a barcode: jump straight to that product's detail panel.
  const handleScan = async (rawCode) => {
    const code = String(rawCode || "").trim();
    if (!code) return;
    try {
      const data = await lookupProductCodeByCode(code);
      if (data.match === "single") {
        setScanning(false);
        navigate(`/product?view=${data.product.id}`);
      } else if (data.match === "multiple") {
        toast.error(`"${code}" matches more than one product — search by name instead.`);
      }
    } catch (error) {
      toast.error(error?.response?.status === 404 ? `No product has the code "${code}".` : "Could not look that code up.");
    }
  };

  // ⌘K / Ctrl+K focuses the box from anywhere.
  useEffect(() => {
    const onKey = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const onDown = (event) => {
      if (boxRef.current && !boxRef.current.contains(event.target)) {
        setOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  useEffect(() => {
    const q = value.trim();
    if (q.length < 2) {
      setGroups([]);
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      const settled = await Promise.allSettled(SOURCES.map((s) => s.request(q)));
      if (cancelled) return;
      const next = settled
        .map((result, index) => {
          if (result.status !== "fulfilled") return null;
          const source = SOURCES[index];
          const rows = source
            .pick(result.value?.data)
            .slice(0, MAX_PER_GROUP)
            .map(source.map);
          return rows.length ? { group: source.group, to: source.to, link: source.link, rows } : null;
        })
        .filter(Boolean);
      setGroups(next);
      setLoading(false);
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value]);

  const go = (to) => {
    setOpen(false);
    setMobileOpen(false);
    setValue("");
    inputRef.current?.blur();
    navigate(to);
  };

  const showPanel = open && value.trim().length >= 2;

  return (
    <div ref={boxRef} className="relative shrink-0 lg:w-[340px] lg:max-w-[34vw]">
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        aria-label="Search"
        className="flex h-11 w-11 items-center justify-center rounded-xl border border-souq-line bg-souq-control text-souq-ink-soft hover:border-souq-blue lg:hidden"
      >
        <Search size={19} aria-hidden="true" />
      </button>
      <label
        className={`min-h-[44px] items-center gap-2.5 rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9] lg:flex ${
          mobileOpen ? "max-lg:fixed max-lg:inset-x-3 max-lg:top-3 max-lg:z-[55] max-lg:flex max-lg:border max-lg:border-souq-line max-lg:bg-white max-lg:shadow-lg" : "hidden"
        }`}
      >
        <Search size={17} className="shrink-0 text-souq-muted" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              e.currentTarget.blur();
            }
          }}
          placeholder={placeholder}
          autoComplete="off"
          aria-label="Global search"
          className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0"
        />
        <button
          type="button"
          onClick={() => setScanning(true)}
          aria-label="Scan a barcode to find a product"
          title="Scan to find a product"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-souq-muted hover:bg-white hover:text-souq-ink"
        >
          <Camera size={17} aria-hidden="true" />
        </button>
        <span className="hidden items-center gap-1 xl:flex" aria-hidden="true">
          <kbd className="rounded-md border border-souq-line bg-white px-1.5 text-[11px] text-souq-muted">⌘</kbd>
          <kbd className="rounded-md border border-souq-line bg-white px-1.5 text-[11px] text-souq-muted">K</kbd>
        </span>
      </label>

      {showPanel && (
        <div className="absolute left-0 right-0 top-full z-50 mt-2 max-lg:fixed max-lg:inset-x-3 max-lg:top-[68px] max-lg:mt-0 max-h-[60vh] overflow-y-auto rounded-2xl border border-souq-line bg-white p-1.5 shadow-[0_16px_40px_rgba(28,48,62,0.16)]">
          {groups.length === 0 ? (
            <p className="px-3 py-4 text-center text-[13px] text-souq-muted">
              {loading ? "Searching…" : "Nothing found."}
            </p>
          ) : (
            groups.map((g) => (
              <div key={g.group} className="py-1">
                <div className="px-3 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-souq-muted">{g.group}</div>
                {g.rows.map((row) => (
                  <button
                    key={g.group + row.id}
                    type="button"
                    onClick={() => go(g.link ? g.link(row.id) : g.to)}
                    className="flex min-h-[44px] w-full flex-col items-start justify-center rounded-xl px-3 text-left hover:bg-souq-control"
                  >
                    <span className="text-sm font-semibold text-souq-ink">{row.title}</span>
                    {row.detail && <span className="text-xs text-souq-muted">{row.detail}</span>}
                  </button>
                ))}
              </div>
            ))
          )}
        </div>
      )}
      <BarcodeScannerModal
        open={scanning}
        onClose={() => setScanning(false)}
        onDetected={handleScan}
        title="Scan to find a product"
        helperText="Scan a product barcode, or type the code below."
        manualPlaceholder="Type product code"
      />
    </div>
  );
}

export default GlobalSearch;
