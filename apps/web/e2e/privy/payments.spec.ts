import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { activityItem, hash, mockApi, sampleInvoice, sampleTransfer } from "./sample-api";
import { session } from "./session";

const PROFILE = "22222222-2222-2222-2222-222222222222";

/** Picks an option of a list's select menu (Status, Source, Store). */
async function pick(page: Page, menu: string, option: string) {
  await page
    .getByRole("main")
    .getByRole("button", { name: new RegExp(`^${menu}: `) })
    .click();
  await page.getByRole("menuitemradio", { name: option, exact: true }).click();
}
const STORE = "66666666-6666-4666-8666-666666666666";
const OTHER = "77777777-7777-4777-8777-777777777777";
const TOKEN = "0x036cbd53842c5426634e7929541ec2318f3dcf7e";
const AT = "2026-10-27T06:00:00Z";
const ASSET = { chainId: 84532, token: TOKEN, symbol: "USDC", decimals: 6 };
const amounts = { payable: "2000000", held: "500000", settled: "0", refunded: "0" };
const payment = {
  chainId: ASSET.chainId,
  symbol: ASSET.symbol,
  decimals: ASSET.decimals,
  paymentId: hash("a"),
  optionId: hash("a"),
  optionLocked: true,
  optionCount: 1,
  source: "checkout",
  documentKind: "none",
  number: null,
  storeId: STORE,
  storeName: "Sample shop",
  linkId: null,
  livemode: false,
  title: "Coffee order 42",
  reference: "order-42",
  customerName: "Mara Ilić",
  customerEmail: "mara@example.com",
  amount: "2000000",
  paymentStatus: "paid",
  settlementStatus: "pending",
  confirming: false,
  closed: false,
  createdAt: AT,
  closesAt: "2026-10-28T06:00:00Z",
  hostedUrl: `http://localhost:3000/pay/${"d".repeat(64)}`,
  payToken: "d".repeat(64),
  amounts,
  receipts: [
    {
      chainId: ASSET.chainId,
      symbol: ASSET.symbol,
      decimals: ASSET.decimals,
      optionId: hash("a"),
      received: "2500000",
      pending: "0",
      held: "500000",
    },
  ],
};
const other = {
  ...payment,
  paymentId: hash("b"),
  optionId: hash("b"),
  storeId: OTHER,
  storeName: "Other shop",
  title: "Other shop purchase",
  reference: "other-43",
};
const held = {
  amount: "500000",
  asset: { symbol: ASSET.symbol, decimals: ASSET.decimals },
  code: "held_funds",
  action: "review_funds",
  optionId: payment.optionId,
  endpointId: null,
  eventId: null,
  reason: "overpaid",
};
const detail = {
  ...payment,
  customer: { name: "Mara Ilić", email: "mara@example.com" },
  metadata: { order: "42" },
  problems: [held],
  options: [
    {
      ...ASSET,
      optionId: payment.optionId,
      amount: payment.amount,
      networkFee: "0",
      platformFee: "0",
      feesPaidBy: "owner",
      settlementStatus: "pending",
      amounts,
      settlement: {
        status: "pending",
        wait: null,
        signedAt: null,
        txHash: null,
      },
      deposits: [
        {
          txHash: hash("c"),
          logIndex: 0,
          amount: "2500000",
          blockTime: AT,
          status: "confirmed",
          late: false,
          paid: "2000000",
          blocksLeft: 0,
          blocksTotal: 12,
          secondsLeft: 0,
        },
      ],
      returns: [],
    },
  ],
};
const movements = {
  snapshotAt: AT,
  nextCursor: null,
  items: [
    {
      id: "ledger:1",
      state: "booked",
      recordedAt: AT,
      paymentId: payment.paymentId,
      optionId: payment.optionId,
      kind: "deposit",
      ...ASSET,
      sourceAmount: "2500000",
      receiverDelta: "2500000",
      payableDelta: "2000000",
      heldDelta: "500000",
      txHash: hash("c"),
      blockNumber: 90,
      blockHash: hash("e"),
      logIndex: 0,
      transferLogIndex: 0,
      verified: true,
      reconciliationError: null,
    },
  ],
};
const report = {
  snapshotAt: AT,
  from: "1970-01-01T00:00:00Z",
  to: "9999-01-01T00:00:00Z",
  assets: [
    {
      ...ASSET,
      storeId: STORE,
      storeName: "Sample shop",
      livemode: false,
      opening: { receiver: "0", payable: "0", held: "0" },
      changes: { receiver: "2500000", payable: "2000000", held: "500000" },
      closing: { receiver: "2500000", payable: "2000000", held: "500000" },
      settled: "0",
      refunded: "0",
      checkpointBalance: "2500000",
      checkpointDifference: "0",
      receiverCount: 1,
      verifiedReceivers: 1,
      unreconciledReceivers: 0,
      pendingDeposits: 0,
      unbookedDeposits: 0,
      unprovedDeposits: 0,
      unbookedOutflows: 0,
      otherAssetMovements: 0,
      policyExceptions: 0,
      bookedMovements: 1,
      minVerifiedBlock: 100,
      maxVerifiedBlock: 100,
      chainFinalizedBlock: 100,
      scanCurrent: true,
    },
  ],
};
async function mockPayments(page: Page) {
  await mockApi(page);
  const requested: URL[] = [];
  await page.route(`/api/v1/profiles/${PROFILE}/**`, (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.split(`/profiles/${PROFILE}/`)[1];
    if (path === "stores")
      return route.fulfill({
        json: {
          stores: [
            { storeId: STORE, name: "Sample shop" },
            { storeId: OTHER, name: "Other shop" },
          ].map((store) => ({
            ...store,
            defaultExpiresIn: 3600,
            allowedOrigins: [],
            brandColor: null,
            logoAt: null,
            tokensOff: [],
            updatedAt: AT,
          })),
        },
      });
    if (path?.startsWith("payments")) requested.push(url);
    if (path === "payments")
      return route.fulfill({
        json: {
          items: [payment, other].filter(
            (item) =>
              !url.searchParams.get("storeId") || item.storeId === url.searchParams.get("storeId"),
          ),
          nextCursor: null,
        },
      });
    if (path === "payments/attention")
      return route.fulfill({
        json: {
          items: [{ ...payment, problems: [held] }],
          nextCursor: null,
          webhooks: [],
          webhooksTruncated: false,
        },
      });
    if (path === "payments/reconciliation") return route.fulfill({ json: report });
    if (path === `payments/${payment.paymentId}`)
      return route.fulfill({
        json: {
          ...detail,
          optionCount: 300,
          options:
            url.searchParams.get("view") === "summary"
              ? detail.options
              : [
                  ...detail.options,
                  ...Array.from({ length: 299 }, (_, index) => ({
                    ...detail.options[0],
                    optionId: `0x${(index + 1).toString(16).padStart(64, "0")}`,
                    symbol: `TOKEN${index + 1}`,
                    deposits: [],
                    amounts: { ...amounts, payable: "0", held: "0" },
                    settlement: null,
                  })),
                ],
        },
      });
    if (path === `payments/${payment.paymentId}/movements`)
      return route.fulfill({ json: movements });
    if (path === "payments.csv" || path?.endsWith("/movements.csv"))
      return route.fulfill({
        contentType: "text/csv",
        body: `Payment ID,Receiver delta (base units)\r\n${payment.paymentId},2500000\r\n`,
      });
    return route.fallback();
  });
  return requested;
}

test("merchant separates payment, held funds, delivery and store records", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    storageState: session,
  });
  const page = await context.newPage();
  const requests = await mockPayments(page);
  await page.goto("/app/payments");
  const main = page.getByRole("main");
  await expect(main.getByRole("link", { name: payment.reference, exact: true })).toBeVisible();
  await pick(page, "Status", "Confirming");
  await expect
    .poll(() => requests.some((url) => url.searchParams.get("state") === "confirming"))
    .toBe(true);
  await pick(page, "Status", "All");
  await pick(page, "Store", "Other shop");
  await expect(main.getByRole("link", { name: other.reference, exact: true })).toBeVisible();
  await expect(main.getByRole("link", { name: payment.reference, exact: true })).toHaveCount(0);
  expect(requests.some((url) => url.searchParams.get("storeId") === OTHER)).toBe(true);
  await pick(page, "Store", "All");
  const attention = main.getByRole("radio", { name: "Issues", exact: true });
  await attention.click();
  await expect(attention).toBeChecked();
  await expect(page).toHaveURL(/view=attention/);
  await expect(main.getByRole("link", { name: payment.reference, exact: true })).toBeVisible();
  // D-118: the list names why the money is held and that support returns it, not the owner.
  await expect(
    main.getByText("Money held for the customer: over the amount", { exact: true }),
  ).toBeVisible();
  await expect(
    main.getByTitle(
      "0.50 USDC over the amount is held for the customer, and Forwend support handles any return.",
    ),
  ).toBeVisible();
  await main.getByRole("link", { name: payment.reference, exact: true }).click();
  await expect(main.getByRole("heading", { name: payment.reference, exact: true })).toBeVisible();
  // Paid with 0.50 held for the payer reads Overpaid (D-114); the held part is never the merchant's.
  await expect(main.getByText("Overpaid", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(main.getByRole("link", { name: /Basescan/ })).toHaveAttribute(
    "href",
    `https://sepolia.basescan.org/tx/${hash("c")}`,
  );
  await expect(main.getByText("0.50", { exact: false }).first()).toBeVisible();

  await main.getByRole("button", { name: "Export", exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download CSV", exact: true }).click();
  const download = await downloading;
  const downloadedPath = await download.path();
  if (!downloadedPath) throw new Error("Download file missing");
  expect(await readFile(downloadedPath, "utf8")).toContain("2500000");
  await context.close();
});

test("the balance report is a sum that adds up, and says what is in the way", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    storageState: session,
  });
  const page = await context.newPage();
  await mockPayments(page);
  // 10 at the start + 100 received - 1 fees - 4 returned - 20 not sent yet - 5 held = 80 sent.
  const shop = {
    ...report.assets[0],
    opening: { receiver: "10000000", payable: "10000000", held: "0" },
    changes: { receiver: "15000000", payable: "10000000", held: "5000000" },
    closing: { receiver: "25000000", payable: "20000000", held: "5000000" },
    settled: "80000000",
    fees: "1000000",
    refunded: "4000000",
  };
  let assets: object[] = [{ ...shop, scanCurrent: false }];
  await page.route("**/payments/reconciliation?*", (route) =>
    route.fulfill({ json: { ...report, assets } }),
  );
  const main = page.getByRole("main");
  const refresh = () => page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const line = (term: string) =>
    main
      .locator("dl > div")
      .filter({ has: page.getByText(term, { exact: true }) })
      .locator("dd");

  // A search left in the URL by All payments never narrows what the report answers for.
  const asked = page.waitForRequest("**/payments/reconciliation*");
  await page.goto("/app/payments?view=reconciliation&q=bob");
  expect(new URL((await asked).url()).searchParams.get("q")).toBeNull();
  await expect(main.getByText("Base Sepolia is delayed", { exact: true })).toBeVisible();
  for (const [term, amount] of [
    ["At the start", "10.00 USDC"],
    ["Received", "100.00 USDC"],
    ["Fees", "− 1.00 USDC"],
    ["Returned to customers", "− 4.00 USDC"],
    ["Not sent yet", "− 20.00 USDC"],
    ["Held for customers", "− 5.00 USDC"],
    ["Sent to your wallet", "80.00 USDC"],
  ] as const)
    await expect(line(term)).toHaveText(amount);

  assets = [shop];
  await refresh();
  await expect(main.getByText("Base Sepolia is delayed", { exact: true })).toBeHidden();
  await expect(main.getByText("Up to date", { exact: true })).toBeAttached();
  await expect(line("Sent to your wallet")).toHaveText("80.00 USDC");

  const none = { receiver: "0", payable: "0", held: "0" };
  const zero = {
    opening: none,
    changes: none,
    closing: none,
    settled: "0",
    fees: "0",
    refunded: "0",
  };
  // A token with no money gets no row, but its delayed network may hold money nobody read yet.
  assets = [shop, { ...shop, ...zero, chainId: 8453, scanCurrent: false }];
  await refresh();
  await expect(main.getByText("Base is delayed", { exact: true })).toBeVisible();
  await expect(main.getByText("Up to date", { exact: true })).toHaveCount(0);
  await expect(main.getByRole("table")).toHaveCount(0);

  // Money at an address with no booked transfer: every amount is zero, and the token still shows.
  assets = [{ ...shop, ...zero, unreconciledReceivers: 1, unprovedDeposits: 1 }];
  await refresh();
  await expect(
    main.getByText("Some transfers are still being checked", { exact: true }),
  ).toBeVisible();
  await expect(main.getByText("1 payment address still being checked.")).toBeVisible();

  // Cut amounts would read 100.00 - 0.5123 - 99.48 = 0.00.
  assets = [{ ...shop, ...zero, settled: "99487700", fees: "512300" }];
  await refresh();
  for (const [term, amount] of [
    ["Received", "100.0000 USDC"],
    ["Fees", "− 0.5123 USDC"],
    ["Sent to your wallet", "99.4877 USDC"],
  ] as const)
    await expect(line(term)).toHaveText(amount);

  const second = { ...shop, storeId: OTHER, storeName: "Other shop", decimals: 18, symbol: "DAI" };
  for (const part of ["opening", "changes", "closing"] as const)
    second[part] = { receiver: "0", payable: "0", held: "0" };
  Object.assign(second, {
    settled: `6998${"0".repeat(15)}`,
    fees: `2${"0".repeat(15)}`,
    refunded: "0",
    policyExceptions: 1,
  });
  assets = [shop, second];
  await refresh();
  await expect(main.getByText("1 token has an unexpected transfer", { exact: true })).toBeVisible();
  // Cut to cents, 6.998 sent and 0.002 fees would leave the sum one cent short.
  for (const [term, amount] of [
    ["Received", "107.00 USD"],
    ["Fees", "− 1.00 USD"],
    ["Sent to your wallet", "87.00 USD"],
  ] as const)
    await expect(line(term).first()).toHaveText(amount);

  // Millions in the table, and the page and the table still fit every width.
  assets = [{ ...shop, settled: "1234480500000" }, second];
  await refresh();
  await main.getByRole("button", { name: /^USDC .* details$/ }).click();
  for (const width of [320, 390, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const box of [page.locator("html"), main.locator("div:has(> table)")])
      await expect
        .poll(() => box.evaluate((el) => el.scrollWidth - el.clientWidth), {
          message: `${width} px`,
        })
        .toBeLessThanOrEqual(0);
  }
  await main.getByRole("link", { name: "Find the payment" }).click();
  await expect(page).toHaveURL(/view=attention/);
  await context.close();
});

test("the balance report exports what it shows, and a failed period never shows other amounts", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    storageState: session,
  });
  const page = await context.newPage();
  await mockPayments(page);
  const main = page.getByRole("main");
  await page.goto("/app/payments?view=reconciliation&q=bob");
  await expect(main.locator("dl")).toHaveAttribute("aria-busy", "false");

  await main.getByRole("button", { name: "Export", exact: true }).click();
  const exported = page.waitForRequest("**/payments.csv*", { timeout: 5_000 });
  await page.getByRole("button", { name: "Download CSV", exact: true }).click();
  expect(new URL((await exported).url()).searchParams.get("q")).toBeNull();
  await expect(page.getByRole("dialog")).toBeHidden();

  let answer = () => {};
  let held = Promise.resolve();
  await page.route("**/payments/reconciliation?*", async (route) => {
    await held;
    await route.fulfill({ status: 500, json: {} });
  });
  await main.getByRole("button", { name: /^Period/ }).click();
  await page.getByRole("button", { name: "Last 7 days" }).click();
  await main.getByRole("button", { name: "Export", exact: true }).click();
  const ranged = page.waitForRequest("**/payments.csv*", { timeout: 5_000 });
  await page.getByRole("button", { name: "Download CSV", exact: true }).click();
  expect(new URL((await ranged).url()).searchParams.get("from")).toBeTruthy();
  await expect(page.getByRole("dialog")).toBeHidden();
  const retry = main.getByRole("button", { name: "Try again" });
  await expect(retry).toBeVisible();
  held = new Promise((resolve) => {
    answer = resolve;
  });
  const again = page.waitForRequest("**/payments/reconciliation?*");
  await retry.click();
  await again;
  await expect(retry).toHaveAttribute("aria-busy", "true");
  await expect(main.locator("dl")).toHaveCount(0);
  answer();
  await context.close();
});

test("a sale paid from another chain hides its QR code until the money reaches Base", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    storageState: session,
  });
  const page = await context.newPage();
  await mockPayments(page);
  const sale = {
    ...payment,
    optionLocked: false,
    optionCount: 2,
    paymentStatus: "open",
    settlementStatus: "none",
    closesAt: new Date(Date.now() + 3_600_000).toISOString(),
    amounts: { ...amounts, payable: "0", held: "0" },
    receipts: [],
  };
  const option = detail.options[0];
  let crossStatus: string | null = null;
  let paid = false;
  await page.route(`/api/v1/profiles/${PROFILE}/checkout-sessions`, (route) =>
    route.fulfill({ json: { sessionId: sale.paymentId, payment: sale } }),
  );
  await page.route(`**/payments/${payment.paymentId}?view=summary`, (route) =>
    route.fulfill({
      json: {
        ...detail,
        ...sale,
        paymentStatus: paid ? "paid" : "open",
        problems: [],
        options: [
          {
            ...option,
            settlementStatus: "none",
            amounts: sale.amounts,
            settlement: null,
            deposits: [],
          },
        ],
        crossChain: crossStatus && {
          blockchain: "sol",
          symbol: "SOL",
          coingeckoId: "solana",
          decimals: 9,
          amountIn: "10000000",
          status: crossStatus,
          deposited: "10000000",
          refunded: null,
          originTxs: [],
          destinationTxs: [],
          depositSeenAt: AT,
          convertedAt: crossStatus === "SUCCESS" ? AT : null,
        },
      },
    }),
  );
  await page.goto("/app/checkout");
  const main = page.getByRole("main");
  await main.getByLabel("Amount to charge").fill("2.00");
  await main.getByRole("button", { name: "Show QR code" }).click();
  const qr = main.getByRole("img", { name: "Scan to pay" });
  const cancel = main.getByRole("button", { name: "Cancel sale" });
  await expect(qr).toBeVisible();
  await expect(cancel).toBeVisible();
  const name = main.getByRole("heading", { name: payment.reference });
  await expect(name).toContainText(payment.title);
  crossStatus = "PROCESSING";
  await expect(main.getByText("Payment seen", { exact: true })).toBeVisible();
  await expect(qr).toHaveCount(0);
  crossStatus = "SUCCESS";
  // Two reads: the first may have started before the change.
  await page.waitForResponse(/view=summary/);
  await page.waitForResponse(/view=summary/);
  await expect(main.getByText("Payment seen", { exact: true })).toBeVisible();
  await expect(qr).toHaveCount(0);
  await expect(cancel).toHaveCount(0);
  // A returned payment can be paid again.
  crossStatus = "REFUNDED";
  await expect(qr).toBeVisible();
  paid = true;
  await expect(main.getByText("You can hand over the order.", { exact: true })).toBeVisible();
  await context.close();
});

test("failed store loading blocks invoice creation until an explicit retry succeeds", async ({
  browser,
}) => {
  const context = await browser.newContext({
    // The form goes in steps, with Continue, only on a phone.
    viewport: { width: 390, height: 844 },
    storageState: session,
  });
  const page = await context.newPage();
  await mockApi(page);
  let failed = true;
  await page.route(`/api/v1/profiles/${PROFILE}/stores`, (route) =>
    failed
      ? route.fulfill({
          status: 503,
          json: { error: { code: "unavailable", message: "Unavailable" } },
        })
      : route.fulfill({
          json: {
            stores: [
              {
                storeId: STORE,
                name: "Sample shop",
                defaultExpiresIn: 3600,
                allowedOrigins: [],
                brandColor: null,
                logoAt: null,
                tokensOff: [],
                updatedAt: AT,
              },
            ],
          },
        }),
  );
  await page.goto("/app/invoices/new");
  const main = page.getByRole("main");
  await expect(
    main.getByRole("alert").filter({ hasText: "We could not load stores" }),
  ).toBeVisible();
  await expect(main.getByRole("button", { name: /^Continue/ })).toHaveCount(0);
  failed = false;
  await main.getByRole("button", { name: "Try again", exact: true }).click();
  await main.getByRole("textbox", { name: "Legal name" }).fill("Store retry client");
  await main.getByRole("button", { name: /^Continue/ }).click();
  await main.getByLabel(/^Amount/).fill("1");
  await main.getByRole("button", { name: /^Continue/ }).click();
  await main.getByRole("button", { name: /^Continue/ }).click();
  await expect(main.getByRole("button", { name: "Create invoice", exact: true })).toBeVisible();
  await context.close();
});

test("invalid payment filters cannot broaden a CSV export", async ({ browser }) => {
  const context = await browser.newContext({ storageState: session });
  const page = await context.newPage();
  const requests = await mockPayments(page);
  await page.goto("/app/payments?source=bogus");
  const main = page.getByRole("main");
  await expect(main.getByRole("alert")).toContainText("Unknown payment filter");
  await expect(main.getByRole("button", { name: "Export", exact: true })).toBeDisabled();
  expect(requests.some((url) => url.pathname.endsWith(".csv"))).toBe(false);
  await main.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(main.getByRole("button", { name: "Export", exact: true })).toBeEnabled();
  await expect(main.getByRole("link", { name: payment.reference, exact: true })).toBeVisible();
  await context.close();
});

test("a partial payment awaiting evidence does not ask the merchant to collect again", async ({
  browser,
}) => {
  const context = await browser.newContext({ storageState: session });
  const page = await context.newPage();
  await mockPayments(page);
  await page.route(`**/payments/${payment.paymentId}?view=summary`, (route) =>
    route.fulfill({
      json: {
        ...detail,
        paymentStatus: "partially_paid",
        receipts: [{ ...payment.receipts[0], received: "1000000", held: "0" }],
        problems: [{ ...held, code: "partial_payment", action: "wait" }],
      },
    }),
  );
  await page.goto(`/app/payments/${payment.paymentId}`);
  const main = page.getByRole("main");
  await expect(main.locator("header [data-status]")).toHaveText("Partially paid");
  // The rest is still being checked: no strip offers the checkout to collect it.
  await expect(main.getByRole("status").filter({ hasText: "Partially paid" })).toHaveCount(0);
  await context.close();
});

test("uncredited payment shows the funded option and pending records", async ({ browser }) => {
  const context = await browser.newContext({ storageState: session });
  const page = await context.newPage();
  await mockPayments(page);
  const empty = { ...amounts, payable: "0", held: "0" };
  const original = detail.options[0];
  if (!original) throw new Error("Missing payment option fixture");
  const unused = { ...original, deposits: [], amounts: empty, settlement: null };
  const funded = {
    ...unused,
    optionId: hash("b"),
    chainId: 42431,
    token: "0x20c0000000000000000000006a37da5c996874be",
    symbol: "OUSD",
    deposits: [{ ...original.deposits[0], amount: "1000000", paid: null, blocksLeft: 0 }],
  };
  await page.route(`**/v1/profiles/${PROFILE}/payments/${payment.paymentId}**`, async (route) => {
    if (new URL(route.request().url()).pathname.endsWith("/movements"))
      return route.fulfill({
        json: {
          ...movements,
          items: [
            {
              ...movements.items[0],
              state: "observed",
              optionId: funded.optionId,
              chainId: funded.chainId,
              token: funded.token,
              symbol: funded.symbol,
              decimals: funded.decimals,
              payableDelta: null,
              heldDelta: null,
              receiverDelta: null,
              sourceAmount: "1000000",
              verified: false,
              reconciliationError: "source_evidence_missing",
            },
          ],
        },
      });
    return route.fulfill({
      json: {
        ...detail,
        paymentStatus: "detected",
        optionLocked: false,
        optionCount: 2,
        settlementStatus: "none",
        amounts: empty,
        options: [unused, funded],
        receipts: [{ optionId: funded.optionId, received: "1000000", pending: "1000000" }],
        problems: [],
      },
    });
  });
  await page.goto(`/app/payments/${payment.paymentId}`);
  const main = page.getByRole("main");
  await expect(main.locator("header [data-status]")).toHaveText("Confirming");
  await expect(main.getByText("OUSD", { exact: true }).first()).toBeVisible();
  await expect(main.getByText("1.00", { exact: true })).toHaveCount(3);
  await expect(main.locator('[data-status="paid"]')).toHaveCount(0);
  await expect(main.getByText("Awaiting customer payment", { exact: true })).toHaveCount(0);
  await expect(main.getByText("Complete", { exact: true })).toHaveCount(0);
  await context.close();
});

test("the same payment agrees across collection pages", async ({ browser }) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    storageState: session,
  });
  const page = await context.newPage();
  const linkId = "33333333-3333-4333-8333-333333333333";
  const original = detail.options[0];
  if (!original) throw new Error("Missing option");
  for (const state of [
    {
      status: "detected",
      wallet: "none",
      refund: "none",
      amount: "2000000",
      pending: "2000000",
      label: "Confirming",
    },
    {
      status: "partially_paid",
      wallet: "none",
      refund: "none",
      amount: "1000000",
      pending: "0",
      label: "Partially paid",
    },
    {
      status: "paid",
      wallet: "pending",
      refund: "none",
      amount: "2000000",
      pending: "0",
      label: "Paid",
    },
    {
      status: "paid",
      wallet: "settled",
      refund: "none",
      amount: "2000000",
      pending: "0",
      label: "Paid",
    },
    {
      status: "expired",
      wallet: "none",
      refund: "none",
      amount: "0",
      pending: "0",
      label: "Closed unpaid",
    },
    {
      status: "expired_partially_paid",
      wallet: "none",
      refund: "refunded",
      amount: "1000000",
      pending: "0",
      label: "Closed, partially paid",
    },
  ]) {
    await page.unrouteAll({ behavior: "wait" });
    const inv = {
      ...sampleInvoice(2, state.status, state.wallet, "Coffee order 42", "Mara Ilić"),
      invoiceId: payment.paymentId,
      optionId: payment.optionId,
      reference: payment.reference,
      closed: state.status.startsWith("expired"),
      confirming: state.pending !== "0",
    };
    const values = {
      ...amounts,
      payable:
        state.pending !== "0" || state.refund === "refunded" || state.wallet === "settled"
          ? "0"
          : state.amount,
      held: "0",
      settled: state.wallet === "settled" ? state.amount : "0",
      refunded: state.refund === "refunded" ? state.amount : "0",
    };
    const receipt = {
      chainId: ASSET.chainId,
      symbol: ASSET.symbol,
      decimals: ASSET.decimals,
      optionId: payment.optionId,
      received: state.amount,
      pending: state.pending,
    };
    const row = {
      ...payment,
      paymentStatus: state.status,
      settlementStatus: state.wallet,
      confirming: inv.confirming,
      closed: inv.closed,
      amounts: values,
      receipts: state.amount === "0" ? [] : [receipt],
      source: "payment_link",
      documentKind: "invoice",
      number: 2,
      linkId,
    };
    await mockApi(page, {
      invoices: [inv],
      activity: [
        {
          ...activityItem(inv, { txHash: hash("c"), status: "confirmed" }),
          paymentStatus: state.status,
          confirming: inv.confirming,
          amount: state.amount,
          closed: inv.closed,
        },
        { ...activityItem(inv), paymentStatus: state.status, confirming: inv.confirming },
      ],
      transfers: [],
    });
    await page.route(`**/v1/profiles/${PROFILE}/payments**`, (route) => {
      const url = new URL(route.request().url());
      return route.fulfill({
        json: url.pathname.endsWith(payment.paymentId)
          ? {
              ...detail,
              ...row,
              customer: { name: row.customerName, email: row.customerEmail },
              problems: [],
              options: [
                {
                  ...original,
                  settlementStatus: state.wallet,
                  amounts: values,
                  deposits:
                    state.amount === "0"
                      ? []
                      : [
                          {
                            ...original.deposits[0],
                            amount: state.amount,
                            paid: state.pending === "0" ? state.amount : null,
                          },
                        ],
                },
              ],
            }
          : { items: [row], nextCursor: null },
      });
    });
    await page.route(`**/v1/profiles/${PROFILE}/stores`, (route) =>
      route.fulfill({ json: { stores: [] } }),
    );
    const offer = {
      linkId,
      slug: "coffeeoffer1",
      storeId: STORE,
      title: "Coffee offer",
      amountUsd: "2.00",
      minUsd: null,
      maxUsd: null,
      endsAt: null,
      maxPayments: null,
      active: true,
      livemode: false,
      visits: 1,
      paid: state.status === "paid" ? 1 : 0,
      reserved: 0,
      ready: true,
      createdAt: AT,
      updatedAt: AT,
    };
    // The list reads a page of links; the link page reads its own one.
    await page.route(`**/v1/profiles/${PROFILE}/links**`, (route) =>
      route.fulfill({
        json: new URL(route.request().url()).pathname.endsWith(linkId)
          ? offer
          : { links: [offer], nextCursor: null },
      }),
    );
    for (const path of ["/app/payments", `/app/links/${linkId}`]) {
      await page.goto(path);
      const main = page.getByRole("main");
      await expect(
        main
          .getByRole("link", { name: new RegExp(`^${payment.reference}\\b`) })
          .filter({ visible: true }),
      ).toHaveAttribute("href", `/app/payments/${payment.paymentId}`);
      await expect(main.locator("[data-status]").filter({ visible: true })).toHaveText(state.label);
    }
    await page.goto(`/app/payments/${payment.paymentId}`);
    await expect(page.getByRole("main").locator("header [data-status]")).toHaveText(state.label);
    if (state.refund === "refunded")
      await expect(
        page
          .getByRole("main")
          .getByRole("term")
          .filter({ hasText: /^Refunded$/ }),
      ).toBeVisible();
    await expect(page.getByRole("link", { name: "INV-0002", exact: true })).toHaveAttribute(
      "href",
      `/app/invoices/${payment.paymentId}`,
    );
    // R-177: the payment also links its payment link, store and documents.
    const details = page.getByRole("main").getByRole("region", { name: "Details" });
    await expect(details.getByRole("link", { name: "Coffee order 42" })).toHaveAttribute(
      "href",
      `/app/links/${linkId}`,
    );
    await expect(details.getByRole("link", { name: "Sample shop" })).toHaveAttribute(
      "href",
      `/app/stores/${STORE}`,
    );
    await expect(details.getByRole("link", { name: /^Invoice PDF/ })).toHaveAttribute(
      "href",
      /\/v1\/invoices\/d{64}\/invoice\.pdf$/,
    );
    await page.goto(`/app/invoices/${payment.paymentId}`);
    await expect(
      page
        .getByRole("main")
        .getByText(state.label, { exact: true })
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "View payment", exact: true })).toHaveAttribute(
      "href",
      `/app/payments/${payment.paymentId}`,
    );
    await page.goto("/app/activity");
    await expect(
      page
        .getByRole("main")
        .getByText(state.label, { exact: true })
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    await expect(page.getByRole("main").getByRole("link", { name: /^Payment/ })).toHaveAttribute(
      "href",
      `/app/payments/${payment.paymentId}`,
    );
    await expect(
      page.getByRole("main").getByRole("link", { name: /^Invoice created/ }),
    ).toHaveAttribute("href", `/app/invoices/${payment.paymentId}`);
  }
  await context.close();
});

test("the bell shows wallet settlement once and keeps an unconfirmed transfer pending", async ({
  browser,
}) => {
  const context = await browser.newContext({
    storageState: session,
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  const incoming = {
    ...sampleTransfer(0),
    invoice: { invoiceId: payment.paymentId, number: 2, clientName: payment.customerName },
  };
  const pending = { ...sampleTransfer(1), status: "detected" };
  await mockApi(page, {
    invoices: [],
    activity: [],
    transfers: [incoming, pending],
    events: [
      {
        id: 1,
        kind: "invoice.settled",
        invoiceId: payment.paymentId,
        number: null,
        title: payment.reference,
        ...ASSET,
        amount: "2000000",
        at: AT,
      },
    ],
  });
  await page.goto("/app/payments");
  await page.getByRole("button", { name: /^Notifications/ }).click();
  const menu = page.getByRole("menu");
  // The settled payment's own event says its money is in the wallet; its transfer is not listed again.
  await expect(menu.getByRole("menuitem").filter({ hasText: /in your wallet/i })).toHaveCount(1);
  await expect(menu.getByRole("menuitem").filter({ hasText: "Confirming" })).toBeVisible();
  await expect(menu.getByRole("menuitem").filter({ hasText: /in your wallet/i })).toHaveAttribute(
    "href",
    `/app/payments/${payment.paymentId}`,
  );
  await context.close();
});

test("payment detail tracks settlement finality and keeps its transaction link", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    storageState: session,
  });
  const page = await context.newPage();
  await mockPayments(page);
  const option = detail.options[0];
  const deposit = option?.deposits[0];
  if (!option || !deposit) throw new Error("Payment fixture requires an option and deposit");
  let blocksLeft = 375;
  let settled = false;
  const txHash = hash("9");
  await page.route(`**/payments/${payment.paymentId}?view=summary`, (route) =>
    route.fulfill({
      json: {
        ...detail,
        settlementStatus: settled ? "settled" : "pending",
        problems: [
          ...detail.problems,
          ...["outflow_unreconciled", "settlement_delayed"].map((code) => ({
            ...held,
            code,
            action: "wait",
            amount: null,
          })),
        ],
        options: [
          {
            ...option,
            settlementStatus: settled ? "settled" : "pending",
            deposits: [
              {
                ...deposit,
                status: "detected",
                blocksLeft: 590,
                blocksTotal: 599,
                secondsLeft: 40,
              },
            ],
            settlement: {
              ...option.settlement,
              status: settled ? "confirmed" : "sent",
              txHash: settled ? hash("8") : txHash,
              receiptTxHash: txHash,
              blocksLeft,
              secondsLeft: blocksLeft * 2,
            },
          },
        ],
      },
    }),
  );
  await page.goto(`/app/payments/${payment.paymentId}`);
  const transfer = page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ hasText: /(To|In) your wallet/ });
  const state = transfer.locator("[data-status]").filter({ visible: true });
  await expect(state).toHaveText("Confirming");
  await expect(
    transfer.getByRole("button", { name: "375 blocks remaining. About 13 min left" }),
  ).toBeVisible();
  await expect(page.getByText("Outgoing transfer not yet confirmed")).toHaveCount(0);
  await expect(page.getByText("Settlement delayed", { exact: true })).toHaveCount(0);
  // Held money is the customer's (D-118).
  await expect(page.getByText("Held for the customer", { exact: true })).toBeVisible();
  await expect(page.getByText(/^Final$|Not part of your balance/)).toHaveCount(0);
  await expect(transfer.getByRole("link")).toHaveAttribute(
    "href",
    `https://sepolia.basescan.org/tx/${txHash}`,
  );
  await expect(
    page.getByText("Confirming (9/599)", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("main").locator(`a[href="https://sepolia.basescan.org/tx/${deposit.txHash}"]`),
  ).toHaveCount(1);
  blocksLeft = 125;
  await page.reload();
  await expect(state).toHaveText("Confirming");
  await expect(
    transfer.getByRole("button", { name: "125 blocks remaining. About 5 min left" }),
  ).toBeVisible();
  blocksLeft = 0;
  await page.reload();
  await expect(state).toHaveText("Confirming");
  await expect(transfer).not.toContainText("In your wallet");
  settled = true;
  await page.reload();
  await expect(transfer).toContainText("In your wallet");
  await expect(transfer.getByRole("link")).toHaveAttribute(
    "href",
    `https://sepolia.basescan.org/tx/${hash("8")}`,
  );
  await context.close();
});

test("a sale's reference and note both stay in view, before the sale and on its payment", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    storageState: session,
  });
  const page = await context.newPage();
  await mockPayments(page);
  await page.goto("/app/checkout");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Add a reference or note" }).click();
  const sheet = page.getByRole("dialog", { name: "Reference and note" });
  await sheet.getByLabel("Order reference").fill(payment.reference);
  await sheet.getByLabel("What it's for").fill(payment.title);
  await sheet.getByRole("button", { name: "Done" }).click();
  const chip = main.getByRole("button", { name: payment.reference });
  await expect(chip).toContainText(payment.title);

  await page.goto(`/app/payments/${payment.paymentId}`);
  await expect(main.getByRole("heading", { name: payment.reference, exact: true })).toBeVisible();
  await expect(main.getByText(payment.title, { exact: true })).toBeVisible();
  await context.close();
});
