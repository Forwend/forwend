"use client";

import { TIMELINE_STATES, Timeline } from "@forwend/ui-web";
import Link from "next/link";
import { type CSSProperties, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { USE_CASES } from "./constants/landing";
import { Example } from "./previews";

/** Segmented tabs by audience; arrows, Home and End move between tabs. */
export function UseCases() {
  const [selected, setSelected] = useState(0);
  const [pill, setPill] = useState({ x: 3, y: 3, w: 0, h: 0 });
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const list = useRef<HTMLDivElement>(null);
  const current = USE_CASES[selected] ?? USE_CASES[0];

  useEffect(() => {
    const measure = () => {
      const tab = tabs.current[selected];
      if (tab)
        setPill({ x: tab.offsetLeft, y: tab.offsetTop, w: tab.offsetWidth, h: tab.offsetHeight });
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (list.current) observer.observe(list.current);
    return () => observer.disconnect();
  }, [selected]);

  const onKeyDown = (event: KeyboardEvent) => {
    const last = USE_CASES.length - 1;
    const next = {
      ArrowRight: selected === last ? 0 : selected + 1,
      ArrowLeft: selected === 0 ? last : selected - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setSelected(next);
    tabs.current[next]?.focus();
  };

  return (
    <div className="use-cases">
      <div className="stack use-copy">
        <div
          ref={list}
          className="seg block"
          role="tablist"
          aria-label="Who it is for"
          style={
            {
              "--seg-x": `${pill.x}px`,
              "--seg-y": `${pill.y}px`,
              "--seg-w": `${pill.w}px`,
              "--seg-h": `${pill.h}px`,
            } as CSSProperties
          }
        >
          {USE_CASES.map((useCase, i) => (
            <button
              key={useCase.id}
              ref={(element) => {
                tabs.current[i] = element;
              }}
              type="button"
              role="tab"
              id={`use-${useCase.id}`}
              aria-selected={i === selected}
              aria-controls={`use-${useCase.id}-panel`}
              tabIndex={i === selected ? 0 : -1}
              onClick={() => setSelected(i)}
              onKeyDown={onKeyDown}
            >
              {useCase.tab}
            </button>
          ))}
        </div>
        {USE_CASES.map((useCase, i) => (
          <div
            key={useCase.id}
            id={`use-${useCase.id}-panel`}
            className="card use-card"
            role="tabpanel"
            aria-labelledby={`use-${useCase.id}`}
            hidden={i !== selected}
          >
            <h3 className="h3">{useCase.title}</h3>
            <p className="small subtle">{useCase.body}</p>
            <Link prefetch={false} href={useCase.link.href} className="link small">
              {useCase.link.label}
            </Link>
          </div>
        ))}
      </div>
      <div className="tint-card grain use-figure">
        <div className="overlay grid-lines" />
        <Example
          key={current.id}
          label={`Example: ${current.steps.join(", ")}. Sample data.`}
          className="trail"
        >
          <div className="fw-panel trail-panel">
            <Timeline
              label={current.tab}
              entries={current.steps.map((step) => ({
                id: step,
                title: step,
                state: TIMELINE_STATES.done,
              }))}
            />
          </div>
        </Example>
      </div>
    </div>
  );
}
