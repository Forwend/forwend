"use client";

import { buttonClasses, TokenChip } from "@forwend/ui-web";
import Link from "next/link";
import { useEffect, useState } from "react";
import { APP_ROUTES } from "@/shared/config/routes";
import { chainName } from "@/shared/lib/chains";
import { PAIRS } from "./constants/sandstone";
import styles from "./hero.module.css";
import page from "./sandstone.module.css";

const STATS = [
  { label: "Networks", value: "4" },
  { label: "Stablecoins", value: "2" },
  { label: "Payer sign-ups", value: "0" },
] as const;

export function SandstoneHero() {
  const [card, setCard] = useState(false);

  useEffect(() => {
    const update = () => setCard(window.scrollY > 8);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <section className={styles.hero} data-card={card || undefined} aria-labelledby="hero-title">
      <div className={styles.stage}>
        <div className={styles.grid} aria-hidden="true" />
        <div className={styles.frame} aria-hidden="true" />
        <h1 id="hero-title" className={styles.title}>
          <span>See</span> <span className={styles.mid}>every</span> <span>step.</span>
        </h1>
        {/* The networks card below names the same pairs for screen readers. */}
        <div className={styles.pairs} aria-hidden="true">
          {PAIRS.map((pair) => (
            <TokenChip key={pair.chainId} token={pair.symbol} network={chainName(pair.chainId)} />
          ))}
        </div>
      </div>
      <div className={`${page.rails} ${styles.after}`}>
        <div className={styles.copy}>
          <p className={page.lead}>
            Get paid in stablecoins with invoices, payment links and checkout. Follow each payment
            until it is in your wallet.
          </p>
          <div className={styles.actions}>
            <Link
              prefetch={false}
              href={APP_ROUTES.signIn}
              className={buttonClasses({ size: "lg" })}
            >
              Get started
            </Link>
            <a href="#product" className={page.textLink}>
              See how it works
            </a>
          </div>
        </div>
        <dl className={`${styles.stats} fw-reveal fw-reveal-late`}>
          {STATS.map((stat) => (
            <div key={stat.label}>
              <dt>{stat.label}</dt>
              <dd>{stat.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
