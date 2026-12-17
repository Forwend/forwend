import { expect, type Page, test } from "@playwright/test";
import { session } from "./session";

// R-71. Returns false when this database has no enabled network.
async function openRequest(page: Page) {
  await page
    .getByRole("region", { name: "Total balance" })
    .getByRole("button", { name: "Request", exact: true })
    .click();
  await expect(page).toHaveURL("/app/invoices/new");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const sheet = page.getByRole("main");
  const noNetworks = sheet.getByText("No networks are enabled yet");
  await expect(noNetworks.or(sheet.getByRole("button", { name: "Continue" }))).toBeVisible();
  if (await noNetworks.isVisible()) return false;
  // One token and network, when there is more than one to choose from; other networks may be on locally.
  if (await sheet.getByRole("radio", { name: "One token" }).count())
    await sheet.getByText("One token", { exact: true }).click();
  await sheet.getByRole("combobox", { name: "Network and token" }).click();
  await page.getByRole("option", { name: "USDC on Base Sepolia" }).click();
  return true;
}

async function createRequest(page: Page) {
  await page.getByRole("main").getByRole("button", { name: "Continue" }).click();
  const created = page.waitForResponse(
    (r) => /\/api\/v1\/profiles\/[^/]+\/invoices$/.test(r.url()) && r.request().method() === "POST",
  );
  await page.getByRole("main").getByRole("button", { name: "Create request" }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  const { invoiceId, payToken, number, expiresAt } = (await response.json()) as {
    invoiceId: string;
    payToken: string;
    number: number;
    expiresAt: string;
  };
  await expect(page).toHaveURL(`/app/invoices/${invoiceId}`);
  return { invoiceId, payToken, expiresAt, number: `INV-${String(number).padStart(4, "0")}` };
}

test("a personal profile requests money, sends the pay link and the payer sees who asks (R-49)", async ({
  browser,
}) => {
  const context = await browser.newContext({
    storageState: session,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  await page.goto("/app");
  const sidebar = page.locator("aside");
  await expect(sidebar.getByRole("button", { name: /^Switch profile: Personal/ })).toBeVisible();

  if (await openRequest(page)) {
    const sheet = page.getByRole("main");
    const next = sheet.getByRole("button", { name: "Continue" });
    await sheet.getByRole("textbox", { name: "Amount" }).fill("3.25");
    await next.click();
    const name = sheet.getByRole("textbox", { name: "Your name (shown to the payer)" });
    await name.fill("");
    await next.click();
    await expect(
      sheet.getByRole("alert").filter({ hasText: "Enter the name the payer will see." }),
    ).toBeVisible();
    await name.fill("E2E Requester");
    const note = `E2E lunch ${Date.now()}`;
    await sheet.getByRole("textbox", { name: "Note to the payer (optional)" }).fill(note);
    // R-58
    await sheet.getByText("Custom", { exact: true }).click();
    await sheet.getByRole("button", { name: /^Closes on/ }).click();
    await page.keyboard.press("Enter"); // today
    const time = sheet.getByLabel("At", { exact: true });
    await time.fill("00:00");
    // Create checks every step again and opens the one with the first error.
    await next.click();
    await sheet.getByRole("button", { name: "Create request" }).click();
    await expect(
      sheet.getByRole("alert").filter({ hasText: "from 15 minutes to 365 days" }),
    ).toBeVisible();
    await sheet.getByRole("button", { name: /^Closes on/ }).click();
    await page.keyboard.press("ArrowRight"); // tomorrow
    await page.keyboard.press("Enter");
    await time.fill("17:00");
    const request = await createRequest(page);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(17, 0, 0, 0);
    // The API takes seconds from now, so the close lands within a minute of the time picked.
    expect(Math.abs(Date.parse(request.expiresAt) - tomorrow.getTime())).toBeLessThan(60_000);

    await expect(page.getByRole("main")).toContainText("3.25");
    const link = `http://localhost:3000/pay/${request.payToken}`;
    await page.getByRole("main").getByRole("button", { name: "Copy link" }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(link);

    await sidebar.getByRole("link", { name: "Requests", exact: true }).click();
    // The request's row shows its note.
    await expect(
      page.getByRole("main").locator("tbody tr").filter({ hasText: request.number }),
    ).toContainText(note);

    const payer = await browser.newContext();
    const pay = await payer.newPage();
    await pay.goto(`/pay/${request.payToken}`);
    await expect(pay.getByRole("heading", { level: 1, name: "E2E Requester" })).toBeVisible();
    await expect(pay.locator("[data-money]")).toHaveText("3.25 USDC");
    await expect(pay.getByText(`Request ${request.number}`)).toBeVisible();
    await payer.close();
  }
  await context.close();
});
