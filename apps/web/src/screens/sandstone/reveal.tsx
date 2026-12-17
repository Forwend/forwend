"use client";

import { useEffect } from "react";

/** Marks [data-reveal] and [data-in] elements with is-in the first time they enter the view. */
export function Reveal({ rootId }: { rootId: string }) {
  useEffect(() => {
    const root = document.getElementById(rootId);
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-in");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    for (const element of root.querySelectorAll("[data-reveal],[data-in]"))
      observer.observe(element);
    return () => observer.disconnect();
  }, [rootId]);
  return null;
}
