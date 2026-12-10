import React, { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import { AlertTriangle, ArrowLeft, Camera, Check, Download } from "lucide-react";
import { downloadGoodsReceiptPdf } from "../lib/goodsReceiptPdf";
import { useCompanyBranding } from "../hooks/useCompanyBranding";
import Button from "../UI/Button";
import BarcodeScannerModal from "../Components/BarcodeScannerModal";
import { fetchLocations } from "../features/warehouseSlice";
import {
  fetchReceiptById,
  updateReceiptLine,
  completeReceipt,
  clearActiveReceipt,
} from "../features/receivingSlice";

const CONDITIONS = [
  { value: "ACCEPTED", label: "Accepted", activeClass: "border-[#167A47] bg-[#E1F6EA] text-[#167A47]" },
  { value: "DAMAGED", label: "Damaged", activeClass: "border-[#B45309] bg-[#FDF1E4] text-[#B45309]" },
  { value: "REJECTED", label: "Rejected", activeClass: "border-[#C0243B] bg-[#FDECEE] text-[#C0243B]" },
  { value: "QUARANTINE", label: "Quarantine", activeClass: "border-[#7E22CE] bg-[#F0E8FD] text-[#7E22CE]" },
];

const RCV_LABEL = "mb-1.5 block text-[13px] font-medium text-souq-ink";
const RCV_FIELD =
  "min-h-[48px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]";

const emptyForm = {
  receivedQty: "",
  batchNo: "",
  expiryDate: "",
  condition: "ACCEPTED",
  locationId: "",
};

const ReceiptDetailPage = () => {
  const { id } = useParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const companyBranding = useCompanyBranding();
  const { activeReceipt, activeLines, isLoadingReceipt, isSubmittingLine, isCompleting } =
    useSelector((state) => state.receiving);
  const { locations } = useSelector((state) => state.warehouse);

  const [processingLineId, setProcessingLineId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [scannerOpenFor, setScannerOpenFor] = useState(null); // "product" | "location"
  const [scanMismatch, setScanMismatch] = useState("");
  // Code that was scanned/typed and matched the open line. Sent to the server,
  // which re-verifies it; the Confirm button stays disabled until it's set.
  const [verifiedCode, setVerifiedCode] = useState("");
  const [typedCode, setTypedCode] = useState("");
  // Barcode already verified for this receipt, by product code id. An item is
  // only scanned once: the remainder of a split line (accepted, then damaged,
  // etc.) reuses it. The server still re-checks the code on every request.
  const verifiedStorageKey = `rcv-verified-${id}`;
  const [verifiedByCode, setVerifiedByCode] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(`rcv-verified-${id}`) || "{}") || {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(verifiedStorageKey, JSON.stringify(verifiedByCode));
    } catch {
      /* storage unavailable: verification just won't survive a reload */
    }
  }, [verifiedByCode, verifiedStorageKey]);
  // Set when the server refuses to complete because lines are unprocessed.
  const [pendingPartial, setPendingPartial] = useState(null);

  useEffect(() => {
    dispatch(fetchReceiptById(id));
    return () => dispatch(clearActiveReceipt());
  }, [dispatch, id]);

  useEffect(() => {
    if (activeReceipt?.warehouse_id) {
      dispatch(fetchLocations(activeReceipt.warehouse_id));
    }
  }, [dispatch, activeReceipt?.warehouse_id]);

  const pendingLines = useMemo(
    () => activeLines.filter((line) => line.condition_status === "PENDING"),
    [activeLines],
  );
  const processedLines = useMemo(
    () => activeLines.filter((line) => line.condition_status !== "PENDING"),
    [activeLines],
  );
  const isCompleted = activeReceipt?.status === "COMPLETED";

  const openLine = (line) => {
    setProcessingLineId(line.id);
    setForm({ ...emptyForm, receivedQty: String(line.expected_qty) });
    setScanMismatch("");
    const known = verifiedByCode[String(line.product_code_id)] || "";
    setVerifiedCode(known);
    setTypedCode(known);
  };

  // The form is always open on the first item that still needs recording, so
  // there is no extra click to start. After a confirm the line is processed
  // (or split), and the form moves on to what is left.
  useEffect(() => {
    if (isCompleted || !pendingLines.length) return;
    if (pendingLines.some((l) => l.id === processingLineId)) return;
    openLine(pendingLines[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingLines, processingLineId, isCompleted]);

  // How much of this item (all its rows on the receipt) is recorded so far.
  const progressFor = (line) => {
    const rows = activeLines.filter((l) =>
      line.order_item_id ? l.order_item_id === line.order_item_id : l.product_code_id === line.product_code_id,
    );
    const total = rows.reduce((sum, l) => sum + Number(l.expected_qty || 0), 0);
    const left = rows
      .filter((l) => l.condition_status === "PENDING")
      .reduce((sum, l) => sum + Number(l.expected_qty || 0), 0);
    return { total, left, recorded: Math.round((total - left) * 100) / 100 };
  };

  const submitLine = async (extra = {}) => {
    const line = activeLines.find((l) => l.id === processingLineId);
    if (!line) return;

    const qty = Number(form.receivedQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      toast.error("Enter a valid received quantity");
      return;
    }
    if (qty > Number(line.expected_qty)) {
      toast.error(`Only ${Number(line.expected_qty)} left to receive on this item. You entered ${qty}.`);
      return;
    }
    if (!verifiedCode) {
      toast.error("Scan or type the product barcode to verify this item first");
      return;
    }
    if (form.condition === "ACCEPTED" && locations.length > 0 && !form.locationId) {
      toast.error("Pick a putaway bin to accept this stock");
      return;
    }

    const result = await dispatch(
      updateReceiptLine({
        receiptId: id,
        lineId: line.id,
        receivedQty: qty,
        batchNo: form.batchNo || undefined,
        expiryDate: form.expiryDate || undefined,
        condition: form.condition,
        locationId: form.locationId ? Number(form.locationId) : undefined,
        scannedCode: verifiedCode,
        ...extra,
      }),
    );

    if (updateReceiptLine.fulfilled.match(result)) {
      toast.success(`${line.productName} marked ${form.condition.toLowerCase()}`);
      setVerifiedCode("");
    } else {
      toast.error(result.payload?.message || "Could not update this line");
    }
  };

  const handleProductScan = (code) => {
    setScannerOpenFor(null);
    setTypedCode(String(code || "").trim());
    const line = activeLines.find((l) => l.id === processingLineId);
    if (!line) return;
    if (String(code).trim().toUpperCase() === String(line.productCodeValue).toUpperCase()) {
      setScanMismatch("");
      setVerifiedCode(String(code).trim());
      setVerifiedByCode((prev) => ({ ...prev, [String(line.product_code_id)]: String(code).trim() }));
      toast.success("Barcode matches this line");
    } else {
      setVerifiedCode("");
      setScanMismatch(
        `Scanned "${code}" does not match this line's code (${line.productCodeValue}).`,
      );
    }
  };

  const handleLocationScan = (code) => {
    setScannerOpenFor(null);
    const scanned = String(code).trim().toUpperCase();
    const match = locations.find(
      (loc) =>
        loc.code.toUpperCase() === scanned ||
        (loc.barcode && String(loc.barcode).toUpperCase() === scanned),
    );
    if (match) {
      setForm((f) => ({ ...f, locationId: String(match.id) }));
      toast.success(`Bin set to ${match.name}`);
    } else {
      toast.error(`No bin found for code "${code}"`);
    }
  };

  const handleComplete = async (allowPartial = false) => {
    const result = await dispatch(completeReceipt({ id, allowPartial }));
    if (completeReceipt.fulfilled.match(result)) {
      setPendingPartial(null);
      toast.success("Goods receipt completed - bill downloaded");
      // The completed receipt (with its final line statuses) is the bill.
      downloadGoodsReceiptPdf({
        receipt: result.payload.receipt,
        lines: result.payload.lines || [],
        company: companyBranding,
      });
    } else if (result.payload?.pendingLines) {
      // Don't silently drop unprocessed lines — ask the operator.
      setPendingPartial({ count: result.payload.pendingLines });
    } else {
      toast.error(result.payload?.message || "Could not complete receipt");
    }
  };

  if (isLoadingReceipt || !activeReceipt) {
    return (
      <div className="flex min-h-[92vh] items-center justify-center bg-souq-page text-souq-muted">
        Loading receipt…
      </div>
    );
  }

  const receiptPill = isCompleted
    ? { label: "Completed", cls: "souq-pill-green" }
    : { label: "In progress", cls: "souq-pill-amber" };

  return (
    <div className="mx-auto flex min-h-[92vh] max-w-[980px] flex-col gap-[15px] bg-souq-page p-4 sm:p-5">
      <header className="souq-card flex items-center gap-3.5 !px-4 !py-3">
        <button
          type="button"
          onClick={() => navigate("/warehouse/receiving")}
          aria-label="Back to receiving"
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-souq-line bg-white text-souq-ink-soft hover:border-souq-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink"
        >
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-semibold leading-7 tracking-[-0.02em] text-souq-ink">{activeReceipt.receipt_no}</h1>
          <p className="text-[13px] text-souq-muted">Order PO-{activeReceipt.order_id}</p>
        </div>
        <span className={`souq-pill ${receiptPill.cls}`}>{receiptPill.label}</span>
        {isCompleted && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => downloadGoodsReceiptPdf({ receipt: activeReceipt, lines: activeLines, company: companyBranding })}
          >
            <Download size={16} aria-hidden="true" /> Download bill
          </Button>
        )}
      </header>

      {pendingLines.length > 0 && (
        <section className="souq-card" aria-label="Items to process">
          <div className="-mx-[22px] -mt-0.5 mb-[6px] border-b border-souq-divider px-[22px] pb-3.5">
            <h2 className="text-base font-semibold leading-[22px]">Items</h2>
            <p className="mt-[3px] text-[12.5px] text-souq-muted">Scan the barcode once, then record each condition. The form stays open until the whole quantity is recorded</p>
          </div>
          <ul>
            {pendingLines.map((line) => {
              const open = processingLineId === line.id;
              return (
                <li key={line.id} className="border-b border-souq-divider last:border-b-0">
                  <button
                    type="button"
                    aria-expanded={open}
                    className="-mx-[22px] flex min-h-[64px] w-[calc(100%+44px)] items-center justify-between gap-3 px-[22px] py-3 text-left hover:bg-souq-hover focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-souq-blue-ink"
                    onClick={() => { if (!open) openLine(line); }}
                  >
                    <span className="min-w-0">
                      <span className="souq-code">{line.productCodeValue}</span>
                      <span className="mt-1 block text-[14px] font-semibold text-souq-ink">{line.productName}</span>
                    </span>
                    <span className="flex items-center gap-3">
                      {(() => {
                        const p = progressFor(line);
                        return (
                          <span className="text-[12.5px] text-souq-muted">
                            {p.recorded > 0 ? (
                              <>Recorded <b className="font-semibold text-souq-ink">{p.recorded}</b> of {p.total} · </>
                            ) : (
                              <>Expected </>
                            )}
                            <b className="font-semibold text-souq-ink">{p.recorded > 0 ? p.left : line.expected_qty}</b>
                            {p.recorded > 0 ? " left" : ""}
                          </span>
                        );
                      })()}
                      <span className="souq-pill souq-pill-gray">Pending</span>
                    </span>
                  </button>

                  {open && (
                    <div className="mb-4 space-y-4 rounded-2xl bg-souq-subtle p-4">
                      <div>
                        <label htmlFor="rcv-qty" className={RCV_LABEL}>Received quantity</label>
                        <input id="rcv-qty" type="number" min="0" className={RCV_FIELD} value={form.receivedQty} onChange={(e) => setForm((f) => ({ ...f, receivedQty: e.target.value }))} />
                        <p className="mt-1.5 text-[12px] text-souq-muted">
                          Got a mix? Enter only the quantity for this condition. The rest stays pending so you can record it as accepted, damaged, rejected or quarantine. Nothing is final until you complete the receipt.
                        </p>
                      </div>

                      <div>
                        <label htmlFor="rcv-code" className={RCV_LABEL}>Product barcode <span className="text-[#EE4445]">*</span></label>
                        <div className="flex items-stretch gap-2">
                          <input
                            id="rcv-code"
                            className={RCV_FIELD}
                            value={typedCode}
                            placeholder={`Type or scan ${line.productCodeValue}`}
                            autoComplete="off"
                            onChange={(e) => {
                              setTypedCode(e.target.value);
                              setVerifiedCode("");
                              setScanMismatch("");
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleProductScan(typedCode);
                              }
                            }}
                          />
                          <button type="button" onClick={() => handleProductScan(typedCode)} disabled={!typedCode.trim()} className="min-h-[48px] shrink-0 rounded-xl border border-souq-line bg-white px-4 text-sm font-semibold text-souq-ink hover:border-souq-blue disabled:opacity-50">
                            Verify
                          </button>
                          <button type="button" onClick={() => setScannerOpenFor("product")} aria-label="Scan product barcode" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-souq-line bg-white text-souq-ink hover:border-souq-blue">
                            <Camera size={18} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      <p className={`text-[12.5px] ${verifiedCode ? "font-semibold text-[#167A47]" : "text-souq-muted"}`}>
                        {verifiedCode ? `Item verified (${verifiedCode})` : "Type the barcode and press Verify, or use the camera. Confirm stays disabled until it matches."}
                      </p>
                      {scanMismatch && (
                        <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#B45309]">
                          <AlertTriangle size={14} aria-hidden="true" /> {scanMismatch}
                        </p>
                      )}

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="rcv-batch" className={RCV_LABEL}>Batch/lot # <span className="font-normal text-souq-muted">(optional)</span></label>
                          <input id="rcv-batch" className={RCV_FIELD} value={form.batchNo} onChange={(e) => setForm((f) => ({ ...f, batchNo: e.target.value }))} />
                        </div>
                        <div>
                          <label htmlFor="rcv-exp" className={RCV_LABEL}>Expiry date <span className="font-normal text-souq-muted">(optional)</span></label>
                          <input id="rcv-exp" type="date" className={RCV_FIELD} value={form.expiryDate} onChange={(e) => setForm((f) => ({ ...f, expiryDate: e.target.value }))} />
                        </div>
                      </div>

                      <div>
                        <p className={RCV_LABEL}>Condition</p>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Condition">
                          {CONDITIONS.map((c) => {
                            const active = form.condition === c.value;
                            return (
                              <button
                                key={c.value}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() => setForm((f) => ({ ...f, condition: c.value }))}
                                className={`min-h-[48px] rounded-xl border text-sm font-semibold transition ${active ? c.activeClass : "border-souq-line bg-white text-souq-ink-soft hover:border-souq-blue"}`}
                              >
                                {c.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {form.condition === "ACCEPTED" && (
                        <div className="flex items-end gap-2">
                          <div className="flex-1">
                            <label htmlFor="rcv-bin" className={RCV_LABEL}>Putaway bin{locations.length === 0 && <span className="font-normal text-souq-muted"> (none set up, not needed)</span>}</label>
                            <select id="rcv-bin" className={RCV_FIELD} value={form.locationId} onChange={(e) => setForm((f) => ({ ...f, locationId: e.target.value }))}>
                              <option value="">{locations.length === 0 ? "No bins in this warehouse" : "Select a bin…"}</option>
                              {locations.map((loc) => (
                                <option key={loc.id} value={loc.id}>{loc.code} — {loc.name}</option>
                              ))}
                            </select>
                          </div>
                          <button type="button" onClick={() => setScannerOpenFor("location")} aria-label="Scan bin barcode" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-souq-line bg-white text-souq-ink hover:border-souq-blue">
                            <Camera size={18} aria-hidden="true" />
                          </button>
                        </div>
                      )}

                      <Button className="w-full" size="lg" onClick={() => submitLine()} loading={isSubmittingLine} disabled={!verifiedCode}>
                          <Check size={18} aria-hidden="true" /> Confirm
                        </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {processedLines.length > 0 && (
        <section className="souq-card" aria-label="Processed items">
          <div className="-mx-[22px] -mt-0.5 mb-[6px] border-b border-souq-divider px-[22px] pb-3.5">
            <h2 className="text-base font-semibold leading-[22px]">Processed</h2>
            <p className="mt-[3px] text-[12.5px] text-souq-muted">{processedLines.length} items recorded</p>
          </div>
          <ul>
            {processedLines.map((line) => {
              const status = String(line.condition_status);
              const cls = status === "ACCEPTED" ? "souq-pill-green" : status === "DAMAGED" ? "souq-pill-orange" : status === "REJECTED" ? "souq-pill-red" : "souq-pill-purple";
              return (
                <li key={line.id} className="flex items-center justify-between gap-3 border-b border-souq-divider py-3 last:border-b-0">
                  <span className="min-w-0">
                    <span className="block text-[14px] font-semibold text-souq-ink">{line.productName}</span>
                    <span className="block text-[12.5px] text-souq-muted">
                      Qty {line.received_qty}
                      {line.locationCode ? ` · bin ${line.locationCode}` : ""}
                    </span>
                  </span>
                  <span className={`souq-pill ${cls}`}>{status.replace("_", " ").toLowerCase().replace(/^./, (c) => c.toUpperCase())}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {!isCompleted && (
        <div className="souq-card flex flex-wrap items-center justify-end gap-3 !px-[22px] !py-3.5">
          {pendingPartial ? (
            <div className="w-full space-y-2 rounded-xl border border-[#F0D58A] bg-[#FBF1D9] p-3 text-sm text-[#8A5A00]" role="alert">
              <p>
                {pendingPartial.count} line{pendingPartial.count === 1 ? "" : "s"} not processed yet. Complete anyway and record{" "}
                {pendingPartial.count === 1 ? "it" : "them"} as not received?
              </p>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => handleComplete(true)} loading={isCompleting}>Complete anyway</Button>
                <Button size="sm" variant="outline" onClick={() => setPendingPartial(null)}>Keep processing</Button>
              </div>
            </div>
          ) : (
            <Button size="lg" onClick={() => handleComplete(false)} loading={isCompleting} disabled={!processedLines.length}>
              <Check size={18} aria-hidden="true" /> Complete receipt
            </Button>
          )}
        </div>
      )}

      <BarcodeScannerModal
        open={scannerOpenFor === "product"}
        onClose={() => setScannerOpenFor(null)}
        onDetected={handleProductScan}
        title="Scan product barcode"
        helperText="Confirm this matches the expected item"
      />
      <BarcodeScannerModal
        open={scannerOpenFor === "location"}
        onClose={() => setScannerOpenFor(null)}
        onDetected={handleLocationScan}
        title="Scan bin barcode"
        helperText="Scan or type the bin code"
      />
    </div>
  );
};

export default ReceiptDetailPage;
