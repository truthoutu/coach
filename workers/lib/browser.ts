import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { env } from "./env.js";
import { pickUserAgent } from "./fetch.js";

let shared: Browser | null = null;

export async function getBrowser(): Promise<Browser> {
  if (shared?.isConnected()) return shared;
  shared = await chromium.launch({
    headless: env.headless,
    proxy: env.proxy ? { server: env.proxy } : undefined,
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--disable-blink-features=AutomationControlled",
      "--disable-features=IsolateOrigins,site-per-process",
    ],
  });
  return shared;
}

/**
 * A page that looks like a person: real UA, real viewport, no `webdriver`
 * flag, no fonts/media (they are 80% of the bytes and none of the data).
 * Always call `context.close()` — a leak here kills the process in a day.
 */
export async function newPage(): Promise<{ context: BrowserContext; page: Page }> {
  const browser = await getBrowser();
  const context = await browser.newContext({
    userAgent: pickUserAgent(),
    viewport: { width: 1366, height: 900 },
    locale: "en-US",
    timezoneId: "America/New_York",
    deviceScaleFactor: 2,
    extraHTTPHeaders: { "accept-language": "en-US,en;q=0.9" },
    proxy: env.proxy ? { server: env.proxy } : undefined,
  });

  await context.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    Object.defineProperty(navigator, "languages", { get: () => ["en-US", "en"] });
    Object.defineProperty(navigator, "plugins", { get: () => [1, 2, 3, 4, 5] });
  });

  const page = await context.newPage();
  await page.route("**/*", (route) => {
    const type = route.request().resourceType();
    if (type === "font" || type === "media") return route.abort();
    return route.continue();
  });

  return { context, page };
}

export async function closeBrowser() {
  if (shared) {
    await shared.close().catch(() => undefined);
    shared = null;
  }
}
