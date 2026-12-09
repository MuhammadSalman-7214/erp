import { useCallback, useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import axiosInstance from "../lib/axios";
import { formatDateTimeLabel } from "../lib/dateFormat";

const SEEN_KEY = "souq.activity.seenAt";

const timeOf = (log) => new Date(log?.createdAt || 0).getTime() || 0;

// Bell with a "Recent activity" panel. Managers and admins see the whole
// account's latest activity; everyone else sees their own.
function ActivityBell() {
  const boxRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [logs, setLogs] = useState([]);
  const [seenAt, setSeenAt] = useState(() => Number(localStorage.getItem(SEEN_KEY)) || 0);

  const load = useCallback(async () => {
    try {
      const { data } = await axiosInstance.get("activitylogs/recent");
      setLogs(Array.isArray(data) ? data : []);
    } catch {
      try {
        const { data } = await axiosInstance.get("activitylogs/me");
        setLogs((Array.isArray(data) ? data : []).slice(-6).reverse());
      } catch {
        setLogs([]);
      }
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 60000);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    const onDown = (event) => {
      if (boxRef.current && !boxRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const unread = logs.filter((log) => timeOf(log) > seenAt).length;

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      load();
      const now = Date.now();
      localStorage.setItem(SEEN_KEY, String(now));
      setSeenAt(now);
    }
  };

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={`Recent activity, ${unread} new`}
        aria-expanded={open}
        className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-souq-line bg-souq-control text-souq-ink-soft hover:border-souq-blue"
      >
        <Bell size={19} aria-hidden="true" />
        {unread > 0 && <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-[#EE4445] ring-2 ring-white" />}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-[min(360px,90vw)] rounded-2xl border border-souq-line bg-white p-2 shadow-[0_16px_40px_rgba(28,48,62,0.16)]">
          <div className="px-3 py-2 text-sm font-semibold text-souq-ink">Recent activity</div>
          {logs.length === 0 ? (
            <p className="px-3 py-5 text-center text-[13px] text-souq-muted">No activity yet.</p>
          ) : (
            <ul className="max-h-[60vh] overflow-y-auto">
              {logs.map((log) => (
                <li key={log.id} className="rounded-xl px-3 py-2.5 hover:bg-souq-control">
                  <p className="text-[13px] font-medium leading-[18px] text-souq-ink">{log.description || log.action}</p>
                  <p className="mt-0.5 text-xs text-souq-muted">
                    {[log.userId?.name, formatDateTimeLabel(log.createdAt)].filter(Boolean).join(" · ")}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export default ActivityBell;
