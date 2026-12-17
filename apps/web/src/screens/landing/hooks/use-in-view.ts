import { type RefObject, useEffect, useState } from "react";

/** Whether the element is on screen; with `once`, it stays true after the first time. */
export function useInView(
  ref: RefObject<Element | null>,
  { once = false, threshold = 0 }: { once?: boolean; threshold?: number } = {},
): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        setInView(entry.isIntersecting);
        if (once && entry.isIntersecting) observer.disconnect();
      },
      { threshold },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, once, threshold]);
  return inView;
}
