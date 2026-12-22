import type { ReactNode } from "react";

export interface ChartTipProps {
  left: number; // the point it names, in the chart's pixels
  top: number;
  width: number; // the chart's, which the box stays inside
  children: ReactNode;
}

/** The floating readout over a chart's active point. Hidden from assistive technology: the chart announces it. */
export function ChartTip({ left, top, width, children }: ChartTipProps) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute top-0 left-0 z-10 flex flex-col gap-0.5 rounded-lg border border-line bg-surface px-3 py-2 shadow-lg transition-transform duration-[var(--fw-duration-fast)] ease-[var(--fw-ease-out)] motion-safe:animate-[fw-fade-in_var(--fw-duration-fast)_var(--fw-ease-out)]"
      style={{
        transform: `translate(clamp(0px, calc(${left}px - 50%), calc(${width}px - 100%)), max(-0.5rem, calc(${top}px - 100% - 0.875rem)))`,
      }}
    >
      {children}
    </div>
  );
}
