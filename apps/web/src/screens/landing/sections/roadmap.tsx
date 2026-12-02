import { Check } from "lucide-react";
import layout from "../landing.module.css";
import styles from "./roadmap.module.css";

export function Roadmap() {
  return (
    <section id="roadmap" className={styles.roadmap} aria-labelledby="roadmap-title">
      <div className={`${layout.content} ${styles.roadmapGrid}`}>
        <div className={styles.roadmapIntro}>
          <h2 id="roadmap-title" className={layout.sectionTitle}>
            Roadmap
          </h2>
        </div>
        <ol className={styles.timeline}>
          <li className={styles.done}>
            <span className={styles.dot} aria-hidden="true">
              <Check className="size-3.5" />
            </span>
            <span className={styles.status}>Done</span>
            <h3>Payments</h3>
            <ul className={styles.shipped} aria-label="Available now">
              <li>Invoices and PDFs</li>
              <li>Payment links</li>
              <li>Hosted and embedded checkout</li>
              <li>Signed webhooks</li>
              <li className={styles.added}>Pay from other chains</li>
            </ul>
          </li>
          <li className={styles.done}>
            <span className={styles.dot} aria-hidden="true">
              <Check className="size-3.5" />
            </span>
            <span className={styles.status}>Done</span>
            <h3>Agentic payments</h3>
            <ul className={styles.shipped} aria-label="Available now">
              <li>x402 payments per request</li>
              <li>One line with paid()</li>
              <li>AI agents dashboard</li>
            </ul>
          </li>
          <li className={styles.next}>
            <span className={styles.dot} aria-hidden="true" />
            <span className={styles.status}>Coming next</span>
            <h3>Bank withdrawals</h3>
            <p>Move stablecoins to a bank account.</p>
          </li>
          <li className={styles.planned}>
            <span className={styles.dot} aria-hidden="true" />
            <span className={styles.status}>Planned</span>
            <h3>Card and wallet payments</h3>
            <p>
              Customers pay with a card, Apple Pay or Google Pay. You still receive stablecoins.
            </p>
          </li>
        </ol>
      </div>
    </section>
  );
}
