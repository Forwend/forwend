import type { LucideIcon } from "lucide-react";
import { ChainBadge } from "@/shared/components/chains/chain-badge";

export interface RowTileProps {
  icon: LucideIcon;
  chainId?: number; // its logo sits on the corner; the row names the network too (NetworkWords)
  small?: boolean; // in a table's cell
}

/** What leads a record's row: the icon of its kind, round on wide screens and a square tile on phones. */
export function RowTile({ icon: Icon, chainId, small = false }: RowTileProps) {
  return (
    <span
      className={`relative grid shrink-0 place-items-center rounded-pill bg-surface-2 text-muted ${small ? "size-7" : "size-9 phone:fw-row-tile phone:text-ink phone:[&>svg]:size-5"}`}
    >
      <Icon aria-hidden className="size-[var(--fw-icon-sm)]" />
      {chainId === undefined ? null : <ChainBadge chainId={chainId} />}
    </span>
  );
}

/** A table's first cell: the tile and the record's name. */
export function RowName({ icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <RowTile icon={icon} small />
      <span className="truncate font-medium text-ink">{children}</span>
    </span>
  );
}
