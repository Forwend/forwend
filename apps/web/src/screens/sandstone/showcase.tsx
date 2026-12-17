import { LogoMark } from "@forwend/ui-web";
import { FlaskConical, Laptop, ListChecks, Smartphone, Users, Wallet } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { APP_ROUTES } from "@/shared/config/routes";
import { SAMPLE } from "./constants/sandstone";
import { AreaChart } from "./figures";

const FEATURES = [
  {
    icon: <Wallet aria-hidden="true" />,
    title: "Balances by token",
    body: "USDC and OUSD are shown apart. Held money is shown on its own.",
  },
  {
    icon: <ListChecks aria-hidden="true" />,
    title: "Each step, in order",
    body: "Detected, confirmed and in your wallet, for every payment.",
  },
  {
    icon: <Users aria-hidden="true" />,
    title: "Team roles",
    body: "Invite people to a profile and choose what each one can do.",
  },
  {
    icon: <FlaskConical aria-hidden="true" />,
    title: "Developer mode",
    body: "Try every flow on testnets with free test tokens.",
  },
] as const;

const BADGES = { success: "badge badge-success", warning: "badge badge-warning", neutral: "badge" };

/** A drawn copy of the dashboard with sample data. It is one picture to screen readers. */
function Dashboard() {
  return (
    <div className="dash">
      <div className="dash-top">
        <span className="row" style={{ gap: 8 }}>
          <LogoMark className="dash-mark" />
          <b>{SAMPLE.profile}</b>
        </span>
        <span className="dash-action">New invoice</span>
      </div>
      <div className="tint-card on-dark dash-hero">
        <div className="overlay grid-lines" />
        <div className="stack" style={{ gap: 8 }}>
          <span className="small muted">Balance</span>
          <span className="amount">
            {SAMPLE.balance.whole}
            <span className="frac">{SAMPLE.balance.fraction} USD</span>
          </span>
          <span className="small muted">{SAMPLE.receivedToday} received today</span>
        </div>
        <div className="glass dash-glass">
          <span className="xs">Moving to wallet</span>
          <b className="num">{SAMPLE.moving}</b>
          <span className="xs">Confirming</span>
          <b className="num">{SAMPLE.confirming}</b>
        </div>
        <div className="dash-chart">
          <AreaChart values={SAMPLE.received} />
        </div>
      </div>
      <div className="strip">
        <div>
          <span className="k">USDC</span>
          <span className="v num">{SAMPLE.usdc}</span>
        </div>
        <div>
          <span className="k">OUSD</span>
          <span className="v num">{SAMPLE.ousd}</span>
        </div>
        <div className="dash-wide">
          <span className="k">Sent this month</span>
          <span className="v num">{SAMPLE.sent}</span>
        </div>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Payment</th>
              <th className="dash-wide">From</th>
              <th>State</th>
              <th className="r">USDC</th>
            </tr>
          </thead>
          <tbody>
            {SAMPLE.payments.map((payment) => (
              <tr key={payment.title}>
                <td>{payment.title}</td>
                <td className="dash-wide">{payment.who}</td>
                <td>
                  <span className={BADGES[payment.tone]}>{payment.state}</span>
                </td>
                <td className="r">{payment.amount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function Showcase() {
  return (
    <section id="app" className="section line-top" aria-labelledby="app-title">
      <div className="wrap">
        <div className="head center" data-reveal>
          <h2 id="app-title" className="title">
            <span className="line mute">Every payment,</span>
            <span className="line">on one screen.</span>
          </h2>
        </div>
        <div className="showcase silk grain" data-reveal>
          <div
            className="browser"
            role="img"
            aria-label="Example of the Forwend dashboard, with sample data"
          >
            <div className="browser-bar" aria-hidden="true">
              <span className="lights">
                <i />
                <i />
                <i />
              </span>
              <span className="url">forwend.com/app</span>
              <span className="tag">Sample data</span>
            </div>
            <Dashboard />
          </div>
          <div className="pblur">
            <i />
            <i />
            <i />
            <i />
          </div>
          <div className="showcase-bar">
            <span className="row" style={{ gap: 10 }}>
              <Smartphone aria-hidden="true" />
              <Laptop aria-hidden="true" />A web app for your phone and your laptop.
            </span>
            <Link prefetch={false} href={APP_ROUTES.signIn} className="btn btn-light">
              Open the app
            </Link>
          </div>
        </div>
        <div className="features">
          {FEATURES.map((feature, i) => (
            <div
              key={feature.title}
              className="feature"
              data-reveal
              style={{ "--i": i } as CSSProperties}
            >
              <h3>
                {feature.icon}
                {feature.title}
              </h3>
              <p>{feature.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
