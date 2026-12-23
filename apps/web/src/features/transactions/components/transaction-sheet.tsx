"use client";

import { DetailList, DetailRow, Money, Sheet, StatusPill, shortAddress } from "@forwend/ui-web";
import { Counterparty } from "@/features/transactions/components/counterparty";
import { RecordsValue } from "@/features/transactions/components/records-value";
import { SignedAmount } from "@/features/transactions/components/signed-amount";
import { TransactionType } from "@/features/transactions/components/transaction-type";
import { TRANSACTION_DIRECTIONS } from "@/features/transactions/constants/transactions";
import { TRANSACTIONS_COPY as COPY } from "@/features/transactions/constants/transactions-copy";
import {
  transactionFee,
  transactionStatus,
  typeName,
} from "@/features/transactions/lib/transactions";
import type { Transaction } from "@/features/transactions/types/transactions";
import { ExplorerLink } from "@/shared/components/chains/explorer-link";
import { TokenIcon } from "@/shared/components/chains/token-mark";
import { PHONE_FIGURE } from "@/shared/constants/phone-figure";
import { chainName } from "@/shared/lib/chains";
import { dateTime } from "@/shared/lib/dates";
import { exactDigits } from "@/shared/lib/money";

export interface TransactionSheetProps {
  t: Transaction | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function TransactionSheet({ t, open, onOpenChange }: TransactionSheetProps) {
  const incoming = t?.direction === TRANSACTION_DIRECTIONS.in;
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={incoming ? COPY.received : COPY.sent}>
      {t ? <SheetBody t={t} /> : null}
    </Sheet>
  );
}

function SheetBody({ t }: { t: Transaction }) {
  const incoming = t.direction === TRANSACTION_DIRECTIONS.in;
  const fee = transactionFee(t);
  const amount = BigInt(t.amount);
  // Every digit, so the three figures add up as shown.
  const exact = (units: bigint) => (
    <Money
      baseUnits={units}
      decimals={t.decimals}
      token={t.symbol}
      fractionDigits={exactDigits(units, t.decimals)}
      nowrap
    />
  );
  return (
    <div className="flex flex-col gap-4 phone:gap-6">
      <div className="phone:flex phone:flex-col phone:items-center phone:gap-2 phone:pt-3">
        <span className="hidden phone:mb-2 phone:block phone:scale-125">
          <TokenIcon chainId={t.chainId} symbol={t.symbol} />
        </span>
        <SignedAmount t={t} className={`text-amount ${PHONE_FIGURE}`} />
        <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-muted phone:gap-x-1.5 phone:text-base">
          <span>{typeName(t)}</span>
          <span className="phone:before:content-['on_']">{chainName(t.chainId)}</span>
        </p>
      </div>
      {fee ? (
        <dl className="flex flex-col gap-1.5 rounded-md bg-surface-2 px-3.5 py-3 text-sm">
          <div className="flex items-center justify-between gap-4">
            <dt className="text-muted">{incoming ? COPY.customerPaid : COPY.sentAmount}</dt>
            <dd>{exact(incoming ? amount + fee : amount)}</dd>
          </div>
          <div className="flex items-center justify-between gap-4">
            <dt className="text-muted">{incoming ? COPY.columns.fee : COPY.networkFee}</dt>
            <dd className="whitespace-nowrap">
              {incoming ? "− " : "+ "}
              {exact(fee)}
            </dd>
          </div>
          <div className="mt-0.5 flex items-center justify-between gap-4 border-t border-line-strong pt-2 font-medium">
            <dt>{incoming ? COPY.arrived : COPY.leftWallet}</dt>
            <dd>{exact(incoming ? amount : amount + fee)}</dd>
          </div>
        </dl>
      ) : null}
      <DetailList className="-mx-5 border-y border-line phone:border-0 sm:mx-0 sm:rounded-md sm:border">
        <DetailRow term={COPY.columns.status}>
          <StatusPill quiet status={transactionStatus(t)} />
        </DetailRow>
        <DetailRow term={COPY.columns.date}>
          <time dateTime={t.at}>{dateTime(t.at)}</time>
        </DetailRow>
        <DetailRow term={incoming ? COPY.from : COPY.to}>
          <Counterparty t={t} />
        </DetailRow>
        <DetailRow term={COPY.transaction}>
          <span className="inline-flex items-center gap-1 font-mono text-muted">
            {shortAddress(t.txHash)}
            <ExplorerLink chainId={t.chainId} txHash={t.txHash} />
          </span>
        </DetailRow>
        {t.recordsValue ? (
          <DetailRow term={t.recordsValue.currency}>
            <RecordsValue value={t.recordsValue} />
          </DetailRow>
        ) : null}
        <DetailRow term={COPY.columns.type}>
          <TransactionType t={t} />
        </DetailRow>
      </DetailList>
    </div>
  );
}
