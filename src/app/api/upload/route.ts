import { NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";

/**
 * `NEXT_PUBLIC_*` values are inlined at build time, so a deployment that never
 * had them set fell back to Cloudinary's shared `demo` account and the unsigned
 * upload failed. Both literals below are public by definition (they ship to the
 * browser either way), and a real environment variable still wins when present.
 */
const CLOUD_NAME = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "ol5yhqvr";
const UPLOAD_PRESET =
  process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET ||
  process.env.CLOUDINARY_UPLOAD_PRESET ||
  "coach_coke";

/**
 * Where an upload is filed is decided by the *account's* folder mode, not by
 * this code:
 *
 *   - dynamic folders ON (the default for new accounts): Cloudinary reads
 *     `asset_folder`. A `folder` argument is silently accepted and ignored, so
 *     the asset lands at the cloud root with `asset_folder: ""`.
 *   - dynamic folders OFF: the legacy `folder` argument is honoured.
 *
 * Both are sent so the asset is filed either way. The preset's own Folder
 * setting (Settings → Upload → Upload presets) still wins for unsigned
 * uploads — Cloudinary will not let a public preset be pointed anywhere the
 * preset itself has not been configured for.
 */
const UPLOAD_FOLDER = process.env.CLOUDINARY_FOLDER || "coach_coke_store";

cloudinary.config({
  cloud_name: CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY || "",
  api_secret: process.env.CLOUDINARY_API_SECRET || "",
});

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No image file provided" }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const base64Image = `data:${file.type};base64,${buffer.toString("base64")}`;

    const uploadPreset = UPLOAD_PRESET;

    // 1. Signed Cloudinary Upload (if API key & secret provided)
    if (process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET) {
      const uploadResponse = await cloudinary.uploader.upload(base64Image, {
        folder: UPLOAD_FOLDER,
        asset_folder: UPLOAD_FOLDER,
      });
      return NextResponse.json({ url: uploadResponse.secure_url });
    } 
    // 2. Unsigned Cloudinary Upload (if upload preset provided)
    else if (uploadPreset) {
      const uploadResponse = await cloudinary.uploader.unsigned_upload(base64Image, uploadPreset, {
        folder: UPLOAD_FOLDER,
        asset_folder: UPLOAD_FOLDER,
      });
      return NextResponse.json({ url: uploadResponse.secure_url });
    } 
    // 3. Fallback Preview mode
    else {
      return NextResponse.json({
        url: base64Image,
        message: "Uploaded locally as Data URL. Add Cloudinary credentials or upload preset in Vercel environment variables.",
      });
    }
  } catch (error) {
    console.error("Error uploading image:", error);
    return NextResponse.json({ error: "Failed to process image upload" }, { status: 500 });
  }
}
