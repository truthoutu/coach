"use client";

import Image from "next/image";
import { useState } from "react";

interface CatalogPhotoProps {
  src?: string;
  alternatives?: string[];
  alt: string;
  sizes: string;
  priority?: boolean;
  eager?: boolean;
}

export default function CatalogPhoto({ src, alternatives = [], alt, sizes, priority, eager }: CatalogPhotoProps) {
  const [failed, setFailed] = useState<string[]>([]);
  const source = [src, ...alternatives].find((url) => url && !failed.includes(url));
  if (!source) {
    return <span className="absolute inset-0 grid place-items-center px-2 text-center text-xs text-muted">Photo unavailable</span>;
  }
  return (
    <Image src={source} alt={alt} fill sizes={sizes} preload={priority}
      loading={priority ? undefined : eager ? "eager" : "lazy"} draggable={false}
      className="object-contain" onError={() => setFailed((failedUrls) => [...failedUrls, source])} />
  );
}

