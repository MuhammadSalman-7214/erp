import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";

/**
 * Design-system row actions: a 44px "…" button that opens a small menu.
 * Rendered in a portal with fixed positioning so scrolling table wrappers
 * never clip it.
 *
 * items: [{ label, icon: LucideIcon, onClick, disabled, hint, danger }]
 */
function RowActionsMenu({ items, label = "Actions" }) {
  const [pos, setPos] = useState(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);

  const close = () => setPos(null);

  const toggle = (event) => {
    event.stopPropagation();
    if (pos) return close();
    const rect = buttonRef.current.getBoundingClientRect();
    const menuHeight = items.length * 46 + 12;
    const openUp = rect.bottom + menuHeight > window.innerHeight - 8;
    setPos({
      top: openUp ? rect.top - menuHeight - 6 : rect.bottom + 6,
      right: Math.max(window.innerWidth - rect.right, 8),
    });
  };

  useEffect(() => {
    if (!pos) return undefined;
    const onPointer = (event) => {
      if (
        menuRef.current?.contains(event.target) ||
        buttonRef.current?.contains(event.target)
      ) {
        return;
      }
      close();
    };
    const onKey = (event) => {
      if (event.key === "Escape") {
        close();
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [pos]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={Boolean(pos)}
        onClick={toggle}
        className="flex h-11 w-11 items-center justify-center rounded-xl border border-souq-line bg-white text-souq-ink-soft transition hover:border-souq-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink"
      >
        <MoreHorizontal size={20} aria-hidden="true" />
      </button>
      {pos &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ position: "fixed", top: pos.top, right: pos.right }}
            className="z-[100000] w-60 rounded-2xl border border-souq-line bg-white p-1.5 shadow-[0_16px_40px_rgba(28,48,62,0.16)]"
          >
            {items.map(({ label: itemLabel, icon: Icon, onClick, disabled, hint, danger }) => (
              <button
                key={itemLabel}
                type="button"
                role="menuitem"
                disabled={disabled}
                title={disabled ? hint : undefined}
                onClick={(event) => {
                  event.stopPropagation();
                  close();
                  onClick?.();
                }}
                className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left text-[13.5px] font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-souq-blue-ink disabled:cursor-not-allowed disabled:opacity-45 ${
                  danger
                    ? "text-[#C0243B] hover:bg-[#FDECEE]"
                    : "text-souq-ink hover:bg-souq-control"
                }`}
              >
                {Icon && <Icon size={18} strokeWidth={1.9} aria-hidden="true" />}
                {itemLabel}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

export default RowActionsMenu;
