import { type Browser, expect, type Page, test } from "@playwright/test";
import { sidewaysScroll } from "./sideways";

test.describe("theme", () => {
  test("the theme script runs in <head>, before any page content", async ({ request }) => {
    const html = await (await request.get("/")).text();
    expect(html.indexOf('localStorage.getItem("fw-theme")')).toBeGreaterThan(-1);
    expect(html.indexOf('localStorage.getItem("fw-theme")')).toBeLessThan(html.indexOf("<body"));
  });

  for (const scheme of ["dark", "light"] as const) {
    test(`follows a ${scheme} system preference when nothing is saved`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme: scheme });
      const page = await context.newPage();
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
      await context.close();
    });
  }

  test("the theme switch changes the theme and the choice survives a reload", async ({
    browser,
  }) => {
    const context = await browser.newContext({ colorScheme: "light" });
    const page = await context.newPage();
    await page.goto("/docs");
    await page.getByRole("button", { name: "Switch to dark theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await context.close();
  });

  for (const [path, link] of [
    ["/", "Terms"],
    ["/sign-in", "Terms of Service"],
  ] as const) {
    test(`${path} stays light for a saved dark theme and hands it back on the next page`, async ({
      browser,
    }) => {
      const light = await openWithTheme(browser, "light", path);
      const lightLook = await pageLook(light);
      await light.context().close();

      const dark = await openWithTheme(browser, "dark", "/terms");
      const darkTerms = await pageLook(dark);
      expect(darkTerms).not.toEqual(lightLook);
      await dark.goto(path);
      expect(await pageLook(dark)).toEqual(lightLook);
      await expect(dark.locator("html")).toHaveAttribute("data-theme", "dark");
      expect(await dark.evaluate(() => localStorage.getItem("fw-theme"))).toBe("dark");

      await dark.getByRole("link", { name: link, exact: true }).first().click();
      await expect(dark).toHaveURL(/\/terms$/);
      await expect.poll(() => pageLook(dark)).toEqual(darkTerms);
      await dark.context().close();
    });
  }
});

test("app parts inside the light landing look the same under a saved dark theme", async ({
  browser,
}) => {
  const looks: string[][] = [];
  for (const theme of ["light", "dark"] as const) {
    const page = await openWithTheme(browser, theme, "/");
    looks.push(
      await page.evaluate(() =>
        [...document.querySelectorAll("main [class*='dark:']")].map((element) => {
          const style = getComputedStyle(element);
          return [
            style.color,
            style.backgroundColor,
            style.backgroundImage,
            style.borderColor,
          ].join();
        }),
      ),
    );
    await page.context().close();
  }
  expect(looks[0]?.length).toBeGreaterThan(0);
  expect(looks[1]).toEqual(looks[0]);
});

async function openWithTheme(browser: Browser, theme: "light" | "dark", path: string) {
  const context = await browser.newContext({ colorScheme: theme });
  await context.addInitScript((saved) => localStorage.setItem("fw-theme", saved), theme);
  const page = await context.newPage();
  await page.goto(path);
  return page;
}

/** The page canvas, its color scheme and the text color of the main content. */
function pageLook(page: Page) {
  return page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const main = document.querySelector("main");
    return [root.backgroundColor, root.colorScheme, main && getComputedStyle(main).color];
  });
}

test("the phone menu works by keyboard and closes after a destination is chosen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Menu", exact: true });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");

  const menu = page.getByRole("navigation", { name: "Mobile" });
  for (const [name, href] of [
    ["Use cases", "#use-cases"],
    ["Docs", "/docs"],
    ["Create account", "/sign-in"],
    ["Sign in", "/sign-in"],
  ] as const) {
    const link = menu.getByRole("link", { name, exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", href);
  }

  await page.keyboard.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeFocused();
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await menu.getByRole("link", { name: "Use cases", exact: true }).click();
  await expect(page).toHaveURL(/\/#use-cases$/);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#use-cases")).toBeInViewport();
});

for (const width of [360, 768]) {
  test(`at ${width}px the bar keeps only the logo and the menu button`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const bar = page.getByRole("navigation", { name: "Main" });
    await expect(bar.getByRole("button", { name: "Menu", exact: true })).toBeVisible();
    await expect(bar.getByRole("link")).toHaveCount(0);
    await expect(bar.getByRole("button")).toHaveCount(1);
  });
}

test("the open phone menu holds focus and the page, and stays out of reach when closed", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Menu", exact: true });
  await expect(page.getByRole("navigation", { name: "Mobile" })).toHaveCount(0);
  await toggle.click();
  const menu = page.getByRole("navigation", { name: "Mobile" });
  await expect(menu).toBeVisible();

  const links = await menu.getByRole("link").count();
  for (const target of await menu.getByRole("link").all()) {
    const box = await target.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  await toggle.focus();
  for (let step = 0; step < links; step += 1) await page.keyboard.press("Tab");
  await expect(menu.getByRole("link").last()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(toggle).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(menu.getByRole("link").last()).toBeFocused();

  await page.mouse.wheel(0, 600);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("navigation", { name: "Mobile" })).toHaveCount(0);
  await toggle.focus();
  await page
    .locator("#site-sheet a")
    .first()
    .evaluate((link: HTMLAnchorElement) => link.focus());
  await expect(toggle).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("#site-sheet :focus")).toHaveCount(0);
});

// The R-7 widths, common phones, and both sides of the 640, 820 and 900 px layout switches.
for (const width of [320, 360, 390, 640, 768, 820, 900, 1024, 1280, 1440, 1920]) {
  test(`the landing page fits a ${width}px viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    for (const section of ["#get-paid", "#use-cases", "#questions"]) {
      await page.locator(section).scrollIntoViewIfNeeded();
      expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    }
    await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  });
}

/** Whether the first and the second take of the hero show, once their motion ends. */
function takes(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll("h1 > [aria-hidden='true']")].map((take) => {
      if (take.getAnimations({ subtree: true }).length) return "moving";
      const shown =
        getComputedStyle(take).visibility === "visible" &&
        [take, ...take.children].every((part) => getComputedStyle(part).opacity === "1");
      return shown ? "shown" : "hidden";
    }),
  );
}

test("the hero takes turn in a loop without moving the page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toHaveAccessibleName("Money moves. You move forward.");
  const before = await title.boundingBox();
  await expect.poll(() => takes(page)).toEqual(["shown", "hidden"]);
  await expect.poll(() => takes(page), { timeout: 6_000 }).toEqual(["hidden", "shown"]);
  await expect.poll(() => takes(page), { timeout: 6_000 }).toEqual(["shown", "hidden"]);
  expect(await title.boundingBox()).toEqual(before);
});

test("the snapped hero holds the second take, and the loop resumes at the top", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect.poll(() => takes(page)).toEqual(["shown", "hidden"]);
  await page.mouse.wheel(0, 40);
  // Well inside the first take's turn, it is already on its way out.
  await expect.poll(async () => (await takes(page))[0], { timeout: 600 }).not.toBe("shown");
  await expect.poll(() => takes(page)).toEqual(["hidden", "shown"]);
  // Longer than a full turn of the loop: the card keeps the second take.
  await page.waitForTimeout(4_000);
  expect(await takes(page)).toEqual(["hidden", "shown"]);

  await page.mouse.wheel(0, -400);
  await expect.poll(() => takes(page), { timeout: 6_000 }).toEqual(["shown", "hidden"]);
});

test("on a phone no word of the snapped title shows through the bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto("/");
  await page.mouse.wheel(0, 40);
  await expect(page.locator(".hero.is-card")).toBeAttached();
  for (let top = 40; top <= 320; top += 20) {
    const shown = await page.evaluate(async (y) => {
      window.scrollTo(0, y);
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const bar = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
      return [...document.querySelectorAll("h1 > [aria-hidden='true']:last-child > *")]
        .filter((word) => word.getBoundingClientRect().top < bar)
        .filter((word) => getComputedStyle(word).opacity !== "0")
        .map((word) => `${word.textContent} at ${y}px`);
    }, top);
    expect(shown).toEqual([]);
  }
});

test("reduced motion shows the second take and every section still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect.poll(() => takes(page)).toEqual(["hidden", "shown"]);
  await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
  const motion = await page.evaluate(() => {
    function isLong(duration: string) {
      const seconds = Number.parseFloat(duration) / (duration.endsWith("ms") ? 1000 : 1);
      return seconds > 0.01;
    }
    return [...document.querySelectorAll("body *")]
      .filter((element) => {
        const style = getComputedStyle(element);
        return (
          (style.animationName !== "none" && style.animationDuration.split(",").some(isLong)) ||
          style.transitionDuration.split(",").some(isLong)
        );
      })
      .map((element) => `${element.tagName.toLowerCase()}.${element.getAttribute("class") ?? ""}`);
  });
  expect(motion).toEqual([]);
  await expect(page.locator("#questions")).toBeVisible();
});

test("product previews are real screens with sample data that take no focus", async ({ page }) => {
  await page.goto("/");
  const overview = page.getByRole("img", { name: /^Example Forwend overview/ });
  await expect(overview).toBeVisible();
  for (const text of ["Total balance", "18,734.20", "Pending payments", "Received", "My assets"]) {
    await expect(overview).toContainText(text);
  }
  await expect(page.getByText("Sample data", { exact: true })).toBeVisible();

  const features = page.locator("#get-paid");
  for (const [name, example] of [
    ["Invoices", /^Example invoice PDF/],
    ["Payment links", /^Example payment link page/],
    ["Checkout", /^Example hosted checkout/],
    ["Charge AI agents", /^Example route priced/],
  ] as const) {
    await features.getByRole("button", { name, exact: true }).click();
    const preview = features.getByRole("img", { name: example });
    await expect(preview).toBeVisible();
    await expect(preview).toHaveAccessibleName(/with sample data$/);
  }

  const examples = await page.locator("[role='img'][aria-label*='sample data' i]").all();
  expect(examples.length).toBeGreaterThan(5);
  for (const example of examples) {
    await expect(example.locator(":scope > [inert]")).toHaveCount(1);
  }
});

test("the landing works without JavaScript", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
    "Money moves. You move forward.",
  );
  expect(await takes(page)).toEqual(["hidden", "shown"]);
  await expect(page.getByRole("main")).toContainText("share a payment link or add checkout");
  await expect(
    page.getByRole("main").getByRole("link", { name: "Create account", exact: true }),
  ).toHaveAttribute("href", "/sign-in");
  await expect(page.getByRole("img", { name: /^Example Forwend overview/ })).toBeVisible();
  await expect(
    page.locator("#get-paid").getByRole("img", { name: /^Example invoice PDF/ }),
  ).toContainText("1,250.00 USDC");
  await context.close();
});

test("on a small phone the use-case tabs keep their whole labels and never overlap", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/#use-cases");
  const boxes = await page
    .getByRole("tablist", { name: "Who it is for" })
    .getByRole("tab")
    .evaluateAll((tabs: HTMLElement[]) =>
      tabs.map((tab) => ({
        left: tab.offsetLeft,
        right: tab.offsetLeft + tab.offsetWidth,
        whole: tab.scrollWidth <= tab.clientWidth,
      })),
    );
  expect(boxes).toHaveLength(4);
  let end = Number.NEGATIVE_INFINITY;
  for (const box of boxes) {
    expect(box.whole).toBe(true);
    expect(box.left).toBeGreaterThanOrEqual(end);
    end = box.right;
  }
  expect(await sidewaysScroll(page)).toBe(0);
});
