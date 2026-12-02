import { describe, expect, it } from "vitest";
import { heldUsdText, marketUsd } from "@/features/balances/lib/balances";
import type { TokenBalance } from "@/features/balances/types/balances";
import type { TokenPrice } from "@/features/prices/types/prices";

const usdc: TokenBalance = {
  chainId: 84532,
  token: "0x036cbd53842c5426634e7929541ec2318f3dcf7e",
  symbol: "USDC",
  decimals: 6,
  wallet: "2509999",
  pending: "1000000",
  held: "0",
};

const at = (chainId: number, token: string, usd: string): TokenPrice => ({
  chainId,
  token,
  usd,
});
const ONE = [at(84532, usdc.token, "1")];
const usdTotal = (balances: Parameters<typeof marketUsd>[0], field: "wallet" | "pending") =>
  marketUsd(balances, field, ONE);

describe("marketUsd", () => {
  it("counts one token in USD cents, cut, not rounded up", () => {
    expect(usdTotal({ tokens: [usdc] }, "wallet")).toBe(250n);
  });

  it("adds tokens with different decimals before cutting to cents, so no cent is lost", () => {
    const dai = {
      ...usdc,
      chainId: 1,
      token: "0x1111111111111111111111111111111111111111",
      symbol: "DAI",
      decimals: 18,
      wallet: "1999999999999999999",
      pending: "0",
    };
    const prices = [...ONE, at(1, dai.token, "1")];
    const balances = { tokens: [usdc, dai] };
    expect(marketUsd(balances, "wallet", prices)).toBe(450n);
    expect(marketUsd(balances, "pending", prices)).toBe(100n);
  });

  it("gives no total when a wallet balance is missing or there is no token", () => {
    expect(usdTotal({ tokens: [usdc, { ...usdc, wallet: null }] }, "wallet")).toBeNull();
    expect(usdTotal({ tokens: [] }, "wallet")).toBeNull();
  });

  it("values at the latest market price and gives no total without one instead of 1 USD", () => {
    const tokens = { tokens: [usdc] };
    expect(marketUsd(tokens, "wallet", [at(84532, usdc.token, "0.9996")])).toBe(250n);
    expect(marketUsd(tokens, "wallet", [])).toBeNull();
    expect(marketUsd(tokens, "wallet", undefined)).toBeNull();
  });

  it("splits pending into moving, confirming and partly paid; an older read without parts is all moving", () => {
    const parts = { ...usdc, settling: "600000", confirming: "300000", partial: "100000" };
    const balances = { tokens: [parts] };
    expect(marketUsd(balances, "settling", ONE)).toBe(60n);
    expect(marketUsd(balances, "confirming", ONE)).toBe(30n);
    expect(marketUsd(balances, "partial", ONE)).toBe(10n);
    const older = { tokens: [usdc] };
    expect(marketUsd(older, "settling", ONE)).toBe(100n);
    expect(marketUsd(older, "confirming", ONE)).toBe(0n);
    expect(marketUsd(older, "partial", ONE)).toBe(0n);
  });
});

describe("heldUsdText", () => {
  it("never shows a held amount as 0.00 USD", () => {
    // 0.01 USDC at 0.999594 USD is 0.0099959 USD: less than a cent, not nothing.
    expect(heldUsdText(10000n, 0n)).toBe("<0.01 USD");
    expect(heldUsdText(0n, 0n)).toBe("0.00 USD");
    expect(heldUsdText(1000000n, 99n)).toBe("0.99 USD");
  });
});
