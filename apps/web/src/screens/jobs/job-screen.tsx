"use client";

import { Skeleton } from "@forwend/ui-web";
import { BriefcaseBusiness } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useGetJobQuery } from "@/features/jobs/api/jobs-api";
import { JobActions } from "@/features/jobs/components/job-actions";
import { JobDetail } from "@/features/jobs/components/job-detail";
import { JobRecordSkeleton } from "@/features/jobs/components/job-record";
import { PaymentStepsSkeleton } from "@/features/jobs/components/payment-step";
import { JOBS_COPY as COPY } from "@/features/jobs/constants/jobs-copy";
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

export interface JobScreenProps {
  jobId: string;
}

export function JobScreen({ jobId }: JobScreenProps) {
  const { profile } = useAppSession();
  const job = useGetJobQuery({ profileId: profile.profileId, jobId }, LIVE_QUERY);
  // Once deleted, the page waits to leave instead of saying the job is gone.
  const [deleted, setDeleted] = useState(false);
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
        figure={COPY.detail.total}
        actions={<Skeleton className="size-10" />}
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
          <p className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 sm:px-5">
            <span className="text-sm text-muted">{COPY.detail.total}</span>
            <LineSkeleton size="text-lg" className="w-24" />
          </p>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <div className="fw-panel">
            <p className={PANEL_TITLE}>{COPY.detail.linkGroup}</p>
            <div className="px-4 py-4 sm:px-5">
              <CopyValueSkeleton label={COPY.detail.linkLabel} />
            </div>
          </div>
          <JobRecordSkeleton />
          <div className="fw-panel">
            <p className={PANEL_TITLE}>{COPY.detail.client}</p>
            <div className="px-4 py-3 sm:px-5">
              <LineSkeleton size="text-sm" className="w-32" />
              <LineSkeleton size="mt-0.5 text-sm" className="w-44" />
              <LineSkeleton size="mt-0.5 text-sm" className="w-24" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
