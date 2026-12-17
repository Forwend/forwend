import {
  Badge,
  BrandIcon,
  buttonClasses,
  Money,
  PAYMENT_STATUS,
  PaymentTimeline,
  STEP_STATES,
  StatusPill,
  TokenChip,
} from "@forwend/ui-web";
import { Check, Wallet } from "lucide-react";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { TokenMark } from "@/shared/components/chains/token-mark";
import { docsPath } from "@/shared/config/docs-routes";
import { APP_ROUTES } from "@/shared/config/routes";
import { SAMPLE_INVOICE as invoice } from "@/shared/examples/sample-invoice";
import styles from "./bento.module.css";
import { PAIRS } from "./constants/sandstone";
import page from "./sandstone.module.css";

// Each lane starts beside one source chip, meets the others at NEAR Intents, then runs to the target.
const LANES = ["M0 14 C30 14 30 60 55 60 H100", "M0 60 H100", "M0 106 C30 106 30 60 55 60 H100"];

function BentoCard({
  title,
  text,
  wide,
  sample,
  children,
}: {
  title: string;
  text: string;
  wide?: boolean;
  sample?: boolean;
  children: ReactNode;
}) {
  return (
    <article className={`${styles.card} ${wide ? styles.wide : styles.narrow} fw-reveal`}>
      <div className={styles.cardHead}>
        <h3 className={styles.cardTitle}>{title}</h3>
        {sample ? <Badge>Example</Badge> : null}
      </div>
      <p className={page.small}>{text}</p>
      <div className={styles.art}>{children}</div>
    </article>
  );
}

export function SandstoneBento() {
  return (
    <section id="how-it-works" className={page.section} aria-labelledby="how-title">
      <div className={page.rails}>
        <div className={`${styles.headRow} fw-reveal`}>
          <h2 id="how-title" className={page.title}>
            <span className={page.mute}>Know where</span> <span>every payment is.</span>
          </h2>
          <Link
            prefetch={false}
            href={APP_ROUTES.docs}
            className={buttonClasses({ variant: "secondary" })}
          >
            Read the docs
          </Link>
        </div>
        <div className={styles.bento}>
          <BentoCard
            wide
            sample
            title="Follow every step"
            text="Detected, confirmed and in your wallet are separate steps. You see each one, and your server gets a signed webhook."
          >
            <div
              role="img"
              aria-label={`Example: invoice ${invoice.id} for 1,250.00 USDC was detected, confirmed and is in the wallet. A signed invoice.paid webhook went to the merchant's server.`}
              className={styles.status}
            >
              <div className={page.sheet}>
                <div className={page.sheetRow}>
                  <strong>Invoice {invoice.id}</strong>
                  <StatusPill status={PAYMENT_STATUS.settled} />
                </div>
                <span className={page.amount}>
                  <Money
                    baseUnits={invoice.baseUnits}
                    decimals={invoice.decimals}
                    token={invoice.token}
                    fractionDigits={2}
                  />
                </span>
                <PaymentTimeline
                  label="Example payment steps"
                  steps={[
                    { label: "Detected", state: STEP_STATES.complete },
                    { label: "Confirmed", state: STEP_STATES.complete },
                    { label: "In wallet", state: STEP_STATES.complete },
                  ]}
                />
              </div>
              <pre data-theme="dark" className={page.code}>
                <span className={page.codeMuted}>POST /webhooks</span>
                {'\n{ "type": '}
                <span className={page.codeString}>"invoice.paid"</span>
                {" }"}
              </pre>
            </div>
          </BentoCard>
          <BentoCard
            title="Your payer picks the network"
            text="The pay page names the exact token and network before anyone sends money."
          >
            <ul className={`${page.sheet} ${styles.pairs}`}>
              {PAIRS.map((pair) => (
                <li key={pair.chainId}>
                  <TokenMark chainId={pair.chainId} symbol={pair.symbol} />
                </li>
              ))}
            </ul>
          </BentoCard>
          <BentoCard
            sample
            title="No account for your payer"
            text="They open the link and pay from a wallet or exchange."
          >
            <div
              role="img"
              aria-label="Example: a payer opens the link, picks USDC on Arc and sends 450.00 USDC from a wallet."
              className={styles.pay}
            >
              <div className={styles.pill}>
                <Wallet aria-hidden className="size-6 shrink-0 text-muted" />
                <Money baseUnits={450000000n} decimals={6} token="USDC" fractionDigits={2} nowrap />
                <span className={styles.pillAction}>Pay</span>
              </div>
              <ul className={styles.checklist}>
                {["Open the link", "Pick USDC on Arc", "Send from a wallet"].map((step, index) => (
                  <li key={step}>
                    {step}
                    <span className={styles.check} style={{ "--at": index } as CSSProperties}>
                      <Check aria-hidden strokeWidth={3} className="size-2.5" />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </BentoCard>
          <BentoCard
            wide
            sample
            title="Pay from other chains"
            text="In live mode, when you accept USDC on Base, your client can pay with a token from another chain. NEAR Intents converts it, and the amount due arrives as USDC on Base."
          >
            <div
              role="img"
              aria-label="Example: a payer sends ETH on Arbitrum, USDT on Tron or SOL on Solana. NEAR Intents converts it, and USDC arrives on Base."
              className={styles.flow}
            >
              <div className={styles.sources}>
                <TokenChip token="ETH" network="Arbitrum" />
                <TokenChip token="USDT" network="Tron" />
                <TokenChip token="SOL" network="Solana" />
              </div>
              <div className={styles.lanes}>
                <svg viewBox="0 0 100 120" preserveAspectRatio="none" aria-hidden="true">
                  {LANES.map((lane) => (
                    <path key={lane} d={lane} className={styles.lane} />
                  ))}
                  {LANES.map((lane, index) => (
                    <path
                      key={`packet-${lane}`}
                      d={lane}
                      pathLength={100}
                      className={styles.packet}
                      style={{ "--at": index } as CSSProperties}
                    />
                  ))}
                </svg>
                <span className={styles.node}>
                  <BrandIcon name="near" className="size-4" />
                  NEAR Intents
                </span>
              </div>
              <div className={styles.target}>
                <TokenChip token="USDC" network="Base" />
              </div>
            </div>
          </BentoCard>
        </div>
        <p className={`${styles.more} fw-reveal`}>
          <Link prefetch={false} href={docsPath("reference/networks")} className={page.textLink}>
            Networks and tokens
          </Link>
          <Link prefetch={false} href={docsPath("payments/cross-chain")} className={page.textLink}>
            Payments from other chains
          </Link>
        </p>
      </div>
    </section>
  );
}
