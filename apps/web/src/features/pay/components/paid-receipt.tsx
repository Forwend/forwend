import { buttonClasses, DetailList, DetailRow, SuccessCheck } from "@forwend/ui-web";
import { ExternalLink, FileDown } from "lucide-react";
import type { ReactNode } from "react";
import { INVOICE_PDFS } from "@/features/invoices/constants/invoices";
import { invoicePdfUrl, isReturnLink } from "@/features/invoices/lib/invoices";
import type { PublicInvoice } from "@/features/invoices/types/invoices";
import { CrossChainRefundNote, RefundAddress } from "@/features/pay/components/crosschain-progress";
import { Overpaid } from "@/features/pay/components/held-note";
import { EMBED_LAYOUTS } from "@/features/pay/constants/embed";
import { PAY_COPY as COPY } from "@/features/pay/constants/pay-copy";
import { crossChainAmounts } from "@/features/pay/lib/crosschain";
import { payeeName, receiptDeposits } from "@/features/pay/lib/pay";
import type { EmbedLayout, PayToken } from "@/features/pay/types/pay";
import { CrossChainIcon, TokenIcon } from "@/shared/components/chains/token-mark";
import { CROSS_CHAIN_STATUSES } from "@/shared/constants/chains";
import { PHONE_ACTION } from "@/shared/constants/phone-action";
import {
  baseDepositHashes,
  blockchainName,
  chainName,
  crossChainOptionRecorded,
  crossChainRefundTx,
  isCrossChainTarget,
  txLink,
} from "@/shared/lib/chains";
import { dateTime } from "@/shared/lib/dates";
import { amountText } from "@/shared/lib/money";

export interface PaidReceiptProps {
  invoice: PublicInvoice;
  linkToken: string;
  token: PayToken;
  embed?: EmbedLayout;
}

export function PaidReceipt({ invoice, linkToken, token, embed }: PaidReceiptProps) {
  const last = receiptDeposits(invoice).at(-1);
  const tx = last ? txLink(invoice.chainId, last.txHash) : null;
  const name = payeeName(invoice);
  const cross =
    invoice.crossChain?.status === CROSS_CHAIN_STATUSES.success && crossChainOptionRecorded(invoice)
      ? invoice.crossChain
      : null;
  const crossAmounts = cross ? crossChainAmounts(cross) : null;
  const baseOption = invoice.options.find(isCrossChainTarget);
  const baseHashes = baseDepositHashes(
    baseOption?.deposits.length
      ? baseOption.deposits
      : isCrossChainTarget(invoice)
        ? invoice.deposits
        : [],
  );
  const refundTx = cross ? crossChainRefundTx(cross, baseHashes) : null;
  const back =
    embed !== EMBED_LAYOUTS.element && invoice.returnUrl && isReturnLink(invoice.returnUrl)
      ? invoice.returnUrl
      : null;
  const backLabel = back ? COPY.backTo(new URL(back).host) : "";
  const receipt = (
    <a
      href={invoicePdfUrl(linkToken, INVOICE_PDFS.receipt)}
      className={`${buttonClasses({ variant: back ? "secondary" : "primary", size: "lg" })} w-full`}
    >
      <FileDown aria-hidden className="size-[var(--fw-icon-sm)]" />
      {COPY.receiptPdf}
    </a>
  );
  return (
    <div className="flex flex-col">
      <p
        role="status"
        className="mx-4 mb-3 hidden items-center justify-between gap-4 rounded-md bg-success-soft px-4 py-3.5 text-success phone:flex"
      >
        <span className="text-lg font-semibold">{COPY.paid}</span>
        {invoice.paidAt ? (
          <time dateTime={invoice.paidAt} className="text-sm">
            {dateTime(invoice.paidAt)}
          </time>
        ) : null}
      </p>
      <div className="flex items-center gap-3 p-4 phone:hidden sm:p-5">
        <span aria-hidden className="shrink-0">
          <SuccessCheck className="size-11" />
        </span>
        <div className="min-w-0">
          <p role="status" className="text-lg font-semibold text-ink">
            {COPY.paid}
          </p>
          {embed ? null : <p className="text-sm text-muted">{COPY.closeHint}</p>}
        </div>
      </div>
      {/* Phones: the figure and the paid line already say how much and when. */}
      <DetailList className="border-y border-line phone:[&>:first-child]:hidden phone:[&>:has(time)]:hidden">
        <DetailRow term={COPY.receiptRows.amount}>
          <Marked mark={<TokenIcon small chainId={invoice.chainId} symbol={token.symbol} />}>
            <span className="font-medium tabular-nums">
              {amountText(BigInt(invoice.amount), token)}
            </span>{" "}
            <span className="text-muted">{COPY.on(chainName(invoice.chainId))}</span>
          </Marked>
        </DetailRow>
        {name ? <DetailRow term={COPY.receiptRows.to}>{name}</DetailRow> : null}
        {cross ? (
          <DetailRow term={COPY.crossChain.paidWith}>
            <Marked
              mark={
                <CrossChainIcon
                  small
                  blockchain={cross.blockchain}
                  symbol={cross.symbol}
                  coingeckoId={cross.coingeckoId}
                />
              }
            >
              {COPY.crossChain.paidWithValue(
                amountText(BigInt(cross.deposited ?? cross.amountIn), cross),
                blockchainName(cross.blockchain),
              )}
            </Marked>
          </DetailRow>
        ) : null}
        {cross && crossAmounts && crossAmounts.refunded > 0n ? (
          <DetailRow term={COPY.crossChain.refundedRow}>
            <Marked
              mark={
                <CrossChainIcon
                  small
                  blockchain={cross.blockchain}
                  symbol={cross.symbol}
                  coingeckoId={cross.coingeckoId}
                />
              }
            >
              <span className="inline-flex flex-wrap items-baseline justify-end gap-x-1.5">
                <span className="font-medium tabular-nums">
                  {amountText(crossAmounts.refunded, cross)}
                </span>
                <span className="text-muted">{COPY.crossChain.refundedTo}</span>
                <RefundAddress
                  address={cross.refundTo}
                  tx={refundTx}
                  blockchain={cross.blockchain}
                  className="text-xs text-muted"
                />
              </span>
            </Marked>
          </DetailRow>
        ) : null}
        {invoice.paidAt ? (
          <DetailRow term={COPY.receiptRows.date}>
            <time dateTime={invoice.paidAt}>{dateTime(invoice.paidAt)}</time>
          </DetailRow>
        ) : null}
        {tx ? (
          <DetailRow term={COPY.receiptRows.transaction}>
            <a
              href={tx.href}
              target="_blank"
              rel="noopener noreferrer"
              title={last?.txHash}
              className={`${buttonClasses({ variant: "link" })} gap-1.5 text-sm`}
            >
              {COPY.viewTx}
              <ExternalLink aria-hidden className="size-[var(--fw-icon-sm)]" />
            </a>
          </DetailRow>
        ) : null}
      </DetailList>
      <div className="flex flex-col gap-2 px-4 pt-4 empty:hidden sm:px-5">
        <Overpaid invoice={invoice} token={token} />
        {cross && crossAmounts && crossAmounts.refunded === 0n && crossAmounts.overpaid > 0n ? (
          <CrossChainRefundNote crossChain={cross} amounts={crossAmounts} />
        ) : null}
      </div>
      <div className="flex flex-col gap-2 p-4 sm:p-5">
        <div data-phone-action className={`contents ${PHONE_ACTION}`}>
          {back ? (
            // From a full embed the way back leaves the merchant's checkout page, not the frame.
            <a
              href={back}
              target={embed ? "_top" : undefined}
              rel="noopener noreferrer"
              title={backLabel}
              className={`${buttonClasses({ variant: "primary", size: "lg" })} w-full min-w-0`}
            >
              <span className="truncate">{backLabel}</span>
            </a>
          ) : (
            receipt
          )}
        </div>
        {back ? receipt : null}
      </div>
    </div>
  );
}

function Marked({ mark, children }: { mark: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-baseline gap-2">
      <span className="-my-0.5 self-center">{mark}</span>
      <span className="min-w-0">{children}</span>
    </span>
  );
}
