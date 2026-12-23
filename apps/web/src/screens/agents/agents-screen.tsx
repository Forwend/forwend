"use client";

import { BUTTON_VARIANTS, buttonClasses, Skeleton } from "@forwend/ui-web";
import Link from "next/link";
import { useListAgentPaymentsInfiniteQuery } from "@/features/agents/api/agents-api";
import { AgentNetworks } from "@/features/agents/components/agent-networks";
import { AgentPayments } from "@/features/agents/components/agent-payments";
import { AgentSetup } from "@/features/agents/components/agent-setup";
import { AgentSummary } from "@/features/agents/components/agent-summary";
import { AGENTS_COPY as COPY } from "@/features/agents/constants/agents-copy";
import { PERMISSIONS, PROFILE_KINDS } from "@/features/profiles/constants/profile";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import { can, profileLabel } from "@/features/profiles/lib/profile";
import { PageTitle } from "@/shared/components/page-title";
import { docsPath } from "@/shared/config/docs-routes";

// The shell's guard keeps out roles without the invoices.read permission.
export function AgentsScreen() {
  const { profile } = useAppSession();
  const personal = profile.kind === PROFILE_KINDS.personal;
  // The same query AgentPayments reads, so one request serves both.
  const payments = useListAgentPaymentsInfiniteQuery(profile.profileId, { skip: personal });
  // Setup leads until an agent has paid; then the summary and the payments do. One placeholder holds the place until
  // the list says which, so nothing jumps.
  const loading = !payments.currentData && !payments.isError;
  const unpaid = payments.currentData?.pages[0]?.items.length === 0;
  const setup = (
    <AgentSetup
      key="setup"
      profileId={profile.profileId}
      live={profile.livemode}
      keys={can(profile, PERMISSIONS.keys)}
    />
  );
  const list = <AgentPayments key="payments" profileId={profile.profileId} />;
  return (
    // One key for the page: a profile switch starts every section afresh.
    <div key={profile.profileId} className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <PageTitle>{COPY.title}</PageTitle>
        <p className="text-sm text-muted">
          {personal ? COPY.personal : COPY.lead}{" "}
          <Link
            href={docsPath("collect/ai-agents")}
            className={buttonClasses({ variant: BUTTON_VARIANTS.link })}
          >
            {COPY.docs}
          </Link>
        </p>
      </div>
      {personal ? null : (
        <>
          <AgentNetworks
            profileId={profile.profileId}
            live={profile.livemode}
            receiver={{
              name: profile.name ?? profileLabel(profile),
              wallet: profile.walletAddress,
            }}
          />
          {loading ? (
            <div
              aria-hidden
              className="fw-panel flex flex-col gap-4 px-4 py-5 phone:-order-1 phone:pt-0 sm:px-5"
            >
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : unpaid ? (
            [setup, list]
          ) : (
            [<AgentSummary key="summary" profileId={profile.profileId} />, list, setup]
          )}
        </>
      )}
    </div>
  );
}
