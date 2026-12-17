import { Check, FileText, Link as LinkIcon } from "lucide-react";
import type { CSSProperties } from "react";
import { SAMPLE } from "./constants/sandstone";

type CodeLine = readonly (readonly [string, string])[];

const numbered = <T,>(items: readonly T[]) => items.map((value, n) => ({ n, value }));

/** Drawn product examples. Their parents hide them from screen readers; nothing in them is a control. */
export function InvoiceDoc() {
  return (
    <div className="doc">
      <div className="doc-head">
        <span>
          <b>INV-0012</b>
          <span className="xs muted">{SAMPLE.profile}</span>
        </span>
        <span className="tag">PDF</span>
      </div>
      <div className="doc-row">
        <span>Logo design</span>
        <span className="num">900.00</span>
      </div>
      <div className="doc-row">
        <span>Brand guide</span>
        <span className="num">350.00</span>
      </div>
      <div className="doc-lines hatch" />
      <div className="doc-total">
        <span className="xs muted">Total due Dec 31</span>
        <span className="amount">
          1,250<span className="frac">.00 USDC</span>
        </span>
      </div>
    </div>
  );
}

export function LinkPurchases() {
  return (
    <div className="stack link-figure">
      <div className="pill-card small-pill">
        <LinkIcon aria-hidden="true" />
        {SAMPLE.link}
      </div>
      <span className="chip-float">
        <Check className="ok-icon" aria-hidden="true" />
        Paid 450.00 USDC
      </span>
      <span className="chip-float" style={{ animationDelay: "-2s" }}>
        <Check className="ok-icon" aria-hidden="true" />
        Paid 450.00 USDC
      </span>
      <span className="chip-float" style={{ animationDelay: "-3.5s" }}>
        <span className="dot" />
        Confirming 450.00 USDC
      </span>
    </div>
  );
}

export function PayPanel() {
  return (
    <div className="pay-panel">
      <span className="xs muted">Order 1042</span>
      <span className="amount">
        1,250<span className="frac">.00 USDC</span>
      </span>
      <div className="pay-options">
        <span className="pay-option is-on">
          USDC on Base
          <Check aria-hidden="true" />
        </span>
        <span className="pay-option">USDC on Arbitrum</span>
        <span className="pay-option">OUSD on Tempo</span>
      </div>
      <span className="pay-button">Pay 1,250.00 USDC</span>
    </div>
  );
}

export function CodeWindow({ lines, language }: { lines: readonly CodeLine[]; language: string }) {
  return (
    <div className="code-window" data-in>
      <div className="code-tools">{language}</div>
      <pre>
        {numbered(lines).map(({ n, value }) => (
          <span key={n} className="ln" style={{ "--i": n } as CSSProperties}>
            {numbered(value).map(({ n: t, value: [kind, text] }) =>
              kind ? (
                <span key={t} className={`tok-${kind}`}>
                  {text}
                </span>
              ) : (
                text
              ),
            )}
            {n === lines.length - 1 && <span className="caret" />}
          </span>
        ))}
      </pre>
    </div>
  );
}

export function StepsCard() {
  return (
    <div className="steps-figure" data-in>
      <div className="pill-card">
        <FileText aria-hidden="true" />
        INV-0012
        <span className="pill-end">
          <Check aria-hidden="true" />
        </span>
      </div>
      <ul className="checklist">
        {["Detected on Base", "Confirmed", "In your wallet"].map((step, i) => (
          <li key={step}>
            {step}
            <span className="ok" style={{ "--i": i } as CSSProperties}>
              <Check aria-hidden="true" />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const LAYERS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export function Coin() {
  return (
    <div className="coin">
      {LAYERS.map((layer) => (
        <i key={layer} style={{ "--layer": layer } as CSSProperties} />
      ))}
      <span className="face">$</span>
      <span className="face back">$</span>
    </div>
  );
}

export function DayBars() {
  return (
    <div className="bars" data-in>
      {numbered(SAMPLE.days).map(({ n, value: [height, direct] }) => (
        <i key={n} style={{ "--bar-v": `${height}%`, "--i": n } as CSSProperties}>
          <b style={{ "--bar-part": `${direct}%` } as CSSProperties} />
        </i>
      ))}
    </div>
  );
}

/** A smooth line through the values, in a 100 by 40 box. */
export function AreaChart({ values }: { values: readonly number[] }) {
  const max = Math.max(...values);
  const pts = values.map((v, i): [number, number] => [
    (i * 100) / (values.length - 1),
    38 - (v / max) * 34,
  ]);
  const line = pts.reduce((path, p, i) => {
    const b = pts[i - 1];
    if (!b) return `M${p[0]},${p[1]}`;
    const a = pts[i - 2] ?? b;
    const next = pts[i + 1] ?? p;
    return `${path}C${b[0] + (p[0] - a[0]) / 6},${b[1] + (p[1] - a[1]) / 6} ${p[0] - (next[0] - b[0]) / 6},${p[1] - (next[1] - b[1]) / 6} ${p[0]},${p[1]}`;
  }, "");
  return (
    <svg
      className="area"
      viewBox="0 0 100 40"
      preserveAspectRatio="none"
      data-in
      aria-hidden="true"
    >
      <path className="fill" d={`${line}L100,40L0,40Z`} />
      <path className="line" d={line} />
    </svg>
  );
}
