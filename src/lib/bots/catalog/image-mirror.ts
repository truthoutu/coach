import { ScrapedProduct } from "./types";

const CLOUDINARY_UPLOAD_URL = process.env.CLOUDINARY_UPLOAD_URL;
const CLOUDINARY_UPLOAD_PRESET = process.env.CLOUDINARY_UPLOAD_PRESET;

export async function mirrorImages(product: ScrapedProduct): Promise<string[]> {
  if (!CLOUDINARY_UPLOAD_URL || !CLOUDINARY_UPLOAD_PRESET) {
    console.warn("Cloudinary not configured, returning original image URLs");
    return product.images;
  }

  const mirroredUrls: string[] = [];

  for (const imageUrl of product.images.slice(0, 10)) {
    try {
      const response = await fetch(imageUrl);
      if (!response.ok) {
        console.warn(`Failed to fetch image: ${imageUrl}`);
        mirroredUrls.push(imageUrl);
        continue;
      }

      const blob = await response.blob();
      const formData = new FormData();
      formData.append("file", blob, `${product.sku}-${mirroredUrls.length}.jpg`);
      formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
      formData.append("folder", `coach/products/${product.sku}`);

      const uploadResponse = await fetch(CLOUDINARY_UPLOAD_URL, {
        method: "POST",
        body: formData,
      });

      if (!uploadResponse.ok) {
        console.warn(`Cloudinary upload failed: ${uploadResponse.status}`);
        mirroredUrls.push(imageUrl);
        continue;
      }

      const uploadResult = await uploadResponse.json();
      mirroredUrls.push(uploadResult.secure_url);
    } catch (error) {
      console.warn(`Error mirroring image ${imageUrl}:`, error);
      mirroredUrls.push(imageUrl);
    }
  }

  return mirroredUrls.length > 0 ? mirroredUrls : product.images;
}

export async function mirrorAllProductsImages(products: ScrapedProduct[]): Promise<ScrapedProduct[]> {
  const results = await Promise.all(
    products.map(async (product) => ({
      ...product,
      images: await mirrorImages(product),
    }))
  );
  return results;
}