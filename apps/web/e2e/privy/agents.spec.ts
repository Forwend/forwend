import { expect, type Page, test } from "@playwright/test";
import { blockingViolations } from "../axe";
import { panelsOffMargin, sidewaysScroll } from "../sideways";
import { mockApi } from "./sample-api";
import { session } from "./session";

// R-261: the API answers are mocked; the Go API test covers the real ones.
const SHOP = "22222222-2222-2222-2222-222222222222";
const WALLET = "0x5555555555555555555555555555555555555555";
const payment = {
  paymentId: "aaaaaaaa-0000-4000-8000-000000000001",
  status: "settled",
  network: "eip155:84532",
  chainId: 84532,
  token: "0x036cbd53842c5426634e7929541ec2318f3dcf7e",
  symbol: "USDC",
  decimals: 6,
  amount: "10000",
  payer: "0x2222222222222222222222222222222222222222",
  payTo: WALLET,
  resource: { url: "https://shop.example/weather?city=Kyiv", description: "Today's weather" },
  txHash: `0x${"ab".repeat(32)}`,
  failure: null,
  storeId: null,
  livemode: false,
  createdAt: "2026-12-02T09:30:00Z",
  settledAt: "2026-12-02T09:30:02Z",
};

async function mockAgents(page: Page, payments: object[]) {
  await mockApi(page);
  await page.route(`/api/v1/profiles/${SHOP}/x402/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/x402/requirements")) {
      return route.fulfill({
        json: {
          x402Version: 2,
          accepts: [
            {
              scheme: "exact",
              network: "eip155:84532",
              amount: "10000",
              asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
              payTo: WALLET,
              maxTimeoutSeconds: 60,
              extra: { name: "USDC", version: "2" },
            },
          ],
        },
      });
    }
    if (path.endsWith("/x402/payments")) {
      return route.fulfill({ json: { items: payments, nextCursor: null } });
    }
    return route.fallback();
  });
}

test("AI agents shows the setup with the profile's ID, how agents pay and what they paid", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    storageState: session,
  });
  const page = await context.newPage();
  await mockAgents(page, [payment]);
  await page.goto("/app");
  await page.locator("aside").getByRole("link", { name: "AI agents" }).click();
  await expect(page).toHaveURL("/app/agents");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1, name: "AI agents" })).toBeVisible();
  await expect(main.getByText(`FORWEND_PROFILE_ID=${SHOP}`)).toBeVisible();
  const chip = main.getByRole("listitem").filter({ hasText: "Base Sepolia" });
  await expect(chip).toContainText("USDC");
  // Agents have paid, so the payments lead and setup follows.
  const headings = await main.getByRole("heading", { level: 2 }).allTextContents();
  expect(headings).toEqual(["Agents pay with", "Agent payments", "Set up a route"]);
  await main.getByRole("button", { name: "Sample shop" }).hover();
  await expect(page.getByRole("tooltip")).toHaveText(`Wallet ${WALLET}`);
  const row = main.getByRole("row", { name: /Today's weather/ });
  await expect(row).toContainText("0.01 USDC");
  await expect(row.getByRole("link", { name: /View transaction/ })).toBeVisible();
  await page.screenshot({ path: "../../docs/runs/f513-agents-1440.png", fullPage: true });
  expect(await blockingViolations(page)).toEqual([]);
  await context.close();
});

test("AI agents fits a phone, also before any agent paid", async ({ browser }) => {
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    storageState: session,
  });
  const page = await phone.newPage();
  for (const payments of [[payment], []]) {
    await mockAgents(page, payments);
    await page.goto("/app/agents");
    await expect(
      page.getByText(payments.length ? "Today's weather" : "No agent payments yet"),
    ).toBeVisible();
    // Before any agent paid, setup leads.
    if (!payments.length) {
      const headings = await page
        .getByRole("main")
        .getByRole("heading", { level: 2 })
        .allTextContents();
      expect(headings).toEqual(["Agents pay with", "Set up a route", "Agent payments"]);
    }
    await page.waitForLoadState("networkidle");
    expect(await panelsOffMargin(page)).toBe(0);
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    await page.screenshot({
      path: `../../docs/runs/f513-agents-390-${payments.length ? "list" : "empty"}.png`,
      fullPage: true,
    });
    expect(await blockingViolations(page)).toEqual([]);
    await page.unrouteAll();
  }
  await phone.close();
});
