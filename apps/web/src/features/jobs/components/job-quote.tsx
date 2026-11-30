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
import { QUOTE_COPY as COPY } from "@/features/jobs/constants/jobs-copy";
import { isPendingChange } from "@/features/jobs/lib/jobs";
import type { JobPaymentStatus, PublicJob } from "@/features/jobs/types/jobs";
import { Backdrop } from "@/features/pay/components/backdrop";
import { LEFT_PAD, RIGHT_PAD } from "@/features/pay/constants/pay";
import { Payee } from "@/features/stores/components/payee";
import { notFound } from "@/shared/api/api-error";
import { LoadError } from "@/shared/components/load-error";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import { PANEL_TITLE } from "@/shared/constants/panel";
import { countryName } from "@/shared/lib/countries";
import { dateTime } from "@/shared/lib/dates";
import { formatUsd, usdCents, usdText } from "@/shared/lib/money";

const PANEL = "fw-panel";
type QuotePayment = PublicJob["payments"][number];
const payHref = (p: QuotePayment) => `/pay/${p.payToken}`;
const payable = (p: QuotePayment) => p.payToken !== null && p.status === PAYMENT_STATUS.open;

export function JobQuote({ token }: { token: string }) {
  const query = useGetPublicJobQuery(token);
  const [accept, accepted] = useAcceptJobMutation();
  const heading = useRef<HTMLHeadingElement>(null);
  const [justAccepted, setJustAccepted] = useState(false);
  const job = query.currentData;
  const shownAccepted = Boolean(job?.acceptedAt);
  useEffect(() => {
    if (justAccepted && shownAccepted) heading.current?.focus();
  }, [justAccepted, shownAccepted]);
  const [focusChange, setFocusChange] = useState<number | null>(null);
  const changeAccepted = focusChange ? Boolean(job?.payments[focusChange - 1]?.acceptedAt) : false;
  useEffect(() => {
    if (focusChange && changeAccepted) {
      document.getElementById(`quote-change-${focusChange}`)?.focus();
      setFocusChange(null);
    }
  }, [focusChange, changeAccepted]);

  const [gone, setGone] = useState(0);
  const goneNotice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (gone) goneNotice.current?.focus();
  }, [gone]);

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
  return (
    <>
      <Backdrop />
      <div className={`flex min-w-0 flex-col gap-8 lg:pt-8 lg:pb-12 ${LEFT_PAD}`}>
        <header className="flex flex-col gap-5">
          <Payee as="p" name={i.name} subtitle={COPY.title} />
          <div className="flex flex-col gap-1.5">
            <h1 className="text-2xl font-semibold tracking-tight break-words text-ink sm:text-3xl">
              {job.title}
            </h1>
            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <BigAmount
                value={formatUsd(usdCents(job.totalUsd))}
                unit={MONEY_COPY.usd}
                className="text-3xl sm:text-4xl"
              />
              <span className="text-sm text-muted">{COPY.paymentCount(agreed)}</span>
            </p>
          </div>
        </header>

        <section aria-labelledby="quote-payments" className="flex flex-col">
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
                    onAccepted={(position) => {
                      setGone(0);
                      setFocusChange(position);
                    }}
                    onGone={() => setGone((n) => n + 1)}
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
            <h2 id="quote-scope" className="text-sm font-medium text-muted">
              {COPY.scope}
            </h2>
            <p className="text-sm break-words whitespace-pre-line text-ink">{job.scope}</p>
          </section>
        ) : null}

        <section aria-labelledby="quote-issuer" className="flex flex-col gap-1">
          <h2 id="quote-issuer" className="text-sm font-medium text-muted">
            {COPY.issuer}
          </h2>
          <ul className="flex flex-col text-sm text-ink">
            {[
              i.name,
              i.email,
              i.address,
              countryName(i.country),
              i.taxId ? `${COPY.taxId} ${i.taxId}` : null,
            ]
              .filter(Boolean)
              .map((line) => (
                <li key={line} className="break-words whitespace-pre-line">
                  {line}
                </li>
              ))}
          </ul>
        </section>
      </div>

      <div className={`flex min-w-0 flex-col lg:self-stretch lg:py-8 lg:pl-16 ${RIGHT_PAD}`}>
        <div className="flex flex-col gap-4 lg:my-auto">
          {job.acceptedAt && job.acceptedName ? (
            <section aria-labelledby="quote-accepted" className={PANEL}>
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
            <section aria-labelledby="quote-accept" className={PANEL}>
              <h2 id="quote-accept" className={PANEL_TITLE}>
                {COPY.accept.title}
              </h2>
              <ConsentForm
                text={COPY.accept.text}
                action={COPY.accept.action}
                notFound={COPY.notFound}
                loading={accepted.isLoading}
                className="px-4 py-4 sm:px-5"
                onConsent={async (name, email) => {
                  await accept({ token, name, email }).unwrap();
                  setJustAccepted(true);
                }}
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
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 shrink-0 rounded-md sm:size-11" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <LineSkeleton size="text-lg sm:text-xl" className="w-40" />
              <p className="text-sm text-muted">{COPY.title}</p>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <LineSkeleton size="text-2xl sm:text-3xl" className="w-72 max-w-full" />
            <LineSkeleton size="text-3xl sm:text-4xl" className="w-48" />
          </div>
        </div>
        <div className="flex flex-col">
          <p className="border-b border-line pb-2 text-sm font-medium text-muted">
            {COPY.payments}
          </p>
          <ol className="pt-1 [&>li]:px-0">
            <PaymentStepsSkeleton count={2} />
          </ol>
          <p className="flex items-center justify-between gap-3 border-t border-line-strong pt-3">
            <span className="text-sm text-muted">{COPY.total}</span>
            <LineSkeleton className="w-20" />
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium text-muted">{COPY.issuer}</p>
          <LineSkeleton size="text-sm" className="w-36" />
          <LineSkeleton size="text-sm" className="w-48" />
        </div>
      </div>
      <div
        aria-hidden
        className={`flex min-w-0 flex-col lg:self-stretch lg:py-8 lg:pl-16 ${RIGHT_PAD}`}
      >
        <div className="flex flex-col gap-4 lg:my-auto">
          <div className={PANEL}>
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
      </div>
    </>
  );
}
