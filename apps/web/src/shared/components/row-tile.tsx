import type { LucideIcon } from "lucide-react";

/** Phones only: the square tile that leads a record's row, with the icon of its kind. */
export function RowTile({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="hidden phone:grid phone:shrink-0 phone:place-items-center phone:fw-row-tile phone:bg-surface-2">
      <Icon aria-hidden className="size-5 text-ink" />
    </span>
  );
}
