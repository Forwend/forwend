import { useCallback, useState } from "react";

const ROOT_REM_FALLBACK = 16;

function remToPx(rem: number): number {
  const size = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  return rem * (Number.isFinite(size) && size > 0 ? size : ROOT_REM_FALLBACK);
}

function contentWidth(node: HTMLElement): number {
  const style = getComputedStyle(node);
  const inset =
    (Number.parseFloat(style.borderLeftWidth) || 0) +
    (Number.parseFloat(style.borderRightWidth) || 0) +
    (Number.parseFloat(style.paddingLeft) || 0) +
    (Number.parseFloat(style.paddingRight) || 0);
  return node.getBoundingClientRect().width - inset;
}

/**
 * True when the observed container's content box is at least `minRem` rem wide (matching Tailwind
 * `@container` breakpoints such as `@3xl` = 48rem). Returns `fallback` until measured so SSR and
 * hydration stay consistent.
 */
export function useContainerMinWidth<T extends HTMLElement = HTMLDivElement>(
  minRem: number,
  fallback = true,
): { ref: (node: T | null) => (() => void) | undefined; matches: boolean } {
  const [matches, setMatches] = useState(fallback);

  const ref = useCallback(
    (node: T | null) => {
      if (!node) return;
      const check = (width: number) => setMatches(width >= remToPx(minRem));
      check(contentWidth(node));
      const observer = new ResizeObserver(([entry]) => {
        if (entry) check(entry.contentRect.width);
      });
      observer.observe(node);
      return () => observer.disconnect();
    },
    [minRem],
  );

  return { ref, matches };
}
