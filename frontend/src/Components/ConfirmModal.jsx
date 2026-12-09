import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";

/**
 * Design-system delete/confirm modal. Controlled: render it with `open`.
 * `tone="danger"` gives the red confirm button.
 */
function ConfirmModal({
  open,
  title,
  description,
  confirmText = "Delete",
  cancelText = "Cancel",
  tone = "danger",
  loading = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => event.key === "Escape" && onCancel?.();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100000] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-souq-ink/40" onClick={onCancel} aria-hidden="true" />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        className="relative w-full max-w-[420px] rounded-card border border-souq-line bg-white p-6 shadow-[0_24px_60px_rgba(28,48,62,0.22)]"
      >
        <span
          className={`mb-4 flex h-12 w-12 items-center justify-center rounded-2xl ${
            tone === "danger" ? "bg-[#FDECEE] text-[#C0243B]" : "bg-souq-teal-wash text-souq-teal-label"
          }`}
        >
          <AlertTriangle size={24} aria-hidden="true" />
        </span>
        <h2 id="confirm-modal-title" className="text-lg font-semibold text-souq-ink">
          {title}
        </h2>
        {description && <p className="mt-1.5 text-sm leading-5 text-souq-muted">{description}</p>}
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="min-h-[46px] rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            autoFocus
            className={`min-h-[46px] rounded-xl px-[18px] text-sm font-semibold text-white transition hover:brightness-95 disabled:opacity-60 ${
              tone === "danger" ? "bg-[#E9475D]" : "bg-souq-blue-ink"
            }`}
          >
            {loading ? "Working..." : confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

export default ConfirmModal;
