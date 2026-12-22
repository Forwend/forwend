import { expect, test } from "@playwright/test";
import { mockApi } from "./sample-api";
import { session } from "./session";

test("a profile's receive address serves every EVM network, and a new profile gets its own wallet", async ({
  browser,
}) => {
  const context = await browser.newContext({ storageState: session });
  const page = await context.newPage();
  await page.goto("/app");
  const sidebar = page.locator("aside");

  // With no network enabled in this database, the card says so instead.
  const balance = page.getByRole("region", { name: "Total balance" });
  const inWallet = balance.getByRole("button", {
    name: /^Market value in USD/,
  });
  await expect(inWallet.or(balance.getByText("No networks are enabled yet."))).toBeVisible();

  // The test account has USDC on Base Sepolia and Arbitrum Sepolia.
  const sheet = page.getByRole("dialog", { name: "Receive" });
  const address = sheet.locator("p", { hasText: /^0x/ });
  const choose = async (network: string) => {
    await sheet
      .getByRole("region", { name: "Token" })
      .getByRole("button", { name: /^USDC/ })
      .click();
    await sheet
      .getByRole("region", { name: "Network" })
      .getByRole("button", { name: network })
      .click();
    await expect(address).toHaveText(/^0x([0-9a-f]{4}){10}$/);
    await expect(sheet.getByRole("note")).toContainText(`Send only USDC on ${network}.`);
  };
  const readAddress = async () => {
    await page.getByRole("banner").getByRole("button", { name: "Receive", exact: true }).click();
    await choose("Base Sepolia");
    const text = await address.textContent();
    // Back steps out, to the network, then the token.
    await sheet.getByRole("button", { name: "Back" }).click();
    await expect(sheet.getByRole("region", { name: "Network" })).toBeVisible();
    await sheet.getByRole("button", { name: "Back" }).click();
    await expect(sheet.getByRole("region", { name: "Token" })).toBeVisible();
    await choose("Arbitrum Sepolia");
    // One wallet address serves every EVM network.
    await expect(address).toHaveText(text ?? "");
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    return text;
  };
  if (await inWallet.isVisible()) {
    const personalWallet = await readAddress();

    // Made once for the test account, then reused: each profile gets a real Privy wallet.
    await sidebar.getByRole("button", { name: /^Switch profile/ }).click();
    const existing = page.getByRole("menuitemradio", { name: "E2E shop (Merchant)" });
    if (await existing.count()) {
      await existing.click();
    } else {
      await page.getByRole("menuitem", { name: "New profile" }).click();
      await page.getByRole("radio", { name: "Merchant" }).check({ force: true });
      await page.getByRole("textbox", { name: "Name (optional)" }).fill("E2E shop");
      await page.getByRole("button", { name: "Create profile" }).click();
      await expect(page).toHaveURL("/app");
    }
    await expect(
      sidebar.getByRole("button", { name: /^Switch profile: E2E shop Merchant/ }),
    ).toBeVisible();
    expect(await readAddress()).not.toBe(personalWallet);
  }

  await sidebar.getByRole("link", { name: "My assets" }).click();
  await expect(page).toHaveURL("/app/balances");
  // R-76: switching the profile goes back to the overview.
  await sidebar.getByRole("button", { name: /^Switch profile/ }).click();
  await page.getByRole("menuitemradio", { name: "Personal" }).click();
  await expect(page).toHaveURL("/app");
  await expect(sidebar.getByRole("button", { name: /^Switch profile: Personal/ })).toBeVisible();
  await context.close();
});

test("each pending part of the business balance shows its amount and opens Payments at its status", async ({
  browser,
}) => {
  const context = await browser.newContext({ storageState: session });
  const page = await context.newPage();
  await mockApi(page);
  // The innermost section holding the card's title: the card itself.
  const pending = page.locator("section:has(#on-its-way)").last();
  // USDC at exactly 1 USD, so each part reads its token amount (D-115).
  await page.route("**/api/v1/prices", (route) =>
    route.fulfill({
      json: {
        prices: [
          {
            chainId: 84532,
            token: "0x036cbd53842c5426634e7929541ec2318f3dcf7e",
            usd: "1",
          },
        ],
      },
    }),
  );
  await page.goto("/app");
  await expect(page.getByRole("main").getByText("18,420", { exact: false }).first()).toBeVisible();
  // Nothing pending: real zeros, with nothing to open.
  await expect(pending.getByText("0.00", { exact: true })).toHaveCount(1);
  await expect(pending.getByText("0.00 USD", { exact: true })).toHaveCount(3);
  await expect(pending.getByRole("link")).toHaveCount(0);

  await page.route("**/api/v1/profiles/*/balances", (route) =>
    route.fulfill({
      json: {
        tokens: [
          {
            chainId: 84532,
            token: "0x036cbd53842c5426634e7929541ec2318f3dcf7e",
            symbol: "USDC",
            decimals: 6,
            wallet: "18420350000",
            pending: "3500000",
            settling: "2000000",
            confirming: "1000000",
            partial: "500000",
            held: "890000",
          },
        ],
      },
    }),
  );
  await page.reload();
  await expect(pending.getByText("3.50", { exact: true })).toBeVisible();
  await expect(pending.getByRole("link", { name: /0\.89 USD on hold/ })).toHaveAttribute(
    "href",
    "/app/balances",
  );

  await expect(pending.getByRole("link", { name: "Confirming 1.00 USD" })).toHaveAttribute(
    "href",
    "/app/payments?state=confirming",
  );
  await expect(pending.getByRole("link", { name: "Partially paid 0.50 USD" })).toHaveAttribute(
    "href",
    "/app/payments?state=partially_paid",
  );
  const listed = page.waitForRequest(
    (r) =>
      /\/payments\?/.test(r.url()) &&
      new URL(r.url()).searchParams.get("settlementStatus") === "pending",
  );
  await pending.getByRole("link", { name: "Moving to wallet 2.00 USD" }).click();
  await expect(page).toHaveURL("/app/payments?settlementStatus=pending");
  await listed;
  const status = page.getByRole("button", { name: /^Status:/ });
  await expect(status).toHaveAccessibleName("Status: Moving to wallet");
  await status.click();
  await page.getByRole("menuitemradio", { name: "Paid", exact: true }).click();
  await expect(page).toHaveURL("/app/payments?state=paid");
  await status.click();
  await page.getByRole("menuitemradio", { name: "Moving to wallet" }).click();
  await expect(page).toHaveURL("/app/payments?settlementStatus=pending");
  // The money can reach the wallet before the list loads: the empty list still clears the filter.
  await page.getByRole("button", { name: "Clear filter and search" }).click();
  await expect(page).toHaveURL("/app/payments");
  // The report has no Status menu, so it must cover every payment.
  const reported = page.waitForRequest("**/payments/reconciliation*");
  await page.goto("/app/payments?view=reconciliation&settlementStatus=pending");
  expect(new URL((await reported).url()).searchParams.has("settlementStatus")).toBe(false);
  await context.close();
});

test("pending and held summaries open the exact token balances", async ({ browser }) => {
  const context = await browser.newContext({ storageState: session });
  const page = await context.newPage();
  await page.route("**/api/v1/profiles/*/balances", (route) =>
    route.fulfill({
      json: {
        tokens: [
          {
            chainId: 84532,
            token: "0x036cbd53842c5426634e7929541ec2318f3dcf7e",
            symbol: "USDC",
            decimals: 6,
            wallet: "250000",
            pending: "200000",
            held: "750000",
          },
          {
            chainId: 42431,
            token: "0x20c0000000000000000000006a37da5c996874be",
            symbol: "OUSD",
            decimals: 6,
            wallet: "26000000",
            pending: "0",
            held: "20000",
          },
        ],
      },
    }),
  );
  // Both tokens at exactly 1 USD, so the totals are the token amounts (D-115).
  await page.route("**/api/v1/prices", (route) =>
    route.fulfill({
      json: {
        prices: [
          ["84532", "0x036cbd53842c5426634e7929541ec2318f3dcf7e"],
          ["42431", "0x20c0000000000000000000006a37da5c996874be"],
        ].map(([chainId, token]) => ({ chainId: Number(chainId), token, usd: "1" })),
      },
    }),
  );
  await page.goto("/app");
  const balance = page.getByRole("region", { name: "Total balance" });
  await expect(balance.getByText("26.25", { exact: true })).toBeVisible();
  await expect(
    balance.getByRole("link", { name: "0.20 USD moving to your wallet" }),
  ).toHaveAttribute("href", "/app/balances");
  await balance.getByRole("link", { name: "0.77 USD on hold" }).click();
  await expect(page).toHaveURL("/app/balances");
  const usdc = page.getByRole("listitem").filter({ hasText: "USDC" });
  const ousd = page.getByRole("listitem").filter({ hasText: "OUSD" });
  await expect(usdc.getByText("0.20", { exact: true })).toBeVisible();
  await expect(usdc.getByText("0.75", { exact: true })).toBeVisible();
  await expect(ousd.getByText("0.02", { exact: true })).toBeVisible();
  await context.close();
});

test("a page that opens again shows the last balance while the new one is read, and says when that fails", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    storageState: session,
  });
  const page = await context.newPage();
  await page.clock.install();
  await mockApi(page);
  let wallet = "18420350000";
  let answer = Promise.resolve();
  let broken = false;
  await page.route("**/api/v1/profiles/*/balances", async (route) => {
    await answer;
    if (broken) {
      const error = { code: "internal", message: "broken" };
      return route.fulfill({ status: 500, json: { error } });
    }
    await route.fulfill({
      json: {
        tokens: [
          {
            chainId: 84532,
            token: "0x036cbd53842c5426634e7929541ec2318f3dcf7e",
            symbol: "USDC",
            decimals: 6,
            wallet,
            pending: "0",
            held: "0",
          },
        ],
      },
    });
  });
  const sidebar = page.locator("aside");
  const usdc = page.getByRole("main").getByRole("listitem").filter({ hasText: "USDC" });
  await page.goto("/app/balances");
  await expect(usdc.getByText("18,420.35", { exact: false }).first()).toBeVisible();
  await sidebar.getByRole("link", { name: "Payments" }).click();
  await expect(page).toHaveURL("/app/payments");
  await page.clock.fastForward(5 * 60_000);

  let release = () => {};
  answer = new Promise((resolve) => {
    release = resolve;
  });
  wallet = "20000000000";
  const asked = page.waitForRequest(/\/profiles\/[^/]+\/balances$/);
  await sidebar.getByRole("link", { name: "My assets" }).click();
  await asked;
  await expect(usdc.getByText("18,420.35", { exact: false }).first()).toBeVisible();
  release();
  await expect(usdc.getByText("20,000.00", { exact: false }).first()).toBeVisible();

  // A failed refresh keeps the last balance and says that it is not a new one.
  broken = true;
  await page.clock.fastForward(20_000);
  const stale = page.getByRole("main").getByRole("alert");
  await expect(stale).toBeVisible();
  await expect(usdc.getByText("20,000.00", { exact: false }).first()).toBeVisible();
  broken = false;
  await stale.getByRole("button", { name: "Try again" }).click();
  await expect(stale).toHaveCount(0);
  await context.close();
});
