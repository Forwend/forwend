import {
  PAYMENT_STATUS,
  PAYMENT_STATUSES,
  ROW_INTERACTIVE_CLASSES,
  shortAddress,
} from "@forwend/ui-web";
import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { DirectionIcon } from "@/features/transactions/components/direction-icon";
import { SignedAmount } from "@/features/transactions/components/signed-amount";
import {
  TRANSACTION_CLASSES,
  TRANSACTION_DIRECTIONS,
} from "@/features/transactions/constants/transactions";
import { TRANSACTIONS_COPY } from "@/features/transactions/constants/transactions-copy";
import { mintOrBurn, transactionStatus, typeName } from "@/features/transactions/lib/transactions";
import type { Transaction } from "@/features/transactions/types/transactions";
import { hasChainBadge } from "@/shared/components/chains/chain-badge";
import { chainName } from "@/shared/lib/chains";
import { timeOfDay } from "@/shared/lib/dates";

function rowTitle(t: Transaction): ReactNode {
  const minted = mintOrBurn(t);
  if (minted) return minted;
  if (t.classification === TRANSACTION_CLASSES.invoice) return typeName(t);
  const incoming = t.direction === TRANSACTION_DIRECTIONS.in;
  const lead =
    t.classification === TRANSACTION_CLASSES.payment
      ? TRANSACTIONS_COPY.paymentFrom
      : t.classification === TRANSACTION_CLASSES.agentPayment
        ? TRANSACTIONS_COPY.agentPaymentFrom
        : !incoming && t.classification === TRANSACTION_CLASSES.ownTransfer
          ? TRANSACTIONS_COPY.ownTransferTo
          : incoming
            ? TRANSACTIONS_COPY.from
            : TRANSACTIONS_COPY.to;
  return (
    <>
      {lead}{" "}
      <span className="font-mono font-normal text-muted">{shortAddress(t.counterparty)}</span>
    </>
  );
}

export interface TransactionPhoneRowProps {
  t: Transaction;
  onOpen: () => void;
}

export function TransactionPhoneRow({ t, onOpen }: TransactionPhoneRowProps) {
  const status = transactionStatus(t);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`flex w-full items-start gap-3 px-4 py-3 phone:min-h-16 phone:py-2.5 text-left outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus sm:px-5 ${ROW_INTERACTIVE_CLASSES}`}
    >
      <span className="mt-0.5 phone:mt-0">
        <DirectionIcon t={t} large />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-h-5.5 min-w-0 items-center gap-2">
          <span className="min-w-0 truncate font-medium text-ink phone:text-[0.9375rem] phone:font-semibold">
            {rowTitle(t)}
          </span>
          <SignedAmount t={t} className="ml-auto shrink-0 font-semibold" />
        </span>
        <span className="flex min-h-5 min-w-0 items-center gap-1.5 truncate text-xs text-muted phone:text-[0.8125rem]">
          {status === PAYMENT_STATUS.confirmed ? (
            <span aria-hidden className="size-1.5 shrink-0 rounded-pill bg-success" />
          ) : (
            <LoaderCircle
              aria-hidden
              data-motion="essential"
              className="size-3 shrink-0 animate-[fw-spin_var(--fw-duration-slower)_linear_infinite]"
            />
          )}
          <span className={status === PAYMENT_STATUS.confirmed ? "" : "font-medium text-ink"}>
            {PAYMENT_STATUSES[status].label}
          </span>
          <time dateTime={t.at} className="ml-1.5 whitespace-nowrap">
            {timeOfDay(t.at)}
          </time>
          {hasChainBadge(t.chainId) ? (
            <span className="sr-only">, {chainName(t.chainId)}</span>
          ) : (
            <span className="ml-1.5">{chainName(t.chainId)}</span>
          )}
          <span className="ml-auto truncate pl-2">
            {t.classification === TRANSACTION_CLASSES.invoice
              ? TRANSACTIONS_COPY.classes[TRANSACTION_CLASSES.invoice]
              : typeName(t)}
          </span>
        </span>
      </span>
    </button>
  );
}
