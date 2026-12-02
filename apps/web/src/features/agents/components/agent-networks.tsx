"use client";

import { Badge, BUTTON_VARIANTS, buttonClasses, Skeleton, TONES, Tooltip } from "@forwend/ui-web";
import Link from "next/link";
import { useGetAgentNetworksQuery } from "@/features/agents/api/agents-api";
import { X402_UNAVAILABLE } from "@/features/agents/constants/agents";
import { AGENTS_COPY as COPY } from "@/features/agents/constants/agents-copy";
import { useGetProfileTokensQuery } from "@/features/profiles/api/profiles-api";
import { apiError } from "@/shared/api/api-error";
import { MoneyChip } from "@/shared/components/chains/money-chip";
import { LoadError } from "@/shared/components/load-error";
import { APP_ROUTES } from "@/shared/config/routes";
import { tokenKey } from "@/shared/lib/chains";

export interface AgentNetworksProps {
  profileId: string;
  live: boolean;
  /** Who the agents pay: the profile's name, and its wallet until the networks name it. */
  receiver: { name: string; wallet: string | null };
}

/** What agents pay with, one token on its network per chip, and who receives it. */
export function AgentNetworks({ profileId, live, receiver }: AgentNetworksProps) {
  const networks = useGetAgentNetworksQuery(profileId);
  const tokens = useGetProfileTokensQuery(profileId);
  const symbols = new Map((tokens.currentData ?? []).map((t) => [tokenKey(t), t.symbol]));
  // The server answers x402_unavailable without a facilitator, and while it can't reach it: both may pass.
  if (networks.isError && !networks.currentData) {
    return (
      <LoadError
        message={
          apiError(networks.error).code === X402_UNAVAILABLE
            ? COPY.unavailable
            : COPY.networksFailed
        }
        retrying={networks.isFetching}
        onRetry={() => void networks.refetch()}
      />
    );
  }
  const list = networks.currentData;
  const wallet = list?.[0]?.payTo ?? receiver.wallet;
  return (
    <section
      aria-labelledby="agent-networks"
      className="fw-panel flex flex-col gap-4 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-8 sm:px-5"
    >
      <div className="flex min-w-0 flex-col gap-2.5">
        <div className="flex items-center gap-2">
          <h2 id="agent-networks" className="text-sm font-medium text-ink">
            {COPY.networksTitle}
          </h2>
          {live ? null : <Badge tone={TONES.warning}>{COPY.testMode}</Badge>}
        </div>
        {!list ? (
          <div aria-hidden className="flex gap-2">
            <Skeleton className="h-8 w-36 rounded-pill" />
            <Skeleton className="h-8 w-36 rounded-pill" />
          </div>
        ) : list.length === 0 ? (
          <p className="text-sm text-muted">
            {COPY.noNetworks} {COPY.noNetworksBody(live)}{" "}
            <Link
              href={APP_ROUTES.networks}
              className={buttonClasses({ variant: BUTTON_VARIANTS.link })}
            >
              {COPY.acceptedAssets}
            </Link>
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {list.map((way) => {
              const chainId = Number(way.network.split(":")[1]);
              const symbol = symbols.get(tokenKey({ chainId, token: way.asset })) ?? way.extra.name;
              return (
                <li key={way.network + way.asset}>
                  <MoneyChip chainId={chainId} symbol={symbol} chainBadge />
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {wallet ? (
        <div className="flex min-w-0 flex-col gap-2.5 sm:items-end">
          <p className="text-sm font-medium text-ink">{COPY.payTo}</p>
          <Tooltip content={COPY.wallet(wallet)}>
            <button
              type="button"
              className="h-8 max-w-full truncate rounded-sm text-left text-base font-semibold text-ink underline decoration-line decoration-dotted underline-offset-4 outline-none hover:decoration-muted focus-visible:outline-2 focus-visible:outline-focus sm:text-right"
            >
              {receiver.name}
            </button>
          </Tooltip>
        </div>
      ) : null}
    </section>
  );
}
