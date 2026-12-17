"use client";

import { BrandIcon } from "@forwend/ui-web";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { ArtCanvas } from "./art-canvas";
import { HERO, HERO_STATS, HERO_TAKES, NETWORKS } from "./constants/landing";
import { Roll } from "./roll";

// Four copies keep the strip wider than any screen; it moves by two, so the seam never shows.
const COPIES = ["a", "b", "c", "d"] as const;
// The first take holds this long after load, then the second blurs in.
const HOLD_MS = 2000;
// A scroll before the swap changes the words first, then snaps the frame.
const SWAP_LEAD_MS = 220;

/**
 * The signature move: the full frame shows the first take, then the second blurs in,
 * and after the first scroll the frame snaps into a card under the middle word.
 */
export function Hero() {
  const [swapped, setSwapped] = useState(false);
  const [card, setCard] = useState(false);
  const [size, setSize] = useState({ mid: 0, shift: 0 });
  const first = useRef<HTMLSpanElement>(null);
  const mid = useRef<HTMLSpanElement>(null);
  const last = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let done = window.scrollY > 8;
    let leadUntil = 0;
    let lead = 0;
    setSwapped(done);
    setCard(done);
    const hold = window.setTimeout(() => {
      done = true;
      setSwapped(true);
    }, HOLD_MS);
    const update = () => {
      const down = window.scrollY > 8;
      if (down && !done) {
        done = true;
        setSwapped(true);
        window.clearTimeout(hold);
        leadUntil = performance.now() + SWAP_LEAD_MS;
        lead = window.setTimeout(update, SWAP_LEAD_MS);
        return;
      }
      if (performance.now() >= leadUntil) setCard(down);
    };
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      window.clearTimeout(hold);
      window.clearTimeout(lead);
      window.removeEventListener("scroll", update);
    };
  }, []);

  // On the full frame the line is centered as a whole; snapped, the middle word is centered on the card.
  useEffect(() => {
    const words = [first.current, mid.current, last.current];
    const observer = new ResizeObserver(() => {
      const [a = 0, m = 0, b = 0] = words.map((word) => word?.getBoundingClientRect().width);
      setSize({ mid: m, shift: (a - b) / 2 });
    });
    for (const word of words) if (word) observer.observe(word);
    return () => observer.disconnect();
  }, []);

  const [before, middle, after] = HERO_TAKES.second;
  return (
    <section
      className={["hero", swapped && "is-swapped", card && "is-card"].filter(Boolean).join(" ")}
      style={
        size.mid
          ? ({ "--mid-w": `${size.mid}px`, "--line-shift": `${size.shift}px` } as CSSProperties)
          : undefined
      }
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
          <span className="sr-only">{`${HERO_TAKES.first} ${HERO_TAKES.second.join(" ")}`}</span>
          <span className="take take-first" aria-hidden="true">
            {HERO_TAKES.first}
          </span>
          <span className="take take-second" aria-hidden="true">
            <span ref={first} style={{ "--i": 0 } as CSSProperties}>
              {before}
            </span>
            <span ref={mid} className="hero-mid" style={{ "--i": 1 } as CSSProperties}>
              {middle}
            </span>
            <span ref={last} style={{ "--i": 2 } as CSSProperties}>
              {after}
            </span>
          </span>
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
          {HERO.body}
        </p>
        <dl className="stats">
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
