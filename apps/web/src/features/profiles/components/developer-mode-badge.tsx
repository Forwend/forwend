"use client";

import { Badge, cx, TONES, Tooltip } from "@forwend/ui-web";
import { FlaskConical } from "lucide-react";
import Link from "next/link";
import { PERMISSIONS } from "@/features/profiles/constants/profile";
import { DEVELOPER_MODE_COPY as COPY } from "@/features/profiles/constants/profiles-copy";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import { can } from "@/features/profiles/lib/profile";
import { APP_ROUTES } from "@/shared/config/routes";

const TRIGGER =
  "inline-flex shrink-0 rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

export interface DeveloperModeBadgeProps {
  className?: string;
  short?: boolean; // phones show only the flask, so the page's name beside it fits; its name stays for screen readers
}

/** Shown while the profile is in Developer mode, so testnet money never passes for real money. */
export function DeveloperModeBadge({ className, short = false }: DeveloperModeBadgeProps) {
  const { profile } = useAppSession();
  if (profile.livemode) return null;
  const badge = (
    <Badge tone={TONES.warning}>
      <FlaskConical aria-hidden className="size-3.5" />
      <span className={short ? "max-sm:sr-only" : undefined}>{COPY.badge}</span>
    </Badge>
  );
  return (
    <Tooltip content={COPY.badgeHint}>
      {can(profile, PERMISSIONS.tokensWrite) ? (
        <Link
          href={APP_ROUTES.developerMode}
          className={cx(TRIGGER, "hover:opacity-80", className)}
        >
          {badge}
        </Link>
      ) : (
        <button type="button" className={cx(TRIGGER, className)}>
          {badge}
        </button>
      )}
    </Tooltip>
  );
}
