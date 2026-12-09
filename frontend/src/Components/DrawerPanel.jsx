import { useCallback, useEffect, useRef, useState } from "react";
import ConfirmModal from "./ConfirmModal";
import { Maximize2, Minimize2, X } from "lucide-react";

const iconBtn =
  "flex h-11 w-11 items-center justify-center rounded-xl border border-souq-line bg-white text-souq-ink-soft transition hover:border-souq-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink";

/**
 * Design-system side panel: floating card inset from the viewport edge,
 * 26px radius, header with title + optional subtitle, 44px icon buttons.
 */
function DrawerPanel({
  open,
  title,
  subtitle,
  onClose,
  isMinimized = false,
  showMinimize = true,
  onToggleMinimized,
  widthClass = "w-full sm:w-[420px]",
  className = "",
  headerClassName = "",
  bodyClassName = "",
  children,
}) {
  const visible = open && !isMinimized;

  // Unsaved-changes guard. Any edit made inside the drawer marks it dirty; a
  // submit clears it. Dismissing a dirty drawer (overlay click, Escape, X)
  // asks first. Saving closes the drawer through the page itself, so that
  // path is never interrupted.
  const dirtyRef = useRef(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  useEffect(() => {
    dirtyRef.current = false;
    setConfirmDiscard(false);
  }, [open]);
  const requestClose = useCallback(() => {
    if (dirtyRef.current) setConfirmDiscard(true);
    else onClose?.();
  }, [onClose]);

  // Escape closes the drawer, unless a confirm dialog is stacked on top of it
  // (that dialog should take the key first).
  useEffect(() => {
    if (!visible || !onClose) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector("[role=alertdialog]")) return;
      requestClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [visible, onClose, requestClose]);

  if (!open) return null;

  return (
    <>
      {!isMinimized && (
        <div
          className="fixed inset-0 z-[60] bg-souq-ink/40"
          aria-hidden="true"
          onMouseDown={requestClose}
        />
      )}

      {isMinimized ? (
        <button
          type="button"
          onClick={onToggleMinimized}
          className="fixed right-0 top-1/2 z-[80] flex h-14 w-11 -translate-y-1/2 items-center justify-center rounded-l-2xl bg-souq-primary text-souq-on-brand shadow-lg"
          title="Maximize panel"
          aria-label="Maximize panel"
        >
          <Maximize2 size={18} aria-hidden="true" />
        </button>
      ) : (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={typeof title === "string" ? title : undefined}
          className={`fixed bottom-0 right-0 top-0 z-[70] flex ${widthClass} flex-col overflow-hidden border border-souq-line bg-white shadow-[0_24px_60px_rgba(28,48,62,0.22)] transition-all duration-300 ease-in-out sm:bottom-3 sm:right-3 sm:top-3 sm:rounded-shell ${className}`}
        >
          <div
            className={`flex items-center justify-between gap-3 border-b border-souq-divider px-6 py-4 ${headerClassName}`}
          >
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold text-souq-ink">{title}</h2>
              {subtitle && (
                <p className="mt-0.5 truncate text-[12.5px] text-souq-muted">{subtitle}</p>
              )}
            </div>
            <div className="ml-auto flex items-center gap-2">
              {showMinimize && (
                <button
                  type="button"
                  onClick={onToggleMinimized}
                  title="Minimize panel"
                  aria-label="Minimize panel"
                  className={iconBtn}
                >
                  <Minimize2 size={18} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={requestClose}
                title="Close panel"
                aria-label="Close panel"
                className={iconBtn}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div
            className={`flex-1 overflow-y-auto ${bodyClassName}`}
            onInputCapture={() => { dirtyRef.current = true; }}
            onChangeCapture={() => { dirtyRef.current = true; }}
            onSubmitCapture={() => { dirtyRef.current = false; }}
          >
            {children}
          </div>
        </div>
      )}
      <ConfirmModal
        open={open && confirmDiscard}
        title="Discard unsaved changes?"
        description="You have changes in this panel that have not been saved. If you close it now they will be lost."
        confirmText="Discard"
        cancelText="Keep editing"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => {
          dirtyRef.current = false;
          setConfirmDiscard(false);
          onClose?.();
        }}
      />
    </>
  );
}

export default DrawerPanel;
