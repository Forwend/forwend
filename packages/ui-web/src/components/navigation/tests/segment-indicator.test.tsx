import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SegmentedControl } from "../segmented-control";
import { Tabs } from "../tabs";

const RANGES = ["1W", "1M", "3M", "1Y"].map((value) => ({ value, label: value }));
const FRAMEWORKS = ["Express", "Next.js", "Hono"].map((label) => ({
  value: label.toLowerCase(),
  label,
  content: <p>{`${label} code`}</p>,
}));

let reduced = false;
const animate = vi.fn();

// jsdom has no layout: each element sits 100px after its previous sibling and is 60px wide plus its index.
const at = (el: Element) => [...(el.parentElement?.children ?? [])].indexOf(el);
const LAYOUT = {
  offsetLeft: (el: HTMLElement) => at(el) * 100,
  offsetWidth: (el: HTMLElement) => 60 + at(el),
  offsetTop: () => 3,
  offsetHeight: () => 34,
};

beforeEach(() => {
  reduced = false;
  animate.mockClear();
  for (const [name, get] of Object.entries(LAYOUT))
    Object.defineProperty(HTMLElement.prototype, name, {
      configurable: true,
      get(this: HTMLElement) {
        return get(this);
      },
    });
  Element.prototype.animate = animate;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduced, media: query }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const indicator = (container: HTMLElement) =>
  container.querySelector<HTMLElement>("span[aria-hidden]") as HTMLElement;

/** Where the indicator must sit to cover this item. */
const under = (item: HTMLElement) => ({
  transform: `translate(${item.offsetLeft}px, 3px)`,
  width: `${item.offsetWidth}px`,
});
const placed = (container: HTMLElement) => ({
  transform: indicator(container).style.transform,
  width: indicator(container).style.width,
});

function Range({ onValueChange }: { onValueChange?: (value: string) => void }) {
  const [value, setValue] = useState("1M");
  return (
    <SegmentedControl
      label="Chart range"
      options={RANGES}
      value={value}
      onValueChange={(next) => {
        setValue(next);
        onValueChange?.(next);
      }}
    />
  );
}

const item = (name: string) => screen.getByRole("radio", { name }).closest("label") as HTMLElement;

describe("SegmentedControl", () => {
  it("checks the option that matches the value", () => {
    render(<Range />);
    expect(screen.getByRole("group", { name: "Chart range" })).toBeTruthy();
    expect(
      screen
        .getAllByRole("radio")
        .map((r) => [r.getAttribute("value"), (r as HTMLInputElement).checked]),
    ).toEqual([
      ["1W", false],
      ["1M", true],
      ["3M", false],
      ["1Y", false],
    ]);
  });

  it("reports the option that is clicked", async () => {
    const picked = vi.fn();
    render(<Range onValueChange={picked} />);
    await userEvent.click(screen.getByRole("radio", { name: "3M" }));
    expect(picked).toHaveBeenCalledWith("3M");
  });

  it("moves to the next and previous option with the arrow keys", async () => {
    const picked = vi.fn();
    render(<Range onValueChange={picked} />);
    screen.getByRole("radio", { name: "1M" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(picked).toHaveBeenLastCalledWith("3M");
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(picked).toHaveBeenLastCalledWith("1W");
  });

  it("puts the indicator under the selected option at once, then slides it to the next one", async () => {
    const { container } = render(<Range />);
    expect(placed(container)).toEqual(under(item("1M")));
    expect(animate).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("radio", { name: "1Y" }));
    expect(placed(container)).toEqual(under(item("1Y")));
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.calls[0]?.[0]).toEqual([under(item("1M")), under(item("1Y"))]);
  });

  it("moves the indicator without a slide when motion is reduced", async () => {
    reduced = true;
    const { container } = render(<Range />);
    await userEvent.click(screen.getByRole("radio", { name: "1W" }));
    expect(placed(container)).toEqual(under(item("1W")));
    expect(animate).not.toHaveBeenCalled();
  });
});

describe("Tabs", () => {
  it("shows the first tab's panel, and another tab's on click", async () => {
    render(<Tabs label="Frameworks" items={FRAMEWORKS} />);
    expect(screen.getByRole("tab", { name: "Express" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel").textContent).toBe("Express code");
    await userEvent.click(screen.getByRole("tab", { name: "Hono" }));
    expect(screen.getByRole("tabpanel").textContent).toBe("Hono code");
  });

  it("moves between tabs with the arrow keys, and the indicator slides along", async () => {
    const { container } = render(<Tabs label="Frameworks" items={FRAMEWORKS} />);
    expect(placed(container)).toEqual(under(screen.getByRole("tab", { name: "Express" })));
    screen.getByRole("tab", { name: "Express" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    const next = screen.getByRole("tab", { name: "Next.js" });
    expect(next.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel").textContent).toBe("Next.js code");
    expect(placed(container)).toEqual(under(next));
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it("moves the indicator without a slide when motion is reduced", async () => {
    reduced = true;
    const { container } = render(<Tabs label="Frameworks" items={FRAMEWORKS} />);
    await userEvent.click(screen.getByRole("tab", { name: "Hono" }));
    expect(placed(container)).toEqual(under(screen.getByRole("tab", { name: "Hono" })));
    expect(animate).not.toHaveBeenCalled();
  });
});
