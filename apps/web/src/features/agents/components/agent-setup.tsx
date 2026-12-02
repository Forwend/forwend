import { BUTTON_VARIANTS, buttonClasses, CodeBlock } from "@forwend/ui-web";
import Link from "next/link";
import { AGENTS_COPY as COPY } from "@/features/agents/constants/agents-copy";
import { CopyValue } from "@/shared/components/copy-value";
import { APP_ROUTES } from "@/shared/config/routes";

export interface AgentSetupProps {
  profileId: string;
  live: boolean;
  /** Whether the person may make API keys, so the page can send them to Developers. */
  keys: boolean;
}

/** The one-line setup, filled in with this profile's own ID and key mode. */
export function AgentSetup({ profileId, live, keys }: AgentSetupProps) {
  return (
    <section
      aria-labelledby="agent-setup"
      className="fw-panel flex flex-col gap-4 px-4 py-4 sm:px-5"
    >
      <div className="flex flex-col gap-1">
        <h2 id="agent-setup" className="text-base font-semibold text-ink">
          {COPY.setupTitle}
        </h2>
        <p className="text-sm text-muted">
          {COPY.setupBody}{" "}
          {keys ? (
            <Link
              href={APP_ROUTES.developers}
              className={buttonClasses({ variant: BUTTON_VARIANTS.link })}
            >
              {COPY.makeKey}
            </Link>
          ) : null}
        </p>
      </div>
      <CopyValue
        label={COPY.profileId}
        value={profileId}
        hint={COPY.profileIdHint}
        copyLabel={COPY.copyProfileId}
      />
      <CodeBlock code={COPY.envCode(profileId, live)} language=".env" />
      <CodeBlock code={COPY.routeCode} language="TypeScript" />
    </section>
  );
}
