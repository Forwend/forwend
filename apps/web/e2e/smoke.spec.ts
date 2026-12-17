import { expect, test } from "@playwright/test";

test("an unknown URL returns 404 with a way back home", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await page.getByRole("link", { name: "Back to Forwend" }).click();
  await expect(page).toHaveURL("/");
});

test("pages can't be framed by another site and carry the security headers", async ({
  request,
}) => {
  for (const path of ["/", "/sign-in", "/app", `/pay/${"1".repeat(64)}`]) {
    const headers = (await request.get(path)).headers();
    expect(headers["content-security-policy"], path).toContain("frame-ancestors 'none'");
    expect(headers["x-frame-options"], path).toBe("DENY");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
    expect(headers["x-powered-by"], path).toBeUndefined();
  }
});
