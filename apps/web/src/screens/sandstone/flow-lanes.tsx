"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";
import { CROSS_CHAIN_SOURCES } from "./constants/sandstone";

const SOURCE_WIDTH = 76;
const TARGET_WIDTH = 96;
// Below this box width the lanes run top to bottom, or the labels would collide.
const VERTICAL_BELOW = 340;

/** Lanes from other chains into USDC on Base. Drawn at the box's real width so packets follow the lanes. */
export function FlowLanes() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(Math.round(element.clientWidth)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const vertical = width < VERTICAL_BELOW;
  const height = vertical ? 340 : 280;
  // Merge point, and where the single lane meets USDC on Base.
  const mx = vertical ? width / 2 : SOURCE_WIDTH + (width - TARGET_WIDTH - SOURCE_WIDTH) * 0.55;
  const my = vertical ? 200 : height / 2;
  const end = vertical ? `L${mx} ${height - 66}` : `L${width - TARGET_WIDTH} ${my}`;

  const lanes = CROSS_CHAIN_SOURCES.map((source, i) => {
    if (vertical) {
      const x = width * (1 / 6 + i / 3);
      const lane = `M${x} 66 C${x} ${66 + (my - 66) * 0.6} ${mx} ${66 + (my - 66) * 0.4} ${mx} ${my}`;
      return { ...source, lane, node: { left: x, top: 0, translate: "-50% 0" } };
    }
    const y = height * (0.2 + 0.3 * i);
    const span = mx - SOURCE_WIDTH;
    const lane = `M${SOURCE_WIDTH} ${y} C${SOURCE_WIDTH + span * 0.6} ${y} ${SOURCE_WIDTH + span * 0.4} ${my} ${mx} ${my}`;
    return { ...source, lane, node: { left: 0, top: y, width: 72, translate: "0 -50%" } };
  });

  return (
    <div ref={ref} className={vertical ? "lanes is-vertical" : "lanes"} style={{ height }}>
      <svg className="flow" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        {lanes.map((lane) => (
          <path key={lane.token} className="lane" d={lane.lane} />
        ))}
        <path className="lane" d={`M${mx} ${my} ${end}`} />
      </svg>
      {lanes.map((lane, i) => (
        <span
          key={lane.token}
          className="packet"
          style={
            {
              offsetPath: `path('${lane.lane} ${end}')`,
              "--packet-t": `${3 + i * 0.4}s`,
              "--packet-d": `${-i * 1.1}s`,
            } as CSSProperties
          }
        />
      ))}
      {lanes.map((lane) => (
        <span key={lane.token} className="node" style={lane.node}>
          <span className="v">{lane.token}</span>
          {lane.network}
        </span>
      ))}
      <span
        className="chip-float via"
        style={
          vertical
            ? { left: mx + 14, top: my, translate: "0 -50%" }
            : { left: mx, top: my - 40, translate: "-50% 0" }
        }
      >
        NEAR Intents
      </span>
      <span
        className="node"
        style={
          vertical
            ? { left: "50%", bottom: 0, translate: "-50% 0" }
            : { right: 0, top: my, width: 92, translate: "0 -50%" }
        }
      >
        <span className="v">USDC</span>on Base
      </span>
    </div>
  );
}
