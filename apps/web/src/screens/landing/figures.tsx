import type { CSSProperties } from "react";

/** Art, not product: their parents hide them from screen readers. */

const LAYERS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export function Coin() {
  return (
    <div className="coin" data-loop>
      {LAYERS.map((layer) => (
        <i key={layer} style={{ "--layer": layer } as CSSProperties} />
      ))}
      <span className="face">$</span>
      <span className="face back">$</span>
    </div>
  );
}

// Bar height and the direct share of it, in percent.
const DAYS = [
  [34, 70],
  [48, 62],
  [40, 80],
  [62, 58],
  [55, 66],
  [72, 54],
  [66, 70],
  [80, 52],
  [74, 64],
  [88, 56],
  [82, 60],
  [100, 50],
].map(([height, direct], n) => ({ n, height, direct }));

export function DayBars() {
  return (
    <div className="bars" data-in>
      {DAYS.map(({ n, height, direct }) => (
        <i key={n} style={{ "--bar-v": `${height}%`, "--i": n } as CSSProperties}>
          <b style={{ "--bar-part": `${direct}%` } as CSSProperties} />
        </i>
      ))}
    </div>
  );
}
