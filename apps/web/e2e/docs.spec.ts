import { expect, test } from "@playwright/test";
import { blockingViolations } from "./axe";
import { PUBLIC_URL } from "./servers";
import { sidewaysScroll } from "./sideways";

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

test("⌘K and / open the docs search, and results come grouped by page", async ({ page }) => {
  await page.goto(`${PUBLIC_URL}/docs`);
  const trigger = page.getByRole("button", { name: "Search docs", exact: true });
  const dialog = page.getByRole("dialog", { name: "Search documentation", exact: true });
  const input = dialog.getByRole("combobox", { name: "Search documentation" });
  await page.keyboard.press("ControlOrMeta+k");
  await expect(input).toBeFocused();
  await expect(dialog.getByRole("group", { name: "Suggested" }).getByRole("option")).toHaveCount(4);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await page.keyboard.press("/");
  await expect(input).toBeFocused();
  await input.fill("webhook sign");
  await expect(dialog.getByRole("status")).toHaveText(/^\d+ results?$/);
  const webhooks = dialog.getByRole("group", { name: "Webhooks and verification" });
  await expect(webhooks).toHaveCount(1);
  await expect(webhooks.getByRole("option").first()).toHaveAttribute(
    "href",
    "/docs/integrate/webhooks",
  );
  await expect(webhooks.locator("mark").first()).toBeVisible();
  const labels = await dialog
    .getByRole("group")
    .evaluateAll((groups) => groups.map((group) => group.getAttribute("aria-label")));
  expect(new Set(labels).size).toBe(labels.length);
  await input.fill("no_such_forwend_topic");
  await expect(dialog.getByRole("status")).toHaveText("No results for “no_such_forwend_topic”");
  await expect(dialog.getByRole("paragraph").first()).toHaveText(
    "No results for “no_such_forwend_topic”",
  );
  await expect(dialog.getByRole("group", { name: "Suggested" })).toBeVisible();
  await page.goto(`${PUBLIC_URL}/terms`);
  await expect(page.getByRole("button", { name: "Search docs" })).toHaveCount(0);
});

test("arrow keys and Enter open the chosen section and focus its heading", async ({ page }) => {
  await page.goto(`${PUBLIC_URL}/docs/start/first-test-payment`);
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
  await expect(heading.getByRole("link")).toBeFocused();
  await expect(heading).toBeInViewport();

  await page.goto(`${PUBLIC_URL}/docs/start/first-test-payment`);
  await page.keyboard.press("/");
  await input.fill("verify completion");
  await expect(active).toHaveAttribute("href", /^\/docs\/start\/first-test-payment#/);
  const section = (await active.getAttribute("href"))?.split("#")[1] ?? "";
  await input.press("Enter");
  await expect(page).toHaveURL(`${PUBLIC_URL}/docs/start/first-test-payment#${section}`);
  await expect(page.locator(`[id="${section}"]`).getByRole("link")).toBeFocused();
});

for (const colorScheme of ["light", "dark"] as const) {
  for (const width of [390, 1440]) {
    test(`the open docs search has no serious axe violations and fits at ${width}px in ${colorScheme}`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        colorScheme,
        reducedMotion: "reduce",
        viewport: { width, height: 844 },
      });
      const page = await context.newPage();
      await page.goto(`${PUBLIC_URL}/docs/start/first-test-payment`);
      await page.getByRole("button", { name: "Search docs", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Search documentation", exact: true });
      await expect(dialog).toBeVisible();
      if (width < 640) {
        const box = await dialog.boundingBox();
        expect(box?.width).toBe(width);
        await expect(dialog.getByRole("button", { name: "Cancel" })).toBeVisible();
      }
      for (const query of ["", "webhook sign", "zzqx"]) {
        await dialog.getByRole("combobox").fill(query);
        expect(await blockingViolations(page)).toEqual([]);
        expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
      }
      await context.close();
    });
  }
}

test("documentation stays public and articles render without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${PUBLIC_URL}/docs/api/checkout-sessions`);
  await expect(
    page.getByRole("heading", { name: "Create a checkout session", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("table").first()).toBeVisible();
  await expect(page.getByText("invoices.write", { exact: true }).first()).toBeVisible();
  await context.close();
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

for (const colorScheme of ["light", "dark"] as const) {
  test(`docs home, guide and API have no serious or critical axe violations in ${colorScheme}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ colorScheme, reducedMotion: "reduce" });
    const page = await context.newPage();
    for (const route of [
      "/docs",
      "/docs/start/first-test-payment",
      "/docs/api/checkout-sessions",
    ]) {
      await page.goto(`${PUBLIC_URL}${route}`);
      await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
      expect(await blockingViolations(page)).toEqual([]);
    }
    await context.close();
  });
}

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`documentation and wide examples fit at ${width}px`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 844 } });
    const page = await context.newPage();
    for (const route of [
      "/docs",
      "/docs/start/first-test-payment",
      "/docs/api/checkout-sessions",
    ]) {
      await page.goto(`${PUBLIC_URL}${route}`);
      expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    }
    if (width < 960) {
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
    }
    await context.close();
  });
}

test("the docs page does not shift when its fonts arrive late", async ({ page }) => {
  await page.route(/\/_next\/static\/media\/.*\.woff2$/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.fallback();
  });
  await page.addInitScript(() => {
    const w = window as unknown as { shift: number };
    w.shift = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        w.shift += (entry as unknown as { value: number }).value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${PUBLIC_URL}/docs`);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { shift: number }).shift)).toBeLessThan(
    0.01,
  );
});
