import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { demoColors, demoProducts } from "@/modules/commerce";

/**
 * Proves that a production build sends none of the sample catalogue (ADR-036) to browsers.
 *
 *   npm run check:demo-leak                                    scan the build in .next (last step of `npm run check`)
 *   npx tsx scripts/check-demo-leak.ts                         the same
 *   npx tsx scripts/check-demo-leak.ts http://localhost:3100   also fetch pages from a server running that build
 *
 * Run it after `next build` without APP_ENV (production). For the URL mode, serve that same build
 * with `next start` and no APP_ENV. It looks for every sample product's id (plain, quoted and
 * JSON-escaped), its shop URL, its Persian and English names, and the hex value of every sample colour
 * that is not also a brand colour in globals.css, in:
 *   - .next/static: every file a browser can download (JavaScript, CSS, media);
 *   - .next/server/app: the prerendered HTML, RSC and segment files served to browsers as they are;
 *   - live responses: the HTML document and the RSC payload of each page (what a full load and a
 *     client navigation fetch), and every script those documents load. Link prefetches are served
 *     from the prerendered segment files, which the build scan above already covers.
 * Live mode fails unless the server is this build (each script a page loads must be byte-identical
 * to the file in .next/static) and every response has the status a production server gives, so an
 * error page, a login prompt or a redirect can never pass for a clean page.
 * Server bundles (.next/server/chunks and the route code) legitimately contain the catalogue and are
 * not served to browsers, so they are not scanned.
 *
 * For a positive control, run the URL mode against the same build started with APP_ENV=preview and
 * CHECK_DEMO_LEAK_AUTH=user:password: it must report the sample products and exit with an error.
 */

/** Brand colours defined in the stylesheet; a sample colour that is also a brand colour proves nothing. */
const brandCss = readFileSync(join("src", "app", "globals.css"), "utf8").toLowerCase();

const markers = [
  ...new Set([
    ...demoProducts.flatMap((p) => [`"${p.id}"`, `\\"${p.id}\\"`, `/shop/${p.id}`, p.name.en, p.name.fa]),
    ...Object.values(demoColors).map((c) => c.hex.toLowerCase()).filter((hex) => !brandCss.includes(hex)),
  ]),
];

function filesUnder(dir: string, keep: (file: string) => boolean): string[] {
  if (!existsSync(dir)) return [];
  return (readdirSync(dir, { recursive: true, encoding: "utf8" }) as string[])
    .map((f) => join(dir, f))
    .filter((f) => statSync(f).isFile() && keep(f));
}

function found(text: string): string[] {
  return markers.filter((m) => text.includes(m));
}

function scanBuild(): string[] {
  const problems: string[] = [];
  const served = [
    ...filesUnder(join(".next", "static"), () => true),
    ...filesUnder(join(".next", "server", "app"), (f) => /\.(html|rsc|body)$/.test(f) || f.includes(".segments")),
  ];
  if (served.length === 0) problems.push("No build output found; run `next build` first.");
  for (const file of served) {
    const hits = found(readFileSync(file, "utf8"));
    if (hits.length) problems.push(`${relative(".", file)}: ${hits.slice(0, 5).join(", ")}${hits.length > 5 ? ` (+${hits.length - 5})` : ""}`);
  }
  console.log(`Scanned ${served.length} served build files for ${markers.length} markers.`);
  return problems;
}

/**
 * The pages to fetch and the status a production server answers with. With Cache Components the
 * demo-only pages (checkout, search, the sample product page) stream their not-found UI after the
 * response has started, so they answer 200; the proxy decides /products itself and answers 404.
 */
const PAGES: Record<string, number> = {
  "": 200,
  "/women": 200,
  "/children": 200,
  "/accessories": 200,
  "/underwear": 200,
  "/cart": 200,
  "/wishlist": 200,
  "/checkout": 200,
  "/search?q=blazer": 200,
  "/shop/w-blazer": 200,
  "/products": 404,
};

const VARIANTS = {
  html: { headers: { accept: "text/html" }, type: "text/html" },
  rsc: { headers: { accept: "text/x-component", rsc: "1" }, type: "text/x-component" },
} as const;

/** An RSC request carries an `_rsc` cache key; with no router-state headers the key is empty. */
const withRsc = (url: string) => `${url}${url.includes("?") ? "&" : "?"}_rsc`;

/** The redirect Next.js answers when the `_rsc` key does not match the request: same page, only `_rsc` differs. */
function isCacheKeyRedirect(from: string, location: string | null): boolean {
  if (!location) return false;
  const strip = (u: URL) => {
    u.searchParams.delete("_rsc");
    return `${u.pathname}?${u.searchParams}`;
  };
  return strip(new URL(from)) === strip(new URL(location, from));
}

async function scanLive(base: string): Promise<string[]> {
  const root = base.replace(/\/$/, "");
  const auth = process.env.CHECK_DEMO_LEAK_AUTH;
  const authHeader: Record<string, string> = auth ? { authorization: `Basic ${Buffer.from(auth).toString("base64")}` } : {};
  const problems: string[] = [];
  const statuses = new Map<string, number>();
  const scripts = new Set<string>();

  for (const locale of ["fa", "en"]) {
    for (const [page, expected] of Object.entries(PAGES)) {
      for (const [kind, variant] of Object.entries(VARIANTS)) {
        const pageUrl = `${root}/${locale}${page}`;
        const url = kind === "html" ? pageUrl : withRsc(pageUrl);
        const init = { headers: { ...variant.headers, ...authHeader }, redirect: "manual" } as const;
        let response = await fetch(url, init);
        // Follow the cache-key redirect once, as the browser does; any other redirect fails below.
        if (kind !== "html" && response.status === 307 && isCacheKeyRedirect(url, response.headers.get("location"))) {
          const next = new URL(url);
          next.searchParams.set("_rsc", new URL(response.headers.get("location")!, url).searchParams.getAll("_rsc").at(-1) ?? "");
          response = await fetch(next, init);
        }
        const body = await response.text();
        const tally = `${response.status}`;
        statuses.set(tally, (statuses.get(tally) ?? 0) + 1);
        if (response.status !== expected) problems.push(`${kind} ${url}: status ${response.status}, expected ${expected}`);
        const type = response.headers.get("content-type") ?? "";
        if (response.status === expected && !type.startsWith(variant.type)) problems.push(`${kind} ${url}: content-type "${type}", expected ${variant.type}`);
        // A page echoes its own address (route params, language links); that is the visitor's input, not catalogue data.
        const hits = found(body).filter((m) => !pageUrl.includes(m.replaceAll("\\", "").replaceAll('"', "")));
        if (hits.length) problems.push(`${kind} ${url} (${response.status}): ${hits.slice(0, 5).join(", ")}`);
        if (kind === "html") for (const m of body.matchAll(/src="(\/_next\/static\/[^"]+\.js)"/g)) scripts.add(m[1]!);
      }
    }
  }

  // Every script the pages load: fetched with 200, identical to this build's file, and clean.
  if (scripts.size === 0) problems.push("The pages load no /_next/static scripts; this is not a Next.js production build.");
  for (const src of scripts) {
    const response = await fetch(`${root}${src}`, { headers: authHeader, redirect: "manual" });
    const text = await response.text();
    if (response.status !== 200) {
      problems.push(`script ${src}: status ${response.status}`);
      continue;
    }
    const local = join(".next", "static", ...src.slice("/_next/static/".length).split("/"));
    if (!existsSync(local) || readFileSync(local, "utf8") !== text) problems.push(`script ${src}: not this build's file (run the server from the build in .next)`);
    const hits = found(text);
    if (hits.length) problems.push(`script ${src}: ${hits.slice(0, 5).join(", ")}`);
  }

  console.log(`Fetched ${[...statuses.values()].reduce((a, b) => a + b, 0)} responses from ${root} (statuses: ${[...statuses].map(([s, n]) => `${s}×${n}`).join(", ")}) and ${scripts.size} scripts.`);
  return problems;
}

async function main(): Promise<void> {
  const base = process.argv[2];
  const problems = [...scanBuild(), ...(base ? await scanLive(base) : [])];
  if (problems.length) {
    console.error(`Sample catalogue data found, or the check could not be trusted:\n${problems.join("\n")}`);
    process.exitCode = 1;
    return;
  }
  console.log("OK: no sample catalogue data in browser-reachable output.");
}

void main();
