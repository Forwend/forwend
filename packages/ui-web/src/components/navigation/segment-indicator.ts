"use client";

import { DURATION_MS } from "@forwend/design-tokens";
import { useLayoutEffect, useRef, useState } from "react";
import { cx } from "../../lib/cx";

/**
 * The recessed pill track shared by `SegmentedControl` and `Tabs`; too narrow, it scrolls and fades.
 * It clips its overflow, so on touch it grows to 44px and each item's hit area fills the gaps.
 */
export const SEGMENT_TRACK =
  "fw-scroll-fade relative m-0 min-w-0 max-w-full overflow-x-auto overscroll-x-contain rounded-pill bg-surface-2 [scrollbar-width:none] pointer-coarse:h-11 pointer-coarse:p-0.5 phone:rounded-none phone:bg-transparent phone:p-0";

export const SEGMENT_SIZES = {
  sm: { track: "h-8 p-0.5", item: "h-7" },
  md: { track: "h-10 p-0.75", item: "h-8.5" },
} as const;

const ITEM =
  "relative grid min-w-11 cursor-pointer place-items-center whitespace-nowrap rounded-pill text-sm font-medium text-muted transition-colors hover:text-ink data-selected:text-ink focus-visible:-outline-offset-2 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-focus pointer-coarse:h-10 pointer-coarse:before:absolute pointer-coarse:before:-inset-x-px pointer-coarse:before:-inset-y-0.5 phone:h-9 phone:rounded-segment phone:data-selected:font-semibold phone:pointer-coarse:before:inset-x-0 phone:pointer-coarse:before:-inset-y-1";

// Server HTML has no measured indicator yet, so the selected item raises itself until it is placed.
const ITEM_UNPLACED =
  "data-selected:bg-surface data-selected:shadow-sm dark:data-selected:bg-[color-mix(in_oklab,var(--fw-ink)_12%,var(--fw-surface-2))] phone:data-selected:bg-segment phone:data-selected:shadow-none";

const INDICATOR =
  "pointer-events-none absolute top-0 left-0 rounded-pill bg-surface shadow-sm dark:bg-[color-mix(in_oklab,var(--fw-ink)_12%,var(--fw-surface-2))] phone:rounded-segment phone:bg-segment phone:shadow-none";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/**
 * A raised pill under the item marked `data-selected`, measured from that item's box.
 * It slides on a new selection and snaps on the first paint and on any resize, such as a font swap.
 * It lives inside the track, so it scrolls with the items.
 */
export function useSegmentIndicator<T extends HTMLElement>(selected: string) {
  const track = useRef<T>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const [placed, setPlaced] = useState(false);
  const shown = useRef<string | null>(null);

  useLayoutEffect(() => {
    const list = track.current;
    const indicator = pill.current;
    if (!list || !indicator) return;
    const place = (slide: boolean) => {
      const item = list.querySelector<HTMLElement>("[data-selected]");
      if (!item) return;
      // Offsets are whole pixels: rounded up, the last item's pill would make a track that fits scroll and fade.
      const over = item.offsetLeft + item.offsetWidth - list.clientWidth;
      const style = getComputedStyle(indicator);
      const from = { transform: style.transform, width: style.width };
      const to = {
        transform: `translate(${item.offsetLeft}px, ${item.offsetTop}px)`,
        width: `${item.offsetWidth - (over === 1 ? 1 : 0)}px`,
      };
      indicator.style.transform = to.transform;
      indicator.style.width = to.width;
      indicator.style.height = `${item.offsetHeight}px`;
      if (slide)
        indicator.animate([from, to], {
          duration: DURATION_MS.slow,
          easing: style.getPropertyValue("--fw-ease-out"),
        });
    };
    const slide =
      shown.current !== null &&
      shown.current !== selected &&
      !window.matchMedia(REDUCED_MOTION).matches;
    shown.current = selected;
    place(slide);
    setPlaced(true);
    const observer = new ResizeObserver(() => place(false));
    observer.observe(list);
    for (const child of list.children) if (child !== indicator) observer.observe(child);
    return () => observer.disconnect();
  }, [selected]);

  return {
    track,
    indicator: { ref: pill, className: cx(INDICATOR, !placed && "hidden") },
    item: cx(ITEM, !placed && ITEM_UNPLACED),
  };
}
