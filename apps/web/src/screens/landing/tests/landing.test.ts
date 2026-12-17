import { describe, expect, it } from "vitest";
import { NAV } from "@/screens/app-shell/constants/app-nav";
import { GET_PAID } from "@/screens/landing/constants/landing";

describe("GET_PAID", () => {
  it("names each way with the app sidebar's icon", () => {
    for (const way of GET_PAID) expect(way.icon).toBe(NAV[way.id].icon);
  });
});
