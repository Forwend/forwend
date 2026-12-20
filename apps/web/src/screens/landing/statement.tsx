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
    const element = ref.current;
    if (!element) return;
    let raf = 0;
    let listening = false;

    const measure = (top: number) => {
      const vh = window.innerHeight;
      const progress = Math.min(1, Math.max(0, (vh * 0.85 - top) / (vh * 0.45)));
      setFilled(Math.round(progress * LETTERS));
    };

    const update = () => {
      raf = 0;
      measure(element.getBoundingClientRect().top);
    };

    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(update);
    };

    const stop = () => {
      if (listening) {
        window.removeEventListener("scroll", onScroll);
        listening = false;
      }
      if (raf) {
        window.cancelAnimationFrame(raf);
        raf = 0;
      }
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        measure(entry.boundingClientRect.top);
        if (entry.isIntersecting) {
          if (!listening) {
            window.addEventListener("scroll", onScroll, { passive: true });
            listening = true;
          }
        } else {
          stop();
        }
      },
      { rootMargin: "100px 0px" },
    );
    observer.observe(element);

    return () => {
      observer.disconnect();
      stop();
    };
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
