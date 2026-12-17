import { expect, test } from "@playwright/test";

test.describe("landing entry", () => {
  test("opens sign-in without collecting an email on the landing page", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator('input[type="email"]')).toHaveCount(0);

    for (const name of ["Sign in", "Create account"]) {
      for (const link of await page.getByRole("link", { name, exact: true }).all()) {
        await expect(link).toHaveAttribute("href", "/sign-in");
      }
    }
    await page.getByRole("main").getByRole("link", { name: "Create account", exact: true }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
});
