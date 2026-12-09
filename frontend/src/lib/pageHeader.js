import { useEffect, useRef, useSyncExternalStore } from "react";

// Tiny shared store so a page that opens its create/edit form can ask the top
// bar to show a back button, title and subtitle (instead of drawing its own
// header card). No provider is needed: the top bar and the pages just share
// this module.
let current = null;
const listeners = new Set();

const emit = (next) => {
  current = next;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const usePageHeaderValue = () =>
  useSyncExternalStore(subscribe, () => current);

/**
 * Call with `{ title, subtitle, onBack }` while a form is open, or `null`
 * otherwise. `onBack` may change on every render; the latest one is used.
 */
export function usePageHeader(config) {
  const onBackRef = useRef(null);
  onBackRef.current = config?.onBack || null;

  const active = Boolean(config);
  const title = config?.title;
  const subtitle = config?.subtitle;

  useEffect(() => {
    if (!active) return undefined;
    emit({ title, subtitle, onBack: () => onBackRef.current?.() });
    return () => emit(null);
  }, [active, title, subtitle]);
}
