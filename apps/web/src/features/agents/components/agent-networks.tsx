"use client";

import {
  Badge,
  BUTTON_VARIANTS,
  buttonClasses,
  EmptyState,
  Skeleton,
  shortAddress,
  TONES,
} from "@forwend/ui-web";
import { Network } from "lucide-react";
import Link from "next/link";
import { useGetAgentNetworksQuery } from "@/features/agents/api/agents-api";
import { X402_UNAVAILABLE } from "@/features/agents/constants/agents";
import { AGENTS_COPY as COPY } from "@/features/agents/constants/agents-copy";
import { useGetProfileTokensQuery } from "@/features/profiles/api/profiles-api";
import { apiError } from "@/shared/api/api-error";
import { LoadError } from "@/shared/components/load-error";
import { APP_ROUTES } from "@/shared/config/routes";
import { chainName, tokenKey } from "@/shared/lib/chains";

export interface AgentNetworksProps {
  profileId: string;
  live: boolean;
}

/** The networks and tokens an agent can pay this profile with now, and the wallet it pays. */
export function AgentNetworks({ profileId, live }: AgentNetworksProps) {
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
  return (
    <section aria-labelledby="agent-networks" className="fw-panel">
      <div className="fw-panel-head gap-2">
        <h2 id="agent-networks" className="text-base font-semibold text-ink">
          {COPY.networksTitle}
        </h2>
        {live ? null : <Badge tone={TONES.warning}>{COPY.testMode}</Badge>}
      </div>
      {!list ? (
        <div aria-hidden className="flex h-14 items-center px-4 sm:px-5">
          <Skeleton className="h-4 w-48" />
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          compact
          icon={Network}
          title={COPY.noNetworks}
          description={COPY.noNetworksBody(live)}
          action={
            <Link
              href={APP_ROUTES.networks}
              className={buttonClasses({ variant: BUTTON_VARIANTS.secondary })}
            >
              {COPY.acceptedAssets}
            </Link>
          }
        />
      ) : (
        <ul className="divide-y divide-line">
          {list.map((way) => {
            const chainId = Number(way.network.split(":")[1]);
            const symbol = symbols.get(tokenKey({ chainId, token: way.asset })) ?? way.extra.name;
            return (
              <li
                key={way.network + way.asset}
                className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3 sm:px-5"
              >
                <span className="font-medium text-ink">
                  {COPY.network(symbol, chainName(chainId))}
                </span>
                <span className="text-sm text-muted">
                  {COPY.payTo}{" "}
                  <code className="font-mono text-xs" title={way.payTo}>
                    {shortAddress(way.payTo)}
                  </code>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
