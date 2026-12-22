"use client";

import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";

// Measured size, not a scaled viewBox, so SVG text keeps its real size.
export function useChart(points: (width: number) => number[]) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [active, setActive] = useState<number | null>(null);
  // Announce keyboard moves only: a pointer sweep would read out every day.
  const [byKey, setByKey] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      const nextWidth = entry?.contentRect.width ?? 0;
      const nextHeight = entry?.contentRect.height ?? 0;
      setSize((prev) =>
        prev.width === nextWidth && prev.height === nextHeight
          ? prev
          : { width: nextWidth, height: nextHeight },
      );
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const onPointer = (event: PointerEvent<SVGSVGElement>) => {
    const left = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const xs = points(size.width);
    let nearest = 0;
    for (let i = 1; i < xs.length; i++) {
      if (Math.abs((xs[i] ?? 0) - left) < Math.abs((xs[nearest] ?? 0) - left)) nearest = i;
    }
    setActive(nearest);
    setByKey(false);
  };

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    const last = points(size.width).length - 1;
    if (last < 0) return;
    const now = Math.min(active ?? last, last);
    const next =
      event.key === "ArrowLeft"
        ? Math.max(0, now - 1)
        : event.key === "ArrowRight"
          ? Math.min(last, now + 1)
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    setActive(next);
    setByKey(true);
  };

  return {
    ref,
    ...size,
    active,
    announce: byKey,
    handlers: {
      onPointerDown: onPointer,
      onPointerMove: onPointer,
      onPointerLeave: (event: PointerEvent<SVGSVGElement>) => {
        if (event.pointerType === "mouse") setActive(null);
      },
      onPointerCancel: () => setActive(null),
      onKeyDown,
      onFocus: () => setActive((now) => now ?? points(size.width).length - 1),
      onBlur: () => setActive(null),
    },
  };
}
