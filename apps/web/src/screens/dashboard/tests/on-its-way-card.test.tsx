// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { TokenBalance } from "@/features/balances/types/balances";
import { OnItsWayCard } from "@/screens/dashboard/on-its-way-card";

const usdc: TokenBalance = {
  chainId: 84532,
  token: "0x036cbd53842c5426634e7929541ec2318f3dcf7e",
  symbol: "USDC",
  decimals: 6,
  wallet: "2500000",
  pending: "1000000",
  settling: "1000000",
  confirming: "0",
  partial: "0",
  held: "0",
};

describe("OnItsWayCard", () => {
  afterEach(cleanup);

  it("without prices reads a part with money as unknown and a part with none as a real zero", () => {
    render(
      <OnItsWayCard
        balances={{ tokens: [usdc] }}
        prices={undefined}
        failed={false}
        onRetry={() => {}}
      />,
    );
    expect(screen.getByRole("link", { name: /^Moving to wallet\s*—\s*USD$/ })).toBeTruthy();
    expect(screen.getAllByText("0.00")).toHaveLength(2);
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("reads money worth less than a cent as <0.01, never 0.00", () => {
    // 0.01 USDC at 0.999594 USD is 0.0099959 USD.
    render(
      <OnItsWayCard
        balances={{ tokens: [{ ...usdc, pending: "10000", settling: "10000", held: "1" }] }}
        prices={[{ chainId: usdc.chainId, token: usdc.token, usd: "0.999594" }]}
        failed={false}
        onRetry={() => {}}
      />,
    );
    expect(screen.getByText("<0.01", { selector: "p span" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /^Moving to wallet\s*<0.01\s*USD$/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /<0.01 USD on hold/ })).toBeTruthy();
  });
});
