"use client";
import {
  Badge,
  buttonClasses,
  cx,
  DetailList,
  DetailRow,
  PAYMENT_STATUS,
  PAYMENT_STATUSES,
  Skeleton,
  StatusPill,
  Tooltip,
  WALLET_STATE,
  WalletStateLabel,
} from "@forwend/ui-web";
import { ExternalLink, FileDown, ReceiptText } from "lucide-react";
import { type ReactNode, useId, useRef } from "react";
import { InvoiceLines } from "@/features/invoices/components/invoice-lines";
import { DOCUMENT_KINDS, INVOICE_PDFS } from "@/features/invoices/constants/invoices";
import { invoiceNumber, invoicePdfUrl, linesFigures } from "@/features/invoices/lib/invoices";
import { paymentsApi, useGetPaymentQuery } from "@/features/payments/api/payments-api";
import { ExportPayments } from "@/features/payments/components/export-payments";
import { PaymentJourney } from "@/features/payments/components/payment-journey";
import { PaymentProblems } from "@/features/payments/components/payment-problems";
import { PaymentSum } from "@/features/payments/components/payment-sum";
import { SOURCE_ICONS, SOURCE_LABELS } from "@/features/payments/constants/payments";
import { PAYMENT_DETAIL_COPY as COPY } from "@/features/payments/constants/payments-copy";
import {
  checkoutOver,
  paymentJourney,
  paymentMoney,
} from "@/features/payments/lib/payment-journey";
import { heldHint, paymentDisplayStatus, paymentLabel } from "@/features/payments/lib/payments";
import type { PaymentDetail as PaymentDetailType } from "@/features/payments/types/payments";
import { errorStatus, HTTP_STATUS } from "@/shared/api/api-error";
import { TokenIcon } from "@/shared/components/chains/token-mark";
import {
  DetailHeader,
  DetailHeaderSkeleton,
  DetailsPanelSkeleton,
} from "@/shared/components/detail-header";
import { LoadError } from "@/shared/components/load-error";
import { RecordLink } from "@/shared/components/record-link";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { LIVE_QUERY } from "@/shared/config/refresh";
import { APP_ROUTES } from "@/shared/config/routes";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import { FADE_IN } from "@/shared/constants/motion";
import { PANEL_TITLE } from "@/shared/constants/panel";
import {
  API_DEPOSIT_STATUSES,
  API_PAYMENT_STATES,
  API_PAYMENT_STATUSES,
  API_SETTLEMENT_STATUSES,
  API_WALLET_STATES,
} from "@/shared/constants/payment-state";
import { crossChainActive, crossChainMoving, crossChainRefundPending } from "@/shared/lib/chains";
import { dateTime } from "@/shared/lib/dates";
import { walletStateOf, walletStuck } from "@/shared/lib/payment-state";

function isPaymentFinal(payment: PaymentDetailType): boolean {
  if (payment.confirming || payment.problems.length > 0) return false;
  if (crossChainRefundPending(payment.crossChain)) return false;
  if (payment.amounts && BigInt(payment.amounts.held) > 0n) return false;
  if (payment.receipts?.some((r) => BigInt(r.pending) > 0n || BigInt(r.held ?? "0") > 0n)) {
    return false;
  }
  if (
    payment.options.some(
      (o) =>
        o.settlementStatus === API_SETTLEMENT_STATUSES.pending ||
        (o.amounts !== null && BigInt(o.amounts.payable) > 0n) ||
        o.deposits.some((d) => d.status !== API_DEPOSIT_STATUSES.confirmed || d.paid === null),
    )
  ) {
    return false;
  }
  if (
    payment.paymentStatus === API_PAYMENT_STATUSES.paid &&
    payment.settlementStatus === API_SETTLEMENT_STATUSES.settled
  ) {
    return (
      (!payment.wallet || payment.wallet === API_WALLET_STATES.inWallet) &&
      payment.state !== API_PAYMENT_STATES.overpaid &&
      !crossChainActive(payment.crossChain)
    );
  }
  return (
    (payment.paymentStatus === API_PAYMENT_STATUSES.canceled ||
      payment.paymentStatus === API_PAYMENT_STATUSES.expired) &&
    payment.settlementStatus !== API_SETTLEMENT_STATUSES.pending &&
    (!payment.wallet || payment.wallet === API_WALLET_STATES.none) &&
    !crossChainMoving(payment.crossChain)
  );
}

export interface PaymentDetailProps {
  profileId: string;
  paymentId: string;
  actions?: (payment: PaymentDetailType, focusTitle: () => void) => ReactNode;
  notFound?: ReactNode;
}

export function PaymentDetail({ profileId, paymentId, actions, notFound }: PaymentDetailProps) {
  const queryArg = { profileId, paymentId };
  const cached = paymentsApi.endpoints.getPayment.useQueryState(queryArg);
  const read = useGetPaymentQuery(queryArg, {
    ...LIVE_QUERY,
    pollingInterval:
      cached.currentData && isPaymentFinal(cached.currentData) ? 0 : LIVE_QUERY.pollingInterval,
  });
  const title = useRef<HTMLHeadingElement>(null);
  const payment = read.currentData;
  if (errorStatus(read.error) === HTTP_STATUS.notFound)
    return (
      <div className="flex flex-col gap-3">
        <p className="text-muted">{COPY.notFound}</p>
        {notFound}
      </div>
    );
  if (!payment)
    return read.isError ? (
      <LoadError
        page
        message={COPY.unavailable}
        onRetry={() => void read.refetch()}
        retrying={read.isFetching}
      />
    ) : (
      <DetailSkeleton />
    );
  const status = paymentDisplayStatus(payment);
  const held = heldHint(payment.problems);
  const wallet = walletStateOf(payment);
  const payToken = payment.payToken ?? null;
  // Items are in the base units of the option whose id is the payment's.
  const main = payment.options.find((option) => option.optionId === payment.paymentId);
  const money = paymentMoney(payment);
  const paid = payment.paymentStatus === API_PAYMENT_STATUSES.paid;
  const SourceIcon = SOURCE_ICONS[payment.source];
  const mark = money.paidWith;
  const pill = held ? (
    <Tooltip content={held}>
      <button
        type="button"
        aria-label={`${PAYMENT_STATUSES[status].label}. ${held}`}
        className="relative cursor-default rounded-sm outline-none before:absolute focus-visible:outline-2 focus-visible:outline-focus pointer-coarse:before:top-1/2 pointer-coarse:before:left-1/2 pointer-coarse:before:h-11 pointer-coarse:before:w-[max(100%,2.75rem)] pointer-coarse:before:-translate-x-1/2 pointer-coarse:before:-translate-y-1/2"
      >
        <StatusPill status={status} />
      </button>
    </Tooltip>
  ) : (
    <StatusPill status={status} />
  );
  return (
    <div className={PAGE}>
      {mark ? (
        <span className="hidden pt-3 pb-1 phone:-order-6 phone:flex phone:justify-center">
          <span className="scale-125">
            <TokenIcon chainId={mark.chainId} symbol={mark.symbol} />
          </span>
        </span>
      ) : null}
      <div className="hidden phone:-order-4 phone:flex phone:flex-col phone:items-center phone:gap-3 phone:text-center">
        <span className="flex flex-wrap items-center justify-center gap-2 empty:hidden">
          {/* Testnet money must never pass for real money. */}
          {payment.livemode ? null : <Badge tone="warning">{COPY.testnet}</Badge>}
          {/* The figure's own label already says that paid money is in the wallet. */}
          {money.settled && !held && status === PAYMENT_STATUS.paid ? null : pill}
          {walletStuck(wallet) ? <WalletStateLabel state={wallet} /> : null}
        </span>
        <p className="flex max-w-full flex-wrap justify-center gap-x-3 text-muted">
          <span className="min-w-0 break-words">{paymentLabel(payment)}</span>
          <time dateTime={payment.createdAt}>{dateTime(payment.createdAt)}</time>
        </p>
      </div>
      <DetailHeader
        back={{ href: APP_ROUTES.payments, label: COPY.back }}
        icon={<SourceIcon aria-hidden />}
        title={paymentLabel(payment)}
        titleRef={title}
        flat
        badges={
          // Phones show these over the figure.
          <span className="contents phone:hidden">
            {payment.livemode ? null : <Badge tone="warning">{COPY.testnet}</Badge>}
            {pill}
            {wallet === WALLET_STATE.none ? null : <WalletStateLabel state={wallet} />}
          </span>
        }
        meta={
          <>
            <span>{SOURCE_LABELS[payment.source]}</span>
            {payment.storeName ? <span>{payment.storeName}</span> : null}
            <time dateTime={payment.createdAt}>{dateTime(payment.createdAt)}</time>
          </>
        }
      />
      <div className="flex flex-col gap-6 empty:hidden lg:col-span-2">
        {read.error ? (
          <LoadError
            inline
            message={COPY.stale}
            onRetry={() => void read.refetch()}
            retrying={read.isFetching}
          />
        ) : null}
        <PaymentProblems problems={payment.problems} />
      </div>
      <div className={`${FADE_IN} phone:contents lg:col-span-2`}>
        <PaymentSum payment={payment} money={money} />
      </div>
      <div className={ACTIONS}>
        {payment.hostedUrl ? (
          <a
            href={`${payment.hostedUrl}?preview=1`}
            target="_blank"
            rel="noopener"
            className={buttonClasses({ variant: "secondary" })}
          >
            {paid ? (
              <ReceiptText aria-hidden className="size-[var(--fw-icon-sm)]" />
            ) : (
              <ExternalLink aria-hidden className="size-[var(--fw-icon-sm)]" />
            )}
            <span className="lg:hidden">{paid ? COPY.receipt : COPY.checkout}</span>
            <span className="max-lg:hidden">{paid ? COPY.viewReceipt : COPY.viewCheckout}</span>
          </a>
        ) : null}
        {payToken && payment.documentKind !== DOCUMENT_KINDS.none ? (
          <a
            href={invoicePdfUrl(payToken, INVOICE_PDFS.invoice)}
            className={`${buttonClasses({ variant: "secondary" })} lg:hidden`}
          >
            <FileDown aria-hidden className="size-[var(--fw-icon-sm)]" />
            {COPY.invoiceShort}
          </a>
        ) : null}
        <ExportPayments profileId={profileId} paymentId={paymentId} />
        {actions?.(payment, () => title.current?.focus())}
      </div>
      <div className={`${FADE_IN} lg:col-span-2`}>
        <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(24rem,2fr)] xl:items-start">
          <div className="flex min-w-0 flex-col gap-6">
            <PaymentJourney payment={payment} steps={paymentJourney(payment, money)} />
            {payment.items?.length && main ? (
              <InvoiceLines
                lines={payment.items}
                decimals={main.decimals}
                unit={payment.optionCount > 1 ? MONEY_COPY.usd : main.symbol}
                // Every option carries the same fees: before a pick, the main option's are the client's.
                {...linesFigures(main, money.paidWith ?? main)}
                owner
              />
            ) : null}
          </div>
          <aside className="flex min-w-0 flex-col gap-6">
            <Panel title={COPY.details}>
              <DetailList>
                {payment.reference ? (
                  <DetailRow term={COPY.reference}>{payment.reference}</DetailRow>
                ) : null}
                {payment.title && !payment.linkId ? (
                  <DetailRow term={COPY.what}>{payment.title}</DetailRow>
                ) : null}
                {payment.documentKind !== DOCUMENT_KINDS.none && payment.number ? (
                  <DetailRow
                    term={
                      payment.documentKind === DOCUMENT_KINDS.request ? COPY.request : COPY.invoice
                    }
                  >
                    <RecordLink href={`${APP_ROUTES.invoices}/${payment.paymentId}`}>
                      {invoiceNumber(payment.number)}
                    </RecordLink>
                  </DetailRow>
                ) : null}
                {payment.linkId ? (
                  <DetailRow term={COPY.link}>
                    <RecordLink href={`${APP_ROUTES.links}/${payment.linkId}`}>
                      {payment.title ?? COPY.viewLink}
                    </RecordLink>
                  </DetailRow>
                ) : null}
                {payment.storeId ? (
                  <DetailRow term={COPY.store}>
                    <RecordLink href={`${APP_ROUTES.stores}/${payment.storeId}`}>
                      {payment.storeName ?? COPY.store}
                    </RecordLink>
                  </DetailRow>
                ) : null}
                <DetailRow term={COPY.customer}>
                  {payment.customer.name || payment.customer.email || (
                    <span className="text-subtle">{COPY.noCustomer}</span>
                  )}
                  {payment.customer.name && payment.customer.email ? (
                    <span className="block break-all text-muted">{payment.customer.email}</span>
                  ) : null}
                </DetailRow>
                <DetailRow term={checkoutOver(payment) ? COPY.closed : COPY.closes}>
                  {dateTime(payment.closesAt)}
                </DetailRow>
                {Object.entries(payment.metadata).map(([key, value]) => (
                  <DetailRow key={key} term={key}>
                    <span className="font-mono text-xs">{value}</span>
                  </DetailRow>
                ))}
                {payToken ? (
                  <DetailRow term={COPY.documents}>
                    <span className="flex flex-wrap justify-end gap-x-5 gap-y-1">
                      {payment.documentKind !== DOCUMENT_KINDS.none ? (
                        <PdfLink href={invoicePdfUrl(payToken, INVOICE_PDFS.invoice)}>
                          {COPY.invoicePdf}
                        </PdfLink>
                      ) : null}
                      {paid ? (
                        <PdfLink href={invoicePdfUrl(payToken, INVOICE_PDFS.receipt)}>
                          {COPY.receiptPdf}
                        </PdfLink>
                      ) : null}
                      {payment.documentKind === DOCUMENT_KINDS.none && !paid ? (
                        <span className="text-subtle">{COPY.noDocuments}</span>
                      ) : null}
                    </span>
                  </DetailRow>
                ) : null}
              </DetailList>
            </Panel>
          </aside>
        </div>
      </div>
    </div>
  );
}

const PAGE =
  "grid gap-6 phone:flex phone:flex-col phone:gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start";
const ACTIONS =
  "flex flex-wrap items-center gap-2 fw-tiles phone:grid phone:-order-3 phone:mt-1 max-lg:*:flex-1 lg:col-start-2 lg:row-start-1 lg:justify-end";

function Panel({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="fw-panel overflow-hidden">
      <h2 id={id} className={PANEL_TITLE}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function PdfLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className={`${buttonClasses({ variant: "link" })} gap-1.5 text-sm`}>
      <FileDown aria-hidden className="size-[var(--fw-icon-sm)]" />
      {children}
    </a>
  );
}

function DetailSkeleton() {
  return (
    <div aria-busy className={PAGE}>
      <span className="sr-only" role="status">
        {COPY.loading}
      </span>
      <div
        aria-hidden
        className="hidden phone:-order-5 phone:flex phone:flex-col phone:items-center phone:gap-4 phone:pt-3"
      >
        <Skeleton className="mb-1 size-9 scale-125 rounded-pill" />
        <span className="flex flex-col items-center gap-2">
          <LineSkeleton className="w-28" />
          <LineSkeleton size="text-5xl" className="w-44" />
        </span>
        <LineSkeleton className="w-60" />
      </div>
      <div className="phone:hidden">
        <DetailHeaderSkeleton
          back={{ href: APP_ROUTES.payments, label: COPY.back }}
          icon={<span />}
        />
      </div>
      <div
        aria-hidden
        className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface phone:rounded-none phone:border-0 phone:*:mx-0 phone:*:px-0 lg:col-span-2 lg:flex-row"
      >
        {SKELETON_CELLS.map((cell, i) => (
          <div
            key={cell}
            className={cx(
              "flex flex-1 gap-1.5 border-line phone:flex-row phone:justify-between phone:border-0 phone:py-2 lg:flex-col lg:border-l lg:px-6 lg:py-5 lg:first:border-l-0",
              i === 0
                ? "flex-col px-4 py-4"
                : "py-3 max-lg:mx-4 max-lg:items-center max-lg:justify-between max-lg:border-t",
            )}
          >
            <LineSkeleton size="text-sm" className="w-24" />
            <LineSkeleton
              size={i === 0 ? "text-4xl phone:text-sm lg:text-3xl" : "text-sm lg:text-3xl"}
              className="w-28 phone:w-20"
            />
          </div>
        ))}
      </div>
      <div aria-hidden className={ACTIONS}>
        <Skeleton className="h-10 w-36" />
        <Skeleton className="h-10 w-24" />
      </div>
      <div
        aria-hidden
        className="grid gap-6 lg:col-span-2 xl:grid-cols-[minmax(0,3fr)_minmax(24rem,2fr)] xl:items-start"
      >
        <div className="fw-panel overflow-hidden">
          <p className={PANEL_TITLE}>{COPY.journey.title}</p>
          <div className="flex flex-col px-4 py-1.5 sm:px-5">
            {SKELETON_STEPS.map(({ step, quiet }) => (
              <div
                key={step}
                className={cx("flex items-center gap-3 sm:gap-4", quiet ? "py-2" : "py-3.5")}
              >
                <span className="grid size-9 shrink-0 place-items-center">
                  <Skeleton className={cx("rounded-pill", quiet ? "size-6" : "size-9")} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <LineSkeleton size="text-sm" className="w-28" />
                  {quiet ? null : <LineSkeleton size="text-xs" className="w-36 max-w-full" />}
                </span>
                <LineSkeleton size={quiet ? "text-sm" : "text-base"} className="w-20" />
              </div>
            ))}
          </div>
        </div>
        <DetailsPanelSkeleton title={COPY.details} rows={6} />
      </div>
    </div>
  );
}

const SKELETON_CELLS = ["paid", "fee", "wallet"] as const;
const SKELETON_STEPS = [
  { step: "created", quiet: true },
  { step: "sent", quiet: false },
  { step: "fee", quiet: true },
  { step: "wallet", quiet: false },
] as const;
