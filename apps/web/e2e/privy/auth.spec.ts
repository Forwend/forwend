import { expect, test } from "@playwright/test";
import { code, email, signIn } from "./session";

test("a wrong email address is named before any code is sent", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByRole("textbox", { name: "Email" }).fill("not-an-email");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Enter an email like name@example.com." }),
  ).toBeVisible();
});

test("a wrong code is named on the code field, with no other error", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  const wrong = code === "000000" ? "111111" : "000000";
  await page.getByRole("textbox", { name: "Code" }).fill(wrong);
  await expect(page.getByRole("alert").filter({ hasText: "Wrong or expired code." })).toBeVisible();
  await expect(page.getByText("Google sign-in did not finish")).toHaveCount(0);
});

test("a cancelled passkey prompt is named, and the other ways to sign in stay usable", async ({
  page,
}) => {
  // The browser's passkey prompt, cancelled by the user.
  await page.addInitScript(() => {
    const prompts = window as unknown as { passkeyPrompts: number };
    prompts.passkeyPrompts = 0;
    navigator.credentials.get = () => {
      prompts.passkeyPrompts++;
      return Promise.reject(new DOMException("The operation was cancelled.", "NotAllowedError"));
    };
  });
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Sign in with passkey" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Passkey sign-in did not finish." }),
  ).toBeVisible();
  // The error came from the passkey prompt itself, not from Privy failing before it.
  expect(
    await page.evaluate(() => (window as unknown as { passkeyPrompts: number }).passkeyPrompts),
  ).toBe(1);
  await expect(page).toHaveURL("/sign-in");
  await expect(page.getByRole("button", { name: "Sign in with passkey" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Email me a code" })).toBeEnabled();
});

test("a signed-out visit to /app goes to sign-in", async ({ page }) => {
  await page.goto("/app");
  await expect(page).toHaveURL("/sign-in");
});

test("the Privy test account signs in, with no WalletConnect request, and lands in the app shell with its personal profile", async ({
  page,
}) => {
  const walletConnect: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).host.includes("walletconnect")) walletConnect.push(request.url());
  });
  await page.goto("/sign-in");
  const signedUp = page.waitForResponse(
    (r) => r.url().endsWith("/api/v1/me") && r.request().method() === "POST",
  );
  await signIn(page);
  await expect(page).toHaveURL("/app", { timeout: 30_000 });
  // 201 on the account's first run, 200 on every later one.
  expect([200, 201]).toContain((await signedUp).status());

  const sidebar = page.locator("aside");
  await expect(sidebar.getByRole("button", { name: /^Switch profile: Personal/ })).toBeVisible();
  expect(walletConnect).toEqual([]);

  const header = page.getByRole("banner");
  // The owner's Send opens the Send sheet (R-213).
  await header.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.locator("dialog[open]")).toHaveAccessibleName(/^(Send|Wallet address)$/);
  await page.keyboard.press("Escape");
  await header.getByRole("button", { name: /^Notifications/ }).click();
  await expect(
    page.getByRole("menu").getByText("Notifications").filter({ visible: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+k");
  const search = page.getByRole("dialog", { name: "Search" });
  await expect(search).toBeVisible();
  await search.getByRole("combobox").fill("assets");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/app/balances");
  await sidebar.getByRole("link", { name: "Overview", exact: true }).click();

  const theme = await page.locator("html").getAttribute("data-theme");
  await sidebar.getByRole("button", { name: /^Account: / }).click();
  await page.getByRole("menuitemcheckbox", { name: "Dark mode" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", theme ?? "");
  await page.keyboard.press("Escape");

  await page.reload();
  await sidebar.getByRole("button", { name: /^Switch profile/ }).click();
  await expect(page.getByRole("menuitemradio", { name: "Personal" })).toHaveCount(1);
  await page.keyboard.press("Escape");

  await page.route("**/api/v1/me", (route) => route.fulfill({ status: 500 }));
  await page.reload();
  // Next.js adds its own route announcer alert; pick ours by its text.
  await expect(
    page.getByRole("alert").filter({ hasText: "We could not load your profiles" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/sign-in");
  await page.unroute("**/api/v1/me");
  await page.goto("/app");
  await expect(page).toHaveURL("/sign-in");
});
