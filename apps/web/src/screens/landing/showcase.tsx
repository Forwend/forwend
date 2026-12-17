import { FlaskConical, Laptop, ListChecks, Smartphone, Users, Wallet } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { APP_ROUTES } from "@/shared/config/routes";
import { AppOverview } from "./app-overview";
import { Example } from "./previews";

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
          <div className="browser">
            <div className="browser-bar" aria-hidden="true">
              <span className="lights">
                <i />
                <i />
                <i />
              </span>
              <span className="url">forwend.com/app</span>
              <span className="tag">Sample data</span>
            </div>
            <Example label="Example Forwend overview: a 18,734.20 USD balance, pending payments, money received and assets held, with sample data">
              <AppOverview />
            </Example>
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
