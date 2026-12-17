"use client";

import { Badge, Money, PAYMENT_STATUS, RowButton, StatusPill, TokenChip } from "@forwend/ui-web";
import { FileText, Link2, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { docsPath } from "@/shared/config/docs-routes";
import { SITE } from "@/shared/config/site";
import { SAMPLE_INVOICE as invoice } from "@/shared/examples/sample-invoice";
import styles from "./features.module.css";
import page from "./sandstone.module.css";

function Usdc({ baseUnits }: { baseUnits: bigint }) {
  return <Money baseUnits={baseUnits} decimals={6} token="USDC" fractionDigits={2} />;
}

function InvoiceFigure() {
  return (
    <div className={styles.drawing}>
      <div className={page.sheet}>
        <div className={page.sheetRow}>
          <strong>Invoice {invoice.id}</strong>
          <span className={page.sheetMuted}>Due 15 Jan 2027</span>
        </div>
        <div className={page.sheetRow}>
          <span className={page.sheetMuted}>Bill to</span>
          <span>{invoice.client}</span>
        </div>
        <div className={page.sheetRow}>
          <span>{invoice.service}</span>
          <Usdc baseUnits={1000000000n} />
        </div>
        <div className={page.sheetRow}>
          <span>Hosting setup</span>
          <Usdc baseUnits={250000000n} />
        </div>
        <div className={`${page.sheetRow} ${page.sheetTotal}`}>
          <span>Total due</span>
          <Usdc baseUnits={invoice.baseUnits} />
        </div>
        <div className={page.sheetRow}>
          <span className={`${page.sheetMuted} ${styles.withIcon}`}>
            <FileText aria-hidden className="size-4" />
            Invoice PDF
          </span>
          <TokenChip token={invoice.token} network={invoice.network} />
        </div>
      </div>
      <div className={styles.float}>
        <StatusPill status={PAYMENT_STATUS.paid} />
        <span>{invoice.client} paid</span>
      </div>
    </div>
  );
}

function LinkFigure() {
  return (
    <div className={styles.drawing}>
      <div className={page.sheet}>
        <span className={page.sheetMuted}>Payment link</span>
        <strong className={page.amount}>Logo design</strong>
        <div className={styles.url}>
          <Link2 aria-hidden className="size-4 shrink-0" />
          <span>{new URL(SITE.url).host}/l/logo-design</span>
        </div>
        <div className={page.sheetRow}>
          <span className={page.sheetMuted}>Fixed price</span>
          <Usdc baseUnits={450000000n} />
        </div>
        <div className={page.sheetRow}>
          <span className={page.sheetMuted}>Paid</span>
          <span>3 times</span>
        </div>
      </div>
      <div className={styles.float}>
        <TokenChip token="USDC" network="Arc" />
        <span>New payment</span>
      </div>
    </div>
  );
}

function CheckoutFigure() {
  return (
    <div className={styles.drawing}>
      <pre data-theme="dark" className={page.code}>
        <span className={page.codeMuted}>POST /v1/profiles/:profileId/checkout-sessions</span>
        {"\n{\n"}
        {'  "storeId": '}
        <span className={page.codeString}>"store_8f2"</span>
        {",\n"}
        {'  "amountUsd": '}
        <span className={page.codeString}>"89.00"</span>
        {",\n"}
        {'  "reference": '}
        <span className={page.codeString}>"order-1042"</span>
        {"\n}\n\n"}
        <span className={page.codeMuted}>201 Created</span>
      </pre>
      <div className={styles.float}>
        <span className={page.sheetMuted}>order-1042</span>
        <Money baseUnits={89000000n} decimals={6} token="OUSD" fractionDigits={2} />
      </div>
    </div>
  );
}

const FEATURES = [
  {
    id: "invoices",
    title: "Invoices",
    icon: FileText,
    body: "Add the items, a due date and your billing details. Your client gets a link and a PDF, and pays from any wallet.",
    link: { label: "How invoices work", slug: "collect/invoices" },
    figure: <InvoiceFigure />,
    // Read out in place of the drawing, which is an example and holds no controls.
    figureLabel: `Example invoice ${invoice.id} to ${invoice.client} for 1,250.00 USDC on Base, paid.`,
  },
  {
    id: "payment-links",
    title: "Payment links",
    icon: Link2,
    body: "Set a fixed price or let people choose the amount. Post the link in a message or on your site.",
    link: { label: "How payment links work", slug: "collect/payment-links" },
    figure: <LinkFigure />,
    figureLabel: "Example payment link for a logo design at 450.00 USDC, paid 3 times.",
  },
  {
    id: "checkout",
    title: "Checkout",
    icon: ShoppingBag,
    body: "Create a checkout on your server with one request. Send buyers to the hosted page or embed it in yours.",
    link: { label: "Start with the API", slug: "start/first-test-payment" },
    figure: <CheckoutFigure />,
    figureLabel: "Example request that creates a checkout for order-1042, paid as 89.00 OUSD.",
  },
] as const;

export function SandstoneFeatures() {
  const section = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  // The list moves on by itself until someone picks an item.
  const [auto, setAuto] = useState(true);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const element = section.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) =>
      setVisible(entry?.isIntersecting ?? false),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      ref={section}
      id="product"
      className={page.section}
      aria-labelledby="product-title"
      data-visible={visible || undefined}
    >
      <div className={`${page.rails} ${styles.split}`}>
        <div>
          <div className={`${styles.head} fw-reveal`}>
            <h2 id="product-title" className={page.title}>
              <span className={page.mute}>Ask for money</span> <span>the way you work.</span>
            </h2>
            <p className={page.lead}>
              Your client pays from a wallet or exchange. They see the token, network and amount,
              and need no account.
            </p>
          </div>
          <ul className={`${styles.list} fw-reveal`}>
            {FEATURES.map((feature, index) => {
              const open = index === active;
              const Icon = feature.icon;
              return (
                <li key={feature.id} className={styles.item} data-open={open || undefined}>
                  <h3>
                    <RowButton
                      aria-expanded={open}
                      aria-controls={`${feature.id}-panel`}
                      onClick={() => {
                        setActive(index);
                        setAuto(false);
                      }}
                      className={styles.itemButton}
                    >
                      <Icon aria-hidden className={`${styles.itemIcon} size-5`} />
                      {feature.title}
                    </RowButton>
                  </h3>
                  <div id={`${feature.id}-panel`} className={styles.panel} inert={!open}>
                    <div className={styles.panelClip}>
                      <div className={styles.panelBody}>
                        <p>{feature.body}</p>
                        <Link
                          prefetch={false}
                          href={docsPath(feature.link.slug)}
                          className={page.textLink}
                        >
                          {feature.link.label}
                        </Link>
                      </div>
                    </div>
                  </div>
                  {auto && open ? (
                    <span
                      aria-hidden="true"
                      className={styles.progress}
                      onAnimationEnd={() => setActive((index + 1) % FEATURES.length)}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
        <div className={`${styles.figures} fw-reveal fw-reveal-late`}>
          <span className={styles.badge}>
            <Badge>Example</Badge>
          </span>
          {FEATURES.map((feature, index) => (
            <div
              key={feature.id}
              role="img"
              aria-label={feature.figureLabel}
              aria-hidden={index !== active || undefined}
              data-active={index === active || undefined}
              className={styles.figure}
            >
              {feature.figure}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
