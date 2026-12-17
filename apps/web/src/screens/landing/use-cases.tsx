"use client";

import { Tabs } from "@forwend/ui-web";
import { Check } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { USE_CASES, type UseCaseId } from "./constants/landing";

/** Segmented tabs by audience over one panel: the words on the left, the app as that person sees it on the right. */
export function UseCases({ previews }: { previews: Record<UseCaseId, ReactNode> }) {
  return (
    <Tabs
      label="Who it is for"
      items={USE_CASES.map((useCase) => ({
        value: useCase.id,
        label: useCase.tab,
        content: (
          <div className="card use-panel">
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
            <div className={`use-stage dots-bg is-${useCase.id}`}>{previews[useCase.id]}</div>
          </div>
        ),
      }))}
    />
  );
}
