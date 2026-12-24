"use client";

import {
  Button,
  type ButtonSize,
  buttonClasses,
  EmptyState,
  Money,
  SearchField,
} from "@forwend/ui-web";
import { BriefcaseBusiness, Check, CircleDashed, Clock, Plus } from "lucide-react";
import Link from "next/link";
import { useListJobsInfiniteQuery } from "@/features/jobs/api/jobs-api";
import { JOBS_COPY as COPY } from "@/features/jobs/constants/jobs-copy";
import type { JobSummary } from "@/features/jobs/types/jobs";
import { DataTable, DataTableSkeleton } from "@/shared/components/data-table";
import { ListToolbar } from "@/shared/components/list-toolbar";
import { LoadError } from "@/shared/components/load-error";
import { NoMatch } from "@/shared/components/no-match";
import { PageTitle } from "@/shared/components/page-title";
import { PhoneBarCreate } from "@/shared/components/phone-bar";
import { RowName, RowTile } from "@/shared/components/row-tile";
import { SKELETON_ROWS } from "@/shared/components/rows-skeleton";
import { APP_ROUTES } from "@/shared/config/routes";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import { useListSearch } from "@/shared/hooks/use-list-search";
import { shortDate } from "@/shared/lib/dates";
import { usdCents } from "@/shared/lib/money";

const jobHref = (job: JobSummary) => `${APP_ROUTES.jobs}/${job.jobId}`;
const state = (job: JobSummary) =>
  job.acceptedAt ? COPY.accepted(job.paid, job.payments) : COPY.waiting;

function JobTotal({ job }: { job: JobSummary }) {
  return <Money baseUnits={usdCents(job.totalUsd)} decimals={2} token={MONEY_COPY.usd} nowrap />;
}

/** The state as a phone's row shows it: an icon and words, green once every payment is in. */
function JobState({ job }: { job: JobSummary }) {
  const done = Boolean(job.acceptedAt) && job.paid === job.payments;
  const Icon = done ? Check : job.acceptedAt ? CircleDashed : Clock;
  return (
    <span className={`inline-flex items-center gap-1.5 ${done ? "text-success" : ""}`}>
      <Icon aria-hidden className="size-3.5" />
      {state(job)}
    </span>
  );
}

function NewJobLink({ className = "", size = "md" }: { className?: string; size?: ButtonSize }) {
  return (
    <Link href={APP_ROUTES.newJob} className={`${buttonClasses({ size })} ${className}`}>
      <Plus aria-hidden className="size-[var(--fw-icon-sm)]" />
      {COPY.add}
    </Link>
  );
}

export interface JobsTableProps {
  profileId: string;
}

export function JobsTable({ profileId }: JobsTableProps) {
  const search = useListSearch();
  const list = useListJobsInfiniteQuery({ profileId, q: search.apiQuery });
  const data = list.currentData ?? (list.isFetching ? list.data : undefined);
  const stale = !list.currentData && Boolean(data);
  const rows = data?.pages.flatMap((page) => page.items) ?? [];
  const noJobs = !search.apiQuery && list.currentData && rows.length === 0;

  return (
    <section
      aria-labelledby="jobs-title"
      aria-busy={(!list.currentData && !list.isError) || undefined}
      className="flex flex-col gap-4"
    >
      <div className="flex items-center justify-between gap-3 max-sm:contents lg:contents">
        <PageTitle id="jobs-title">{COPY.title}</PageTitle>
        {noJobs ? null : (
          <>
            <NewJobLink size="sm" className="max-sm:hidden lg:hidden" />
            <PhoneBarCreate href={APP_ROUTES.newJob} label={COPY.add} />
          </>
        )}
      </div>
      {!noJobs ? (
        <ListToolbar
          search={
            <SearchField
              label={COPY.search}
              value={search.search}
              onValueChange={search.setSearch}
              placeholder={COPY.searchPlaceholder}
              className="flex-1"
            />
          }
          actions={<NewJobLink className="max-lg:hidden" />}
        />
      ) : null}

      {list.isError && !data ? (
        <LoadError
          page
          message={COPY.failed}
          onRetry={() => void list.refetch()}
          retrying={list.isFetching}
        />
      ) : !data ? (
        <DataTableSkeleton status count={SKELETON_ROWS} className="fw-panel" />
      ) : noJobs ? (
        <EmptyState
          page
          icon={BriefcaseBusiness}
          title={COPY.empty}
          description={COPY.emptyText}
          action={<NewJobLink />}
        />
      ) : rows.length === 0 ? (
        <NoMatch page onClear={search.clear} clearLabel={COPY.clearSearch} />
      ) : (
        <div
          className={
            stale ? "opacity-60 transition-opacity duration-[var(--fw-duration-fast)]" : undefined
          }
        >
          <DataTable
            label={COPY.title}
            rows={rows}
            rowKey={(job) => job.jobId}
            rowHref={jobHref}
            rowLabel={(job) => job.title}
            columns={[
              {
                key: "job",
                header: COPY.columns.job,
                className: "w-[32%]",
                cell: (job) => <RowName icon={BriefcaseBusiness}>{job.title}</RowName>,
              },
              {
                key: "client",
                header: COPY.columns.client,
                cell: (job) => <span className="text-muted">{job.clientName}</span>,
              },
              {
                key: "total",
                header: COPY.columns.total,
                align: "end",
                cell: (job) => <JobTotal job={job} />,
              },
              {
                key: "state",
                header: COPY.columns.state,
                from: "md",
                cell: (job) => <span className="text-muted">{state(job)}</span>,
              },
              {
                key: "created",
                header: COPY.columns.created,
                align: "end",
                from: "lg",
                cell: (job) => <span className="text-muted">{shortDate(job.createdAt)}</span>,
              },
            ]}
            phone={(job) => ({
              leading: <RowTile icon={BriefcaseBusiness} />,
              title: job.title,
              detail: job.clientName,
              time: <time dateTime={job.createdAt}>{shortDate(job.createdAt)}</time>,
              meta: <JobState job={job} />,
              value: <JobTotal job={job} />,
            })}
            footer={
              list.hasNextPage ? (
                <Button
                  variant="secondary"
                  size="sm"
                  className="phone:w-full"
                  loading={list.isFetchingNextPage}
                  onClick={() => void list.fetchNextPage()}
                >
                  {COPY.loadMore}
                </Button>
              ) : undefined
            }
          />
        </div>
      )}
      {list.error && data ? (
        <LoadError
          inline
          message={COPY.updateFailed}
          onRetry={() => void list.refetch()}
          retrying={list.isFetching}
        />
      ) : null}
    </section>
  );
}
