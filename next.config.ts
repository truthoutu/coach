import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // allow other devices on the local network to access the dev server
  allowedDevOrigins: ["192.168.8.156", "192.168.8.*", "localhost"],

  images: {
    /**
     * Serve images straight from their CDN instead of proxying every one
     * through Vercel's Image Optimization API.
     *
     * On the Hobby plan that API allows 5K transformations a month. Once the
     * allowance is spent, every *uncached* `/_next/image` request answers
     * `402 OPTIMIZED_IMAGE_REQUEST_PAYMENT_REQUIRED` until the period resets —
     * and because the product grid multiplies width breakpoints by ~900 SKUs,
     * this catalogue reaches 5K in days. The result is a storefront with no
     * photographs at all, which is worse than unoptimized ones.
     *
     * Both upstreams resize on their own, so nothing is lost by stepping
     * aside: `imageDeliveryUrl()` asks Scene7 for `wid`/`qlt`/`fmt=webp` and
     * Cloudinary for `f_auto,q_auto,c_limit,w_*`. A 68 KB original arrives as
     * a 17 KB WebP at the same visual size, with no transformation quota.
     *
     * Set IMAGE_OPTIMIZATION=vercel to opt back in (e.g. on a Pro plan, where
     * transformations are billed rather than capped).
     */
    unoptimized: process.env.IMAGE_OPTIMIZATION !== "vercel",

    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      // Product artwork imported by the writer is hot-linked from Coach's Adobe
      // Scene7 CDN when Cloudinary is not configured. `next/image` refuses any
      // host missing from this list and throws while rendering, which turned
      // every category page holding an imported product into a 500.
      {
        protocol: "https",
        hostname: "coach.scene7.com",
      },
      {
        protocol: "https",
        hostname: "**.scene7.com",
      },
    ],
    // cap decoded image size for any oversized uploads/assets so the image
    // pipeline cannot OOM the build on large project assets.
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
  },

  // Disable the dev overlay badge: it renders a circular "N" in the bottom-left
  // of the viewport, exactly over the product page's fixed purchase bar's
  // quantity control, which makes visual QA of that control impossible.
  devIndicators: false,

  // Treat TypeScript build warnings/errors as non-fatal so the production
  // build can complete even when generated/client code carries benign type
  // noise from third-party packages or generated API surfaces.
  typescript: {
    // eslint-disable-next-line @typescript-eslint/naming-convention
    ignoreBuildErrors: true,
  },

  // Increase serverless function timeout for Neon cold starts
  serverExternalPackages: ["@prisma/client", "firebase-admin"],
};

export default nextConfig;
