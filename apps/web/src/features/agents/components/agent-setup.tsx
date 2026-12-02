import { BUTTON_SIZES, BUTTON_VARIANTS, buttonClasses, CodeBlock, Tabs } from "@forwend/ui-web";
import Link from "next/link";
import type { ReactNode } from "react";
import { AGENTS_COPY as COPY } from "@/features/agents/constants/agents-copy";
import { APP_ROUTES } from "@/shared/config/routes";

export interface AgentSetupProps {
  profileId: string;
  live: boolean;
  /** Whether the person may make API keys, so the page can send them to Developers. */
  keys: boolean;
}

const FRAMEWORKS = [
  { value: "express", label: "Express", code: COPY.routeCode.express },
  { value: "next", label: "Next.js", code: COPY.routeCode.next },
  { value: "hono", label: "Hono", code: COPY.routeCode.hono },
] as const;

/** The three steps to a paid route, filled in with this profile's own ID and key mode. */
export function AgentSetup({ profileId, live, keys }: AgentSetupProps) {
  return (
    <section aria-labelledby="agent-setup" className="fw-panel">
      <div className="fw-panel-head">
        <h2 id="agent-setup" className="text-base font-semibold text-ink">
          {COPY.setupTitle}
        </h2>
      </div>
      {/* The order is the setup's: each step needs the one before it. */}
      <ol className="flex flex-col gap-7 px-4 py-5 sm:px-5">
        <Step number={1} title={keys ? COPY.steps.key : COPY.steps.askKey}>
          {keys ? (
            <Link
              href={APP_ROUTES.developers}
              className={buttonClasses({
                variant: BUTTON_VARIANTS.secondary,
                size: BUTTON_SIZES.sm,
              })}
            >
              {COPY.makeKey}
            </Link>
          ) : null}
        </Step>
        <Step number={2} title={COPY.steps.env}>
          <CodeBlock code={COPY.envCode(profileId, live)} language=".env" />
        </Step>
        <Step number={3} title={COPY.steps.route}>
          <Tabs
            label={COPY.frameworks}
            items={FRAMEWORKS.map((f) => ({
              value: f.value,
              label: f.label,
              content: <CodeBlock code={f.code} language="TypeScript" />,
            }))}
          />
          <p className="text-sm text-muted">{COPY.release}</p>
        </Step>
      </ol>
    </section>
  );
}

function Step({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children?: ReactNode;
}) {
  return (
    <li className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 gap-y-3">
      <span
        aria-hidden
        className="grid size-7 place-items-center rounded-pill bg-surface-2 text-sm font-semibold text-ink tabular-nums"
      >
        {number}
      </span>
      <p className="self-center font-medium text-ink">{title}</p>
      {children ? (
        <div className="col-start-2 flex min-w-0 flex-col items-start gap-3 [&>*]:w-full [&>a]:w-auto">
          {children}
        </div>
      ) : null}
    </li>
  );
}
