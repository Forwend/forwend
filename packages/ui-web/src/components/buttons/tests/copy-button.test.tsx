import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CopyButton } from "../copy-button";

const LABELS = { label: "Copy link", copiedLabel: "Link copied", failedLabel: "Could not copy" };

describe("CopyButton", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("copies the text and says so in the button and to screen readers", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<CopyButton text="https://forwend.com/pay/abc" {...LABELS} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy link" })));
    expect(writeText).toHaveBeenCalledWith("https://forwend.com/pay/abc");
    expect(screen.getByRole("button", { name: "Link copied" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Link copied");
  });

  it("names the failure when the clipboard refuses", async () => {
    vi.stubGlobal("navigator", {
      clipboard: { writeText: async () => Promise.reject(new Error("denied")) },
    });
    render(<CopyButton text="x" {...LABELS} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy link" })));
    expect(screen.getByRole("status").textContent).toBe("Could not copy");
  });
});
