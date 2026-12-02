export const AGENTS_COPY = {
  title: "AI agents",
  lead: "Charge AI agents per request with x402. They pay in USDC, straight to this profile's wallet.",
  docs: "How to charge AI agents",
  personal: "A personal profile has no API keys, so it can't charge agents.",
  setupTitle: "Add a price to a route",
  setupBody:
    "Put paid() on each route you charge for. Your server needs this profile's ID and an API key that can read and write invoices.",
  makeKey: "Make an API key",
  profileId: "Profile ID",
  profileIdHint: "Set it as FORWEND_PROFILE_ID on your server.",
  copyProfileId: "Copy profile ID",
  envCode: (profileId: string, live: boolean) =>
    `FORWEND_API_KEY=${live ? "fw_live_" : "fw_test_"}…   # from Developers
FORWEND_PROFILE_ID=${profileId}`,
  routeCode: `import { paid } from "forwend/x402";

// Express
app.get("/weather", paid("$0.01"), (req, res) => res.json({ sunny: true }));

// Next.js route handler
export const GET = paid("$0.01", () => Response.json({ sunny: true }));`,
  networksTitle: "How agents pay",
  network: (symbol: string, network: string) => `${symbol} on ${network}`,
  testMode: "Test mode",
  payTo: "Paid to",
  unavailable: "Agent payments are unavailable right now.",
  noNetworks: "No network takes agent payments in this mode",
  noNetworksBody: (live: boolean) =>
    `Turn on USDC on ${live ? "Base or Arbitrum" : "Base Sepolia"} in Accepted assets.`,
  acceptedAssets: "Open Accepted assets",
  networksFailed: "We could not load how agents pay.",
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
