"use client";

import {
  Badge,
  BigAmount,
  cx,
  PAYMENT_STATUS,
  type PaymentStatus,
  TONES,
  WalletStateLabel,
} from "@forwend/ui-web";
import { CircleCheck } from "lucide-react";
import { CheckStatusNote } from "@/features/invoices/components/check-status";
import { InvoiceAmount } from "@/features/invoices/components/invoice-amount";
import {
  InvoiceMoneyLine,
  type MoneyTerm,
} from "@/features/invoices/components/invoice-money-line";
import { InvoiceStatusMark } from "@/features/invoices/components/invoice-progress";
import { InvoiceSteps } from "@/features/invoices/components/invoice-steps";
import { AMOUNT_BODY } from "@/features/invoices/constants/invoice-detail";
import { INVOICE_COPY as COPY } from "@/features/invoices/constants/invoices-copy";
import type { CheckStatusState } from "@/features/invoices/hooks/use-check-status";
import {
  daysUntilDue,
  invoiceNumber,
  optionFees,
  type overpaid,
} from "@/features/invoices/lib/invoices";
import type { Invoice, InvoiceOption, RecordStep } from "@/features/invoices/types/invoices";
import { ExplorerLink } from "@/shared/components/chains/explorer-link";
import { TokenIcon } from "@/shared/components/chains/token-mark";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import { FADE_IN } from "@/shared/constants/motion";
import { API_PAYMENT_STATUSES } from "@/shared/constants/payment-state";
import { PHONE_FIGURE } from "@/shared/constants/phone-figure";
import { chainName } from "@/shared/lib/chains";
import { shortDate, timeOfDay } from "@/shared/lib/dates";
import { amountText, exactAmount } from "@/shared/lib/money";
import { walletStateOf, walletStuck } from "@/shared/lib/payment-state";

const AMOUNT = `max-w-full flex-wrap text-4xl [overflow-wrap:anywhere] sm:text-5xl phone:tracking-tighter ${PHONE_FIGURE}`;

export interface InvoiceAmountPanelProps {
  invoice: Invoice;
  clientName: string | null | undefined;
  status: PaymentStatus;
  shown: InvoiceOption | undefined; // the option the money follows
  money: (units: bigint) => string;
  received: bigint; // on time, in the shown option's units
  over: ReturnType<typeof overpaid>;
  recheck: CheckStatusState | null;
  steps: readonly RecordStep[];
}

/** The amount that matters now, one sentence on where it stands, and the money as one sum. */
export function InvoiceAmountPanel({
  invoice,
  clientName,
  status,
  shown,
  money,
  received,
  over,
  recheck,
  steps,
}: InvoiceAmountPanelProps) {
  const amount = BigInt(invoice.amount);
  const paidAt = invoice.paidAt;
  const settled = invoice.settledAt !== null;
  const wallet = walletStateOf(invoice);
  const canceled = invoice.paymentStatus === API_PAYMENT_STATUSES.canceled;
  const ended = status === PAYMENT_STATUS.expired || status === PAYMENT_STATUS.expiredPartiallyPaid;
  const waiting = status === PAYMENT_STATUS.open || status === PAYMENT_STATUS.overdue;
  // The client still picks the token: the amount reads in USD.
  const choosing = invoice.optionCount > 1 && !invoice.optionLocked;
  // A canceled invoice owes nothing: money after the cancel is held for the payer.
  const owing = !paidAt && !canceled && shown !== undefined && received > 0n && received < amount;
  const fees = shown ? optionFees(shown) : null;
  const wait = invoice.settlementWait ?? null;
  // While the client picks, every option carries the same fees, so the sum reads in USD.
  const lineMoney =
    choosing && shown
      ? (units: bigint) => amountText(units, { decimals: shown.decimals, symbol: MONEY_COPY.usd })
      : money;
  const label =
    paidAt && settled
      ? COPY.inWallet
      : paidAt
        ? COPY.amount
        : ended
          ? COPY.notPaid
          : owing
            ? COPY.stillDue
            : waiting
              ? COPY.amountDue
              : COPY.amount;
  const figure = paidAt && settled && fees ? fees.net : owing ? amount - received : amount;
  // Due date and paid date live in Details; only state facts not shown there belong here.
  const sentence: readonly [string, string | null] | null = canceled
    ? [COPY.say.canceled, null]
    : paidAt
      ? null
      : ended
        ? [COPY.say.closed(shortDate(invoice.closesAt)), null]
        : status === PAYMENT_STATUS.overdue && invoice.dueDate
          ? [
              COPY.say.late(-daysUntilDue(invoice.dueDate, new Date())),
              COPY.say.until(shortDate(invoice.closesAt)),
            ]
          : owing
            ? [COPY.say.rest, null]
            : status === PAYMENT_STATUS.detected || status === PAYMENT_STATUS.confirming
              ? [COPY.say.arriving, null]
              : null;
  // A fee of 0 is no term.
  const returnTx = shown?.amounts?.lastReturnTxHash;
  const feeTerms: MoneyTerm[] = fees
    ? [
        ...(fees.network > 0n ? [{ label: COPY.networkFee, units: fees.network }] : []),
        ...(fees.platform > 0n ? [{ label: COPY.platformFee, units: fees.platform }] : []),
      ]
    : [];
  const terms: MoneyTerm[] =
    !fees || canceled || ended || owing
      ? []
      : paidAt
        ? [
            { label: COPY.terms.customerPaid, units: amount + over.extra },
            ...(over.refunded > 0n
              ? [
                  {
                    label: COPY.terms.refunded,
                    units: over.refunded,
                    after:
                      shown && returnTx ? (
                        <ExplorerLink chainId={shown.chainId} txHash={returnTx} className="-my-1" />
                      ) : null,
                  },
                ]
              : []),
            ...(over.extra > over.refunded
              ? [{ label: COPY.terms.held, units: over.extra - over.refunded }]
              : []),
            ...feeTerms,
            { label: settled ? COPY.inWallet : COPY.terms.toWallet, units: fees.net },
          ]
        : [
            { label: COPY.terms.clientPays, units: BigInt(shown?.amount ?? invoice.amount) },
            ...feeTerms,
            { label: COPY.youReceive, units: fees.net },
          ];

  return (
    <section aria-labelledby="invoice-amount" className="fw-panel overflow-hidden phone:contents">
      <div key={status} className={cx(AMOUNT_BODY, FADE_IN)}>
        <div className="flex min-w-0 flex-col items-start phone:-order-5 phone:items-center phone:pt-3 phone:text-center">
          {shown && !choosing ? (
            <span className="hidden scale-125 pb-3 phone:block">
              <TokenIcon chainId={shown.chainId} symbol={shown.symbol} />
            </span>
          ) : null}
          <div className="max-w-full">
            <p
              id="invoice-amount"
              className="flex items-center gap-1.5 text-sm font-medium text-muted phone:justify-center phone:text-base phone:text-ink"
            >
              {paidAt && settled ? (
                <CircleCheck
                  aria-hidden
                  className="hidden size-[var(--fw-icon-sm)] text-success phone:block"
                />
              ) : null}
              {label}
            </p>
            <p className={cx("mt-1 max-w-full phone:mt-2", canceled && "opacity-50")}>
              {shown ? (
                <BigAmount
                  value={exactAmount(figure, shown.decimals)}
                  unit={choosing ? MONEY_COPY.usd : shown.symbol}
                  className={AMOUNT}
                />
              ) : (
                <InvoiceAmount invoice={invoice} tokens={[]} className="text-2xl" />
              )}
            </p>
          </div>
          <div className="hidden max-w-full flex-col items-center gap-3 pt-3 phone:flex">
            {/* The label already says that the money is in the wallet. Testnet money must never pass for real money. */}
            <span className="flex flex-wrap items-center justify-center gap-2 empty:hidden">
              {invoice.livemode ? null : <Badge tone={TONES.warning}>{COPY.testnet}</Badge>}
              {settled && status === PAYMENT_STATUS.paid ? null : (
                <InvoiceStatusMark invoice={invoice} status={status} />
              )}
              {walletStuck(wallet) ? <WalletStateLabel state={wallet} /> : null}
            </span>
            <p className="flex max-w-full flex-wrap justify-center gap-x-3 text-muted">
              {clientName ? (
                <span className="min-w-0 break-words text-ink">{clientName}</span>
              ) : null}
              <span>{invoiceNumber(invoice.number)}</span>
            </p>
          </div>
          <div className="max-w-full">
            <p
              className={cx(
                "mt-2 flex items-center gap-2 text-sm text-muted phone:mt-1 phone:justify-center",
                !choosing && "phone:sr-only", // the logo shows it
              )}
            >
              {choosing ? (
                COPY.clientChooses
              ) : shown ? (
                <>
                  <TokenIcon small chainId={shown.chainId} symbol={shown.symbol} />
                  {COPY.onNetwork(shown.symbol, chainName(shown.chainId))}
                </>
              ) : null}
            </p>
            {sentence ? (
              <p className="mt-4 max-w-prose text-sm phone:mt-2 sm:text-base">
                <b className="font-semibold text-ink">{sentence[0]}</b>
                {sentence[1] ? <span className="text-muted"> {sentence[1]}</span> : null}
              </p>
            ) : null}
            {wait ? (
              <p role="status" className="mt-2 text-sm text-muted">
                {COPY.settling[wait.kind](
                  chainName(invoice.chainId),
                  wait.secondsLeft ?? 0,
                  wait.until ? timeOfDay(wait.until) : "",
                )}
              </p>
            ) : null}
            {recheck ? <CheckStatusNote status={recheck} className="mt-2" /> : null}
          </div>
        </div>
        {owing ? (
          <div className="flex w-full flex-col gap-2 phone:-order-4 phone:-mt-3 phone:text-center">
            <p className="text-sm text-muted">{COPY.receivedOf(money(received), money(amount))}</p>
          </div>
        ) : terms.length > 2 ? (
          <InvoiceMoneyLine terms={terms} money={lineMoney} className="w-full phone:-order-1" />
        ) : null}
      </div>
      <InvoiceSteps steps={steps} className="border-t border-line px-6 py-5 max-lg:hidden" />
    </section>
  );
}
