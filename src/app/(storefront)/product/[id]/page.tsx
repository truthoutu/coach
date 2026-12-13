import { permanentRedirect, notFound } from "next/navigation";
import { getProductByKey } from "@/lib/catalog";

/**
 * Legacy product URL: /product/<cuid>.
 *
 * This route used to render the full PDP *and* declare itself canonical, so
 * every product existed at two competing URLs — `/product/<cuid>` and
 * `/bag/<slug>` — each claiming to be canonical. Google resolves a conflict
 * like that by dropping one, and it rarely keeps the one you want: the cuid
 * URL carries no search term, so a kept cuid URL ranks for nothing.
 *
 * `/bag/<slug>` is now the single canonical product URL. This route survives
 * only to forward the old URLs, so inbound links, ads and already-indexed
 * entries transfer their equity to the slug instead of 404ing.
 *
 * Deliberately a permanent (308) redirect: the id→slug mapping never changes,
 * so it is safe for browsers and crawlers to cache indefinitely.
 */
export const dynamic = "force-dynamic";

interface LegacyProductPageProps {
  params: Promise<{
    id: string;
  }>;
}

export default async function LegacyProductPage({ params }: LegacyProductPageProps) {
  const { id } = await params;

  // `getProductByKey` matches either id or slug, so a slug-shaped legacy URL
  // still lands on its canonical slug form rather than 404ing.
  const product = await getProductByKey(id);

  if (!product) {
    return notFound();
  }

  permanentRedirect(`/bag/${product.slug}`);
}
