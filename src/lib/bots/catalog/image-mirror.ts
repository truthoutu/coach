import { ScrapedProduct } from "./types";

const CLOUDINARY_UPLOAD_URL = process.env.CLOUDINARY_UPLOAD_URL;
const CLOUDINARY_UPLOAD_PRESET = process.env.CLOUDINARY_UPLOAD_PRESET;
const IMAGE_TIMEOUT_MS = 15_000;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_IMAGES_PER_PRODUCT = 10;

function safeImageUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

async function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), IMAGE_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function uniqueSafeImages(images: string[]): string[] {
  return [...new Set(images.map(safeImageUrl).filter((url): url is string => Boolean(url)))];
}

export async function mirrorImages(product: ScrapedProduct): Promise<string[]> {
  const originalImages = uniqueSafeImages(product.images).slice(0, MAX_IMAGES_PER_PRODUCT);
  if (!CLOUDINARY_UPLOAD_URL || !CLOUDINARY_UPLOAD_PRESET || originalImages.length === 0) {
    if (!CLOUDINARY_UPLOAD_URL || !CLOUDINARY_UPLOAD_PRESET) {
      console.warn("Cloudinary not configured; retaining validated source image URLs");
    }
    return originalImages;
  }

  const mirroredUrls: string[] = [];
  const safeSku = product.sku.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80) || "product";

  for (const [index, imageUrl] of originalImages.entries()) {
    try {
      const response = await fetchWithTimeout(imageUrl);
      if (!response.ok) {
        console.warn(`Image source returned ${response.status}: ${imageUrl}`);
        mirroredUrls.push(imageUrl);
        continue;
      }

      const contentType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
      const contentLength = Number(response.headers.get("content-length") || 0);
      if (!contentType?.startsWith("image/") || (contentLength > 0 && contentLength > MAX_IMAGE_BYTES)) {
        console.warn(`Rejected non-image or oversized catalog asset: ${imageUrl}`);
        mirroredUrls.push(imageUrl);
        continue;
      }

      const blob = await response.blob();
      if (blob.size === 0 || blob.size > MAX_IMAGE_BYTES || !blob.type.toLowerCase().startsWith("image/")) {
        console.warn(`Rejected invalid catalog image payload: ${imageUrl}`);
        mirroredUrls.push(imageUrl);
        continue;
      }

      const extension = contentType.split("/")[1]?.replace(/[^a-z0-9]/g, "") || "img";
      const formData = new FormData();
      formData.append("file", blob, `${safeSku}-${index}.${extension}`);
      formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
      formData.append("folder", `coach/products/${safeSku}`);

      const uploadResponse = await fetchWithTimeout(CLOUDINARY_UPLOAD_URL, {
        method: "POST",
        body: formData,
      });

      if (!uploadResponse.ok) {
        console.warn(`Cloudinary upload failed: ${uploadResponse.status}`);
        mirroredUrls.push(imageUrl);
        continue;
      }

      const uploadResult: unknown = await uploadResponse.json();
      const secureUrl =
        uploadResult && typeof uploadResult === "object" && "secure_url" in uploadResult
          ? safeImageUrl((uploadResult as { secure_url?: unknown }).secure_url)
          : null;

      mirroredUrls.push(secureUrl ?? imageUrl);
    } catch (error) {
      console.warn(`Image mirror failed for ${imageUrl}:`, error);
      mirroredUrls.push(imageUrl);
    }
  }

  return uniqueSafeImages(mirroredUrls);
}

export async function mirrorAllProductsImages(products: ScrapedProduct[]): Promise<ScrapedProduct[]> {
  return Promise.all(
    products.map(async (product) => ({
      ...product,
      images: await mirrorImages(product),
    })),
  );
}
