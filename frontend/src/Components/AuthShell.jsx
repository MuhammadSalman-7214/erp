import { forwardRef } from "react";

const fieldBase =
  "flex min-h-[48px] items-center gap-2.5 rounded-xl border bg-white px-3.5 transition focus-within:border-souq-teal focus-within:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]";
const inputBase =
  "min-w-0 flex-1 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted !normal-case";

export const AUTH_SUBMIT =
  "flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-souq-primary text-[15px] font-semibold text-souq-on-brand transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink disabled:cursor-not-allowed disabled:opacity-70";

// Labelled input in the auth-page style: optional leading icon, trailing slot
// (e.g. show/hide password) and an error line.
export const AuthField = forwardRef(function AuthField(
  { id, label, icon: Icon, trailing, error, required = true, inputClassName = "", ...inputProps },
  ref,
) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-souq-ink">
        {label} {required && <span className="text-[#EE4445]">*</span>}
      </label>
      <div className={`${fieldBase} ${error ? "border-red-400" : "border-souq-line"}`}>
        {Icon && <Icon size={18} strokeWidth={2} className="shrink-0 text-souq-muted" aria-hidden="true" />}
        <input
          id={id}
          ref={ref}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          style={{ textTransform: "none" }}
          className={`${inputBase} ${inputClassName}`}
          {...inputProps}
        />
        {trailing}
      </div>
      {error && <p className="souq-field-error">{error}</p>}
    </div>
  );
});

// Two-panel auth layout shared by sign-up and forgot-password (same look as
// the login page).
function AuthShell({ icon: Icon, title, subtitle, children, footer }) {
  return (
    <div className="min-h-dvh bg-souq-page p-3 sm:p-5">
      <div className="mx-auto flex min-h-[calc(100dvh-24px)] max-w-[1440px] overflow-hidden rounded-[28px] border border-souq-line bg-white sm:min-h-[calc(100dvh-40px)]">
        <section
          aria-hidden="true"
          className="relative hidden flex-1 basis-1/2 flex-col items-center justify-center gap-9 overflow-hidden p-11 lg:flex"
          style={{
            background:
              "radial-gradient(90% 60% at 10% 0%, rgba(2,199,176,.30), rgba(2,199,176,0) 70%), radial-gradient(90% 70% at 100% 100%, rgba(25,152,253,.30), rgba(25,152,253,0) 70%), #F3FBFB",
          }}
        >
          <div className="relative text-center">
            <div className="text-[44px] font-bold leading-[1.1] tracking-[-0.02em] text-souq-ink">Streamline</div>
            <div className="bg-souq-primary bg-clip-text text-[44px] font-bold leading-[1.15] tracking-[-0.02em] text-transparent">
              Your Inventory.
            </div>
            <p className="mx-auto mt-3.5 max-w-[400px] text-sm leading-[21px] text-souq-muted">
              Purchase, receive, store, sell and dispatch in one simple system. Always know what you have and what you owe.
            </p>
          </div>
          <div className="relative flex w-full max-w-[480px] flex-col gap-3">
            {[
              ["Centralized inventory", "Track stock levels and warehouse data in real time.", "bg-souq-teal-wash"],
              ["Business insights", "Analyze sales, revenue and performance with clarity.", "bg-souq-blue-wash"],
              ["Secure access control", "Role-based access for admins, managers and staff.", "bg-souq-violet-wash"],
            ].map(([t, d, bg]) => (
              <div key={t} className={`rounded-[18px] border border-souq-line px-5 py-4 ${bg}`}>
                <div className="text-sm font-semibold text-souq-ink">{t}</div>
                <p className="mt-0.5 text-[13px] text-souq-ink-soft">{d}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="flex flex-1 basis-1/2 flex-col px-5 py-7 sm:px-11">
          <div className="flex flex-1 items-center justify-center pb-10">
            <div className="flex w-full max-w-[420px] flex-col gap-[18px]">
              <div className="text-center">
                <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-souq-primary">
                  {Icon && <Icon size={26} strokeWidth={2} color="#062B3F" aria-hidden="true" />}
                </div>
                <h1 className="text-[28px] font-bold tracking-[-0.02em] text-souq-ink">{title}</h1>
                <p className="mt-1.5 text-sm text-souq-muted">{subtitle}</p>
              </div>
              {children}
              {footer}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-souq-muted">
            <span>
              Developed by{" "}
              <a href="https://devsouq.com/" target="_blank" rel="noreferrer" className="font-semibold text-souq-ink hover:underline">
                DevSouq Technologies
              </a>
            </span>
            <span>© {new Date().getFullYear()} All rights reserved</span>
          </div>
        </section>
      </div>
    </div>
  );
}

export default AuthShell;
