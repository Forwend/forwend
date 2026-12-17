import { buttonClasses, cx, Logo, ThemeSwitch } from "@forwend/ui-web";
import Link from "next/link";
import type { CSSProperties } from "react";
import { preload } from "react-dom";
import { SiteBar, SiteBarRow, SiteBrand } from "@/shared/components/site-bar/site-bar";
import { APP_ROUTES } from "@/shared/config/routes";
import { SITE_COPY } from "@/shared/constants/site-copy";
import styles from "./sandstone.module.css";
import { SandstoneBento } from "./sandstone-bento";
import { SandstoneFeatures } from "./sandstone-features";
import { SandstoneHero } from "./sandstone-hero";

const STATEMENT = "A payment is done when it is in your wallet.";
const LETTER_COUNT = STATEMENT.replaceAll(" ", "").length;
// Each letter's place in the sentence, from 0 to 1, sets when it fills in.
let letterIndex = 0;
const STATEMENT_WORDS = STATEMENT.split(" ").map((word) =>
  [...word].map((letter) => ({ letter, at: letterIndex++ / LETTER_COUNT })),
);

function Header() {
  return (
    <SiteBar>
      <SiteBarRow>
        <SiteBrand />
        <nav aria-label="Main navigation" className={styles.navLinks}>
          <a href="#product">Product</a>
          <a href="#how-it-works">How it works</a>
          <Link prefetch={false} href={APP_ROUTES.docs}>
            Docs
          </Link>
        </nav>
        <div className={styles.navActions}>
          <ThemeSwitch className={styles.theme} />
          <Link prefetch={false} href={APP_ROUTES.signIn} className={styles.signIn}>
            Sign in
          </Link>
          <Link
            prefetch={false}
            href={APP_ROUTES.signIn}
            className={cx(buttonClasses({ variant: "ghost" }), styles.navCta)}
          >
            Create account
          </Link>
        </div>
      </SiteBarRow>
    </SiteBar>
  );
}

function Statement() {
  return (
    <section className={styles.section} aria-label="What a payment means">
      <div className={`${styles.rails} ${styles.statement}`}>
        <h2 className={styles.statementTitle}>
          <span className="sr-only">{STATEMENT}</span>
          <span aria-hidden="true">
            {STATEMENT_WORDS.map((letters) => (
              <span key={letters[0]?.at}>
                {letters[0]?.at ? " " : null}
                <span className={styles.word}>
                  {letters.map(({ letter, at }) => (
                    <span
                      key={at}
                      className={styles.letter}
                      style={{ "--at": at } as CSSProperties}
                    >
                      {letter}
                    </span>
                  ))}
                </span>
              </span>
            ))}
          </span>
        </h2>
      </div>
    </section>
  );
}

function Cta() {
  return (
    <section className={styles.section} aria-labelledby="cta-title">
      <div className={`${styles.rails} ${styles.ctaRails}`}>
        <div data-theme="dark" className={`${styles.cta} fw-reveal`}>
          <h2 id="cta-title" className={styles.title}>
            <span>Ready for your</span> <span>next payment?</span>
          </h2>
          <p>
            Create an account and send your first invoice. Try it on test networks first with
            Developer mode.
          </p>
          <Link prefetch={false} href={APP_ROUTES.signIn} className={buttonClasses({ size: "lg" })}>
            Get started
          </Link>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.rails}>
        <div className={styles.footerTop}>
          <div className={styles.footerBrand}>
            <Link
              prefetch={false}
              href={APP_ROUTES.site}
              aria-label={SITE_COPY.home}
              className={styles.home}
            >
              <Logo />
            </Link>
            <p className={styles.small}>Invoices, payment links and checkout in stablecoins.</p>
          </div>
          <nav aria-label="Footer" className={styles.footerCols}>
            <div>
              <h2>Product</h2>
              <a href="#product">Ways to get paid</a>
              <a href="#how-it-works">How it works</a>
              <Link prefetch={false} href={APP_ROUTES.docs}>
                Docs
              </Link>
            </div>
            <div>
              <h2>Account</h2>
              <Link prefetch={false} href={APP_ROUTES.signIn}>
                Sign in
              </Link>
              <Link prefetch={false} href={APP_ROUTES.signIn}>
                Create account
              </Link>
            </div>
            <div>
              <h2>Legal</h2>
              <Link prefetch={false} href={APP_ROUTES.terms}>
                Terms
              </Link>
              <Link prefetch={false} href={APP_ROUTES.privacy}>
                Privacy
              </Link>
            </div>
          </nav>
        </div>
        <div className={styles.footerMark}>
          {/* The face's natural width at this size; a fallback face fits by spacing, never by stretching. */}
          <svg viewBox="0 0 762 170" aria-hidden="true">
            <text x="0" y="160" fontSize="210" textLength="762" lengthAdjust="spacing">
              Forwend
            </text>
          </svg>
        </div>
        <p className={styles.copyright}>© {new Date().getUTCFullYear()} Forwend</p>
      </div>
    </footer>
  );
}

export function SandstoneScreen() {
  for (const [theme, art] of [
    ["light", "day"],
    ["dark", "night"],
  ] as const) {
    preload(`/images/landing-hero-${art}-mobile.webp`, {
      as: "image",
      fetchPriority: "high",
      media: `(max-width: 40rem) and (prefers-color-scheme: ${theme})`,
    });
    preload(`/images/landing-hero-${art}.webp`, {
      as: "image",
      fetchPriority: "high",
      media: `(width > 40rem) and (prefers-color-scheme: ${theme})`,
    });
  }

  return (
    <div className={styles.page}>
      <a href="#main-content" className={styles.skipLink}>
        Skip to content
      </a>
      <Header />
      <main id="main-content" tabIndex={-1}>
        <SandstoneHero />
        <SandstoneFeatures />
        <Statement />
        <SandstoneBento />
        <Cta />
      </main>
      <Footer />
    </div>
  );
}
