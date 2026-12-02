"use client";

import { BUTTON_VARIANTS, buttonClasses } from "@forwend/ui-web";
import Link from "next/link";
import { AgentNetworks } from "@/features/agents/components/agent-networks";
import { AgentPayments } from "@/features/agents/components/agent-payments";
import { AgentSetup } from "@/features/agents/components/agent-setup";
import { AGENTS_COPY as COPY } from "@/features/agents/constants/agents-copy";
import { PERMISSIONS, PROFILE_KINDS } from "@/features/profiles/constants/profile";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import { can } from "@/features/profiles/lib/profile";
import { PageTitle } from "@/shared/components/page-title";
import { docsPath } from "@/shared/config/docs-routes";

// The shell's guard keeps out roles without the invoices.read permission.
export function AgentsScreen() {
  const { profile } = useAppSession();
  const personal = profile.kind === PROFILE_KINDS.personal;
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
          <AgentSetup
            profileId={profile.profileId}
            live={profile.livemode}
            keys={can(profile, PERMISSIONS.keys)}
          />
          <AgentNetworks profileId={profile.profileId} live={profile.livemode} />
          <AgentPayments profileId={profile.profileId} />
        </>
      )}
    </div>
  );
}
