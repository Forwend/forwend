"use client";

import {
  type ComponentProps,
  type ComponentType,
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useRef,
} from "react";

type Parts = typeof import("./preview-parts");

// The previews are server components; these are their client parts. The server renders them with the page, but
// their code is not in the first load: it loads once a preview nears the screen, and React hydrates them then.
let open = () => {};
const near =
  typeof window === "undefined"
    ? Promise.resolve()
    : new Promise<void>((resolve) => {
        open = resolve;
      });

const load = <P extends object>(pick: (parts: Parts) => ComponentType<P>) =>
  lazy(async () => {
    await near;
    return { default: pick(await import("./preview-parts")) };
  });

function Island({ children }: { children: ReactNode }) {
  // A waiting part has no element of its own, so the marker watches its parent.
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const parent = marker.current?.parentElement;
    if (!parent) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) open();
      },
      { rootMargin: "50% 0px" },
    );
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <span ref={marker} hidden />
      <Suspense>{children}</Suspense>
    </>
  );
}

const Picker = load((parts) => parts.SamplePicker);
export function SamplePicker(props: ComponentProps<Parts["SamplePicker"]>) {
  return (
    <Island>
      <Picker {...props} />
    </Island>
  );
}

const Code = load((parts) => parts.CodeBlock);
export function SampleCode(props: ComponentProps<Parts["CodeBlock"]>) {
  return (
    <Island>
      <Code {...props} />
    </Island>
  );
}

const Address = load((parts) => parts.SampleAddress);
export function SampleAddress(props: ComponentProps<Parts["SampleAddress"]>) {
  return (
    <Island>
      <Address {...props} />
    </Island>
  );
}

const Journey = load((parts) => parts.SampleJourney);
export function SampleJourney() {
  return (
    <Island>
      <Journey />
    </Island>
  );
}

const Chart = load((parts) => parts.OverviewChart);
export function SampleChart(props: ComponentProps<Parts["OverviewChart"]>) {
  return (
    <Island>
      <Chart {...props} />
    </Island>
  );
}
