import { XML_HEADERS, buildUrlset } from "@/lib/sitemap";

/** /sitemap-compare.xml — reserved until a public comparison route is shipped. */
export const revalidate = 3600;

export async function GET() {
  // Do not publish generated comparison URLs until /compare/[slug] exists.
  return new Response(buildUrlset([]), { headers: XML_HEADERS });
}
