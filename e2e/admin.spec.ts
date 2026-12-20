import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import { expect, test, type Locator, type Page } from "@playwright/test";
import { Client } from "pg";
import sharp from "sharp";

/**
 * The Command Center (ADR-037).
 *
 * The first group needs no database: it proves the admin fails closed. The second signs in for
 * real and runs only when the server has a prepared database and these are set:
 *   E2E_OWNER_EMAIL, E2E_EDITOR_EMAIL (a catalog_editor), E2E_STAFF_PASSWORD (both accounts).
 * `npm run test:e2e:admin` prepares a throwaway database and sets them (CI's admin-e2e job does
 * this). CI's other e2e run has no database: it skips the second group and runs the first.
 */
const owner = process.env.E2E_OWNER_EMAIL;
const editor = process.env.E2E_EDITOR_EMAIL;
const password = process.env.E2E_STAFF_PASSWORD;
const hasDatabase = Boolean(owner && editor && password);

/** Request headers for a full page and for what the browser fetches when a link is followed. */
const PAGE_AND_NAVIGATION: Record<string, string>[] = [{}, { RSC: "1" }];

const copy = {
  fa: { dir: "rtl", signIn: "ورود کارکنان", email: "ایمیل", password: "گذرواژه", submit: "ورود", toggle: "فهرست", overview: "نمای کلی", menu: "بخش‌های مرکز فرماندهی", products: "محصولات", unavailable: "مرکز فرماندهی در حال حاضر در دسترس نیست." },
  en: { dir: "ltr", signIn: "Staff sign-in", email: "Email", password: "Password", submit: "Sign in", toggle: "Menu", overview: "Overview", menu: "Command Center sections", products: "Products", unavailable: "The Command Center is not available right now." },
} as const;

async function signIn(page: Page, email: string, secret: string, locale: "fa" | "en" = "en") {
  const text = copy[locale];
  await page.goto(`/${locale}/admin/login`);
  await page.getByLabel(text.email).fill(email);
  await page.getByLabel(text.password).fill(secret);
  // Enter submits: the form must not need a mouse.
  await page.getByLabel(text.password).press("Enter");
}

/** The hidden fields that a browser without JavaScript sends with a form, read from the page as it was served. */
async function formFields(page: Page, form: string): Promise<Record<string, string>> {
  const fields = await page.locator(`${form} input[type="hidden"]`).evaluateAll((inputs) => (inputs as HTMLInputElement[]).map((input) => [input.name, input.value] as const));
  expect(fields.length).toBeGreaterThan(1);
  return Object.fromEntries(fields);
}

/** Presses Tab until the focus is on `target`, and checks that the focus can be seen there. */
async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 25 && !(await target.evaluate((element) => element === document.activeElement)); i += 1) await page.keyboard.press("Tab");
  await expect(target).toBeFocused();
  const outline = await target.evaluate((element) => {
    const style = getComputedStyle(element);
    return style.outlineStyle === "none" ? 0 : parseFloat(style.outlineWidth);
  });
  expect(outline).toBeGreaterThan(0);
}

test.describe("admin without a database", () => {
  for (const locale of ["fa", "en"] as const) {
    test(`shows the ${locale} sign-in page without the store's header`, async ({ page }) => {
      await page.goto(`/${locale}/admin/login`);
      await expect(page.locator("html")).toHaveAttribute("dir", copy[locale].dir);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(copy[locale].signIn);
      await expect(page.getByLabel(copy[locale].password)).toHaveAttribute("type", "password");
      await expect(page.locator('a[href$="/cart"]')).toHaveCount(0);
      await page.setViewportSize({ width: 320, height: 640 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
    });
  }

  test("sends the security headers on admin pages only", async ({ request }) => {
    for (const path of ["/fa/admin", "/en/admin/login", "/en/admin/products"]) {
      const headers = (await request.get(path)).headers();
      expect(headers["content-security-policy"], path).toContain("frame-ancestors 'none'");
      expect(headers["content-security-policy"], path).not.toContain("unsafe-eval");
      expect(headers["x-frame-options"], path).toBe("DENY");
      expect(headers["cache-control"], path).toContain("no-store");
    }
    expect((await request.get("/en/women")).headers()["content-security-policy"]).toBeUndefined();
  });

  test("shows no section when access cannot be checked", async ({ page }) => {
    test.skip(hasDatabase, "this server can check access");
    for (const path of ["/en/admin", "/en/admin/products", "/en/admin/audit"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(copy.en.unavailable);
      await expect(page.getByRole("navigation", { name: "Command Center sections" })).toHaveCount(0);
      // Neither the visible title nor a link names a section, and the page offers to check again.
      await expect(page).not.toHaveTitle(/Products|Activity log/);
      await page.getByRole("link", { name: "Try again" }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(copy.en.unavailable);
    }
  });

  test("says that sign-in is unavailable, keeps the email and never the password", async ({ page }) => {
    test.skip(hasDatabase, "this server can sign in");
    await signIn(page, "staff@example.com", "not a real password");
    const alert = page.locator("#login-message");
    await expect(alert).toContainText("Sign-in is not available");
    await expect(alert).toBeFocused();
    await expect(page.getByLabel(copy.en.email)).toHaveValue("staff@example.com");
    await expect(page.getByLabel(copy.en.password)).toHaveValue("");
    expect(await page.context().cookies()).not.toContainEqual(expect.objectContaining({ name: "session" }));
  });
});

test.describe("admin with a prepared database", () => {
  test.skip(!hasDatabase, "needs E2E_OWNER_EMAIL, E2E_EDITOR_EMAIL and E2E_STAFF_PASSWORD");
  // One account's failures share one counter, so these run one after another.
  test.describe.configure({ mode: "serial" });

  test("sends an anonymous visitor to the sign-in page", async ({ page }) => {
    for (const path of ["/en/admin", "/en/admin/products"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/en\/admin\/login$/);
    }
  });

  for (const locale of ["fa", "en"] as const) {
    test(`signs the owner in and out in ${locale}`, async ({ page, context }) => {
      await signIn(page, owner!, password!, locale);
      await expect(page).toHaveURL(new RegExp(`/${locale}/admin$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(copy[locale].overview);
      await expect(page.locator("nav li").filter({ has: page.locator(`a[href^="/${locale}/admin/"]`) })).toHaveCount(8);

      const session = (await context.cookies()).find((cookie) => cookie.name === "session")!;
      expect(session).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
      await page.goto(`/${locale}/admin/login`);
      await expect(page).toHaveURL(new RegExp(`/${locale}/admin$`));

      await page.locator("header form button").click();
      await expect(page).toHaveURL(new RegExp(`/${locale}/admin/login$`));
      expect((await context.cookies()).some((cookie) => cookie.name === "session")).toBe(false);

      // Signing out ends the session on the server: putting the old cookie back does not help.
      await context.addCookies([session]);
      await page.goto(`/${locale}/admin`);
      await expect(page).toHaveURL(new RegExp(`/${locale}/admin/login$`));
    });
  }

  for (const locale of ["fa", "en"] as const) {
    test(`fits narrow and wide screens in ${locale}, with the menu behind a button on narrow ones`, async ({ page }) => {
      const text = copy[locale];
      await page.setViewportSize({ width: 320, height: 640 });
      await signIn(page, owner!, password!, locale);
      await expect(page).toHaveURL(new RegExp(`/${locale}/admin$`));

      const menu = page.getByRole("navigation", { name: text.menu });
      const toggle = page.getByRole("button", { name: text.toggle });
      await expect(menu).toBeHidden();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await toggle.click();
      await expect(menu).toBeVisible();
      await expect(page.locator("header form button:visible")).toBeVisible();
      // Escape closes it and gives the focus back.
      await page.keyboard.press("Tab");
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      await expect(toggle).toBeFocused();

      await toggle.click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "open menu").toBe(0);
      // Following the link of the page already shown closes the menu and keeps the focus in the header.
      await menu.getByRole("link", { name: text.overview }).press("Enter");
      await expect(menu).toBeHidden();
      await expect(toggle).toBeFocused();

      await toggle.click();
      await menu.getByRole("link", { name: text.products }).click();
      await expect(page).toHaveURL(new RegExp(`/${locale}/admin/products$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(text.products);
      await expect(menu).toBeHidden();
      // The page that was left is kept but hidden; its menu must come back closed.
      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`/${locale}/admin$`));
      await expect(menu).toBeHidden();

      for (const width of [320, 768, 1024, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        for (const path of [`/${locale}/admin`, `/${locale}/admin/taxonomy`, `/${locale}/admin/account`]) {
          await page.goto(path);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${path} at ${width}`).toBe(0);
        }
      }
      await expect(menu).toBeVisible();
      await expect(toggle).toBeHidden();
    });
  }

  test("shows an editor only their sections, and refuses the others by address", async ({ page }) => {
    await signIn(page, editor!, password!);
    const menu = page.getByRole("navigation", { name: "Command Center sections" });
    await expect(menu.getByRole("link")).toHaveText(["Overview", "Products", "Images and media"]);
    // Each section has its own title, so a screen reader announces the move.
    for (const name of ["Products", "Images and media"]) {
      await menu.getByRole("link", { name }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
      // Next.js keeps the previous section mounted but hidden, so look inside the visible one.
      // Products and the picture library have their pages now (CC-3B, CC-3C).
      await expect(page.getByRole("region", { name: name === "Products" ? "Products" : "Picture library", exact: true })).toBeVisible();
      await expect(menu.getByRole("link", { name })).toHaveAttribute("aria-current", "page");
      await expect(page).toHaveTitle(`${name} — Command Center`);
    }
    // The server under test is a production one, so it shows no sample products (ADR-036).
    await menu.getByRole("link", { name: "Products" }).click();
    await expect(page.getByRole("region", { name: "Products", exact: true })).toBeVisible();
    await expect(page.locator("main:visible")).not.toContainText("Ava tailored blazer");
    await expect(page.getByRole("heading", { name: "Sample products" })).toHaveCount(0);

    for (const path of ["staff", "audit", "taxonomy"]) {
      await page.goto(`/en/admin/${path}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("You do not have access to this section.");
      await expect(page).toHaveTitle("Command Center");
    }
    await page.goto("/en/admin/nothing-here");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("This section does not exist.");
    await expect(page).toHaveTitle("Command Center");
  });

  test("sends nothing about a section the visitor may not open, in HTML or in client navigation data", async ({ page, request }) => {
    const hidden = /Activity log|Staff and roles|Categories and attributes/;
    for (const path of ["/en/admin", "/en/admin/audit", "/en/admin/products"]) {
      for (const headers of PAGE_AND_NAVIGATION) {
        const body = await (await request.get(path, { headers })).text();
        expect(body, path).not.toMatch(hidden);
        expect(body, path).not.toContain("Images and media");
        expect(body, path).not.toContain(owner!);
      }
    }
    await signIn(page, editor!, password!);
    await expect(page).toHaveURL(/\/en\/admin$/);
    for (const path of ["/en/admin", "/en/admin/audit", "/en/admin/products"]) {
      for (const headers of PAGE_AND_NAVIGATION) {
        const body = await (await page.context().request.get(path, { headers })).text();
        // The page for this person did arrive, so the next check is not about an empty answer.
        expect(body, path).toContain("Images and media");
        expect(body, path).not.toMatch(hidden);
      }
    }
  });

  test("refuses both forms when another site sends them, even with a matching Origin", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    const headers = (site: string) => ({ origin: new URL(baseURL!).origin, "sec-fetch-site": site });
    const sessions = async () => (await context.cookies()).filter((cookie) => cookie.name === "session").length;

    await page.goto("/en/admin/login");
    const login = { ...(await formFields(page, "form:has(#login-password)")), email: owner!, password: password! };
    const refused = await context.request.post("/en/admin/login", { multipart: login, headers: headers("cross-site"), maxRedirects: 0 });
    expect(await refused.text()).toContain("This request could not be verified.");
    expect(await sessions()).toBe(0);
    // The same request from the site itself works, so only its origin was the reason.
    expect((await context.request.post("/en/admin/login", { multipart: login, headers: headers("same-origin"), maxRedirects: 0 })).status()).toBe(303);
    expect(await sessions()).toBe(1);

    await page.goto("/en/admin");
    // Without JavaScript the streamed panel is in the page but not put in place, so this is its only form.
    const signOut = await formFields(page, "form");
    const kept = await context.request.post("/en/admin", { multipart: signOut, headers: headers("cross-site"), maxRedirects: 0 });
    expect(await kept.text()).toContain("Sign-out did not work. You are still signed in.");
    expect(await sessions()).toBe(1);
    expect((await context.request.post("/en/admin", { multipart: signOut, headers: headers("same-origin"), maxRedirects: 0 })).status()).toBe(303);
    expect(await sessions()).toBe(0);
    await context.close();
  });

  for (const locale of ["fa", "en"] as const) {
    test(`can be used with the keyboard alone in ${locale}`, async ({ page }) => {
      const text = copy[locale];
      await signIn(page, editor!, password!, locale);
      await expect(page).toHaveURL(new RegExp(`/${locale}/admin$`));
      await page.reload();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(text.overview);

      await page.keyboard.press("Tab");
      const skip = page.locator('a[href="#main"]:visible');
      await expect(skip).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("main:visible")).toBeFocused();

      await page.reload();
      const menu = page.getByRole("navigation", { name: text.menu });
      await expect(menu).toBeVisible();
      await tabTo(page, menu.getByRole("link", { name: text.products }));
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/${locale}/admin/products$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(text.products);

      await page.reload();
      await expect(menu).toBeVisible();
      await tabTo(page, page.locator("header form button:visible"));
      await page.keyboard.press("Space");
      await expect(page).toHaveURL(new RegExp(`/${locale}/admin/login$`));
    });
  }

  test("lets the owner build the store's structure: categories, colours, sizes and brands", async ({ page }) => {
    await signIn(page, owner!, password!);
    await expect(page).toHaveURL(/\/en\/admin$/);
    await page.goto("/en/admin/taxonomy");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Categories and attributes");
    const unique = Date.now().toString(36);

    async function add(panel: string, fields: Record<string, string>) {
      const form = page.getByRole("region", { name: panel, exact: true }).locator("form").last();
      for (const [name, value] of Object.entries(fields)) await form.locator(`[name="${name}"]`).fill(value);
      await form.getByRole("button").click();
      await expect(form.getByRole("status")).toHaveText("Added.");
    }

    await add("Categories", { nameFa: `پالتو ${unique}`, nameEn: `Coats ${unique}` });
    await add("Colours", { nameFa: `زرشکی ${unique}`, nameEn: `Wine ${unique}`, swatch: "#6b252d" });
    await add("Sizes", { nameFa: `L-${unique}` });
    await add("Sizes", { nameFa: `M-${unique}` });
    await add("Brands", { nameFa: `آونور ${unique}` });
    const categories = page.getByRole("region", { name: "Categories", exact: true });
    const sizes = page.getByRole("region", { name: "Sizes", exact: true });
    await expect(categories).toContainText(`Coats ${unique}`);
    await expect(page.getByRole("region", { name: "Colours", exact: true })).toContainText(`Wine ${unique}`);

    // A size name may appear once per list; the second one is refused with a sentence, not added.
    const addSize = sizes.locator("form").last();
    await addSize.locator('[name="nameFa"]').fill(`m-${unique}`);
    await addSize.getByRole("button").click();
    await expect(addSize.getByRole("alert")).toContainText("This list already has a choice with this name.");

    // Sizes can be put in the order shoppers should see: M moves above L.
    const sizeNames = () => sizes.locator("li > div > span.font-medium").allInnerTexts();
    await sizes.locator("li").filter({ hasText: `M-${unique}` }).getByRole("button", { name: /^Move up/ }).click();
    await expect.poll(async () => (await sizeNames()).filter((n) => n.endsWith(unique))).toEqual([`M-${unique}`, `L-${unique}`]);

    // A Persian name is required; the browser says so before anything is sent.
    const form = categories.locator("form").last();
    await form.locator('[name="nameEn"]').fill("Only English");
    await form.getByRole("button").click();
    expect(await form.locator('[name="nameFa"]').evaluate((input: HTMLInputElement) => input.validity.valueMissing)).toBe(true);

    // Renaming keeps the item and shows the new name.
    const row = () => categories.locator("li").filter({ hasText: `${unique}` }).first();
    await row().locator("summary").click();
    await row().locator('details [name="nameEn"]').fill(`Outerwear ${unique}`);
    await row().locator("details").getByRole("button").click();
    await expect(row().locator("details").getByRole("status")).toHaveText("Saved.");
    await expect(categories).toContainText(`Outerwear ${unique}`);

    // Archiving keeps the item, with an "Archived" badge, and restoring brings it back.
    await row().getByRole("button", { name: /^Archive/ }).click();
    await expect(row().locator("span", { hasText: /^Archived$/ })).toBeVisible();
    await row().getByRole("button", { name: /^Restore/ }).click();
    await expect(row().getByRole("button", { name: /^Archive/ })).toBeVisible();
    await expect(row().locator("span", { hasText: /^Archived$/ })).toHaveCount(0);
  });

  test("lets the owner make a product with colours, sizes, prices and stock", async ({ page }) => {
    // The longest journey in the file: many saves and an image upload, close to the default 30 s on a busy machine.
    test.slow();
    await signIn(page, owner!, password!);
    await expect(page).toHaveURL(/\/en\/admin$/);
    const unique = Date.now().toString(36);

    // The structure the product needs: a category, a colour and two sizes.
    await page.goto("/en/admin/taxonomy");
    async function add(panel: string, fields: Record<string, string>) {
      const form = page.getByRole("region", { name: panel, exact: true }).locator("form").last();
      for (const [name, value] of Object.entries(fields)) await form.locator(`[name="${name}"]`).fill(value);
      await form.getByRole("button").click();
      await expect(form.getByRole("status")).toHaveText("Added.");
    }
    // The first category is one of the store's collections, so its products appear on that page of the shop.
    const categoryForm = page.getByRole("region", { name: "Categories", exact: true }).locator("form").last();
    await categoryForm.locator('[name="nameFa"]').fill(`کت ${unique}`);
    await categoryForm.locator('[name="nameEn"]').fill(`Jackets ${unique}`);
    await categoryForm.locator('[name="collection"]').selectOption({ label: "Women" });
    await categoryForm.getByRole("button").click();
    await expect(categoryForm.getByRole("status")).toHaveText("Added.");
    // A collection can have one category only: "Women" is no longer offered.
    await expect(categoryForm.locator('[name="collection"] option', { hasText: "Women" })).toHaveCount(0);
    await add("Colours", { nameFa: `شتری ${unique}`, nameEn: `Camel ${unique}`, swatch: "#b58a5c" });
    await add("Sizes", { nameFa: `S-${unique}` });
    await add("Sizes", { nameFa: `M-${unique}` });

    // Create: the editor of the new product opens.
    await page.goto("/en/admin/products");
    const create = page.getByRole("region", { name: "Add a product" }).locator("form");
    await create.locator('[name="nameFa"]').fill(`کت آوا ${unique}`);
    await create.locator('[name="nameEn"]').fill(`Ava blazer ${unique}`);
    await create.locator('[name="categoryId"]').selectOption({ label: `Jackets ${unique}` });
    await create.getByRole("button").click();
    await expect(page).toHaveURL(/\/en\/admin\/products\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Ava blazer ${unique}`);

    // Colours and sizes make one combination each.
    const options = page.getByRole("region", { name: "Colours and sizes" }).locator("form");
    await options.getByLabel(`Camel ${unique}`, { exact: true }).check();
    await options.getByLabel(`S-${unique}`, { exact: true }).check();
    await options.getByLabel(`M-${unique}`, { exact: true }).check();
    await options.getByRole("button").click();
    await expect(options.getByRole("status")).toContainText("Saved.");
    const rows = page.getByRole("region", { name: "Price and stock" }).locator("li");
    await expect(rows).toHaveCount(2);

    // Price and stock per combination; Persian digits and separators are fine.
    const first = rows.first().locator("form");
    await first.locator('[name="price"]').fill("۴٬۸۵۰٬۰۰۰");
    await first.locator('[name="stock"]').fill("12");
    await first.getByRole("button").click();
    await expect(first.getByRole("status")).toHaveText("Saved.");
    // An earlier price that is not higher is refused, with a sentence.
    const second = rows.nth(1).locator("form");
    await second.locator('[name="price"]').fill("1000");
    await second.locator('[name="compareAt"]').fill("900");
    await second.getByRole("button").click();
    await expect(second.getByRole("alert")).toContainText("The price before discount must be higher than the price.");

    await page.reload();
    await expect(rows.first().locator('[name="price"]')).toHaveValue("4850000");
    await expect(rows.first().locator('[name="stock"]')).toHaveValue("12");

    // Publishing needs an image and prices; the page says so before anyone presses Publish.
    const publishing = page.getByRole("region", { name: "Publishing" });
    await expect(publishing).toContainText("At least one image");
    await expect(publishing).toContainText("Combinations without a price: 1");
    await expect(publishing.getByRole("button", { name: "Publish" })).toHaveAttribute("aria-disabled", "true");

    // Saving only the price leaves the stock as it was.
    await rows.nth(1).locator('[name="compareAt"]').fill("");
    await rows.nth(1).locator('[name="price"]').fill("2,500,000");
    await rows.nth(1).locator("form").getByRole("button").click();
    await expect(rows.nth(1).locator("form").getByRole("status")).toHaveText("Saved.");
    await page.reload();
    await expect(rows.nth(1).locator('[name="stock"]')).toHaveValue("0");
    await expect(rows.first().locator('[name="stock"]')).toHaveValue("12");

    // Nothing ticked is refused unless "no colours or sizes" is chosen; this product already has its choices.
    await expect(page.getByRole("region", { name: "Colours and sizes" })).not.toContainText("No colours or sizes");

    // Pictures: a real one is accepted and shown; a text file with a picture name is refused in words.
    const images = page.getByRole("region", { name: "Images", exact: true });
    await images.locator('input[type="file"]').setInputFiles({ name: "notes.png", mimeType: "image/png", buffer: Buffer.from("this is not a picture") });
    await expect(images).toContainText("it is not a JPEG, PNG, WebP or AVIF picture");
    const picture = await sharp({ create: { width: 1200, height: 800, channels: 3, background: { r: 107, g: 37, b: 45 } } }).jpeg().withExif({ IFD0: { Copyright: "private owner" } }).toBuffer();
    await images.locator('input[type="file"]').setInputFiles({ name: "coat.jpg", mimeType: "image/jpeg", buffer: picture });
    await expect(images).toContainText("coat.jpg was added.");
    const thumb = images.getByRole("img").first();
    await expect(thumb).toBeVisible();
    const source = await thumb.getAttribute("src");
    expect(source).toMatch(/^\/media\/p\/[0-9a-f]{2}\/[0-9a-f]{64}-480\.webp$/);
    // The stored file is a plain WebP, served so that it can never run as a page, and nothing outside the store directory is reachable.
    const served = await page.request.get(source!);
    expect(served.status()).toBe(200);
    expect(served.headers()["content-type"]).toBe("image/webp");
    expect(served.headers()["x-content-type-options"]).toBe("nosniff");
    expect((await sharp(await served.body()).metadata()).exif).toBeUndefined();
    for (const path of ["/media/p/00/nothing.webp", "/media/p/ab/x.svg", "/media/..%2f..%2fpackage.json", "/media/p/ab/x.html"]) {
      expect((await page.request.get(path)).status(), path).toBe(404);
    }
    // A second picture: it is added after the first, can be moved above it, and can be removed again.
    // The same picture sent twice is one picture, not two.
    const scarf = await sharp({ create: { width: 800, height: 1000, channels: 3, background: { r: 200, g: 180, b: 150 } } }).png().toBuffer();
    await images.locator('input[type="file"]').setInputFiles({ name: "scarf.png", mimeType: "image/png", buffer: scarf });
    await expect(images).toContainText("scarf.png was added.");
    await expect(images.getByRole("listitem").filter({ hasText: "Picture 2" })).toBeVisible();
    await images.locator('input[type="file"]').setInputFiles({ name: "scarf-again.png", mimeType: "image/png", buffer: scarf });
    await expect(images).toContainText("scarf-again.png was added.");
    await expect(images.getByRole("listitem").filter({ hasText: /Picture [0-9]/ })).toHaveCount(1);
    await images.getByRole("button", { name: /^Move up/ }).click();
    await expect(images.locator("li p").nth(1)).toHaveText("Other view"); // refreshed: the scarf is first
    // After the move the scarf is the main picture; remove it, and the coat is main again.
    await images.getByRole("listitem").filter({ hasText: "Main picture" }).getByRole("button", { name: /^Remove/ }).click();
    await expect(images.getByRole("status").filter({ hasText: "Picture removed from this product." })).toBeVisible();
    await expect(images.getByRole("img")).toHaveCount(1); // the list has been refreshed: one picture is left
    await expect(images.getByRole("listitem").filter({ hasText: /Picture [0-9]/ })).toHaveCount(0);

    // The first picture is the front one, and the product can now be published.
    await expect(images.locator("p", { hasText: /^Front$/ })).toBeVisible();
    const publishAfter = page.getByRole("region", { name: "Publishing" });
    await expect(publishAfter).not.toContainText("At least one image");
    await publishAfter.getByRole("button", { name: "Publish" }).click();
    await expect(publishAfter.getByRole("status").first()).toHaveText("Published.", { timeout: 15_000 });
    // A published product keeps its last picture.
    await expect(images.getByRole("button", { name: /^Remove/ })).toHaveCount(0);

    // A discount: a wrong value and a date that does not exist are refused in words; a right one runs,
    // and the product page shows what it makes of the price. Paused, it stops applying.
    const editorUrl = page.url();
    await page.goto("/en/admin/discounts");
    const addDiscount = page.getByRole("region", { name: "Add a discount" }).locator("form");
    await addDiscount.locator('[name="name"]').fill(`Winter ${unique}`);
    await addDiscount.locator('[name="value"]').fill("95");
    await addDiscount.locator('[name="endsOn"]').fill("2026-02-30");
    await addDiscount.getByRole("button").click();
    await expect(addDiscount.getByRole("alert")).toContainText("A percentage is a whole number from 1 to 90.");
    await expect(addDiscount.getByRole("alert")).toContainText("One of the dates is not a real date.");
    await addDiscount.locator('[name="value"]').fill("۱۰");
    await addDiscount.locator('[name="endsOn"]').fill("");
    await addDiscount.getByRole("button").click();
    await expect(addDiscount.getByRole("status")).toHaveText("Discount added.");
    const discount = page.getByRole("region", { name: "All discounts" }).getByRole("listitem").filter({ hasText: `Winter ${unique}` });
    await expect(discount).toContainText("10% off");
    await expect(discount).toContainText("Running");
    await page.goto(editorUrl);
    const priced = page.getByRole("region", { name: "Price and stock" }).locator("li").first();
    await expect(priced).toContainText(`With the discount “Winter ${unique}”: 4,365,000 toman`);

    // The shop shows the same price: the card on the collection page, then the product page, where the
    // size decides the price and what is in stock. Nothing can be ordered yet, and the page says so.
    const firstIsSmall = (await page.getByRole("region", { name: "Price and stock" }).locator("li").first().textContent())!.includes(`S-${unique}`);
    await page.goto("/en/women");
    const card = page.getByRole("link").filter({ hasText: `Ava blazer ${unique}` });
    await expect(card).toContainText("4,365,000 Toman");
    await expect(card.locator("s")).toContainText("4,850,000 Toman");
    await expect(card.locator("img")).toHaveAttribute("src", /^\/media\/p\/[0-9a-f]{2}\/[0-9a-f]{64}-480\.webp$/);
    await card.click();
    await expect(page).toHaveURL(/\/en\/products\//);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Ava blazer ${unique}`);
    const price = page.getByRole("status").filter({ hasText: "Toman" });
    // Only one size can be bought, so the price is that size's, not "from" a lower one that is sold out.
    await expect(price).toContainText("4,365,000 Toman");
    await expect(price).not.toContainText("From");
    await expect(price).toContainText("Choose your options to see what is in stock.");
    const inStockSize = firstIsSmall ? `S-${unique}` : `M-${unique}`;
    const emptySize = firstIsSmall ? `M-${unique}` : `S-${unique}`;
    await expect(page.getByText(`${emptySize}`, { exact: true }).locator("xpath=..")).toContainText("(Sold out)");
    await page.getByText(inStockSize, { exact: true }).click();
    await expect(price).toContainText("4,365,000 Toman");
    await expect(price).toContainText("In stock");
    await expect(price).toContainText(`Discount: Winter ${unique}`);
    await page.getByText(emptySize, { exact: true }).click();
    await expect(price).toContainText("Sold out");
    await expect(page.getByText("Ordering online is not open yet.")).toBeVisible();
    await expect(page.locator('img[src^="/media/p/"]').first()).toBeVisible();

    await page.goto("/en/admin/discounts");
    await discount.getByRole("button", { name: /^Pause/ }).click();
    await expect(discount).toContainText("Paused");
    await page.goto(editorUrl);
    await expect(priced.locator('[name="price"]')).toHaveValue("4850000");
    await expect(priced).not.toContainText("With the discount");
    // Paused, the shop is back to the normal price, with nothing crossed out.
    await page.goto("/en/women");
    await expect(card).toContainText("4,850,000 Toman");
    await expect(card.locator("s")).toHaveCount(0);

    // Card-to-card orders. The owner enters the card and opens ordering; the number is a published test number.
    await page.goto("/en/admin/payment");
    const payment = page.getByRole("region", { name: "Card-to-card payment" });
    await expect(payment).toContainText("Ordering is closed");
    await payment.locator('[name="cardNumber"]').fill("4111 1111 1111 1112");
    await payment.locator('[name="holderName"]').fill("Test Holder");
    await payment.locator('[name="shipping"]').fill("50000");
    await payment.locator('[name="enabled"]').check();
    await payment.getByRole("button", { name: "Save" }).click();
    await expect(payment.getByRole("alert")).toContainText("This is not a valid card number.");
    await payment.locator('[name="cardNumber"]').fill("4111 1111 1111 1111");
    await payment.locator('[name="holderName"]').fill("Test Holder");
    await payment.locator('[name="shipping"]').fill("50000");
    await payment.locator('[name="enabled"]').check();
    await payment.getByRole("button", { name: "Save" }).click();
    await expect(payment.getByRole("alert")).toContainText("enter how shoppers can reach you");
    await payment.locator('[name="cardNumber"]').fill("4111 1111 1111 1111");
    await payment.locator('[name="holderName"]').fill("Test Holder");
    await payment.locator('[name="shipping"]').fill("50000");
    await payment.locator('[name="contact"]').fill("shop-test-contact");
    await payment.locator('[name="notifyPhone"]').fill("12");
    await payment.getByRole("button", { name: "Save" }).click();
    await expect(payment.getByRole("alert")).toContainText("Enter your mobile number like 09121234567");
    await payment.locator('[name="notifyPhone"]').fill("09350000000");
    await payment.locator('[name="verifyPhone"]').check();
    await payment.locator('[name="enabled"]').check();
    await payment.getByRole("button", { name: "Save" }).click();
    await expect(payment).toContainText("Ordering is open");

    // The shopper: pick the size, put it in the bag, give an address, see the card, enter the tracking number.
    await page.goto("/en/women");
    await card.click();
    const addToBag = page.getByRole("button", { name: "Add to bag" });
    await expect(addToBag).toBeDisabled();
    await page.getByText(inStockSize, { exact: true }).click();
    await addToBag.click();
    await expect(page.getByText("Added to your bag.")).toBeVisible();
    await page.getByRole("link", { name: "View bag" }).click();
    await expect(page).toHaveURL(/\/en\/cart$/);
    await expect(page.getByRole("link", { name: `Ava blazer ${unique}`, exact: true })).toBeVisible();
    await expect(page.getByText("4,900,000 Toman")).toBeVisible();
    await page.getByRole("link", { name: "Continue to delivery details" }).click();
    await expect(page).toHaveURL(/\/en\/checkout$/);
    const place = page.getByRole("button", { name: "Place the order and see the card number" });
    await place.click();
    await expect(page.getByText("Enter the recipient's name.")).toBeVisible();
    await page.getByLabel("Full name of the recipient").fill("Sara Test");
    await page.getByLabel("Mobile number").fill("۰۹۱۲۱۲۳۴۵۶۷");
    await page.getByLabel("City").fill("Tehran");
    await page.getByLabel("Postal code (10 digits)").fill("1234567890");
    await page.getByLabel("Full address").fill("Test street 1");
    // The number is confirmed with a code that is "texted" to the outbox file.
    await place.click();
    await expect(page.getByText("Confirm this mobile number with the code we text you first.")).toBeVisible();
    await page.getByRole("button", { name: "Send a code to this number" }).click();
    await expect(page.getByText("A code was sent to this number by text message.")).toBeVisible();
    const texts = () => readFileSync(process.env.E2E_SMS_OUTBOX ?? "", "utf8").trim().split("\n").map((line) => JSON.parse(line) as { to: string; template: string; tokens: string[] });
    const sentCode = texts().filter((m) => m.template === "otp" && m.to === "09121234567").at(-1)?.tokens[0] ?? "";
    expect(sentCode).toMatch(/^\d{6}$/);
    await page.getByLabel("Code from the text message").fill(sentCode === "000000" ? "111111" : "000000");
    await page.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(page.getByText("This code is wrong or has expired.")).toBeVisible();
    await page.getByLabel("Code from the text message").fill(sentCode);
    await page.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(page.getByText("Your mobile number is confirmed.")).toBeVisible();
    await place.click();
    await expect(page).toHaveURL(/\/en\/orders\/[A-Za-z0-9_-]{43}$/);
    const orderUrl = page.url();
    await expect(page.getByText("Waiting for your payment")).toBeVisible();
    await expect(page.getByText("4111 1111 1111 1111")).toBeVisible();
    await expect(page.getByText("That is 49,000,000 rial")).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy in rial" })).toBeVisible();
    await expect(page.getByText("shop-test-contact")).toBeVisible();
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
    await page.getByLabel("Tracking number of your transfer").fill("12");
    await page.getByRole("button", { name: "I have paid" }).click();
    await expect(page.getByText("Enter the tracking number from your bank's receipt")).toBeVisible();
    await page.getByLabel("Tracking number of your transfer").fill("۹۸۷۶۵۴");
    await page.getByRole("button", { name: "I have paid" }).click();
    await expect(page.getByText("We are checking your payment")).toBeVisible();
    // The owner's number was texted the order number and the total in toman.
    expect(texts().filter((m) => m.template === "order")).toEqual([{ to: "09350000000", template: "order", tokens: ["1001", "4900000"] }]);
    // Once reported, the card number is no longer on the page.
    await expect(page.getByText("4111 1111 1111 1111")).toHaveCount(0);

    // The owner finds it, confirms the money arrived, and the piece leaves the stock.
    await page.goto("/en/admin/orders?state=payment_review");
    await page.getByRole("region", { name: "Check payment" }).getByRole("link", { name: "Order 1001" }).click();
    await expect(page.getByRole("region", { name: "Deliver to" })).toContainText("09121234567");
    const orderPayment = page.getByRole("region", { name: "Payment" });
    await expect(orderPayment).toContainText("987654");
    await orderPayment.getByRole("button", { name: "I received the money, confirm" }).click();
    await expect(orderPayment.getByRole("button", { name: "Mark as sent" })).toBeVisible();
    await page.goto(editorUrl);
    await expect(priced.locator('[name="stock"]')).toHaveValue("11");
    await page.goto("/en/admin/orders");
    await page.getByRole("link", { name: "Order 1001" }).click();
    await page.getByRole("button", { name: "Mark as sent" }).click();
    await expect(page.getByText("This order has been sent.")).toBeVisible();
    await page.goto(orderUrl);
    await expect(page.getByText("Your parcel is on its way.")).toBeVisible();

    // A shopper who paid but came back after the time ran out: no card any more, but the tracking number is still taken.
    await page.goto("/en/women");
    await card.click();
    await page.getByText(inStockSize, { exact: true }).click();
    await addToBag.click();
    await page.getByRole("link", { name: "View bag" }).click();
    await page.getByRole("link", { name: "Continue to delivery details" }).click();
    await page.getByLabel("Full name of the recipient").fill("Late Test");
    await page.getByLabel("Mobile number").fill("09127654321");
    await page.getByLabel("City").fill("Tehran");
    await page.getByLabel("Postal code (10 digits)").fill("1234567890");
    await page.getByLabel("Full address").fill("Test street 2");
    await page.getByRole("button", { name: "Send a code to this number" }).click();
    await expect(page.getByText("A code was sent to this number by text message.")).toBeVisible();
    const lateCode = texts().filter((m) => m.template === "otp" && m.to === "09127654321").at(-1)?.tokens[0] ?? "";
    await page.getByLabel("Code from the text message").fill(lateCode);
    await page.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(page.getByText("Your mobile number is confirmed.")).toBeVisible();
    await place.click();
    await expect(page).toHaveURL(/\/en\/orders\/[A-Za-z0-9_-]{43}$/);
    const database = new Client({ connectionString: process.env.DATABASE_URL });
    await database.connect();
    try {
      await database.query("UPDATE orders SET expires_at = now() - interval '1 minute' WHERE number = 1002");
    } finally {
      await database.end();
    }
    await page.reload();
    await expect(page.getByText("The time to pay has ended")).toBeVisible();
    await expect(page.getByText("4111 1111 1111 1111")).toHaveCount(0);
    await page.getByLabel("Tracking number of your transfer").fill("555666");
    await page.getByRole("button", { name: "I have paid" }).click();
    await expect(page.getByText("We are checking your payment")).toBeVisible();

    // The first shopper comes back without the link: signs in with a code texted to the number, sees the order, and signs out.
    await page.goto("/en/account/orders/1001");
    await expect(page.getByText("Your sign-in has ended.")).toBeVisible();
    // A minute has to pass between two codes for one number; this test does not wait for it.
    const clockDatabase = new Client({ connectionString: process.env.DATABASE_URL });
    await clockDatabase.connect();
    try {
      await clockDatabase.query("UPDATE phone_codes SET created_at = created_at - interval '2 minutes' WHERE phone = '09121234567'");
    } finally {
      await clockDatabase.end();
    }
    await page.goto("/en/account");
    await page.getByLabel("Mobile number").fill("۰۹۱۲۱۲۳۴۵۶۷");
    await page.getByRole("button", { name: "Send me a code" }).click();
    await expect(page.getByText("A code was sent to this number by text message.")).toBeVisible();
    const signInCode = texts().filter((m) => m.template === "otp" && m.to === "09121234567").at(-1)?.tokens[0] ?? "";
    await page.getByLabel("Code from the text message").fill(signInCode === "000000" ? "111111" : "000000");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText("This code is wrong or has expired.")).toBeVisible();
    await page.getByLabel("Code from the text message").fill(signInCode);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Your orders" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Order 1001/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Order 1002/ })).toHaveCount(0);
    await page.getByRole("link", { name: /Order 1001/ }).click();
    await expect(page.getByRole("heading", { name: "Order 1001" })).toBeVisible();
    await expect(page.getByText("Your parcel is on its way.")).toBeVisible();
    await page.goto("/en/account/orders/1002");
    await expect(page.getByText("This order was not found.")).toBeVisible();
    await page.goto("/en/account");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByLabel("Mobile number")).toBeVisible();

    // Switched off again, the shop takes no orders.
    await page.goto("/en/admin/payment");
    await payment.locator('[name="enabled"]').uncheck();
    await payment.getByRole("button", { name: "Save" }).click();
    await expect(payment).toContainText("Ordering is closed");
    await page.goto("/en/women");
    await card.click();
    await expect(page.getByText("Ordering online is not open yet.")).toBeVisible();

    // A product with one version only: no colours or sizes to change later, and no button that cannot work.
    await page.goto("/en/admin/products");
    const single = page.getByRole("region", { name: "Add a product" }).locator("form");
    await single.locator('[name="nameFa"]').fill(`شال ${unique}`);
    await single.locator('[name="categoryId"]').selectOption({ label: `Jackets ${unique}` });
    await single.getByRole("button").click();
    await expect(page).toHaveURL(/\/en\/admin\/products\/[0-9a-f-]{36}$/);
    const singleOptions = page.getByRole("region", { name: "Colours and sizes" }).locator("form");
    await singleOptions.getByRole("button").click();
    await expect(singleOptions.getByRole("alert")).toContainText("Tick at least one colour or size");
    await singleOptions.getByLabel("No colours or sizes: this product comes in one version only").check();
    await singleOptions.getByRole("button").click();
    await expect(page.getByRole("region", { name: "Price and stock" }).locator("li")).toHaveCount(1);
    await expect(singleOptions.getByRole("button")).toHaveCount(0);

    // The list shows it, and finds it by name.
    await page.goto(`/en/admin/products?q=${encodeURIComponent(`Ava blazer ${unique}`)}`);
    await expect(page.getByRole("region", { name: "Products", exact: true }).getByRole("link", { name: `Ava blazer ${unique}`, exact: true })).toBeVisible();

    // All of it is in the log, under the names things had. Invisible direction marks surround each name.
    await page.goto("/en/admin/audit");
    const log = page.getByRole("region", { name: "Recent activity" });
    const mark = ".?";
    const named = `${mark}Ava blazer ${unique}${mark}`;
    await expect(log).toContainText(new RegExp(`created the product ${named}`));
    await expect(log).toContainText(new RegExp(`published ${named}`));
    await expect(log).toContainText(new RegExp(`priced ${named} — ${mark}AV[0-9A-F]{8}-[0-9]{2}${mark} at ${mark}4,850,000 Toman`));
    await expect(log).toContainText(new RegExp(`changed the stock of ${named}.* from 0 to 12`));
    await expect(log).toContainText(new RegExp(`paused the discount ${mark}Winter ${unique}${mark} \\(${mark}10%`));
  });

  test("lets the owner add a staff member, give a role, disable the account, and see it in the log", async ({ page }) => {
    const email = `staff-${Date.now()}@example.com`;
    await signIn(page, owner!, password!);
    await expect(page).toHaveURL(/\/en\/admin$/);
    await page.goto("/en/admin/staff");
    const add = page.getByRole("region", { name: "Add a staff member" });
    await add.getByLabel("Email", { exact: true }).fill(email);
    await add.getByLabel("Starting password").fill("short");
    await add.getByRole("button", { name: "Add staff member" }).click();
    await expect(add).toContainText("The password is too short");
    await add.getByLabel("Email", { exact: true }).fill(email);
    await add.getByLabel("Starting password").fill(randomUUID());
    await add.getByRole("button", { name: "Add staff member" }).click();
    await expect(add).toContainText("The staff member was added");

    const list = page.getByRole("region", { name: "Staff", exact: true });
    const row = list.getByRole("listitem").filter({ hasText: email });
    await expect(row).toContainText("No role yet");
    await row.getByText("Change roles").click();
    await row.getByRole("checkbox", { name: "Stock keeper" }).check();
    await row.getByRole("button", { name: "Save roles" }).click();
    await expect(row).toContainText("Roles: Stock keeper");
    // Nobody is offered a way to disable their own account.
    await expect(list.getByRole("listitem").filter({ hasText: "You" }).getByRole("button", { name: /^Disable account/ })).toHaveCount(0);
    await row.getByRole("button", { name: /^Disable account/ }).click();
    await expect(row).toContainText("Disabled");

    await page.goto("/en/admin/audit");
    const log = page.getByRole("region", { name: "Recent activity" });
    // Names are wrapped in invisible direction marks, hence the single character around them.
    await expect(log).toContainText(new RegExp(`disabled the account .?${email}`));
    await expect(log).toContainText(new RegExp(`gave .?${email}.? the role .?Stock keeper`));
    await expect(log).toContainText(new RegExp(`added the account .?${email}`));
  });

  test("lets a staff member with no role replace the password the owner chose", async ({ page, browser }) => {
    test.slow(); // Several sign-ins and password hashes in one story.
    const email = `new-${Date.now()}@example.com`;
    const starting = randomUUID();
    const chosen = randomUUID();
    await signIn(page, owner!, password!);
    await expect(page).toHaveURL(/\/en\/admin$/);
    await page.goto("/en/admin/staff");
    const add = page.getByRole("region", { name: "Add a staff member" });
    await add.getByLabel("Email", { exact: true }).fill(email);
    await add.getByLabel("Starting password").fill(starting);
    await add.getByRole("button", { name: "Add staff member" }).click();
    await expect(add).toContainText("The staff member was added");

    const context = await browser.newContext();
    const person = await context.newPage();
    await signIn(person, email, starting);
    await expect(person).toHaveURL(/\/en\/admin$/);
    await person.getByRole("link", { name: "Change password" }).click();
    await expect(person).toHaveURL(/\/en\/admin\/account$/);
    // No role, so no sections: the way back is still there.
    await expect(person.getByRole("navigation", { name: "Command Center sections" }).getByRole("link")).toHaveText(["Overview"]);
    await expect(person.locator("main form")).toHaveAttribute("method", "post");
    const form = person.getByRole("region", { name: "Change password" });
    const fill = async (current: string, next: string, repeat: string) => {
      await form.getByLabel("Current password").fill(current);
      // The field's hint is part of its label.
      await form.getByLabel(/^New password(?! again)/).fill(next);
      await form.getByLabel("New password again").fill(repeat);
      await form.getByRole("button", { name: "Change password" }).click();
    };
    await fill(starting, chosen, `${chosen}x`);
    await expect(form).toContainText("The two new passwords are not the same.");
    await fill("not the starting password", chosen, chosen);
    await expect(form).toContainText("The current password is not correct.");
    // A long paste is refused, not cut to a password nobody knows.
    await fill(starting, "x".repeat(129), "x".repeat(129));
    await expect(form).toContainText("The password is too long.");
    await fill(starting, chosen, chosen);
    await expect(form).toContainText("Your password was changed.");
    // Nothing typed is left in the page, and this session goes on.
    await expect(form.getByLabel("Current password")).toHaveValue("");
    await person.reload();
    await expect(person.getByRole("heading", { level: 1 })).toHaveText("Your password");

    await person.locator("header form button").click();
    await expect(person).toHaveURL(/\/en\/admin\/login$/);
    await signIn(person, email, starting);
    await expect(person.locator("#login-message")).toHaveText("The email or password is not correct.");
    await signIn(person, email, chosen);
    await expect(person).toHaveURL(/\/en\/admin$/);
    await context.close();
  });

  test("refuses a wrong password with the same message as an unknown account", async ({ page }) => {
    for (const email of [editor!, "nobody@example.com"]) {
      await signIn(page, email, "definitely the wrong one");
      await expect(page.locator("#login-message")).toHaveText("The email or password is not correct.");
      await expect(page.getByLabel(copy.en.email)).toHaveValue(email);
      await expect(page).toHaveURL(/\/en\/admin\/login$/);
    }
  });

  // With Cache Components, Next.js keeps the pages of one root layout mounted but hidden after a
  // client navigation. Signing in and out must therefore be full page loads.
  test("leaves no password in the page after signing in, and nothing of the admin after signing out", async ({ page }) => {
    await signIn(page, owner!, password!);
    await expect(page).toHaveURL(/\/en\/admin$/);
    await expect(page.getByRole("heading", { name: copy.en.overview })).toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);

    await page.getByRole("link", { name: "Activity log" }).first().click();
    await expect(page).toHaveURL(/\/en\/admin\/audit$/);
    await page.locator("header form button:visible").click();
    await expect(page).toHaveURL(/\/en\/admin\/login$/);
    await expect(page.getByRole("heading", { name: copy.en.signIn })).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Activity log");

    await page.goBack();
    await expect(page).toHaveURL(/\/en\/admin\/login$/);
    await expect(page.locator("body")).not.toContainText("Activity log");
  });

  test("accepts a sign-in without JavaScript, then says that the panel needs it", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await signIn(page, owner!, password!);
    await expect(page).toHaveURL(/\/en\/admin$/);
    expect((await context.cookies()).some((cookie) => cookie.name === "session")).toBe(true);
    // Playwright's text locators skip <noscript>, even when the browser shows it.
    await expect(page.locator("noscript p")).toBeVisible();
    expect(await page.locator("main").first().innerText()).toContain("The Command Center needs JavaScript.");
    await context.close();
  });
});
