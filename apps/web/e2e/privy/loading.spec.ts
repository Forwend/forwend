import { expect, test } from "@playwright/test";
import { mockApi } from "./sample-api";
import { session } from "./session";

test("when the server can't be reached, a strip says so until the server answers again", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    storageState: session,
  });
  const page = await context.newPage();
  await mockApi(page);
  let down = true;
  let failPayments = false;
  // The web server's own answer when its proxy can't reach the api: plain text, not the api's JSON.
  const unreachable = { status: 500, contentType: "text/plain", body: "Internal Server Error" };
  await page.route(/\/api\/v1\/profiles\/[^/]+\/stores$/, (route) =>
    down ? route.fulfill(unreachable) : route.fallback(),
  );
  await page.route(/\/api\/v1\/profiles\/[^/]+\/payments\?/, (route) =>
    down && failPayments ? route.fulfill(unreachable) : route.fallback(),
  );
  await page.goto("/app/payments");
  const strip = page.getByRole("alert").filter({ hasText: "Can't reach the server. Retrying…" });
  await expect(strip).toHaveCount(1);
  // The list's refresh fails too: still the one strip.
  failPayments = true;
  const refetch = page.waitForResponse((r) => r.url().includes("/payments?") && r.status() === 500);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await refetch;
  await expect(strip).toHaveCount(1);
  // Back: the strip retries every read, also the stores, which don't poll, and goes.
  down = false;
  await expect(strip).toHaveCount(0, { timeout: 20_000 });
  await context.close();
});
