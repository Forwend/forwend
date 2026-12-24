"use client";

import { Skeleton } from "@forwend/ui-web";
import { useSearchParams } from "next/navigation";
import { useGetBillingDetailsQuery } from "@/features/profiles/api/profiles-api";
import { BillingDetailsForm } from "@/features/profiles/components/billing-details-form";
import { FeesPaidBySetting } from "@/features/profiles/components/fees-paid-by";
import { BILLING_THEN, PROFILE_KINDS } from "@/features/profiles/constants/profile";
import { BILLING_DETAILS_COPY as COPY } from "@/features/profiles/constants/profiles-copy";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import { LoadError } from "@/shared/components/load-error";
import { PhoneActionSkeleton } from "@/shared/components/phone-action-skeleton";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { SETTINGS_TITLE } from "@/shared/components/settings-group";
import { FlowBar } from "@/shared/components/step-form";
import { APP_ROUTES } from "@/shared/config/routes";
import { PANEL_TITLE } from "@/shared/constants/panel";

export function BillingDetailsScreen() {
  const { profile } = useAppSession();
  const details = useGetBillingDetailsQuery(profile.profileId);
  // Only known places, never a URL from the query.
  const then = useSearchParams().get(BILLING_THEN.param);
  const next =
    then === BILLING_THEN.newInvoice
      ? APP_ROUTES.newInvoice
      : then === BILLING_THEN.newJob
        ? APP_ROUTES.newJob
        : then === BILLING_THEN.checkout
          ? APP_ROUTES.checkout
          : then === BILLING_THEN.transactions
            ? APP_ROUTES.transactions
            : APP_ROUTES.home;
  return (
    <div data-phone-flow className="flex flex-col gap-6">
      <FlowBar title={COPY.title} cancelHref={APP_ROUTES.settings} cancel={COPY.cancel} />
      <h1 className={SETTINGS_TITLE}>{COPY.title}</h1>
      {details.isError ? (
        <LoadError
          message={COPY.loadFailed}
          retrying={details.isFetching}
          onRetry={() => void details.refetch()}
        />
      ) : details.currentData === undefined ? (
        <FormSkeleton />
      ) : (
        // A new form per profile, so a profile switch never keeps the last one's values.
        <BillingDetailsForm
          key={profile.profileId}
          profileId={profile.profileId}
          saved={details.currentData}
          next={next}
          business={profile.kind === PROFILE_KINDS.merchant}
        />
      )}
      <FeesPaidBySetting profile={profile} />
    </div>
  );
}

function FormSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-6">
      {[
        { title: COPY.contactGroup, fields: ["name", "email"] },
        { title: COPY.addressGroup, fields: ["address", "country", "taxId"] },
      ].map(({ title, fields }) => (
        <div key={title} className="fw-panel">
          <p className={PANEL_TITLE}>{title}</p>
          <div className="grid gap-5 p-4 sm:grid-cols-2 sm:p-5">
            {fields.map((field) => (
              <span
                key={field}
                className={`flex flex-col gap-1.5 ${field === "address" ? "sm:col-span-2" : ""}`}
              >
                <LineSkeleton size="text-sm" className="w-28" />
                <Skeleton
                  className={
                    field === "address"
                      ? "h-20 phone:h-24.75 phone:rounded-field"
                      : "h-10 phone:h-11 phone:rounded-field"
                  }
                />
              </span>
            ))}
          </div>
        </div>
      ))}
      <Skeleton className="h-10 w-32 phone:hidden" />
      <PhoneActionSkeleton />
      <p className="min-h-5" />
    </div>
  );
}
