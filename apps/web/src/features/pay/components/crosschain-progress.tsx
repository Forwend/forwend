"use client";

import {
  cx,
  shortAddress,
  TIMELINE_STATES,
  Timeline,
  type TimelineEntry,
  Tooltip,
  TruncatedAddress,
} from "@forwend/ui-web";
import { ArrowRight, ExternalLink, Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { PublicInvoice } from "@/features/invoices/types/invoices";
import {
  Figure,
  LiveLine,
  NothingMore,
  StepLine,
  TxLink,
  useLastSteps,
} from "@/features/pay/components/pay-progress";
import { SendAddress } from "@/features/pay/components/send-address";
import { AmountRows } from "@/features/pay/components/you-send";
import { PAY_COPY } from "@/features/pay/constants/pay-copy";
import {
  crossChainAmounts,
  sameRefundAddress,
  signedDeposit,
  verifyQuote,
} from "@/features/pay/lib/crosschain";
import { readAsked } from "@/features/pay/lib/tab-memory";
import type { CrossChain } from "@/features/pay/types/crosschain";
import { PoweredByNearIntents } from "@/shared/components/chains/near-intents";
import { CrossChainIcon, TokenIcon } from "@/shared/components/chains/token-mark";
import { CROSS_CHAIN_STATUSES, CROSS_CHAIN_TARGET } from "@/shared/constants/chains";
import { ENTER, FADE_IN } from "@/shared/constants/motion";
import {
  baseDepositHashes,
  blockchainName,
  blockchainTxLink,
  chainName,
  crossChainDeliveryTx,
  crossChainRefundTx,
  isCrossChainTarget,
} from "@/shared/lib/chains";
import { timeNear, timeOfDay } from "@/shared/lib/dates";
import { amountText } from "@/shared/lib/money";

const COPY = PAY_COPY.crossChain;

type TopUpDeposit = NonNullable<ReturnType<typeof signedDeposit>>;

export interface CrossChainProgressProps {
  invoice: PublicInvoice;
  crossChain: CrossChain;
  receive: string;
  due: bigint;
  now: number;
  readAt: number | null;
  confirming: boolean;
  calm: boolean;
  stateLine: string;
  payee: string | undefined;
}

export function CrossChainProgress({
  invoice,
  crossChain,
  receive,
  due,
  now,
  readAt,
  confirming,
  calm,
  stateLine,
  payee,
}: CrossChainProgressProps) {
  const chain = blockchainName(crossChain.blockchain);
  const base = chainName(CROSS_CHAIN_TARGET.chainId);
  const baseOption = invoice.options.find(isCrossChainTarget);
  const baseDeposits = (
    baseOption?.deposits.length
      ? baseOption.deposits
      : isCrossChainTarget(invoice)
        ? invoice.deposits
        : []
  ).filter((d) => !d.late);
  const baseHashes = baseDepositHashes(baseDeposits);
  const onBase = baseDeposits.length > 0;
  const converted = onBase || Boolean(crossChain.convertedAt);
  const amounts = crossChainAmounts(crossChain);
  const sent = amounts.deposited > 0n ? amounts.deposited : BigInt(crossChain.amountIn);
  // Only 1Click's SUCCESS says the USDC left: an amount named while converting is still a plan.
  const success = crossChain.status === CROSS_CHAIN_STATUSES.success;
  const arrival = crossChainDeliveryTx(crossChain, baseHashes);
  const refundTx = crossChainRefundTx(crossChain, baseHashes);
  const held = crossChain.status === CROSS_CHAIN_STATUSES.incomplete;
  const beforeDeadline = now < Date.parse(crossChain.deadline);
  const canTopUp = held && beforeDeadline && amounts.shortfall > 0n;
  const [topUp, setTopUp] = useState<TopUpDeposit | null>(null);

  // D-124: only the tab that typed this refund address sees the verified top-up deposit address.
  useEffect(() => {
    if (!canTopUp) {
      setTopUp(null);
      return;
    }
    const asked = readAsked(invoice.invoiceId);
    if (
      !asked ||
      asked.assetId !== crossChain.assetId ||
      !sameRefundAddress(asked.refundTo, crossChain.refundTo)
    ) {
      setTopUp(null);
      return;
    }
    let current = true;
    verifyQuote(
      crossChain.signed,
      {
        recipient: receive,
        amount: due.toString(),
        originAsset: crossChain.assetId,
        refundTo: asked.refundTo,
      },
      undefined,
      Date.now(),
      { allowExpiredPrice: true },
    ).then((ok) => {
      if (current) setTopUp(ok ? signedDeposit(crossChain.signed, crossChain.decimals) : null);
    });
    return () => {
      current = false;
    };
  }, [
    canTopUp,
    invoice.invoiceId,
    crossChain.assetId,
    crossChain.refundTo,
    crossChain.signed,
    crossChain.decimals,
    receive,
    due,
  ]);

  const today = new Date(now).toISOString();
  const time = (at: string | null) => (at ? timeNear(at, today) : null);
  const originMark = (
    <CrossChainIcon
      small
      blockchain={crossChain.blockchain}
      symbol={crossChain.symbol}
      coingeckoId={crossChain.coingeckoId}
    />
  );
  const targetMark = (
    <TokenIcon small chainId={CROSS_CHAIN_TARGET.chainId} symbol={CROSS_CHAIN_TARGET.symbol} />
  );
  const baseInvoice = baseOption
    ? { ...invoice, deposits: baseDeposits, options: [{ ...baseOption, deposits: baseDeposits }] }
    : invoice;
  const last = useLastSteps({
    invoice: baseInvoice,
    network: base,
    payee,
    readAt,
    arrived: converted,
    counting: onBase && confirming,
    line: onBase ? stateLine : PAY_COPY.updatesItself,
  });
  const converting = held ? shortDepositLine(crossChain, now) : COPY.converting;
  const deadline = timeOfDay(crossChain.deadline);
  const receivedText = amountText(amounts.deposited, crossChain);
  const convertingStep = held ? (
    topUp && canTopUp ? (
      COPY.incompleteStep(deadline)
    ) : beforeDeadline ? (
      <>
        {COPY.incompleteHoldsTo(receivedText, deadline)}{" "}
        <TruncatedAddress address={crossChain.refundTo} className="text-xs text-ink" />.
      </>
    ) : (
      <>
        {COPY.incompleteReturningTo(receivedText)}{" "}
        <TruncatedAddress address={crossChain.refundTo} className="text-xs text-ink" />.
      </>
    )
  ) : (
    COPY.converting
  );
  const steps: TimelineEntry[] = [
    {
      id: "received",
      title: PAY_COPY.steps.received,
      state: TIMELINE_STATES.done,
      aside:
        crossChain.originTxs.length > 0 ? (
          <span className="flex shrink-0 flex-col items-end gap-0.5">
            {crossChain.originTxs.map((tx) => (
              <TxLink
                key={tx.hash}
                hash={tx.hash}
                link={blockchainTxLink(crossChain.blockchain, tx)}
              />
            ))}
          </span>
        ) : undefined,
      description: (
        <Figure
          mark={originMark}
          amount={amountText(sent, crossChain)}
          rest={PAY_COPY.on(chain)}
          time={
            crossChain.depositSeenAt ? (
              <time dateTime={crossChain.depositSeenAt}>
                {timeNear(crossChain.depositSeenAt, today)}
              </time>
            ) : null
          }
        />
      ),
    },
    {
      id: "converting",
      title: converted
        ? COPY.steps.converted(CROSS_CHAIN_TARGET.symbol)
        : held
          ? amounts.shortfall > 0n && beforeDeadline
            ? COPY.steps.waitingMore(amountText(amounts.shortfall, crossChain))
            : COPY.steps.shortDeposit
          : COPY.steps.converting(CROSS_CHAIN_TARGET.symbol),
      state: converted ? TIMELINE_STATES.done : TIMELINE_STATES.current,
      working: !held,
      aside: arrival ? (
        <TxLink hash={arrival.hash} chainId={CROSS_CHAIN_TARGET.chainId} />
      ) : undefined,
      description: (
        <div className="flex flex-col gap-1.5">
          {converted ? (
            success && crossChain.delivered ? (
              <Figure
                mark={targetMark}
                amount={amountText(BigInt(crossChain.delivered), CROSS_CHAIN_TARGET)}
                rest={COPY.arrived(base)}
                time={time(crossChain.convertedAt)}
              />
            ) : null
          ) : (
            <>
              {held ? null : (
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1.5 pt-0.5 text-xs">
                  {originMark}
                  {COPY.onChain(crossChain.symbol, chain)}
                  <ArrowRight aria-hidden className="size-[var(--fw-icon-sm)] shrink-0" />
                  {targetMark}
                  {COPY.onChain(CROSS_CHAIN_TARGET.symbol, base)}
                </span>
              )}
              <StepLine>{convertingStep}</StepLine>
            </>
          )}
        </div>
      ),
    },
    ...last.steps,
  ];
  return (
    <section aria-labelledby="pay-cross-progress" className={`flex flex-col ${ENTER}`}>
      <h2 id="pay-cross-progress" className="sr-only">
        {PAY_COPY.progress}
      </h2>
      {topUp && canTopUp ? (
        <div className={`flex flex-col gap-4 border-b border-line p-4 sm:p-5 ${FADE_IN}`}>
          <div className="hidden phone:flex phone:flex-col phone:gap-1 phone:pt-1 phone:text-center">
            <p className="text-lg font-semibold text-balance text-ink">
              {COPY.sendMore(amountText(amounts.shortfall, crossChain))}
            </p>
            <p className="text-sm text-balance text-muted">
              {COPY.shortArrived(receivedText, deadline)}
            </p>
          </div>
          <SendAddress
            address={topUp.depositAddress}
            amount={amounts.shortfall}
            token={{ symbol: crossChain.symbol, decimals: crossChain.decimals }}
            network={chain}
          />
          <AmountRows
            className="border-t border-line pt-3 phone:-mt-1 phone:pt-0"
            rows={[
              { term: COPY.topUpDeadline, value: deadline },
              {
                term: COPY.refundsTo,
                value: (
                  <TruncatedAddress
                    address={crossChain.refundTo}
                    className="text-xs phone:font-sans phone:text-base"
                  />
                ),
              },
            ]}
          />
        </div>
      ) : null}
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        {/* A short deposit pays nothing: the payer still owes the invoice. */}
        {calm && !held ? <NothingMore /> : null}
        <LiveLine>{last.line ?? converting}</LiveLine>
        <Timeline label={PAY_COPY.progress} entries={steps} />
        {!held && (amounts.refunded > 0n || amounts.overpaid > 0n) ? (
          <CrossChainRefundNote crossChain={crossChain} amounts={amounts} refundTx={refundTx} />
        ) : null}
        <PoweredByNearIntents />
      </div>
    </section>
  );
}

/** Shortened refund address with full-address tooltip; clicks through to the refund tx when known. */
export function RefundAddress({
  address,
  tx,
  blockchain,
  className,
}: {
  address: string;
  tx: { hash: string; explorerUrl?: string } | null;
  blockchain: string;
  className?: string;
}) {
  const link = tx ? blockchainTxLink(blockchain, tx) : null;
  if (!link) return <TruncatedAddress address={address} className={className} />;
  return (
    <Tooltip content={address}>
      <a
        href={link.href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${shortAddress(address)} (${link.name}${PAY_COPY.newTab})`}
        className={cx(
          "inline-flex items-center gap-1 rounded-sm font-mono underline decoration-line-strong underline-offset-4 outline-none hover:text-ink hover:decoration-ink focus-visible:outline-2 focus-visible:outline-focus",
          className,
        )}
      >
        {shortAddress(address)}
        <ExternalLink aria-hidden className="size-3 shrink-0" />
      </a>
    </Tooltip>
  );
}

/** Shows either the confirmed NEAR Intents refund or an overpayment awaiting automatic return. */
export function CrossChainRefundNote({
  crossChain,
  amounts,
  refundTx = null,
}: {
  crossChain: CrossChain;
  amounts: ReturnType<typeof crossChainAmounts>;
  refundTx?: { hash: string; explorerUrl?: string } | null;
}) {
  if (amounts.refunded > 0n) {
    return (
      <div className="flex items-start gap-2.5 rounded-md bg-surface-2 px-3.5 py-2.5 text-xs phone:border phone:border-line phone:bg-transparent phone:text-sm">
        <Undo2 aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted" />
        <p className="min-w-0 leading-relaxed text-muted">
          <span className="font-medium text-ink tabular-nums">
            {amountText(amounts.refunded, crossChain)}
          </span>{" "}
          {COPY.returnedLabel}{" "}
          <RefundAddress
            address={crossChain.refundTo}
            tx={refundTx}
            blockchain={crossChain.blockchain}
            className="text-xs text-ink"
          />
          .
        </p>
      </div>
    );
  }
  if (amounts.overpaid <= 0n) return null;
  return (
    <div className="flex items-start gap-2.5 rounded-md bg-surface-2 px-3.5 py-2.5 text-xs phone:border phone:border-line phone:bg-transparent phone:text-sm">
      <Undo2 aria-hidden className="mt-0.5 size-3.5 shrink-0 text-warning" />
      <p className="min-w-0 leading-relaxed text-muted">
        <span className="font-medium text-warning tabular-nums">
          {COPY.overpaidTitle(amountText(amounts.overpaid, crossChain))}.
        </span>{" "}
        {COPY.overpaidPending}{" "}
        <TruncatedAddress address={crossChain.refundTo} className="text-xs text-ink" />,{" "}
        {COPY.overpaidLessFee}
      </p>
    </div>
  );
}

function shortDepositLine(c: CrossChain, now: number): string {
  return now < Date.parse(c.deadline)
    ? COPY.incomplete(timeOfDay(c.deadline))
    : COPY.incompleteLate;
}

export function CrossChainEnded({ crossChain }: { crossChain: CrossChain }) {
  const refunded = BigInt(crossChain.refunded ?? "0");
  const returned = refunded > 0n ? refunded : BigInt(crossChain.deposited ?? "0");
  const isRefunded = crossChain.status === CROSS_CHAIN_STATUSES.refunded;
  const refundTx = crossChainRefundTx(crossChain, new Set());
  return (
    <div
      role="status"
      className="flex items-start gap-3 border-b border-line px-4 py-3 text-sm sm:px-5"
    >
      <span className="mt-0.5">
        <CrossChainIcon
          small
          blockchain={crossChain.blockchain}
          symbol={crossChain.symbol}
          coingeckoId={crossChain.coingeckoId}
        />
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-ink">
          {returned > 0n ? (
            <>
              {isRefunded
                ? COPY.refundedAmount(amountText(returned, crossChain))
                : COPY.failedAmount(amountText(returned, crossChain))}{" "}
              <RefundAddress
                address={crossChain.refundTo}
                tx={refundTx}
                blockchain={crossChain.blockchain}
                className="text-xs"
              />
              .
            </>
          ) : isRefunded ? (
            COPY.refunded
          ) : (
            COPY.failed
          )}
        </span>
        <span className="text-xs text-muted">{COPY.supportId(crossChain.quoteId)}</span>
      </div>
    </div>
  );
}
