// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useShellOutline } from "@/screens/app-shell/hooks/use-shell-outline";
import type { ShellOutline } from "@/screens/app-shell/types/shell-outline";

const MERCHANT: ShellOutline = {
  kind: "merchant",
  role: "owner",
  permissions: ["money.read", "money.move"],
  livemode: false,
  transfers: true,
};

describe("useShellOutline", () => {
  afterEach(() => localStorage.clear());

  it("saves the open profile's outline, and the next load reads it back", () => {
    renderHook(() => useShellOutline(MERCHANT));
    expect(renderHook(() => useShellOutline(null)).result.current).toEqual(MERCHANT);
  });

  it("ignores a saved outline it can't read, so the shell waits for the profiles", () => {
    localStorage.setItem("forwend:shell-outline", JSON.stringify({ ...MERCHANT, kind: "bank" }));
    expect(renderHook(() => useShellOutline(null)).result.current).toBeNull();
    localStorage.setItem("forwend:shell-outline", "{");
    expect(renderHook(() => useShellOutline(null)).result.current).toBeNull();
  });
});
