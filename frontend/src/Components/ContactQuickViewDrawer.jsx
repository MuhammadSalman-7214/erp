import { Mail, MapPin, Phone } from "lucide-react";
import DrawerPanel from "./DrawerPanel";

const money = (n) => `Rs ${Number(n || 0).toLocaleString()}`;

function Tile({ label, value, tone, valueClass = "" }) {
  return (
    <div className={`rounded-2xl px-4 py-3 ${tone}`}>
      <div className="text-[11.5px] font-semibold text-souq-ink-soft">{label}</div>
      <div className={`mt-0.5 text-lg font-bold tabular-nums text-souq-ink ${valueClass}`}>{value}</div>
    </div>
  );
}

// Quick look at a customer or vendor: contact details and the money position
// the list already holds. The full ledger stays on the detail page.
function ContactQuickViewDrawer({ kind, contact, summary, open, onClose, onOpenFull, onPay, payLabel }) {
  const isCustomer = kind === "customer";
  const code = contact?.customerCode || contact?.vendorCode;
  const info = contact?.contactInfo || {};
  const total = Number(summary?.totalAmount || 0);
  const paid = Number(summary?.paidAmount || 0);
  const remaining = Number(summary?.remainingAmount || 0);

  const detail = (Icon, value) =>
    value ? (
      <li className="flex items-start gap-3 px-4 py-3 text-[13.5px]">
        <Icon size={17} className="mt-0.5 shrink-0 text-souq-muted" aria-hidden="true" />
        <span className="min-w-0 break-words text-souq-ink">{value}</span>
      </li>
    ) : null;

  const hasDetails = Boolean(info.phone || info.address || contact?.email);

  return (
    <DrawerPanel
      open={open}
      title={contact?.name || (isCustomer ? "Customer" : "Vendor")}
      subtitle={code}
      onClose={onClose}
      showMinimize={false}
      widthClass="w-full sm:w-[440px]"
    >
      <div className="flex-1 space-y-6 overflow-y-auto p-6">
        <div className="grid grid-cols-3 gap-3">
          <Tile label={isCustomer ? "Total sales" : "Total owed"} value={money(total)} tone="bg-souq-blue-wash" />
          <Tile label={isCustomer ? "Collected" : "Paid"} value={money(paid)} tone="bg-souq-teal-wash" />
          <Tile
            label="Remaining"
            value={money(remaining)}
            tone="bg-souq-orange-wash"
            valueClass={remaining > 0 ? "text-[#C0243B]" : ""}
          />
        </div>

        <section>
          <h3 className="souq-overline mb-2">Contact</h3>
          {hasDetails ? (
            <ul className="divide-y divide-souq-divider rounded-2xl border border-souq-line">
              {detail(Phone, info.phone)}
              {detail(Mail, contact?.email)}
              {detail(MapPin, info.address)}
            </ul>
          ) : (
            <p className="rounded-2xl border border-souq-line px-4 py-3 text-sm text-souq-muted">No contact details saved.</p>
          )}
        </section>
      </div>

      <div className="flex gap-3 border-t border-souq-divider p-4">
        <button type="button" onClick={onOpenFull} className="min-h-[48px] flex-1 rounded-xl border border-souq-line bg-white text-sm font-semibold text-souq-ink hover:bg-souq-control">
          Open full ledger
        </button>
        {onPay && (
          <button type="button" onClick={onPay} className="min-h-[48px] flex-1 rounded-xl bg-souq-primary text-sm font-semibold text-souq-on-brand hover:brightness-95">
            {payLabel}
          </button>
        )}
      </div>
    </DrawerPanel>
  );
}

export default ContactQuickViewDrawer;
