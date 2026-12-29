import { expect, type Page, test } from "@playwright/test";
import { mockApi, OPEN_INVOICE, OWNER } from "./sample-api";
import { session } from "./session";

// R-221, D-120: the API answers are mocked; the Go API tests cover the real ones.
const SHOP = "22222222-2222-2222-2222-222222222222";

test.use({ storageState: session });

async function mockMode(page: Page) {
  const state = { livemode: false, saved: [] as boolean[] };
  await mockApi(page);
  // Added after mockApi, so these answer first: /v1/me reads the mode the PUT saved.
  await page.route("/api/v1/me", (route) =>
    route.fulfill({
      json: {
        onboardedAt: "2026-09-02T00:00:00Z",
        profiles: [
          {
            profileId: SHOP,
            kind: "merchant",
            name: "Sample shop",
            walletAddress: `0x${"7a21".repeat(10)}`,
            ...OWNER,
            livemode: state.livemode,
          },
        ],
      },
    }),
  );
  await page.route(`/api/v1/profiles/${SHOP}/mode`, async (route) => {
    state.livemode = route.request().postDataJSON().livemode;
    state.saved.push(state.livemode);
    await route.fulfill({ json: { livemode: state.livemode } });
  });
  return state;
}

test("the owner turns Developer mode off and on", async ({ page }) => {
  const state = await mockMode(page);

  await page.goto("/app/developer-mode");
  const main = page.getByRole("main");
  const toggle = main.getByRole("switch", { name: "Developer mode" });
  await expect(toggle).toBeChecked({ timeout: 30_000 });
  await page.screenshot({ path: "../../docs/runs/f438-developer-mode-on-1440.png" });

  await toggle.click();
  await expect(page.getByText("Developer mode off", { exact: true })).toBeVisible();
  await expect(toggle).not.toBeChecked();
  await page.screenshot({ path: "../../docs/runs/f438-developer-mode-off-1440.png" });

  await toggle.click();
  await expect(toggle).toBeChecked();
  expect(state.saved).toEqual([true, false]);
});

const UNKNOWN = `0x${"9".repeat(64)}`;
const NOT_FOUND = {
  status: 404,
  json: { error: { code: "invoice_not_found", message: "not found" } },
};

test("an invoice link of the other mode offers to switch mode", async ({ page }) => {
  const state = await mockMode(page);
  const invoice = { ...OPEN_INVOICE, livemode: true };
  await page.route(`/api/v1/profiles/${SHOP}/invoices/${invoice.invoiceId}*`, (route) =>
    route.fulfill(state.livemode ? { json: { ...invoice, deposits: [] } } : NOT_FOUND),
  );
  await page.route(`/api/v1/records/invoices/${invoice.invoiceId}`, (route) =>
    route.fulfill({ json: { profileId: SHOP, livemode: true } }),
  );
  await page.goto(`/app/invoices/${invoice.invoiceId}`);
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Turn off Developer mode" }).click({ timeout: 30_000 });
  await expect(main.getByRole("heading", { name: "INV-0002" })).toBeVisible();
  expect(state.saved).toEqual([true]);
});

const PERSONAL = "11111111-1111-1111-1111-111111111111";

/** The person's own personal profile is open; the shop is their other one. */
async function mockTwoProfiles(page: Page, shop: object, open: object = {}) {
  await mockApi(page);
  const profile = { walletAddress: `0x${"7a21".repeat(10)}`, ...OWNER };
  const mode = { livemode: false, saved: [] as boolean[], ...shop };
  await page.route("/api/v1/me", (route) =>
    route.fulfill({
      json: {
        onboardedAt: "2026-09-02T00:00:00Z",
        profiles: [
          { ...profile, profileId: PERSONAL, kind: "personal", name: null, ...open },
          { ...profile, profileId: SHOP, kind: "merchant", name: "Sample shop", ...shop },
        ],
      },
    }),
  );
  await page.route(`/api/v1/profiles/${SHOP}/mode`, (route) => {
    mode.livemode = route.request().postDataJSON().livemode;
    mode.saved.push(mode.livemode);
    return route.fulfill({ json: { livemode: mode.livemode } });
  });
  await page.route(`/api/v1/profiles/${PERSONAL}/invoices/*`, (route) => route.fulfill(NOT_FOUND));
  await page.route("/api/v1/records/**", (route) =>
    route.fulfill(
      route.request().url().endsWith(UNKNOWN)
        ? NOT_FOUND
        : { json: { profileId: SHOP, livemode: false } },
    ),
  );
  return mode;
}

test("an invoice link of another profile offers to switch to that profile", async ({ page }) => {
  await mockTwoProfiles(page, {});
  const main = page.getByRole("main");

  // Nobody's invoice: no profile and no mode to offer.
  await page.goto(`/app/invoices/${UNKNOWN}`);
  await expect(main.getByRole("link", { name: "Back to requests" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(main.getByRole("button")).toHaveCount(0);

  await page.goto(`/app/invoices/${OPEN_INVOICE.invoiceId}`);
  await main.getByRole("button", { name: "Switch profile" }).click({ timeout: 30_000 });
  await expect(main.getByRole("heading", { name: "INV-0002" })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/app/invoices/${OPEN_INVOICE.invoiceId}$`));
});

test("a test invoice link of a live profile opens with one press", async ({ page }) => {
  const mode = await mockTwoProfiles(page, { livemode: true });
  await page.route(`/api/v1/profiles/${SHOP}/invoices/${OPEN_INVOICE.invoiceId}*`, (route) =>
    mode.livemode ? route.fulfill(NOT_FOUND) : route.fallback(),
  );
  const main = page.getByRole("main");
  await page.goto(`/app/invoices/${OPEN_INVOICE.invoiceId}`);
  await main
    .getByRole("button", { name: "Switch and turn on Developer mode" })
    .click({ timeout: 30_000 });
  await expect(main.getByRole("heading", { name: "INV-0002" })).toBeVisible();
  expect(mode.saved).toEqual([false]);
});

test("a store link opens from a profile whose role can't open stores", async ({ page }) => {
  await mockTwoProfiles(page, {}, { role: "developer", permissions: ["invoices.read"] });
  const main = page.getByRole("main");
  await page.goto("/app/stores/66666666-6666-4666-8666-666666666666");
  await main.getByRole("button", { name: "Switch profile" }).click({ timeout: 30_000 });
  await expect(main.getByRole("heading", { name: "Sample shop" })).toBeVisible();
});
