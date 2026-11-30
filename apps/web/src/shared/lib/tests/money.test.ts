import { describe, expect, it } from "vitest";
import {
  amountText,
  exactAmount,
  shortAmount,
  shortDigits,
  usdCents,
  usdFromCents,
} from "@/shared/lib/money";

describe("USD cents", () => {
  it("reads a USD decimal as exact cents and writes cents back with 2 decimals", () => {
    expect(usdCents("25")).toBe(2500n);
    expect(usdCents("25.5")).toBe(2550n);
    expect(usdCents("1000000.05")).toBe(100000005n);
    expect(usdFromCents(30005n)).toBe("300.05");
    expect(usdFromCents(7n)).toBe("0.07");
  });
});

describe("exact amounts", () => {
  it("shows every decimal an amount has, and at least 2", () => {
    expect(exactAmount(1n, 6)).toBe("0.000001");
    expect(exactAmount(1_234_560_000n, 6)).toBe("1,234.56");
    expect(exactAmount(1_123_000n, 6)).toBe("1.123");
    expect(exactAmount(1_200_000n, 6)).toBe("1.20");
    expect(exactAmount(5n, 0)).toBe("5");
    expect(amountText(1_200_000n, { decimals: 6, symbol: "USDC" })).toBe("1.20 USDC");
  });
});

describe("short amounts", () => {
  it("reads a large amount at a glance, never rounding up", () => {
    expect(shortAmount(2_129_000_000_000_000n, 6)).toBe("2.12B");
    expect(shortAmount(8_289_999_999_999n, 6)).toBe("8.28M");
    expect(shortAmount(1_000_000_000_000n, 6)).toBe("1M");
    expect(shortAmount(1_500_000_000_000n, 6)).toBe("1.5M");
    expect(shortAmount(123_456_789n, 2)).toBe("1.23M");
  });

  it("keeps 2 decimals from 1 up and at most 4 below, with a floor for dust", () => {
    expect(shortAmount(999_999_999_999n, 6)).toBe("999,999.99");
    expect(shortAmount(1_250_500_000n, 6)).toBe("1,250.50");
    expect(shortAmount(1_234_567_890_123_456_789n, 18)).toBe("1.23");
    expect(shortAmount(1_234_567_890_123_456n, 18)).toBe("0.0012");
    expect(shortAmount(500_000n, 6)).toBe("0.50");
    expect(shortAmount(99n, 6)).toBe("<0.0001");
    expect(shortAmount(-2_500_000_000_000n, 6)).toBe("-2.5M");
    expect(shortAmount(0n, 6)).toBe("0.00");
    expect(shortDigits(1_123_456n, 6)).toBe(2);
    expect(shortDigits(123_400n, 6)).toBe(4);
  });

  it("prints USD as formatUsd does below a million", () => {
    expect(shortAmount(71_799n, 2)).toBe("717.99");
    expect(shortAmount(5n, 2)).toBe("0.05");
  });
});
