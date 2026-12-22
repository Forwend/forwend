"use client";

import {
  Badge,
  Button,
  buttonClasses,
  COPY_STATUS,
  cx,
  PAYMENT_STATUS,
  QrCode,
  Spinner,
  StatusPill,
  TONES,
  useCopy,
} from "@forwend/ui-web";
import { Check, Clock, Copy, ReceiptText, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useRef } from "react";
import { CheckoutActions } from "@/features/checkout/components/checkout-actions";
import { SaleCard } from "@/features/checkout/components/sale-card";
import { CHECKOUT_COPY as COPY } from "@/features/checkout/constants/checkout-copy";
import type { CheckoutSession } from "@/features/checkout/types/checkout";
import { ConfirmingStatus } from "@/features/invoices/components/invoice-progress";
import { paymentsApi, useGetPaymentQuery } from "@/features/payments/api/payments-api";
import { paymentDisplayStatus, paymentLabel } from "@/features/payments/lib/payments";
import type { PaymentDeposit, PaymentDetail } from "@/features/payments/types/payments";
import { APP_ROUTES } from "@/shared/config/routes";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import { API_DEPOSIT_STATUSES } from "@/shared/constants/payment-state";
import { chainName, crossChainActive, crossChainMoving } from "@/shared/lib/chains";
import { formatUsd, usdCents } from "@/shared/lib/money";

const POLL_MS = 3_000;
const DONE = new Set<string>([
  PAYMENT_STATUS.paid,
  PAYMENT_STATUS.overpaid,
  PAYMENT_STATUS.expired,
  PAYMENT_STATUS.expiredPartiallyPaid,
  PAYMENT_STATUS.canceled,
]);
// Only these show the QR: any other status may have money arriving, and a second scan pays twice.
const SCAN = new Set<string>([PAYMENT_STATUS.open, PAYMENT_STATUS.partiallyPaid]);
const MAIN = "h-14! w-full";

export interface CheckoutLiveProps {
  profileId: string;
  session: CheckoutSession;
  amountUsd: string;
  onNewSale: () => void;
}

export function CheckoutLive({ profileId, session, amountUsd, onNewSale }: CheckoutLiveProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const queryArg = { profileId, paymentId: session.payment.paymentId };
  const cached = paymentsApi.endpoints.getPayment.useQueryState(queryArg);
  const cachedDone = DONE.has(paymentDisplayStatus(cached.currentData ?? session.payment));
  const read = useGetPaymentQuery(queryArg, {
    pollingInterval: cachedDone ? 0 : POLL_MS,
    skipPollingIfUnfocused: false,
  });
  const payment = read.currentData ?? session.payment;
  const status = paymentDisplayStatus(payment);
  const done = DONE.has(status);
  const cross = read.currentData?.crossChain;
  // Once 1Click has seen an origin deposit, hide the QR until its USDC is recorded on Base, so a second scan cannot double-pay.
  const crossConverting =
    Boolean(cross?.depositSeenAt) &&
    (status === PAYMENT_STATUS.open ? crossChainMoving(cross) : crossChainActive(cross));
  const url = payment.hostedUrl ?? "";
  const [copied, copy] = useCopy(url);
  const paid = status === PAYMENT_STATUS.paid || status === PAYMENT_STATUS.overpaid;
  const partial = status === PAYMENT_STATUS.partiallyPaid;
  const scan = SCAN.has(status) && !crossConverting;
  const usd = formatUsd(usdCents(amountUsd));
  const via =
    payment.optionLocked || payment.optionCount === 1
      ? COPY.via(payment.symbol, chainName(payment.chainId))
      : null;

  const step = useRef<string | null>(null);
  useEffect(() => {
    if (step.current === status) return;
    step.current = status;
    if (document.activeElement === document.body) heading.current?.focus();
  }, [status]);

  let body: ReactNode;
  let foot: ReactNode;
  if (scan) {
    body = (
      <>
        {payment.storeName ? <p className="text-sm text-muted">{payment.storeName}</p> : null}
        <Usd value={usd} />
        {url ? (
          <>
            <QrCode
              value={url}
              label={COPY.scan}
              className="w-full max-w-[18.75rem] rounded-xl! border border-line p-4"
            />
            <p className="text-sm font-medium text-ink">{COPY.scanHint}</p>
          </>
        ) : null}
      </>
    );
    foot = (
      <>
        <Strip
          warning={partial}
          sub={COPY.closes(
            new Date(payment.closesAt).toLocaleTimeString(undefined, {
              hour: "numeric",
              minute: "2-digit",
            }),
          )}
        >
          {partial ? COPY.partial : COPY.waiting}
        </Strip>
        {url ? (
          <Button variant="secondary" className="w-full" onClick={() => void copy()}>
            {copied === COPY_STATUS.copied ? (
              <Check aria-hidden className="size-[var(--fw-icon-sm)]" />
            ) : (
              <Copy aria-hidden className="size-[var(--fw-icon-sm)]" />
            )}
            {copied === COPY_STATUS.copied ? COPY.copied : COPY.copyLink}
          </Button>
        ) : null}
      </>
    );
  } else if (!done) {
    const deposit = slowestDeposit(read.currentData);
    const total = deposit ? Math.max(deposit.blocksTotal, deposit.blocksLeft) : 0;
    body = (
      <>
        <span aria-hidden className="mb-2">
          <Spinner size="3xl" />
        </span>
        <p className="text-2xl font-semibold text-ink">{COPY.seen}</p>
        <Usd value={usd} small />
        {via ? <p className="text-sm text-muted">{via}</p> : null}
        <div className="mt-3 flex w-60 max-w-full flex-col items-center gap-2">
          <span aria-hidden className="block h-1 w-full overflow-hidden rounded-pill bg-line">
            <span
              className="block h-full rounded-pill bg-accent"
              style={{
                width: `${total ? ((total - (deposit?.blocksLeft ?? 0)) / total) * 100 : 0}%`,
              }}
            />
          </span>
          <ConfirmingStatus
            blocks={deposit?.blocksLeft}
            total={deposit?.blocksTotal}
            seconds={deposit?.secondsLeft}
          />
        </div>
      </>
    );
    foot = <Strip warning>{COPY.wait}</Strip>;
  } else if (paid) {
    body = (
      <>
        <span className="mb-1 grid size-[6.5rem] place-items-center rounded-pill bg-success text-success-soft">
          <Check aria-hidden strokeWidth={2.5} className="size-[3.25rem]" />
        </span>
        <p className="text-4xl font-semibold tracking-tight text-success">{COPY.paid}</p>
        <Usd value={usd} small />
        <p className="font-medium text-ink">{COPY.handOver}</p>
        {via ? <p className="text-sm text-muted">{via}</p> : null}
      </>
    );
    foot = (
      <>
        <Button size="lg" className={MAIN} onClick={onNewSale}>
          {COPY.newSale}
        </Button>
        <Link
          href={`${APP_ROUTES.payments}/${payment.paymentId}`}
          className={cx(buttonClasses({ variant: "ghost" }), "w-full")}
        >
          <ReceiptText aria-hidden className="size-[var(--fw-icon-sm)]" />
          {COPY.openPayment}
        </Link>
      </>
    );
  } else {
    body = (
      <>
        <span className="grid size-16 place-items-center rounded-pill border border-line bg-surface-2">
          <Clock aria-hidden className="size-[var(--fw-icon-lg)] text-muted" />
        </span>
        <p className="text-2xl font-semibold text-ink">{COPY.closed}</p>
        <StatusPill status={status} />
        <Usd value={usd} small muted />
      </>
    );
    foot = (
      <Button size="lg" className={MAIN} onClick={onNewSale}>
        {COPY.newSale}
      </Button>
    );
  }

  return (
    <section aria-labelledby="checkout-scan" className="min-w-0">
      <SaleCard
        step={status}
        paid={paid}
        bar={
          <>
            <h2
              id="checkout-scan"
              ref={heading}
              tabIndex={-1}
              className="ml-auto min-w-0 text-sm text-muted outline-none"
            >
              <span className="block truncate">{paymentLabel(payment)}</span>
              {payment.reference && payment.title ? (
                <span className="block truncate">{payment.title}</span>
              ) : null}
            </h2>
            {payment.livemode ? null : <Badge tone={TONES.warning}>{COPY.testMode}</Badge>}
            <CheckoutActions
              profileId={profileId}
              paymentId={payment.paymentId}
              cancelable={status === PAYMENT_STATUS.open && !crossConverting}
              sale
              onDone={() => heading.current?.focus()}
            />
          </>
        }
        foot={foot}
      >
        {body}
      </SaleCard>
      {/* Outside the steps, so it stays mounted and each change is read out. */}
      <p role="status" className="sr-only">
        {paid
          ? COPY.status.paid
          : done
            ? COPY.status.closed
            : partial
              ? COPY.partial
              : scan
                ? COPY.waiting
                : COPY.status.seen}
      </p>
    </section>
  );
}

function Usd({
  value,
  small = false,
  muted = false,
}: {
  value: string;
  small?: boolean;
  muted?: boolean;
}) {
  const size = small
    ? "text-3xl"
    : value.length > 11
      ? "text-3xl"
      : value.length > 8
        ? "text-4xl"
        : "text-5xl";
  return (
    <p
      data-money
      className={cx(
        "flex max-w-full flex-wrap items-baseline justify-center gap-x-2 font-medium tracking-[-0.04em] break-all tabular-nums",
        muted ? "text-subtle" : "text-ink",
        size,
      )}
    >
      {value}
      <span className={cx("font-normal tracking-normal text-muted", small ? "text-lg" : "text-xl")}>
        {MONEY_COPY.usd}
      </span>
    </p>
  );
}

function Strip({
  warning = false,
  sub,
  children,
}: {
  warning?: boolean;
  sub?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cx(
        "flex items-center gap-2.5 rounded-lg px-3.5 py-3 text-left text-sm font-medium",
        warning ? "bg-warning-soft text-warning" : "bg-surface-2 text-ink",
      )}
    >
      {warning ? (
        <TriangleAlert aria-hidden className="size-[var(--fw-icon-sm)] shrink-0" />
      ) : (
        <span
          aria-hidden
          className="relative mx-1 size-2 shrink-0 rounded-pill bg-accent before:absolute before:inset-0 before:rounded-pill before:bg-accent motion-safe:before:animate-[fw-halo_calc(var(--fw-duration-slower)*2)_var(--fw-ease-out)_infinite]"
        />
      )}
      <span className="min-w-0 flex-1">
        {children}
        {sub ? (
          <span className={cx("block text-xs font-normal", warning ? undefined : "text-muted")}>
            {sub}
          </span>
        ) : null}
      </span>
    </div>
  );
}

function slowestDeposit(payment: PaymentDetail | undefined): PaymentDeposit | undefined {
  return payment?.options
    .flatMap((option) => option.deposits)
    .filter((d) => !d.late && d.status === API_DEPOSIT_STATUSES.detected)
    .reduce<PaymentDeposit | undefined>(
      (most, d) => (most && most.blocksLeft >= d.blocksLeft ? most : d),
      undefined,
    );
}
