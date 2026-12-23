import { Link2, type LucideIcon, Store, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { AGENTS_COPY } from "@/features/agents/constants/agents-copy";
import { BreakdownCard, type BreakdownRow } from "@/features/analytics/components/breakdown-card";
import { BusyGrid } from "@/features/analytics/components/busy-grid";
import { PhoneBreakdown } from "@/features/analytics/components/phone-breakdown";
import { SourceDonut } from "@/features/analytics/components/source-donut";
import { TokenColumns } from "@/features/analytics/components/token-columns";
import { ANALYTICS_SOURCES } from "@/features/analytics/constants/analytics";
import { ANALYTICS_COPY as COPY } from "@/features/analytics/constants/analytics-copy";
import { analyticsHref } from "@/features/analytics/lib/analytics";
import type { Analytics, AnalyticsRange } from "@/features/analytics/types/analytics";
import { CHECKOUT_COPY } from "@/features/checkout/constants/checkout-copy";
import { INVOICES_COPY, REQUESTS_COPY } from "@/features/invoices/constants/invoices-copy";
import { LINKS_COPY } from "@/features/links/constants/links-copy";
import { profileLabel } from "@/features/profiles/lib/profile";
import type { Profile } from "@/features/profiles/types/profile";
import { TokenIcon } from "@/shared/components/chains/token-mark";
import { APP_ROUTES } from "@/shared/config/routes";
import { chainName, iconOf, tokenKey } from "@/shared/lib/chains";

// A kind keeps its color whatever its rank.
const SOURCES: Readonly<Record<string, { label: string; color: string }>> = {
  [ANALYTICS_SOURCES.invoice]: { label: INVOICES_COPY.invoices, color: "var(--fw-chart-1)" },
  [ANALYTICS_SOURCES.checkout]: { label: CHECKOUT_COPY.title, color: "var(--fw-chart-3)" },
  [ANALYTICS_SOURCES.request]: { label: REQUESTS_COPY.invoices, color: "var(--fw-chart-5)" },
  [ANALYTICS_SOURCES.paymentLink]: { label: LINKS_COPY.title, color: "var(--fw-chart-2)" },
  [ANALYTICS_SOURCES.agent]: { label: AGENTS_COPY.title, color: "var(--fw-chart-4)" },
};
const OTHER_SOURCE = { label: COPY.otherSource, color: "var(--fw-line-strong)" };

function tile(Icon: LucideIcon): ReactNode {
  return (
    <span className="grid size-9 place-items-center rounded-sm bg-surface-2 text-muted phone:size-11 phone:rounded-md">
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

/** The volume by profile or store first, as those rows lead down; then by source and token, by time, and by link. */
export function Breakdowns({
  data,
  range,
  profiles,
  loadingAll,
  loadingStores,
  onProfile,
}: BreakdownsProps) {
  const byProfile: BreakdownRow[] | undefined = data?.profiles.map((part) => {
    const profile = profiles.find((p) => p.profileId === part.profileId);
    return {
      id: part.profileId,
      label: profile ? profileLabel(profile) : COPY.newProfile,
      icon: tile(UserRound),
      part,
      open: profile ? () => onProfile(part.profileId) : undefined,
    };
  });
  const byStore: BreakdownRow[] | undefined = data?.stores.map((part) => ({
    id: part.storeId ?? "",
    label: part.name ?? COPY.noStore,
    icon: tile(Store),
    part,
    open: part.storeId ? analyticsHref(range, { storeId: part.storeId }) : undefined,
  }));
  const bySource = data?.sources.map((part) => {
    return { id: part.source, part, ...(iconOf(SOURCES, part.source) ?? OTHER_SOURCE) };
  });
  const byToken = data?.tokens.map((part) => ({
    id: tokenKey(part),
    symbol: part.symbol,
    network: chainName(part.chainId),
    icon: <TokenIcon chainId={part.chainId} symbol={part.symbol} />,
    part,
  }));
  const byLink: BreakdownRow[] | undefined = data?.links.map((part) => ({
    id: part.linkId,
    label: part.title,
    icon: tile(Link2),
    part,
    open: `${APP_ROUTES.links}/${part.linkId}`,
  }));
  const plain = (rows: typeof byStore) => (rows ?? []).map(({ icon: _, ...row }) => row);
  const lists = data && [
    { value: "profiles", label: COPY.lists.profiles, rows: plain(byProfile) },
    {
      value: "stores",
      label: COPY.lists.stores,
      rows: data.stores.length > 1 ? plain(byStore) : [],
    },
    { value: "sources", label: COPY.lists.sources, rows: bySource ?? [] },
    {
      value: "tokens",
      label: COPY.lists.tokens,
      rows: (byToken ?? []).map((t) => ({ ...t, label: `${t.symbol} on ${t.network}` })),
    },
    { value: "links", label: COPY.lists.links, rows: plain(byLink) },
  ];
  return (
    <>
      <div className="hidden phone:block">
        <PhoneBreakdown lists={lists} />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 phone:hidden lg:grid-cols-[repeat(2,minmax(0,1fr))]">
        {(data ? data.profiles.length > 0 : loadingAll) ? (
          <BreakdownCard id="analytics-profiles" title={COPY.profiles} rows={byProfile} />
        ) : null}
        {(data ? data.stores.length > 1 : loadingStores) ? (
          <BreakdownCard id="analytics-stores" title={COPY.stores} rows={byStore} />
        ) : null}
        <SourceDonut
          id="analytics-sources"
          title={COPY.sources}
          rows={bySource}
          payments={data?.figures.payments ?? 0}
        />
        <TokenColumns id="analytics-tokens" title={COPY.tokens} columns={byToken} />
        <BusyGrid id="analytics-busy" title={COPY.busy} slots={data?.busy} />
        {byLink ? <BreakdownCard id="analytics-links" title={COPY.links} rows={byLink} /> : null}
      </div>
    </>
  );
}
