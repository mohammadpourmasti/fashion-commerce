import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { getDirection, LOCALE_COOKIE, localeMeta, type Locale } from "../src/shared/i18n/config";
import { dictionaries } from "../src/shared/i18n/dictionaries";

async function expectDocument(page: Page, locale: Locale) {
  const html = page.locator("html");
  await expect(html).toHaveAttribute("lang", locale);
  await expect(html).toHaveAttribute("dir", getDirection(locale));
  // The attribute must also take effect in layout, not just exist.
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).direction))
    .toBe(getDirection(locale));
}

function switcher(page: Page, locale: Locale) {
  // The footer has a language switcher too, so look inside the header only.
  return page.getByRole("banner").getByRole("navigation", { name: dictionaries[locale].nav.languageSwitch });
}

async function savedLocale(context: BrowserContext) {
  return (await context.cookies()).find((cookie) => cookie.name === LOCALE_COOKIE)?.value;
}

test.describe("text direction", () => {
  test("Persian (/fa) is RTL", async ({ page }) => {
    await page.goto("/fa");
    await expectDocument(page, "fa");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(dictionaries.fa.home.hero.one.title);
  });

  test("English (/en) is LTR", async ({ page }) => {
    await page.goto("/en");
    await expectDocument(page, "en");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(dictionaries.en.home.hero.one.title);
  });

  test("the brand link points at the current locale", async ({ page }) => {
    await page.goto("/en");
    const { wordmark, wordmarkLocal } = dictionaries.en.brand;
    await expect(page.getByRole("banner").getByRole("link", { name: `${wordmark} — ${wordmarkLocal}` })).toHaveAttribute(
      "href",
      "/en",
    );
  });
});

test.describe("language switching", () => {
  test("marks the current language and links to the other", async ({ page }) => {
    await page.goto("/en");
    const nav = switcher(page, "en");
    await expect(nav.getByRole("link", { name: localeMeta.en.nativeName })).toHaveAttribute(
      "aria-current",
      "true",
    );
    await expect(nav.getByRole("link", { name: localeMeta.fa.nativeName })).toHaveAttribute(
      "href",
      "/fa",
    );
  });

  test("English → Persian flips language, direction and copy", async ({ page }) => {
    await page.goto("/en");
    await switcher(page, "en").getByRole("link", { name: localeMeta.fa.nativeName }).click();

    await expect(page).toHaveURL(/\/fa$/);
    await expectDocument(page, "fa");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(dictionaries.fa.home.hero.one.title);
  });

  test("Persian → English flips back", async ({ page }) => {
    await page.goto("/fa");
    await switcher(page, "fa").getByRole("link", { name: localeMeta.en.nativeName }).click();

    await expect(page).toHaveURL(/\/en$/);
    await expectDocument(page, "en");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(dictionaries.en.home.hero.one.title);
  });

  test("remembers the choice in a cookie and uses it for /", async ({ page, context }) => {
    await page.goto("/en"); // browser default is en-US, so choose Persian explicitly
    await switcher(page, "en").getByRole("link", { name: localeMeta.fa.nativeName }).click();
    await expect(page).toHaveURL(/\/fa$/);

    const cookie = (await context.cookies()).find((c) => c.name === LOCALE_COOKIE);
    expect(cookie?.value).toBe("fa");

    await page.goto("/");
    await expect(page).toHaveURL(/\/fa$/);
  });

  // The Command Center shares the switcher; its sign-in page needs no database.
  for (const path of ["", "/admin/login"]) {
    test(`saves the choice in both directions from /{locale}${path}`, async ({ page, context }) => {
      await page.goto(`/en${path}`);
      for (const [from, to] of [["en", "fa"], ["fa", "en"]] as const) {
        const opened = page.waitForResponse(
          (response) => response.request().isNavigationRequest() && new URL(response.url()).pathname === `/${to}${path}`,
        );
        await switcher(page, from).getByRole("link", { name: localeMeta[to].nativeName }).click();
        // The server must save it: Safari keeps a cookie written by a script for only 7 days,
        // which the cookie's value or expiry in this browser cannot show.
        const header = await (await opened).headerValue("set-cookie");
        expect(header).toContain(`${LOCALE_COOKIE}=${to};`);
        expect(header).toContain("Max-Age=31536000");
        await expect(page).toHaveURL(new RegExp(`/${to}${path}$`));
        await expectDocument(page, to);
        expect(await savedLocale(context)).toBe(to);
      }
      await page.goto("/");
      await expect(page).toHaveURL(/\/en$/);
    });
  }

  test("saves the choice when the link is opened in a new tab", async ({ page, context }) => {
    await page.goto("/en");
    const opened = context.waitForEvent("page");
    await switcher(page, "en").getByRole("link", { name: localeMeta.fa.nativeName }).click({ modifiers: ["ControlOrMeta"] });
    const tab = await opened;
    await expect(tab).toHaveURL(/\/fa$/);
    expect(await savedLocale(context)).toBe("fa");
  });

  test("saves the language chosen on the bilingual 404 page", async ({ page, context }) => {
    for (const [from, to] of [["en", "fa"], ["fa", "en"]] as const) {
      await page.goto(`/${from}/no-such-page`);
      expect(await savedLocale(context)).toBe(from);
      await page.locator(`a[href="/${to}"]`).click();
      await expect(page).toHaveURL(new RegExp(`/${to}$`));
      expect(await savedLocale(context)).toBe(to);
    }
  });

  test("queued prefetches of the previous language do not undo the choice", async ({ page, context }) => {
    test.slow();
    // Next.js sends a few prefetches at a time, so the rest of a page's queue can leave the browser
    // after the visitor has chosen another language. This test forces that order: hold the English
    // page's first prefetches, choose Persian in a new tab (the English page stays open, so its
    // queue is not cancelled), then release them. The Persian page's own prefetches stay blocked,
    // so they cannot repair the cookie.
    const held: (() => void)[] = [];
    const lateRequests: Promise<unknown>[] = [];
    let chosen = false;

    await context.route(
      (url) => /^\/(en|fa)(\/|$)/.test(url.pathname),
      async (route) => {
        if (!route.request().headers()["next-router-prefetch"]) return route.continue();
        if (new URL(route.request().url()).pathname.startsWith("/fa")) return; // never answered
        if (!chosen) await new Promise<void>((release) => held.push(release));
        else lateRequests.push(route.request().response()); // only /en paths get here
        return route.continue();
      },
    );

    await page.goto("/en");
    await expect.poll(() => held.length).toBeGreaterThan(0);
    const opened = context.waitForEvent("page");
    await switcher(page, "en").getByRole("link", { name: localeMeta.fa.nativeName }).click({ modifiers: ["ControlOrMeta"] });
    await expect(await opened).toHaveURL(/\/fa$/);
    expect(await savedLocale(context)).toBe("fa");

    chosen = true;
    for (const release of held) release();
    // The queue is empty when every late request is answered and no new one follows. Without a late
    // request the test would prove nothing, so it must see at least one.
    let seen = 0;
    await expect
      .poll(
        async () => {
          await Promise.all(lateRequests);
          const settled = lateRequests.length > 0 && lateRequests.length === seen;
          seen = lateRequests.length;
          return settled;
        },
        { intervals: [500], timeout: 15_000 },
      )
      .toBe(true);
    expect(await savedLocale(context)).toBe("fa");

    await context.unrouteAll({ behavior: "ignoreErrors" });
    await page.goto("/");
    await expect(page).toHaveURL(/\/fa$/);
  });
});
