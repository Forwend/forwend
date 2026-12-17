import { expect, test } from "@playwright/test";

test("the nav toggle switches the theme and the choice survives a reload", async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: "light" });
  const page = await context.newPage();
  await page.goto("/");
  const nav = page.locator('[data-section="nav"]');
  await nav.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await context.close();
});

test("the phone menu works by keyboard and closes after a destination is chosen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const nav = page.locator('[data-section="nav"]');
  const toggle = nav.getByRole("button", { name: /^(Open|Close) menu$/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");

  await page.keyboard.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeFocused();
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await nav.getByRole("link", { name: "Roadmap", exact: true }).click();
  await expect(page).toHaveURL(/\/#roadmap$/);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#roadmap")).toBeInViewport();
});

test("the phone menu dismisses on an outside click", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const hero = page.locator('[data-section="hero"]');
  const toggle = page.getByRole("button", { name: /^(Open|Close) menu$/ });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const menu = page.getByRole("navigation", { name: "Mobile navigation" });
  await expect(menu.getByRole("link", { name: "Docs", exact: true })).toBeVisible();

  await hero.getByRole("heading", { level: 1 }).click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(menu).toHaveCount(0);
});
