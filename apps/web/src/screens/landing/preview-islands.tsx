"use client";

import { type ComponentProps, type ComponentType, lazy, Suspense } from "react";

type Parts = typeof import("./preview-parts");

// The previews are server components; these are their client parts. The server renders them with the page, but
// their code is not in the first load: it loads once the page has loaded, and React hydrates them then. They must
// not wait longer: until they hydrate, React holds back same-page navigations such as hash links.
const loaded =
  typeof window === "undefined"
    ? Promise.resolve()
    : new Promise<void>((resolve) => {
        if (document.readyState === "complete") resolve();
        else window.addEventListener("load", () => resolve(), { once: true });
      });

const load = <P extends object>(pick: (parts: Parts) => ComponentType<P>) =>
  lazy(async () => {
    await loaded;
    return { default: pick(await import("./preview-parts")) };
  });

const Picker = load((parts) => parts.SamplePicker);
export function SamplePicker(props: ComponentProps<Parts["SamplePicker"]>) {
  return (
    <Suspense>
      <Picker {...props} />
    </Suspense>
  );
}

const Code = load((parts) => parts.CodeBlock);
export function SampleCode(props: ComponentProps<Parts["CodeBlock"]>) {
  return (
    <Suspense>
      <Code {...props} />
    </Suspense>
  );
}

const Address = load((parts) => parts.SampleAddress);
export function SampleAddress(props: ComponentProps<Parts["SampleAddress"]>) {
  return (
    <Suspense>
      <Address {...props} />
    </Suspense>
  );
}

const Qr = load((parts) => parts.QrCode);
export function SampleQr(props: ComponentProps<Parts["QrCode"]>) {
  return (
    <Suspense>
      <Qr {...props} />
    </Suspense>
  );
}

const Journey = load((parts) => parts.SampleJourney);
export function SampleJourney() {
  return (
    <Suspense>
      <Journey />
    </Suspense>
  );
}

const Chart = load((parts) => parts.OverviewChart);
export function SampleChart(props: ComponentProps<Parts["OverviewChart"]>) {
  return (
    <Suspense>
      <Chart {...props} />
    </Suspense>
  );
}
