"use client";

import { type CSSProperties, useRef } from "react";
import { useInView } from "./hooks/use-in-view";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** Every digit rolls from 0 to its value when the number comes into view; the text stays for screen readers. */
export function Roll({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const rolled = useInView(ref, { once: true, threshold: 0.4 });
  let digit = 0;
  const parts = [...value].map((ch, position) => ({
    id: `${position}${ch}`,
    ch,
    digit: /\d/.test(ch) ? digit++ : -1,
  }));

  return (
    <span ref={ref} className={rolled ? "roll is-rolled" : "roll"}>
      <span className="sr-only">{value}</span>
      {parts.map((part) =>
        part.digit < 0 ? (
          <span key={part.id} aria-hidden="true">
            {part.ch}
          </span>
        ) : (
          <span key={part.id} className="d" aria-hidden="true">
            <span className="sz">{part.ch}</span>
            <span className="col" style={{ "--i": part.digit, "--n": part.ch } as CSSProperties}>
              {DIGITS.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </span>
          </span>
        ),
      )}
    </span>
  );
}
