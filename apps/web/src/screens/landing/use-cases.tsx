"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { USE_CASES, type UseCaseId } from "./constants/landing";
import { CheckoutExample, InvoiceExample, ReceiveExample, WebhookExample } from "./previews";

const PREVIEWS: Record<UseCaseId, () => ReactNode> = {
  freelancers: InvoiceExample,
  merchants: CheckoutExample,
  developers: WebhookExample,
  personal: ReceiveExample,
};

/** Segmented tabs by audience over one panel: the words on the left, the app as that person sees it on the right. */
export function UseCases() {
  const [selected, setSelected] = useState(0);
  const [pill, setPill] = useState({ x: 3, y: 3, w: 0, h: 0 });
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const list = useRef<HTMLDivElement>(null);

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
      <div
        ref={list}
        className="seg"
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
      {USE_CASES.map((useCase, i) => {
        const Preview = PREVIEWS[useCase.id];
        return (
          <div
            key={useCase.id}
            id={`use-${useCase.id}-panel`}
            className="card use-panel"
            role="tabpanel"
            aria-labelledby={`use-${useCase.id}`}
            hidden={i !== selected}
          >
            <div className="use-copy">
              <h3 className="h3">{useCase.title}</h3>
              <p className="subtle">{useCase.body}</p>
              <ul className="use-points">
                {useCase.points.map((point) => (
                  <li key={point}>
                    <Check aria-hidden="true" />
                    {point}
                  </li>
                ))}
              </ul>
              <Link prefetch={false} href={useCase.link.href} className="link small">
                {useCase.link.label}
              </Link>
            </div>
            <div className={`use-stage dots-bg is-${useCase.id}`}>
              {i === selected ? <Preview /> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
