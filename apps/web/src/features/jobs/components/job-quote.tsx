"use client";

import { BigAmount, buttonClasses, PAYMENT_STATUS, Skeleton, StatusPill } from "@forwend/ui-web";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { invoiceNumber } from "@/features/invoices/lib/invoices";
import { useAcceptJobMutation, useGetPublicJobQuery } from "@/features/jobs/api/jobs-api";
import { AcceptChange } from "@/features/jobs/components/accept-change";
import { ConsentForm } from "@/features/jobs/components/consent-form";
import { JobRecord, JobRecordSkeleton } from "@/features/jobs/components/job-record";
import { PaymentStep, PaymentStepsSkeleton } from "@/features/jobs/components/payment-step";
import { PhoneQuote } from "@/features/jobs/components/phone-quote";
import { QUOTE_COPY as COPY } from "@/features/jobs/constants/jobs-copy";
import { isPendingChange, payable, payHref } from "@/features/jobs/lib/jobs";
import type { JobPaymentStatus } from "@/features/jobs/types/jobs";
import { Backdrop } from "@/features/pay/components/backdrop";
import { LEFT_PAD, RIGHT_PAD } from "@/features/pay/constants/pay";
import { Payee, PayeeSkeleton } from "@/features/stores/components/payee";
import { notFound } from "@/shared/api/api-error";
import { Fold, FoldLine, FoldSkeleton, PHONE_FOLD } from "@/shared/components/fold";
import { LoadError } from "@/shared/components/load-error";
import { PhoneActionSkeleton } from "@/shared/components/phone-action-skeleton";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import { PANEL_TITLE } from "@/shared/constants/panel";
import { PHONE_FIGURE, PHONE_FIGURE_SKELETON } from "@/shared/constants/phone-figure";
import { countryName } from "@/shared/lib/countries";
import { dateTime } from "@/shared/lib/dates";
import { formatUsd, usdCents, usdText } from "@/shared/lib/money";

const PANEL = "fw-panel";

export function JobQuote({ token }: { token: string }) {
  const query = useGetPublicJobQuery(token);
  const [accept, accepted] = useAcceptJobMutation();
  const heading = useRef<HTMLHeadingElement>(null);
  const phoneHead = useRef<HTMLHeadingElement>(null); // one of the two is shown
  const [justAccepted, setJustAccepted] = useState(false);
  const job = query.currentData;
  const shownAccepted = Boolean(job?.acceptedAt);
  useEffect(() => {
    if (!justAccepted || !shownAccepted) return;
    heading.current?.focus();
    phoneHead.current?.focus();
  }, [justAccepted, shownAccepted]);
  const [focusChange, setFocusChange] = useState<number | null>(null);
  const changeAccepted = focusChange ? Boolean(job?.payments[focusChange - 1]?.acceptedAt) : false;
  useEffect(() => {
    if (focusChange && changeAccepted) {
      document.getElementById(`quote-change-${focusChange}`)?.focus();
      phoneHead.current?.focus();
      setFocusChange(null);
    }
  }, [focusChange, changeAccepted]);

  const [gone, setGone] = useState(0);
  const goneNotice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (gone) goneNotice.current?.focus();
  }, [gone]);
  // The phone's sheet keeps focus until the reread takes the withdrawn change away.
  const waiting = job?.payments.find(isPendingChange)?.proposedAt;
  useEffect(() => {
    if (gone && !waiting) phoneHead.current?.focus();
  }, [gone, waiting]);

  if (!job) {
    if (!notFound(query.error) && !query.isError) return <QuoteSkeleton />;
    return (
      <div className={`flex w-full flex-col gap-4 lg:col-span-2 lg:pt-8 ${LEFT_PAD}`}>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{COPY.title}</h1>
        {notFound(query.error) ? (
          <p role="alert" className="text-muted">
            {COPY.notFound}
          </p>
        ) : (
          <LoadError
            message={COPY.failed}
            onRetry={() => void query.refetch()}
            retrying={query.isFetching}
          />
        )}
      </div>
    );
  }

  const deposit = job.payments.find((p) => p.onAccept && payable(p));
  const agreed = job.payments.filter((p) => !isPendingChange(p)).length;
  const i = job.issuer;
  const from = [
    i.name,
    i.email,
    i.address,
    countryName(i.country),
    i.taxId ? `${COPY.taxId} ${i.taxId}` : null,
  ].filter((line) => line !== null && line !== "");
  const consent = async (name: string, email: string) => {
    await accept({ token, name, email }).unwrap();
    setJustAccepted(true);
  };
  const onChangeAccepted = (position: number) => {
    setGone(0);
    setFocusChange(position);
  };
  const onChangeGone = () => setGone((n) => n + 1);
  return (
    <>
      <Backdrop />
      <div className={`flex min-w-0 flex-col gap-8 lg:pt-8 lg:pb-12 ${LEFT_PAD}`}>
        <header className="flex flex-col gap-5 phone:gap-8 phone:pt-2 phone:text-center">
          <Payee as="p" name={i.name} subtitle={COPY.title} />
          <div className="flex flex-col gap-1.5 phone:gap-3">
            <h1 className="text-2xl font-semibold tracking-tight break-words text-ink phone:text-xl sm:text-3xl">
              {job.title}
            </h1>
            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 phone:flex-col phone:items-center phone:gap-y-3">
              <BigAmount
                value={formatUsd(usdCents(job.totalUsd))}
                unit={MONEY_COPY.usd}
                className={`text-3xl sm:text-4xl ${PHONE_FIGURE}`}
              />
              <span className="text-sm text-muted phone:text-base">
                {COPY.paymentCount(agreed)}
              </span>
            </p>
          </div>
        </header>

        <PhoneQuote
          token={token}
          job={job}
          headRef={phoneHead}
          accepting={accepted.isLoading}
          onConsent={consent}
          gone={gone > 0}
          onChangeAccepted={onChangeAccepted}
          onChangeGone={onChangeGone}
        />

        <section aria-labelledby="quote-payments" className="flex flex-col phone:hidden">
          <h2
            id="quote-payments"
            className="border-b border-line pb-2 text-sm font-medium text-muted"
          >
            {COPY.payments}
          </h2>
          {gone ? (
            <p
              ref={goneNotice}
              tabIndex={-1}
              className="border-b border-line py-3 text-sm text-danger outline-none"
            >
              {COPY.change.gone}
            </p>
          ) : null}
          <ol className="pt-1 [&>li]:px-0">
            {job.payments.map((p, n) => (
              <PaymentStep
                key={p.position}
                payment={p}
                first={n === 0}
                last={n === job.payments.length - 1}
                amount={usdText(usdCents(p.amountUsd))}
              >
                <p className="font-medium break-words text-ink">{p.title}</p>
                <p className="text-sm text-muted">
                  {p.onAccept ? COPY.onAccept : COPY.afterDone}, {COPY.dueDays(p.dueDays)}
                </p>
                {p.proposedAt ? (
                  <p
                    id={`quote-change-${p.position}`}
                    tabIndex={-1}
                    className="flex flex-wrap gap-x-2 text-sm text-muted outline-none"
                  >
                    <span className="font-medium text-ink">{COPY.change.label}</span>{" "}
                    <span>
                      {p.acceptedAt && p.acceptedName
                        ? COPY.change.accepted(p.acceptedName, dateTime(p.acceptedAt))
                        : COPY.change.waiting}
                    </span>
                  </p>
                ) : null}
                {isPendingChange(p) ? (
                  <AcceptChange
                    token={token}
                    change={p}
                    onAccepted={onChangeAccepted}
                    onGone={onChangeGone}
                  />
                ) : null}
                {p.deliveryLink ? (
                  <a
                    href={p.deliveryLink}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="text-sm text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink"
                  >
                    {COPY.delivered}
                    <span className="sr-only"> {COPY.inNewTab}</span>
                  </a>
                ) : null}
                {p.invoiceId && p.number ? (
                  payable(p) && p !== deposit ? (
                    <Link
                      href={payHref(p)}
                      className={`${buttonClasses({ size: "sm", variant: "secondary" })} mt-1`}
                    >
                      {COPY.pay(invoiceNumber(p.number))}
                    </Link>
                  ) : p.status && p.status !== PAYMENT_STATUS.open ? (
                    <span className="flex flex-wrap items-center gap-2 text-sm text-muted">
                      {invoiceNumber(p.number)}
                      <StatusPill status={p.status as JobPaymentStatus} />
                    </span>
                  ) : null
                ) : null}
              </PaymentStep>
            ))}
          </ol>
          <p className="flex items-baseline justify-between gap-3 border-t border-line-strong pt-3">
            <span className="text-sm text-muted">{COPY.total}</span>
            <span className="font-semibold tabular-nums text-ink">
              {usdText(usdCents(job.totalUsd))}
            </span>
          </p>
        </section>

        {job.scope ? (
          <section aria-labelledby="quote-scope" className="flex flex-col gap-2">
            <h2
              id="quote-scope"
              className="text-sm font-medium text-muted phone:text-lg phone:font-semibold phone:text-ink"
            >
              {COPY.scope}
            </h2>
            <p className="text-sm break-words whitespace-pre-line text-ink phone:text-base">
              {job.scope}
            </p>
          </section>
        ) : null}

        {job.acceptedAt && job.acceptedName ? (
          <dl className="hidden flex-col gap-3 text-base phone:flex">
            {[
              [COPY.accepted.byTerm, job.acceptedName],
              [COPY.accepted.onTerm, dateTime(job.acceptedAt)],
            ].map(([term, value]) => (
              <div key={term} className="flex items-baseline justify-between gap-4">
                <dt className="shrink-0 text-muted">{term}</dt>
                <dd className="min-w-0 text-right break-words text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}

        <section aria-label={COPY.issuer} className="flex flex-col gap-1">
          <h2 className="text-sm font-medium text-muted phone:hidden">{COPY.issuer}</h2>
          <ul className="flex flex-col text-sm text-ink phone:hidden">
            {from.map((line) => (
              <li key={line} className="break-words whitespace-pre-line">
                {line}
              </li>
            ))}
          </ul>
          <Fold
            className="hidden phone:block"
            summaryClassName={PHONE_FOLD}
            summary={<FoldLine title={COPY.issuer} value={i.name} />}
          >
            <p className="pb-2 text-base break-words whitespace-pre-line text-muted">
              {from.slice(1).join("\n")}
            </p>
          </Fold>
        </section>
      </div>

      <div className={`flex min-w-0 flex-col lg:self-stretch lg:py-8 lg:pl-16 ${RIGHT_PAD}`}>
        <div className="flex flex-col gap-4 lg:my-auto">
          {job.acceptedAt && job.acceptedName ? (
            <section aria-labelledby="quote-accepted" className={`${PANEL} phone:hidden`}>
              <h2
                id="quote-accepted"
                ref={heading}
                tabIndex={-1}
                className={`${PANEL_TITLE} outline-none`}
              >
                {COPY.accepted.title}
              </h2>
              <div className="flex flex-col items-start gap-3 px-4 py-3 sm:px-5">
                <p role="status" className="text-sm text-ink">
                  {COPY.accepted.by(job.acceptedName, dateTime(job.acceptedAt))}
                </p>
                {deposit ? (
                  <>
                    <p className="text-sm text-muted">{COPY.accepted.deposit}</p>
                    <Link href={payHref(deposit)} className={buttonClasses({})}>
                      {COPY.payDeposit}
                    </Link>
                  </>
                ) : null}
              </div>
            </section>
          ) : (
            <section aria-labelledby="quote-accept" className={`${PANEL} phone:hidden`}>
              <h2 id="quote-accept" className={PANEL_TITLE}>
                {COPY.accept.title}
              </h2>
              <ConsentForm
                text={COPY.accept.text}
                action={COPY.accept.action}
                notFound={COPY.notFound}
                loading={accepted.isLoading}
                className="px-4 py-4 sm:px-5"
                onConsent={consent}
              />
            </section>
          )}
          <JobRecord job={job} />
        </div>
      </div>
    </>
  );
}

/** The quote's shape while it loads: a quote not yet accepted, as most are when opened. */
function QuoteSkeleton() {
  return (
    <>
      <Backdrop />
      <h1 className="sr-only">{COPY.title}</h1>
      <div aria-hidden className={`flex min-w-0 flex-col gap-8 lg:pt-8 lg:pb-12 ${LEFT_PAD}`}>
        <div className="flex flex-col gap-5 phone:items-center phone:gap-8 phone:pt-2">
          <PayeeSkeleton subtitle={COPY.title} />
          <div className="flex flex-col gap-1.5 phone:items-center phone:gap-3">
            <LineSkeleton
              size="text-2xl phone:text-xl sm:text-3xl"
              className="w-72 max-w-full phone:w-40"
            />
            <LineSkeleton size="text-3xl phone:hidden sm:text-4xl" className="w-48" />
            <Skeleton className={`hidden w-56 phone:block ${PHONE_FIGURE_SKELETON}`} />
            <LineSkeleton size="sm:hidden" className="w-28" />
          </div>
        </div>
        <div className="flex flex-col phone:rounded-lg phone:border phone:border-line phone:bg-surface phone:p-4">
          <p className="border-b border-line pb-2 text-sm font-medium text-muted phone:hidden">
            {COPY.payments}
          </p>
          <ol className="pt-1 phone:pt-0 [&>li]:px-0">
            <PaymentStepsSkeleton count={2} />
          </ol>
          <p className="flex items-center justify-between gap-3 border-t border-line-strong pt-3 phone:hidden">
            <span className="text-sm text-muted">{COPY.total}</span>
            <LineSkeleton className="w-20" />
          </p>
        </div>
        <div className="flex flex-col gap-1 phone:hidden">
          <p className="text-sm font-medium text-muted">{COPY.issuer}</p>
          <LineSkeleton size="text-sm" className="w-36" />
          <LineSkeleton size="text-sm" className="w-48" />
        </div>
        <FoldSkeleton title={COPY.issuer} />
      </div>
      <div
        aria-hidden
        className={`flex min-w-0 flex-col lg:self-stretch lg:py-8 lg:pl-16 ${RIGHT_PAD}`}
      >
        <div className="flex flex-col gap-4 lg:my-auto">
          <div className={`${PANEL} phone:hidden`}>
            <p className={PANEL_TITLE}>{COPY.accept.title}</p>
            <div className="flex flex-col gap-6 px-4 py-4 sm:px-5">
              <div>
                <LineSkeleton size="text-sm" className="w-full" />
                <LineSkeleton size="text-sm" className="w-2/3" />
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                {[COPY.accept.name, COPY.accept.email].map((label) => (
                  <div key={label} className="flex flex-col gap-1.5">
                    <p className="text-sm font-medium text-ink">{label}</p>
                    <Skeleton className="h-10 pointer-coarse:h-11" />
                  </div>
                ))}
              </div>
              <Skeleton className="h-10 w-32" />
              <div className="h-5" />
            </div>
          </div>
          <JobRecordSkeleton />
        </div>
        <PhoneActionSkeleton />
      </div>
    </>
  );
}
