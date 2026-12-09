import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Pencil } from "lucide-react";
import axiosInstance from "../lib/axios";
import DrawerPanel from "./DrawerPanel";

const num = (v) => Number(v || 0).toLocaleString();

const SectionTitle = ({ children }) => (
  <h3 className="souq-overline mb-2 flex items-center gap-3 after:h-px after:flex-1 after:bg-souq-teal/30">{children}</h3>
);

// Warehouse detail panel: status, manager, team, areas and stock held.
function WarehouseDetailDrawer({ warehouseId, open, onClose, onEdit, onSeeTeam }) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !warehouseId) {
      setDetail(null);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    axiosInstance
      .get(`warehouse/${warehouseId}/detail`)
      .then(({ data }) => !cancelled && setDetail(data.detail))
      .catch((error) => {
        if (cancelled) return;
        toast.error(error?.response?.data?.message || "Could not load the warehouse");
        setDetail(null);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, warehouseId]);

  const wh = detail?.warehouse;

  return (
    <DrawerPanel
      open={open}
      title={wh?.name || "Warehouse"}
      subtitle={wh ? [wh.code, wh.city].filter(Boolean).join(" · ") : undefined}
      onClose={onClose}
      showMinimize={false}
      widthClass="w-full sm:w-[480px]"
      bodyClassName="flex flex-col"
    >
      <div className="flex-1 overflow-y-auto p-6">
        {loading && !detail ? (
          <p className="py-10 text-center text-sm text-souq-muted">Loading…</p>
        ) : !detail ? (
          <p className="py-10 text-center text-sm text-souq-muted">No details available.</p>
        ) : (
          <div className="space-y-6">
            <dl className="grid grid-cols-[110px_1fr] items-center gap-y-3 text-[13.5px]">
              <dt className="text-souq-muted">Status</dt>
              <dd>
                <span className={`souq-pill ${wh.isActive ? "souq-pill-green" : "souq-pill-gray"}`}>{wh.isActive ? "Active" : "Inactive"}</span>
              </dd>
              {wh.address && (
                <>
                  <dt className="text-souq-muted">Address</dt>
                  <dd className="font-medium">{wh.address}</dd>
                </>
              )}
              <dt className="text-souq-muted">Manager</dt>
              <dd className="font-medium">{wh.managerName || "—"}</dd>
              <dt className="text-souq-muted">Team</dt>
              <dd className="font-medium">{detail.team.length} {detail.team.length === 1 ? "person" : "people"}</dd>
              <dt className="text-souq-muted">Stock value</dt>
              <dd className="font-medium tabular-nums">Rs {num(Math.round(detail.stockValue))}</dd>
            </dl>

            <section>
              <SectionTitle>Areas</SectionTitle>
              {detail.areas.length === 0 ? (
                <p className="text-[13.5px] text-souq-muted">No areas yet.</p>
              ) : (
                <ul>
                  {detail.areas.map((area) => (
                    <li key={area.id} className="border-b border-souq-divider py-2.5 text-[13.5px] last:border-b-0">{area.name}</li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <SectionTitle>Team</SectionTitle>
              {detail.team.length === 0 ? (
                <p className="text-[13.5px] text-souq-muted">No one has access yet.</p>
              ) : (
                <ul>
                  {detail.team.map((member) => (
                    <li key={member.id} className="flex items-center justify-between gap-3 border-b border-souq-divider py-2.5 text-[13.5px] last:border-b-0">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-semibold">{member.name}</span>
                        <span className={`souq-pill ${member.isManager ? "souq-pill-blue" : "souq-pill-gray"}`}>{member.isManager ? "Manager" : "Staff"}</span>
                      </span>
                      <span className="truncate text-souq-muted">{member.email}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <SectionTitle>Stock</SectionTitle>
              {detail.stock.length === 0 ? (
                <p className="text-[13.5px] text-souq-muted">Nothing in stock.</p>
              ) : (
                <ul>
                  {detail.stock.map((row) => (
                    <li key={row.productId} className="flex items-center justify-between gap-3 border-b border-souq-divider py-2.5 text-[13.5px] last:border-b-0">
                      <span className="truncate">{row.name}</span>
                      <b className="font-semibold tabular-nums">{num(row.units)}</b>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="flex flex-wrap gap-2.5">
              {onEdit && (
                <button type="button" onClick={() => onEdit(wh)} className="flex min-h-[46px] items-center gap-2 rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">
                  <Pencil size={16} aria-hidden="true" /> Edit
                </button>
              )}
              {onSeeTeam && (
                <button type="button" onClick={onSeeTeam} className="min-h-[46px] rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">
                  See team
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="border-t border-souq-divider px-6 py-4">
        <button type="button" onClick={onClose} className="min-h-[48px] w-full rounded-xl border border-souq-line bg-white text-sm font-semibold text-souq-ink hover:bg-souq-control">
          Close
        </button>
      </div>
    </DrawerPanel>
  );
}

export default WarehouseDetailDrawer;
