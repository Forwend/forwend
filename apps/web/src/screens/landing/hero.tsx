"use client";

import { BrandIcon } from "@forwend/ui-web";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { ArtCanvas } from "./art-canvas";
import { HERO, HERO_STATS, HERO_TAKES, NETWORKS } from "./constants/landing";
import { Roll } from "./roll";

// Four copies keep the strip wider than any screen; it moves by two, so the seam never shows.
const COPIES = ["a", "b", "c", "d"] as const;

/**
 * The signature move: on the full frame the two takes trade places in a loop, and after the first scroll
 * the frame snaps into a card under the middle word, holding the second take until the visitor is back at the top.
 * A CSS animation is the loop's clock: each iteration swaps the take, so the timing never drifts and pausing it
 * (off screen, hidden tab, snapped) pauses the loop.
 */
export function Hero() {
  const [second, setSecond] = useState(false);
  const [card, setCard] = useState(false);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const [clock, setClock] = useState(0);
  const [size, setSize] = useState({ mid: 0, shift: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLSpanElement>(null);
  const mid = useRef<HTMLSpanElement>(null);
  const last = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let down = false;
    const update = () => {
      if (window.scrollY > 8 === down) return;
      down = !down;
      setCard(down);
      if (down) setSecond(true);
      // Back at the top the second take holds a full beat before the loop goes on.
      else setClock((n) => n + 1);
    };
    update();
    const element = stage.current;
    const observer = new IntersectionObserver(([entry]) =>
      setInView(Boolean(entry?.isIntersecting)),
    );
    if (element) observer.observe(element);
    const onVisibility = () => setTabVisible(document.visibilityState === "visible");
    window.addEventListener("scroll", update, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", update);
      document.removeEventListener("visibilitychange", onVisibility);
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

  const looping = !card && inView && tabVisible;
  const [before, middle, after] = HERO_TAKES.second;
  return (
    <section
      className={["hero", second && "is-second", card && "is-card", looping && "is-looping"]
        .filter(Boolean)
        .join(" ")}
      style={
        size.mid
          ? ({ "--mid-w": `${size.mid}px`, "--line-shift": `${size.shift}px` } as CSSProperties)
          : undefined
      }
      aria-labelledby="hero-title"
    >
      <span
        key={clock}
        className="hero-clock"
        aria-hidden="true"
        onAnimationIteration={() => setSecond((now) => !now)}
      />
      <div className="backdrop" />
      <div className="hero-bg">
        <ArtCanvas kind="topo" seed={4} />
      </div>
      <div ref={stage} className="hero-stage bleed">
        <div className="hero-frame notch">
          <ArtCanvas kind="terrain" seed={11} />
        </div>
        <h1 id="hero-title" className="hero-title">
          <span className="sr-only">{`${HERO_TAKES.first} ${HERO_TAKES.second.join(" ")}`}</span>
          <span className="take take-first" aria-hidden="true">
            <span>{HERO_TAKES.first}</span>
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
                    <BrandIcon name={network.icon} className="logo-mark" />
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
