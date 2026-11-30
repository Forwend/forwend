import { LINK_STATES } from "@/features/links/constants/links";
import { LINKS_COPY as COPY } from "@/features/links/constants/links-copy";
import type { Link, LinkRow, LinkState } from "@/features/links/types/links";

export function linkState(link: LinkRow, now: number): LinkState {
  if (!link.active) return LINK_STATES.off;
  if (link.endsAt && Date.parse(link.endsAt) < now) return LINK_STATES.ended;
  if (link.maxPayments !== null && link.paid + (link.reserved ?? 0) >= link.maxPayments)
    return LINK_STATES.full;
  if (link.ready === false) return LINK_STATES.notReady;
  return LINK_STATES.on;
}

export function amountLabel(link: Pick<Link, "amountUsd" | "minUsd" | "maxUsd">): string {
  if (link.amountUsd) return COPY.fixed(link.amountUsd);
  if (link.minUsd && link.maxUsd) return COPY.range(link.minUsd, link.maxUsd);
  if (link.minUsd) return COPY.from(link.minUsd);
  if (link.maxUsd) return COPY.upTo(link.maxUsd);
  return COPY.anyAmount;
}

export function linkAddress(origin: string, slug: string): string {
  return `${origin}/l/${slug}`;
}

/** The last day a link works, as the API keeps it: its end, the day's last second in UTC. */
export function endsAtOf(day: string): string {
  return `${day}T23:59:59Z`;
}
