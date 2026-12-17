import { expect, test } from "@playwright/test";

// R-96: the API answers are mocked; the Go API test covers the real ones.
const TOKEN = "ab".repeat(32);

test.describe("stop reminders page", () => {
  test("asks first, stops on the button and says for which invoice", async ({ page }) => {
    let posts = 0;
    await page.route(`**/api/v1/reminders/${TOKEN}/stop`, (route) => {
      posts++;
      return route.fulfill({ json: { number: 7, from: "Alice Design GmbH" } });
    });
    await page.goto(`/reminders/${TOKEN}`);
    const stop = page.getByRole("button", { name: "Stop reminders" });
    await expect(stop).toBeVisible();
    // Opening the link stops nothing: a mail scanner may open it.
    expect(posts).toBe(0);
    await stop.click();
    await expect(page.getByRole("status")).toHaveText(
      "You will get no more payment reminders for INV-0007 from Alice Design GmbH.",
    );
    expect(posts).toBe(1);
  });

  test("says when the link stops nothing", async ({ page }) => {
    await page.route(`**/api/v1/reminders/${TOKEN}/stop`, (route) =>
      route.fulfill({
        status: 404,
        json: { error: { code: "invoice_not_found", message: "invoice not found" } },
      }),
    );
    await page.goto(`/reminders/${TOKEN}`);
    await page.getByRole("button", { name: "Stop reminders" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      /does not stop any reminders/,
    );
    expect((await page.goto("/reminders/not-a-token"))?.status()).toBe(404);
  });
});
