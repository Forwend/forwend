import { expect, type Page, test } from "@playwright/test";
import { session } from "./session";

// Made once for the test account, with billing details, then reused.
// `open` shows the profile choices: the sidebar menu on desktop, the sheet on phones.
async function chooseFreelancer(page: Page, open: () => Promise<void>) {
  await open();
  const existing = page
    .getByRole("menuitemradio", { name: "E2E studio (Freelancer)" })
    .or(page.getByRole("dialog", { name: "Profiles" }).getByRole("button", { name: /E2E studio/ }));
  const add = page
    .getByRole("menuitem", { name: "New profile" })
    .or(page.getByRole("dialog", { name: "Profiles" }).getByRole("link", { name: "New profile" }));
  await expect(add).toBeVisible();
  if (await existing.count()) return existing.click();
  await add.click();
  await page.getByRole("radio", { name: "Freelancer" }).check({ force: true });
  await page.getByRole("textbox", { name: "Name (optional)" }).fill("E2E studio");
  await page.getByRole("button", { name: "Create profile" }).click();
  await expect(page).toHaveURL("/app");
}

// From the Jobs list, not a page load: that reads the shell's data again against the suite's one API limit.
// R-92: the shared profile saves its billing details once, first.
async function openNewJob(page: Page) {
  await page.getByRole("main").getByRole("link", { name: "New job" }).first().click();
  const form = page.getByRole("button", { name: "Create job" });
  const billing = page.getByRole("main").getByRole("link", { name: "Add billing details" });
  await expect(form.or(billing)).toBeVisible();
  if (await billing.isVisible()) {
    await billing.click();
    await page.getByRole("textbox", { name: "Name or business name" }).fill("E2E studio Ltd");
    await page.getByRole("textbox", { name: "Address" }).fill("1 Test Street, Berlin");
    await page.getByRole("button", { name: /^Country/ }).click();
    await page.getByRole("combobox", { name: /Country/ }).fill("germ");
    await page.keyboard.press("Enter");
    await page.getByRole("textbox", { name: "Contact email" }).fill("billing@e2e.example");
    await page.getByRole("button", { name: "Save details" }).click();
    await expect(page).toHaveURL("/app/jobs/new");
  }
  await expect(form).toBeVisible();
}

// R-101. Deleted at the end, so no run leaves a job toward the profile's 1000 (D-85).
test("a freelancer writes a quote, opens the job with the client's link, and deletes it", async ({
  browser,
}) => {
  const context = await browser.newContext({
    storageState: session,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  await page.goto("/app/jobs");
  const sidebar = page.locator("aside");
  await chooseFreelancer(page, () =>
    sidebar.getByRole("button", { name: /^Switch profile/ }).click(),
  );
  await expect(
    sidebar.getByRole("button", { name: /^Switch profile: E2E studio Freelancer/ }),
  ).toBeVisible();
  await sidebar.getByRole("link", { name: "Jobs" }).click();

  await openNewJob(page);
  const title = `E2E job ${Date.now()}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);
  await page.getByRole("textbox", { name: "Scope (optional)" }).fill("A logo in three ideas.");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("E2E client");
  // Resend's test inbox, so an email from a test never reaches a real person.
  await page.getByRole("textbox", { name: "Billing email" }).fill("delivered@resend.dev");
  await page.getByRole("textbox", { name: "Amount in USD of payment 1" }).fill("300");
  await page.getByRole("textbox", { name: "Amount in USD of payment 2" }).fill("700.5");
  await expect(
    page.getByRole("group", { name: "Payments" }).getByText("1,000.50 USD", { exact: true }),
  ).toBeVisible();
  const created = page.waitForResponse(
    (r) => /\/api\/v1\/profiles\/[^/]+\/jobs$/.test(r.url()) && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Create job" }).click();
  expect((await created).status()).toBe(201);
  await expect(page).toHaveURL(/\/app\/jobs\/[0-9a-f-]{36}$/);

  const payments = page.getByRole("region", { name: "Payments" });
  await expect(payments.getByText("Not invoiced yet")).toHaveCount(2);
  await expect(payments).toContainText("1,000.50 USD");
  const link = page.getByRole("region", { name: "Client's link" });
  await expect(link).toContainText("Waiting for E2E client to accept.");
  await link.getByRole("button", { name: "Copy link" }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toMatch(/^http:\/\/localhost:3000\/w\/[0-9a-f]{64}$/);
  const quoteLink = await page.evaluate(() => navigator.clipboard.readText());
  // R-102. No real accept here: it opens a deposit for 60 days and a job that can't be deleted (D-85).
  const client = await browser.newContext();
  const quote = await client.newPage();
  await quote.goto(quoteLink);
  await expect(quote.getByRole("region", { name: "Payments" })).toContainText("1,000.50 USD");
  await expect(quote.getByRole("button", { name: "Accept quote" })).toBeVisible();
  await client.close();
  await expect(page.getByRole("region", { name: "Billed to" })).toContainText(
    "delivered@resend.dev",
  );

  await sidebar.getByRole("link", { name: "Jobs" }).click();
  await page.getByRole("main").getByRole("searchbox", { name: "Search jobs" }).fill(title);
  const row = page.getByRole("row").filter({ hasText: title });
  await expect(row).toContainText("E2E client");
  await expect(row).toContainText("1,000.50 USD");
  await expect(row).toContainText("Waiting for acceptance");

  // R-103. Mocked as accepted: a real acceptance opens a deposit for 60 days and a job that can't be deleted (D-85).
  const read = /\/api\/v1\/profiles\/[^/]+\/jobs\/[0-9a-f-]{36}$/;
  let changeWaits = true;
  await page.route(read, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({
      response,
      json: {
        ...body,
        acceptedName: "Jane Doe",
        acceptedEmail: "jane@client.example",
        acceptedAt: new Date().toISOString(),
        payments: [
          {
            ...body.payments[0],
            invoiceId: `0x${"9".repeat(64)}`,
            number: 9001,
            status: "open",
            invoicedAt: new Date().toISOString(),
          },
          body.payments[1],
          // R-106: a scope change waiting for the client, until the step below takes it away.
          ...(changeWaits
            ? [
                {
                  ...body.payments[1],
                  position: 3,
                  title: "Extra page",
                  amountUsd: "150.00",
                  proposedAt: new Date().toISOString(),
                },
              ]
            : []),
        ],
      },
    });
  });
  await row.getByRole("link", { name: title }).click();
  // The page shows the job it read before; it reads it again when the window gets focus, unless a read is under way.
  const readsAgain = (text: string) =>
    expect(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await expect(link).toContainText(text, { timeout: 1000 });
    }).toPass();
  await readsAgain("Accepted by Jane Doe");
  await expect(payments).toContainText("Change Waiting for the client to accept.");
  await expect(payments).toContainText("1,000.50 USD");
  await expect(payments.getByRole("button", { name: "Withdraw" })).toBeVisible();
  await expect(payments.getByRole("button", { name: "Mark done" })).toHaveCount(0);
  await expect(payments.getByRole("button", { name: "Propose a change" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Record" })).toContainText(
    "Change proposed: Extra page, 150.00 USD",
  );
  // The dialog is checked, not sent: the job isn't really accepted.
  changeWaits = false;
  const proposeButton = payments.getByRole("button", { name: "Propose a change" });
  await expect(async () => {
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(proposeButton).toBeVisible({ timeout: 1000 });
  }).toPass();
  await proposeButton.click();
  const propose = page.getByRole("dialog", { name: "Propose a change" });
  await expect(propose.getByRole("textbox", { name: "What the change is for" })).toBeVisible();
  await propose.getByRole("button", { name: "Cancel" }).click();
  await expect(propose).toBeHidden();
  await payments.getByRole("button", { name: "Mark done" }).click();
  const markDone = page.getByRole("dialog", { name: "Mark Final payment done?" });
  await expect(markDone).toContainText("emailed to delivered@resend.dev");
  await markDone.getByRole("button", { name: "Not yet" }).click();
  await expect(markDone).toBeHidden();
  await page.unroute(read);
  await readsAgain("Waiting for E2E client to accept.");
  await page.goBack();

  await row.getByRole("link", { name: title }).click();
  await page.getByRole("main").getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Delete job" }).click();
  const dialog = page.getByRole("dialog", { name: `Delete ${title}?` });
  await dialog.getByRole("button", { name: "Delete job" }).click();
  await expect(page).toHaveURL("/app/jobs");
  await expect(page.getByText(`${title} deleted`)).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: title })).toHaveCount(0);
  await context.close();
});
