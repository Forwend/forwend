"use client";

import { BrandIcon } from "@forwend/ui-web";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { ArtCanvas } from "./art-canvas";
import { HERO_STATS, NETWORKS } from "./constants/sandstone";
import { Roll } from "./roll";

// Four copies keep the strip wider than any screen; it moves by two, so the seam never shows.
const COPIES = ["a", "b", "c", "d"] as const;

/** The signature move: the full frame snaps into a card between the title words after the first scroll. */
export function Hero() {
  const [card, setCard] = useState(false);
  const [midWidth, setMidWidth] = useState(0);
  const mid = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const update = () => setCard(window.scrollY > 8);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  useEffect(() => {
    const element = mid.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setMidWidth(element.getBoundingClientRect().width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      className={card ? "hero is-card" : "hero"}
      style={midWidth ? ({ "--mid-w": `${midWidth}px` } as CSSProperties) : undefined}
      aria-labelledby="hero-title"
    >
      <div className="backdrop" />
      <div className="hero-bg">
        <ArtCanvas kind="topo" seed={4} />
      </div>
      <div className="hero-stage bleed">
        <div className="hero-frame notch">
          <ArtCanvas kind="terrain" seed={11} />
        </div>
        <h1 id="hero-title" className="hero-title">
          <span>See</span>{" "}
          <span ref={mid} className="hero-mid">
            every
          </span>{" "}
          <span>step.</span>
        </h1>
        <div className="hero-logos marquee">
          <div className="marquee-track">
            {COPIES.map((copy) => (
              <ul
                key={copy}
                className="logo-row"
                aria-label={copy === "a" ? "Live tokens and networks" : undefined}
                aria-hidden={copy === "a" ? undefined : "true"}
              >
                {NETWORKS.map((network) => (
                  <li key={network.name} className="logo-text">
                    <span className="logo-mark">
                      <BrandIcon name={network.icon} />
                    </span>
                    {network.name}
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </div>
      </div>
      <div className="hero-after">
        <p className="lead" data-reveal>
          Get paid in stablecoins with invoices, payment links and checkout. Follow each payment
          until it reaches your wallet.
        </p>
        <dl className="stats center">
          {HERO_STATS.map((stat, i) => (
            <div
              key={stat.label}
              className="stat"
              data-reveal
              style={{ "--i": i } as CSSProperties}
            >
              <dt>{stat.label}</dt>
              <dd>
                <Roll value={stat.value} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
