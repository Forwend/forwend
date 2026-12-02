// @vitest-environment jsdom
import { TooltipProvider } from "@forwend/ui-web";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, expect, it, vi } from "vitest";
import { AgentNetworks } from "@/features/agents/components/agent-networks";
import { AgentPayments } from "@/features/agents/components/agent-payments";
import { AgentSummary } from "@/features/agents/components/agent-summary";
import { makeStore } from "@/store/store";

const PROFILE = "6f9619ff-8b86-4011-b42d-00c04fc964ff";
const USDC = "0x036cbd53842c5426634e7929541ec2318f3dcf7e";
const WALLET = "0x1111111111111111111111111111111111111111";
const payment = (n: number, fields: object = {}) => ({
  paymentId: `aaaaaaaa-0000-4000-8000-00000000000${n}`,
  status: "settled",
  network: "eip155:84532",
  chainId: 84532,
  token: USDC,
  symbol: "USDC",
  decimals: 6,
  amount: "10000",
  payer: "0x2222222222222222222222222222222222222222",
  payTo: WALLET,
  resource: { url: "https://shop.example/weather?city=Kyiv", description: "" },
  txHash: `0x${"ab".repeat(32)}`,
  failure: null,
  storeId: null,
  livemode: false,
  createdAt: "2026-12-02T09:30:00Z",
  settledAt: "2026-12-02T09:30:02Z",
  ...fields,
});

afterEach(cleanup);
// jsdom has no ResizeObserver; the tooltip measures its trigger with one.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

function mount(ui: React.ReactNode, answer: (url: URL) => Response) {
  const seen: URL[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      seen.push(url);
      if (url.pathname.endsWith("/tokens")) {
        return Response.json({
          tokens: [
            {
              chainId: 84532,
              token: USDC,
              symbol: "USDC",
              decimals: 6,
              network: "base-sepolia",
              on: true,
            },
          ],
          crossChain: true,
        });
      }
      return answer(url);
    }),
  );
  render(
    <Provider store={makeStore({ getAccessToken: async () => "token" })}>
      <TooltipProvider>{ui}</TooltipProvider>
    </Provider>,
  );
  return seen;
}

const RECEIVER = { name: "Studio North", wallet: WALLET };

it("lists the networks agents pay on, and names the profile they pay with its wallet on hover", async () => {
  mount(<AgentNetworks profileId={PROFILE} live={false} receiver={RECEIVER} />, () =>
    Response.json({
      x402Version: 2,
      accepts: [
        {
          scheme: "exact",
          network: "eip155:84532",
          amount: "10000",
          asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
          payTo: "0x1111111111111111111111111111111111111111",
          maxTimeoutSeconds: 60,
          extra: { name: "USDC", version: "2" },
        },
      ],
    }),
  );
  const chip = (await screen.findByText("Base Sepolia")).closest("li") as HTMLElement;
  expect(within(chip).getByText("USDC")).toBeTruthy();
  expect(screen.getByText("Test mode")).toBeTruthy();
  const name = screen.getByRole("button", { name: "Studio North" });
  fireEvent.focus(name);
  expect((await screen.findAllByText(`Wallet ${WALLET}`)).length).toBeGreaterThan(0);
});

it("says when the server takes no agent payments, or no network does", async () => {
  mount(<AgentNetworks profileId={PROFILE} live receiver={RECEIVER} />, () =>
    Response.json(
      { error: { code: "x402_unavailable", message: "agent payments are unavailable" } },
      { status: 503 },
    ),
  );
  expect(await screen.findByText("Agent payments are unavailable right now.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  cleanup();
  mount(<AgentNetworks profileId={PROFILE} live={false} receiver={RECEIVER} />, () =>
    Response.json({ x402Version: 2, accepts: [] }),
  );
  expect(
    await screen.findByText(
      /No network takes agent payments in this mode\. Turn on USDC on Base Sepolia/,
    ),
  ).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open Accepted assets" })).toBeTruthy();
});

it("lists agent payments with their amount, network and transaction, page after page", async () => {
  const seen = mount(<AgentPayments profileId={PROFILE} />, (url) =>
    url.searchParams.get("cursor") === "2"
      ? Response.json({ items: [payment(3, { amount: "2500000" })], nextCursor: null })
      : Response.json({
          items: [
            payment(1, {
              resource: { url: "https://shop.example/report", description: "Daily report" },
            }),
            payment(2, { status: "settling", txHash: null, settledAt: null }),
          ],
          nextCursor: "2",
        }),
  );
  const first = (await screen.findByText("Daily report")).closest("tr") as HTMLElement;
  expect(within(first).getAllByText("0.01 USDC").length).toBeGreaterThan(0);
  expect(within(first).getByRole("link", { name: /View transaction/ })).toBeTruthy();
  const second = screen.getByText("shop.example/weather?city=Kyiv").closest("tr") as HTMLElement;
  expect(within(second).getByText("Settling")).toBeTruthy();
  expect(within(second).queryByRole("link")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Show more" }));
  expect((await screen.findAllByText("2.50 USDC")).length).toBeGreaterThan(0);
  expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  expect(
    seen
      .filter((u) => u.pathname.endsWith("/x402/payments"))
      .map((u) => u.searchParams.get("cursor")),
  ).toEqual([null, "2"]);
});

it("shows an empty list before any agent pays", async () => {
  mount(<AgentPayments profileId={PROFILE} />, () =>
    Response.json({ items: [], nextCursor: null }),
  );
  expect(await screen.findByText("No agent payments yet")).toBeTruthy();
});

it("sums today, 7 and 30 days at market prices, and names the routes paid most", async () => {
  const amounts = (payments: number, amount: string) => [
    { chainId: 84532, token: USDC, decimals: 6, payments, amount },
  ];
  mount(<AgentSummary profileId={PROFILE} />, (url) =>
    url.pathname.endsWith("/v1/prices")
      ? Response.json({ prices: [{ chainId: 84532, token: USDC, usd: "1" }] })
      : Response.json({
          periods: [
            { days: 1, payments: 2, amounts: amounts(2, "2000") },
            { days: 7, payments: 1200, amounts: amounts(1200, "12500000") },
            { days: 30, payments: 0, amounts: [] },
          ],
          routes: [
            {
              url: "https://shop.example/weather",
              description: "Today's weather",
              payments: 1199,
              amounts: amounts(1199, "12499000"),
            },
            {
              url: "https://shop.example/quote",
              description: "",
              payments: 1,
              amounts: amounts(1, "1000"),
            },
          ],
        }),
  );
  const figure = (term: string) => {
    const dt = within(document.body).getByText(term, { selector: "dt" });
    return dt.parentElement?.textContent;
  };
  expect(await screen.findByText("2 payments")).toBeTruthy();
  // 0.002 USD is less than a cent, not nothing.
  expect(figure("Today")).toMatch(/^Today<0\.01 USD2 payments$/);
  expect(figure("7 days")).toMatch(/^7 days12\.50 USD1,200 payments$/);
  expect(figure("30 days")).toMatch(/^30 days0\.00 USD0 payments$/);
  const routes = within(screen.getByRole("list", { name: "Top routes" })).getAllByRole("listitem");
  expect(routes.map((r) => r.textContent)).toEqual([
    "Today's weathershop.example/weather12.49 USD1,199 payments",
    "shop.example/quote<0.01 USD1 payment",
  ]);
});
