import DrawerPanel from "./DrawerPanel";
import FormattedTime from "../lib/FormattedTime";

const SOURCES = {
  sale: "Sale",
  order: "Purchase order",
  purchase: "Purchase order",
  receipt: "Goods receipt",
  goods_receipt: "Goods receipt",
  transfer: "Stock transfer",
  fulfillment: "Fulfillment",
  adjustment: "Adjustment",
};
const sourceLabel = (model) => (model ? SOURCES[String(model).toLowerCase()] || String(model) : "Added by hand");

// One stock movement: what moved, how much, when, and what caused it.
function StockTransactionRecordDrawer({ record, open, onClose }) {
  const kind = String(record?.type || "").trim().toLowerCase();
  const isIn = kind === "stock-in";
  const isOut = kind === "stock-out";
  const quantity = Number(record?.quantity || 0);
  const party = isOut
    ? record?.customer?.name || record?.vendor?.name || record?.supplier?.name
    : record?.vendor?.name || record?.supplier?.name || record?.customer?.name;
  const partyLabel = isOut ? "Customer" : "Vendor";

  const rows = record
    ? [
        ["Product", record.product?.name],
        ["Company / brand", record.product?.company || record.product?.brand],
        ["Product code", record.productCode?.code],
        ["Variant", record.productCode?.variantName],
        [partyLabel, party],
        ["Source", sourceLabel(record.sourceModel)],
        ["Source no.", record.sourceId ? `#${record.sourceId}` : ""],
      ]
    : [];

  return (
    <DrawerPanel
      open={open}
      title={record ? `Stock record #${record.id}` : "Stock record"}
      subtitle="Stock transaction"
      onClose={onClose}
      showMinimize={false}
      bodyClassName="flex flex-col"
    >
      {record && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-[13.5px]">
            <div className="flex items-center justify-between rounded-2xl bg-souq-subtle p-4">
              <div>
                <span className={`souq-pill ${isIn ? "souq-pill-green" : isOut ? "souq-pill-amber" : "souq-pill-gray"}`}>{record.type || "-"}</span>
                <p className="mt-2 text-souq-muted">
                  <FormattedTime timestamp={record.transactionDate} />
                </p>
              </div>
              <p className={`text-3xl font-semibold tabular-nums ${isIn ? "text-[#0E8A6B]" : isOut ? "text-[#C0243B]" : "text-souq-ink"}`}>
                {isIn ? "+" : isOut ? "−" : ""}
                {quantity.toLocaleString()}
              </p>
            </div>

            <dl className="space-y-3">
              {rows.map(([label, value]) =>
                value ? (
                  <div key={label} className="grid grid-cols-[130px_1fr] gap-3">
                    <dt className="text-souq-muted">{label}</dt>
                    <dd className="break-words font-medium text-souq-ink">{value}</dd>
                  </div>
                ) : null,
              )}
            </dl>
          </div>
          <div className="border-t border-souq-divider px-6 py-4">
            <button type="button" onClick={onClose} className="min-h-[48px] w-full rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">
              Close
            </button>
          </div>
        </div>
      )}
    </DrawerPanel>
  );
}

export default StockTransactionRecordDrawer;
