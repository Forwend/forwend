import { TrendingDown, TrendingUp } from "lucide-react";
import { ANALYTICS_COPY as COPY } from "@/features/analytics/constants/analytics-copy";
import { changeSize } from "@/features/analytics/lib/analytics";

export interface ChangeTextProps {
  basisPoints: number | null;
  points?: boolean; // the difference of two rates, not a percentage of one
}

/** "+12.4%" with its direction; nothing when the period before has nothing to compare with. */
export function ChangeText({ basisPoints, points }: ChangeTextProps) {
  if (basisPoints === null) return null;
  const size = changeSize(basisPoints);
  const text = points ? COPY.points(size) : `${size}%`;
  if (size === "0") return <span className="text-muted tabular-nums">{text}</span>;
  const up = basisPoints > 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap ${up ? "text-success" : "text-danger"}`}
    >
      <Icon aria-hidden className="size-[var(--fw-icon-sm)]" />
      <span className="tabular-nums">
        {up ? "+" : "−"}
        {text}
      </span>
    </span>
  );
}
