import { expect, test } from "@playwright/test";

test.describe("landing entry", () => {
  test("Create account opens sign-in", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("main").getByRole("link", { name: "Create account", exact: true }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
  });
});
