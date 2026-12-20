import { expect, type Page, test } from "@playwright/test";
import { signedQuote } from "./oneclick";
import { MAIN_OPTION, mockInvoice, NOW, OPEN, PAY } from "./pay-invoice";

// A live invoice on Base mainnet (D-123): the same terms as OPEN on chain 8453, and the address predict gives them.
const BASE_USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const BASE_RECEIVE = "0xbfb4da28f631b73c420f2c3d76e35c28ef6fb885";
const LIVE = {
  ...OPEN,
  livemode: true,
  chainId: 8453,
  token: BASE_USDC,
  receiveAddress: BASE_RECEIVE,
  options: [
    {
      ...MAIN_OPTION,
      chainId: 8453,
      token: BASE_USDC,
      receiveAddress: BASE_RECEIVE,
    },
  ],
};
const TRON_USDT = "nep141:tron-d28a265909efecdcee7c5028585214ea0b96f015.omft.near";
const REFUND = "TJRabPrwbZy45sbavfcjinPJC18kjpRTv8";
const DEPOSIT_ADDRESS = "TXr9w5mDW3jqgU7Hb1a8sYr1dQf2E3GZ8n";
const TOKENS = {
  due: "1250000000",
  decimals: 6,
  tokens: [
    {
      assetId: TRON_USDT,
      blockchain: "tron",
      symbol: "USDT",
      decimals: 6,
      priceUsd: "0.9991",
      estimate: "1251126013",
    },
    {
      assetId: "nep141:eth.omft.near",
      blockchain: "eth",
      symbol: "ETH",
      decimals: 18,
      priceUsd: "2143.49",
      estimate: "583161106420370517",
    },
  ],
};
const TRON_TOKEN = TOKENS.tokens[0];

function quote(amountIn: string, address = DEPOSIT_ADDRESS, shownUntil = "2026-10-10T12:15:00Z") {
  return {
    quoteId: "5b0c1d2e-3f40-4a51-8b62-7c83d94ea5f6",
    shownUntil,
    signed: signedQuote({
      recipient: BASE_RECEIVE,
      amount: "1250000000",
      amountIn,
      originAsset: TRON_USDT,
      refundTo: REFUND,
      depositAddress: address,
      timestamp: new Date(Date.parse(shownUntil) - 15 * 60_000).toISOString(),
    }),
  };
}

async function routeCrossChain(page: Page, quotes: object[]) {
  await page.route(`**/api/v1/invoices/${PAY}/crosschain/tokens`, (route) =>
    route.fulfill({ json: TOKENS }),
  );
  await page.route(/\/api\/v1\/invoices\/[0-9a-f]{64}\/crosschain\/price/, (route) =>
    route.fulfill({
      // Between cents, so You send must round it up as the deposit box does (R-244).
      json: {
        amountIn: "1262996000",
        minAmountIn: "1252000000",
        amountInUsd: "1263.00",
        amountOutUsd: "1250.00",
        refundFee: "5300",
        timeEstimate: 27,
      },
    }),
  );
  let made = 0;
  await page.route(`**/api/v1/invoices/${PAY}/crosschain/quotes`, (route) =>
    route.fulfill({ status: 201, json: quotes[Math.min(made++, quotes.length - 1)] }),
  );
}

const anotherToken = (page: Page) => page.getByRole("radio", { name: "Any token" });
/** The value on one line of what the amount to send covers, by the line's name. */
const covers = (page: Page, term: string) =>
  page
    .locator("dl > div")
    .filter({ has: page.getByText(term, { exact: true }) })
    .locator("dd");

async function pickTronUSDT(page: Page) {
  await anotherToken(page).click();
  await page.getByRole("button", { name: "Choose a token" }).click();
  const picker = page.getByRole("dialog", { name: "Pay with any token" });
  await expect(picker.getByRole("button", { name: "Ethereum", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await picker.getByRole("button", { name: "Tron", exact: true }).click();
  await picker.getByRole("button", { name: /USDT.*Tron/ }).click();
  await expect(picker).toBeHidden();
  await expect(page.getByText("1,263.00 USDT", { exact: true })).toBeVisible();
  // The fee is the least 1Click converts over what arrives; the slippage on top is refunded (R-244).
  await expect(covers(page, "Conversion and network fee")).toHaveText(/^≈ 2\.00 USD/);
  await expect(page.getByRole("button", { name: "NEAR Intents fee + network fee" })).toBeVisible();
  await expect(covers(page, "Price buffer of 1%")).toHaveText("Unused part returns to you");
  await expect(covers(page, "Arrives in")).toHaveText("About a minute");
  await expect(
    page.getByText(
      "The unused buffer comes back here, less the refund fee. Use your own wallet, not an exchange.",
    ),
  ).toBeVisible();
  await page.getByLabel("Refund address on Tron").fill(REFUND);
  await page.getByRole("button", { name: "Show address" }).click();
}

test.describe("pay with another token (R-236 to R-238)", () => {
  test("shows a verified deposit address with a 15-minute price, then asks again when it ends", async ({
    page,
  }) => {
    await page.clock.install({ time: NOW });
    await mockInvoice(page, LIVE);
    const second = "TNewAddress11111111111111111111111";
    const third = "TThirdAddress111111111111111111111";
    // Signed amounts between cents: the payer is asked for them rounded up to the cent (R-244).
    await routeCrossChain(page, [
      quote("1262996000"),
      quote("1265496000", second, "2026-10-10T12:30:00Z"),
      quote("1265500000", third, "2026-10-10T12:45:00Z"),
    ]);
    await page.goto(`/pay/${PAY}`);
    await pickTronUSDT(page);

    await expect(page.getByText(DEPOSIT_ADDRESS)).toBeVisible();
    await expect(page.locator("[data-money]").filter({ hasText: "USDT" })).toHaveText(
      /^1,263\.00\s*USDT$/,
    );
    // A 15-minute price, counting down: the clock runs while the steps before this one are taken.
    await expect(covers(page, "Price held")).toHaveText(/^(15:00|14:5\d)$/);
    // Where extra money returns and what that costs, each on its own line.
    await expect(covers(page, "Refunds go to")).toHaveText(/^TJRabP/);
    await expect(covers(page, "Refund fee")).toHaveText("0.0053 USDT");

    // The price ends: the address blurs behind Get new price and can't be reached or copied (D-125).
    await page.clock.runFor(15 * 60_000);
    await expect(page.getByRole("alert").filter({ hasText: "This price expired" })).toBeVisible();
    const copy = page.getByRole("button", { name: /Copy/ }).first();
    await copy.focus();
    await expect(copy).not.toBeFocused();
    // A changed amount needs Understood before its address shows.
    await page.getByRole("button", { name: "Get new price" }).click();
    const changed = page.getByRole("alert").filter({ hasText: "The price changed" });
    await expect(changed).toContainText("You now send 1,265.50 USDT, not 1,263.00 USDT.");
    await expect(page.getByText(second)).toHaveCount(0);
    await page.getByRole("button", { name: "Understood" }).click();
    await expect(page.getByText(second)).toBeVisible();
    await expect(page.getByText("This price expired")).toHaveCount(0);
    // The same rounded amount again (1,265.50) shows its new address at once, and says it is new.
    await page.clock.runFor(15 * 60_000);
    await page.getByRole("button", { name: "Get new price" }).click();
    await expect(page.getByText(third)).toBeVisible();
    await expect(page.getByText(second)).toHaveCount(0);
  });

  test("greys a token that needs more than is due, with its minimum, and it can't be picked (R-242)", async ({
    page,
  }) => {
    await page.clock.install({ time: NOW });
    await mockInvoice(page, LIVE);
    await routeCrossChain(page, [quote("1263000000")]);
    const TRX = {
      assetId: "nep141:tron.omft.near",
      blockchain: "tron",
      symbol: "TRX",
      decimals: 6,
      priceUsd: "0.3",
      estimate: "4170000000",
      minimum: null,
    };
    await page.route(`**/api/v1/invoices/${PAY}/crosschain/tokens`, (route) =>
      route.fulfill({
        json: {
          ...TOKENS,
          tokens: [
            { ...TRON_TOKEN, minimum: "1999995000" },
            TRX,
            { ...TOKENS.tokens[1], minimum: TOKENS.due },
          ],
        },
      }),
    );
    await page.goto(`/pay/${PAY}`);
    await anotherToken(page).click();
    await page.getByRole("button", { name: "Choose a token" }).click();
    const picker = page.getByRole("dialog", { name: "Pay with any token" });
    // Ethereum's ETH needs exactly what is due, so it fits.
    await expect(picker.getByRole("button", { name: /ETH/ })).toBeEnabled();
    await picker.getByRole("button", { name: "Tron", exact: true }).click();
    const rows = picker.getByRole("region", { name: "Tokens on Tron" }).getByRole("listitem");
    // The token that fits comes first; the other stays listed with what it needs.
    await expect(rows.nth(0)).toContainText("TRX");
    const usdt = rows.nth(1).getByRole("button");
    await expect(usdt).toContainText("Needs at least 2,000.00 USDC");
    await expect(usdt).toBeDisabled();
    await rows.nth(0).getByRole("button").click();
    await expect(picker).toHaveCount(0);
    await expect(page.getByLabel("Refund address on Tron")).toBeVisible();
  });

  test("a price NEAR Intents refuses says the token can't be converted, not the refund address (R-242)", async ({
    page,
  }) => {
    await page.clock.install({ time: NOW });
    await mockInvoice(page, LIVE);
    await routeCrossChain(page, [quote("1263000000")]);
    await page.route(/\/api\/v1\/invoices\/[0-9a-f]{64}\/crosschain\/price/, (route) =>
      route.fulfill({
        status: 422,
        json: {
          error: {
            code: "invalid_value",
            message: "invalid invoice request: originAsset: 1Click can't convert this token now",
          },
        },
      }),
    );
    await page.goto(`/pay/${PAY}`);
    await anotherToken(page).click();
    await page.getByRole("button", { name: "Choose a token" }).click();
    const picker = page.getByRole("dialog", { name: "Pay with any token" });
    await picker.getByRole("button", { name: "Tron", exact: true }).click();
    await picker.getByRole("button", { name: /USDT.*Tron/ }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "NEAR Intents can't convert this token now" }),
    ).toBeVisible();
    await expect(page.getByText(/refund to this address/)).toHaveCount(0);
  });

  test("a quote refused for no liquidity says the token can't be converted, not the refund address (R-245)", async ({
    page,
  }) => {
    await page.clock.install({ time: NOW });
    await mockInvoice(page, LIVE);
    await routeCrossChain(page, [quote("1263000000")]);
    await page.route(`**/api/v1/invoices/${PAY}/crosschain/quotes`, (route) =>
      route.fulfill({
        status: 422,
        json: {
          error: {
            code: "no_liquidity",
            message: "NEAR Intents has no liquidity for this token now: choose another token",
          },
        },
      }),
    );
    await page.goto(`/pay/${PAY}`);
    await pickTronUSDT(page);
    await expect(
      page.getByRole("alert").filter({ hasText: "NEAR Intents can't convert this token now" }),
    ).toBeVisible();
    await expect(page.getByText(/refund to this address/)).toHaveCount(0);
  });

  test("shows only the address 1Click signed, and none for an answer changed after it signed", async ({
    page,
  }) => {
    await page.clock.install({ time: NOW });
    await mockInvoice(page, LIVE);
    // The api's own field names another address beside a valid signed answer: the signed one shows.
    const beside = { ...quote("1263000000"), depositAddress: "TAttacker1111111111111111111111111" };
    // The signed answer itself was changed: its signature no longer verifies, so nothing shows.
    const changed = quote("1263000000");
    (changed.signed.quote as Record<string, unknown>).depositAddress =
      "TAttacker1111111111111111111111111";
    await routeCrossChain(page, [beside]);
    await page.goto(`/pay/${PAY}`);
    await pickTronUSDT(page);
    await expect(page.getByText(DEPOSIT_ADDRESS)).toBeVisible();
    await expect(page.getByText("TAttacker1111111111111111111111111")).toHaveCount(0);

    await page.unroute(`**/api/v1/invoices/${PAY}/crosschain/quotes`);
    await page.route(`**/api/v1/invoices/${PAY}/crosschain/quotes`, (route) =>
      route.fulfill({ status: 201, json: changed }),
    );
    await page.reload();
    await pickTronUSDT(page);
    await expect(
      page.getByRole("alert").filter({ hasText: "We could not check this address" }),
    ).toBeVisible();
    await expect(page.getByText("TAttacker1111111111111111111111111")).toHaveCount(0);
  });

  // R-240: the payee's switch stops only new quotes, so a seen deposit leads the box either way.
  for (const crossChainOn of [true, false])
    test(`follows a seen deposit through Converting, the payee's switch ${crossChainOn ? "on" : "off"}`, async ({
      page,
    }) => {
      await page.clock.install({ time: NOW });
      const q = quote("1263000000");
      const crossChain = {
        quoteId: q.quoteId,
        assetId: TRON_USDT,
        blockchain: "tron",
        symbol: "USDT",
        decimals: 6,
        refundTo: REFUND,
        amountIn: "1263000000",
        status: "PROCESSING",
        deposited: "1263000000",
        // 1Click can name its plan while converting: nothing has arrived on Base until it succeeds.
        delivered: "1250000000",
        refunded: null,
        originTxs: [{ hash: "abc123", explorerUrl: "https://tronscan.org/#/transaction/abc123" }],
        destinationTxs: [{ hash: `0x${"9".repeat(64)}` }],
        shownUntil: q.shownUntil,
        deadline: "2026-10-10T13:00:00Z",
        depositSeenAt: "2026-10-10T12:03:00Z",
        convertedAt: null,
        signed: q.signed,
      };
      await mockInvoice(page, { ...LIVE, crossChain, crossChainOn });
      await page.goto(`/pay/${PAY}`);
      await expect(page.getByText("Nothing more to do")).toBeVisible();
      const steps = page.getByRole("list", { name: "Payment progress" }).getByRole("listitem");
      await expect(steps).toHaveText([
        /Done: We received your payment/,
        /Converting to USDC/,
        /Base confirms the transfer/,
        /Alice Design GmbH is paid/,
      ]);
      await expect(steps.nth(1)).toHaveAttribute("aria-current", "step");
      await expect(steps.nth(1)).toContainText("USDT on Tron");
      await expect(steps.nth(1)).toContainText("USDC on Base");
      await expect(steps.nth(1)).toContainText("NEAR Intents is exchanging it.");
      await expect(page.getByRole("status").filter({ hasText: /./ })).toHaveText(
        "NEAR Intents is exchanging it.",
      );
      // What was sent, with 1Click's own link where no known explorer takes the hash.
      await expect(steps.nth(0)).toContainText("1,263.00 USDT");
      await expect(steps.nth(0)).toContainText("on Tron");
      await expect(
        steps.nth(0).getByRole("link", { name: "View transaction on Tron" }),
      ).toHaveAttribute("href", "https://tronscan.org/#/transaction/abc123");
      await expect(page.getByText(/arrived on Base/)).toHaveCount(0);
      await expect(page.getByRole("link", { name: /Basescan/ })).toHaveCount(0);
      // No address to pay again, and no way to switch.
      await expect(page.getByText(DEPOSIT_ADDRESS)).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Show address" })).toHaveCount(0);
    });

  test("on Base it confirms as a direct payment does, and lists what was sent, what arrived and what came back (R-243)", async ({
    page,
  }) => {
    await page.clock.install({ time: NOW });
    // ETH has 18 decimals, so the payer's amounts can't pass for Base USDC's 6.
    const ethTx = `0x${"7".repeat(64)}`;
    const baseTx = `0x${"9".repeat(64)}`;
    const onBase = {
      txHash: baseTx,
      logIndex: 0,
      amount: "1250000000",
      blockNumber: 100,
      blockTime: "2026-10-10T12:03:00Z",
      status: "detected",
      late: false,
      paid: null,
      blocksLeft: 1200,
      blocksTotal: 4400,
      secondsLeft: 600,
    };
    await mockInvoice(page, {
      ...LIVE,
      paymentStatus: "detected",
      confirming: true,
      deposits: [onBase],
      options: [{ ...LIVE.options[0], deposits: [onBase] }],
      crossChain: kept(quote("1263000000"), {
        blockchain: "eth",
        symbol: "ETH",
        decimals: 18,
        status: "SUCCESS",
        deposited: "583161106420370517",
        delivered: "1250000000",
        refunded: "1000000000000000",
        originTxs: [{ hash: ethTx, explorerUrl: "" }],
        destinationTxs: [{ hash: baseTx }],
        depositSeenAt: "2026-10-10T12:01:00Z",
        convertedAt: "2026-10-10T12:02:00Z",
      }),
    });
    await page.goto(`/pay/${PAY}`);
    const steps = page.getByRole("list", { name: "Payment progress" }).getByRole("listitem");
    await expect(steps.nth(1)).toContainText("Done: Converted to USDC");
    await expect(steps.nth(2)).toHaveAttribute("aria-current", "step");
    await expect(steps.nth(2)).toContainText("Base is confirming the transfer");
    await expect(steps.nth(2)).toContainText(
      "3,200 of 4,400 blocks, about 10 min left, confirmed around ",
    );
    await expect(page.getByRole("status").filter({ hasText: "3,200 of 4,400 blocks" })).toHaveCount(
      1,
    );
    await expect(steps.nth(2).locator('[style*="--fw-share"]')).toHaveCount(1);
    await expect(steps.nth(0)).toContainText("0.583161106420370517 ETH");
    await expect(steps.nth(0)).toContainText("on Ethereum");
    await expect(
      steps.nth(0).getByRole("link", { name: "View transaction on Etherscan" }),
    ).toHaveAttribute("href", `https://etherscan.io/tx/${ethTx}`);
    await expect(steps.nth(1)).toContainText("1,250.00 USDC");
    await expect(steps.nth(1)).toContainText("arrived on Base");
    await expect(
      steps.nth(1).getByRole("link", { name: "View transaction on Basescan" }),
    ).toHaveAttribute("href", `https://basescan.org/tx/${baseTx}`);
    await expect(page.getByText(/0\.001 ETH returned to TJRabP/)).toBeVisible();
  });

  test("on Base, final but not yet booked, it says what the direct box says (R-243)", async ({
    page,
  }) => {
    await page.clock.install({ time: NOW });
    const booked = {
      txHash: `0x${"9".repeat(64)}`,
      logIndex: 0,
      amount: "1250000000",
      blockNumber: 100,
      blockTime: "2026-10-10T12:03:00Z",
      status: "confirmed",
      late: false,
      paid: null,
      blocksLeft: 0,
      blocksTotal: 0,
      secondsLeft: 0,
    };
    await mockInvoice(page, {
      ...LIVE,
      paymentStatus: "detected",
      deposits: [booked],
      options: [{ ...LIVE.options[0], deposits: [booked] }],
      crossChain: kept(quote("1263000000"), {
        status: "SUCCESS",
        delivered: "1250000000",
        destinationTxs: [{ hash: booked.txHash }],
        depositSeenAt: "2026-10-10T12:01:00Z",
        convertedAt: "2026-10-10T12:02:00Z",
      }),
    });
    await page.goto(`/pay/${PAY}`);
    await expect(
      page.getByRole("status").filter({ hasText: "Awaiting confirmation." }),
    ).toBeVisible();
    // No time is promised while the ledger books it.
    await expect(page.getByText(/left$/)).toHaveCount(0);
    await expect(page.getByText(/confirmed around/i)).toHaveCount(0);
  });

  test("once an address shows, Change takes two presses and goes back to the price, where the Stablecoin tab is offered (R-243, R-68)", async ({
    page,
  }) => {
    await page.clock.install({ time: NOW });
    await mockInvoice(page, LIVE);
    await routeCrossChain(page, [quote("1263000000")]);
    await page.goto(`/pay/${PAY}`);
    const direct = page.getByRole("radio", { name: "Stablecoin" });
    const choose = page.getByRole("button", { name: "Choose a token" });
    // Before an address, the way back takes one press.
    await anotherToken(page).click();
    await expect(choose).toBeVisible();
    await direct.click();
    await expect(direct).toBeChecked();
    await expect(choose).toHaveCount(0);
    await anotherToken(page).click();
    await page.getByRole("button", { name: "Choose a token" }).click();
    const picker = page.getByRole("dialog", { name: "Pay with any token" });
    await picker.getByRole("button", { name: "Tron", exact: true }).click();
    await picker.getByRole("button", { name: /USDT.*Tron/ }).click();
    // Before an address, one press opens the picker.
    await page.getByRole("button", { name: "Change", exact: true }).click();
    await expect(picker).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByLabel("Refund address on Tron").fill(REFUND);
    await page.getByRole("button", { name: "Show address" }).click();
    await expect(page.getByText(DEPOSIT_ADDRESS)).toBeVisible();
    // With an address on screen the tabs are gone: only the two-press Change leaves it.
    await expect(direct).toHaveCount(0);
    const change = page.getByRole("button", { name: "Change", exact: true });
    await change.click();
    await expect(picker).toHaveCount(0);
    // As the direct Change: moving away puts it back, and the address stays.
    const confirm = page.getByRole("button", { name: "Confirm change" });
    await expect(confirm).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(change).toBeVisible();
    await expect(page.getByText(DEPOSIT_ADDRESS)).toBeVisible();
    await change.click();
    await confirm.click();
    // Back a step, not to the picker: the token, its price and the refund address, with the Stablecoin tab one press away.
    await expect(page.getByText(DEPOSIT_ADDRESS)).toHaveCount(0);
    await expect(picker).toHaveCount(0);
    await expect(page.getByText("1,263.00 USDT", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Refund address on Tron")).toHaveValue(REFUND);
    await direct.click();
    await expect(direct).toBeChecked();
    await expect(page.getByLabel("Refund address on Tron")).toHaveCount(0);
  });

  test("is not offered when the payee turned it off (R-240)", async ({ page }) => {
    await page.clock.install({ time: NOW });
    await mockInvoice(page, { ...LIVE, crossChainOn: false });
    await page.goto(`/pay/${PAY}`);
    await expect(page.getByRole("button", { name: "Show address" })).toBeVisible();
    await expect(anotherToken(page)).toHaveCount(0);
  });

  test("is not offered on a test-mode invoice", async ({ page }) => {
    await page.clock.install({ time: NOW });
    await mockInvoice(page, OPEN);
    await page.goto(`/pay/${PAY}`);
    await expect(page.getByRole("button", { name: "Show address" })).toBeVisible();
    await expect(anotherToken(page)).toHaveCount(0);
  });

  test("is offered on the owner's preview, whose quote keeps no pick (R-125)", async ({ page }) => {
    await page.clock.install({ time: NOW });
    await mockInvoice(page, LIVE);
    await routeCrossChain(page, [quote("1262996000")]);
    const asked = page.waitForRequest(
      (r) => r.url().endsWith("/crosschain/quotes") && r.method() === "POST",
    );
    await page.goto(`/pay/${PAY}?preview=1`);
    await pickTronUSDT(page);
    expect((await asked).postDataJSON()).toEqual({
      originAsset: TRON_USDT,
      refundTo: REFUND,
      preview: true,
    });
    await expect(page.getByText(DEPOSIT_ADDRESS)).toBeVisible();
  });

  test("a returned payment leaves one line, and the invoice can be paid again", async ({
    page,
  }) => {
    const q = quote("1263000000");
    await page.clock.install({ time: NOW });
    await routeCrossChain(page, [q]);
    for (const [status, line] of [
      ["REFUNDED", "NEAR Intents returned 1,263.00 USDT to"],
      ["FAILED", "The conversion failed. NEAR Intents is returning 1,263.00 USDT to"],
    ] as const) {
      await page.unroute("**/api/v1/invoices/*");
      await mockInvoice(page, {
        ...LIVE,
        crossChain: kept(q, {
          status,
          deposited: "1263000000",
          refunded: status === "REFUNDED" ? "1263000000" : null,
          depositSeenAt: "2026-10-10T11:50:00Z",
        }),
      });
      await page.goto(`/pay/${PAY}`);
      await expect(page.getByRole("status").filter({ hasText: line })).toContainText(
        `Quote ID for support: ${q.quoteId}`,
      );
      await expect(page.getByText("Nothing more to do")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Show address" })).toBeVisible();
      // Another token again: a price for the kept token, then the refund address.
      await anotherToken(page).click();
      await expect(page.getByText("1,263.00 USDT", { exact: true })).toBeVisible();
      await expect(page.getByLabel("Refund address on Tron")).toBeVisible();
    }
  });

  // A short deposit shows exact received, needed and shortfall figures; only the originating tab sees the verified
  // top-up address and QR for the remaining shortfall before the deadline (R-238, D-124, Q-19).
  test("a short deposit shows shortfall breakdown and a verified top-up address in the originating tab (R-238)", async ({
    page,
  }) => {
    const q = quote("1263000000");
    await page.clock.install({ time: NOW });
    await routeCrossChain(page, [q]);
    await mockInvoice(page, {
      ...LIVE,
      crossChain: kept(q, {
        status: "INCOMPLETE_DEPOSIT",
        deposited: "1250880000",
        depositSeenAt: "2026-10-10T11:50:00Z",
      }),
    });
    await page.goto(`/pay/${PAY}`);
    await expect(
      page.getByRole("list", { name: "Payment progress" }).getByRole("listitem"),
    ).toHaveCount(4);
    await expect(page.getByText("Waiting for 12.12 USDT more")).toBeVisible();
    await expect(
      page.getByText(/Holds 1,250\.88 USDT until .* then returns it to TJRabP/),
    ).toBeVisible();
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: "Less than needed arrived. NEAR Intents holds it until" }),
    ).toHaveCount(1);
    // Without this tab's refund address in sessionStorage, D-124 keeps the deposit address hidden.
    await expect(page.getByText(DEPOSIT_ADDRESS)).toHaveCount(0);
    await expect(page.getByText("Nothing more to do")).toHaveCount(0);
    await expect(page.getByText("USDC on Base")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Show address" })).toHaveCount(0);

    // In the tab that created the quote, the verified top-up QR and address ask for the exact 12.12 USDT shortfall.
    await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
      `forwend:cross:${LIVE.invoiceId}`,
      JSON.stringify({ assetId: TRON_USDT, refundTo: REFUND }),
    ] as const);
    await page.reload();
    await expect(page.getByText(DEPOSIT_ADDRESS)).toBeVisible();
    await expect(page.locator("[data-money]").filter({ hasText: "USDT" })).toHaveText(
      /^12\.12\s*USDT$/,
    );
    await expect(covers(page, "Refunds go to")).toHaveText(/^TJRabP/);
  });

  test("an overpaid cross-chain payment names the extra before refund and the exact refunded amount after", async ({
    page,
  }) => {
    const q = quote("1263000000");
    await page.clock.install({ time: NOW });
    const paidBase = {
      ...LIVE,
      optionLocked: true,
      paymentStatus: "paid",
      settlementStatus: "pending",
      paidAt: "2026-10-10T12:05:00Z",
      deposits: [
        {
          txHash: `0x${"3".repeat(64)}`,
          logIndex: 0,
          amount: "1250000000",
          blockNumber: 100,
          blockTime: "2026-10-10T12:04:00Z",
          status: "confirmed",
          late: false,
          paid: "1250000000",
          blocksLeft: 0,
          blocksTotal: 0,
          secondsLeft: 0,
        },
      ],
    };
    // Before 1Click reports refundedAmount, the receipt explains the ~237.00 USDT overpayment.
    await mockInvoice(page, {
      ...paidBase,
      crossChain: kept(q, {
        status: "SUCCESS",
        deposited: "1500000000",
        delivered: "1250000000",
        refunded: null,
        depositSeenAt: "2026-10-10T12:01:00Z",
        convertedAt: "2026-10-10T12:03:00Z",
      }),
    });
    await page.goto(`/pay/${PAY}`);
    await expect(page.getByText("Overpaid by ~237.00 USDT.")).toBeVisible();

    // Once 1Click reports the refund, the receipt upgrades to a short Refunded row; the refund address links to the refund tx when present.
    const baseTx = `0x${"3".repeat(64)}`;
    const refundTx = "f84f4a064499c45019a6247453eb0f458cb84603f7e6d1054e5231d94ec06df9";
    await page.unroute("**/api/v1/invoices/*");
    await mockInvoice(page, {
      ...paidBase,
      crossChain: kept(q, {
        status: "SUCCESS",
        deposited: "1500000000",
        delivered: "1250000000",
        refunded: "421269",
        originTxs: [{ hash: "abc123", explorerUrl: "https://tronscan.org/#/transaction/abc123" }],
        destinationTxs: [
          { hash: baseTx, explorerUrl: "" },
          { hash: refundTx, explorerUrl: "" },
        ],
        depositSeenAt: "2026-10-10T12:01:00Z",
        convertedAt: "2026-10-10T12:03:00Z",
      }),
    });
    await page.reload();
    await expect(page.getByText("Overpaid by ~237.00 USDT.")).toHaveCount(0);
    // Paid with stays one clean line with no origin tx links.
    await expect(covers(page, "Paid with").getByRole("link")).toHaveCount(0);
    // Refunded shows the exact amount (0.421269 USDT) and links the refund address to the refund tx.
    const refunded = covers(page, "Refunded");
    await expect(refunded).toContainText("0.421269 USDT");
    await expect(refunded.getByRole("link", { name: /TJRabP/ })).toHaveAttribute(
      "href",
      `https://tronscan.org/#/transaction/${refundTx}`,
    );

    // Without a separate refund tx from 1Click, the shortened refund address stays plain (no broken link).
    await page.unroute("**/api/v1/invoices/*");
    await mockInvoice(page, {
      ...paidBase,
      crossChain: kept(q, {
        status: "SUCCESS",
        deposited: "1500000000",
        delivered: "1250000000",
        refunded: "421269",
        destinationTxs: [{ hash: baseTx, explorerUrl: "" }],
        depositSeenAt: "2026-10-10T12:01:00Z",
        convertedAt: "2026-10-10T12:03:00Z",
      }),
    });
    await page.reload();
    await expect(covers(page, "Refunded").getByRole("link")).toHaveCount(0);
    await expect(covers(page, "Refunded")).toContainText("0.421269 USDT");
  });

  // A quote 1Click returned didn't pay: the payer paid on Base after it, and the receipt says nothing of it. Nor did
  // one whose USDC came after money on another option was recorded: that USDC is held for the payer.
  // The second option pay.spec.ts derives from these terms, so the page's address check passes.
  const ARBITRUM = {
    ...MAIN_OPTION,
    optionId: "0x285391c5b8b001b41a459f4011b40661d4c83c871d3f0d7881682bbced83a1c1",
    chainId: 421614,
    token: "0x75faf114eafb1bdbe2f0316df893fd58ce46aa4d",
    receiveAddress: "0x1109f4fabb1748c2ce1858b2aaf8442523cfeeb0",
  };
  for (const [name, status, recorded] of [
    ["SUCCESS", "SUCCESS", LIVE.optionId],
    ["REFUNDED", "REFUNDED", LIVE.optionId],
    ["paid on another option first", "SUCCESS", ARBITRUM.optionId],
  ] as const)
    test(`the receipt names what the payer paid with only once 1Click delivered (${name})`, async ({
      page,
    }) => {
      const named = name === "SUCCESS";
      await page.clock.install({ time: NOW });
      await mockInvoice(page, {
        ...LIVE,
        options: [...LIVE.options, ARBITRUM],
        optionLocked: true,
        // The invoice reads as the option money was recorded on.
        ...(recorded === ARBITRUM.optionId
          ? {
              chainId: ARBITRUM.chainId,
              token: ARBITRUM.token,
              receiveAddress: ARBITRUM.receiveAddress,
            }
          : {}),
        optionId: recorded,
        paymentStatus: "paid",
        settlementStatus: "pending",
        paidAt: "2026-10-10T12:05:00Z",
        deposits: [
          {
            txHash: `0x${"3".repeat(64)}`,
            logIndex: 0,
            amount: "1250000000",
            blockNumber: 100,
            blockTime: "2026-10-10T12:04:00Z",
            status: "confirmed",
            late: false,
            paid: "1250000000",
            blocksLeft: 0,
            blocksTotal: 0,
            secondsLeft: 0,
          },
        ],
        crossChain: kept(quote("1263000000"), {
          status,
          depositSeenAt: "2026-10-10T12:01:00Z",
          convertedAt: status === "SUCCESS" ? "2026-10-10T12:03:00Z" : null,
        }),
      });
      await page.goto(`/pay/${PAY}`);
      await expect(page.getByRole("link", { name: "Download receipt" })).toBeVisible();
      await expect(page.getByText("Paid with")).toHaveCount(named ? 1 : 0);
      await expect(page.getByText("1,263.00 USDT on Tron")).toHaveCount(named ? 1 : 0);
    });

  test("a reload shows a kept quote only against the refund address this tab typed", async ({
    page,
  }) => {
    await page.clock.install({ time: NOW });
    await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
      `forwend:cross:${LIVE.invoiceId}`,
      JSON.stringify({ assetId: TRON_USDT, refundTo: REFUND }),
    ] as const);
    // This tab asked with REFUND: the kept quote shows again after a reload, checked again.
    await mockInvoice(page, { ...LIVE, crossChain: kept(quote("1263000000"), {}) });
    await page.goto(`/pay/${PAY}`);
    await expect(page.getByText(DEPOSIT_ADDRESS)).toBeVisible();

    // The api keeps a quote 1Click signed with another refund address: it never shows.
    const attacker = "TAttackerRefund11111111111111111111";
    const theirs = signedQuote({
      recipient: BASE_RECEIVE,
      amount: "1250000000",
      amountIn: "1263000000",
      originAsset: TRON_USDT,
      refundTo: attacker,
      depositAddress: DEPOSIT_ADDRESS,
    });
    await page.unroute("**/api/v1/invoices/*");
    await mockInvoice(page, {
      ...LIVE,
      crossChain: kept(quote("1263000000"), { refundTo: attacker, signed: theirs }),
    });
    await page.reload();
    await expect(
      page.getByRole("alert").filter({ hasText: "We could not check this address" }),
    ).toBeVisible();
    await expect(page.getByText(DEPOSIT_ADDRESS)).toHaveCount(0);
  });

  test("a quote this tab kept still shows after the payee turned new quotes off (R-240)", async ({
    page,
  }) => {
    await page.clock.install({ time: NOW });
    await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
      `forwend:cross:${LIVE.invoiceId}`,
      JSON.stringify({ assetId: TRON_USDT, refundTo: REFUND }),
    ] as const);
    await mockInvoice(page, {
      ...LIVE,
      crossChainOn: false,
      crossChain: kept(quote("1263000000"), {}),
    });
    await page.goto(`/pay/${PAY}`);
    await expect(page.getByText(DEPOSIT_ADDRESS)).toBeVisible();
    // Once its price ends, a new one is refused: the payer is told to pay directly, not to try again.
    const off = {
      status: 422,
      json: { error: { code: "crosschain_unavailable", message: "the payee turned it off" } },
    };
    await page.route(`**/api/v1/invoices/${PAY}/crosschain/quotes`, (route) => route.fulfill(off));
    await page.clock.runFor(15 * 60_000);
    await page.getByRole("button", { name: "Get new price" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "isn't available for this payment now" }),
    ).toBeVisible();
    // An address showed: leaving takes two presses (R-68). They go back a step, which asks for a price again.
    await page.route(/\/crosschain\/price/, (route) => route.fulfill(off));
    await page.getByRole("button", { name: "Change", exact: true }).click();
    await expect(page.getByText(DEPOSIT_ADDRESS)).toBeVisible();
    await page.getByRole("button", { name: "Confirm change" }).click();
    await expect(page.getByText(DEPOSIT_ADDRESS)).toHaveCount(0);
    // Back to the Base option, the switch offers no new quote.
    await page.getByRole("radio", { name: "Stablecoin" }).click();
    await expect(page.getByRole("button", { name: "Show address" })).toBeVisible();
    await expect(anotherToken(page)).toHaveCount(0);
  });

  test("a new tab doesn't open a kept quote once the payee turned new quotes off (R-240)", async ({
    page,
  }) => {
    await page.clock.install({ time: NOW });
    await mockInvoice(page, {
      ...LIVE,
      crossChainOn: false,
      crossChain: kept(quote("1263000000"), {}),
    });
    await page.goto(`/pay/${PAY}`);
    await expect(page.getByRole("button", { name: "Show address" })).toBeVisible();
    // The other-token box stays shut: it would ask for a price this tab can't get.
    await expect(page.getByLabel("Refund address on Tron")).toHaveCount(0);
    await expect(page.getByText(DEPOSIT_ADDRESS)).toHaveCount(0);
    await expect(anotherToken(page)).toHaveCount(0);
  });

  test("a reload shows no kept quote for another token than this tab asked for", async ({
    page,
  }) => {
    await page.clock.install({ time: NOW });
    await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
      `forwend:cross:${LIVE.invoiceId}`,
      JSON.stringify({ assetId: "nep141:eth.omft.near", refundTo: REFUND }),
    ] as const);
    await mockInvoice(page, { ...LIVE, crossChain: kept(quote("1263000000"), {}) });
    await routeCrossChain(page, [quote("1263000000")]);
    await page.goto(`/pay/${PAY}`);
    await expect(page.getByLabel("Refund address on Tron")).toBeVisible();
    await expect(page.getByText(DEPOSIT_ADDRESS)).toHaveCount(0);
  });

  test("a new tab asks for the refund address before it shows a kept quote", async ({ page }) => {
    await page.clock.install({ time: NOW });
    await mockInvoice(page, { ...LIVE, crossChain: kept(quote("1263000000"), {}) });
    await routeCrossChain(page, [quote("1263000000")]);
    await page.goto(`/pay/${PAY}`);
    await expect(page.getByLabel("Refund address on Tron")).toHaveValue("");
    await expect(page.getByText(DEPOSIT_ADDRESS)).toHaveCount(0);
    await page.getByLabel("Refund address on Tron").fill(REFUND);
    await page.getByRole("button", { name: "Show address" }).click();
    await expect(page.getByText(DEPOSIT_ADDRESS)).toBeVisible();
  });
});

/** The invoice read's crossChain for quote q, as the api keeps it (R-235). */
function kept(q: ReturnType<typeof quote>, change: Record<string, unknown>) {
  return {
    quoteId: q.quoteId,
    assetId: TRON_USDT,
    blockchain: "tron",
    symbol: "USDT",
    decimals: 6,
    refundTo: REFUND,
    amountIn: "1263000000",
    status: "PENDING_DEPOSIT",
    deposited: "1263000000",
    delivered: null,
    refunded: null,
    originTxs: [],
    destinationTxs: [],
    shownUntil: q.shownUntil,
    deadline: "2026-10-10T13:00:00Z",
    depositSeenAt: null,
    convertedAt: null,
    signed: q.signed,
    ...change,
  };
}
