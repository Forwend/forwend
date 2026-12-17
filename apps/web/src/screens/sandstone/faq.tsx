"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { QUESTIONS } from "./constants/sandstone";

export function Faq() {
  const [open, setOpen] = useState(-1);

  return (
    <div className="acc-auto faq" data-reveal>
      {QUESTIONS.map((item, i) => (
        <div key={item.question} className={i === open ? "acc-item is-open" : "acc-item"}>
          <h3>
            <button
              type="button"
              className="acc-btn"
              id={`question-${i}`}
              aria-expanded={i === open}
              aria-controls={`question-${i}-answer`}
              onClick={() => setOpen(i === open ? -1 : i)}
            >
              {item.question}
              <ChevronDown className="chev" aria-hidden="true" />
            </button>
          </h3>
          <div id={`question-${i}-answer`} className="acc-panel" inert={i !== open}>
            <div>
              <p className="subtle acc-body">{item.answer}</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
