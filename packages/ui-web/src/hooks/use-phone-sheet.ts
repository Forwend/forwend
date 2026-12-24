"use client";

import { DURATION_MS } from "@forwend/design-tokens";
import { type RefObject, useCallback, useEffect, useRef } from "react";
import { holdSheetEntry } from "../lib/sheet-history";

const CLOSE_AT = 110; // px dragged down
const FLICK = 0.5; // px per ms
const SLACK = 6; // px before a touch counts as a drag

/** The width and pages where overlays are bottom sheets: the same test as the `phone:` variant. */
export function onPhone(): boolean {
  return (
    window.matchMedia("(width < 40rem)").matches &&
    document.querySelector("[data-app]") !== null &&
    document.querySelector("[data-embed]") === null
  );
}

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** True when something between the touch and the sheet is scrolled down, so a drag must scroll it first. */
function scrolled(target: Element, panel: Element): boolean {
  for (let el: Element | null = target; el; el = el.parentElement) {
    if (el.scrollTop > 0) return true;
    if (el === panel) return false;
  }
  return false;
}

export interface PhoneSheetOptions {
  ref: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  locked?: boolean;
}

/**
 * What every overlay does as a phone's bottom sheet: it follows a finger down and closes, the back gesture closes it,
 * and it stays above the keyboard. Returns a close that slides the sheet out first; on wide screens it closes at once.
 */
export function usePhoneSheet({ ref, open, onClose, locked = false }: PhoneSheetOptions) {
  const live = useRef({ onClose, locked });
  live.current = { onClose, locked };
  const leaving = useRef<Animation | null>(null);

  const leave = useCallback(
    (from = 0) => {
      const panel = ref.current;
      if (!panel || !onPhone() || still()) {
        live.current.onClose();
        return;
      }
      if (leaving.current) return;
      panel.dataset.leaving = "";
      const slide = panel.animate(
        [{ transform: `translateY(${from}px)` }, { transform: "translateY(100%)" }],
        {
          duration: DURATION_MS.base,
          easing: getComputedStyle(panel).getPropertyValue("--fw-ease-sheet"),
          fill: "forwards",
        },
      );
      leaving.current = slide;
      slide.onfinish = () => {
        live.current.onClose();
        // A caller may keep the sheet open: then it comes back into view.
        setTimeout(() => settle(panel, leaving), DURATION_MS.slow);
      };
    },
    [ref],
  );

  useEffect(() => {
    const panel = ref.current;
    if (!open || !panel || !onPhone()) return;

    let done = () => {};
    const hold = () => {
      done = holdSheetEntry(() => (live.current.locked ? hold() : leave()));
    };
    hold();

    let start: { x: number; y: number; at: number } | null = null;
    let moved = 0;
    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      const target = event.target as Element;
      start = null;
      moved = 0;
      if (!touch || event.touches.length > 1 || live.current.locked || leaving.current) return;
      if (target.closest("[data-phone-sheet]") !== panel || target.closest("textarea, input"))
        return;
      if (!scrolled(target, panel))
        start = { x: touch.clientX, y: touch.clientY, at: event.timeStamp };
    };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!start || !touch) return;
      const down = touch.clientY - start.y;
      if (moved === 0) {
        const across = Math.abs(touch.clientX - start.x);
        if (Math.max(Math.abs(down), across) < SLACK) return;
        if (down < across) {
          start = null;
          return;
        }
      }
      if (event.cancelable) event.preventDefault();
      moved = Math.max(1, down);
      panel.style.transform = `translateY(${moved}px)`;
    };
    const onEnd = (event: TouchEvent) => {
      if (!start || moved === 0) return;
      const speed = moved / Math.max(1, event.timeStamp - start.at);
      start = null;
      const from = moved;
      panel.style.transform = "";
      if (from > CLOSE_AT || speed > FLICK) leave(from);
      else if (!still())
        panel.animate([{ transform: `translateY(${from}px)` }, { transform: "none" }], {
          duration: DURATION_MS.base,
          easing: getComputedStyle(panel).getPropertyValue("--fw-ease-sheet"),
        });
    };

    const view = window.visualViewport;
    const lift = () => {
      // Pinch zoom moves the same viewport; only a keyboard does it at scale 1.
      if (!view || view.scale > 1.01) return;
      const covered = window.innerHeight - view.height - view.offsetTop;
      panel.style.setProperty("--fw-keyboard", `${Math.max(0, Math.round(covered))}px`);
      // iOS also pans the page up under the keyboard, which would push the sheet's top out of view.
      panel.style.setProperty("--fw-panned", `${Math.max(0, Math.round(view.offsetTop))}px`);
    };

    // Not passive: a drag must stop the page or the list from scrolling with it.
    panel.addEventListener("touchstart", onStart, { passive: true });
    panel.addEventListener("touchmove", onMove, { passive: false });
    panel.addEventListener("touchend", onEnd);
    panel.addEventListener("touchcancel", onEnd);
    view?.addEventListener("resize", lift);
    view?.addEventListener("scroll", lift);
    lift();
    return () => {
      panel.removeEventListener("touchstart", onStart);
      panel.removeEventListener("touchmove", onMove);
      panel.removeEventListener("touchend", onEnd);
      panel.removeEventListener("touchcancel", onEnd);
      view?.removeEventListener("resize", lift);
      view?.removeEventListener("scroll", lift);
      panel.style.transform = "";
      settle(panel, leaving);
      done();
    };
  }, [open, ref, leave]);

  return leave;
}

function settle(panel: HTMLElement, leaving: { current: Animation | null }) {
  leaving.current?.cancel();
  leaving.current = null;
  delete panel.dataset.leaving;
}
