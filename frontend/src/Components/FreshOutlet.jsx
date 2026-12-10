import { useRef } from "react";
import { Outlet, useLocation } from "react-router-dom";

// Renders the routed page. A sidebar click carries `state.fresh` (a new value
// each click); when it changes the page remounts, so every filter, search and
// sort goes back to its default - even when the same page is clicked again.
// Navigations without that state (query-string updates, drawers) keep the page.
export default function FreshOutlet() {
  const location = useLocation();
  const keyRef = useRef(0);
  if (location.state?.fresh) keyRef.current = location.state.fresh;
  return <Outlet key={keyRef.current} />;
}
