"use client";

// The beam follows magicui/animated-beam (MIT License, Copyright (c) Magic UI): a faint path with a light
// traveling along it. Here the light is a dash moved by CSS, so no animation library loads.

import { BrandIcon } from "@forwend/ui-web";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { MarkIcon } from "@/shared/components/chains/token-mark";
import { CROSS_CHAIN_SOURCES, CROSS_CHAIN_TARGET } from "./constants/landing";

const NODE = 52;
const HUB = 60;
const TARGET = 64;
// Below this box width the lanes run top to bottom, or the labels would collide.
const VERTICAL_BELOW = 340;
// Past this width the diagram stops growing and sits centered.
const MAX_WIDTH = 520;

// A soft glow, a fading tail and a bright head, each a dash of its own length; drawn back to front.
const BEAM_PARTS = ["beam-glow", "beam-tail", "beam-mid", "beam-head"] as const;

type Point = { x: number; y: number };

function layout(width: number) {
  if (width < VERTICAL_BELOW) {
    const height = 400;
    const sources = CROSS_CHAIN_SOURCES.map((_, i) => ({ x: width * (1 / 6 + i / 3), y: 30 }));
    const hub = { x: width / 2, y: 210 };
    const target = { x: width / 2, y: height - 74 };
    const lanes = sources.map((s) => {
      const y = s.y + 76;
      const top = hub.y - HUB / 2;
      return `M${s.x} ${y} C${s.x} ${y + (top - y) * 0.6} ${hub.x} ${y + (top - y) * 0.4} ${hub.x} ${top}`;
    });
    const out = `M${hub.x} ${hub.y + HUB / 2} L${target.x} ${target.y - TARGET / 2}`;
    return { vertical: true, height, sources, hub, target, lanes, out };
  }
  const w = Math.min(width, MAX_WIDTH);
  const left = (width - w) / 2;
  const height = 300;
  const sources = CROSS_CHAIN_SOURCES.map((_, i) => ({ x: left + 76 + NODE / 2, y: 46 + i * 92 }));
  const hub = { x: left + w * 0.62, y: 138 };
  const target = { x: left + w - TARGET / 2 - 2, y: 138 };
  const lanes = sources.map((s) => {
    const x0 = s.x + NODE / 2;
    const x1 = hub.x - HUB / 2;
    return `M${x0} ${s.y} C${x0 + (x1 - x0) * 0.55} ${s.y} ${x1 - (x1 - x0) * 0.45} ${hub.y} ${x1} ${hub.y}`;
  });
  const out = `M${hub.x + HUB / 2} ${hub.y} L${target.x - TARGET / 2} ${target.y}`;
  return { vertical: false, height, sources, hub, target, lanes, out };
}

const at = ({ x, y }: Point): CSSProperties => ({ left: x, top: y });

/**
 * Lanes from other chains into NEAR Intents, then one lane to USDC on Base.
 * A light runs down each lane in turn, and the USDC node pulses when it arrives. Drawn at the box's real width.
 */
export function FlowLanes() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(480);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(Math.round(element.clientWidth)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { vertical, height, sources, hub, target, lanes, out } = layout(width);
  return (
    <div
      ref={ref}
      className={vertical ? "lanes is-vertical" : "lanes"}
      style={{ height }}
      data-loop
    >
      <svg className="flow" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        {[...lanes, out].map((d) => (
          <path key={d} className="lane" d={d} />
        ))}
        {[...lanes, out].map((d) => (
          <g key={d} className={d === out ? "beam beam-out" : "beam"}>
            {BEAM_PARTS.map((part) => (
              <path key={part} className={part} d={d} pathLength={1} />
            ))}
          </g>
        ))}
      </svg>
      {CROSS_CHAIN_SOURCES.map((source, i) => (
        <span key={source.token} className="flow-node" style={at(sources[i] ?? hub)}>
          <span className="flow-dot">
            <MarkIcon token={source.icon} chain={source.chain} letter={source.token} />
          </span>
          <span className="flow-label">
            <b>{source.token}</b>
            {source.network}
          </span>
        </span>
      ))}
      <span className="flow-node flow-hub" style={at(hub)}>
        <span className="flow-dot">
          <BrandIcon name="near" className="flow-hub-mark" />
        </span>
        <span className="flow-label">
          <b>NEAR Intents</b>
        </span>
      </span>
      <span className="flow-node flow-target" style={at(target)}>
        <span className="flow-dot">
          <MarkIcon
            token={CROSS_CHAIN_TARGET.icon}
            chain={CROSS_CHAIN_TARGET.chain}
            letter={CROSS_CHAIN_TARGET.token}
          />
        </span>
        <span className="flow-label">
          <b>{CROSS_CHAIN_TARGET.token}</b>
          {CROSS_CHAIN_TARGET.network}
        </span>
      </span>
    </div>
  );
}
