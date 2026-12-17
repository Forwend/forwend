"use client";

import {
  ACTIVITY_DIRECTIONS,
  ActivityRow,
  Button,
  CodeBlock,
  cx,
  PAYMENT_STATUS,
  QrCode,
  TruncatedAddress,
} from "@forwend/ui-web";
import { type ReactNode, useSyncExternalStore } from "react";
import { AGENTS_COPY } from "@/features/agents/constants/agents-copy";
import { InvoiceDocument } from "@/features/invoices/components/invoice-document";
import { NEW_INVOICE_COPY } from "@/features/invoices/constants/invoices-copy";
import { documentDate } from "@/features/invoices/lib/invoice-document";
import { LinkPreview } from "@/features/links/components/link-preview";
import { AMOUNT_KINDS } from "@/features/links/constants/links";
import { OptionPicker } from "@/features/pay/components/option-picker";
import { PaySummary } from "@/features/pay/components/pay-summary";
import { PAY_COPY } from "@/features/pay/constants/pay-copy";
import { PaymentJourney } from "@/features/payments/components/payment-journey";
import { paymentJourney, paymentMoney } from "@/features/payments/lib/payment-journey";
import { RECEIVE_COPY } from "@/features/receive/constants/receive-copy";
import { DeliveryStatusBadge } from "@/features/webhooks/components/delivery-status-badge";
import { DELIVERY_STATUSES } from "@/features/webhooks/constants/webhooks";
import { MoneyChip } from "@/shared/components/chains/money-chip";
import { SAMPLE_INVOICE } from "@/shared/examples/sample-invoice";
import { chainName } from "@/shared/lib/chains";
import { amountText } from "@/shared/lib/money";
import {
  SAMPLE_AGENT_PAYMENTS,
  SAMPLE_CHECKOUT,
  SAMPLE_DOCUMENT,
  SAMPLE_JOURNEY,
  SAMPLE_LINK,
  SAMPLE_RECEIVE,
  SAMPLE_WEBHOOK,
} from "./constants/samples";

const USDC = { symbol: "USDC", decimals: 6 } as const;
const usdc = (units: bigint) => amountText(units, USDC);
const PREVIEW = NEW_INVOICE_COPY.preview;

interface ExampleProps {
  label: string;
  className?: string;
  children: ReactNode;
}

/** The app's own parts with sample data: one picture to screen readers, and nothing in it takes focus or input. */
export function Example({ label, className, children }: ExampleProps) {
  return (
    <div role="img" aria-label={label} className={cx("example", className)}>
      <div inert className="app-ui">
        {children}
      </div>
    </div>
  );
}

export function InvoiceExample() {
  const total = SAMPLE_DOCUMENT.lines.reduce((sum, line) => sum + line.unitPrice, 0n);
  return (
    <Example label="Example invoice PDF, with sample data" className="paper">
      <InvoiceDocument
        label={`Invoice ${SAMPLE_INVOICE.id}`}
        kind="Invoice"
        number={SAMPLE_INVOICE.id}
        reference=""
        testnet={false}
        status={{
          label: PREVIEW.waiting,
          detail: "",
          figure: PREVIEW.amountDue,
          amount: usdc(total),
        }}
        from={SAMPLE_DOCUMENT.from}
        to={SAMPLE_DOCUMENT.to}
        facts={[
          [PREVIEW.issued, documentDate(SAMPLE_DOCUMENT.issued)],
          [PREVIEW.due, documentDate(SAMPLE_DOCUMENT.due)],
        ]}
        title={SAMPLE_INVOICE.service}
        lines={SAMPLE_DOCUMENT.lines.map((line) => ({
          description: line.description,
          quantity: line.quantity,
          unitPrice: usdc(line.unitPrice),
          amount: usdc(line.unitPrice),
        }))}
        totals={[[PREVIEW.total, usdc(total)]]}
        note=""
        pay={[PREVIEW.payAny(usdc(total)), PREVIEW.payPick]}
      />
    </Example>
  );
}

export function LinkExample() {
  return (
    <Example
      label="Example payment link page and three purchases, with sample data"
      className="stacked"
    >
      <LinkPreview
        typed={{
          title: SAMPLE_LINK.title,
          amountUsd: SAMPLE_LINK.amountUsd,
          minUsd: "",
          maxUsd: "",
          maxPayments: "",
        }}
        kind={AMOUNT_KINDS.fixed}
        store={undefined}
        endsAt={null}
        reusable
        active
      />
      <div className="fw-panel rows">
        {SAMPLE_LINK.purchases.map((purchase) => (
          <ActivityRow
            key={purchase.who}
            title={purchase.who}
            detail={SAMPLE_LINK.title}
            direction={ACTIVITY_DIRECTIONS.incoming}
            amount={{ baseUnits: SAMPLE_LINK.each, decimals: USDC.decimals, token: USDC.symbol }}
            status={purchase.status}
          />
        ))}
      </div>
    </Example>
  );
}

export function CheckoutExample() {
  const { invoice, pay, token, picked } = SAMPLE_CHECKOUT;
  return (
    <Example label="Example hosted checkout for an 89.00 USDC order, with sample data">
      <div className="fw-panel pay-box">
        <PaySummary invoice={invoice} token={token} pay={pay} picking={false} />
        <OptionPicker options={invoice.options} picked={picked} onPick={() => undefined} />
        <Button size="lg" className="w-full">
          {PAY_COPY.showAddress}
        </Button>
      </div>
    </Example>
  );
}

export function AgentExample() {
  return (
    <Example
      label="Example route priced at 0.01 USDC and two agent payments, with sample data"
      className="stacked"
    >
      <CodeBlock code={AGENTS_COPY.routeCode.next} language="ts" />
      <div className="fw-panel rows">
        {SAMPLE_AGENT_PAYMENTS.map((payment) => (
          <ActivityRow
            key={payment.id}
            title={payment.route}
            detail="Paid by an AI agent"
            direction={ACTIVITY_DIRECTIONS.incoming}
            amount={{ baseUnits: payment.amount, decimals: USDC.decimals, token: USDC.symbol }}
            status={PAYMENT_STATUS.paid}
          />
        ))}
      </div>
    </Example>
  );
}

export function WebhookExample() {
  return (
    <Example
      label="Example server code that creates a checkout, and three delivered webhook events, with sample data"
      className="stacked"
    >
      <CodeBlock code={SAMPLE_WEBHOOK.code} language="ts" />
      <div className="fw-panel rows">
        {SAMPLE_WEBHOOK.events.map((event) => (
          <div key={event} className="event-row">
            <code>{event}</code>
            <DeliveryStatusBadge status={DELIVERY_STATUSES.succeeded} />
          </div>
        ))}
      </div>
    </Example>
  );
}

export function ReceiveExample() {
  const { chainId, address, from, amount } = SAMPLE_RECEIVE;
  return (
    <Example
      label="Example receive address for USDC on Base, and a friend paying back 40.00 USDC, with sample data"
      className="stacked"
    >
      <div className="fw-panel receive-box">
        <MoneyChip chainId={chainId} symbol={USDC.symbol} />
        <QrCode
          value={address}
          label={RECEIVE_COPY.receiveQrLabel}
          className="w-36 p-2 shadow-sm"
        />
        <span className="grid justify-items-center gap-0.5 text-sm">
          <span className="text-muted">{RECEIVE_COPY.yourAddress(chainName(chainId))}</span>
          <TruncatedAddress address={address} />
        </span>
      </div>
      <div className="fw-panel rows">
        <ActivityRow
          title={from}
          detail="Paid back"
          direction={ACTIVITY_DIRECTIONS.incoming}
          amount={{ baseUnits: amount, decimals: USDC.decimals, token: USDC.symbol }}
          status={PAYMENT_STATUS.paid}
        />
      </div>
    </Example>
  );
}

const subscribe = () => () => {};

/** Its times are in the reader's time zone, so it renders after hydration, never on the server. */
export function JourneyExample() {
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return (
    <Example
      label="Example payment: sent as ETH on Arbitrum, converted by NEAR Intents, paid as USDC on Base and moved to the wallet, with sample data"
      className="journey"
    >
      {mounted ? (
        <PaymentJourney
          payment={SAMPLE_JOURNEY}
          steps={paymentJourney(SAMPLE_JOURNEY, paymentMoney(SAMPLE_JOURNEY))}
        />
      ) : null}
    </Example>
  );
}
