"use client";

import { useEffect, useState } from "react";
import type { SerializedProduct } from "@/lib/serializers";
import YouMayAlsoLike, { type RecommendedProduct } from "./YouMayAlsoLike";

const HISTORY_KEY = "storefront.recent-products.v1";

export default function RecentlyViewed({ productId }: { productId: string }) {
  const [products, setProducts] = useState<RecommendedProduct[]>([]);
  useEffect(() => {
    const request = new AbortController();
    let ids: string[] = [];
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
      if (Array.isArray(saved)) {
        ids = [...new Set(saved.filter((id): id is string => typeof id === "string" && id !== productId))].slice(0, 11);
      }
    } catch { /* A fresh history also works in private browsing. */ }
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify([productId, ...ids]));
    } catch { /* Storage may be disabled. */ }
    if (ids.length) {
      void fetch("/api/products", { signal: request.signal }).then(async (response) => {
        if (!response.ok) return;
        const catalog: SerializedProduct[] = await response.json();
        const byId = new Map(catalog.map((item) => [item.id, item]));
        if (!request.signal.aborted) setProducts(ids.flatMap((id) => byId.get(id) ?? []));
      }).catch(() => {});
    }
    return () => request.abort();
  }, [productId]);
  return <YouMayAlsoLike products={products} title="Recently Viewed" />;
}

