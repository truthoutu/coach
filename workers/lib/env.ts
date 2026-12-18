import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`missing env ${name}`);
  return value;
}

export const env = {
  db: required("DATABASE_URL"),
  appBase: process.env.APP_BASE_URL ?? "https://www.coachbagoutlets.com",
  publicBase: process.env.PUBLIC_BASE_URL ?? "https://www.coachbagoutlets.com",
  agentKey: required("AGENT_API_KEY"),

  cloudName: process.env.CLOUDINARY_CLOUD_NAME ?? "",
  cloudKey: process.env.CLOUDINARY_API_KEY ?? "",
  cloudSecret: process.env.CLOUDINARY_API_SECRET ?? "",
  cloudFolder: process.env.CLOUDINARY_FOLDER ?? "coach/catalog",

  llmBase: process.env.LLM_BASE_URL ?? "",
  llmKey: process.env.LLM_API_KEY ?? "",
  llmModel: process.env.LLM_MODEL ?? "llama-3.3-70b",

  coachBase: process.env.COACH_BASE ?? "https://www.coach.com",
  delay: Number(process.env.SCRAPE_DELAY_MS ?? 3500),
  maxPerRun: Number(process.env.SCRAPE_MAX_PER_RUN ?? 200),
  proxy: process.env.PROXY_URL || undefined,
  headless: process.env.HEADLESS !== "0",

  // ══════════════════════════════════════════════════════════════════════════════
  // EGRESS — this IP is 403'd by Akamai on every coach.com host and geo-routed to
  // the PT storefront, so the fetch layer needs a way out that is not the NIC.
  // `FETCH_EGRESS=jina` sends GETs through r.jina.ai, which renders from its own
  // egress and returns the US page. See lib/fetch.ts.
  // ══════════════════════════════════════════════════════════════════════════════
  egress: (process.env.FETCH_EGRESS ?? "direct").toLowerCase(),
  jinaKey: process.env.JINA_API_KEY ?? "",
  /** Empty on purpose: the default engine already lands on the US storefront.
   *  `X-Engine: direct` is unproven and `X-Proxy: us` needs a paid key. */
  jinaEngine: process.env.JINA_ENGINE ?? "",
  jinaTimeoutMs: Number(process.env.JINA_TIMEOUT_MS ?? 120000),

  indexNowKey: process.env.INDEXNOW_KEY ?? "",
  googleSa: process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? "",
  merchantId: process.env.GOOGLE_MERCHANT_ID ?? "",
  indexingEnabled: process.env.GOOGLE_INDEXING_ENABLED === "1",
  contentLanguage: process.env.GOOGLE_CONTENT_LANGUAGE ?? "en",
  targetCountry: process.env.GOOGLE_TARGET_COUNTRY ?? "US",

  resendKey: process.env.RESEND_API_KEY ?? "",
  mailFrom: process.env.MAIL_FROM ?? "orders@coachbagoutlets.com",

  maxNewPerDay: Number(process.env.MAX_NEW_PER_DAY ?? 300),
  /** `writer` fetches one PDP at a time (40–90 s each through Jina), so a run
   *  is capped well below the daily budget: a batch that outlives the process
   *  timeout imports nothing at all. */
  writerMaxPerRun: Number(process.env.WRITER_MAX_PER_RUN ?? 40),
  priceSanityPct: Number(process.env.PRICE_SANITY_PCT ?? 0.4),
  /** Retail → our price. 0.82 = 18% under Coach, shown against compare-at. */
  marginMultiplier: Number(process.env.MARGIN_MULTIPLIER ?? 0.82),
  /** Tiered margin: a bag that just landed on Coach is worth a thinner discount
   *  than one that has been sitting in the sitemap for a month. `writer` picks
   *  fresh/old by the sitemap `lastmod` it received from `scout`, and falls back
   *  to `marginMultiplier` when it has no date. */
  marginFresh: Number(process.env.MARGIN_FRESH ?? 0.9),
  marginOld: Number(process.env.MARGIN_OLD ?? 0.8),
  marginFreshDays: Number(process.env.MARGIN_FRESH_DAYS ?? 7),
  /** Stock a freshly imported row starts with.
   *
   *  `writer` used to write `inventory: 0` and nothing ever changed it, so every
   *  imported product rendered with a "Sold out" badge and a disabled add-to-cart
   *  button the moment it was published. Coach does not publish per-size stock we
   *  can trust, so we hold a flat number until `warden` has a real source. Set 0
   *  to go back to imported rows arriving sold out. */
  importInventory: Number(process.env.IMPORT_INVENTORY ?? 25),

  // ══════════════════════════════════════════════════════════════════════════════
  // BOT 7 — WARDEN
  // ══════════════════════════════════════════════════════════════════════════════
  wardenMaxPerRun: Number(process.env.WARDEN_MAX_PER_RUN ?? 300),
  priceThresholdPct: Number(process.env.PRICE_THRESHOLD_PCT ?? 0.03), // 3% drift
  marketPriceThresholdPct: Number(process.env.MARKET_PRICE_THRESHOLD_PCT ?? 0.2), // 20% over market
  ebayApiKey: process.env.EBAY_API_KEY ?? "",
  stockxApiKey: process.env.STOCKX_API_KEY ?? "",

  // ══════════════════════════════════════════════════════════════════════════════
  // BOT 8 — AMPLIFIER
  // ══════════════════════════════════════════════════════════════════════════════
  pinterestAccessToken: process.env.PINTEREST_ACCESS_TOKEN ?? "",
  ampMaxPinsPerDay: Number(process.env.AMP_MAX_PINS_PER_DAY ?? 10),
  ampReviewRequestDays: Number(process.env.AMP_REVIEW_REQUEST_DAYS ?? 7),

  // ══════════════════════════════════════════════════════════════════════════════
  // BOT 9 — MIRROR (image custody)
  // ══════════════════════════════════════════════════════════════════════════════
  /* How many products to migrate per run. Deliberately small: each product
   * costs one Cloudinary upload per image, and the free tier is finite. At 40
   * an hour this closes a 900-product backlog in about a day, which is fast
   * enough to matter and slow enough not to trip a rate limit. */
  mirrorMaxPerRun: Number(process.env.MIRROR_MAX_PER_RUN ?? 40),
  /* Pause between products. Cloudinary throttles bursts, and a throttled
   * upload fails, which the bot treats as "skip this product" rather than
   * half-migrating it. */
  mirrorDelayMs: Number(process.env.MIRROR_DELAY_MS ?? 1200),
  pinterestBoardIds: {
    tabby: process.env.PINTEREST_BOARD_TABBY ?? "",
    rogue: process.env.PINTEREST_BOARD_ROGUE ?? "",
    brooklyn: process.env.PINTEREST_BOARD_BROOKLYN ?? "",
    wallets: process.env.PINTEREST_BOARD_WALLETS ?? "",
  },
};

/** Checked at the top of every bot. `BOT_KILL_SWITCH=1` stops all six. */
export function killed(): boolean {
  const flag = process.env.BOT_KILL_SWITCH;
  return flag === "1" || flag === "true";
}

/** Live status vocabulary. "ACTIVE" is canonical; "LIVE" is accepted. */
export const LIVE_STATUS = ["ACTIVE", "LIVE"] as const;
