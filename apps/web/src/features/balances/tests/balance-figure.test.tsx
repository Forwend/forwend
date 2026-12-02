// @vitest-environment jsdom
import { TooltipProvider } from "@forwend/ui-web";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BalanceFigure } from "@/features/balances/components/balance-figure";
import type { Balances, TokenBalance } from "@/features/balances/types/balances";
import type { TokenPrice } from "@/features/prices/types/prices";

const usdc: TokenBalance = {
  chainId: 84532,
  token: "0x036cbd53842c5426634e7929541ec2318f3dcf7e",
  symbol: "USDC",
  decimals: 6,
  wallet: "2500000",
  pending: "0",
  held: "0",
};

const price = (chainId: number, token: string, usd: string | null): TokenPrice => ({
  chainId,
  token,
  usd,
});
const PRICES = [
  price(84532, "0x036cbd53842c5426634e7929541ec2318f3dcf7e", "1"),
  price(421614, "0x2222222222222222222222222222222222222222", "0.9990"),
];

function show(
  balances: Balances | null,
  { failed = false, prices = PRICES as readonly TokenPrice[] | undefined } = {},
) {
  return render(
    <BalanceFigure balances={balances} prices={prices} failed={failed} onRetry={() => {}} />,
    { wrapper: TooltipProvider },
  );
}

const total = () => document.querySelector("[data-money] > span")?.textContent;

describe("BalanceFigure", () => {
  afterEach(cleanup);

  it("does not hide held money smaller than one cent", () => {
    show({ tokens: [{ ...usdc, held: "1" }] });
    expect(screen.getByRole("link", { name: "<0.01 USD on hold" })).toBeTruthy();
  });

  it("reads money worth less than a cent as <0.01, never 0.00", () => {
    // 0.01 USDC at 0.999594 USD is 0.0099959 USD.
    show(
      { tokens: [{ ...usdc, wallet: "10000" }] },
      { prices: [price(84532, usdc.token, "0.999594")] },
    );
    expect(total()).toBe("<0.01");
    cleanup();
    show({ tokens: [{ ...usdc, wallet: "0" }] });
    expect(total()).toBe("0.00");
  });

  it("values tokens at their market prices, and never at 1 USD or a made-up 0 without one", () => {
    const usdt = {
      ...usdc,
      chainId: 421614,
      token: "0x2222222222222222222222222222222222222222",
      symbol: "USDT",
    };
    show({ tokens: [usdc, usdt] });
    expect(total()).toBe("4.99");
    cleanup();
    show({ tokens: [usdc, usdt] }, { prices: [PRICES[0] as TokenPrice] });
    expect(total()).toBe("—");
    cleanup();
    show({ tokens: [usdc, { ...usdt, wallet: null }] });
    expect(total()).toBe("—");
  });
});
