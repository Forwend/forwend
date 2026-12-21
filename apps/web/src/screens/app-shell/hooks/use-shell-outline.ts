import { useEffect, useMemo, useSyncExternalStore } from "react";
import { shellOutlineSchema } from "@/screens/app-shell/schemas/shell-outline";
import type { ShellOutline } from "@/screens/app-shell/types/shell-outline";

const OUTLINE_KEY = "forwend:shell-outline";

export function clearShellOutline() {
  try {
    localStorage.removeItem(OUTLINE_KEY);
  } catch {
    // Storage blocked.
  }
}

const subscribe = () => () => {};

function readSaved(): string | null {
  try {
    return localStorage.getItem(OUTLINE_KEY);
  } catch {
    // Storage blocked: a reload waits for the profiles to draw the menu.
    return null;
  }
}

/** The open profile's outline as this browser last saved it; null on the server, so hydration matches. */
export function useShellOutline(current: ShellOutline | null): ShellOutline | null {
  const saved = useSyncExternalStore(subscribe, readSaved, () => null);
  const next = current ? JSON.stringify(current) : null;
  useEffect(() => {
    if (!next || next === readSaved()) return;
    try {
      localStorage.setItem(OUTLINE_KEY, next);
    } catch {
      // Storage blocked: the next reload waits for the profiles.
    }
  }, [next]);
  return useMemo(() => {
    if (!saved) return null;
    try {
      return shellOutlineSchema.parse(JSON.parse(saved));
    } catch {
      return null;
    }
  }, [saved]);
}
