import { Bot, CircleHelp, Link2, type LucideIcon, Store, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { AGENTS_COPY } from "@/features/agents/constants/agents-copy";
import { BreakdownCard } from "@/features/analytics/components/breakdown-card";
import { ANALYTICS_SOURCES } from "@/features/analytics/constants/analytics";
import { ANALYTICS_COPY as COPY } from "@/features/analytics/constants/analytics-copy";
import { analyticsHref } from "@/features/analytics/lib/analytics";
import type { Analytics, AnalyticsRange } from "@/features/analytics/types/analytics";
import { CHECKOUT_COPY } from "@/features/checkout/constants/checkout-copy";
import { INVOICES_COPY, REQUESTS_COPY } from "@/features/invoices/constants/invoices-copy";
import { LINKS_COPY } from "@/features/links/constants/links-copy";
import { SOURCE_ICONS } from "@/features/payments/constants/payments";
import { profileLabel } from "@/features/profiles/lib/profile";
import type { Profile } from "@/features/profiles/types/profile";
import { TokenIcon } from "@/shared/components/chains/token-mark";
import { APP_ROUTES } from "@/shared/config/routes";
import { chainName, iconOf, tokenKey } from "@/shared/lib/chains";

const SOURCES: Readonly<Record<string, { label: string; icon: LucideIcon }>> = {
  [ANALYTICS_SOURCES.invoice]: { label: INVOICES_COPY.invoices, icon: SOURCE_ICONS.invoice },
  [ANALYTICS_SOURCES.checkout]: { label: CHECKOUT_COPY.title, icon: SOURCE_ICONS.checkout },
  [ANALYTICS_SOURCES.request]: { label: REQUESTS_COPY.invoices, icon: SOURCE_ICONS.request },
  [ANALYTICS_SOURCES.paymentLink]: { label: LINKS_COPY.title, icon: SOURCE_ICONS.payment_link },
  [ANALYTICS_SOURCES.agent]: { label: AGENTS_COPY.title, icon: Bot },
};
const OTHER_SOURCE = { label: COPY.otherSource, icon: CircleHelp };

function tile(Icon: LucideIcon): ReactNode {
  return (
    <span className="grid size-9 place-items-center rounded-sm bg-surface-2 text-muted">
      <Icon aria-hidden className="size-[var(--fw-icon-md)]" />
    </span>
  );
}

export interface BreakdownsProps {
  data: Analytics | undefined; // undefined while it loads
  range: AnalyticsRange;
  profiles: readonly Profile[];
  loadingAll: boolean; // what the page will show, for the placeholders
  loadingStores: boolean;
  onProfile: (profileId: string) => void;
}

/** The volume by profile or store first, as those rows lead down, then by source, token and payment link. */
export function Breakdowns({
  data,
  range,
  profiles,
  loadingAll,
  loadingStores,
  onProfile,
}: BreakdownsProps) {
  const byProfile = data?.profiles.map((part) => {
    const profile = profiles.find((p) => p.profileId === part.profileId);
    return {
      id: part.profileId,
      label: profile ? profileLabel(profile) : COPY.newProfile,
      icon: tile(UserRound),
      part,
      open: profile ? () => onProfile(part.profileId) : undefined,
    };
  });
  const byStore = data?.stores.map((part) => ({
    id: part.storeId ?? "",
    label: part.name ?? COPY.noStore,
    icon: tile(Store),
    part,
    open: part.storeId ? analyticsHref(range, { storeId: part.storeId }) : undefined,
  }));
  const bySource = data?.sources.map((part) => {
    const { label, icon } = iconOf(SOURCES, part.source) ?? OTHER_SOURCE;
    return { id: part.source, label, icon: tile(icon), part };
  });
  const byToken = data?.tokens.map((part) => ({
    id: tokenKey(part),
    label: COPY.tokenOn(part.symbol, chainName(part.chainId)),
    icon: <TokenIcon chainId={part.chainId} symbol={part.symbol} />,
    part,
  }));
  const byLink = data?.links.map((part) => ({
    id: part.linkId,
    label: part.title,
    icon: tile(Link2),
    part,
    open: `${APP_ROUTES.links}/${part.linkId}`,
  }));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
      {(data ? data.profiles.length > 0 : loadingAll) ? (
        <BreakdownCard id="analytics-profiles" title={COPY.profiles} rows={byProfile} />
      ) : null}
      {(data ? data.stores.length > 1 : loadingStores) ? (
        <BreakdownCard id="analytics-stores" title={COPY.stores} rows={byStore} />
      ) : null}
      <BreakdownCard id="analytics-sources" title={COPY.sources} rows={bySource} />
      <BreakdownCard id="analytics-tokens" title={COPY.tokens} rows={byToken} />
      {byLink ? <BreakdownCard id="analytics-links" title={COPY.links} rows={byLink} /> : null}
    </div>
  );
}
