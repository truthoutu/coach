/**
 * Turns a stored image URL into one the browser can fetch *directly*, with the
 * size and format baked in so no optimizer is required.
 *
 * Why this exists: `next/image` routes every request through Vercel's Image
 * Optimization API. On the Hobby plan that API is capped at 5K transformations
 * a month; once the cap is hit, **every** uncached image request returns
 * `402 OPTIMIZED_IMAGE_REQUEST_PAYMENT_REQUIRED` until the period resets, and
 * the page renders with blank product photos. The cap is not a bug we can
 * code around — the only durable answer is to keep the optimizer off the hot
 * path for catalog imagery and let the CDN do the resizing it already knows how
 * to do.
 *
 * Each branch below is a CDN we actually serve from, with its own resize
 * dialect:
 *   • Scene7 (Coach's Adobe CDN) — `?wid=&qlt=&fmt=webp`, and it honours
 *     `fmt=webp` by content negotiation, so the bytes are small.
 *   • Cloudinary — path-based `upload/f_auto,q_auto,w_1200/`.
 *   • Anything else — returned untouched; the caller decides.
 */

/** Query params on a Scene7 URL belong to Scene7's own pipeline. */
const SCENE7_HOST = /(^|\.)scene7\.com$/i;
const CLOUDINARY_HOST = /(^|\.)res\.cloudinary\.com$/i;

export interface DeliveryOptions {
  /** Target width in CSS pixels. Defaults to 1200, the PDP hero width. */
  width?: number;
  /** JPEG/WebP quality. 75 matches the optimizer's default. */
  quality?: number;
}

/**
 * Scene7 accepts `wid`/`qlt`/`fmt` on the `is/image` endpoint. The `$token$`
 * style presets (`?$desktopProduct$`) must be stripped first — their `$` is
 * Scene7's own template syntax and it cannot be combined with our params.
 */
function scene7Url(url: URL, { width = 1200, quality = 75 }: DeliveryOptions): string {
  url.search = "";
  url.searchParams.set("wid", String(Math.round(width)));
  url.searchParams.set("qlt", String(quality));
  // `fmt=webp` makes Scene7 transcode server-side; browsers that do not send
  // `Accept: image/webp` still receive the JPEG, so this is safe to always set.
  url.searchParams.set("fmt", "webp");
  return url.toString();
}

/**
 * Cloudinary wants transforms in the path, not the query. Inject them after
 * `upload/`, which is where a delivery URL's transformation segment lives.
 */
function cloudinaryUrl(url: URL, { width = 1200 }: DeliveryOptions): string {
  const transform = `f_auto,q_auto,c_limit,w_${Math.round(width)}`;
  if (/\/upload\/(?:[^/]+\/)*?f_auto/.test(url.pathname)) return url.toString();
  url.pathname = url.pathname.replace("/upload/", `/upload/${transform}/`);
  return url.toString();
}

/**
 * Best-effort direct-fetch URL. Never throws: an unparseable or relative URL is
 * returned exactly as given, because a broken helper must not be the reason a
 * product photo disappears.
 */
export function imageDeliveryUrl(source: string, options: DeliveryOptions = {}): string {
  if (!source) return source;
  // Relative paths (`/home/hero.jpg`) are served by us; no CDN to talk to.
  if (source.startsWith("/")) return source;

  let url: URL;
  try {
    url = new URL(source);
  } catch {
    return source;
  }

  if (SCENE7_HOST.test(url.hostname)) return scene7Url(url, options);
  if (CLOUDINARY_HOST.test(url.hostname)) return cloudinaryUrl(url, options);
  return source;
}

/**
 * True when a URL points at an upstream we do not control. These are the ones
 * that can vanish — a hot-linked asset disappears the day the brand rotates its
 * CDN paths, taking the product photo with it.
 *
 * "Upstream" is deliberately narrow: only the brand CDNs we borrow from. A
 * local `/home/hero.jpg` and a stock-photo host are not custody risks in the
 * sense this bot acts on, and treating them as such would send the mirror bot
 * chasing URLs it has no business rewriting.
 */
const UPSTREAM_CDN = /(^|\.)(scene7\.com)$/i;

export function isHotlinked(source: string): boolean {
  if (!source || source.startsWith("/")) return false;
  try {
    return UPSTREAM_CDN.test(new URL(source).hostname);
  } catch {
    return false;
  }
}

/**
 * True when `next/image` is allowed to proxy this URL through Vercel's
 * optimizer. False means: hand the browser the direct CDN URL instead.
 *
 * This is a *server-side* decision on purpose. The optimizer's failure mode is
 * a 402 response, and an `<img>` that receives a 402 fires `onError` only in
 * the browser, after the page has already shipped markup pointing at a URL
 * that will not render. Deciding at render time means the first paint is
 * already correct, so no visitor sees a blank square while the fallback
 * catches up.
 */
export function optimizerEnabled(): boolean {
  return process.env.IMAGE_OPTIMIZATION === "vercel";
}
