import { Money } from "@forwend/ui-web";
import { DOCUMENT_KINDS } from "@/features/invoices/constants/invoices";
import { invoiceNumber, optionFees } from "@/features/invoices/lib/invoices";
import type { PublicInvoice } from "@/features/invoices/types/invoices";
import { TestnetBadge } from "@/features/pay/components/testnet-badge";
import { PAY_STATES } from "@/features/pay/constants/pay";
import { PAY_COPY as COPY } from "@/features/pay/constants/pay-copy";
import { payeeName } from "@/features/pay/lib/pay";
import type { PayStatus, PayToken } from "@/features/pay/types/pay";
import { Payee } from "@/features/stores/components/payee";
import { TokenIcon } from "@/shared/components/chains/token-mark";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import { PHONE_FIGURE } from "@/shared/constants/phone-figure";
import { chainName } from "@/shared/lib/chains";
import { amountText, exactDigits } from "@/shared/lib/money";

export interface PaySummaryProps {
  invoice: PublicInvoice;
  token: PayToken;
  pay: PayStatus;
  picking: boolean;
}

export function PaySummary({ invoice, token, pay, picking }: PaySummaryProps) {
  const number = invoiceNumber(invoice.number);
  const amount = BigInt(invoice.amount);
  const done = pay.state === PAY_STATES.paid || pay.state === PAY_STATES.settled;
  const partial = pay.canSend && pay.received > 0n;
  const shown = partial ? pay.remaining : amount;
  const fees = optionFees(invoice);
  const unit = picking ? { ...token, symbol: MONEY_COPY.usd } : token;
  const units = (n: bigint) => amountText(n, unit);
  // Every option carries the same fees, so they read in USD before a pick too.
  const feeLine =
    fees.clientPays && fees.total > 0n && !partial
      ? COPY.withFees(units(fees.net), [
          ...(fees.network > 0n ? [COPY.networkFee(units(fees.network))] : []),
          ...(fees.platform > 0n ? [COPY.platformFee(units(fees.platform))] : []),
        ])
      : null;
  return (
    <section
      aria-labelledby="pay-amount"
      className="order-1 flex min-w-0 flex-col gap-5 phone:gap-9 phone:pt-2 phone:text-center lg:gap-6"
    >
      <div className="flex items-center justify-between gap-3 phone:flex-col">
        <Payee
          name={payeeName(invoice) ?? COPY.noIssuer}
          subtitle={
            invoice.documentKind === DOCUMENT_KINDS.none
              ? COPY.checkout
              : invoice.issuer
                ? COPY.invoice(number)
                : COPY.request(number)
          }
          brand={invoice.brand}
        />
        {invoice.livemode ? null : <TestnetBadge />}
      </div>
      <div className="flex flex-col gap-1.5 phone:items-center phone:gap-3">
        <h2 id="pay-amount" className="text-sm text-muted phone:text-base">
          {done
            ? COPY.amountPaid
            : partial
              ? COPY.leftToPay
              : pay.canSend
                ? COPY.amountDue
                : COPY.amount}
        </h2>
        <Money
          baseUnits={shown}
          decimals={token.decimals}
          fractionDigits={exactDigits(shown, token.decimals)}
          token={picking ? MONEY_COPY.usd : token.symbol}
          className={`min-w-0 text-amount-lg text-ink ${PHONE_FIGURE}`}
        />
        <p
          className={`flex items-center gap-2 text-sm text-muted ${picking && !feeLine ? "invisible" : ""}`}
        >
          {picking && feeLine ? (
            feeLine
          ) : (
            <>
              <TokenIcon small chainId={invoice.chainId} symbol={token.symbol} />
              {COPY.on(chainName(invoice.chainId))}
            </>
          )}
        </p>
        {feeLine && !picking ? <p className="text-sm text-muted">{feeLine}</p> : null}
      </div>
    </section>
  );
}
