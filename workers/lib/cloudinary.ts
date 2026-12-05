import { v2 as cloudinary } from "cloudinary";
import { env } from "./env.js";

/**
 * Product images: scene7 passthrough by default, Cloudinary only when it is
 * actually configured — and only after the upload has succeeded.
 *
 * Two facts, both measured from the machine that runs these bots:
 *
 *   1. `coach.scene7.com/is/image/...` answers `200 image/jpeg` here. Only the
 *      *storefront HTML* is behind Akamai; the image CDN is not blocked, and
 *      never was. Downloading bytes was never the problem.
 *   2. `res.cloudinary.com/<cloud>/image/fetch/...` answers **401** unsigned —
 *      Cloudinary restricts remote fetch at the account level (their own demo
 *      cloud does it too). The previous implementation emitted those URLs
 *      without ever checking, which would have shipped a catalogue of broken
 *      images while every log line said "rehosted".
 *
 * So the default is passthrough: store the scene7 URL and let the buyer's
 * browser load it from their IP. Cloudinary upload is opt-in, because
 * *uploading* is the operation that genuinely needs a key and a secret.
 */

/** `f_auto` → AVIF/WebP per browser, `c_limit` → never upscale a small crop. */
const TRANSFORM = "f_auto,q_auto,c_limit,w_1200";

/** scene7 render params (`?$desktopProduct$`) belong to scene7's pipeline, and
 *  their `$` breaks any downstream transform parser. */
function sourceOf(remoteUrl: string): string {
  return remoteUrl.split("?")[0].trim();
}

/** Upload is only attempted when the credentials that gate it exist. */
export function canUpload(): boolean {
  return Boolean(env.cloudName && env.cloudKey && env.cloudSecret);
}

/** `.../is/image/Coach/1635_b4b4_a0` → `1635_b4b4_a0`, a stable public id. */
function publicIdOf(source: string): string {
  const asset = source.split("/").pop() ?? "";
  return asset.replace(/\.[a-z0-9]+$/i, "").replace(/[^A-Za-z0-9_-]/g, "_");
}

let configured = false;

/**
 * Upload one image and return its delivery URL, or `null` when Cloudinary is
 * not configured, or the upload failed.
 *
 * `null` is the important half of the contract: the caller falls back to the
 * scene7 URL, so a missing credential or a rejected upload can never turn into
 * a broken `res.cloudinary.com` link in the catalogue.
 */
async function upload(source: string): Promise<string | null> {
  if (!canUpload()) return null;

  if (!configured) {
    cloudinary.config({
      cloud_name: env.cloudName,
      api_key: env.cloudKey,
      api_secret: env.cloudSecret,
      secure: true,
    });
    configured = true;
  }

  try {
    // Cloudinary pulls the origin itself, from its own egress.
    const result = await cloudinary.uploader.upload(source, {
      folder: env.cloudFolder,
      public_id: publicIdOf(source),
      overwrite: false,
      resource_type: "image",
      transformation: TRANSFORM,
    });
    return result.secure_url;
  } catch {
    return null;
  }
}

/**
 * Rehost every image, preserving order and never dropping one: the fallback is
 * always the original scene7 URL.
 */
export async function rehostImages(remoteUrls: string[]): Promise<string[]> {
  const seen = new Set<string>();
  const out: string[] = [];

  for (const remote of remoteUrls) {
    const source = sourceOf(remote);
    const hosted = /^https?:\/\//i.test(source) ? ((await upload(source)) ?? source) : remote;
    if (seen.has(hosted)) continue;
    seen.add(hosted);
    out.push(hosted);
  }

  return out;
}

/** Sync view of the same rule, for diagnostics and dry runs. */
export function rehostImage(remoteUrl: string): string {
  const source = sourceOf(remoteUrl);
  if (!/^https?:\/\//i.test(source)) return remoteUrl;
  if (!canUpload()) return source;
  return `https://res.cloudinary.com/${env.cloudName}/image/upload/${TRANSFORM}/${env.cloudFolder}/${publicIdOf(source)}`;
}

