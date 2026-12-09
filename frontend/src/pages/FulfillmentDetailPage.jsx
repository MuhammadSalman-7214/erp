import React, { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import { AlertTriangle, ArrowLeft, Camera, Check, Truck, X } from "lucide-react";
import ConfirmModal from "../Components/ConfirmModal";
import Button from "../UI/Button";
import BarcodeScannerModal from "../Components/BarcodeScannerModal";
import {
  fetchFulfillmentById,
  confirmPickLine,
  dispatchFulfillment,
  cancelFulfillment,
  clearActiveFulfillment,
} from "../features/fulfillmentSlice";

const STATUS_PILLS = {
  RESERVED: { label: "Reserved", cls: "souq-pill-blue" },
  PICKING: { label: "Picking", cls: "souq-pill-amber" },
  PICKED: { label: "Picked", cls: "souq-pill-purple" },
  DISPATCHED: { label: "Dispatched", cls: "souq-pill-green" },
  CANCELLED: { label: "Cancelled", cls: "souq-pill-gray" },
};

const FulfillmentDetailPage = () => {
  const { id } = useParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const {
    activeFulfillment,
    activeLines,
    isLoadingFulfillment,
    isSubmittingLine,
    isDispatching,
  } = useSelector((state) => state.fulfillment);

  const [scanningLineId, setScanningLineId] = useState(null);
  const [scanMismatch, setScanMismatch] = useState("");
  // lineId -> the code that was scanned/typed and matched. Sent to the server on
  // confirm, which re-verifies it — the button gate below is only the UX half.
  const [scannedCodes, setScannedCodes] = useState({});
  const [isCancelling, setIsCancelling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  useEffect(() => {
    dispatch(fetchFulfillmentById(id));
    return () => dispatch(clearActiveFulfillment());
  }, [dispatch, id]);

  const isTerminal = ["DISPATCHED", "CANCELLED"].includes(activeFulfillment?.status);
  const reservedLines = activeLines.filter((l) => l.status === "RESERVED");
  const pickedLines = activeLines.filter((l) => l.status === "PICKED");
  const dispatchedLines = activeLines.filter((l) => l.status === "DISPATCHED");
  const allPicked = activeLines.length > 0 && reservedLines.length === 0 && !isTerminal;

  const handleScan = (lineId) => (code) => {
    setScanningLineId(null);
    const line = activeLines.find((l) => l.id === lineId);
    if (!line) return;
    if (String(code).trim().toUpperCase() === String(line.productCodeValue).toUpperCase()) {
      setScanMismatch("");
      setScannedCodes((prev) => ({ ...prev, [lineId]: String(code).trim() }));
      toast.success("Barcode matches — ready to confirm pick");
    } else {
      setScanMismatch(
        `Scanned "${code}" does not match this line's code (${line.productCodeValue}).`,
      );
    }
  };

  const handleConfirmPick = async (lineId) => {
    const scannedCode = scannedCodes[lineId];
    if (!scannedCode) {
      toast.error("Scan or type the product barcode first");
      return;
    }
    const result = await dispatch(
      confirmPickLine({ fulfillmentId: id, lineId, scannedCode }),
    );
    if (confirmPickLine.fulfilled.match(result)) {
      toast.success("Picked");
      setScannedCodes((prev) => {
        const next = { ...prev };
        delete next[lineId];
        return next;
      });
    } else {
      toast.error(result.payload || "Could not confirm pick");
    }
  };

  const handleDispatch = async () => {
    const result = await dispatch(dispatchFulfillment(id));
    if (dispatchFulfillment.fulfilled.match(result)) {
      toast.success("Dispatched — sale marked completed");
      if (activeFulfillment?.sale_id) {
        navigate(`/sales?bill=${activeFulfillment.sale_id}`);
      }
    } else {
      toast.error(result.payload || "Could not dispatch");
    }
  };

  const handleCancel = async () => {
    setIsCancelling(true);
    const result = await dispatch(cancelFulfillment(id));
    setIsCancelling(false);
    if (cancelFulfillment.fulfilled.match(result)) {
      toast.success("Fulfillment cancelled");
      navigate("/warehouse/fulfillment");
    } else {
      toast.error(result.payload || "Could not cancel fulfillment");
    }
  };

  if (isLoadingFulfillment || !activeFulfillment) {
    return (
      <div className="flex min-h-[92vh] items-center justify-center bg-souq-page text-souq-muted">
        Loading fulfillment…
      </div>
    );
  }

  const headerPill = STATUS_PILLS[activeFulfillment.status] || { label: activeFulfillment.status, cls: "souq-pill-gray" };

  return (
    <div className="mx-auto flex min-h-[92vh] max-w-[980px] flex-col gap-[15px] bg-souq-page p-4 sm:p-5">
      <header className="souq-card flex items-center gap-3.5 !px-4 !py-3">
        <button
          type="button"
          onClick={() => navigate("/warehouse/fulfillment")}
          aria-label="Back to fulfillment"
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-souq-line bg-white text-souq-ink-soft hover:border-souq-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink"
        >
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-semibold leading-7 tracking-[-0.02em] text-souq-ink">{activeFulfillment.fulfillment_no}</h1>
          <p className="text-[13px] text-souq-muted">Sale #{activeFulfillment.sale_id}</p>
        </div>
        <span className={`souq-pill ${headerPill.cls}`}>{headerPill.label}</span>
      </header>

      {reservedLines.length > 0 && (
        <section className="souq-card" aria-label="Items to pick">
          <div className="-mx-[22px] -mt-0.5 mb-[6px] border-b border-souq-divider px-[22px] pb-3.5">
            <h2 className="text-base font-semibold leading-[22px]">To pick</h2>
            <p className="mt-[3px] text-[12.5px] text-souq-muted">Scan each item&apos;s barcode, then confirm the pick</p>
          </div>
          <ul>
            {reservedLines.map((line) => {
              const isConfirmedByScan = Boolean(scannedCodes[line.id]);
              return (
                <li key={line.id} className="border-b border-souq-divider py-4 last:border-b-0">
                  <div className="flex items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="souq-code">{line.productCodeValue}</span>
                      <span className="mt-1 block text-[14px] font-semibold text-souq-ink">{line.productName}</span>
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="text-[12.5px] text-souq-muted">Qty <b className="font-semibold text-souq-ink">{line.quantity}</b></span>
                      <span className="souq-pill souq-pill-blue">Reserved</span>
                    </span>
                  </div>

                  {isConfirmedByScan ? (
                    <p className="mt-2 text-[12.5px] font-semibold text-[#167A47]">Barcode verified — ready to confirm</p>
                  ) : !scanMismatch ? (
                    <p className="mt-2 text-[12.5px] text-souq-muted">Scan or type the barcode to enable Confirm pick.</p>
                  ) : null}
                  {scanMismatch && scanningLineId === null && (
                    <p className="mt-2 flex items-center gap-1.5 text-[12.5px] font-semibold text-[#B45309]" role="alert">
                      <AlertTriangle size={14} aria-hidden="true" /> {scanMismatch}
                    </p>
                  )}

                  <div className="mt-3 flex gap-2">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setScanMismatch("");
                        setScanningLineId(line.id);
                      }}
                      className="flex-1"
                    >
                      <Camera size={16} aria-hidden="true" /> {isConfirmedByScan ? "Scanned" : "Scan to verify"}
                    </Button>
                    <Button className="flex-1" onClick={() => handleConfirmPick(line.id)} loading={isSubmittingLine} disabled={!isConfirmedByScan}>
                      <Check size={16} aria-hidden="true" /> Confirm pick
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {[
        { lines: pickedLines, title: "Picked, awaiting dispatch", pill: "souq-pill-purple", label: "Picked" },
        { lines: dispatchedLines, title: "Dispatched", pill: "souq-pill-green", label: "Dispatched" },
      ].map(({ lines, title, pill, label }) =>
        lines.length > 0 ? (
          <section key={title} className="souq-card" aria-label={title}>
            <div className="-mx-[22px] -mt-0.5 mb-[6px] border-b border-souq-divider px-[22px] pb-3.5">
              <h2 className="text-base font-semibold leading-[22px]">{title}</h2>
              <p className="mt-[3px] text-[12.5px] text-souq-muted">{lines.length} items</p>
            </div>
            <ul>
              {lines.map((line) => (
                <li key={line.id} className="flex items-center justify-between gap-3 border-b border-souq-divider py-3 last:border-b-0">
                  <span className="min-w-0">
                    <span className="block text-[14px] font-semibold text-souq-ink">{line.productName}</span>
                    <span className="block text-[12.5px] text-souq-muted">Qty {line.quantity}</span>
                  </span>
                  <span className={`souq-pill ${pill}`}>{label}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null,
      )}

      {!isTerminal && (
        <div className="souq-card flex flex-wrap items-center justify-end gap-3 !px-[22px] !py-3.5">
          <button
            type="button"
            onClick={() => setConfirmCancel(true)}
            className="flex min-h-[48px] items-center gap-2 rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control"
          >
            <X size={16} aria-hidden="true" /> Cancel fulfillment
          </button>
          <Button size="lg" onClick={handleDispatch} loading={isDispatching} disabled={!allPicked}>
            <Truck size={18} aria-hidden="true" /> Dispatch
          </Button>
        </div>
      )}

      <ConfirmModal
        open={confirmCancel}
        title="Cancel this fulfillment?"
        description="Reserved stock is released and the sale goes back to waiting for fulfillment."
        confirmText="Cancel fulfillment"
        cancelText="Keep it"
        loading={isCancelling}
        onCancel={() => setConfirmCancel(false)}
        onConfirm={async () => {
          await handleCancel();
          setConfirmCancel(false);
        }}
      />

      <BarcodeScannerModal
        open={scanningLineId !== null}
        onClose={() => setScanningLineId(null)}
        onDetected={scanningLineId !== null ? handleScan(scanningLineId) : undefined}
        title="Scan product barcode"
        helperText="Confirm this matches the item you're about to pick"
      />
    </div>
  );
};

export default FulfillmentDetailPage;
