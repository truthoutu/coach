import type { MetadataRoute } from "next";

const BASE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.coachbagoutlets.com";

/**
 * Two audiences:
 *  - Google/Bing: crawl the catalogue, stay out of the money pages and the
 *    filter permutations (those eat crawl budget and duplicate content).
 *  - Answer engines: GPTBot, OAI-SearchBot, PerplexityBot, ClaudeBot,
 *    Google-Extended are explicitly allowed, because in 2026 a growing share
 *    of "best coach bag" research happens inside a chat window.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin",
          "/admin/",
          "/api/",
          "/cart",
          "/checkout",
          "/checkout/",
          "/*?sort=",
          "/*?page=",
          "/*?filter=",
        ],
      },
      {
        userAgent: ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "ClaudeBot", "Claude-Web", "Google-Extended"],
        allow: "/",
        disallow: ["/admin", "/api/", "/checkout"],
      },
    ],
    sitemap: [`${BASE}/sitemap.xml`],
    host: BASE,
  };
}
