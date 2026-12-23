"use client";

import { Button, buttonClasses, Dialog, StatusPill } from "@forwend/ui-web";
import { FilePen, FileText, type LucideIcon, ShieldCheck } from "lucide-react";
import Link from "next/link";
import type { Ref } from "react";
import { invoiceNumber } from "@/features/invoices/lib/invoices";
import { AcceptChange } from "@/features/jobs/components/accept-change";
import { ConsentForm, type ConsentFormProps } from "@/features/jobs/components/consent-form";
import { PhoneStep } from "@/features/jobs/components/payment-step";
import { PAYMENT_STEPS } from "@/features/jobs/constants/jobs";
import { QUOTE_COPY as COPY } from "@/features/jobs/constants/jobs-copy";
import { isPendingChange, payable, payHref, paymentStep } from "@/features/jobs/lib/jobs";
import type { JobPaymentStatus, PublicJob } from "@/features/jobs/types/jobs";
import { PHONE_ACTION } from "@/shared/constants/phone-action";
import { usdCents, usdText } from "@/shared/lib/money";

export interface PhoneQuoteProps {
  token: string;
  job: PublicJob;
  headRef: Ref<HTMLHeadingElement>;
  accepting: boolean;
  onConsent: ConsentFormProps["onConsent"];
  gone: boolean; // a change was withdrawn before the accept
  onChangeAccepted: (position: number) => void;
  onChangeGone: () => void;
}

const money = (usd: string) => usdText(usdCents(usd));

/** Where an accepted quote stands for the client, most urgent first. */
function standing(job: PublicJob): { icon: LucideIcon; title: string; text?: string } {
  const agreed = job.payments.filter((p) => !isPendingChange(p));
  const due = agreed.find(payable);
  if (due?.onAccept)
    return { icon: ShieldCheck, title: COPY.accepted.title, text: COPY.accepted.deposit };
  if (due)
    return {
      icon: FileText,
      title: COPY.now.done(due.title),
      text: COPY.now.ready(invoiceNumber(due.number ?? 0)),
    };
  const change = job.payments.find(isPendingChange);
  if (change)
    return {
      icon: FilePen,
      title: COPY.now.change,
      text: COPY.now.changeText(job.issuer.name, change.title, money(change.amountUsd)),
    };
  const closed = agreed.find((p) => p.invoiceId && paymentStep(p) !== PAYMENT_STEPS.paid);
  if (closed)
    return {
      icon: FileText,
      title: COPY.now.closed(invoiceNumber(closed.number ?? 0)),
      text: COPY.now.closedText(job.issuer.name),
    };
  const next = agreed.find((p) => !p.invoiceId);
  return next
    ? { icon: ShieldCheck, title: COPY.now.nothing, text: COPY.now.nothingText(next.title) }
    : { icon: ShieldCheck, title: COPY.now.allPaid, text: COPY.now.allPaidText(agreed.length) };
}

/** The quote on a phone, as the pay page: one card with where it stands and its payments, one action at the foot. */
export function PhoneQuote({
  token,
  job,
  headRef,
  accepting,
  onConsent,
  gone,
  onChangeAccepted,
  onChangeGone,
}: PhoneQuoteProps) {
  const now = job.acceptedAt ? standing(job) : null;
  const due = job.payments.find(payable);
  const change = job.payments.find(isPendingChange);
  const acceptChange = change ? (
    <AcceptChange
      key={change.proposedAt} // another change closes the sheet of the one it replaced
      token={token}
      change={change}
      onAccepted={onChangeAccepted}
      onGone={onChangeGone}
      trigger={(open) => (
        <Button
          size={due ? "sm" : undefined}
          variant={due ? "secondary" : undefined}
          className={due ? "self-start" : undefined}
          onClick={open}
        >
          {COPY.change.action}
        </Button>
      )}
    />
  ) : null;
  return (
    <section
      aria-labelledby="quote-now"
      className="hidden flex-col rounded-lg border border-line bg-surface p-4 phone:flex"
    >
      {gone ? (
        <p role="alert" className="pb-3 text-center text-sm text-balance text-danger">
          {COPY.change.gone}
        </p>
      ) : null}
      {now ? (
        <div className="flex flex-col items-center gap-2.5 pt-2 pb-3 text-center">
          <now.icon aria-hidden className="size-9 text-accent" />
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2
              id="quote-now"
              ref={headRef}
              tabIndex={-1}
              className="text-lg font-semibold break-words text-ink outline-none"
            >
              {now.title}
            </h2>
            {now.text ? <p className="text-sm text-balance text-muted">{now.text}</p> : null}
          </div>
        </div>
      ) : (
        <h2 id="quote-now" ref={headRef} tabIndex={-1} className="sr-only">
          {COPY.payments}
        </h2>
      )}
      <ol>
        {job.payments.map((p, n) => {
          const number = p.number ? invoiceNumber(p.number) : null;
          return (
            <PhoneStep
              key={p.position}
              payment={p}
              first={n === 0}
              last={n === job.payments.length - 1}
              amount={money(p.amountUsd)}
              term={
                p === change
                  ? COPY.change.short
                  : (number ?? (p.onAccept ? COPY.whenAccepted : COPY.whenDone))
              }
              end={
                !number ? (
                  COPY.daysToPay(p.dueDays)
                ) : payable(p) ? (
                  <span className="font-medium text-ink">{COPY.toPay}</span>
                ) : p.status ? (
                  <StatusPill status={p.status as JobPaymentStatus} />
                ) : null
              }
            >
              {p.deliveryLink ? (
                <a
                  href={p.deliveryLink}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="self-start text-sm text-ink underline decoration-line-strong underline-offset-4"
                >
                  {COPY.delivered}
                  <span className="sr-only"> {COPY.inNewTab}</span>
                </a>
              ) : null}
              {number && payable(p) && p !== due ? (
                <Link
                  href={payHref(p)}
                  className={`${buttonClasses({ size: "sm", variant: "secondary" })} mt-1 self-start`}
                >
                  {COPY.pay(number)}
                </Link>
              ) : null}
              {p === change && due ? acceptChange : null}
            </PhoneStep>
          );
        })}
      </ol>
      {!job.acceptedAt || due || change ? (
        <div data-phone-action className={PHONE_ACTION}>
          {!job.acceptedAt ? (
            <Dialog
              triggerLabel={COPY.accept.action}
              title={COPY.accept.title}
              triggerVariant="primary"
            >
              <ConsentForm
                text={COPY.accept.sheetText(job.payments.length, money(job.totalUsd))}
                action={COPY.accept.action}
                notFound={COPY.notFound}
                loading={accepting}
                onConsent={onConsent}
              />
            </Dialog>
          ) : due ? (
            <Link href={payHref(due)} className={buttonClasses({})}>
              {due.onAccept ? COPY.payDeposit : COPY.pay(invoiceNumber(due.number ?? 0))}
            </Link>
          ) : (
            acceptChange
          )}
        </div>
      ) : null}
    </section>
  );
}
