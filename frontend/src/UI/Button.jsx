import React, { forwardRef } from "react";

const joinClasses = (...classes) => classes.filter(Boolean).join(" ").trim();

// InventorySouq design system: gradient primary with white on-brand text (never
// white), 44px minimum control height, 12px radius.
const variantStyles = {
  primary:
    "border border-transparent bg-souq-primary text-souq-on-brand shadow-[0_5px_14px_rgba(2,199,176,0.16)] hover:brightness-95 focus-visible:ring-souq-teal",
  secondary:
    "border border-transparent bg-souq-violet text-white hover:brightness-95 focus-visible:ring-souq-violet",
  outline:
    "border border-souq-line-control bg-white text-souq-ink hover:bg-souq-subtle focus-visible:ring-souq-blue",
  ghost:
    "bg-transparent text-souq-ink-soft hover:bg-souq-control focus-visible:ring-souq-blue",
  danger: "text-red-600 hover:bg-red-50 hover:text-red-700 focus-visible:ring-red-400",
  info: "text-souq-blue-ink hover:bg-souq-blue-wash focus-visible:ring-souq-blue",
  orange: "text-souq-orange-ink hover:bg-souq-orange-wash focus-visible:ring-souq-orange",
  emerald: "text-souq-teal-ink hover:bg-souq-teal-wash focus-visible:ring-souq-teal",
  violet: "text-souq-violet-ink hover:bg-souq-violet-wash focus-visible:ring-souq-violet",
};

const sizeStyles = {
  sm: "min-h-[36px] px-3 py-1.5 text-[13px]",
  middle: "min-h-tap px-4 py-2.5 text-sm",
  lg: "min-h-[50px] px-5 py-3 text-[15px]",
};

const Button = forwardRef(function Button(
  {
    type = "button",
    htmlType,
    className = "",
    variant = "primary",
    size = "middle",
    loading = false,
    loadingText,
    disabled = false,
    children,
    ...props
  },
  ref,
) {
  const isDisabled = disabled || loading;

  return (
    <button
      ref={ref}
      type={htmlType || type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={joinClasses(
        "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70",
        variantStyles[variant] || variantStyles.primary,
        sizeStyles[size] || sizeStyles.middle,
        className,
      )}
      {...props}
    >
      {loading ? (
        <span className="inline-flex items-center gap-2">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
          {loadingText ?? children ?? "Loading..."}
        </span>
      ) : (
        children
      )}
    </button>
  );
});

export default Button;
