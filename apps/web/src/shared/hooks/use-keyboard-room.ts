import { useEffect } from "react";

/** Keeps `--fw-keyboard` at the height an open phone keyboard covers, so a page's main action can sit above it. */
export function useKeyboardRoom(): void {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const root = document.documentElement;
    const measure = () => {
      // Pinch zoom shrinks the same viewport; only a keyboard does it at scale 1.
      const covered = view.scale === 1 ? window.innerHeight - view.height : 0;
      root.style.setProperty("--fw-keyboard", `${Math.max(0, Math.round(covered))}px`);
    };
    view.addEventListener("resize", measure);
    return () => {
      view.removeEventListener("resize", measure);
      root.style.removeProperty("--fw-keyboard");
    };
  }, []);
}
