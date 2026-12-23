import type { CSSProperties } from "react";
import { cx } from "../../../lib/cx";

export interface BigAmountProps {
  value: string; // formatted, such as "18,420.50"
  unit?: string;
  className?: string;
}

/** A headline figure: the cents and unit step back so the size reads first; on a phone, by color alone. */
export function BigAmount({ value, unit, className }: BigAmountProps) {
  const [whole, cents] = value.split(".");
  return (
    <span
      data-money
      style={{ "--chars": value.length } as CSSProperties}
      className={cx(
        "inline-flex items-baseline gap-2 font-medium tracking-[-0.04em] text-ink tabular-nums",
        className,
      )}
    >
      <span>
        {whole}
        {cents !== undefined ? (
          <span className="text-[0.6em] tracking-[-0.02em] text-subtle phone:text-[1em] phone:tracking-[inherit] phone:text-muted">
            .{cents}
          </span>
        ) : null}
      </span>
      {unit ? (
        <span className="text-[0.32em] font-normal tracking-normal text-subtle phone:text-base phone:text-muted">
          {unit}
        </span>
      ) : null}
    </span>
  );
}
