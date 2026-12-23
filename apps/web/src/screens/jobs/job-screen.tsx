"use client";

import { PAYMENT_STATUS, Skeleton } from "@forwend/ui-web";
import { BriefcaseBusiness } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { jobsApi, useGetJobQuery } from "@/features/jobs/api/jobs-api";
import { JobActions } from "@/features/jobs/components/job-actions";
import { JobDetail } from "@/features/jobs/components/job-detail";
import { JobRecordSkeleton } from "@/features/jobs/components/job-record";
import { PaymentStepsSkeleton } from "@/features/jobs/components/payment-step";
import { JOBS_COPY as COPY } from "@/features/jobs/constants/jobs-copy";
import { isPendingChange } from "@/features/jobs/lib/jobs";
import type { Job } from "@/features/jobs/types/jobs";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import { notFound } from "@/shared/api/api-error";
import { CopyValueSkeleton } from "@/shared/components/copy-value";
import { DetailHeaderSkeleton } from "@/shared/components/detail-header";
import { LoadError } from "@/shared/components/load-error";
import { RecordLink } from "@/shared/components/record-link";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { LIVE_QUERY } from "@/shared/config/refresh";
import { APP_ROUTES } from "@/shared/config/routes";
import { PANEL_TITLE } from "@/shared/constants/panel";

// Only settled and canceled are terminal: StatusFilterSQL collapses confirming-past-close and reopenable expired invoices into "expired".
const FINAL_JOB_PAYMENT_STATUSES: ReadonlySet<string> = new Set([
  PAYMENT_STATUS.settled,
  PAYMENT_STATUS.canceled,
]);

function isJobFinal(job: Job): boolean {
  return (
    Boolean(job.acceptedAt) &&
    job.payments.length > 0 &&
    job.payments.every(
      (p) =>
        !isPendingChange(p) &&
        p.invoiceId !== null &&
        p.status !== null &&
        FINAL_JOB_PAYMENT_STATUSES.has(p.status),
    )
  );
}

export interface JobScreenProps {
  jobId: string;
}

export function JobScreen({ jobId }: JobScreenProps) {
  const { profile } = useAppSession();
  // Once deleted, the page waits to leave instead of saying the job is gone.
  const [deleted, setDeleted] = useState(false);
  const queryArg = { profileId: profile.profileId, jobId };
  const cached = jobsApi.endpoints.getJob.useQueryState(queryArg);
  const job = useGetJobQuery(queryArg, {
    ...LIVE_QUERY,
    pollingInterval:
      deleted || (cached.currentData && isJobFinal(cached.currentData))
        ? 0
        : LIVE_QUERY.pollingInterval,
  });
  // The client's acceptance beat a delete: the menu and dialog go, so focus moves to the heading.
  const [tooLate, setTooLate] = useState(false);
  const heading = useRef<HTMLSpanElement>(null);
  const data = job.currentData;
  const accepted = Boolean(data?.acceptedAt);
  useEffect(() => {
    if (tooLate && accepted) {
      heading.current?.focus();
      setTooLate(false);
    }
  }, [tooLate, accepted]);

  if (data && !deleted) {
    return (
      <JobDetail
        profileId={profile.profileId}
        job={data}
        titleRef={heading}
        actions={
          data.acceptedAt ? null : (
            <JobActions
              profileId={profile.profileId}
              job={data}
              onDeleted={() => setDeleted(true)}
              onTooLate={() => setTooLate(true)}
            />
          )
        }
      />
    );
  }
  return notFound(job.error) && !deleted ? (
    <p className="text-muted">
      {COPY.gone} <RecordLink href={APP_ROUTES.jobs}>{COPY.backToList}</RecordLink>
    </p>
  ) : job.isError && !deleted ? (
    <LoadError message={COPY.failed} onRetry={() => void job.refetch()} retrying={job.isFetching} />
  ) : (
    <div className="flex flex-col gap-6">
      <DetailHeaderSkeleton
        back={{ href: APP_ROUTES.jobs, label: COPY.title }}
        icon={<BriefcaseBusiness aria-hidden />}
        badge
        figure={COPY.detail.total}
        actions={
          <>
            <Skeleton className="sm:hidden" />
            <Skeleton className="sm:hidden" />
            <Skeleton className="size-10" />
          </>
        }
      />
      <div
        aria-hidden
        className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]"
      >
        <div className="fw-panel">
          <p className={PANEL_TITLE}>{COPY.detail.payments}</p>
          <ol className="pt-1">
            <PaymentStepsSkeleton count={2} />
          </ol>
          <p className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 phone:hidden sm:px-5">
            <span className="text-sm text-muted">{COPY.detail.total}</span>
            <LineSkeleton size="text-lg" className="w-24" />
          </p>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <div className="fw-panel phone:hidden">
            <p className={PANEL_TITLE}>{COPY.detail.linkGroup}</p>
            <div className="px-4 py-4 sm:px-5">
              <CopyValueSkeleton label={COPY.detail.linkLabel} />
            </div>
          </div>
          <JobRecordSkeleton />
          <div className="fw-panel phone:-order-1">
            <p className={PANEL_TITLE}>{COPY.detail.client}</p>
            <div className="px-4 py-3 phone:pt-1 sm:px-5">
              <LineSkeleton size="text-sm phone:text-base" className="w-32" />
              <LineSkeleton size="mt-0.5 text-sm" className="w-44" />
              <LineSkeleton size="mt-0.5 text-sm phone:hidden" className="w-24" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
