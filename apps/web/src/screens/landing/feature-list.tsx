"use client";

import { Bot, FileText, Link as LinkIcon, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { docsPath } from "@/shared/config/docs-routes";
import { GET_PAID, type GetPaidId } from "./constants/landing";
import { useInView } from "./hooks/use-in-view";
import { AgentExample, CheckoutExample, InvoiceExample, LinkExample } from "./previews";

const ICONS: Record<GetPaidId, ReactNode> = {
  invoices: <FileText aria-hidden="true" />,
  links: <LinkIcon aria-hidden="true" />,
  checkout: <ShoppingCart aria-hidden="true" />,
  agents: <Bot aria-hidden="true" />,
};

const FIGURES: Record<GetPaidId, ReactNode> = {
  invoices: <InvoiceExample />,
  links: <LinkExample />,
  checkout: <CheckoutExample />,
  agents: <AgentExample />,
};

/** The open item draws a progress line, then the next opens; hover, focus or leaving the view pauses it. */
export function FeatureList() {
  const [open, setOpen] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const visible = useInView(list);
  const paused = hovered || focused || !visible;

  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const enter = () => setHovered(true);
    const leave = () => setHovered(false);
    const focusIn = () => setFocused(true);
    const focusOut = (event: FocusEvent) => {
      if (!(event.relatedTarget instanceof Node && element.contains(event.relatedTarget))) {
        setFocused(false);
      }
    };
    element.addEventListener("pointerenter", enter);
    element.addEventListener("pointerleave", leave);
    element.addEventListener("focusin", focusIn);
    element.addEventListener("focusout", focusOut);
    return () => {
      element.removeEventListener("pointerenter", enter);
      element.removeEventListener("pointerleave", leave);
      element.removeEventListener("focusin", focusIn);
      element.removeEventListener("focusout", focusOut);
    };
  }, []);

  const advance = () => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setOpen((current) => (current + 1) % GET_PAID.length);
  };

  return (
    <div className="split feature-split">
      <div className="stack" style={{ gap: 40 }}>
        <div className="head" data-reveal>
          <h2 className="title">
            <span className="line mute">Four ways to ask.</span>
            <span className="line">One place to follow.</span>
          </h2>
          <p className="lead">
            Each payment gets its own page and address. Your client pays from any wallet or
            exchange, with no Forwend account.
          </p>
        </div>
        <div data-reveal>
          <div ref={list} className={paused ? "acc-auto is-paused" : "acc-auto"}>
            {GET_PAID.map((item, i) => (
              <div key={item.id} className={i === open ? "acc-item is-open" : "acc-item"}>
                <h3>
                  <button
                    type="button"
                    className="acc-btn"
                    id={`feature-${item.id}`}
                    aria-expanded={i === open}
                    aria-controls={`feature-${item.id}-panel`}
                    onClick={() => setOpen(i)}
                  >
                    <span className="ibox">{ICONS[item.id]}</span>
                    {item.title}
                  </button>
                </h3>
                <div id={`feature-${item.id}-panel`} className="acc-panel" inert={i !== open}>
                  <div>
                    <div className="stack acc-body" style={{ gap: 12 }}>
                      <p className="small subtle">{item.body}</p>
                      <Link prefetch={false} href={docsPath(item.link.slug)} className="link small">
                        {item.link.label}
                      </Link>
                    </div>
                  </div>
                </div>
                <span className="acc-progress" onAnimationEnd={i === open ? advance : undefined} />
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="card dots-bg feature-art" data-reveal>
        <div className="media-stack">
          {GET_PAID.map((item, i) => (
            <div
              key={item.id}
              className={i === open ? "is-on" : undefined}
              aria-hidden={i === open ? undefined : "true"}
            >
              {FIGURES[item.id]}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
