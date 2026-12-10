import { SITEMAP_BASE, XML_HEADERS, buildUrlset } from "@/lib/sitemap";

/** /sitemap-guides.xml — reserved for guides once their public route exists. */
export const revalidate = 3600;

export async function GET() {
  // No public GUIDE landing-page route currently exists. Returning an empty
  // sitemap is safer than publishing URLs that resolve to 404 responses.
  return new Response(buildUrlset([]), { headers: XML_HEADERS });
}
