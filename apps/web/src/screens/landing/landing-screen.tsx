import "./landing.css";
import { BrandIcon, Logo } from "@forwend/ui-web";
import { FlaskConical, UserCheck, Webhook } from "lucide-react";
import { DM_Sans, Inter } from "next/font/google";
import Link from "next/link";
import type { CSSProperties } from "react";
import { MarkIcon } from "@/shared/components/chains/token-mark";
import { docsPath } from "@/shared/config/docs-routes";
import { APP_ROUTES } from "@/shared/config/routes";
import { ArtCanvas } from "./art-canvas";
import {
  CROSS_CHAIN_SOURCES,
  CROSS_CHAIN_TARGET,
  FOOTER_COLUMNS,
  NETWORKS,
} from "./constants/landing";
import { Faq } from "./faq";
import { FeatureList } from "./feature-list";
import { Coin, DayBars } from "./figures";
import { FlowLanes } from "./flow-lanes";
import { Hero } from "./hero";
import {
  AgentExample,
  CheckoutExample,
  InvoiceExample,
  JourneyExample,
  LinkExample,
  ReceiveExample,
  WebhookExample,
} from "./previews";
import { Reveal } from "./reveal";
import { Showcase } from "./showcase";
import { SiteNav } from "./site-nav";
import { SiteRoot } from "./site-root";
import { Statement } from "./statement";
import { UseCases } from "./use-cases";

// next/font serves these files from this site, and only on the landing. Only the heading face is
// preloaded: the first view on a phone is the headline, and body text swaps in from a size-matched fallback.
const heading = DM_Sans({ subsets: ["latin"], axes: ["opsz"], variable: "--ss-font-heading" });
const body = Inter({ subsets: ["latin"], variable: "--ss-font-body", preload: false });

const ROOT_ID = "landing";

export function LandingScreen() {
  // One element each where two sections show the same preview, so the page data carries it once.
  const invoice = <InvoiceExample />;
  const checkout = <CheckoutExample />;
  return (
    <SiteRoot id={ROOT_ID} className={`${heading.variable} ${body.variable}`}>
      <a href="#main" className="skip">
        Skip to content
      </a>
      <SiteNav />
      <main id="main" className="frame" tabIndex={-1}>
        <Hero
          logos={NETWORKS.map((network) => (
            <li key={network.name} className="logo-text">
              <BrandIcon name={network.icon} className="logo-mark" />
              {network.name}
            </li>
          ))}
        />

        <section id="get-paid" className="section line-top" aria-label="Ways to get paid">
          <div className="wrap">
            <FeatureList
              figures={{
                invoices: invoice,
                links: <LinkExample />,
                checkout,
                agents: <AgentExample />,
              }}
            />
          </div>
        </section>

        <Statement />

        <section className="section line-top" aria-labelledby="money-title">
          <div className="wrap section-stack">
            <div className="head-row" data-reveal>
              <h2 id="money-title" className="title">
                <span className="line mute">Paid from other chains.</span>
                <span className="line">Kept in your wallet.</span>
              </h2>
              <Link prefetch={false} href={docsPath("payments/direct")} className="btn">
                Read how payments work
              </Link>
            </div>
            <div className="bento">
              <article className="card span-5" data-reveal>
                <h3 className="card-title">Customers pay from other chains</h3>
                <div className="art" aria-hidden="true">
                  <FlowLanes
                    marks={{
                      sources: CROSS_CHAIN_SOURCES.map((source) => (
                        <MarkIcon
                          key={source.token}
                          token={source.icon}
                          chain={source.chain}
                          letter={source.token}
                        />
                      )),
                      hub: <BrandIcon name="near" className="flow-hub-mark" />,
                      target: (
                        <MarkIcon
                          token={CROSS_CHAIN_TARGET.icon}
                          chain={CROSS_CHAIN_TARGET.chain}
                          letter={CROSS_CHAIN_TARGET.token}
                        />
                      ),
                    }}
                  />
                </div>
              </article>
              <article className="card span-7" data-reveal style={{ "--i": 1 } as CSSProperties}>
                <h3 className="card-title">Follow every step to your wallet</h3>
                <div className="art">
                  <JourneyExample />
                </div>
              </article>
              <article className="card span-6" data-reveal>
                <h3 className="card-title">Hold USDC and OUSD, and send them on</h3>
                <div className="art" aria-hidden="true">
                  <Coin />
                </div>
              </article>
              <article className="card span-6" data-reveal style={{ "--i": 1 } as CSSProperties}>
                <h3 className="card-title">Each payment is kept in your records</h3>
                <div className="art bars-art" aria-hidden="true">
                  <DayBars />
                </div>
                <div className="row small subtle legend">
                  <span className="row">
                    <i className="key direct" />
                    Direct
                  </span>
                  <span className="row">
                    <i className="key" />
                    From other chains
                  </span>
                </div>
              </article>
            </div>
            <div className="trust" data-reveal>
              <span className="row">
                <span className="ibox">
                  <UserCheck aria-hidden="true" />
                </span>
                Payers need no account
              </span>
              <span className="row">
                <span className="ibox">
                  <Webhook aria-hidden="true" />
                </span>
                Signed, retried webhooks
              </span>
              <span className="row">
                <span className="ibox">
                  <FlaskConical aria-hidden="true" />
                </span>
                Testnets in Developer mode
              </span>
            </div>
          </div>
        </section>

        <section id="use-cases" className="section line-top" aria-labelledby="use-title">
          <div className="wrap section-stack">
            <h2 id="use-title" className="title" data-reveal>
              <span className="line mute">One account.</span>
              <span className="line">A profile for each job.</span>
            </h2>
            <div data-reveal>
              <UseCases
                previews={{
                  freelancers: invoice,
                  merchants: checkout,
                  developers: <WebhookExample />,
                  personal: <ReceiveExample />,
                }}
              />
            </div>
          </div>
        </section>

        <Showcase />

        <section id="questions" className="section line-top" aria-labelledby="questions-title">
          <div className="wrap split faq-split">
            <h2 id="questions-title" className="title" data-reveal>
              <span className="line mute">Questions</span>
              <span className="line">before you start.</span>
            </h2>
            <Faq />
          </div>
        </section>

        <div className="band line-top" aria-hidden="true">
          <ArtCanvas kind="topo" seed={21} levels={22} />
        </div>
        <section className="section line-top cta-section" aria-labelledby="cta-title">
          <div className="cta notch mid" data-reveal>
            <div className="overlay grid-lines" />
            <h2 id="cta-title" className="title">
              <span className="line">Get paid in stablecoins.</span>
              <span className="line">See every step.</span>
            </h2>
            <p>Payers need no account. Try it all on testnets first.</p>
            <Link prefetch={false} href={APP_ROUTES.signIn} className="btn btn-primary btn-lg">
              Create account
            </Link>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="wrap">
          <div className="footer-top">
            <div className="stack footer-brand">
              <Logo />
              <p className="small subtle">
                Stablecoin payments: invoices, checkout, balances and send.
              </p>
            </div>
            <nav className="footer-cols" aria-label="Footer">
              {FOOTER_COLUMNS.map((column) => (
                <div key={column.title}>
                  <h2>{column.title}</h2>
                  {column.links.map((link) => (
                    <Link key={link.label} prefetch={false} href={link.href}>
                      {link.label}
                    </Link>
                  ))}
                </div>
              ))}
            </nav>
          </div>
          <div className="footer-mark">
            <svg viewBox="0 50 1000 160" aria-hidden="true">
              <text x="0" y="200" textLength="1000" lengthAdjust="spacingAndGlyphs">
                Forwend
              </text>
            </svg>
          </div>
          <div className="footer-legal">
            <span>© 2026 Forwend</span>
            <span>Forwend is in development. Features and text may change.</span>
          </div>
        </div>
      </footer>
      <Reveal rootId={ROOT_ID} />
    </SiteRoot>
  );
}
