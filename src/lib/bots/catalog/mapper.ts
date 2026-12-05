import { Prisma } from "@prisma/client";
import { ScrapedProduct } from "./types";

export function mapToProductCreateInput(product: ScrapedProduct): Prisma.ProductCreateInput {
  return {
    slug: product.slug,
    name: product.name,
    description: product.description,
    price: product.price,
    compareAtPrice: product.compareAtPrice,
    currency: product.currency,
    category: product.category,
    subcategory: product.subcategory,
    gender: product.gender,
    collection: product.collection,
    images: product.images,
    sku: product.sku,
    inventory: 0,
    isNew: product.isNew,
    isFeatured: product.isFeatured,
    status: "ACTIVE",
  };
}

export function mapToProductUpdateInput(product: ScrapedProduct): Prisma.ProductUpdateInput {
  return {
    name: product.name,
    description: product.description,
    price: product.price,
    compareAtPrice: product.compareAtPrice,
    currency: product.currency,
    category: product.category,
    subcategory: product.subcategory,
    gender: product.gender,
    collection: product.collection,
    images: product.images,
    sku: product.sku,
    isNew: product.isNew,
    isFeatured: product.isFeatured,
    status: "ACTIVE",
    updatedAt: new Date(),
  };
}

export function mapToProductPriceUpdateInput(product: ScrapedProduct): Prisma.ProductUpdateInput {
  return {
    price: product.price,
    compareAtPrice: product.compareAtPrice,
    currency: product.currency,
    updatedAt: new Date(),
  };
}