import { expect, test } from "@playwright/test";
import { PUBLIC_URL } from "./servers";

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

test("documentation search finds fields and returns focus after Escape", async ({ page }) => {
  await page.goto(`${PUBLIC_URL}/docs`);
  const trigger = page.getByRole("button", { name: "Search docs", exact: true });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Search documentation", exact: true });
  const input = dialog.getByRole("searchbox");
  await expect(input).toBeFocused();
  await input.fill("idempotency_conflict");
  await expect(dialog.getByRole("link").first()).toBeVisible();
  await input.press("ArrowDown");
  await expect(dialog.getByRole("link").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await input.fill("no_such_forwend_topic");
  await expect(dialog.getByText("No matching topics.", { exact: false })).toBeVisible();
  await input.fill("webhook signature");
  const destination = await dialog.getByRole("link").first().getAttribute("href");
  await dialog.getByRole("link").first().click();
  await expect(page).toHaveURL(`${PUBLIC_URL}${destination}`);
  await expect(dialog).not.toBeVisible();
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
  await expect(trigger).toBeFocused();
  await trigger.click();
  await drawer.getByRole("link", { name: "Developer mode", exact: true }).click();
  await expect(page).toHaveURL(`${PUBLIC_URL}/docs/start/test-mode`);
  await expect(drawer).not.toBeVisible();
  await context.close();
});
