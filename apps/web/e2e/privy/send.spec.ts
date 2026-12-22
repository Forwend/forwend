import { type ChildProcess, spawn } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { parseEnv } from "node:util";
import { expect, type Page, test } from "@playwright/test";
import { freshCode, signIn } from "./session";

// Sent comes from the worker's watcher (R-212), so this file runs one beside the api. Without the email key it sends
// no email.
let worker: ChildProcess | undefined;
// Its own sign-in: a send needs one from the last 15 minutes (D-49), and earlier files' sign-ins make the shared
// session's older than the account's latest.
const fresh = "test-results/send-session.json";
test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/sign-in");
  await signIn(page);
  await expect(page).toHaveURL("/app", { timeout: 30_000 });
  await context.storageState({ path: fresh });
  await context.close();
  const {
    RESEND_API_KEY: _,
    EXECUTOR_PRIVATE_KEY: __,
    ...env
  } = parseEnv(readFileSync("../backend/.env", "utf8")) as Record<string, string>;
  worker = spawn("go", ["run", "./cmd/worker"], {
    cwd: "../backend",
    env: { ...process.env, ...env },
    stdio: "ignore",
    detached: true,
  });
});
test.afterAll(() => {
  rmSync(fresh, { force: true });
  // go run starts the worker as its child: end the whole group.
  if (worker?.pid) process.kill(-worker.pid, "SIGTERM");
});

/** The open sheet: its name is the current step's title. */
const sheet = (page: Page) => page.locator("dialog[open]");

/** A screenshot once the step's slide, its height and the check mark have finished. */
async function shot(page: Page, path: string, fullPage = false) {
  // The longest is the check mark: its circle, then its tick, each on duration-slow (400 ms).
  await page.waitForTimeout(900);
  await page.screenshot({ path, fullPage });
}

/** Stops at once when the wallet holds nothing: these tests move real testnet tokens. */
async function requireFunds(page: Page) {
  const empty = sheet(page).getByText("This wallet holds nothing to send yet.");
  const choices = sheet(page).getByRole("region", { name: "What to send" }).getByRole("button");
  await expect(choices.first().or(empty)).toBeVisible();
  if (await empty.isVisible())
    throw new Error(
      "The test account's wallets hold no testnet tokens; a new dev database gives it new, empty ones. Send Base Sepolia USDC to its Personal profile and Arc testnet USDC to E2E shop.",
    );
}

/** The network named, or else the first the wallet can send; with only one, the sheet skips the choice. */
async function pickMoney(page: Page, screenshot?: string, network?: RegExp) {
  await expect(sheet(page)).toHaveAccessibleName(/^(What to send|Amount)$/);
  if ((await sheet(page).getAttribute("aria-label")) === "What to send") {
    await requireFunds(page);
    if (screenshot) await shot(page, screenshot);
    const choices = sheet(page).getByRole("region", { name: "What to send" }).getByRole("button");
    await (network ? choices.filter({ hasText: network }) : choices).first().click();
  }
  await expect(sheet(page)).toHaveAccessibleName("Amount");
}

// Sent shows once the transfer is in a block, but the wallet's next send on that network waits until the block is
// confirmed. Until then the server answers send_in_progress, and the app asks to try again.
// Base Sepolia confirms a block up to four minutes after it is made.
async function toSummary(page: Page) {
  await expect
    .poll(
      async () => {
        const prepared = page.waitForResponse(
          (r) => r.request().method() === "POST" && new URL(r.url()).pathname.endsWith("/sends"),
          { timeout: 30_000 },
        );
        await sheet(page).getByRole("button", { name: "Continue" }).click();
        const answer = await prepared;
        return answer.status() === 409 ? (await answer.json()).error.code : "";
      },
      { timeout: 300_000, intervals: [5_000] },
    )
    .not.toBe("send_in_progress");
  await expect(sheet(page)).toHaveAccessibleName("Summary", { timeout: 20_000 });
}

// Send is held, not clicked: a press shorter than the hold does nothing.
async function holdSend(page: Page, name: RegExp) {
  const button = sheet(page).getByRole("button", { name });
  await expect(button).toBeEnabled({ timeout: 30_000 });
  // The sheet's height follows a new step, and a button that moves away from the pointer ends the hold.
  await expect
    .poll(() => sheet(page).evaluate((el) => el.getAnimations({ subtree: true }).length))
    .toBe(0);
  await button.hover();
  await page.mouse.down();
  await page.waitForTimeout(1_400);
  await page.mouse.up();
}

// R-137: after the hold, a stale session gets Confirm it's you as its own step; a full code confirms with no click,
// and the send is signed.
async function confirmIfAsked(page: Page) {
  const code = sheet(page).getByRole("textbox", { name: "Code" });
  const progress = sheet(page).getByRole("heading", { name: /^(Sending|Sent)$/ });
  await expect(code.or(progress)).toBeVisible({ timeout: 30_000 });
  if (await code.isVisible()) {
    await expect(sheet(page)).toHaveAccessibleName("Confirm it's you");
    await expect(sheet(page)).toContainText("Didn't get it?", { timeout: 20_000 });
    await code.fill(await freshCode());
  }
}

test("Transfer moves testnet money to the owner's other profile and follows it to Sent", async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const context = await browser.newContext({ storageState: fresh });
  const page = await context.newPage();
  await page.goto("/app");
  const balance = page.getByRole("region", { name: "Total balance" });
  await balance.getByRole("button", { name: /^Transfer/ }).click();

  // R-213: Transfer opens on the owner's other profiles.
  await expect(sheet(page)).toHaveAccessibleName("Transfer");
  await sheet(page)
    .getByRole("region", { name: "Your profiles" })
    .getByRole("button")
    .first()
    .click();
  await pickMoney(page, "../../docs/runs/f425-transfer-asset-1440.png");
  await sheet(page).getByRole("textbox", { name: "Amount" }).fill("0.01");
  // D-121: the wallet pays its own fee in the token, on testnets too.
  await expect(
    sheet(page)
      .getByText(/^≈ .* (USDC|OUSD)$/)
      .first(),
  ).toBeVisible({ timeout: 20_000 });
  await expect(sheet(page).getByText("Free", { exact: true })).toHaveCount(0);
  await expect(sheet(page).getByText(/ available$/)).toBeVisible();
  await shot(page, "../../docs/runs/f425-transfer-amount-1440.png");

  // The Summary the server checked: Privy shows nothing of its own.
  await toSummary(page);
  await shot(page, "../../docs/runs/f425-transfer-review-1440.png");
  await holdSend(page, /^Hold to transfer 0\.01 [A-Z]+$/);
  await confirmIfAsked(page);

  // R-214: signed with Privy in the browser, then Sent once the watcher records the transfer.
  await expect(sheet(page).getByRole("heading", { name: /^(Sending|Sent)$/ })).toBeVisible({
    timeout: 60_000,
  });
  const explorer = sheet(page).getByRole("link", { name: /^View on / });
  await expect(explorer).toBeVisible();
  // R-215: the list behind the sheet has the transaction at once, as Sending or as its recorded transfer, well
  // before its 15 s poll.
  const hash = (await explorer.getAttribute("href"))?.split("/tx/")[1] ?? "";
  expect(hash).toMatch(/^0x[0-9a-f]{64}$/);
  await expect(
    page.getByRole("region", { name: "Recent transactions" }).locator(`a[href$="${hash}"]`).first(),
  ).toBeAttached({ timeout: 6_000 });
  await expect(sheet(page).getByRole("heading", { name: "Sent" })).toBeVisible({
    timeout: 150_000,
  });
  await shot(page, "../../docs/runs/f425-transfer-sent-1440.png");
  await sheet(page).getByRole("button", { name: "Done" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await context.close();
});

test("Send to a new address warns and asks to check the address before it can be signed", async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const context = await browser.newContext({ storageState: fresh });
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app");
  await page
    .getByRole("region", { name: "Total balance" })
    .getByRole("button", { name: /^Send/ })
    .click();
  await sheet(page)
    .getByRole("button", { name: /^Wallet address/ })
    .click();
  // Continue waits for a valid address.
  await expect(sheet(page)).toHaveAccessibleName("Wallet address");
  const address = sheet(page).getByRole("textbox", { name: "Wallet address" });
  const next = sheet(page).getByRole("button", { name: "Continue" });
  await expect(next).toBeDisabled();
  await shot(page, "../../docs/runs/f430-address-390.png");
  // A whole address that isn't valid says so at once: here one letter of the checksum is wrong.
  await address.fill("0x000000000000000000000000000000000000dEAD");
  await expect(sheet(page).getByRole("alert")).toHaveText("This isn't a valid wallet address.");
  await expect(next).toBeDisabled();
  await sheet(page).getByRole("button", { name: "Clear address" }).click();
  await expect(address).toHaveValue("");
  await address.fill("0x000000000000000000000000000000000000dEaD");
  await expect(sheet(page).getByRole("alert")).toHaveCount(0);
  await shot(page, "../../docs/runs/f430-address-filled-390.png");
  await next.click();
  await pickMoney(page);
  await sheet(page).getByRole("textbox", { name: "Amount" }).fill("0.01");
  await toSummary(page);

  const send = sheet(page).getByRole("button", { name: /^Hold to send 0\.01 [A-Z]+$/ });
  await expect(sheet(page).getByText("You haven't sent to this address before.")).toBeVisible();
  await expect(send).toBeDisabled();
  await shot(page, "../../docs/runs/f425-send-review-390.png", true);
  // The Summary shortens the address. A look-alike can match its start and end, so the tooltip has it whole.
  await sheet(page).getByRole("button", { name: "0x0000…dead" }).hover();
  await expect(page.getByRole("tooltip")).toHaveText("0x000000000000000000000000000000000000dead");
  await sheet(page).getByRole("checkbox", { name: "I checked the address" }).check();
  await expect(send).toBeEnabled();
  // Closing gives the unsigned send up; nothing is signed.
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await context.close();
});

// R-216: on Arc the wallet pays its gas in the USDC it sends. The test account's merchant
// profile, E2E shop, must hold Arc testnet USDC.
test("On Arc the wallet pays its own fee in USDC, shown before the send, and the send reaches Sent", async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const context = await browser.newContext({ storageState: fresh });
  const page = await context.newPage();
  await page.goto("/app");
  await expect(page.getByRole("region", { name: "Total balance" })).toBeVisible();
  await page
    .getByRole("banner")
    .getByRole("button", { name: /^Search or jump to/ })
    .click();
  const search = page.getByRole("dialog", { name: "Search" });
  await search.getByRole("combobox").fill("E2E shop");
  await search.getByRole("option", { name: /^Switch to E2E shop \(Merchant\)/ }).click();
  await expect(
    page.getByRole("banner").getByRole("button", { name: "Send", exact: true }),
  ).toBeVisible();
  await page.getByRole("banner").getByRole("button", { name: "Send", exact: true }).click();
  await sheet(page)
    .getByRole("region", { name: "Your profiles" })
    .getByRole("button", { name: /^Personal/ })
    .click();
  await pickMoney(page, undefined, /Arc Testnet/);
  // The fee is the wallet's own, an estimate in USDC; the review adds the total.
  await expect(sheet(page).getByText(/^≈ \d+\.\d{4} USDC$/)).toBeVisible({ timeout: 20_000 });
  await sheet(page).getByRole("textbox", { name: "Amount" }).fill("0.01");
  await shot(page, "../../docs/runs/f427-arc-amount-1440.png");
  await toSummary(page);
  await expect(sheet(page).getByText("Free", { exact: true })).toHaveCount(0);
  await expect(sheet(page).getByText("Total", { exact: true })).toBeVisible();
  await shot(page, "../../docs/runs/f427-arc-review-1440.png");
  await holdSend(page, /^Hold to (send|transfer) 0\.01 USDC$/);
  await confirmIfAsked(page);
  await expect(sheet(page).getByRole("link", { name: "View on ArcScan" })).toBeVisible({
    timeout: 60_000,
  });
  await expect(sheet(page).getByRole("heading", { name: "Sent" })).toBeVisible({
    timeout: 150_000,
  });
  await shot(page, "../../docs/runs/f427-arc-sent-1440.png");
  await context.close();
});

// R-137: a sign-in elsewhere makes this session stale; Forwend's emailed code confirms it in place, and the send goes
// on without signing out.
test("A stale session confirms it's you with Forwend's emailed code, and the send goes on", async ({
  browser,
}) => {
  test.setTimeout(600_000);
  // A session of its own: the shared one may have confirmed a code in an earlier test, which keeps it fresh for 15
  // minutes whatever happens elsewhere.
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/sign-in");
  await signIn(page);
  await expect(page).toHaveURL("/app", { timeout: 30_000 });
  await expect(page.getByRole("region", { name: "Total balance" })).toBeVisible();
  const elsewhere = await browser.newContext();
  const other = await elsewhere.newPage();
  await other.goto("/sign-in");
  await signIn(other);
  await expect(other).toHaveURL("/app", { timeout: 30_000 });
  await elsewhere.close();

  await page
    .getByRole("region", { name: "Total balance" })
    .getByRole("button", { name: /^Transfer/ })
    .click();
  await sheet(page)
    .getByRole("region", { name: "Your profiles" })
    .getByRole("button")
    .first()
    .click();
  await pickMoney(page);
  await sheet(page).getByRole("textbox", { name: "Amount" }).fill("0.01");
  // The Summary needs no fresh sign-in: Confirm it's you comes only once Send is held, as its own step.
  await toSummary(page);
  const hold = /^Hold to transfer 0\.01 [A-Z]+$/;
  await holdSend(page, hold);
  await expect(sheet(page)).toHaveAccessibleName("Confirm it's you", { timeout: 20_000 });
  // Sent: the status line under the code says so, and offers a new code after the api's wait.
  await expect(sheet(page)).toContainText("Didn't get it? Resend in", { timeout: 20_000 });
  await shot(page, "../../docs/runs/f430-confirm-step-1440.png");
  // Back gives the confirm up for the Summary, with no error; holding again asks again.
  await sheet(page).getByRole("button", { name: "Back" }).click();
  await expect(sheet(page)).toHaveAccessibleName("Summary");
  await expect(sheet(page).getByRole("alert")).toHaveCount(0);
  await holdSend(page, hold);
  await expect(sheet(page)).toHaveAccessibleName("Confirm it's you", { timeout: 20_000 });
  await sheet(page)
    .getByRole("textbox", { name: "Code" })
    .fill(await freshCode());
  await expect(sheet(page).getByRole("link", { name: /^View on / })).toBeVisible({
    timeout: 60_000,
  });
  await expect(sheet(page).getByRole("heading", { name: "Sent" })).toBeVisible({
    timeout: 150_000,
  });
  await context.close();
});
