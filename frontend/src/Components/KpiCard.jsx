import React from "react";
import { ArrowDown, ArrowUp } from "lucide-react";

const STYLES = {
  teal: { hex: "#02C7B0", wash: "#EAFAF8", border: "#A9EBE3", glow: "radial-gradient(130% 85% at 0% 100%, rgba(2,199,176,.30), rgba(255,255,255,0) 62%), #FFFFFF" },
  blue: { hex: "#1998FD", wash: "#EAF4FF", border: "#B4DBFE", glow: "radial-gradient(130% 85% at 0% 100%, rgba(25,152,253,.28), rgba(255,255,255,0) 62%), #FFFFFF" },
  violet: { hex: "#7A5AF9", wash: "#F2EEFF", border: "#D0C5FD", glow: "radial-gradient(130% 85% at 0% 100%, rgba(122,90,249,.28), rgba(255,255,255,0) 62%), #FFFFFF" },
  orange: { hex: "#FE5B1E", wash: "#FFF0E8", border: "#FFC7AE", glow: "radial-gradient(130% 85% at 0% 100%, rgba(254,91,30,.26), rgba(255,255,255,0) 62%), #FFFFFF" },
};

// Summary card: icon + label, big value, volume bars, and an optional
// "vs last month" chip. `delta` is a percent or null (chip hidden).
// `upIsBad` flips the colours for figures where growth is unwelcome (payables).
export default function KpiCard({ label, value, prefix, accent = "teal", Icon, delta, upIsBad = false, note }) {
  const style = STYLES[accent] || STYLES.teal;
  const hasDelta = typeof delta === "number";
  const good = hasDelta && delta !== 0 && (delta > 0) !== upIsBad;
  return (
    <div className="flex flex-col gap-3 rounded-card border p-4" style={{ borderColor: style.border, background: style.glow }}>
      <div className="flex items-center gap-2.5 text-sm font-medium text-souq-ink">
        <span className="flex h-[38px] w-[38px] items-center justify-center rounded-xl" style={{ background: style.wash }}>
          {Icon && <Icon size={20} strokeWidth={2.1} color={style.hex} aria-hidden="true" />}
        </span>
        {label}
      </div>
      <div className="flex items-end justify-between gap-2">
        <div className="text-[25px] font-semibold leading-none tracking-[-0.02em] text-souq-ink">
          {prefix && <span className="mr-1 text-sm font-medium tracking-normal text-souq-muted">{prefix}</span>}
          {Number(value || 0).toLocaleString()}
        </div>
        <span className="flex h-11 items-end gap-1.5" aria-hidden="true">
          {[14, 22, 32].map((h) => (
            <i key={h} className="block w-3.5 rounded-[5px]" style={{ height: h, background: style.hex + "40" }} />
          ))}
          <i className="block h-11 w-3.5 rounded-[5px]" style={{ background: "linear-gradient(180deg, " + style.hex + "99, " + style.hex + ")" }} />
        </span>
      </div>
      {!hasDelta && note && <div className="text-[12.5px] text-souq-muted">{note}</div>}
      {hasDelta && (
        <div className="flex items-center gap-2 text-[12.5px] text-souq-muted">
          <span
            className="inline-flex items-center gap-[3px] rounded-full bg-white py-[3px] pl-1.5 pr-2 font-semibold"
            style={{ color: delta === 0 ? "#6B7280" : good ? "#22B26B" : "#EE4445" }}
          >
            {delta > 0 ? <ArrowUp size={12} strokeWidth={2.6} aria-hidden="true" /> : delta < 0 ? <ArrowDown size={12} strokeWidth={2.6} aria-hidden="true" /> : null}
            {Math.abs(delta)}%
          </span>
          <span>vs last month</span>
        </div>
      )}
    </div>
  );
}
