import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AmountField } from "../amount-field";

describe("AmountField", () => {
  afterEach(() => cleanup());

  it("describes the input by its unit, then by its error", () => {
    const { rerender } = render(<AmountField label="Amount" unit="USD" hint="Above 0." />);
    const input = screen.getByRole("textbox", { name: "Amount" });
    const described = () =>
      (input.getAttribute("aria-describedby") ?? "")
        .split(" ")
        .map((id) => document.getElementById(id)?.textContent);
    expect(described()).toEqual(["USD", "Above 0."]);

    rerender(<AmountField label="Amount" unit="USD" error="Enter an amount, such as 12.50." />);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(described()).toEqual(["USD", "Enter an amount, such as 12.50."]);
  });
});

describe("AmountField and a shared hint", () => {
  afterEach(cleanup);

  it("keeps its unit and message and adds a hint the page passes", () => {
    render(
      <>
        <AmountField label="Minimum" unit="USD" error="Too small" aria-describedby="shared-hint" />
        <p id="shared-hint">Each stablecoin counts as 1 USD.</p>
      </>,
    );
    const ids = screen.getByLabelText("Minimum").getAttribute("aria-describedby")?.split(" ") ?? [];
    expect(ids).toContain("shared-hint");
    expect(ids.some((id) => id.endsWith("-unit"))).toBe(true);
    expect(ids.some((id) => id.endsWith("-error"))).toBe(true);
  });
});
