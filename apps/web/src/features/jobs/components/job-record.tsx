import { Skeleton, TIMELINE_STATES, Timeline } from "@forwend/ui-web";
import { invoiceNumber } from "@/features/invoices/lib/invoices";
import { RECORD_EVENTS } from "@/features/jobs/constants/jobs";
import { RECORD_COPY as COPY } from "@/features/jobs/constants/jobs-copy";
import { jobRecord } from "@/features/jobs/lib/jobs";
import type { Job, PublicJob, RecordEvent } from "@/features/jobs/types/jobs";
import { Fold, FoldLine, FoldSkeleton, PHONE_FOLD } from "@/shared/components/fold";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { PANEL_TITLE } from "@/shared/constants/panel";
import { dateTime } from "@/shared/lib/dates";
import { usdCents, usdText } from "@/shared/lib/money";

const number = (event: RecordEvent) => invoiceNumber(event.payment?.number ?? 0);
// Only the owner's read has the emails the client typed.
const acceptedEmail = (read: object) =>
  "acceptedEmail" in read ? (read.acceptedEmail as string | null) : null;

function describeEvent(event: RecordEvent, job: PublicJob | Job): string {
  const title = event.payment?.title ?? "";
  switch (event.kind) {
    case RECORD_EVENTS.created:
      return COPY.created;
    case RECORD_EVENTS.accepted:
      return COPY.accepted(job.acceptedName ?? "", acceptedEmail(job));
    case RECORD_EVENTS.proposed:
      return COPY.proposed(title, usdText(usdCents(event.payment?.amountUsd ?? "0.00")));
    case RECORD_EVENTS.changeAccepted:
      return COPY.changeAccepted(
        title,
        event.payment?.acceptedName ?? "",
        event.payment ? acceptedEmail(event.payment) : null,
      );
    case RECORD_EVENTS.done:
      return COPY.done(title);
    case RECORD_EVENTS.invoiced:
      return COPY.invoiced(number(event), title);
    default:
      return COPY.paid(number(event));
  }
}

export interface JobRecordProps {
  job: PublicJob | Job;
}

/** The record while the job loads: its first entry, as every job has one. */
export function JobRecordSkeleton() {
  return (
    <div className="fw-panel">
      <div className="px-4 sm:hidden">
        <FoldSkeleton title={COPY.title} />
      </div>
      <p className={`${PANEL_TITLE} phone:hidden`}>{COPY.title}</p>
      <div
        aria-hidden
        className="grid phone:hidden grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 px-4 py-4 sm:px-5"
      >
        <Skeleton className="mt-0.5 size-5 rounded-pill" />
        <span className="flex flex-wrap items-center gap-x-2">
          <LineSkeleton size="text-sm" className="w-28" />
          <LineSkeleton size="text-xs" className="w-32" />
        </span>
      </div>
    </div>
  );
}

// Dispute evidence: every time shown is the server's.
export function JobRecord({ job }: JobRecordProps) {
  const events = jobRecord(job);
  const timeline = (
    <Timeline
      label={COPY.title}
      entries={events.map((event) => ({
        id: `${event.kind}-${event.payment?.position ?? 0}`,
        title: describeEvent(event, job),
        state: TIMELINE_STATES.done,
        time: dateTime(event.at),
        description:
          event.kind === RECORD_EVENTS.done && event.payment?.deliveryLink ? (
            <a
              href={event.payment.deliveryLink}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="underline underline-offset-2"
            >
              {COPY.deliveryLink}
              <span className="sr-only"> {COPY.inNewTab}</span>
            </a>
          ) : undefined,
      }))}
    />
  );
  return (
    <section aria-label={COPY.title} className="fw-panel">
      <h2 className={`${PANEL_TITLE} phone:hidden`}>{COPY.title}</h2>
      <div className="px-4 py-4 phone:hidden sm:px-5">{timeline}</div>
      <Fold
        className="hidden px-4 phone:block"
        summaryClassName={PHONE_FOLD}
        summary={<FoldLine title={COPY.title} value={COPY.events(events.length)} />}
      >
        <div className="py-3">{timeline}</div>
      </Fold>
    </section>
  );
}
