import { expect, test } from "@playwright/test";

// R-102: the API answers are mocked; the Go API test and the live suite cover the real ones.
const TOKEN = "cd".repeat(32);
const DEPOSIT = `0x${"9".repeat(64)}`;
// The deposit's pay link token (D-86).
const DEPOSIT_PAY = "8".repeat(64);

const payment = (position: number, title: string, amountUsd: string, more: object = {}) => ({
  position,
  title,
  amountUsd,
  dueDays: 14,
  onAccept: false,
  invoiceId: null,
  payToken: null,
  number: null,
  status: null,
  doneAt: null,
  deliveryLink: null,
  invoicedAt: null,
  paidAt: null,
  proposedAt: null,
  acceptedName: null,
  acceptedAt: null,
  ...more,
});
const quote = {
  title: "Brand identity",
  scope: "Logo, colors and a brand guide.\nTwo rounds of changes.",
  issuer: {
    name: "Alice Design GmbH",
    address: "Hauptstr. 1\n10115 Berlin",
    country: "DE",
    taxId: "DE123456789",
    email: "billing@alice.example",
  },
  payments: [
    payment(1, "Deposit", "600.00", { dueDays: 7, onAccept: true }),
    payment(2, "Final delivery", "1400.00"),
  ],
  totalUsd: "2000.00",
  acceptedName: null,
  acceptedAt: null,
  createdAt: "2026-10-18T10:00:00Z",
};
const accepted = {
  ...quote,
  acceptedName: "Jane Doe",
  acceptedAt: "2026-10-18T12:00:00Z",
  payments: [
    {
      ...quote.payments[0],
      invoiceId: DEPOSIT,
      payToken: DEPOSIT_PAY,
      number: 12,
      status: "open",
      invoicedAt: "2026-10-18T12:00:00Z",
    },
    quote.payments[1],
  ],
};

test.describe("job quote page", () => {
  test("shows the quote, accepts it with a typed name and email, then leads to the deposit", async ({
    page,
  }) => {
    const accepts: unknown[] = [];
    await page.route(`**/api/v1/jobs/${TOKEN}`, (route) => route.fulfill({ json: quote }));
    await page.route(`**/api/v1/jobs/${TOKEN}/accept`, async (route) => {
      accepts.push(route.request().postDataJSON());
      await page.route(`**/api/v1/jobs/${TOKEN}`, (r) => r.fulfill({ json: accepted }));
      return route.fulfill({ status: 204 });
    });
    await page.goto(`/w/${TOKEN}`);
    await expect(page.getByRole("region", { name: "Payments" })).toContainText("2,000.00 USD");

    await page.getByRole("button", { name: "Accept quote" }).click();
    await expect(page.getByRole("textbox", { name: "Your name" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(accepts).toHaveLength(0);
    await page.getByRole("textbox", { name: "Your name" }).fill("Jane Doe");
    await page.getByRole("textbox", { name: "Your email" }).fill("jane@bob.example");
    await page.getByRole("button", { name: "Accept quote" }).click();
    await expect(page.getByRole("status")).toContainText("Accepted by Jane Doe on");
    expect(accepts).toEqual([{ name: "Jane Doe", email: "jane@bob.example" }]);
    // R-104
    const record = page.getByRole("region", { name: "Record" });
    // Oldest first; each entry is the event, then its time.
    await expect(record.getByRole("listitem")).toHaveText([
      /Quote made/,
      /Accepted by Jane Doe/,
      /INV-0012 made for Deposit/,
    ]);
    await expect(page.getByRole("link", { name: "Pay the deposit" })).toHaveAttribute(
      "href",
      `/pay/${DEPOSIT_PAY}`,
    );
    await expect(page.getByRole("button", { name: "Accept quote" })).toHaveCount(0);
  });

  // R-267: a phone has its own card and accepts in a sheet.
  test("on a phone the client accepts in a sheet, then gets the deposit's pay link", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    const accepts: unknown[] = [];
    await page.route(`**/api/v1/jobs/${TOKEN}`, (route) => route.fulfill({ json: quote }));
    await page.route(`**/api/v1/jobs/${TOKEN}/accept`, async (route) => {
      accepts.push(route.request().postDataJSON());
      await page.route(`**/api/v1/jobs/${TOKEN}`, (r) => r.fulfill({ json: accepted }));
      return route.fulfill({ status: 204 });
    });
    await page.goto(`/w/${TOKEN}`);
    await page.getByRole("button", { name: "Accept quote" }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("textbox", { name: "Your name" }).fill("Jane Doe");
    await sheet.getByRole("textbox", { name: "Your email" }).fill("jane@bob.example");
    await sheet.getByRole("button", { name: "Accept quote" }).click();
    await expect(page.getByRole("link", { name: "Pay the deposit" })).toHaveAttribute(
      "href",
      `/pay/${DEPOSIT_PAY}`,
    );
    expect(accepts).toEqual([{ name: "Jane Doe", email: "jane@bob.example" }]);
    // Nothing is wider than the narrowest phone.
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });

  // R-106
  test("accepts a waiting change with the change's proposedAt, then shows it accepted", async ({
    page,
  }) => {
    const proposedAt = "2026-10-19T09:00:00.123456Z";
    const change = payment(3, "Extra page", "150.00", { dueDays: 7, proposedAt });
    const waiting = { ...accepted, payments: [...accepted.payments, change] };
    const done = {
      ...waiting,
      totalUsd: "2150.00",
      payments: [
        ...accepted.payments,
        { ...change, acceptedName: "Jane Doe", acceptedAt: "2026-10-19T10:00:00Z" },
      ],
    };
    const posts: unknown[] = [];
    let body: object = waiting;
    await page.route(`**/api/v1/jobs/${TOKEN}`, (route) => route.fulfill({ json: body }));
    await page.route(`**/api/v1/jobs/${TOKEN}/payments/3/accept`, async (route) => {
      posts.push(route.request().postDataJSON());
      body = done;
      return route.fulfill({ status: 204 });
    });
    await page.goto(`/w/${TOKEN}`);
    const payments = page.getByRole("region", { name: "Payments" });
    // The waiting change is not in the total until accepted.
    await expect(payments).toContainText("2,000.00 USD");
    const form = page.getByRole("form", { name: "Accept Extra page" });
    await form.getByRole("textbox", { name: "Your name" }).fill("Jane Doe");
    await form.getByRole("textbox", { name: "Your email" }).fill("jane@bob.example");
    await form.getByRole("button", { name: "Accept change" }).click();
    await expect(page.getByText(/^Change Accepted by Jane Doe on/)).toBeVisible();
    expect(posts).toEqual([{ name: "Jane Doe", email: "jane@bob.example", proposedAt }]);
    await expect(payments).toContainText("2,150.00 USD");
    await expect(page.getByRole("region", { name: "Record" })).toContainText(
      "Change proposed: Extra page, 150.00 USD",
    );
    await expect(page.getByRole("region", { name: "Record" })).toContainText(
      "Extra page accepted by Jane Doe",
    );
  });

  // R-106
  test("says when the change the client read was withdrawn", async ({ page }) => {
    const change = payment(3, "Extra page", "150.00", {
      dueDays: 7,
      proposedAt: "2026-10-19T09:00:00.123456Z",
    });
    let body: object = { ...accepted, payments: [...accepted.payments, change] };
    await page.route(`**/api/v1/jobs/${TOKEN}`, (route) => route.fulfill({ json: body }));
    await page.route(`**/api/v1/jobs/${TOKEN}/payments/3/accept`, (route) => {
      body = accepted;
      return route.fulfill({
        status: 404,
        json: { error: { code: "job_not_found", message: "job not found" } },
      });
    });
    await page.goto(`/w/${TOKEN}`);
    const form = page.getByRole("form", { name: "Accept Extra page" });
    await form.getByRole("textbox", { name: "Your name" }).fill("Jane Doe");
    await form.getByRole("textbox", { name: "Your email" }).fill("jane@bob.example");
    await form.getByRole("button", { name: "Accept change" }).click();
    const notice = page
      .getByText(/^This change was withdrawn or replaced\./)
      .filter({ visible: true });
    await expect(notice).toBeVisible();
    await expect(form).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Payments" })).not.toContainText("Extra page");
  });

  test("names a refused email and says when the link opens nothing", async ({ page }) => {
    await page.route(`**/api/v1/jobs/${TOKEN}`, (route) => route.fulfill({ json: quote }));
    await page.route(`**/api/v1/jobs/${TOKEN}/accept`, (route) =>
      route.fulfill({
        status: 422,
        json: {
          error: {
            code: "invalid_value",
            message: "invalid job request: email must be an email address like name@example.com",
          },
        },
      }),
    );
    await page.goto(`/w/${TOKEN}`);
    await page.getByRole("textbox", { name: "Your name" }).fill("Jane Doe");
    await page.getByRole("textbox", { name: "Your email" }).fill("jane@bob.example");
    await page.getByRole("button", { name: "Accept quote" }).click();
    const email = page.getByRole("textbox", { name: "Your email" });
    await expect(email).toHaveAttribute("aria-invalid", "true");

    const gone = "ef".repeat(32);
    await page.route(`**/api/v1/jobs/${gone}`, (route) =>
      route.fulfill({
        status: 404,
        json: { error: { code: "job_not_found", message: "job not found" } },
      }),
    );
    await page.goto(`/w/${gone}`);
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(/This quote isn't here/);
    expect((await page.goto("/w/not-a-token"))?.status()).toBe(404);
  });
});
