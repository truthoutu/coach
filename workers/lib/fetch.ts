import { env } from "./env.js";
import { sleep } from "./limit.js";
import dns from "node:dns";
import { Agent, fetch as undiciFetch } from "undici";

const USER_AGENTS = [
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
];

export const pickUserAgent = () => USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];

/**
 * One door out of the process.
 *
 * Every bot that reads coach.com goes through `politeFetch`, so the answer to
 * "how do we reach the site today" lives in exactly one place:
 *
 *   direct  — plain `fetch` from this host. Akamai answers 403 to product pages
 *             and Vercel serves a 1.2 MB "COACH PT" shell instead of the page:
 *             HTTP 200 with zero product data. Control group only.
 *   jina    — GETs go through r.jina.ai, which renders from its own egress and
 *             hands back the US storefront. Verified: 200, `X-Respond-With:
 *             html` returns the raw 4.9 MB document with the Product JSON-LD
 *             intact. Costs 40-90 s per page, so Writer's batches stay small.
 *   proxy   — placeholder for a paid residential proxy. `browser.ts` already
 *             honours `PROXY_URL`; the fetch path has no agent swap, so this
 *             currently behaves like `jina`, the only working escape.
 */
export type Egress = "direct" | "jina" | "proxy";

export const egressMode: Egress =
  env.egress === "jina" || env.egress === "proxy" || env.egress === "direct" ? env.egress : "direct";

const JINA_BASE = "https://r.jina.ai/";

/**
 * DNS the bots can actually use.
 *
 * The ISP resolver on the bot host answers `r.jina.ai` with **AAAA records only**
 * — no A record at all, while 1.1.1.1 and 8.8.8.8 both return IPv4. Node then
 * dials IPv6, which this network has no route for, and `fetch` fails with a bare
 * `TypeError: fetch failed` that names neither DNS nor IPv6. Writer reports it as
 * "jina unreachable", every job lands in `ScrapeQueue` as FAILED, and the
 * catalogue stops growing while the site looks perfectly healthy.
 *
 * So: ask the OS resolver first, and when it cannot produce an IPv4 address, ask
 * Cloudflare over DNS-over-HTTPS (which is plain HTTPS, so it survives the same
 * broken answer) and connect to that address. SNI and the `Host` header stay
 * intact because only the lookup is replaced — this is not an IP-literal URL.
 */
const dohCache = new Map<string, { ip: string; at: number }>();
const DOH_TTL_MS = 5 * 60_000;

async function resolveIPv4(host: string): Promise<string | null> {
  const cached = dohCache.get(host);
  if (cached && Date.now() - cached.at < DOH_TTL_MS) return cached.ip;

  try {
    const response = await fetch(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=A`,
      { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(5000) },
    );
    if (!response.ok) return null;
    const payload = (await response.json()) as { Answer?: { type: number; data: string }[] };
    const ip = payload.Answer?.find((answer) => answer.type === 1)?.data;
    if (!ip) return null;
    dohCache.set(host, { ip, at: Date.now() });
    return ip;
  } catch {
    return null;
  }
}

let dohAgent: Agent | null = null;

/** HTTP client whose connections fall back to a DoH-resolved IPv4 address. */
function agent(): Agent {
  if (dohAgent) return dohAgent;
  dohAgent = new Agent({
    connect: {
      lookup: (hostname, options, callback) => {
        dns.lookup(hostname, { ...options, family: 4 }, (error, address, family) => {
          if (!error && address) {
            callback(null, address, family);
            return;
          }
          void resolveIPv4(hostname).then((ip) => {
            if (ip) {
              callback(null, ip, 4);
              return;
            }
            callback(error ?? new Error(`no A record for ${hostname}`), "", 4);
          });
        });
      },
    },
  });
  return dohAgent;
}

/** What the body is expected to contain. `auto` deduces it from the URL. */
export type Expect = "auto" | "xml" | "product" | "html";

export class FetchBlockedError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "FetchBlockedError";
    this.status = status;
  }
}

function expectFor(url: string, explicit: Expect = "auto"): Exclude<Expect, "auto"> {
  if (explicit !== "auto") return explicit;
  if (/\.xml(\?|$)/i.test(url)) return "xml";
  if (/\/products\//i.test(url)) return "product";
  return "html";
}

/**
 * The single most important function in the crawler.
 *
 * Both failure modes we actually hit return **HTTP 200**:
 *   - the Vercel geo-shell: "COACH PT Official Site", 0 product links
 *   - Jina without `X-Respond-With: html`: a Markdown page, which silently
 *     loses every `application/ld+json` block
 * A status check cannot see either, so the body is judged before any parser
 * touches it. Fail loudly: the message lands in `ScrapeQueue.error` where a
 * human can read it instead of a product being written from junk.
 */
export function assertBody(url: string, body: string, expect: Expect = "auto"): void {
  const mode = expectFor(url, expect);
  const preview = body.slice(0, 180).replace(/\s+/g, " ");

  if (body.length < 200) {
    throw new FetchBlockedError(`empty/short body (${body.length}b) for ${url}: ${preview}`);
  }

  if (mode === "xml") {
    if (!/<(urlset|sitemapindex)[\s>]/i.test(body)) {
      throw new FetchBlockedError(`not a sitemap for ${url}: ${preview}`);
    }
    return;
  }

  if (!/<html[\s>]/i.test(body)) {
    const markdown = /^(title|url source|markdown content|warning):/i.test(body.trimStart());
    throw new FetchBlockedError(
      `${markdown ? "markdown (X-Respond-With ignored)" : "non-HTML"} body for ${url}: ${preview}`,
    );
  }

  if (/COACH PT/i.test(body)) {
    throw new FetchBlockedError(`geo-shell (PT storefront) for ${url}: ${preview}`);
  }

  if (mode === "product") {
    // A real PDP is the only place these two appear together.
    if (!/"@type"\s*:\s*"Product"/i.test(body)) {
      throw new FetchBlockedError(`no Product JSON-LD for ${url}: ${preview}`);
    }
    if (!/\/products\//i.test(body)) {
      throw new FetchBlockedError(`no product links for ${url}: ${preview}`);
    }
  }
}

/** GET a page through r.jina.ai and hand back real HTML. */
async function fetchViaJina(url: string, attempt: number): Promise<Response> {
  const headers: Record<string, string> = {
    // Mandatory. Without it Jina returns Markdown and the JSON-LD is gone.
    "x-respond-with": "html",
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  };
  // Keyless calls work and already resolve to the US storefront; a key only
  // raises the rate limit (and unlocks `X-Proxy: us`).
  if (env.jinaKey) headers.authorization = `Bearer ${env.jinaKey}`;
  if (env.jinaEngine) headers["x-engine"] = env.jinaEngine;

  let response: Response;
  try {
    response = (await undiciFetch(`${JINA_BASE}${url}`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(env.jinaTimeoutMs),
      dispatcher: agent(),
    })) as unknown as Response;
  } catch (error) {
    if (attempt <= 2) {
      await sleep(6000 * attempt);
      return fetchViaJina(url, attempt + 1);
    }
    throw new FetchBlockedError(`jina unreachable for ${url}: ${(error as Error).message}`);
  }

  // Keyless is ~20 req/min: back off hard instead of burning the budget.
  if ((response.status === 429 || response.status >= 500) && attempt <= 3) {
    await sleep(15000 * attempt);
    return fetchViaJina(url, attempt + 1);
  }

  const body = await response.text();
  if (!response.ok) {
    throw new FetchBlockedError(`jina ${response.status} for ${url}: ${body.slice(0, 180)}`, response.status);
  }

  assertBody(url, body);

  // Jina labels the HTML it returns as text/plain. Re-label it: callers
  // downstream inspect `content-type` and would reject a good page.
  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "x-egress": "jina" },
  });
}

/**
 * Plain HTTP with backoff, routed through `egressMode`, body-validated.
 *
 * Buffered (text only) so the guard runs before a parser can see the page;
 * nothing in the workers pulls binary through here.
 */
export async function politeFetch(url: string, init: RequestInit = {}, attempt = 1): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();

  if ((egressMode === "jina" || egressMode === "proxy") && method === "GET") {
    return fetchViaJina(url, attempt);
  }

  const headers = new Headers(init.headers);
  headers.set("user-agent", pickUserAgent());
  headers.set("accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
  headers.set("accept-language", "en-US,en;q=0.9");

  try {
    const response = await fetch(url, { ...init, headers });
    if ((response.status === 429 || response.status === 503) && attempt <= 3) {
      await sleep(8000 * attempt);
      return politeFetch(url, init, attempt + 1);
    }
    if (!response.ok) return response;

    const type = response.headers.get("content-type") ?? "";
    if (!/text|xml|html|json/i.test(type)) return response;

    const body = await response.text();
    assertBody(url, body);
    return new Response(body, { status: response.status, headers: response.headers });
  } catch (error) {
    if (error instanceof FetchBlockedError) throw error;
    if (attempt <= 2) {
      await sleep(3000 * attempt);
      return politeFetch(url, init, attempt + 1);
    }
    throw error;
  }
}

export async function fetchText(url: string, expect: Expect = "auto"): Promise<string> {
  const response = await politeFetch(url);
  if (!response.ok) throw new FetchBlockedError(`${response.status} ${url}`, response.status);
  const body = await response.text();
  assertBody(url, body, expect);
  return body;
}

/** A PDP, validated to actually be one. Used by `writer`. */
export const fetchProductHtml = (url: string) => fetchText(url, "product");

/** A sitemap, validated to actually be one. Used by `scout`. */
export const fetchSitemap = (url: string) => fetchText(url, "xml");


/** POST to the app with the agent key. Used for anything that must go through
 *  the same validation a human would hit. */
export async function postToApp<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${env.appBase}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-agent-key": env.agentKey },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${response.status} ${path}: ${(await response.text()).slice(0, 200)}`);
  return (await response.json()) as T;
}

export async function patchToApp<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${env.appBase}${path}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", "x-agent-key": env.agentKey },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${response.status} ${path}: ${(await response.text()).slice(0, 200)}`);
  return (await response.json()) as T;
}
