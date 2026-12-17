import { expect, test } from "@playwright/test";

test.describe("landing entry", () => {
  test("Get started opens sign-in", async ({ page }) => {
    await page.goto("/");
    const hero = page.locator('[data-section="hero"]');
    await hero.getByRole("link", { name: "Get started", exact: true }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
  });
});
