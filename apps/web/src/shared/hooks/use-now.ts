import { useEffect, useState } from "react";

const FAST_MS = 1000;
const FAST_WINDOW_MS = 2 * 60_000;
const SLOW_MS = 30_000;

export interface UseNowOptions {
  /** Tick every second until `until`, even when more than `fastWindowMs` remain. */
  fast?: boolean;
  /** Tick every second once this many ms remain before `until`. Defaults to 2 min. */
  fastWindowMs?: number;
  /** Interval while more than `fastWindowMs` remain before `until`. Defaults to 30s. */
  slowMs?: number;
}

/** Date.now(), ticking until `until` (every 1s near `until` or when `fast`, slower further out). */
export function useNow(until: number, options?: UseNowOptions): number {
  const fast = options?.fast ?? false;
  const fastWindowMs = options?.fastWindowMs ?? FAST_WINDOW_MS;
  const slowMs = options?.slowMs ?? SLOW_MS;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const start = Date.now();
    setNow(start);
    if (!(until > start)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = (t: number) => {
      clearTimeout(timer);
      const remaining = until - t;
      if (!(remaining > 0)) return;
      const delay =
        fast || remaining <= fastWindowMs
          ? Math.min(FAST_MS, remaining)
          : Math.min(slowMs, remaining, Math.max(FAST_MS, remaining - fastWindowMs));
      timer = setTimeout(
        () => {
          const next = Date.now();
          setNow(next);
          if (next < until) schedule(next);
        },
        Math.max(1, Math.ceil(delay)),
      );
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const next = Date.now();
      setNow(next);
      if (next < until) schedule(next);
    };
    schedule(start);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [until, fast, fastWindowMs, slowMs]);
  return now;
}
