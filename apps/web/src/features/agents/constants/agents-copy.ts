export const AGENTS_COPY = {
  title: "AI agents",
  lead: "Charge AI agents per request with x402. They pay in USDC, straight to this profile's wallet.",
  docs: "How to charge AI agents",
  personal: "A personal profile has no API keys, so it can't charge agents.",
  setupTitle: "Set up a route",
  steps: {
    key: "Make an API key that can read and write invoices",
    askKey: "Ask an owner or admin for an API key that can read and write invoices",
    env: "Set these two values on your server",
    route: "Put paid() on each route you charge for",
  },
  makeKey: "Make an API key",
  envCode: (profileId: string, live: boolean) =>
    `FORWEND_API_KEY=${live ? "fw_live_" : "fw_test_"}…   # from Developers
FORWEND_PROFILE_ID=${profileId}`,
  frameworks: "Frameworks",
  routeCode: {
    express: `import { paid } from "forwend/x402";

app.get("/weather", paid("$0.01"), (req, res) => res.json({ sunny: true }));`,
    next: `// app/api/weather/route.ts
import { paid } from "forwend/x402";

export const GET = paid("$0.01", () => Response.json({ sunny: true }));`,
    hono: `import { paid } from "forwend/x402";

const weather = paid("$0.01", () => Response.json({ sunny: true }));
app.get("/weather", (c) => weather(c.req.raw));`,
  },
  networksTitle: "Agents pay with",
  testMode: "Test mode",
  payTo: "Paid to",
  wallet: (address: string) => `Wallet ${address}`,
  unavailable: "Agent payments are unavailable right now.",
  noNetworks: "No network takes agent payments in this mode.",
  noNetworksBody: (live: boolean) =>
    `Turn on USDC on ${live ? "Base or Arbitrum" : "Base Sepolia"} in Accepted assets.`,
  acceptedAssets: "Open Accepted assets",
  networksFailed: "We could not load how agents pay.",
  summary: "What agents paid",
  periods: { 1: "Today", 7: "7 days", 30: "30 days" } as Record<number, string>,
  payments: (n: number) => (n === 1 ? "1 payment" : `${n.toLocaleString()} payments`),
  summaryFailed: "We could not load what agents paid.",
  topRoutes: "Top routes",
  topRoutesNote: "Last 30 days, UTC",
  paymentsTitle: "Agent payments",
  empty: "No agent payments yet",
  emptyBody: "A payment shows here once an agent pays one of your routes.",
  loadFailed: "We could not load agent payments.",
  columns: {
    paidFor: "Paid for",
    amount: "Amount",
    network: "Network",
    agent: "Agent wallet",
    date: "Date",
    transaction: "Transaction",
  },
  settling: "Settling",
  loadMore: "Show more",
} as const;
