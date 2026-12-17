import { expect, type Locator, test } from "@playwright/test";
import { mockApi } from "./sample-api";
import { session } from "./session";

// The export's period is a kit date range picker. These two need no paging: the first of this month and today (UTC).
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const NOW = new Date();
const FIRST = isoDay(new Date(Date.UTC(NOW.getUTCFullYear(), NOW.getUTCMonth(), 1)));
const TODAY = isoDay(NOW);
const DAY_NAME = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" });

// One press with Escape leaves the end open; two presses make the period.
async function pickRange(dialog: Locator, from: string, to?: string) {
  const day = (iso: string) =>
    dialog
      .page()
      .getByRole("button", { name: DAY_NAME.format(new Date(`${iso}T00:00:00Z`)), exact: true });
  // A period left from the last export would make the first press its end.
  const clear = dialog.getByRole("button", { name: "Clear period" });
  if (await clear.isVisible()) await clear.click();
  await dialog.getByRole("button", { name: /^Period / }).click();
  await day(from).click();
  if (to) await day(to).click();
  else await dialog.page().keyboard.press("Escape");
}

// R-109. On mocked answers: nothing is saved on the shared account (D-85).
test("transactions show their type, take a label, and export the days chosen", async ({
  browser,
}) => {
  const context = await browser.newContext({ storageState: session });
  const page = await context.newPage();
  await mockApi(page);
  const labels: { url: string; body: unknown }[] = [];
  let readsAfterLabel = 0;
  page.on("request", (r) => {
    if (r.method() === "PUT" && r.url().endsWith("/label"))
      labels.push({ url: r.url(), body: r.postDataJSON() });
    if (r.method() === "GET" && /\/transactions\?/.test(r.url()) && labels.length > 0)
      readsAfterLabel++;
  });
  await page.goto("/app/transactions");
  // R-224: a send that paid its own gas shows the fee in its own column, to the last digit.
  await expect(page.getByRole("cell", { name: "0.003908 USDC" }).first()).toBeVisible({
    timeout: 30_000,
  });
  const main = page.getByRole("main");
  const table = main.getByRole("table");
  // Transfer 0 paid an invoice, 1 is money in that Forwend can't classify, 3 went out.
  await expect(table.getByRole("link", { name: /INV-\d{4}/ }).first()).toBeVisible();
  await expect(table.getByText("Sent", { exact: true }).first()).toBeVisible();
  await table.getByRole("combobox", { name: /^Type of [\d.,]+ USDC in from 0x01/ }).click();
  await page.getByRole("option", { name: "Income" }).click();
  await expect
    .poll(() => labels)
    .toEqual([
      {
        url: expect.stringMatching(/\/transactions\/84532\/0x019{62}\/0\/label$/),
        body: { label: "income" },
      },
    ]);
  await expect.poll(() => readsAfterLabel).toBeGreaterThan(0);

  await main.getByRole("button", { name: "Export", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Export transactions" });
  await pickRange(dialog, FIRST);
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download CSV" }).click();
  expect((await download).suggestedFilename()).toBe("forwend-transactions.csv");
  await expect(dialog).toBeHidden();

  // R-113
  // On a phone Export is in the top bar.
  await page.getByRole("banner").getByRole("button", { name: "Export", exact: true }).click();
  await pickRange(dialog, FIRST, TODAY);
  const statement = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download statement (PDF)" }).click();
  expect((await statement).suggestedFilename()).toBe(`forwend-statement-${FIRST}-to-${TODAY}.pdf`);
  await expect(dialog).toBeHidden();

  // R-111
  await main.getByRole("button", { name: "Export", exact: true }).click();
  const currency = dialog.getByRole("combobox", { name: "Records currency" });
  await expect(currency).toContainText("USD only");
  await currency.click();
  await page.getByRole("option", { name: "Euro (EUR)" }).click();
  await expect(currency).toContainText("EUR");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(
    table
      .getByRole("button", { name: /^€[\d,]+\.\d{2}, At the ECB rate of Oct 16, 2026$/ })
      .first(),
  ).toBeVisible();

  // R-113
  await page.route("**/statement.pdf?*", (route) =>
    route.fulfill({
      status: 404,
      json: { error: { code: "billing_details_not_found", message: "no billing details" } },
    }),
  );
  await main.getByRole("button", { name: "Export", exact: true }).click();
  await pickRange(dialog, FIRST, TODAY);
  await dialog.getByRole("button", { name: "Download statement (PDF)" }).click();
  await dialog.getByRole("link", { name: "Add billing details" }).click();
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page).toHaveURL("/app/transactions");
  await context.close();
});
