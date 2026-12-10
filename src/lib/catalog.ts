import { prisma, hasDatabase } from "./prisma";
import {
  demoProductById,
  demoProductBySlug,
  demoRelatedProducts,
  type DemoProductRow,
} from "./demo-catalog";
import { resolveColourways, type Colourway, type VariantSource } from "./product-variants";

/**
 * One way to look a product up.
 *
 * The product page and the bag API both need "this style, by id or slug, with
 * its colourways resolved" — so the demo/database switch lives here instead of
 * being copied into each route. Nothing about the schema changes: colourways
 * are read from the row when it has them and derived from the row when it
 * does not.
 */
export async function getProductByKey(key: string): Promise<DemoProductRow | null> {
  if (!hasDatabase()) return demoProductById(key) ?? demoProductBySlug(key);
  try {
    return (await prisma.product.findFirst({
      where: { status: { in: ["ACTIVE", "LIVE"] }, OR: [{ id: key }, { slug: key }] },
    })) as unknown as DemoProductRow | null;
  } catch {
    return null;
  }
}

/** Normalises a product row (Prisma row or demo fixture) for the resolver. */
export function toVariantSource(row: DemoProductRow): VariantSource {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    images: Array.isArray(row.images) ? row.images.filter(Boolean) : [],
    sku: row.sku ?? null,
    price: row.price.toNumber(),
    compareAtPrice: row.compareAtPrice ? row.compareAtPrice.toNumber() : null,
    inventory: typeof row.inventory === "number" ? row.inventory : 0,
    colourways: row.colourways ?? null,
  };
}

export interface CatalogueProduct {
  row: DemoProductRow;
  colourways: Colourway[];
}

/** A product plus its non-empty colourway list, or `null` when unknown. */
export async function getCatalogueProduct(key: string): Promise<CatalogueProduct | null> {
  const row = await getProductByKey(key);
  if (!row) return null;
  return { row, colourways: resolveColourways(toVariantSource(row)) };
}

/**
 * "You may also like": same category first, topped up with the newest styles
 * when a category is sparse. Demo catalogue and database answer the same way so
 * the product page never branches on where the data came from.
 */
export async function getRelatedProducts(
  category: string,
  excludeId: string,
  limit = 8,
): Promise<DemoProductRow[]> {
  if (!hasDatabase()) return demoRelatedProducts(category, excludeId);
  try {
    const related = (await prisma.product.findMany({
      where: { status: { in: ["ACTIVE", "LIVE"] }, category, id: { not: excludeId } },
      orderBy: [{ isNew: "desc" }, { createdAt: "desc" }],
      take: limit,
    })) as unknown as DemoProductRow[];

    if (related.length >= 4) return related;

    const extra = (await prisma.product.findMany({
      where: {
        status: { in: ["ACTIVE", "LIVE"] },
        id: { notIn: [excludeId, ...related.map((item) => item.id)] },
      },
      orderBy: [{ isFeatured: "desc" }, { createdAt: "desc" }],
      take: limit - related.length,
    })) as unknown as DemoProductRow[];

    return [...related, ...extra];
  } catch {
    return [];
  }
}
