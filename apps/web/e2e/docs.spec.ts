import { expect, type Page, test } from "@playwright/test";
import { PUBLIC_URL } from "./servers";

/** Opens a docs page and waits until it takes keys: the search button shows its shortcut only from then on. */
async function openDocs(page: Page, path: string) {
  await page.goto(`${PUBLIC_URL}${path}`);
  const search = page.getByRole("button", { name: "Search docs", exact: true });
  await expect(search.locator("kbd")).toBeVisible();
}

test("public guides preserve nested routes, refresh, history and old anchors", async ({ page }) => {
  await page.goto(`${PUBLIC_URL}/docs`);
  await page.getByRole("link", { name: "Start the quickstart" }).click();
  await expect(page).toHaveURL(`${PUBLIC_URL}/docs/start/first-test-payment`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Your first test payment" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "5. Verify completion on your server" }),
  ).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(`${PUBLIC_URL}/docs`);
  await page.goForward();
  await expect(page).toHaveURL(`${PUBLIC_URL}/docs/start/first-test-payment`);
  await page.goto(`${PUBLIC_URL}/docs#verify`);
  await expect(page).toHaveURL(`${PUBLIC_URL}/docs/integrate/webhooks#verify`);
  await expect(
    page.getByRole("heading", { name: "Verify the unmodified request body" }),
  ).toBeInViewport();
  const response = await page.goto(`${PUBLIC_URL}/docs/unknown-topic`);
  expect(response?.status()).toBe(404);
});

test("⌘K and / open the docs search, and a search finds the page", async ({ page }) => {
  await openDocs(page, "/docs");
  const dialog = page.getByRole("dialog", { name: "Search documentation", exact: true });
  const input = dialog.getByRole("combobox", { name: "Search documentation" });
  await page.keyboard.press("ControlOrMeta+k");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  // "/" opens search only once focus is back on the page.
  await expect(page.getByRole("button", { name: "Search docs", exact: true })).toBeFocused();
  await page.keyboard.press("/");
  await expect(dialog).toBeVisible();
  await input.fill("webhook sign");
  const webhooks = dialog.getByRole("group", { name: "Webhooks and verification" });
  await expect(webhooks.getByRole("option").first()).toHaveAttribute(
    "href",
    "/docs/integrate/webhooks",
  );
  await input.fill("no_such_forwend_topic");
  await expect(dialog.getByRole("status")).toHaveText("No results for “no_such_forwend_topic”");
});

test("arrow keys and Enter open the chosen section", async ({ page }) => {
  await openDocs(page, "/docs/start/first-test-payment");
  const dialog = page.getByRole("dialog", { name: "Search documentation", exact: true });
  const input = dialog.getByRole("combobox");
  const active = dialog.locator('[role="option"][aria-selected="true"]');
  await page.getByRole("button", { name: "Search docs", exact: true }).click();
  await input.fill("idempotency_conflict");
  await expect(dialog.getByRole("status")).toHaveText(/results?$/);
  const count = await dialog.getByRole("option").count();
  const first = (await active.getAttribute("id")) ?? "";
  await expect(input).toHaveAttribute("aria-activedescendant", first);
  for (const key of ["ArrowDown", "ArrowUp"]) {
    await input.press(key);
    await expect(active).not.toHaveAttribute("id", first);
    for (let step = 1; step < count; step++) await input.press(key);
    await expect(active).toHaveAttribute("id", first);
  }
  const destination = (await active.getAttribute("href")) ?? "";
  expect(destination).toContain("#");
  await input.press("Enter");
  await expect(dialog).not.toBeVisible();
  await expect(page).toHaveURL(`${PUBLIC_URL}${destination}`);
  const heading = page.locator(`[id="${destination.split("#")[1]}"]`);
  await expect(heading).toBeInViewport();

  await openDocs(page, "/docs/start/first-test-payment");
  await page.keyboard.press("/");
  await input.fill("verify completion");
  await expect(active).toHaveAttribute("href", /^\/docs\/start\/first-test-payment#/);
  const section = (await active.getAttribute("href"))?.split("#")[1] ?? "";
  await input.press("Enter");
  await expect(page).toHaveURL(`${PUBLIC_URL}/docs/start/first-test-payment#${section}`);
});

test("documentation copy buttons copy plain source", async ({ browser }) => {
  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage();
  await page.goto(`${PUBLIC_URL}/docs/start/first-test-payment`);
  await page.getByRole("button", { name: "Copy code", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "Copied", exact: true })).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain("FORWEND_API_URL=");
  expect(text).not.toContain("Copy code");
  await context.close();
});

test("on a phone the docs navigation opens and takes the reader to a page", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(`${PUBLIC_URL}/docs`);
  const trigger = page.getByRole("button", { name: "Navigation", exact: true });
  await trigger.click();
  const drawer = page.getByRole("dialog", { name: "Documentation navigation" });
  await expect(drawer).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).not.toBeVisible();
  await trigger.click();
  await drawer.getByRole("link", { name: "Developer mode", exact: true }).click();
  await expect(page).toHaveURL(`${PUBLIC_URL}/docs/start/test-mode`);
  await expect(drawer).not.toBeVisible();
  await context.close();
});
