import { expect, type Page, test } from "@playwright/test";
import { mockApi, OWNER } from "./sample-api";
import { session } from "./session";

// R-266: the API answers are mocked; the Go API test covers the real sums.
const SHOP = "22222222-2222-2222-2222-222222222222";
const STUDIO = "33333333-3333-4333-8333-333333333333";
const ONLINE = "66666666-6666-4666-8666-666666666666";
const MARKET = "77777777-7777-4777-8777-777777777777";
const USDC = "0x036cbd53842c5426634e7929541ec2318f3dcf7e";
const DAY_MS = 86_400_000;

const store = (storeId: string, name: string) => ({
  storeId,
  name,
  defaultExpiresIn: 3600,
  allowedOrigins: [],
  brandColor: null,
  logoAt: null,
  tokensOff: [],
  updatedAt: "2026-09-02T00:00:00Z",
});
const part = (volumeUsd: string, payments: number, shareBasisPoints: number) => ({
  volumeUsd,
  payments,
  shareBasisPoints,
  changeBasisPoints: 1240,
});

/** What the api answers for a place; each place has its own volume, so a figure tells where the page is. */
function answer(url: URL) {
  const range = url.searchParams.get("range") ?? "";
  const all = url.pathname.endsWith("/v1/analytics");
  const storeId = url.searchParams.get("storeId");
  const shop = url.pathname.includes(SHOP);
  const volumeUsd = all ? "1500.00" : !shop ? "500.00" : storeId === MARKET ? "250.00" : "1000.00";
  const days = range === "1w" ? 7 : 30;
  const today = Math.floor(Date.now() / DAY_MS) * DAY_MS;
  return {
    range,
    figures: {
      volumeUsd,
      payments: 40,
      averageUsd: "25.00",
      started: 50,
      startedPaid: 40,
      paidBasisPoints: 8000,
    },
    change: { volume: 1240, payments: 500, average: -310, paid: 250 },
    series: Array.from({ length: days }, (_, i) => ({
      start: new Date(today - (days - 1 - i) * DAY_MS).toISOString().slice(0, 10),
      payments: i % 4,
      volumeUsd: `${(i % 4) * 25}.00`,
      beforeUsd: `${(i % 3) * 20}.00`,
    })),
    profiles: all
      ? [
          { profileId: SHOP, ...part("1000.00", 30, 6666) },
          { profileId: STUDIO, ...part("500.00", 10, 3333) },
        ]
      : [],
    stores:
      shop && !storeId
        ? [
            { storeId: ONLINE, name: "Online", ...part("750.00", 20, 7500) },
            { storeId: MARKET, name: "Market stall", ...part("250.00", 10, 2500) },
          ]
        : [],
    sources: [{ source: "checkout", ...part(volumeUsd, 40, 10000) }],
    tokens: [{ chainId: 84532, token: USDC, symbol: "USDC", ...part(volumeUsd, 40, 10000) }],
    links: [],
    busy: [
      { weekday: 6, hour: 22, payments: 9 },
      { weekday: 6, hour: 16, payments: 4 },
    ],
  };
}

async function mockAnalytics(page: Page) {
  await mockApi(page);
  const profile = (profileId: string, kind: string, name: string) => ({
    profileId,
    kind,
    name,
    walletAddress: `0x${"7a21".repeat(10)}`,
    ...OWNER,
  });
  await page.route("/api/v1/me", (route) =>
    route.fulfill({
      json: {
        onboardedAt: "2026-09-02T00:00:00Z",
        profiles: [
          profile(SHOP, "merchant", "Sample shop"),
          profile(STUDIO, "freelancer", "Studio"),
        ],
      },
    }),
  );
  await page.route(`/api/v1/profiles/${SHOP}/stores`, (route) =>
    route.fulfill({ json: { stores: [store(ONLINE, "Online"), store(MARKET, "Market stall")] } }),
  );
  await page.route(/\/api\/v1\/(profiles\/[^/]+\/)?analytics\?/, (route) =>
    route.fulfill({ json: answer(new URL(route.request().url())) }),
  );
}

test("analytics goes from all profiles to one profile to one store and back, and keeps the period", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    storageState: session,
  });
  const page = await context.newPage();
  await mockAnalytics(page);
  await page.goto("/app");
  await page.getByRole("link", { name: "Analytics" }).click();
  const volume = page.getByRole("region", { name: "Volume", exact: true });
  await expect(volume).toContainText("1,000.00 USD");
  await page.getByText("1W", { exact: true }).filter({ visible: true }).click();
  await expect(volume).toContainText("from the 7 days before");
  await expect(page.getByText("Saturday, 10 PM – 12 AM", { exact: true })).toBeVisible();

  const view = page.getByRole("button", { name: /^View:/ });
  await view.click();
  await page.getByRole("menuitemradio", { name: "All profiles" }).click();
  await expect(volume).toContainText("1,500.00 USD");

  // The Studio row opens that profile here, not at its overview.
  await page
    .getByRole("button", { name: /Studio/ })
    .filter({ hasText: "10 payments" })
    .click();
  await expect(volume).toContainText("500.00 USD");
  await expect(view).toHaveAccessibleName("View: Studio (Freelancer)");
  await page.goBack();
  await expect(volume).toContainText("1,500.00 USD");

  await page
    .getByRole("button", { name: /Sample shop/ })
    .filter({ hasText: "30 payments" })
    .click();
  await page.getByRole("link", { name: /Market stall/ }).click();
  await expect(volume).toContainText("250.00 USD");
  await expect(view).toHaveAccessibleName("View: Market stall");
  await expect(volume).toContainText("from the 7 days before");
  await page.goBack();
  await expect(volume).toContainText("1,000.00 USD");
  await context.close();
});

test("a store whose name can't load shows no figures, and Try again loads both", async ({
  browser,
}) => {
  const context = await browser.newContext({ storageState: session });
  const page = await context.newPage();
  await mockAnalytics(page);
  let down = true;
  await page.route(`/api/v1/profiles/${SHOP}/stores`, (route) =>
    down ? route.fulfill({ status: 500, json: { error: "internal" } }) : route.fallback(),
  );
  await page.goto(`/app/analytics?storeId=${MARKET}`);
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("250.00")).toHaveCount(0);
  down = false;
  await retry.click();
  await expect(page.getByRole("region", { name: "Volume", exact: true })).toContainText(
    "250.00 USD",
  );
  await expect(page.getByRole("button", { name: "View: Market stall" })).toBeVisible();
  await context.close();
});

test("a phone opens analytics from More", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    storageState: session,
  });
  const page = await context.newPage();
  await mockAnalytics(page);
  await page.goto("/app");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Analytics" }).click();
  await expect(page.getByRole("region", { name: "Volume", exact: true })).toContainText(
    /1,000\.00\s*USD/,
  );
  await context.close();
});
