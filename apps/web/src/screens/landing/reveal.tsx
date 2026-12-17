"use client";

import { useEffect } from "react";

/**
 * Marks [data-reveal] and [data-in] elements with is-in the first time they enter the view,
 * and [data-loop] elements with is-live while they are in it, so their endless motion stops off screen.
 */
export function Reveal({ rootId }: { rootId: string }) {
  useEffect(() => {
    const root = document.getElementById(rootId);
    if (!root) return;
    const live = new IntersectionObserver((entries) => {
      for (const entry of entries) entry.target.classList.toggle("is-live", entry.isIntersecting);
    });
    for (const element of root.querySelectorAll("[data-loop]")) live.observe(element);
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
    return () => {
      observer.disconnect();
      live.disconnect();
    };
  }, [rootId]);
  return null;
}
