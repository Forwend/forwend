import { buttonClasses, EmptyState } from "@forwend/ui-web";
import { IdCard } from "lucide-react";
import Link from "next/link";
import { PERMISSIONS } from "@/features/profiles/constants/profile";
import { BILLING_DETAILS_COPY } from "@/features/profiles/constants/profiles-copy";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import { billingDetailsHref, can } from "@/features/profiles/lib/profile";
import type { BillingThen } from "@/features/profiles/types/profile";

export interface BillingNeededProps {
  why: string;
  then: BillingThen;
}

/** A page that needs the profile's billing details before it can show its form. */
export function BillingNeeded({ why, then }: BillingNeededProps) {
  const { profile } = useAppSession();
  const adds = can(profile, PERMISSIONS.billingWrite);
  return (
    <EmptyState
      page
      icon={IdCard}
      title={BILLING_DETAILS_COPY.needed.title}
      description={adds ? why : `${why} ${BILLING_DETAILS_COPY.needed.ask}`}
      action={
        adds ? (
          <Link href={billingDetailsHref(then)} className={buttonClasses({ size: "sm" })}>
            {BILLING_DETAILS_COPY.needed.action}
          </Link>
        ) : undefined
      }
    />
  );
}
