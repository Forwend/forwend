import { TIMELINE_STATES, Timeline, type TimelineEntry } from "@forwend/ui-web";
import { CheckStatus } from "@/features/invoices/components/check-status";
import { INVOICE_COPY } from "@/features/invoices/constants/invoices-copy";
import type { PublicInvoice } from "@/features/invoices/types/invoices";
import { Overpaid } from "@/features/pay/components/held-note";
import {
  Figure,
  LiveLine,
  NothingMore,
  TxLink,
  useLastSteps,
} from "@/features/pay/components/pay-progress";
import { PayTokenMark } from "@/features/pay/components/token-marks";
import { PAY_STATES } from "@/features/pay/constants/pay";
import { PAY_COPY as COPY } from "@/features/pay/constants/pay-copy";
import { payeeName, seenInFull, stateLine } from "@/features/pay/lib/pay";
import type { PayStatus, PayToken } from "@/features/pay/types/pay";
import { ENTER } from "@/shared/constants/motion";
import { timeNear } from "@/shared/lib/dates";
import { amountText } from "@/shared/lib/money";

export interface PayReceivedProps {
  invoice: PublicInvoice;
  linkToken: string;
  pay: PayStatus;
  token: PayToken;
  network: string;
  now: number;
  readAt: number | null;
  lead: boolean;
}

export function PayReceived({
  invoice,
  linkToken,
  pay,
  token,
  network,
  now,
  readAt,
  lead,
}: PayReceivedProps) {
  const today = new Date(now).toISOString();
  const deposits = invoice.deposits.filter((d) => !d.late);
  const money = (units: bigint) => amountText(units, token);
  const last = useLastSteps({
    invoice,
    network,
    payee: payeeName(invoice),
    readAt,
    arrived: true,
    counting: pay.state === PAY_STATES.confirming,
    partial: pay.state === PAY_STATES.partial || pay.remaining > 0n,
    line: stateLine(invoice, pay, token),
  });
  const steps: TimelineEntry[] = [
    ...deposits.map((d, i) => ({
      id: `${d.txHash}:${d.logIndex}`,
      title: i === 0 ? COPY.steps.received : COPY.steps.receivedMore,
      state: TIMELINE_STATES.done,
      aside: <TxLink hash={d.txHash} chainId={invoice.chainId} />,
      description: (
        <Figure
          mark={<PayTokenMark chainId={invoice.chainId} symbol={token.symbol} />}
          amount={money(BigInt(d.amount))}
          rest={COPY.on(network)}
          time={<time dateTime={d.blockTime}>{timeNear(d.blockTime, today)}</time>}
        />
      ),
    })),
    ...last.steps,
  ];
  return (
    <section
      aria-labelledby="pay-progress"
      className={`flex flex-col gap-4 p-4 sm:p-5 ${ENTER} ${lead ? "" : "border-t border-line"}`}
    >
      <h2 id="pay-progress" className="sr-only">
        {COPY.progress}
      </h2>
      {/* Only once the whole amount came on time: a part payment may still owe the rest. */}
      {lead && seenInFull(invoice) ? <NothingMore /> : null}
      {pay.state === PAY_STATES.partial && pay.remaining > 0n ? (
        <DirectPartialSummary
          received={pay.received}
          total={BigInt(invoice.amount)}
          remaining={pay.remaining}
          money={money}
        />
      ) : null}
      {last.line ? <LiveLine>{last.line}</LiveLine> : null}
      {invoice.depositSummary && invoice.depositSummary.count > invoice.deposits.length ? (
        <p className="text-xs text-muted">{INVOICE_COPY.depositPreview}</p>
      ) : null}
      <Timeline label={COPY.progress} entries={steps} />
      <Overpaid invoice={invoice} token={token} />
      {pay.state === PAY_STATES.partial ? (
        <CheckStatus
          payToken={linkToken}
          network={network}
          money={money}
          nextCheckAt={invoice.nextCheckAt}
        />
      ) : null}
    </section>
  );
}

function DirectPartialSummary({
  received,
  total,
  remaining,
  money,
}: {
  received: bigint;
  total: bigint;
  remaining: bigint;
  money: (units: bigint) => string;
}) {
  const share = total > 0n ? Math.min(100, Number((received * 1000n) / total) / 10) : 0;
  return (
    <div className="flex flex-col gap-2 rounded-md bg-surface-2 px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-ink tabular-nums">
          {COPY.partialReceivedOf(money(received), money(total))}
        </span>
        <span className="font-medium text-warning tabular-nums">
          {COPY.partialLeft(money(remaining))}
        </span>
      </div>
      <span aria-hidden className="block h-1.5 w-full overflow-hidden rounded-pill bg-line">
        <span
          className="block h-full origin-left rounded-pill bg-accent"
          style={{ width: `${share}%` }}
        />
      </span>
    </div>
  );
}
