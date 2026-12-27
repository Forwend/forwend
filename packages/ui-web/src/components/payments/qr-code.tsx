"use client";

import { memo, useMemo } from "react";
import { encode } from "uqr";
import { cx } from "../../lib/cx";

export interface QrCodeProps {
  value: string;
  label: string;
  className?: string;
}

export const QrCode = memo(function QrCode({ value, label, className }: QrCodeProps) {
  const { size, path } = useMemo(() => {
    const { data, size } = encode(value, { border: 4 });
    const path = data
      .flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : "")))
      .join("");
    return { size, path };
  }, [value]);

  return (
    // Always dark modules on a light ground: scanners often fail on inverted codes.
    <svg
      data-theme="light"
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className={cx("aspect-square rounded-lg border border-line bg-surface", className)}
    >
      <path fill="var(--fw-ink)" d={path} />
    </svg>
  );
});
