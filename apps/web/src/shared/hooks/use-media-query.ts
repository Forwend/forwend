import { useCallback, useSyncExternalStore } from "react";

export const PHONE_QUERY = "(width < 40rem)";

/** Matches a CSS media query on the client; returns `fallback` during SSR so hydration stays clean. */
export function useMediaQuery(query: string, fallback = false): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );
  const getSnapshot = useCallback(() => window.matchMedia(query).matches, [query]);
  return useSyncExternalStore(subscribe, getSnapshot, () => fallback);
}
