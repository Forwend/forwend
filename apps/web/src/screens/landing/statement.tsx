"use client";

import { useEffect, useRef, useState } from "react";

const TEXT = "You should see where your money is at every step.";
let letters = 0;
const WORDS = TEXT.split(" ").map((word, w) => {
  const start = letters;
  letters += word.length;
  return { id: `${w}${word}`, start, chars: [...word].map((ch, c) => ({ id: `${c}${ch}`, ch })) };
});
const LETTERS = letters;

/** Letters fill in as the heading crosses the view; scrolling back empties them again. */
export function Statement() {
  const ref = useRef<HTMLHeadingElement>(null);
  const [filled, setFilled] = useState(0);

  useEffect(() => {
    const update = () => {
      const element = ref.current;
      if (!element) return;
      const top = element.getBoundingClientRect().top;
      const vh = window.innerHeight;
      const progress = Math.min(1, Math.max(0, (vh * 0.85 - top) / (vh * 0.45)));
      setFilled(Math.round(progress * LETTERS));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <section className="statement line-top" aria-labelledby="statement-title">
      <div className="glow" data-loop />
      <h2 ref={ref} id="statement-title" className="fill-text">
        <span className="sr-only">{TEXT}</span>
        <span aria-hidden="true">
          {WORDS.map((word, w) => (
            <span key={word.id}>
              {w > 0 && " "}
              {word.chars.map((char, c) => (
                <span key={char.id} className={word.start + c < filled ? "ch on" : "ch"}>
                  {char.ch}
                </span>
              ))}
            </span>
          ))}
        </span>
      </h2>
    </section>
  );
}
