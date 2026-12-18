/**
 * Canonical public site URL used by SEO metadata, sitemaps, feeds and links.
 *
 * Vercel redirects the apex domain to `www` (host-level 308), so every public
 * URL must use the `www` host. A stale `NEXT_PUBLIC_SITE_URL` pointing at the
 * apex is normalized here rather than silently emitting canonicals that
 * redirect.
 */
const CANONICAL_SITE_URL = "https://www.coachbagoutlets.com";
const APEX_HOST = "coachbagoutlets.com";

export function canonicalSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!configured) return CANONICAL_SITE_URL;

  try {
    const url = new URL(configured);
    if (url.hostname === APEX_HOST || url.hostname === `www.${APEX_HOST}`) {
      url.hostname = `www.${APEX_HOST}`;
      url.protocol = "https:";
    }
    return url.origin;
  } catch {
    return CANONICAL_SITE_URL;
  }
}
